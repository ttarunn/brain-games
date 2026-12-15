// Echo Steps (catalog #2): watch pads light up one at a time, then repeat
// the order. Each success adds one step to the same sequence.
//
// Round: ends after 2 misses or when a 12-step sequence is repeated.
// Score: the longest sequence repeated correctly (out of 12).
// After a miss the correct pad is shown and the same sequence plays again.
// Pads have a distinct shape and number (and, with sound on, a pitch), so
// neither colour nor sound is needed. Sound is off by default.
// Levels: more pads, faster playback, longer starting sequence; level 5 adds
// rhythm: each step is short or long, and the player matches the timing
// with a generous window.
// Keyboard: number keys 1–6 press pads; Tab + Enter also work.
import { defineGame, type GameContext, type GameInstance } from './framework';
import { button, clampLevel, createClock, createSound, el, paceFactor, playLevel, stepLevel } from './kit';
import kitCss from './kit.css?inline';
import echoStepsCss from './echo-steps.css?inline';
import { addStyles } from './styles';

addStyles('kit', kitCss);
addStyles('echo-steps', echoStepsCss);

const LEVELS = [
  { pads: 4, start: 3, stepMs: 800, rhythm: false },
  { pads: 4, start: 3, stepMs: 650, rhythm: false },
  { pads: 5, start: 3, stepMs: 650, rhythm: false },
  { pads: 6, start: 4, stepMs: 550, rhythm: false },
  { pads: 6, start: 3, stepMs: 600, rhythm: true },
];
const MAX_STEPS = 12;
const MAX_MISSES = 2;
const SHAPES = ['circle', 'square', 'triangle', 'diamond', 'star', 'hexagon'] as const;
const PITCH = [392, 440, 494, 523, 587, 659];
const SHAPE_SVG: Record<(typeof SHAPES)[number], string> = {
  circle: '<circle cx="20" cy="20" r="14"/>',
  square: '<rect x="7" y="7" width="26" height="26" rx="3"/>',
  triangle: '<path d="M20 5 35 33H5z"/>',
  diamond: '<path d="M20 4 36 20 20 36 4 20z"/>',
  star: '<path d="M20 4l4.7 10 10.8 1.2-8 7.3 2.3 10.7L20 27.7 10.2 33.2l2.3-10.7-8-7.3L15.3 14z"/>',
  hexagon: '<path d="M12 6h16l8 14-8 14H12L4 20z"/>',
};

export interface Step {
  pad: number;
  /** Rhythm levels: long steps last twice as long before the next one. */
  long: boolean;
}

export function extend(seq: Step[], pads: number, rhythm: boolean, rng: () => number = Math.random): Step[] {
  let pad = Math.floor(rng() * pads);
  // Avoid three of the same pad in a row: hard to read, not more interesting.
  if (seq.length >= 2 && seq.at(-1)!.pad === pad && seq.at(-2)!.pad === pad) pad = (pad + 1) % pads;
  return [...seq, { pad, long: rhythm && rng() < 0.4 }];
}

/** Did the player's gap match short/long? Generous: split at 1.5 beats. */
export function gapMatches(gapMs: number, beatMs: number, long: boolean): boolean {
  return long ? gapMs >= beatMs * 1.5 : gapMs < beatMs * 1.5;
}

function mount(ctx: GameContext): GameInstance {
  const { root, t, settings, storage } = ctx;
  const saved = clampLevel(storage.get('level', 1), LEVELS.length);
  const level = playLevel(saved, settings.pace);
  const spec = LEVELS[level - 1];
  const beat = Math.round(spec.stepMs * paceFactor(settings.pace));
  const clock = createClock();
  const sound = createSound(settings.sound);

  let seq: Step[] = [];
  let pos = 0; // next step the player must press
  let misses = 0;
  let best = 0;
  let mode: 'watch' | 'play' | 'between' = 'watch';
  let paused = false;
  let lastTapAt = 0;
  let rhythmSlips = 0;

  root.replaceChildren();
  const wrap = el('div', 'g es');
  if (settings.reducedMotion) wrap.classList.add('is-still');
  const row = el('div', 'g-row');
  const lenText = el('span');
  const missText = el('span');
  row.append(lenText, missText);
  const banner = el('p', 'es-banner');
  banner.setAttribute('aria-hidden', 'true');
  const padsEl = el('div', `es-pads pads-${spec.pads}`);
  padsEl.setAttribute('role', 'group');
  padsEl.setAttribute('aria-label', t('padsLabel'));
  const status = el('p', 'g-status');
  status.setAttribute('role', 'status');
  const replayBtn = button('g-tool', t('watchAgain'));
  const tools = el('div', 'g-tools');
  tools.append(replayBtn);
  const intro = el('p', 'g-sub es-intro', spec.rhythm ? t('introRhythm') : t('intro'));
  wrap.append(intro, row, banner, padsEl, status, tools);
  root.append(wrap);

  const pads = Array.from({ length: spec.pads }, (_, i) => {
    const b = button('es-pad');
    b.dataset.pad = String(i);
    b.innerHTML = `<svg viewBox="0 0 40 40" aria-hidden="true" focusable="false">${SHAPE_SVG[SHAPES[i]]}</svg><span class="es-num">${i + 1}</span>`;
    b.setAttribute('aria-label', t('pad', { n: i + 1, shape: t(`shape_${SHAPES[i]}`) }));
    b.addEventListener('click', () => press(i));
    padsEl.append(b);
    return b;
  });

  function render() {
    lenText.textContent = t('length', { count: seq.length });
    missText.textContent = t('misses', { count: misses, max: MAX_MISSES });
    wrap.dataset.mode = mode;
    banner.textContent = mode === 'watch' ? t('watch') : mode === 'play' ? t('yourTurn') : '';
    for (const p of pads) p.setAttribute('aria-disabled', String(mode !== 'play'));
  }

  function flash(i: number, ms: number) {
    pads[i].classList.add('is-lit');
    sound.play(PITCH[i], Math.min(ms, 300));
    clock.after(ms, () => pads[i].classList.remove('is-lit'));
  }

  /** Play the sequence: each pad lights for 60% of its slot. */
  function playback() {
    mode = 'watch';
    render();
    status.textContent = t('watchingStatus', { count: seq.length });
    let at = 500;
    seq.forEach((s, k) => {
      const slot = s.long ? beat * 2 : beat;
      clock.after(at, () => {
        flash(s.pad, Math.round(beat * 0.6));
        // Screen readers hear each step; the pad also shows its number.
        status.textContent = t('stepSaid', { n: s.pad + 1, shape: t(`shape_${SHAPES[s.pad]}`) });
        wrap.dataset.step = String(k + 1);
      });
      at += slot;
    });
    clock.after(at, () => {
      mode = 'play';
      pos = 0;
      lastTapAt = 0;
      render();
      status.textContent = t('yourTurnStatus');
      pads[0].focus();
    });
  }

  function press(i: number) {
    if (paused || mode !== 'play') return;
    const expected = seq[pos];
    flash(i, 220);
    const now = clock.now();
    if (i !== expected.pad) return miss(expected.pad, 'pad');
    if (spec.rhythm && pos > 0 && !gapMatches(now - lastTapAt, beat, seq[pos - 1].long)) {
      rhythmSlips += 1;
      return miss(expected.pad, 'rhythm');
    }
    lastTapAt = now;
    pos += 1;
    if (pos === seq.length) {
      best = Math.max(best, seq.length);
      if (seq.length >= MAX_STEPS) return finish();
      mode = 'between';
      render();
      status.textContent = t('nice', { count: seq.length });
      seq = extend(seq, spec.pads, spec.rhythm);
      ctx.progress(Math.min(seq.length, MAX_STEPS), MAX_STEPS);
      clock.after(900, playback);
    }
  }

  function miss(correct: number, kind: 'pad' | 'rhythm') {
    misses += 1;
    mode = 'between';
    render();
    pads[correct].classList.add('is-answer');
    clock.after(1200, () => pads[correct].classList.remove('is-answer'));
    status.textContent = kind === 'rhythm'
      ? t('missRhythm')
      : t('missPad', { n: correct + 1, shape: t(`shape_${SHAPES[correct]}`) });
    if (misses >= MAX_MISSES) {
      clock.after(1400, finish);
    } else {
      clock.after(1600, playback);
    }
  }

  function finish() {
    clock.cancelAll();
    mode = 'between';
    const next = stepLevel(saved, best / 8, LEVELS.length);
    storage.set('level', next);
    const tip =
      next > saved ? t(`levelUp${next}`)
      : next < saved ? t('levelDown', { level: next })
      : rhythmSlips > 0 ? t('tipRhythm')
      : t('tipChunk');
    ctx.complete({
      score: best,
      total: MAX_STEPS,
      wentWell: best >= MAX_STEPS ? t('wellMax') : best > 0 ? t('wellBest', { count: best }) : t('wellTried'),
      tip,
    });
  }

  replayBtn.addEventListener('click', () => {
    if (paused || mode !== 'play') return;
    clock.cancelAll();
    playback();
  });
  const onKey = (e: KeyboardEvent) => {
    const n = Number(e.key);
    if (Number.isInteger(n) && n >= 1 && n <= spec.pads && !e.altKey && !e.ctrlKey && !e.metaKey) {
      e.preventDefault();
      pads[n - 1].focus();
      press(n - 1);
    }
  };
  wrap.addEventListener('keydown', onKey);

  for (let k = 0; k < spec.start; k++) seq = extend(seq, spec.pads, spec.rhythm);
  ctx.progress(seq.length, MAX_STEPS);
  render();
  playback();

  return {
    pause() {
      paused = true;
      clock.pause();
    },
    resume() {
      paused = false;
      clock.resume();
    },
    setSound: (on) => sound.set(on),
    destroy() {
      clock.destroy();
      sound.close();
      wrap.removeEventListener('keydown', onKey);
      root.replaceChildren();
    },
  };
}

export default defineGame({ id: 'echo-steps', version: '1', mount });

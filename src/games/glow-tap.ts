// Glow Tap: the placeholder game that proves the framework works, and the
// stand-in for MVP games that aren't built yet. Tap the glowing diamond.
//
// It uses every hook a real game needs:
//   ctx.t (its own Hindi/English strings), ctx.format, ctx.settings (pace sets
//   the number of targets, reduced motion turns off the glow pulse, sound
//   plays a soft tone), ctx.progress, ctx.complete, and pause/resume/destroy.
// Fully playable with touch, keyboard and a screen reader.
import { defineGame, type GameContext, type GameInstance } from './framework';
import glowTapCss from './glow-tap.css?inline';
import { addStyles } from './styles';

addStyles('glow-tap', glowTapCss);

const TARGETS = { relaxed: 5, standard: 6, brisk: 8 } as const;
const CELLS = { relaxed: 6, standard: 6, brisk: 9 } as const;

function mount(ctx: GameContext): GameInstance {
  const { root, t, settings } = ctx;
  const total = TARGETS[settings.pace];
  const cellCount = CELLS[settings.pace];
  let found = 0;
  let firstTry = 0;
  let misses = 0;
  let missedThisTarget = false;
  let lit = -1;
  let paused = false;
  let sound = settings.sound;
  let audio: AudioContext | null = null;
  const timers = new Set<number>();

  root.replaceChildren();
  const wrap = document.createElement('div');
  wrap.className = 'glow-tap';
  if (settings.reducedMotion) wrap.classList.add('is-still');

  const prompt = document.createElement('p');
  prompt.className = 'glow-tap-prompt';
  prompt.id = 'glow-tap-prompt';
  prompt.textContent = t('prompt');

  const grid = document.createElement('div');
  grid.className = `glow-tap-grid cells-${cellCount}`;
  grid.setAttribute('role', 'group');
  grid.setAttribute('aria-labelledby', 'glow-tap-prompt');

  const buttons = Array.from({ length: cellCount }, (_, i) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'glow-tap-target';
    b.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M12 2 22 12 12 22 2 12Z"/></svg>';
    b.addEventListener('click', () => onTap(i));
    grid.append(b);
    return b;
  });

  wrap.append(prompt, grid);
  root.append(wrap);

  function label(): void {
    buttons.forEach((b, i) => {
      const isLit = i === lit;
      b.classList.toggle('is-lit', isLit);
      b.setAttribute('aria-label', t(isLit ? 'targetLit' : 'target', { n: i + 1 }));
    });
  }

  function next(): void {
    let pick = lit;
    while (pick === lit) pick = Math.floor(Math.random() * cellCount);
    lit = pick;
    missedThisTarget = false;
    label();
  }

  function tone(): void {
    if (!sound) return;
    try {
      audio ??= new AudioContext();
      const osc = audio.createOscillator();
      const gain = audio.createGain();
      osc.type = 'sine';
      osc.frequency.value = 660;
      gain.gain.setValueAtTime(0.08, audio.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.0001, audio.currentTime + 0.18);
      osc.connect(gain).connect(audio.destination);
      osc.start();
      osc.stop(audio.currentTime + 0.2);
    } catch {
      /* sound is optional */
    }
  }

  function onTap(i: number): void {
    if (paused) return;
    if (i !== lit) {
      misses += 1;
      missedThisTarget = true;
      const b = buttons[i];
      b.classList.add('is-miss');
      const id = window.setTimeout(() => {
        b.classList.remove('is-miss');
        timers.delete(id);
      }, 300);
      timers.add(id);
      return;
    }
    tone();
    found += 1;
    if (!missedThisTarget) firstTry += 1;
    if (found >= total) {
      ctx.complete({
        score: firstTry,
        total,
        wentWell: misses === 0 ? t('wentWellPerfect') : t('wentWellMisses', { count: firstTry }),
        tip: settings.pace === 'relaxed' ? t('tipRelaxed') : t('tip'),
      });
      return;
    }
    ctx.progress(found + 1, total);
    const keyboardUser = document.activeElement !== null && grid.contains(document.activeElement);
    next();
    // Keep keyboard and screen-reader users on the new target.
    if (keyboardUser) buttons[lit].focus();
  }

  ctx.progress(1, total);
  next();

  return {
    pause() {
      paused = true;
    },
    resume() {
      paused = false;
    },
    setSound(on) {
      sound = on;
    },
    destroy() {
      for (const id of timers) window.clearTimeout(id);
      timers.clear();
      void audio?.close();
      audio = null;
      root.replaceChildren();
    },
  };
}

export default defineGame({ id: 'glow-tap', version: '1', mount });

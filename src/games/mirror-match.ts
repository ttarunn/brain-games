// Mirror Match (catalog #16): which option is the target shape turned
// around? Flipped (mirror-image) options are the trap.
//
// Round: 10 shapes. Score: shapes matched first time.
// Levels: 1 four squares, 3 options (one flipped, one different shape);
// 2 five squares, 4 options; 3–5 six to eight squares, every decoy flipped.
// Optional rotate buttons turn the target before answering, at no cost.
// No timer, except Brisk pace: 20 seconds a shape, then the answer is shown.
// The core task is visual; the game page says it isn't playable with a
// screen reader. Keyboard: 1–4 pick, R or [ ] turn the target.
// Silhouette levels from the catalog (merged Shadow Match) are not built yet.
import { defineGame, type GameContext, type GameInstance } from './framework';
import { button, clampLevel, createClock, createSound, el, playLevel, stepLevel } from './kit';
import { makeItem, type Item, type Shape } from './mirror-match-engine';
import kitCss from './kit.css?inline';
import mirrorMatchCss from './mirror-match.css?inline';
import { addStyles } from './styles';

addStyles('kit', kitCss);
addStyles('mirror-match', mirrorMatchCss);

const ITEMS = 10;
const BRISK_MS = 20_000;
const MAX_LEVEL = 5;

export function shapeSvg(s: Shape): string {
  const w = Math.max(...s.map((c) => c[0])) + 1;
  const h = Math.max(...s.map((c) => c[1])) + 1;
  const size = Math.max(w, h);
  const ox = (size - w) / 2;
  const oy = (size - h) / 2;
  const cells = s.map(([x, y]) => `<rect x="${(x + ox) * 10 + 0.8}" y="${(y + oy) * 10 + 0.8}" width="8.4" height="8.4" rx="1.2"/>`).join('');
  return `<svg viewBox="-2 -2 ${size * 10 + 4} ${size * 10 + 4}" aria-hidden="true" focusable="false"><g fill="currentColor">${cells}</g></svg>`;
}

function mount(ctx: GameContext): GameInstance {
  const { root, t, settings, storage } = ctx;
  const saved = clampLevel(storage.get('level', 1), MAX_LEVEL);
  const level = playLevel(saved, settings.pace);
  const brisk = settings.pace === 'brisk';
  const clock = createClock();
  const sound = createSound(settings.sound);

  let index = 0;
  let matched = 0;
  let flippedPicks = 0;
  let item: Item = makeItem(level);
  let turned = 0;
  let answered = false;
  let paused = false;
  let timerId = 0;
  let deadline = 0;

  root.replaceChildren();
  const wrap = el('div', 'g mm2');
  if (settings.reducedMotion) wrap.classList.add('is-still');
  const row = el('div', 'g-row');
  const posText = el('span');
  const timerText = el('strong', 'mm2-timer');
  const scoreText = el('span');
  row.append(posText, timerText, scoreText);
  const title = el('h3', 'g-title mm2-title', t('title'));
  title.tabIndex = -1;
  const targetBox = el('div', 'mm2-target');
  const targetLabel = el('p', 'mm2-target-label', t('target'));
  const targetShape = el('div', 'mm2-target-shape');
  targetBox.append(targetLabel, targetShape);
  const turnTools = el('div', 'mm2-turn');
  const left = button('g-tool', t('turnLeft'));
  const rightBtn = button('g-tool', t('turnRight'));
  turnTools.append(left, rightBtn);
  const options = el('div', 'mm2-options');
  options.setAttribute('role', 'group');
  options.setAttribute('aria-label', t('optionsLabel'));
  const status = el('p', 'g-status');
  status.setAttribute('role', 'status');
  const nextBtn = button('btn btn-primary g-primary mm2-next');
  nextBtn.hidden = true;
  wrap.append(row, title, targetBox, turnTools, options, status, nextBtn);
  root.append(wrap);

  function showTurn() {
    targetShape.style.transform = `rotate(${turned * 90}deg)`;
  }

  function render() {
    answered = false;
    turned = 0;
    posText.textContent = t('position', { n: index + 1, total: ITEMS });
    scoreText.textContent = t('score', { count: matched });
    targetShape.innerHTML = shapeSvg(item.target);
    showTurn();
    options.replaceChildren(
      ...item.options.map((o, i) => {
        const b = button('mm2-option');
        b.dataset.option = String(i);
        b.dataset.kind = o.kind; // for tests; not announced
        b.innerHTML = `${shapeSvg(o.shape)}<span class="mm2-num" aria-hidden="true">${i + 1}</span>`;
        b.setAttribute('aria-label', t('option', { n: i + 1 }));
        b.addEventListener('click', () => choose(i));
        return b;
      }),
    );
    status.textContent = '';
    nextBtn.hidden = true;
    ctx.progress(index + 1, ITEMS);
    if (brisk) {
      deadline = clock.now() + BRISK_MS;
      timerId = clock.after(BRISK_MS, () => reveal(null));
      clock.frame(() => {
        timerText.textContent = answered ? '' : t('timer', { s: Math.max(0, Math.ceil((deadline - clock.now()) / 1000)) });
      });
    }
  }

  function choose(i: number) {
    if (paused || answered) return;
    reveal(i);
  }

  function reveal(i: number | null) {
    if (answered) return;
    answered = true;
    clock.cancel(timerId);
    clock.frame(null);
    timerText.textContent = '';
    const right = i === item.correct;
    if (right) matched += 1;
    // Optional tone; everything it says is also on screen.
    sound.play(right ? 660 : 330, 160);
    if (i !== null && item.options[i].kind === 'flipped') flippedPicks += 1;
    [...options.children].forEach((b, k) => {
      b.setAttribute('aria-disabled', 'true');
      if (k === item.correct) b.classList.add('is-answer');
      if (k === i && !right) b.classList.add(item.options[k].kind === 'flipped' ? 'is-flipped' : 'is-wrong');
    });
    const n = item.correct + 1;
    const turnWords = t(`turn_${item.options[item.correct].turn}`);
    status.textContent = right
      ? t('right', { turn: turnWords })
      : i === null
        ? t('timeUp', { n })
        : item.options[i].kind === 'flipped'
          ? t('wrongFlipped', { n })
          : t('wrongDifferent', { n });
    scoreText.textContent = t('score', { count: matched });
    nextBtn.textContent = index + 1 >= ITEMS ? t('seeResults') : t('next');
    nextBtn.hidden = false;
    nextBtn.focus();
  }

  nextBtn.addEventListener('click', () => {
    if (paused) return;
    index += 1;
    if (index >= ITEMS) return finish();
    item = makeItem(level);
    render();
    title.focus();
  });

  function turnTarget(by: number) {
    if (paused) return;
    turned = (turned + by + 4) % 4;
    showTurn();
  }
  left.addEventListener('click', () => turnTarget(-1));
  rightBtn.addEventListener('click', () => turnTarget(1));

  function finish() {
    clock.cancelAll();
    clock.frame(null);
    const next = stepLevel(saved, matched / ITEMS, MAX_LEVEL);
    storage.set('level', next);
    ctx.complete({
      score: matched,
      total: ITEMS,
      wentWell: matched === ITEMS ? t('wellAll') : matched > 0 ? t('wellSome', { count: matched }) : t('wellTried'),
      tip: next > saved ? t(`levelUp${next}`) : next < saved ? t('levelDown', { level: next }) : flippedPicks > 1 ? t('tipFlipped') : t('tipCorner'),
    });
  }

  const onKey = (e: KeyboardEvent) => {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    const n = Number(e.key);
    if (Number.isInteger(n) && n >= 1 && n <= item.options.length && !answered) {
      e.preventDefault();
      choose(n - 1);
    } else if (e.key === 'r' || e.key === 'R' || e.key === ']') {
      e.preventDefault();
      turnTarget(1);
    } else if (e.key === '[') {
      e.preventDefault();
      turnTarget(-1);
    }
  };
  wrap.addEventListener('keydown', onKey);

  render();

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

export default defineGame({ id: 'mirror-match', version: '1', mount });

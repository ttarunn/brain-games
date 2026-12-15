// Pattern Pop (catalog #9): a row or grid of tiles follows a pattern with
// one gap; pick the tile that fits. Puzzles come from pattern-pop-engine.ts,
// which rejects any puzzle with more than one defensible answer.
//
// Round: 8 puzzles. Score: puzzles solved first time. After every answer the
// right tile drops into the gap and one line explains the rule ("show why").
// No timer, except Brisk pace: 30 seconds a puzzle, then the answer is shown.
// Levels: 1 one repeating feature in a row; 2 adds counting and turning;
// 3 two features at once; 4 3×3 grids; 5 grids with three features.
// Tiles use shape, count, turn and fill (outline, solid, striped, dotted):
// never colour. Every tile has a text description for screen readers.
// Keyboard: number keys 1–4 pick an option; Tab + Enter also work.
import { defineGame, type GameContext, type GameInstance } from './framework';
import { button, clampLevel, createClock, createSound, el, playLevel, stepLevel } from './kit';
import { describe, makePuzzle, type Fill, type Puzzle, type Shape, type Tile } from './pattern-pop-engine';
import kitCss from './kit.css?inline';
import patternPopCss from './pattern-pop.css?inline';
import { addStyles } from './styles';

addStyles('kit', kitCss);
addStyles('pattern-pop', patternPopCss);

const PUZZLES = 8;
const BRISK_MS = 30_000;
const MAX_LEVEL = 5;

const SHAPE_PATH: Record<Shape, string> = {
  circle: '<circle cx="0" cy="0" r="9"/>',
  square: '<rect x="-8.5" y="-8.5" width="17" height="17" rx="1.5"/>',
  triangle: '<path d="M0-10 9.5 8H-9.5z"/>',
  diamond: '<path d="M0-10.5 10.5 0 0 10.5-10.5 0z"/>',
  hexagon: '<path d="M-5-9h10l5 9-5 9H-5l-5-9z"/>',
};
// Where each copy sits for a count of 1–4, and how big it is.
const LAYOUT: Record<number, { at: [number, number][]; scale: number }> = {
  1: { at: [[30, 30]], scale: 1.9 },
  2: { at: [[18, 30], [42, 30]], scale: 1.15 },
  3: { at: [[30, 17], [17, 41], [43, 41]], scale: 1.05 },
  4: { at: [[18, 18], [42, 18], [18, 42], [42, 42]], scale: 1.05 },
};
const FILL_ATTR: Record<Fill, string> = {
  outline: 'fill="none"',
  solid: 'fill="currentColor"',
  striped: 'fill="url(#pp-stripes)"',
  dotted: 'fill="url(#pp-dots)"',
};

export function tileSvg(t: Tile): string {
  const { at, scale } = LAYOUT[t.count];
  const turn = t.shape === 'triangle' ? t.turn : 0;
  const copies = at
    .map(([x, y]) => `<g transform="translate(${x} ${y}) scale(${scale}) rotate(${turn})" ${FILL_ATTR[t.fill]} stroke="currentColor" stroke-width="${(2.2 / scale).toFixed(2)}" stroke-linejoin="round">${SHAPE_PATH[t.shape]}</g>`)
    .join('');
  return `<svg viewBox="0 0 60 60" aria-hidden="true" focusable="false">${copies}</svg>`;
}

const DEFS = `<svg class="pp-defs" width="0" height="0" aria-hidden="true" focusable="false"><defs>
<pattern id="pp-stripes" width="4" height="4" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="1.6" height="4" fill="currentColor"/></pattern>
<pattern id="pp-dots" width="4" height="4" patternUnits="userSpaceOnUse"><circle cx="2" cy="2" r="0.95" fill="currentColor"/></pattern>
</defs></svg>`;

function mount(ctx: GameContext): GameInstance {
  const { root, t, settings, storage } = ctx;
  const saved = clampLevel(storage.get('level', 1), MAX_LEVEL);
  const level = playLevel(saved, settings.pace);
  const brisk = settings.pace === 'brisk';
  const clock = createClock();
  const sound = createSound(settings.sound);

  let index = 0;
  let solved = 0;
  let puzzle: Puzzle = makePuzzle(level);
  let answered = false;
  let paused = false;
  let timerId = 0;
  let deadline = 0;
  let tick = 0;

  const say = (tile: Tile) =>
    describe(tile, {
      shape: (s, n) => t(`shape_${s}`, { count: n }),
      count: (n) => t(`count_${n}`),
      turn: (d) => t(`turn_${d}`),
      fill: (f) => t(`fill_${f}`),
      join: (parts) => parts.join(t('joiner')),
    });

  root.replaceChildren();
  const wrap = el('div', 'g pp');
  wrap.insertAdjacentHTML('afterbegin', DEFS);
  const row = el('div', 'g-row');
  const posText = el('span');
  const scoreText = el('span');
  const timerText = el('strong', 'pp-timer');
  row.append(posText, timerText, scoreText);
  const title = el('h3', 'g-title pp-title');
  title.tabIndex = -1;
  const help = el('p', 'g-sub');
  const board = el('ol', 'pp-board');
  const optsLabel = el('p', 'pp-options-label', t('optionsLabel'));
  optsLabel.id = 'pp-options-label';
  const options = el('div', 'pp-options');
  options.setAttribute('role', 'group');
  options.setAttribute('aria-labelledby', 'pp-options-label');
  const status = el('p', 'g-status');
  status.setAttribute('role', 'status');
  const nextBtn = button('btn btn-primary g-primary pp-next');
  nextBtn.hidden = true;
  wrap.append(row, title, help, board, optsLabel, options, status, nextBtn);
  root.append(wrap);

  function why(p: Puzzle): string {
    return p.rules
      .map((r) => {
        if (r.axis) return t(`why_${r.axis}_${r.feature}`);
        if (r.kind === 'step' && r.feature === 'count') {
          const up = p.tiles[1].count > p.tiles[0].count;
          return t(up ? 'why_step_count_up' : 'why_step_count_down');
        }
        return t(`why_${r.kind}_${r.feature}`);
      })
      .join(' ');
  }

  function render() {
    answered = false;
    posText.textContent = t('position', { n: index + 1, total: PUZZLES });
    scoreText.textContent = t('score', { count: solved });
    title.textContent = t('title');
    help.textContent = t(puzzle.layout === 'grid' ? 'helpGrid' : 'helpRow');
    board.className = `pp-board is-${puzzle.layout}`;
    board.setAttribute('aria-label', t(puzzle.layout === 'grid' ? 'boardGrid' : 'boardRow'));
    board.replaceChildren(
      ...puzzle.tiles.map((tile, i) => {
        const li = el('li', 'pp-tile');
        if (i === puzzle.missing) {
          li.classList.add('is-gap');
          li.innerHTML = '<span class="pp-q" aria-hidden="true">?</span>';
          li.setAttribute('aria-label', t('gap'));
        } else {
          li.innerHTML = tileSvg(tile);
          li.setAttribute('aria-label', say(tile));
        }
        return li;
      }),
    );
    options.style.setProperty('--n', String(puzzle.options.length));
    options.replaceChildren(
      ...puzzle.options.map((tile, i) => {
        const b = button('pp-option');
        b.dataset.option = String(i);
        b.innerHTML = `${tileSvg(tile)}<span class="pp-num" aria-hidden="true">${i + 1}</span>`;
        b.setAttribute('aria-label', t('option', { n: i + 1, desc: say(tile) }));
        b.addEventListener('click', () => choose(i));
        return b;
      }),
    );
    status.textContent = '';
    nextBtn.hidden = true;
    ctx.progress(index + 1, PUZZLES);
    if (brisk) startTimer();
  }

  function startTimer() {
    deadline = clock.now() + BRISK_MS;
    timerId = clock.after(BRISK_MS, () => reveal(null));
    showTime();
    clock.frame(() => {
      const left = Math.max(0, Math.ceil((deadline - clock.now()) / 1000));
      if (left !== tick) showTime();
    });
  }
  function showTime() {
    tick = Math.max(0, Math.ceil((deadline - clock.now()) / 1000));
    timerText.textContent = brisk && !answered ? t('timer', { s: tick }) : '';
  }

  function choose(i: number) {
    if (paused || answered) return;
    reveal(i);
  }

  /** Show the answer: i is the chosen option, or null when Brisk time ran out. */
  function reveal(i: number | null) {
    if (answered) return;
    answered = true;
    clock.cancel(timerId);
    clock.frame(null);
    timerText.textContent = '';
    const right = i === puzzle.correct;
    if (right) solved += 1;
    // Optional tone; everything it says is also on screen.
    sound.play(right ? 660 : 330, 160);
    const buttons = [...options.querySelectorAll<HTMLButtonElement>('.pp-option')];
    buttons.forEach((b, k) => {
      b.setAttribute('aria-disabled', 'true');
      if (k === puzzle.correct) b.classList.add('is-answer');
      if (k === i && !right) b.classList.add('is-wrong');
    });
    const gap = board.children[puzzle.missing] as HTMLElement;
    gap.classList.add('is-filled');
    gap.innerHTML = tileSvg(puzzle.answer);
    gap.setAttribute('aria-label', say(puzzle.answer));
    const explanation = why(puzzle);
    status.textContent = right
      ? t('right', { why: explanation })
      : i === null
        ? t('timeUp', { desc: say(puzzle.answer), why: explanation })
        : t('wrong', { desc: say(puzzle.answer), why: explanation });
    scoreText.textContent = t('score', { count: solved });
    nextBtn.textContent = index + 1 >= PUZZLES ? t('seeResults') : t('next');
    nextBtn.hidden = false;
    nextBtn.focus();
  }

  nextBtn.addEventListener('click', () => {
    if (paused) return;
    index += 1;
    if (index >= PUZZLES) return finish();
    puzzle = makePuzzle(level);
    render();
    title.focus();
  });

  function finish() {
    clock.cancelAll();
    clock.frame(null);
    const next = stepLevel(saved, solved / PUZZLES, MAX_LEVEL);
    storage.set('level', next);
    ctx.complete({
      score: solved,
      total: PUZZLES,
      wentWell: solved === PUZZLES ? t('wellAll') : solved > 0 ? t('wellSome', { count: solved }) : t('wellTried'),
      tip: next > saved ? t(`levelUp${next}`) : next < saved ? t('levelDown', { level: next }) : t('tipFeature'),
    });
  }

  const onKey = (e: KeyboardEvent) => {
    const n = Number(e.key);
    if (Number.isInteger(n) && n >= 1 && n <= puzzle.options.length && !e.altKey && !e.ctrlKey && !e.metaKey && !answered) {
      e.preventDefault();
      choose(n - 1);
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

export default defineGame({ id: 'pattern-pop', version: '1', mount });

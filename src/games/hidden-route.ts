// Hidden Route (catalog #3): a connected path flashes across a grid of
// lanes; trace it from memory.
//
// Round: 6 routes. The whole route shows at once (numbered cells) for a few
// seconds, then hides; the start cell stays marked. Tap the cells in order.
// A wrong cell reveals the right one and play continues from there.
// Score: cells traced correctly out of cells to trace.
// Levels: bigger grid, longer routes, more turns, shorter viewing time.
// Relaxed: one level gentler, longer viewing, and one replay per round.
// Keyboard: the grid is one tab stop; arrow keys move, Enter or Space picks.
// Note: grids stop at 6×6 so cells stay at least 48px on a 360px phone.
import { defineGame, type GameContext, type GameInstance } from './framework';
import { button, clampLevel, createClock, createSound, el, paceFactor, playLevel, stepLevel } from './kit';
import kitCss from './kit.css?inline';
import hiddenRouteCss from './hidden-route.css?inline';
import { addStyles } from './styles';

addStyles('kit', kitCss);
addStyles('hidden-route', hiddenRouteCss);

const LEVELS = [
  { size: 4, length: 4, minTurns: 1, viewMs: 4000 },
  { size: 5, length: 5, minTurns: 1, viewMs: 4000 },
  { size: 5, length: 7, minTurns: 2, viewMs: 3500 },
  { size: 6, length: 9, minTurns: 3, viewMs: 3500 },
  { size: 6, length: 12, minTurns: 4, viewMs: 3000 },
];
const ROUTES = 6;

type Cell = [number, number];

function turns(route: Cell[]): number {
  let n = 0;
  for (let i = 2; i < route.length; i++) {
    const d1 = [route[i - 1][0] - route[i - 2][0], route[i - 1][1] - route[i - 2][1]];
    const d2 = [route[i][0] - route[i - 1][0], route[i][1] - route[i - 1][1]];
    if (d1[0] !== d2[0] || d1[1] !== d2[1]) n += 1;
  }
  return n;
}

/** A self-avoiding path of orthogonal steps with at least minTurns turns. */
export function makeRoute(size: number, length: number, minTurns: number, rng: () => number = Math.random): Cell[] {
  for (let attempt = 0; attempt < 500; attempt++) {
    const route: Cell[] = [[Math.floor(rng() * size), Math.floor(rng() * size)]];
    while (route.length < length) {
      const [r, c] = route.at(-1)!;
      const options = ([[1, 0], [-1, 0], [0, 1], [0, -1]] as Cell[])
        .map(([dr, dc]) => [r + dr, c + dc] as Cell)
        .filter(([nr, nc]) => nr >= 0 && nc >= 0 && nr < size && nc < size && !route.some(([a, b]) => a === nr && b === nc));
      if (!options.length) break;
      route.push(options[Math.floor(rng() * options.length)]);
    }
    if (route.length === length && turns(route) >= minTurns) return route;
  }
  // Fallback: a simple snake, always valid.
  const route: Cell[] = [];
  for (let i = 0; route.length < length; i++) {
    const r = Math.floor(i / size);
    route.push([r, r % 2 ? size - 1 - (i % size) : i % size]);
  }
  return route;
}

function mount(ctx: GameContext): GameInstance {
  const { root, t, settings, storage } = ctx;
  const saved = clampLevel(storage.get('level', 1), LEVELS.length);
  const level = playLevel(saved, settings.pace);
  const spec = LEVELS[level - 1];
  const viewMs = Math.round(spec.viewMs * paceFactor(settings.pace));
  const clock = createClock();
  const sound = createSound(settings.sound);

  let index = 0;
  let route: Cell[] = [];
  let step = 1; // next route index to trace
  let right = 0;
  let totalRight = 0;
  let totalSteps = 0;
  let replayLeft = settings.pace === 'relaxed' ? 1 : 0;
  let phase: 'show' | 'trace' | 'done' = 'show';
  let paused = false;
  let focusR = 0;
  let focusC = 0;

  root.replaceChildren();
  const wrap = el('div', 'g hr');
  const row = el('div', 'g-row');
  const routeText = el('span');
  const scoreText = el('span');
  row.append(routeText, scoreText);
  const banner = el('p', 'hr-banner');
  const grid = el('div', 'hr-grid');
  grid.setAttribute('role', 'grid');
  grid.setAttribute('aria-label', t('gridLabel'));
  grid.style.setProperty('--size', String(spec.size));
  const status = el('p', 'g-status');
  status.setAttribute('role', 'status');
  const tools = el('div', 'g-tools');
  const replayBtn = button('g-tool', t('showAgain'));
  tools.append(replayBtn);
  const done = el('section', 'g-panel g-done');
  const doneTitle = el('h3', 'g-title');
  doneTitle.tabIndex = -1;
  const nextBtn = button('btn btn-primary g-primary');
  done.append(doneTitle, nextBtn);
  wrap.append(row, banner, grid, status, tools, done);
  root.append(wrap);

  const cells: HTMLButtonElement[][] = [];
  for (let r = 0; r < spec.size; r++) {
    const rowEl = el('div', 'hr-row');
    rowEl.setAttribute('role', 'row');
    cells.push([]);
    for (let c = 0; c < spec.size; c++) {
      const b = button('hr-cell');
      b.setAttribute('role', 'gridcell');
      b.dataset.r = String(r);
      b.dataset.c = String(c);
      b.tabIndex = -1;
      b.addEventListener('click', () => tap(r, c));
      rowEl.append(b);
      cells[r].push(b);
    }
    grid.append(rowEl);
  }

  const indexOf = (r: number, c: number) => route.findIndex(([a, b]) => a === r && b === c);

  function label(r: number, c: number) {
    const b = cells[r][c];
    const where = t('cell', { row: r + 1, col: c + 1 });
    const mark = b.dataset.mark;
    b.setAttribute('aria-label', mark ? `${where}, ${mark}` : where);
  }

  function setCell(r: number, c: number, cls: string | null, text: string, mark?: string) {
    const b = cells[r][c];
    b.className = cls ? `hr-cell ${cls}` : 'hr-cell';
    b.textContent = text;
    if (mark) b.dataset.mark = mark;
    else delete b.dataset.mark;
    label(r, c);
  }

  function clearGrid() {
    for (let r = 0; r < spec.size; r++) for (let c = 0; c < spec.size; c++) setCell(r, c, null, '');
  }

  function focusCell(r: number, c: number, move = true) {
    cells[focusR][focusC].tabIndex = -1;
    focusR = r;
    focusC = c;
    cells[r][c].tabIndex = 0;
    if (move) cells[r][c].focus();
  }

  function setPhase(p: typeof phase) {
    phase = p;
    wrap.dataset.phase = p;
    done.hidden = p !== 'done';
    grid.hidden = p === 'done';
    tools.hidden = p !== 'trace' || replayLeft <= 0;
    banner.textContent = p === 'show' ? t('memorise') : p === 'trace' ? t('trace') : '';
  }

  function show() {
    setPhase('show');
    clearGrid();
    route.forEach(([r, c], i) => setCell(r, c, i === 0 ? 'is-start' : 'is-route', String(i + 1), t('routeStep', { n: i + 1 })));
    // Read the route out for screen readers, in order.
    status.textContent = t('routeSaid', {
      cells: route.map(([r, c]) => t('cellShort', { row: r + 1, col: c + 1 })).join(', '),
    });
    clock.after(viewMs, trace);
  }

  function trace() {
    setPhase('trace');
    clearGrid();
    const [sr, sc] = route[0];
    setCell(sr, sc, 'is-start', '1', t('startMark'));
    for (let i = 1; i < step; i++) {
      const [r, c] = route[i];
      setCell(r, c, cells[r][c].dataset.wasWrong ? 'is-answer' : 'is-done', String(i + 1), t('doneMark'));
    }
    status.textContent = t('tracePrompt', { n: step + 1 });
    focusCell(route[step - 1][0], route[step - 1][1]);
  }

  function tap(r: number, c: number) {
    if (paused || phase !== 'trace') return;
    focusCell(r, c, false);
    const [er, ec] = route[step];
    if (r === er && c === ec) {
      right += 1;
      sound.play(520 + step * 30);
      setCell(r, c, 'is-done', String(step + 1), t('doneMark'));
      status.textContent = t('correct', { n: step + 1 });
    } else {
      const at = indexOf(r, c);
      if (at < 0 || at > step) {
        setCell(r, c, 'is-wrong', '', t('wrongMark'));
        clock.after(700, () => phase === 'trace' && setCell(r, c, null, ''));
      }
      cells[er][ec].dataset.wasWrong = '1';
      setCell(er, ec, 'is-answer', String(step + 1), t('answerMark'));
      status.textContent = t('wrong', { n: step + 1, row: er + 1, col: ec + 1 });
    }
    step += 1;
    scoreText.textContent = t('score', { right, total: route.length - 1 });
    if (step >= route.length) clock.after(500, endRoute);
  }

  function endRoute() {
    totalRight += right;
    totalSteps += route.length - 1;
    setPhase('done');
    doneTitle.textContent = t('routeResult', { right, total: route.length - 1 });
    nextBtn.textContent = index === ROUTES - 1 ? t('finish') : t('next');
    doneTitle.focus();
  }

  function loadRoute(i: number) {
    index = i;
    route = makeRoute(spec.size, spec.length, spec.minTurns);
    step = 1;
    right = 0;
    for (const rowCells of cells) for (const b of rowCells) delete b.dataset.wasWrong;
    routeText.textContent = t('routeOf', { n: i + 1, total: ROUTES });
    scoreText.textContent = t('score', { right: 0, total: route.length - 1 });
    ctx.progress(i + 1, ROUTES);
    focusCell(route[0][0], route[0][1], false);
    show();
  }

  function finish() {
    const ratio = totalSteps ? totalRight / totalSteps : 0;
    const next = stepLevel(saved, ratio, LEVELS.length);
    storage.set('level', next);
    const nextSpec = LEVELS[next - 1];
    const tip =
      next > saved ? t('levelUp', { level: next, size: nextSpec.size, count: nextSpec.length })
      : next < saved ? t('levelDown', { level: next })
      : t('tipCorners');
    ctx.complete({
      score: totalRight,
      total: totalSteps,
      wentWell: totalRight === totalSteps ? t('wellAll') : t('wellSome', { count: totalRight, total: totalSteps }),
      tip,
    });
  }

  grid.addEventListener('keydown', (e) => {
    if (phase !== 'trace' || paused) return;
    const moves: Record<string, [number, number]> = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] };
    const m = moves[e.key];
    if (m) {
      e.preventDefault();
      focusCell(Math.min(spec.size - 1, Math.max(0, focusR + m[0])), Math.min(spec.size - 1, Math.max(0, focusC + m[1])));
    }
  });
  replayBtn.addEventListener('click', () => {
    if (paused || phase !== 'trace' || replayLeft <= 0) return;
    replayLeft -= 1;
    show();
  });
  nextBtn.addEventListener('click', () => {
    if (paused) return;
    if (index < ROUTES - 1) loadRoute(index + 1);
    else finish();
  });

  loadRoute(0);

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
      root.replaceChildren();
    },
  };
}

export default defineGame({ id: 'hidden-route', version: '1', mount });

// Focus Filter (catalog #5): tap only the items that match the target rule
// and let everything else drift past.
//
// Round: 60 seconds. Rules use shape and fill pattern (solid, striped,
// dotted, outlined), never colour: item colours are decoration only.
// Score: correct taps minus wrong taps (never below zero), out of the
// matching items that appeared. Wrong taps never end the round.
// Levels: shape-only rule → pattern-only rule → shape + pattern, then more
// look-alike decoys and faster drift; level 4+ adds calm mode: harmless
// clouds that pass over and never cost points.
// Still grid: with reduce motion on, or as soon as the keyboard is used,
// items sit in a 3×3 grid that refreshes every few seconds.
import { defineGame, type GameContext, type GameInstance } from './framework';
import { button, clampLevel, createClock, createSound, el, paceFactor, pick, playLevel, stepLevel } from './kit';
import kitCss from './kit.css?inline';
import focusFilterCss from './focus-filter.css?inline';
import { addStyles } from './styles';

addStyles('kit', kitCss);
addStyles('focus-filter', focusFilterCss);

export const SHAPES = ['circle', 'square', 'triangle', 'diamond'] as const;
export const FILLS = ['solid', 'striped', 'dotted', 'outline'] as const;
type Shape = (typeof SHAPES)[number];
type Fill = (typeof FILLS)[number];
export interface Item { shape: Shape; fill: Fill }
export interface Rule { shape?: Shape; fill?: Fill }

const LEVELS = [
  { rule: 'shape', matchRate: 0.35, nearRate: 0, spawnMs: 1300, crossMs: 9000, calm: false },
  { rule: 'fill', matchRate: 0.35, nearRate: 0, spawnMs: 1200, crossMs: 8500, calm: false },
  { rule: 'both', matchRate: 0.3, nearRate: 0.4, spawnMs: 1100, crossMs: 8000, calm: false },
  { rule: 'both', matchRate: 0.3, nearRate: 0.5, spawnMs: 1000, crossMs: 7000, calm: true },
  { rule: 'both', matchRate: 0.28, nearRate: 0.6, spawnMs: 850, crossMs: 6000, calm: true },
] as const;
const ROUND_MS = 60_000;
const HUES = ['--memory', '--attention', '--logic', '--planning', '--spatial'];

export const matches = (item: Item, rule: Rule) => (!rule.shape || item.shape === rule.shape) && (!rule.fill || item.fill === rule.fill);

export function makeRule(kind: string, rng: () => number = Math.random): Rule {
  if (kind === 'shape') return { shape: pick(SHAPES, rng) };
  if (kind === 'fill') return { fill: pick(FILLS.filter((f) => f !== 'solid'), rng) };
  return { shape: pick(SHAPES, rng), fill: pick(FILLS.filter((f) => f !== 'solid'), rng) };
}

/** Next item: a match, a near miss (shares one feature) or anything else that doesn't match. */
export function makeItem(rule: Rule, matchRate: number, nearRate: number, rng: () => number = Math.random): Item {
  if (rng() < matchRate) {
    return { shape: rule.shape ?? pick(SHAPES, rng), fill: rule.fill ?? pick(FILLS, rng) };
  }
  for (let i = 0; i < 50; i++) {
    let item: Item = { shape: pick(SHAPES, rng), fill: pick(FILLS, rng) };
    if (rule.shape && rule.fill && rng() < nearRate) {
      item = rng() < 0.5
        ? { shape: rule.shape, fill: pick(FILLS.filter((f) => f !== rule.fill), rng) }
        : { shape: pick(SHAPES.filter((s) => s !== rule.shape), rng), fill: rule.fill };
    }
    if (!matches(item, rule)) return item;
  }
  return { shape: SHAPES.find((s) => s !== rule.shape) ?? 'circle', fill: FILLS.find((f) => f !== rule.fill) ?? 'solid' };
}

const SHAPE_PATH: Record<Shape, string> = {
  circle: '<circle cx="20" cy="20" r="15"/>',
  square: '<rect x="6" y="6" width="28" height="28" rx="2"/>',
  triangle: '<path d="M20 4 37 34H3z"/>',
  diamond: '<path d="M20 3 37 20 20 37 3 20z"/>',
};

function shapeSvg(item: Item, size = 44): string {
  const fill = item.fill === 'solid' ? 'currentColor' : item.fill === 'outline' ? 'none' : `url(#ff-${item.fill})`;
  const body = SHAPE_PATH[item.shape].replace('/>', ` fill="${fill}" stroke="currentColor" stroke-width="3"/>`);
  return `<svg width="${size}" height="${size}" viewBox="0 0 40 40" aria-hidden="true" focusable="false">${body}</svg>`;
}

function mount(ctx: GameContext): GameInstance {
  const { root, t, settings, storage, format } = ctx;
  const saved = clampLevel(storage.get('level', 1), LEVELS.length);
  const level = playLevel(saved, settings.pace);
  const spec = LEVELS[level - 1];
  const speedFactor = 1 / paceFactor(settings.pace);
  const clock = createClock();
  const sound = createSound(settings.sound);
  const rule = makeRule(spec.rule);

  let still = settings.reducedMotion;
  let running = false;
  let paused = false;
  let ended = false;
  let correct = 0;
  let wrong = 0;
  let matchesShown = 0;
  let missed = 0;
  let startedAt = 0;
  let nextId = 1;
  interface Live { id: number; item: Item; node: HTMLButtonElement; x: number; dir: 1 | -1; lane: number; hit: boolean }
  let live: Live[] = [];

  const label = (i: Item) => t('itemLabel', { fill: t(`fill_${i.fill}`), shape: t(`shape_${i.shape}`) });
  const ruleText = rule.shape && rule.fill
    ? t('ruleBoth', { fill: t(`fill_${rule.fill}`), shape: t(`shapeIn_${rule.shape}`) })
    : rule.shape ? t('ruleShape', { shape: t(`shapeIn_${rule.shape}`) })
    : t('ruleFill', { fill: t(`fill_${rule.fill!}`) });

  root.replaceChildren();
  const wrap = el('div', 'g ff');
  wrap.insertAdjacentHTML('afterbegin',
    '<svg width="0" height="0" class="ff-defs" aria-hidden="true"><defs>' +
    '<pattern id="ff-striped" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="3" height="6" fill="currentColor"/></pattern>' +
    '<pattern id="ff-dotted" width="7" height="7" patternUnits="userSpaceOnUse"><circle cx="3.5" cy="3.5" r="1.8" fill="currentColor"/></pattern>' +
    '</defs></svg>');

  const ruleBox = el('div', 'ff-rule');
  ruleBox.dataset.ruleShape = rule.shape ?? '';
  ruleBox.dataset.ruleFill = rule.fill ?? '';
  const example: Item = { shape: rule.shape ?? 'circle', fill: rule.fill ?? 'solid' };
  ruleBox.innerHTML = rule.shape && rule.fill ? shapeSvg(example, 36) : '';
  ruleBox.append(el('strong', 'ff-rule-text', ruleText));

  const row = el('div', 'g-row');
  const timeText = el('span');
  const scoreText = el('span');
  row.append(timeText, scoreText);
  const stage = el('div', 'ff-stage');
  stage.setAttribute('role', 'group');
  stage.setAttribute('aria-label', t('stageLabel'));
  const status = el('p', 'g-status');
  status.setAttribute('role', 'status');

  const intro = el('section', 'g-panel ff-intro');
  const introTitle = el('h3', 'g-title', ruleText);
  introTitle.tabIndex = -1;
  const introText = el('p', 'g-sub', still ? t('introStill') : t('introMoving'));
  const startBtn = button('btn btn-primary g-primary', t('start'));
  intro.append(introTitle, introText, startBtn);

  wrap.append(ruleBox, row, stage, status, intro);
  root.append(wrap);

  function render() {
    const left = Math.max(0, ROUND_MS - (clock.now() - startedAt));
    timeText.textContent = t('timeLeft', { time: format.duration(running ? left : ROUND_MS) });
    scoreText.textContent = t('score', { count: Math.max(0, correct - wrong) });
  }

  function makeNode(item: Item): HTMLButtonElement {
    const b = button('ff-item');
    b.innerHTML = shapeSvg(item);
    b.style.color = `var(${HUES[Math.floor(Math.random() * HUES.length)]})`;
    b.dataset.shape = item.shape;
    b.dataset.fill = item.fill;
    b.setAttribute('aria-label', label(item));
    return b;
  }

  function tap(entry: Live) {
    if (paused || !running || entry.hit) return;
    entry.hit = true;
    entry.node.disabled = true;
    if (matches(entry.item, rule)) {
      correct += 1;
      entry.node.classList.add('is-hit');
      sound.play(700, 120);
      status.textContent = t('hit');
      clock.after(250, () => remove(entry));
    } else {
      wrong += 1;
      entry.node.classList.add('is-wrong');
      status.textContent = t('notMatch', { item: label(entry.item) });
    }
    render();
  }

  function add(item: Item, place: (node: HTMLButtonElement, entry: Live) => void): Live {
    const node = makeNode(item);
    const entry: Live = { id: nextId++, item, node, x: 0, dir: 1, lane: 0, hit: false };
    if (matches(item, rule)) matchesShown += 1;
    node.addEventListener('click', () => tap(entry));
    place(node, entry);
    live.push(entry);
    return entry;
  }

  function remove(entry: Live) {
    if (!entry.hit && matches(entry.item, rule)) missed += 1;
    entry.node.remove();
    live = live.filter((e) => e !== entry);
  }

  // ---- moving mode -----------------------------------------------------------
  const LANES = 4;
  let laneTurn = 0;
  function spawnMoving() {
    if (!running || still) return;
    const item = makeItem(rule, spec.matchRate, spec.nearRate);
    const lane = laneTurn++ % LANES;
    const dir: 1 | -1 = lane % 2 ? -1 : 1;
    const width = stage.clientWidth || 320;
    add(item, (node, entry) => {
      entry.lane = lane;
      entry.dir = dir;
      entry.x = dir === 1 ? -64 : width;
      node.style.top = `${8 + lane * 25}%`;
      node.style.transform = `translateX(${entry.x}px)`;
      stage.append(node);
    });
    clock.after(spec.spawnMs / speedFactor, spawnMoving);
  }

  function step(dt: number) {
    const width = stage.clientWidth || 320;
    const speed = ((width + 64) / spec.crossMs) * speedFactor;
    // Wrong taps keep drifting with everything else; hits are removed on tap.
    for (const e of [...live]) {
      e.x += e.dir * speed * dt;
      e.node.style.transform = `translateX(${e.x}px)`;
      if ((e.dir === 1 && e.x > width) || (e.dir === -1 && e.x < -64)) remove(e);
    }
    render();
    if (clock.now() - startedAt >= ROUND_MS) end();
  }

  // ---- still mode ------------------------------------------------------------
  let refreshTimer = 0;
  function refreshStill() {
    if (!running) return;
    for (const e of [...live]) remove(e);
    stage.classList.add('is-grid');
    for (let k = 0; k < 9; k++) add(makeItem(rule, spec.matchRate, spec.nearRate), (node) => stage.append(node));
    refreshTimer = clock.after(4000 / speedFactor + (level <= 2 ? 1000 : 0), refreshStill);
  }

  function goStill(announce: boolean) {
    if (still && stage.classList.contains('is-grid')) return;
    still = true;
    wrap.classList.add('is-still');
    clock.frame(running ? tickOnly : null);
    if (running) refreshStill();
    if (announce) status.textContent = t('stillOn');
  }

  function tickOnly() {
    render();
    if (clock.now() - startedAt >= ROUND_MS) end();
  }

  // ---- calm mode ---------------------------------------------------------------
  function cloud() {
    if (!running || !spec.calm) return;
    const c = el('div', 'ff-cloud');
    c.setAttribute('aria-hidden', 'true');
    c.innerHTML = '<svg viewBox="0 0 120 50"><path d="M20 45a15 15 0 0 1 0-30 22 22 0 0 1 40-8 18 18 0 0 1 32 8 15 15 0 0 1 8 30z"/></svg>';
    c.style.top = `${10 + Math.random() * 50}%`;
    stage.append(c);
    clock.after(still ? 3000 : 6000, () => c.remove());
    clock.after(9000, cloud);
  }

  // ---- round -----------------------------------------------------------------
  function start() {
    intro.hidden = true;
    running = true;
    startedAt = clock.now();
    status.textContent = ruleText;
    if (still) {
      wrap.classList.add('is-still');
      clock.frame(tickOnly);
      refreshStill();
    } else {
      clock.frame(step);
      spawnMoving();
    }
    if (spec.calm) clock.after(4000, cloud);
    stage.focus();
  }

  function end() {
    if (ended) return;
    ended = true;
    running = false;
    clock.frame(null);
    clock.cancelAll();
    for (const e of [...live]) remove(e);
    const score = Math.max(0, correct - wrong);
    const total = Math.max(matchesShown, score);
    const ratio = total ? score / total : 0;
    const next = stepLevel(saved, ratio, LEVELS.length);
    storage.set('level', next);
    const tip =
      next > saved ? t(`levelUp${next}`)
      : next < saved ? t('levelDown', { level: next })
      : wrong > correct / 3 ? t('tipSlow')
      : t('tipShape');
    ctx.complete({
      score,
      total,
      wentWell: wrong === 0 && correct > 0 ? t('wellClean', { count: correct }) : t('wellSome', { count: correct }),
      tip,
    });
  }

  stage.tabIndex = -1;
  startBtn.addEventListener('click', () => !paused && start());
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Tab' && running && !still) goStill(true);
  };
  wrap.addEventListener('keydown', onKey);

  render();
  introTitle.focus();

  return {
    pause() {
      paused = true;
      wrap.classList.add('is-paused');
      clock.pause();
    },
    resume() {
      paused = false;
      wrap.classList.remove('is-paused');
      clock.resume();
    },
    setSound: (on) => sound.set(on),
    destroy() {
      clock.destroy();
      sound.close();
      wrap.removeEventListener('keydown', onKey);
      root.replaceChildren();
      clock.cancel(refreshTimer);
    },
  };
}

export default defineGame({ id: 'focus-filter', version: '1', mount });

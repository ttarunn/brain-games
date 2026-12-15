// Memory Market (catalog #1): glance at a shopping list of everyday objects,
// then pick them out of a busy stall.
//
// Round: 5 lists. A list shows for a few seconds (or until "I'm ready"),
// then hides. Tap every listed item in the stall. A list ends when all are
// found or after 3 taps on items that weren't on it; either way the player
// sees what was on the list. Score: items found out of items listed.
// Levels (saved on the device) add items, shorten viewing time, grow the
// stall and, from level 3, use look-alike decoys from the same family.
// Relaxed pace: one level gentler, longer viewing, and one "Look again".
import { defineGame, type GameContext, type GameInstance } from './framework';
import { button, clampLevel, createClock, createSound, el, paceFactor, playLevel, shuffle, stepLevel } from './kit';
import { familyOf, iconSvg, ITEM_IDS } from './icons';
import kitCss from './kit.css?inline';
import memoryMarketCss from './memory-market.css?inline';
import { addStyles } from './styles';

addStyles('kit', kitCss);
addStyles('memory-market', memoryMarketCss);

const LEVELS = [
  { list: 3, stall: 9, viewMs: 6000, similar: false },
  { list: 4, stall: 12, viewMs: 6000, similar: false },
  { list: 5, stall: 12, viewMs: 5000, similar: true },
  { list: 6, stall: 16, viewMs: 5000, similar: true },
  { list: 7, stall: 20, viewMs: 4500, similar: true },
];
const LISTS = 5;
const MAX_MISSES = 3;

/** Build one list and its stall. Exported for unit tests. */
export function makeList(level: number, rng: () => number = Math.random): { list: string[]; stall: string[] } {
  const spec = LEVELS[level - 1];
  const list = shuffle(ITEM_IDS, rng).slice(0, spec.list);
  const decoys: string[] = [];
  if (spec.similar) {
    for (const id of shuffle(list.flatMap((i) => familyOf(i)), rng)) {
      if (!list.includes(id) && !decoys.includes(id)) decoys.push(id);
    }
  }
  for (const id of shuffle(ITEM_IDS, rng)) {
    if (!list.includes(id) && !decoys.includes(id)) decoys.push(id);
  }
  return { list, stall: shuffle([...list, ...decoys.slice(0, spec.stall - spec.list)], rng) };
}

function mount(ctx: GameContext): GameInstance {
  const { root, t, settings, storage } = ctx;
  const saved = clampLevel(storage.get('level', 1), LEVELS.length);
  const level = playLevel(saved, settings.pace);
  const spec = LEVELS[level - 1];
  const viewMs = Math.round(spec.viewMs * paceFactor(settings.pace));
  const clock = createClock();
  const sound = createSound(settings.sound);
  const name = (id: string) => t(`item_${id}`);

  let index = 0;
  let list: string[] = [];
  let stall: string[] = [];
  let found = new Set<string>();
  let misses = 0;
  let totalFound = 0;
  let totalItems = 0;
  let lookAgainLeft = settings.pace === 'relaxed' ? 1 : 0;
  let countdown = 0;
  let paused = false;
  let phase: 'show' | 'find' | 'done' = 'show';

  root.replaceChildren();
  const wrap = el('div', 'g mm');

  // Show phase
  const show = el('section', 'g-panel mm-show');
  const showTitle = el('h3', 'g-title');
  showTitle.tabIndex = -1;
  const showGrid = el('ul', 'g-grid mm-list');
  const showTimer = el('p', 'g-sub mm-timer');
  showTimer.setAttribute('aria-live', 'off');
  const readyBtn = button('btn btn-primary g-primary', t('ready'));
  show.append(showTitle, showGrid, showTimer, readyBtn);

  // Find phase
  const find = el('section', 'mm-find');
  const findTitle = el('h3', 'g-title', t('findTitle'));
  findTitle.tabIndex = -1;
  const row = el('div', 'g-row');
  const leftText = el('span');
  const missText = el('span');
  row.append(leftText, missText);
  const stallGrid = el('ul', 'g-grid cols-4 mm-stall');
  stallGrid.setAttribute('aria-label', t('stallLabel'));
  const status = el('p', 'g-status');
  status.setAttribute('role', 'status');
  const tools = el('div', 'g-tools');
  const lookBtn = button('g-tool', t('lookAgain'));
  tools.append(lookBtn);
  find.append(findTitle, row, stallGrid, status, tools);

  // List done
  const done = el('section', 'g-panel g-done');
  const doneTitle = el('h3', 'g-title');
  doneTitle.tabIndex = -1;
  const doneSub = el('p', 'g-sub', t('wasOnList'));
  const doneList = el('ul', 'mm-review');
  const nextBtn = button('btn btn-primary g-primary');
  done.append(doneTitle, doneSub, doneList, nextBtn);

  wrap.append(show, find, done);
  root.append(wrap);

  function tile(id: string, tag: 'div' | 'button'): HTMLElement {
    const node = tag === 'button' ? button('g-tile') : el('div', 'g-tile');
    node.innerHTML = iconSvg(id, 36);
    node.append(el('span', 'mm-name', name(id)));
    node.dataset.item = id;
    return node;
  }

  function setPhase(p: typeof phase) {
    phase = p;
    show.hidden = p !== 'show';
    find.hidden = p !== 'find';
    done.hidden = p !== 'done';
  }

  // ---- show ---------------------------------------------------------------
  function startShow(again: boolean) {
    setPhase('show');
    showTitle.textContent = again ? t('lookAgainTitle') : t('rememberTitle', { count: list.length });
    showGrid.replaceChildren(...list.map((id) => {
      const li = el('li');
      li.append(tile(id, 'div'));
      return li;
    }));
    let left = Math.ceil(viewMs / 1000);
    const tick = () => {
      showTimer.textContent = t('hidingIn', { s: left });
      if (left <= 0) return hideList();
      left -= 1;
      countdown = clock.after(1000, tick);
    };
    tick();
    showTitle.focus();
  }

  function hideList() {
    clock.cancel(countdown);
    if (phase !== 'show') return;
    startFind();
  }

  // ---- find ---------------------------------------------------------------
  function renderCounts() {
    leftText.textContent = t('leftToFind', { count: list.length - found.size });
    missText.textContent = t('misses', { count: misses, max: MAX_MISSES });
  }

  function startFind() {
    setPhase('find');
    if (!stallGrid.childElementCount) {
      stallGrid.replaceChildren(...stall.map((id) => {
        const li = el('li');
        const b = tile(id, 'button') as HTMLButtonElement;
        b.setAttribute('aria-label', name(id));
        b.addEventListener('click', () => tap(id, b));
        li.append(b);
        return li;
      }));
    }
    lookBtn.hidden = lookAgainLeft <= 0;
    renderCounts();
    status.textContent = t('findPrompt');
    findTitle.focus();
  }

  function tap(id: string, b: HTMLButtonElement) {
    if (paused || phase !== 'find' || b.disabled) return;
    if (list.includes(id)) {
      found.add(id);
      b.classList.add('is-found');
      b.disabled = true;
      b.setAttribute('aria-label', t('foundLabel', { name: name(id) }));
      sound.play(660);
      status.textContent = t('found', { name: name(id) });
      renderCounts();
      if (found.size === list.length) endList();
    } else {
      misses += 1;
      b.classList.add('is-wrong');
      b.disabled = true;
      b.setAttribute('aria-label', t('wrongLabel', { name: name(id) }));
      status.textContent = t('notOnList', { name: name(id) });
      renderCounts();
      if (misses >= MAX_MISSES) endList();
    }
  }

  function endList() {
    totalFound += found.size;
    totalItems += list.length;
    setPhase('done');
    doneTitle.textContent = t('listResult', { found: found.size, total: list.length });
    doneList.replaceChildren(...list.map((id) => {
      const li = el('li');
      const node = tile(id, 'div');
      node.classList.add(found.has(id) ? 'is-found' : 'is-missed');
      node.append(el('span', 'g-mark', found.has(id) ? t('markFound') : t('markMissed')));
      li.append(node);
      return li;
    }));
    nextBtn.textContent = index === LISTS - 1 ? t('finish') : t('next');
    doneTitle.focus();
  }

  function loadList(i: number) {
    index = i;
    ({ list, stall } = makeList(level));
    found = new Set();
    misses = 0;
    stallGrid.replaceChildren();
    ctx.progress(i + 1, LISTS);
    startShow(false);
  }

  function finish() {
    const ratio = totalItems ? totalFound / totalItems : 0;
    const next = stepLevel(saved, ratio, LEVELS.length);
    storage.set('level', next);
    const tip =
      next > saved ? t('levelUp', { level: next, count: LEVELS[next - 1].list })
      : next < saved ? t('levelDown', { level: next })
      : t('tipStory');
    ctx.complete({
      score: totalFound,
      total: totalItems,
      wentWell: totalFound === totalItems ? t('wellAll') : t('wellSome', { count: totalFound, total: totalItems }),
      tip,
    });
  }

  readyBtn.addEventListener('click', () => !paused && hideList());
  lookBtn.addEventListener('click', () => {
    if (paused || lookAgainLeft <= 0) return;
    lookAgainLeft -= 1;
    startShow(true);
  });
  nextBtn.addEventListener('click', () => {
    if (paused) return;
    if (index < LISTS - 1) loadList(index + 1);
    else finish();
  });

  loadList(0);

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

export default defineGame({ id: 'memory-market', version: '1', mount });

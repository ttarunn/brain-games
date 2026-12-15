// Number Bazaar: combine number cards with + − × ÷ to make the target price.
// Catalog #23 (MVP). Rules and puzzles: ./number-bazaar-engine.ts.
//
// A round has 5 targets that ramp from one-step to multi-step. The player's
// level (1–5) is saved on the device and changes by at most one after each
// round. Relaxed pace plays one level gentler; Brisk adds a 60-second timer
// per target; Standard has no timer.
//
// Controls: tap (or Tab + Enter) a card, a sign, then a second card.
// Keyboard shortcuts while the game has focus: + - * x / for signs,
// Backspace to undo. Every change is announced to screen readers.
import { defineGame, type GameContext, type GameInstance } from './framework';
import {
  apply,
  effectiveLevel,
  generateRound,
  levelSpec,
  nextLevel,
  seededRandom,
  solve,
  TARGETS_PER_ROUND,
  type Op,
  type Puzzle,
  type Step,
} from './number-bazaar-engine';
import numberBazaarCss from './number-bazaar.css?inline';
import { addStyles } from './styles';

addStyles('number-bazaar', numberBazaarCss);

const BRISK_SECONDS = 60;
const SYMBOL: Record<Op, string> = { '+': '+', '-': '−', '*': '×', '/': '÷' };
const OP_KEY: Record<Op, string> = { '+': 'opPlus', '-': 'opMinus', '*': 'opTimes', '/': 'opDivide' };

interface Card {
  id: number;
  value: number;
  made: boolean;
}

interface Snapshot {
  cards: Card[];
  log: Step[];
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className?: string, text?: string): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function mount(ctx: GameContext): GameInstance {
  const { root, t, format, settings, storage } = ctx;
  const savedLevel = storage.get<number>('level', 1);
  const level = effectiveLevel(savedLevel, settings.pace);
  const spec = levelSpec(level);
  const puzzles: Puzzle[] = generateRound(level, seededRandom((Date.now() ^ Math.floor(Math.random() * 1e9)) >>> 0));
  const timed = settings.pace === 'brisk';

  let index = 0;
  let cards: Card[] = [];
  let log: Step[] = [];
  let history: Snapshot[] = [];
  let nextId = 1;
  let first: number | null = null; // selected card id
  let op: Op | null = null;
  let solved = 0;
  let shown = 0;
  let hints = 0;
  let finished = false; // current target done (made or shown)
  let paused = false;
  let introOpen = false;
  let sound = settings.sound;
  let audio: AudioContext | null = null;
  let timeLeftMs = BRISK_SECONDS * 1000;
  let tickAt = 0;
  let timer = 0;

  const n = (v: number) => format.number(v);
  const say = (text: string) => {
    status.textContent = text;
  };
  const opWord = (o: Op) => t(OP_KEY[o]);
  const stepText = (s: Step) => `${n(s.a)} ${SYMBOL[s.op]} ${n(s.b)} = ${n(s.result)}`;

  // ---- DOM ---------------------------------------------------------------
  root.replaceChildren();
  const wrap = el('div', 'nb');
  if (settings.reducedMotion) wrap.classList.add('is-still');

  // First-play example.
  const intro = el('section', 'nb-intro');
  intro.setAttribute('aria-labelledby', 'nb-intro-title');
  const introTitle = el('h3', 'nb-intro-title', t('exampleTitle'));
  introTitle.id = 'nb-intro-title';
  introTitle.tabIndex = -1;
  const exampleCards = el('div', 'nb-example');
  for (const v of [2, 3, 4]) exampleCards.append(el('span', 'nb-mini', n(v)));
  const exampleTarget = el('span', 'nb-mini nb-mini-target', n(10));
  exampleTarget.setAttribute('aria-hidden', 'true');
  const introText = el('p', 'nb-intro-text', t('exampleIntro'));
  const introSteps = el('ol', 'nb-intro-steps');
  introSteps.append(el('li', '', t('exampleStep1')), el('li', '', t('exampleStep2')));
  const introNote = el('p', 'nb-intro-note', t('exampleNote'));
  const startBtn = el('button', 'btn btn-primary nb-start', t('start'));
  startBtn.type = 'button';
  const exampleRow = el('div', 'nb-example-row');
  exampleRow.setAttribute('aria-hidden', 'true');
  exampleRow.append(exampleCards, el('span', 'nb-arrow', '→'), exampleTarget);
  intro.append(introTitle, introText, exampleRow, introSteps, introNote, startBtn);

  // Play area.
  const play = el('div', 'nb-play');
  const head = el('div', 'nb-head');
  const targetBox = el('div', 'nb-target');
  const targetLabel = el('span', 'nb-target-label', t('targetLabel'));
  const targetValue = el('span', 'nb-target-value');
  targetBox.append(targetLabel, targetValue);
  const metaRow = el('div', 'nb-meta');
  const levelTag = el('span', 'nb-level', t('levelLabel', { level }));
  const timerText = el('span', 'nb-timer');
  metaRow.append(levelTag, timerText);
  const timerBar = el('div', 'nb-timer-bar');
  const timerFill = el('span', 'nb-timer-fill');
  timerBar.append(timerFill);
  timerBar.setAttribute('aria-hidden', 'true');
  timerText.hidden = timerBar.hidden = !timed;
  head.append(targetBox, metaRow, timerBar);

  const cardList = el('ul', 'nb-cards');
  cardList.setAttribute('aria-label', t('cardsLabel'));

  const opsRow = el('div', 'nb-ops');
  opsRow.setAttribute('role', 'group');
  opsRow.setAttribute('aria-label', t('opsLabel'));
  const opButtons = new Map<Op, HTMLButtonElement>();
  for (const o of ['+', '-', '*', '/'] as Op[]) {
    const b = el('button', 'nb-op', SYMBOL[o]);
    b.type = 'button';
    b.setAttribute('aria-label', opWord(o));
    b.dataset.op = o;
    b.hidden = !spec.ops.includes(o);
    b.addEventListener('click', () => chooseOp(o));
    opButtons.set(o, b);
    opsRow.append(b);
  }

  const logList = el('ol', 'nb-log');
  logList.setAttribute('aria-label', t('stepsLabel'));
  const status = el('p', 'nb-status');
  status.setAttribute('role', 'status');
  status.setAttribute('aria-live', 'polite');

  const tools = el('div', 'nb-tools');
  const undoBtn = el('button', 'nb-tool', t('undo'));
  const hintBtn = el('button', 'nb-tool', t('hint'));
  const showBtn = el('button', 'nb-tool', t('showWay'));
  const exampleBtn = el('button', 'nb-tool', t('example'));
  for (const b of [undoBtn, hintBtn, showBtn, exampleBtn]) b.type = 'button';
  tools.append(undoBtn, hintBtn, showBtn, exampleBtn);

  play.append(head, cardList, opsRow, status, logList, tools);

  // Target done panel.
  const done = el('section', 'nb-done');
  done.setAttribute('aria-labelledby', 'nb-done-title');
  const doneTitle = el('h3', 'nb-done-title');
  doneTitle.id = 'nb-done-title';
  doneTitle.tabIndex = -1;
  const doneWay = el('ol', 'nb-way');
  const nextBtn = el('button', 'btn btn-primary nb-next');
  nextBtn.type = 'button';
  done.append(doneTitle, doneWay, nextBtn);
  done.hidden = true;

  wrap.append(intro, play, done);
  root.append(wrap);

  // ---- rendering -----------------------------------------------------------
  function renderCards(focusId?: number): void {
    cardList.replaceChildren();
    for (const c of cards) {
      const li = el('li');
      const b = el('button', 'nb-card');
      b.type = 'button';
      b.dataset.cardId = String(c.id);
      b.dataset.value = String(c.value);
      if (c.made) b.classList.add('is-made');
      const selected = c.id === first;
      b.setAttribute('aria-pressed', String(selected));
      b.setAttribute('aria-label', t(c.made ? 'cardMade' : 'card', { value: c.value }));
      b.append(el('span', 'nb-card-value', n(c.value)));
      if (c.made) b.append(el('span', 'nb-card-tag', t('madeTag')));
      b.addEventListener('click', () => chooseCard(c.id));
      li.append(b);
      cardList.append(li);
    }
    if (focusId !== undefined) cardList.querySelector<HTMLButtonElement>(`[data-card-id="${focusId}"]`)?.focus();
  }

  function renderOps(): void {
    for (const [o, b] of opButtons) b.setAttribute('aria-pressed', String(o === op));
  }

  function renderLog(): void {
    logList.replaceChildren(...log.map((s) => el('li', '', stepText(s))));
    undoBtn.disabled = history.length === 0;
  }

  function clearHint(): void {
    wrap.querySelectorAll('[data-hint]').forEach((node) => node.removeAttribute('data-hint'));
  }

  // ---- targets -------------------------------------------------------------
  function loadTarget(i: number): void {
    index = i;
    const p = puzzles[i];
    cards = p.cards.map((value) => ({ id: nextId++, value, made: false }));
    log = [];
    history = [];
    first = null;
    op = null;
    finished = false;
    targetValue.textContent = n(p.target);
    targetBox.setAttribute('aria-label', t('make', { target: p.target }));
    done.hidden = true;
    play.hidden = false;
    renderCards();
    renderOps();
    renderLog();
    clearHint();
    say(t('make', { target: p.target }));
    ctx.progress(i + 1, TARGETS_PER_ROUND);
    resetTimer();
  }

  function chooseCard(id: number): void {
    if (paused || finished) return;
    clearHint();
    if (first === null || (op === null && first !== id)) {
      first = id;
      op = null;
      const c = cards.find((x) => x.id === id)!;
      say(t('selected', { value: c.value }));
    } else if (first === id) {
      first = null;
      op = null;
      say(t('deselected'));
    } else {
      combine(first, op!, id);
      return;
    }
    renderCards(id);
    renderOps();
  }

  function chooseOp(o: Op): void {
    if (paused || finished) return;
    clearHint();
    if (first === null) {
      say(t('pickCardFirst'));
      return;
    }
    op = op === o ? null : o;
    const c = cards.find((x) => x.id === first)!;
    say(op ? t('opChosen', { value: c.value, op: opWord(op) }) : t('selected', { value: c.value }));
    renderOps();
  }

  function combine(aId: number, o: Op, bId: number): void {
    const a = cards.find((x) => x.id === aId)!;
    const b = cards.find((x) => x.id === bId)!;
    const r = apply(a.value, o, b.value);
    if (!r.ok) {
      say(t(r.reason === 'below-one' ? 'belowOne' : 'notWhole', { a: a.value, b: b.value }));
      op = null;
      renderOps();
      return;
    }
    history.push({ cards: cards.map((c) => ({ ...c })), log: [...log] });
    const made: Card = { id: nextId++, value: r.value, made: true };
    const at = cards.indexOf(a);
    cards = cards.filter((c) => c !== a && c !== b);
    cards.splice(Math.min(at, cards.length), 0, made);
    const step: Step = { a: a.value, op: o, b: b.value, result: r.value };
    log.push(step);
    first = null;
    op = null;
    renderLog();
    renderOps();
    if (r.value === puzzles[index].target) {
      renderCards();
      targetReached();
      return;
    }
    renderCards(made.id);
    say(t('combined', { a: a.value, op: opWord(o), b: b.value, result: r.value }));
  }

  function undo(): void {
    if (paused || finished) return;
    const last = history.pop();
    if (!last) {
      say(t('nothingToUndo'));
      return;
    }
    cards = last.cards;
    log = last.log;
    first = null;
    op = null;
    clearHint();
    renderCards();
    renderOps();
    renderLog();
    say(t('undone'));
    cardList.querySelector<HTMLButtonElement>('.nb-card')?.focus();
  }

  function hint(): void {
    if (paused || finished) return;
    clearHint();
    const values = cards.map((c) => c.value);
    const way = solve(values, puzzles[index].target, 3, spec.ops);
    if (!way) {
      say(t('hintUndo', { target: puzzles[index].target }));
      return;
    }
    hints += 1;
    const s = way[0];
    const aCard = cards.find((c) => c.value === s.a)!;
    const bCard = cards.find((c) => c.value === s.b && c !== aCard)!;
    first = null;
    op = null;
    renderCards();
    renderOps();
    for (const c of [aCard, bCard]) cardList.querySelector(`[data-card-id="${c.id}"]`)?.setAttribute('data-hint', c === aCard ? 'first' : 'second');
    opButtons.get(s.op)!.setAttribute('data-hint', 'op');
    say(t('hintText', { a: s.a, op: opWord(s.op), b: s.b }));
  }

  function showWay(reason: 'asked' | 'time'): void {
    if (finished) return;
    finished = true;
    shown += 1;
    stopTimer();
    clearHint();
    const p = puzzles[index];
    doneTitle.textContent = t(reason === 'time' ? 'timeUp' : 'shownTitle', { target: p.target });
    doneWay.replaceChildren(...p.solution.map((s) => el('li', '', stepText(s))));
    openDone();
  }

  function targetReached(): void {
    finished = true;
    solved += 1;
    stopTimer();
    tone();
    const p = puzzles[index];
    doneTitle.textContent = t('madeIt', { target: p.target });
    doneWay.replaceChildren(...log.map((s) => el('li', '', stepText(s))));
    openDone();
  }

  function openDone(): void {
    const last = index === TARGETS_PER_ROUND - 1;
    nextBtn.textContent = last ? t('finish') : t('next');
    play.hidden = true;
    done.hidden = false;
    doneTitle.focus();
  }

  function next(): void {
    if (paused) return;
    if (index < TARGETS_PER_ROUND - 1) {
      loadTarget(index + 1);
      cardList.querySelector<HTMLButtonElement>('.nb-card')?.focus();
      return;
    }
    finishRound();
  }

  function finishRound(): void {
    const stats = { solved, shown, hints };
    const upcoming = nextLevel(savedLevel, stats);
    storage.set('level', upcoming);
    let wentWell: string;
    if (solved === TARGETS_PER_ROUND && hints === 0) wentWell = t('wellAllClean', { count: solved });
    else if (solved > 0) wentWell = t('wellSolved', { count: solved, total: TARGETS_PER_ROUND });
    else wentWell = t('wellTried');
    let tip: string;
    if (upcoming > savedLevel) tip = t(`levelUp${upcoming}`);
    else if (upcoming < savedLevel) tip = t('levelDown', { level: upcoming });
    else if (shown > 0) tip = t('tipNear');
    else if (hints > 0) tip = t('tipMultiply');
    else tip = t('tipKeep', { level: upcoming });
    ctx.complete({ score: solved, total: TARGETS_PER_ROUND, wentWell, tip });
  }

  // ---- Brisk timer ---------------------------------------------------------
  function renderTimer(): void {
    const secs = Math.max(0, Math.ceil(timeLeftMs / 1000));
    timerText.textContent = t('timeLeft', { time: format.duration(secs * 1000) });
    timerFill.style.width = `${(timeLeftMs / (BRISK_SECONDS * 1000)) * 100}%`;
  }

  function resetTimer(): void {
    if (!timed) return;
    stopTimer();
    timeLeftMs = BRISK_SECONDS * 1000;
    renderTimer();
    startTimer();
  }

  function startTimer(): void {
    if (!timed || finished || introOpen || timer) return;
    tickAt = performance.now();
    timer = window.setInterval(() => {
      const now = performance.now();
      timeLeftMs -= now - tickAt;
      tickAt = now;
      renderTimer();
      if (timeLeftMs <= 0) showWay('time');
    }, 250);
  }

  function stopTimer(): void {
    if (timer) window.clearInterval(timer);
    timer = 0;
  }

  // ---- example ---------------------------------------------------------------
  function openIntro(): void {
    introOpen = true;
    stopTimer();
    intro.hidden = false;
    play.hidden = true;
    done.hidden = true;
    introTitle.focus();
  }

  function closeIntro(): void {
    introOpen = false;
    storage.set('seenExample', true);
    intro.hidden = true;
    if (finished) {
      done.hidden = false;
      doneTitle.focus();
    } else {
      play.hidden = false;
      if (!paused) startTimer();
      cardList.querySelector<HTMLButtonElement>('.nb-card')?.focus();
    }
  }

  // ---- sound -------------------------------------------------------------------
  function tone(): void {
    if (!sound) return;
    try {
      audio ??= new AudioContext();
      const t0 = audio.currentTime;
      for (const [i, freq] of [523, 784].entries()) {
        const o = audio.createOscillator();
        const g = audio.createGain();
        o.type = 'sine';
        o.frequency.value = freq;
        g.gain.setValueAtTime(0.07, t0 + i * 0.1);
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + i * 0.1 + 0.2);
        o.connect(g).connect(audio.destination);
        o.start(t0 + i * 0.1);
        o.stop(t0 + i * 0.1 + 0.22);
      }
    } catch {
      /* sound is optional */
    }
  }

  // ---- wiring --------------------------------------------------------------------
  startBtn.addEventListener('click', closeIntro);
  exampleBtn.addEventListener('click', openIntro);
  undoBtn.addEventListener('click', undo);
  hintBtn.addEventListener('click', hint);
  showBtn.addEventListener('click', () => showWay('asked'));
  nextBtn.addEventListener('click', next);
  const keys: Record<string, Op> = { '+': '+', '-': '-', '*': '*', x: '*', X: '*', '/': '/' };
  const onKey = (e: KeyboardEvent) => {
    if (paused || introOpen || finished || e.altKey || e.ctrlKey || e.metaKey) return;
    const o = keys[e.key];
    if (o && spec.ops.includes(o)) {
      e.preventDefault();
      chooseOp(o);
    } else if (e.key === 'Backspace') {
      e.preventDefault();
      undo();
    }
  };
  wrap.addEventListener('keydown', onKey);

  loadTarget(0);
  if (!storage.get('seenExample', false)) {
    intro.hidden = false;
    openIntro();
  } else {
    intro.hidden = true;
  }

  return {
    pause() {
      paused = true;
      if (timer) {
        timeLeftMs -= performance.now() - tickAt;
        stopTimer();
      }
    },
    resume() {
      paused = false;
      startTimer();
    },
    setSound(on) {
      sound = on;
    },
    destroy() {
      stopTimer();
      wrap.removeEventListener('keydown', onKey);
      void audio?.close();
      audio = null;
      root.replaceChildren();
    },
  };
}

export default defineGame({ id: 'number-bazaar', version: '1', mount });

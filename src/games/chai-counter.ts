// Chai Counter (catalog #4): customers order chai, some change their order,
// then the orders hide. Make each cup the way the customer asked *last*.
//
// Round: 10 cups, served in small batches. Each order shows for a few
// seconds; then some customers change one thing ("Actually, no sugar").
// When the bubbles hide, set sugar, milk and size, and tap Serve for a
// customer. Score: cups made exactly to the latest order.
// Levels: more customers per batch, cup size joins at level 2, more changes,
// shorter viewing. Relaxed: one level gentler, slower, one "Peek" per round.
// Orders are read out to screen readers and shown as icons plus words.
import { defineGame, type GameContext, type GameInstance } from './framework';
import { button, clampLevel, createClock, createSound, el, paceFactor, pick, playLevel, shuffle, stepLevel } from './kit';
import kitCss from './kit.css?inline';
import chaiCounterCss from './chai-counter.css?inline';
import { addStyles } from './styles';

addStyles('kit', kitCss);
addStyles('chai-counter', chaiCounterCss);

type Size = 'small' | 'large';
export interface Order {
  sugar: 0 | 1 | 2;
  milk: boolean;
  size: Size;
}
type Attr = 'sugar' | 'milk' | 'size';

const LEVELS = [
  { batches: [2, 2, 2, 2, 2], sizes: false, changes: [0, 0, 0, 0, 0], viewMs: 3200 },
  { batches: [2, 2, 2, 2, 2], sizes: true, changes: [0, 1, 0, 1, 1], viewMs: 3000 },
  { batches: [3, 3, 2, 2], sizes: true, changes: [1, 1, 1, 1], viewMs: 2800 },
  { batches: [3, 3, 4], sizes: true, changes: [1, 2, 2], viewMs: 2600 },
  { batches: [4, 3, 3], sizes: true, changes: [2, 2, 2], viewMs: 2300 },
];
const CUSTOMERS = ['parrot', 'bear', 'cat', 'elephant'] as const;
const TOTAL = 10;

export function randomOrder(sizes: boolean, rng: () => number = Math.random): Order {
  return { sugar: pick([0, 1, 2] as const, rng), milk: rng() < 0.6, size: sizes ? pick(['small', 'large'] as const, rng) : 'small' };
}

/** Change exactly one attribute to a different value. */
export function changeOrder(order: Order, sizes: boolean, rng: () => number = Math.random): { order: Order; attr: Attr } {
  const attr = pick(sizes ? (['sugar', 'milk', 'size'] as Attr[]) : (['sugar', 'milk'] as Attr[]), rng);
  const next = { ...order };
  if (attr === 'sugar') next.sugar = pick(([0, 1, 2] as const).filter((s) => s !== order.sugar), rng);
  if (attr === 'milk') next.milk = !order.milk;
  if (attr === 'size') next.size = order.size === 'small' ? 'large' : 'small';
  return { order: next, attr };
}

export const sameOrder = (a: Order, b: Order) => a.sugar === b.sugar && a.milk === b.milk && a.size === b.size;

const SVG = {
  cube: '<svg viewBox="0 0 12 12" aria-hidden="true"><rect x="1.5" y="1.5" width="9" height="9" rx="1.5"/></svg>',
  milk: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3c3 5 6 8 6 12a6 6 0 0 1-12 0c0-4 3-7 6-12z"/></svg>',
  noMilk: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3c3 5 6 8 6 12a6 6 0 0 1-12 0c0-4 3-7 6-12z"/><path d="M4 4l16 16"/></svg>',
  small: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 12h8v4a3 3 0 0 1-3 3h-2a3 3 0 0 1-3-3z"/></svg>',
  large: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 5h13v10a5 5 0 0 1-5 5h-3a5 5 0 0 1-5-5z"/><path d="M18 8h2a2 2 0 0 1 0 5h-2"/></svg>',
};

function mount(ctx: GameContext): GameInstance {
  const { root, t, settings, storage } = ctx;
  const saved = clampLevel(storage.get('level', 1), LEVELS.length);
  const level = playLevel(saved, settings.pace);
  const spec = LEVELS[level - 1];
  const viewMs = Math.round(spec.viewMs * paceFactor(settings.pace));
  const clock = createClock();
  const sound = createSound(settings.sound);

  let batch = 0;
  let served = 0;
  let correct = 0;
  let peekLeft = settings.pace === 'relaxed' ? 1 : 0;
  let paused = false;
  let phase: 'orders' | 'serve' | 'done' = 'orders';
  let customers: { id: (typeof CUSTOMERS)[number]; order: Order; served: boolean; changed: boolean; ok?: boolean }[] = [];
  const cup: Order = { sugar: 0, milk: true, size: 'small' };

  const cname = (id: string) => t(`customer_${id}`);
  const sugarText = (n: number) => t(`sugar${n}`);
  const describe = (o: Order) =>
    spec.sizes
      ? t('order', { size: t(o.size), milk: t(o.milk ? 'withMilk' : 'noMilk'), sugar: sugarText(o.sugar) })
      : t('orderNoSize', { milk: t(o.milk ? 'withMilk' : 'noMilk'), sugar: sugarText(o.sugar) });

  function chips(o: Order): HTMLElement {
    const box = el('span', 'cc-chips');
    if (spec.sizes) box.append(chip(SVG[o.size], t(o.size)));
    box.append(chip(o.milk ? SVG.milk : SVG.noMilk, t(o.milk ? 'withMilk' : 'noMilk')));
    box.append(chip(SVG.cube.repeat(o.sugar) || '<span class="cc-zero">0</span>', sugarText(o.sugar)));
    box.setAttribute('aria-hidden', 'true');
    return box;
  }
  function chip(icon: string, text: string): HTMLElement {
    const c = el('span', 'cc-chip');
    c.innerHTML = `<span class="cc-icon">${icon}</span>`;
    c.append(el('span', '', text));
    return c;
  }

  root.replaceChildren();
  const wrap = el('div', 'g cc');
  const row = el('div', 'g-row');
  const cupText = el('span');
  const scoreText = el('span');
  row.append(cupText, scoreText);
  const banner = el('p', 'cc-banner');
  const list = el('ul', 'cc-customers');
  const status = el('p', 'g-status');
  status.setAttribute('role', 'status');

  // Cup builder
  const builder = el('section', 'g-panel cc-builder');
  builder.setAttribute('aria-labelledby', 'cc-builder-title');
  const bTitle = el('h3', 'cc-builder-title', t('makeCup'));
  bTitle.id = 'cc-builder-title';
  function choiceGroup(label: string, options: { value: string; icon: string; text: string }[], onPick: (v: string) => void) {
    const g = el('div', 'cc-group');
    g.setAttribute('role', 'group');
    g.setAttribute('aria-label', label);
    g.append(el('span', 'cc-group-label', label));
    const btns = options.map((o) => {
      const b = button('cc-choice');
      b.dataset.value = o.value;
      b.innerHTML = `<span class="cc-icon">${o.icon}</span>`;
      b.append(el('span', '', o.text));
      b.addEventListener('click', () => {
        if (paused || phase !== 'serve') return;
        onPick(o.value);
        renderBuilder();
      });
      g.append(b);
      return b;
    });
    return { g, btns };
  }
  const sugarGroup = choiceGroup(t('sugarLabel'), [0, 1, 2].map((n) => ({ value: String(n), icon: SVG.cube.repeat(n) || '<span class="cc-zero">0</span>', text: sugarText(n) })), (v) => (cup.sugar = Number(v) as 0 | 1 | 2));
  const milkGroup = choiceGroup(t('milkLabel'), [
    { value: 'yes', icon: SVG.milk, text: t('withMilk') },
    { value: 'no', icon: SVG.noMilk, text: t('noMilk') },
  ], (v) => (cup.milk = v === 'yes'));
  const sizeGroup = choiceGroup(t('sizeLabel'), [
    { value: 'small', icon: SVG.small, text: t('small') },
    { value: 'large', icon: SVG.large, text: t('large') },
  ], (v) => (cup.size = v as Size));
  sizeGroup.g.hidden = !spec.sizes;
  builder.append(bTitle, sugarGroup.g, milkGroup.g, sizeGroup.g, el('p', 'g-sub cc-hint', t('serveHint')));

  const tools = el('div', 'g-tools');
  const peekBtn = button('g-tool', t('peek'));
  tools.append(peekBtn);

  const done = el('section', 'g-panel g-done');
  const doneTitle = el('h3', 'g-title');
  doneTitle.tabIndex = -1;
  const doneList = el('ul', 'cc-review');
  const nextBtn = button('btn btn-primary g-primary');
  done.append(doneTitle, doneList, nextBtn);

  wrap.append(row, banner, list, status, builder, tools, done);
  root.append(wrap);

  function renderBuilder() {
    const mark = (btns: HTMLButtonElement[], v: string) => btns.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.value === v)));
    mark(sugarGroup.btns, String(cup.sugar));
    mark(milkGroup.btns, cup.milk ? 'yes' : 'no');
    mark(sizeGroup.btns, cup.size);
  }

  function resetCup() {
    cup.sugar = 0;
    cup.milk = true;
    cup.size = 'small';
    renderBuilder();
  }

  function renderCounts() {
    cupText.textContent = t('cups', { served, total: TOTAL });
    scoreText.textContent = t('right', { count: correct });
  }

  function renderCustomers(showOrders: boolean, only?: number) {
    list.replaceChildren(...customers.map((c, i) => {
      const li = el('li', 'cc-customer');
      li.dataset.customer = c.id;
      const avatar = el('span', `cc-avatar cc-${c.id}`, cname(c.id).slice(0, 1));
      avatar.setAttribute('aria-hidden', 'true');
      const who = el('span', 'cc-name', cname(c.id));
      li.append(avatar, who);
      const bubble = el('span', 'cc-bubble');
      if (showOrders && (only === undefined || only === i)) {
        bubble.append(chips(c.order));
        Object.assign(bubble.dataset, { sugar: String(c.order.sugar), milk: c.order.milk ? 'yes' : 'no', size: c.order.size });
        li.classList.add('is-speaking');
      } else {
        bubble.hidden = true;
      }
      li.append(bubble);
      if (phase === 'serve') {
        if (c.served) {
          li.classList.add('is-served');
          li.append(el('span', 'g-mark', t('servedMark')));
        } else {
          const b = button('g-tool cc-serve', t('serve', { name: cname(c.id) }));
          b.dataset.serve = c.id;
          b.addEventListener('click', () => serve(i));
          li.append(b);
        }
      }
      return li;
    }));
  }

  // ---- batch flow ----------------------------------------------------------
  function startBatch(b: number) {
    batch = b;
    phase = 'orders';
    wrap.dataset.phase = phase;
    builder.hidden = true;
    tools.hidden = true;
    done.hidden = true;
    list.hidden = false;
    const count = spec.batches[b];
    customers = shuffle([...CUSTOMERS]).slice(0, count).map((id) => ({ id, order: randomOrder(spec.sizes), served: false, changed: false }));
    banner.textContent = t('listen');
    renderCustomers(false);
    let at = 300;
    customers.forEach((c, i) => {
      clock.after(at, () => {
        renderCustomers(true, i);
        status.textContent = t('says', { name: cname(c.id), order: describe(c.order) });
      });
      at += viewMs;
    });
    const changers = shuffle(customers.map((_, i) => i)).slice(0, spec.changes[b] ?? 0);
    for (const i of changers) {
      clock.after(at, () => {
        const { order, attr } = changeOrder(customers[i].order, spec.sizes);
        customers[i].order = order;
        customers[i].changed = true;
        renderCustomers(true, i);
        const value = attr === 'sugar' ? sugarText(order.sugar) : attr === 'milk' ? t(order.milk ? 'withMilk' : 'noMilk') : t(order.size);
        status.textContent = t('changes', { name: cname(customers[i].id), value });
        list.children[i]?.classList.add('is-change');
      });
      at += viewMs;
    }
    clock.after(at, startServe);
  }

  function startServe() {
    phase = 'serve';
    wrap.dataset.phase = phase;
    banner.textContent = t('serveTime');
    builder.hidden = false;
    tools.hidden = peekLeft <= 0;
    resetCup();
    renderCustomers(false);
    status.textContent = t('servePrompt');
    sugarGroup.btns[0].focus();
  }

  function serve(i: number) {
    if (paused || phase !== 'serve') return;
    const c = customers[i];
    if (c.served) return;
    c.served = true;
    served += 1;
    const ok = sameOrder(cup, c.order);
    if (ok) {
      correct += 1;
      sound.play(700);
      status.textContent = t('servedRight', { name: cname(c.id) });
    } else {
      status.textContent = t('servedWrong', { name: cname(c.id), order: describe(c.order) });
    }
    c.ok = ok;
    ctx.progress(Math.min(served + 1, TOTAL), TOTAL);
    renderCounts();
    resetCup();
    renderCustomers(false);
    if (customers.every((x) => x.served)) clock.after(600, endBatch);
    else list.querySelector<HTMLButtonElement>('.cc-serve')?.focus();
  }

  function endBatch() {
    phase = 'done';
    wrap.dataset.phase = phase;
    builder.hidden = true;
    tools.hidden = true;
    list.hidden = true;
    done.hidden = false;
    const okCount = customers.filter((c) => c.ok).length;
    doneTitle.textContent = t('batchResult', { count: okCount, total: customers.length });
    doneList.replaceChildren(...customers.map((c) => {
      const ok = !!c.ok;
      const li = el('li', ok ? 'is-ok' : 'is-off');
      li.append(el('strong', '', `${ok ? '✓' : '✗'} ${cname(c.id)}`), el('span', '', ` ${t('wanted', { order: describe(c.order) })}`));
      return li;
    }));
    nextBtn.textContent = batch === spec.batches.length - 1 ? t('finish') : t('next');
    doneTitle.focus();
  }

  function finish() {
    const next = stepLevel(saved, correct / TOTAL, LEVELS.length);
    storage.set('level', next);
    const tip =
      next > saved ? t(`levelUp${next}`)
      : next < saved ? t('levelDown', { level: next })
      : t('tipLatest');
    ctx.complete({
      score: correct,
      total: TOTAL,
      wentWell: correct === TOTAL ? t('wellAll') : t('wellSome', { count: correct, total: TOTAL }),
      tip,
    });
  }

  peekBtn.addEventListener('click', () => {
    if (paused || phase !== 'serve' || peekLeft <= 0) return;
    peekLeft -= 1;
    tools.hidden = true;
    renderCustomers(true);
    status.textContent = customers.filter((c) => !c.served).map((c) => t('says', { name: cname(c.id), order: describe(c.order) })).join(' ');
    clock.after(2000, () => phase === 'serve' && renderCustomers(false));
  });
  nextBtn.addEventListener('click', () => {
    if (paused) return;
    if (batch < spec.batches.length - 1) startBatch(batch + 1);
    else finish();
  });

  renderBuilder();
  renderCounts();
  ctx.progress(1, TOTAL);
  startBatch(0);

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

export default defineGame({ id: 'chai-counter', version: '1', mount });

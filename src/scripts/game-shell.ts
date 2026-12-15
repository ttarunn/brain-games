// Shared game shell. States: ready → loading → playing ⇄ paused → results.
// loading can also go to error. The shell, not the game, decides what else
// is on screen, so ads can never appear during a round:
//  - <html data-game-state> is "playing" or "paused" during a round, and
//    base.css hides every .ad-slot in those states;
//  - the results ad is only revealed in the results state;
//  - the stage covers the screen and the rest of the page is made inert.
import { gameLoaders } from '../games/registry';
import type { GameInstance, RoundResult } from '../games/types';
import { getPrefs, getProgress, prefersReducedMotion, recordRound, setPrefs } from './prefs';

type State = 'ready' | 'loading' | 'error' | 'playing' | 'paused' | 'results';

interface NextCandidate {
  slug: string;
  name: string;
  group: string;
  skillName: string;
  minutes: string;
  url: string;
}

interface ShellConfig {
  slug: string;
  locale: string;
  group: string;
  related: string[];
  messages: Record<string, string>;
  practice: Record<string, string>;
  candidates: NextCandidate[];
}

function fmt(template: string, vars: Record<string, string | number>, locale: string): string {
  return template.replace(/\{(\w+)\}/g, (_, k: string) => {
    const v = vars[k];
    return typeof v === 'number' ? new Intl.NumberFormat(`${locale}-IN`).format(v) : String(v ?? '');
  });
}

export function initGameShell(shell: HTMLElement): void {
  const configEl = shell.querySelector<HTMLScriptElement>('script[data-shell-config]');
  if (!configEl) return;
  const config = JSON.parse(configEl.textContent ?? '{}') as ShellConfig;
  const m = config.messages;
  const $ = <T extends HTMLElement>(sel: string) => shell.querySelector<T>(sel)!;

  const stage = $<HTMLElement>('[data-stage]');
  const mountEl = $<HTMLElement>('[data-game-mount]');
  const progressEl = $<HTMLElement>('[data-progress]');
  const soundBtn = $<HTMLButtonElement>('[data-sound]');
  const pauseDialog = $<HTMLDialogElement>('[data-pause-dialog]');
  const helpDialog = $<HTMLDialogElement>('[data-help-dialog]');
  const resultsAd = shell.querySelector<HTMLElement>('[data-ad-slot="game-results"]');

  let state: State = 'ready';
  let game: GameInstance | null = null;
  let inerted: Element[] = [];

  shell.dataset.enhanced = 'true';

  // ---- state + page isolation -------------------------------------------
  function setState(next: State): void {
    state = next;
    shell.dataset.state = next;
    const round = next === 'playing' || next === 'paused';
    document.documentElement.dataset.gameState = round ? next : next === 'results' ? 'results' : 'idle';
    if (resultsAd) resultsAd.hidden = next !== 'results';
    if (round) isolate();
    else release();
  }

  /** Make everything outside the stage inert and stop page scrolling. */
  function isolate(): void {
    if (inerted.length) return;
    let node: Element | null = stage;
    while (node && node !== document.body) {
      const parent: Element | null = node.parentElement;
      if (!parent) break;
      for (const sibling of Array.from(parent.children)) {
        if (sibling !== node && !sibling.hasAttribute('inert') && sibling.tagName !== 'SCRIPT') {
          sibling.setAttribute('inert', '');
          inerted.push(sibling);
        }
      }
      node = parent;
    }
    document.documentElement.classList.add('round-active');
  }

  function release(): void {
    for (const el of inerted) el.removeAttribute('inert');
    inerted = [];
    document.documentElement.classList.remove('round-active');
  }

  // ---- loading and starting a round -------------------------------------
  async function start(): Promise<void> {
    destroyGame();
    setState('loading');
    $<HTMLElement>('[data-loading]').focus();
    const loader = gameLoaders[config.slug];
    try {
      if (!loader) throw new Error(`No game registered for "${config.slug}"`);
      const mod = await loader();
      const prefs = getPrefs();
      setState('playing');
      game = mod.mount({
        root: mountEl,
        locale: config.locale,
        pace: prefs.pace,
        reducedMotion: prefersReducedMotion(),
        sound: prefs.sound,
        strings: config.practice,
        onProgress: (current, total) => {
          progressEl.textContent = fmt(m.progress, { current, total }, config.locale);
        },
        onComplete: showResults,
      });
      updateSound();
      stage.focus();
    } catch (error) {
      console.error(error);
      destroyGame();
      setState('error');
      $<HTMLElement>('[data-error] h2, [data-error] h3').setAttribute('tabindex', '-1');
      $<HTMLElement>('[data-error] h2, [data-error] h3').focus();
    }
  }

  function destroyGame(): void {
    game?.destroy();
    game = null;
  }

  // ---- pause / help ------------------------------------------------------
  function pause(): void {
    if (state !== 'playing') return;
    game?.pause();
    setState('paused');
    pauseDialog.showModal();
  }

  function resume(): void {
    if (pauseDialog.open) pauseDialog.close();
    if (state !== 'paused') return;
    setState('playing');
    game?.resume();
    stage.focus();
  }

  function leave(): void {
    if (pauseDialog.open) pauseDialog.close();
    destroyGame();
    setState('ready');
    $<HTMLButtonElement>('[data-play]').focus();
  }

  function openHelp(): void {
    if (state === 'playing') {
      game?.pause();
      setState('paused');
    }
    helpDialog.showModal();
  }

  helpDialog.addEventListener('close', () => {
    if (state === 'paused' && !pauseDialog.open) resume();
  });
  // Esc on the pause dialog means "resume", not "leave".
  pauseDialog.addEventListener('cancel', (e) => { e.preventDefault(); resume(); });

  // ---- sound -------------------------------------------------------------
  function updateSound(): void {
    const on = getPrefs().sound;
    soundBtn.setAttribute('aria-pressed', String(on));
    soundBtn.querySelector('[data-sound-label]')!.textContent = on ? m.soundOn : m.soundOff;
    game?.setSound(on);
  }

  // ---- results + next-game choice ---------------------------------------
  function showResults(result: RoundResult): void {
    destroyGame();
    const previous = recordRound(config.slug, result.score);
    $<HTMLElement>('[data-score]').textContent = fmt(m.score, { score: result.score, total: result.total }, config.locale);
    $<HTMLElement>('[data-went-well]').textContent = result.wentWell;
    $<HTMLElement>('[data-tip]').textContent = result.tip;
    const best = $<HTMLElement>('[data-best]');
    if (previous === undefined) best.textContent = m.firstRound;
    else if (result.score > previous) best.textContent = m.newBest;
    else best.textContent = fmt(m.best, { best: previous }, config.locale);
    renderNext();
    setState('results');
    const heading = $<HTMLElement>('[data-results-title]');
    heading.focus();
    heading.scrollIntoView({ block: 'start', behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
  }

  function renderNext(): void {
    const played = new Set(getProgress().played);
    const others = config.candidates.filter((c) => c.slug !== config.slug);
    const picks: { c: NextCandidate; why: string }[] = [];
    const take = (c: NextCandidate | undefined, why: string) => {
      if (c && !picks.some((p) => p.c.slug === c.slug)) picks.push({ c, why });
    };
    take(others.find((c) => c.group === config.group), m.nextSame);
    const relatedOther = config.related.map((s) => others.find((c) => c.slug === s && c.group !== config.group)).find(Boolean);
    take(relatedOther ?? others.find((c) => c.group !== config.group), m.nextOther);
    take(others.find((c) => !played.has(c.slug) && !picks.some((p) => p.c.slug === c.slug)), m.nextNew);
    // Fill up to three with anything not yet shown.
    for (const c of others) if (picks.length < 3) take(c, c.group === config.group ? m.nextSame : m.nextOther);

    const list = $<HTMLUListElement>('[data-next-list]');
    const none = $<HTMLElement>('[data-next-none]');
    list.replaceChildren();
    none.hidden = picks.length > 0;
    for (const { c, why } of picks) {
      const li = document.createElement('li');
      const a = document.createElement('a');
      a.href = c.url;
      a.className = `next-card skill-${c.group}`;
      const whyEl = document.createElement('span');
      whyEl.className = 'next-why';
      whyEl.textContent = why;
      const name = document.createElement('span');
      name.className = 'next-name';
      name.textContent = c.name;
      const meta = document.createElement('span');
      meta.className = 'next-meta';
      meta.textContent = `${c.skillName}, ${c.minutes}`;
      a.append(whyEl, name, meta);
      li.append(a);
      list.append(li);
    }
  }

  // ---- wiring ------------------------------------------------------------
  $<HTMLButtonElement>('[data-play]').addEventListener('click', start);
  $<HTMLButtonElement>('[data-retry]').addEventListener('click', start);
  $<HTMLButtonElement>('[data-play-again]').addEventListener('click', start);
  $<HTMLButtonElement>('[data-pause]').addEventListener('click', pause);
  $<HTMLButtonElement>('[data-help]').addEventListener('click', openHelp);
  $<HTMLButtonElement>('[data-resume]').addEventListener('click', resume);
  $<HTMLButtonElement>('[data-restart]').addEventListener('click', () => { if (pauseDialog.open) pauseDialog.close(); start(); });
  $<HTMLButtonElement>('[data-leave]').addEventListener('click', leave);
  $<HTMLButtonElement>('[data-help-close]').addEventListener('click', () => helpDialog.close());
  soundBtn.addEventListener('click', () => { setPrefs({ sound: !getPrefs().sound }); updateSound(); });
  $<HTMLButtonElement>('[data-change-settings]').addEventListener('click', () => {
    const settings = document.getElementById('game-settings') as HTMLDetailsElement | null;
    if (!settings) return;
    settings.open = true;
    settings.scrollIntoView({ block: 'start', behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
    settings.querySelector('summary')?.focus();
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && state === 'playing') { e.preventDefault(); pause(); }
  });
  // Pause automatically if the player switches apps or locks the phone.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && state === 'playing') pause();
  });

  shell.addEventListener('prefs-changed', updateSound);

  updateSound();
  setState('ready');
}

export function initGameSettings(form: HTMLFormElement): void {
  const prefs = getPrefs();
  const pace = form.querySelector<HTMLInputElement>(`input[name="pace"][value="${prefs.pace}"]`);
  if (pace) pace.checked = true;
  for (const name of ['sound', 'reducedMotion', 'largeText'] as const) {
    const input = form.querySelector<HTMLInputElement>(`input[name="${name}"]`);
    if (input) input.checked = prefs[name];
  }
  form.addEventListener('change', () => {
    const data = new FormData(form);
    setPrefs({
      pace: (data.get('pace') as 'relaxed' | 'standard' | 'brisk') ?? 'standard',
      sound: data.get('sound') === 'on',
      reducedMotion: data.get('reducedMotion') === 'on',
      largeText: data.get('largeText') === 'on',
    });
    // Keep the controls-bar sound button in step with this switch.
    document.querySelectorAll<HTMLElement>('[data-game-shell]').forEach((s) => s.dispatchEvent(new CustomEvent('prefs-changed')));
  });
}

// Game shell (DOM side). The RoundController (src/games/framework/round.ts)
// owns the round: state, timing, progress and events. This file renders its
// state and wires the shared controls:
//   instructions (help) · start · pause · resume · restart · exit (leave)
//   · completion (results) · replay · next-game choice.
//
// Ads can never appear during a round: <html data-game-state> is "playing" or
// "paused" during a round and base.css hides every .ad-slot in those states,
// and the stage covers the screen with the rest of the page made inert.
// The only ad between games is the optional break (./ad-break.ts), shown
// after the player chooses Play again or a next game from the results.
import { registrationFor } from '../games/registry';
import { RoundController, type RoundState } from '../games/framework/round';
import { createProgressStore } from '../games/framework/progress';
import { createFormatters, createTranslator, type Messages } from '../games/framework/i18n';
import { pickNextGames, type NextCandidate } from '../games/framework/next-games';
import type { GameMeta } from '../games/framework/types';
import { gameSettings, getPrefs, prefersReducedMotion, setPrefs } from './prefs';
import { withAdBreak } from './ad-break';

interface ShellConfig {
  locale: string;
  meta: GameMeta;
  related: string[];
  shell: Messages;
  gameUi: Messages;
  candidates: NextCandidate[];
}

export function initGameShell(shell: HTMLElement): RoundController | undefined {
  const configEl = shell.querySelector<HTMLScriptElement>('script[data-shell-config]');
  if (!configEl) return;
  const config = JSON.parse(configEl.textContent ?? '{}') as ShellConfig;
  const t = createTranslator(config.locale, config.shell);
  const format = createFormatters(config.locale);
  const $ = <T extends HTMLElement>(sel: string) => shell.querySelector<T>(sel)!;

  const stage = $<HTMLElement>('[data-stage]');
  const progressEl = $<HTMLElement>('[data-progress]');
  const soundBtn = $<HTMLButtonElement>('[data-sound]');
  const pauseDialog = $<HTMLDialogElement>('[data-pause-dialog]');
  const helpDialog = $<HTMLDialogElement>('[data-help-dialog]');
  const breakDialog = shell.querySelector<HTMLDialogElement>('[data-ad-break]');
  const errorHeading = $<HTMLElement>('[data-error] h3');

  const registration = registrationFor(config.meta.id);
  const progress = createProgressStore();
  const controller = new RoundController({
    meta: config.meta,
    locale: config.locale,
    registration: registration ?? {
      module: config.meta.id,
      standIn: false,
      load: () => Promise.reject(new Error(`No game registered for "${config.meta.id}"`)),
    },
    mountEl: $<HTMLElement>('[data-game-mount]'),
    messages: config.gameUi,
    settings: gameSettings,
    progress,
  });

  // ---- slow, interrupted and offline connections -------------------------
  // Fetch the game's code before the tap when the connection allows: once the
  // page has loaded and the phone is idle, or as soon as a finger or focus
  // lands on Play. With Data Saver or a 2G connection only the touch counts.
  let warmed = false;
  const warm = () => {
    if (warmed || !registration) return;
    warmed = true;
    registration.load().catch(() => (warmed = false));
  };
  const connection = (navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }).connection;
  const frugal = !!connection?.saveData || /(^|-)2g$/.test(connection?.effectiveType ?? '');
  if (!frugal) {
    const idle = (cb: () => void) => ('requestIdleCallback' in window ? requestIdleCallback(cb, { timeout: 4000 }) : setTimeout(cb, 1500));
    if (document.readyState === 'complete') idle(warm);
    else addEventListener('load', () => idle(warm), { once: true });
  }
  const playBtn = $<HTMLButtonElement>('[data-play]');
  for (const type of ['pointerdown', 'focus']) playBtn.addEventListener(type, warm, { once: true, passive: true });

  // A slow load says so after a few seconds; an error says when the phone is
  // offline, and the game retries on its own when the connection returns.
  const loadingText = $<HTMLElement>('[data-loading-text]');
  const errorText = $<HTMLElement>('[data-error] p');
  let slowTimer = 0;
  controller.onState((state) => {
    clearTimeout(slowTimer);
    if (state === 'loading') {
      loadingText.textContent = t('loading');
      slowTimer = window.setTimeout(() => (loadingText.textContent = t('loadingSlow')), 6000);
    }
    if (state === 'error') errorText.textContent = t(navigator.onLine ? 'errorText' : 'errorOffline');
  });
  addEventListener('online', () => {
    if (controller.state === 'error') void controller.start();
  });

  shell.dataset.enhanced = 'true';
  shell.dataset.standIn = String(!!registration?.standIn);
  let inerted: Element[] = [];

  // ---- render state ------------------------------------------------------
  controller.onState((state, previous) => {
    shell.dataset.state = state;
    const round = state === 'playing' || state === 'paused';
    document.documentElement.dataset.gameState = round ? state : state === 'results' ? 'results' : 'idle';
    if (round) isolate();
    else release();

    if (state === 'paused' && !pauseDialog.open && !helpDialog.open) pauseDialog.showModal();
    if (state !== 'paused' && pauseDialog.open) pauseDialog.close();

    if (state === 'loading') $<HTMLElement>('[data-loading]').focus();
    if (state === 'playing' && previous === 'loading') {
      progressEl.textContent = '';
      updateSound();
      stage.focus();
    }
    if (state === 'error') {
      errorHeading.setAttribute('tabindex', '-1');
      errorHeading.focus();
    }
    if (state === 'results') renderResults();
    if (state === 'ready' && previous !== 'ready') $<HTMLButtonElement>('[data-play]').focus();
  });

  controller.onProgress((current, total) => {
    progressEl.textContent = t('progress', { current, total });
  });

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

  // ---- sound -------------------------------------------------------------
  function updateSound(): void {
    const on = getPrefs().sound;
    soundBtn.setAttribute('aria-pressed', String(on));
    $<HTMLElement>('[data-sound-label]').textContent = on ? t('soundOn') : t('soundOff');
    controller.setSound(on);
  }

  // ---- results + next-game choice ---------------------------------------
  function renderResults(): void {
    const s = controller.summary;
    if (!s) return;
    $<HTMLElement>('[data-score]').textContent = t('score', { score: s.result.score, total: s.result.total });
    $<HTMLElement>('[data-best]').textContent = s.firstCompletion
      ? t('firstRound')
      : s.personalBest
        ? t('newBest')
        : t('best', { best: s.previousBest ?? s.result.score });
    $<HTMLElement>('[data-time]').textContent = t('time', { time: format.duration(s.activeMs) });
    $<HTMLElement>('[data-visit-rounds]').textContent = t('roundsThisVisit', { count: s.roundsThisVisit });
    const feedback: [string, string | undefined][] = [
      ['[data-went-well]', s.result.wentWell],
      ['[data-tip]', s.result.tip],
    ];
    for (const [sel, text] of feedback) {
      const dd = $<HTMLElement>(sel);
      dd.textContent = text ?? '';
      dd.parentElement!.hidden = !text;
    }
    renderNext();
    // Scroll the whole game area into view (its scroll-margin clears the sticky
    // header, so the emblem and score are never hidden), then focus the heading.
    shell.scrollIntoView({ block: 'start', behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
    $<HTMLElement>('[data-results-title]').focus({ preventScroll: true });
  }

  function renderNext(): void {
    const picks = pickNextGames({
      currentId: config.meta.id,
      currentSkill: config.meta.skill,
      related: config.related,
      candidates: config.candidates,
      played: progress.playedIds(),
    });
    const list = $<HTMLUListElement>('[data-next-list]');
    list.replaceChildren();
    $<HTMLElement>('[data-next-none]').hidden = picks.length > 0;
    const slotLabel = { same_skill: t('nextSame'), other_skill: t('nextOther'), new_to_you: t('nextNew') };
    picks.forEach(({ candidate: c, slot }, i) => {
      const li = document.createElement('li');
      const a = document.createElement('a');
      a.href = c.url;
      a.className = `next-card skill-${c.skill}`;
      a.dataset.nextGame = c.id;
      a.addEventListener('click', (e) => {
        controller.selectNext(c.id, slot, i + 1);
        // Let "open in new tab" and similar work normally.
        if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
        e.preventDefault();
        withAdBreak(breakDialog, controller.summary?.roundsThisVisit ?? 0, () => window.location.assign(c.url));
      });
      const parts: [string, string][] = [
        ['next-why', slotLabel[slot]],
        ['next-name', c.name],
        ['next-meta', `${c.skillName}, ${c.minutes}`],
      ];
      for (const [cls, text] of parts) {
        const span = document.createElement('span');
        span.className = cls;
        span.textContent = text;
        a.append(span);
      }
      li.append(a);
      list.append(li);
    });
  }

  // ---- wiring ------------------------------------------------------------
  const on = (sel: string, fn: () => void) => $<HTMLButtonElement>(sel).addEventListener('click', fn);
  on('[data-play]', () => void controller.start());
  on('[data-retry]', () => void controller.start());
  on('[data-play-again]', () =>
    withAdBreak(breakDialog, controller.summary?.roundsThisVisit ?? 0, () => void controller.start()));
  on('[data-pause]', () => controller.pause());
  on('[data-resume]', () => controller.resume());
  on('[data-restart]', () => void controller.restart());
  on('[data-leave]', () => controller.exit());
  on('[data-exit-results]', () => controller.exit());
  on('[data-error-exit]', () => controller.exit());
  on('[data-help]', () => {
    // Open help first so the pause sheet doesn't also appear.
    helpDialog.showModal();
    controller.pause();
  });
  on('[data-help-close]', () => helpDialog.close());
  helpDialog.addEventListener('close', () => {
    if (controller.state === 'paused') controller.resume();
  });
  // Esc on the pause dialog means "resume", not "leave".
  pauseDialog.addEventListener('cancel', (e) => {
    e.preventDefault();
    controller.resume();
  });
  soundBtn.addEventListener('click', () => {
    setPrefs({ sound: !getPrefs().sound });
    updateSound();
  });
  shell.addEventListener('prefs-changed', updateSound);
  on('[data-change-settings]', () => {
    const settings = document.getElementById('game-settings') as HTMLDetailsElement | null;
    if (!settings) return;
    settings.open = true;
    settings.scrollIntoView({ block: 'start', behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
    settings.querySelector('summary')?.focus();
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && controller.state === 'playing') {
      e.preventDefault();
      controller.pause();
    }
  });
  // Pause automatically if the player switches apps or locks the phone.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) controller.pause();
  });
  // Leaving the page abandons an open round and ends the session.
  window.addEventListener('pagehide', () => controller.pageExit());
  // Coming back via the back button restores the page from cache: new session.
  window.addEventListener('pageshow', (e) => {
    if (e.persisted) {
      controller.newSession();
      controller.exit();
    }
  });

  updateSound();
  shell.dataset.state = controller.state as RoundState;
  return controller;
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

// Small helpers shared by game modules. No framework logic lives here: the
// shell and round controller own state, events and progress.

/** Create an element with an optional class and text. */
export function el<K extends keyof HTMLElementTagNameMap>(tag: K, className?: string, text?: string): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

/** A button with type="button". */
export function button(className: string, text?: string): HTMLButtonElement {
  const b = el('button', className, text);
  b.type = 'button';
  return b;
}

/**
 * Pause-aware timers. Everything scheduled here freezes on pause() and
 * continues on resume(), so memorise phases and playback never run on while
 * the game is paused. frame() drives animation with dt in milliseconds.
 */
export function createClock() {
  interface Timer { fn: () => void; due: number; handle: number }
  const timers = new Map<number, Timer>();
  let nextId = 1;
  let paused = false;
  let active = 0; // active milliseconds since creation
  let resumedAt = performance.now();
  let frameCb: ((dt: number) => void) | null = null;
  let raf = 0;
  let lastFrame = 0;

  const now = () => active + (paused ? 0 : performance.now() - resumedAt);

  function arm(id: number, t: Timer) {
    t.handle = window.setTimeout(() => {
      timers.delete(id);
      t.fn();
    }, Math.max(0, t.due - now()));
  }

  function loop(ts: number) {
    if (!frameCb || paused) return;
    const dt = lastFrame ? Math.min(100, ts - lastFrame) : 16;
    lastFrame = ts;
    frameCb(dt);
    raf = requestAnimationFrame(loop);
  }

  return {
    now,
    /** Run fn after ms of active (unpaused) time. Returns an id for cancel(). */
    after(ms: number, fn: () => void): number {
      const id = nextId++;
      const t: Timer = { fn, due: now() + ms, handle: 0 };
      timers.set(id, t);
      if (!paused) arm(id, t);
      return id;
    },
    cancel(id: number) {
      const t = timers.get(id);
      if (t) window.clearTimeout(t.handle);
      timers.delete(id);
    },
    cancelAll() {
      for (const t of timers.values()) window.clearTimeout(t.handle);
      timers.clear();
    },
    /** Animation callback with dt (ms); stops while paused. */
    frame(cb: ((dt: number) => void) | null) {
      frameCb = cb;
      cancelAnimationFrame(raf);
      lastFrame = 0;
      if (cb && !paused) raf = requestAnimationFrame(loop);
    },
    pause() {
      if (paused) return;
      active = now();
      paused = true;
      for (const t of timers.values()) window.clearTimeout(t.handle);
      cancelAnimationFrame(raf);
    },
    resume() {
      if (!paused) return;
      paused = false;
      resumedAt = performance.now();
      for (const [id, t] of timers) arm(id, t);
      if (frameCb) {
        lastFrame = 0;
        raf = requestAnimationFrame(loop);
      }
    },
    get paused() {
      return paused;
    },
    destroy() {
      this.cancelAll();
      cancelAnimationFrame(raf);
      frameCb = null;
    },
  };
}
export type Clock = ReturnType<typeof createClock>;

/** Optional soft tones. Silent unless the player turned sound on. */
export function createSound(initiallyOn: boolean) {
  let on = initiallyOn;
  let audio: AudioContext | null = null;
  return {
    set(value: boolean) {
      on = value;
    },
    play(freq: number, ms = 180, volume = 0.07) {
      if (!on) return;
      try {
        audio ??= new AudioContext();
        const t0 = audio.currentTime;
        const osc = audio.createOscillator();
        const gain = audio.createGain();
        osc.type = 'sine';
        osc.frequency.value = freq;
        gain.gain.setValueAtTime(volume, t0);
        gain.gain.exponentialRampToValueAtTime(0.0001, t0 + ms / 1000);
        osc.connect(gain).connect(audio.destination);
        osc.start(t0);
        osc.stop(t0 + ms / 1000 + 0.02);
      } catch {
        /* sound is optional */
      }
    },
    close() {
      void audio?.close();
      audio = null;
    },
  };
}

/**
 * Next level from the share of a round done well (0–1): step up at 80% or
 * better, down at 40% or worse, otherwise stay. One level at a time.
 */
export function stepLevel(level: number, ratio: number, max: number): number {
  if (ratio >= 0.8) return Math.min(max, level + 1);
  if (ratio <= 0.4) return Math.max(1, level - 1);
  return level;
}

export function clampLevel(level: unknown, max: number): number {
  const n = Math.round(Number(level));
  return Number.isFinite(n) ? Math.min(max, Math.max(1, n)) : 1;
}

/** Relaxed pace plays one level gentler; the saved level is unchanged. */
export function playLevel(saved: number, pace: string): number {
  return pace === 'relaxed' ? Math.max(1, saved - 1) : saved;
}

export function shuffle<T>(items: T[], rng: () => number = Math.random): T[] {
  const a = [...items];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export function pick<T>(items: readonly T[], rng: () => number = Math.random): T {
  return items[Math.floor(rng() * items.length)];
}

/** Pace multiplier for show/playback times: Relaxed slower, Brisk faster. */
export function paceFactor(pace: string): number {
  return pace === 'relaxed' ? 1.35 : pace === 'brisk' ? 0.8 : 1;
}

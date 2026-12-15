// Practice round: a stand-in until each real game is built. It exists only
// to exercise the shell (progress, pause, help, results, replay, next game).
// Six diamonds; tap the glowing one. Fully keyboard and screen-reader usable.
import type { GameContext, GameInstance, GameModule } from './types';

const TOTAL = 6;

function fill(template: string, n: number): string {
  return template.replace('{n}', String(n));
}

export function mount(ctx: GameContext): GameInstance {
  const { root, strings } = ctx;
  let found = 0;
  let firstTry = 0;
  let missedThis = false;
  let misses = 0;
  let lit = -1;
  let paused = false;

  root.innerHTML = '';
  const notice = document.createElement('p');
  notice.className = 'practice-notice';
  notice.textContent = strings.notice;
  const prompt = document.createElement('p');
  prompt.className = 'practice-prompt';
  prompt.id = 'practice-prompt';
  prompt.textContent = strings.prompt;
  const grid = document.createElement('div');
  grid.className = 'practice-grid';
  grid.setAttribute('role', 'group');
  grid.setAttribute('aria-labelledby', 'practice-prompt');

  const buttons: HTMLButtonElement[] = [];
  for (let i = 0; i < TOTAL; i++) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'practice-target';
    b.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2 22 12 12 22 2 12Z"/></svg>';
    b.addEventListener('click', () => onTap(i));
    buttons.push(b);
    grid.append(b);
  }
  root.append(notice, prompt, grid);

  function label(): void {
    buttons.forEach((b, i) => {
      const isLit = i === lit;
      b.classList.toggle('is-lit', isLit);
      b.setAttribute('aria-label', fill(isLit ? strings.targetLit : strings.target, i + 1));
    });
  }

  function next(): void {
    let pick = lit;
    while (pick === lit) pick = Math.floor(Math.random() * TOTAL);
    lit = pick;
    missedThis = false;
    label();
  }

  function onTap(i: number): void {
    if (paused) return;
    if (i === lit) {
      found += 1;
      if (!missedThis) firstTry += 1;
      ctx.onProgress(Math.min(found + 1, TOTAL), TOTAL);
      if (found >= TOTAL) {
        ctx.onComplete({
          score: firstTry,
          total: TOTAL,
          wentWell: misses === 0 ? strings.wentWell : strings.wentWellMisses,
          tip: strings.tip,
        });
        return;
      }
      next();
      // Keep keyboard users on the new target.
      if (document.activeElement && grid.contains(document.activeElement)) buttons[lit].focus();
    } else {
      misses += 1;
      missedThis = true;
      buttons[i].classList.add('is-miss');
      window.setTimeout(() => buttons[i].classList.remove('is-miss'), 300);
    }
  }

  ctx.onProgress(1, TOTAL);
  next();

  return {
    pause() { paused = true; },
    resume() { paused = false; },
    setSound() { /* the practice round has no sounds */ },
    destroy() { root.innerHTML = ''; },
  };
}

const module: GameModule = { mount };
export default module;

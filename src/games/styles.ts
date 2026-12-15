// Game styles travel with the game's own code. Each game module imports its
// CSS as a string (`import css from './x.css?inline'`) and adds it here when
// the module loads, i.e. only after the player taps Play (or the shell
// prefetches it). A plain `import './x.css'` would be hoisted by Astro into
// every page of the site.
const added = new Set<string>();

export function addStyles(id: string, css: string): void {
  if (added.has(id) || typeof document === 'undefined') return;
  added.add(id);
  const style = document.createElement('style');
  style.dataset.gameStyles = id;
  style.textContent = css;
  document.head.append(style);
}

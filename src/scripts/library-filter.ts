// Library filters. Runs entirely in the browser and never changes the URL,
// so filters don't create extra indexable pages (skill pages do that job).
// Without JavaScript the form stays hidden and every game is listed.

function formatCount(el: HTMLElement, count: number): string {
  const locale = el.dataset.locale ?? 'en';
  const messages = JSON.parse(el.dataset.messages ?? '{}') as Record<string, string>;
  const category = new Intl.PluralRules(locale).select(count);
  const template = messages[category] ?? messages.other ?? '{count}';
  return template.replace('{count}', new Intl.NumberFormat(`${locale}-IN`).format(count));
}

export function initLibraryFilters(): void {
  const form = document.querySelector<HTMLFormElement>('[data-library-filters]');
  if (!form) return;
  const count = form.querySelector<HTMLElement>('[data-filter-count]');
  const empty = document.getElementById('library-empty');
  const groups = Array.from(document.querySelectorAll<HTMLElement>('[data-filter-group]'));
  const ads = Array.from(document.querySelectorAll<HTMLElement>('.ad-slot'));
  form.hidden = false;

  function apply(): void {
    const data = new FormData(form!);
    const skill = String(data.get('skill') ?? 'all');
    const length = String(data.get('length') ?? 'all');
    const lang = String(data.get('lang') ?? 'all');
    let shown = 0;

    for (const group of groups) {
      let visibleInGroup = 0;
      for (const item of group.querySelectorAll<HTMLElement>('[data-filter-item]')) {
        const card = item.querySelector<HTMLElement>('[data-game-card]');
        if (!card) continue;
        const match =
          (skill === 'all' || card.dataset.skill === skill) &&
          (length === 'all' || card.dataset.length === length) &&
          (lang === 'all' || (card.dataset.langs ?? '').split(' ').includes(lang));
        item.hidden = !match;
        if (match) visibleInGroup += 1;
      }
      group.hidden = visibleInGroup === 0;
      shown += visibleInGroup;
    }

    // An ad slot stays only between two visible groups, so it is never the
    // first thing under the filters and never next to the empty state.
    for (const ad of ads) {
      const before = groups.some((g) => !g.hidden && (g.compareDocumentPosition(ad) & Node.DOCUMENT_POSITION_FOLLOWING));
      const after = groups.some((g) => !g.hidden && (ad.compareDocumentPosition(g) & Node.DOCUMENT_POSITION_FOLLOWING));
      ad.hidden = !(before && after);
    }

    if (empty) empty.hidden = shown > 0;
    if (count) count.textContent = formatCount(count, shown);
  }

  form.addEventListener('change', apply);
  form.addEventListener('submit', (e) => e.preventDefault());
  document.querySelector('[data-filter-clear]')?.addEventListener('click', () => {
    form.reset();
    apply();
    form.querySelector<HTMLInputElement>('input[name="skill"]')?.focus();
  });
  apply();
}

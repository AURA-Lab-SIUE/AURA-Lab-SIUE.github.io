/**
 * The front page's project filter. Without scripts the page shows every project
 * and the four hero words are plain links to their groups; this turns the words
 * into the filter and reveals the button bar. Each choice is a history entry
 * (/#users), so Back undoes it and a filtered view can be linked to.
 *
 * Markup contract (src/pages/index.astro):
 *   [data-filter-root]            the section, with an id
 *   [data-filter-bar] button      data-question="" is All
 *   [data-group="avatars"]        a group, holding li[data-asks="avatars affect"]
 *   [data-hero-word="avatars"]    a hero link
 *
 * `go` changes the address: the page passes the router's navigate().
 */
export function initQuestionFilter(go: (hash: string) => void, doc: Document = document): void {
  const root = doc.querySelector<HTMLElement>('[data-filter-root]');
  if (!root || root.dataset.wired) return;
  root.dataset.wired = '1';

  const get = (sel: string) => root.querySelector<HTMLElement>(sel)!;
  const title = get('[data-filter-title]');
  const question = get('[data-filter-question]');
  const status = get('[data-filter-status]');
  const showAll = get('[data-filter-all]');
  const bar = get('[data-filter-bar]');
  const box = get('[data-groups]');
  const buttons = [...bar.querySelectorAll<HTMLButtonElement>('button')];
  const groups = [...box.querySelectorAll<HTMLElement>('[data-group]')];
  const total = box.querySelectorAll('li').length;
  const allTitle = title.textContent;
  const allStatus = status.textContent;
  const buttonFor = (key: string) => buttons.find((b) => b.dataset.question === key)!;

  function show(key: string) {
    let shown = 0;
    // The chosen question's own group comes first; the rest keep page order.
    const chosen = groups.filter((g) => g.dataset.group === key);
    box.append(...chosen, ...groups.filter((g) => !chosen.includes(g)));
    for (const g of groups) {
      let inGroup = 0;
      for (const row of g.querySelectorAll<HTMLElement>('li')) {
        row.hidden = key !== '' && !row.dataset.asks!.split(' ').includes(key);
        if (!row.hidden) inGroup += 1;
      }
      g.hidden = inGroup === 0;
      shown += inGroup;
    }
    box.classList.toggle('filtered', key !== '');
    for (const b of buttons) b.setAttribute('aria-pressed', String(b.dataset.question === key));

    const word = buttonFor(key).textContent!.trim();
    title.textContent = key ? word : allTitle;
    question.textContent = key ? chosen[0].querySelector('[data-group-question]')!.textContent : '';
    question.hidden = !key;
    showAll.hidden = !key;
    status.textContent = key ? `Showing the ${shown} of ${total} projects that ask about ${word}.` : allStatus;
  }

  const win = doc.defaultView!;
  const fromAddress = () => {
    const key = win.location.hash.slice(1);
    return groups.some((g) => g.dataset.group === key) ? key : '';
  };
  // Choices are hash changes, so the router moves within the page instead of
  // fetching it again. "All" is #research, the section itself.
  function choose(key: string) {
    if (key !== fromAddress()) go(`#${key || root!.id}`);
    show(key);
    root!.scrollIntoView();
    // The address change clears focus; put it on the choice just made.
    buttonFor(key).focus({ preventScroll: true });
  }
  win.addEventListener('popstate', () => { if (root.isConnected) show(fromAddress()); });

  for (const b of buttons) b.addEventListener('click', () => choose(b.dataset.question!));
  showAll.addEventListener('click', () => choose(''));
  for (const a of doc.querySelectorAll<HTMLElement>('[data-hero-word]')) {
    a.addEventListener('click', (e) => {
      e.preventDefault();
      choose(a.dataset.heroWord!);
    });
  }
  bar.hidden = false;
  if (fromAddress()) { show(fromAddress()); root.scrollIntoView(); }
}

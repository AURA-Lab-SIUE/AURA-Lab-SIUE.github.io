/**
 * Repairs for the FST 101 slide decks, made in dist/ after the build. The decks are Marp exports whose
 * source is not in this repository, so a repair written into public/ would be lost at the next export.
 *
 *   1. Each deck also becomes an ordinary page, wkN-page.html. A slide is scaled to fit the window, so
 *      browser zoom does not make its text larger (WCAG 1.4.4); on the page it does.
 *   2. The letters F, O, and P no longer act by themselves (WCAG 2.1.4: speech input can press them by
 *      accident). The same three actions are buttons on the slide bar, which Tab now reaches.
 *   3. Bold text in a table header takes the header's color; gold on orange was 2.9:1 (WCAG 1.4.3).
 *   4. The frame that holds the slide overview has a name (WCAG 4.1.2).
 *   5. A photo with no words beside it gets a description (WCAG 1.1.1). Add to PHOTOS when one is new:
 *      the build stops on a photo that has neither.
 */
import { readdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { JSDOM } from 'jsdom';

const DECKS = path.join(process.cwd(), 'dist', 'fst101', 'decks');

const PHOTOS = {
  'wk2.html#1': '', // the credit line on the slide says what the photo shows
  'wk5.html#1': 'A student walking across a paved plaza while reading from sheets of paper, with people talking in small groups behind.',
};

const DECK_HEAD = `<style>
section thead th strong { color: inherit !important; }
.bespoke-marp-osc:focus-within { opacity: 1 !important; }
.bespoke-marp-osc > button:focus-visible { outline: 3px solid #fff !important; outline-offset: 3px; opacity: 1 !important; }
.read-as-page { position: fixed; z-index: 10; top: 8px; left: 8px; padding: 10px 14px; background: #fff; color: #1b2430;
  font: 600 16px/1.3 system-ui, sans-serif; border: 2px solid #1b2430; border-radius: 6px; text-decoration: underline; }
.read-as-page:focus-visible { outline: 3px solid #e8b25e; outline-offset: 2px; }
@media (min-width: 961px) { .read-as-page:not(:focus) { clip-path: inset(50%); width: 1px; height: 1px; overflow: hidden; padding: 0; border: 0; } }
@media (max-width: 400px) { .bespoke-marp-parent > .bespoke-marp-osc { padding-inline: 4px !important; max-width: 100%; }
  .bespoke-marp-parent > .bespoke-marp-osc > [data-bespoke-marp-osc=page] { width: 100px !important; min-width: 0 !important; font-size: 13px !important; } }
.deck-preview .read-as-page { display: none; }
@media print { .read-as-page { display: none; } }
</style>
<script>
/* Marp loads this same file in the presenter view, its slide previews, and the overview: no link on those. */
if (window.self !== window.top || /[?&]view=/.test(location.search)) document.documentElement.classList.add('deck-preview');
/* Runs before the deck's own keys: a single letter, number, or sign does nothing by itself. */
window.addEventListener('keydown', function (e) {
  if (e.key.length === 1 && e.key !== ' ' && !e.ctrlKey && !e.altKey && !e.metaKey) e.stopImmediatePropagation();
}, true);
/* The overview opens in a frame that Marp gives no name (WCAG 4.1.2). */
new MutationObserver(function () {
  document.querySelectorAll('iframe:not([title])').forEach(function (f) { f.title = 'Slide overview'; });
}).observe(document.documentElement, { childList: true, subtree: true });
</script>`;

const PAGE_CSS = `:root { --ink:#1b2430; --panel:#222d3d; --line:#7d8ba3; --text:#eef2f7; --dim:#b9c4d4; --gold:#e8b25e; }
* { box-sizing: border-box; }
body { margin: 0; padding: 1.5rem 1.25rem 4rem; background: var(--ink); color: var(--text); font: 1.125rem/1.6 "Segoe UI", system-ui, sans-serif; overflow-wrap: break-word; }
main, nav { max-width: 46rem; margin: 0 auto; }
nav a { margin-right: 1.5rem; }
a { color: var(--gold); }
a:focus-visible { outline: 3px solid var(--gold); outline-offset: 3px; }
h1 { font-size: 2rem; line-height: 1.2; }
h2 { font-size: 1.5rem; line-height: 1.25; margin: 0 0 .5rem; }
main > section { border-top: 1px solid var(--line); padding: 1.5rem 0; }
.kicker, .number { color: var(--gold); font-weight: 700; margin: 0 0 .25rem; }
.sub { color: var(--dim); font-size: 1.2rem; margin: 0 0 .75rem; }
.credit { color: var(--dim); }
blockquote { margin: 1rem 0; padding-left: 1rem; border-left: 4px solid var(--gold); }
.wide { overflow-x: auto; }
table { border-collapse: collapse; }
th, td { border: 1px solid var(--line); padding: .5rem .7rem; text-align: left; vertical-align: top; }
th { background: var(--panel); }
img { max-width: 100%; height: auto; background: #fff; }`;

const escapeHtml = (s) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

/** The slides of one deck, each as the inside of a section on an ordinary page. */
export function readingPage(html, deck) {
  const doc = new JSDOM(html).window.document;
  const title = doc.title;
  const slides = [...doc.querySelectorAll('svg[data-marpit-svg]')].map((svg, i) => {
    const slide = svg.querySelector('section[id]');
    slide.querySelectorAll('footer, script, style').forEach((e) => e.remove());
    slide.querySelectorAll('marp-auto-scaling').forEach((e) => e.replaceWith(...e.childNodes));
    const swap = (from, to, cls) => slide.querySelectorAll(from).forEach((e) => {
      const n = doc.createElement(to);
      if (cls) n.className = cls;
      n.innerHTML = e.innerHTML;
      e.replaceWith(n);
    });
    // On a slide, h3 is the small line above the title and h2 is the line under it. A slide with no h1 keeps its first heading.
    if (!slide.querySelector('h1')) swap(slide.querySelector('h2') ? 'h2' : 'h3', 'h1');
    swap('h3', 'p', 'kicker');
    swap('h2', 'p', 'sub');
    swap('h1', 'h2');
    slide.querySelectorAll('[style]').forEach((e) => e.removeAttribute('style'));
    slide.querySelectorAll('[id]').forEach((e) => e.removeAttribute('id'));
    slide.querySelectorAll('table').forEach((t) => {
      // A table used only for layout exports an empty header row; a corner cell with no text is not a header.
      if (t.tHead && !t.tHead.textContent.trim()) t.tHead.remove();
      t.querySelectorAll('th').forEach((h) => { if (!h.textContent.trim() && !h.querySelector('img')) h.replaceWith(doc.createElement('td')); });
      const box = doc.createElement('div');
      box.className = 'wide';
      box.tabIndex = 0;
      box.setAttribute('role', 'group');
      box.setAttribute('aria-label', `Table on slide ${i + 1}`);
      t.before(box);
      box.append(t);
    });
    const photo = PHOTOS[`${deck}#${slide.id}`];
    const note = photo ? `<p class="credit">Photo: ${escapeHtml(photo)}</p>` : '';
    return `<section>\n<p class="number">Slide ${i + 1}</p>\n${slide.innerHTML.trim()}\n${note}</section>`;
  });
  return `<!doctype html>
<html lang="en-US">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(title)}: the slides as a page - FST 101 - AURA Lab</title>
<meta name="robots" content="noindex">
<style>${PAGE_CSS}</style>
</head>
<body>
<nav aria-label="FST 101 slides"><a href="${deck}">Slides</a><a href="index.html">All weeks</a></nav>
<main>
<h1>${escapeHtml(title)}</h1>
${slides.join('\n')}
</main>
</body>
</html>
`;
}

/** The deck itself, with the repairs in place. Throws when the export no longer looks as expected. */
export function repairDeck(html, deck) {
  const must = (ok, what) => { if (!ok) throw new Error(`${deck}: ${what}. Check scripts/fst-decks.mjs against the new export.`); };
  let out = html;
  let buttons = 0;
  out = out.replace(/(<button data-bespoke-marp-osc="[^"]+") tabindex="-1"( title="[^"(]+?) \([a-z]\)"/g, (_, a, b) => { buttons += 1; return `${a}${b}"`; });
  must(buttons === 3, `found ${buttons} of the 3 slide bar buttons that have a letter key`);
  let photos = 0;
  out = out.replace(/<figure style="background-image:url\((?:(?!<section id=)[\s\S])*?<section id="(\d+)"/g, (block, id) => {
    photos += 1;
    const label = PHOTOS[`${deck}#${id}`];
    must(label !== undefined, `the photo on slide ${id} has no description`);
    return label ? block.replace('<figure ', `<figure role="img" aria-label="${escapeHtml(label)}" `) : block;
  });
  must(photos === (html.match(/<figure style="background-image/g) ?? []).length, 'a photo was not matched to its slide');
  must(out.includes('</head>') && /<body[^>]*>/.test(out), 'no head or body');
  out = out.replace('</head>', () => `${DECK_HEAD}</head>`);
  return out.replace(/<body[^>]*>/, (b) => `${b}<a class="read-as-page" href="${deck.replace('.html', '-page.html')}">Read as a page</a>`);
}

if (process.argv[1] && import.meta.url.endsWith('/fst-decks.mjs') && process.argv[1].endsWith('fst-decks.mjs')) {
  const decks = (await readdir(DECKS)).filter((f) => /^wk\d+\.html$/.test(f));
  if (!decks.length) throw new Error(`No FST 101 decks in ${DECKS}`);
  for (const deck of decks) {
    const file = path.join(DECKS, deck);
    const html = await readFile(file, 'utf8');
    if (html.includes('class="read-as-page"')) continue; // already repaired in this dist/
    await writeFile(path.join(DECKS, deck.replace('.html', '-page.html')), readingPage(html, deck));
    await writeFile(file, repairDeck(html, deck));
  }
  console.log(`FST 101: ${decks.length} decks repaired, each with a page to read.`);
}

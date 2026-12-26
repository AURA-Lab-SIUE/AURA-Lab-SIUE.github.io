import { copyFile, cp, mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { addPolicy, BLOCKED, headStart } from './script-policy.mjs';

const root = process.cwd();
const dist = path.join(root, 'dist');

const items = [
  // Codebook Check: a plain static page, no build step. Listed here for the same
  // reason sample-portfolios had to be - a directory at the repo root does not
  // reach dist/ unless this list carries it, and the failure is a silent 404.
  'codebook-check',
  // Agreement Check: same plain static pattern as codebook-check.
  'agreement-check',
  'inferential-check',
  'sampling-check',
  'methodosync',
  // LitMap: the literature-review stage upstream of MethodoSync. Same
  // pre-built-and-committed pattern - npm run build writes index.html and
  // assets/ into litmap/ itself, and this list is what carries them to dist/.
  'litmap',
  'banned-words',
  'mc-careers-dashboard',
  'captionizer.html',
  'countdown.html',
  'app_form.html',
  // Mass Comm redesign mockups + the body stylesheet SIUE Cascade pages
  // reference. Served at /masscomm-preview/ and /mc-body.css. Previously
  // uploaded to the server by hand (and outside git) — now versioned here
  // and carried by the build so a deploy can't drop them.
  'masscomm-preview',
  'mc-body.css',
  // Archived student senior-portfolio examples (HTTrack mirrors of six
  // student-built sites + a landing index). Served verbatim at
  // /sample-portfolios/ in their ORIGINAL student format — deliberately NOT
  // reskinned to the lab theme. Committed to the repo but was missing from
  // this copy list, so it never reached dist/ on either deploy target.
  'sample-portfolios',
  // Faculty tool, deliberately NOT linked from /tools/ or the nav: it asks
  // eleven named colleagues to confirm which careers their own courses prepare
  // students for, and the answers feed Career Pathfinder. Reached by the link
  // sent to them. Its Send button only appears where the collector behind
  // /course-fit-api/ answers, so this copy is harmless if that is not running.
  'course-fit',
  // Legacy stylesheets/scripts the standalone HTML pages above load by
  // relative path (css/style.css, js/countdown.js, …). Without these the
  // Captionizer and Countdown pages render unstyled.
  'css',
  'js',
  // Self-hosted assets so the standalone pages make no external requests:
  // fonts (Inter/Lexend/Public Sans), Font Awesome (Captionizer icons),
  // and the vendored Tailwind Play compiler (app_form).
  'fonts',
  'fontawesome',
  'vendor',
  // '_archive' is NOT published (owner, 2026-09-11). Old draft pages kept in
  // the repo for provenance; they were publicly served and carried stale
  // layouts and broken heading order. Removed from this list rather than
  // deleted, so nothing is lost.
];

await mkdir(dist, { recursive: true });

// Never deploy `_source/` folders (working design source kept in the repo for
// versioning but not served — e.g. masscomm-preview/_source).
const isSource = (p) => /[\\/]_source([\\/]|$)/.test(p);

// Nor the source of the two apps that are committed with their build: src/index.html there is an empty page.
const isAppSource = (p) => /[\\/](litmap|methodosync)[\\/](src|scripts|node_modules)([\\/]|$)/.test(p);

// Nor the working files HTTrack left beside the student portfolios (cookies, logs, its page cache).
const isLeftover = (p) => /[\\/](hts-cache|hts-log\.txt|cookies\.txt|[^\\/]+\.whtt)([\\/]|$)/.test(p);

for (const item of items) {
  const src = path.join(root, item);
  if (!existsSync(src)) {
    console.warn(`skip (not found): ${item}`);
    continue;
  }
  const dst = path.join(dist, item);
  await cp(src, dst, { recursive: true, filter: (s) => !isSource(s) && !isAppSource(s) && !isLeftover(s) });
  console.log(`copied: ${item}`);
}

// Served, but kept out of search: a mock-up of the department site, former students' own work, and
// one section's class slides. Each page needs the tag itself, because GitHub Pages cannot send an
// X-Robots-Tag header. Never add these paths to a robots.txt Disallow for every crawler: a crawler
// that cannot fetch the page never sees the tag.
const NOINDEX = ['masscomm-preview', 'sample-portfolios', 'fst101/decks'];
const TAG = '<meta name="robots" content="noindex">';

/** Rewrites every page under dir with edit(html), and returns how many changed. */
async function editPages(dir, edit) {
  let n = 0;
  for (const e of await readdir(dir, { withFileTypes: true, recursive: true })) {
    if (!e.isFile() || !/\.html?$/i.test(e.name)) continue;
    const file = path.join(e.parentPath ?? e.path, e.name);
    // latin1 keeps every byte as it was; some of the student pages are not UTF-8.
    const html = await readFile(file, 'latin1');
    const edited = edit(html);
    if (edited === html) continue;
    await writeFile(file, edited, 'latin1');
    n += 1;
  }
  return n;
}

function addNoindex(html) {
  if (/<meta[^>]+name=["']?robots["']?[^>]*noindex/i.test(html)) return html;
  const i = headStart(html);
  return html.slice(0, i) + TAG + html.slice(i);
}

for (const d of NOINDEX) {
  const dir = path.join(dist, d);
  if (existsSync(dir)) console.log(`noindex: ${d} (${await editPages(dir, addNoindex)} pages)`);
}

// Last, so that the policy is the first thing in the head. outside-scripts.mjs fails the build if a page lacks it.
for (const d of BLOCKED) {
  const dir = path.join(dist, d);
  if (existsSync(dir)) console.log(`outside scripts blocked: ${d} (${await editPages(dir, addPolicy)} pages)`);
}

// The policy also stops SIUE's header script and Vimeo's player script on the Mass Comm preview, so its
// pages get a small script of this site's own that opens the header menus and works the Pause button.
const preview = path.join(dist, 'masscomm-preview');
if (existsSync(preview)) {
  const MC = '<script src="assets/mc.js" defer></script>';
  const n = await editPages(preview, (html) => html.replace(MC, `<script src="assets/stand-in.js" defer></script>\n    ${MC}`));
  const pages = (await readdir(preview)).filter((f) => f.endsWith('.html')).length;
  if (n !== pages) throw new Error(`masscomm-preview: ${n} of ${pages} pages got the stand-in script`);
  await copyFile(path.join(root, 'scripts/masscomm-preview-stand-in.js'), path.join(preview, 'assets/stand-in.js'));
  console.log(`stand-in script: masscomm-preview (${n} pages)`);
}

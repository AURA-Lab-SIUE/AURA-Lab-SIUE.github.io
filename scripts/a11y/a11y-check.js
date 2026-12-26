// Accessibility check for a built site: WCAG 2.1 A and AA, with text contrast at the lab's own 5:1.
// The same file is used by the course site, the textbook, and the lab site. Run it from the top folder
// of the site, after the build, with this folder's packages installed (npm ci --prefix THIS_FOLDER):
//
//   node THIS_FOLDER/a11y-check.js              every page; exits 1 when one fails
//   node THIS_FOLDER/a11y-check.js --self-test  prove that each check still catches a planted fault
//   node THIS_FOLDER/a11y-check.js --only TEXT  only pages whose address contains TEXT
//
// It opens each page in the Chrome that is already on the computer (GitHub's runners have one), in a new
// empty profile. From other sites it loads images, styles, and fonts, never scripts. When one of those does not
// arrive, the page does not look as a reader sees it, so contrast, edges, reflow, and focus there are only warnings.
// What it checks:
//   axe        every axe-core rule for WCAG 2.1 A and AA, in light and dark, plus 2.5.3 label in name
//   contrast   1.4.3  text under 5:1 (AA itself asks for 4.5:1, or 3:1 for large text). Text over a picture or a
//                     gradient cannot be measured this way: the check lists those pages, to be looked at by hand.
//   edges      1.4.11 a field whose edge and fill are both under 3:1, in light and dark
//   reflow     1.4.10 a page wider than a 320-pixel window
//   focus      2.4.7  a link, button, or field that looks the same with keyboard focus as without
//   keys       2.1.4  a single letter, number, or sign that does something by itself
// No script can judge the rest: whether alternative text says what the figure shows, whether headings and
// link names make sense, or whether a page can be used from start to end by keyboard. Do those by hand.
//
// settings.json beside this file:
//   dir      the built folder
//   states   what a page looks like after something opens: { "name": "search open", "page": "index.html", "width": 390,
//            "steps": [{ "click": "CSS selector" }, { "focus": "CSS selector" }, { "type": "text" }, { "press": "Escape" }] }. axe and contrast run on each.
//   skip     pages not to check: { "path": "start of the address", "reason": "..." }
//   allow    findings that are known and stay: { "check": "contrast", "match": "text in the finding", "reason": "..." }
//   keysOff  pages whose keys a reader can turn off: { "path": "...", "storage": ["name", "value"], "switch": "CSS selector" }
//            The check turns them off the same way and then expects silence; the switch must be on the page.

import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { availableParallelism, tmpdir } from 'node:os';
import { dirname, extname, join, relative, resolve, sep } from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const HERE = dirname(fileURLToPath(import.meta.url));
const AXE = readFileSync(createRequire(import.meta.url).resolve('axe-core/axe.min.js'), 'utf8');
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.woff2': 'font/woff2', '.woff': 'font/woff', '.wasm': 'application/wasm' };
const KEYS = [...'abcdefghijklmnopqrstuvwxyz0123456789/?.,;[]-='];
const THEMES = ['light', 'dark'];
const MAX_TABS = 600;
const LOOKS = new Set(['image', 'stylesheet', 'font']);
const BY_LOOKS = new Set(['contrast', 'edges', 'reflow', 'focus']); // what a missing picture or style can change

/** Serves a folder to this computer only, and returns its address. */
async function serve(dir) {
  const root = resolve(dir);
  const server = createServer((req, res) => {
    let file = join(root, decodeURIComponent(new URL(req.url, 'http://x').pathname));
    if (file !== root && !file.startsWith(root + sep)) { res.writeHead(403).end(); return; }
    if (req.url.split(/[?#]/)[0].endsWith('/')) file = join(file, 'index.html');
    try {
      const body = readFileSync(file);
      res.writeHead(200, { 'content-type': TYPES[extname(file).toLowerCase()] ?? 'application/octet-stream' }).end(body);
    } catch { res.writeHead(404).end(); }
  });
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  return { server, base: `http://127.0.0.1:${server.address().port}/` };
}

async function openBrowser() {
  if (process.env.A11Y_BROWSER) return chromium.launch({ executablePath: process.env.A11Y_BROWSER });
  for (const channel of ['chrome', 'msedge']) {
    try { return await chromium.launch({ channel }); } catch (e) { if (!/not found|isn't installed|doesn't exist/i.test(e.message)) throw e; }
  }
  throw new Error('No Chrome or Edge on this computer. Install one, or set A11Y_BROWSER to the path of a Chromium browser.');
}

// ---- in the page ----

const runAxe = async () => {
  // eslint-disable-next-line no-undef
  axe.configure({ checks: [{ id: 'color-contrast', options: { contrastRatio: { normal: { expected: 5 }, large: { expected: 5 } } } }] });
  const result = await axe.run(document, { // eslint-disable-line no-undef
    runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] },
    rules: { 'label-content-name-mismatch': { enabled: true } },
    resultTypes: ['violations', 'incomplete'],
  });
  const isDecoration = (n) => typeof n.target[0] === 'string' && !!document.querySelector(n.target[0])?.closest('[aria-hidden="true"]');
  // axe is not sure about text in exactly the color behind it, because some is hidden on purpose, or about a single
  // letter, which may be a drawing. Here the first is a fault, and so is the second under 3:1.
  const invisible = result.incomplete.filter((v) => v.id === 'color-contrast')
    .map((v) => ({ ...v, nodes: v.nodes.filter((n) => { const d = n.any[0]?.data; return d?.messageKey === 'equalRatio' || (d?.messageKey === 'shortTextContent' && d.contrastRatio > 0 && d.contrastRatio < 3 && !isDecoration(n)); }) }));
  const unsure = result.incomplete.filter((v) => v.id === 'color-contrast').flatMap((v) => v.nodes)
    .filter((n) => n.any[0]?.data?.contrastRatio === 0 || /bgImage|bgGradient|pseudoContent|imgNode|bgOverlap|complexTextShadows/.test(n.any[0]?.data?.messageKey ?? '')).length;
  const found = [...result.violations, ...invisible].flatMap((v) => v.nodes.map((n) => {
    const d = n.any[0]?.data ?? {};
    const where = n.target.flat().join(' ');
    return v.id === 'color-contrast' ? ['contrast', `${d.contrastRatio}:1 ${d.fgColor} on ${d.bgColor}: ${where}`] : ['axe', `${v.id}: ${where}`];
  }));
  return { found, unsure };
};

const weakEdges = () => {
  const lin = (x) => { const v = x / 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
  const light = (c) => 0.2126 * lin(c[0]) + 0.7152 * lin(c[1]) + 0.0722 * lin(c[2]);
  const ratio = (a, b) => (Math.max(light(a), light(b)) + 0.05) / (Math.min(light(a), light(b)) + 0.05);
  const canvas = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
  const rgba = (s) => { canvas.clearRect(0, 0, 1, 1); canvas.fillStyle = s; canvas.fillRect(0, 0, 1, 1); const d = canvas.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], d[3] / 255]; };
  const over = (t, u) => [0, 1, 2].map((i) => t[i] * t[3] + u[i] * (1 - t[3]));
  const behind = (e) => {
    const layers = [];
    for (let x = e; x; x = x.parentElement) { const c = rgba(getComputedStyle(x).backgroundColor); if (c[3] > 0) layers.push(c); if (c[3] >= 1) break; }
    return layers.reduceRight((u, t) => over(t, u), [255, 255, 255]);
  };
  const edge = (e, ground) => Math.max(1, ...['Top', 'Right', 'Bottom', 'Left'].map((d) => {
    const s = getComputedStyle(e);
    return parseFloat(s[`border${d}Width`]) > 0 && s[`border${d}Style`] !== 'none' ? ratio(over(rgba(s[`border${d}Color`]), ground), ground) : 1;
  }));
  const out = [];
  for (const e of document.querySelectorAll('input:not([type=hidden], [type=range], [type=file]), select, textarea')) {
    const box = e.getBoundingClientRect();
    const s = getComputedStyle(e);
    if (box.width < 5 || box.height < 5 || s.visibility === 'hidden' || Number(s.opacity) === 0 || e.disabled) continue;
    if (/radio|checkbox/.test(e.type) && s.appearance !== 'none') continue; // drawn by the browser
    const ground = behind(e.parentElement);
    let best = Math.max(edge(e, ground), ratio(behind(e), ground));
    // A search box is often drawn by the box around the field.
    for (let w = e.parentElement, i = 0; w && i < 2; w = w.parentElement, i += 1) {
      if (w.getBoundingClientRect().height < 90 && w.parentElement) best = Math.max(best, edge(w, behind(w.parentElement)));
    }
    if (best < 3) out.push(`${best.toFixed(2)}:1 ${e.tagName.toLowerCase()}${e.id ? `#${e.id}` : ''}${e.name ? `[name=${e.name}]` : ''}`);
  }
  return out;
};

const tooWide = () => {
  const extra = document.documentElement.scrollWidth - document.documentElement.clientWidth;
  if (extra <= 1) return null;
  const wide = [...document.querySelectorAll('body *')].filter((e) => e.checkVisibility() && e.getBoundingClientRect().right > innerWidth + 1);
  const e = wide.find((x) => !wide.some((y) => y !== x && x.contains(y))) ?? wide[0];
  return `${extra} pixels too wide${e ? `, for one: ${e.tagName.toLowerCase()}${e.id ? `#${e.id}` : ''}.${String(e.className?.baseVal ?? e.className).trim().split(/\s+/).join('.')}` : ''}`;
};

const focused = () => {
  let e = document.activeElement;
  while (e?.shadowRoot?.activeElement) e = e.shadowRoot.activeElement;
  if (!e || e === document.body || e === document.documentElement) return null;
  if (e.tagName === 'IFRAME') return 'frame'; // what is inside is another page
  const name = (x) => (x ? `${x.tagName.toLowerCase()}${[...(x.classList ?? [])].map((c) => `.${c}`).join('')}` : '');
  // A field the page draws itself, such as a hidden radio button, shows focus on its label.
  let shown = e;
  const r0 = e.getBoundingClientRect();
  if (r0.width < 5 || r0.height < 5 || getComputedStyle(e).opacity === '0') shown = e.labels?.[0] ?? e.parentElement ?? e;
  const r = shown.getBoundingClientRect();
  if (!e.dataset.a11yStop) e.dataset.a11yStop = String(document.querySelectorAll('[data-a11y-stop]').length + 1);
  return { stop: e.dataset.a11yStop, kind: `${name(e.parentElement)} > ${name(e)}`, text: (e.getAttribute('aria-label') || e.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 40),
    box: { x: r.left, y: r.top, width: r.width, height: r.height } };
};

const pageState = () => {
  const cls = (e) => e?.getAttribute?.('class') ?? '';
  const a = document.activeElement;
  return JSON.stringify([location.href, cls(document.documentElement), cls(document.body), { ...document.body.dataset }, a?.tagName, a?.id, cls(a),
    document.body.children.length, document.querySelectorAll('dialog[open]').length, !!document.fullscreenElement,
    [...document.querySelectorAll('.reveal, .reveal .slides > section, .slide-menu, .slide-menu-wrapper')].map(cls), scrollY]);
};

// ---- the checks ----

async function checkFocus(page, seen, folder, report) {
  await page.evaluate(() => { document.activeElement?.blur?.(); window.scrollTo(0, 0); });
  const { width, height } = page.viewportSize();
  for (let i = 0; i < MAX_TABS; i += 1) {
    await page.keyboard.press('Tab');
    let at = await page.evaluate(focused);
    if (!at) { if (i > 0) return; continue; }
    if (at === 'frame') continue;
    const key = `${folder}|${at.kind}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const looksDifferent = async (wait) => {
      await page.waitForTimeout(wait);
      at = await page.evaluate(focused) ?? at;
      const x = Math.max(0, at.box.x - 16), y = Math.max(0, at.box.y - 16);
      const clip = { x, y, width: Math.min(width, at.box.x + at.box.width + 16) - x, height: Math.min(height, at.box.y + at.box.height + 16) - y };
      if (clip.width < 2 || clip.height < 2) return false;
      const on = await page.screenshot({ clip });
      const id = await page.evaluateHandle(() => { let e = document.activeElement; while (e?.shadowRoot?.activeElement) e = e.shadowRoot.activeElement; e.blur(); return e; });
      await page.waitForTimeout(wait);
      const off = await page.screenshot({ clip });
      // focusVisible: a script's focus would otherwise not count as the keyboard's.
      await id.evaluate((e) => e.focus({ focusVisible: true, preventScroll: true }));
      return !on.equals(off);
    };
    if (!(await looksDifferent(60)) && !(await looksDifferent(750))) report('focus', `no visible focus on ${at.kind} "${at.text}"`);
  }
  report('error', `more than ${MAX_TABS} Tab stops, or Tab never leaves the page`);
}

async function checkKeys(page, url, setting, report) {
  const fresh = async () => { await page.goto('about:blank'); await page.goto(url, { waitUntil: 'load' }); await page.waitForTimeout(400); };
  const anyActs = async () => {
    await fresh();
    const before = await page.evaluate(pageState);
    for (const k of KEYS) {
      await page.keyboard.press(k);
      if ((await page.evaluate(pageState)) !== before) return true;
    }
    await page.waitForTimeout(450);
    return (await page.evaluate(pageState)) !== before;
  };
  if (!(await anyActs())) return;
  if (setting) {
    await fresh();
    if (!(await page.locator(setting.switch).count())) report('keys', `no switch (${setting.switch}) to turn off the page's keys`);
    await page.evaluate(([k, v]) => localStorage.setItem(k, v), setting.storage);
    if (!(await anyActs())) return;
  }
  const acting = [];
  await fresh();
  for (const k of KEYS) { // the slow way, to name them
    const a = await page.evaluate(pageState);
    await page.keyboard.press(k);
    await page.waitForTimeout(300);
    if ((await page.evaluate(pageState)) !== a) { acting.push(k); await fresh(); }
  }
  report('keys', `these keys act by themselves: ${acting.join(' ') || 'some, pressed one after another'}`);
}

/** Checks every page of a built folder. Returns { pages, findings: [{ check, text, pages }], warnings, partial, unsure, allowed, unused }. */
export async function checkSite({ dir, skip = [], allow = [], keysOff = [], states = [] }, { only = '', pages: given } = {}) {
  if (!existsSync(dir)) throw new Error(`No folder ${dir}. Build the site first.`);
  const all = given ?? readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((e) => e.isFile() && /\.html$/i.test(e.name))
    .map((e) => relative(dir, join(e.parentPath ?? e.path, e.name)).split(sep).join('/')).sort();
  const pages = all.filter((p) => p.includes(only) && !skip.some((s) => p.startsWith(s.path)));
  if (!pages.length) throw new Error(`No pages to check in ${dir}.`);

  const findings = new Map();
  const seenFocus = new Set();
  const seenScripts = new Set();
  const { server, base } = await serve(dir);
  const browser = await openBrowser();
  const queue = [...states.filter((s) => s.page.includes(only)), ...pages];
  const partial = new Map(); // pages where a file from another site did not arrive
  const unsure = new Map(); // pages with text over a picture or a gradient, and how many places
  // Every page starts with nothing stored, so a choice made on one cannot hide a fault on the next.
  const openPage = async (name) => {
    const context = await browser.newContext({ bypassCSP: true }); // so that axe can run on a page that blocks scripts
    await context.route((u) => !u.href.startsWith(base), (r) => (LOOKS.has(r.request().resourceType()) ? r.continue() : r.abort()));
    const page = await context.newPage();
    page.on('requestfailed', (q) => { if (!q.url().startsWith(base) && LOOKS.has(q.resourceType()) && !/ERR_ABORTED/.test(q.failure()?.errorText)) partial.set(name, q.url()); });
    page.on('response', (r) => { if (!r.url().startsWith(base) && LOOKS.has(r.request().resourceType()) && r.status() >= 400) partial.set(name, r.url()); });
    return page;
  };
  const axeOn = async (page, name, theme, report) => {
    await page.evaluate(AXE);
    const r = await page.evaluate(runAxe);
    for (const [check, text] of r.found) report(check, `${text} (${theme})`);
    if (r.unsure) unsure.set(name, Math.max(r.unsure, unsure.get(name) ?? 0));
  };

  const reporter = (name) => (check, text) => {
    const key = `${check}\n${text}`;
    if (!findings.has(key)) findings.set(key, { check, text, pages: new Set() });
    findings.get(key).pages.add(name);
  };
  const setTheme = async (page, theme) => {
    await page.evaluate((t) => { try { localStorage.setItem('theme', t); } catch { /* storage is off */ } }, theme);
    await page.emulateMedia({ colorScheme: theme, reducedMotion: 'reduce' });
  };

  const checkState = async (state, theme) => {
    const name = `${state.page} (${state.name})`;
    const report = reporter(name);
    const page = await openPage(name);
    page.setDefaultTimeout(8000);
    try {
      await page.setViewportSize({ width: state.width ?? 1280, height: 900 });
      await page.goto(base + state.page, { waitUntil: 'load' });
      await setTheme(page, theme);
      await page.goto('about:blank');
      await page.goto(base + state.page, { waitUntil: 'load' });
      await page.waitForTimeout(1200);
      for (const s of state.steps) {
        if (s.focus) await page.locator(s.focus).first().focus();
        else if (s.click) await page.locator(s.click).first().click();
        else if (s.type) await page.keyboard.type(s.type);
        else await page.keyboard.press(s.press);
        await page.waitForTimeout(600);
      }
      await axeOn(page, name, theme, report);
    } catch (e) {
      report('error', `could not be opened: ${e.message.split('\n')[0]}`);
    } finally { await page.context().close(); }
  };

  const checkPage = async (name) => {
    const report = reporter(name);
    const url = base + name.split('/').map(encodeURIComponent).join('/');
    const page = await openPage(name);
    try {
      await page.setViewportSize({ width: 1280, height: 900 });
      await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'reduce' });
      await page.goto(url, { waitUntil: 'load' });
      await page.waitForTimeout(300);
      if (!page.url().startsWith(url)) return; // a page that only forwards; its target is checked itself
      const folder = name.includes('/') ? name.split('/')[0] : '';
      await checkFocus(page, seenFocus, folder || (name === 'index.html' ? '' : name), report);

      const scripts = await page.evaluate(() => [...document.scripts].map((s) => s.src || `${s.textContent.length}:${s.textContent.slice(0, 80)}`).join('|'));
      const setting = keysOff.find((k) => name.startsWith(k.path));
      if (scripts && !seenScripts.has(scripts)) { seenScripts.add(scripts); await checkKeys(page, url, setting, report); }

      for (const theme of THEMES) {
        await setTheme(page, theme);
        await page.goto('about:blank');
        await page.goto(url, { waitUntil: 'load' });
        await page.waitForTimeout(300);
        await page.evaluate(() => document.querySelectorAll('details').forEach((d) => { if (!d.closest('header')) d.open = true; }));
        for (const text of await page.evaluate(weakEdges)) report('edges', `${text} (${theme})`);
        await axeOn(page, name, theme, report);
      }
      await page.setViewportSize({ width: 320, height: 640 });
      await page.waitForTimeout(150);
      const wide = await page.evaluate(tooWide);
      if (wide) report('reflow', wide);
    } catch (e) {
      report('error', `could not be checked: ${e.message.split('\n')[0]}`);
    } finally { await page.context().close(); }
  };

  try {
    await Promise.all(Array.from({ length: Math.min(8, Math.max(2, availableParallelism()), queue.length) }, async () => {
      for (let next = queue.shift(); next; next = queue.shift()) {
        if (next.steps) for (const theme of THEMES) await checkState(next, theme);
        else await checkPage(next);
      }
    }));
  } finally {
    await browser.close();
    server.close();
  }

  const used = new Set();
  const kept = [];
  const allowed = [];
  for (const f of [...findings.values()].map((x) => ({ ...x, pages: [...x.pages].sort() }))) {
    const a = allow.find((x) => x.check === f.check && f.text.includes(x.match));
    if (a) { used.add(a); allowed.push({ ...f, allow: a }); } else kept.push(f);
  }
  const whole = (f) => !BY_LOOKS.has(f.check) || f.pages.some((p) => !partial.has(p));
  return { pages, findings: kept.filter(whole), warnings: kept.filter((f) => !whole(f)), partial, unsure, allowed, unused: only || given ? [] : allow.filter((a) => !used.has(a)) };
}

// ---- self-test: one planted fault for each check, and a page with none ----

const wrap = (body, head = '') => `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Test</title><style>body{color:#111;background:#fff}</style>${head}</head><body><main><h1>Test</h1>${body}</main></body></html>`;
const PLANTED = {
  'good.html': [null, wrap('<p><a href="#x" id="x">A link</a> <label>Name <input style="border:1px solid #555"></label></p>')],
  'axe.html': ['axe', wrap('<img src="data:image/gif;base64,R0lGODlhAQABAAAAACw=">')],
  'name.html': ['axe', wrap('<button aria-label="Submit the form now">Send</button>')],
  'contrast.html': ['contrast', wrap('<p style="color:#737373">Passes 4.5:1 and not 5:1</p>')],
  'letter.html': ['contrast', wrap('<p style="color:#ccc;font-size:33px">f</p>')],
  'dark.html': ['contrast', wrap('<p>Black on black in the dark theme only</p>', '<style>@media (prefers-color-scheme:dark){body{background:#111}}</style>')],
  'edges.html': ['edges', wrap('<label>Name <input style="border:1px solid #ccc;background:#fff"></label>')],
  'reflow.html': ['reflow', wrap('<div style="width:500px">Wide</div>')],
  'focus.html': ['focus', wrap('<a href="#x" style="outline:none">No outline</a>')],
  'frame.html': ['focus', wrap('<iframe title="Frame" srcdoc="<button>In the frame</button>"></iframe><a href="#x" class="after" style="outline:none">After the frame</a>')],
  'gone.html': ['axe', wrap('<img alt="" src="https://gone.invalid/a.png"><input>')],
  'covered.html': ['focus', wrap('<div style="position:fixed;inset:0 0 auto;height:200px;background:#ddd;z-index:2"></div><a href="#x">Under the bar</a>')],
  'keys.html': ['keys', wrap('<script>addEventListener("keydown",(e)=>{if(e.key==="s")document.body.className="open"})</script>')],
  'switch.html': [null, wrap('<button id="sw">Turn off keys</button><script>addEventListener("keydown",(e)=>{if(e.key==="s"&&localStorage.getItem("k")!=="off")document.body.className="open"})</script>')],
  'state.html': ['contrast', wrap('<button onclick="document.querySelector(`p`).hidden=false">Open</button><p hidden style="color:#999">Pale when open</p>')],
  'noswitch.html': ['keys', wrap('<script>addEventListener("keydown",(e)=>{if(e.key==="t"&&localStorage.getItem("k")!=="off")document.body.className="open"});/* no switch */</script>')],
};

export async function selfTest() {
  const dir = mkdtempSync(join(tmpdir(), 'a11y-self-test-'));
  try {
    for (const [name, [, html]] of Object.entries(PLANTED)) writeFileSync(join(dir, name), html);
    const off = (path) => ({ path, storage: ['k', 'off'], switch: '#sw' });
    const { findings } = await checkSite({ dir, keysOff: [off('switch.html'), off('noswitch.html')], states: [{ name: 'open', page: 'state.html', steps: [{ click: 'button' }] }] });
    const wrong = [];
    for (const [name, [expected]] of Object.entries(PLANTED)) {
      const got = [...new Set(findings.filter((f) => f.pages.some((p) => p.startsWith(name))).map((f) => f.check))];
      if (expected ? got.join() !== expected : got.length) wrong.push(`${name}: expected ${expected ?? 'nothing'}, found ${got.join(', ') || 'nothing'}`);
    }
    return wrong;
  } finally { rmSync(dir, { recursive: true, force: true }); }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const started = Date.now();
  const wrong = await selfTest();
  for (const w of wrong) console.log(`  self-test: ${w}`);
  if (wrong.length) { console.log('FAIL: the check itself is broken.'); process.exit(1); }
  console.log(`Self-test: ${Object.keys(PLANTED).length} planted pages read as expected.`);
  if (!process.argv.includes('--self-test')) {
    const settings = JSON.parse(readFileSync(join(HERE, 'settings.json'), 'utf8'));
    const at = process.argv.indexOf('--only');
    const { pages, findings, warnings, partial, unsure, allowed, unused } = await checkSite(settings, { only: at > 0 ? process.argv[at + 1] : '' });
    const list = (p) => (p.length > 4 ? `${p.slice(0, 4).join(', ')}, and ${p.length - 4} more` : p.join(', '));
    for (const s of settings.skip ?? []) console.log(`Not checked: ${s.path} (${s.reason})`);
    for (const a of settings.allow ?? []) {
      const same = allowed.filter((f) => f.allow === a);
      if (same.length) console.log(`Known: ${a.check} ${a.match}, ${same.length} found on ${list([...new Set(same.flatMap((f) => f.pages))])} (${a.reason})`);
    }
    for (const [p, url] of partial) console.log(`Warning: ${p} did not get ${url}`);
    for (const f of warnings) console.log(`Warning: ${f.check}: ${f.text}: ${list(f.pages)}`);
    for (const a of unused) console.log(`No longer found, so take it out of settings.json: ${a.check} ${a.match}`);
    if (unsure.size) console.log(`Look at by hand, text over a picture or a gradient: ${list([...unsure.keys()].sort())}`);
    for (const f of findings.sort((a, b) => a.check.localeCompare(b.check))) console.log(`  ${f.check}: ${f.text}\n      ${list(f.pages)}`);
    console.log(`Accessibility: ${pages.length} pages and ${settings.states?.length ?? 0} opened states, ${((Date.now() - started) / 1000).toFixed(0)} seconds.`);
    console.log(findings.length ? `FAIL: ${findings.length} problem(s)` : 'PASS');
    process.exitCode = findings.length ? 1 : 0;
  }
}

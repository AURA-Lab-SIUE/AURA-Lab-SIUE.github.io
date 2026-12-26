import { describe, expect, it } from 'vitest';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { failures, findOutsideScripts, outsideScriptsInHtml } from '../scripts/outside-scripts.mjs';
import { addPolicy, BLOCKED, hasPolicy, POLICY } from '../scripts/script-policy.mjs';

/** What the build copies into the site: the list in copy-legacy.mjs, plus public/. */
function servedItems(): string[] {
  const source = readFileSync('scripts/copy-legacy.mjs', 'utf8');
  const list = source.slice(source.indexOf('const items = ['), source.indexOf('];'));
  const names = [...list.matchAll(/^\s*'([^']+)',/gm)].map((m) => m[1]);
  return [...names, 'public'];
}

describe('scripts from another site', () => {
  const b64 = (s: string) => `data:application/javascript;base64,${btoa(s)}`;
  const bad = [
    `<script src="https://cdn.jsdelivr.net/npm/x.js"></script>`,
    `<script async src='//cdn.example.org/x'></script>`,
    `<script src=https://cdn.example.org/x.js></script>`,
    `<script>Reveal.initialize({ math: { mathjax: 'https://cdn.jsdelivr.net/npm/mathjax@2.7.9/MathJax.js' } });</script>`,
    `<script>const s = document.createElement("script"); s.src = "https://www.youtube.com/iframe_api";</script>`,
    `<script type="module">import x from "https://esm.sh/react";</script>`,
    `<script src="${b64(`load("https://cdn.example.org/a.js")`)}"></script>`,
    `<script>i.accept="image/*";s.src="https://cdn.example.org/a.js";/* c */</script>`,
    `<script>const u="https://www.youtube.com/iframe_api"; s.src=u;</script>`,
    `<script>s.setAttribute("src","https://www.googletagmanager.com/gtag/js?id=1")</script>`,
    `<script>s.setAttribute("src","https://cdn.example.org/lib")</script>`,
    `<script type="importmap">{"imports":{"react":"https://esm.sh/react"}}</script>`,
    `<base href="https://cdn.example.org/"><script src="a.js"></script>`,
    `<img src="x.png" onerror="import('https://cdn.example.org/a.js')">`,
    `<link rel="modulepreload" href="https://cdn.example.org/a.js">`,
    `<link rel="preload" as="script" href="https://cdn.example.org/a.js">`,
  ];
  const good = [
    `<script src="../../site_libs/quarto.js"></script>`,
    `<script src="https://aura-lab.siue.edu/v2v-hub/a.js"></script>`,
    `<script>/* https://cdn.example.org/a.js */ go(); // see https://cdn.example.org/b.js\n</script>`,
    `<script type="application/json">{"u":"https://cdn.example.org/a.js"}</script>`,
    `<iframe src="https://www.youtube-nocookie.com/embed/x"></iframe>`,
    `<script>f.src="https://www.youtube-nocookie.com/embed/x"; img.src="https://i.ytimg.com/a.png"</script>`,
    `<a href="https://cdn.example.org/a.js">a link to a script</a>`,
    `<link rel="stylesheet" href="https://fonts.googleapis.com/css2">`,
  ];

  it.each(bad)('catches %s', (page) => expect(outsideScriptsInHtml(page)).not.toEqual([]));
  it.each(good)('allows %s', (page) => expect(outsideScriptsInHtml(page)).toEqual([]));

  it('are loaded by no page this site serves', async () => {
    const items = servedItems();
    expect(items).toContain('methodosync');
    expect(items.filter((i) => !existsSync(i))).toEqual([]);
    const { checked, blocked, problems } = await findOutsideScripts(items, { asBuilt: true });
    expect(checked).toBeGreaterThan(100);
    expect(blocked).toBeGreaterThan(100);
    expect(failures(problems)).toEqual([]);
  }, 60_000);

  describe('in a folder that blocks them', () => {
    const page = '<html><head><script src="https://cdn.example.org/a.js"></script></head></html>';
    const check = async (files: Record<string, string>) => {
      const dir = mkdtempSync(path.join(tmpdir(), 'outside-scripts-'));
      for (const [name, text] of Object.entries(files)) {
        mkdirSync(path.dirname(path.join(dir, name)), { recursive: true });
        writeFileSync(path.join(dir, name), text);
      }
      const { problems } = await findOutsideScripts([dir]);
      rmSync(dir, { recursive: true });
      return failures(problems).length;
    };
    const folder = BLOCKED[0];
    const loader = 's.src = "https://cdn.example.org/a.js"';

    it('passes a page with the policy and fails one without it', async () => {
      expect(await check({ [`${folder}/a.html`]: addPolicy(page) })).toBe(0);
      expect(await check({ [`${folder}/a.html`]: page })).toBe(1);
      expect(await check({ [`${folder}/a.html`]: '<html><head></head></html>' })).toBe(1);
      expect(await check({ 'other/a.html': addPolicy(page) })).toBe(1);
    });

    it('fails a loader there only when a page elsewhere uses it', async () => {
      const files = { [`${folder}/a.html`]: addPolicy('<script src="load.js"></script>'), [`${folder}/load.js`]: loader };
      expect(await check(files)).toBe(0);
      expect(await check({ ...files, 'other/b.html': `<script src="../${folder}/load.js"></script>` })).toBe(1);
    });

    it.each([
      [page, page.indexOf('<script')],
      ['<!doctype html><html lang="en"><body><script></script>', 31],
      ['<!DOCTYPE html><title>x</title>', 15],
      ['<p>x</p>', 0],
      ['<!-- old <head> --><html><head><script></script></head></html>', 31],
    ])('puts the policy first in %s', (html, at) => {
      const out = addPolicy(html);
      expect(out.indexOf('<meta http-equiv="Content-Security-Policy"')).toBe(at);
      expect(hasPolicy(out)).toBe(true);
      expect(addPolicy(out)).toBe(out);
    });

    it('does not count a policy inside a comment', () => {
      expect(hasPolicy(`<!-- ${addPolicy('<html><head></head></html>')} --><html><head></head></html>`)).toBe(false);
    });

    it('does not count a policy that comes after a script', () => {
      expect(hasPolicy(`<script></script>${addPolicy('<html><head></head></html>')}`)).toBe(false);
    });

    it('names no other site, and allows eval only with fetching from other sites off', () => {
      expect(POLICY).not.toMatch(/blob:|data:|https?:|\*/);
      expect(POLICY).toContain("connect-src 'self'");
    });
  });
});

import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { failures, findOutsideScripts, KNOWN, outsideScriptsInHtml } from '../scripts/outside-scripts.mjs';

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
    const { checked, problems } = await findOutsideScripts(items);
    expect(checked).toBeGreaterThan(100);
    expect(failures(problems)).toEqual([]);
  }, 60_000);

  it('fails a known folder that gains one more', () => {
    const page = (i: number) => ({ file: `masscomm-preview/${i}.html`, found: ['https://cdn.example.org/a.js'] });
    const known = Array.from({ length: KNOWN['masscomm-preview'].files }, (_, i) => page(i));
    expect(failures(known)).toEqual([]);
    expect(failures([...known, page(99)])).toHaveLength(1);
  });
});

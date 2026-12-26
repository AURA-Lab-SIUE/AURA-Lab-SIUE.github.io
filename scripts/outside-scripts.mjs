// Finds scripts a page would load from another site. This site shares its web address with the
// student Workspace (aura-lab.siue.edu/workspace/), and a script from another site that runs on any
// page here could act on the Workspace as the student who is signed in.
//
// `npm test` runs it on the pages kept in this repository (test/outside-scripts.test.ts), and
// `npm run build` runs it on everything in dist/, so a build that loads one does not deploy.
// The course site has the same check in v2v-hub/tools/outside-scripts.ts; change both together.
// It reads files, so it catches:
//   - a <script src>, a <base>, a preload, a modulepreload, or an import map that points to another site
//   - an inline script, an embedded data: script, or a .js file that names a script on another site
// It cannot see an address a script builds from pieces or keeps in a variable, unless the address
// ends in .js or is on the LOADERS list. An <iframe> is not a problem:
// the other site's code stays inside its own frame.
//
// The folders in script-policy.mjs name outside scripts, and the policy that the build adds keeps those
// from running. Every page there must carry the policy, or it fails, whatever scripts it names.

import { readdir, readFile } from 'node:fs/promises';
import { existsSync, statSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { addPolicy, blockedFolder, hasPolicy } from './script-policy.mjs';

const OWN_HOSTS = new Set(['aura-lab.siue.edu', 'aura-lab-siue.github.io']);

// Addresses that are only text inside a script and are never loaded: [address start, reason].
const NOT_LOADED = [];

const REMOTE = String.raw`(?:https?:)?\/\/[\w.-]+\.[a-z]{2,}(?::\d+)?(?:\/[^\s"'\x60<>\\)]*)?`;

function outside(url) {
  if (NOT_LOADED.some(([start]) => url.startsWith(start))) return false;
  try {
    return !OWN_HOSTS.has(new URL(url, "https://aura-lab.siue.edu/").hostname);
  } catch {
    return false;
  }
}

// Loaders whose address has no .js ending. Named anywhere in a script, they count.
const LOADERS = /["'\x60]((?:https?:)?\/\/(?:www\.youtube\.com\/(?:iframe_api|player_api)|www\.googletagmanager\.com\/gt(?:ag|m))[^"'\x60\s]*)["'\x60]/gi;

// Addresses a script gives to an image, a video, or an iframe, which run nothing in this page.
const NOT_A_SCRIPT = /\.(?:png|jpe?g|gif|svg|webp|avif|ico|mp3|mp4|m4a|ogg|wav|webm|vtt|pdf|html?)(?:[?#]|$)|\/embed\/|player\.vimeo\.com\/video\//i;

/** Scripts on other sites named by JavaScript source. Comments are read too: telling one from a string takes a parser. */
export function outsideScriptsInJs(js) {
  const quoted = String.raw`["'\x60](${REMOTE})["'\x60]`;
  const files = [
    ...js.matchAll(new RegExp(String.raw`["'\x60](${REMOTE}\.m?js(?:[?#][^"'\x60\s]*)?)["'\x60]`, "gi")),
    ...js.matchAll(new RegExp(String.raw`\b(?:import|from|importScripts)\s*\(?\s*${quoted}`, "gi")),
    ...js.matchAll(LOADERS),
  ].map((m) => m[1]);
  const sources = [
    ...js.matchAll(new RegExp(String.raw`\bsrc["']?\s*[=:]\s*${quoted}`, "gi")),
    ...js.matchAll(new RegExp(String.raw`setAttribute\(\s*["']src["']\s*,\s*${quoted}`, "gi")),
  ].map((m) => m[1]).filter((u) => !NOT_A_SCRIPT.test(u));
  return [...new Set([...files, ...sources])].filter(outside);
}

function attribute(tag, name) {
  const m = tag.match(new RegExp(String.raw`\s${name}\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))`, "i"));
  return (m?.[1] ?? m?.[2] ?? m?.[3] ?? "").trim();
}

function dataScript(uri) {
  const comma = uri.indexOf(",");
  const body = uri.slice(comma + 1);
  try {
    return /;base64/i.test(uri.slice(0, comma)) ? atob(body) : decodeURIComponent(body);
  } catch {
    return body;
  }
}

/** Scripts on other sites that an HTML page loads. */
export function outsideScriptsInHtml(html) {
  const found = [];
  const isRemote = (url) => /^(?:https?:)?\/\//i.test(url) && outside(url);
  for (const m of html.matchAll(/<script\b((?:"[^"]*"|'[^']*'|[^>"'])*)>([\s\S]*?)<\/script\s*>/gi)) {
    const src = attribute(` ${m[1]}`, "src");
    if (isRemote(src)) found.push(src);
    else if (/^data:/i.test(src)) found.push(...outsideScriptsInJs(dataScript(src)));
    const type = attribute(` ${m[1]}`, "type");
    if (/importmap/i.test(type)) {
      found.push(...[...m[2].matchAll(/"((?:https?:)?\/\/[^"\s]+)"/gi)].map((u) => u[1]).filter(outside));
    } else if (!/json/i.test(type)) found.push(...outsideScriptsInJs(m[2]));
  }
  // A <base> on another site turns every relative script address into one of that site's.
  for (const [tag] of html.matchAll(/<base\b[^>]*>/gi)) if (isRemote(attribute(tag, "href"))) found.push(attribute(tag, "href"));
  // Code in an event attribute, such as onerror="...".
  for (const m of html.matchAll(/<[a-z][^<>]*?\son[a-z]+\s*=\s*(?:"([^"]*)"|'([^']*)')/gi)) {
    found.push(...outsideScriptsInJs((m[1] ?? m[2]).replace(/&quot;/g, '"').replace(/&#0?39;|&apos;/g, "'")));
  }
  for (const [tag] of html.matchAll(/<link\b[^>]*>/gi)) {
    const rel = attribute(tag, "rel").toLowerCase();
    const loadsScript = rel === "modulepreload" || (rel === "preload" && attribute(tag, "as").toLowerCase() === "script");
    if (loadsScript && isRemote(attribute(tag, "href"))) found.push(attribute(tag, "href"));
  }
  return [...new Set(found)];
}

/**
 * Every page and script under the given files and folders that loads a script from another site.
 * With asBuilt, pages are read as the build will serve them, with the policy added where it adds one.
 */
export async function findOutsideScripts(items, { asBuilt = false } = {}) {
  const problems = [];
  const flaggedJs = [];
  const texts = [];
  let checked = 0;
  let blocked = 0;
  for (const item of items.filter((i) => existsSync(i))) {
    const files = statSync(item).isFile()
      ? [item]
      : (await readdir(item, { recursive: true, withFileTypes: true }))
          .filter((e) => e.isFile())
          .map((e) => path.join(e.parentPath ?? e.path, e.name));
    for (const file of files) {
      const name = file.split(path.sep).join('/');
      if (/(^|\/)(node_modules|_source|hts-cache)\//.test(name)) continue;
      const isPage = /\.html?$/i.test(name);
      if (!isPage && !/\.m?js$/i.test(name)) continue;
      const raw = await readFile(file, 'utf8');
      checked += 1;
      if (isPage && blockedFolder(name)) {
        if (hasPolicy(asBuilt ? addPolicy(raw) : raw)) blocked += 1;
        else problems.push({ file: name, found: ['scripts without the policy that blocks outside ones'] });
        continue;
      }
      const found = isPage ? outsideScriptsInHtml(raw) : outsideScriptsInJs(raw);
      texts.push([name, raw]);
      if (found.length) (isPage ? problems : flaggedJs).push({ file: name, found });
    }
  }
  // A .js file counts when a page or another script refers to it. Pages with the policy do not count:
  // it also covers the scripts they load.
  const refersTo = (js, seen = new Set()) => {
    if (seen.has(js)) return false;
    seen.add(js);
    const base = js.split('/').pop();
    return texts.some(([name, text]) => name !== js && text.includes(base)
      && (!blockedFolder(name) || refersTo(name, seen)));
  };
  for (const js of flaggedJs) if (refersTo(js.file)) problems.push(js);
  return { checked, blocked, problems };
}

/** One line for each problem. */
export function failures(problems) {
  return problems.map((p) => `${p.file} loads ${p.found.slice(0, 3).join(', ')}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { checked, blocked, problems } = await findOutsideScripts(process.argv.length > 2 ? process.argv.slice(2) : ['dist']);
  for (const line of failures(problems)) console.error(`outside scripts: ${line}`);
  if (checked === 0) console.error('outside scripts: no pages were checked');
  console.log(`outside scripts: ${checked} files checked, ${blocked} of them pages that block outside scripts, ${problems.length} problem(s)`);
  if (problems.length || checked === 0) process.exit(1);
}

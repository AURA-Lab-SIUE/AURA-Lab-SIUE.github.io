// Link check for a built site. The same file is used by the course site, the textbook, and the lab site.
//
//   quarto run tools/link-check.js               links inside the site; exits 1 when one is broken
//   quarto run tools/link-check.js --outside     the same, then links to other sites (warnings only)
//   quarto run tools/link-check.js --self-test   prove that the check still catches planted faults
//   node scripts/link-check.js                   the lab site, which has no Quarto
//
// Settings for one site are in link-check.json beside this file:
//   dir    the built folder                 site   the address it is served at, with a closing /
//   also   other addresses of the same site skip   folders or files not to check
//   other  first folders on the same host that belong to another site
//
// Inside links are errors. The page or file must exist with the same capital letters, because the
// live server tells Good.html from good.html and Windows does not. A #section or slide must exist too.
// This part uses no network once lychee is on the computer, and takes seconds.
//
// Outside links are warnings and never fail a publish: another site can be slow or refuse a script on
// any day. Sites known to refuse are listed in REFUSES below. A DOI is looked up in the DOI registry,
// because publishers refuse scripts and the registry does not.
//
// The links are read by lychee (https://github.com/lycheeverse/lychee, Apache-2.0 or MIT). It is
// downloaded once from its GitHub release, and its SHA-256 is compared with the pin below on every
// run. To change the version, change VERSION, all four hashes, and the cache key in the workflows.

import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { dirname, join, posix, relative, resolve } from "node:path";
import process from "node:process";
import { fileURLToPath, pathToFileURL } from "node:url";

const VERSION = "0.24.2";
const BUILDS = {
  "win32-x64": ["lychee-x86_64-pc-windows-msvc.zip", "32975d1493ee1a975d6bb41e4fb56fe419cb442ded628bb772ba2e614acfacad"],
  "linux-x64": ["lychee-x86_64-unknown-linux-musl.tar.gz", "73657a111819a30c47c08352896796f23d64e4eb2b3ed39b6d32149241566fc5"],
  "darwin-arm64": ["lychee-aarch64-apple-darwin.tar.gz", "c9d3740ea2d891854d37116c9fba840f37b6e7c89d330e7db84ac333631c4977"],
  "darwin-x64": ["lychee-x86_64-apple-darwin.tar.gz", "887503a9cff667d322b8d0892b40bf49976eb9507af8483220a3706cdad55978"],
};

// Sites that refuse every script, so their answer says nothing about the page. They are counted, not
// asked. Open them by hand once a term. Each line: site or address, answer seen, date seen.
export const REFUSES = [
  ["stackoverflow.com", "403", "2026-12-25"],
  ["github.com/signup", "403", "2026-12-25"],
  ["linkedin.com", "999", "2026-12-25"],
  ["canva.com", "403", "2026-12-25"],
  ["blender.org", "403", "2026-12-25"],
  ["player.vimeo.com", "401", "2026-12-25"],
  ["forbes.com", "403", "2026-12-25"],
  ["marketplace.visualstudio.com/_apis", "405", "2026-12-25"], // an address for programs, not a page
];

// Addresses that are examples for the reader to replace, not links.
const EXAMPLES = ["(?i)//(?:your-?)?(?:github-)?(?:username|yourwebsite)\\.", "(?i)github\\.com/your-?username/"];

const PAGES = /\.html$/i;
const DOWNLOADS = /\.(?:qmd|R|Rmd|md|txt)$/; // files students open on their own computer
const slash = (p) => p.replaceAll("\\", "/");
const rx = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

function sha256(file) {
  return createHash("sha256").update(readFileSync(file)).digest("hex");
}

// Download lychee once, check its hash every time, and unpack it into `into`.
async function getLychee(into) {
  const build = BUILDS[`${process.platform}-${process.arch}`];
  if (!build) throw new Error(`no pinned lychee build for ${process.platform}-${process.arch}`);
  const [name, hash] = build;
  const cache = join(homedir(), ".cache", "aura-link-check", VERSION);
  const file = join(cache, name);
  if (!existsSync(file) || sha256(file) !== hash) {
    const url = `https://github.com/lycheeverse/lychee/releases/download/lychee-v${VERSION}/${name}`;
    let body = null;
    let why = "";
    for (let i = 0; i < 4 && !body; i++) {
      if (i) await new Promise((done) => setTimeout(done, 5000 * i)); // 5, 10, then 15 seconds
      try {
        const r = await fetch(url, { signal: AbortSignal.timeout(60000) });
        if (r.ok) body = new Uint8Array(await r.arrayBuffer());
        else why = `HTTP ${r.status}`;
      } catch (e) {
        why = String(e);
      }
    }
    if (!body) throw new Error(`could not download ${url} (${why})`);
    const got = createHash("sha256").update(body).digest("hex");
    if (got !== hash) throw new Error(`${name} has SHA-256 ${got}, not the pinned ${hash}; it was not used`);
    mkdirSync(cache, { recursive: true });
    const part = `${file}.${process.pid}`;
    writeFileSync(part, body);
    renameSync(part, file);
  }
  const own = join(into, name);
  copyFileSync(file, own);
  if (sha256(own) !== hash) throw new Error(`${name} changed on disk; it was not used`);
  // Windows has its own tar, which opens a .zip; the tar of Git Bash does not.
  const tar = process.platform === "win32" ? join(process.env.SystemRoot ?? "C:\\Windows", "System32", "tar.exe") : "tar";
  const t = spawnSync(tar, ["-xf", name], { cwd: into, encoding: "utf8" });
  if (t.status !== 0) throw new Error(`could not unpack ${name}: ${t.stderr || t.error}`);
  const exe = process.platform === "win32" ? "lychee.exe" : "lychee";
  const at = walk(into).find((f) => f === exe || f.endsWith(`/${exe}`));
  if (!at) throw new Error(`${name} holds no ${exe}`);
  return join(into, at);
}

function walk(dir, under = "") {
  const out = [];
  for (const e of readdirSync(join(dir, under), { withFileTypes: true })) {
    const p = under ? `${under}/${e.name}` : e.name;
    if (e.isDirectory()) out.push(...walk(dir, p));
    else out.push(p);
  }
  return out;
}

function settings(given) {
  const s = { also: [], skip: [], other: [], ...given };
  s.dir = slash(resolve(s.dir));
  s.home = `${pathToFileURL(s.dir).href}/`; // a space in the folder's name is written %20 here
  for (const a of [s.site, ...s.also]) if (!a.endsWith("/")) throw new Error(`link-check.json: ${a} must end with /`);
  return s;
}

// Where an address leads inside the built folder. lychee applies the first rule that fits.
// `copy` is the folder of page copies that lychee reads (see runLychee), and `top` the folder that stands
// for the top of the host there. `mark` stands for the same place in a link such as /img/x.png.
function rules(s, mark, top, copy) {
  const home = s.home.replaceAll("$", "$$$$"); // a $ in an address is not a group number
  const base = new URL(s.site).pathname; // "/v2v-hub/" or "/"
  const out = [];
  const host = new URL(s.site).origin;
  const web = (a) => rx(a).replace(/^https?:/, "https?:"); // http:// opens the same page
  // Another site on the same host stays an outside address, also when it is written without the host.
  for (const o of s.other) out.push([`^(?:${rx(mark)}|${rx(top)}|${web(host)})/${rx(o)}((?:[/?#].*)?)$`, `${host}/${o}$1`]);
  if (base !== "/") out.push([`^(?:${rx(mark)}|${rx(top)})/?$`, `${host}/`]); // the front page of the host
  const starts = [copy, `${mark}${base}`, s.site, ...s.also].map(web);
  for (const from of starts) {
    out.push([`^${from}([^?#]*)(?:\\?[^#]*)?#/(?:\\d+(?:/\\d+)*)?$`, `${home}$1`]); // a deck's start, or a slide by number
    out.push([`^${from}([^?#]*)(?:\\?[^#]*)?#/([^/]+)(?:/\\d+)*$`, `${home}$1#$2`]); // a slide by name
  }
  for (const from of starts) out.push([`^${from}([^?#]*)(?:\\?[^#]*)?(#.*)?$`, `${home}$1$2`]);
  for (const a of [copy, `${mark}${base}`, s.site, ...s.also]) out.push([`^${web(a.slice(0, -1))}(?:\\?[^#]*)?(#.*)?$`, `${home}$1`]); // written without the closing /
  return out;
}

const lines = (t) => t.split("\n").length;

// A page without the text of its scripts, styles, comments, and embedded files, on the same lines. An
// address that starts with // gets https:, since lychee reads the page from a disk and would look there.
function bare(html) {
  return html
    .replace(/<!--[\s\S]*?-->|(<(script|style)\b[^>]*>)[\s\S]*?<\/\2>/gi, (t, tag, name) => `${tag ?? ""}${"\n".repeat(lines(t) - lines(tag ?? ""))}${tag ? `</${name}>` : ""}`)
    .replace(/(\s[\w:-]+=)(["'])data:[^"'<>\s,]*,(?:(?!\2)[\s\S])*\2/g, (t, name, q) => `${name}${q}data:,${q}${"\n".repeat(lines(t) - 1)}`)
    .replace(/(\s(?:href|src|srcset|poster|data-src)\s*=\s*["']?)\/\/(?=\w)/gi, "$1https://");
}

function runLychee(exe, tmp, s, files, extra) {
  // lychee reads copies without the text of scripts and styles. In the pages themselves it takes the
  // word <pre> inside a script for a real one, and then skips the rest of the page, footer included.
  const top = join(tmp, "pages");
  const copy = join(top, new URL(s.site).pathname); // as deep as on the host, so that ../ climbs as far
  rmSync(top, { recursive: true, force: true });
  for (const f of files) {
    mkdirSync(dirname(join(copy, f)), { recursive: true });
    const text = readFileSync(join(s.dir, f), "utf8");
    writeFileSync(join(copy, f), PAGES.test(f) ? bare(text) : text);
  }
  const list = join(tmp, "files.txt");
  const out = join(tmp, "out.json");
  rmSync(out, { force: true });
  writeFileSync(list, files.map((f) => `${slash(join(copy, f))}`).join("\n") + "\n");
  writeFileSync(join(tmp, "none.toml"), ""); // so that no lychee.toml elsewhere is picked up
  const args = ["--config", join(tmp, "none.toml"), "--files-from", list, "--root-dir", `${s.dir}/__top__`, "--index-files", "index.html", "--include-fragments"];
  args.push("--include-verbatim"); // code blocks hold links too
  for (const [a, b] of rules(s, `${s.home}__top__`, pathToFileURL(top).href, `${pathToFileURL(copy).href.replace(/\/$/, "")}/`)) args.push("--remap", `${a} ${b}`);
  for (const e of EXAMPLES) args.push("--exclude", e);
  args.push("--format", "json", "--no-progress", "-v", "--output", out, ...extra);
  const r = spawnSync(exe, args, { cwd: tmp, encoding: "utf8", maxBuffer: 1 << 28, timeout: 180000 });
  // 0 = all links work, 2 = some do not. Anything else means that the check itself did not run.
  if ((r.status !== 0 && r.status !== 2) || !existsSync(out)) {
    throw new Error(`lychee stopped (${r.status ?? r.signal ?? r.error}): ${(r.stderr ?? "").replace(/data:[^\s]+/g, "data:").slice(-600)}`);
  }
  const result = JSON.parse(readFileSync(out, "utf8"));
  for (const [m, by] of Object.entries(result)) {
    if (!m.endsWith("_map")) continue;
    result[m] = Object.fromEntries(Object.entries(by).map(([f, l]) => [slash(relative(copy, resolve(f))), l]));
  }
  result.copies = plain(pathToFileURL(tmp).href);
  return result;
}

function group(found) {
  const by = new Map();
  for (const [what, page] of found) {
    if (!by.has(what)) by.set(what, new Set());
    by.get(what).add(page);
  }
  return [...by].map(([what, pages]) => {
    const p = [...pages].sort();
    return `${what}, linked from ${p.slice(0, 3).join(", ")}${p.length > 3 ? `, and ${p.length - 3} more` : ""}`;
  }).sort();
}

const plain = (u) => { try { return decodeURIComponent(u); } catch { return u; } };

// The addresses in a redirect page made by Quarto's `aliases:`, by section ("" is the page itself).
function redirectMap(html) {
  try {
    const to = JSON.parse(html.match(/var redirects = (\{.*?\});/)[1]);
    return Object.values(to).every((x) => typeof x === "string") ? to : null;
  } catch {
    return null; // some other script
  }
}

// Where a redirect page sends a reader, or null when the page is not one.
function redirectOf(html, frag) {
  const to = redirectMap(html);
  if (to) return to[frag ?? ""] || (to[""] || "/") + (frag ? `#${frag}` : ""); // as Quarto's own script does
  const url = html.match(/http-equiv=["']?refresh["']?[^>]*url='?([^'">]+)/i)?.[1];
  return url === undefined ? null : url + (frag && !url.includes("#") ? `#${frag}` : "");
}

// Where an address on the page `file` leads, worked out as a browser does: a path and section of this
// site, another site (away), or a place on this host that belongs to no site here (stray).
function place(s, file, address) {
  const u = new URL(address.replaceAll("&amp;", "&"), s.site + file.split("/").map(encodeURIComponent).join("/"));
  const at = u.href.replace(/[?#].*$/, "").replace(/^http:/, "https:");
  for (const a of [s.site, ...s.also]) {
    const host = new URL(a).origin;
    if (s.other.some((o) => `${at}/`.startsWith(`${host}/${o}/`))) return { away: true };
    if (`${at}/` === a || at.startsWith(a)) return { path: plain(at.slice(a.length)), frag: u.hash.slice(1) };
  }
  const whole = /^(?:[a-z][a-z0-9+.-]*:|\/\/)/i.test(address);
  return whole || u.pathname === "/" ? { away: true } : { stray: u.pathname };
}

// Whether a page has the section or slide. A deck's slide is written #/name, #/name/2, or #/3.
function hasSection(html, frag) {
  const id = plain(frag ?? "").replace(/^\/([^/]+)(?:\/\d+)*$/, "$1");
  if (/^(?:top|\/)?$/i.test(id) || (frag.startsWith("/") && /^\d+$/.test(id))) return true;
  return new RegExp(`<[^>]*\\s(?:id|name)=(["']?)${rx(id)}\\1[\\s/>]`).test(bare(html));
}

function inside(exe, tmp, s) {
  const all = walk(s.dir);
  const have = new Map(all.map((f) => [f.normalize("NFC"), f]));
  const lower = new Map(all.map((f) => [f.normalize("NFC").toLowerCase(), f]));
  const skipped = (f) => /(?:^|\/)(?:site_libs|pagefind)\//.test(f) || s.skip.some((x) => f === x || f.startsWith(`${x}/`));
  const files = all.filter((f) => !skipped(f) && (PAGES.test(f) || DOWNLOADS.test(f)));
  if (!files.some((f) => PAGES.test(f))) throw new Error(`no pages found in ${s.dir}`);
  const home = plain(s.home).toLowerCase();
  const short = (u) => {
    const p = plain(u);
    return p.toLowerCase().startsWith(home) ? p.slice(home.length).replace(/^__top__\//, "/") : p;
  };
  const found = [];
  // A path inside the site must be there under exactly this name.
  const check = (path, page) => {
    const p = path.normalize("NFC").replace(/\/$/, "");
    const index = p === "" ? "index.html" : `${p}/index.html`;
    if (have.has(p) || have.has(index)) return;
    const near = lower.get(p.toLowerCase()) ?? lower.get(index.toLowerCase());
    found.push([near ? `${p}: the file is named ${near}, with other capital letters` : `${p}: no such file`, page]);
  };

  // Follow a redirect page to the page it leads to, and look for the section there. Null: not a redirect.
  const redirected = (path, frag, hops = 0) => {
    const p = path.normalize("NFC").replace(/\/$/, "");
    const file = have.get(p) ?? have.get(p ? `${p}/index.html` : "index.html");
    if (!file) return hops ? `leads to ${p}, which is not there` : null;
    if (!PAGES.test(file)) return hops ? "" : null;
    const html = readFileSync(join(s.dir, file), "utf8");
    const next = redirectOf(html, frag);
    if (next === null) {
      if (!hops) return null;
      return !frag || hasSection(html, frag) ? "" : `leads to ${file}, which has no section #${plain(frag)}`;
    }
    if (hops > 4) return "redirects in a loop";
    let to;
    try { to = place(s, file, next); } catch { return `leads to ${next}, which is not an address`; }
    if (to.away) return "";
    return to.stray ? `leads to ${to.stray}, which is not on this site` : redirected(to.path, to.frag, hops + 1);
  };

  const r = runLychee(exe, tmp, s, files, ["--offline"]);
  let links = 0;
  for (const m of ["error_map", "timeout_map"]) {
    for (const [f, l] of Object.entries(r[m])) {
      for (const x of l) {
        links++;
        if (plain(x.url).startsWith(r.copies) && !plain(x.url).toLowerCase().startsWith(home)) {
          found.push([`${plain(x.url).slice(r.copies.length + 1).replace(/^pages\//, "")}: outside the built site, so it is not published`, f]);
          continue;
        }
        const text = x.status.text ?? "";
        const wrong = `${x.url} ${text}`.match(/Cannot parse '(.*?)' into a URL/)?.[1];
        if (wrong) {
          found.push([`${wrong}: not an address`, f]);
          continue;
        }
        const [at, frag] = x.url.split("#");
        if (frag && plain(at).toLowerCase().startsWith(home)) {
          const said = redirected(plain(at).slice(home.length), frag);
          if (said !== null) {
            if (said) found.push([`${short(x.url)}: ${said}`, f]);
            continue;
          }
        }
        found.push([`${short(x.url)}: ${/fragment/i.test(text) ? "the page has no such section" : /index file/i.test(text) ? "the folder has no index.html" : /not found/i.test(text) ? "no such file" : text}`, f]);
      }
    }
  }
  for (const [f, l] of Object.entries(r.success_map)) {
    for (const x of l) {
      links++;
      let p = plain(x.url.replace(/[?#].*$/, ""));
      if (`${p}/`.toLowerCase() === home) p += "/"; // a link to the site's own front page
      if (p.toLowerCase().startsWith(home)) check(p.slice(home.length), f);
      else if (p.startsWith("file:")) found.push([`${p.slice(8)}: outside the built site, so it is not published`, f]);
    }
  }
  // Every page must be read to its end: the last link on it has to be among those lychee saw.
  const last = new Map();
  for (const m of ["success_map", "error_map", "timeout_map", "excluded_map", "redirect_map"]) {
    for (const [f, l] of Object.entries(r[m] ?? {})) {
      for (const x of l) last.set(f, Math.max(last.get(f) ?? 0, x.span?.line ?? 0));
    }
  }
  for (const f of files.filter((x) => PAGES.test(x))) {
    const html = readFileSync(join(s.dir, f), "utf8");
    const seen = bare(html);
    const end = [...seen.matchAll(/<a\b[^>]*?\shref=["'](?!["'#]|javascript:)/gi)].at(-1);
    if (end && lines(seen.slice(0, end.index)) > (last.get(f) ?? 0)) {
      found.push([`${f}: lychee stopped at line ${last.get(f) ?? 0}, before the last link`, f]);
    }
    // A redirect page must lead somewhere, from each section it names.
    for (const frag of Object.keys(redirectMap(html) ?? { "": "" })) {
      const said = redirected(f, frag);
      if (said) found.push([`${f}${frag && `#${frag}`}: ${said}`, f]);
    }
  }
  // lychee does not read <script src> or RevealJS's data-src.
  for (const f of files.filter((x) => PAGES.test(x))) {
    const html = bare(readFileSync(join(s.dir, f), "utf8"));
    const tags = [...html.matchAll(/<script\b[^>]*?\ssrc=["']([^"']+)["']/gi), ...html.matchAll(/<(?:img|iframe|video|audio|source|section)\b[^>]*?\sdata-src=["']([^"']+)["']/gi)];
    for (const [, src] of tags) {
      let to;
      try { to = place(s, f, src); } catch { found.push([`${src}: not an address`, f]); continue; }
      if (to.away) continue;
      links++;
      if (to.stray) found.push([`${to.stray}: outside ${new URL(s.site).pathname}`, f]);
      else check(to.path, f);
    }
  }
  if (links === 0) throw new Error("no inside links were read, so nothing was checked");
  return { files: files.length, links, failures: group(found), list: files };
}

function outside(exe, tmp, s, files) {
  const refused = REFUSES.map(([a]) => `^https?://(?:[a-z0-9-]+\\.)*${rx(a)}(?:[/?#]|$)`);
  // First count what is not asked, without the network.
  const dry = runLychee(exe, tmp, s, files, ["--offline"]);
  const all = new Set(Object.values(dry.excluded_map).flat().map((x) => x.url).filter((u) => /^https?:/.test(u)));
  const notAsked = [...all].filter((u) => refused.some((p) => new RegExp(p, "i").test(u)));
  const extra = ["--exclude", "^file:", "--scheme", "http", "--scheme", "https"];
  for (const p of refused) extra.push("--exclude", p);
  extra.push("--remap", "^https?://(?:dx\\.)?doi\\.org/(10\\..+)$ https://doi.org/api/handles/$1");
  extra.push("--timeout", "15", "--max-retries", "1", "--max-concurrency", "24", "--accept", "200..=299,429");
  const r = runLychee(exe, tmp, s, files, extra);
  const seen = new Map(); // address -> [answer, pages]
  for (const m of ["error_map", "timeout_map"]) {
    for (const [f, l] of Object.entries(r[m])) {
      for (const x of l) {
        if (x.url.startsWith("file:")) continue;
        const text = m === "timeout_map" ? "no answer in 15 seconds" : (x.status.text ?? "no answer").replace("Rejected status code: ", "");
        const old = seen.get(x.url) ?? ["", new Set()];
        if (!old[0] || /cached/.test(old[0])) old[0] = text;
        old[1].add(f);
        seen.set(x.url, old);
      }
    }
  }
  const warnings = group([...seen].flatMap(([u, [text, pages]]) =>
    [...pages].map((p) => [`${u.replace("https://doi.org/api/handles/", "https://doi.org/")}: ${text}`, p])));
  return { asked: all.size - notAsked.length, notAsked: notAsked.sort(), warnings };
}

// Each planted fault must be found, and nothing else.
function selfTest(exe, tmp) {
  const dir = join(tmp, "planted here", "docs"); // with a space, as in /Volumes/One Touch
  mkdirSync(join(dir, "sub"), { recursive: true });
  mkdirSync(join(dir, "empty"));
  const good = "<!doctype html><title>g</title><h1 id=\"here\">g</h1><h2 id=\"caf\u00e9\">c</h2>";
  writeFileSync(join(dir, "..", "private.html"), good);
  writeFileSync(join(dir, "empty", "a.csv"), "a");
  for (const f of ["sub/good.html", "sub/index.html", "sub/sp ace.html"]) writeFileSync(join(dir, f), good);
  writeFileSync(join(dir, "old.html"), "<!doctype html><title>r</title><script>var redirects = {\"\":\"sub/good.html\",\"was\":\"sub/good.html#here\"};</script>");
  const redirect = (name, to) => writeFileSync(join(dir, name), `<!doctype html><title>r</title><script>var redirects = ${typeof to === "string" ? to : JSON.stringify(to)};</script>`);
  const fine = { "r-slide.html": "deck.html#/slide-a", "r-number.html": "deck.html#/2/1", "r-top.html": "sub/good.html#top", "r-query.html": "sub/good.html?x=1", "r-file.html": "empty/a.csv", "r-root.html": "/hub/sub/good.html#here", "r-book.html": "/book/ch1.html", "r-away.html": "https://other.example/", "r-home.html": "./" };
  for (const [f, to] of Object.entries(fine)) redirect(f, { "": to });
  redirect("r-named.html", { here: "sub/good.html" });
  redirect("r-script.html", "{a:1}"); // a script that only looks like one
  writeFileSync(join(dir, "deck.html"), "<!doctype html><title>d</title><div class=\"reveal\"><section id=\"slide-a\">x</section><a href=\"#/slide-a\">ok</a></div>");
  writeFileSync(join(dir, "worksheet.qmd"), "Read [this](https://a.example/hub/sub/good.html#here) and [that](https://a.example/hub/sub/bad-download.html).\n");
  const ok = ["sub/good.html", "sub/good.html#here", "sub/", "sub/good.html?x=1#here", "sub/sp%20ace.html", "sub/good.html#caf%C3%A9", "#top", "#", "./#top",
    "https://a.example/hub/", "https://a.example/hub", "https://a.example/hub/sub/good.html#here", "https://b.example/hub/deck.html#/slide-a", "/hub/sub/good.html",
    "/book/x.html", "/book", "https://a.example/book/", "/", "/hub", "deck.html#/slide-a", "deck.html#slide-a", "deck.html#/", "deck.html#/2", "deck.html#/slide-a/1", "old.html", "old.html#here", "old.html#was", "mailto:a@a.example", "https://other.example/x",
    "http://a.example/hub/sub/good.html#here", "//b.example/hub/sub/good.html", "//other.example/x", "../book/", "../book/x.html#y", "../", "../hub/sub/good.html", ...Object.keys(fine), "r-named.html#here"];
  const bad = {
    "sub/gone.html": "sub/gone.html: no such file",
    "sub/good.html#nothere": "sub/good.html#nothere: the page has no such section",
    "sub/Good.html": "sub/Good.html: ",
    "#nope": "index.html#nope: the page has no such section",
    "https://b.example/hub/sub/gone2.html": "sub/gone2.html: no such file",
    "https://a.example/hub/sub/good.html#zip": "sub/good.html#zip: the page has no such section",
    "deck.html#/slide-zz": "deck.html#slide-zz: the page has no such section",
    "empty/": "empty: the folder has no index.html",
    "old.html#gone": "old.html#gone: leads to sub/good.html, which has no section #gone",
    "/sub/good.html": "/sub/good.html: no such file",
    "../private.html": "private.html: outside the built site",
    "http://a.example/hub/sub/gone3.html": "sub/gone3.html: no such file",
    "//a.example/hub/sub/gone4.html": "sub/gone4.html: no such file",
  };
  const badRedirects = {
    "r-gone.html": [{ "": "sub/gone5.html" }, "r-gone.html: leads to sub/gone5.html, which is not there"],
    "r-noslide.html": [{ "": "deck.html#/slide-zz" }, "r-noslide.html: leads to deck.html, which has no section #/slide-zz"],
    "r-stray.html": [{ "": "/elsewhere/x.html" }, "r-stray.html: leads to /elsewhere/x.html, which is not on this site"],
    "r-part.html": [{ "": "sub/good.html", old: "sub/gone6.html" }, "r-part.html#old: leads to sub/gone6.html, which is not there"],
    "r-loop.html": [{ "": "r-loop.html" }, "r-loop.html: redirects in a loop"],
  };
  for (const [f, [to]] of Object.entries(badRedirects)) redirect(f, to);
  const page = (links, rest = "") => `<!doctype html><title>t</title><h1 id="top">t</h1>${links.map((u) => `<a href="${u}">x</a>`).join("\n")}${rest}`;
  const s = settings({ dir, site: "https://a.example/hub/", also: ["https://b.example/hub/"], other: ["book"] });
  const problems = [];
  writeFileSync(join(dir, "worksheet-ok.qmd"), "x\n");
  writeFileSync(join(dir, "index.html"), page([...ok, ...Object.keys(bad)],
    "<img src=\"pic.png\" alt=\"\"><script src=\"gone.js\"></script><script src=\"http://[bad\"></script><p>say \"data: <a href=\"after-data.html\">x</a></p><link rel=\"stylesheet\" href=\"gone.css\"><!-- <a href=\"old.html\">x</a> --><pre>&lt;a href=\"shown.html\"&gt;</pre><script>/* a <pre> in a script */</script>\n<footer><a href=\"footer.html\">x</a></footer>"));
  const want = [...Object.values(bad), ...Object.values(badRedirects).map(([, w]) => w), "http://[bad: not an address", "after-data.html: no such file", "pic.png: no such file", "gone.js: no such file", "gone.css: no such file", "footer.html: no such file", "sub/bad-download.html: no such file"];
  const got = inside(exe, tmp, s).failures;
  for (const w of want) if (!got.some((g) => g.includes(w))) problems.push(`link-check self-test: did not catch ${w}`);
  if (got.length !== want.length) problems.push(`link-check self-test: ${got.length} findings, expected ${want.length}: ${got.join(" | ")}`);
  for (const f of Object.keys(badRedirects)) rmSync(join(dir, f));
  writeFileSync(join(dir, "index.html"), page(ok));
  writeFileSync(join(dir, "worksheet.qmd"), "Read [this](https://a.example/hub/sub/good.html#here).\n");
  for (const f of inside(exe, tmp, s).failures) problems.push(`link-check self-test: false alarm, ${f}`);
  // The same for a site at the top of its host, such as the lab site.
  const top = settings({ dir, site: "https://a.example/", other: ["hub", "book"] });
  writeFileSync(join(dir, "worksheet.qmd"), "x\n");
  writeFileSync(join(dir, "index.html"), page(["/", "/#top", "https://a.example/", "https://a.example", "http://a.example/sub/good.html", "//a.example/sub/good.html", "book/", "sub/../hub/x.html", "/sub/good.html#here", "/hub/any.html", "https://a.example/hub/", "/book"]));
  for (const f of inside(exe, tmp, top).failures) problems.push(`link-check self-test: false alarm at the top of a host, ${f}`);
  writeFileSync(join(dir, "index.html"), page(["/sub/gone.html", "https://a.example/sub/good.html#zip"]));
  const two = inside(exe, tmp, top).failures.length;
  if (two !== 2) problems.push(`link-check self-test: ${two} findings at the top of a host, expected 2`);
  return problems;
}

// For tools/predeploy-check.ts and the command line. Never throws: a check that did not run is a failure.
export async function checkLinks(given, { alsoOutside = false } = {}) {
  const started = Date.now();
  const tmp = mkdtempSync(join(tmpdir(), "link-check-"));
  const out = { files: 0, links: 0, seconds: 0, failures: [], warnings: [], asked: 0, notAsked: [] };
  try {
    const exe = await getLychee(tmp);
    out.failures.push(...selfTest(exe, tmp));
    if (given) {
      const s = settings(given);
      const r = inside(exe, tmp, s);
      Object.assign(out, { files: r.files, links: r.links });
      out.failures.push(...r.failures);
      out.seconds = (Date.now() - started) / 1000;
      if (alsoOutside) {
        try {
          Object.assign(out, outside(exe, tmp, s, r.list));
        } catch (e) {
          out.warnings = [`the outside links were not checked: ${e.message}`];
        }
      }
    }
  } catch (e) {
    out.failures.push(`the link check did not run: ${e.message}`);
  } finally {
    try { rmSync(tmp, { recursive: true, force: true }); } catch { /* a temporary folder of ours */ }
  }
  out.seconds ||= (Date.now() - started) / 1000;
  return out;
}

export function readSettings(changes = {}) {
  const here = dirname(fileURLToPath(import.meta.url));
  return { ...JSON.parse(readFileSync(join(here, "link-check.json"), "utf8")), ...changes };
}

export function printWarnings(r) {
  console.log(`Outside links: ${r.asked} addresses asked, ${r.warnings.length} with a warning; ${r.notAsked.length} not asked, on sites that refuse scripts.`);
  for (const w of r.warnings) console.log(process.env.GITHUB_ACTIONS ? `::warning title=Outside link::${w}` : `  warning: ${w}`);
}

const args = (globalThis.Deno?.args ?? process.argv.slice(2)).map(String);
const main = globalThis.Deno ? import.meta.main : process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (main) {
  const test = args.includes("--self-test");
  const dir = args.find((a) => a.startsWith("--dir="))?.slice(6);
  const r = await checkLinks(test ? null : readSettings(dir ? { dir } : {}), { alsoOutside: args.includes("--outside") });
  if (!test) console.log(`Links inside the site: ${r.links} in ${r.files} files, ${r.seconds.toFixed(1)} seconds.`);
  if (args.includes("--outside")) printWarnings(r);
  for (const f of r.failures) console.error(`  broken: ${f}`);
  console.log(r.failures.length ? `FAIL: ${r.failures.length} problem(s)` : "PASS");
  process.exit(r.failures.length ? 1 : 0);
}

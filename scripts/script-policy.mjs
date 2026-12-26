// Blocks scripts from other sites on pages that this repository keeps as they were made.
//
// The pages in BLOCKED run scripts from other sites, and this site shares its web address with the
// student Workspace (see outside-scripts.mjs). copy-legacy.mjs adds a content security policy to each
// page's copy in dist/, so a visitor's browser refuses those scripts and the files here stay unchanged.
// It is a tag in the page because GitHub Pages cannot send the policy as a header. The browser applies
// the tag only to what comes after it, so it goes first in the head.

export const BLOCKED = ['masscomm-preview', 'sample-portfolios'];

// This site's own files and code written in the page still run, and so does eval: the saved Wix pages
// replace themselves with a blank page when the browser refuses it. connect-src keeps a page from fetching
// another site's code as text and running it that way. There is no blob: or data: in script-src.
export const POLICY = "script-src 'self' 'unsafe-inline' 'unsafe-eval'; connect-src 'self'";
const TAG = `<meta http-equiv="Content-Security-Policy" content="${POLICY}">`;

/** The place just inside the head, or just after <html> or the doctype when the page has no head tag. */
export function headStart(html) {
  // Comments are blanked, at the same length, so that a tag named in one is not taken for the real one.
  const seen = html.replace(/<!--[\s\S]*?(?:-->|$)/g, (c) => ' '.repeat(c.length));
  const at = seen.match(/<head(\s[^>]*)?>/i) ?? seen.match(/<html(\s[^>]*)?>/i) ?? seen.match(/<!doctype[^>]*>/i);
  return at ? at.index + at[0].length : 0;
}

/** The page with the policy as the first thing in its head. */
export function addPolicy(html) {
  const i = headStart(html);
  return hasPolicy(html) ? html : html.slice(0, i) + TAG + html.slice(i);
}

/** Whether the page carries the policy where it covers every script: first in the head, with no script before it. */
export function hasPolicy(html) {
  const i = headStart(html);
  return html.startsWith(TAG, i) && !/<script\b/i.test(html.slice(0, i));
}

/** The BLOCKED folder a file is in, or undefined. */
export function blockedFolder(file) {
  return BLOCKED.find((k) => `/${file}`.includes(`/${k}/`));
}

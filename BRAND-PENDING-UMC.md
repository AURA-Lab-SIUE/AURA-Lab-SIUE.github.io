# Brand status: what UMC has supplied and what is still pending

## The answers so far

1. **2026-09-11, Philip Sherrill (Director of Creative and Design):** use the standard SIUE signature line as the primary brand identifier on the site, and identify AURA Lab and Mass Communications through page content and hierarchy. Units do not make their own marks. Do not restore the retired artwork in `brand/_retired-2026-09/`.
2. **2026-10-30, Sherrill, on the AURA Lab identity request:** an SIUE signature line lockup for AURA Lab, plus an SIUE lettermark lockup with "AURA Lab" underneath for the GitHub profile image and software icons. Requested through UMC's intake form the same day.
3. **2026-12-09, Kris Crosby (Lead Graphic Designer and Brand Manager, University Marketing and Communications):** sent the **AURA LAB secondary wordmark lockup** (SIUE over AURA LAB) in seven color versions for digital, CMYK, and PMS 186 C. Crosby's terms, quoted:
   - "These marks can be used for stationary (not print publications headers/masthead), digital/social media profiles, and merchandise use."
   - "When using these marks, please make sure to adhere to the university's VIR (visual identity requirements) guidelines for use and clear space."
   - "Please make sure that we see proofs of any material using these marks for final branding use approval."

4. **2026-12-14, Crosby:** sent the **AURA Lab signature line lockup** (the SIUE signature line with "AURA Lab" and "Avatars, Users, Relationships and Affect" beneath) in four color versions for digital and CMYK.
5. **2026-12-22, UMC's reply on the proofs of 2026-12-10**, quoted:
   - "Normally for all academic/institutional applications the "Signature Line wordmark" would be use, but since this is matter of avatar/profile icon dimension fit the spirit/wordmark would be allowed."
   - "I would suggest using the correct "AURA_Signature Line wordmark" for the site social card, since it would have the space for the full "Signature Line wordmark"."

   So the secondary wordmark is allowed for avatars and profile icons. It is not approved for the social card.

6. **2026-12-22, Crosby, on the share image proof** (the AURA Lab signature line lockup, `1_color_white` on SIUE Red, 1200 x 630), quoted: "Approved to move forward with."

The master files are not in this repository. They are kept as received at `O:\20-research\aura-lab\brand\umc-marks-2026-12-09\` (secondary wordmark) and `O:\80-service-hr\service\siue-brand-guidelines\aura-lab\signature-line-2026-12-14\` (signature line lockup).

## What is in place

| Where | State |
|---|---|
| `src/components/Nav.astro` | Official signature line, upper left, linking to siue.edu. Black on light, white on dark. Unchanged by the 2026-12 deliveries. |
| `public/img/siue-signature-line-*.png` | Official artwork, unmodified, from the UMC wordmarks download page. Never redraw, recolor, or crop. |
| `public/og-card-signature-line.png` (social card, 1200 x 630) | UMC's AURA Lab signature line lockup, digital `1_color_white`, scaled to 90% on SIUE Red `#E5182D`. Approved by UMC on 2026-12-22. The margins are at least 130 px; the required clear space is 114 px (VIR p. 19). |
| `public/og-card.png` | The earlier card, SIUE's single E. No page points to it. It stays so that links already shared keep their image. |
| GitHub organization avatar | The AURA LAB secondary wordmark, digital `1_color_white` on SIUE Red `#E5182D`, 500 x 500. Allowed by UMC on 2026-12-22 for avatars and profile icons. The owner uploads it in the organization settings. |
| R Companion listing image (`media/icon.png` in AURA-Lab-SIUE/r-companion) | The same artwork at 128 x 128, allowed on the same terms. It reaches the extension stores with the next release after 0.7.6. |
| Favicon, `icon-32.png`, `apple-touch-icon.png`, manifest icons | SIUE's single E, unchanged. Approved by Keith Harris on 2026-09-14 for browser tab and app icons; every size is a downscale of the official SIUE Android app icon at 512 px (masters at `O:\80-service-hr\service\masscomm-website-redesign\siue-brand-e\`). The lockup is not legible at these sizes. |
| `src/styles/tokens.css` | `--accent-text` is ink on both themes. **Red carries no text anywhere on the site.** |
| `scripts/copy-legacy.mjs` | `_archive` is not published. Files stay in the repository and are not served. |

**Why "AURA Lab" is not next to the signature line:** units may not place their names above, below, or alongside it except through an approved lockup (VIR p. 7). The site header uses the signature line without the lab lockup, so the institutional mark and the site name stay visibly separate. Do not "tidy" them onto one line, and do not set the secondary wordmark beside the signature line.

**Signature line clear space (VIR p. 19):** no page element may enter a margin equal to the height of the signature line. `Nav.astro` sets 36 px of padding above and below the 36 px mark, and 24 px around the 24 px mark at 640 px wide and below. Do not reduce it.

## Rules for the AURA LAB secondary wordmark

- **Clear space (VIR p. 20, and UMC's clear-space sheet of 04/16/2026):** at least half the height of the whole lockup (SIUE plus AURA LAB) on every side, page and image edges included.
- **Minimum size (house floor, because the VIR sets no number, only legibility on p. 20):** on screen, the lockup at least 76 px wide, which puts the AURA LAB line at 10 px or taller; in print, at least 1 in wide. The floor applies to the image as delivered. GitHub and VS Code then show profile and listing images smaller than the file, and at those sizes the AURA LAB line can fall below 10 px. UMC saw the proofs for those uses and allowed the mark on 2026-12-22.
- **Medium:** `digital` files for screens; `CMYK` or `PMS 186 C` files for print.
- **Background:** pick the color version UMC named for the ground. On SIUE Red, use `1_color_white`, `K outline_for red background`, or `white outline_for red_K background`. Profile images go on red (VIR p. 37).
- **Never** recreate, recolor, crop into, or edit the artwork (VIR p. 9). Scaling is the only change.
- **Proof first:** any other use goes to UMC as a proof before it is published. Avatars and profile icons are allowed (2026-12-22).

## Pending

| Item | State | What moves it |
|---|---|---|
| AURA Lab signature line lockup | Used on the social card only | Any other use needs its own proof to UMC. Its clear space is the height of the two SIUE lines, on every side (VIR p. 19). |

## Color rule, from UMC directly

Where there is any contrast concern, **use black or white for text** depending on the background, rather than introducing color variations outside the approved palette. That is why red is not a text color here even on the light theme, where it would have passed AA at 4.67:1.

## Do not revert

The approved palette, the Source Sans 3 / Source Serif 4 typefaces, the heading order, and the WCAG 2.1 AA basis. Related: the MassComm Checkout deployment carries its own `BRAND-PENDING-UMC.md` in the gearout repo.

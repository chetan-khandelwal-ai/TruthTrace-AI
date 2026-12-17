# TruthTrace design

Plain HTML, CSS and ES modules. No framework, no build step. Tokens live in `frontend/css/tokens.css`.

## Font choice

**Anek Latin + Anek Devanagari**, self-hosted from `frontend/fonts/` as woff2 with `font-display: swap`. Both are variable (weight 100-800, width 75-125%), SIL OFL 1.1 (`fonts/OFL.txt`). One family with matching Latin and Devanagari cuts keeps Hindi and English at the same weight and rhythm, which a system Devanagari fallback would not. Files are the Google Fonts subsets listed in the API contract: `anek-latin.woff2` (latin), `anek-latin-ext.woff2` (latin-ext), `anek-devanagari-sm.woff2`, each with its `unicode-range`. The Devanagari file is a 216 KB subset of the Google file (Devanagari block only, weight pinned to 400-700, width axis fixed, hinting removed; made with fonttools). It loads only when Devanagari text is on the page. Stack: `"Anek Latin","Anek Devanagari",system-ui,sans-serif`. Tabular figures on. Hindi gets line height 1.65 (Latin 1.5). The quoted claim uses `font-stretch: 85%`.

## Tokens (CSS variables)

| Group | Tokens |
|---|---|
| Surface | `--ground` `#F2F4F6`, `--surface` `#FFFFFF`, `--ink` `#151A21`, `--ink-muted` `#56606C`, `--line` `#CBD2DA`, `--line-strong` `#8C96A2` |
| Dark surface | ground `#12171D`, surface `#1B222B`, ink `#EEF1F4`, muted `#A3ADB9`, line `#333D49`, line-strong `#6B7683` |
| Type | `--fs-0` .8125rem, `--fs-1` .9375rem, `--fs-2` 1.0625rem, `--fs-3` 1.375rem, `--fs-4` clamp 1.5-2.125rem, `--fs-5` clamp 2-3rem |
| Space | `--s-1..8`: 4, 8, 12, 16, 24, 32, 48, 72 px |
| Radius | `--r-ctl` 4px, `--r-panel` 8px |
| Other | `--target` 44px, `--measure` 680px, `--wide` 1120px, `--t-marker` 300ms (0 under reduced motion) |

Theme follows `prefers-color-scheme`. `data-theme="light|dark"` on `<html>` overrides it. No theme toggle is shown: the contract has no i18n key for one and the plan puts only the language toggle in the header.

## Verdict scale

Orange to blue, grey midpoint, colour-blind safe (no red-green pair). Colour is never the only signal: the label word, score and marker position always appear together, each band is named under the scale, and the swatch beside the verdict word is decoration.

| Theme | Band | Colour | Contrast on surface | Contrast on ground |
|---|---|---|---|---|
| Light | False | `#C2410C` | 5.18 | 4.7 |
| Light | Mostly false | `#D4691F` | 3.6 | 3.26 |
| Light | Unverified | `#7D8691` | 3.69 | 3.35 |
| Light | Mostly true | `#3A74B5` | 4.83 | 4.38 |
| Light | True | `#1D4F91` | 8.14 | 7.38 |
| Dark | False | `#F26A2E` | 5.25 | 5.9 |
| Dark | Mostly false | `#F0A06A` | 7.59 | 8.53 |
| Dark | Unverified | `#8A929B` | 5.09 | 5.72 |
| Dark | Mostly true | `#8DB8EE` | 7.8 | 8.77 |
| Dark | True | `#5B93D3` | 5.01 | 5.63 |

Non-text graphics need 3:1. Light "Unverified" `#7D8691` and the dark scale meet it on the surface where the scale is drawn. The verdict word itself is set in ink, not in the band colour, because the lighter band colours fail 4.5:1 as text.

## Text contrast

| Pair | Colours | Ratio |
|---|---|---|
| ink on ground (light) | `#151A21` on `#F2F4F6` | 15.85 |
| muted on surface (light) | `#56606C` on `#FFFFFF` | 6.39 |
| muted on ground (light) | `#56606C` on `#F2F4F6` | 5.8 |
| ink on ground (dark) | `#EEF1F4` on `#12171D` | 15.89 |
| muted on surface (dark) | `#A3ADB9` on `#1B222B` | 7.05 |
| muted on ground (dark) | `#A3ADB9` on `#12171D` | 7.92 |
| button text (light) | `#FFFFFF` on `#151A21` | 17.48 |
| button text (dark) | `#12171D` on `#EEF1F4` | 15.89 |
| stance supports text (light) | `#1D4F91` on `#FFFFFF` | 8.14 |
| stance contradicts text (light) | `#C2410C` on `#FFFFFF` | 5.18 |

All meet 4.5:1 (AA). Focus ring is `--focus` (ink) 2px with 2px offset on every focusable element.

## Components

- Evidence scale: SVG `role="img"` with the full sentence as `aria-label`; five segments, marker slides from centre once, range drawn as a bracket under the track (not a tint over the bands). Compact variant drops the band names.
- Sources: rows with dividers, domain as text (no favicons), credibility badge (text plus a 3-dot fill level, so it is not colour only), stance in words.
- History and share: native `<dialog>`; share card is drawn on canvas in the light palette after `document.fonts.ready`.
- Result layout: single 680px column; at 1024px and wider the lead column is sticky and the evidence is on the right.
- Motion: marker slide and the pulse on the current stage only. Both stop under `prefers-reduced-motion`.

## Security notes for the UI

- `render.js` and all modules build DOM with `createElement` and `textContent`. No `innerHTML` anywhere.
- Google search suggestions go only into `<iframe sandbox="allow-popups allow-popups-to-escape-sandbox" srcdoc>`, and only for `evidence: "gemini"` claims.
- `_headers` CSP: scripts `'self'` only. `style-src` includes `'unsafe-inline'` because the srcdoc iframe inherits the policy and Google's snippet uses inline styles.

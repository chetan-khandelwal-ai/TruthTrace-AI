# TruthTrace-AI: Build Plan v2

Tagline: **Think before you believe.**
Status: plan only. No code written yet. Supersedes `plan.md` (kept unchanged).

## 0. What changed from v1, and why

Ranked by impact. Each item points to the section that now holds the fix.

| # | Severity | v1 problem | v2 fix | Section |
|---|---|---|---|---|
| 1 | High | `/api/share` accepts any `{result}` from the browser, so anyone can publish a forged "Real, 95" card on our domain | Share takes a server-issued `checkId`; the Worker copies its own stored result | 5, 8 |
| 2 | High | Design direction (warm off-white paper, serif headings, monospace scores, newsroom layout) matches three of the most common AI-generated looks listed in the frontend-design skill | New subject-grounded direction, one type family for Latin and Devanagari, no mono, no cream | 7.4 |
| 3 | High | Red/amber/green verdict scale fails for red-green colour blindness (about 1 in 12 men) | Orange-to-blue diverging scale with a grey midpoint, plus label and shape | 7.4 |
| 4 | High | Google Search grounding has display terms (search suggestions must be shown) and v1 ignores them; v1 also assumes `groundingMetadata` with direct URLs | Render `search_suggestions`; read citations from `url_citation` annotations; confirm caching and sharing are allowed | 4, 12 |
| 5 | High | KV used for rate limiting: KV is eventually consistent, allows about 1 write per second per key, and the free plan has a small daily write budget | Workers Rate Limiting binding for limits; KV only for cache and shares | 3, 8 |
| 6 | Medium | Semicircle gauge plus needle plus uncertainty arc plus confidence word: four signals for one idea, and the gauge is a dashboard cliché that is cramped at 360 px | Verdict word leads; a horizontal five-band evidence scale with a marker and a range band; the number is secondary | 6, 7.5 |
| 7 | Medium | The share PNG shows claim, score and label but no confidence or date, which breaks the plan's own "never a bare number" rule | Card carries confidence, source count and check date | 6 |
| 8 | Medium | Staged loading text ("Searching sources"...) is not tied to real work, so it is decorative | Worker streams real stage events (NDJSON) | 5, 7.5 |
| 9 | Medium | Four check routes and two result shapes (single vs breakdown) mean two renderers | Two routes: `/api/extract` (image or URL to text) and `/api/check` (text to 1-5 claims). Results are always a list | 5 |
| 10 | Medium | The model returns both score and label, then code retries when they disagree | Model returns score; the Worker derives the label from the band. No mismatch is possible | 4 |
| 11 | Medium | "Fewer than 2 independent sources" is undefined; syndicated wire copies would count twice | Independent = distinct registrable domain, and copies of the same wire story count once | 4 |
| 12 | Medium | Indian misinformation is often real media in the wrong context (old photo, satire, clipped video). A true/false score cannot express that | Optional `flags` field: `missing_context`, `old_media`, `satire` | 5, 6 |
| 13 | Medium | Image check reads text only, but the UI does not say so; users will assume the photo itself was verified | Fixed line on image results: "We checked the text in this image, not where the photo came from." | 6 |
| 14 | Medium | Model output (reasoning, titles) is untrusted, and v1 does not say how it is rendered | `textContent` only, never `innerHTML`; CSP via Pages `_headers` | 8 |
| 15 | Medium | No fixed test set, so "known true claim scores 81+" cannot be repeated | `eval/claims.json` (30 claims, half Hindi) plus one script, run from phase 1 | 10, 11 |
| 16 | Low | Paste URL builds an SSRF-guarded fetcher and an HTML extractor | Try Gemini's URL Context tool first (Google fetches the page); keep the Worker fetcher only as a fallback | 4, 8 |
| 17 | Low | Example claims cost an API call each and can hit the rate limit on a first visit | Examples ship as static, dated results in `data/examples.json` | 6 |
| 18 | Low | Skill list includes ui-styling (Tailwind and shadcn) for a plain-CSS, no-build project; design-taste-frontend's gate is built for marketing pages | Drop ui-styling; use design-taste-frontend for its anti-slop and copy rules only; add security-and-hardening | 7.1 |
| 19 | Low | History search and label filter for at most 50 items | Plain list with delete and clear all. Search later if anyone asks | 6 |
| 20 | Low | Theme toggle and language toggle both in the header | Theme follows the system setting; only the language toggle is in the header | 7.5 |
| 21 | Low | Browser testing route not stated. On this Mac, Obscura blocks localhost and draws Devanagari as empty boxes | `playwright-core` driving the installed Chrome | 10 |
| 22 | Low | Label "Fake" implies intent; Indian fact-checkers (BOOM, Alt News, PIB) use "False" | Labels: False, Mostly false, Unverified, Mostly true, True (open question 6) | 4 |

## 1. What it does

The user pastes a claim, a headline, a news URL, or a screenshot. The app checks it against trusted news sites and fact-checkers, then returns:

- a **verdict label** (False, Mostly false, Unverified, Mostly true, True),
- a **truth score** from 0 to 100 and a **confidence level** (low, medium, high),
- a short reason in the user's language,
- source rows with a credibility rating (High, Medium, Low, Unrated) and whether each source supports or contradicts the claim,
- published fact-checks first, when any exist.

A score is an evidence-based estimate. The UI says so next to the score, not only in the footer, and never shows a number without its confidence and source count.

## 2. Scope

| Tier | Feature |
|---|---|
| v1 core | Text check, evidence scale with confidence, credibility badges, published fact-checks, history in localStorage, share link and PNG card, English and Hindi |
| v1 extended | Image (text in screenshots via Gemini vision), paste URL, automatic breakdown of long text into up to 5 claims, context flags |
| Not in v1 | Accounts, payments, browser extension, WhatsApp bot, video verification, reverse image search, history search |

## 3. Tech stack

- **Frontend:** plain HTML, CSS, JavaScript (ES modules). No framework, no build step. Cloudflare Pages.
- **Backend:** one Cloudflare Worker. Holds all keys as secrets.
- **AI:** Gemini API with Grounding with Google Search, URL Context, and vision.
- **Second evidence source:** Google Fact Check Tools API.
- **Rate limiting:** Workers Rate Limiting binding (periods of 10 or 60 seconds, counted per Cloudflare location; Wrangler 4.36+).
- **Storage:** Cloudflare KV for the result cache and shared results. Browser `localStorage` for history.

Secrets (`wrangler secret put`, never in the repo or the browser): `GEMINI_API_KEY`, `GOOGLE_FACT_CHECK_API_KEY`.
Plain vars: `GEMINI_MODEL_EVIDENCE`, `GEMINI_MODEL_JUDGE`, `ALLOWED_ORIGIN`.

Reference project: `TruthTrace-AI-main.zip` (Worker, Tavily, Fact Check API, 3 keys, text verdict only). We keep its Worker layout and its "only judge from supplied sources" rule, drop Tavily and Tesseract, and add the score.

## 4. Architecture

```
Browser (Pages) --NDJSON stream--> Worker --> Gemini (search grounding, URL context, vision)
                                         --> Google Fact Check Tools
                                         --> Rate Limiting binding
                                         --> KV (result cache, shared results)
```

### 4.1 API facts to confirm before coding

Checked against the live Gemini docs on 2026-12-17:

- The docs now show an Interactions API (`POST /v1beta/interactions`, `Api-Revision` header). Grounded answers carry `url_citation` annotations (`url`, `title`, `start_index`, `end_index`) and a `google_search_result` step with a `search_suggestions` HTML snippet. Use these field names, not v1's `groundingMetadata`, unless we deliberately stay on the older `generateContent` API.
- **Search suggestions must be displayed** under the grounding terms of service. The result view reserves a slot for them (7.5).
- Structured output combined with Google Search is in **preview** for Gemini 3 and 4 models only. We still use two calls (4.2), because the second call is what stops invented URLs. A one-call version can be tried later as a cost experiment.
- Model names in the docs: `gemini-4-carbon`, `gemini-4-neon`, `gemini-4-hydrogen`, `gemini-3.8-flash`. The reference project's `gemini-3.5-flash-lite` must be checked against the current model list.
- Read the grounding terms for whether grounded results may be cached for 24 hours and shared for 30 days. If not, cache only Fact Check results and drop the 30-day share (open question 7).

### 4.2 Two-stage pipeline

1. **Evidence call** (with Google Search on; for URLs, URL Context too). Returns grounded text and citations. Fact Check Tools runs in parallel.
2. **Worker builds the source list** from citations only: dedupe by registrable domain, give each an id (`S1`...`Sn`), attach credibility from `credibility.json`.
3. **Judge call** gets the claim, the numbered sources with their cited text, and the Fact Check results. It returns strict JSON: `score`, `confidence`, `reasoning`, `flags`, and a stance for each source id. Unknown ids are dropped. The judge cannot add a URL because it only ever sees ids.

### 4.3 Score rules (judge prompt states them; `score.js` enforces them)

- Bands: 0-20 False, 21-40 Mostly false, 41-60 Unverified, 61-80 Mostly true, 81-100 True. **The Worker derives the label from the score.**
- Independent sources = distinct registrable domains. Several outlets running the same wire story count once (match on near-identical cited text).
- Fewer than 2 independent sources: confidence forced to `low`, score clamped to 41-60.
- A matching published fact-check with a clear rating overrides weaker evidence and is shown first. Its rating maps to a band (False to 0-20, and so on) and caps the score at that band.
- No evidence at all is a normal result (Unverified, low confidence, "no sources found"), not an error.
- Uncertainty range shown on the scale is fixed in code: high plus or minus 5, medium plus or minus 12, low plus or minus 20, clipped to 0-100.
- Bad JSON: one retry, then a friendly error.

## 5. API contract

All routes return `{ok:true, data}` or `{ok:false, error:{code, message}}`. Error codes: `RATE_LIMITED` (with `retryAfter`), `INPUT_INVALID`, `URL_BLOCKED`, `IMAGE_UNREADABLE`, `UPSTREAM_FAILED`.

| Route | Input | Output | Notes |
|---|---|---|---|
| `POST /api/extract` | `{kind:"image", image:"data:image/jpeg;base64,..."}` or `{kind:"url", url}` | `{text, title?, sourceUrl?}` | Image: max 4 MB after client resize to 1600 px, png/jpg/webp checked by magic bytes. URL: Gemini URL Context first, Worker fetch fallback |
| `POST /api/check` | `{text, lang}` | NDJSON stream: `{stage}` lines, then one `{result}` line | Max 8,000 chars. Short text (one claim) gives 1 claim; long text is split into up to 5 claims, checked in parallel |
| `POST /api/share` | `{checkId}` | `{id}` | Copies the Worker's own stored result to a 30-day key. Never accepts a result body |
| `GET /r/:id` | none | HTML | Read-only result page with OG tags and the share image |

Stages streamed: `searching`, `factchecks`, `weighing`, `done`. The UI shows only stages that really happened.

Check response:

```json
{
  "checkId": "c_8f3k2...",
  "checkedAt": "2026-12-17T10:42:00Z",
  "lang": "hi",
  "overall": {"score": 34, "label": "Mostly false", "confidence": "medium"},
  "claims": [
    {
      "claim": "string",
      "score": 34,
      "label": "Mostly false",
      "confidence": "medium",
      "range": [22, 46],
      "flags": ["old_media"],
      "reasoning": "2-3 sentences in the user's language",
      "sources": [
        {"id":"S1","domain":"reuters.com","title":"...","url":"https://...",
         "stance":"contradicts","credibility":"high","kind":"news"}
      ],
      "factChecks": [{"publisher":"BOOM","rating":"False","url":"https://...","date":"2026-11-02"}]
    }
  ],
  "searchSuggestionsHtml": "<!-- from Google, rendered as required -->"
}
```

`overall` equals the single claim when there is one. With several, the lowest-scoring major claim caps the overall score, and the UI says so in one line.

## 6. Feature design notes

**Evidence scale.** A horizontal bar split into the five bands, each band labelled in words. A marker sits at the score; a lighter band shows the uncertainty range. Under it, one sentence: "34 out of 100. Medium confidence, based on 4 sources." The same component, smaller and without band labels, is used in breakdown rows and history. It is an SVG with `role="img"` and an `aria-label` that reads the same sentence.

**How we scored this.** A `<details>` element under the scale that lists the band table and the rules in 4.3 in plain words. This is the transparency a fact-check tool needs, and it costs one static block.

**Source credibility.** `credibility.json` maps about 150 domains to High, Medium or Low (wire services, major national papers, PIB, Alt News, BOOM = High). Unknown domains show "Unrated" in grey. The model never rates sites. Each source row shows the domain as text (no third-party favicon service, which would leak which sources a user viewed).

**Context flags.** Shown as a sentence above the reasoning, not a coloured chip: "This photo is real but older than the claim says."

**Image results.** Always show: "We checked the text in this image, not where the photo came from." The extracted text is shown and editable before the check runs.

**History.** `localStorage` key `tt_history`, newest first, capped at 50, storing the check response. Plain list (claim, label, mini scale, date) with delete per row and clear all. Nothing is sent to the server.

**Share.** A `/r/:id` link and a PNG drawn client-side on `<canvas>`: claim (wrapped, max 3 lines), verdict word, scale, confidence, source count, check date, site name. Wait for `document.fonts.ready` before drawing so Devanagari renders. Web Share API with files when available, download otherwise. The shared page shows "Checked on 17 Dec 2026" and a "Check it again" button, because news moves.

**Examples.** Three evergreen claims (one true, one false, one unverifiable, at least one in Hindi) with precomputed results in `data/examples.json`. Clicking one shows its stored result instantly with its date and costs no API call.

**Hindi and English.** UI strings in `i18n/en.json` and `i18n/hi.json` from the first frontend phase, so no string is ever hard-coded. The header toggle sets `<html lang>` and is saved in `localStorage`. `lang` tells Gemini which language to write `reasoning` in; the claim itself may be in either language or Hinglish.

**Paste URL.** Gemini URL Context reads the page. If that fails or is unavailable, the Worker fetcher (8) extracts title and main text with `HTMLRewriter`, capped at 8,000 characters. Either way the text goes through `/api/check`, which splits it into claims.

## 7. UI/UX design process

### 7.1 Skills to use (top 10), in order

| # | Skill | Used for |
|---|---|---|
| 1 | **unslop** (mandatory) | Visual avoid-list for this domain. Every screen is checked against it |
| 2 | frontend-design | Design plan (palette, type, layout, principles), then a review of that plan against generic defaults before any code |
| 3 | ui-ux-pro-max | `--design-system` run for palette and type candidates, UX rules for loading, forms and data display |
| 4 | design-taste-frontend | Anti-slop and copy rules only. Its section-height and photo rules are for marketing sites and do not apply to a one-screen tool |
| 5 | design-system | Tokens (colour, spacing, type, radius) as CSS variables in `tokens.css` |
| 6 | frontend-ui-engineering | States, accessibility, responsive behaviour |
| 7 | better-ui | Radius nesting, optical alignment, borders vs shadows, icon stroke and states |
| 8 | web-design-guidelines | Audit of the built UI against the current Vercel interface guidelines (fetched fresh) |
| 9 | webapp-testing | Screenshots and flows at 360, 768, 1280 px, both themes, both languages |
| 10 | security-and-hardening | Phase 8 checks: CSP, input limits, SSRF, LLM output handling |

Dropped from v1: ui-styling (Tailwind and shadcn do not fit a plain-CSS, no-build frontend).

### 7.2 Skill update status (done on 2026-12-17)

- **unslop:** `~/tools/unslop` is at the latest `origin/main`. The installed skill at `~/.kiro/skills/unslop` is a customised copy (it has `profiles/` and a "Local install" note), so it was not overwritten.
- **Frontend skills:** `skills update -g` ran. Updated: design-taste-frontend, frontend-ui-engineering, design-system, ui-styling, ui-ux-pro-max, better-ui. The rest were current.
- **Upstream removals:** brandkit, industrial-brutalist-ui, gpt-taste, image-to-code, imagegen-frontend-mobile/web, minimalist-ui, full-output-enforcement, redesign-existing-projects, high-end-visual-design, stitch-design-taste and design-taste-frontend-v1 are no longer maintained. This plan uses none of them.

### 7.3 Unslop step

`unslop` generates samples through the `claude -p` CLI, which must be logged in once (`claude`, then `/login`). I cannot do that login.

1. You log in to the Claude CLI.
2. From `~/tools/unslop`: `python3 unslop.py --domain "fact-checking and news verification web app" --type visual --count 20 --concurrency 3`.
3. Save the avoid-list from `unslop-output/analysis.md` and `skill.md` into `docs/unslop-profile.md`.
4. Every screen is checked against it before it counts as done.

This step does not block the Worker work in phase 1. If you do not log in, the fallback is `profiles/react-design.md` plus the frontend-design default list, flagged as weaker in the final report.

### 7.4 Design direction (proposal, refine after 7.3)

**Subject.** Most claims Indian users want checked arrive as forwarded messages and screenshots. The screen's job is to take that forward, show it back in the user's own words, and put the evidence directly under it. The memorable element is the evidence scale. Everything else stays quiet.

**What v1 proposed and why it changes.** Warm off-white paper, serif headings, monospace scores and a newsroom layout together match the "cream and serif", "broadsheet" and "monospace data label" defaults that AI-generated pages fall into. A user would not tell it apart from many other generated pages.

- **Palette (5 values, light theme; dark theme mirrors it):**
  - Ground `#F2F4F6` (cool grey, not cream), surface `#FFFFFF`, ink `#151A21`, muted ink `#56606C`.
  - Verdict scale, colour-blind safe, used only for results: False `#C2410C` (deep orange), Mostly false `#EA8A4B`, Unverified `#8A929B` (grey), Mostly true `#4A86C5`, True `#1D4F91` (deep blue).
  - Interactive elements use ink (dark buttons, ink focus ring with a 2 px offset), so no third accent hue competes with the verdict scale.
  - All values checked for 4.5:1 text contrast and 3:1 for the scale against its ground, in both themes.
- **Type:** one family with matching Latin and Devanagari cuts, for example Anek Latin and Anek Devanagari (variable width, Google Fonts, self-hosted as WOFF2 subsets). The quoted claim is set large in a narrower width; UI text is normal width. Scores use tabular figures. No serif, no monospace. Devanagari gets about 10 percent more line height. Confirm the pairing renders conjuncts and matras correctly at 14 px before committing.
- **Layout:** one column, 680 px measure, left-aligned. At 1024 px and wider the result splits: verdict, scale and reasoning on the left (sticky), evidence list on the right. No grids of identical cards. Sources are rows separated by dividers, not boxes.
- **Radius:** one small scale (4 px controls, 8 px panels). Borders on inputs and dividers, one soft shadow only for the sticky header.
- **Motion:** the scale marker slides from the centre to the score once (300 ms), and evidence rows appear as they stream in. Nothing else animates. Under `prefers-reduced-motion` the marker is placed directly.
- **Icons:** custom inline SVG, one stroke width matched to body text, `currentColor`, outline by default.
- **Words:** plain, sentence case, buttons as verb and object ("Check this claim", "Copy link", "Save image"). No "AI-powered", no "unlock", no emoji, no all-caps labels.

### 7.5 Screens and states

Mobile result layout at 360 x 740 (verdict, reason and the first source are visible without scrolling):

```
+--------------------------------+
| TruthTrace          [हिंदी]     |
+--------------------------------+
| "Govt is giving free laptops   |
|  to all students in 2026"      |
|                                |
| Mostly false                   |
| [===|====|=(▲)=|====|====]     |
| 34 out of 100. Medium          |
| confidence, 4 sources.         |
| Evidence-based estimate.       |
|                                |
| PIB fact-checked this on       |
| 2 Nov: the scheme is limited   |
| to one state...                |
|                                |
| Published fact-checks          |
|  PIB Fact Check   False   >    |
| Sources                        |
|  reuters.com  High  Contradicts|
+--------------------------------+
| [Share]  [Check another]       |
+--------------------------------+
```

1. **Home / input:** one large field that accepts typed or pasted text, a pasted link (detected, shows "Link detected: we will read this page"), or a pasted or dropped image. A visible "Add screenshot" button for people who do not know they can paste. Three example claims. Character count near the limit only.
2. **Checking:** the claim is shown as it will be checked, then real stages appear as they stream: "Searching news sites", "Reading published fact-checks", "Weighing the evidence". A Cancel button aborts the request (`AbortController`). Target under 8 seconds for one claim; after 15 seconds show "Still working, this one needs more searching."
3. **Result:** as in the wireframe. Then "How we scored this", reasoning, fact-checks, sources, Google search suggestions (required), then Share and Check another.
4. **Breakdown (long text or URL):** overall verdict and scale on top with the line "The weakest major claim limits the overall score." Below, up to 5 claim rows, each with a mini scale and label. Rows expand to show reasoning and sources. Only one row is open at a time on mobile.
5. **History:** a drawer (native `<dialog>`, focus trapped, `overscroll-behavior: contain`) with the list, delete per row and clear all with a confirm step. Empty state: "Claims you check appear here. They stay on this device."
6. **Shared result page:** read-only result, check date, "Check it again" and "Check your own claim".
7. **Errors and empty states**, each with what happened and what to do:
   - Rate limited: "You've checked a lot of claims in a minute. Try again in 40 seconds." (live countdown)
   - No sources found: shown as an Unverified result with low confidence, never as an error.
   - Offline: "You're offline. Your history still works."
   - Image unreadable: "We couldn't read text in this image. Type the claim instead." with the text field focused.
   - URL blocked or unreadable: "We couldn't open that page. Paste the headline or article text instead."
   - Upstream failed: "The check didn't finish. Try again." with a Retry button that keeps the input.

### 7.6 Accessibility and responsive

- WCAG AA contrast in both themes. Verdict is never colour alone: label word, number and marker position always appear together.
- Full keyboard use, visible focus, labelled inputs, headings in order.
- One `aria-live="polite"` region announces the verdict sentence once when the result arrives. Stage updates use a separate `role="status"` region so they do not repeat the verdict.
- Focus moves to the verdict heading when a result arrives, and back to the input on "Check another".
- Mobile first. Check at 320 (overflow only), 360, 768, 1280 px. Touch targets at least 44 px. Hover styles behind `@media (hover: hover)`.
- Text resizes to 200 percent without loss; Hindi checked at that size too.

## 8. Security, privacy and cost control

- Keys only in Worker secrets. CORS limited to `ALLOWED_ORIGIN`. Pages `_headers` sets CSP (`default-src 'self'`, fonts self-hosted), `X-Content-Type-Options`, `Referrer-Policy`, `frame-ancestors 'none'`.
- **Rate limits** with the Rate Limiting binding, keyed by IP plus route: text checks 6 per 60 s, image and URL 2 per 60 s. Limits are approximate per location, which is fine for cost control. Gemini's own project quota is the hard daily ceiling. If bots appear, add Cloudflare Turnstile to the check button (ask first).
- **Cache:** normalised claim text (lowercase, trimmed, whitespace collapsed) hashed to a KV key, 24 hours, subject to 4.1. Cached results keep their original `checkedAt`.
- **Share forgery:** shares copy only Worker-stored results by `checkId` (stored for 24 hours at check time). The browser never supplies result content.
- **LLM output is untrusted:** reasoning, titles and claims are rendered with `textContent`. Source URLs must be `https:` and come from citations. Google's search-suggestions HTML is the only HTML we render, inside a sandboxed `<iframe srcdoc>` that allows link popups; confirm that this meets the display terms.
- **URL fetch fallback (SSRF guard):** `http`/`https` only, resolve the host and reject loopback, private, link-local and reserved ranges (IPv4 and IPv6), no credentials in URLs, redirects re-checked hop by hop (max 3), 5 second timeout, 1 MB cap, `text/html` only.
- **Images:** client-side resize, server checks magic bytes and size, nothing stored.
- **Prompt injection:** article and image text are passed as quoted data; the prompt says instructions inside them are ignored; the Worker enforces the output schema and source ids regardless of what the model says.
- **Privacy:** a short note in the footer and on the input: claims are sent to Google to search and judge; history stays on the device; shared results hold the result only, no image and no IP. Shared results expire after 30 days.
- Disclaimer next to every score: "Evidence-based estimate. Verify important claims."

## 9. Project structure

```
truthtraceAI/
  plan.md                  (v1, unchanged)
  plan-v2.md
  docs/unslop-profile.md
  eval/claims.json         30 claims with expected bands, half in Hindi
  eval/run.mjs             runs them against the Worker, prints band accuracy
  frontend/
    index.html  r.html  _headers
    css/  tokens.css  base.css  components.css
    js/   app.js  api.js  scale.js  history.js  share.js  i18n.js  input.js
    i18n/ en.json  hi.json
    data/ credibility.json  examples.json
    fonts/
  worker/
    src/  index.js  gemini.js  factcheck.js  extract.js  score.js  sources.js
    test/ score.test.js     node --test, no dependencies
    wrangler.jsonc
    package.json
  README.md
```

## 10. Build phases

One build pass and one review pass per phase. Each phase ends with a check. Phase 0 and phase 1 can run in parallel.

| Phase | Work | Done when |
|---|---|---|
| 0 | You log in to Claude CLI; run unslop; save profile. Run frontend-design plan and ui-ux-pro-max `--design-system`; write the design plan into `docs/design.md` | `docs/unslop-profile.md` and `docs/design.md` exist and the plan passes its own review against generic defaults |
| 1 | Confirm 4.1 facts. Worker: `/api/check` with evidence call, source building, judge call, `score.js`, rate limit binding, NDJSON stages. Write `eval/claims.json` and `score.test.js` | `node --test` passes; `eval/run.mjs` on the English half puts at least 80 percent of claims in the expected band or a neighbouring one, and no true claim lands in False or the reverse |
| 2 | Frontend: tokens, i18n wiring (English strings), input, checking state, result with evidence scale, credibility, "How we scored this", search suggestions, error states | Full text flow works against the local Worker at 360 and 1280 px; passes the unslop profile |
| 3 | Fact Check Tools merged into the judge and shown first | A known fact-checked claim shows publisher, rating and date above sources |
| 4 | History drawer, share link, PNG card, shared page, examples | Refresh keeps history; a share link opens the read-only page; a forged share request is rejected |
| 5 | Hindi strings, Hindi reasoning, Devanagari type checks | Whole flow works in Hindi; the Hindi half of the eval set meets the phase 1 bar |
| 6 | `/api/extract` for images, editable extracted text, image disclaimer | A screenshot of a viral forward is read, edited and checked |
| 7 | `/api/extract` for URLs (URL Context, fetch fallback), breakdown rows, overall cap | A news article returns up to 5 claims with scores and an overall verdict |
| 8 | Audit: web-design-guidelines, better-ui table, security-and-hardening checklist, SSRF and size tests. Browser checks with `playwright-core` driving the installed Chrome (`/Applications/Google Chrome.app/...`), because Obscura blocks localhost and draws Devanagari as empty boxes | Section 11 passes |
| 9 | Deploy: `wrangler deploy`, Pages, README | Live URL works end to end on a phone |

## 11. Acceptance checklist

- [ ] Eval set: at least 80 percent of claims in the expected band or a neighbouring one, in both languages, and no true claim scored False or the reverse.
- [ ] Every result shows label, score, confidence, source count and at least one source or "no sources found".
- [ ] No source URL appears that did not come from a citation or Fact Check result.
- [ ] Label always matches the score band (enforced in `score.js`, covered by `score.test.js`).
- [ ] Credibility badge on every source row.
- [ ] Google search suggestions shown wherever a grounded result is shown.
- [ ] Share link and PNG work; PNG includes confidence and date; forged share bodies are rejected.
- [ ] History survives refresh, caps at 50, can be cleared.
- [ ] Text, image, URL and breakdown flows work in English and Hindi.
- [ ] Private-IP URLs, oversize files and wrong file types are rejected with the right message.
- [ ] No API key in any frontend file or network response.
- [ ] Contrast, keyboard use, screen-reader announcement, reduced motion and 200 percent zoom checked.
- [ ] Verdict colours checked with a deuteranopia and protanopia simulation.
- [ ] Every screen reviewed against the unslop profile.

## 12. Open questions for you

1. **Claude CLI login for unslop:** will you log in, or should I use the fallback profile?
2. **Gemini models:** which models for the evidence call and the judge call? The reference project's `gemini-3.5-flash-lite` needs checking against the current list (`gemini-3.8-flash`, `gemini-4-*`). A cheap model for evidence and a stronger one for the judge is a reasonable split.
3. **Fact Check API key:** you need a Google Cloud key with Fact Check Tools API enabled; the AI Studio key may not cover it.
4. **Domain:** `*.workers.dev` and `*.pages.dev`, or a custom domain?
5. **Visual direction:** is the "checked forward" direction in 7.4 acceptable, including the orange-to-blue verdict scale instead of red-to-green?
6. **Labels:** OK to use False / Mostly false / Unverified / Mostly true / True instead of Fake / Likely False / Unverified/Rumour / Mostly True / Real?
7. **Grounding terms:** if the terms do not allow caching or sharing grounded results, do you prefer dropping the share link or sharing only the PNG card?
8. **Feedback:** do you want a "This result looks wrong" link (mailto, or a KV log) in v1?

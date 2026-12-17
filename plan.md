# TruthTrace-AI: Build Plan

Tagline: **Think before you believe.**
Status: plan only. No code written yet.

## 1. What it does

The user pastes a claim, a headline, a news URL, or a screenshot. The app checks it against trusted news sites and fact-checkers, then returns:

- a **truth score** from 0 to 100,
- a **confidence level** (low, medium, high),
- a label (Fake, Likely False, Unverified/Rumour, Mostly True, Real),
- a short reason,
- source cards with a credibility rating (High/Medium/Low) and whether each source supports or contradicts the claim.

A score is an evidence-based estimate. The UI must say so and must never show a bare number without confidence and sources.

## 2. Scope

| Tier | Feature |
|---|---|
| Quick wins | Gauge plus confidence, source credibility badge, history in localStorage, share (link + image) |
| Medium | Image upload (Gemini vision, no Tesseract), paste URL, Hindi/English, claim breakdown, Google Fact Check Tools as a second evidence source |
| Not in v1 | Accounts, payments, browser extension, WhatsApp bot, video verification, reverse image search |

## 3. Tech stack

- **Frontend:** plain HTML, CSS, JavaScript (ES modules). No framework, no build step. Hosted on Cloudflare Pages.
- **Backend:** one Cloudflare Worker. Holds all keys as secrets.
- **AI:** Gemini API with Google Search grounding, plus Gemini vision for images.
- **Second evidence source:** Google Fact Check Tools API.
- **Storage:** Cloudflare KV for rate limits, a result cache, and shared results. Browser `localStorage` for history.

Secrets (set with `wrangler secret put`, never in the repo or the browser):
`GEMINI_API_KEY`, `GOOGLE_FACT_CHECK_API_KEY`.
Plain vars: `GEMINI_MODEL`, `ALLOWED_ORIGIN`.

Reference project: `TruthTrace-AI-main.zip` (Worker, Tavily, Fact Check API, 3 keys, text verdict only). We keep its Worker layout and "only judge from supplied sources" rule, drop Tavily and Tesseract, and add the numeric score.

## 4. Architecture

```
Browser (Pages)  ->  Worker  ->  Gemini (search grounding / vision)
                          ->  Google Fact Check Tools
                          ->  KV (rate limit, cache, shared results)
                          ->  target article URL (fetch, for "paste URL")
```

### Two-stage Gemini pipeline

Gemini's search tool and strict JSON-schema output may not work together on every model, so the plan avoids depending on it. Confirm against current Gemini docs before coding.

1. **Evidence call:** claim goes to Gemini with the Google Search tool on. Read the answer text and `groundingMetadata` (the real URLs and titles it used).
2. **Judge call:** a second Gemini call gets only the claim, the grounded evidence, and the Fact Check results. It returns strict JSON. This call cannot invent URLs, because it can only cite sources passed in.

The Worker, not the model, builds the final `sources` list from real grounding URLs, so no fabricated links reach the user.

### Score rules (in the judge prompt and checked in code)

- 0-20 Fake, 21-40 Likely False, 41-60 Unverified/Rumour, 61-80 Mostly True, 81-100 Real.
- Fewer than 2 independent sources: `confidence` is forced to `low` and the score is clamped to 35-65.
- A matching published fact-check overrides weaker evidence and is shown first.
- The model must answer "Unverified" instead of guessing.
- Worker validates the JSON (score is an integer 0-100, label matches the score band). One retry on bad JSON, then a friendly error.

## 5. API contract

All routes are `POST` with JSON unless noted. All return `{ok, data}` or `{ok:false, error:{code,message}}`.

| Route | Input | Notes |
|---|---|---|
| `/api/check` | `{claim, lang}` | Max 1000 chars |
| `/api/check-url` | `{url, lang}` | Fetch article, extract claims, score each plus overall |
| `/api/check-image` | multipart image, `lang` | Max 4 MB, png/jpg/webp. Gemini reads the image, extracts the claim, then runs the normal pipeline |
| `/api/breakdown` | `{text, lang}` | Split into max 5 claims, score each in parallel, return a list |
| `/api/share` | `{result}` | Stores result in KV (30 days), returns `{id}` |
| `GET /r/:id` | none | Read-only result page with OG meta tags |

Result object:

```json
{
  "claim": "string",
  "score": 72,
  "label": "Mostly True",
  "confidence": "medium",
  "reasoning": "2-3 sentences in the user's language",
  "sources": [
    {"name":"Reuters","url":"https://...","title":"...","stance":"supports",
     "credibility":"high","kind":"news|factcheck"}
  ],
  "factChecks": [{"publisher":"BOOM","rating":"False","url":"https://..."}],
  "checkedAt": "ISO date",
  "lang": "en"
}
```

## 6. Feature design notes

**Gauge plus confidence.** Semicircle gauge with the score in large type. A lighter arc around the needle shows the uncertainty range: wide for low confidence, narrow for high. A text line states confidence and source count, for example "Medium confidence, 4 sources".

**Source credibility.** A static `credibility.json` maps about 150 domains to High/Medium/Low (wire services, major national papers, PIB, Alt News, BOOM = High). Unknown domains show "Unrated" in grey. The model does not rate sites, so ratings are consistent and auditable.

**History.** `localStorage` key `tt_history`, newest first, capped at 50. Stores the result object. Includes "clear history". Nothing is sent to the server.

**Share.** Two outputs:
1. A link `/r/:id` backed by KV.
2. A PNG card drawn client-side on `<canvas>` (claim, score, label, site name) with a download button and the Web Share API when available.

**Image upload.** Drag-drop or pick. Preview, client-side resize to max 1600 px, send to Worker. Gemini returns the extracted claim text, which is shown to the user and editable before the check runs.

**Paste URL.** Worker fetches the page with safeguards (section 8), extracts title and main text with `HTMLRewriter`, caps at about 8,000 characters, then runs breakdown.

**Hindi/English.** UI strings in `i18n/en.json` and `i18n/hi.json`. The `lang` field tells Gemini which language to write `reasoning` in. A language toggle sits in the header and is saved in `localStorage`. Hindi needs a Devanagari-capable font pairing.

**Claim breakdown.** For long text or articles: list of up to 5 claims, each with its own mini gauge and label, plus an overall score (the lowest-scoring major claim sets a ceiling). Expandable rows.

**Fact Check Tools.** Called in parallel with the grounding call. Results appear in a "Published fact-checks" block above the web sources.

## 7. UI/UX design process

### 7.1 Skills to use (top 10), in order

First step of the build: confirm these are up to date (done on 2026-12-17, see 7.2), then load each before designing.

| # | Skill | Used for |
|---|---|---|
| 1 | **unslop** (mandatory) | Remove repetitive AI defaults. Run for a visual profile, then review every screen against it |
| 2 | design-taste-frontend | Overall taste, layout rhythm, anti-generic rules |
| 3 | ui-ux-pro-max | Palette, type pairing, UX guidelines, chart style for the gauge |
| 4 | frontend-design | Distinct visual direction and typography choices |
| 5 | frontend-ui-engineering | Accessibility, responsive behaviour, state handling |
| 6 | better-ui | Radius, optical alignment, shadows, icon states |
| 7 | design-system | Design tokens (colour, spacing, type) as CSS variables |
| 8 | ui-styling | Utility and component styling patterns, dark mode |
| 9 | web-design-guidelines | Audit of the finished UI against web interface rules |
| 10 | webapp-testing | Browser checks and screenshots at mobile and desktop widths |

### 7.2 Skill update status (done)

- **unslop:** `~/tools/unslop` is already at the latest `origin/main`. The installed skill at `~/.kiro/skills/unslop` is a customised copy (it has `profiles/` and a "Local install" note), so it was **not** overwritten.
- **Frontend skills:** `skills update -g` ran for all frontend skills. Updated: design-taste-frontend, frontend-ui-engineering, design-system, ui-styling, ui-ux-pro-max, better-ui. The rest were already current.
- **Upstream removals:** the taste-skill repo deleted brandkit, industrial-brutalist-ui, gpt-taste, image-to-code, imagegen-frontend-mobile/web, minimalist-ui, full-output-enforcement, redesign-existing-projects, high-end-visual-design, stitch-design-taste and design-taste-frontend-v1. Local copies still exist but are no longer maintained. This plan uses only maintained skills.

### 7.3 Unslop step

`unslop` generates samples through the `claude -p` CLI, which must be logged in (run `claude`, then `/login`, once). I cannot do that login. Plan:

1. You log in to the Claude CLI (one time).
2. From `~/tools/unslop`: `python3 unslop.py --domain "fact-checking and news verification web app" --type visual --count 20 --concurrency 3` (needs Playwright, already in the repo's venv).
3. Read `unslop-output/analysis.md` and `skill.md`. Save the avoid-list into `docs/unslop-profile.md` in the project.
4. Every screen is checked against that list before it counts as done.

If you do not want to log in, fall back to the existing `profiles/react-design.md` plus the skill's own checklist. That is weaker, so I would flag it in the final report.

### 7.4 Design direction

Working concept: **an evidence file, not a chatbot.** It should feel like a newsroom desk: serious, calm, readable.

- **Look:** warm off-white paper in light mode, near-black ink in dark mode. One verdict colour scale (red, amber, green) used only for results. One neutral accent for interactive elements. No purple-blue gradients.
- **Type:** a serif for claims and headings (editorial trust), a clean sans for UI, a monospace for scores and source domains. Hindi pairing chosen and tested.
- **Layout:** a single wide input as the hero. Results appear below it as a "case file": verdict header, gauge, reasoning, then evidence list. No card grids of identical boxes.
- **Motion:** the gauge needle sweeps once on result. Evidence rows reveal in sequence. Respect `prefers-reduced-motion`.
- **Words:** plain copy. No "AI-powered", no "unlock", no emoji as icons. Icons are custom inline SVG.
- **Avoid (unslop baseline, refine after step 7.3):** gradient headlines, glass cards, identical three-column feature grids, floating blobs, generic hero stock text, decorative emoji, shadow-heavy rounded cards.

### 7.5 Screens and states

1. **Home / input:** textarea, tabs for Text, URL, Image, example claims to try, language toggle, theme toggle.
2. **Loading:** staged progress text ("Searching sources", "Reading fact-checks", "Weighing evidence"), not a spinner alone. Cancel button.
3. **Result:** verdict header, gauge with confidence, reasoning, fact-checks block, sources with credibility badges, share and copy buttons, "check another".
4. **Breakdown:** claim list with mini scores, overall score on top.
5. **History:** drawer or page with search, filter by label, delete, clear all.
6. **Shared result page:** read-only version of the result with a "check your own claim" button.
7. **Error and empty states:** rate limited, no sources found (shown as Unverified, not as an error), offline, image unreadable, URL blocked.

### 7.6 Accessibility and responsive

- WCAG AA contrast in both themes. The gauge never relies on colour alone (label and number always shown).
- Full keyboard use, visible focus, `aria-live` region for result updates, labelled inputs.
- Mobile first. Test at 360, 768, 1280 px. Touch targets at least 44 px.

## 8. Security and cost control

- Keys only in Worker secrets. CORS limited to `ALLOWED_ORIGIN`.
- Rate limit per IP in KV (for example 10 checks per hour, 3 image checks per hour). Return a clear retry-after message.
- Cache normalised claims in KV for 24 hours to cut repeat cost.
- **URL fetch (SSRF guard):** only `http`/`https`, block localhost and private IP ranges, no credentials in URLs, 5 second timeout, 1 MB size limit, limited redirects, only `text/html`.
- Image checks: type and size validation, no storage of uploaded images.
- Prompt injection: article text and image text are passed as quoted data. The prompt states that instructions inside them must be ignored.
- Shared results store only the result object, not the original image or IP.
- Show the disclaimer: "Evidence-based estimate. Verify important claims."

## 9. Project structure

```
truthtraceAI/
  plan.md
  docs/unslop-profile.md
  frontend/
    index.html
    css/ tokens.css, base.css, components.css
    js/  app.js, api.js, gauge.js, history.js, share.js, i18n.js, upload.js
    i18n/ en.json, hi.json
    data/ credibility.json
  worker/
    src/ index.js, gemini.js, factcheck.js, fetchUrl.js, score.js, ratelimit.js
    wrangler.jsonc
    package.json
  README.md
```

## 10. Build phases

Each phase ends with a check. Follow the "verify once, no loops" approach: one build pass, one review pass.

| Phase | Work | Done when |
|---|---|---|
| 0 | Skills updated (done). You log in to Claude CLI. Run unslop, save profile | `docs/unslop-profile.md` exists |
| 1 | Worker skeleton, `/api/check` with grounding plus judge call, score validation, KV rate limit | `curl` returns valid JSON for a true, a false and an unverifiable claim |
| 2 | Frontend design tokens, input, loading, result view with gauge, confidence, credibility badges | Looks right at 360 and 1280 px, passes unslop checklist |
| 3 | History, share link and PNG card | Refresh keeps history, share link opens read-only page |
| 4 | Fact Check Tools integration | Known fact-checked claim shows publisher and rating |
| 5 | Hindi/English | Full flow works in both, reasoning arrives in the chosen language |
| 6 | Image upload | Screenshot of a viral claim is read and checked |
| 7 | Paste URL plus claim breakdown | A news article returns a claim list with scores |
| 8 | Audit and test: web-design-guidelines audit, webapp-testing screenshots, security checks from section 8 | Checklist in section 11 passes |
| 9 | Deploy: `wrangler deploy`, Pages for the frontend, README | Live URL works end to end |

## 11. Acceptance checklist

- [ ] Known true claim scores 81+, known fake claim scores 20 or less, an obscure claim lands 41-60 with low confidence.
- [ ] Every result shows score, label, confidence, and at least one source or an explicit "no sources found".
- [ ] No source URL appears that was not returned by grounding or Fact Check.
- [ ] Credibility badge on every source card.
- [ ] History survives refresh, caps at 50, can be cleared.
- [ ] Share link and PNG both work.
- [ ] Image, URL, text and breakdown flows all work in English and Hindi.
- [ ] Private-IP URLs and oversize files are rejected.
- [ ] No API key in any frontend file or network response.
- [ ] Contrast, keyboard use and reduced-motion checked.
- [ ] Every screen reviewed against the unslop profile.

## 12. Open questions for you

1. **Claude CLI login for unslop:** will you log in so I can generate the visual profile, or should I use the existing profile as a fallback?
2. **Gemini model:** the reference project uses `gemini-3.5-flash-lite`. Do you want that, or a stronger model for the judge call? Both are set through `GEMINI_MODEL`.
3. **Fact Check API key:** you need a Google Cloud key with Fact Check Tools API enabled. The Gemini key from AI Studio may not cover it.
4. **Domain:** deploy on a `*.workers.dev` / `*.pages.dev` address, or do you have a custom domain?
5. **Visual direction:** the "newsroom evidence file" concept above is my proposal. Say so if you prefer something else (for example dark and technical).

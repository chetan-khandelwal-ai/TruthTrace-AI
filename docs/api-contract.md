# TruthTrace-AI API contract (frozen)

Source: plan-v2 sections 4-9 plus `docs/brief.md` decisions. Where this file and plan-v2 differ, this file wins. Every branch builds to this file only.

## 0. Upstream facts (resolved from live docs, 2026-12)

1. **Gemini model.** Default for both `GEMINI_MODEL_EVIDENCE` and `GEMINI_MODEL_JUDGE`: **`gemini-3.5-flash-lite`** ("fastest, most cost-effective 3.5 model"; $0.30 per 1M input tokens, $21 per 1M output). It is listed as supporting both `google_search` and `url_context`. `gemini-3.1-flash-lite` is cheaper ($0.25 input) but is NOT in the Google Search grounding support table, so it is not the default. Plan-v2's names were stale: `gemini-3.8-flash`, `gemini-3.6-flash`, `gemini-4-hydrogen|neon|carbon` exist but cost more. Grounding billing: 5,000 free search queries per month across Gemini 3+, then $14 per 1,000; paid-tier cap 1,500 grounded requests per day per project.
2. **Gemini API choice: Interactions API** (docs call it the default; `generateContent` is "legacy"). Reason: citations carry direct publisher URLs. `generateContent` returns `groundingChunks[].web.uri` as `vertexaisearch.cloud.google.com` redirect links (title = domain only), which breaks the "real URLs only" rule.
   - Request: `POST https://generativelanguage.googleapis.com/v1beta/interactions`, headers `x-goog-api-key: <key>`, `Content-Type: application/json`, `Api-Revision: 2026-05-20`.
   - Body (evidence): `{"model": "<GEMINI_MODEL_EVIDENCE>", "input": "<prompt string>", "tools": [{"type":"google_search"}]}`; add `{"type":"url_context"}` to `tools` for URL input. Do not combine `response_format` with these tools (unverified); parse evidence as free text.
   - Body (judge, no tools): `{"model": "<GEMINI_MODEL_JUDGE>", "input": "<prompt>", "response_format": {"type":"text","mime_type":"application/json","schema": {JSON Schema}}}`. Still parse defensively, one retry on bad JSON.
   - Body (image to text): `"input": [{"type":"text","text":"..."},{"type":"image","data":"<base64>","mime_type":"image/png|jpeg|webp"}]`.
   - Response: `steps[]`. Read `steps[type=="model_output"].content[type=="text"]` for `text` and `annotations[]` of `{type:"url_citation", url, title, start_index, end_index}` (REST is snake_case; `title` is usually the domain). Read `steps[type=="google_search_call"].arguments.queries[]` (queries) and `steps[type=="google_search_result"].result[].search_suggestions` (HTML string; this replaces `searchEntryPoint.renderedContent`). `url_context` adds a `url_context_result` step (status per URL, `"unsafe"` possible).
   - generateContent equivalents (not used): `candidates[0].groundingMetadata.{webSearchQueries, searchEntryPoint.renderedContent, groundingChunks[].web.{uri,title}, groundingSupports[].{segment.{startIndex,endIndex,text}, groundingChunkIndices}}`.
   - **Terms for Grounding with Google Search (aistudio.google.com/docs/terms):** (a) display Search Suggestions with the Grounded Result, up to 5, unmodified, nothing interspersed, no interstitials; (b) do NOT cache, frame, syndicate, analyze or train on Grounded Results or Search Suggestions; (c) may store Grounded Result text for up to 2 years only for the end user's own history view; (d) no click tracking of suggestions or links; (e) users may copy individual displayed results. **Consequence:** server-side caching and server-stored share links of Gemini-grounded results are not permitted. They are gated off by default (section 7). Browser `localStorage` history and client-drawn PNG are allowed. Tavily-evidence results are not Google-grounded and may be cached and shared.
3. **Tavily.** Base `https://api.tavily.com`. Auth: `Authorization: Bearer <TAVILY_API_KEY>`, `Content-Type: application/json`.
   - `POST /search` body: `{"query": string, "search_depth": "basic"|"advanced", "max_results": 0-20 (default 10), "topic": "general"|"news", "include_answer": false, "include_raw_content": false}`. Use `{"query", "search_depth":"basic", "max_results":6, "topic":"general"}`.
   - Response: `{"query", "results":[{"title","url","content","score","raw_content"?,"published_date"?,"favicon"?}], "response_time", "request_id"}`. `content` is the snippet used as the "cited text" for the judge.
   - `POST /extract` body: `{"urls": string | string[1..20], "extract_depth":"basic"|"advanced", "format":"markdown"|"text", "query"?, "timeout"? (1-60 s)}`. Use `{"urls":[url],"extract_depth":"basic","format":"text"}`. Response: `{"results":[{"url","raw_content"}], "failed_results":[...], "response_time","request_id"}`; HTTP 200 can have empty `results`, so check both arrays.
4. **Wrangler.** `npx wrangler --version` timed out at 120 s in `backend/` (cold download, nothing installed). npm registry latest is **4.175.0**. Rate Limiting binding needs >= 4.36.0; `delta` in local dev needs >= 4.157.0. `backend/package.json` pins `"wrangler": "^4.175.0"` as a devDependency. Binding syntax (wrangler.jsonc): `"ratelimits": [{"name": "RATE_LIMITER", "namespace_id": "1001", "simple": {"limit": 6, "period": 60}}]` (`period` must be 10 or 60; `namespace_id` is a string integer). Use: `const {success} = await env.RATE_LIMITER.limit({key, delta})`. Counts are approximate, per Cloudflare location.
5. **Fonts: Anek (Latin + Devanagari) is downloadable, OFL 1.1.** Licence: SIL Open Font License 1.1, copyright 2021 The Anek Project Authors (https://github.com/EkType/Anek); keep `OFL.txt` in `frontend/fonts/`. Both are variable (axes `wdth` 75-125, `wght` 100-800). woff2 subsets (Google Fonts, v17 / v11):
   - Anek Latin, latin: `https://fonts.gstatic.com/s/aneklatin/v11/co3DmWZulTRoU4a8dqrWo6TpplLh4Uw.woff2`
   - Anek Latin, latin-ext: `https://fonts.gstatic.com/s/aneklatin/v11/co3DmWZulTRoU4a8dqrWo6rpplLh4Uzwrw.woff2`
   - Anek Devanagari, devanagari: `https://fonts.gstatic.com/s/anekdevanagari/v17/jVyS7nP0CGrUsxB-QiRgw0NlLaVH8C3tUx_4Qa2K.woff2`
   - Licence text: `https://raw.githubusercontent.com/google/fonts/main/ofl/aneklatin/OFL.txt`
   - `unicode-range` per face: copy from `curl -A "Mozilla/5.0 Chrome/120" "https://fonts.googleapis.com/css2?family=Anek+Latin:wdth,wght@75..125,100..800&family=Anek+Devanagari:wdth,wght@75..125,100..800"`. Chosen family: **Anek Latin + Anek Devanagari**. Stack: `"Anek Latin","Anek Devanagari",system-ui,sans-serif`.
6. Google Fact Check Tools (not re-verified live): `GET https://factchecktools.googleapis.com/v1alpha1/claims:search?query=<q>&languageCode=<en|hi>&pageSize=5&key=<key>` returns `claims[].claimReview[]{publisher{name,site}, url, title, textualRating, languageCode, reviewDate}`.

## 1. Local ports and config

- Backend: `cd /Users/madara/truthtraceAI/backend && npx wrangler dev` (port 8787). Mock without keys: `npx wrangler dev --var MOCK_UPSTREAM:true` (also `npm run dev:mock`).
- Frontend: `cd /Users/madara/truthtraceAI/frontend && python3 -m http.server 5173`.
- `frontend/js/config.js` (single config file, no secrets):
  ```js
  export const API_BASE = "http://localhost:8787";
  export const FEEDBACK_EMAIL = "feedback@example.com"; // placeholder
  ```
- CORS: Worker echoes `Access-Control-Allow-Origin` only if the request `Origin` is in `ALLOWED_ORIGIN` (comma list); `Allow-Methods: GET,POST,OPTIONS`; `Allow-Headers: Content-Type`; `Expose-Headers: Retry-After`; answer `OPTIONS` with 204.

## 2. Wrangler config (`backend/wrangler.jsonc`)

| Item | Name | Default |
|---|---|---|
| var | `GEMINI_MODEL_EVIDENCE` | `"gemini-3.5-flash-lite"` |
| var | `GEMINI_MODEL_JUDGE` | `"gemini-3.5-flash-lite"` |
| var | `ALLOWED_ORIGIN` | `"http://localhost:5173,https://truthtrace.pages.dev"` |
| var | `FRONTEND_URL` | `"http://localhost:5173"` (target of `/r/:id` redirect) |
| var | `CACHE_GROUNDED_RESULTS` | `"false"` (terms forbid caching grounded results; set `"true"` only after your own terms review) |
| var | `ENABLE_SHARE_LINK` | `"true"` (shares only stored for Tavily-evidence results unless the flag above is `"true"`) |
| var | `MOCK_UPSTREAM` | `"false"` |
| ratelimit binding | `RATE_LIMITER` | namespace_id `"1001"`, limit 6, period 60. `/api/check` delta 1, `/api/extract` delta 3 (so 6 text checks or 2 image/URL per 60 s). Key = client IP (`CF-Connecting-IP`) |
| KV binding | `CACHE_KV` | result cache `cache:<sha256>` (24 h) and check store `check:<checkId>` (24 h) |
| KV binding | `SHARE_KV` | `share:<id>` (30 days) |
| secret | `GEMINI_API_KEY`, `GOOGLE_FACT_CHECK_API_KEY`, `TAVILY_API_KEY` | `.dev.vars` locally, `wrangler secret put` in production |

`.dev.vars.example` lists the three secrets with empty values. KV declared without ids for local use; if `wrangler dev` refuses, backend step adds placeholder ids and README documents `wrangler kv namespace create`. Flags are strings; truthy means exactly `"true"`.

Storage rule: a result is written to `CACHE_KV`/`check:` only if `evidence === "tavily"` or `CACHE_GROUNDED_RESULTS === "true"`. Result field `shareable` = stored && `ENABLE_SHARE_LINK === "true"`. In mock mode `shareable` is always true.

## 3. Endpoints

All JSON responses: `{"ok":true,"data":...}` or `{"ok":false,"error":{"code","message","retryAfter"?}}`. `message` is English, for logs; the UI maps `code` to i18n. Only `POST /api/check` success is NDJSON.

| Route | Request | Success |
|---|---|---|
| `GET /api/health` | none | `{"ok":true,"data":{"status":"ok","mock":false}}` |
| `POST /api/extract` | `{"kind":"image","image":"data:image/(png\|jpeg\|webp);base64,..."}` or `{"kind":"url","url":"https://..."}` | `{"ok":true,"data":{"text":string,"title"?:string,"sourceUrl"?:string}}` |
| `POST /api/check` | `{"text":string,"lang":"en"\|"hi","source"?:"text"\|"url"\|"image","sourceUrl"?:string}` | NDJSON stream, section 4 |
| `POST /api/share` | `{"checkId":string}` | `{"ok":true,"data":{"id":string,"url":"<API_BASE>/r/<id>"}}` |
| `GET /api/share/:id` | none | `{"ok":true,"data":{"result":CheckResult}}` |
| `GET /r/:id` | none | `200 text/html`: minimal page with OG tags (`og:title` "<label>: <claim>", `og:description` summary sentence, `og:image` static card at `FRONTEND_URL/og.png`), `<meta http-equiv="refresh">` and link to `FRONTEND_URL/r.html?id=<id>`. Unknown id: 404 HTML |

Limits and validation: `text` 1-8000 chars after trim (else `INPUT_INVALID`); `lang` must be `en` or `hi`; image max 4 MB decoded, magic bytes PNG `89 50 4E 47`, JPEG `FF D8 FF`, WebP `RIFF....WEBP` (else `IMAGE_UNREADABLE`); URL `http`/`https` only, no credentials (else `URL_BLOCKED`). `POST /api/share` accepts only `{checkId}`; any other key is ignored; unknown or expired id gives `NOT_FOUND`; a stored check that is not `shareable` gives `SHARE_UNAVAILABLE`. Body max 6 MB (`INPUT_INVALID`). Non-JSON body: `INPUT_INVALID`.

### Error codes

| code | HTTP | Meaning |
|---|---|---|
| `RATE_LIMITED` | 429 | `retryAfter` seconds (60, or 40 in mock); also `Retry-After` header |
| `INPUT_INVALID` | 400 | empty, too long, bad JSON, bad `lang`, bad `kind` |
| `URL_BLOCKED` | 422 | scheme, credentials, private/loopback/link-local/reserved IP (v4 and v6), redirect hop to such, non-HTML, unreadable page |
| `IMAGE_UNREADABLE` | 422 | bad magic bytes, too large, or no text found |
| `NOT_FOUND` | 404 | unknown `checkId` or share id |
| `SHARE_UNAVAILABLE` | 403 | sharing off, or result not shareable |
| `UPSTREAM_FAILED` | 502 | Gemini and Tavily both failed, or judge JSON bad after one retry |
| `INTERNAL` | 500 | anything else |

## 4. `POST /api/check` NDJSON stream

`Content-Type: application/x-ndjson`, one JSON object per line, `\n` terminated. Errors before streaming starts (validation, rate limit) are plain HTTP errors as above. After streaming starts, failures are an `error` line.

```
{"type":"stage","stage":"searching","via":"gemini"}      // via "tavily" when the fallback runs (may follow a gemini line)
{"type":"stage","stage":"factchecks"}
{"type":"stage","stage":"weighing"}
{"type":"stage","stage":"done"}
{"type":"result","result":CheckResult}                   // last line on success
{"type":"error","error":{"code":"UPSTREAM_FAILED","message":"..."}}   // last line on failure
```

Order: `searching` (one or more), `factchecks`, `weighing`, `done`, `result`. Emit a stage only when that work begins; with several claims, emit each stage once (first claim to reach it). Cache hit: only `done` then `result` with `"cached":true`. Fallback to Tavily triggers on Gemini HTTP error, 429, timeout (20 s), or zero `url_citation` annotations.

Pipeline (backend internal): if `text.length <= 300` one claim, else a tools-free Gemini call returns up to 5 claims. Per claim: evidence call (Gemini, else Tavily) -> sources `S1..Sn` from citations/results only, deduped by registrable domain, credibility attached -> Fact Check lookup in parallel -> judge call sees claim, numbered sources with cited text, fact-checks, and returns `{"score":0-100 int,"confidence":"low|medium|high","reasoning":string in lang,"flags":[...],"stances":{"S1":"supports|contradicts|neutral"}}`. Unknown ids dropped. `score.js` enforces plan-v2 4.3 (bands, independent-source rule, clamps 41-60 and `low` under 2 independent sources, fact-check cap, range +-5/12/20 clipped to 0-100) and derives `label`. Registrable domain: strip `www.`, last two labels, or last three when the second-last is one of `co com org net gov nic ac edu` and the last is a 2-letter ccTLD (e.g. `bbc.co.uk`, `pib.gov.in`). Content inside claims, pages and images is quoted data; prompts state instructions inside it are ignored.

## 5. Result object

```json
{
  "checkId": "c_8f3k2xq9a1",
  "checkedAt": "2026-12-17T10:42:00Z",
  "lang": "hi",
  "source": "text",
  "sourceUrl": null,
  "evidence": "gemini",
  "cached": false,
  "shareable": false,
  "overall": {"score": 34, "label": "Mostly false", "confidence": "medium"},
  "claims": [{
    "claim": "string",
    "score": 34,
    "label": "Mostly false",
    "confidence": "medium",
    "range": [22, 46],
    "evidence": "gemini",
    "flags": ["old_media"],
    "reasoning": "2-3 sentences in lang",
    "sources": [{"id":"S1","domain":"reuters.com","title":"...","url":"https://...","stance":"contradicts","credibility":"high","kind":"news"}],
    "factChecks": [{"publisher":"BOOM","rating":"False","url":"https://...","date":"2026-11-02"}],
    "searchSuggestionsHtml": "<html from Google>" 
  }]
}
```

- `label` in `{"False","Mostly false","Unverified","Mostly true","True"}` (English canonical; UI translates via `label.*` keys). `band` index from score: 0-20, 21-40, 41-60, 61-80, 81-100.
- `confidence` in `low|medium|high`. `flags` subset of `missing_context|old_media|satire`. `stance` in `supports|contradicts|neutral`. `credibility` in `high|medium|low|unrated`. `kind` in `wire|news|factcheck|official|other`. `date` is `YYYY-MM-DD`; `checkedAt` ISO 8601 UTC.
- `evidence` (internal, also sent): which path produced the claim's sources. Top-level `evidence` is `"tavily"` if any claim used Tavily, else `"gemini"`.
- `searchSuggestionsHtml`: string only when the claim's `evidence` is `"gemini"`, else `null`. Frontend renders it only inside `<iframe sandbox="allow-popups allow-popups-to-escape-sandbox" srcdoc>`, unmodified, next to that claim, and never in history export or share PNG.
- `sources` may be `[]` (normal result: Unverified, `low`, score 41-60). `sources[].url` is `https:` or `http:` and came from a citation, Tavily result or Fact Check result. `overall` equals the single claim when there is one; with several, the lowest-scoring major claim caps overall.
- `shareable`: see section 2. `source`/`sourceUrl` echo the request (`source` default `"text"`); image results show the image disclaimer.
- Example claims, history entries, and shared pages all use this shape. History stores the full object in `localStorage` key `tt_history` (max 50, newest first); `lang` of UI key `tt_lang`; theme follows system.

## 6. MOCK MODE

When `MOCK_UPSTREAM === "true"`: no upstream (Gemini, Tavily, Fact Check) calls and no keys needed; same endpoints, validation, CORS, shapes and NDJSON order. Fixtures live in `backend/src/fixtures.js` (English result, Hindi result, Tavily-evidence result, extract text for image and URL). The real score/label/range code still runs on fixture inputs where cheap, but fixtures may carry final values.

Behaviour for any valid input (markers are matched anywhere in `text`; they combine):

| Input | Behaviour |
|---|---|
| default | English fixture: Mostly false, 34, medium, 4 sources (credibility mix, one Unrated), one fact-check, `evidence:"gemini"`, `searchSuggestionsHtml` stub (small static HTML), `shareable:true`. Stages with about 250 ms between them |
| contains Devanagari (`\u0900-\u097F`) or `lang:"hi"` | Hindi fixture: `lang:"hi"`, Hindi `reasoning` and Hindi claim text echo |
| `[mock:error]` | after the first stage, `{"type":"error","error":{"code":"UPSTREAM_FAILED",...}}` |
| `[mock:slow]` | about 2 s between stages |
| `[mock:rate]` | HTTP 429 `RATE_LIMITED`, `retryAfter: 40`, before streaming |
| `[mock:tavily]` | stages `searching` with `via:"gemini"` then `via:"tavily"`; result `evidence:"tavily"`, `searchSuggestionsHtml:null` |

`/api/extract` mock: image returns `{"text":"<fixture claim>"}`; URL returns `{"text":"<fixture article, >300 chars, yields 3 claims>","title":"...","sourceUrl":<url>}`; a URL containing `localhost` or `127.` returns `URL_BLOCKED` so the error path is testable. Mock `/api/check` stores the result under `checkId` in `CACHE_KV` like production so `POST /api/share`, `GET /api/share/:id` and `GET /r/:id` work end to end.

## 7. Frontend data shapes

`frontend/data/credibility.json` (about 150 domains; backend imports it at build time from `../../frontend/data/credibility.json`; backend tests use their own small map and must not read this file):

```json
{"version":1,"updated":"2026-12-17","domains":{"reuters.com":{"rating":"high","kind":"wire"},"pib.gov.in":{"rating":"high","kind":"official"}}}
```

Keys are lowercase registrable domains. `rating` in `high|medium|low`; `kind` as in section 5. Absent domain means `unrated`/`other`.

`frontend/data/examples.json`: three entries (order: true, false, unverifiable; at least one `lang:"hi"`):

```json
{"version":1,"examples":[{"id":"ex-1","date":"2026-12-10", ...every CheckResult field..., "checkId":"ex-1","shareable":false,"evidence":"tavily","cached":false}]}
```

Entries are hand-authored (not Google-grounded, so `evidence:"tavily"`, `searchSuggestionsHtml:null`). Source and fact-check URLs must be site roots or stable top pages that certainly exist (e.g. `https://www.who.int/`), never invented article paths. Frontend shows example results with their `date` ("Checked on {date}") and an "Example result" note; no API call.

## 8. i18n keys

Flat dotted keys; `en.json` and `hi.json` must contain exactly this set (no extras, none missing). Values: interpolation `{name}`; plural keys use suffix `.zero`/`.one`/`.other` chosen by count (`zero` when 0, `one` when 1). Dates via `Intl.DateTimeFormat(lang)`. Sentence case, no emoji, no all caps, verb-and-object buttons. The English column is both the meaning and the `en.json` value; `hi.json` is natural Hindi, not transliteration; keep `TruthTrace` and units as is.

| Key | English |
|---|---|
| `app.name` | TruthTrace |
| `app.tagline` | Think before you believe. |
| `meta.title` | TruthTrace: check a claim before you share it |
| `meta.description` | Paste a claim, link or screenshot. See what trusted sources and fact-checkers say. |
| `nav.skip` | Skip to main content |
| `lang.toggle.text` | हिंदी (in `hi.json`: English) |
| `lang.toggle.aria` | Switch language |
| `history.open` | History |
| `input.label` | Paste a claim, a link or a screenshot |
| `input.placeholder` | Paste the message you received, or type a claim |
| `input.submit` | Check this claim |
| `input.addImage` | Add screenshot |
| `input.dropHint` | Drop an image to check the text in it |
| `input.counter` | {count} of {max} characters |
| `input.linkDetected` | Link detected: we will read this page |
| `input.imageAttached` | Screenshot added |
| `input.imageRemove` | Remove screenshot |
| `input.extracting` | Reading the image |
| `input.extractedLabel` | Text we read from the image. Edit it if something is wrong. |
| `input.privacy` | Claims are sent to Google to search and judge. History stays on this device. |
| `examples.title` | Try an example |
| `examples.note` | Example result. Checked on {date}. |
| `checking.heading` | Checking this claim |
| `checking.stage.searching` | Searching news sites |
| `checking.stage.factchecks` | Reading published fact-checks |
| `checking.stage.weighing` | Weighing the evidence |
| `checking.stage.done` | Done |
| `checking.cancel` | Cancel |
| `checking.slow` | Still working, this one needs more searching. |
| `label.false` | False |
| `label.mostFalse` | Mostly false |
| `label.unverified` | Unverified |
| `label.mostTrue` | Mostly true |
| `label.true` | True |
| `band.false.range` | 0 to 20 |
| `band.mostFalse.range` | 21 to 40 |
| `band.unverified.range` | 41 to 60 |
| `band.mostTrue.range` | 61 to 80 |
| `band.true.range` | 81 to 100 |
| `confidence.low` | Low |
| `confidence.medium` | Medium |
| `confidence.high` | High |
| `result.summary.zero` | {score} out of 100. {confidence} confidence. No sources found. |
| `result.summary.one` | {score} out of 100. {confidence} confidence, based on 1 source. |
| `result.summary.other` | {score} out of 100. {confidence} confidence, based on {count} sources. |
| `result.disclaimer` | Evidence-based estimate. Verify important claims. |
| `result.rangeNote` | Likely range {low} to {high} |
| `result.reasoning.title` | Why we think so |
| `result.factchecks.title` | Published fact-checks |
| `result.sources.title` | Sources |
| `result.sources.none` | No sources found. |
| `result.imageNote` | We checked the text in this image, not where the photo came from. |
| `result.factcheckLead` | {publisher} fact-checked this on {date}: rated {rating}. |
| `scale.aria` | {label}. {summary} |
| `scale.marker` | Score marker |
| `how.title` | How we scored this |
| `how.intro` | The score is an estimate from the sources we found. It is not a verdict from a person. |
| `how.bands.title` | Score bands |
| `how.rule.label` | The label always comes from the score band. |
| `how.rule.independent` | Sources count once per website. Outlets repeating the same wire story count as one. |
| `how.rule.fewSources` | With fewer than 2 independent sources, confidence is low and the score stays between 41 and 60. |
| `how.rule.factcheck` | A published fact-check with a clear rating limits the score to its band and is shown first. |
| `how.rule.noSources` | No sources found is a normal result: Unverified, low confidence. |
| `how.rule.range` | The range on the scale is plus or minus 5 for high confidence, 12 for medium and 20 for low. |
| `how.rule.credibility` | Source ratings come from a fixed list we maintain, not from the AI. |
| `source.stance.supports` | Supports |
| `source.stance.contradicts` | Contradicts |
| `source.stance.neutral` | Neutral |
| `source.cred.high` | High |
| `source.cred.medium` | Medium |
| `source.cred.low` | Low |
| `source.cred.unrated` | Unrated |
| `source.cred.aria` | Credibility: {rating} |
| `source.open.aria` | Open {domain} in a new tab |
| `flag.missing_context` | This claim leaves out context that changes its meaning. |
| `flag.old_media` | This photo or video is real but older than the claim says. |
| `flag.satire` | This comes from a satire source and is not meant as news. |
| `breakdown.title` | Claims in this text |
| `breakdown.note` | The weakest major claim limits the overall score. |
| `breakdown.claimN` | Claim {n} |
| `breakdown.expand.aria` | Show details for claim {n} |
| `suggestions.title` | Google search suggestions |
| `suggestions.frame.title` | Search suggestions from Google |
| `action.share` | Share |
| `action.copyLink` | Copy link |
| `action.linkCopied` | Link copied |
| `action.saveImage` | Save image |
| `action.checkAnother` | Check another |
| `action.checkAgain` | Check it again |
| `action.checkYours` | Check your own claim |
| `action.retry` | Retry |
| `action.close` | Close |
| `action.delete` | Delete |
| `action.clearAll` | Clear all |
| `action.clearConfirm` | Clear all history? This cannot be undone. |
| `action.clearYes` | Yes, clear all |
| `action.clearNo` | Keep history |
| `action.feedback` | This result looks wrong |
| `share.title` | Share this result |
| `share.unavailable` | A link isn't available for this result. You can still save the image. |
| `share.text` | {label}: {claim} |
| `share.card.checkedOn` | Checked on {date} |
| `share.card.sources` | {count} sources |
| `history.title` | History |
| `history.empty` | Claims you check appear here. They stay on this device. |
| `history.delete.aria` | Delete "{claim}" from history |
| `shared.checkedOn` | Checked on {date} |
| `shared.stale` | News moves. This result may be out of date. |
| `shared.notFound` | This shared result doesn't exist or has expired. |
| `error.rateLimited` | You've checked a lot of claims in a minute. Try again in {seconds} seconds. |
| `error.offline` | You're offline. Your history still works. |
| `error.imageUnreadable` | We couldn't read text in this image. Type the claim instead. |
| `error.urlBlocked` | We couldn't open that page. Paste the headline or article text instead. |
| `error.upstream` | The check didn't finish. Try again. |
| `error.inputEmpty` | Type or paste a claim first. |
| `error.inputTooLong` | That's too long. The limit is {max} characters. |
| `error.imageTooLarge` | That image is too large. The limit is 4 MB. |
| `error.imageType` | Use a PNG, JPG or WebP image. |
| `error.notFound` | We couldn't find that. |
| `error.generic` | Something went wrong. Try again. |
| `a11y.verdict` | {label}. {summary} |
| `a11y.historyDrawer` | Check history |
| `a11y.stageRegion` | Check progress |
| `a11y.imagePreview` | Screenshot to check |
| `footer.privacy` | Claims are sent to Google to search and judge. History stays on your device. Shared results hold the result only, and expire after 30 days. |
| `footer.disclaimer` | Evidence-based estimate. Verify important claims. |

`error.*` keys map from codes: `RATE_LIMITED`->`error.rateLimited`, `INPUT_INVALID`->`error.inputEmpty`/`error.inputTooLong`, `URL_BLOCKED`->`error.urlBlocked`, `IMAGE_UNREADABLE`->`error.imageUnreadable`, `UPSTREAM_FAILED`->`error.upstream`, `NOT_FOUND`->`error.notFound`, `SHARE_UNAVAILABLE`->`share.unavailable`, `INTERNAL`->`error.generic`. Offline uses `error.offline`.

Copy rules (all strings): sentence case; verb-and-object buttons; no "AI-powered", "unlock", emoji, exclamation marks or all-caps labels; never a score without confidence and source count.

## 9. File ownership (parallel branches never edit the same file)

| Step | Owns |
|---|---|
| backend | `/Users/madara/truthtraceAI/backend/**` and `/Users/madara/truthtraceAI/.gitignore` (must exclude `.dev.vars`, `node_modules`, `.wrangler`) |
| frontend | `/Users/madara/truthtraceAI/frontend/**` except `frontend/i18n/**` and `frontend/data/**`; plus `docs/design.md`. Includes `frontend/js/config.js`, `_headers`, `fonts/` (download the four URLs in section 0.5) |
| data | `frontend/i18n/**`, `frontend/data/**` |
| docs | `eval/**`, `README.md`, `docs/unslop-profile.md` |
| this step (contract) | `docs/brief.md`, `docs/api-contract.md` (frozen; changes only via a `send_message` warning to the parent) |
| later steps | integration and review own `docs/audit.md`, `docs/screenshots/**`, and may touch any file only in the single fix pass |

Frontend fetches `i18n/<lang>.json`, `data/examples.json` by relative URL and treats a missing key as a bug (renders the key, logs a warning).

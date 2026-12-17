# TruthTrace-AI

TruthTrace-AI checks a claim before you share it. You paste a claim, a link or a screenshot. The app searches news sites and reads published fact-checks, then returns a verdict label (False, Mostly false, Unverified, Mostly true or True), a score from 0 to 100 with a confidence level, a short reason, and the sources it used. It only judges from the sources it retrieves and the fact-checks it finds. It does not use the model's own knowledge as evidence. The app works in English and Hindi.

The frontend is plain HTML, CSS and ES modules in `frontend/`. The backend is one Cloudflare Worker in `backend/`.

## Where to put your keys

You need up to three keys. None of them goes in any frontend file.

| Key | Local development | Production |
|---|---|---|
| `GEMINI_API_KEY` | `backend/.dev.vars` | `cd backend && npx wrangler secret put GEMINI_API_KEY` |
| `GOOGLE_FACT_CHECK_API_KEY` | `backend/.dev.vars` | `cd backend && npx wrangler secret put GOOGLE_FACT_CHECK_API_KEY` |
| `TAVILY_API_KEY` | `backend/.dev.vars` | `cd backend && npx wrangler secret put TAVILY_API_KEY` |

- **Local file:** copy the example and fill in the values:
  ```sh
  cd backend
  cp .dev.vars.example .dev.vars
  ```
  Then edit `backend/.dev.vars`. This file is git-ignored. Never commit it.
- **Production:** run each `wrangler secret put` command from `backend/`. Wrangler asks for the value and stores it as a secret.
- **Model names and flags:** edit `backend/wrangler.jsonc`, in the `vars` block:
  - `GEMINI_MODEL_EVIDENCE` and `GEMINI_MODEL_JUDGE`: Gemini model ids. The default for both is `gemini-3.5-flash-lite`.
  - `ALLOWED_ORIGIN`: comma-separated list of frontend origins that may call the Worker.
  - `CACHE_GROUNDED_RESULTS`: `"true"` or `"false"`. See [Caching and sharing](#caching-and-sharing).
  - `ENABLE_SHARE_LINK`: `"true"` or `"false"`.
- **Frontend API address:** edit `frontend/js/config.js`. It holds `API_BASE` (the Worker URL) and `FEEDBACK_EMAIL` (a placeholder for the feedback link). It holds no secrets.

Where to get each key:

- **Gemini (`GEMINI_API_KEY`):** create a key at Google AI Studio, https://aistudio.google.com/apikey.
- **Google Fact Check Tools (`GOOGLE_FACT_CHECK_API_KEY`):** in Google Cloud Console, enable the Fact Check Tools API for your project, then go to Credentials, choose Create credentials, and create an API key. Restrict it to that API.
- **Tavily (`TAVILY_API_KEY`):** create a key at https://app.tavily.com.

No key belongs in any file under `frontend/`. The browser only ever calls the Worker.

## How the evidence is found

If the Gemini search call fails, times out, is rate limited or returns no citations, the Worker runs the same check on Tavily search results instead. Tavily results are real pages with real URLs, so they are used as sources, and the judge model still scores the claim.

The `evidence` field on the result (top level and on each claim) says which path produced the sources: `"gemini"` or `"tavily"`. Gemini results include Google search suggestions, which are shown only on Gemini results.

## Run locally

Open two terminals.

```sh
# Terminal 1: the Worker on http://localhost:8787
cd backend && npx wrangler dev

# Terminal 2: the frontend on http://localhost:5173
cd frontend && python3 -m http.server 5173
```

Then open http://localhost:5173.

Wrangler 4 needs Node 22.19 or newer (check with `node -v`). Older Node versions fail to start `wrangler dev`.

### Mock mode (no keys)

Mock mode returns fixture results with no calls to Gemini, Tavily or Fact Check. Start the Worker with:

```sh
cd backend && npx wrangler dev --var MOCK_UPSTREAM:true
```

Mock mode uses the same endpoints and response shapes. Add these markers anywhere in the text to test the other states:

- `[mock:error]`: the stream ends with an `UPSTREAM_FAILED` error after the first stage.
- `[mock:slow]`: about 2 seconds between stages.
- `[mock:rate]`: HTTP 429 `RATE_LIMITED` before streaming.
- `[mock:tavily]`: the Tavily fallback path, with `evidence: "tavily"`.

A Devanagari character in the text, or `lang: "hi"`, returns the Hindi fixture.

## Tests and eval

Unit tests cover score rules, label bands, source de-duplication, the URL guard, share checks and the Tavily fallback with a mocked fetch:

```sh
cd backend && node --test
```

The eval runs 30 claims (15 English, 15 Hindi) from `eval/claims.json` against the running Worker and prints expected against got:

```sh
node eval/run.mjs
# or against another address
API_BASE=https://your-worker.workers.dev node eval/run.mjs
```

The script exits with code 1 unless at least 80% of claims land in the expected band or a neighbouring one, and no true claim is scored False (or the reverse). The Worker allows 6 text checks per minute per IP, so the script waits and retries when it is rate limited. A full run takes several minutes. Mock mode will not pass the eval, because its fixtures return fixed results.

## Caching and sharing

- `CACHE_GROUNDED_RESULTS` (default `"false"`): when `"false"`, results that used Gemini search grounding are not cached on the server. Google's Grounding with Google Search terms do not allow caching grounded results. Set it to `"true"` only after you have reviewed those terms for your use.
- `ENABLE_SHARE_LINK` (default `"true"`): turns the share link on or off. With `CACHE_GROUNDED_RESULTS` at `"false"`, only Tavily-evidence results are stored for sharing. Shared links expire after 30 days.
- Flags are strings. Only exactly `"true"` turns a flag on.
- Browser history (localStorage, up to 50 items) is always on and never sent to the server.

## Deploy later

Run these when you are ready. Nothing is deployed yet.

1. Create the two KV namespaces from `backend/`:
   ```sh
   cd backend
   npx wrangler kv namespace create CACHE_KV
   npx wrangler kv namespace create SHARE_KV
   ```
   Paste the printed `id` values into the matching `kv_namespaces` entries in `backend/wrangler.jsonc`.
2. Set the three secrets from `backend/` with `npx wrangler secret put <NAME>` (see the table above).
3. Deploy the Worker from `backend/`:
   ```sh
   npx wrangler deploy
   ```
   Note the `*.workers.dev` URL it prints.
4. Deploy the frontend from the repo root:
   ```sh
   npx wrangler pages deploy frontend
   ```
   Note the `*.pages.dev` URL it prints.
5. Set `API_BASE` in `frontend/js/config.js` to the Worker URL from step 3. Set `ALLOWED_ORIGIN` in `backend/wrangler.jsonc` to the Pages URL from step 4, keeping `http://localhost:5173` in the list if you still run locally. In `frontend/_headers`, replace the placeholder `connect-src` origin (`https://truthtrace-api.example.workers.dev`) with the Worker URL from step 3. Then run `npx wrangler deploy` from `backend/` again, and deploy the frontend again from the repo root.

## Docs

- [Screenshots](docs/screenshots/)
- [Design](docs/design.md)
- [API contract](docs/api-contract.md)
- [Audit](docs/audit.md)
- [Unslop profile (fallback)](docs/unslop-profile.md)

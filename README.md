<div align="center">

<img src="docs/readme/banner.png" alt="TruthTrace" width="860">

# Think before you believe.

**Check a claim before you share it.** Paste a forwarded message, a link or a screenshot. TruthTrace searches news sites and published fact-checks, then gives you a verdict, a score from 0 to 100, the reasoning and every source it used. English and Hindi.

[![Live site](https://img.shields.io/badge/Live%20site-truthtraceai.site-CCF481?style=for-the-badge&labelColor=1B2B26)](https://truthtraceai.site)
[![API](https://img.shields.io/badge/API-Cloudflare%20Worker-1B2B26?style=for-the-badge&labelColor=1B2B26&color=B38DDB)](https://api.truthtraceai.site/api/health)

![Cloudflare Workers](https://img.shields.io/badge/Cloudflare-Workers-1B2B26?logo=cloudflare&logoColor=CCF481)
![Cloudflare Pages](https://img.shields.io/badge/Cloudflare-Pages-1B2B26?logo=cloudflare&logoColor=CCF481)
![Gemini](https://img.shields.io/badge/Gemini-search%20%2B%20judge-1B2B26?logo=googlegemini&logoColor=CCF481)
![Tavily](https://img.shields.io/badge/Tavily-fallback%20search-1B2B26)
![No build step](https://img.shields.io/badge/Frontend-plain%20HTML%2C%20CSS%2C%20ES%20modules-1B2B26)
![Languages](https://img.shields.io/badge/Languages-English%20and%20Hindi-1B2B26)

<img src="docs/readme/home-desktop.png" alt="TruthTrace home page" width="860">

</div>

---

## Contents

- [What it does](#what-it-does)
- [See it work](#see-it-work)
- [How a check works](#how-a-check-works)
- [The score](#the-score)
- [Architecture](#architecture)
- [API](#api)
- [Project layout](#project-layout)
- [Run it locally](#run-it-locally)
- [Keys and settings](#keys-and-settings)
- [Deploy to Cloudflare](#deploy-to-cloudflare)
- [Tests and eval](#tests-and-eval)
- [Caching, sharing and privacy](#caching-sharing-and-privacy)
- [Docs](#docs)

## What it does

| | |
|---|---|
| **Three ways in** | Type a claim, paste a link, or drop a screenshot. Screenshots and links are turned into text first. |
| **Evidence, not opinion** | The verdict comes only from sources the app retrieves and fact-checks it finds. The model's own knowledge is never used as evidence. |
| **Every source listed** | Each source shows its domain, a credibility rating, and whether it supports or contradicts the claim. |
| **Claim by claim** | A long message is split into separate claims, and each one gets its own score. |
| **English and Hindi** | The whole interface and the verdict reasoning work in both. |
| **No account** | History stays in your browser. Nothing is stored about you on the server. |
| **Shareable** | A result can be shared as a link or a card image. Links expire after 30 days. |

## See it work

Real output from the live site for the claim *"Drinking warm lemon water every morning cures cancer"*:

<div align="center">
<img src="docs/readme/result-desktop.png" alt="Result: False, 0 out of 100, six sources" width="860">
</div>

The same check in Hindi, on a phone:

<div align="center">
<img src="docs/readme/home-mobile.png" alt="Home page on mobile" width="260">
&nbsp;&nbsp;&nbsp;
<img src="docs/readme/result-hindi-mobile.png" alt="Hindi result on mobile" width="260">
</div>

More states (loading, errors, rate limit, share card, dark and light themes) are in [`docs/screenshots/`](docs/screenshots/).

## How a check works

```mermaid
flowchart LR
    A([You paste a claim,<br/>link or screenshot]) --> B{Input type}
    B -- text --> E
    B -- link --> C[Fetch and read the page]
    B -- screenshot --> D[Read the text<br/>in the image]
    C --> E[Split into claims]
    D --> E
    E --> F[Search news and the web]
    F --> G[Look up published fact-checks]
    G --> H[Judge each claim<br/>from the evidence only]
    H --> I([Verdict, score,<br/>reasoning, sources])

    classDef lime fill:#CCF481,stroke:#1B2B26,color:#1B2B26
    classDef forest fill:#1B2B26,stroke:#1B2B26,color:#F2F2EF
    class A,I lime
    class F,G,H forest
```

The Worker streams progress to the page as it goes, so you see each stage while you wait.

### Where the evidence comes from

```mermaid
flowchart TD
    S[Claim] --> G[Gemini with Google Search]
    G -- citations returned --> OK[Use Gemini sources]
    G -- fails, times out,<br/>rate limited or no citations --> T[Tavily web search]
    T --> OK2[Use Tavily sources<br/>real pages, real URLs]
    OK --> J[Judge model scores the claim]
    OK2 --> J
    FC[Google Fact Check Tools<br/>optional] --> J

    classDef lime fill:#CCF481,stroke:#1B2B26,color:#1B2B26
    classDef purple fill:#B38DDB,stroke:#1B2B26,color:#1B2B26
    class OK,OK2 lime
    class FC purple
```

The result's `evidence` field says which path produced the sources: `"gemini"` or `"tavily"`. Gemini results also carry Google's search suggestions, shown only on Gemini results.

### What the browser sees

```mermaid
sequenceDiagram
    autonumber
    participant U as Browser
    participant W as Worker
    participant S as Search (Gemini / Tavily)
    participant J as Judge (Gemini)

    U->>W: POST /api/check {text, lang}
    W->>W: Validate input, check rate limit
    W-->>U: stage: searching
    W->>S: Search for evidence
    S-->>W: Sources with real URLs
    W-->>U: stage: factchecks
    W-->>U: stage: weighing
    W->>J: Judge claim using only the evidence
    J-->>W: Score, label, reasoning
    W-->>U: stage: done
    W-->>U: result {overall, claims, sources}
```

## The score

The score runs from 0 to 100 and maps to five labels. The colours avoid a red and green pair, and the label word always appears next to the colour.

| Score | Label | Meaning |
|---|---|---|
| 0 to 20 | **False** | The evidence contradicts the claim. |
| 21 to 40 | **Mostly false** | Most evidence contradicts it. |
| 41 to 60 | **Unverified** | Not enough, or mixed, evidence. |
| 61 to 80 | **Mostly true** | Most evidence supports it. |
| 81 to 100 | **True** | The evidence supports the claim. |

Each result also shows a confidence level (low, medium or high) and the number of sources behind it. It is an evidence-based estimate. Verify important claims yourself.

## Architecture

```mermaid
flowchart LR
    subgraph Browser
        UI[Static site<br/>HTML, CSS, ES modules]
        LS[(localStorage<br/>history, 50 items)]
        UI --- LS
    end

    subgraph Cloudflare
        P[Pages<br/>truthtraceai.site]
        W[Worker<br/>truthtrace-api]
        KV1[(CACHE_KV<br/>24 h)]
        KV2[(SHARE_KV<br/>30 days)]
        RL[Rate limiter<br/>6 checks / min / IP]
        W --- KV1
        W --- KV2
        W --- RL
    end

    subgraph Providers
        GM[Gemini API]
        TV[Tavily API]
        FC[Fact Check Tools API]
    end

    UI -->|loads| P
    UI -->|fetch, NDJSON stream| W
    W --> GM
    W --> TV
    W -.-> FC
```

| Part | Tech | Notes |
|---|---|---|
| Frontend | Plain HTML, CSS and ES modules | No framework and no build step. Self-hosted fonts (DM Sans, Fraunces, Anek Devanagari). |
| Backend | One Cloudflare Worker | Streams results as NDJSON. Holds all keys. |
| Storage | Two KV namespaces | `CACHE_KV` for results and checks, `SHARE_KV` for share links. |
| Limits | Workers Rate Limiting binding | 6 text checks per minute per IP. |

The browser only ever talks to the Worker. No key is in any file under `frontend/`.

## API

Base URL: `https://api.truthtraceai.site`

| Method | Path | Purpose |
|---|---|---|
| `GET` | `/api/health` | Returns `{"ok":true,"data":{"status":"ok"}}`. |
| `POST` | `/api/check` | Body `{"text","lang":"en"\|"hi"}`. Streams NDJSON stages, then the result. |
| `POST` | `/api/extract` | Turns an image (`data:` URL, 4 MB max) or a link into text. |
| `POST` | `/api/share` | Body `{"checkId"}`. Returns a share link. |
| `GET` | `/api/share/:id` | Reads a shared result. |
| `GET` | `/r/:id` | Share page that redirects to the site. |

Try it:

```sh
curl -N -X POST https://api.truthtraceai.site/api/check \
  -H "Content-Type: application/json" \
  -d '{"text":"The Great Wall of China is visible from space","lang":"en"}'
```

Limits: text is 1 to 8000 characters, the body is 6 MB at most, and only `http` and `https` links are accepted. Every response is `{"ok":true,"data":...}` or `{"ok":false,"error":{"code","message"}}`. The full contract is in [`docs/api-contract.md`](docs/api-contract.md).

## Project layout

```
.
├── frontend/          Static site (deployed to Cloudflare Pages)
│   ├── index.html, r.html
│   ├── js/            app, api, render, i18n, history, share, input
│   ├── css/           tokens, base, components, site
│   ├── i18n/          English and Hindi strings
│   ├── data/          example claims
│   ├── fonts/, icons/
│   ├── _headers       Security headers and CSP for Pages
│   └── js/config.js   API address (the one deploy-specific file)
├── backend/           Cloudflare Worker
│   ├── src/           worker.js, index.js and helpers
│   ├── test/          Unit tests (node --test)
│   └── wrangler.jsonc Bindings, vars, KV, rate limit
├── eval/              30-claim accuracy eval and screenshot script
└── docs/              Design, API contract, audit, screenshots
```

## Run it locally

You need **Node 22.19 or newer**. Wrangler 4 will not start on older versions (`node -v` to check).

```sh
# Terminal 1: the Worker on http://localhost:8787
cd backend && npm install && npx wrangler dev

# Terminal 2: the site on http://localhost:5173
cd frontend && python3 -m http.server 5173
```

Open http://localhost:5173. The site uses the local Worker automatically when the host is `localhost`.

### Mock mode (no keys)

Mock mode returns fixture results with no calls to any provider:

```sh
cd backend && npx wrangler dev --var MOCK_UPSTREAM:true
```

Add one of these markers anywhere in the claim text to test other states:

| Marker | Result |
|---|---|
| `[mock:error]` | The stream ends with `UPSTREAM_FAILED` after the first stage. |
| `[mock:slow]` | About 2 seconds between stages. |
| `[mock:rate]` | HTTP 429 `RATE_LIMITED` before streaming. |
| `[mock:tavily]` | The Tavily fallback path, with `evidence: "tavily"`. |

A Devanagari character in the text, or `lang: "hi"`, returns the Hindi fixture.

## Keys and settings

None of the keys goes in a frontend file.

| Key | Needed | Local | Production | Get it |
|---|---|---|---|---|
| `GEMINI_API_KEY` | Yes | `backend/.dev.vars` | `npx wrangler secret put GEMINI_API_KEY` | [Google AI Studio](https://aistudio.google.com/apikey) |
| `TAVILY_API_KEY` | Yes | `backend/.dev.vars` | `npx wrangler secret put TAVILY_API_KEY` | [Tavily](https://app.tavily.com) |
| `GOOGLE_FACT_CHECK_API_KEY` | Optional | `backend/.dev.vars` | `npx wrangler secret put GOOGLE_FACT_CHECK_API_KEY` | Google Cloud Console, enable Fact Check Tools API |

```sh
cd backend
cp .dev.vars.example .dev.vars   # then fill in the values. This file is git-ignored.
```

Settings live in the `vars` block of `backend/wrangler.jsonc`:

| Variable | Default | What it does |
|---|---|---|
| `GEMINI_MODEL_EVIDENCE` | `gemini-3.5-flash-lite` | Model for the search step. |
| `GEMINI_MODEL_JUDGE` | `gemini-3.5-flash-lite` | Model that scores the claim. |
| `ALLOWED_ORIGIN` | site origins plus localhost | Comma list of origins allowed to call the Worker (CORS). |
| `FRONTEND_URL` | `https://truthtraceai.site` | Where `/r/:id` share links redirect. |
| `CACHE_GROUNDED_RESULTS` | `"false"` | Cache Gemini-grounded results. See [Caching](#caching-sharing-and-privacy). |
| `ENABLE_SHARE_LINK` | `"true"` | Turns the share link on or off. |
| `MOCK_UPSTREAM` | `"false"` | Fixture mode, no provider calls. |

Flags are strings. Only exactly `"true"` turns a flag on. The frontend API address is `API_BASE` in `frontend/js/config.js`.

## Deploy to Cloudflare

Run from a clean checkout with Node 22.19 or newer and a Cloudflare account.

```sh
npx wrangler login
```

**1. Create the two KV namespaces** and paste the printed ids into `kv_namespaces` in `backend/wrangler.jsonc`:

```sh
cd backend
npx wrangler kv namespace create CACHE_KV
npx wrangler kv namespace create SHARE_KV
```

**2. Deploy the Worker, then set the secrets:**

```sh
npx wrangler deploy
npx wrangler secret put GEMINI_API_KEY
npx wrangler secret put TAVILY_API_KEY
```

The deploy prints your `*.workers.dev` URL.

**3. Point the frontend at it.** Set `API_BASE` in `frontend/js/config.js`, put the same origin in the `connect-src` of `frontend/_headers`, and add the site origin to `ALLOWED_ORIGIN` in `backend/wrangler.jsonc`.

**4. Deploy the site, and the Worker again** so the new `ALLOWED_ORIGIN` applies:

```sh
cd backend && npx wrangler deploy
cd .. && npx wrangler pages project create truthtrace --production-branch main
npx wrangler pages deploy frontend --project-name truthtrace --branch main
```

> **Heads up:** publishing a Worker from the Cloudflare dashboard replaces the deployed code and clears its secrets. After any dashboard edit, run `npx wrangler deploy` and set the secrets again. Check with `npx wrangler secret list`.

### Custom domain

This project runs on `truthtraceai.site` (site) and `api.truthtraceai.site` (API). To do the same: add the domain to Cloudflare (Free plan) and switch its nameservers at your registrar. When the zone shows **Active**:

1. Add `"routes": [{ "pattern": "api.<your-domain>", "custom_domain": true }]` to `backend/wrangler.jsonc`. The deploy creates the DNS record.
2. In the Pages project, add the root and `www` as custom domains, and create two proxied CNAME records (`@` and `www`) that point to `<project>.pages.dev`.
3. Update `API_BASE`, the `connect-src` in `frontend/_headers`, and `ALLOWED_ORIGIN` and `FRONTEND_URL` in `backend/wrangler.jsonc`. Deploy both.

## Tests and eval

```sh
cd backend && node --test
```

Unit tests cover score rules, label bands, source de-duplication, the URL guard, share checks and the Tavily fallback with a mocked fetch.

The eval runs 30 claims (15 English, 15 Hindi) from `eval/claims.json` against a running Worker and prints expected against got:

```sh
node eval/run.mjs
API_BASE=https://your-worker.workers.dev node eval/run.mjs   # another address
```

It exits with code 1 unless at least 80% of claims land in the expected band or a neighbouring one, and no true claim is scored False (or the reverse). The Worker allows 6 text checks per minute per IP, so the script waits and retries when rate limited. A full run takes several minutes. Mock mode cannot pass the eval, because its fixtures return fixed results.

## Caching, sharing and privacy

- **Grounded results are not cached by default.** Google's Grounding with Google Search terms do not allow caching grounded results. `CACHE_GROUNDED_RESULTS` stays `"false"` unless you have reviewed those terms for your use.
- **Tavily results can be cached and shared.** With the default settings only Tavily-evidence results are stored for share links.
- **Share links expire after 30 days** and hold the result only, not who made it.
- **History is local.** Up to 50 checks are kept in `localStorage` and never sent to the server.
- **Claims are sent to Google and Tavily** to search and judge. Do not paste private information.
- **Security headers.** `frontend/_headers` sets a strict CSP (scripts from `self` only), `X-Frame-Options: DENY`, `nosniff` and a locked-down Permissions-Policy.

## Docs

- [Design](docs/design.md): fonts, tokens, verdict scale and contrast checks
- [API contract](docs/api-contract.md)
- [Brief](docs/brief.md)
- [Unslop profile (fallback)](docs/unslop-profile.md)
- [Screenshots](docs/screenshots/)

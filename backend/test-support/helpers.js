import { createWorker } from "../src/index.js";

export class FakeKV {
  constructor() { this.m = new Map(); }
  async get(k, type) { const v = this.m.get(k); return v === undefined ? null : type === "json" ? JSON.parse(v) : v; }
  async put(k, v) { this.m.set(k, v); }
}

export const CRED = { domains: { "reuters.com": { rating: "high", kind: "wire" }, "pib.gov.in": { rating: "high", kind: "official" } } };

export const baseEnv = (extra = {}) => ({
  GEMINI_MODEL_EVIDENCE: "m-e", GEMINI_MODEL_JUDGE: "m-j",
  ALLOWED_ORIGIN: "http://localhost:5173", FRONTEND_URL: "http://localhost:5173",
  CACHE_GROUNDED_RESULTS: "false", ENABLE_SHARE_LINK: "true", MOCK_UPSTREAM: "false",
  CACHE_KV: new FakeKV(), SHARE_KV: new FakeKV(),
  ...extra,
});

export const worker = createWorker({ credibility: CRED });

export const post = (path, body, headers = {}) =>
  new Request("https://api.test" + path, { method: "POST", headers: { "Content-Type": "application/json", ...headers }, body: JSON.stringify(body) });

export async function ndjson(res) {
  return (await res.text()).split("\n").filter(Boolean).map((l) => JSON.parse(l));
}

const interactionText = (text) => ({ steps: [{ type: "model_output", content: [{ type: "text", text }] }] });
export const judgeJson = (o) => Response.json(interactionText(JSON.stringify(o)));

// Routes mocked upstream calls by URL. handlers: { gemini(body), tavily(path, body), factcheck() }
export function mockFetch(handlers) {
  const calls = [];
  const real = globalThis.fetch;
  globalThis.fetch = async (input, init = {}) => {
    const url = String(input instanceof URL ? input.href : input.url || input);
    const body = init.body ? JSON.parse(init.body) : null;
    calls.push({ url, body, headers: init.headers });
    if (url.includes("generativelanguage")) return handlers.gemini(body);
    if (url.includes("api.tavily.com")) return handlers.tavily(new URL(url).pathname, body);
    if (url.includes("factchecktools")) return handlers.factcheck ? handlers.factcheck() : Response.json({});
    return handlers.other ? handlers.other(url, init) : new Response("no route", { status: 500 });
  };
  return { calls, restore: () => { globalThis.fetch = real; } };
}
export { interactionText };

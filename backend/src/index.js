// TruthTrace-AI Worker: routing, CORS, NDJSON streaming, share by server-issued checkId.
import { runCheck, isCheckId, randomId } from "./pipeline.js";
import { ApiError, assertSafeUrl, checkImage, fetchPage } from "./extract.js";
import { imageToText, urlToText } from "./gemini.js";
import { tavilyExtract } from "./tavily.js";
import { mockResult, mockExtractImage, mockExtractUrl } from "./fixtures.js";

const MAX_BODY = 6 * 1024 * 1024;
const MAX_TEXT = 8000;
const DAY = 86400;
const enc = new TextEncoder();
const isTrue = (v) => v === "true";

const baseHeaders = { "X-Content-Type-Options": "nosniff", "Referrer-Policy": "no-referrer", "Cache-Control": "no-store" };

function corsHeaders(request, env) {
  const origin = request.headers.get("Origin");
  const allowed = String(env.ALLOWED_ORIGIN || "").split(",").map((s) => s.trim()).filter(Boolean);
  if (!origin || !allowed.includes(origin)) return {};
  return {
    "Access-Control-Allow-Origin": origin,
    "Access-Control-Allow-Methods": "GET,POST,OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    "Access-Control-Expose-Headers": "Retry-After",
    Vary: "Origin",
  };
}

const jsonRes = (body, status, extra) =>
  new Response(JSON.stringify(body), { status, headers: { ...baseHeaders, "Content-Type": "application/json", ...extra } });
const okRes = (data) => jsonRes({ ok: true, data }, 200);
function errRes(e, extra = {}) {
  const known = e instanceof ApiError;
  const error = { code: known ? e.code : "INTERNAL", message: known ? e.message : "internal error", ...(known ? e.extra : {}) };
  const headers = { ...extra };
  if (error.retryAfter) headers["Retry-After"] = String(error.retryAfter);
  return jsonRes({ ok: false, error }, known ? e.status : 500, headers);
}

async function readJson(request) {
  if (Number(request.headers.get("content-length")) > MAX_BODY) throw new ApiError("INPUT_INVALID", 400, "body too large");
  const raw = await request.text();
  if (raw.length > MAX_BODY) throw new ApiError("INPUT_INVALID", 400, "body too large");
  try {
    const v = JSON.parse(raw);
    if (!v || typeof v !== "object" || Array.isArray(v)) throw new Error("shape");
    return v;
  } catch {
    throw new ApiError("INPUT_INVALID", 400, "invalid json");
  }
}

async function sha256(s) {
  const d = await crypto.subtle.digest("SHA-256", enc.encode(s));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

async function rateLimit(env, request, delta, mock) {
  if (!env.RATE_LIMITER) return;
  const key = request.headers.get("CF-Connecting-IP") || "unknown";
  const { success } = await env.RATE_LIMITER.limit({ key, delta });
  if (!success) throw new ApiError("RATE_LIMITED", 429, "rate limited", { retryAfter: mock ? 40 : 60 });
}

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Grounded (Gemini) results may only be stored when CACHE_GROUNDED_RESULTS is "true". Tavily-only results may.
function storagePolicy(env, result, mock) {
  const storable = mock || isTrue(env.CACHE_GROUNDED_RESULTS) || result.claims.every((c) => c.evidence === "tavily");
  return { storable, shareable: mock || (storable && isTrue(env.ENABLE_SHARE_LINK)) };
}

async function storeResult(env, result, cacheKey, mock) {
  const { storable, shareable } = storagePolicy(env, result, mock);
  result.shareable = shareable;
  if (!env.CACHE_KV) return;
  // A non-storable result leaves only a marker, so a share request gets SHARE_UNAVAILABLE and no content is kept.
  const rec = storable ? { shareable, result } : { shareable: false };
  await env.CACHE_KV.put(`check:${result.checkId}`, JSON.stringify(rec), { expirationTtl: DAY });
  if (storable && cacheKey) await env.CACHE_KV.put(cacheKey, JSON.stringify(result), { expirationTtl: DAY });
}

function parseCheckInput(body) {
  const text = typeof body.text === "string" ? body.text.trim() : "";
  if (!text || text.length > MAX_TEXT) throw new ApiError("INPUT_INVALID", 400, "text must be 1-8000 characters");
  if (body.lang !== "en" && body.lang !== "hi") throw new ApiError("INPUT_INVALID", 400, "bad lang");
  const source = ["text", "url", "image"].includes(body.source) ? body.source : "text";
  let sourceUrl = null;
  if (body.sourceUrl != null && body.sourceUrl !== "") sourceUrl = assertSafeUrl(body.sourceUrl).href;
  return { text, lang: body.lang, source, sourceUrl };
}

function streamCheck(env, ctx, input, credibility, mock) {
  const { readable, writable } = new TransformStream();
  const writer = writable.getWriter();
  const sent = new Set();
  const emit = (line) => {
    if (line.type === "stage") {
      const k = `${line.stage}:${line.via || ""}`;
      if (sent.has(k)) return;
      sent.add(k);
    }
    return writer.write(enc.encode(JSON.stringify(line) + "\n")).catch(() => {});
  };
  const job = (async () => {
    try {
      const norm = input.text.toLowerCase().replace(/\s+/g, " ").trim();
      const cacheKey = !mock && env.CACHE_KV ? `cache:${await sha256(`${input.lang}\n${norm}`)}` : null;
      if (cacheKey) {
        const hit = await env.CACHE_KV.get(cacheKey, "json");
        if (hit) {
          await emit({ type: "stage", stage: "done" });
          await emit({ type: "result", result: { ...hit, cached: true } });
          return;
        }
      }
      let result;
      if (mock) {
        const gap = input.text.includes("[mock:slow]") ? 2000 : 250;
        await emit({ type: "stage", stage: "searching", via: "gemini" });
        if (input.text.includes("[mock:error]")) {
          await emit({ type: "error", error: { code: "UPSTREAM_FAILED", message: "mock upstream failure" } });
          return;
        }
        if (input.text.includes("[mock:tavily]")) {
          await sleep(gap);
          await emit({ type: "stage", stage: "searching", via: "tavily" });
        }
        for (const stage of ["factchecks", "weighing", "done"]) {
          await sleep(gap);
          await emit({ type: "stage", stage });
        }
        result = mockResult({ ...input, checkId: randomId() });
      } else {
        result = await runCheck(env, input, emit, credibility);
        await emit({ type: "stage", stage: "done" });
      }
      await storeResult(env, result, cacheKey, mock);
      await emit({ type: "result", result });
    } catch (e) {
      const known = e instanceof ApiError;
      if (!known) console.error("check error:", e?.message);
      await emit({ type: "error", error: { code: known ? e.code : "INTERNAL", message: known ? e.message : "internal error" } });
    } finally {
      await writer.close().catch(() => {});
    }
  })();
  ctx?.waitUntil?.(job);
  return new Response(readable, { headers: { ...baseHeaders, "Content-Type": "application/x-ndjson" } });
}

async function handleExtract(env, body, mock) {
  if (body.kind === "image") {
    const img = checkImage(body.image);
    if (mock) return mockExtractImage();
    let text;
    try {
      text = await imageToText(env, img);
    } catch (e) {
      console.error("image extract failed:", e?.message);
      throw new ApiError("UPSTREAM_FAILED", 502, "upstream failed");
    }
    if (!text) throw new ApiError("IMAGE_UNREADABLE", 422, "no text found");
    return { text };
  }
  if (body.kind === "url") {
    const url = assertSafeUrl(body.url);
    if (mock) return mockExtractUrl(url.href);
    // Order: Gemini URL Context, then the SSRF-guarded Worker fetcher, then Tavily extract.
    const attempts = [() => urlToText(env, url.href), () => fetchPage(url.href), () => tavilyExtract(env, url.href)];
    for (const attempt of attempts) {
      try {
        const r = await attempt();
        if (r?.text) return { text: r.text, ...(r.title ? { title: r.title } : {}), sourceUrl: url.href };
      } catch (e) {
        console.error("url extract attempt failed:", e?.message);
      }
    }
    throw new ApiError("URL_BLOCKED", 422, "page unreadable");
  }
  throw new ApiError("INPUT_INVALID", 400, "bad kind");
}

async function handleShare(env, request, body) {
  if (!isTrue(env.ENABLE_SHARE_LINK) && !isTrue(env.MOCK_UPSTREAM)) throw new ApiError("SHARE_UNAVAILABLE", 403, "sharing off");
  const checkId = body.checkId; // any other key is ignored; result content is never accepted from the client
  if (!isCheckId(checkId) || !env.CACHE_KV || !env.SHARE_KV) throw new ApiError("NOT_FOUND", 404, "unknown check");
  const rec = await env.CACHE_KV.get(`check:${checkId}`, "json");
  if (!rec) throw new ApiError("NOT_FOUND", 404, "unknown check");
  if (!rec.shareable || !rec.result) throw new ApiError("SHARE_UNAVAILABLE", 403, "result not shareable");
  const id = [...crypto.getRandomValues(new Uint8Array(12))].map((x) => (x % 36).toString(36)).join("");
  await env.SHARE_KV.put(`share:${id}`, JSON.stringify({ result: rec.result }), { expirationTtl: 30 * DAY });
  return { id, url: `${new URL(request.url).origin}/r/${id}` };
}

const SHARE_ID = /^[a-z0-9]{12}$/;

async function sharePage(env, id) {
  const notFound = new Response("<!doctype html><title>Not found</title><p>This shared result doesn't exist or has expired.</p>", {
    status: 404,
    headers: { ...baseHeaders, "Content-Type": "text/html; charset=utf-8" },
  });
  if (!SHARE_ID.test(id) || !env.SHARE_KV) return notFound;
  const rec = await env.SHARE_KV.get(`share:${id}`, "json");
  const r = rec?.result;
  if (!r?.claims?.length) return notFound;
  const front = String(env.FRONTEND_URL || "").replace(/\/$/, "");
  const target = `${front}/r.html?id=${encodeURIComponent(id)}`;
  const c = r.claims[0];
  const title = `${r.overall.label}: ${c.claim}`.slice(0, 200);
  const desc = String(c.reasoning || "").slice(0, 200);
  const html = `<!doctype html><html lang="${r.lang === "hi" ? "hi" : "en"}"><head><meta charset="utf-8"><title>${esc(title)}</title>
<meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(desc)}"><meta property="og:image" content="${esc(front)}/og.png">
<meta property="og:type" content="website"><meta http-equiv="refresh" content="0;url=${esc(target)}"></head>
<body><a href="${esc(target)}">${esc(title)}</a></body></html>`;
  return new Response(html, {
    headers: { ...baseHeaders, "Content-Type": "text/html; charset=utf-8", "Content-Security-Policy": "default-src 'none'; frame-ancestors 'none'" },
  });
}

export function createWorker({ credibility } = {}) {
  return {
    async fetch(request, env, ctx) {
      const cors = corsHeaders(request, env);
      const path = new URL(request.url).pathname;
      const mock = isTrue(env.MOCK_UPSTREAM);
      const withCors = (res) => {
        for (const [k, v] of Object.entries(cors)) res.headers.set(k, v);
        return res;
      };
      try {
        if (request.method === "OPTIONS") return withCors(new Response(null, { status: 204, headers: baseHeaders }));
        if (request.method === "GET" && path === "/api/health") return withCors(okRes({ status: "ok", mock }));
        if (request.method === "GET" && path.startsWith("/r/")) return withCors(await sharePage(env, path.slice(3)));
        if (request.method === "GET" && path.startsWith("/api/share/")) {
          const id = path.slice("/api/share/".length);
          const rec = SHARE_ID.test(id) && env.SHARE_KV ? await env.SHARE_KV.get(`share:${id}`, "json") : null;
          if (!rec?.result) throw new ApiError("NOT_FOUND", 404, "unknown share");
          return withCors(okRes({ result: rec.result }));
        }
        if (request.method === "POST" && ["/api/check", "/api/extract", "/api/share"].includes(path)) {
          if (path !== "/api/share") {
            if (mock && (await request.clone().text().catch(() => "")).includes("[mock:rate]")) {
              throw new ApiError("RATE_LIMITED", 429, "rate limited", { retryAfter: 40 });
            }
            await rateLimit(env, request, path === "/api/check" ? 1 : 3, mock);
          }
          const body = await readJson(request);
          if (path === "/api/check") return withCors(streamCheck(env, ctx, parseCheckInput(body), credibility, mock));
          if (path === "/api/extract") return withCors(okRes(await handleExtract(env, body, mock)));
          return withCors(okRes(await handleShare(env, request, body)));
        }
        throw new ApiError("NOT_FOUND", 404, "not found");
      } catch (e) {
        if (!(e instanceof ApiError)) console.error("unhandled:", e?.message);
        return errRes(e, cors);
      }
    },
  };
}

export default createWorker();

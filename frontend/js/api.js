import { API_BASE } from "./config.js";

export class ApiError extends Error {
  constructor(code, retryAfter) { super(code); this.code = code; this.retryAfter = retryAfter; }
}

async function json(path, init) {
  let res;
  try { res = await fetch(API_BASE + path, init); }
  catch (e) { if (e.name === "AbortError") throw e; throw new ApiError("NETWORK"); }
  let body = null;
  try { body = await res.json(); } catch {}
  if (!res.ok || !body || body.ok === false) {
    const err = body && body.error;
    const retry = err && err.retryAfter != null ? err.retryAfter : Number(res.headers.get("Retry-After")) || undefined;
    throw new ApiError(res.status === 429 ? "RATE_LIMITED" : (err && err.code) || "INTERNAL", retry);
  }
  return body.data;
}

const post = (path, payload, signal) => json(path, {
  method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload), signal,
});

export const extract = (payload, signal) => post("/api/extract", payload, signal);
export const share = (checkId) => post("/api/share", { checkId });
export const getShared = async (id) => (await json(`/api/share/${encodeURIComponent(id)}`)).result;

/** Streams NDJSON from /api/check. Calls onStage({stage, via}); resolves with the result object. */
export async function check(payload, { signal, onStage } = {}) {
  let res;
  try {
    res = await fetch(API_BASE + "/api/check", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload), signal,
    });
  } catch (e) { if (e.name === "AbortError") throw e; throw new ApiError("NETWORK"); }

  if (!res.ok) {
    let err = null;
    try { err = (await res.json()).error; } catch {}
    const retry = err && err.retryAfter != null ? err.retryAfter : Number(res.headers.get("Retry-After")) || undefined;
    throw new ApiError(res.status === 429 ? "RATE_LIMITED" : (err && err.code) || "INTERNAL", retry);
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buf = "";
  let result = null;

  const handle = (line) => {
    if (!line.trim()) return;
    let msg;
    try { msg = JSON.parse(line); } catch { return; }
    if (msg.type === "stage") onStage && onStage(msg);
    else if (msg.type === "result") result = msg.result;
    else if (msg.type === "error") throw new ApiError((msg.error && msg.error.code) || "UPSTREAM_FAILED", msg.error && msg.error.retryAfter);
  };

  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      buf += decoder.decode(value, { stream: true });
      let i;
      while ((i = buf.indexOf("\n")) >= 0) { handle(buf.slice(0, i)); buf = buf.slice(i + 1); }
    }
    buf += decoder.decode();
    handle(buf);
  } catch (e) {
    if (e instanceof ApiError || e.name === "AbortError") throw e;
    throw new ApiError("NETWORK");
  }
  if (!result) throw new ApiError("UPSTREAM_FAILED");
  return result;
}

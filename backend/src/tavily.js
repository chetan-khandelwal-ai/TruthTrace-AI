// Tavily: fallback evidence search and fallback page extraction.
const BASE = "https://api.tavily.com";

async function post(env, path, body, timeoutMs) {
  if (!env.TAVILY_API_KEY) throw new Error("tavily key missing");
  const res = await fetch(BASE + path, {
    method: "POST",
    headers: { Authorization: `Bearer ${env.TAVILY_API_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!res.ok) throw new Error(`tavily http ${res.status}`);
  return res.json();
}

// Returns [{url, title, text}] using real result URLs only.
export async function tavilySearch(env, query) {
  const data = await post(env, "/search", { query: String(query).slice(0, 400), search_depth: "basic", max_results: 6, topic: "general", include_answer: false, include_raw_content: false }, 15000);
  return (Array.isArray(data?.results) ? data.results : [])
    .filter((r) => r && typeof r.url === "string")
    .map((r) => ({ url: r.url, title: r.title, text: r.content }));
}

// Returns {text} or throws when nothing came back (HTTP 200 may carry empty results).
export async function tavilyExtract(env, url) {
  const data = await post(env, "/extract", { urls: [url], extract_depth: "basic", format: "text" }, 20000);
  const hit = (data?.results || []).find((r) => r?.raw_content);
  if (!hit) throw new Error("tavily extract empty");
  return { text: String(hit.raw_content).replace(/\s+/g, " ").trim().slice(0, 8000), sourceUrl: url };
}

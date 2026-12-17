import { registrableDomain } from "./score.js";

const MAX_SOURCES = 8;
const KINDS = ["wire", "news", "factcheck", "official", "other"];

export function safeHttpUrl(u) {
  try {
    const url = new URL(u);
    return url.protocol === "https:" || url.protocol === "http:" ? url : null;
  } catch {
    return null;
  }
}

// Credibility lookup hook: `credibility` is { domains: { "reuters.com": {rating, kind} } }.
export function lookupCredibility(credibility, domain) {
  const e = credibility?.domains?.[domain];
  return e ? { credibility: e.rating, kind: KINDS.includes(e.kind) ? e.kind : "other" } : { credibility: "unrated", kind: "other" };
}

// raw: [{url, title, text}] from citations or Tavily results only. Dedupes by registrable domain.
export function buildSources(raw, credibility) {
  const seen = new Set();
  const out = [];
  for (const r of raw) {
    const url = safeHttpUrl(r?.url);
    if (!url) continue;
    const domain = registrableDomain(url.hostname);
    if (seen.has(domain)) continue;
    seen.add(domain);
    out.push({
      id: `S${out.length + 1}`,
      domain,
      title: String(r.title || domain).slice(0, 200),
      url: url.href,
      stance: "neutral",
      ...lookupCredibility(credibility, domain),
      text: String(r.text || "").slice(0, 600),
    });
    if (out.length >= MAX_SOURCES) break;
  }
  return out;
}

const tokens = (t) => new Set(String(t).toLowerCase().split(/\W+/).filter(Boolean));
function similar(a, b) {
  const A = tokens(a), B = tokens(b);
  if (A.size < 8 || B.size < 8) return false;
  let inter = 0;
  for (const w of A) if (B.has(w)) inter++;
  return inter / (A.size + B.size - inter) >= 0.85;
}

// Distinct domains, with near-identical cited text (same wire story) counted once.
export function independentCount(sources) {
  const kept = [];
  for (const s of sources) if (!kept.some((k) => similar(k.text, s.text))) kept.push(s);
  return kept.length;
}

export const publicSource = ({ text, ...rest }) => rest;

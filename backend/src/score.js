// Score rules (plan-v2 4.3). The Worker, not the model, derives labels, clamps and ranges.
export const LABELS = ["False", "Mostly false", "Unverified", "Mostly true", "True"];
export const BANDS = [[0, 20], [21, 40], [41, 60], [61, 80], [81, 100]];
export const RANGE_BY_CONFIDENCE = { high: 5, medium: 12, low: 20 };

export const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));
export const toScore = (n) => clamp(Math.round(Number(n)) || 0, 0, 100);
export const bandIndex = (s) => (s <= 20 ? 0 : s <= 40 ? 1 : s <= 60 ? 2 : s <= 80 ? 3 : 4);
export const labelFor = (s) => LABELS[bandIndex(toScore(s))];
export const rangeFor = (s, confidence) => {
  const d = RANGE_BY_CONFIDENCE[confidence] ?? RANGE_BY_CONFIDENCE.low;
  return [clamp(s - d, 0, 100), clamp(s + d, 0, 100)];
};

const SECOND_LEVEL = new Set(["co", "com", "org", "net", "gov", "nic", "ac", "edu"]);
export function registrableDomain(host) {
  const parts = String(host).toLowerCase().replace(/\.$/, "").replace(/^www\./, "").split(".");
  if (parts.length <= 2) return parts.join(".");
  const last = parts[parts.length - 1];
  const second = parts[parts.length - 2];
  const n = last.length === 2 && SECOND_LEVEL.has(second) ? 3 : 2;
  return parts.slice(-n).join(".");
}

// Maps a publisher's textual rating to a band index, or null when it is not a clear rating.
export function factCheckBand(rating) {
  const r = String(rating || "").toLowerCase();
  if (/(half|partly|partially|mixed|mixture|unproven|unverified|missing context|unclear|satire)/.test(r)) return null;
  if (/mostly false|misleading|भ्रामक/.test(r)) return 1;
  if (/mostly true|largely true/.test(r)) return 3;
  if (/(^|\b)(false|fake|incorrect|hoax|fabricated|wrong|pants on fire|not true|untrue)(\b|$)|झूठ|गलत|फर्जी|फ़र्ज़ी/.test(r)) return 0;
  if (/(^|\b)(true|correct|accurate)(\b|$)|सच|सही/.test(r)) return 4;
  return null;
}

// Applies the independent-source rule, the fact-check cap, the range and the label.
export function applyRules({ score, confidence, independent, factChecks = [] }) {
  let s = toScore(score);
  let c = ["low", "medium", "high"].includes(confidence) ? confidence : "low";
  if (independent < 2) {
    c = "low";
    s = clamp(s, 41, 60);
  }
  const fcBand = factChecks.map((f) => factCheckBand(f.rating)).find((b) => b !== null && b !== undefined);
  if (fcBand !== undefined) s = clamp(s, ...BANDS[fcBand]);
  return { score: s, confidence: c, label: labelFor(s), range: rangeFor(s, c) };
}

// Lowest-scoring claim caps the overall result.
export function overallOf(claims) {
  const low = claims.reduce((a, b) => (b.score < a.score ? b : a));
  return { score: low.score, label: labelFor(low.score), confidence: low.confidence };
}

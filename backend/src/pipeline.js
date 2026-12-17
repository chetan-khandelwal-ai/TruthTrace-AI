// The check pipeline: claims -> evidence (Gemini, else Tavily) -> fact-checks -> judge -> score rules.
import { geminiEvidence, geminiJudge, splitClaims } from "./gemini.js";
import { tavilySearch } from "./tavily.js";
import { searchFactChecks } from "./factcheck.js";
import { buildSources, independentCount, publicSource } from "./sources.js";
import { applyRules, overallOf } from "./score.js";
import { ApiError } from "./extract.js";

// Why we fall back is intentionally any failure: HTTP error, 429, timeout, missing key, or zero citations.
async function gatherEvidence(env, claim, input, emit, credibility) {
  emit({ type: "stage", stage: "searching", via: "gemini" });
  try {
    const ev = await geminiEvidence(env, claim, { useUrlContext: input.source === "url", sourceUrl: input.sourceUrl });
    const sources = buildSources(ev.raw, credibility);
    if (!sources.length) throw new Error("no usable citations");
    return { sources, evidence: "gemini", suggestionsHtml: ev.suggestionsHtml };
  } catch (e) {
    console.error("gemini evidence failed:", e?.message);
  }
  emit({ type: "stage", stage: "searching", via: "tavily" });
  const results = await tavilySearch(env, claim); // throws -> UPSTREAM_FAILED
  return { sources: buildSources(results, credibility), evidence: "tavily", suggestionsHtml: null };
}

async function checkClaim(env, claim, input, emit, credibility) {
  const fcPromise = searchFactChecks(env, claim, input.lang); // runs in parallel with the evidence call
  const ev = await gatherEvidence(env, claim, input, emit, credibility);
  emit({ type: "stage", stage: "factchecks" });
  const factChecks = await fcPromise;
  emit({ type: "stage", stage: "weighing" });
  const judged = await geminiJudge(env, claim, ev.sources, factChecks, input.lang);
  const ruled = applyRules({ score: judged.score, confidence: judged.confidence, independent: independentCount(ev.sources), factChecks });
  const sources = ev.sources.map((s) => ({ ...publicSource(s), stance: judged.stances[s.id] || "neutral" }));
  return {
    claim,
    score: ruled.score,
    label: ruled.label,
    confidence: ruled.confidence,
    range: ruled.range,
    evidence: ev.evidence,
    flags: judged.flags,
    reasoning: judged.reasoning,
    sources,
    factChecks,
    searchSuggestionsHtml: ev.evidence === "gemini" ? ev.suggestionsHtml : null,
  };
}

export const randomId = () => {
  const b = crypto.getRandomValues(new Uint8Array(10));
  return "c_" + [...b].map((x) => (x % 36).toString(36)).join("");
};
export const isCheckId = (s) => typeof s === "string" && /^c_[a-z0-9]{10}$/.test(s);

// input: {text, lang, source, sourceUrl}. emit(line) streams stage lines. Returns a CheckResult.
export async function runCheck(env, input, emit, credibility) {
  let claims = [input.text];
  if (input.text.length > 300) {
    try {
      claims = await splitClaims(env, input.text);
    } catch (e) {
      console.error("split failed:", e?.message);
      claims = [input.text.slice(0, 300)];
    }
  }
  let claimResults;
  try {
    claimResults = await Promise.all(claims.map((c) => checkClaim(env, c, input, emit, credibility)));
  } catch (e) {
    console.error("check failed:", e?.message);
    throw new ApiError("UPSTREAM_FAILED", 502, "upstream failed");
  }
  return {
    checkId: randomId(),
    checkedAt: new Date().toISOString().replace(/\.\d{3}Z$/, "Z"),
    lang: input.lang,
    source: input.source,
    sourceUrl: input.sourceUrl,
    evidence: claimResults.some((c) => c.evidence === "tavily") ? "tavily" : "gemini",
    cached: false,
    shareable: false,
    overall: overallOf(claimResults),
    claims: claimResults,
  };
}

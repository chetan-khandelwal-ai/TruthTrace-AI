// Google Fact Check Tools. Failures return [] so a check never fails because of this step.
export async function searchFactChecks(env, claim, lang) {
  if (!env.GOOGLE_FACT_CHECK_API_KEY) return [];
  try {
    const u = new URL("https://factchecktools.googleapis.com/v1alpha1/claims:search");
    u.searchParams.set("query", String(claim).slice(0, 300));
    u.searchParams.set("languageCode", lang === "hi" ? "hi" : "en");
    u.searchParams.set("pageSize", "5");
    u.searchParams.set("key", env.GOOGLE_FACT_CHECK_API_KEY);
    const res = await fetch(u, { signal: AbortSignal.timeout(8000) });
    if (!res.ok) return [];
    const data = await res.json();
    const out = [];
    for (const c of data?.claims || []) {
      for (const r of c.claimReview || []) {
        let url;
        try { url = new URL(r.url); } catch { continue; }
        if (!/^https?:$/.test(url.protocol)) continue;
        out.push({
          publisher: String(r.publisher?.name || r.publisher?.site || "Unknown").slice(0, 80),
          rating: String(r.textualRating || "").slice(0, 80),
          url: url.href,
          date: /^\d{4}-\d{2}-\d{2}/.test(r.reviewDate || "") ? r.reviewDate.slice(0, 10) : null,
        });
      }
    }
    return out.slice(0, 5);
  } catch {
    return [];
  }
}

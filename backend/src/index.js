
const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type"
};

const GEMINI_MODEL = "gemini-3.5-flash-lite";

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      ...corsHeaders,
      "Content-Type": "application/json"
    }
  });
}

async function readBody(request) {
  try {
    return await request.json();
  } catch {
    return null;
  }
}

function cleanClaim(value) {
  return typeof value === "string" ? value.trim() : "";
}

// Extract safe upstream API error information
async function getApiError(response, service) {
  let detail = "";

  try {
    const data = await response.json();
    detail =
      data?.error?.message ||
      data?.message ||
      data?.detail ||
      "";
  } catch {
    detail = "";
  }

  return new Error(
    `${service} API returned HTTP ${response.status}` +
    (detail ? `: ${String(detail).slice(0, 400)}` : "")
  );
}

// Search web evidence using Tavily
async function searchWeb(claim, env) {
  if (!env.TAVILY_API_KEY) {
    throw new Error("Tavily API key is not configured.");
  }

  const response = await fetch("https://api.tavily.com/search", {
    method: "POST",
    headers: {
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      api_key: env.TAVILY_API_KEY,
      query: claim,
      search_depth: "basic",
      topic: "general",
      max_results: 6,
      include_answer: false
    })
  });

  if (!response.ok) {
    throw await getApiError(response, "Tavily");
  }

  const data = await response.json();

  return (data.results || []).map((item, index) => ({
    id: "S" + (index + 1),
    title: item.title || "Untitled source",
    url: item.url || "",
    snippet: item.content || "",
    publishedDate: item.published_date || null
  }));
}

// Search existing published fact checks
async function searchFactChecks(claim, env) {
  if (!env.GOOGLE_FACT_CHECK_API_KEY) {
    throw new Error("Google Fact Check API key is not configured.");
  }

  const url = new URL(
    "https://factchecktools.googleapis.com/v1alpha1/claims:search"
  );

  url.searchParams.set("query", claim);
  url.searchParams.set("key", env.GOOGLE_FACT_CHECK_API_KEY);
  url.searchParams.set("pageSize", "5");

  const response = await fetch(url);

  if (!response.ok) {
    throw await getApiError(response, "Google Fact Check");
  }

  const data = await response.json();
  const claims = data.claims || [];

  return claims.flatMap(claimItem =>
    (claimItem.claimReview || []).map(review => ({
      title: review.title || claimItem.text || "Fact check",
      publisher: review.publisher?.name || "Unknown publisher",
      url: review.url || "",
      rating: review.textualRating || "Not specified",
      date: review.reviewDate || null
    }))
  );
}

// Analyze claim using Gemini
async function analyzeWithAI(claim, sources, factChecks, env) {
  if (!env.GEMINI_API_KEY) {
    throw new Error("Gemini API key is not configured.");
  }

  if (sources.length === 0 && factChecks.length === 0) {
    return {
      verdict: "Insufficient Evidence",
      summary: "No usable sources were found for this claim.",
      evidenceQuality: "Low",
      limitations: "More reliable evidence is required.",
      sourceIds: []
    };
  }

  const prompt = `
You are the evidence analysis engine for TruthTrace AI.

Investigate the user's claim using ONLY the supplied sources.

CLAIM:
${claim}

WEB SOURCES:
${JSON.stringify(sources)}

EXISTING FACT CHECKS:
${JSON.stringify(factChecks)}

RULES:
1. Do not invent facts, URLs, publishers or citations.
2. Compare the exact claim with supplied evidence.
3. Distinguish supporting and contradicting evidence.
4. Consider publication dates and source reliability.
5. If evidence is insufficient or conflicting, use
   "Insufficient Evidence".
6. Never treat a search snippet as conclusive proof.
7. Do not invent confidence percentages.
8. Return only valid JSON without Markdown.

Use exactly this structure:
{
  "verdict": "Supported | Contradicted | Insufficient Evidence",
  "summary": "Short explanation",
  "evidenceQuality": "High | Medium | Low",
  "limitations": "What could not be established",
  "sourceIds": ["S1", "S2"]
}

sourceIds must contain only IDs from supplied web sources.
`;

  const endpoint =
    `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent`;

  const response = await fetch(endpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-goog-api-key": env.GEMINI_API_KEY
    },
    body: JSON.stringify({
      contents: [{
        parts: [{ text: prompt }]
      }],
      generationConfig: {
        temperature: 0.1,
        responseMimeType: "application/json"
      }
    })
  });

  if (!response.ok) {
    throw await getApiError(response, "Gemini");
  }

  const data = await response.json();

  const text = data.candidates?.[0]?.content?.parts
    ?.map(part => part.text || "")
    .join("");

  if (!text) {
    const reason = data.promptFeedback?.blockReason;

    throw new Error(
      reason
        ? `Gemini response blocked: ${reason}`
        : "Gemini returned an empty response."
    );
  }

  let result;

  try {
    result = JSON.parse(text);
  } catch {
    throw new Error("Gemini returned invalid JSON.");
  }

  const allowedVerdicts = [
    "Supported",
    "Contradicted",
    "Insufficient Evidence"
  ];

  const allowedQuality = ["High", "Medium", "Low"];

  const verdict = allowedVerdicts.includes(result.verdict)
    ? result.verdict
    : "Insufficient Evidence";

  const evidenceQuality = allowedQuality.includes(
    result.evidenceQuality
  )
    ? result.evidenceQuality
    : "Low";

  const validIds = new Set(sources.map(source => source.id));

  const sourceIds = Array.isArray(result.sourceIds)
    ? result.sourceIds.filter(id => validIds.has(id))
    : [];

  return {
    verdict,
    summary: String(result.summary || "No explanation returned."),
    evidenceQuality,
    limitations: String(
      result.limitations ||
      "Further independent review is recommended."
    ),
    sourceIds
  };
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (request.method === "OPTIONS") {
      return new Response(null, { headers: corsHeaders });
    }

    // 1. Health check
    if (
      request.method === "GET" &&
      url.pathname === "/api/health"
    ) {
      return json({
        success: true,
        project: "TruthTrace AI",
        server: "online",
        version: "1.1.0",
        model: GEMINI_MODEL,
        services: {
          webSearch: Boolean(env.TAVILY_API_KEY),
          aiAnalysis: Boolean(env.GEMINI_API_KEY),
          factChecks: Boolean(env.GOOGLE_FACT_CHECK_API_KEY)
        }
      });
    }

    // 2. Evidence search
    if (
      request.method === "POST" &&
      url.pathname === "/api/evidence/search"
    ) {
      const body = await readBody(request);
      const claim = cleanClaim(body?.claim);

      if (!claim || claim.length > 5000) {
        return json({
          success: false,
          error: "Enter a valid claim (maximum 5000 characters)."
        }, 400);
      }

      try {
        const sources = await searchWeb(claim, env);

        return json({
          success: true,
          count: sources.length,
          sources
        });
      } catch (error) {
        return json({
          success: false,
          error: error.message
        }, 503);
      }
    }

    // 3. Published fact-check search
    if (
      request.method === "POST" &&
      url.pathname === "/api/factchecks/search"
    ) {
      const body = await readBody(request);
      const claim = cleanClaim(body?.claim);

      if (!claim || claim.length > 5000) {
        return json({
          success: false,
          error: "Enter a valid claim."
        }, 400);
      }

      try {
        const results = await searchFactChecks(claim, env);

        return json({
          success: true,
          count: results.length,
          factChecks: results
        });
      } catch (error) {
        return json({
          success: false,
          error: error.message
        }, 503);
      }
    }

    // 4. Complete claim analysis
    if (
      request.method === "POST" &&
      url.pathname === "/api/claims/analyze"
    ) {
      const body = await readBody(request);
      const claim = cleanClaim(body?.claim);

      if (!claim || claim.length > 5000) {
        return json({
          success: false,
          error: "Enter a valid claim."
        }, 400);
      }

      if (!env.TAVILY_API_KEY || !env.GEMINI_API_KEY) {
        return json({
          success: false,
          error: "Backend setup incomplete. Configure required API keys."
        }, 503);
      }

      try {
        const [sources, factChecks] = await Promise.all([
  searchWeb(claim, env),
  env.GOOGLE_FACT_CHECK_API_KEY
    ? searchFactChecks(claim, env)
    : Promise.resolve([])
]);

        const analysis = await analyzeWithAI(
          claim,
          sources,
          factChecks,
          env
        );

        const citedSources = sources.filter(source =>
          analysis.sourceIds.includes(source.id)
        );

        return json({
          success: true,
          claim,
          analysis,
          sources: citedSources,
          existingFactChecks: factChecks,
          factChecksAvailable: Boolean(env.GOOGLE_FACT_CHECK_API_KEY),
          disclaimer:
            "AI-assisted assessment, not a guarantee of truth. Review original sources independently."
        });
      } catch (error) {
        return json({
          success: false,
          error: error.message
        }, 503);
      }
    }

    return json({
      success: false,
      error: "Endpoint not found."
    }, 404);
  }
};

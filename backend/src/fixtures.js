// Mock mode fixtures (contract section 6). No upstream calls, no keys.
import { applyRules, overallOf } from "./score.js";

export const FIXTURE_CLAIM_EN = "The government will give every citizen 10,000 rupees if they forward this message.";
export const FIXTURE_CLAIM_HI = "इस संदेश को आगे भेजने पर सरकार हर नागरिक को 10,000 रुपये देगी।";
export const FIXTURE_ARTICLE =
  "A message on social media claims a new scheme pays 10,000 rupees to everyone who forwards it. " +
  "It also claims that a famous bridge collapsed this week in a city that has no such bridge. " +
  "Finally it says a vaccine was withdrawn nationwide yesterday, with no health ministry notice cited. " +
  "The post asks readers to share it with ten friends before midnight so the offer does not expire.";
export const FIXTURE_ARTICLE_CLAIMS = [
  "A new scheme pays 10,000 rupees to everyone who forwards a message.",
  "A famous bridge collapsed this week in a city that has no such bridge.",
  "A vaccine was withdrawn nationwide yesterday.",
];

const SRC = (id, domain, title, stance, credibility, kind) => ({ id, domain, title, url: `https://${domain}/`, stance, credibility, kind });
const SOURCES = [
  SRC("S1", "reuters.com", "Reuters", "contradicts", "high", "wire"),
  SRC("S2", "pib.gov.in", "Press Information Bureau", "contradicts", "high", "official"),
  SRC("S3", "bbc.co.uk", "BBC News", "neutral", "high", "news"),
  SRC("S4", "example-viral-news.in", "Example Viral News", "supports", "unrated", "other"),
];
const FACTCHECK = [{ publisher: "BOOM", rating: "False", url: "https://www.boomlive.in/", date: "2026-11-02" }];
const SUGGESTIONS = '<div class="container"><a class="chip" href="https://www.google.com/search?q=government+10000+rupees+forward+message">government 10,000 rupees forward message</a></div>';
const REASON_EN = "Government sources and a published fact-check say no such scheme exists. Only one unrated site repeats the claim, without evidence.";
const REASON_HI = "सरकारी स्रोत और प्रकाशित फैक्ट-चेक बताते हैं कि ऐसी कोई योजना नहीं है। केवल एक अनरेटेड साइट बिना सबूत के यह दावा दोहराती है।";

function claimFixture(text, { hi, tavily, score = 34, confidence = "medium" }) {
  const r = applyRules({ score, confidence, independent: 3, factChecks: [] });
  const sources = SOURCES.map((s) => ({ ...s }));
  return {
    claim: text,
    score: r.score,
    label: r.label,
    confidence: r.confidence,
    range: r.range,
    evidence: tavily ? "tavily" : "gemini",
    flags: [],
    reasoning: hi ? REASON_HI : REASON_EN,
    sources,
    factChecks: FACTCHECK.map((f) => ({ ...f })),
    searchSuggestionsHtml: tavily ? null : SUGGESTIONS,
  };
}

export function mockResult({ text, lang, source = "text", sourceUrl = null, checkId, now = new Date() }) {
  const devanagari = /[\u0900-\u097F]/.test(text);
  const hi = devanagari || lang === "hi";
  const tavily = text.includes("[mock:tavily]");
  const clean = text.replace(/\[mock:[a-z]+\]/g, "").trim();
  const claimTexts = clean.length > 300 ? FIXTURE_ARTICLE_CLAIMS : [clean || (hi ? FIXTURE_CLAIM_HI : FIXTURE_CLAIM_EN)];
  const claims = claimTexts.map((c, i) => claimFixture(c, { hi, tavily, score: 34 + i * 8 }));
  return {
    checkId,
    checkedAt: now.toISOString().replace(/\.\d{3}Z$/, "Z"),
    lang: hi ? "hi" : "en",
    source,
    sourceUrl,
    evidence: tavily ? "tavily" : "gemini",
    cached: false,
    shareable: true,
    overall: overallOf(claims),
    claims,
  };
}

export const mockExtractImage = () => ({ text: FIXTURE_CLAIM_EN });
export const mockExtractUrl = (url) => ({ text: FIXTURE_ARTICLE, title: "Viral message about a cash scheme", sourceUrl: url });

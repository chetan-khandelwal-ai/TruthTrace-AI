// Runs eval/claims.json against POST /api/check and prints expected vs got.
// Usage: API_BASE=http://localhost:8787 node eval/run.mjs
// Exit code 1 when fewer than 80% of claims land in the expected or a neighbouring
// band, when any true claim lands in false (or the reverse), or when a request fails.
import { readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const API_BASE = (process.env.API_BASE || "http://localhost:8787").replace(/\/$/, "");
const here = dirname(fileURLToPath(import.meta.url));
const { claims } = JSON.parse(await readFile(join(here, "claims.json"), "utf8"));

const BANDS = ["false", "mostly false", "unverified", "mostly true", "true"];
const LABEL_TO_BAND = {
  False: "false",
  "Mostly false": "mostly false",
  Unverified: "unverified",
  "Mostly true": "mostly true",
  True: "true",
};
const MAX_RETRIES = 5;

// Reads the NDJSON stream and returns the final "result" or "error" line.
async function readFinalLine(res) {
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let final = null;
  const take = (line) => {
    if (!line.trim()) return;
    const obj = JSON.parse(line);
    if (obj.type === "result" || obj.type === "error") final = obj;
  };
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    let nl;
    while ((nl = buffer.indexOf("\n")) >= 0) {
      take(buffer.slice(0, nl));
      buffer = buffer.slice(nl + 1);
    }
  }
  take(buffer);
  return final;
}

// Sends one claim. Waits and retries on RATE_LIMITED, because the Worker allows 6 text checks per minute per IP.
async function checkClaim(claim) {
  for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
    let res;
    try {
      res = await fetch(`${API_BASE}/api/check`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: claim.text, lang: claim.language }),
      });
    } catch (err) {
      return { error: `NETWORK: ${err.message}` };
    }
    if (!res.ok) {
      const body = await res.json().catch(() => ({}));
      const code = body.error?.code ?? `HTTP_${res.status}`;
      if (code === "RATE_LIMITED" && attempt < MAX_RETRIES) {
        const wait = (body.error.retryAfter ?? 60) + 1;
        console.error(`  rate limited, waiting ${wait}s`);
        await new Promise((r) => setTimeout(r, wait * 1000));
        continue;
      }
      return { error: code };
    }
    const final = await readFinalLine(res);
    if (!final) return { error: "NO_RESULT" };
    if (final.type === "error") return { error: final.error.code };
    return { label: final.result.overall.label, score: final.result.overall.score };
  }
  return { error: "RATE_LIMITED" };
}

const bandIndex = (band) => BANDS.indexOf(band);

const rows = [];
for (const claim of claims) {
  console.error(`checking ${claim.id}`);
  const got = await checkClaim(claim);
  const gotBand = got.error ? null : LABEL_TO_BAND[got.label] ?? null;
  let verdict;
  if (got.error) verdict = "ERROR";
  else if (!gotBand) verdict = "UNKNOWN LABEL";
  else if (gotBand === claim.expected) verdict = "exact";
  else if (Math.abs(bandIndex(gotBand) - bandIndex(claim.expected)) === 1) verdict = "neighbour";
  else verdict = "miss";
  const reversed =
    gotBand !== null &&
    ((claim.expected === "true" && gotBand === "false") || (claim.expected === "false" && gotBand === "true"));
  rows.push({ claim, got, gotBand, verdict, reversed });
}

const pad = (s, n) => String(s ?? "").padEnd(n);
console.log(`${pad("id", 7)}${pad("lang", 5)}${pad("expected", 14)}${pad("got", 14)}${pad("score", 7)}result`);
for (const { claim, got, gotBand, verdict, reversed } of rows) {
  const shown = got.error ? `error:${got.error}` : gotBand ?? got.label;
  const flag = reversed ? `${verdict} REVERSED` : verdict;
  console.log(`${pad(claim.id, 7)}${pad(claim.language, 5)}${pad(claim.expected, 14)}${pad(shown, 14)}${pad(got.score, 7)}${flag}`);
}

const total = rows.length;
const count = (fn) => rows.filter(fn).length;
const exact = count((r) => r.verdict === "exact");
const neighbour = count((r) => r.verdict === "neighbour");
const within = exact + neighbour;
const reversals = count((r) => r.reversed);
const errors = count((r) => r.verdict === "ERROR");
const pct = (n) => ((100 * n) / total).toFixed(0);
const perLang = (lang) => {
  const set = rows.filter((r) => r.claim.language === lang);
  const ok = set.filter((r) => r.verdict === "exact" || r.verdict === "neighbour").length;
  return `${ok}/${set.length}`;
};

console.log("");
console.log(`Total claims:          ${total}`);
console.log(`Exact band:            ${exact} (${pct(exact)}%)`);
console.log(`Neighbouring band:     ${neighbour} (${pct(neighbour)}%)`);
console.log(`In band or neighbour:  ${within}/${total} (${pct(within)}%), bar is 80%`);
console.log(`  English:             ${perLang("en")}`);
console.log(`  Hindi:               ${perLang("hi")}`);
console.log(`True/false reversals:  ${reversals}`);
console.log(`Request errors:        ${errors}`);

const pass = within / total >= 0.8 && reversals === 0 && errors === 0;
console.log(`Result:                ${pass ? "PASS" : "FAIL"}`);
process.exitCode = pass ? 0 : 1;

import test from "node:test";
import assert from "node:assert/strict";
import { applyRules, labelFor, bandIndex, rangeFor, registrableDomain, factCheckBand, overallOf, LABELS } from "../src/score.js";

test("label and band derive from score", () => {
  const cases = [[0, 0], [20, 0], [21, 1], [40, 1], [41, 2], [60, 2], [61, 3], [80, 3], [81, 4], [100, 4]];
  for (const [s, b] of cases) {
    assert.equal(bandIndex(s), b);
    assert.equal(labelFor(s), LABELS[b]);
  }
});

test("fewer than 2 independent sources: low confidence and score clamped to 41-60", () => {
  for (const n of [0, 1]) {
    const hi = applyRules({ score: 95, confidence: "high", independent: n });
    assert.equal(hi.confidence, "low");
    assert.equal(hi.score, 60);
    assert.equal(hi.label, "Unverified");
    assert.equal(applyRules({ score: 3, confidence: "high", independent: n }).score, 41);
  }
});

test("with 2+ independent sources the score is kept and clamped to 0-100", () => {
  const r = applyRules({ score: 12.6, confidence: "high", independent: 2 });
  assert.equal(r.score, 13);
  assert.equal(r.confidence, "high");
  assert.equal(applyRules({ score: 250, confidence: "high", independent: 3 }).score, 100);
  assert.equal(applyRules({ score: -4, confidence: "weird", independent: 3 }).confidence, "low");
});

test("range by confidence, clipped to 0-100", () => {
  assert.deepEqual(rangeFor(50, "high"), [45, 55]);
  assert.deepEqual(rangeFor(50, "medium"), [38, 62]);
  assert.deepEqual(rangeFor(50, "low"), [30, 70]);
  assert.deepEqual(rangeFor(3, "low"), [0, 23]);
  assert.deepEqual(rangeFor(98, "medium"), [86, 100]);
});

test("clear fact-check caps the score to its band", () => {
  const r = applyRules({ score: 75, confidence: "high", independent: 3, factChecks: [{ rating: "False" }] });
  assert.equal(r.score, 20);
  assert.equal(r.label, "False");
  const up = applyRules({ score: 30, confidence: "high", independent: 3, factChecks: [{ rating: "Mostly true" }] });
  assert.equal(up.score, 61);
  const unclear = applyRules({ score: 75, confidence: "high", independent: 3, factChecks: [{ rating: "Half true" }] });
  assert.equal(unclear.score, 75);
});

test("fact-check rating mapping", () => {
  assert.equal(factCheckBand("Pants on Fire"), 0);
  assert.equal(factCheckBand("Misleading"), 1);
  assert.equal(factCheckBand("Mostly True"), 3);
  assert.equal(factCheckBand("True"), 4);
  assert.equal(factCheckBand("Not true"), 0);
  assert.equal(factCheckBand("झूठ"), 0);
  assert.equal(factCheckBand("Missing context"), null);
  assert.equal(factCheckBand(""), null);
});

test("registrable domain", () => {
  assert.equal(registrableDomain("www.reuters.com"), "reuters.com");
  assert.equal(registrableDomain("news.bbc.co.uk"), "bbc.co.uk");
  assert.equal(registrableDomain("pib.gov.in"), "pib.gov.in");
  assert.equal(registrableDomain("a.b.pib.gov.in"), "pib.gov.in");
  assert.equal(registrableDomain("x.example.com"), "example.com");
});

test("lowest claim caps overall", () => {
  const o = overallOf([{ score: 80, confidence: "high" }, { score: 30, confidence: "medium" }]);
  assert.deepEqual(o, { score: 30, label: "Mostly false", confidence: "medium" });
});

import test from "node:test";
import assert from "node:assert/strict";
import { buildSources, independentCount, publicSource } from "../src/sources.js";
import { CRED } from "../test-support/helpers.js";

test("dedupes by registrable domain, numbers S1..Sn, attaches credibility", () => {
  const s = buildSources(
    [
      { url: "https://www.reuters.com/a", title: "A", text: "x" },
      { url: "https://reuters.com/b", title: "B", text: "y" },
      { url: "https://pib.gov.in/z", title: "Z", text: "z" },
      { url: "https://unknown.example/q", title: "Q", text: "q" },
    ],
    CRED,
  );
  assert.deepEqual(s.map((x) => x.id), ["S1", "S2", "S3"]);
  assert.deepEqual(s.map((x) => x.domain), ["reuters.com", "pib.gov.in", "example"].map((d, i) => (i === 2 ? "unknown.example" : d)));
  assert.equal(s[0].credibility, "high");
  assert.equal(s[1].kind, "official");
  assert.equal(s[2].credibility, "unrated");
});

test("drops non-http URLs and invalid entries", () => {
  const s = buildSources([{ url: "javascript:alert(1)" }, { url: "ftp://a.com/x" }, { url: "not a url" }, null, { url: "https://ok.com/" }], CRED);
  assert.equal(s.length, 1);
  assert.equal(s[0].domain, "ok.com");
});

test("same wire story on different sites counts as one independent source", () => {
  const story = "The ministry said on Monday that no such scheme exists and urged citizens to ignore the viral message";
  const s = buildSources(
    [
      { url: "https://a.com/1", text: story },
      { url: "https://b.com/1", text: story + "." },
      { url: "https://c.com/1", text: "A completely different report about floods in the northern region this week" },
    ],
    CRED,
  );
  assert.equal(s.length, 3);
  assert.equal(independentCount(s), 2);
});

test("publicSource strips internal cited text", () => {
  const [s] = buildSources([{ url: "https://a.com/", text: "secret" }], CRED);
  assert.equal("text" in publicSource(s), false);
});

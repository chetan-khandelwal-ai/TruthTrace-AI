import test from "node:test";
import assert from "node:assert/strict";
import { assertSafeUrl, isBlockedHost, checkImage, fetchPage, htmlToText } from "../src/extract.js";

const blocked = [
  "http://example.com/", "https://localhost/", "https://127.0.0.1/", "https://10.1.2.3/", "https://172.16.0.1/",
  "https://192.168.1.1/", "https://169.254.169.254/latest/meta-data", "https://0.0.0.0/", "https://[::1]/",
  "https://[fe80::1]/", "https://[fd00::1]/", "https://[::ffff:127.0.0.1]/", "https://2130706433/", "https://0x7f.0.0.1/",
  "https://metadata.google.internal/", "https://user:pw@example.com/", "https://printer.local/", "https://intranet/",
  "https://100.64.0.1/", "ftp://example.com/", "file:///etc/passwd", "https://example.com:8443/", "not a url",
];
for (const u of blocked) test(`SSRF guard blocks ${u}`, () => assert.throws(() => assertSafeUrl(u), { code: "URL_BLOCKED" }));

test("SSRF guard allows public https", () => {
  assert.equal(assertSafeUrl("https://www.reuters.com/world/").hostname, "www.reuters.com");
  assert.equal(isBlockedHost("8.8.8.8"), false);
});

const html = (body) => new Response(body, { status: 200, headers: { "content-type": "text/html; charset=utf-8" } });

test("redirect to a private host is rejected", async () => {
  const f = async (u) => (u.startsWith("https://good.example.com") ? new Response(null, { status: 302, headers: { location: "https://169.254.169.254/x" } }) : html("x"));
  await assert.rejects(fetchPage("https://good.example.com/", f), { code: "URL_BLOCKED" });
});

test("redirect chain is capped at 3 hops", async () => {
  let n = 0;
  const f = async () => new Response(null, { status: 302, headers: { location: `https://h${++n}.example.com/` } });
  await assert.rejects(fetchPage("https://start.example.com/", f), { code: "URL_BLOCKED" });
  assert.equal(n, 4);
});

test("non-html and oversized pages are rejected", async () => {
  await assert.rejects(fetchPage("https://a.example.com/", async () => new Response("{}", { headers: { "content-type": "application/json" } })), { code: "URL_BLOCKED" });
  await assert.rejects(fetchPage("https://a.example.com/", async () => html("a".repeat(1_100_000))), { code: "URL_BLOCKED" });
});

test("page text is extracted without scripts", async () => {
  const r = await fetchPage("https://a.example.com/", async () => html("<title>T &amp; U</title><script>evil()</script><p>Hello <b>world</b></p>"));
  assert.equal(r.text.includes("evil"), false);
  assert.match(r.text, /Hello world/);
  assert.equal(r.title, "T & U");
  assert.equal(htmlToText("<p>x</p>").text, "x");
});

const b64 = (bytes) => Buffer.from(bytes).toString("base64");
test("image magic bytes", () => {
  const png = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4];
  const jpg = [0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0];
  const webp = [...Buffer.from("RIFF"), 1, 2, 3, 4, ...Buffer.from("WEBP")];
  assert.equal(checkImage(`data:image/png;base64,${b64(png)}`).mime, "image/png");
  assert.equal(checkImage(`data:image/jpeg;base64,${b64(jpg)}`).mime, "image/jpeg");
  assert.equal(checkImage(`data:image/webp;base64,${b64(webp)}`).mime, "image/webp");
  // declared type does not matter: bytes decide
  assert.equal(checkImage(`data:image/png;base64,${b64(jpg)}`).mime, "image/jpeg");
  assert.throws(() => checkImage(`data:image/png;base64,${b64(Buffer.from("<svg onload=alert(1)>"))}`), { code: "IMAGE_UNREADABLE" });
  assert.throws(() => checkImage("data:image/gif;base64,AAAA"), { code: "IMAGE_UNREADABLE" });
  assert.throws(() => checkImage("data:text/html;base64,AAAA"), { code: "IMAGE_UNREADABLE" });
  assert.throws(() => checkImage(`data:image/png;base64,${b64([0x89, 0x50, 0x4e, 0x47, ...new Array(4 * 1024 * 1024)])}`), { code: "IMAGE_UNREADABLE" });
});

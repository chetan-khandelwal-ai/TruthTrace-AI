// Browser run for the TruthTrace frontend. Drives Google Chrome through playwright-core
// and saves screenshots to docs/screenshots/. It also writes frontend/og.png, the static
// card that /r/:id links to.
//
// Needs, started first:
//   backend:  cd backend && wrangler dev --var MOCK_UPSTREAM:true     (port 8787)
//   frontend: cd frontend && python3 -m http.server 5173              (port 5173)
// playwright-core is resolved from PW_DIR (default /tmp/tt-shots). It is not a project dependency.
//
// Checks pace themselves to stay under the Worker's 6 text checks per minute.
// The CSP from frontend/_headers is applied here (the static server ignores it), with
// connect-src pointing at the local Worker, so CSP violations show up as console errors.
//
// Usage: node eval/screenshots.mjs
import { createRequire } from "node:module";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const FRONT = path.join(ROOT, "frontend");
const OUT = path.join(ROOT, "docs", "screenshots");
const APP = "http://localhost:5173";
const API = "http://localhost:8787";
const CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const require = createRequire(`${process.env.PW_DIR || "/tmp/tt-shots"}/package.json`);
const { chromium } = require("playwright-core");

const SMALL = { width: 360, height: 800 };
const LARGE = { width: 1280, height: 900 };
const MID = { width: 768, height: 1000 };
const PACE_MS = 11000; // 6 checks per 60 s is the limit; 11 s spacing keeps us under it.

const CLAIM = {
  en: "Vaccines cause autism in children, a viral post says",
  hi: "भारत में हर स्कूल में रोज़ मुफ़्त भोजन दिया जाता है",
  enTavily: "Ministry budget claim [mock:tavily]",
  hiTavily: "यह बजट का दावा [mock:tavily]",
  enSlow: "City flood claim [mock:slow]",
  hiSlow: "शहर में बाढ़ का दावा [mock:slow]",
  enError: "City flood claim [mock:error]",
  hiError: "शहर में बाढ़ का दावा [mock:error]",
  enRate: "City flood claim [mock:rate]",
  hiRate: "शहर में बाढ़ का दावा [mock:rate]",
};

const report = { shots: [], overflow: [], console: {}, checks: [] };
let lastSubmit = 0;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function cspFromHeaders(text) {
  const line = text.split("\n").find((l) => l.trim().startsWith("Content-Security-Policy:"));
  return line.trim().replace("Content-Security-Policy:", "").trim().replace("https://truthtrace-api.example.workers.dev", API);
}

async function shot(page, name, { full = true } = {}) {
  await page.evaluate(() => document.fonts.ready);
  await sleep(350);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  if (overflow > 0) report.overflow.push({ name, px: overflow });
  await page.screenshot({ path: path.join(OUT, `${name}.png`), fullPage: full });
  report.shots.push(name);
}

async function setLang(page, lang) {
  await page.evaluate((l) => localStorage.setItem("tt_lang", l), lang);
  await page.reload();
  await page.waitForFunction((l) => document.documentElement.lang === l && !document.getElementById("home").hidden, lang);
}

async function submit(page, text) {
  const wait = lastSubmit + PACE_MS - Date.now();
  if (wait > 0) await sleep(wait);
  lastSubmit = Date.now();
  if (!(await page.isVisible("#claim"))) await page.click(".result .actions button.btn:not(.btn--primary)");
  await page.fill("#claim", text);
  await page.click("#submit");
}

/** Resolves when the check has finished: a result view or an error notice is visible. */
async function settle(page, label) {
  await page.waitForFunction(() => {
    const busy = !document.getElementById("checking").hidden;
    return !busy && (!document.getElementById("view").hidden || !document.getElementById("notice").hidden);
  }, null, { timeout: 120000 });
  const notice = await page.evaluate(() => (document.getElementById("notice").hidden ? "" : document.getElementById("notice").innerText.trim()));
  report.checks.push({ label, outcome: notice ? `notice: ${notice}` : "result" });
}

async function openHistoryItem(page, needle) {
  await page.click("#history-open");
  await page.locator("#history-list .hist__open", { hasText: needle.replace(/\s*\[mock:[a-z]+\]/g, "") }).first().click();
  await page.waitForSelector("#view:not([hidden])");
  await page.evaluate(() => document.fonts.ready);
}

async function openHow(page) {
  await page.click("details.how > summary");
}

async function saveCard(page, needle, file) {
  const b64 = await page.evaluate(async (text) => {
    const result = JSON.parse(localStorage.getItem("tt_history") || "[]").find((r) => r.claims.some((c) => c.claim.includes(text)));
    const mod = await import("./js/share.js");
    const blob = await mod.drawCard(result);
    const bytes = new Uint8Array(await blob.arrayBuffer());
    let s = "";
    for (let i = 0; i < bytes.length; i += 8192) s += String.fromCharCode(...bytes.subarray(i, i + 8192));
    return btoa(s);
  }, needle);
  await writeFile(file, Buffer.from(b64, "base64"));
  report.shots.push(path.relative(ROOT, file));
}

async function loadingShots(page, tag) {
  try {
    await page.waitForFunction(() => !document.getElementById("checking").hidden && document.querySelectorAll("#stages .stage").length >= 1, null, { timeout: 30000 });
  } catch (e) {
    const state = await page.evaluate(() => ({ url: location.href, home: document.getElementById("home").hidden, checking: document.getElementById("checking").hidden, view: document.getElementById("view").hidden, notice: document.getElementById("notice").innerText, stages: document.getElementById("stages").innerText }));
    throw new Error(`loading ${tag}: ${JSON.stringify(state)} checks=${JSON.stringify(report.checks)}`);
  }
  await page.setViewportSize(LARGE);
  await shot(page, `loading-${tag}-1280`, { full: false });
  await page.setViewportSize(SMALL);
  await shot(page, `loading-${tag}-360`, { full: false });
}

async function stateShots(page, tag) {
  await page.setViewportSize(LARGE);
  await shot(page, `${tag}-1280`, { full: false });
  await page.setViewportSize(SMALL);
  await shot(page, `${tag}-360`, { full: false });
}

async function main() {
  await mkdir(OUT, { recursive: true });
  const csp = cspFromHeaders(await readFile(path.join(FRONT, "_headers"), "utf8"));
  // Chrome's Local Network Access check blocks localhost API calls from pages whose responses
  // Playwright fulfilled, so it is switched off for this run only. CSP still applies.
  const browser = await chromium.launch({
    executablePath: CHROME,
    headless: true,
    args: ["--disable-features=LocalNetworkAccessChecks,PrivateNetworkAccessSendPreflights,PrivateNetworkAccessRespectPreflightResults"],
  });
  const ctx = await browser.newContext({
    viewport: LARGE, colorScheme: "light", locale: "en-US", permissions: ["clipboard-read", "clipboard-write"],
  });
  await ctx.route(`${APP}/**`, async (route) => {
    const res = await route.fetch();
    await route.fulfill({ response: res, headers: { ...res.headers(), "content-security-policy": csp } });
  });
  const page = await ctx.newPage();
  const note = (kind, msg) => { const k = `${kind}: ${msg}`.slice(0, 300); report.console[k] = (report.console[k] || 0) + 1; };
  page.on("console", (m) => { if (m.type() === "error" || m.type() === "warning") note(m.type(), m.text()); });
  page.on("pageerror", (e) => note("pageerror", e.message));

  // Home page, English then Hindi.
  await page.goto(`${APP}/index.html`);
  await setLang(page, "en");
  await shot(page, "home-en-1280", { full: false });
  await page.setViewportSize(SMALL);
  await shot(page, "home-en-360", { full: false });
  await setLang(page, "hi");
  await page.setViewportSize(LARGE);
  await shot(page, "home-hi-1280", { full: false });
  await page.setViewportSize(SMALL);
  await shot(page, "home-hi-360", { full: false });

  // Live checks through the real UI. Each one adds a result to history.
  await setLang(page, "en");
  await submit(page, CLAIM.en);
  await settle(page, "en default");
  await setLang(page, "hi");
  await submit(page, CLAIM.hi);
  await settle(page, "hi default");

  await setLang(page, "en");
  await submit(page, CLAIM.enTavily);
  await settle(page, "en tavily");

  await submit(page, CLAIM.enSlow);
  await loadingShots(page, "en");
  await settle(page, "en slow");
  await setLang(page, "hi");
  await submit(page, CLAIM.hiSlow);
  await loadingShots(page, "hi");
  await settle(page, "hi slow");

  await submit(page, CLAIM.hiTavily);
  await settle(page, "hi tavily");

  await setLang(page, "en");
  await submit(page, CLAIM.enError);
  await settle(page, "en error");
  await stateShots(page, "error-en");
  await setLang(page, "hi");
  await submit(page, CLAIM.hiError);
  await settle(page, "hi error");
  await stateShots(page, "error-hi");

  await setLang(page, "en");
  await submit(page, CLAIM.enRate);
  await settle(page, "en rate");
  await stateShots(page, "rate-en");
  await setLang(page, "hi");
  await submit(page, CLAIM.hiRate);
  await settle(page, "hi rate");
  await stateShots(page, "rate-hi");

  // History drawer with several results, English and Hindi.
  await setLang(page, "en");
  await page.setViewportSize(LARGE);
  await page.click("#history-open");
  await page.waitForSelector("#history[open]");
  await shot(page, "history-en-1280", { full: false });
  await page.setViewportSize(SMALL);
  await shot(page, "history-en-360", { full: false });
  await page.keyboard.press("Escape");
  await setLang(page, "hi");
  await page.setViewportSize(LARGE);
  await page.click("#history-open");
  await page.waitForSelector("#history[open]");
  await shot(page, "history-hi-1280", { full: false });
  await page.setViewportSize(SMALL);
  await shot(page, "history-hi-360", { full: false });
  await page.keyboard.press("Escape");

  // Result views: 3 widths x light/dark x en/hi, with "How we scored this" open.
  const resultFor = async (lang, scheme, p) => {
    await setLang(p, lang);
    await openHistoryItem(p, CLAIM[lang]);
    await openHow(p);
    for (const [w, size] of [["1280", LARGE], ["768", MID], ["360", SMALL]]) {
      await p.setViewportSize(size);
      await shot(p, `result-${lang}-${scheme}-${w}`);
    }
  };
  await resultFor("en", "light", page);
  await resultFor("hi", "light", page);

  // Share dialog and card, on the Hindi and English results (light).
  for (const lang of ["en", "hi"]) {
    await setLang(page, lang);
    await openHistoryItem(page, CLAIM[lang]);
    await page.click(".result .actions .btn--primary");
    await page.waitForSelector("#share[open]");
    for (const [w, size] of [["1280", LARGE], ["360", SMALL]]) {
      await page.setViewportSize(size);
      await shot(page, `share-${lang}-${w}`, { full: false });
    }
    await page.click("#share-copy");
    await page.waitForFunction(() => document.getElementById("share-status").textContent.length > 0, null, { timeout: 15000 }).catch(() => {});
    await shot(page, `share-link-${lang}-360`, { full: false });
    await saveCard(page, CLAIM[lang], path.join(OUT, `share-card-${lang}.png`));
    await page.keyboard.press("Escape");
  }

  // Tavily-evidence results, English and Hindi, light.
  for (const lang of ["en", "hi"]) {
    await setLang(page, lang);
    await openHistoryItem(page, lang === "en" ? CLAIM.enTavily : CLAIM.hiTavily);
    await stateShots(page, `tavily-${lang}`);
  }

  // Dark result views in a second context that reuses the same history.
  const state = await ctx.storageState();
  const dark = await browser.newContext({ viewport: LARGE, colorScheme: "dark", locale: "en-US", storageState: state });
  await dark.route(`${APP}/**`, async (route) => {
    const res = await route.fetch();
    await route.fulfill({ response: res, headers: { ...res.headers(), "content-security-policy": csp } });
  });
  const dp = await dark.newPage();
  dp.on("console", (m) => { if (m.type() === "error" || m.type() === "warning") note(m.type(), m.text()); });
  dp.on("pageerror", (e) => note("pageerror", e.message));
  await dp.goto(`${APP}/index.html`);
  await resultFor("en", "dark", dp);
  await resultFor("hi", "dark", dp);
  await dark.close();

  // Static card for /r/:id link previews: the first example, drawn with the same card code.
  await setLang(page, "en");
  const og = await page.evaluate(async () => {
    const ex = (await (await fetch("data/examples.json")).json()).examples.find((e) => e.id === "ex-1");
    const mod = await import("./js/share.js");
    const bytes = new Uint8Array(await (await mod.drawCard(ex)).arrayBuffer());
    let s = "";
    for (let i = 0; i < bytes.length; i += 8192) s += String.fromCharCode(...bytes.subarray(i, i + 8192));
    return btoa(s);
  });
  await writeFile(path.join(FRONT, "og.png"), Buffer.from(og, "base64"));

  await browser.close();
  console.log(JSON.stringify(report, null, 2));
}

main().catch((e) => { console.error(e.message.split("\n")[0]); console.error(JSON.stringify(report, null, 2)); process.exit(1); });

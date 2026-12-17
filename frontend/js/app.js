import { t, setLang, initialLang, onLangChange, getLang, formatDate } from "./i18n.js";
import * as api from "./api.js";
import { detect, checkImageFile, prepareImage, MAX_CHARS } from "./input.js";
import { renderResult } from "./render.js";
import * as history from "./history.js";
import { initShare } from "./share.js";
import { h } from "./dom.js";

const $ = (id) => document.getElementById(id);
const claimEl = $("claim");
let image = null;            // { dataUrl, url } when a screenshot is attached
let fromImage = false;       // text came from OCR, show extractedLabel
let ctl = null;              // AbortController of the running check
let current = null;          // { result, opts } currently rendered
let lastError = null;        // for re-rendering the notice on language change
let examples = [];
let openShare;
let slowTimer, countTimer;

const show = (id, on) => { $(id).hidden = !on; };

function mode(name) {
  show("home", name === "home");
  show("checking", name === "checking");
  show("view", name === "result");
}

/* ---------- input ---------- */
function updateHint() {
  const raw = claimEl.value;
  const hint = $("claim-hint");
  hint.textContent = fromImage ? t("input.extractedLabel") : detect(raw) === "url" ? t("input.linkDetected") : "";
  const cnt = $("claim-count");
  const near = raw.length >= MAX_CHARS * 0.8;
  cnt.hidden = !near;
  if (near) cnt.textContent = t("input.counter", { count: raw.length, max: MAX_CHARS });
}

function setNotice(error, { retry } = {}) {
  lastError = error ? { error, retry } : null;
  const box = $("notice");
  if (!error) { box.hidden = true; box.replaceChildren(); clearInterval(countTimer); return; }
  clearInterval(countTimer);
  const p = h("p", { text: error.text() });
  box.replaceChildren(p);
  box.setAttribute("role", "alert");
  if (retry) {
    const btn = h("button", { type: "button", class: "btn", onclick: retry, text: t("action.retry") });
    box.append(btn);
    if (error.seconds) {
      let left = error.seconds;
      btn.disabled = true;
      const tick = () => { p.textContent = t("error.rateLimited", { seconds: left }); if (left <= 0) { btn.disabled = false; clearInterval(countTimer); } left -= 1; };
      tick();
      countTimer = setInterval(tick, 1000);
    }
  }
  box.hidden = false;
}

const errText = (key, vars) => ({ text: () => t(key, vars) });

function errorFor(e) {
  switch (e.code) {
    case "RATE_LIMITED": { const seconds = Math.max(1, Math.ceil(e.retryAfter || 60)); return { text: () => t("error.rateLimited", { seconds }), seconds }; }
    case "INPUT_INVALID": return claimEl.value.length > MAX_CHARS ? errText("error.inputTooLong", { max: MAX_CHARS }) : errText("error.inputEmpty");
    case "URL_BLOCKED": return errText("error.urlBlocked");
    case "IMAGE_UNREADABLE": return errText("error.imageUnreadable");
    case "UPSTREAM_FAILED": return errText("error.upstream");
    case "NOT_FOUND": return errText("error.notFound");
    case "NETWORK": return errText(navigator.onLine ? "error.generic" : "error.offline");
    default: return errText("error.generic");
  }
}

function clearImage() {
  if (image) URL.revokeObjectURL(image.url);
  image = null; fromImage = false;
  show("image-preview", false);
  $("file").value = "";
  updateHint();
}

async function attachImage(file) {
  setNotice(null);
  const bad = checkImageFile(file);
  if (bad) return setNotice(errText(bad));
  let prepared;
  try { prepared = await prepareImage(file); } catch { return setNotice(errText("error.imageType")); }
  if (prepared.errorKey) return setNotice(errText(prepared.errorKey));
  clearImage();
  image = { dataUrl: prepared.dataUrl, url: URL.createObjectURL(file) };
  const thumb = $("image-thumb");
  thumb.src = image.url; thumb.alt = t("a11y.imagePreview");
  show("image-preview", true);
  $("claim-hint").textContent = t("input.extracting");
  try {
    const data = await api.extract({ kind: "image", image: image.dataUrl });
    claimEl.value = data.text; fromImage = true;
    updateHint(); claimEl.focus();
  } catch (e) {
    clearImage();
    setNotice(errorFor(e));
    claimEl.focus();
  }
}

/* ---------- running a check ---------- */
function stageRow(key, label) {
  const li = h("li", { class: "stage", "data-stage": key, text: label });
  return li;
}

function onStage(msg) {
  const list = $("stages");
  const key = msg.stage === "searching" ? `searching-${msg.via || "gemini"}` : msg.stage;
  if (msg.stage === "searching" && list.querySelector('[data-stage^="searching"]')) return;
  if (list.querySelector(`[data-stage="${key}"]`)) return;
  list.querySelectorAll(".stage").forEach((li) => li.classList.add("stage--done"));
  list.append(stageRow(key, t(`checking.stage.${msg.stage}`)));
  if (msg.stage === "done") list.lastChild.classList.add("stage--done");
}

async function run() {
  setNotice(null);
  const raw = claimEl.value.trim();
  if (!raw) { setNotice(errText("error.inputEmpty")); claimEl.focus(); return; }
  if (raw.length > MAX_CHARS) { setNotice(errText("error.inputTooLong", { max: MAX_CHARS })); return; }

  const isUrl = !image && detect(raw) === "url";
  ctl = new AbortController();
  const retry = () => run();
  $("checking-claim").textContent = raw;
  $("stages").replaceChildren();
  show("checking-slow", false);
  mode("checking");
  $("checking-title").focus();
  if (isUrl) onStatus(t("input.linkDetected"));
  slowTimer = setTimeout(() => show("checking-slow", true), 15000);

  try {
    let text = raw, sourceUrl;
    if (isUrl) {
      const ex = await api.extract({ kind: "url", url: raw }, ctl.signal);
      text = ex.text; sourceUrl = ex.sourceUrl || raw;
    }
    const body = { text, lang: getLang(), source: isUrl ? "url" : image ? "image" : "text" };
    if (sourceUrl) body.sourceUrl = sourceUrl;
    const result = await api.check(body, { signal: ctl.signal, onStage });
    history.add(result);
    showResult(result, { live: true });
  } catch (e) {
    if (e.name === "AbortError") { mode("home"); claimEl.focus(); }
    else { mode("home"); setNotice(errorFor(e), { retry }); if (e.code === "IMAGE_UNREADABLE") claimEl.focus(); }
  } finally {
    clearTimeout(slowTimer);
    ctl = null;
  }
}
function onStatus(text) { $("stages").replaceChildren(h("li", { class: "stage", text })); }

/* ---------- result view ---------- */
function checkAnother() {
  claimEl.value = ""; clearImage(); setNotice(null); updateHint();
  mode("home"); $("examples").hidden = !examples.length;
  claimEl.focus();
}

function showResult(result, { live = false, example = false } = {}) {
  current = { result, example, live };
  const opts = {
    onShare: () => openShare(result),
    onCheckAnother: checkAnother,
    note: example ? t("examples.note", { date: formatDate(result.date || result.checkedAt) }) : null,
  };
  const r = renderResult(result, opts);
  $("view").replaceChildren(r.node);
  mode("result");
  r.heading.focus();
  if (live) $("verdict-live").textContent = r.announce;
  window.scrollTo(0, 0);
}

/* ---------- examples ---------- */
async function loadExamples() {
  try {
    const res = await fetch("data/examples.json");
    examples = (await res.json()).examples || [];
  } catch { examples = []; }
  const list = $("examples-list");
  list.replaceChildren(...examples.map((ex) => h("li", {},
    h("button", { type: "button", class: "example", lang: ex.lang !== getLang() ? ex.lang : null, onclick: () => showResult(ex, { example: true }), text: ex.claims[0].claim }))));
  $("examples").hidden = !examples.length;
}

/* ---------- boot ---------- */
function initReveal() {
  if (!("IntersectionObserver" in window)) return;
  document.documentElement.classList.add("js");
  const io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { e.target.classList.add("is-in"); io.unobserve(e.target); } }), { rootMargin: "0px 0px -8% 0px" });
  document.querySelectorAll(".rv").forEach((el) => io.observe(el));
}
async function boot() {
  initReveal();
  await setLang(initialLang(), { persist: false });
  openShare = initShare();
  history.initDrawer({ onOpen: (r) => showResult(r) });

  $("lang-toggle").addEventListener("click", () => setLang(getLang() === "hi" ? "en" : "hi"));
  onLangChange(() => {
    loadExamples();
    updateHint();
    if (current && !$("view").hidden) { const keep = current; showResult(keep.result, { example: keep.example }); }
    if (lastError) setNotice(lastError.error, { retry: lastError.retry });
  });

  const toTool = () => { mode("home"); $("check-form").scrollIntoView({ block: "center" }); claimEl.focus({ preventScroll: true }); };
  $("cta-check").addEventListener("click", toTool);
  $("nav-check").addEventListener("click", toTool);
  $("hero-check").addEventListener("click", toTool);
  const links = [...document.querySelectorAll(".bar__nav a")];
  if ("IntersectionObserver" in window) {
    const spy = new IntersectionObserver((es) => es.forEach((e) => {
      if (e.isIntersecting) links.forEach((a) => a.classList.toggle("is-active", a.getAttribute("href") === `#${e.target.id}`));
    }), { rootMargin: "-45% 0px -50% 0px" });
    links.forEach((a) => { const sec = document.querySelector(a.getAttribute("href")); if (sec) spy.observe(sec); });
  }
  document.querySelectorAll("[data-foot-check]").forEach((a) => a.addEventListener("click", (e) => { e.preventDefault(); toTool(); }));
  document.querySelectorAll('.bar__nav a, .foot a[href^="#"]').forEach((a) => a.addEventListener("click", () => { if ($("home").hidden) mode("home"); }));
  $("check-form").addEventListener("submit", (e) => { e.preventDefault(); run(); });
  claimEl.addEventListener("input", () => { fromImage = false; setNotice(null); updateHint(); });
  $("add-image").addEventListener("click", () => $("file").click());
  $("file").addEventListener("change", (e) => e.target.files[0] && attachImage(e.target.files[0]));
  $("image-remove").addEventListener("click", () => { clearImage(); claimEl.focus(); });
  $("cancel").addEventListener("click", () => ctl && ctl.abort());
  claimEl.addEventListener("paste", (e) => {
    const f = [...(e.clipboardData?.files || [])].find((x) => x.type.startsWith("image/"));
    if (f) { e.preventDefault(); attachImage(f); }
  });
  const field = $("field");
  ["dragenter", "dragover"].forEach((n) => field.addEventListener(n, (e) => { e.preventDefault(); field.classList.add("field--drop"); }));
  ["dragleave", "drop"].forEach((n) => field.addEventListener(n, () => field.classList.remove("field--drop")));
  field.addEventListener("drop", (e) => { e.preventDefault(); const f = e.dataTransfer.files[0]; if (f) attachImage(f); });
  window.addEventListener("offline", () => setNotice(errText("error.offline")));

  const q = new URLSearchParams(location.search).get("q");
  if (q) { claimEl.value = q.slice(0, MAX_CHARS); updateHint(); }
  await loadExamples();
  mode("home");
}
boot();

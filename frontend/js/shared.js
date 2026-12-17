import { t, setLang, initialLang, onLangChange, formatDate } from "./i18n.js";
import { getShared } from "./api.js";
import { renderResult } from "./render.js";
import { initShare, shareUrlFor } from "./share.js";

const $ = (id) => document.getElementById(id);
const id = new URLSearchParams(location.search).get("id");
let result = null;
let openShare;

function show() {
  if (!result) return;
  const v = $("view");
  const r = renderResult(result, {
    note: t("shared.checkedOn", { date: formatDate(result.checkedAt) }),
    stale: true,
    onShare: () => openShare(result, { link: shareUrlFor(id) }),
    onAgain: () => { location.href = `index.html?q=${encodeURIComponent(result.claims.map((c) => c.claim).join(" ").slice(0, 8000))}`; },
    againLabel: t("action.checkAgain"),
    extraAction: Object.assign(document.createElement("a"), { className: "btn", href: "index.html", textContent: t("action.checkYours") }),
  });
  v.replaceChildren(r.node);
  v.hidden = false;
  $("verdict-live").textContent = r.announce;
}

function fail(code) {
  $("view").hidden = true;
  $("shared-error").hidden = false;
  $("shared-error-text").textContent = code === "NOT_FOUND" ? t("shared.notFound") : navigator.onLine ? t("error.generic") : t("error.offline");
}

async function boot() {
  await setLang(initialLang(), { persist: false });
  openShare = initShare();
  $("lang-toggle").addEventListener("click", () => setLang(document.documentElement.lang === "hi" ? "en" : "hi"));
  onLangChange(() => { if (result) show(); });
  if (!id) return fail("NOT_FOUND");
  try { result = await getShared(id); show(); $("main").focus(); document.getElementById("verdict-heading")?.focus(); }
  catch (e) { fail(e.code); }
}
boot();

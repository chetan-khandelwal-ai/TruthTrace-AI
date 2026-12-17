import { t, labelText, formatDate, getLang } from "./i18n.js";
import * as api from "./api.js";
import { API_BASE } from "./config.js";
import { summaryText } from "./render.js";
import { bandIndex } from "./scale.js";

// The card is always drawn in the light palette so it reads the same everywhere.
const C = { bg: "#FFFFFF", ink: "#151A21", muted: "#56606C", line: "#CBD2DA",
  bands: ["#C2410C", "#D4691F", "#7D8691", "#3A74B5", "#1D4F91"] };
const FONT = '"Anek Latin","Anek Devanagari",system-ui,sans-serif';

function wrap(ctx, text, maxW, maxLines) {
  const words = text.split(/\s+/);
  const lines = [];
  let line = "";
  for (const w of words) {
    const next = line ? `${line} ${w}` : w;
    if (ctx.measureText(next).width > maxW && line) { lines.push(line); line = w; } else line = next;
  }
  if (line) lines.push(line);
  if (lines.length > maxLines) {
    const kept = lines.slice(0, maxLines);
    let last = kept[maxLines - 1];
    while (last.length && ctx.measureText(last + "…").width > maxW) last = last.slice(0, -1);
    kept[maxLines - 1] = last + "…";
    return kept;
  }
  return lines;
}

export async function drawCard(result) {
  const claims = result.claims;
  const claimText = claims.length > 1 ? claims.map((c) => c.claim).join("; ") : claims[0].claim;
  const o = result.overall;
  const count = claims.reduce((n, c) => n + (c.sources || []).length, 0);
  const sentence = summaryText(o.score, o.confidence, count);
  const label = labelText(o.label);
  const all = `${claimText} ${label} ${sentence} ${t("app.name")}`;
  await document.fonts.ready;
  await Promise.all(["400", "600", "700"].map((w) => document.fonts.load(`${w} 40px "Anek Latin"`, all).catch(() => {})));
  await document.fonts.load('600 40px "Anek Devanagari"', all).catch(() => {});

  const W = 1200, H = 630, P = 72;
  const cv = document.createElement("canvas");
  cv.width = W; cv.height = H;
  const ctx = cv.getContext("2d");
  ctx.fillStyle = C.bg; ctx.fillRect(0, 0, W, H);
  ctx.textBaseline = "alphabetic";
  const hi = getLang() === "hi";
  const lh = (n) => n * (hi ? 1.35 : 1.2);

  ctx.fillStyle = C.ink; ctx.font = `600 44px ${FONT}`;
  const lines = wrap(ctx, `“${claimText}”`, W - 2 * P, 3);
  let y = P + 40;
  lines.forEach((l) => { ctx.fillText(l, P, y); y += lh(44); });

  y = 330;
  ctx.font = `700 76px ${FONT}`;
  ctx.fillStyle = C.ink; ctx.fillText(label, P, y);

  const sx = P, sw = W - 2 * P, sy = y + 36, seg = sw / 5;
  C.bands.forEach((col, i) => { ctx.fillStyle = col; ctx.fillRect(sx + i * seg + 2, sy, seg - 4, 28); });
  const mx = sx + (o.score / 100) * sw;
  ctx.fillStyle = C.ink; ctx.fillRect(mx - 2, sy - 8, 4, 44);
  ctx.beginPath(); ctx.moveTo(mx - 12, sy + 56); ctx.lineTo(mx + 12, sy + 56); ctx.lineTo(mx, sy + 36); ctx.fill();
  ctx.font = `400 22px ${FONT}`; ctx.fillStyle = C.muted;
  ["false", "mostFalse", "unverified", "mostTrue", "true"].forEach((k, i) => {
    ctx.textAlign = "center"; ctx.fillText(t(`label.${k}`), sx + i * seg + seg / 2, sy + 90); 
  });
  ctx.textAlign = "left";

  ctx.font = `400 30px ${FONT}`; ctx.fillStyle = C.ink;
  ctx.fillText(sentence, P, 500);
  ctx.strokeStyle = C.line; ctx.beginPath(); ctx.moveTo(P, 540); ctx.lineTo(W - P, 540); ctx.stroke();
  const logo = await new Promise((ok) => { const im = new Image(); im.onload = () => ok(im); im.onerror = () => ok(null); im.src = "icons/logo-mark.png"; });
  if (logo) ctx.drawImage(logo, P, 550, 44, 44);
  ctx.font = `600 28px ${FONT}`; ctx.fillText(t("app.name"), P + (logo ? 56 : 0), 586);
  ctx.font = `400 24px ${FONT}`; ctx.fillStyle = C.muted; ctx.textAlign = "right";
  ctx.fillText(t("share.card.checkedOn", { date: formatDate(result.checkedAt) }), W - P, 586);
  return new Promise((ok) => cv.toBlob(ok, "image/png"));
}

/** Wires the share dialog. Returns open(result, {link?}). */
export function initShare() {
  const $ = (id) => document.getElementById(id);
  const dlg = $("share"), note = $("share-note"), status = $("share-status");
  let current = null, link = null;

  $("share-close").addEventListener("click", () => dlg.close());
  dlg.addEventListener("click", (e) => { if (e.target === dlg) dlg.close(); });

  $("share-copy").addEventListener("click", async () => {
    status.textContent = "";
    try {
      if (!link) link = (await api.share(current.checkId)).url;
      if (navigator.share && matchMedia("(pointer:coarse)").matches) {
        await navigator.share({ text: t("share.text", { label: labelText(current.overall.label), claim: current.claims[0].claim }), url: link });
      } else {
        await navigator.clipboard.writeText(link);
        status.textContent = t("action.linkCopied");
      }
    } catch (e) {
      if (e.name === "AbortError") return;
      status.textContent = e.code === "SHARE_UNAVAILABLE" ? t("share.unavailable") : t("error.generic");
    }
  });

  $("share-image").addEventListener("click", async () => {
    status.textContent = "";
    try {
      const blob = await drawCard(current);
      const file = new File([blob], "truthtrace.png", { type: "image/png" });
      if (navigator.canShare && navigator.canShare({ files: [file] })) { await navigator.share({ files: [file] }); return; }
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob); a.download = "truthtrace.png"; a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    } catch (e) { if (e.name !== "AbortError") status.textContent = t("error.generic"); }
  });

  return (result, opts = {}) => {
    current = result;
    link = opts.link || null;
    const canLink = !!(opts.link || (result.shareable && result.checkId));
    $("share-copy").hidden = !canLink;
    note.hidden = canLink;
    note.textContent = canLink ? "" : t("share.unavailable");
    status.textContent = "";
    dlg.showModal();
  };
}

export const shareUrlFor = (id) => `${API_BASE}/r/${id}`;

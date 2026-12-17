import { h } from "./dom.js";
import { t, labelText, formatDate, onLangChange } from "./i18n.js";
import { createScale } from "./scale.js";
import { summaryText } from "./render.js";

const KEY = "tt_history";
const MAX = 50;

export function load() {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) || "[]");
    return Array.isArray(v) ? v : [];
  } catch { return []; }
}

function save(list) {
  for (let l = list; ; l = l.slice(0, -1)) {
    try { localStorage.setItem(KEY, JSON.stringify(l)); return; } catch { if (!l.length) return; }
  }
}

export function add(result) {
  save([result, ...load().filter((r) => r.checkId !== result.checkId)].slice(0, MAX));
}

export function initDrawer({ onOpen }) {
  const $ = (id) => document.getElementById(id);
  const dlg = $("history"), list = $("history-list");

  const refresh = () => {
    const items = load();
    $("history-empty").hidden = items.length > 0;
    $("history-foot").hidden = items.length === 0;
    $("history-confirm").hidden = true;
    $("history-clear").hidden = false;
    list.replaceChildren(...items.map((r) => {
      const c = r.claims[0];
      const sum = summaryText(r.overall.score, r.overall.confidence, r.claims.reduce((n, x) => n + (x.sources || []).length, 0));
      return h("li", { class: "hist__item" },
        h("button", { type: "button", class: "hist__open", onclick: () => { dlg.close(); onOpen(r); } },
          h("span", { class: "hist__claim", text: r.claims.length > 1 ? r.claims.map((x) => x.claim).join("; ") : c.claim }),
          h("span", { class: "hist__meta" }, h("strong", { text: labelText(r.overall.label) }), h("span", { class: "muted", text: formatDate(r.checkedAt) })),
          createScale({ score: r.overall.score, compact: true, ariaText: t("scale.aria", { label: labelText(r.overall.label), summary: sum }) })),
        h("button", { type: "button", class: "btn btn--quiet hist__del", "aria-label": t("history.delete.aria", { claim: c.claim }), onclick: () => { save(load().filter((x) => x.checkId !== r.checkId)); refresh(); }, text: t("action.delete") }));
    }));
  };

  $("history-open").addEventListener("click", () => { refresh(); dlg.showModal(); });
  $("history-close").addEventListener("click", () => dlg.close());
  dlg.addEventListener("click", (e) => { if (e.target === dlg) dlg.close(); });
  $("history-clear").addEventListener("click", () => { $("history-clear").hidden = true; $("history-confirm").hidden = false; $("history-clear-no").focus(); });
  $("history-clear-no").addEventListener("click", () => { $("history-confirm").hidden = true; $("history-clear").hidden = false; $("history-clear").focus(); });
  $("history-clear-yes").addEventListener("click", () => { save([]); refresh(); $("history-close").focus(); });
  onLangChange(() => { if (dlg.open) refresh(); });
}

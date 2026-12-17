import { h, safeHref } from "./dom.js";
import { t, formatDate } from "./i18n.js";

const credBadge = (level) => {
  const l = ["high", "medium", "low"].includes(level) ? level : "unrated";
  const text = t(`source.cred.${l}`);
  return h("span", { class: `badge badge--${l}`, "aria-label": t("source.cred.aria", { rating: text }) },
    h("span", { class: "badge__dots", "aria-hidden": "true" }, h("i"), h("i"), h("i")), h("span", { text }));
};

export function sourcesList(sources) {
  if (!sources.length) return h("p", { class: "muted", text: t("result.sources.none") });
  return h("ul", { class: "rows" }, sources.map((s) => {
    const href = safeHref(s.url);
    const name = href
      ? h("a", { class: "src__domain", href, target: "_blank", rel: "noopener noreferrer", "aria-label": t("source.open.aria", { domain: s.domain }), text: s.domain })
      : h("span", { class: "src__domain", text: s.domain });
    return h("li", { class: "src" },
      h("div", { class: "src__main" }, name, h("p", { class: "src__title", text: s.title || "" })),
      h("div", { class: "src__meta" }, credBadge(s.credibility),
        h("span", { class: `stance stance--${s.stance}`, text: t(`source.stance.${s.stance}`) })));
  }));
}

export function factChecksList(items) {
  return h("ul", { class: "rows" }, items.map((f) => {
    const href = safeHref(f.url);
    const pub = href ? h("a", { href, target: "_blank", rel: "noopener noreferrer", text: f.publisher }) : h("span", { text: f.publisher });
    return h("li", { class: "src" },
      h("div", { class: "src__main" }, pub),
      h("div", { class: "src__meta" },
        h("strong", { text: f.rating }), f.date ? h("span", { class: "muted", text: formatDate(f.date) }) : null));
  }));
}

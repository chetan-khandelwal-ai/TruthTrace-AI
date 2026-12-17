import { h } from "./dom.js";
import { t, labelText } from "./i18n.js";

const NS = "http://www.w3.org/2000/svg";
const BANDS = [
  { cls: "v-false", key: "false", range: "band.false.range" },
  { cls: "v-mfalse", key: "mostFalse", range: "band.mostFalse.range" },
  { cls: "v-unverified", key: "unverified", range: "band.unverified.range" },
  { cls: "v-mtrue", key: "mostTrue", range: "band.mostTrue.range" },
  { cls: "v-true", key: "true", range: "band.true.range" },
];
export const bandIndex = (s) => (s <= 20 ? 0 : s <= 40 ? 1 : s <= 60 ? 2 : s <= 80 ? 3 : 4);

const svg = (tag, attrs = {}) => {
  const el = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  return el;
};

/** Evidence scale. `ariaText` is the full sentence (label, score, confidence, sources). */
export function createScale({ score, range, ariaText, compact = false }) {
  const root = svg("svg", {
    class: "scale__svg", viewBox: "0 0 300 40", role: "img", "aria-label": ariaText, focusable: "false",
  });
  BANDS.forEach((b, i) => {
    root.append(svg("rect", { class: `scale__seg ${b.cls}`, x: i * 60 + 1, y: 2, width: 58, height: 16, rx: 2 }));
  });
  if (range) {
    const [lo, hi] = range;
    root.append(svg("path", { class: "scale__range", d: `M${lo * 3} 35v-6m0 3h${(hi - lo) * 3}m0-3v6` }));
  }
  const marker = svg("g", { class: "scale__marker" });
  marker.append(svg("path", { d: "M0 0v20", class: "scale__stem" }));
  marker.append(svg("path", { d: "M-6 29l6-9 6 9z", class: "scale__tip" }));
  marker.style.setProperty("--pos", "150px");
  root.append(marker);
  requestAnimationFrame(() => requestAnimationFrame(() => marker.style.setProperty("--pos", `${score * 3}px`)));

  const wrap = h("div", { class: `scale${compact ? " scale--compact" : ""}` }, root);
  if (!compact) {
    wrap.append(h("ol", { class: "scale__labels", "aria-hidden": "true" }, BANDS.map((b) =>
      h("li", {}, h("span", { class: "scale__name", text: t(`label.${b.key}`) }), h("span", { class: "scale__nums", text: t(b.range) })))));
  }
  return wrap;
}

export function scaleSentence(label, summary) {
  return t("scale.aria", { label: labelText(label), summary });
}

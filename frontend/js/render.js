import { h } from "./dom.js";
import { t, plural, labelText, labelKey, formatDate, getLang } from "./i18n.js";
import { createScale, bandIndex } from "./scale.js";
import { sourcesList, factChecksList } from "./sources.js";
import { FEEDBACK_EMAIL } from "./config.js";

const BAND_VAR = ["false", "mfalse", "unverified", "mtrue", "true"];
const RANGE_PAD = { high: 5, medium: 12, low: 20 };
const clip = (n) => Math.max(0, Math.min(100, n));

export function summaryText(score, confidence, count) {
  return plural("result.summary", count, { score, confidence: t(`confidence.${confidence}`) });
}

/** Mark text whose language differs from the UI language. */
const langAttr = (resultLang) => (resultLang && resultLang !== getLang() ? resultLang : null);

function verdictBlock({ label, score, confidence, range, count, headingId }) {
  const summary = summaryText(score, confidence, count);
  const word = labelText(label);
  const heading = h("h2", { class: "verdict__word", id: headingId, tabindex: "-1" },
    h("span", { class: `swatch swatch--${BAND_VAR[bandIndex(score)]}`, "aria-hidden": "true" }), word);
  return {
    word, summary, heading,
    node: h("div", { class: "verdict" }, heading,
      createScale({ score, range, ariaText: t("scale.aria", { label: word, summary }) }),
      h("p", { class: "verdict__sum", text: summary }),
      h("p", { class: "muted small", text: t("result.disclaimer") })),
  };
}

function claimDetail(c, resultLang) {
  const parts = [];
  if (c.flags && c.flags.length) {
    parts.push(h("div", { class: "flags" }, c.flags.map((f) => h("p", { class: "flag", text: t(`flag.${f}`) }))));
  }
  const first = c.factChecks && c.factChecks[0];
  if (first) {
    parts.push(h("p", { class: "lead", text: t("result.factcheckLead", { publisher: first.publisher, date: first.date ? formatDate(first.date) : "", rating: first.rating }) }));
  }
  parts.push(h("section", { class: "block" }, h("h3", { text: t("result.reasoning.title") }),
    h("p", { class: "reasoning", lang: langAttr(resultLang), text: c.reasoning })));
  if (c.factChecks && c.factChecks.length) {
    parts.push(h("section", { class: "block" }, h("h3", { text: t("result.factchecks.title") }), factChecksList(c.factChecks)));
  }
  parts.push(h("section", { class: "block" }, h("h3", { text: t("result.sources.title") }), sourcesList(c.sources || [])));
  if (c.evidence === "gemini" && c.searchSuggestionsHtml) {
    parts.push(h("section", { class: "block" }, h("h3", { text: t("suggestions.title") }),
      h("iframe", { class: "suggest", title: t("suggestions.frame.title"), sandbox: "allow-popups allow-popups-to-escape-sandbox", srcdoc: c.searchSuggestionsHtml, loading: "lazy" })));
  }
  return parts;
}

const BAND_KEYS = ["false", "mostFalse", "unverified", "mostTrue", "true"];
const RULE_KEYS = ["label", "independent", "fewSources", "factcheck", "noSources", "range", "credibility"];

/** Collapsed "How we scored this" disclosure: bands and the scoring rules. */
function howSection() {
  return h("details", { class: "how" },
    h("summary", { text: t("how.title") }),
    h("p", { text: t("how.intro") }),
    h("h3", { text: t("how.bands.title") }),
    h("ul", {}, BAND_KEYS.map((k) => h("li", { text: `${t(`label.${k}`)}: ${t(`band.${k}.range`)}` }))),
    h("ul", {}, RULE_KEYS.map((k) => h("li", { text: t(`how.rule.${k}`) }))));
}

function claimRange(c) { return c.range || [clip(c.score - RANGE_PAD[c.confidence]), clip(c.score + RANGE_PAD[c.confidence])]; }

/**
 * Builds the result view. opts: {note, onShare, onAgain, onCheckAnother, again:'another'|'again'}
 * Returns {node, heading, announce}.
 */
export function renderResult(result, opts = {}) {
  const claims = result.claims || [];
  const multi = claims.length > 1;
  const lang = result.lang;
  const totalSources = claims.reduce((n, c) => n + (c.sources || []).length, 0);
  const capping = claims.find((c) => c.score === result.overall.score) || claims[0];
  const v = verdictBlock({
    label: result.overall.label, score: result.overall.score, confidence: result.overall.confidence,
    range: claimRange(capping), count: multi ? totalSources : (claims[0].sources || []).length, headingId: "verdict-heading",
  });

  const head = [];
  if (opts.note) head.push(h("p", { class: "note", text: opts.note }));
  head.push(h("blockquote", { class: "claim", lang: langAttr(lang), text: multi ? (result.sourceUrl || claims.map((c) => c.claim).join(" ")).slice(0, 220) : claims[0].claim }));
  head.push(v.node, howSection());
  if (result.source === "image") head.push(h("p", { class: "note", text: t("result.imageNote") }));
  if (opts.stale) head.push(h("p", { class: "note", text: t("shared.stale") }));

  const actions = h("div", { class: "row actions" });
  actions.append(h("button", { type: "button", class: "btn btn--primary", onclick: opts.onShare, text: t("action.share") }));
  if (opts.onAgain) actions.append(h("button", { type: "button", class: "btn", onclick: opts.onAgain, text: opts.againLabel }));
  if (opts.onCheckAnother) actions.append(h("button", { type: "button", class: "btn", onclick: opts.onCheckAnother, text: t("action.checkAnother") }));
  if (opts.extraAction) actions.append(opts.extraAction);
  const mail = `mailto:${FEEDBACK_EMAIL}?subject=${encodeURIComponent("TruthTrace " + (result.checkId || ""))}`;
  actions.append(h("a", { class: "btn btn--quiet", href: mail, text: t("action.feedback") }));

  const left = h("div", { class: "result__lead" }, head, actions);
  let right;
  if (multi) {
    right = h("div", { class: "result__evidence" },
      h("h3", { class: "h-small", text: t("breakdown.title") }),
      h("p", { class: "muted", text: t("breakdown.note") }),
      claims.map((c, i) => {
        const sum = summaryText(c.score, c.confidence, (c.sources || []).length);
        return h("details", { class: "claimrow", name: "claims" },
          h("summary", { "aria-label": t("breakdown.expand.aria", { n: i + 1 }) },
            h("span", { class: "claimrow__n", text: t("breakdown.claimN", { n: i + 1 }) }),
            h("span", { class: "claimrow__text", lang: langAttr(lang), text: c.claim }),
            h("span", { class: "claimrow__label" }, h("span", { class: `swatch swatch--${BAND_VAR[bandIndex(c.score)]}`, "aria-hidden": "true" }), labelText(c.label)),
            createScale({ score: c.score, range: claimRange(c), compact: true, ariaText: t("scale.aria", { label: labelText(c.label), summary: sum }) })),
          h("div", { class: "claimrow__body" }, claimDetail(c, lang)));
      }));
  } else {
    right = h("div", { class: "result__evidence" }, claimDetail(claims[0], lang));
  }

  const node = h("article", { class: "result", "aria-labelledby": "verdict-heading" }, left, right);
  return { node, heading: v.heading, announce: t("a11y.verdict", { label: v.word, summary: v.summary }) };
}

export { labelKey };

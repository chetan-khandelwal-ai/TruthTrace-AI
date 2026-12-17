const LANGS = ["en", "hi"];
const KEY = "tt_lang";
let lang = "en";
let dict = {};
const listeners = [];

export function initialLang() {
  let saved = null;
  try { saved = localStorage.getItem(KEY); } catch {}
  if (LANGS.includes(saved)) return saved;
  return (navigator.language || "en").toLowerCase().startsWith("hi") ? "hi" : "en";
}

export async function setLang(next, { persist = true } = {}) {
  const res = await fetch(`i18n/${next}.json`);
  if (!res.ok) throw new Error(`i18n ${next} failed`);
  dict = await res.json();
  lang = next;
  document.documentElement.lang = next;
  if (persist) { try { localStorage.setItem(KEY, next); } catch {} }
  applyStatic();
  listeners.forEach((fn) => fn(next));
}

export const getLang = () => lang;
export const onLangChange = (fn) => listeners.push(fn);

export function t(key, vars = {}) {
  let s = dict[key];
  if (typeof s !== "string") { console.warn("missing i18n key", key); return key; }
  return s.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? String(vars[k]) : m));
}

export function plural(base, count, vars = {}) {
  const form = count === 0 ? "zero" : count === 1 ? "one" : "other";
  return t(`${base}.${form}`, { count, ...vars });
}

export function formatDate(value, withYear = true) {
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return String(value);
  const opts = { day: "numeric", month: "short", ...(withYear ? { year: "numeric" } : {}) };
  return new Intl.DateTimeFormat(lang, opts).format(d);
}

export function applyStatic(root = document) {
  root.querySelectorAll("[data-i18n]").forEach((el) => {
    const text = t(el.dataset.i18n);
    if (!text.includes("[[")) { el.textContent = text; return; }
    // "[[word]]" marks a highlighted phrase; built as nodes, never as HTML
    el.replaceChildren(...text.split(/\[\[|\]\]/).map((part, i) => {
      if (i % 2 === 0) return document.createTextNode(part);
      const m = document.createElement("span"); m.className = "hl"; m.textContent = part; return m;
    }));
  });
  root.querySelectorAll("[data-i18n-attr]").forEach((el) => {
    el.dataset.i18nAttr.split(";").forEach((pair) => {
      const [attr, key] = pair.split(":");
      el.setAttribute(attr, t(key));
    });
  });
  document.title = t("meta.title");
  const meta = document.querySelector('meta[name="description"]');
  if (meta) meta.content = t("meta.description");
}

const LABEL_KEYS = { "False": "false", "Mostly false": "mostFalse", "Unverified": "unverified", "Mostly true": "mostTrue", "True": "true" };
export const labelKey = (label) => LABEL_KEYS[label] || "unverified";
export const labelText = (label) => t(`label.${labelKey(label)}`);

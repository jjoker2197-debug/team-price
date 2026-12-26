// Words of the app. The English sentence is the key; i18n/<language>.json holds the same sentence in that language. A missing one shows in English.

/** {code: [own name, English name]}: the languages there is a file for (i18n/languages.json). */
export let LANGS = { en: ["English", "English"] };
export const loadLangs = () => fetch("i18n/languages.json").then((r) => r.json()).then((x) => { LANGS = x; }).catch(() => {});
const RTL = new Set("ar fa ur he ps sd ug ckb dv yi ks".split(" "));
let words = {}, now = "en";
export const lang = () => now;

export async function useLang(code) {
  now = LANGS[code] ? code : "en";
  words = now === "en" ? {} : await fetch(`i18n/${now}.json`).then((r) => (r.ok ? r.json() : {})).catch(() => ({}));
  document.documentElement.lang = now; document.documentElement.dir = RTL.has(now) ? "rtl" : "ltr";
}
/** t("{n} of {goal} people", {n: 3, goal: 20}) */
export const t = (text, v) => (words[text] || text).replace(/\{(\w+)\}/g, (all, k) => (v && v[k] != null ? v[k] : all));
/** One or many: tn(n, "1 person", "{n} people") */
export const tn = (n, one, many, v) => t(n === 1 ? one : many, { n: num(n), ...v });
export const num = (n) => new Intl.NumberFormat(loc(), { maximumFractionDigits: 1 }).format(n);
/** Name of a thing from the list in the person's language. */
export const nameOf = (x) => x?.names?.[now] || x?.title || "";

/** Language for numbers and dates; always with the digits 0 to 9, so that prices are read the same way everywhere. */
export const loc = () => (now === "en" ? "en-GB" : now + "-u-nu-latn");
/** "2026-10" -> "October 2026" */
export const month = (m) => new Intl.DateTimeFormat(loc(), { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(m + "-15T00:00Z"));
export const day = (sec) => new Intl.DateTimeFormat(loc(), { weekday: "short", day: "numeric", month: "short", ...(new Date(sec * 1000).getFullYear() !== new Date().getFullYear() && { year: "numeric" }) }).format(sec * 1000);
export const clock = (sec) => new Intl.DateTimeFormat(loc(), { hour: "numeric", minute: "2-digit" }).format(sec * 1000);
export const dayClock = (sec) => `${day(sec)}, ${clock(sec)}`;
/** Time left in words: the two biggest parts, never rounded up. */
export function left(sec) {
  if (sec <= 0) return t("ending now");
  const d = Math.floor(sec / 86400), h = Math.floor(sec % 86400 / 3600), m = Math.floor(sec % 3600 / 60);
  if (d) return h ? t("{d} d {h} h", { d, h }) : t("{d} d", { d });
  if (h) return m ? t("{h} h {m} min", { h, m }) : t("{h} h", { h });
  return m ? t("{m} min", { m }) : t("{s} sec", { s: Math.floor(sec) });
}
export const ago = (sec) => {
  if (sec < 60) return t("just now");
  if (sec < 3600) return t("{m} min ago", { m: Math.floor(sec / 60) });
  if (sec < 86400) return t("{h} h ago", { h: Math.floor(sec / 3600) });
  return t("{d} d ago", { d: Math.floor(sec / 86400) });
};

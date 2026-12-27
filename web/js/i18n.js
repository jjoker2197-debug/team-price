// Words of the app. The English sentence is the key; i18n/<language>.json holds the same sentence in that language. A missing one shows in English.
import { readLike } from "./money.js";

/** {code: [own name, English name]}: the languages there is a file for (i18n/languages.json). */
export let LANGS = { en: ["English", "English"] };
export const loadLangs = () => fetch("i18n/languages.json").then((r) => r.json()).then((x) => { LANGS = x; }).catch(() => {});
const RTL = new Set("ar fa ur he ps sd ug ckb dv yi ks".split(" "));
let words = {}, now = "en";
export const lang = () => now;

export async function useLang(code) {
  now = LANGS[code] ? code : "en";
  words = now === "en" ? {} : await fetch(`i18n/${now}.json`).then((r) => (r.ok ? r.json() : {})).catch(() => ({}));
  units = OWN_UNITS.has(now) ? Object.fromEntries(Object.entries(UNITS).map(([u, unit]) => [u, new Intl.NumberFormat(loc(), { style: "unit", unit }).formatToParts(5).find((p) => p.type === "unit")?.value || u])) : null;
  readLike(loc());
  document.documentElement.lang = now; document.documentElement.dir = RTL.has(now) ? "rtl" : "ltr";
}
/** t("{n} of {goal} people", {n: 3, goal: 20}) */
export const t = (text, v) => measures((words[text] || text).replace(/\{(\w+)\}/g, (all, k) => (v && v[k] != null ? v[k] : all)));
/** "25 kg" is written "25 кг" or "25 كغم" where people have their own letters for it. */
const OWN_UNITS = new Set("ru uk ar fa he el am th kk".split(" ")), UNITS = { km: "kilometer", kg: "kilogram", m: "meter", g: "gram", l: "liter", ml: "milliliter", MB: "megabyte" };
let units = null;
export const measures = (s) => ltr(units ? s.replace(/(\d) (km|kg|ml|MB|[mgl])(?![\p{L}\d])/gu, (all, d, u) => `${d}\u00a0${units[u]}`) : s);
/** "5 km" keeps its order inside a page that runs from right to left. */
const ltr = (s) => (RTL.has(now) && /\d/.test(s) && !/[\u0590-\u08ff]/.test(s) ? `\u2066${s}\u2069` : s);
/** One or many: tn(n, "1 person", "{n} people") */
export const tn = (n, one, many, v) => t(n === 1 ? one : many, { n: num(n), ...v });
export const num = (n) => new Intl.NumberFormat(loc(), { maximumFractionDigits: 1 }).format(n);
/** Name of a thing from the list in the person's language. */
export const nameOf = (x) => { const n = words[x?.title] || x?.names?.[now] || x?.title || ""; return n.charAt(0).toLocaleUpperCase(now) + n.slice(1); };
/** The sentence or name in the person's language, or "" where there is none. */
export const own = (text) => words[text] || "";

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
export const THEME_NAMES = () => ({ grocery: t("Groceries"), food: t("Food"), home: t("Home help"), appliance: t("Machines and AC"), electronics: t("Phones and TV"), build: t("Building"), furniture: t("Furniture"), utility: t("Internet and power"), fuel: t("Gas and fuel"),
  education: t("School"), fashion: t("Clothes"), beauty: t("Beauty"), health: t("Health"), car: t("Car"), bike: t("Bike"), travel: t("Travel"), hotel: t("Hotels"), event: t("Events"), fun: t("Fun"), pets: t("Pets"), farm: t("Farm"), office: t("Office"), courier: t("Moving"),
  jewellery: t("Jewellery"), rent: t("Renting") });
/** The heading a thing stands under. The fine headings are only in English; other languages get the big group. */
export const groupOf = (x) => (now === "en" && x.group) || THEME_NAMES()[x.theme] || "";

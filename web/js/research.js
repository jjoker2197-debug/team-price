// Looks up prices and facts for one thing and one place, with the phone's own internet. Every number says where it comes from.
import { config, store } from "./api.js";
import { lang, own } from "./i18n.js";
import { EXAMPLES, names, ready as listReady, rate, rates, thing, understand, usual } from "./needs.js";
import { exponent } from "./money.js";
import { inApp } from "./speech.js";
import { countries, km } from "./world.js";

const json = async (url, wait = 12) => { const r = await fetch(url, { signal: AbortSignal.timeout(wait * 1000) }); if (!r.ok) throw new Error(r.status); return r.json(); };
const kept = new Map(), once = (key, make) => { if (!kept.has(key)) kept.set(key, make().catch((e) => { kept.delete(key); throw e; })); return kept.get(key); };

/** The list of things and today's exchange rates (once a day; without internet the rates inside the app are used). */
let preparing = null, named = "en";
export const ready = () => start().then(async () => {
  const l = lang();
  if (l === named) return;
  named = l;
  const have = await fetch(`i18n/things/${l}.json`).then((r) => (r.ok ? r.json() : {})).catch(() => ({}));
  names(l, (x) => [x.known && own(x.title), have[x.code]], EXAMPLES.map(([sentence, code]) => [own(sentence), code]));
});
const start = () => (preparing ??= listReady().then(async () => {
  let fx = store.get("fx");
  if (!fx || Date.now() - fx.at > 864e5) try { const r = await json("https://open.er-api.com/v6/latest/INR", 6); if (r.rates?.USD) store.set("fx", fx = { at: Date.now(), rates: r.rates }); } catch { /* the kept ones */ }
  if (fx) rates(fx.rates);
}).catch((e) => { preparing = null; throw e; }));

const PER = { kg: ["kg", 1], g: ["kg", .001], litre: ["litre", 1], ml: ["litre", .001], piece: ["piece", 1], dozen: ["piece", 12] };
/** Prices really collected in markets of this country by the World Food Programme, the nearest and newest first. */
export async function markets(code, place) {
  const x = thing(code), base = (inApp() ? config.site : "") + "prices/";
  if (!x || !["grocery", "food", "farm", "fuel"].includes(x.theme) || !PER[x.unit]) return [];
  const has = await once("list", () => json(base + "countries.json"));
  if (!has.includes(place.cc)) return [];
  const all = await once(place.cc, async () => {
    const d = await json(`${base}${place.cc}.json`, 25);
    // "Lentils (masur)" is the masur lentil: the word in brackets says it best
    d.goods = d.goods.map(([name, ...rest]) => { const m = name.match(/^(.*?)\s*\((.*)\)$/), tries = m ? [`${m[2]} ${m[1]}`, m[1]] : [name]; let hit; for (const s of tries) if ((hit = understand(s.replace(/[,()]/g, " "), "USD", 0, 0, 2)[0]?.code)) break; return [name, hit, ...rest]; });
    return d;
  });
  if (all.cur !== place.currency) return [];
  const [mine, per] = PER[x.unit], out = [];
  for (const [name, hit, unit, amount, prices] of all.goods) {
    if (!hit || (hit !== code && thing(hit)?.item !== x.item) || PER[unit]?.[0] !== mine) continue;
    for (const [m, price, month] of prices) { const [market, state, lat, lon] = all.markets[m]; out.push({ name, market, state, month, km: Math.round(km(place.lat, place.lon, lat, lon)), one: price / (amount * PER[unit][1]) * per }); }
  }
  const year = new Date(Date.now() - 2 * 365 * 864e5).toISOString().slice(0, 7);  // older than two years says nothing about today
  return out.filter((r) => r.month >= year).sort((a, b) => a.km - b.km).slice(0, 5).map((r) => ({ ...r, minor: Math.round(r.one * 10 ** exponent(place.currency)) }));
}
/** Prices that shoppers photographed or typed in shops (Open Prices), the newest first: from this country, else from another one with the same money. */
export async function shoppers(code, place) {
  const x = thing(code);
  if (!x || !["grocery", "food"].includes(x.theme) || !["kg", "piece"].includes(x.unit)) return [];
  const slug = x.title.toLowerCase().replace(/\s*\(.*\)/, "").trim().replace(/[^a-z]+/g, "-"), out = [];
  const tags = [...new Set([slug.endsWith("s") ? slug : /(o|sh|ch)$/.test(slug) ? slug + "es" : slug.replace(/y$/, "ie") + "s", slug])];
  for (const where of [{ location__osm_address_country_code: place.cc }, {}]) for (const tag of tags) {
    const r = await json(`https://prices.openfoodfacts.org/api/v1/prices?${new URLSearchParams({ category_tag: "en:" + tag, currency: place.currency, order_by: "-date", size: 20, ...where })}`);
    for (const i of r.items || []) if (i.price && (i.price_per === "KILOGRAM") === (x.unit === "kg")) out.push({ minor: Math.round(i.price * 10 ** exponent(place.currency)), shop: i.location?.osm_name || "", city: i.location?.osm_address_city || "", cc: i.location?.osm_address_country_code || "", date: i.date });
    if (out.length) return out.slice(0, 5);
  }
  return out;
}
/** The same thing in other countries: our estimate there, changed into the person's money. */
export async function abroad(code, unit, size, place) {
  const near = (await countries()).filter((c) => c.cc !== place.cc && rate(c.currency)).map((c) => ({ ...c, d: km(place.lat, place.lon, c.lat, c.lon) })).sort((a, b) => a.d - b.d).filter((c) => c.n > 2000).slice(0, 2).map((c) => c.cc);
  const out = [], mine = rate(place.currency);
  for (const cc of [place.cc, ...new Set([...near, "IN", "US", "GB", "CN", "AE", "BR", "NG"])]) {
    const c = (await countries()).find((k) => k.cc === cc), u = c && (cc !== place.cc || out.length === 0) && usual(code, unit, size, cc, c.currency);
    if (!u || out.some((o) => o.cc === cc)) continue;
    const mid = (u.low + u.high) / 2 / 10 ** exponent(c.currency) / rate(c.currency) * mine;
    out.push({ cc, name: c.name, minor: Math.round(mid * 10 ** exponent(place.currency)) });
    if (out.length === 7) break;
  }
  return out.length > 1 ? out : [];
}
const seen = new Map();
/** The photo of a thing for a picture on the screen: at once when it is known, else it is fetched and draw() is called. */
export function wiki(x, draw) {
  if (x?.kind !== "goods" || !x.title || !(x.code || x.item)) return null;
  const key = lang() + x.title;
  if (!seen.has(key)) { seen.set(key, null); if (!navigator.connection?.saveData) facts(x).then((w) => { if (w?.photo) { seen.set(key, w); draw(); } }, () => seen.delete(key)); }
  return seen.get(key);
}
/** A real photo and two sentences from Wikipedia, only when the article is clearly about this thing. */
export async function facts(x) {
  const l = lang(), short = (s) => s.replace(/\s*\(.*\)/, ""), name = own(x.title) || x.names?.[l];
  const [mine, english] = await Promise.all([l !== "en" && name ? article(l, short(name)) : null, article("en", short(x.title))]), said = mine || english;
  return said && { ...said, photo: (!UNFIT.has(x.code) && english?.photo) || "", file: english?.file || "" };
}
// Looked at one by one: diagrams, a radio tower for "microwave", old costumes for "clothes". The app's own photo of the group is shown instead.
const UNFIT = new Set(["water-heater", "mustard-oil", "water-purifier", "air-cooler", "microwave", "cement", "floor-tiles", "clothes"].map((x) => "T-" + x));
function article(l, name) {
  return once("a" + l + name, async () => {
    const p = Object.values((await json(`https://${l}.wikipedia.org/w/api.php?${new URLSearchParams({ action: "query", format: "json", origin: "*", redirects: 1, titles: name, prop: "pageimages|extracts|info|pageprops", exintro: 1, explaintext: 1, exsentences: 2, piprop: "thumbnail|name", pithumbsize: 960, inprop: "url" })}`)).query?.pages || {})[0];
    if (!p || p.missing != null || p.pageprops?.disambiguation != null || !p.extract) return null;
    const text = p.extract.replace(/\s*\([^()]*(?::\s*[,;)]|\(\s*[,;])[^()]*\)/g, "").replace(/\s+([,.;])/g, "$1");  // empty places of sounds that cannot be shown
    return { title: p.title, text: text.length > 420 ? text.slice(0, 400).replace(/\s\S*$/, "") + " …" : text, url: p.fullurl, photo: p.thumbnail && p.thumbnail.width >= 300 && !/\.(svg|gif)/i.test(p.pageimage) ? p.thumbnail.source : "", file: p.pageimage ? "https://commons.wikimedia.org/wiki/File:" + encodeURIComponent(p.pageimage) : "" };
  });
}

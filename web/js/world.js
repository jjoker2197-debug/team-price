// Every place of the world, found by the phone itself: 5 million cities, towns and villages in small packed pieces (GeoNames),
// typed names from OpenStreetMap, and the nearest place for a position. Our own server is never asked.
import { config } from "./api.js";
import { lang } from "./i18n.js";
import { inApp } from "./speech.js";

const base = () => (inApp() ? config.site : "") + "places/";
const kept = new Map();
const once = (key, make) => { if (!kept.has(key)) kept.set(key, make().catch((e) => { kept.delete(key); throw e; })); return kept.get(key); };
const json = async (url, wait = 12) => { const r = await fetch(url, { signal: AbortSignal.timeout(wait * 1000) }); if (!r.ok) throw new Error(r.status); return r.json(); };

/** [{cc, name, n, lat, lon, currency, langs}] in the order of the alphabet of the person's language. */
export const countries = () => once("world", () => json(base() + "world.json", 30)).then((all) => all.map(([cc, name, n, lat, lon, currency, langs]) => ({ cc, name: countryName(cc, name), n, lat, lon, currency, langs: langs.split(",") })).sort((a, b) => a.name.localeCompare(b.name, lang())));
export const country = async (cc) => (await countries()).find((c) => c.cc === cc);
export function countryName(cc, or = cc) { try { return new Intl.DisplayNames([lang(), "en"], { type: "region" }).of(cc) || or; } catch { return or; } }
/** The map writes "Āgra" where people write "Agra": without the marks of scholars, in the countries where they are not letters. */
const MARKS = new Set("IN PK BD NP LK BT AF IR IQ SA AE OM YE KW QA BH JO SY LB EG SD LY TN DZ MA MM TH LA KH JP".split(" "));
const tidy = (cc, name) => (MARKS.has(cc) ? name.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[‘’ʻʼ`]/g, "'").normalize("NFC") : name);
/** States of a country: [{name, n, lat, lon, parts: [{name, n, at, len}]}] */
export const states = (cc) => once("s" + cc, () => json(`${base()}${cc}.json`, 30)).then((all) => all.map(([name, n, lat, lon, parts]) => ({ name: tidy(cc, name), n, lat, lon, parts: parts.map(([name, n, at, len]) => ({ name: tidy(cc, name), n, at, len })) })));
/** The places of one district, from a few kilobytes of the country's file: [{name, lat, lon, pop, kind}] */
export const placesIn = (cc, part) => once(`${cc}@${part.at}`, async () => {
  const url = `${base()}${cc}.pack`, end = part.at + part.len;
  let r;
  try { r = await fetch(url, { headers: { Range: `bytes=${part.at}-${end - 1}` }, signal: AbortSignal.timeout(30000) }); } catch (e) {
    if (e.name !== "TypeError") throw e;
    r = await fetch(url, { signal: AbortSignal.timeout(60000) });  // old phones may not ask another address for a piece: they load the country once
  }
  if (!r.ok) throw new Error(r.status);
  let b = await r.arrayBuffer();
  if (r.status === 200) b = b.slice(part.at, end);  // everything came, not only the piece
  const text = await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream("gzip"))).text();
  return text.split("\n").map((line) => { const [name, lat, lon, pop, kind] = line.split("\t"); return { name: tidy(cc, name), lat: lat / 100, lon: lon / 100, pop: +pop || 0, kind: kind || "" }; });
});

const plain = (s) => s.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase();
export const has = (name, typed) => { const n = plain(name), q = plain(typed); return n.startsWith(q) || n.includes(" " + q) || n.includes("-" + q); };
const cities = () => once("cities", async () => (await (await fetch(base() + "cities.txt")).text()).split("\n").map((l) => { const [name, state, cc, lat, lon] = l.split("\t"); return { name: tidy(cc, name), state: tidy(cc, state), cc, lat: lat / 100, lon: lon / 100, key: plain(name) }; }));

export async function make(name, around, cc, lat, lon) {
  const c = await country(cc), seen = new Set([name.toLowerCase()]);
  if (!c || !name) return null;
  const label = [...around, c.name].filter((x) => x && !seen.has(x.toLowerCase()) && seen.add(x.toLowerCase())).join(", ");
  return { name: name.slice(0, 60), label, cc, currency: c.currency, lat: Math.round(lat * 100) / 100, lon: Math.round(lon * 100) / 100 };
}
const SETTLED = new Set("city town village hamlet suburb neighbourhood quarter locality isolated_dwelling borough municipality island farm district county state".split(" "));

/** At once: bigger towns that begin with what was typed. */
export async function quick(typed) {
  const q = plain(typed.trim());
  if (q.length < 2) return [];
  return Promise.all((await cities()).filter((c) => c.key.startsWith(q) || c.key.includes(" " + q)).slice(0, 6).map((c) => make(c.name, [c.state], c.cc, c.lat, c.lon)));
}
/** Every place with that name, also villages, also in other alphabets: three free services, one after the other until one knows it. */
export async function search(typed) {
  const q = typed.trim().slice(0, 100), l = lang();
  const osm = async (url) => Promise.all((await json(url)).map((r) => { const a = r.address || {}; return make(r.name || a.suburb || a.village || a.town || a.city || r.display_name.split(",")[0], [a.city || a.town, a.county || a.state_district, a.state], (a.country_code || "").toUpperCase(), +r.lat, +r.lon); }));
  const ways = [
    async () => Promise.all((await json(`https://photon.komoot.io/api/?${new URLSearchParams({ q, limit: 20, osm_tag: "place", ...(["en", "de", "fr"].includes(l) && { lang: l }) })}`)).features.filter((f) => SETTLED.has(f.properties.osm_value)).map(({ properties: p, geometry: g }) => make(p.name || "", [p.city, p.county, p.state], p.countrycode || "", g.coordinates[1], g.coordinates[0]))),
    async () => Promise.all(((await json(`https://geocoding-api.open-meteo.com/v1/search?${new URLSearchParams({ name: q, count: 20, language: l })}`)).results || []).map((r) => make(r.name, [r.admin3, r.admin2, r.admin1], r.country_code || "", r.latitude, r.longitude))),
    () => osm(`https://nominatim.openstreetmap.org/search?${new URLSearchParams({ q, format: "jsonv2", limit: 10, addressdetails: 1, "accept-language": l + ",en" })}`),
  ];
  if (/\d{3}/.test(q)) ways.unshift(ways.pop());  // a postal code
  let asked = 0;
  for (const way of ways) {
    try {
      const got = (await way()).filter(Boolean); asked++;
      if (got.length) return got.filter((p, i) => got.findIndex((x) => x.name === p.name && x.label === p.label) === i);
    } catch { /* the next one is asked */ }
  }
  if (!asked) throw new Error("no answer");
  return [];
}
/** The place at a position. The position is rounded to about one kilometre before anybody is asked. Without any answer: the nearest bigger town. */
export async function placeAt(lat, lon) {
  lat = Math.round(lat * 100) / 100; lon = Math.round(lon * 100) / 100;
  const asks = [
    async () => { const r = await json(`https://nominatim.openstreetmap.org/reverse?${new URLSearchParams({ lat, lon, zoom: 14, format: "jsonv2", addressdetails: 1, "accept-language": lang() + ",en" })}`), a = r.address || {}; return make(a.suburb || a.village || a.town || a.city || r.name || "", [a.city || a.town, a.county || a.state_district, a.state], (a.country_code || "").toUpperCase(), lat, lon); },
    async () => { const p = (await json(`https://photon.komoot.io/reverse?${new URLSearchParams({ lat, lon })}`)).features[0].properties; return make(p.district || p.locality || p.city || p.county || "", [p.city, p.county, p.state], p.countrycode || "", lat, lon); },
    async () => { let best = null, near = Infinity; for (const c of await cities()) { const d = km(lat, lon, c.lat, c.lon); if (d < near) { near = d; best = c; } } return near < 300 ? make(best.name, [best.state], best.cc, lat, lon) : null; },
  ];
  for (const a of asks) try { const p = await a(); if (p) return p; } catch { /* the next one */ }
  return null;
}
export function km(a, b, c, d) {
  const r = Math.PI / 180, h = Math.sin((c - a) * r / 2) ** 2 + Math.cos(a * r) * Math.cos(c * r) * Math.sin((d - b) * r / 2) ** 2;
  return 12742.0176 * Math.asin(Math.min(1, Math.sqrt(h)));
}

// Shops and services around a place: everything the open world map knows, searched by the phone (shops-worker.js), and
// OpenStreetMap as a second look where the first map knows little. Kinds have their codes from the first map.
import { lang } from "./i18n.js";
import { km } from "./world.js";

let kinds_ = null;
/** {code: {code, name, path, group}} of every kind of shop and service there is. */
export const kinds = () => (kinds_ ??= fetch("data/kinds.json").then((r) => r.json()).then((all) => new Map(all.map(([code, name, path, osm]) => [code, { code, name, path, group: path.split("/")[0], osm: osm || "" }]))).catch((e) => { kinds_ = null; throw e; }));
let names = null, namesOf = "";
/** Names of the kinds in the person's language, where there are some. */
export async function kindNames() {
  if (namesOf !== lang()) { namesOf = lang(); names = lang() === "en" ? {} : await fetch(`i18n/kinds/${lang()}.json`).then((r) => (r.ok ? r.json() : {})).catch(() => ({})); }
  return names;
}
export const kindName = (k) => (k ? names?.[k.code] || k.name : "");

let worker = null, turn = 0, tell = () => {};
export const around = { key: "", shops: new Map(), done: 0, left: 0, bytes: 0, busy: false, trouble: false, reach: 0 };
/** Looks around a place. show() is called whenever something new was found. A second call for a wider circle goes on where the first one stopped. */
export function look(place, reach, show, most = 6e6) {
  const key = `${place.lat},${place.lon}`;
  tell = show; // also a search that is running already reports to the screen that asked last
  if (key !== around.key) { Object.assign(around, { key, shops: new Map(), bytes: 0 }); asked.clear(); twins.clear(); }
  else if (!around.trouble && around.reach >= reach && (around.busy || !around.left)) return around.busy ? undefined : show();
  Object.assign(around, { busy: true, trouble: false, reach, done: 0, left: 0 });
  const id = ++turn;
  worker ??= new Worker(new URL("shops-worker.js", import.meta.url));
  worker.onerror = () => { around.busy = false; around.trouble = true; tell(); };
  worker.onmessage = ({ data: m }) => {
    if (m.id !== turn) return;
    for (const [sid, name, kind, path, lat, lon, phone, web, address, sure] of m.shops) add({ id: sid, name, kind, path, lat, lon, phone, web, address, sure, km: km(place.lat, place.lon, lat, lon) });
    Object.assign(around, { done: m.done, left: m.left, bytes: m.bytes, busy: !m.end, trouble: m.failed > 0 && !around.shops.size && !!m.end });
    tell();
  };
  worker.postMessage({ id, lat: place.lat, lon: place.lon, km: reach, most });
}
/** Shops write themselves into the map: "null", "<<not-applicable>>", broken letters and links with two beginnings are taken out. */
const tidy = (s) => String(s || "").replace(/<<[^>]*>{0,2}|\\[nrt]?|\uFFFD/g, " ").replace(/\s+/g, " ").trim();
const tidyAddress = (s) => tidy(s).split(",").map((x) => x.replace(/(^|\s)null(?=\s|$)/gi, " ").replace(/\s+/g, " ").trim()).filter((x, i, all) => /[\p{L}\p{N}]/u.test(x) && x !== all[i - 1]).join(", ");
const tidyWeb = (s) => { const w = tidy(s).replace(/^(https?:\/+)+/i, (m) => (/^http:\/+$/i.test(m) ? "http://" : "https://")), all = !w || /^https?:/.test(w) ? w : "https://" + w; return /^https?:\/\/[^\s/]+\.[^\s]+$/.test(all) ? all : ""; };
/** The map knows some shops twice: the same kind, the same name, and the same street or a few steps away. They become one, with everything known about both. */
const twins = new Map();
function add(s) {
  s.name = tidy(s.name); if (!s.name || !allowed(s.path || s.kind)) return;
  s.phone = String(s.phone || "").replace(/[^\d+]/g, ""); s.web = tidyWeb(s.web); s.address = tidyAddress(s.address);
  const key = `${s.kind}|${s.name.toLowerCase().trim()}`, same = twins.get(key) || [], where = s.address.toLowerCase(), street = where.split(",").length > 2;
  const twin = same.find((o) => o.id === s.id || (street && o.address.toLowerCase() === where) || km(o.lat, o.lon, s.lat, s.lon) < .04);
  if (twin) { twin.phone ||= s.phone; twin.web ||= s.web; twin.address ||= s.address; twin.hours ||= s.hours; twin.sure = Math.max(twin.sure, s.sure); return; }
  same.push(s); twins.set(key, same); around.shops.set(s.id, s);
}
/** Things nobody can buy together here, and places that sell nothing. */
const NOT = /(^|\/)(geographic_entities|adult_store|adult_entertainment\w*|gun_and_ammo_store|gunsmith|tobacco_shop|smoke_and_vape_store|cannabis\w*|\w*cannabis\w*|liquor_store|beer_wine_spirits_store|alcoholic_beverage_venue|bar|casino|betting_center|gambling\w*|fireworks_store|strip_club|escort\w*|pawn_shop|payday\w*|firearm_training|erotic\w*|hookah\w*|place_of_worship|cemeter\w*|monument|military\w*)(\/|$)/;
export const allowed = (path) => !NOT.test(path);

/** Found shops of these kinds within the circle, the nearest first. Without kinds: all. */
export function among(codes, reach, words = "") {
  const want = codes && new Set(codes), q = plain(words).split(" ").filter(Boolean), out = [];
  for (const s of around.shops.values()) {
    if (s.km > reach || (want && !want.has(s.kind) && (s.kind === "shopping_passage" || !s.path.split("/").some((c) => want.has(c))))) continue;
    if (q.length) { const all = plain(`${s.name} ${s.kind.replace(/_/g, " ")} ${s.address}`); if (!q.every((w) => all.includes(w))) continue; }
    out.push(s);
  }
  return out.sort((a, b) => a.km - b.km);
}
const plain = (s) => s.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();

/** A second look in OpenStreetMap for one kind, asked only when the first map knows few. */
const asked = new Set();
export async function second(codes, place, reach) {
  const all = await kinds(), tags = [...new Set(codes.flatMap((c) => (all.get(c)?.osm || "").split(" ")).filter(Boolean))];
  const key = `${tags}|${place.lat},${place.lon}|${reach}`;
  if (!tags.length || asked.has(key)) return 0;
  asked.add(key);
  const by = {};
  for (const x of tags) { const [k, v] = x.split("="); (by[k] ??= []).push(v); }
  const q = `[out:json][timeout:15];(${Object.entries(by).map(([k, v]) => `nwr["name"]["${k}"~"^(${v.join("|")})$"](around:${Math.round(Math.min(reach, 15) * 1000)},${place.lat},${place.lon});`).join("")});out tags center 150;`;
  for (const host of ["https://overpass-api.de", "https://overpass.private.coffee"]) try {
    const r = await fetch(host + "/api/interpreter", { method: "POST", body: new URLSearchParams({ data: q }), signal: AbortSignal.timeout(20000) });
    if (!r.ok) continue;
    const { elements } = await r.json();
    let n = 0;
    if (around.key !== `${place.lat},${place.lon}`) return 0; // somebody looks at another place by now
    for (const e of elements) {
      const g = e.tags, at = e.center || e, name = g["name:" + lang()] || g["name:en"] || g.name, d = km(place.lat, place.lon, at.lat, at.lon);
      if ([...around.shops.values()].some((s) => s.km < d + .15 && s.km > d - .15 && plain(s.name).slice(0, 8) === plain(name).slice(0, 8))) continue;
      const code = codes.find((c) => (all.get(c)?.osm || "").split(" ").some((x) => { const [k, v] = x.split("="); return g[k] === v; })) || codes[0];
      add({ id: `osm-${e.type}-${e.id}`, name, kind: code, path: all.get(code)?.path || code, lat: at.lat, lon: at.lon, phone: (g["contact:mobile"] || g.phone || g["contact:phone"] || "").split(";")[0], web: g.website || g["contact:website"] || "",
        address: [[g["addr:housenumber"], g["addr:street"]].filter(Boolean).join(" "), g["addr:city"]].filter(Boolean).join(", "), hours: g.opening_hours || "", sure: 1, km: d }); n++;
    }
    return n;
  } catch { /* the next one */ }
  asked.delete(key);
  return 0;
}

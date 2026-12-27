// Finds every shop and service around a place on the open world map of businesses (Overture Maps, more than 70 million places).
// The map is one very big file cut into small squares; the phone itself reads only the squares it needs, unpacks them here,
// beside the screen, and keeps them for two weeks. No server of ours and no key is involved.
const MAP = (release) => `https://tiles.overturemaps.org/${release}/places.pmtiles`, KNOWN = "2026-12-16.0", KEEP = "teamprice-shops-1", ZOOM = 14, DAY = 86400000;
const unzip = async (b) => new Uint8Array(await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer());

class Bytes {  // protocol buffers, only what map squares use
  constructor(b, p = 0, e = b.length) { this.b = b; this.p = p; this.e = e; }
  num() { let r = 0, m = 1, c; do { c = this.b[this.p++]; r += (c & 127) * m; m *= 128; } while (c > 127); return r; }
  part() { const n = this.num(), s = new Bytes(this.b, this.p, this.p + n); this.p += n; return s; }
  skip(w) { if (w === 0) this.num(); else if (w === 1) this.p += 8; else if (w === 2) { const n = this.num(); this.p += n; } else if (w === 5) this.p += 4; }
}
const words = new TextDecoder(), text = (x) => words.decode(x.b.subarray(x.p, x.e));

let map = null;
async function release() {  // the map is renewed every month and old ones go away
  const box = await caches.open(KEEP).catch(() => null), had = await box?.match("https://kept/release");
  const kept = had && await had.json();
  if (kept && Date.now() - kept.at < DAY) return kept.name;
  try {
    const name = (await (await fetch("https://stac.overturemaps.org/catalog.json", { signal: AbortSignal.timeout(8000) })).json()).latest;
    if (/^[\d.-]+$/.test(name)) { await box?.put("https://kept/release", Response.json({ name, at: Date.now() })); return name; }
  } catch { /* the last one known */ }
  return kept?.name || KNOWN;
}
const piece = async (from, n, url = map.url) => { const r = await fetch(url, { headers: { Range: `bytes=${from}-${from + n - 1}` }, signal: AbortSignal.timeout(40000) }); if (r.status !== 206) throw new Error("map " + r.status); return new Uint8Array(await r.arrayBuffer()); };
function list(b) {
  const p = new Bytes(b), n = p.num(), e = Array.from({ length: n }, () => ({}));
  let id = 0;
  for (const x of e) x.id = id += p.num();
  for (const x of e) x.run = p.num();
  for (const x of e) x.len = p.num();
  e.forEach((x, i) => { const v = p.num(); x.at = v === 0 && i ? e[i - 1].at + e[i - 1].len : v - 1; });
  return e;
}
// Three squares are read at the same time, so all wait for one opening; the map is only set when it is complete.
let opening = null;
const open = () => (opening ??= (async () => {
  const url = MAP(await release()), h = await piece(0, 16384, url), d = new DataView(h.buffer), at = (o) => Number(d.getBigUint64(o, true));
  map = { url, lists: new Map(), root: list(await unzip(h.subarray(at(8), at(8) + at(16)))), leaf: at(40), data: at(56) };
})().catch((e) => { opening = null; throw e; }));
function number(x, y) {  // place of a square in the file: along a Hilbert curve
  let at = (4 ** ZOOM - 1) / 3;
  for (let s = 2 ** (ZOOM - 1); s >= 1; s /= 2) {
    const rx = x & s ? 1 : 0, ry = y & s ? 1 : 0;
    at += s * s * ((3 * rx) ^ ry);
    if (!ry) { if (rx) { x = s - 1 - x; y = s - 1 - y; } [x, y] = [y, x]; }
  }
  return at;
}
async function where(id) {
  let e = map.root;
  for (let deep = 0; deep < 4; deep++) {
    let lo = 0, hi = e.length - 1;
    while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (e[mid].id <= id) lo = mid; else hi = mid - 1; }
    const x = e[lo];
    if (!x || x.id > id) return null;
    if (x.run) return id - x.id < x.run ? x : null;
    if (!map.lists.has(x.at)) map.lists.set(x.at, piece(map.leaf + x.at, x.len).then(unzip).then(list).catch((err) => { map?.lists.delete(x.at); throw err; }));
    e = await map.lists.get(x.at);
  }
  return null;
}
/** Some addresses in the map hold line breaks, even written out as \\n. */
const oneLine = (parts) => parts.filter(Boolean).join(", ").replace(/(\s|\\[nrt])+/g, " ").replace(/\s*,[\s,]*/g, ", ").trim().slice(0, 110);
const first = (s) => { try { return JSON.parse(s)[0] || ""; } catch { return ""; } };
function read(b, x, y) {
  const all = new Bytes(b), out = [];
  while (all.p < all.e) {
    const t = all.num();
    if (t >> 3 !== 3) { all.skip(t & 7); continue; }
    const l = all.part(), keys = [], vals = [], shops = [];
    let ext = 4096;
    while (l.p < l.e) {
      const k = l.num();
      if (k >> 3 === 2) shops.push(l.part());
      else if (k >> 3 === 3) keys.push(text(l.part()));
      else if (k >> 3 === 4) vals.push(l.part());
      else if (k >> 3 === 5) ext = l.num();
      else l.skip(k & 7);
    }
    const value = (i) => { const v = vals[i], k = v.num() >> 3, r = k === 1 ? text(v.part()) : k === 3 ? new DataView(v.b.buffer, v.b.byteOffset + v.p).getFloat64(0, true) : k === 2 ? new DataView(v.b.buffer, v.b.byteOffset + v.p).getFloat32(0, true) : v.num(); vals[i] = { done: r }; return r; };
    const get = (i) => (vals[i].done !== undefined ? vals[i].done : value(i));
    const want = new Set(["@name", "taxonomy", "basic_category", "phones", "websites", "addresses", "confidence", "id", "operating_status"].map((k) => keys.indexOf(k)));
    for (const f of shops) {
      const p = {};
      let g = null;
      while (f.p < f.e) {
        const k = f.num();
        if (k >> 3 === 2) { const a = f.part(); while (a.p < a.e) { const key = a.num(), v = a.num(); if (want.has(key)) p[keys[key]] = get(v); } }
        else if (k >> 3 === 4) { const a = f.part(); a.num(); const zx = a.num(), zy = a.num(); g = [(zx >>> 1) ^ -(zx & 1), (zy >>> 1) ^ -(zy & 1)]; }
        else f.skip(k & 7);
      }
      if (!g || !p["@name"] || (p.operating_status && p.operating_status !== "open")) continue;
      let kind = p.basic_category || "", path = "";
      try { const t = JSON.parse(p.taxonomy); kind = t.primary || kind; path = (t.hierarchy || []).join("/"); } catch { /* only the simple kind */ }
      let a = {};
      try { a = JSON.parse(p.addresses)[0] || {}; } catch { /* no address */ }
      const n = 2 ** ZOOM, lon = (x + g[0] / ext) / n * 360 - 180, lat = Math.atan(Math.sinh(Math.PI * (1 - 2 * (y + g[1] / ext) / n))) * 180 / Math.PI;
      out.push([p.id, String(p["@name"]).slice(0, 90), kind, path, +lat.toFixed(5), +lon.toFixed(5), first(p.phones), first(p.websites), oneLine([a.freeform, a.locality, a.postcode]), Math.round((p.confidence ?? 0) * 100) / 100]);
    }
  }
  return out;
}
async function square(x, y, sizes) {
  const box = await caches.open(KEEP).catch(() => null), name = `https://kept/${x}/${y}`, had = await box?.match(name);
  if (had) { const k = await had.json(); if (Date.now() - k.at < 14 * DAY) return k.shops; }
  await open();
  const e = await where(number(x, y));
  if (!e) return [];
  sizes.bytes += e.len;
  const shops = read(await unzip(await piece(map.data + e.at, e.len)), x, y);
  await box?.put(name, Response.json({ at: Date.now(), shops })).catch(() => {});
  return shops;
}
const square_of = (lat, lon) => { const n = 2 ** ZOOM, r = lat * Math.PI / 180; return [(lon + 180) / 360 * n, (1 - Math.asinh(Math.tan(r)) / Math.PI) / 2 * n]; };

/** All squares that touch the circle, the nearest first. */
function squares(lat, lon, km) {
  const [cx, cy] = square_of(lat, lon), side = 40075 * Math.cos(lat * Math.PI / 180) / 2 ** ZOOM, r = km / side, out = [], n = 2 ** ZOOM;
  for (let x = Math.floor(cx - r); x <= cx + r; x++) for (let y = Math.floor(cy - r); y <= cy + r; y++) {
    const dx = Math.max(x - cx, 0, cx - x - 1), dy = Math.max(y - cy, 0, cy - y - 1), d = Math.hypot(dx, dy);
    if (d <= r && y >= 0 && y < n) out.push([d, ((x % n) + n) % n, y]);
  }
  return out.sort((a, b) => a[0] - b[0]);
}
let turn = 0;
self.onmessage = async ({ data: { id, lat, lon, km, most } }) => {
  const mine = ++turn, sizes = { bytes: 0 }, all = squares(lat, lon, km);
  let done = 0, failed = 0;
  const box = await caches.open(KEEP).catch(() => null);
  box?.keys().then((k) => { const old = k.filter((q) => !q.url.endsWith("/release")); for (const q of old.slice(0, Math.max(0, old.length - 90))) box.delete(q); }).catch(() => {});
  const next = async () => {
    while (all.length && mine === turn && sizes.bytes < most) {
      const [, x, y] = all.shift();
      let shops = [];
      try { shops = await square(x, y, sizes); } catch (e) { failed++; if (failed > 3 && !done) { all.length = 0; } console.warn("shops", String(e)); }
      done++;
      if (mine === turn) self.postMessage({ id, shops, done, left: all.length, bytes: sizes.bytes, failed });
    }
  };
  await Promise.all([next(), next(), next()]);
  if (mine === turn) self.postMessage({ id, shops: [], done, left: all.length, bytes: sizes.bytes, failed, end: true });
};

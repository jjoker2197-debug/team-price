// Understands what a person needs, on the phone itself: the thing, how much, how many, by when, for how much money, and what it
// usually costs in their country. Same rules and lists as the server (backend/teamprice/needs.py): tools/make_things.py writes
// both into data/needs.json, and tests/test_phone_understands.py compares the answers.
import { exponent } from "./money.js";

let D = null, loading = null;
const L = "\\p{L}\\p{N}_", R = {}, SOLD = {}, set = {};
const phrases = new Map(), byCode = new Map(), own = new Set();

export const ready = () => (loading ??= fetch("data/needs.json").then((r) => r.json()).then(use).catch((e) => { loading = null; throw e; }));
export function use(data) {
  D = data; phrases.clear(); byCode.clear(); own.clear();
  for (const [k, v] of Object.entries(D.rules)) R[k] = new RegExp(v, "u");
  for (const [k, v] of Object.entries(D.sold_by)) SOLD[k] = new RegExp(v, "u");
  for (const k of ["harmless", "brands", "same", "quiet", "weighed"]) set[k] = new Set(D[k]);
  for (const [code, title, kind, theme, unit, sizes, known, group, words, names, shops, item, where] of D.things) {
    const x = { code, title, kind: { g: "goods", s: "service", m: "monthly" }[kind], theme: D.themes[theme], unit, sizes: sizes.split(","), known: !!known, group, words, names, shops, item: item || null, where: where ? where.split(",") : [] };
    byCode.set(code, x);
    for (const p of words) learn(p, x);
  }
  return D;
}
function learn(phrase, x) {
  const all = new Set(wordsOf(phrase).filter((w) => !set.quiet.has(w)));
  for (const w of all) { if (!phrases.has(w)) phrases.set(w, []); phrases.get(w).push([all, x.code, x.known]); }
}
/** What the first screen proposes to say, and what it means: understood in every language. */
export const EXAMPLES = [["My AC needs a service", "T-ac-service"], ["25 kg rice", "T-rice"], ["Clean my water tank", "T-water-tank-cleaning"], ["School books for class 5", "T-school-books"], ["Clean my carpets", "T-carpet-cleaning"],
  ["Faster internet at home", "T-home-internet"], ["4 car tyres", "T-car-tyres"], ["Paint my house", "T-house-painting"]];
/** Names in the person's language: they are shown, found while typing, and understood. of(thing): its names, the best first. examples: [[sentence, code]] that must be understood. */
export function names(lang, of, examples = []) {
  own.clear();
  for (const x of byCode.values()) {
    for (const n of of(x)) if (n) {
      if (x.names[lang] !== n) learn(n, x);
      if (!x.names[lang]) x.names = { ...x.names, [lang]: n };
    }
    if (x.names[lang]) for (const w of wordsOf(x.names[lang])) if (w.length > 2 && !set.quiet.has(w)) own.add(w);
  }
  for (const [sentence, code] of examples) if (sentence && byCode.has(code)) learn(all_(R.filler, all_(R.amount, norm(sentence), " ").replace(/^\s*\d+(?=\s)/, " "), " "), byCode.get(code));
}
/** Many languages change the end of a word: "рис, риса", "தொட்டி, தொட்டியை". The nearest name with the same beginning. */
function sameStart(w) {
  let best = 0, out = [];
  for (const k of own) {
    let n = 0; while (n < k.length && k[n] === w[n]) n++;
    const less = k.length - n, more = w.length - n;
    if (n < 3 || less > 2 || more > 4 || less + more > n) continue;
    const s = n - less - more / 2;
    if (s > best) { best = s; out = [k]; } else if (s === best) out.push(k);
  }
  return out;
}
export const all = () => [...byCode.values()];
export const thing = (code) => byCode.get(code || "");
export const shopKinds = (code, theme) => { const s = thing(code)?.shops; return s?.length ? s : D?.by_theme[theme] || []; };

// ---------------------------------------------------------------- words, as in know/textnorm.py and know/taxonomy.py
const all_ = (re, s, f) => s.replace(new RegExp(re.source, "gu"), f);
const digits = (s) => s.replace(/\p{Nd}/gu, (c) => { if (c >= "0" && c <= "9") return c; let p = c.codePointAt(0), n = 0; while (n < 10 && /\p{Nd}/u.test(String.fromCodePoint(p - n - 1))) n++; return String(n % 10); }).replace(/\u066b/g, ".").replace(/\u066c/g, ",");
const small = (s) => s.toLowerCase().replaceAll("i\u0307", "i");  // the Turkish capital "İ"
const norm = (s) => digits(small(s.normalize("NFKC")));
const clean = (s, most = 60) => s.normalize("NFC").replace(/(?![\u200c\u200d])\p{C}/gu, "").replace(/\s+/g, " ").trim().slice(0, most).trim();
const NOSPACE = /[\u0e00-\u0eff\u1000-\u109f\u1780-\u17ff\u3040-\u30ff\u3400-\u9fff\uf900-\ufaff\u{20000}-\u{2fa1f}]/u;
const normalise = (s) => norm(s).replace(/[^\p{L}\p{M}\p{N}\s]/gu, " ").replace(new RegExp(`(?<![${L}])(\\d)\\s*(?:bhk|rk)(?![${L}])`, "gu"), "$1bhk").replace(new RegExp(`(?<![${L}])(\\d{1,3})\\s*inch(?:es)?(?![${L}])`, "gu"), "$1inch").replace(/\s+/g, " ").trim();
function pieces(tok) {
  const out = [];
  for (const m of tok.matchAll(new RegExp(`(${NOSPACE.source}+)|([^]+?)(?=${NOSPACE.source}|$)`, "gu"))) {
    const run = [...m[0]];
    if (m[2] || run.length === 1) out.push(m[0]); else for (let i = 0; i < run.length - 1; i++) out.push(run[i] + run[i + 1]);
  }
  return out;
}
function wordsOf(s) {
  const out = [];
  for (const w of normalise(s).split(" ").filter(Boolean)) for (let p of NOSPACE.test(w) ? pieces(w) : [w]) {
    if (/^[\x00-\x7f]+$/.test(p) && p.length > 3 && p.endsWith("s") && !p.endsWith("ss")) p = p.endsWith("ies") && p.length > 4 ? p.slice(0, -3) + "y" : p.slice(0, -1);
    out.push(p);
  }
  return out;
}
/** How alike two words are, 0 to 1, like Python's SequenceMatcher. */
function alike(a, b) {
  if (a === b) return 1;
  if (["un", "dis", "de"].some((p) => a === p + b || b === p + a) || (Math.min(a.length, b.length) <= 3 && /^[\x00-\x7f]+$/.test(a))) return 0;
  const same = (al, ah, bl, bh) => {
    let best = 0, x = al, y = bl;
    for (let i = al; i < ah; i++) for (let j = bl; j < bh; j++) { let n = 0; while (i + n < ah && j + n < bh && a[i + n] === b[j + n]) n++; if (n > best) { best = n; x = i; y = j; } }
    return best ? best + same(al, x, bl, y) + same(x + best, ah, y + best, bh) : 0;
  };
  return 2 * same(0, a.length, 0, b.length) / (a.length + b.length);
}
function amount(t) {
  t = t.replace(/[\u00a0 ]/g, "");
  if (t.split(",").length === 2 && !t.includes(".") && [1, 2].includes(t.split(",")[1].length)) t = t.replace(",", ".");
  t = t.replace(/,/g, "");
  return /^\d+(\.\d+)?$|^\d+\.$/.test(t) ? Number(t) : null;
}
const show = (n) => String(+n.toFixed(6));

// ---------------------------------------------------------------- understanding
export const allowed = (...texts) => !texts.some((x) => R.not_here.test(all_(R.fine, normalise(x), " ")));

/** One or more needs in the order they were said. now: seconds; tz: minutes east of London. */
export function understand(text, currency, now = Date.now() / 1000, tz = -new Date().getTimezoneOffset(), exp = exponent(currency)) {
  const written = {};
  for (const w of clean(text, 400).match(/[^\s,.;?!]+/g) || []) written[small(w)] = w;
  let [said, budget] = money(norm(clean(text, 400)), exp);
  const ends = when(said, now, tz);
  said = all_(R.when, said, " ");
  const whole = one(said);
  let found = whole ? [whole] : [];
  const parts = said.split(R.split).filter((p) => wordsOf(all_(R.filler, all_(R.amount, p, " "), " ")).length);
  if (parts.length > 1 && whole) {
    const each = parts.slice(0, 6).map(one);
    // "packers and movers" is one thing: split only when every part is known, and the parts are different things.
    if (each.every((e) => e?.code) && !(whole.code && whole.words_used > Math.max(...each.map((e) => e.words_used)))) found = each;
  }
  const out = [];
  for (const need of found) {
    if (need.code && out.some((o) => o.code === need.code && o.size === need.size)) continue;
    for (const key of ["details", "title", "said"]) if (key !== "title" || !need.code) {
      const again = need[key].split(" ").map((w) => (w.endsWith(",") && written[w.slice(0, -1).toLowerCase()] ? written[w.slice(0, -1).toLowerCase()] + "," : Object.hasOwn(written, w.toLowerCase()) ? written[w.toLowerCase()] : w)).join(" ");
      const f = again.split(" ")[0];
      need[key] = f === f.toLowerCase() && f !== f.toUpperCase() ? again.slice(0, 1).toUpperCase() + again.slice(1) : again;
    }
    out.push({ ...need, budget_minor: found.length === 1 ? budget : null, ends_at: ends });
  }
  return out;
}
function one(part) {
  part = all_(R.a_unit, all_(R.number_of, part, (_, n) => D.numbers[n] + " "), "1 ");
  let size = null, unit = "", qty = 1, rest = part;
  const amounts = [...part.matchAll(new RegExp(R.amount.source, "gu"))], end = (m) => m.index + m[0].length;
  let weighed = amounts.find((a) => set.weighed.has(D.units[a[2]])) || null;
  const times = weighed && R.times.exec(part);
  if (times && (end(times) <= weighed.index || times.index >= end(weighed))) {
    qty = Math.max(1, +times.slice(1).find(Boolean));
    part = part.slice(0, times.index) + " ".repeat(times[0].length) + part.slice(end(times));
    weighed = R.amount.exec(part);
  }
  const m = qty > 1 ? weighed : amounts[0] || null;
  if (m) {
    size = amount(m[1]); unit = m[2].startsWith("sq") ? "sq_ft" : D.units[m[2]];
    rest = part.slice(0, m.index) + " " + part.slice(end(m));
  }
  const strip = (s, chars) => { let a = 0, b = s.length; while (a < b && chars.includes(s[a])) a++; while (b > a && chars.includes(s[b - 1])) b--; return s.slice(a, b); };
  let said = strip(all_(R.filler, rest.replace(/[?!।.,]+(?=\s|$)/g, " "), " ").replace(/\s+/g, " "), " ,-'");
  // A number before the thing is how many ("2 lamps"); after it, it is part of the name ("iPhone 15", "class 5").
  const at0 = (re, s) => { const x = re.exec(s); return x && x.index === 0 ? x : null; };
  const numbered = at0(R.count_word, said), counted = numbered ? D.numbers[numbered[1]] + said.slice(numbered[1].length) : said;
  let c = at0(R.count, counted), count = c ? +c[1] : 0;
  if (qty === 1 && count && (count <= 500 || count % 50 === 0)) said = counted.slice(c[0].length); else { c = null; count = 0; }
  const boxed = !!(c && /^(?:box|can|jar|tin)[a-z]*\s/.test(said) && at0(R.container, said));
  if ((c || m) && !boxed) said = said.replace(R.container, "");
  said = said.replace(/^(?:(?:for|of|with|in|on|at)\s+)+|(?:\s+(?:for|of|with|from|in|by|on|at))+$/g, "");
  let words = wordsOf(boxed ? said.replace(R.container, "") : said).filter((w) => !set.quiet.has(w));
  if (!words.length) return null;
  let [x, used, maybe] = match(words);
  if (!x && R.to_buy.test(rest)) { const b = match(["new", ...words]); if (b[0] && b[1].has("new")) [x, used, maybe] = b; }
  let sizes = x ? x.sizes : [];
  const by = !unit && x && SOLD[x.unit], n = by && by.exec(said);
  if (n && +n[1]) {
    said = strip((said.slice(0, n.index) + " " + said.slice(end(n))).replace(/\s+/g, " "), " ,-") || said;
    words = wordsOf(said).filter((w) => !set.quiet.has(w));
    if (x.sizes[0] === "1" && ["person", "plate"].includes(x.unit) && +n[1] <= 500) qty = +n[1]; else { size = +n[1]; unit = x.unit; }
  }
  if (count && size !== null) qty = Math.min(count, 500);
  else if (count) {
    const p = at0(R.container, counted.slice(c[0].length));
    let each;
    [unit, each, sizes, qty] = howMany(x, count, p ? p[1] || p[2] : "", R.tray.test(said));
    size = +each;
  }
  if (unit === "g" && size >= 1000) { unit = "kg"; size /= 1000; }
  if (unit === "ml" && size >= 1000) { unit = "litre"; size /= 1000; }
  let plain = clean(said, 60);
  plain = plain.slice(0, 1).toUpperCase() + plain.slice(1);
  if (x && size !== null && ["kg", "g", "litre", "ml", "bag"].includes(unit) && (x.unit === "job" || (x.unit === "piece" && !["grocery", "food", "farm"].includes(x.theme)))) { plain = `${plain}, ${show(size)} ${unit}`; unit = ""; size = null; }
  let unitOut = unit || (x ? x.unit : "piece");
  if (x && unitOut !== x.unit && unitOut !== { kg: "g", litre: "ml" }[x.unit]) sizes = [];
  if (x && x.kind === "monthly" && unitOut !== x.unit) { plain = `${plain}, ${show(size)} ${unit}`; unitOut = x.unit; sizes = x.sizes; size = null; }
  const named = new Set(x ? wordsOf(x.title).flatMap((w) => [w, w + "s"]) : []);
  const extra = !!x && (boxed || words.some((w) => !named.has(w) && (!used.has(w) || set.brands.has(w) || !set.same.has(w))) || /\p{Nd}/u.test(plain) || R.brand_names.test(plain.toLowerCase()));
  return { code: x ? x.code : null, title: x ? x.title : plain, names: x ? x.names : {}, details: extra ? plain : "", said: plain, words_used: used.size, asked_size: size !== null,
    kind: x ? x.kind : "goods", theme: x ? x.theme : maybe.length ? maybe[0].theme : "home", unit: unitOut, size: size !== null ? show(size) : x ? x.sizes[0] : "1", sizes, qty, others: maybe.map((o) => ({ code: o.code, title: o.title, names: o.names })) };
}
/** [unit, size of one, sizes to choose, how many]: together exactly the n that was said. "30 eggs" are 30 eggs, not 30 trays. */
export function howMany(x, n, packed = "", tray = false) {
  const unit = x ? x.unit : "piece", sizes = x ? x.sizes : ["1"];
  if (tray && unit === "dozen") return ["piece", "30", [], Math.min(n, 500)];
  if (unit === "dozen") return n % 12 === 0 ? ["dozen", String(n / 12), sizes, 1] : ["piece", String(n), [], 1];
  if (unit === "pack" && !packed && n > 6) return ["piece", String(n), [], 1];
  if (set.weighed.has(unit) && x.kind === "goods") { const o = packed.startsWith("bottle") ? "bottle" : /^(pack|pkt)/.test(packed) ? "pack" : "piece"; return n <= 12 ? [o, "1", [], n] : [o, String(n), [], 1]; }
  if (n > 500) return [set.weighed.has(unit) || unit === "job" || unit === "month" ? "piece" : unit, String(n), sizes, 1];
  if (sizes[0] === "1") return [unit, "1", sizes, n];
  if (sizes.includes(String(n))) return [unit, String(n), sizes, 1];
  return sizes.includes("1") ? [unit, "1", sizes, n] : [unit, String(n), sizes, 1];
}
function match(words) {
  const have = new Set(words), spelled = new Map();
  for (const w of have) if (!phrases.has(w) && w.length >= (own.size ? 4 : 5) && !/^\d+$/.test(w)) {  // one wrong letter in a longer word is forgiven
    const near = [];
    if (w.length >= 5) for (const k of phrases.keys()) if (Math.abs(k.length - w.length) <= 1 && k[0] === w[0]) { const s = alike(w, k); if (s >= .85) near.push([k, s]); }
    const top = Math.max(0, ...near.map((n) => n[1]));
    if (!near.length) for (const k of sameStart(w)) spelled.set(k, w);
    for (const [k, s] of near) if (s >= top - .07) spelled.set(k, w);  // "mashine" may be "machine" or "mahine"
  }
  const known = new Set([...have, ...spelled.keys()]), best = new Map();
  for (const w of known) for (const [phrase, code, mine] of phrases.get(w) || []) {
    if (![...phrase].every((p) => known.has(p))) continue;
    const used = new Set([...phrase].map((p) => spelled.get(p) || p)), left = [...have].filter((v) => !used.has(v) && !set.harmless.has(v) && !/^\p{Nd}/u.test(v));
    const own = [...phrase].filter((p) => !set.brands.has(p)).length, a = Math.max(1, own) - .6 * left.length + (mine ? .7 : 0), b = [...phrase].reduce((s, p) => s + p.length, 0), had = best.get(code);
    if (!had || a > had.a + 1e-9 || (Math.abs(a - had.a) < 1e-9 && b > had.b)) best.set(code, { a, b, used, left, mine, n: phrase.size });
  }
  const order = [...best.keys()].sort((p, q) => { const x = best.get(p), y = best.get(q); return Math.abs(y.a - x.a) > 1e-6 ? y.a - x.a : y.b - x.b || byCode.get(p).title.length - byCode.get(q).title.length || (p < q ? 1 : -1); });
  let maybe = order.map((c) => byCode.get(c));
  for (const c of order) { const x = best.get(c); if (!x.left.length || (x.mine && x.n >= 2 && x.left.length <= 2)) return [byCode.get(c), x.used, different(maybe, byCode.get(c)).slice(0, 4)]; }
  maybe = maybe.filter((x) => (x.known || best.get(x.code).left.length < 2) && [...best.get(x.code).used].every((w) => have.has(w)));
  const wider = new Set();
  for (const w of have) if (w.length > 1) for (const [phrase, c, mine] of phrases.get(w) || []) if (mine && phrase.size <= 3) wider.add(c);
  const more = [...wider].map((c) => byCode.get(c)).filter((x) => !maybe.includes(x)), named = (x) => (wordsOf(x.title).some((w) => have.has(w)) ? 0 : 1);
  return [null, new Set(), different([...maybe, ...more.sort((p, q) => named(p) - named(q) || (p.code < q.code ? -1 : 1))], null).slice(0, 6)];
}
function different(list, but) {
  const out = [], seen = new Set(but ? [norm(but.title), "i:" + but.item] : []);
  for (const x of list) if (!seen.has(norm(x.title)) && (!but || !seen.has("i:" + x.item))) { seen.add(norm(x.title)); out.push(x); }
  return out;
}
/** While typing: things whose name or other word begins like this. */
export function suggest(text, lang, cc, most = 8) {
  const q = norm(clean(text, 60)), hits = [];
  if (q.length < 2 || !D) return [];
  const parts = q.split(" ").map((w) => " " + w);
  for (const x of byCode.values()) {
    let rank = 999;  // the shorter the name and the earlier the word stands in it, the better
    for (const w of [x.names[lang], x.title, ...x.words]) if (w) { const n = " " + norm(w), at = n.startsWith(" " + q) ? (n.length === q.length + 1 || n[q.length + 1] === " " ? 0 : 12) : n.includes(" " + q) ? 40 : parts.every((k) => n.includes(k)) ? 60 : 999; rank = Math.min(rank, at + Math.min(39, n.length) + (w === x.title || w === x.names[lang] ? 0 : 30)); }
    if (rank < 200) hits.push([rank - (x.known ? 24 : 0) - (x.where.includes(cc) ? 6 : 0) + (x.where.length && !x.where.includes(cc) ? 10 : 0), x]);
  }
  const seen = new Set(), one = (x) => norm(x.title).replace(/(?:es|s)$/, "");  // "Tomato" and "Tomatoes" are one
  return hits.sort((a, b) => a[0] - b[0]).map((h) => h[1]).filter((x) => !seen.has(one(x)) && seen.add(one(x))).slice(0, most);
}
function money(said, exp) {
  for (const re of [R.money_sign, R.budget]) {
    const m = re.exec(said);
    if (!m) continue;
    const i = m.findIndex((g, k) => k % 2 === 1 && g), v = amount(m[i].replace(/^[ .,]+|[ .,]+$/g, ""));
    if (v) return [said.slice(0, m.index).trimEnd().replace(R.limit, "") + " " + said.slice(m.index + m[0].length).replace(R.limit_after, ""), Math.trunc(+((m[i + 1] ? v * 1000 : v) * 10 ** exp).toFixed(3))];
  }
  return [said, null];
}
function when(said, now, tz) {
  const m = R.when.exec(said), H = 3600;
  if (!m) return null;
  const word = m[1] || m[2], local = new Date((now + tz * 60) * 1000);
  const evening = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate(), 20) / 1000 - tz * 60;
  now = Math.floor(now);
  if (["today", "tonight", "now", "immediately", "आज"].includes(word)) return now + 4 * H;
  if (["tomorrow", "कल"].includes(word)) return Math.max(now + 6 * H, evening);
  if (word === "day after tomorrow") return evening + 24 * H;
  if (Object.hasOwn(D.days, word) || word === "weekend") { const ahead = ((D.days[word] ?? 5) - (local.getUTCDay() + 6) % 7 + 7) % 7 || 7; return Math.max(now + 6 * H, evening + (ahead - 1) * 24 * H); }
  return now + { "this week": 3, "next week": 6, "this month": 10 }[word] * 24 * H;
}

// ---------------------------------------------------------------- the usual price
export const rates = (fx) => { if (D && fx) Object.assign(D.fx, fx); };
export const rate = (cur) => D?.fx[cur];
export const priced = (cc) => { const l = D?.level[cc]; return !!l && !!D.fx[l[0]]; };
/** The usual price of one in smallest units: {low, high, basis, sources} or null when it is not known. Same sum as Needs.usual on the server. */
export function usual(code, unit, size, cc, currency, exp = exponent(currency)) {
  const x = thing(code), row = x?.item && D.prices[x.item], fx = D?.fx[currency], level = D?.level[cc], home = cc === "IN" && currency === "INR";
  if (!row || (!home && (!fx || !level || level[0] !== currency))) return null;
  let n = Number(size);
  if (unit === "g") { unit = "kg"; n /= 1000; } else if (unit === "ml") { unit = "litre"; n /= 1000; }
  if ((unit === "dozen" && x.unit === "piece") || (unit === "piece" && x.unit === "dozen")) { n = unit === "piece" ? n / 12 : n * 12; unit = x.unit; }
  if (unit !== x.unit) return null;
  const [low, high, scale] = row, f = n * 10 ** exp * (home ? 1 : fx * (level[1] / fx) ** scale), src = home && D.real[x.item];
  return { low: two(low * f), high: two(high * f), basis: src ? "real" : "guide", sources: (src || []).map(([name, url, on]) => ({ name, url, on })) };
}
const even = (v) => { const f = Math.floor(v), d = v - f; return Math.abs(d - .5) < 1e-9 ? f + (f % 2) : Math.round(v); };
function two(v) { const n = even(v); if (n < 100) return Math.max(1, n); const u = 10 ** (String(n).length - 2); return even(n / u) * u; }
/** What somebody wrote or said, understood, with the usual price of each thing in this country. */
export const read = (text, cc, currency) => understand(text, currency, undefined, undefined, exponent(currency)).map((n) => ({ ...n, usual: n.code ? facts(n.code, cc, currency, { unit: n.unit, size: n.size }).usual : null }));
/** Everything the app knows about one thing for one place. With count: that many of it, as the right size and number. */
export function facts(code, cc, currency, { unit, size, count } = {}) {
  const x = thing(code);
  if (!x) return null;
  let sizes = x.sizes, qty = 1;
  unit ||= x.unit; size ||= x.sizes[0];
  if (count) [unit, size, sizes, qty] = howMany(x, count);
  return { code, title: x.title, names: x.names, kind: x.kind, theme: x.theme, group: x.group, unit, size, sizes, qty, usual: usual(code, unit, size, cc, currency) };
}

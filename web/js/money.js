// The same price rules as backend/teamprice/deal.py, for showing a price while somebody is still typing.
// Whole numbers of the smallest coin only. tools/check_money.mjs proves both give the same answers.

const EXP = { BIF: 0, CLP: 0, DJF: 0, GNF: 0, ISK: 0, JPY: 0, KMF: 0, KRW: 0, PYG: 0, RWF: 0, UGX: 0, UYI: 0, VND: 0, VUV: 0, XAF: 0, XOF: 0, XPF: 0,
  BHD: 3, IQD: 3, JOD: 3, KWD: 3, LYD: 3, OMR: 3, TND: 3 };
export const exponent = (cur) => EXP[cur] ?? 2;

const cache = {};
/** 129900, "INR" -> "₹1,299". Coins are shown only when there are some. */
export function money(minor, cur, lang = "en") {
  if (minor == null) return "";
  const e = exponent(cur), one = 10 ** e, whole = minor % one === 0;
  const key = cur + lang + whole;
  cache[key] ??= new Intl.NumberFormat(locale(lang, cur), { style: "currency", currency: cur, currencyDisplay: "narrowSymbol", numberingSystem: "latn",
    minimumFractionDigits: whole ? 0 : e, maximumFractionDigits: whole ? 0 : e });
  return cache[key].format(minor / one).replace(/\u00a0/g, " ").trim();
}
/** Where the money is used decides how digits are grouped: 1,00,000 in India, 100,000 elsewhere. */
export const locale = (lang, cur) => ({ INR: "en-IN", PKR: "en-IN", BDT: "en-IN", NPR: "en-IN", LKR: "en-IN" })[cur] || (lang === "hi" ? "en-IN" : lang);

const ZEROS = [0x0966, 0x09e6, 0x0a66, 0x0ae6, 0x0b66, 0x0be6, 0x0c66, 0x0ce6, 0x0d66, 0x0660, 0x06f0, 0x0e50, 0x1040, 0x0ed0, 0x17e0, 0xff10], MARKS = { "\u066b": ".", "\u066c": ",", "\uff0c": ",", "\uff0e": "." };
export const latin = (s) => [...String(s)].map((c) => {
  const p = c.codePointAt(0), z = ZEROS.find((z) => p >= z && p < z + 10);
  return z ? String(p - z) : MARKS[c] || c;
}).join("");
/** A size like 2.5, however it was typed -> "2.5", or null when it is none. */
export const sizeOf = (s) => { const v = latin(s).replace(",", ".").trim(); return /^\d{1,6}(\.\d{1,3})?$/.test(v) && Number(v) > 0 ? String(Number(v)) : null; };
/** A whole number, however it was typed; NaN when it is none. */
export const whole = (s) => { const v = latin(s).trim(); return /^\d{1,6}$/.test(v) ? Number(v) : NaN; };

let thousands = ",";
/** "1,250" is more than a thousand in English and one and a quarter in French. That matters for money with three decimals, as in Tunisia. */
export const readLike = (loc) => { thousands = new Intl.NumberFormat(loc).formatToParts(1234567).find((p) => p.type === "group")?.value; };

/** What somebody typed -> whole smallest coins, or null. "1,299.50", "1.299,50", "₹ १२९९" and "1299" all work. No floating point. */
export function parseMoney(text, cur) {
  const e = exponent(cur);
  let s = latin(text).replace(/[^\d.,]/g, "").replace(/^[.,]+(?=\d*[.,])|[.,]+$/g, "");
  if (!/\d/.test(s)) return null;
  const last = Math.max(s.lastIndexOf("."), s.lastIndexOf(","));
  let whole = s, part = "";
  if (last >= 0) {
    const mark = s[last], after = s.length - last - 1, once = s.indexOf(mark) === last, other = s.includes(mark === "." ? "," : ".");
    // Three digits after the only mark are thousands ("1,299"), except in money that has three decimals and a language that does not write thousands so.
    if (after && after <= Math.max(e, 2) && once && (after !== 3 || (e === 3 && (other || mark !== thousands)))) { whole = s.slice(0, last); part = s.slice(last + 1); }
  }
  whole = whole.replace(/[.,]/g, "") || "0";
  if (part.length > e) { if (/[1-9]/.test(part.slice(e))) return null; part = part.slice(0, e); }
  const digits = (whole + part.padEnd(e, "0")).replace(/^0+(?=\d)/, "");
  return digits.length > 14 ? null : Number(digits);
}
/** For an input field: 129950, "INR" -> "1299.5" -> "1299.50" */
export const plain = (minor, cur) => {
  if (minor == null) return "";
  const e = exponent(cur), s = String(minor).padStart(e + 1, "0");
  return e && minor % 10 ** e ? s.slice(0, -e) + (thousands === "." ? "," : ".") + s.slice(-e) : e ? s.slice(0, -e) : s;
};

const sum = (fees, per) => fees.reduce((a, [, f, p]) => a + (p === per ? f : 0), 0);
export function unitPrice(tiers, qty) {
  let price = tiers[0][1];
  for (const [from, p] of tiers) if (qty >= from) price = p;
  return price;
}
export const total = (o, qty, people) => qty <= 0 || people <= 0 ? 0 : (unitPrice(o.tiers, qty) + sum(o.fees, "unit")) * qty + sum(o.fees, "person") * people + sum(o.fees, "team");

/** Share an amount by weight so the shares add up to it exactly. Big integers inside, so no size can go wrong. */
export function split(amount, weights) {
  const a = BigInt(amount), w = weights.map(BigInt), whole = w.reduce((x, y) => x + y, 0n);
  if (whole <= 0n) throw new RangeError("nothing to share by");
  const shares = w.map((x) => a * x / whole);
  let left = Number(a - shares.reduce((x, y) => x + y, 0n));
  const order = w.map((x, i) => [a * x % whole, i]).sort((p, q) => (q[0] > p[0] ? 1 : q[0] < p[0] ? -1 : p[1] - q[1]));
  for (const [, i] of order.slice(0, left)) shares[i] += 1n;
  return shares.map(Number);
}
/** What everybody pays if members with these quantities buy. */
export function quote(o, qtys) {
  const qty = qtys.reduce((a, b) => a + b, 0);
  if (!qty) return { qty: 0, unit: unitPrice(o.tiers, 1), total: 0, each: [] };
  const unit = unitPrice(o.tiers, qty), one = unit + sum(o.fees, "unit"), person = sum(o.fees, "person"), shared = split(sum(o.fees, "team"), qtys);
  const each = qtys.map((q, i) => one * q + person + shared[i]);
  return { qty, unit, total: each.reduce((a, b) => a + b, 0), each };
}
export const alone = (o, qty) => o.tiers[0][1] * qty + o.fees.reduce((a, [, f, p]) => a + f * (p === "unit" ? qty : 1), 0);

/** Exact comparison of price for size: [{price, size}] -> index of the cheapest and how much cheaper than each other one (in 1/1000). */
export function cheapest(packs) {
  const size = packs.map((p) => BigInt(Math.round(p.size * 1e6))), price = packs.map((p) => BigInt(p.price));
  let best = 0;
  for (let i = 1; i < packs.length; i++) if (price[i] * size[best] < price[best] * size[i]) best = i;
  // others cost this much more per unit, rounded to a tenth of a percent
  const more = packs.map((_, i) => Number((price[i] * size[best] * 10000n / (price[best] * size[i]) - 10000n + 5n) / 10n) / 10);
  return { best, more };
}

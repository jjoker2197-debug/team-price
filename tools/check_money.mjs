// Random offers and teams, worked out by the phone's code. backend/tests/test_phone.py compares them with the server's answers.
import { alone, cheapest, money, parseMoney, plain, quote, readLike, sizeOf, split, total, whole } from "../web/js/money.js";
import { qr } from "../web/js/qr.js";
import { readFileSync } from "node:fs";

const ask = JSON.parse(readFileSync(0, "utf8"));
const out = { quotes: ask.quotes.map(({ o, q }) => ({ quote: quote(o, q), total: total(o, q.reduce((a, b) => a + b, 0), q.length), alone: alone(o, q[0]) })),
  splits: ask.splits.map(([a, w]) => split(a, w)), parsed: ask.parse.map(([s, c]) => parseMoney(s, c)), round: ask.round.map(([m, c]) => parseMoney(plain(m, c), c)),
  shown: ask.round.map(([m, c]) => parseMoney(money(m, c, "en"), c)), packs: ask.packs.map(cheapest), qr: ask.qr.map((s) => qr(s).map((r) => r.map(Number))),
  langs: ask.langs.map(([l, c, amounts]) => { readLike(l); const n = (x, d = 0) => new Intl.NumberFormat(l, { useGrouping: false, minimumFractionDigits: d }).format(x), shown = amounts.map((m) => money(m, c, l)); return { shown, back: shown.map((s) => parseMoney(s, c)), sizes: [n(2.5, 1), n(15), n(0), "1.2.3", "abc"].map(sizeOf), whole: [n(12), n(1.5, 1)].map((s) => whole(s) || null) }; }) };
process.stdout.write(JSON.stringify(out));

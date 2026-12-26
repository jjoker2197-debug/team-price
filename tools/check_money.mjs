// Random offers and teams, worked out by the phone's code. backend/tests/test_phone.py compares them with the server's answers.
import { alone, cheapest, money, parseMoney, plain, quote, split, total } from "../web/js/money.js";
import { qr } from "../web/js/qr.js";
import { readFileSync } from "node:fs";

const ask = JSON.parse(readFileSync(0, "utf8"));
const out = { quotes: ask.quotes.map(({ o, q }) => ({ quote: quote(o, q), total: total(o, q.reduce((a, b) => a + b, 0), q.length), alone: alone(o, q[0]) })),
  splits: ask.splits.map(([a, w]) => split(a, w)), parsed: ask.parse.map(([s, c]) => parseMoney(s, c)), round: ask.round.map(([m, c]) => parseMoney(plain(m, c), c)),
  shown: ask.round.map(([m, c]) => parseMoney(money(m, c, "en"), c)), packs: ask.packs.map(cheapest), qr: ask.qr.map((s) => qr(s).map((r) => r.map(Number))) };
process.stdout.write(JSON.stringify(out));

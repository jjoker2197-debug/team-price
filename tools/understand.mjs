// For the tests: reads [[text, currency, now, tz, decimals]] and prints what the phone understands. Second list: usual prices.
import { readFileSync } from "node:fs";
import { suggest, understand, use, usual, allowed } from "../web/js/needs.js";
use(JSON.parse(readFileSync(new URL("../web/data/needs.json", import.meta.url), "utf8")));
const ask = JSON.parse(readFileSync(0, "utf8"));
process.stdout.write(JSON.stringify({ said: ask.said.map((a) => understand(...a)), usual: (ask.usual || []).map((a) => usual(...a)), allowed: (ask.allowed || []).map((x) => allowed(x)), suggest: (ask.suggest || []).map((a) => suggest(...a).map((x) => x.title)) }));

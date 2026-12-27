// Does the phone understand what people say in every language? node tools/say.mjs [lang ...]   With languages: also shows what went wrong.
// Said are the proposals of the first screen and the names of the best-known things. The proposals must all be understood.
import { existsSync, readFileSync } from "node:fs";
import { EXAMPLES, names, understand, use } from "../web/js/needs.js";
const read = (p) => JSON.parse(readFileSync(new URL("../web/" + p, import.meta.url), "utf8")), show = process.argv.slice(2), result = {};
for (const lang of show.length ? show : Object.keys(read("i18n/languages.json")).filter((l) => l !== "en" && existsSync(new URL(`../web/i18n/${l}.json`, import.meta.url)))) {
  const D = use(read("data/needs.json")), words = read(`i18n/${lang}.json`), more = existsSync(new URL(`../web/i18n/things/${lang}.json`, import.meta.url)) ? read(`i18n/things/${lang}.json`) : {};
  names(lang, (x) => [x.known && words[x.title], more[x.code]], EXAMPLES.map(([s, code]) => [words[s], code]));
  const hear = (s) => understand(s, "INR", 1.8e9, 330, 2)[0], wrong = [], other = [];
  let known = 0;
  for (const [s, code] of EXAMPLES) if (!words[s]) wrong.push(`no ${s}`); else if (hear(words[s])?.code !== code) wrong.push(`${words[s]} -> ${hear(words[s])?.code}`);
  for (const [code, title, , , , , main] of D.things) if (main && words[title]) { known++; if (hear(words[title])?.code !== code) other.push(`${words[title]} (${title}) -> ${hear(words[title])?.code}`); }
  const others = Object.values(more), lost = others.filter((n, i) => i % 6 === 0 && !hear(n)?.code);  // every sixth of the other names: is anything understood?
  result[lang] = { wrong, lost, names: `${known - other.length} of ${known}`, ...(show.length && { other }) };
}
console.log(JSON.stringify(result, null, show.length ? 1 : 0));

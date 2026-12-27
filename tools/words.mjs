// Every sentence the app can show, in the order of the files: node tools/words.mjs [lang ...]   With languages: what has no translation yet or a changed {...}, and how many texts are no sentence of the app (names of things, old ones).
import { readFileSync, readdirSync, existsSync } from "node:fs";
const web = new URL("../web/", import.meta.url), files = ["js/", "js/screens/"].flatMap((d) => readdirSync(new URL(d, web)).filter((f) => f.endsWith(".js")).map((f) => d + f));
const S = String.raw`"((?:[^"\\]|\\.)*)"`, words = new Set();
for (const f of files) {
  const s = readFileSync(new URL(f, web), "utf8");
  for (const m of s.matchAll(new RegExp(String.raw`\bt\(${S}`, "g"))) words.add(JSON.parse(`"${m[1]}"`));
  for (const m of s.matchAll(new RegExp(String.raw`\btn\((?:[^()"]|\((?:[^()]|\([^()]*\))*\))+?,\s*${S},\s*${S}`, "g"))) { words.add(JSON.parse(`"${m[1]}"`)); words.add(JSON.parse(`"${m[2]}"`)); }
}
globalThis.self = {};
await import(new URL("js/news.js", web));
for (const [text] of Object.values(self.TP_NEWS)) words.add(text);
const langs = process.argv.slice(2);
if (!langs.length) console.log(JSON.stringify([...words]));
let bad = 0;
for (const lang of langs) {
  const at = new URL(`i18n/${lang}.json`, web), have = existsSync(at) ? JSON.parse(readFileSync(at, "utf8")) : {}, holes = (x) => [...x.matchAll(/\{\w+\}/g)].map(String).sort().join();
  const missing = [...words].filter((w) => !have[w]), old = Object.keys(have).filter((w) => !words.has(w)), wrong = [...words].filter((w) => have[w] && holes(w) !== holes(have[w]));
  bad += missing.length + wrong.length;
  console.log(JSON.stringify({ lang, missing, wrong, others: old.length }));
}
process.exitCode = bad ? 1 : 0;

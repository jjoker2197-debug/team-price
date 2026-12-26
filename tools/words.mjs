// Every sentence the app can show, in the order of the files: node tools/words.mjs [lang]   With a language: only what has no translation yet, and what is no longer used.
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
const lang = process.argv[2];
if (!lang) console.log(JSON.stringify([...words]));
else {
  const at = new URL(`i18n/${lang}.json`, web), have = existsSync(at) ? JSON.parse(readFileSync(at, "utf8")) : {}, holes = (x) => [...x.matchAll(/\{\w+\}/g)].map(String).sort().join();
  const missing = [...words].filter((w) => !have[w]), old = Object.keys(have).filter((w) => !words.has(w)), wrong = [...words].filter((w) => have[w] && holes(w) !== holes(have[w]));
  console.log(JSON.stringify({ missing, old, wrong }, null, 1));
  process.exit(missing.length || wrong.length ? 1 : 0);
}

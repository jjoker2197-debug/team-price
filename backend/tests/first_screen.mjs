// A new person: no place chosen, and our server never answers. The first screen must be there at once.
import { readFileSync } from "node:fs";
const web = new URL("../../web/", import.meta.url);
const node = () => ({ dataset: {}, style: {}, addEventListener() {}, append() {}, querySelector: () => null, querySelectorAll: () => [], classList: { add() {}, remove() {} } });
globalThis.window = globalThis;
globalThis.location = { hostname: "localhost", hash: "", href: "http://localhost/" };
globalThis.localStorage = { getItem: () => null, setItem() {}, removeItem() {} };
globalThis.document = { ...node(), documentElement: node(), body: node(), createElement: node, hidden: false };
globalThis.addEventListener = () => {};
globalThis.matchMedia = () => ({ matches: false, addEventListener() {} });
globalThis.fetch = async (url) => (/^https?:|\/v1\//.test(url) ? new Promise(() => {}) : new Response(readFileSync(new URL(url, web))));
const { S } = await import(new URL("js/state.js", web)), { home } = await import(new URL("js/screens/home.js", web));
let drawn = 0;
S.things = JSON.parse(readFileSync(new URL("data/things.json", web)));
S.draw = () => { drawn++; };
home.enter();
console.log(JSON.stringify({ place: S.place ?? null, drawn, search: String(home.render()).includes('id="q"') }));
process.exit(0);

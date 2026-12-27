// A phone that may not ask another address for a piece of a file still finds the villages: it loads the country's file as a whole.
import { readFileSync } from "node:fs";
const web = new URL("../../web/", import.meta.url), asked = [];
globalThis.window = globalThis;
globalThis.location = { hostname: "localhost", hash: "", href: "http://localhost/" };
globalThis.localStorage = { getItem: () => null, setItem() {}, removeItem() {} };
globalThis.document = { documentElement: { dataset: {}, style: {} }, body: { dataset: {} }, querySelector: () => null, addEventListener() {} };
globalThis.addEventListener = () => {};
globalThis.matchMedia = () => ({ matches: false, addEventListener() {} });
globalThis.fetch = async (url, { headers } = {}) => {
  asked.push([url, !!headers?.Range]);
  if (headers?.Range) throw new TypeError("Failed to fetch");
  return new Response(readFileSync(new URL(url, web)));
};
const { placesIn, states } = await import(new URL("js/world.js", web));
const part = (await states("IS")).flatMap((s) => s.parts).find((p) => p.n > 3);
console.log(JSON.stringify({ wanted: part.n, found: (await placesIn("IS", part)).length, asked }));

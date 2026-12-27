// The shop finder with a map of our own: answers come late and out of order, one of them fails the first time. Prints what was asked.
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { gzipSync } from "node:zlib";
const num = (v) => { const out = []; do { const low = v % 128; v = Math.floor(v / 128); out.push(v ? low + 128 : low); } while (v); return out; };
const square = gzipSync(Buffer.from([])), root = gzipSync(Buffer.from([...num(1), ...num(0), ...num(1e12), ...num(square.length), ...num(1)]));
const file = Buffer.alloc(40000);
for (const [o, v] of [[8, 127], [16, root.length], [40, 20000], [56, 30000]]) file.writeBigUInt64LE(BigInt(v), o);
root.copy(file, 127); square.copy(file, 30000);
const ranges = [];
let end, turn = 0;
const done = new Promise((r) => { end = r; });
const fetch = async (url, o = {}) => {
  await new Promise((r) => setTimeout(r, [30, 5, 60, 1][turn++ % 4]));
  if (!o.headers) return Response.json({ latest: "2026-12-16.0" });
  ranges.push(o.headers.Range);
  const [, a, b] = /^bytes=(\d+)-(\d+)$/.exec(o.headers.Range) || [];
  return a && +a <= +b ? new Response(file.subarray(+a, +b + 1), { status: 206 }) : new Response("", { status: 200 });
};
const self = { postMessage: (m) => m.end && end(m) };
vm.runInContext(readFileSync(new URL("../../web/js/shops-worker.js", import.meta.url), "utf8"), vm.createContext({ self, fetch, caches: { open: async () => null }, console: { warn() {} },
  Response, Blob, DecompressionStream, TextDecoder, DataView, Uint8Array, AbortSignal }));
self.onmessage({ data: { id: 1, lat: 26.92, lon: 75.82, km: 5, most: 6e6 } });
const m = await done;
console.log(JSON.stringify({ failed: m.failed, left: m.left, done: m.done, ranges }));

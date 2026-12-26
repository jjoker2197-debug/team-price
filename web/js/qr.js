// QR codes made on the phone (byte mode, error level M, versions 1 to 12), so a team link never goes to another website.

const EC = { 1: [10, [[1, 16]]], 2: [16, [[1, 28]]], 3: [26, [[1, 44]]], 4: [18, [[2, 32]]], 5: [24, [[2, 43]]], 6: [16, [[4, 27]]], 7: [18, [[4, 31]]], 8: [22, [[2, 38], [2, 39]]],
  9: [22, [[3, 36], [2, 37]]], 10: [26, [[4, 43], [1, 44]]], 11: [30, [[1, 50], [4, 51]]], 12: [22, [[6, 36], [2, 37]]] };
const ALIGN = { 1: [], 2: [6, 18], 3: [6, 22], 4: [6, 26], 5: [6, 30], 6: [6, 34], 7: [6, 22, 38], 8: [6, 24, 42], 9: [6, 26, 46], 10: [6, 28, 50], 11: [6, 30, 54], 12: [6, 32, 58] };
const exp = [], log = [];
for (let i = 0, x = 1; i < 255; i++) { exp[i] = x; log[x] = i; x = x << 1 ^ (x & 128 ? 285 : 0); }
const mul = (a, b) => a && b ? exp[(log[a] + log[b]) % 255] : 0;

function remainder(data, n) {
  let gen = [1];
  for (let i = 0; i < n; i++) gen = [...gen, 0].map((v, k) => v ^ (k ? mul(gen[k - 1], exp[i]) : 0));
  const out = [...data, ...Array(n).fill(0)];
  for (let i = 0; i < data.length; i++) { const f = out[i]; if (f) for (let k = 0; k <= n; k++) out[i + k] ^= mul(gen[k], f); }
  return out.slice(data.length);
}

/** text -> square array of rows of true (dark) and false */
export function qr(text) {
  const bytes = [...new TextEncoder().encode(text)];
  let v = 1;
  const room = (v) => EC[v][1].reduce((a, [n, k]) => a + n * k, 0);
  while (v < 13 && (v > 12 || bytes.length + (v > 9 ? 3 : 2) > room(v))) v++;
  if (v > 12) throw new RangeError("too long for a QR code");
  const bits = [];
  const put = (value, n) => { for (let i = n - 1; i >= 0; i--) bits.push(value >> i & 1); };
  put(4, 4); put(bytes.length, v > 9 ? 16 : 8); bytes.forEach((b) => put(b, 8));
  const cap = room(v) * 8;
  put(0, Math.min(4, cap - bits.length));
  while (bits.length % 8) bits.push(0);
  const data = [];
  for (let i = 0; i < bits.length; i += 8) data.push(parseInt(bits.slice(i, i + 8).join(""), 2));
  for (let p = 0; data.length < room(v); p ^= 1) data.push(p ? 17 : 236);
  const blocks = [], [n, groups] = EC[v];
  let at = 0;
  for (const [count, k] of groups) for (let i = 0; i < count; i++) { const d = data.slice(at, at += k); blocks.push([d, remainder(d, n)]); }
  const stream = [];
  for (let i = 0; i < Math.max(...blocks.map((b) => b[0].length)); i++) for (const b of blocks) if (i < b[0].length) stream.push(b[0][i]);
  for (let i = 0; i < n; i++) for (const b of blocks) stream.push(b[1][i]);

  const size = v * 4 + 17, m = Array.from({ length: size }, () => Array(size).fill(null));
  const set = (r, c, on) => { if (r >= 0 && c >= 0 && r < size && c < size) m[r][c] = on; };
  for (const [r, c] of [[0, 0], [0, size - 7], [size - 7, 0]])
    for (let y = -1; y < 8; y++) for (let x = -1; x < 8; x++) set(r + y, c + x, y >= 0 && y < 7 && x >= 0 && x < 7 && (y % 6 === 0 || x % 6 === 0 || (y > 1 && y < 5 && x > 1 && x < 5)));
  for (let i = 8; i < size - 8; i++) { m[6][i] = i % 2 === 0; m[i][6] = i % 2 === 0; }
  const a = ALIGN[v];
  for (const r of a) for (const c of a) if (!((r === 6 && (c === 6 || c === size - 7)) || (r === size - 7 && c === 6)))
    for (let y = -2; y < 3; y++) for (let x = -2; x < 3; x++) set(r + y, c + x, Math.max(Math.abs(y), Math.abs(x)) !== 1);
  const fixed = [];
  const spot = (r, c) => { fixed.push([r, c]); m[r][c] = false; };
  for (let i = 0; i < 6; i++) { spot(8, i); spot(i, 8); }
  spot(8, 7); spot(8, 8); spot(7, 8);
  for (let i = 0; i < 8; i++) { spot(8, size - 1 - i); if (i < 7) spot(size - 1 - i, 8); }
  m[size - 8][8] = true;
  if (v > 6) {
    let d = v << 12, g = d;
    for (let i = 17; i > 11; i--) if (g >> i & 1) g ^= 0x1f25 << i - 12;
    d |= g;
    for (let i = 0; i < 18; i++) { const on = d >> i & 1, r = Math.floor(i / 3), c = size - 11 + i % 3; m[r][c] = !!on; m[c][r] = !!on; }
  }
  const free = m.map((row) => row.map((x) => x === null));
  let i = 0;
  for (let c = size - 1, up = true; c > 0; c -= 2, up = !up) {
    if (c === 6) c--;
    for (let k = 0; k < size; k++) for (const x of [c, c - 1]) {
      const r = up ? size - 1 - k : k;
      if (free[r][x]) { m[r][x] = !!((stream[i >> 3] ?? 0) >> 7 - (i & 7) & 1); i++; }
    }
  }
  const MASKS = [(r, c) => (r + c) % 2, (r) => r % 2, (r, c) => c % 3, (r, c) => (r + c) % 3, (r, c) => ((r >> 1) + Math.floor(c / 3)) % 2, (r, c) => r * c % 2 + r * c % 3,
    (r, c) => (r * c % 2 + r * c % 3) % 2, (r, c) => ((r + c) % 2 + r * c % 3) % 2];
  let best = null, least = Infinity;
  MASKS.forEach((mask, k) => {
    const g = m.map((row, r) => row.map((x, c) => free[r][c] && !mask(r, c) ? !x : x));
    let f = k, d = f << 10;  // error level M is 00
    for (let i = 14; i > 9; i--) if (d >> i & 1) d ^= 0x537 << i - 10;
    f = (f << 10 | d) ^ 0x5412;
    for (let i = 0; i < 15; i++) {
      const on = !!(f >> i & 1);
      if (i < 6) g[i][8] = on; else if (i < 8) g[i + 1][8] = on; else g[size - 15 + i][8] = on;
      if (i < 8) g[8][size - 1 - i] = on; else if (i < 9) g[8][7] = on; else g[8][14 - i] = on;
    }
    const p = penalty(g, size);
    if (p < least) { least = p; best = g; }
  });
  return best;
}

function penalty(g, n) {
  let p = 0, dark = 0;
  const line = (at) => {
    let run = 0, prev = null, s = "";
    for (let i = 0; i < n; i++) { const x = at(i); s += x ? 1 : 0; if (x === prev) { if (++run === 5) p += 3; else if (run > 5) p++; } else { run = 1; prev = x; } }
    for (const bad of ["10111010000", "00001011101"]) for (let i = s.indexOf(bad); i >= 0; i = s.indexOf(bad, i + 1)) p += 40;
  };
  for (let r = 0; r < n; r++) { line((c) => g[r][c]); line((c) => g[c][r]); }
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
    dark += g[r][c];
    if (r && c && g[r][c] === g[r - 1][c] && g[r][c] === g[r][c - 1] && g[r][c] === g[r - 1][c - 1]) p += 3;
  }
  return p + Math.floor(Math.abs(dark * 20 - n * n * 10) / (n * n)) * 10;
}

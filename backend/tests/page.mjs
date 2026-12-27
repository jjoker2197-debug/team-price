// A very small stand-in for a browser page: enough for ui.js patch() and for running the real screens in Node. Used by screens.mjs.
import { readFileSync } from "node:fs";
export const WEB = new URL("../../web/", import.meta.url);
const VOID = new Set("input img br path circle rect meta link".split(" "));
const un = (s) => s.replace(/&#(\d+);/g, (_, n) => String.fromCharCode(n));
class Node_ {
  constructor(type) { this.nodeType = type; this.childNodes = []; this.parentNode = null; }
  get firstChild() { return this.childNodes[0] || null; }
  get nextSibling() { const c = this.parentNode?.childNodes; return c ? c[c.indexOf(this) + 1] || null : null; }
  get parentElement() { return this.parentNode?.nodeType === 1 ? this.parentNode : null; }
  get children() { return this.childNodes.filter((n) => n.nodeType === 1); }
  get firstElementChild() { return this.children[0] || null; }
  insertBefore(n, at) { n.remove?.(); const i = at ? this.childNodes.indexOf(at) : this.childNodes.length; this.childNodes.splice(i, 0, n); n.parentNode = this; return n; }
  appendChild(n) { return this.insertBefore(n, null); }
  remove() { const p = this.parentNode; if (p) { p.childNodes.splice(p.childNodes.indexOf(this), 1); this.parentNode = null; if (document.activeElement && this.contains(document.activeElement)) document.activeElement = document.body; } }
  contains(n) { for (let x = n; x; x = x.parentNode) if (x === this) return true; return false; }
  get textContent() { return this.nodeType === 3 ? this.data : this.childNodes.map((c) => c.textContent).join(""); }
  set textContent(t) { for (const c of [...this.childNodes]) c.remove(); if (t) { const n = new Node_(3); n.data = t; this.appendChild(n); } }
  *walk() { for (const c of this.childNodes) { if (c.nodeType === 1) { yield c; yield* c.walk(); } } }
  querySelectorAll(s) { const out = []; for (const n of this.walk()) if (n.matches(s)) out.push(n); return out; }
  querySelector(s) { for (const n of this.walk()) if (n.matches(s)) return n; return null; }
}
export class El extends Node_ {
  constructor(tag) { super(1); this.tagName = tag.toUpperCase(); this.at = new Map(); this.on = {}; this.style = { setProperty() {}, removeProperty() {} }; const el = this;
    this.dataset = new Proxy({}, { get: (_, k) => el.at.get("data-" + String(k)), set: (_, k, v) => { el.at.set("data-" + k, String(v)); return true; }, has: (_, k) => el.at.has("data-" + String(k)) });
    this.classList = { toggle: (c, on) => { const s = new Set((el.at.get("class") || "").split(" ").filter(Boolean)); on ? s.add(c) : s.delete(c); el.at.set("class", [...s].join(" ")); }, contains: (c) => (el.at.get("class") || "").split(" ").includes(c) }; }
  get id() { return this.at.get("id") || ""; }
  get className() { return this.at.get("class") || ""; } set className(v) { this.at.set("class", v); }
  get type() { return this.at.get("type") || ""; }
  get attributes() { return [...this.at].map(([name, value]) => ({ name, value })); }
  hasAttribute(k) { return this.at.has(k); } getAttribute(k) { return this.at.has(k) ? this.at.get(k) : null; } setAttribute(k, v) { this.at.set(k, String(v)); if (k === "value" && !this.dirty) this.v = undefined; if (k === "open") this.open = true; }
  removeAttribute(k) { this.at.delete(k); if (k === "open") this.open = false; }
  get value() { return this.v ?? (this.tagName === "TEXTAREA" ? this.textContent : this.tagName === "SELECT" ? (this.querySelector("[selected]") || this.querySelector("option"))?.getAttribute("value") ?? "" : this.at.get("value") ?? ""); } set value(v) { this.v = String(v); this.dirty = true; }
  get checked() { return this.c ?? this.at.has("checked"); } set checked(v) { this.c = v; }
  get disabled() { return this.at.has("disabled"); } set disabled(v) { v ? this.at.set("disabled", "") : this.at.delete("disabled"); }
  get hidden() { return this.at.has("hidden"); } set hidden(v) { v ? this.at.set("hidden", "") : this.at.delete("hidden"); }
  get open() { return this.o ?? this.at.has("open"); } set open(v) { this.o = v; }
  showModal() { this.o = true; } close() { this.o = false; }
  focus() { document.activeElement = this; } play() { return Promise.resolve(); } pause() {} click() {} addEventListener(k, f) { (this.on[k] ||= []).push(f); }
  set innerHTML(h) { for (const c of [...this.childNodes]) c.remove(); parse(h, this); }
  get content() { return this; }
  closest(s) { for (let x = this; x?.nodeType === 1; x = x.parentNode) if (x.matches(s)) return x; return null; }
  matches(sel) { return sel.split(",").some((one) => { const parts = one.trim().split(/\s+/); const hit = (el, p) => { const neg = [...p.matchAll(/:not\((.*?)\)/g)].map((m) => m[1]); p = p.replace(/:not\((.*?)\)/g, ""); if (neg.some((n) => hit(el, n))) return false;
      const tag = p.match(/^[a-z][\w-]*/i)?.[0]; if (tag && el.tagName !== tag.toUpperCase()) return false; for (const m of p.matchAll(/#([\w-]+)/g)) if (el.id !== m[1]) return false; for (const m of p.matchAll(/\.([\w-]+)/g)) if (!el.classList.contains(m[1])) return false;
      for (const m of p.matchAll(/\[([\w-]+)(?:="?([^"\]]*)"?)?\]/g)) if (!el.at.has(m[1]) || (m[2] !== undefined && el.at.get(m[1]) !== m[2])) return false; return true; };
    let el = this; if (!hit(el, parts.pop())) return false; while (parts.length) { const p = parts.pop(); do el = el.parentNode; while (el && !(el.nodeType === 1 && hit(el, p))); if (!el) return false; } return true; }); }
}
function parse(h, into) {
  const stack = [into];
  for (const m of h.matchAll(/<!--.*?-->|<\/([\w-]+)>|<([\w-]+)((?:\s+[^\s=>\/]+(?:="[^"]*"|='[^']*')?|\s+)*)\s*(\/?)>|([^<]+)/g)) {
    const top = stack.at(-1);
    if (m[5] !== undefined) { const n = new Node_(3); n.data = un(m[5]); top.appendChild(n); }
    else if (m[1]) { for (let i = stack.length - 1; i > 0; i--) if (stack[i].tagName === m[1].toUpperCase()) { stack.length = i; break; } }
    else if (m[2]) { const e = new El(m[2]); for (const a of m[3].matchAll(/([^\s=>\/]+)(?:="([^"]*)"|='([^']*)')?/g)) e.at.set(a[1], un(a[2] ?? a[3] ?? "")); top.appendChild(e); if (!VOID.has(m[2]) && !m[4]) stack.push(e); }
  }
}
export const listeners = {};
export const kept = new Map();
export function world({ hash = "", api = () => new Promise(() => {}) } = {}) {
  const doc = new El("html"); doc.body = new El("body"); doc.appendChild(doc.body); doc.documentElement = new El("html"); doc.activeElement = doc.body; doc.hidden = false; doc.createElement = (t) => new El(t); doc.addEventListener = () => {};
  globalThis.document = doc;
  doc.body.innerHTML = readFileSync(new URL("index.html", WEB), "utf8").split("<body>")[1].split("</body>")[0];
  Object.defineProperty(doc.body, "dataset", { value: {} });
  globalThis.window = globalThis; globalThis.self = globalThis;
  const go = [];
  globalThis.location = { hostname: "x.test", protocol: "http:", origin: "https://x.test", pathname: "/", search: "", hash, href: "https://x.test/" };
  // the visited addresses, each with its own state, like a real browser keeps them
  const list = [hash], states = [null], fire = () => (listeners.hashchange || []).forEach((f) => f()); let at = 0;
  globalThis.history = { get state() { return states[at]; }, replaceState(st, _, to) { states[at] = st; if (to != null) list[at] = location.hash = to === "#" ? "" : to; }, back() { if (!at) return void go.push(["left the app"]); at--; location.hash = list[at]; fire(); } };
  globalThis.visit = (h) => { at++; list.length = states.length = at; list.push(h); states.push(null); location.hash = h; fire(); };
  globalThis.innerWidth = 375;
  globalThis.localStorage = { getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => kept.set(k, v), removeItem: (k) => kept.delete(k) };
  globalThis.sessionStorage = localStorage;
  globalThis.addEventListener = (k, f) => (listeners[k] ||= []).push(f); globalThis.dispatchEvent = (e) => (listeners[e.type] || []).forEach((f) => f(e));
  globalThis.matchMedia = () => ({ matches: false }); globalThis.scrollTo = () => {}; globalThis.IntersectionObserver = class { observe() {} };
  globalThis.asked = [];
  globalThis.fetch = async (url, o = {}) => { url = String(url); if (/\/v1\//.test(url)) { asked.push([o.method || "GET", url.replace(/^https?:\/\/[^/]+/, "")]); return api(o.method || "GET", url.replace(/^https?:\/\/[^/]+/, ""), o); } if (/^https?:/.test(url)) throw new TypeError("offline test"); return new Response(readFileSync(new URL(url, WEB))); };
  (0, eval)(readFileSync(new URL("js/news.js", WEB), "utf8"));
  return { go, doc };
}
export const ok = (x, status = 200) => new Response(JSON.stringify(x), { status, headers: { "Content-Type": "application/json" } });
export const later = (ms, x) => new Promise((d) => setTimeout(() => d(x), ms));
export const load = (f) => import(new URL("js/" + f, WEB));

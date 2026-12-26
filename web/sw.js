/* Keeps the app's own files on the phone, so it opens fast and without internet, and shows messages while the app is closed.
 * Prices, teams and offers always come fresh from the server: an old price is never shown as a new one. */
importScripts("js/news.js");
const SHELL_CACHE = "teamprice-shell-1", MEDIA = "teamprice-media-1";
const SHELL = ["./", "index.html", "app.css", "manifest.webmanifest", "config.json", "data/things.json", "i18n/hi.json", "icons/icon-192.png",
  "js/news.js", "js/app.js", "js/api.js", "js/fair.js", "js/i18n.js", "js/money.js", "js/qr.js", "js/scene.js", "js/share.js", "js/speech.js", "js/state.js", "js/ui.js",
  "js/screens/ask.js", "js/screens/home.js", "js/screens/me.js", "js/screens/mine.js", "js/screens/shop.js", "js/screens/team.js", "js/screens/tools.js",
  "fonts/baloo2-700_800-latin.woff2", "fonts/mukta-400-latin.woff2", "fonts/mukta-500-latin.woff2", "fonts/mukta-700-latin.woff2",
  "media/hero.webp", "media/any.webp", "media/c/any.webp", "media/c/appliance.webp", "media/c/grocery.webp", "media/c/bike.webp", "media/c/fuel.webp"];

self.addEventListener("install", (e) => e.waitUntil(caches.open(SHELL_CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting())));
self.addEventListener("activate", (e) => e.waitUntil(
  caches.keys().then((keys) => Promise.all(keys.filter((k) => k.startsWith("teamprice-") && k !== SHELL_CACHE && k !== MEDIA).map((k) => caches.delete(k)))).then(() => self.clients.claim())));

const keep = (cache, request, answer) => { if (answer.ok && answer.status === 200) { const copy = answer.clone(); caches.open(cache).then((c) => c.put(request, copy)); } return answer; };
self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== location.origin || /\/(v1\/|health$)/.test(url.pathname) || url.pathname.endsWith(".mp4")) return;
  if (/\.(webp|woff2)$/.test(url.pathname)) {  // these never change under the same name
    e.respondWith(caches.match(e.request, { ignoreSearch: true }).then((had) => had || fetch(e.request).then((r) => keep(MEDIA, e.request, r))));
    return;
  }
  // The newest files first; the kept ones when there is no internet or it takes longer than four seconds.
  const fresh = fetch(e.request).then((r) => keep(SHELL_CACHE, e.request, r)), had = () => caches.match(e.request, { ignoreSearch: true }).then((r) => r || (e.request.mode === "navigate" ? caches.match("index.html") : undefined));
  e.respondWith(Promise.race([fresh, new Promise((done) => setTimeout(done, 4000))]).catch(() => null).then((r) => r || had()).then((r) => r || fresh));
});

self.addEventListener("push", (e) => e.waitUntil(show(e.data ? e.data.json() : {})));
async function show(n) {
  const [say] = self.TP_NEWS[n.kind] || [""], hi = n.lang === "hi";
  const words = hi && say ? await fetch("i18n/hi.json").catch(() => caches.match("i18n/hi.json")).then((r) => r.json()).catch(() => ({})) : {};
  const money = (v) => (v == null || !n.currency ? "" : new Intl.NumberFormat(n.currency === "INR" ? "en-IN" : n.lang || "en", { style: "currency", currency: n.currency, currencyDisplay: "narrowSymbol", numberingSystem: "latn",
    minimumFractionDigits: v % 10 ** n.exp ? n.exp : 0, maximumFractionDigits: n.exp }).format(v / 10 ** n.exp));
  const all = { ...n, pay: money(n.pay), total: money(n.total) };
  const body = (words[say] || say).replace(/\{(\w+)\}/g, (whole, k) => (all[k] ?? ""));
  await self.registration.showNotification(n.title || "Team Price", { body, icon: "icons/icon-192.png", badge: "icons/badge-96.png", tag: `${n.kind}-${n.team || ""}`, renotify: true, data: n.team ? `#t/${n.team}` : "#news" });
}
self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  const to = new URL(e.notification.data || "#news", self.registration.scope).href;
  e.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(async (all) => {
    for (const c of all) if (c.url.startsWith(self.registration.scope)) { await c.focus(); return c.navigate ? c.navigate(to).catch(() => {}) : null; }
    return self.clients.openWindow(to);
  }));
});

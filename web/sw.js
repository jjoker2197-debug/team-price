/* Keeps the app's own files on the phone, so it opens fast and without internet, and shows messages while the app is closed.
 * Prices, teams and offers always come fresh from the server: an old price is never shown as a new one. */
importScripts("js/news.js");
const SHELL_CACHE = "teamprice-shell-2", MEDIA = "teamprice-media-2";
const SHELL = ["./", "index.html", "app.css", "manifest.webmanifest", "config.json", "data/things.json", "data/needs.json", "data/kinds.json", "places/world.json", "i18n/languages.json",
  "icons/icon-192.png", "js/api.js", "js/app.js", "js/fair.js", "js/i18n.js", "js/money.js", "js/needs.js", "js/news.js", "js/qr.js", "js/research.js", "js/scene.js", "js/screens/ask.js",
  "js/screens/guide.js", "js/screens/home.js", "js/screens/item.js", "js/screens/language.js", "js/screens/me.js", "js/screens/mine.js", "js/screens/shop.js", "js/screens/stores.js",
  "js/screens/team.js", "js/screens/tools.js", "js/share.js", "js/shops-worker.js", "js/shops.js", "js/speech.js", "js/state.js", "js/ui.js", "js/world.js", "fonts/anek-latin.woff2",
  "media/hero.webp", "media/grocery.webp", "media/any.webp"];

self.addEventListener("install", (e) => e.waitUntil(caches.open(SHELL_CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting())));
self.addEventListener("activate", (e) => e.waitUntil(
  caches.keys().then((keys) => Promise.all(keys.filter((k) => k.startsWith("teamprice-") && k !== SHELL_CACHE && k !== MEDIA && !k.startsWith("teamprice-shops")).map((k) => caches.delete(k)))).then(() => self.clients.claim())));

const keep = (cache, request, answer) => { if (answer.ok && answer.status === 200) { const copy = answer.clone(); caches.open(cache).then((c) => c.put(request, copy)); } return answer; };
self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== location.origin || /\/(v1\/|health$)/.test(url.pathname) || url.pathname.endsWith(".mp4")) return;
  if (/\.(webp|woff2)$/.test(url.pathname)) {  // these never change under the same name
    e.respondWith(caches.match(e.request, { ignoreSearch: true }).then((had) => had || fetch(e.request).then((r) => keep(MEDIA, e.request, r))));
    return;
  }
  // Places and collected prices are the same for months: the kept file is good enough.
  if (/\/(places|prices)\//.test(url.pathname)) return e.respondWith(caches.match(e.request, { ignoreSearch: true }).then((had) => had || fetch(e.request).then((r) => keep(MEDIA, e.request, r))));
  // The newest files first; the kept ones when there is no internet or it takes longer than four seconds.
  const fresh = fetch(e.request).then((r) => keep(SHELL_CACHE, e.request, r)), had = () => caches.match(e.request, { ignoreSearch: true }).then((r) => r || (e.request.mode === "navigate" ? caches.match("index.html") : undefined));
  e.respondWith(Promise.race([fresh, new Promise((done) => setTimeout(done, 4000))]).catch(() => null).then((r) => r || had()).then((r) => r || fresh));
});

self.addEventListener("push", (e) => e.waitUntil(show(e.data ? e.data.json() : {})));
async function show(n) {
  const [say] = self.TP_NEWS[n.kind] || [""], file = /^[a-z]{2,3}$/.test(n.lang) && n.lang !== "en" ? `i18n/${n.lang}.json` : "";
  const words = file && say ? await fetch(file).catch(() => caches.match(file)).then((r) => r.json()).catch(() => ({})) : {};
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

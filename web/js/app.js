// Starts the app and shows the right screen for the address after "#".
import { get, link, loadConfig, signedIn, store, tidy } from "./api.js";
import { ago, LANGS, loadLangs, t, useLang } from "./i18n.js";
import { S, setMe } from "./state.js";
import { tellPhone } from "./speech.js";
import { $, html, icon, known, patch, sheet, swap, toast } from "./ui.js";
import { guide, guideDraw } from "./screens/guide.js";
import { home, list, nearby } from "./screens/home.js";
import { item } from "./screens/item.js";
import { stores } from "./screens/stores.js";
import { ask } from "./screens/ask.js";
import { askShops, team } from "./screens/team.js";
import { editShop, offer, shop, shopPage } from "./screens/shop.js";
import { alerts, newsScreen, newsText, savings, teams } from "./screens/mine.js";
import { bill, bulk, pack, price, tools, trip } from "./screens/tools.js";
import { admin, credits, how, me, recover, rules } from "./screens/me.js";

const ROUTES = { "": home, near: nearby, list, item, shops: stores, guide, ask, new: ask, again: ask, teams, saved: savings, news: newsScreen, alerts, tools, shop, s: shopPage, me, how, rules, credits, admin, t: team };
const SUB = { "t/offer": offer, "t/shops": askShops, "shop/edit": editShop, "shop/usual": offer, "me/recover": recover, "tools/price": price, "tools/pack": pack, "tools/split": bill, "tools/bulk": bulk, "tools/trip": trip };
let screen = null, shown = "", fitted = "", depth = 0, with_ = [];

function find() {
  const parts = location.hash.slice(1).split("/").map((x) => { try { return decodeURIComponent(x); } catch { return x; } }), [name, ...p] = parts;
  if (name === "t" && SUB["t/" + p[1]]) return [SUB["t/" + p[1]], p, p[1]];
  if (SUB[`${name}/${p[0]}`]) return [SUB[`${name}/${p[0]}`], p, p[0]];
  return [ROUTES[name] || home, p, name];
}
const NAV = () => [["", "home", t("Home"), icon.home], ["shops", "shops", t("Shops"), icon.shop], ["teams", "teams", t("Teams"), icon.teams], ["tools", "tools", t("Tools"), icon.tools], ["me", "me", t("Me"), icon.me]];
/** A film loads and runs only while it can be seen. (By itself the Android app would run every film of a screen at once.) */
const films = new IntersectionObserver((all) => { for (const { target: film, isIntersecting: seen } of all) if (seen) film.play().catch(() => { /* the photo stays */ }); else film.pause(); });
function draw() {
  $("#old").hidden = !link.old;
  if (link.old) patch($("#old"), html`${t("No answer from the server. Last answer: {time}.", { time: ago(Date.now() / 1000 - link.old) })} <button data-do="retry">${t("Try again")}</button>`);
  patch($("#view"), screen.render());
  const nav = $("#nav"), size = `${document.documentElement.lang} ${innerWidth} ${document.fonts?.status}`;
  patch(nav, html`<a class="logo" href="#">${icon.logo}Team Price</a>${NAV().map(([to, k, label, pic]) => html`<a href="#${to}" ${screen.nav === k ? html`aria-current="page"` : ""}>${pic}<span>${label}</span></a>`)}`);
  if (size !== fitted) { // long words of a language get smaller letters, so that they never run into each other
    fitted = size; nav.style.removeProperty("--small");
    for (let px = 13; px > 9 && [...nav.querySelectorAll("a span")].some((s) => s.offsetWidth > s.parentElement.clientWidth - 3); px -= .5) nav.style.setProperty("--small", px + "px");
  }
}
S.draw = () => { if (screen) { draw(); bars(); $("#view").querySelectorAll("video").forEach((film) => films.observe(film)); } };
guideDraw(() => S.draw());
/** In the Android app the clock and the battery stand on the page: dark signs on light screens, white ones on dark. */
let told = null;
function bars() {
  const look = store.get("look"), dark = look === "dark" || (look !== "light" && matchMedia("(prefers-color-scheme: dark)").matches);
  const light = !dark && !$("#view .hero") && $("#old").hidden && $("#test").hidden;
  if (light !== told) tellPhone({ do: "bars", light: (told = light) });
}

async function go() {
  sheet.drop();
  const [next, p, name] = find(), here = location.hash;
  const first = !screen;
  screen?.leave?.();
  // How many screens lie behind this one is written into the history itself, so it is right after a reload, a swap() and the browser's own arrows.
  if (history.state?.depth == null) history.replaceState({ depth: first ? 0 : depth + 1 }, "");
  depth = history.state?.depth ?? 0;
  const other = shown.split("/").slice(0, 2).join() !== here.split("/").slice(0, 2).join() || next !== screen;
  screen = next; shown = here; with_ = [p, name];
  link.old = 0; link.trouble = null; link.turn++;
  if (other) $("#view").textContent = "";
  document.body.dataset.nav = next.nav;
  await Promise.resolve(next.enter(p, name)).catch((e) => { console.error(e); toast(t("Something went wrong. Try again."), true); });
  if (shown === here && !$("#view").firstElementChild) S.draw();  // no screen may stay empty, whatever it waits for
  if (other && shown === here) { scrollTo(0, 0); if (!first) $("#view h1")?.focus({ preventScroll: true }); }
}
const back = () => { if (depth > 0) history.back(); else swap("#"); };
S.back = back;

// ---- one place for every press, form and field: the element says which action it wants
const retry = () => { link.trouble = null; screen.draw?.(); return screen.enter(...with_); };
const common = { back, retry, "sheet-close": () => sheet.close() };
function run(name, el, e) {
  const fn = $("#sheet").contains(el) ? sheet.acts[name] || common[name] : screen.acts[name] || common[name];
  if (!fn) return console.warn("no action", name);
  if (el.tagName !== "A") e.preventDefault();
  return fn(el, e);
}
addEventListener("click", (e) => { const el = e.target.closest("[data-do]"); if (el && !el.disabled) run(el.dataset.do, el, e); });
addEventListener("submit", (e) => { e.preventDefault(); const el = e.target.closest("[data-submit]"); if (el && !$("button.busy", el)) run(el.dataset.submit, el, e); });
for (const kind of ["input", "change"]) addEventListener(kind, (e) => { const el = e.target.closest(kind === "input" ? "[data-in]" : "[data-change]"); if (el) { known(e.target); run(kind === "input" ? el.dataset.in : el.dataset.change, el, e); } });
$("#sheet").addEventListener("cancel", (e) => { e.preventDefault(); sheet.close(); });
$("#sheet").addEventListener("click", (e) => { if (e.target.id === "sheet") sheet.close(); });
window.tpBack = () => { if ($("#sheet").open) { sheet.close(); return true; } if (location.hash.length > 1) { back(); return true; } return false; };  // Android's back button

// ---- news while the app is open
let count = null;
async function news() {
  if (!signedIn() || document.hidden) return;
  try {
    const m = await get("/v1/me", null, { wait: 20 }), more = count !== null && m.unread > count;
    count = m.unread; setMe(m); S.draw();
    if (link.old || link.trouble) retry(); // the server is there again
    if (more && screen !== newsScreen) { const n = (await get("/v1/news", null, { wait: 20 })).find((x) => !x.read); if (n && !(screen === team && location.hash === "#t/" + n.team_id)) toast(`${n.names?.[document.documentElement.lang] || n.title || "Team Price"}: ${newsText(n)}`); }
  } catch { /* the next round tries again */ }
}

async function start() {
  document.documentElement.dataset.theme = store.get("look") || ""; document.documentElement.dataset.tint = store.get("tint") || ""; tidy(); await loadLangs();
  const like = LANGS[store.get("lang")] ? store.get("lang") : "en";  // English until the person chooses
  const [, , list] = await Promise.all([loadConfig(), useLang(like), fetch("data/things.json").then((r) => r.json()).catch(() => null)]);
  if (list) S.things = list;
  const shared = new URLSearchParams(location.search), said = [shared.get("title"), shared.get("say")].filter(Boolean).join(" ").replace(/https?:\/\/\S+/g, "").trim();
  if (location.search) history.replaceState(null, "", location.pathname + (said ? "#ask/" + encodeURIComponent(said.slice(0, 300)) : location.hash));  // text shared from another app
  addEventListener("hashchange", go); go(); // nobody waits here: the first screen may need a server that is still asleep
  $("#boot")?.remove();
  addEventListener("online", () => { toast(t("Connected again.")); if (link.old || link.trouble) retry(); }); addEventListener("offline", () => toast(t("No internet right now. What you see may be old."), true));
  addEventListener("signed-in", () => { count = 0; news(); });
  document.addEventListener("visibilitychange", () => { if (!document.hidden) news(); });
  if ("serviceWorker" in navigator && (location.protocol === "https:" || location.hostname === "localhost")) navigator.serviceWorker.register("sw.js").catch(() => {});
  try { S.start = await get("/v1/start", { cc: S.place?.cc }); S.draw(); if (S.start.lasting === false && location.hostname !== "localhost") $("#test").hidden = false; } catch { /* the first real question will say what is wrong */ }
  news(); setInterval(news, 45000);
}
start();

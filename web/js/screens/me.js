// Settings, new phone, rules, how it works, picture credits, and the page of the app's owner.
import { call, config, del, fail, get, myToken, post, put, setToken, signedIn, store } from "../api.js";
import { day, lang, LANGS, t } from "../i18n.js";
import { copy, shareText } from "../share.js";
import { film } from "../scene.js";
import { inApp, tellPhone } from "../speech.js";
import { choosePlace, needMe, S, setMe, setPlace } from "../state.js";
import { chooseLang } from "./language.js";
import { $, ask, busy, chips, empty, esc, head, html, icon, raw, sheet, toast, typed } from "../ui.js";

let note = null;  // are messages on for this phone?
const canPush = () => inApp() || ("PushManager" in window && "Notification" in window && !!S.start?.push_key);
const b64 = (s) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4)), (c) => c.charCodeAt(0));

// The Android app answers whether the phone allows messages.
addEventListener("phone", ({ detail: m }) => { if (m.type !== "notes") return; note = m.on; store.set("notes", m.on || null); S.draw(); if (!m.on) toast(t("This phone blocks messages from Team Price. Allow them in the phone's settings."), true); });
export async function notifyState() {
  if (inApp()) { note = store.get("notes") === true; return; }
  if (!("serviceWorker" in navigator) || !("PushManager" in window)) return;
  note = !!(await (await navigator.serviceWorker.getRegistration())?.pushManager.getSubscription().catch(() => null)) && Notification.permission === "granted";
}
async function setNotify(on) {
  if (inApp()) { store.set("notes", on || null); tellPhone({ do: "notify", on, token: on ? myToken() : "", api: config.api, lang: lang() }); note = on; return; }
  const reg = await navigator.serviceWorker.ready, had = await reg.pushManager.getSubscription();
  if (!on) { await had?.unsubscribe(); await del("/v1/push"); note = false; return; }
  if ((await Notification.requestPermission()) !== "granted") { toast(t("Your browser blocks messages for this page. Allow them in its settings."), true); return; }
  const sub = had || (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64(S.start.push_key) })), k = sub.toJSON();
  await post("/v1/push", { endpoint: k.endpoint, p256dh: k.keys.p256dh, auth: k.keys.auth }); note = true;
}

const TINTS = () => [["", "#0a6b4f", t("Forest")], ["ocean", "#0b57a4", t("Ocean")], ["plum", "#66308f", t("Plum")], ["coral", "#b13a22", t("Coral")], ["graphite", "#22282d", t("Graphite")]];
export const me = {
  nav: "me",
  render: () => html`<header class="top"><div><h1 tabindex="-1">${S.me?.name || t("Me")}</h1>${S.me && S.me.came + S.me.missed ? html`<p>${t("Came to {a} of {b} bookings", { a: S.me.came, b: S.me.came + S.me.missed })}</p>` : ""}</div></header><div class="wide two"><div class="left pad">
    ${signedIn() ? html`<div class="field"><label for="n">${t("My name")}</label><div class="pair"><input id="n" maxlength="30" value="${S.me?.name || ""}"><button class="btn plain small" data-do="name">${t("Save")}</button></div></div>` : html`<p class="q">${t("You need a name only when you join or start a team.")}</p><button class="btn" data-do="start">${t("Enter my name")}</button><a class="link" href="#me/recover">${t("I used Team Price on another phone")}</a>`}
    <p class="lab">${t("My area")}</p><button class="btn plain" data-do="place">${icon.pin}${S.place ? `${S.place.name}, ${S.place.label}` : t("Choose your area")}</button>
    <p class="lab">${t("Language")}</p><button class="btn plain" data-do="lang">${icon.web}${LANGS[lang()][0]}</button><p class="lab">${t("Colours")}</p><div class="tints">${TINTS().map(([k, c, name]) => html`<button data-do="tint" data-v="${k}" aria-pressed="${String((store.get("tint") || "") === k)}"><i style="--c:${c}"></i>${name}</button>`)}</div><p></p>${chips("look", [["", t("Like the phone")], ["light", t("Light")], ["dark", t("Dark")]], store.get("look") || "")}
    ${signedIn() && canPush() ? html`<label class="switch"><span><b>${t("Messages on this phone")}</b><span class="q">${t("Offers, decisions and bookings, also when the app is closed")}</span></span><input type="checkbox" role="switch" data-change="notify" ${raw(note ? "checked" : "")}></label>` : ""}</div>
    <div class="right pad"><div class="list"><a class="row2" href="#guide">${icon.bulb}<b class="grow">${t("How to use the app")}</b>${icon.next}</a><a class="row2" href="#shop">${icon.shop}<b class="grow">${t("My shop")}</b>${icon.next}</a>${signedIn() ? html`<button class="row2" data-do="code">${icon.lock}<b class="grow">${t("My recovery code")}</b>${icon.next}</button>` : ""}<a class="row2" href="#saved">${icon.saved}<b class="grow">${t("What I saved")}</b>${icon.next}</a><a class="row2" href="#alerts">${icon.bell}<b class="grow">${t("Alerts")}</b>${icon.next}</a><button class="row2" data-do="tell">${icon.share}<b class="grow">${t("Tell others about the app")}</b>${icon.next}</button>
      ${config.android && !inApp() ? html`<a class="row2" href="${config.android}">${icon.phone}<b class="grow">${t("Get the Android app")}</b>${icon.next}</a>` : ""}<a class="row2" href="#how">${icon.play}<b class="grow">${t("How it works")}</b>${icon.next}</a><a class="row2" href="#rules">${icon.flag}<b class="grow">${t("Rules and privacy")}</b>${icon.next}</a><a class="row2" href="#credits">${icon.image}<b class="grow">${t("Pictures and data: who made them")}</b>${icon.next}</a>
      ${signedIn() ? html`<button class="row2 danger" data-do="delete">${icon.trash}<b class="grow">${t("Delete everything about me")}</b></button>` : ""}</div></div></div>`,
  async enter() { S.draw(); await notifyState(); S.draw(); if (signedIn()) try { setMe(await get("/v1/me")); S.draw(); } catch (e) { fail(e); S.draw(); } },
  acts: {
    start: async () => { if (await needMe()) S.draw(); }, place: () => choosePlace(),
    name: async (el) => { busy(el, true); try { setMe(await put("/v1/me", { name: typed("n").trim() })); toast(t("Saved")); } catch (e) { fail(e); } busy(el, false); S.draw(); },
    lang: async () => { await chooseLang(); if (inApp() && note) setNotify(true); }, tint: (el) => { store.set("tint", el.dataset.v || null); document.documentElement.dataset.tint = el.dataset.v; S.draw(); },
    look: (el) => { store.set("look", el.dataset.v || null); document.documentElement.dataset.theme = el.dataset.v; S.draw(); },
    notify: async (el) => { el.disabled = true; try { await setNotify(el.checked); if (note) toast(t("You will get messages from your teams.")); } catch (e) { fail(e); } el.disabled = false; S.draw(); },
    code: () => { const code = store.get("recovery"); sheet.open(() => html`<h2>${t("My recovery code")}</h2><p>${t("With this code you get your teams back on a new phone. Write it down and keep it secret: whoever has it is you.")}</p>${code ? html`<p class="recover">${code}</p><button class="btn" data-do="r-copy">${icon.copy}${t("Copy")}</button>` : html`<p class="note">${t("This phone was set up with your code, so it does not keep it. Use the one you wrote down.")}</p>`}`, { "r-copy": () => copy(code) }); },
    tell: () => shareText(t("Team Price: neighbours buy together, shops compete, everybody pays less. Free: {link}", { link: config.site })),
    delete: async () => { if (await ask(t("Delete everything about me?"), t("Your name, your chat messages, your place and your shop are erased now. You leave open teams, and bookings are cancelled. This cannot be undone."), t("Delete everything"))) try { await del("/v1/me"); forget(); toast(t("Everything about you was deleted.")); location.hash = "#"; } catch (e) { fail(e); } },
  },
};
export function forget() { if (inApp()) tellPhone({ do: "notify", on: false }); for (const k of ["recovery", "contact", "notes", "fresh"]) store.set(k, null); setToken(null); setMe(null); }

export const recover = {
  nav: "me",
  render: () => html`${head(t("Get my teams back"))}<form class="pad narrow" data-submit="go"><p>${t("Type the recovery code from your old phone. You find it there under Me.")}</p><div class="field"><label for="rc">${t("Recovery code")}</label><input id="rc" class="codein" autocomplete="off" autocapitalize="none" spellcheck="false" maxlength="30" placeholder="xxxx-xxxx-xxxx-xxxx-xxxx" required></div><button class="btn">${t("Get them back")}</button><p class="q">${t("Your old phone is signed out then.")}</p></form>`,
  enter() { S.draw(); },
  acts: { go: async (form) => { busy($(".btn", form), true); try { const code = $("#rc").value.trim().toLowerCase(), r = await post("/v1/recover", { code }); setToken(r.token); store.set("recovery", code); setMe(r.me); if (r.me.place) setPlace(r.me.place); location.hash = "#teams"; } catch (e) { fail(e); } busy($(".btn", form), false); } },
};

export const how = {
  nav: "home",
  render: () => html`${head(t("How it works"))}<div class="story">${[["how", t("Say what you need"), t("25 kg rice, an AC service, internet for your home. Speak or type, in your own words.")], ["how2", t("Neighbours join"), t("Everybody who wants the same is one team. The bigger it is, the lower the price.")], ["how3", t("Shops compete"), t("Each shop makes one offer with every cost in it. If another is cheaper, it can go lower. The app always shows the exact sum.")], ["how4", t("You decide, then pay the shop"), t("Say yes only if the final price suits you. You get a code, meet the shop, and pay there. Never here.")]].map(([pic, a, b], i) => html`<section>${film(pic)}<div><b class="num">${i + 1}</b><h2>${a}</h2><p>${b}</p></div></section>`)}</div>
    <div class="pad narrow"><h2>${t("What you can trust")}</h2><ul class="ok">${[t("Real shops and real people only. The app invents no team, no price and no rating."), t("Every coin is counted: what all members pay adds up exactly to what the shop gets."), t("An offer can only get cheaper, never dearer."), t("If the price rises because others said no, you are not booked above your own limit."), t("Usual prices always say where they come from. If the app does not know, it says so.")].map((x) => html`<li>${icon.tick}<span>${x}</span></li>`)}</ul><a class="btn" href="#">${t("Ask for something")}</a><a class="btn plain" href="#shop">${t("I have a shop")}</a></div>`,
  enter() { S.draw(); }, acts: {},
};

export const rules = {
  nav: "me",
  render: () => html`${head(t("Rules and privacy"))}<div class="pad narrow text"><h2>${t("Rules")}</h2><ul>${[t("Be honest. Join only if you really want to buy. Make an offer only if you will keep it."), t("Say yes only if you will come and pay. Not coming is counted in your profile."), t("No weapons, alcohol, tobacco, drugs, medicines, money loans, or anything your law forbids."), t("No insults, no hate, no advertising in the chat. Three reports hide a message, a team or a shop until we have looked."), t("The contract is between you and the shop. Team Price is only the meeting place: it sells nothing, takes no money, and cannot promise that a shop keeps its word."), t("You must be 18 or older.")].map((x) => html`<li>${x}</li>`)}</ul>
    <h2>${t("Privacy")}</h2><ul>${[t("We keep: your first name, your area rounded to about one kilometre, your teams, and what you write."), t("Others in your team see your first name, quantity and chat. Everybody else sees only numbers."), t("The contact you give goes only to the shop that won, and is erased after 30 days."), t("No password, no email, no advertising, no tracking, nothing is sold."), t("Your voice is turned into text by your phone or browser, not by us."), t("Your phone itself asks free services for places, shops, prices and facts: GeoNames, OpenStreetMap, Photon, Open-Meteo, Overture Maps, Open Prices and Wikipedia. They get the area or word you look for, never your name."), t("You can delete everything about you at any time under Me.")].map((x) => html`<li>${x}</li>`)}</ul></div>`,
  enter() { S.draw(); }, acts: {},
};

const DATA = () => [[t("Shops and services:"), [["Overture Maps Foundation", "https://overturemaps.org", "CDLA-Permissive-2.0"], ["OpenStreetMap contributors", "https://www.openstreetmap.org/copyright", "ODbL"], ["Overpass", "https://overpass-api.de", ""]]],
  [t("Places:"), [["GeoNames", "https://www.geonames.org", "CC BY 4.0"], ["Photon", "https://photon.komoot.io", ""], ["Open-Meteo", "https://open-meteo.com", "CC BY 4.0"], ["Nominatim", "https://nominatim.openstreetmap.org", ""]]],
  [t("Prices:"), [["World Food Programme", "https://data.humdata.org/dataset/global-wfp-food-prices", "CC BY-IGO"], ["Open Prices", "https://prices.openfoodfacts.org", "ODbL"], ["ExchangeRate-API", "https://www.exchangerate-api.com", ""]]],
  [t("Facts and photos of things:"), [["Wikipedia", "https://www.wikipedia.org", "CC BY-SA 4.0"], ["Wikidata", "https://www.wikidata.org", "CC0"], ["Open Food Facts", "https://world.openfoodfacts.org", "ODbL"]]], [t("Letters:"), [["Anek, Ek Type", "https://github.com/EkType/Anek", "SIL OFL 1.1"]]]];
let who = null;
export const credits = {
  nav: "me",
  render: () => html`${head(t("Pictures and data: who made them"))}<div class="pad narrow text"><p>${t("Photos and films are free to use. They were cut and a little brightened for this app. Thank you to:")}</p><ul>${who?.map((c) => html`<li><a href="${c.page}" target="_blank" rel="noopener noreferrer">${c.creator || c.source}</a>, ${c.source}, ${c.license}</li>`)}</ul><p>${raw(DATA().map(([what, all]) => `<b>${esc(what)}</b> ${all.map(([n, u, l]) => `<a href="${u}" target="_blank" rel="noopener noreferrer">${esc(n)}</a>${l ? ` (${l})` : ""}`).join(", ")}`).join("<br>"))}</p></div>`,
  async enter() { S.draw(); try { const c = await fetch("media/credits.json").then((r) => r.json()), seen = new Set(); who = Object.values(c).flatMap((x) => Object.values(x)).filter((x) => x.page && !seen.has(x.page) && seen.add(x.page)); } catch { who = []; } S.draw(); }, acts: {},
};

// ---- only for the owner of the app: the key is typed in, kept nowhere, and checked by the server
let key = "", list = null;
export const admin = {
  nav: "me",
  render: () => html`${head("Reports")}<div class="pad narrow">${!list ? html`<form data-submit="open"><div class="field"><label for="ak">Admin key</label><input id="ak" type="password" autocomplete="off" required></div><button class="btn">Open</button></form>` : list.length ? html`<ul class="people">${list.map((r) => html`<li><div class="line"><b>${r.target_kind}: ${r.text}</b><span class="tag">${r.n}</span></div><p class="q">${r.why} · ${day(r.at)}</p><div class="grid2"><button class="btn plain small" data-do="judge" data-kind="${r.target_kind}" data-v="${r.target_id}" data-keep="true">Keep it</button><button class="btn small" data-do="judge" data-kind="${r.target_kind}" data-v="${r.target_id}" data-keep="false">Take it away</button></div></li>`)}</ul>` : empty("", "No reports", "Nothing to look at.")}</div>`,
  enter() { S.draw(); }, leave() { key = ""; list = null; },
  acts: { open: async () => { key = $("#ak").value; await admin.load(); }, judge: async (el) => { try { await call("POST", "/v1/admin/judge", { body: { kind: el.dataset.kind, target: el.dataset.v, keep: el.dataset.keep === "true" }, admin: key }); await admin.load(); } catch (e) { fail(e); } } },
  async load() { try { list = await call("GET", "/v1/admin/reports", { admin: key }); } catch (e) { fail(e); } S.draw(); },
};

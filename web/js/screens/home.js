// First screen: say what you need, see the teams around you, look through everything people buy together.
import { fail, getKept, link } from "../api.js";
import { range } from "../fair.js";
import { lang, left, nameOf, num, t, tn } from "../i18n.js";
import { money } from "../money.js";
import { all, suggest, usual } from "../needs.js";
import { ready } from "../research.js";
import { film, slides } from "../scene.js";
import { what } from "../share.js";
import { canListen, listen, stopListening } from "../speech.js";
import { kindName, kindNames, kinds } from "../shops.js";
import { choosePlace, needPlace, S, waiting } from "../state.js";
import { $, chips, empty, head, html, icon, raw, toast } from "../ui.js";
import { tip, tipActs } from "./guide.js";

let near = null, theme = null, hearing = false, km = 10, picked = null, poll, hints = [], KINDS = null;
const seen = (r) => { near = r.filter((x) => x.ends_at > Date.now() / 1000 - 60); S.draw(); };  // a kept answer may name teams that have ended

export const THEME_NAMES = () => ({ grocery: t("Groceries"), food: t("Food"), home: t("Home help"), appliance: t("Machines and AC"), electronics: t("Phones and TV"), build: t("Building"), furniture: t("Furniture"), utility: t("Internet and power"), fuel: t("Gas and fuel"),
  education: t("School"), fashion: t("Clothes"), beauty: t("Beauty"), health: t("Health"), car: t("Car"), bike: t("Bike"), travel: t("Travel"), hotel: t("Hotels"), event: t("Events"), fun: t("Fun"), pets: t("Pets"), farm: t("Farm"), office: t("Office"), courier: t("Moving"),
  jewellery: t("Jewellery"), rent: t("Renting") });

/** One team in a list. `one` is what one costs now, every fee shared in. */
export const teamRow = (x) => html`<a class="team" href="#t/${x.id}" data-k="${x.id}"><img src="media/s/${x.theme}.webp" alt="" width="68" height="68" loading="lazy">
  <span class="grow"><b>${nameOf(x)}</b><span class="q">${[what(x), x.place, x.km != null && x.km >= 1 ? t("{km} km", { km: num(x.km) }) : ""].filter(Boolean).join(", ")}</span>
  <span class="meter" role="img" aria-label="${t("{n} of {goal}", { n: x.qty, goal: x.goal })}"><i style="width:${Math.min(100, x.qty / x.goal * 100)}%"></i></span><span class="q">${tn(x.people, "1 person", "{n} people")}${x.state === "open" ? html`, ${t("{time} left", { time: left(x.ends_at - Date.now() / 1000) })}` : ""}</span></span>
  <span class="end">${x.me?.pay_minor != null ? html`<b class="num">${money(x.me.pay_minor, x.currency, lang())}</b><span class="q">${t("You pay")}</span>` : x.one != null ? html`<b class="num">${money(x.one, x.currency, lang())}</b><span class="q">${t("each, now")}</span>` : html`<span class="q">${t("no offer yet")}</span>`}</span></a>`;

const examples = () => (S.place?.cc === "IN" || !S.place ? [t("My AC needs a service"), t("25 kg rice"), t("Clean my water tank"), t("School books for class 5")] : [t("Clean my carpets"), t("Faster internet at home"), t("4 car tyres"), t("Paint my house")]);
/** What the app thinks of while somebody types: things, and kinds of shops. */
function think(q) {
  hints = suggest(q, lang(), S.place?.cc, 5).map((x) => ({ to: "item/" + x.code, name: nameOf(x), more: usualText(x) }));
  if (KINDS) for (const k of KINDS.values()) { if (hints.length > 7) break; if (kindName(k).toLowerCase().startsWith(q.trim().toLowerCase())) hints.push({ to: "shops/k/" + k.code, name: kindName(k), more: t("Shops near you") }); }
}
export const usualText = (x) => { const u = S.place && usual(x.code, x.unit, x.sizes[0], S.place.cc, S.place.currency); return u ? range(u, S.place.currency) : ""; };

export const home = {
  nav: "home",
  render: () => html`<div class="home"><section class="hero">${slides(["grocery", "build", "food", "beauty", "travel"])}<div class="bar"><span class="logo">${icon.logo}Team Price</span><button class="place" data-do="place">${icon.pin}${S.place?.name || t("Choose your area")}</button>
      <a class="round" href="#news" aria-label="${t("News")}">${icon.bell}${S.me?.unread ? html`<i class="badge">${Math.min(99, S.me.unread)}</i>` : ""}</a></div>
    <h1 tabindex="-1">${t("What do you need?")}</h1>
    <p class="msg" role="status">${hearing ? t("Listening. Say what you need.") : t("Prices, shops and neighbours to buy with, wherever you live.")}</p>
    <form class="ask" data-submit="find"><input id="q" aria-label="${t("What do you need?")}" placeholder="${canListen() ? t("Say it or type it") : t("Type what you need")}" autocomplete="off" maxlength="300" enterkeyhint="go" data-in="think">
      ${canListen() ? html`<button type="button" data-do="mic" class="${hearing ? "on" : ""}" aria-label="${hearing ? t("Stop listening") : t("Speak")}">${icon.mic}</button>` : ""}<button class="go" aria-label="${t("Find my team")}">${icon.go}</button></form>
    ${hints.length ? html`<div class="sugg">${hints.map((h) => html`<button data-do="hint" data-v="${h.to}">${h.name}<span>${h.more}</span></button>`)}</div>` : html`<div class="say">${examples().map((x) => html`<button data-do="say" data-v="${x}">${x}</button>`)}</div>`}</section>
    ${tip("home")}
    <section class="pad"><div class="bento"><a class="film-card" href="#shops">${film("shop")}<b>${t("Every shop and service around you")}</b><span>${t("From A to Z, with phone number and way. Your phone looks for them itself.")}</span></a>
      <a class="film-card" href="#guide">${film("ask")}<b>${t("How to use the app")}</b><span>${t("Step by step, with pictures")}</span></a><a class="film-card" href="#how">${film("how2")}<b>${t("Buy together, pay less")}</b><span>${t("How a team works, in one minute")}</span></a></div></section>
    <section class="pad"><div class="line"><h2>${t("Teams near you")}</h2>${S.place ? html`<a class="link" href="#near">${t("See all")}</a>` : ""}</div>
      ${!S.place ? html`<p class="q">${t("Choose your area to see who is already buying together.")}</p><button class="btn plain" data-do="place">${icon.pin}${t("Choose your area")}</button>`
      : near === null ? (link.trouble ? html`<div class="note">${t("The team server does not answer right now. Prices and shops work without it.")} <button class="link" data-do="retry">${t("Try again")}</button></div>` : waiting(2)) : near.length ? html`<div class="list">${near.slice(0, 5).map(teamRow)}</div>`
      : html`<div class="note">${t("No open team within {km} km yet. Start the first one: ask for something above, then share it with your neighbours and with shops.", { km })}</div>`}</section>
    <section class="pad"><h2>${t("Things and services")}</h2><p class="q">${t("{n} things and services, each with its usual price where you live", { n: num(S.things.count || 0) })}</p><div class="tiles">${S.things.themes.map((x) => html`<a href="#list/${x}"><img src="media/s/${x}.webp" alt="" width="160" height="160" loading="lazy"><b>${THEME_NAMES()[x]}</b></a>`)}</div></section>
    ${S.start?.numbers.orders >= 10 ? html`<section class="pad facts"><p><b class="num">${num(S.start.numbers.orders)}</b> ${t("orders really delivered through Team Price")}</p>${Object.entries(S.start.numbers.saved).slice(0, 1).map(([c, v]) => html`<p><b class="num">${money(v, c, lang())}</b> ${t("really saved")}</p>`)}</section>` : ""}</div>`,
  async enter() {
    hints = []; this.load(); poll = setInterval(() => document.hidden || this.load(), 60000);
    ready().then(async () => { KINDS = await kinds(); await kindNames(); }).catch(() => {});
  },
  async load() {
    if (S.place) try { await getKept("/v1/near", { lat: S.place.lat, lon: S.place.lon, cc: S.place.cc, km }, {}, seen); } catch { S.draw(); }
  },
  leave() { clearInterval(poll); if (hearing) stopListening(); },
  acts: {
    ...tipActs, place: async () => { if (await choosePlace()) { near = null; S.draw(); home.load(); } },
    say: (el) => home.go(el.dataset.v), find: () => home.go($("#q").value), hint: async (el) => { if (await needPlace()) location.hash = "#" + el.dataset.v; },
    think: (el) => { think(el.value); S.draw(); },
    mic: async () => {
      if (hearing) return stopListening();
      hearing = true; S.draw();
      try { let last = ""; await listen((x) => { last = x; $("#q").value = x; }); hearing = false; S.draw(); if (last) home.go(last); } catch (why) { hearing = false; S.draw(); toast(why === "denied" ? t("The microphone is not allowed. Type it instead.") : t("I did not hear anything. Try again or type it."), true); }
    },
  },
  async go(text) {
    if (!text.trim()) return $("#q").focus();
    if (await needPlace()) location.hash = "#ask/" + encodeURIComponent(text.trim());
  },
};

/** Everything of one kind, under its headings, what belongs to the person's country first. */
let filter = "", open = new Set();
export const list = {
  nav: "home",
  render() {
    const here = all().filter((x) => x.theme === theme), cc = S.place?.cc, groups = new Map(), rank = (x) => (x.where.includes(cc) ? 0 : x.where.length ? 2 : 1) - (x.known ? .5 : 0);
    const row = (x) => html`<a class="row2" href="#item/${x.code}" data-k="${x.code}"><b>${nameOf(x)}</b><span class="q end">${usualText(x)}</span></a>`;
    const hits = filter.length > 1 ? suggest(filter, lang(), cc, 60).filter((x) => x.theme === theme) : null;
    for (const x of here) { const g = x.group || t("Other things"); if (!groups.has(g)) groups.set(g, []); groups.get(g).push(x); }
    const order = [...groups].map(([g, xs]) => [g, xs.sort((a, b) => rank(a) - rank(b))]).sort((a, b) => Math.min(...a[1].map(rank)) - Math.min(...b[1].map(rank)));
    return html`${head(THEME_NAMES()[theme] || "")}<div class="cover">${film(theme)}<div><h2>${here.length ? tn(here.length, "1 thing", "{n} things and services") : ""}</h2><p>${S.place ? t("Usual prices for {country}. Estimates, where no real price is known.", { country: S.place.label.split(", ").at(-1) }) : ""}</p></div></div>
      <div class="pad"><div class="find">${icon.search}<input id="list-q" data-in="filter" autocomplete="off" placeholder="${t("Search in this list")}" aria-label="${t("Search in this list")}"></div>
      ${!here.length ? waiting() : hits ? html`<div class="list">${hits.map(row)}</div>${hits.length ? "" : html`<p class="q">${t("Nothing found with this word.")}</p>`}` : order.map(([g, xs], i) => html`<details data-k="g-${g}" data-change="" ${raw(open.has(g) || (!i && !open.size) ? "open" : "")}><summary data-do="group" data-v="${g}">${g}<span class="q">${num(xs.length)}</span></summary>${open.has(g) || (!i && !open.size) ? html`<div class="list">${xs.map(row)}</div>` : ""}</details>`)}
      <button class="row2" data-do="other"><b>${t("Something else")}</b>${icon.next}</button></div>`;
  },
  async enter(p) { if (theme !== p[0]) open = new Set(); theme = p[0]; filter = ""; S.draw(); try { await ready(); } catch (e) { fail(e); } S.draw(); },
  acts: { filter: (el) => { filter = el.value.trim(); S.draw(); }, group: (el) => { const g = el.dataset.v, d = el.closest("details"); if (d.open) { open.delete(g); if (!open.size) open.add(""); } else open.add(g); d.open = !d.open; S.draw(); }, other: () => { location.hash = "#"; setTimeout(() => $("#q")?.focus(), 80); } },
};

export const nearby = {
  nav: "home",
  render: () => html`${head(t("Teams near you"), S.place?.name || "")}<div class="pad">${chips("km", [[2, t("{km} km", { km: 2 })], [5, t("{km} km", { km: 5 })], [10, t("{km} km", { km: 10 })], [25, t("{km} km", { km: 25 })], [100, t("{km} km", { km: 100 })]], km)}
    <div class="scrollx">${chips("theme", [["", t("Everything")], ...S.things.themes.map((x) => [x, THEME_NAMES()[x]])], picked || "")}</div>
    ${near === null ? waiting() : near.length ? html`<div class="list">${near.map(teamRow)}</div>` : empty(film("together"), t("Nobody yet"), t("Start a team and be the first. Or get an alert when somebody else does."), html`<a class="btn" href="#">${t("Ask for something")}</a><a class="btn plain" href="#alerts">${t("Set an alert")}</a>`)}</div>`,
  async enter() { near = null; S.draw(); if (!(await needPlace())) return void (location.hash = "#"); try { await getKept("/v1/near", { lat: S.place.lat, lon: S.place.lon, cc: S.place.cc, km, theme: picked }, {}, seen); } catch (e) { S.draw(); fail(e); } },
  acts: { km: (el) => { km = +el.dataset.v; nearby.enter(); }, theme: (el) => { picked = el.dataset.v || null; nearby.enter(); } },
};

// First screen: say what you need, see the teams around you, look through everything people buy together.
import { fail, getKept } from "../api.js";
import { left, nameOf, num, t, tn } from "../i18n.js";
import { money } from "../money.js";
import { crowd, film, sticker } from "../scene.js";
import { what } from "../share.js";
import { canListen, listen, stopListening } from "../speech.js";
import { choosePlace, needPlace, S, things, waiting } from "../state.js";
import { $, chips, empty, head, html, icon, toast } from "../ui.js";
import { lang } from "../i18n.js";

let near = null, theme = null, hearing = false, km = 10, picked = null, poll;
const seen = (r) => { near = r.filter((x) => x.ends_at > Date.now() / 1000 - 60); S.draw(); };  // a kept answer may name teams that have ended

export const THEME_NAMES = () => ({ grocery: t("Groceries"), food: t("Food"), home: t("Home help"), appliance: t("Machines and AC"), electronics: t("Phones and TV"), build: t("Building"), furniture: t("Furniture"), utility: t("Internet and power"), fuel: t("Gas and fuel"),
  education: t("School"), fashion: t("Clothes"), beauty: t("Beauty"), health: t("Health"), car: t("Car"), bike: t("Bike"), travel: t("Travel"), hotel: t("Hotels"), event: t("Events"), fun: t("Fun"), pets: t("Pets"), farm: t("Farm"), office: t("Office"), courier: t("Moving"),
  jewellery: t("Jewellery"), rent: t("Renting") });

/** One team in a list. `one` is what one costs now, every fee shared in. */
export const teamRow = (x) => html`<a class="team" href="#t/${x.id}" data-k="${x.id}"><img src="media/s/${x.theme}.webp" alt="" width="64" height="64" loading="lazy">
  <span class="grow"><b>${nameOf(x)}</b><span class="q">${[what(x), x.place, x.km != null && x.km >= 1 ? t("{km} km", { km: num(x.km) }) : ""].filter(Boolean).join(", ")}</span>
  <span class="meter" role="img" aria-label="${t("{n} of {goal}", { n: x.qty, goal: x.goal })}"><i style="width:${Math.min(100, x.qty / x.goal * 100)}%"></i></span><span class="q">${tn(x.people, "1 person", "{n} people")}${x.state === "open" ? html`, ${t("{time} left", { time: left(x.ends_at - Date.now() / 1000) })}` : ""}</span></span>
  <span class="end">${x.me?.pay_minor != null ? html`<b class="num">${money(x.me.pay_minor, x.currency, lang())}</b><span class="q">${t("You pay")}</span>` : x.one != null ? html`<b class="num">${money(x.one, x.currency, lang())}</b><span class="q">${t("each, now")}</span>` : html`<span class="q">${t("no offer yet")}</span>`}</span></a>`;

const examples = () => (S.place?.cc === "IN" || !S.place ? [t("My AC needs a service"), t("25 kg rice"), t("Clean my water tank"), t("School books for class 5")] : [t("Clean my carpets"), t("Faster internet at home"), t("4 car tyres"), t("Paint my house")]);

export const home = {
  nav: "home",
  render: () => html`<div class="wide home"><section class="hero">${film("hero", "film duo")}<div class="bar"><span class="logo">Team Price</span><button class="place" data-do="place">${icon.pin}${S.place?.name || t("Choose your area")}</button>
      <a class="round" href="#news" aria-label="${t("News")}">${icon.bell}${S.me?.unread ? html`<i class="badge">${Math.min(99, S.me.unread)}</i>` : ""}</a></div>
    <h1 tabindex="-1">${t("What do you need?")}</h1>
    <form class="ask" data-submit="find"><input id="q" aria-label="${t("What do you need?")}" placeholder="${canListen() ? t("Say it or type it") : t("Type what you need")}" autocomplete="off" maxlength="300" enterkeyhint="go">
      ${canListen() ? html`<button type="button" data-do="mic" class="${hearing ? "on" : ""}" aria-label="${hearing ? t("Stop listening") : t("Speak")}">${icon.mic}</button>` : ""}<button class="go" aria-label="${t("Find my team")}">${icon.go}</button></form>
    <p class="msg" role="status">${hearing ? t("Listening. Say what you need.") : t("Ask for almost anything: things to buy, work to be done, monthly plans.")}</p>
    <div class="say">${examples().map((x) => html`<button data-do="say" data-v="${x}">${x}</button>`)}</div>${crowd(9, ["appliance", "grocery", "bike", "fuel"])}</section>
    <section class="pad"><div class="line"><h2>${t("Teams near you")}</h2>${S.place ? html`<a class="link" href="#near">${t("See all")}</a>` : ""}</div>
      ${!S.place ? html`<p class="q">${t("Choose your area to see who is already buying together.")}</p><button class="btn plain" data-do="place">${icon.pin}${t("Choose your area")}</button>`
      : near === null ? waiting(2) : near.length ? html`<div class="list">${near.slice(0, 5).map(teamRow)}</div>`
      : html`<div class="note">${t("No open team within {km} km yet. Start the first one: ask for something above, then share it with your neighbours and with shops.", { km })}</div>`}</section>
    <section class="pad"><h2>${t("What people buy together")}</h2><div class="tiles">${S.things.themes.map((x) => html`<a href="#list/${x}"><img src="media/s/${x}.webp" alt="" width="96" height="96" loading="lazy"><b>${THEME_NAMES()[x]}</b></a>`)}</div></section>
    <section class="pad"><a class="film-card" href="#how">${film("how", "film duo")}<span>${icon.play}</span><b>${t("See how it works")}</b></a></section>
    ${S.start?.numbers.orders >= 10 ? html`<section class="pad facts"><p><b class="num">${num(S.start.numbers.orders)}</b> ${t("orders really delivered through Team Price")}</p>${Object.entries(S.start.numbers.saved).slice(0, 1).map(([c, v]) => html`<p><b class="num">${money(v, c, lang())}</b> ${t("really saved")}</p>`)}</section>` : ""}</div>`,
  async enter() {
    this.load(); poll = setInterval(() => document.hidden || this.load(), 60000);
  },
  async load() {
    if (S.place) try { await getKept("/v1/near", { lat: S.place.lat, lon: S.place.lon, cc: S.place.cc, km }, {}, seen); } catch (e) { if (near === null) { S.draw(); fail(e); } }
  },
  leave() { clearInterval(poll); if (hearing) stopListening(); },
  acts: {
    place: async () => { if (await choosePlace()) { near = null; S.draw(); home.load(); } },
    say: (el) => home.go(el.dataset.v),
    find: () => home.go($("#q").value),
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

/** Everything of one kind, to start a team with one tap. */
export const list = {
  nav: "home",
  render: () => html`${head(THEME_NAMES()[theme] || "")}<div class="cover">${film(theme)}${sticker(theme)}</div><div class="pad"><h2>${t("What do you need?")}</h2><div class="list">${things(theme).map((x) => html`<button class="row2" data-do="pick" data-v="${x.code}"><b>${nameOf(x)}</b>${icon.next}</button>`)}
    <button class="row2" data-do="other"><b>${t("Something else")}</b>${icon.next}</button></div></div>`,
  enter(p) { theme = p[0]; S.draw(); },
  acts: { pick: async (el) => { if (await needPlace()) location.hash = "#new/" + el.dataset.v; }, other: () => { location.hash = "#"; setTimeout(() => $("#q")?.focus(), 80); } },
};

export const nearby = {
  nav: "home",
  render: () => html`${head(t("Teams near you"), S.place?.name || "")}<div class="pad">${chips("km", [[2, t("{km} km", { km: 2 })], [5, t("{km} km", { km: 5 })], [10, t("{km} km", { km: 10 })], [25, t("{km} km", { km: 25 })], [100, t("{km} km", { km: 100 })]], km)}
    <div class="scrollx">${chips("theme", [["", t("Everything")], ...S.things.themes.map((x) => [x, THEME_NAMES()[x]])], picked || "")}</div>
    ${near === null ? waiting() : near.length ? html`<div class="list">${near.map(teamRow)}</div>` : empty(crowd(5), t("Nobody yet"), t("Start a team and be the first. Or get an alert when somebody else does."), html`<a class="btn" href="#">${t("Ask for something")}</a><a class="btn plain" href="#alerts">${t("Set an alert")}</a>`)}</div>`,
  async enter() { near = null; S.draw(); if (!(await needPlace())) return void (location.hash = "#"); try { await getKept("/v1/near", { lat: S.place.lat, lon: S.place.lon, cc: S.place.cc, km, theme: picked }, {}, seen); } catch (e) { S.draw(); fail(e); } },
  acts: { km: (el) => { km = +el.dataset.v; nearby.enter(); }, theme: (el) => { picked = el.dataset.v || null; nearby.enter(); } },
};

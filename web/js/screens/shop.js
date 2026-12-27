// The shop's side: a page, teams to offer to, the offer form with exact sums, offers that come by themselves.
import { call, del, fail, get, getKept, put, sayProblem, signedIn, staying } from "../api.js";
import { ago, clock, day, lang, left, nameOf, num, t, THEME_NAMES, tn } from "../i18n.js";
import { money, parseMoney, plain, quote, sizeOf, whole } from "../money.js";
import { ready } from "../research.js";
import { film } from "../scene.js";
import { sizeText, slotText, what } from "../share.js";
import { choosePlace, needMe, S, setMe, pickThing, thing, waiting } from "../state.js";
import { $, ask, busy, chips, empty, head, html, icon, raw, stars, swap, toast, typed } from "../ui.js";
import { UNITS } from "./ask.js";
import { teamRow } from "./home.js";
import * as teamScreen from "./team.js";

// ---------------------------------------------------------------- the page of my shop
let data = null, e = null;
const reachChips = (v) => chips("s-reach", [[5, t("{km} km", { km: 5 })], [10, t("{km} km", { km: 10 })], [25, t("{km} km", { km: 25 })], [100, t("{km} km", { km: 100 })], [0, t("The whole country")]], v);

export const shop = {
  nav: "me",
  render() {
    if (!S.me?.shop) return html`<div class="wide two"><section class="cover tall">${film("shop")}<div><h1 tabindex="-1">${t("Get many customers at once")}</h1><p>${t("Teams of neighbours ask for one price. You offer once, serve them together, and get paid directly by them.")}</p></div></section>
      <div class="pad"><ul class="ok"><li>${icon.tick}<span>${t("Free: no fee, no commission, no contract")}</span></li><li>${icon.tick}<span>${t("You set the price for 5, 10 or 50 people")}</span></li><li>${icon.tick}<span>${t("Keep a secret lowest price: the app bids for you, never below it")}</span></li><li>${icon.tick}<span>${t("Customers come with a code, so you know they are real")}</span></li></ul><div class="foot"><a class="btn" href="#shop/edit">${t("Add my shop")}</a></div></div></div>`;
    if (!data) return html`${head(S.me.shop.name)}<div class="pad">${waiting(2)}</div>`;
    const s = data.shop, act = data.offered.filter((o) => ["open", "deciding"].includes(o.state) || o.to_serve), old = data.offered.filter((o) => !act.includes(o));
    return html`<header class="top"><div><h1 tabindex="-1">${s.name}</h1><p>${[s.reviews ? `${s.stars.toFixed(1)} ${tn(s.reviews, "star average, 1 buyer", "stars, {n} buyers")}` : t("No ratings yet"), s.place].join(", ")}</p>${s.status === "held" ? html`<p class="v high">${icon.warn}<b>${sayProblem({ code: "shop_held" })}</b></p>` : ""}</div><a class="round" href="#shop/edit" aria-label="${t("Change my shop")}">${icon.edit}</a></header>
      <div class="wide two"><div class="left pad">${data.orders ? html`<div class="facts"><p><b class="num">${num(data.orders)}</b> ${t("orders served")}</p><p><b class="num">${money(data.money, s.currency, lang())}</b> ${t("earned with teams")}</p></div>` : ""}
      <h2>${t("My offers")}</h2>${act.length ? html`<div class="list">${act.map((o) => html`${teamRow(o)}${o.to_serve ? html`<p class="v good">${icon.tick}<b>${tn(o.to_serve, "1 customer to serve", "{n} customers to serve")}</b></p>` : o.state === "deciding" ? html`<p class="q">${t("The team is deciding")}</p>` : ""}`)}</div>` : html`<p class="q">${t("You have no open offers.")}</p>`}
      <h2>${t("Offers that come by themselves")}</h2><p class="q">${t("Write your team prices once. Every new team for it gets your offer in the same second.")}</p><div class="list">${data.usual.map((u) => html`<div class="row2"><span class="grow"><b>${nameOf(u)}</b><span class="q">${[sizeText(u.unit, u.size), u.tiers.map(([n, p]) => `${num(n)}+: ${money(p, s.currency, lang())}`).join(", ")].filter(Boolean).join(" · ")}</span></span><button class="round" data-do="drop" data-v="${u.id}" aria-label="${t("Remove")}">${icon.trash}</button></div>`)}</div><a class="btn plain" href="#shop/usual">${icon.plus}${t("Add team prices")}</a></div>
      <div class="right pad"><h2>${t("Teams looking for you")}</h2>${data.fresh.length ? html`<div class="list">${data.fresh.map((x) => html`${teamRow(x)}<a class="btn sun small" href="#t/${x.id}/offer">${t("Make an offer")}</a>`)}</div>` : empty(film("barista"), t("No new team right now"), t("You get a message when neighbours want something you sell. Tell your customers to start a team."))}
      ${old.length ? html`<h2>${t("Earlier")}</h2><div class="list">${old.slice(0, 20).map((x) => html`<a class="row2" href="#t/${x.id}"><span class="grow"><b>${nameOf(x)}</b><span class="q">${x.offer_state === "won" ? t("You won this one") : x.offer_state === "withdrawn" ? t("Taken back") : t("Another shop won, or the team ended")}</span></span>${icon.next}</a>`)}</div>` : ""}</div></div>`;
  },
  async enter() { data = null; S.draw(); if (signedIn() && (!S.me || S.me.shop)) try { await getKept("/v1/shop", null, {}, (r) => { data = r; setMe({ ...S.me, shop: data.shop }); S.draw(); }); return; } catch (x) { if (x.code === "no_shop") setMe({ ...S.me, shop: null }); else fail(x); } S.draw(); },
  acts: { drop: async (el) => { if (await ask(t("Remove these team prices?"), t("Offers you already made stay as they are."), t("Remove"))) try { data = await del("/v1/shop/usual/" + el.dataset.v); S.draw(); } catch (x) { fail(x); } } },
};

export const editShop = {
  nav: "me",
  render: () => !e ? "" : html`${head(S.me?.shop ? t("Change my shop") : t("Add my shop"))}<form class="pad narrow" data-submit="s-save"><div class="field"><label for="s-name">${t("Name of the shop or business")}</label><input id="s-name" maxlength="60" required value="${e.name}"></div>
    <div class="field"><label for="s-phone">${t("Phone, with country code")}</label><input id="s-phone" type="tel" autocomplete="tel" required value="${e.phone}" placeholder="+91 98765 43210"><small>${t("Only customers who are booked with you see it.")}</small></div>
    <p class="lab">${t("What do you sell or do?")}</p><div class="pick">${Object.entries(THEME_NAMES()).map(([k, v]) => html`<button type="button" data-do="s-kind" data-v="${k}" aria-pressed="${e.kinds.includes(k)}">${v}</button>`)}</div>
    <p class="lab">${t("Where is it?")}</p><button type="button" class="btn plain" data-do="s-place">${icon.pin}${e.place ? `${e.place.name}, ${e.place.label || e.place.cc}` : t("Choose the area")}</button>
    <p class="lab">${t("How far do you deliver or travel?")}</p>${reachChips(e.reach)}
    <div class="field"><label for="s-about">${t("What should buyers know?")}</label><textarea id="s-about" maxlength="400" rows="3" placeholder="${t("Since when, brands, guarantee, opening hours")}">${e.about}</textarea></div>
    <label class="check"><input type="checkbox" id="s-ok" required ${raw(S.me?.shop ? "checked" : "")}><span>${t("This is my business, and I will keep every price I offer here.")}</span></label>
    <button class="btn">${t("Save")}</button>${S.me?.shop ? html`<button type="button" class="link" data-do="s-close">${t("Remove my shop")}</button>` : ""}</form>`,
  async enter() { if (!(await needMe())) return void S.back(); const s = S.me?.shop; e = { name: s?.name || "", phone: s?.phone || "", kinds: s?.kinds || [], about: s?.about || "", reach: s?.reach_km ?? 10, place: s ? { name: s.place, label: "", cc: s.cc, lat: s.lat, lon: s.lon } : S.place }; S.draw(); },
  acts: {
    "s-kind": (el) => { read(); const v = el.dataset.v; e.kinds = e.kinds.includes(v) ? e.kinds.filter((k) => k !== v) : [...e.kinds, v]; S.draw(); }, "s-reach": (el) => { read(); e.reach = +el.dataset.v; S.draw(); },
    "s-place": async () => { read(); const had = S.place, p = await choosePlace(t("Where is your shop?"), !had); if (p) { e.place = p; S.draw(); } },
    "s-save": async (form) => { read(); if (!e.kinds.length) return toast(t("Choose what you sell."), true); if (!e.place) return toast(t("Choose the area."), true); const b = $(".btn:not(.plain)", form); busy(b, true); const here = staying(); try { const p = e.place; const s = await put("/v1/shop", { name: e.name, phone: e.phone, kinds: e.kinds, about: e.about, reach_km: e.reach, place: { name: p.name, label: p.label || "", cc: p.cc, lat: p.lat, lon: p.lon } }); setMe({ ...S.me, shop: s }); toast(t("Your shop is ready.")); const back = sessionStorage.getItem("tp.back"); sessionStorage.removeItem("tp.back"); if (here()) swap(back || "#shop"); } catch (x) { fail(x); } finally { busy(b, false); } },
    "s-close": async () => { if (await ask(t("Remove my shop?"), t("Your open offers are taken back. Ratings stay, without your phone number."), t("Remove my shop"))) try { await del("/v1/shop"); setMe({ ...S.me, shop: null }); location.hash = "#shop"; } catch (x) { fail(x); } },
  },
};
const read = () => { for (const k of ["name", "phone", "about"]) e[k] = typed("s-" + k) ?? e[k]; };

// ---------------------------------------------------------------- the offer form, for one team or for every team
let f = null, x = null, usual = false, note = "";
const C = () => (usual ? S.me.shop.currency : x.currency), M = (v) => money(v, C(), lang());
const blank = () => ({ tiers: [{ n: "1", p: "" }, { n: "5", p: "" }, { n: "10", p: "" }], fees: [], includes: "", slots: [], pay: "after", min: "1", max: "", floor: "", people: 10, code: "", unit: "piece", size: "1", d: "", a: "09:00", b: "12:00", own: "" });
function build() {
  const bad = (text, id) => { note = text; return { bad: id || true }; };
  const tiers = [];
  for (const [i, r] of f.tiers.entries()) {
    if (!r.p.trim() && (i || f.tiers.length === 1 || !r.n.trim())) { if (i) continue; return bad(t("Write your price for one."), "p0"); }
    const n = whole(r.n), p = parseMoney(r.p, C());
    if (!Number.isInteger(n) || n < 1) return bad(t("Check the number of people in step {n}.", { n: i + 1 }), "n" + i);
    if (!p) return bad(i ? t("Check the price in step {n}.", { n: i + 1 }) : t("Write your price for one."), "p" + i);
    tiers.push([n, p]);
  }
  for (let i = 1; i < tiers.length; i++) { if (tiers[i][0] <= tiers[i - 1][0]) return bad(t("Every step needs more people than the one before."), "n" + i); if (tiers[i][1] > tiers[i - 1][1]) return bad(t("The price cannot go up when more people buy."), "p" + i); }
  if (tiers[0][0] !== 1) return bad(t("The first price must start at 1."), "n0");
  const fees = [];
  for (const [i, r] of f.fees.entries()) { if (!r.p.trim() && !r.l.trim()) continue; const v = parseMoney(r.p, C()); if (!r.l.trim() || v == null) return bad(t("Give every extra cost a name and a price."), "l" + i); if (v) fees.push([r.l.trim(), v, r.per]); }
  const last = tiers.at(-1)[1], floor = f.floor.trim() ? parseMoney(f.floor, C()) : last;
  if (!floor || floor > last) return bad(t("Your secret lowest price must not be above your best price, {price}.", { price: M(last) }), "floor");
  const min = f.min.trim() ? whole(f.min) : 1, max = f.max.trim() ? whole(f.max) : null;
  if (!Number.isInteger(min) || min < 1 || (max !== null && (!Number.isInteger(max) || max < min))) return bad(t("Check the least and the most you can take."), "max");
  const over = max && tiers.some(([n]) => n > max) ? f.tiers.findIndex((r) => r.p.trim() && whole(r.n) > max) : -1; // a price nobody could ever get
  if (over > 0) return bad(t("Check the number of people in step {n}.", { n: over + 1 }), "n" + over);
  note = "";
  return { tiers, fees, includes: f.includes, slots: f.slots, pay_when: f.pay, min_qty: min, max_qty: max, max_cut: last - floor };
}
function sums(o) {
  if (o.bad) return html`<p class="v high">${icon.warn}<b>${note}</b></p>`;
  const qtys = usual ? Array(f.people).fill(1) : null, n = usual ? f.people : Math.max(1, x.qty), people = usual ? f.people : Math.max(1, x.people);
  const q = qtys ? quote(o, qtys) : quote(o, Array.from({ length: people }, (_, i) => Math.floor(n / people) + (i < n % people ? 1 : 0))), one = Math.ceil(q.total / q.qty), beat = x?.shop?.to_beat;
  return html`<div class="sums"><p>${tn(people, "With 1 buyer now:", "With {n} buyers now:")}</p><dl><dt>${t("You get in all")}</dt><dd class="num">${M(q.total)}</dd><dt>${t("One costs, all in")}</dt><dd>${M(one)}</dd>${o.max_cut ? html`<dt>${t("The app may go down to, for one")}</dt><dd>${M(q.unit - o.max_cut)} ${icon.lock}</dd>` : ""}</dl>
    ${usual ? "" : beat && !beat.mine ? html`<p class="v ${q.total < beat.total ? "good" : "high"}">${q.total < beat.total ? icon.tick : icon.warn}<b>${q.total < beat.total ? t("Lower than the best offer now ({price} in all)", { price: M(beat.total) }) : t("The best offer now is {price} in all", { price: M(beat.total) })}</b></p>` : ""}</div>`;
}
const pull = () => { if (!f) return; f.tiers.forEach((r, i) => { r.n = typed("o-n" + i) ?? r.n; r.p = typed("o-p" + i) ?? r.p; }); f.fees.forEach((r, i) => { r.l = typed("o-l" + i) ?? r.l; r.p = typed("o-f" + i) ?? r.p; r.per = typed("o-per" + i) ?? r.per; }); for (const k of ["includes", "min", "max", "floor", "d", "a", "b", "own", "size", "unit"]) f[k] = typed("o-" + k) ?? f[k]; };
const locked = () => !!(x?.shop?.offer) && !usual;

export const offer = {
  nav: "me",
  render() {
    if (!f) return html`${head(t("My offer"))}<div class="pad"><div class="wait"></div></div>`;
    const o = build(), it = usual ? thing(f.code) : x;
    return html`${head(usual ? t("My team prices") : t("My offer"), usual ? "" : [nameOf(x), what(x), x.place].filter(Boolean).join(", "))}<form class="wide two" data-submit="o-send" data-in="o-any" data-change="o-any"><div class="left pad">
      ${usual ? html`<p class="lab">${t("For what?")}</p>${f.code ? html`<div class="row2"><b class="grow">${nameOf(it)}</b><button type="button" class="link" data-do="o-code" data-v="">${t("Change")}</button></div>
        <div class="pair"><input id="o-size" inputmode="decimal" value="${f.size}" aria-label="${t("Size")}"><select id="o-unit" aria-label="${t("Unit")}">${Object.entries(UNITS()).map(([k, v]) => html`<option value="${k}" ${raw(k === f.unit ? "selected" : "")}>${v}</option>`)}</select></div>` : html`<button type="button" class="btn plain" data-do="o-pick">${icon.search}${t("Search a thing or a service")}</button>`}`
        : html`<p>${[tn(x.people, "1 person", "{n} people"), x.qty > x.people ? t("{qty} altogether.", { qty: num(x.qty) }).replace(/[.。।။។።]$/, "") : "", `${t("{time} left", { time: left(x.ends_at - Date.now() / 1000) })} (${day(x.ends_at)}, ${clock(x.ends_at)})`].filter(Boolean).join(", ")}</p>`}
      <h2>${t("Price for one")}</h2><p class="q">${locked() ? t("A price can only go down now.") : t("Lower for more people. This is what wins teams.")}</p>
      <div class="steps">${f.tiers.map((r, i) => html`<div class="stepline" data-k="t${i}"><span>${t("from")}</span><input id="o-n${i}" class="n" inputmode="numeric" value="${r.n}" ${raw(i ? "" : "readonly")} aria-label="${t("From how many")}"><div class="money"><input id="o-p${i}" inputmode="decimal" value="${r.p}" autocomplete="off" aria-label="${t("Price for one")}"><span>${C()}</span></div>${i ? html`<button type="button" class="round" data-do="o-less" data-v="${i}" aria-label="${t("Remove")}">${icon.close}</button>` : html`<span class="round"></span>`}</div>`)}</div>${f.tiers.length < 8 ? html`<button type="button" class="link" data-do="o-more">${icon.plus}${t("Another step")}</button>` : ""}
      <h2>${t("Your secret lowest price")}</h2><div class="field"><div class="money"><input id="o-floor" inputmode="decimal" autocomplete="off" value="${f.floor}" placeholder="${o.tiers ? plain(o.tiers.at(-1)[1], C()) : ""}" aria-label="${t("Your secret lowest price")}"><span>${C()}</span></div><small>${icon.lock}${t("Nobody sees it. If another shop is cheaper, the app lowers your price step by step, never below this.")}</small></div>
      <h2>${t("Extra costs")}</h2><p class="q">${t("Visit, delivery, fitting. Buyers see every one, and the comparison counts them.")}</p>${f.fees.map((r, i) => html`<div class="feeline" data-k="f${i}"><input id="o-l${i}" maxlength="40" value="${r.l}" placeholder="${t("What for?")}" aria-label="${t("What for?")}"><div class="money"><input id="o-f${i}" inputmode="decimal" value="${r.p}" aria-label="${t("Price")}"><span>${C()}</span></div><select id="o-per${i}" aria-label="${t("Per")}">${[["unit", t("each")], ["person", t("per person")], ["team", t("for the whole team")]].map(([k, v]) => html`<option value="${k}" ${raw(k === r.per ? "selected" : "")}>${v}</option>`)}</select><button type="button" class="round" data-do="o-nofee" data-v="${i}" aria-label="${t("Remove")}">${icon.close}</button></div>`)}${f.fees.length < 6 ? html`<button type="button" class="link" data-do="o-fee">${icon.plus}${t("Add a cost")}</button>` : ""}</div>
      <div class="right pad"><h2>${t("What do they get?")}</h2><div class="field"><textarea id="o-includes" rows="3" maxlength="400" placeholder="${t("Brand, work steps, guarantee")}" aria-label="${t("What do they get?")}">${f.includes}</textarea></div>
      <p class="lab">${t("When do they pay you?")}</p>${chips("o-pay", [["after", t("After the work")], ["delivery", t("When they get it")], ["monthly", t("Every month")], ["before", t("Before")]], f.pay)}
      ${usual ? "" : html`<p class="lab">${t("Times they can choose")}</p>${f.slots.length ? html`<ul class="slots">${f.slots.map((s, i) => html`<li>${slotText(s)}<button type="button" class="round" data-do="o-noslot" data-v="${i}" aria-label="${t("Remove")}">${icon.close}</button></li>`)}</ul>` : ""}<div class="when"><input type="date" id="o-d" value="${f.d}" aria-label="${t("Day")}"><input type="time" id="o-a" value="${f.a}" aria-label="${t("From")}"><input type="time" id="o-b" value="${f.b}" aria-label="${t("Until")}"><button type="button" class="btn plain small" data-do="o-slot">${t("Add")}</button></div><div class="when own"><input id="o-own" maxlength="60" value="${f.own}" placeholder="${t("Or in your words: delivery within 3 days")}" aria-label="${t("Time in your own words")}"><button type="button" class="btn plain small" data-do="o-slot2">${t("Add")}</button></div>`}
      <p class="lab">${t("How many can you take?")}</p><div class="pair"><label>${t("At least")}<input id="o-min" inputmode="numeric" value="${f.min}"></label><label>${t("At most")}<input id="o-max" inputmode="numeric" value="${f.max}" placeholder="${t("no limit")}"></label></div>
      ${usual ? html`<p class="lab">${t("Try it with this many buyers")}</p>${chips("o-try", [1, 5, 10, 20, 50].map((n) => [n, num(n)]), f.people)}` : ""}<div id="o-sums">${sums(o)}</div>
      <div class="foot"><button class="btn">${usual ? t("Save my team prices") : locked() ? t("Send the lower price") : t("Send my offer")}</button><p class="q">${t("You promise to keep this price for the team.")}</p></div></div></form>`;
  },
  async enter(p, route) {
    const here = staying();
    ready().then(() => S.draw(), () => {}); usual = route === "usual"; f = null; x = null; S.draw();
    if (!usual) { try { const r = await get("/v1/teams/" + p[0]); if (!here()) return; x = r; teamScreen.refresh(x); } catch (z) { fail(z); if (here()) location.hash = "#"; return; } }
    if (!S.me?.shop) { sessionStorage.setItem("tp.back", location.hash); toast(t("Add your shop first. It takes one minute and is free.")); return void swap("#shop/edit"); }
    if (!usual && !x.shop?.can_offer) { toast(x.shop ? sayWhy(x.shop.why) : "", true); return void swap("#t/" + x.id); }
    f = blank(); const o = x?.shop?.offer;
    if (o) f = { ...f, tiers: o.tiers.map(([n, v]) => ({ n: String(n), p: plain(v, C()) })), fees: o.fees.map(([l, v, per]) => ({ l, p: plain(v, C()), per })), includes: o.includes, slots: o.slots, pay: o.pay_when, min: String(o.min_qty), max: o.max_qty ? String(o.max_qty) : "", floor: o.max_cut ? plain(o.tiers.at(-1)[1] - o.max_cut, C()) : "" };
    else if (x) f.pay = x.kind === "goods" ? "delivery" : x.kind === "monthly" ? "monthly" : "after";
    S.draw();
  },
  acts: {
    "o-any": () => { pull(); const o = build(); const el = $("#o-sums"); if (el) el.innerHTML = String(sums(o)); const fl = $("#o-floor"); if (fl) fl.placeholder = o.tiers ? plain(o.tiers.at(-1)[1], C()) : ""; },
    "o-more": () => { pull(); const n = whole(f.tiers.at(-1).n) || 1; f.tiers.push({ n: String(n < 5 ? 5 : n < 10 ? 10 : n * 2), p: "" }); S.draw(); }, "o-less": (el) => { pull(); f.tiers.splice(+el.dataset.v, 1); S.draw(); },
    "o-fee": () => { pull(); f.fees.push({ l: "", p: "", per: "person" }); S.draw(); }, "o-nofee": (el) => { pull(); f.fees.splice(+el.dataset.v, 1); S.draw(); },
    "o-pay": (el) => { pull(); f.pay = el.dataset.v; S.draw(); }, "o-try": (el) => { pull(); f.people = +el.dataset.v; S.draw(); },
    "o-slot": () => { pull(); if (!f.d || !f.a || !f.b || f.b <= f.a) return toast(t("Choose a day, and a start before the end."), true); if (new Date(`${f.d}T${f.b}`) < new Date()) return toast(t("This time is over already."), true); add(`${f.d}T${f.a}/${f.b}`); },
    "o-slot2": () => { pull(); if (f.own.trim()) { add(f.own.trim()); f.own = $("#o-own").value = ""; S.draw(); } }, "o-noslot": (el) => { pull(); f.slots.splice(+el.dataset.v, 1); S.draw(); },
    "o-pick": async () => { pull(); const v = await pickThing(S.me.shop.kinds, t("For what?")); if (v) offer.acts["o-code"]({ dataset: { v } }); },
    "o-code": (el) => { pull(); f.code = el.dataset.v; const k = thing(f.code); if (k) { f.unit = k.unit; f.size = k.size; f.pay = k.kind === "goods" ? "delivery" : k.kind === "monthly" ? "monthly" : "after"; } S.draw(); },
    "o-send": async (form) => {
      pull(); const o = build(); if (usual && !f.code) return toast(t("Choose what these prices are for."), true);
      const size = usual && sizeOf(f.size); if (size === null) { toast(sayProblem({ code: "size" }), true); return $("#o-size")?.focus(); }
      if (o.bad) { S.draw(); toast(note, true); return $("#o-" + o.bad)?.focus(); }
      const b = $(".foot .btn", form), here = staying(); busy(b, true);
      try {
        if (usual) { await call("POST", "/v1/shop/usual", { body: { ...o, slots: [], code: f.code, unit: f.unit, size } }); toast(t("Saved. Fitting teams get your offer now.")); if (here()) swap("#shop"); }
        else { const to = x.id, r = await put(`/v1/teams/${to}/offer`, o); toast(t("Your offer is in.")); if (here()) { teamScreen.refresh(r); swap("#t/" + to); } }
      } catch (z) { fail(z); } finally { busy(b, false); }
    },
  },
};
const add = (s) => { if (!f.slots.includes(s) && f.slots.length < 8) f.slots.push(s); S.draw(); };
const sayWhy = (c) => ({ own_team: t("You are a buyer in this team, so your shop cannot make an offer."), other_currency: t("This team pays in another currency than your shop."), withdrawn_before: t("You took your offer back. You cannot offer again in this team."), too_late: t("Too late: this team has already moved on.") })[c] || "";

// ---------------------------------------------------------------- any shop, as buyers see it
let seen = null;
export const shopPage = {
  nav: "home",
  render: () => !seen ? html`${head(t("Shop"))}<div class="pad">${waiting(1)}</div>` : html`${head(seen.name, seen.place)}<div class="cover">${film(seen.kinds[0])}</div><div class="pad"><div class="facts"><p>${seen.reviews ? html`<b class="num">${seen.stars.toFixed(1)}</b> ${tn(seen.reviews, "star average, 1 buyer", "stars, {n} buyers")}` : html`<b class="num">0</b> ${t("ratings so far")}`}</p>${seen.reviews ? html`<p><b class="num">${seen.as_agreed}/${seen.reviews}</b> ${t("say the price was exactly as agreed")}</p>` : ""}<p><b class="num">${num(seen.served)}</b> ${t("team orders served")}</p></div>
    ${seen.about ? html`<p class="lines">${seen.about}</p>` : ""}<p class="q">${t("Here since {date}. Ratings come only from people who really bought here.", { date: day(seen.since) })}</p>${seen.words.length ? html`<h2>${t("What buyers say")}</h2><ul class="people">${seen.words.map((w) => html`<li><div class="line"><b>${w.name}</b>${stars(w.stars)}</div>${w.words ? html`<p>${w.words}</p>` : ""}<p class="q">${w.title}, ${ago(Date.now() / 1000 - w.reviewed_at)}${w.as_agreed ? "" : html`. <b>${t("Price not as agreed")}</b>`}</p></li>`)}</ul>` : ""}</div>`,
  async enter(p) { const here = staying(); seen = null; S.draw(); try { await getKept("/v1/shops/" + p[0], null, {}, (r) => { if (here()) { seen = r; S.draw(); } }); } catch (z) { fail(z); if (here() && z.status === 404) S.back(); else S.draw(); } },
  acts: {},
};

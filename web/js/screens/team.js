// One team, from the first member to the review. The server sends every number; this file only shows them.
import { call, del, fail, get, getKept, link, post, remember, sayProblem, signedIn, staying, store } from "../api.js";
import { fair, online } from "../fair.js";
import { ago, left, lang, nameOf, num, t, tn } from "../i18n.js";
import { money, parseMoney, plain } from "../money.js";
import { chart, film, prices, scene, thumb } from "../scene.js";
import { calendar, copy, counted, each, friendText, looksOn, poster, qrPath, sharePoster, shareText, shopText, slotText, slotTimes, teamLink, what, whatsapp } from "../share.js";
import { shopKinds } from "../needs.js";
import { ready, wiki } from "../research.js";
import { among, around, look, second } from "../shops.js";
import { needMe, needPlace, S, waiting } from "../state.js";
import { tip, tipActs } from "./guide.js";
import { $, ask, busy, chips, empty, head, html, icon, raw, sheet, stars, stepper, toast, typed } from "../ui.js";

let id = null, x = null, on = false, timer = null, quietFor = 0, skew = 0, web = null, shops = null, pick = {}, tel = null, gone = null, rate = {};
const m = (v) => money(v, x.currency, lang());
const nowSec = () => Date.now() / 1000 + skew;
const PAY = () => ({ after: t("You pay the shop after the work is done"), delivery: t("You pay the shop when you get your order"), monthly: t("You pay the shop every month"), before: t("The shop wants the money before. Meet the shop first and ask for a receipt") });
const best = () => x.offers.find((o) => o.id === x.best);
const myQty = () => x.me?.qty || 1;

/** old: a kept answer. It says nothing about the time now, and it may be from before the person joined. */
function take(r, old = false) {
  if (r.now && !old) skew = r.now - Date.now() / 1000;
  if (r.same || r.id !== id || (x?.id === id && r.version < x.version)) return;
  const before = x; x = r;
  if (before?.id === x.id && before.offers.length && x.offers.length && best()?.mine != null && best().total < before.offers.find((o) => o.id === before.best)?.total && x.qty === before.qty) toast(t("The price just fell to {price}", { price: m(best().mine) }));
  if (x.state === "deciding" && x.me?.answer !== "yes" && pick.for === x.best && pick.most && !x.me?.choices?.some((c) => c.pay === pick.most)) { pick.most = x.me?.choices?.[0]?.pay; toast(sayProblem({ code: "price_changed" }), true); }
  if (x.state === "deciding" && pick.for !== x.best) pick = { for: x.best, most: x.me?.answer === "yes" ? x.me.most_minor : x.me?.choices?.[0]?.pay, slot: x.me?.slot || best()?.slots[0] || "", contact: x.me?.contact || store.get("contact") || "" };
  if (x.in_it && ["booked", "done"].includes(x.state) && x.me.state === "booked" && !tel) { const mine = id; getKept(`/v1/teams/${id}/contact`, null, {}, (r) => { if (mine === id) { tel = r; S.draw(); } }).catch(() => {}); }
  S.draw();
  if (before?.id === x.id && before.state !== x.state) scrollTo({ top: 0 }); // the deciding or the ticket is up there
}
async function load() {
  const asked = id;
  try { await getKept("/v1/teams/" + id, { v: x?.id === id ? x.version : null }, { wait: x ? 20 : 75 }, (r, old) => { if (asked !== id) return; quietFor = r.same ? quietFor + 1 : 0; take(r, old); S.draw(); }); }
  catch (e) { if (!x && asked === id) { if (e.status === 404) gone = e.code; S.draw(); if (!gone) fail(e); } }
}
function again() {
  clearTimeout(timer);
  if (!on || gone === "no_team" || gone === "not_found") return;
  timer = setTimeout(async () => { if (!document.hidden) await load(); again(); }, quietFor > 24 ? 20000 : quietFor > 8 ? 9000 : 4500);
}
async function act(what, el, done) { busy(el, true); try { const r = await what(); if (r.id) remember("/v1/teams/" + r.id, r); take(r); quietFor = 0; again(); if (done) toast(done); return true; } catch (e) { fail(e); if (e.code === "price_changed") { pick = {}; x.version = 0; } if (["price_changed", "too_late"].includes(e.code)) load(); return false; } finally { busy(el, false); } }

// ---------------------------------------------------------------- parts
const ladder = (o) => html`<ol class="tiers">${o.tiers.map(([n, p], i) => { const till = o.tiers[i + 1]?.[0] - 1, q = counted(x), now = q >= n && !(q > till); return html`<li class="${now ? "on" : ""}"><b class="num">${m(p)}</b><span>${till === n ? num(n) : till ? `${num(n)}–${num(till)}` : t("{n} or more", { n: num(n) })}</span></li>`; })}</ol>`;
const per = () => ({ unit: t("each"), person: t("per person"), team: t("for the whole team") });

/** The sum, step by step, exactly as the server made it. */
function sum(o) {
  if (!x.qty) return "";
  if (looksOn(x) || o.mine == null) { // a shop, or somebody without a part in the deal: what the team pays, not what one more buyer would
    const n = { unit: x.qty, person: x.people, team: 1 }, all = [[`${num(x.qty)} × ${m(o.unit)}`, o.unit * x.qty], ...o.fees.map(([label, fee, p]) => [n[p] === 1 ? label : `${label}, ${num(n[p])} × ${m(fee)}`, fee * n[p]])];
    return html`<table class="sum"><tbody>${all.map(([a, v]) => html`<tr><td>${a}</td><td>${m(v)}</td></tr>`)}<tr class="all"><td>${t("The whole team, {n} ordered", { n: num(x.qty) })}</td><td>${m(o.total)}</td></tr></tbody></table>`;
  }
  const q = counted(x), mine = myQty(), rows = [[`${num(mine)} × ${m(o.unit)}`, o.unit * mine]];
  let rest = o.mine - o.unit * mine;
  for (const [label, fee, p] of o.fees) if (p !== "team") { const v = p === "unit" ? fee * mine : fee; rows.push([`${label} (${per()[p]})`, v]); rest -= v; }
  const shared = o.fees.filter((f) => f[2] === "team");
  if (shared.length) rows.push([t("{name}: your part of {all}", { name: shared.map((f) => f[0]).join(", "), all: m(shared.reduce((a, f) => a + f[1], 0)) }), rest]);
  return html`<table class="sum"><tbody>${rows.map(([a, v]) => html`<tr><td>${a}</td><td>${m(v)}</td></tr>`)}<tr class="all"><td>${t("You pay in all")}</td><td>${m(o.mine)}</td></tr><tr><td class="q">${t("The whole team, {n} ordered", { n: num(q) })}</td><td class="q">${m(o.total)}</td></tr></tbody></table>`;
}
function offer(o, i) {
  const first = o.id === x.best, on = x.state === "open", voted = x.me?.vote === o.id, max = Math.max(...x.offers.map((k) => k.total));
  return html`<li class="offer ${first ? "first" : ""} ${o.state === "lost" ? "lost" : ""}" data-k="${o.id}"><div class="line"><a href="#s/${o.shop.id}"><b>${o.shop.name}</b> ${o.shop.reviews ? stars(o.shop.stars) : html`<span class="q">${t("new here")}</span>`}</a><b class="num">${m(o.mine ?? each(x, o))}</b></div>
    <div class="bar" aria-hidden="true"><i style="width:${max ? (o.total / max * 100).toFixed(1) : 0}%"></i></div>
    <p class="q">${first && on ? html`<b class="tag">${t("Best now")}</b> ` : ""}${[myQty() > 1 && o.mine != null ? t("for your {n}, everything included", { n: myQty() }) : t("everything included"), o.lowered ? t("{money} lower than at first", { money: m(o.lowered) }) : "", o.votes ? tn(o.votes, "1 vote", "{n} votes") : ""].filter(Boolean).join(", ")}</p>
    ${!o.fits && (on || x.state === "deciding") ? html`<p class="v high">${icon.warn}<b>${x.qty < o.min_qty ? t("Only from {n} on", { n: o.min_qty }) : t("Has room for {n} only", { n: o.max_qty })}</b></p>` : ""}
    <details ${raw(first && x.state !== "done" ? "open" : "")}><summary>${t("What you get")}</summary>${ladder(o)}${o.includes ? html`<p class="lines">${o.includes}</p>` : html`<p class="q">${t("The shop wrote nothing about what is included. Ask in the chat.")}</p>`}<p class="q">${PAY()[o.pay_when]}.</p>${o.slots.length ? html`<p class="q">${t("Times:")} ${o.slots.map(slotText).join(" · ")}</p>` : ""}${sum(o)}
      ${on && x.in_it && x.offers.length > 1 ? html`<button class="btn plain small" data-do="vote" data-v="${voted ? "" : o.id}">${voted ? icon.tick : ""}${voted ? t("You want this shop") : t("I want this shop")}</button>` : ""}<button class="link" data-do="report" data-kind="shop" data-v="${o.shop.id}">${t("Report this shop")}</button></details></li>`;
}
const why = () => ({ no_offer: t("No shop made an offer in time."), too_few: t("The team was too small for the offers."), too_few_yes: t("Too few people said yes."), starter: t("The person who started the team ended it."), empty: t("Everybody left."), shop_left: t("The shop closed its page.") });

function top() {
  const b = best(), open = x.state === "open";
  if (["booked", "done"].includes(x.state) && x.me?.state === "booked") return ticket();
  if (["failed", "cancelled"].includes(x.state) || (["booked", "done"].includes(x.state) && !x.shop?.customers))
    return html`<section class="over">${film(x.theme)}<div><h2>${x.state === "failed" || x.state === "cancelled" ? t("This team has ended") : x.me ? t("You are not in this deal") : t("This team has made its deal")}</h2><p>${why()[x.why] || (x.me?.state === "out" ? t("You said no, did not answer, or the price went over what you agreed to.") : t("Start your own for the same thing."))}</p><a class="btn sun" href="#again/${x.id}">${t("Start it again")}</a></div></section>`;
  const price = b ? m(b.mine ?? each(x, b)) : t("No offer yet");
  return html`${scene({ theme: x.theme, photo: wiki(x, S.draw), people: x.people, goal: x.goal, price, small: !b ? t("shops can offer") : b.mine == null || looksOn(x) ? t("one costs now, all in") : myQty() > 1 ? t("you pay now for {n}", { n: myQty() }) : x.in_it ? t("you pay now, all in") : t("you would pay now, all in") })}
    <div class="pad countline"><p class="count"><b class="num">${num(x.qty)}</b><span>${x.qty !== x.people ? t("of {goal} wanted, by {n} people", { goal: num(x.goal), n: num(x.people) }) : t("of {goal} people", { goal: num(x.goal) })}</span></p>
    ${!open && x.state !== "deciding" ? "" : html`<p class="time">${icon.clock}<span>${open ? t("{time} left", { time: left(x.ends_at - nowSec()) }) : t("Answer within {time}", { time: left(x.decide_until - nowSec()) })}</span></p>`}
    ${x.next && open ? html`<p class="nextstep">${tn(x.next.more, "1 more and one costs {price}", "{n} more and one costs {price}", { price: m(x.next.unit) })}</p>` : ""}</div>`;
}
function main() {
  if (x.state !== "open" || x.in_it) return "";
  return html`<div class="foot pad">${x.shop?.can_offer ? html`<a class="btn sun" href="#t/${x.id}/offer">${x.shop.offer ? t("Change my shop's offer") : S.me?.shop ? t("Make an offer as {shop}", { shop: S.me.shop.name }) : t("Make an offer")}</a>` : ""}${!x.shop?.offer ? html`<button class="btn" data-do="join">${t("Join this team")}</button><p class="q">${t("Free. You decide at the end, when you see the final price.")}</p>` : ""}</div>`;
}
function decide() {
  if (x.state !== "deciding" || !x.in_it || x.me.state !== "in") return "";
  const o = best(), done = x.me.answer;
  return html`<section class="decide"><h2>${t("Your team's best offer")}</h2><p>${o.shop.name}: <b class="num">${m(o.mine)}</b> ${t("for you, everything included")}</p>
    ${x.me.choices.length > 1 ? html`<p class="lab">${t("{n} are ordered now. If some say no, the price can rise. Up to how much do you say yes?", { n: num(x.qty) })}</p><div class="radios">${x.me.choices.map((c) => html`<label><input type="radio" name="most" value="${c.pay}" data-change="most" ${raw(pick.most === c.pay ? "checked" : "")}><span><b class="num">${m(c.pay)}</b> ${c.qty <= myQty() ? t("even if nobody else buys") : t("if {n} or more are ordered", { n: num(c.qty) })}</span></label>`)}</div><p class="q">${t("You always pay the lowest price that fits. If it would cost more than you chose, you are not booked.")}</p>` : ""}
    ${o.slots.length ? html`<p class="lab">${t("When?")}</p>${chips("slot", o.slots.map((s) => [s, slotText(s)]), pick.slot)}` : ""}
    <div class="field"><label for="contact">${t("Phone or address for the shop")}</label><input id="contact" maxlength="200" value="${pick.contact}" autocomplete="tel" data-in="contact"><small>${t("Only {shop} sees it, only if you are booked, and it is erased after 30 days.", { shop: o.shop.name })}</small></div>
    ${done ? html`<p class="v good">${icon.tick}<b>${done === "yes" ? t("You said yes. You can still change it.") : t("You said no. You can still change it.")}</b></p>` : ""}
    ${done === "yes" && x.me.most_minor < x.me.choices[0].pay ? html`<p class="v high">${icon.warn}<b>${sayProblem({ code: "price_changed" })}</b></p>` : ""}
    <button class="btn" data-do="yes">${done === "yes" ? t("Save my changes") : t("Yes, book it for me")}</button><button class="btn plain" data-do="no">${t("No, not for me")}</button>
    <p class="q">${tn(x.members.filter((k) => k.answered).length, "1 of {all} has answered.", "{n} of {all} have answered.", { all: num(x.members.length) })}</p></section>`;
}
function ticket() {
  const o = best(), y = x.me, saved = y.normal_minor != null ? y.normal_minor - y.pay_minor : 0, slot = y.slot && slotTimes(y.slot);
  return html`<section class="won"><h2>${y.served_at ? t("Done") : t("Booked")}${saved > 0 ? html`. ${t("You save {money}", { money: m(saved) })}` : ""}</h2><p>${tn(x.people, "You are the only buyer.", "{n} people buy together.")}</p>
    <div class="ticket">${thumb(x.theme, 78)}<h3>${nameOf(x)}</h3><p>${[what(x), y.qty > 1 ? t("{n} of them", { n: y.qty }) : ""].filter(Boolean).join(", ")}</p><dl><dt>${t("Shop")}</dt><dd>${o.shop.name}</dd>${y.slot ? html`<dt>${t("When")}</dt><dd>${slotText(y.slot)}</dd>` : ""}<dt>${t("You pay")}</dt><dd>${m(y.pay_minor)}</dd></dl>
      ${y.served_at ? "" : html`<p class="q">${t("Show this code when you get it")}</p><b class="code">${y.code.split("").join(" ")}</b>`}</div><p class="small">${PAY()[o.pay_when]}. ${t("Never pay anybody who is not the shop.")}</p>
    ${tel && !y.served_at ? html`<div class="grid2"><a class="btn sun" href="tel:${tel.phone}">${icon.phone}${t("Call the shop")}</a>${/^\+\d{9,15}$/.test(tel.phone) ? html`<a class="btn sun" target="_blank" rel="noopener" href="${whatsapp(t("Hello {shop}, I am from the Team Price team for {thing}.", { shop: tel.name, thing: nameOf(x) }), tel.phone.slice(1))}">${icon.chat}WhatsApp</a>` : ""}
      <a class="btn dark" target="_blank" rel="noopener" href="https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${tel.name} ${tel.place}`)}">${icon.route}${t("Find on the map")}</a>${slot ? html`<button class="btn dark" data-do="calendar">${icon.date}${t("Add to calendar")}</button>` : ""}</div>` : ""}
    ${!y.served_at && !y.missed_at ? html`<button class="link light" data-do="giveup">${t("I cannot take it after all")}</button>` : ""}${y.missed_at ? html`<p class="small">${t("The shop says you did not come. If that is wrong, show your code there or write in the chat.")}</p>` : ""}</section>
    ${y.served_at || nowSec() > x.booked_at + 86400 ? review(y, o) : ""}`;
}
const review = (y, o) => html`<section class="pad"><h2>${y.stars ? t("Your rating") : t("How was {shop}?", { shop: o.shop.name })}</h2><div class="rate" role="radiogroup" aria-label="${t("Stars")}">${[1, 2, 3, 4, 5].map((n) => html`<button data-do="star" data-v="${n}" role="radio" aria-checked="${(rate.stars ?? y.stars) === n}" class="${n <= (rate.stars ?? y.stars ?? 0) ? "on" : ""}" aria-label="${tn(n, "1 star", "{n} stars")}">${icon.star}</button>`)}</div>
  <p class="lab">${t("Was the price exactly as agreed?")}</p>${chips("agreed", [["yes", t("Yes")], ["no", t("No")]], (rate.agreed ?? (y.as_agreed == null ? null : y.as_agreed ? "yes" : "no")))}
  <div class="field"><label for="words">${t("A few words for others")}</label><input id="words" maxlength="300" value="${y.words || ""}"></div><button class="btn" data-do="review">${y.stars ? t("Change my rating") : t("Send my rating")}</button>
  <div class="grid2">${(y.normal_minor ?? 0) > y.pay_minor ? html`<button class="btn plain" data-do="poster-saved">${icon.image}${t("Share my saving")}</button>` : ""}<a class="btn plain" href="#again/${x.id}">${icon.again}${t("Buy it again")}</a></div></section>`;

function shopSide() {
  const s = x.shop;
  if (!s?.offer && !s?.customers) return "";
  const o = s.offer, wait = s.customers?.filter((c) => c.state === "booked" && !c.served && !c.missed) || [];
  return html`<section class="pad mineshop"><h2>${t("My shop's offer")}</h2>${x.state === "open" && s.why === "shop_held" ? html`<p class="v high">${icon.warn}<b>${sayProblem({ code: "shop_held" })}</b></p>` : x.state === "open" ? html`<p>${o.rank === 1 ? html`<span class="v good">${icon.tick}<b>${t("You are the best offer now")}</b></span>` : html`<span class="v high">${icon.warn}<b>${t("Place {n} of {all}. The best is {price} for all.", { n: o.rank, all: o.of, price: m(s.to_beat.total) })}</b></span>`}</p><p class="q">${t("You get {total} for {n}.", { total: m(o.total), n: num(x.qty) })} ${o.max_cut ? t("The app may still go {money} lower for you.", { money: m(o.max_cut) }) : t("You are at your lowest price.")}</p><div class="grid2"><a class="btn plain" href="#t/${x.id}/offer">${icon.edit}${t("Change")}</a><button class="btn plain" data-do="withdraw">${t("Take it back")}</button></div>` : ""}
    ${x.state === "deciding" ? html`<p>${o.state === "open" && x.best === o.id ? t("Your offer was chosen. The team is answering now. You will see your customers here.") : t("The team chose another offer.")}</p>` : ""}
    ${s.customers ? html`<h3>${t("Your customers")}</h3><p class="q">${t("{done} of {all} served", { done: s.customers.filter((c) => c.served).length, all: s.customers.filter((c) => c.state === "booked").length })}</p>
      ${wait.length ? html`<form class="codeform" data-submit="served"><label for="code">${t("Type the customer's code")}</label><input id="code" inputmode="numeric" maxlength="7" autocomplete="off" required><button class="btn">${t("Served")}</button></form>` : ""}
      <ul class="people">${s.customers.map((c) => html`<li data-k="c${c.id}"><div class="line"><b>${c.name} ${c.qty > 1 ? `× ${c.qty}` : ""}</b><b class="num">${m(c.pay)}</b></div><p class="q">${[c.slot && slotText(c.slot), c.came + c.missed_before ? t("came {a} of {b} times", { a: c.came, b: c.came + c.missed_before }) : ""].filter(Boolean).join(", ")}</p>
        ${c.contact ? html`<p>${/^\+?[\d\s()-]{6,}$/.test(c.contact) ? html`<a href="tel:${c.contact.replace(/[^\d+]/g, "")}">${c.contact}</a>` : c.contact}</p>` : ""}${c.state === "gave_up" ? html`<p class="v high"><b>${t("Cancelled")}</b></p>` : c.served ? html`<p class="v good">${icon.tick}<b>${t("Served")}</b></p>` : c.missed ? html`<p class="v high"><b>${t("Did not come")}</b></p>` : html`<button class="link" data-do="missed" data-v="${c.id}">${t("Did not come")}</button>`}</li>`)}</ul>` : ""}</section>`;
}
const chat = () => !x.messages ? "" : html`<section class="pad" id="chat"><h2>${t("Talk to each other")}</h2>${x.messages.length ? html`<div class="chat">${x.messages.map((c) => html`<div class="${c.me ? "mine" : "theirs"} ${c.shop ? "shop" : ""}" data-k="${c.id}">${c.me ? "" : html`<button class="who" data-do="msg" data-v="${c.id}">${c.shop ? icon.shop : ""}${c.who}</button>`}${c.body}<small>${ago(nowSec() - c.at)}</small></div>`)}</div>` : html`<p class="q">${t("Members and shops that made an offer can write here. Never share a password or a payment code.")}</p>`}
  <form class="write" data-submit="say"><input id="say" maxlength="500" autocomplete="off" placeholder="${t("Write to the team")}" aria-label="${t("Write to the team")}" required><button class="round" aria-label="${t("Send")}">${icon.go}</button></form></section>`;
const members = () => !x.members ? "" : html`<section class="pad"><h2>${t("Who is in")}</h2><ul class="faces">${x.members.map((p) => html`<li data-k="m${p.id}"><i style="--h:${parseInt(p.id.slice(0, 2), 16) % 6}">${[...p.name][0]?.toUpperCase()}</i>${p.me ? t("You") : p.name}${p.qty > 1 ? ` × ${p.qty}` : ""}${x.state === "deciding" && p.answered ? html`<span class="${p.yes ? "yes" : "no"}">${p.yes ? icon.tick : icon.close}</span>` : ""}</li>`)}</ul></section>`;

function side() {
  const b = best(), open = x.state === "open", steps = prices(x.moves);
  return html`${decide()}${shopSide()}
    ${x.in_it && open ? html`<section class="pad"><div class="grid2"><button class="btn" data-do="share">${icon.share}${t("Bring people")}</button><a class="btn sun" href="#t/${x.id}/shops">${icon.shop}${t("Ask shops")}</a></div>${x.asked.length ? html`<p class="q">${tn(x.asked.length, "1 shop was asked: {names}", "{n} shops were asked: {names}", { names: x.asked.slice(0, 3).map((a) => a.name).join(", ") })}</p>` : ""}</section>` : ""}
    <section class="pad"><h2>${x.offers.length > 1 && x.state === "open" ? t("Shops compete") : t("Offers")}</h2>${x.offers.length ? html`<ul class="offers">${x.offers.map(offer)}</ul>${steps.length > 1 ? html`<h3>${t("How the price for one moved")}</h3>${chart(x.moves, t("How the price for one moved"))}<p class="q">${tn(steps.length - 1, "From {a} to {b} in 1 step", "From {a} to {b} in {n} steps", { a: m(Math.ceil(steps[0])), b: m(Math.ceil(steps.at(-1))) })}</p>` : ""}`
      : html`<p>${x.in_it ? t("No shop has offered yet. If a shop near you uses Team Price, it gets a message. You can also ask real shops around you: it takes one tap each.") : t("No shop has offered yet.")}</p>`}</section>
    ${["open", "deciding"].includes(x.state) ? html`<section class="pad"><h2>${t("Is it a good price?")}</h2>${fair(x.usual, b ? each(x, b) : null, x.currency)}${web ? (web === "wait" ? html`<p class="q" role="status">${t("Searching the internet. This can take a minute.")}<span class="dots"><i></i><i></i><i></i></span></p>` : online(web, b ? each(x, b) : null, x.currency)) : S.start?.online_prices && x.in_it ? html`<button class="btn plain small" data-do="web">${icon.web}${t("Look on the internet")}</button>` : ""}</section>` : ""}
    ${members()}${chat()}`;
}

export const team = {
  nav: "teams",
  render() {
    if (!x || x.id !== id) return gone ? html`${head("")}${empty(film("together"), t("This team is not here"), t("The link may be wrong, or the team was removed."), html`<a class="btn" href="#">${t("Go to the start")}</a>`)}` : html`${head("")}${link.trouble ? "" : html`<div class="scene wait"></div>`}<div class="pad">${waiting(2)}</div>`;
    return html`${head(nameOf(x), [what(x), x.place].filter(Boolean).join(", "), html`<button class="round" data-do="menu" aria-label="${t("More")}">${icon.more}</button>`)}<div class="wide two"><div class="left">${top()}</div><div class="right">${x.started_by_me && x.state === "open" ? tip("team") : ""}${side()}${main()}</div></div>`;
  },
  async enter(p) {
    if (id !== p[0]) { x = null; web = null; tel = null; rate = {}; pick = {}; }
    id = p[0]; gone = null; quietFor = 0; on = true; S.draw();
    const here = staying(); await load(); if (!here()) return;
    again();
    if (x?.started_by_me && store.get("fresh") === id) { store.set("fresh", null); shareSheet(true); }
    if (signedIn()) post("/v1/news/read", { team: id }).catch(() => {});
  },
  leave() { on = false; clearTimeout(timer); },
  acts: {
    ...tipActs, menu: () => sheet.open(() => html`<h2>${nameOf(x)}</h2><div class="list">
      <button class="row2" data-do="m-share">${icon.share}<b>${t("Share this team")}</b></button>
      ${x.in_it && x.state === "open" ? html`<button class="row2" data-do="m-mine">${icon.edit}<b>${t("Change my quantity or wish price")}</b></button>` : ""}
      ${x.in_it ? html`<button class="row2" data-do="m-repeat">${icon.again}<b>${t("Remind me to buy it again")}</b></button>` : html`<a class="row2" href="#again/${x.id}">${icon.again}<b>${t("Start my own team for this")}</b></a>`}
      ${x.started_by_me && x.state === "open" ? html`${x.offers.length ? html`<button class="row2" data-do="m-close">${icon.tick}<b>${t("Take the best offer now")}</b></button>` : ""}<button class="row2" data-do="m-cancel">${icon.close}<b>${t("End this team")}</b></button>` : ""}
      ${x.in_it && ["open", "deciding"].includes(x.state) ? html`<button class="row2" data-do="m-leave">${icon.back}<b>${t("Leave this team")}</b></button>` : ""}
      <button class="row2" data-do="report" data-kind="team" data-v="${x.id}">${icon.flag}<b>${t("Report this team")}</b></button></div>`, {
      "m-share": () => { sheet.close(); shareSheet(); }, "m-mine": () => { sheet.close(); joinSheet(true); }, "m-repeat": () => { sheet.close(); repeatSheet(); }, report: team.acts.report,
      "m-close": async () => { sheet.close(); if (await ask(t("Take the best offer now?"), t("Shops cannot offer any more, and everybody in the team has 24 hours to say yes or no."), t("Yes, ask everybody now"))) act(() => post(`/v1/teams/${id}/close`)); },
      "m-cancel": async () => { sheet.close(); if (await ask(t("End this team?"), t("Everybody gets a message that it is over. This cannot be undone."), t("End the team"))) act(() => post(`/v1/teams/${id}/cancel`)); },
      "m-leave": async () => { sheet.close(); if (await ask(t("Leave this team?"), t("The price for the others can go up. You can join again while it is open."), t("Leave"))) act(() => post(`/v1/teams/${id}/leave`)); } }),
    join: async () => { if (await needMe()) { await load(); if (x && !x.in_it) joinSheet(); } },
    share: () => shareSheet(),
    vote: (el) => act(() => post(`/v1/teams/${id}/vote`, { offer: el.dataset.v }), el, el.dataset.v ? t("If more than half want this shop, it wins, also if it is not the cheapest.") : null),
    most: (el) => { pick.most = +el.value; }, slot: (el) => { pick.slot = el.dataset.v; S.draw(); }, contact: (el) => { pick.contact = el.value; },
    yes: async (el) => { store.set("contact", pick.contact); await act(() => call("POST", `/v1/teams/${id}/answer`, { body: { yes: true, most_minor: pick.most, slot: pick.slot, contact: pick.contact } }), el, t("Saved: you said yes.")); },
    no: (el) => act(() => call("POST", `/v1/teams/${id}/answer`, { body: { yes: false } }), el),
    calendar: () => calendar(x, best().shop, x.me.slot, x.me.code),
    giveup: async () => { if (await ask(t("Cancel your booking?"), t("The shop counted on you. It gets a message now."), t("Cancel my booking"))) act(() => post(`/v1/teams/${id}/leave`)); },
    star: (el) => { rate.stars = +el.dataset.v; S.draw(); }, agreed: (el) => { rate.agreed = el.dataset.v; S.draw(); },
    review: (el) => { const st = rate.stars ?? x.me.stars, ag = rate.agreed ?? (x.me.as_agreed == null ? null : x.me.as_agreed ? "yes" : "no"); if (!st || !ag) return toast(t("Choose the stars, and if the price was as agreed."), true); act(() => post(`/v1/teams/${id}/review`, { stars: st, as_agreed: ag === "yes", words: $("#words").value }), el, t("Thank you. This helps the next buyer.")); },
    "poster-saved": () => posterSheet({ money: m(Math.max(0, (x.me.normal_minor ?? x.me.pay_minor) - x.me.pay_minor)) }),
    served: async (form) => { const el = $("button", form); busy(el, true); try { const r = await post(`/v1/teams/${id}/served`, { code: $("#code").value }); $("#code").value = ""; take(r.team); toast(t("{name} pays {money}", { name: r.who.name, money: m(r.who.pay_minor) })); } catch (e) { fail(e); } finally { busy(el, false); } },
    missed: async (el) => { if (await ask(t("Did this customer not come?"), t("It is counted in their profile. If they come later, type their code as usual."), t("Did not come"))) act(() => post(`/v1/teams/${id}/missed`, { member: el.dataset.v })); },
    withdraw: async () => { if (await ask(t("Take your offer back?"), t("You cannot offer again in this team."), t("Take it back"))) act(() => del(`/v1/teams/${id}/offer`)); },
    say: async (form) => { const el = $("#say"), v = el.value.trim(); if (!v) return; el.value = ""; if (!(await act(() => post(`/v1/teams/${id}/say`, { text: v }), $("button", form)))) el.value = v; },
    msg: (el) => { const c = x.messages.find((k) => k.id === el.dataset.v); sheet.open(() => html`<h2>${c.who}</h2><p class="quote">${c.body}</p><div class="list"><button class="row2" data-do="report" data-kind="message" data-v="${c.id}">${icon.flag}<b>${t("Report this message")}</b></button><button class="row2" data-do="m-block">${icon.close}<b>${t("Hide everything from {name}", { name: c.who })}</b></button></div>`, { report: team.acts.report, "m-block": () => { sheet.close(); act(() => post(`/v1/teams/${id}/block`, { member: c.member }), null, t("You will not see messages from {name} any more.", { name: c.who })); } }); },
    report: async (el) => { const { kind, v } = el.dataset; if (!(await needMe())) return; const reason = await sheet.open(() => html`<h2>${t("What is wrong?")}</h2><div class="list">${[t("Cheating or a fake offer"), t("Rude or hateful"), t("Forbidden goods"), t("Spam"), t("Something else")].map((r) => html`<button class="row2" data-do="why" data-v="${r}"><b>${r}</b>${icon.next}</button>`)}</div>`, { why: (b) => sheet.close(b.dataset.v) }); if (reason) try { await post("/v1/report", { kind, target: v, why: reason }); toast(t("Thank you. We look at every report.")); } catch (e) { fail(e); } },
    web: async () => { web = "wait"; S.draw(); try { web = await get(`/v1/teams/${id}/online`, null, { wait: 90 }); if (web.asleep) { const r = web; setTimeout(() => { if (web === r) { web = null; S.draw(); } }, 15000); } } catch (e) { web = null; fail(e); } S.draw(); },
  },
};

// ---------------------------------------------------------------- sheets
function joinSheet(change = false) {
  const v = { qty: x.me?.state === "in" ? x.me.qty : 1, alone: plain(x.me?.alone_minor, x.currency), want: plain(x.me?.want_minor, x.currency) };
  const read = () => { v.alone = typed("j-alone"); v.want = typed("j-want"); };
  sheet.open(() => html`<h2>${change ? t("Change my part") : t("Join the team")}</h2><p class="q">${[nameOf(x), what(x)].filter(Boolean).join(", ")}</p><form data-submit="j-go">${stepper("j-qty", v.qty, t("How many do you want?"))}
    <div class="field"><label for="j-alone">${t("What does one cost you now, alone?")}</label><div class="money"><input id="j-alone" inputmode="decimal" autocomplete="off" value="${v.alone}" placeholder="${t("Leave empty if you do not know")}"><span>${x.currency}</span></div><small>${t("Your saving is counted against this. Only you see it.")}</small></div>
    <div class="field"><label for="j-want">${t("Tell me when one costs this or less")}</label><div class="money"><input id="j-want" inputmode="decimal" autocomplete="off" value="${v.want}" placeholder="${t("Your wish price")}"><span>${x.currency}</span></div></div>
    <button class="btn">${change ? t("Save") : t("Join")}</button></form>`, {
    "j-qty": (el) => { read(); v.qty = Math.min(500, Math.max(1, v.qty + +el.dataset.v)); sheet.draw(); },
    "j-go": async (form) => {
      read(); const alone = v.alone.trim() ? parseMoney(v.alone, x.currency) : null, want = v.want.trim() ? parseMoney(v.want, x.currency) : null;
      if ((v.alone.trim() && !alone) || (v.want.trim() && !want)) return toast(t("Check the prices you typed."), true);
      if (await act(() => call("POST", `/v1/teams/${id}/join`, { body: { qty: v.qty, alone_minor: alone, want_minor: want } }), $(".btn", form), change ? t("Saved") : t("You are in!"))) { sheet.close(); if (!change) shareSheet(true); }
    } });
}
function shareSheet(first = false) {
  const text = friendText(x), code = qrPath(teamLink(id));
  sheet.open(() => html`<h2>${first ? t("Now bring people") : t("Share this team")}</h2><p class="q">${t("Neighbours, colleagues, parents from school: every person can lower the price.")}</p><div class="grid2"><a class="btn" target="_blank" rel="noopener" href="${whatsapp(text)}">${icon.chat}WhatsApp</a><button class="btn plain" data-do="s-other">${icon.share}${t("Other apps")}</button><button class="btn plain" data-do="s-copy">${icon.copy}${t("Copy the link")}</button><button class="btn plain" data-do="s-poster">${icon.image}${t("Picture to share")}</button></div>
    <div class="qr"><svg viewBox="-2 -2 ${code.n + 4} ${code.n + 4}" role="img" aria-label="${t("QR code of this team")}"><path d="${code.d}"/></svg><p class="q">${t("Or let them scan this")}</p></div>`, {
    "s-other": () => shareText(text), "s-copy": () => copy(teamLink(id)), "s-poster": () => { sheet.close(); posterSheet(); } });
}
async function posterSheet(saved = null) {
  let url = null, c = null;
  const text = saved ? t("I saved {money} with Team Price.", saved) + "\n" + teamLink(id) : friendText(x);
  sheet.open(() => html`<h2>${t("Picture to share")}</h2>${url ? html`<img class="poster" src="${url}" alt="${t("Picture with the price and a QR code")}">` : html`<div class="poster wait"></div>`}<button class="btn" data-do="p-go" ${raw(url ? "" : "disabled")}>${icon.share}${t("Share or save")}</button><p class="q">${t("Good for a WhatsApp status, or printed for the hallway.")}</p>`, { "p-go": () => sharePoster(c, "team-price-" + id, text) });
  try { c = await poster(x, saved); url = c.toDataURL("image/jpeg", .85); sheet.draw(); } catch (e) { fail(e); }
}
function repeatSheet() {
  sheet.open(() => html`<h2>${t("Remind me to buy it again")}</h2>${chips("r-days", [[7, t("every week")], [30, t("every month")], [90, t("every 3 months")], [180, t("every 6 months")], [365, t("every year")], [0, t("never")]], x.repeat)}`, { "r-days": async (el) => { sheet.close(); act(() => post(`/v1/teams/${id}/repeat`, { days: el.dataset.v }), null, +el.dataset.v ? t("You will get a reminder.") : t("No reminder any more.")); } });
}

// ---------------------------------------------------------------- real shops around the team
export const askShops = {
  nav: "teams",
  render() {
    if (!x || x.id !== id) return html`${head(t("Ask shops"))}<div class="pad"><div class="wait"></div></div>`;
    const asked = new Map(x.asked?.map((a) => [a.shop_key, a]));
    return html`${head(t("Ask shops near you"), nameOf(x))}<div class="pad"><p>${t("These are real shops from open maps around {place}. One tap opens a message that is already written. The shop can answer with an offer in your team, free and without an app.", { place: x.place })}</p>
      <div class="grid2"><button class="btn plain" data-do="any-shop">${icon.share}${t("A shop I know")}</button><button class="btn plain" data-do="copy-shop">${icon.copy}${t("Copy the message")}</button></div>
      ${shops === null ? html`${link.trouble ? "" : html`<p class="q" role="status">${t("Looking for shops around you")}<span class="dots"><i></i><i></i><i></i></span></p>`}${waiting(2)}` : shops.length ? html`<ul class="shops">${shops.map((s) => { const a = asked.get(s.key), text = shopText(x, s.name); return html`<li data-k="${s.key}"><div class="line"><b>${s.name}</b><span class="q">${t("{km} km", { km: num(s.km) })}</span></div>${s.address ? html`<p class="q">${s.address}</p>` : ""}${a ? html`<p class="v good">${icon.tick}<b>${t("Asked by {name}", { name: a.who })}</b></p>` : ""}
        <div class="acts">${s.whatsapp ? html`<a data-do="asked" data-how="whatsapp" data-v="${s.key}" target="_blank" rel="noopener" href="${whatsapp(text, s.whatsapp)}">${icon.chat}WhatsApp</a>` : ""}${s.phone ? html`<a data-do="asked" data-how="call" data-v="${s.key}" href="tel:${s.phone}">${icon.phone}${t("Call")}</a>` : ""}${s.email ? html`<a data-do="asked" data-how="email" data-v="${s.key}" href="mailto:${s.email}?subject=${encodeURIComponent(nameOf(x))}&body=${encodeURIComponent(text)}">${t("Email")}</a>` : ""}${s.website ? html`<a target="_blank" rel="noopener noreferrer" href="${s.website}">${icon.web}${t("Website")}</a>` : ""}<a target="_blank" rel="noopener" href="https://www.openstreetmap.org/?mlat=${s.lat}&mlon=${s.lon}#map=18/${s.lat}/${s.lon}">${icon.route}${t("Map")}</a>${!a && !s.phone && !s.email ? html`<button data-do="asked" data-how="visit" data-v="${s.key}">${icon.tick}${t("I went there")}</button>` : ""}</div></li>`; })}</ul><p class="q">${t("Details can be old. The app does not check them.")} Overture Maps, © OpenStreetMap</p>` : html`<p class="note">${t("The free map knows no such shop here. Send the message to a shop you know.")}</p>`}</div>`;
  },
  async enter(p) {
    const here = staying();
    if (id !== p[0] || !x) { id = p[0]; x = null; try { await getKept("/v1/teams/" + id, null, {}, (r) => { if (id === r.id) { x = r; S.draw(); } }); } catch (e) { fail(e); if (here()) location.hash = "#"; return; } }
    if (!here()) return;
    shops = null; S.draw();
    try { await ready(); } catch (e) { return fail(e); }
    const codes = shopKinds(x.code, x.theme), at = { lat: x.lat ?? S.place?.lat, lon: x.lon ?? S.place?.lon };
    if (at.lat == null) return void (await needPlace() && askShops.enter([id]));
    const go = (km) => look(at, km, () => { if (!here()) return; // the circle grows until there are enough shops to compare
      const hits = among(codes, km); shops = hits.slice(0, 60).map((s) => ({ ...s, key: s.id.slice(0, 60), whatsapp: /^\+\d{9,15}$/.test(s.phone) ? s.phone.slice(1) : "", website: s.web }));
      if (around.busy) { if (!shops.length) shops = null; return S.draw(); }
      if (hits.length < 8 && km < 25 && !around.trouble) return go(km < 5 ? 5 : km < 10 ? 10 : 25);
      S.draw(); if (hits.length < 8) second(codes.slice(0, 12), at, 15).then((n) => n && go(km + .01));
    }, 7e6);
    go(3);
  },
  acts: {
    asked: (el) => { const s = shops.find((k) => k.key === el.dataset.v); post(`/v1/teams/${id}/asked`, { key: s.key, name: s.name, how: el.dataset.how }).then(take).catch(() => {}); return true; },
    "any-shop": () => shareText(shopText(x, "")), "copy-shop": () => copy(shopText(x, "")),
  },
};
export const current = () => (x?.id === id ? x : null);
export const refresh = (r) => { id = r.id; x = r; };

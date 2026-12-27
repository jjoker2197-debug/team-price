// Small calculators that are useful without any team. Exact: whole coins, no rounding on the way.
import { fail, get } from "../api.js";
import { fair, online } from "../fair.js";
import { lang, nameOf, num, t, tn } from "../i18n.js";
import { cheapest, latin, money, parseMoney, quote, split, whole } from "../money.js";
import { read } from "../needs.js";
import { ready } from "../research.js";
import { sizeText, shareText } from "../share.js";
import { cur, needPlace, S } from "../state.js";
import { $, busy, chips, head, html, icon, raw } from "../ui.js";

const M = (v) => money(v, cur(), lang());
const decimal = (s) => { const v = latin(s).replace(",", ".").trim(); return /^\d{1,7}(\.\d{1,3})?$/.test(v) ? Number(v) : null; };
const amount = (id, v, label) => html`<div class="field"><label for="${id}">${label}</label><div class="money"><input id="${id}" inputmode="decimal" autocomplete="off" value="${v}"><span>${cur()}</span></div></div>`;
const screen = (title, body, more = {}) => ({ nav: "tools", render: () => html`${head(title())}<div class="pad narrow" data-in="calc">${body()}</div>`, enter() { S.draw(); }, ...more });
/** Take over what is typed, then draw again: the results follow every key. */
const live = (read, extra = {}) => ({ acts: { calc: () => { read(); S.draw(); }, ...extra } });

export const tools = {
  nav: "tools",
  render: () => html`<header class="top"><div><h1 tabindex="-1">${t("Tools")}</h1><p>${t("Quick sums for buying well")}</p></div></header><div class="pad toolgrid">${[["price", "electronics", t("Is this price good?"), t("Compare with usual prices and the internet")], ["pack", "grocery", t("Which pack is cheaper?"), t("Any size: kg, litre, pieces")],
    ["split", "food", t("Share a bill exactly"), t("Every coin adds up")], ["bulk", "event", t("What does each pay?"), t("Price steps, fees and people")], ["trip", "fuel", t("Is the trip worth it?"), t("Cheaper shop far away or near one")]].map(([k, pic, a, b]) => html`<a href="#tools/${k}"><img src="media/s/${pic}.webp" alt="" width="84" height="84"><span><b>${a}</b><span class="q">${b}</span></span></a>`)}</div>`,
  enter() { S.draw(); }, acts: {},
};

// ---- is this price good?
let p = { q: "", price: "", found: null, web: null, i: 0 };
export const price = screen(() => t("Is this price good?"), () => {
  const n = p.found?.[p.i], got = p.price.trim() ? parseMoney(p.price, cur()) : null, one = n && got ? Math.round(got / (n.qty || 1)) : got;
  return html`<form data-submit="p-find"><div class="field"><label for="p-q">${t("What is it, and how much of it?")}</label><input id="p-q" maxlength="300" value="${p.q}" placeholder="${t("For example: 5 litres of cooking oil")}" required></div>${amount("p-price", p.price, t("The price you were told"))}<button class="btn">${t("Check")}</button></form>
    ${!p.found ? "" : !n ? html`<p class="note">${t("Write what it is in a few words.")}</p>` : html`<h2>${nameOf(n)}</h2><p class="q">${[sizeText(n.unit, n.size), n.details, n.qty > 1 ? t("{n} of them", { n: n.qty }) : ""].filter(Boolean).join(", ")}</p>${n.others?.length ? html`<div class="pick">${n.others.map((o) => html`<button data-do="p-other" data-v="${nameOf(o)}">${nameOf(o)}</button>`)}</div>` : ""}
      ${got && n.qty > 1 ? html`<p>${t("Your price for one: {price}", { price: M(one) })}</p>` : ""}${fair(n.usual, one, cur())}${p.web === "wait" ? html`<p class="q" role="status">${t("Searching the internet. This can take a minute.")}<span class="dots"><i></i><i></i><i></i></span></p>` : p.web ? online(p.web, one, cur()) : S.start?.online_prices ? html`<button class="btn plain" data-do="p-web">${icon.web}${t("Look on the internet")}</button>` : ""}
      ${n.code ? html`<a class="btn plain" href="#item/${n.code}">${icon.scale}${t("Compare prices")}</a>` : ""}<a class="btn sun" href="#ask/${encodeURIComponent(p.q)}">${t("Get it cheaper with a team")}</a>`}`;
}, { acts: {
  calc: () => { p.q = $("#p-q").value; p.price = $("#p-price").value; if (p.found) S.draw(); },
  "p-find": async (form) => { p.q = $("#p-q").value; p.price = $("#p-price").value; if (!(await needPlace())) return; busy($(".btn", form), true); try { await ready(); p.found = read(p.q, S.place.cc, cur()); p.web = null; p.i = 0; } catch (e) { fail(e); } busy($(".btn", form), false); S.draw(); },
  "p-other": (el) => { p.q = el.dataset.v; $("#p-q").value = p.q; price.acts["p-find"]($("form")); },
  "p-web": async () => { const n = p.found[p.i]; p.web = "wait"; S.draw(); try { p.web = await get("/v1/online", { code: n.code, title: n.title, details: n.details, unit: n.unit, size: n.size, cc: S.place.cc }, { wait: 90 }); } catch (e) { p.web = null; fail(e); } S.draw(); },
} });

// ---- which pack is cheaper?
const KINDS = { weight: { g: 1, kg: 1000, oz: 28.349523125, lb: 453.59237 }, volume: { ml: 1, l: 1000, "fl oz": 29.5735295625, gal: 3785.411784 }, pieces: { pc: 1 } };
let k = { kind: "weight", rows: [{ price: "", size: "", unit: "g" }, { price: "", size: "", unit: "kg" }] };
export const pack = screen(() => t("Which pack is cheaper?"), () => {
  const rows = k.rows.map((r) => ({ price: parseMoney(r.price, cur()), size: decimal(r.size) && decimal(r.size) * KINDS[k.kind][r.unit] })), ok = rows.every((r) => r.price && r.size), res = ok && cheapest(rows), base = { weight: ["kg", 1000], volume: ["l", 1000], pieces: [t("piece"), 1] }[k.kind];
  return html`${chips("k-kind", [["weight", t("Weight")], ["volume", t("Liquid")], ["pieces", t("Pieces")]], k.kind)}${k.rows.map((r, i) => html`<div class="packrow ${ok && res.best === i ? "best" : ""}" data-k="k${i}"><b>${"ABCDEF"[i]}</b><div class="money"><input id="k-p${i}" inputmode="decimal" autocomplete="off" value="${r.price}" placeholder="${t("Price")}" aria-label="${t("Price")} ${"ABCDEF"[i]}"><span>${cur()}</span></div><input id="k-s${i}" inputmode="decimal" autocomplete="off" value="${r.size}" placeholder="${t("Size")}" aria-label="${t("Size")} ${"ABCDEF"[i]}">${k.kind === "pieces" ? "" : html`<select id="k-u${i}" aria-label="${t("Unit")}">${Object.keys(KINDS[k.kind]).map((u) => html`<option ${raw(u === r.unit ? "selected" : "")}>${u}</option>`)}</select>`}
    ${ok ? html`<p>${t("{price} per {unit}", { price: M(Math.round(rows[i].price * base[1] / rows[i].size)), unit: base[0] })}${res.best === i ? html` <b class="tag">${t("Cheapest")}</b>` : html` <span class="q">${t("{n} % more", { n: num(res.more[i]) })}</span>`}</p>` : ""}</div>`)}
    ${k.rows.length < 6 ? html`<button class="link" data-do="k-add">${icon.plus}${t("Another pack")}</button>` : ""}${ok ? html`<p class="note">${t("Pack {name} gives you the most for your money.", { name: "ABCDEF"[res.best] })}</p>` : html`<p class="q">${t("Type the price and the size of each pack.")}</p>`}`;
}, live(() => k.rows.forEach((r, i) => { r.price = $("#k-p" + i).value; r.size = $("#k-s" + i).value; r.unit = $("#k-u" + i)?.value || "pc"; }), {
  "k-kind": (el) => { k.kind = el.dataset.v; const u = Object.keys(KINDS[k.kind]); k.rows.forEach((r, i) => { r.unit = u[Math.min(i ? 1 : 0, u.length - 1)]; }); S.draw(); }, "k-add": () => { pack.acts.calc(); k.rows.push({ price: "", size: "", unit: Object.keys(KINDS[k.kind])[0] }); S.draw(); } }));

// ---- share a bill
let s = { total: "", extra: "", rows: [{ name: "", n: 1 }, { name: "", n: 1 }] };
const splitNow = () => { const a = parseMoney(s.total, cur()), b = s.extra.trim() ? parseMoney(s.extra, cur()) : 0; return a && b != null ? { all: a + b, each: split(a + b, s.rows.map((r) => r.n)) } : null; };
export const bill = screen(() => t("Share a bill exactly"), () => {
  const r = splitNow();
  return html`${amount("s-total", s.total, t("The bill"))}${amount("s-extra", s.extra, t("Tip or delivery, if any"))}<p class="lab">${t("Who shares it, and how many parts each?")}</p>
    ${s.rows.map((x, i) => html`<div class="sharerow" data-k="s${i}"><input id="s-n${i}" maxlength="24" value="${x.name}" placeholder="${t("Person {n}", { n: i + 1 })}" aria-label="${t("Name")}"><div class="mini"><button data-do="s-q" data-i="${i}" data-v="-1" aria-label="${t("One less")}" ${raw(x.n < 2 ? "disabled" : "")}>${icon.minus}</button><output>${x.n}</output><button data-do="s-q" data-i="${i}" data-v="1" aria-label="${t("One more")}">${icon.plus}</button></div><b class="num">${r ? M(r.each[i]) : ""}</b></div>`)}
    <div class="grid2"><button class="btn plain small" data-do="s-add">${icon.plus}${t("One more person")}</button>${s.rows.length > 2 ? html`<button class="btn plain small" data-do="s-less">${icon.minus}${t("One person less")}</button>` : ""}</div>
    ${r ? html`<p class="note">${t("Together exactly {money}.", { money: M(r.all) })}</p><button class="btn" data-do="s-share">${icon.share}${t("Send it to them")}</button>` : ""}`;
}, live(() => { s.total = $("#s-total").value; s.extra = $("#s-extra").value; s.rows.forEach((x, i) => { x.name = $("#s-n" + i).value; }); }, {
  "s-q": (el) => { bill.acts.calc(); const x = s.rows[el.dataset.i]; x.n = Math.min(99, Math.max(1, x.n + +el.dataset.v)); S.draw(); }, "s-add": () => { bill.acts.calc(); if (s.rows.length < 40) s.rows.push({ name: "", n: 1 }); S.draw(); }, "s-less": () => { bill.acts.calc(); s.rows.pop(); S.draw(); },
  "s-share": () => { const r = splitNow(); shareText([t("The bill: {money}", { money: M(r.all) }), ...s.rows.map((x, i) => `${x.name || t("Person {n}", { n: i + 1 })}: ${M(r.each[i])}`)].join("\n")); } }));

// ---- what does each pay?
let b = { tiers: [["1", ""], ["5", ""], ["10", ""]], person: "", team: "", people: 10 };
export const bulk = screen(() => t("What does each pay?"), () => {
  const tiers = b.tiers.map(([n, v]) => [whole(n), parseMoney(v, cur())]).filter(([n, v]) => n > 0 && v), okay = tiers.length && tiers[0][0] === 1 && tiers.every((x, i) => !i || (x[0] > tiers[i - 1][0] && x[1] <= tiers[i - 1][1]));
  const fees = [["", parseMoney(b.person, cur()) || 0, "person"], ["", parseMoney(b.team, cur()) || 0, "team"]], at = (n) => quote({ tiers, fees }, Array(n).fill(1)), r = okay && at(b.people), one = okay && at(1);
  return html`<p class="lab">${t("Price for one")}</p>${b.tiers.map(([n, v], i) => html`<div class="stepline" data-k="b${i}"><span>${t("from")}</span><input id="b-n${i}" class="n" inputmode="numeric" value="${n}" ${raw(i ? "" : "readonly")} aria-label="${t("From how many")}"><div class="money"><input id="b-p${i}" inputmode="decimal" value="${v}" aria-label="${t("Price for one")}"><span>${cur()}</span></div></div>`)}
    ${amount("b-person", b.person, t("Cost per person, like a visit"))}${amount("b-team", b.team, t("Cost for all together, like a van"))}<div class="field"><label for="b-people">${tn(b.people, "1 person", "{n} people")}</label><input id="b-people" type="range" min="1" max="100" value="${b.people}"></div>
    ${okay ? html`<section class="slab"><b class="num">${M(Math.max(...r.each))}</b><p>${t("each, everything included. Alone it would be {money}.", { money: M(one.total) })}</p></section><p class="note">${t("Together {all}. {saved} less than everybody alone.", { all: M(r.total), saved: M(one.total * b.people - r.total) })}</p>` : html`<p class="q">${t("Type at least the price for one. Prices must fall with more people.")}</p>`}`;
}, live(() => { b.tiers = b.tiers.map((_, i) => [$("#b-n" + i).value, $("#b-p" + i).value]); b.person = $("#b-person").value; b.team = $("#b-team").value; b.people = +$("#b-people").value; }));

// ---- is the trip worth it?
let d = { near: "", far: "", km: "", per: "", fuel: "" };
export const trip = screen(() => t("Is the trip worth it?"), () => {
  const near = parseMoney(d.near, cur()), far = parseMoney(d.far, cur()), km = decimal(d.km), per = decimal(d.per), fuel = parseMoney(d.fuel, cur()), ok = near && far && km && per && fuel;
  const cost = ok ? Math.ceil(2 * km * fuel / per - 1e-9) : 0, gain = ok ? near - far - cost : 0;
  return html`${amount("d-near", d.near, t("Price in the near shop"))}${amount("d-far", d.far, t("Price in the far shop"))}<div class="field"><label for="d-km">${t("How many kilometres further, one way?")}</label><input id="d-km" inputmode="decimal" value="${d.km}"></div><div class="field"><label for="d-per">${t("Kilometres your vehicle drives with one litre")}</label><input id="d-per" inputmode="decimal" value="${d.per}" placeholder="45"></div>${amount("d-fuel", d.fuel, t("Price of one litre of fuel"))}
    ${ok ? html`<section class="slab ${gain > 0 ? "" : "no"}"><b class="num">${M(Math.abs(gain))}</b><p>${gain > 0 ? t("is what you still save with the far shop. The way there and back costs {money}.", { money: M(cost) }) : gain ? t("is what you lose with the far shop. The way there and back costs {money}.", { money: M(cost) }) : t("Both cost the same. Stay near.")}</p></section>` : html`<p class="q">${t("Fill in all five. Your time is not counted.")}</p>`}`;
}, live(() => { for (const key of Object.keys(d)) d[key] = $("#d-" + key).value; }));

// My teams, my savings, my news, my alerts.
import { del, fail, getKept, link, post, signedIn } from "../api.js";
import { ago, day, lang, nameOf, t, tn } from "../i18n.js";
import { money } from "../money.js";
import { crowd } from "../scene.js";
import { needMe, needPlace, S, setMe, thing, waiting } from "../state.js";
import { chips, empty, head, html, icon, raw, toast } from "../ui.js";
import { teamRow, THEME_NAMES } from "./home.js";

let mine = null, saved = null, news = null, pick = { theme: "grocery", code: "", km: 10 };
const waits = () => html`<div class="pad">${waiting()}</div>`;
const signIn = (text) => empty(crowd(5, ["any"]), t("Nothing here yet"), text, html`<a class="btn" href="#">${t("Ask for something")}</a><a class="btn plain" href="#me/recover">${t("I used Team Price on another phone")}</a>`);
export const newsText = (n) => { const [say] = self.TP_NEWS[n.kind] || [""]; const d = n.data, m = (v) => (v != null && n.currency ? money(v, n.currency, lang()) : ""); return t(say, { ...d, pay: m(d.pay), total: m(d.total) }); };

export const teams = {
  nav: "teams",
  render() {
    const top = html`<header class="top"><div><h1 tabindex="-1">${t("My teams")}</h1></div><a class="round" href="#alerts" aria-label="${t("Alerts")}">${icon.bell}</a></header>`;
    if (!signedIn()) return html`${top}${signIn(t("Your teams, bookings and savings will be here."))}`;
    if (!mine) return html`${top}${waits()}`;
    const row = (x) => html`${teamRow(x)}${x.state === "deciding" && x.me.m_state === "in" && !x.me.answer ? html`<a class="btn small" href="#t/${x.id}">${t("Say yes or no")}</a>` : x.state === "booked" && x.me.m_state === "booked" ? html`<a class="btn sun small" href="#t/${x.id}">${t("Show my code")}</a>` : ""}`;
    return html`${top}<div class="wide two"><div class="left pad"><h2>${t("Open now")}</h2>${mine.now.length ? html`<div class="list">${mine.now.map(row)}</div>` : html`<p class="q">${t("You are in no open team.")}</p><a class="btn" href="#">${t("Ask for something")}</a>`}
      ${mine.repeats.length ? html`<h2>${t("Reminders to buy again")}</h2><div class="list">${mine.repeats.map((r) => html`<a class="row2" href="#again/${r.team_id}"><span class="grow"><b>${r.title}</b><span class="q">${t("on {day}", { day: day(r.next_at) })}</span></span>${icon.again}</a>`)}</div>` : ""}</div>
      <div class="right pad"><a class="saved" href="#saved">${icon.saved}<b>${t("What I saved")}</b>${icon.next}</a>${mine.past.length ? html`<h2>${t("Earlier")}</h2><div class="list">${mine.past.map((x) => html`<a class="row2" href="#t/${x.id}"><span class="grow"><b>${nameOf(x)}</b><span class="q">${x.me.served_at ? t("Done, {money}", { money: money(x.me.pay_minor, x.currency, lang()) }) : x.me.missed_at ? t("Not collected") : x.me.m_state === "gave_up" ? t("You cancelled") : t("No deal")}</span></span>${x.me.served_at && !x.me.stars ? html`<span class="tag">${t("Rate")}</span>` : icon.next}</a>`)}</div>` : ""}</div></div>`;
  },
  async enter() { if (!signedIn()) return S.draw(); try { await getKept("/v1/mine", null, {}, (r) => { mine = r; S.draw(); }); } catch (e) { S.draw(); return fail(e); }
    if (!link.old) for (const x of mine.now.filter((k) => k.state === "booked").slice(0, 5)) getKept("/v1/teams/" + x.id, null, {}, () => {}).catch(() => {}); // so the code can be shown in a shop without signal
  },
  leave() {}, acts: {},
};

export const savings = {
  nav: "teams",
  render() {
    if (!signedIn()) return html`${head(t("What I saved"))}${signIn(t("Here you will see what you really saved, order by order."))}`;
    if (!saved) return html`${head(t("What I saved"))}${waits()}`;
    const sums = Object.entries(saved.sums);
    if (!sums.length) return html`${head(t("What I saved"))}${empty(crowd(5, ["any"]), t("Nothing saved yet"), t("Only orders you really got are counted here, never estimates."), html`<a class="btn" href="#">${t("Ask for something")}</a>`)}`;
    return html`${head(t("What I saved"))}<section class="slab">${sums.map(([c, s]) => html`<b class="num">${money(s.saved, c, lang())}</b><p>${tn(s.deals, "in 1 order, {paid} paid", "in {n} orders, {paid} paid", { paid: money(s.paid, c, lang()) })}</p>`)}${crowd()}</section>
      <div class="pad"><div class="list">${saved.deals.map((d) => html`<a class="row2" href="#t/${d.team_id}"><span class="grow"><b>${nameOf(d)}</b><span class="q">${[d.shop, day(d.served_at)].join(", ")}</span><span class="q">${d.normal_minor == null ? "" : d.against === "you" ? t("{a} instead of {b}, your old price", { a: money(d.pay_minor, d.currency, lang()), b: money(d.normal_minor, d.currency, lang()) }) : t("{a} instead of {b}, the cheapest price for one buyer", { a: money(d.pay_minor, d.currency, lang()), b: money(d.normal_minor, d.currency, lang()) })}</span></span><b class="num">${money(d.saved, d.currency, lang())}</b></a>`)}</div></div>`;
  },
  async enter() { if (!signedIn()) return S.draw(); try { await getKept("/v1/saved", null, {}, (r) => { saved = r; S.draw(); }); } catch (e) { S.draw(); fail(e); } }, acts: {},
};

export const newsScreen = {
  nav: "home",
  render: () => html`${head(t("News"))}${!signedIn() ? signIn(t("When something happens in your teams, you will read it here.")) : !news ? waits() : news.length ? html`<div class="pad list">${news.map((n) => html`<a class="row2 ${n.read ? "" : "new"}" href="${n.kind === "again" ? "#again/" + n.team_id : n.team_id ? "#t/" + n.team_id : "#"}" data-k="${n.id}"><img src="media/s/${n.theme || "any"}.webp" alt="" width="44" height="44" loading="lazy"><span class="grow"><b>${nameOf(n)}</b><span>${newsText(n)}</span></span><span class="q">${ago(Date.now() / 1000 - n.at)}</span></a>`)}</div>` : empty(crowd(5, ["any"]), t("No news yet"), t("When something happens in your teams, you will read it here."))}`,
  async enter() { if (!signedIn()) return S.draw(); try { await getKept("/v1/news", null, {}, (r) => { news = r; S.draw(); }); if (!link.old) { await post("/v1/news/read"); setMe({ ...S.me, unread: 0 }); } } catch (e) { S.draw(); fail(e); } }, acts: {},
};

export const alerts = {
  nav: "teams",
  render: () => html`${head(t("Alerts"))}<div class="pad narrow"><p>${t("Get a message when neighbours start a team for something you want.")}</p>
    ${mine?.watches.length ? html`<div class="list">${mine.watches.map((w) => html`<div class="row2"><span class="grow"><b>${w.code && thing(w.code) ? nameOf(thing(w.code)) : THEME_NAMES()[w.theme]}</b><span class="q">${w.reach_km ? t("within {km} km", { km: w.reach_km }) : t("the whole country")}</span></span><button class="round" data-do="w-drop" data-v="${w.id}" aria-label="${t("Remove")}">${icon.trash}</button></div>`)}</div>` : ""}
    <h2>${t("New alert")}</h2><div class="field"><label for="w-theme">${t("What kind of thing?")}</label><select id="w-theme" data-change="w-theme">${S.things.themes.map((k) => html`<option value="${k}" ${raw(k === pick.theme ? "selected" : "")}>${THEME_NAMES()[k]}</option>`)}</select></div>
    <div class="field"><label for="w-code">${t("Exactly what?")}</label><select id="w-code" data-change="w-code"><option value="">${t("Everything of this kind")}</option>${S.things.things.filter((x) => x.theme === pick.theme).map((x) => html`<option value="${x.code}" ${raw(x.code === pick.code ? "selected" : "")}>${nameOf(x)}</option>`)}</select></div>
    <p class="lab">${t("How far away?")}</p>${chips("w-km", [[2, t("{km} km", { km: 2 })], [5, t("{km} km", { km: 5 })], [10, t("{km} km", { km: 10 })], [25, t("{km} km", { km: 25 })], [0, t("The whole country")]], pick.km)}<button class="btn" data-do="w-add">${t("Set the alert")}</button></div>`,
  async enter() { S.draw(); if (signedIn()) try { await getKept("/v1/mine", null, {}, (r) => { mine = r; S.draw(); }); } catch (e) { fail(e); } },
  acts: {
    "w-theme": (el) => { pick.theme = el.value; pick.code = ""; S.draw(); }, "w-code": (el) => { pick.code = el.value; }, "w-km": (el) => { pick.km = +el.dataset.v; S.draw(); },
    "w-add": async () => { if (!(await needPlace()) || !(await needMe())) return; const p = S.place; try { await post("/v1/watches", { code: pick.code, title: THEME_NAMES()[pick.theme], theme: pick.theme, reach_km: pick.km, place: { name: p.name, label: p.label, cc: p.cc, lat: p.lat, lon: p.lon } }); toast(t("The alert is set.")); alerts.enter(); } catch (e) { fail(e); } },
    "w-drop": async (el) => { try { await del("/v1/watches/" + el.dataset.v); alerts.enter(); } catch (e) { fail(e); } },
  },
};

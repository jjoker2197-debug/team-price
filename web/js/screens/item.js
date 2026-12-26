// One thing: what it usually costs here and elsewhere, who sells it nearby, and the way to buy it together.
import { fail, store } from "../api.js";
import { range } from "../fair.js";
import { day, lang, month, nameOf, num, t, tn } from "../i18n.js";
import { money } from "../money.js";
import { facts, shopKinds, thing } from "../needs.js";
import * as research from "../research.js";
import { view } from "../scene.js";
import { sizeText } from "../share.js";
import { among, around, look } from "../shops.js";
import { cur, needPlace, S, waiting } from "../state.js";
import { chips, head, html, icon } from "../ui.js";
import { countryName } from "../world.js";
import { tip, tipActs } from "./guide.js";
import { far, loadKinds, shopRow, stores } from "./stores.js";

let x = null, f = null, r = {}, turn = 0;
const waits = (v) => v === undefined ? html`<div class="bar3"><i></i></div>` : "";
/** How big one of it is, in words: "for 25 kg", "for one job". */
const forOne = () => { const s = sizeText(f.unit, f.size); return s ? t("for {size}", { size: s }) : t("for one"); };

export const item = {
  nav: "home",
  render() {
    if (!f) return html`${head("")}<div class="pad">${waiting()}</div>`;
    const u = f.usual, w = r.wiki, sold = x.shops.length || x.theme ? among(shopKinds(x.code, x.theme), Math.max(5, around.reach)) : [], top = Math.max(1, ...(r.abroad || []).map((c) => c.minor)), c = cur();
    return html`${head(nameOf(x), x.group)}${tip("item")}<div class="wide two"><div class="left"><section class="need">${view(x.theme, w)}<div><p>${forOne()}</p>${u ? html`<h2>${range(u, c)}</h2><p>${t("usual price in {country}", { country: S.place.label.split(", ").at(-1) || S.place.name })}</p>` : html`<h2>${nameOf(x)}</h2>`}</div></section>
      <div class="pad">${f.sizes.length > 1 ? html`<div class="scrollx">${chips("size", [...f.sizes].sort((a, b) => a - b).map((s) => [s, sizeText(f.unit, s) || s]), f.size)}</div>` : ""}
      <p class="q">${u ? (u.basis === "real" ? t("From prices written on websites of sellers, checked by us.") : t("A careful estimate for your country, not a live price. The real prices found are below.")) : t("No usual price is known for this yet. Ask several shops and compare.")}</p>
      <a class="btn" href="#new/${x.code}/${f.size}">${icon.teams}${t("Buy it together, pay less")}</a>
      ${w ? html`<h2>${t("What it is")}</h2><p>${w.text}</p><p class="credit">${t("Text and photo:")} <a href="${w.url}" target="_blank" rel="noopener noreferrer">Wikipedia</a>${w.photo ? html`, <a href="${w.file}" target="_blank" rel="noopener noreferrer">${t("who made the photo")}</a>` : ""}</p>` : ""}</div></div>
      <div class="right pad">
      <h2>${t("Prices really seen")}</h2>${r.markets?.length || r.shoppers?.length ? html`<div class="list">${(r.markets || []).map((m) => html`<div class="row2"><span class="grow"><b>${m.market}</b><span class="q">${[m.name, /zone|average/i.test(m.market) ? t("average there") : t("{far} away", { far: far(m.km) }), month(m.month)].join(", ")}</span></span><span class="end"><b class="num">${money(m.minor, c, lang())}</b><span class="q">${t("per {unit}", { unit: sizeText(x.unit, "1") || x.unit })}</span></span></div>`)}
        ${(r.shoppers || []).map((m) => html`<div class="row2"><span class="grow"><b>${m.shop || t("A shop")}</b><span class="q">${[m.city, m.cc && m.cc !== S.place.cc && countryName(m.cc), day(new Date(m.date) / 1000)].filter(Boolean).join(", ")}</span></span><span class="end"><b class="num">${money(m.minor, c, lang())}</b><span class="q">${x.unit === "kg" ? t("per {unit}", { unit: "1 kg" }) : t("each")}</span></span></div>`)}</div>
        <p class="credit">${r.markets?.length ? html`<a href="https://data.humdata.org/dataset/global-wfp-food-prices" target="_blank" rel="noopener noreferrer">World Food Programme</a> (CC BY-IGO)` : ""}${r.shoppers?.length ? html` <a href="https://prices.openfoodfacts.org" target="_blank" rel="noopener noreferrer">Open Prices</a> (ODbL)` : ""}</p>`
        : r.markets === undefined || r.shoppers === undefined ? waits() : html`<p class="q">${t("No free price list knows this thing here. The shops around you do: call two or three and compare.")}</p>`}
      <a class="btn plain" target="_blank" rel="noopener" href="https://www.google.com/search?q=${encodeURIComponent(`${nameOf(x)} ${sizeText(f.unit, f.size) || ""} ${t("price")} ${S.place.name}`)}">${icon.web}${t("Search prices on the internet")}</a>
      ${r.abroad?.length ? html`<h2>${t("The same in other countries")}</h2><ul class="cmp">${[...r.abroad].sort((a, b) => a.minor - b.minor).map((k) => html`<li class="${k.cc === S.place.cc ? "me" : ""}"><span>${k.name}</span><i style="width:${Math.max(3, k.minor / top * 100).toFixed(1)}%"></i><b class="num">${money(round(k.minor), c, lang())}</b></li>`)}</ul><p class="q">${t("Estimates {size}, changed into your money with today's exchange rate.", { size: forOne() })}</p>` : ""}
      <h2>${t("Who sells it near you")}</h2>${sold.length ? html`<div class="list">${sold.slice(0, 5).map(shopRow)}</div><a class="btn plain" href="#shops/t/${x.code}">${t("Show all {n}", { n: num(sold.length) })}</a>` : around.busy ? waits() : html`<a class="btn plain" href="#shops/t/${x.code}">${icon.shop}${t("Find shops for this")}</a>`}</div></div>`;
  },
  async enter(p) {
    const mine = ++turn; f = null; r = {}; S.draw();
    if (!(await needPlace())) return void (location.hash = "#");
    loadKinds().then(() => S.draw(), () => {});
    try { await research.ready(); } catch (e) { return fail(e); }
    x = thing(p[0]);
    if (!x) return void location.replace("#");
    f = facts(x.code, S.place.cc, cur()); S.draw();
    store.set("seen", [x.code, ...(store.get("seen") || []).filter((k) => k !== x.code)].slice(0, 12));
    const put = (k) => (v) => { if (mine === turn) { r[k] = v; S.draw(); } };
    research.markets(x.code, S.place).then(put("markets"), () => put("markets")([])); research.shoppers(x.code, S.place).then(put("shoppers"), () => put("shoppers")([]));
    research.abroad(x.code, f.unit, f.size, S.place).then(put("abroad"), () => {}); if (x.kind === "goods") research.facts(x).then(put("wiki"), () => {});
    if (around.key === `${S.place.lat},${S.place.lon}`) S.draw(); else if (!navigator.connection?.saveData) look(S.place, 2, S.draw, 2.5e6);
  },
  leave() { turn++; },
  acts: { ...stores.rowActs, ...tipActs, size: (el) => { f = facts(x.code, S.place.cc, cur(), { size: el.dataset.v }); S.draw(); const mine = turn; research.abroad(x.code, f.unit, f.size, S.place).then((v) => { if (mine === turn) { r.abroad = v; S.draw(); } }); } },
};
const round = (n) => { const p = 10 ** Math.max(0, String(n).length - 2); return Math.round(n / p) * p; };
export const found = (n) => tn(n, "1 thing", "{n} things");

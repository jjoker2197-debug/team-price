// Shops and services from A to Z around a place, found by the phone itself in open world maps.
import { store } from "../api.js";
import { lang, nameOf as _n, num, t, tn } from "../i18n.js";
import { all, ready, shopKinds, thing } from "../needs.js";
import { film } from "../scene.js";
import { whatsapp } from "../share.js";
import { among, around, kindName, kindNames, kinds, look, second } from "../shops.js";
import { choosePlace, needPlace, S } from "../state.js";
import { tip, tipActs } from "./guide.js";
import { $, chips, empty, head, html, icon, raw, sheet } from "../ui.js";

let K = null, reach = store.get("reach") || 0, view = "", codes = null, title = "", typed = "", most = 40, everyKind = false, sure = false, looked = false, timer;
/** What people look for most, with a photo. */
const FAST = () => [["grocery", t("Groceries"), "grocery_store convenience_store greengrocer farmers_market market_stall public_market"], ["food", t("Restaurants"), "restaurant cafe fast_food_restaurant"], ["health", t("Doctors"), "doctors_office hospital general_dentistry dental_clinic walk_in_clinic primary_care_or_general_clinic outpatient_care_facility"], ["beauty", t("Hair and beauty"), "hair_salon beauty_salon barber"],
  ["build", t("Builders and repair"), "plumbing electrician carpenter contractor building_contractor handyman painting"], ["car", t("Cars"), "automotive_repair auto_parts_store car_wash tire_shop"], ["fashion", t("Clothes"), "clothing_store tailor shoe_store fashion_and_apparel_store"], ["electronics", t("Phones and TV"), "electronics_store mobile_phone_store it_service_and_computer_repair"], ["education", t("Schools"), "school tutoring_service private_tutor college_university"]];
/** The names of all kinds, needed wherever a shop is shown. */
export const loadKinds = async () => { [K] = await Promise.all([kinds(), kindNames()]); };
const wide = () => (reach || around.reach || 2);
export const far = (km) => (km < .95 ? t("{m} m", { m: num(Math.max(10, Math.round(km * 100) * 10)) }) : t("{km} km", { km: num(km < 10 ? Math.round(km * 10) / 10 : Math.round(km)) }));
export const shopRow = (s) => html`<button class="shoprow" data-do="shop-open" data-v="${s.id}" data-k="${s.id}"><span class="line"><b>${s.name}</b><span class="km">${far(s.km)}</span></span>
  <span class="q">${[kindName(K?.get(s.kind)), s.address].filter(Boolean).join(" · ")}</span>${s.sure < .5 ? html`<span class="q"><b>${t("Not confirmed: call first")}</b></span>` : ""}</button>`;

/** Everything about one shop, and what the person can do with it. */
function open(id) {
  const s = around.shops.get(id), k = K?.get(s.kind), sells = all().filter((x) => x.known && x.shops.includes(s.kind)).slice(0, 10), tel = s.phone, wa = /^\+\d{9,15}$/.test(tel) ? tel.slice(1) : "";
  const hello = t("Hello {shop}! Some neighbours and I want to buy together. Which price can you make for a group?", { shop: s.name });
  sheet.open(() => html`<h2>${s.name}</h2><p class="q">${[kindName(k), t("{far} away", { far: far(s.km) })].filter(Boolean).join(", ")}</p>${s.address ? html`<p>${s.address}</p>` : ""}${tel ? html`<p><a href="tel:${tel}"><b>${tel}</b></a></p>` : ""}${s.hours ? html`<p class="q">${s.hours}</p>` : ""}
    <div class="acts">${tel ? html`<a href="tel:${tel}">${icon.phone}${t("Call")}</a>` : ""}${wa ? html`<a target="_blank" rel="noopener" href="${whatsapp(hello, wa)}">${icon.chat}WhatsApp</a>` : ""}<a target="_blank" rel="noopener" href="https://www.google.com/maps/dir/?api=1&destination=${s.lat},${s.lon}">${icon.route}${t("Show me the way")}</a>${s.web ? html`<a target="_blank" rel="noopener noreferrer" href="${s.web}">${icon.web}${t("Website")}</a>` : ""}</div>
    ${s.sure < .5 ? html`<p class="note">${icon.warn}${t("The map is not sure that this shop is still there. Call before you go.")}</p>` : ""}
    ${sells.length ? html`<h3>${t("Buy together from shops like this")}</h3><div class="pick">${sells.map((x) => html`<a href="#item/${x.code}">${_n(x)}</a>`)}</div>` : ""}
    <p class="credit">${s.id.startsWith("osm") ? raw('© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>') : raw('<a href="https://overturemaps.org" target="_blank" rel="noopener">Overture Maps</a>')}. ${t("Details can be old. The app does not check them.")}</p>`);
}
/** Looks in a small circle first. Where little is found, as in a village, the circle grows by itself. */
function go(more = 0) {
  const step = reach || [2, 5, 10, 25][more];
  looked = true;
  look(S.place, step, () => {
    clearTimeout(timer); timer = setTimeout(S.draw, 120);
    if (around.busy) return;
    if (!reach && more < 3 && !around.trouble && !around.left && (codes ? among(codes, step).length < 8 : around.shops.size < 250)) return go(more + 1);
    if (codes && among(codes, wide()).length < 12) second(codes.slice(0, 12), S.place, Math.max(5, wide())).then((n) => n && S.draw());
  }, step > 5 ? 9e6 : 6e6);
}
const counts = () => { const c = new Map(); for (const s of around.shops.values()) if (s.km <= wide()) c.set(s.kind, (c.get(s.kind) || 0) + 1); return c; };

export const stores = {
  nav: "shops",
  render() {
    const place = html`<button class="link" data-do="place">${icon.pin}${S.place?.name || t("Choose your area")}</button>`;
    const kmChips = html`<div class="scrollx">${chips("reach", [[0, t("Nearest")], ...[1, 2, 5, 10, 25].map((n) => [n, t("{km} km", { km: n })])], reach)}</div>`;
    const status = around.trouble ? html`<p class="note">${t("The map did not answer. Check your internet.")} <button class="link" data-do="again">${t("Try again")}</button></p>` : around.busy ? html`<div class="bar3" role="status" aria-label="${t("Looking for shops around you")}"><i></i></div>` : "";
    const used = html`<p class="credit">${t("Found with your own internet: {mb} MB.", { mb: num(around.bytes / 1e6) })} ${raw('<a href="https://overturemaps.org" target="_blank" rel="noopener">Overture Maps</a>, © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>.')} ${t("Details can be old. The app does not check them.")}</p>`;
    const left = !around.busy && around.left ? html`<button class="btn plain" data-do="further">${t("Load the rest of this circle")}</button>` : "";
    if (codes || typed.length > 1) {
      let hits = among(codes, wide(), typed); if (sure) hits = hits.filter((s) => s.phone);
      const alike = !codes && K ? [...K.values()].filter((k) => kindName(k).toLowerCase().includes(typed.toLowerCase())).slice(0, 8) : [];
      return html`${codes ? head(title, S.place?.name) : html`<header class="top"><div><h1 tabindex="-1">${t("Shops and services")}</h1></div>${place}</header>`}<div class="pad narrow"><div class="find">${icon.search}<input id="shop-q" data-in="type" value="${typed}" autocomplete="off" enterkeyhint="search" placeholder="${t("Name of a shop or a service")}" aria-label="${t("Name of a shop or a service")}">${typed ? html`<button class="round" data-do="clear" aria-label="${t("Clear")}">${icon.close}</button>` : ""}</div>${kmChips}
        ${alike.length ? html`<div class="pick">${alike.map((k) => html`<a href="#shops/k/${k.code}">${kindName(k)}</a>`)}</div>` : ""}${status}
        ${hits.length ? html`<div class="line"><p class="q">${tn(hits.length, "1 found within {km} km", "{n} found within {km} km", { km: wide() })}</p><button class="link" data-do="phone-only" aria-pressed="${String(sure)}">${sure ? icon.tick : icon.phone}${t("With phone number")}</button></div><div class="list">${hits.slice(0, most).map(shopRow)}</div>${hits.length > most ? html`<button class="btn plain" data-do="more">${t("Show more")}</button>` : ""}` : around.busy ? "" : empty("", t("Nothing found in this circle"), t("Try a bigger circle, or look on Google Maps."), html`<a class="btn plain" target="_blank" rel="noopener" href="https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${title || typed} ${S.place?.name}, ${S.place?.label}`)}">${icon.route}Google Maps</a>`)}${left}${used}</div>`;
    }
    const c = counts(), list = K ? [...K.values()].filter((k) => everyKind || c.has(k.code)).map((k) => [kindName(k), k, c.get(k.code) || 0]).sort((a, b) => a[0].localeCompare(b[0], lang())) : [];
    let letter = "";
    return html`<header class="top"><div><h1 tabindex="-1">${t("Shops and services")}</h1></div>${place}</header><div class="pad"><div class="find">${icon.search}<input id="shop-q" data-in="type" value="${typed}" autocomplete="off" enterkeyhint="search" placeholder="${t("Name of a shop or a service")}" aria-label="${t("Name of a shop or a service")}"></div>${kmChips}${status}
      ${tip("shops")}
      <div class="tiles nine">${FAST().map(([theme, name, k]) => html`<a href="#shops/f/${theme}"><img src="media/s/${theme}.webp" alt="" width="120" height="120"><b>${name}</b><span class="q">${around.shops.size ? ((n) => (n || !around.busy ? num(n) : ""))(among(k.split(" "), wide()).length) : ""}</span></a>`)}</div>
      <h2>${t("Everything from A to Z")}</h2><p class="q">${around.shops.size ? tn([...c.values()].reduce((a, b) => a + b, 0), "1 shop or service within {km} km", "{n} shops and services within {km} km", { km: wide() }) : !S.place ? t("Choose your area") : around.trouble ? "" : around.busy || !looked ? t("Looking for shops around you") : t("Nothing found in this circle")}</p>
      <div class="seg"><button data-do="kinds" data-v="" aria-pressed="${String(!everyKind)}">${t("Here now")}</button><button data-do="kinds" data-v="1" aria-pressed="${String(everyKind)}">${t("Every kind in the world")}</button></div>
      <div class="list">${list.map(([name, k, n]) => { const l = [...name.normalize("NFD")][0]?.toUpperCase(), first = l !== letter; letter = l; return html`${first ? html`<p class="letter" id="abc-${l}" data-k="l-${l}">${l}</p>` : ""}<a class="row2" href="#shops/k/${k.code}" data-k="k-${k.code}"><b>${name}</b><span class="q">${n ? num(n) : ""}</span></a>`; })}</div>${left}${used}
      <a class="film-card" href="#shop">${film("seller")}<b>${t("Do you have a shop?")}</b><span>${t("Offer once to a whole team of neighbours. Free.")}</span></a></div>`;
  },
  async enter(p) {
    [view, , title] = [p[0] || "", 0, ""]; typed = ""; most = 40; codes = null; sure = looked = false; S.draw();
    if (!(await needPlace())) return void (location.hash = "#");
    await Promise.all([loadKinds(), view === "t" ? ready() : ready().catch(() => {})]);
    if (view === "k" && K.has(p[1])) { codes = [p[1]]; title = kindName(K.get(p[1])); }
    else if (view === "f") { const f = FAST().find((x) => x[0] === p[1]); if (f) { codes = f[2].split(" "); title = f[1]; } }
    else if (view === "t" && thing(p[1])) { const x = thing(p[1]); codes = shopKinds(x.code, x.theme); title = _n(x); }
    S.draw(); go();
  },
  leave() { clearTimeout(timer); },
  rowActs: { "shop-open": (el) => open(el.dataset.v) },
  acts: {
    ...tipActs, "shop-open": (el) => open(el.dataset.v), place: async () => { if (await choosePlace()) go(); }, again: () => go(), further: () => { look(S.place, wide(), S.draw, around.bytes + 8e6); },
    reach: (el) => { reach = +el.dataset.v; store.set("reach", reach || null); most = 40; S.draw(); go(); }, more: () => { most += 60; S.draw(); }, kinds: (el) => { everyKind = !!el.dataset.v; S.draw(); }, "phone-only": () => { sure = !sure; S.draw(); },
    type: (el) => { typed = el.value; most = 40; clearTimeout(timer); timer = setTimeout(S.draw, 180); }, clear: () => { typed = ""; $("#shop-q").value = ""; S.draw(); },
  },
};

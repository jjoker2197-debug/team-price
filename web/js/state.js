// What this phone knows: the person, their place, the list of things. And the two questions the app may have to ask first.
import { fail, get, link, post, put, sayProblem, setToken, signedIn, store } from "./api.js";
import { groupOf, lang, nameOf, num, t, tn } from "./i18n.js";
import { all, suggest, thing as fromAll } from "./needs.js";
import { ready } from "./research.js";
import { $, busy, esc, html, icon, raw, sheet, toast } from "./ui.js";
import { countries, has, make, placeAt, placesIn, quick, search, states } from "./world.js";

export const S = { me: store.get("me"), place: store.get("place"), things: { themes: [], things: [] }, start: null, draw: () => {} };
/** Grey bars while the server is asked. When it does not answer: say so, never "there is nothing". */
export const waiting = (n = 3) => link.trouble ? html`<div class="note"><p>${sayProblem(link.trouble)}</p><button class="btn plain" data-do="retry">${icon.again}${t("Try again")}</button></div>` : html`${Array.from({ length: n }, () => html`<div class="wait"></div>`)}`;
export const cur = () => S.place?.currency || "INR";
export const setMe = (me) => { S.me = me; store.set("me", me); if (me?.place && !S.place) setPlace(me.place); };
export const setPlace = (p) => { S.place = p; store.set("place", p); };
/** One thing by its code, from the full list, or from the short one while the full list is still loading. */
export const thing = (code) => { const x = fromAll(code); return x ? { ...x, size: x.sizes[0] } : S.things.things.find((k) => k.code === code); };
/** Search one of all things. themes: only these kinds. */
export async function pickThing(themes, title = t("For what?")) {
  try { await ready(); } catch (e) { return void fail(e); }
  let q = "";
  const fits = (x) => !themes?.length || themes.includes(x.theme);
  return sheet.open(() => { const hits = q.length > 1 ? suggest(q, lang(), S.place?.cc, 200).filter(fits).slice(0, 40) : all().filter((x) => x.known && fits(x)).slice(0, 80);
    return html`<h2>${title}</h2><div class="find">${icon.search}<input id="pick-q" data-in="pick-q" autocomplete="off" placeholder="${t("Search a thing or a service")}" aria-label="${t("Search a thing or a service")}"></div>
    <div class="list">${hits.map((x) => html`<button class="row2" data-do="pick-it" data-v="${x.code}"><b>${nameOf(x)}</b><span class="q">${groupOf(x)}</span></button>`)}</div>${hits.length ? "" : html`<p class="q">${t("Nothing found with this word.")}</p>`}`; },
  { "pick-q": (el) => { q = el.value.trim(); sheet.draw(); }, "pick-it": (el) => sheet.close(el.dataset.v) });
}

// ---------------------------------------------------------------- where?
/** Any place on earth: typed, the one where the person stands, or picked step by step: country, state, district, village. */
export async function choosePlace(title = t("Where do you live?"), save = true) {
  let q = "", found = null, older = false, busyNow = false, looking = 0, way = [], list = null, filter = "", more = 120;
  const deep = ["", t("Search a state"), t("Search a district"), t("Search a town or village")];
  const open = async (step, el) => {
    way = step; list = null; filter = ""; more = 120; if (el) sheet.draw();
    try {
      const [c, s, d] = way;
      list = d ? await placesIn(c.cc, d) : s ? s.parts : c ? await states(c.cc) : await countries();
      if (s && !d && list.length === 1) return open([c, s, list[0]]);  // a state without districts
      if (c && !s && list.length === 1) return open([c, list[0]]);
    } catch { list = "bad"; }
    if ($("#sheet").open) { sheet.draw(); $("#sheet").scrollTop = 0; }
  };
  const p = await sheet.open(() => {
    if (way !== null && list !== null && !q) {
      const hits = list === "bad" ? [] : filter ? list.filter((x) => has(x.name, filter)) : list, level = way.length;
      return html`<h2>${way.at(-1)?.name || t("All countries")}</h2>${level ? html`<button class="link" data-do="place-up">${icon.back}${way.at(-2)?.name || t("All countries")}</button>` : html`<button class="link" data-do="place-type">${icon.back}${t("Type a place")}</button>`}
        ${list === "bad" ? html`<p class="note">${t("The list could not be loaded. Check your internet and try again.")}</p><button class="btn plain" data-do="place-again">${t("Try again")}</button>` : html`<div class="find">${icon.search}<input id="place-f" data-in="place-filter" autocomplete="off" placeholder="${deep[level] || t("Search a country")}" aria-label="${deep[level] || t("Search a country")}"></div>
        <div class="list">${hits.slice(0, more).map((x) => html`<button class="row2" data-do="place-in" data-v="${list.indexOf(x)}"><b>${x.name}</b><span class="q">${level < 3 ? tn(x.n, "1 place", "{n} places") : x.pop ? t("{n} people", { n: num(x.pop) }) : ""}</span></button>`)}</div>
        ${!hits.length ? html`<p class="q">${t("Nothing found. Try another spelling, or go back and type the name.")}</p>` : hits.length > more ? html`<button class="btn plain" data-do="place-more">${t("Show more")}</button>` : ""}`}`;
    }
    return html`<h2>${title}</h2><p class="q">${t("More than 5 million cities, towns and villages in all countries. Only your area is needed, never your address.")}</p>
      <div class="find">${icon.search}<input id="place-q" placeholder="${t("Village, town, city or postal code")}" aria-label="${t("Village, town, city or postal code")}" autocomplete="off" enterkeyhint="search" data-in="place-q"></div>
      ${busyNow ? html`<div class="bar3"><i></i></div>` : ""}<div class="list" id="place-list" role="status">${found === "none" ? html`<p class="q">${t("Nothing found. Try another spelling, or pick it from the list of countries.")}</p>` : found === "bad" ? html`<p class="q">${t("No answer from the place search. Check your internet, or pick your place from the list of countries.")}</p>` : found?.map((x, i) => html`<button class="row2" data-do="place-pick" data-v="${i}"><span class="grow"><b>${x.name}</b><span class="q">${x.label}</span></span></button>`)}</div>
      <div class="col"><button class="btn plain" data-do="place-here">${icon.pin}${t("Use where I am now")}</button><button class="btn plain" data-do="place-world">${icon.web}${t("Pick from all countries")}</button></div>`;
  }, {
    "place-q": (el) => {
      q = el.value.trim(); const mine = ++looking;
      if (q.length < 2) { found = null; busyNow = false; return sheet.draw(); }
      const here = S.place?.cc, sort = (all) => all.filter(Boolean).sort((a, b) => (b.cc === here) - (a.cc === here));
      older = true; // what is on the screen belongs to fewer letters, until one of the two searches has answered
      quick(q).then((r) => { if (mine === looking && older) { found = r.length ? sort(r) : null; older = false; sheet.draw(); } }).catch(() => {});
      busyNow = true; sheet.draw();
      setTimeout(async () => {
        if (mine !== looking) return;
        try { const r = await search(q); if (mine === looking) found = r.length ? sort(r) : !older && found?.length ? found : "none"; } catch { if (mine === looking && (older || !found?.length)) found = "bad"; }
        if (mine === looking) { busyNow = older = false; sheet.draw(); }
      }, 500);
    },
    "place-here": (el) => {
      if (!navigator.geolocation) return toast(t("This phone does not share its place. Type your area."), true);
      const still = sheet.still(); busy(el, true);
      navigator.geolocation.getCurrentPosition(async ({ coords: c }) => { const at = await placeAt(c.latitude, c.longitude); busy(el, false); if (!still()) return; if (at) sheet.close(at); else toast(t("Your place could not be read. Type your area."), true); },
        () => { busy(el, false); if (still()) toast(t("Your place could not be read. Type your area."), true); }, { timeout: 15000, maximumAge: 600000 });
    },
    "place-pick": (el) => sheet.close(found[el.dataset.v]),
    "place-world": (el) => { busy(el, true); q = ""; const c = S.place?.cc; open([]).then(() => c && 0); }, "place-type": () => { list = null; way = []; sheet.draw(); }, "place-up": (el) => open(way.slice(0, -1), el), "place-again": (el) => open(way, el),
    "place-filter": (el) => { filter = el.value.trim(); more = 120; sheet.draw(); }, "place-more": () => { more += 400; sheet.draw(); },
    "place-in": async (el) => {
      const x = list[el.dataset.v];
      if (way.length < 3) return open([...way, x], el);
      const [c, s, d] = way, still = sheet.still(), at = await make(x.name, [d.name, s.name], c.cc, x.lat, x.lon); if (still()) sheet.close(at);
    },
  });
  if (p && save) { setPlace(p); if (signedIn()) put("/v1/me", { place: p }).then(setMe).catch(() => {}); S.draw(); }
  return p;
}
export const needPlace = async () => S.place || choosePlace();

// ---------------------------------------------------------------- who?
export async function needMe() {
  if (signedIn()) { if (!S.me) try { setMe(await get("/v1/me")); } catch (e) { fail(e); return false; } return true; }
  const made = await sheet.open(() => html`<h2>${t("What should the others call you?")}</h2><p class="q">${t("A first name is enough. No password, no email.")}</p>
    <form data-submit="me-save"><div class="field"><input id="me-name" maxlength="30" required autocomplete="given-name" placeholder="${t("Your first name")}" aria-label="${t("Your first name")}"></div>
    <label class="check"><input type="checkbox" id="me-ok" required><span>${raw(t("I am 18 or older and agree to the {rules}.", { rules: `<a href="#rules" data-do="sheet-close">${esc(t("rules"))}</a>` }))}</span></label>
    <button class="btn">${t("Go on")}</button></form><button class="link" data-do="me-old">${t("I used Team Price on another phone")}</button>`, {
    "me-save": async (form) => {
      const still = sheet.still(); busy($(".btn", form), true);
      try {
        const r = await post("/v1/me", { name: $("#me-name").value.trim(), lang: lang(), place: S.place, accept_rules: true });
        setToken(r.token); store.set("recovery", r.recovery); setMe(r.me); if (still()) sheet.close(true); else dispatchEvent(new Event("signed-in"));
      } catch (e) { busy($(".btn", form), false); fail(e); }
    },
    "me-old": () => { sheet.drop(); location.hash = "#me/recover"; },
  });
  if (made) window.dispatchEvent(new Event("signed-in"));
  return !!made;
}

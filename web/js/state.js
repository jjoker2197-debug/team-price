// What this phone knows: the person, their place, the list of things. And the two questions the app may have to ask first.
import { fail, get, link, post, put, sayProblem, setToken, signedIn, store } from "./api.js";
import { lang, t } from "./i18n.js";
import { $, busy, esc, html, icon, raw, sheet, toast } from "./ui.js";

export const S = { me: store.get("me"), place: store.get("place"), things: { themes: [], things: [] }, start: null, draw: () => {} };
/** Grey bars while the server is asked. When it does not answer: say so, never "there is nothing". */
export const waiting = (n = 3) => link.trouble ? html`<div class="note"><p>${sayProblem(link.trouble)}</p><button class="btn plain" data-do="retry">${icon.again}${t("Try again")}</button></div>` : html`${Array.from({ length: n }, () => html`<div class="wait"></div>`)}`;
export const cur = () => S.place?.currency || "INR";
export const setMe = (me) => { S.me = me; store.set("me", me); if (me?.place && !S.place) setPlace(me.place); };
export const setPlace = (p) => { S.place = p; store.set("place", p); };
export const things = (theme) => S.things.things.filter((x) => x.theme === theme);
export const thing = (code) => S.things.things.find((x) => x.code === code);

// ---------------------------------------------------------------- where?
let found = null, looking = 0;
export async function choosePlace(title = t("Where do you live?")) {
  found = null;
  const p = await sheet.open(() => html`<h2>${title}</h2><p class="q">${t("Only your area is needed, never your address.")}</p>
    <div class="field"><input id="place-q" placeholder="${t("Area, town or city")}" aria-label="${t("Area, town or city")}" autocomplete="off" enterkeyhint="search" data-in="place-q"></div>
    <button class="btn plain" data-do="place-here">${icon.pin}${t("Use where I am now")}</button>
    <div class="list" id="place-list" role="status">${found === "none" ? html`<p class="q">${t("Nothing found. Try the name of your town.")}</p>` : found?.map((x, i) => html`<button class="row2" data-do="place-pick" data-v="${i}"><b>${x.name}</b><span class="q">${x.label}</span></button>`)}</div>`, {
    "place-q": (el) => {
      const q = el.value.trim(), mine = ++looking;
      if (q.length < 3) return;
      setTimeout(async () => {
        if (mine !== looking) return;
        try { const r = await get("/v1/places", { q, lang: lang() }); if (mine === looking) { found = r.length ? r : "none"; sheet.draw(); } } catch (e) { if (mine === looking) fail(e); }
      }, 450);
    },
    "place-here": (el) => {
      if (!navigator.geolocation) return toast(t("This phone does not share its place. Type your area."), true);
      busy(el, true);
      navigator.geolocation.getCurrentPosition(async ({ coords: c }) => {
        // Rounded to about one kilometre before it leaves the phone.
        try { sheet.close(await get("/v1/places/near", { lat: c.latitude.toFixed(2), lon: c.longitude.toFixed(2), lang: lang() })); } catch (e) { busy(el, false); fail(e); }
      }, () => { busy(el, false); toast(t("Your place could not be read. Type your area."), true); }, { timeout: 15000, maximumAge: 600000 });
    },
    "place-pick": (el) => sheet.close(found[el.dataset.v]),
  });
  if (p) { setPlace(p); if (signedIn()) put("/v1/me", { place: p }).then(setMe).catch(() => {}); S.draw(); }
  return p;
}
export const needPlace = async () => S.place || choosePlace();

// ---------------------------------------------------------------- who?
export async function needMe() {
  if (signedIn()) return true;
  const made = await sheet.open(() => html`<h2>${t("What should the others call you?")}</h2><p class="q">${t("A first name is enough. No password, no email.")}</p>
    <form data-submit="me-save"><div class="field"><input id="me-name" maxlength="30" required autocomplete="given-name" placeholder="${t("Your first name")}" aria-label="${t("Your first name")}"></div>
    <label class="check"><input type="checkbox" id="me-ok" required><span>${raw(t("I am 18 or older and agree to the {rules}.", { rules: `<a href="#rules" data-do="sheet-close">${esc(t("rules"))}</a>` }))}</span></label>
    <button class="btn">${t("Go on")}</button></form><button class="link" data-do="me-old">${t("I used Team Price on another phone")}</button>`, {
    "me-save": async (form) => {
      busy($(".btn", form), true);
      try {
        const r = await post("/v1/me", { name: $("#me-name").value.trim(), lang: lang(), place: S.place, accept_rules: true });
        setToken(r.token); store.set("recovery", r.recovery); setMe(r.me); sheet.close(true);
      } catch (e) { busy($(".btn", form), false); fail(e); }
    },
    "me-old": () => { sheet.close(); location.hash = "#me/recover"; },
  });
  if (made) window.dispatchEvent(new Event("signed-in"));
  return !!made;
}

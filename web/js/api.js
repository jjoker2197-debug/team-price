// Talks to the server. Remembers who this phone is with a secret key kept only here.
import { t } from "./i18n.js";
import { toast } from "./ui.js";

export const store = {
  get(k) { try { return JSON.parse(localStorage.getItem("tp." + k)); } catch { return null; } },
  set(k, v) { try { if (v == null) localStorage.removeItem("tp." + k); else localStorage.setItem("tp." + k, JSON.stringify(v)); } catch { /* private window: lives until closed */ } },
};
export const config = { api: "", site: location.origin + location.pathname, android: "" };
export async function loadConfig() { Object.assign(config, await fetch("config.json").then((r) => r.json()).catch(() => ({}))); if (location.hostname === "localhost") config.api = ""; }

export class Problem extends Error { constructor(code, status) { super(code); this.code = code; this.status = status; } }

let token = store.get("token");
export const signedIn = () => !!token;
export const myToken = () => token;
export function setToken(v) { token = v; store.set("token", v); store.set("kept", null); }

export async function call(method, path, { query, body, admin, wait = 75 } = {}) {
  const q = query ? "?" + new URLSearchParams(Object.entries(query).filter(([, v]) => v != null && v !== "")) : "";
  // A free server sleeps when nobody uses it and needs up to a minute to wake: say so instead of just waiting.
  const slow = setTimeout(() => toast(t("The server is waking up. This can take a minute the first time.")), 5000);
  let r;
  try {
    r = await fetch(config.api + path + q, { method, signal: AbortSignal.timeout(wait * 1000), headers: { ...(token && { Authorization: "Bearer " + token }), ...(body && { "Content-Type": "application/json" }), ...(admin && { "X-Admin": admin }) }, body: body && JSON.stringify(body) });
  } catch { throw new Problem(navigator.onLine === false ? "offline" : "no_answer", 0); } finally { clearTimeout(slow); }
  const data = await r.json().catch(() => null);
  if (r.ok && data != null) return data;
  if (r.status === 401 && token) { setToken(null); store.set("me", null); }
  throw new Problem(data?.error || (r.status === 422 ? "check_input" : r.status === 429 ? "slow_down" : "server"), r.status);
}
export const get = (path, query, more) => call("GET", path, { query, ...more });

// ---- without a connection: the last answer stays on this phone for a week, and is always shown with its age
export const link = { old: 0, trouble: null, turn: 0 };
/** Asked before something slow: is the person still on the same screen when the answer comes? */
export const staying = () => { const mine = link.turn; return () => mine === link.turn; };
const kept = () => Object.fromEntries(Object.entries(store.get("kept") || {}).filter(([, k]) => k.at > Date.now() / 1000 - 7 * 86400));
export const tidy = () => store.set("kept", kept());
function keep(key, r) {
  const all = { ...kept(), [key]: { at: Date.now() / 1000, r } };
  store.set("kept", Object.fromEntries(Object.entries(all).sort((a, b) => b[1].at - a[1].at).slice(0, 25)));
}
/** An answer that is newer than the kept one, for example after joining a team. */
export const remember = (path, r) => keep(path + "?", r);
/** Asks the server and hands the answer to show(). When it is slow or does not answer, show(answer, true) gets the kept one first and link.old says how old it is. */
export async function getKept(path, query, more, show) {
  const key = path + "?" + new URLSearchParams(Object.entries(query || {}).filter(([k, x]) => k !== "v" && x != null)), had = kept()[key], turn = link.turn;
  const fall = () => { if (turn !== link.turn) return; link.old = had.at; show(had.r, true); };
  const early = had && setTimeout(fall, 2500);
  try {
    const r = await get(path, query, more);
    if (!r.same) keep(key, r);
    if (turn === link.turn) { link.old = 0; link.trouble = null; }
    clearTimeout(early); show(r);
  } catch (e) {
    clearTimeout(early);
    if (had && (!e.status || e.status >= 500)) return fall();
    if (turn === link.turn) link.trouble = e;
    throw e;
  }
}
/** What is sent goes in the body, never in the address: addresses can end up in log files. */
export const post = (path, body = {}) => call("POST", path, { body });
export const put = (path, body) => call("PUT", path, { body });
export const del = (path) => call("DELETE", path);

/** What went wrong, in words a person can act on. */
export function sayProblem(e) {
  const known = {
    offline: t("No internet right now. Try again when you are connected."), no_answer: t("The server did not answer. Try again in a minute."), server: t("Something went wrong on the server. Try again."),
    slow_down: t("That was a lot at once. Wait a few minutes."), check_input: t("Something in the form is missing or not possible. Check it and try again."), sign_in: t("This phone is not known any more. Enter your name again, or use your recovery code."),
    name: t("Please use another name."), need: t("Write what you need in a few words."), not_here: t("This cannot be bought or written here."), size: t("Check the size."), too_many_teams: t("You already have 12 open teams. Finish one first."),
    no_team: t("This team is not here any more."), gone: t("This is not here any more."), too_late: t("Too late: this team has already moved on."), team_full: t("This team is full."), own_shop: t("Your own shop made an offer here, so you cannot join as a buyer."),
    own_team: t("You are a buyer in this team, so your shop cannot make an offer."), not_possible: t("You cannot join this team."), offer_gone: t("This offer was taken back."), only_starter: t("Only the person who started the team can do this."),
    no_offer_yet: t("There is no offer for this team size yet."), pick_slot: t("Choose a time first."), shop_full: t("The shop has no room left for this quantity."), not_in_team: t("Join the team first."), shop: t("Check the shop's name and what you sell."),
    phone: t("Check the phone number."), no_shop: t("Add your shop first."), shop_held: t("This shop is on hold because people reported it."), other_currency: t("This team pays in another currency than your shop."), withdrawn_before: t("You took your offer back. You cannot offer again in this team."),
    only_cheaper: t("A price can only go down. Every number of people must stay the same or get cheaper."), many_offers: t("This team already has 30 offers."), too_many: t("That is the most you can have. Remove one first."), wrong_code: t("No customer has this code. Check the four digits."),
    already_served: t("This code was used already."), price_changed: t("The price has changed. Look at it again before you say yes."), customers_wait: t("Some customers are still waiting for you. Serve them first."), not_your_deal: t("This is not one of your deals."), too_early: t("You can rate the shop after you have been there."), empty: t("Write something first."), wrong_recovery: t("This recovery code does not fit. Check every letter."),
    places_busy: t("The place search is busy. Try again in a moment."), no_place: t("No place found there. Type the name of your area."), map_busy: t("The free map service is busy. Try again in a minute."), not_owner: t("That key does not fit."),
    offer_tiers_start: t("The first price must start at 1."), offer_tiers_order: t("Every step needs more people than the one before."), offer_tiers_rise: t("The price cannot go up when more people buy."), offer_price: t("Every step needs a price."),
    offer_fees: t("Give every extra cost a name."), offer_cut: t("Your lowest price must be more than zero and not above your best price."), offer_qty: t("The most you can take must not be less than the least."),
  };
  return known[e?.code] || known.server;
}
export const fail = (e) => { if (!(e instanceof Problem)) console.error(e); toast(sayProblem(e), true); };

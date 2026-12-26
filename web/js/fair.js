// Is a price good? Only says what is known, and always where it comes from.
import { lang, t } from "./i18n.js";
import { money } from "./money.js";
import { html, icon } from "./ui.js";

export const range = (u, cur) => (u.low === u.high ? money(u.low, cur, lang()) : t("{low} to {high}", { low: money(u.low, cur, lang()), high: money(u.high, cur, lang()) }));
const site = (s) => { try { return new URL(s.url).hostname.replace(/^www\./, ""); } catch { return s.name; } };
export const links = (sources) => html`<span class="srcs">${sources.slice(0, 5).map((s) => (s.url?.startsWith("https://") ? html`<a href="${s.url}" target="_blank" rel="noopener noreferrer">${s.name && s.name.length < 40 ? s.name : site(s)}</a>` : ""))}</span>`;

export function verdict(price, u) {
  if (price < u.low) return ["good", t("Below the usual price")];
  return price <= u.high ? ["ok", t("Within the usual price")] : ["high", t("Above the usual price. More shops may help.")];
}
/** usual: {low, high, basis: "real" | "guide", sources}; price: what one costs now, everything included, or null */
export function fair(usual, price, cur) {
  if (!usual) return html`<p class="q">${t("No usual price is known for this yet. Compare the offers of several shops.")}</p>`;
  const top = Math.max(usual.high * 1.25, price || 0), at = (n) => Math.min(100, n / top * 100).toFixed(1), v = price != null && verdict(price, usual);
  return html`<div class="fair"><p>${t("Usual price for one:")} <b>${range(usual, cur)}</b></p><div class="ruler" aria-hidden="true"><i style="left:${at(usual.low)}%;width:${(at(usual.high) - at(usual.low)).toFixed(1)}%"></i>${price != null ? html`<b class="${v[0]}" style="left:${at(price)}%"></b>` : ""}</div>
    ${v ? html`<p class="v ${v[0]}">${v[0] === "high" ? icon.warn : icon.tick}<b>${v[1]}</b></p>` : ""}<p class="q">${usual.basis === "real" ? html`${t("From prices written on:")} ${links(usual.sources)}` : t("A careful estimate from our price guide for your country, not a live price.")}</p></div>`;
}
/** What the internet search found: {found: null | {low, high, kind, sources}, asleep} */
export function online(r, price, cur) {
  if (!r.found) return html`<p class="q">${r.asleep ? t("The price search is still waking up. Try again in a minute.") : t("No price found that two websites agree on. So the app shows none.")}</p>`;
  const v = price != null && verdict(price, r.found);
  return html`<div class="fair"><p>${t("Found on the internet for one:")} <b>${range(r.found, cur)}</b></p>${v ? html`<p class="v ${v[0]}">${v[0] === "high" ? icon.warn : icon.tick}<b>${v[1]}</b></p>` : ""}<p class="q">${t("Written on:")} ${links(r.found.sources)}</p><p class="q">${t("Websites can mean another size or brand. Open them to be sure.")}</p></div>`;
}

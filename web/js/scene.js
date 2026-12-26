// The picture of a team: real members pull the price board down on ropes, in front of a photo or film of the thing they want.
import { t } from "./i18n.js";
import { html, raw } from "./ui.js";

const CLOTH = ["#d3125c", "#ffffff", "#0d7f86", "#ef5b25", "#7a2bbf", "#2a0b22"], SKIN = ["#8a5433", "#c98a5e", "#e8b48c", "#5c3722", "#a96f47"], HAIR = ["#23130f", "#3b2218", "#23130f", "#75625c"];
export const person = (x, y, i, cloth, up = true) => `<g transform="translate(${x} ${y})">${up
  ? `<path d="M-11-28-14-62M11-28 14-62" stroke="${SKIN[i % 5]}" stroke-width="6" stroke-linecap="round"/><path d="M-16 0V-22Q-16-37 0-37T16-22V0Z" fill="${cloth}"/><path d="M4-36.5Q16-35 16-22V0H6Z" fill="#000" opacity=".13"/><circle cy="-46" r="10.5" fill="${SKIN[i % 5]}"/><path d="M-11-46A11 11 0 0 1 11-46Q8-53 1-53-7-53-11-46Z" fill="${HAIR[i % 4]}"/>`
  : `<path d="M-15-1V-22Q-15-36 0-36T15-22V-1" fill="#ffffff59" stroke="#2a0b22" stroke-opacity=".45" stroke-width="1.5" stroke-dasharray="4 4"/><circle cy="-46" r="10" fill="#ffffff59" stroke="#2a0b22" stroke-opacity=".45" stroke-width="1.5" stroke-dasharray="4 4"/>`}</g>`;
const SPOTS = [];
for (const [c, y, x] of [[7, 212, 36], [6, 238, 60], [7, 266, 36]]) for (let i = 0; i < c; i++) SPOTS.push([x + i * 48, y]);
const ORDER = [16, 10, 3, 14, 12, 18, 8, 1, 5, 15, 11, 19, 2, 17, 7, 4, 9, 13, 0, 6];

/** One drawn person per real member (up to 20 fit), a dashed place for each one still missing. */
export function scene({ theme, people, goal, small, price, share }) {
  const places = Math.min(20, Math.max(goal, people)), here = Math.min(people, places), down = Math.round(74 * Math.min(1, share));
  const crowd = SPOTS.map(([x, y], i) => { const k = ORDER.indexOf(i); return k < places ? `<g data-k="p${i}" class="${k < here ? "in" : ""}">${person(x, y, i, CLOTH[(i * 5 + 1) % 6], k < here)}</g>` : ""; }).join("");
  const size = Math.min(36, Math.floor(205 / Math.max(4, price.length) * 1.75));
  return html`<div class="scene">${film(theme)}<svg viewBox="0 0 360 268" role="img" aria-label="${t("{n} people pull the price board down. Each new person pulls it lower.", { n: people })}">
    <path d="M0 196Q180 178 360 196V268H0Z" fill="#ffd335"/><g class="board" style="transform:translateY(${down}px)"><path d="M105 14V-200M255 14V-200" stroke="#fff" stroke-width="3"/><path d="M96 80V${212 - down}M180 80V${200 - down}M264 80V${212 - down}" stroke="#e08a3c" stroke-width="4"/>
    <rect x="66" y="16" width="236" height="70" rx="12" fill="#2a0b22" opacity=".35"/><rect x="62" y="10" width="236" height="70" rx="12" fill="#fff" stroke="#2a0b22" stroke-width="3"/><circle cx="105" cy="19" r="3.5" fill="#2a0b22"/><circle cx="255" cy="19" r="3.5" fill="#2a0b22"/>
    <text class="s" x="180" y="33">${small}</text><text x="180" y="68" style="font-size:${size}px">${price}</text></g>${raw(crowd)}</svg></div>`;
}
const THEMES = "any food grocery bike car fuel travel hotel health electronics appliance home build utility fashion beauty jewellery furniture education event fun pets farm courier office rent".split(" ");
const FILMS = ["hero", "how", "how2", "how3", "how4", "shop"];
export const themeOf = (x) => (THEMES.includes(x) ? x : "any");
/** The cut-out picture of a thing, with a sticker edge. */
export const sticker = (theme, cls = "sticker") => html`<img class="${cls}" src="media/c/${themeOf(theme)}.webp" alt="" data-k="st-${themeOf(theme)}">`;
export const quiet = () => matchMedia("(prefers-reduced-motion: reduce)").matches || navigator.connection?.saveData;
/** A silent loop of the theme; people who asked for less movement or less data get the photo. */
export const film = (theme, cls = "film") => { const m = FILMS.includes(theme) ? theme : themeOf(theme); return html`<div class="${cls}" data-k="film-${m}" data-same="${m}">${quiet() ? "" : html`<video src="media/${m}.mp4" poster="media/${m}.webp" muted loop playsinline autoplay disablepictureinpicture tabindex="-1" aria-hidden="true"></video>`}<img src="media/${m}.webp" alt=""></div>`; };
/** People with raised arms. What they buy together can stand on their hands: one thing for every two people, or a big one in the middle. */
export const crowd = (n = 9, lift = [], room = 5) => raw(`<svg class="crowd" viewBox="${Math.min(0, (n - room) * 20)} ${lift.length ? -64 : 0} ${Math.max(n, room) * 40} ${lift.length ? 130 : 66}" aria-hidden="true">${lift.map((x, i) => {
  const w = lift.length === 1 ? 104 : 74, at = lift.length === 1 ? n * 20 : [40, 122, 238, 320][i];
  return `<image class="lift" style="animation-delay:${-i * .7}s" href="media/c/${themeOf(x)}.webp" x="${at - w / 2}" y="-62" width="${w}" height="70" preserveAspectRatio="xMidYMax meet"/>`; }).join("")}${Array.from({ length: n }, (_, i) => person(20 + i * 40, i % 2 ? 72 : 66, i + 1, CLOTH[[1, 2, 3, 4, 1, 5, 2, 3, 1][i % 9]])).join("")}</svg>`);

/** How the best price for the whole team moved: only prices that were really offered. */
export const prices = (moves) => moves.filter((m) => m.total != null && m.qty).map((m) => m.total / m.qty).filter((v, i, all) => !i || v !== all[i - 1]);
export function chart(moves, label) {
  const v = prices(moves);
  if (v.length < 2) return "";
  const hi = Math.max(...v), lo = Math.min(...v), W = 320, H = 92, x = (i) => 6 + i * (W - 12) / (v.length - 1), y = (n) => 10 + (hi === lo ? .5 : (hi - n) / (hi - lo)) * (H - 24);
  let d = `M${x(0)} ${y(v[0]).toFixed(1)}`;
  v.forEach((n, i) => { if (i) d += `H${x(i).toFixed(1)}V${y(n).toFixed(1)}`; });
  return html`<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="${label}"><path d="${d}V${H}H6Z" class="fill"/><path d="${d}" class="line"/><circle cx="${x(v.length - 1)}" cy="${y(v.at(-1)).toFixed(1)}" r="5" class="dot"/></svg>`;
}

// The pictures of the app: professional photos and films (media/credits.json), and the price of a team on glass in front of them.
import { t } from "./i18n.js";
import { html, raw } from "./ui.js";

const PHOTOS = "any food grocery bike car fuel travel hotel health electronics appliance home build utility fashion beauty jewellery furniture education event fun pets farm courier office rent shop seller barista ask together street tomato fruit india jewel2".split(" ");
const FILMS = ["hero", "how", "how2", "how3", "how4"];
export const themeOf = (x) => (PHOTOS.includes(x) ? x : "any");
/** Little movement and few bytes for people who asked for it. */
export const quiet = () => matchMedia("(prefers-reduced-motion: reduce)").matches || navigator.connection?.saveData;
/** A film loop, or a photo with a very slow camera move. */
export const film = (name, cls = "film") => {
  const m = FILMS.includes(name) ? name : themeOf(name);
  return html`<div class="${cls}" data-k="film-${m}" data-same="${m}">${FILMS.includes(m) && !quiet() ? html`<video src="media/${m}.mp4" poster="media/${m}.webp" muted loop playsinline preload="none" disablepictureinpicture tabindex="-1" aria-hidden="true"></video>` : ""}<img class="${FILMS.includes(m) ? "" : "zoom"}" src="media/${m}.webp" alt=""></div>`;
};
/** The real photo of exactly this thing (from Wikipedia, with its source), or the photo of its kind. */
export const view = (theme, w) => (w?.photo ? html`<div class="film" data-k="w-${w.photo}" style="background-image:url(media/${themeOf(theme)}.webp)"><img class="zoom" src="${w.photo}" alt="" referrerpolicy="no-referrer"><a class="by" href="${w.file}" target="_blank" rel="noopener noreferrer" aria-label="${t("who made the photo")}">Wikipedia</a></div>` : film(theme));
/** The same place on the screen shows one kind of thing after the other. */
export const slides = (names) => html`<div class="film slides" data-k="slides" data-same="slides">${(quiet() ? names.slice(0, 1) : names).map((n, i) => html`<img src="media/${n}.webp" alt="" style="animation-delay:${i * 8 - 1.2}s,0s" ${raw(i ? 'loading="lazy"' : "")}>`)}</div>`;
export const thumb = (theme, size = 64) => html`<img class="thumb" src="media/s/${themeOf(theme)}.webp" alt="" width="${size}" height="${size}" loading="lazy">`;

const head = raw('<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="12" cy="8.500" r="4.500"/><path d="M3.500 21c.5-5 4-7 8.500-7s8 2 8.500 7z"/></svg>');
/** The team: one filled seat for every member, an empty one for everybody still missing (up to 24 are drawn). */
export function scene({ theme, people, goal, small, price, photo }) {
  const seats = Math.min(24, Math.max(goal, people)), here = Math.min(people, seats);
  return html`<div class="scene">${view(theme, photo)}<div class="board"><span class="s">${small}</span><b class="num">${price}</b>
    <div class="seats" role="img" aria-label="${t("{n} of {goal} people are in the team. Each new person can lower the price.", { n: people, goal })}">${Array.from({ length: seats }, (_, i) => html`<i data-k="p${i}" class="${i < here ? "in" : ""}">${i < here ? head : ""}</i>`)}</div></div></div>`;
}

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

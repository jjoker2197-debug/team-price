// Small tools for drawing screens: safe text, icons, changing a page without losing what is typed, sheets and short messages.
import { t } from "./i18n.js";

export const $ = (s, el = document) => el.querySelector(s);
export const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => "&#" + c.charCodeAt(0) + ";");
/** html`<b>${unsafe}</b>`: everything put in is made safe, except parts already made with html`` or raw(). */
class Safe { constructor(s) { this.s = s; } toString() { return this.s; } }
export const raw = (s) => new Safe(s);
const show = (v) => v instanceof Safe ? v.s : Array.isArray(v) ? v.map(show).join("") : v === false || v == null ? "" : esc(v);
export const html = (parts, ...v) => new Safe(parts.reduce((a, p, i) => a + show(v[i - 1]) + p));

const line = (d, more = "") => raw(`<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" ${more}>${d}</svg>`);
export const icon = {
  logo: raw('<svg width="26" height="26" viewBox="0 0 26 26" aria-hidden="true"><path d="M3 7.500A4.500 4.500 0 0 1 7.500 3H14l9 9a3.200 3.200 0 0 1 0 4.500L16.500 23a3.200 3.200 0 0 1-4.500 0L3 14z" fill="#ffb224"/><g fill="#10231d"><circle cx="8.500" cy="8.500" r="1.800"/><circle cx="13" cy="13" r="1.800"/><circle cx="17.500" cy="13" r="1.800"/><circle cx="13" cy="17.500" r="1.800"/></g></svg>'),
  back: line('<path d="M15 5l-7 7 7 7"/>'), go: line('<path d="M5 12h14M13 6l6 6-6 6"/>', 'stroke-width="2.8"'), next: line('<path d="M9 5l7 7-7 7"/>'),
  mic: line('<rect x="9" y="3" width="6" height="11" rx="3" fill="currentColor"/><path d="M5.500 11.500a6.500 6.500 0 0 0 13 0M12 18v3"/>'),
  pin: raw('<svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2a7 7 0 0 0-7 7c0 5 7 13 7 13s7-8 7-13a7 7 0 0 0-7-7zm0 9.500A2.500 2.500 0 1 1 12 6.500a2.500 2.500 0 0 1 0 5z"/></svg>'),
  tick: line('<path d="M5 13l4.500 4.500L19 7"/>', 'stroke-width="3"'), close: line('<path d="M6 6l12 12M18 6L6 18"/>'), plus: line('<path d="M12 5v14M5 12h14"/>'), minus: line('<path d="M5 12h14"/>'),
  home: line('<path d="M4 11l8-7 8 7v9h-5v-6H9v6H4z"/>'), teams: line('<circle cx="8.500" cy="8" r="3.500"/><circle cx="17" cy="9.500" r="2.500"/><path d="M2.500 20c0-4 2.500-6 6-6s6 2 6 6M17 14.500c3 0 4.500 2 4.500 5"/>'),
  tools: line('<rect x="4" y="3" width="16" height="18" rx="2"/><path d="M8 7h8M8 12h.01M12 12h.01M16 12h.01M8 16h.01M12 16h.01M16 16h.01"/>'),
  shop: line('<path d="M4 9l1.500-5h13L20 9M4 9v11h16V9M4 9a2.700 2.700 0 0 0 5.300 0 2.700 2.700 0 0 0 5.400 0A2.700 2.700 0 0 0 20 9M9.500 20v-6h5v6"/>'),
  me: line('<circle cx="12" cy="8" r="4"/><path d="M4 21c0-5 3.500-7 8-7s8 2 8 7"/>'), bell: line('<path d="M6 16V11a6 6 0 0 1 12 0v5l1.500 2h-15zM10 21h4"/>'),
  share: line('<path d="M12 15V3M8 7l4-4 4 4M5 12v8h14v-8"/>'), chat: line('<path d="M4 5h16v11H11l-5 4v-4H4z"/>'), phone: line('<path d="M5 4h4l2 5-2.500 1.500a11 11 0 0 0 5 5L15 13l5 2v4a1.500 1.500 0 0 1-1.500 1.500A15 15 0 0 1 3.500 5.500 1.500 1.500 0 0 1 5 4z"/>'),
  clock: line('<circle cx="12" cy="12" r="8.500"/><path d="M12 7v5l3.500 2"/>'), star: raw('<svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2.500l2.900 6.200 6.800.8-5 4.600 1.300 6.700-6-3.400-6 3.400 1.300-6.700-5-4.600 6.800-.8z"/></svg>'),
  flag: line('<path d="M5 21V4h13l-3 4 3 4H5"/>'), more: line('<path d="M5 12h.01M12 12h.01M19 12h.01"/>', 'stroke-width="3.5"'), date: line('<rect x="4" y="5" width="16" height="15" rx="2"/><path d="M4 10h16M8 3v4M16 3v4"/>'),
  route: line('<path d="M21 3L3 10.500l7.500 3L13.500 21z"/>'), trash: line('<path d="M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13"/>'), edit: line('<path d="M4 20l1-4L16 5l3 3L8 19z"/>'), search: line('<circle cx="11" cy="11" r="6.500"/><path d="M16 16l5 5"/>'),
  web: line('<circle cx="12" cy="12" r="8.500"/><path d="M3.500 12h17M12 3.500c3 3 3 14 0 17M12 3.500c-3 3-3 14 0 17"/>'), scale: line('<path d="M12 4v16M7 20h10M5 7h14M5 7l-2.500 6h5zM19 7l-2.500 6h5z"/>'), again: line('<path d="M20 11a8 8 0 0 0-14.500-3M4 4v4h4M4 13a8 8 0 0 0 14.500 3M20 20v-4h-4"/>'),
  lock: line('<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>'), image: line('<rect x="4" y="4" width="16" height="16" rx="2"/><path d="M4 16l5-5 4 4 2-2 5 5"/><circle cx="15" cy="9" r="1.500"/>'), copy: line('<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V4H4v12h4"/>'),
  bulb: line('<path d="M9 17c0-2-3.500-3.500-3.500-7.500a6.500 6.500 0 0 1 13 0C18.500 13.500 15 15 15 17zM9.500 20.500h5"/>'),
  saved: line('<path d="M3 12V4h8l10 10-8 8z"/><circle cx="7.500" cy="8.500" r="1.300" fill="currentColor"/>'), warn: line('<path d="M12 4l9 16H3zM12 10v4M12 17h.01"/>'), play: raw('<svg width="26" height="26" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M7 4l13 8-13 8z"/></svg>'),
};

/** Make the page look like `next` and touch only what differs, so typing, focus, scrolling and moving pictures go on. */
export function patch(el, next) {
  const to = document.createElement("template");
  to.innerHTML = String(next);
  children(el, to.content);
}
/** What the screen wants a field to say; undefined where it leaves the field to the person. */
const wish = (el) => el.type === "checkbox" || el.type === "radio" ? el.hasAttribute("checked") : el.tagName === "SELECT" ? $("[selected]", el)?.value : el.tagName === "TEXTAREA" ? el.defaultValue : el.getAttribute("value") ?? undefined;
const says = (el) => (el.type === "checkbox" || el.type === "radio" ? el.checked : el.value);
/** The app has read this field: from now on a screen may write into it again. Until then a redraw leaves alone what somebody types. */
export const known = (el) => { if (el) el.known = says(el); };
/** What stands in the field with this id. */
export const typed = (id) => { const el = $("#" + id); known(el); return el?.value; };
const nameOf = (n) => n.nodeType === 1 ? n.tagName + "|" + (n.id || n.dataset.k || "") : "#" + n.nodeType;
function children(from, to) {
  const keep = new Map();
  for (const n of from.children) if (n.id || n.dataset.k) keep.set(nameOf(n), n);
  let at = from.firstChild;
  for (const want of [...to.childNodes]) {
    let have = want.nodeType === 1 && (want.id || want.dataset.k) ? keep.get(nameOf(want)) : at && nameOf(at) === nameOf(want) && !(at.nodeType === 1 && (at.id || at.dataset.k)) ? at : null;
    if (!have) { from.insertBefore(want, at); continue; }
    if (have !== at) from.insertBefore(have, at); else at = at.nextSibling;
    if (have.nodeType !== 1) { if (have.data !== want.data) have.data = want.data; continue; }
    if (have.dataset.same != null && have.dataset.same === want.dataset.same) continue;
    const field = /^(INPUT|TEXTAREA|SELECT)$/.test(have.tagName), had = field && (have.known ?? wish(have)), now = field ? wish(want) : undefined;
    if (have.classList.contains("busy") && have.dataset.do === want.dataset.do) { want.classList.add("busy"); want.setAttribute("disabled", ""); } // its press is still being answered
    for (const a of [...have.attributes]) if (!want.hasAttribute(a.name) && !(a.name === "open" && have.tagName === "DETAILS")) have.removeAttribute(a.name);
    for (const a of want.attributes) if (have.getAttribute(a.name) !== a.value) have.setAttribute(a.name, a.value);
    if (have.tagName !== "TEXTAREA") children(have, want);
    if (field) have.known = had;
    if (now === undefined || now === had || (have === document.activeElement && typeof now === "string")) continue; // nobody loses the letters under the cursor
    if (typeof now === "boolean") have.checked = now; else have.value = now;
    have.known = now;
  }
  while (at) { const next = at.nextSibling; at.remove(); at = next; }
}

let toastTimer;
export function toast(text, bad = false) {
  const el = $("#toast");
  el.textContent = text; el.className = "on" + (bad ? " bad" : "");
  clearTimeout(toastTimer); toastTimer = setTimeout(() => { el.className = ""; }, Math.max(3500, text.length * 70));
}

/** Open a sheet over the page. `make()` returns its html and may be called again with sheet.draw(). Resolves with what close(value) got. */
export const sheet = {
  turn: 0,
  open(make, acts = {}) {
    const d = $("#sheet");
    if (d.open) this.close();
    this.turn++; this.make = make; this.acts = acts;
    d.innerHTML = ""; this.draw(); d.showModal(); d.scrollTop = 0;
    return new Promise((done) => { this.done = done; });
  },
  draw() { patch($("#sheet"), html`<button class="x" data-do="sheet-close" aria-label="${t("Close")}">${icon.close}</button>${this.make()}`); },
  /** For answers that come late: is the question that is open now still the open one then? */
  still() { const mine = this.turn; return () => mine === this.turn && $("#sheet").open; },
  /** The person left the screen: its question is gone, and nothing that waited for the answer goes on. */
  drop() { this.done = null; this.close(); },
  close(value) { const d = $("#sheet"), done = this.done; this.done = null; this.acts = {}; if (d.open) d.close(); done?.(value); },
};
export const ask = (title, text, yes, no = t("No, go back")) => sheet.open(() => html`<h2>${title}</h2><p>${text}</p><div class="col"><button class="btn" data-do="sheet-yes">${yes}</button><button class="btn plain" data-do="sheet-close">${no}</button></div>`,
  { "sheet-yes": () => sheet.close(true) }).then((v) => v === true);
/** Another screen in the place of this one: the back arrow does not come back here. */
export const swap = (to) => { history.replaceState(history.state, "", to); dispatchEvent(new Event("hashchange")); };

export const busy = (el, on) => { if (el) { el.disabled = on; el.classList.toggle("busy", on); } };
export const chips = (name, options, chosen) => html`<div class="pick" role="group">${options.map(([v, label]) => html`<button type="button" data-do="${name}" data-v="${v}" aria-pressed="${String(v) === String(chosen)}">${label}</button>`)}</div>`;
export const stepper = (name, n, label, min = 1) => html`<div class="step"><b>${label}</b><div><button type="button" data-do="${name}" data-v="-1" aria-label="${t("One less")}" ${raw(n <= min ? "disabled" : "")}>${icon.minus}</button><output class="num">${n}</output><button type="button" data-do="${name}" data-v="1" aria-label="${t("One more")}">${icon.plus}</button></div></div>`;
export const stars = (n) => html`<span class="stars">${icon.star}${n.toFixed(1)}</span>`;
export const empty = (pic, title, text, button = "") => html`<div class="empty">${pic}<h3>${title}</h3><p>${text}</p>${button}</div>`;
export const head = (title, sub = "", more = "") => html`<header class="top"><button class="back" data-do="back" aria-label="${t("Back")}">${icon.back}</button><div><h1 tabindex="-1">${title}</h1>${sub && html`<p>${sub}</p>`}</div>${more}</header>`;

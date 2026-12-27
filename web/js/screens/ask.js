// From words to a team: check that the app understood, see teams that exist already, start a new one.
import { fail, get, link, post, sayProblem, staying, store } from "../api.js";
import { allowed, facts, read as understood } from "../needs.js";
import { ready, wiki } from "../research.js";
import { fair } from "../fair.js";
import { nameOf, num, t, THEME_NAMES, tn } from "../i18n.js";
import { parseMoney, plain, sizeOf } from "../money.js";
import { view } from "../scene.js";
import { sizeText } from "../share.js";
import { cur, needMe, needPlace, S, waiting } from "../state.js";
import { tip, tipActs } from "./guide.js";
import { $, busy, chips, empty, head, html, icon, raw, stepper, swap, toast, typed } from "../ui.js";
import { teamRow } from "./home.js";

let said = "", needs = null, i = 0, f = null, near = null, looking = 0;
export const UNITS = () => ({ piece: t("piece"), job: t("job"), kg: "kg", g: "g", litre: t("litre"), ml: "ml", bag: t("bag"), dozen: t("dozen"), pack: t("pack"), set: t("set"), pair: t("pair"), metre: t("metre"), sq_ft: t("sq ft"), person: t("person"), month: t("month"), year: t("year"), day: t("day"), hour: t("hour"), trip: t("trip"), plate: t("plate"), bottle: t("bottle"), acre: t("acre") });

function form(n) {
  const h = n.ends_at ? Math.max(1, Math.round((n.ends_at - Date.now() / 1000) / 3600)) : 72;
  return { code: n.code, title: n.title, names: n.names, details: n.details || "", theme: n.theme, kind: n.kind, unit: n.unit, size: n.size, sizes: [...(n.sizes || [])].sort((a, b) => a - b), qty: n.qty || 1, others: n.others || [], want: n.budget_minor ? plain(n.budget_minor, cur()) : "", alone: "",
    goal: 20, reach: S.place.cc === "IN" || n.kind !== "goods" ? 5 : 10, hours: h, fixed: n.ends_at ? h : null, private: false, usual: n.usual, copied: n.copied || null, sure: !!n.code };
}
async function choose(k) {
  i = k; f = form(needs[k]); near = null; S.draw(); refresh(false);
}
/** Teams for the same thing nearby, and the usual price after the size changed. */
async function refresh(price = true) {
  const mine = ++looking, p = S.place;
  if (f.code) {
    if (price) { f.usual = facts(f.code, p.cc, cur(), { unit: f.unit, size: f.size })?.usual; S.draw(); }
    get("/v1/near", { lat: p.lat, lon: p.lon, cc: p.cc, km: Math.max(5, f.reach || 100), code: f.code }).then((r) => { if (mine === looking) { near = r; S.draw(); } }).catch(() => {});
  }
}
const read = () => { for (const k of ["title", "details", "want", "alone"]) f[k] = typed("f-" + k) ?? f[k]; };

export const ask = {
  nav: "home",
  render() {
    if (!needs) return html`${head(t("Is this right?"))}<div class="pad chat"><p class="mine">${said}</p>${link.trouble ? waiting() : html`<p class="theirs" role="status">${t("Understanding what you need")}<span class="dots"><i></i><i></i><i></i></span></p>`}</div>`;
    if (!needs.length) return html`${head(t("Is this right?"))}${empty("", t("Tell me a little more"), t("Say what you want to buy or have done, for example: 25 kg rice, or AC service."), html`<a class="btn" href="#">${t("Try again")}</a>`)}`;
    const u = UNITS(), size = sizeText(f.unit, f.size), usualOne = f.usual && !f.alone ? f.usual : null;
    return html`<div class="wide two"><div class="left">${head(t("Is this right?"), S.place.name)}
      ${needs.length > 1 ? html`<div class="pad">${chips("need", needs.map((n, k) => [k, (n.done ? "✓ " : "") + nameOf(n)]), i)}<p class="q">${t("You asked for {n} things. Each gets its own team.", { n: needs.length })}</p></div>` : ""}
      <section class="need">${view(f.theme, wiki(f, S.draw))}<div><h2>${f.code ? nameOf(f) : f.title}</h2><p>${[size, f.details].filter(Boolean).join(", ") || THEME_NAMES()[f.theme]}</p></div></section>${tip("ask")}
      ${f.code ? html`<div class="pad"><div class="grid2"><a class="btn plain" href="#item/${f.code}">${icon.scale}${t("Compare prices")}</a><a class="btn plain" href="#shops/t/${f.code}">${icon.shop}${t("Find shops")}</a></div></div>` : ""}
      ${f.others.length ? html`<div class="pad"><p class="q">${f.code ? t("Did you mean something else?") : t("Is it one of these? Then more people can find your team.")}</p><div class="pick">${f.others.map((o, k) => html`<button data-do="other" data-v="${k}">${nameOf(o)}</button>`)}</div></div>` : ""}
      ${near?.length ? html`<section class="pad"><h2>${tn(near.length, "A team for this exists already", "{n} teams for this exist already")}</h2><p class="q">${t("Joining is better than starting a second one: more people, lower price.")}</p><div class="list">${near.slice(0, 4).map(teamRow)}</div></section>` : ""}</div>
      <form class="right pad" data-submit="start"><h2>${near?.length ? t("Or start your own") : t("Start a team")}</h2>
      ${!f.code ? html`<div class="field"><label for="f-title">${t("What is it?")}</label><input id="f-title" maxlength="60" value="${f.title}" required></div><label for="f-theme" class="lab">${t("What kind of thing?")}</label><div class="scrollx">${chips("theme", Object.entries(THEME_NAMES()), f.theme)}</div>` : ""}
      <div class="field"><label for="f-details">${t("Details, so that all want the same")}</label><input id="f-details" maxlength="200" value="${f.details}" placeholder="${f.kind === "goods" ? t("Brand, model, colour") : t("What exactly has to be done?")}"></div>
      ${f.kind !== "goods" && f.unit === "job" && f.sizes.length < 2 ? "" : html`<p class="lab">${t("Size for one")}</p>${f.sizes.length > 1 ? chips("size", (f.sizes.some((s) => +s === +f.size) ? f.sizes : [...f.sizes, f.size].sort((a, b) => a - b)).map((s) => [s, sizeText(f.unit, s) || s]), f.size) : ""}
      <details ${raw(f.sizes.length > 1 ? "" : "open")}><summary>${t("Another size")}</summary><div class="pair"><input inputmode="decimal" id="f-size" aria-label="${t("Size")}" value="${f.size}" data-in="size-in" maxlength="8"><select id="f-unit" aria-label="${t("Unit")}" data-change="unit">${Object.entries(u).map(([k, v]) => html`<option value="${k}" ${raw(k === f.unit ? "selected" : "")}>${v}</option>`)}</select></div></details>`}
      ${stepper("qty", f.qty, t("How many do you want?"))}
      ${f.code ? fair(usualOne, null, cur()) : ""}
      <div class="field"><label for="f-alone">${t("What does one cost you now, alone?")}</label><div class="money"><input id="f-alone" inputmode="decimal" autocomplete="off" value="${f.alone}" placeholder="${t("Leave empty if you do not know")}"><span>${cur()}</span></div><small>${t("Your saving is counted against this. Only you see it.")}</small></div>
      <div class="field"><label for="f-want">${t("Tell me when one costs this or less")}</label><div class="money"><input id="f-want" inputmode="decimal" autocomplete="off" value="${f.want}" placeholder="${t("Your wish price")}"><span>${cur()}</span></div></div>
      <p class="lab">${t("How long should shops be able to offer?")}</p>${chips("hours", [...(f.fixed && ![24, 72, 168].includes(f.fixed) ? [[f.fixed, f.fixed < 24 ? t("{h} h", { h: f.fixed }) : tn(Math.floor(f.fixed / 24), "1 day", "{n} days")]] : []), [24, t("1 day")], [72, t("3 days")], [168, t("1 week")], [336, t("2 weeks")]], f.hours)}
      <p class="lab">${t("How many do you want to become?")}</p>${chips("goal", [5, 10, 20, 50, 100].map((n) => [n, num(n)]), f.goal)}
      <p class="lab">${t("Who can join?")}</p>${chips("reach", [[2, t("{km} km", { km: 2 })], [5, t("{km} km", { km: 5 })], [10, t("{km} km", { km: 10 })], [25, t("{km} km", { km: 25 })], [100, t("{km} km", { km: 100 })], [0, t("The whole country")]], f.reach)}
      <label class="check"><input type="checkbox" id="f-private" data-change="private" ${raw(f.private ? "checked" : "")}><span>${t("Private: only people and shops who get my link see it")}</span></label>
      <div class="foot"><button class="btn">${t("Start this team")}</button><p class="q">${t("Free. You decide at the end, when you see the final price.")}</p></div></form></div>`;
  },
  async enter(p, route) {
    if (!(await needPlace())) return void (location.hash = "#");
    near = null;
    const here = staying();
    if (route === "new") {
      said = ""; needs = null; S.draw();
      try { await ready(); } catch (e) { fail(e); if (here()) S.back(); return; }
      if (!here()) return;
      const r = facts(p[0], S.place.cc, cur(), { size: p[1] }); if (!r) return void swap("#");
      needs = [{ ...r, others: [] }];
    } else if (route === "again") {
      needs = null; S.draw();
      try { const o = await get("/v1/teams/" + p[0]); if (!here()) return; needs = [{ code: o.code, title: o.title, names: o.names, details: o.details, theme: o.theme, kind: o.kind, unit: o.unit, size: o.size, sizes: o.sizes, qty: o.me?.qty || 1, others: [], usual: o.usual, copied: o.id }]; } catch (e) { fail(e); if (here()) S.back(); return; }
    } else {
      said = p.join("/"); needs = null; S.draw();
      try { await ready(); } catch (e) { fail(e); if (here()) { link.trouble = e; S.draw(); } return; }
      if (!here()) return;
      if (!allowed(said)) { fail({ code: "not_here", status: 422 }); return void (location.hash = "#"); }
      needs = understood(said, S.place.cc, cur());
    }
    if (needs.length) choose(0); else S.draw();
  },
  acts: {
    ...tipActs, need: (el) => { read(); choose(+el.dataset.v); },
    other: (el) => {
      read(); const o = f.others[el.dataset.v], r = facts(o.code, S.place.cc, cur(), { count: f.qty > 1 ? f.qty : 0 });
      needs[i] = { ...r, others: [], details: "", budget_minor: needs[i].budget_minor, ends_at: needs[i].ends_at }; choose(i);
    },
    size: (el) => { read(); f.size = el.dataset.v; S.draw(); refresh(); },
    "size-in": (el) => { const v = sizeOf(el.value); if (v) { read(); f.size = v; clearTimeout(ask.w); ask.w = setTimeout(() => { S.draw(); refresh(); }, 500); } },
    unit: (el) => { read(); f.unit = el.value; S.draw(); refresh(); },
    theme: (el) => { read(); f.theme = el.dataset.v; S.draw(); },
    qty: (el) => { read(); f.qty = Math.min(500, Math.max(1, f.qty + +el.dataset.v)); S.draw(); },
    hours: (el) => { read(); f.hours = +el.dataset.v; S.draw(); }, goal: (el) => { read(); f.goal = +el.dataset.v; S.draw(); }, reach: (el) => { read(); f.reach = +el.dataset.v; S.draw(); refresh(false); },
    private: (el) => { read(); f.private = el.checked; },
    start: async (form) => {
      read();
      const alone = f.alone.trim() ? parseMoney(f.alone, cur()) : null, want = f.want.trim() ? parseMoney(f.want, cur()) : null;
      if ((f.alone.trim() && !alone) || (f.want.trim() && !want)) return toast(t("Check the prices you typed."), true);
      const size = $("#f-size") ? sizeOf($("#f-size").value) : f.size; if (!size) { $("#f-size").closest("details").open = true; return toast(sayProblem({ code: "size" }), true); }
      f.size = size;
      if (!(await needMe())) return;
      const here = staying();
      busy($(".foot .btn", form), true);
      try {
        const r = await post("/v1/teams", { code: f.code, title: f.title, details: f.details, theme: f.theme, kind: f.kind, unit: f.unit, size: f.size, qty: f.qty, alone_minor: alone, want_minor: want, goal: f.goal, reach_km: f.reach, hours: f.hours, private: f.private,
          place: { name: S.place.name, label: S.place.label, cc: S.place.cc, lat: S.place.lat, lon: S.place.lon }, copied_from: f.copied });
        store.set("fresh", r.id);
        if (!here()) return toast(t("Team started: {thing}", { thing: nameOf(r) }));
        needs[i].done = r.id;
        const rest = needs.findIndex((n) => !n.done);
        if (rest >= 0) { toast(t("Team started: {thing}", { thing: nameOf(r) })); choose(rest); scrollTo(0, 0); } else swap("#t/" + r.id);
      } catch (e) { fail(e); } finally { busy($(".foot .btn", form), false); }
    },
  },
};

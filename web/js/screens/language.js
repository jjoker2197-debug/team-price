// Which language? Those spoken at the person's place stand on top, then all others.
import { put, signedIn, store } from "../api.js";
import { lang, LANGS, t, useLang } from "../i18n.js";
import { ready } from "../research.js";
import { kindNames } from "../shops.js";
import { inApp } from "../speech.js";
import { S, setMe } from "../state.js";
import { html, icon, sheet } from "../ui.js";
import { country } from "../world.js";

/** Languages of parts of a country, where they differ from the rest: [country, words in the place's name, languages]. */
const PARTS = [["IN", /maharashtra|mumbai|pune/i, "mr"], ["IN", /tamil|chennai|puducherry/i, "ta"], ["IN", /telangana|andhra|hyderabad/i, "te"], ["IN", /karnataka|bengaluru|bangalore/i, "kn"], ["IN", /kerala|kochi/i, "ml"], ["IN", /gujarat|ahmedabad|surat/i, "gu"],
  ["IN", /west bengal|kolkata|tripura/i, "bn"], ["IN", /punjab|chandigarh/i, "pa"], ["IN", /odisha|orissa/i, "or"], ["IN", /assam/i, "as"], ["IN", /jammu|kashmir/i, "ur ks"], ["ES", /catal|barcelona|valencia/i, "ca"], ["ES", /galicia/i, "gl"], ["ES", /basque|euskadi|bilbao/i, "eu"], ["CA", /qu[eé]bec|montr/i, "fr"],
  ["CH", /gen[eè]v|vaud|neuch/i, "fr"], ["CH", /ticino|lugano/i, "it"], ["BE", /wallon|li[eè]ge|namur|hainaut/i, "fr"], ["PK", /punjab|lahore/i, "ur pa"], ["PK", /sindh|karachi/i, "ur sd"], ["LK", /northern|jaffna|eastern/i, "ta"], ["CN", /hong|guangdong/i, "zh"]];
const SAME = { tl: "fil", cmn: "zh", yue: "zh", prs: "fa", iw: "he", in: "id", no: "nb" };  // other codes for a language we have
export const localLangs = async () => { const p = S.place; if (!p) return []; const c = await country(p.cc).catch(() => null), all = `${p.name}, ${p.label}`; return [...new Set([...PARTS.filter(([cc, re]) => cc === p.cc && re.test(all)).flatMap((x) => x[2].split(" ")), ...(c?.langs || []).map((l) => l.split("-")[0]).map((l) => SAME[l] || l)])]; };
export const nameIn = (code) => { try { return new Intl.DisplayNames([code, "en"], { type: "language" }).of(code); } catch { return code; } };

export async function setLang(code) {
  store.set("lang", code); await useLang(code); S.draw(); Promise.all([ready(), kindNames()]).then(() => S.draw(), () => {});
  if (signedIn()) put("/v1/me", { lang: lang() }).then(setMe).catch(() => {});
}
export async function chooseLang() {
  const local = await localLangs(); let q = "";
  const top = ["en", ...local.filter((l) => LANGS[l] && l !== "en")], rest = Object.keys(LANGS).filter((l) => !top.includes(l)).sort((a, b) => LANGS[a][1].localeCompare(LANGS[b][1]));
  const without = local.filter((l) => !LANGS[l]).slice(0, 6), row = (l) => html`<button class="row2" data-do="l-pick" data-v="${l}"><span class="grow"><b lang="${l}">${LANGS[l][0]}</b><span class="q">${LANGS[l][1]}</span></span>${l === lang() ? icon.tick : ""}</button>`, match = (l) => !q || LANGS[l].join(" ").toLowerCase().includes(q);
  const v = await sheet.open(() => html`<h2>${t("Language")}</h2><div class="find">${icon.search}<input id="lang-q" data-in="l-type" autocomplete="off" placeholder="${t("Search a language")}" aria-label="${t("Search a language")}"></div>
    ${S.place && !q ? html`<h3>${t("Spoken in {place}", { place: S.place.name })}</h3>` : ""}<div class="list">${top.filter(match).map(row)}</div>${without.length && !q && !inApp() ? html`<p class="q">${t("Not translated yet: {names}. Your browser can translate the page for you: open its menu and tap Translate.", { names: without.map(nameIn).join(", ") })}</p>` : ""}
    <h3>${t("All languages")}</h3><div class="list">${rest.filter(match).map(row)}</div><p class="q">${t("The translations were made with a computer. If a sentence is wrong, tell us.")}</p>`, { "l-type": (el) => { q = el.value.trim().toLowerCase(); sheet.draw(); }, "l-pick": (el) => sheet.close(el.dataset.v) });
  if (v) await setLang(v);
}

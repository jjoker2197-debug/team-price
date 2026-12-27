// Everything that leaves the phone because somebody pressed Share: texts, the picture for WhatsApp, the calendar entry.
import { config } from "./api.js";
import { clock, day, nameOf, t, tn } from "./i18n.js";
import { money } from "./money.js";
import { qr } from "./qr.js";
import { themeOf } from "./scene.js";
import { inApp, tellPhone } from "./speech.js";
import { toast } from "./ui.js";
import { lang, measures } from "./i18n.js";

export const teamLink = (id, more = "") => `${config.site.replace(/#.*$/, "")}#t/${id}${more}`;
const PER = { kg: "kg", g: "g", litre: "l", ml: "ml", metre: "m", sq_ft: "sq ft" };
/** "25 kg", "13 kg cylinder" or nothing when it is simply one piece or job. */
export function sizeText(unit, size) {
  const n = Number(size);
  if (PER[unit]) return measures(`${size} ${PER[unit]}`);
  if (["job", "piece", "visit"].includes(unit)) return n === 1 ? "" : unit === "piece" ? t("{n} pieces", { n: size }) : `${size} ×`;
  const many = { bag: tn(n, "1 bag", "{n} bags"), dozen: tn(n, "1 dozen", "{n} dozen"), pack: tn(n, "1 pack", "{n} packs"), set: tn(n, "1 set", "{n} sets"), pair: tn(n, "1 pair", "{n} pairs"), person: tn(n, "1 person", "{n} people"),
    month: n === 1 ? t("per month") : tn(n, "1 month", "{n} months"), year: n === 1 ? t("per year") : tn(n, "1 year", "{n} years"), day: tn(n, "1 day", "{n} days"), hour: tn(n, "1 hour", "{n} hours"), night: tn(n, "1 night", "{n} nights"), bottle: tn(n, "1 bottle", "{n} bottles"),
    trip: tn(n, "1 trip", "{n} trips"), plate: tn(n, "1 plate", "{n} plates"), glass: tn(n, "1 glass", "{n} glasses"), acre: tn(n, "1 acre", "{n} acres") };
  return many[unit] || `${size} ${unit}`;
}
export const what = (x) => [sizeText(x.unit, x.size), x.details].filter(Boolean).join(", ");
const full = (x) => { const w = what(x); return nameOf(x) + (w ? ` (${w})` : ""); };

/** Somebody who only looks on, like a shop, or a visitor after the deal: the server does not count them in. Every other visitor sees the price with themselves in the team. */
export const looksOn = (team) => !team.in_it && team.people > 0 && (!!team.shop?.offer || team.state !== "open");
/** For how many the sums of the offers are made. */
export const counted = (team) => team.qty + (team.in_it || looksOn(team) ? 0 : 1);
/** What one costs in this offer, every cost shared in. */
export const each = (team, offer) => (counted(team) ? Math.ceil(offer.total / counted(team)) : offer.unit);

export function friendText(team) {
  const best = team.offers?.[0] && ["open", "won"].includes(team.offers[0].state) ? team.offers[0] : null;
  return [tn(team.people, "I want {thing} near {place} and look for others who want it too.", "{n} of us near {place} want {thing}.", { thing: full(team), place: team.place }),
    best ? t("Best price now: {price} each, everything included. More people make it cheaper.", { price: money(each(team, best), team.currency, lang()) }) : t("Together we get a better price."),
    t("Join free, you decide at the end: {link}", { link: teamLink(team.id) })].join("\n");
}
export const shopText = (team, shop) => [shop ? t("Hello {shop}!", { shop }) : t("Hello!"), tn(team.people, "I am near {place} and want to buy: {thing}.", "We are {n} people near {place} and want to buy together: {thing}.", { thing: full(team), place: team.place }),
  team.qty > team.people ? t("{qty} altogether.", { qty: team.qty }) : "", t("What is your best price? You can write your offer here, it is free: {link}", { link: teamLink(team.id, "/offer") })].filter(Boolean).join("\n");

export async function shareText(text, title = "Team Price") {
  if (tellPhone({ do: "share", text })) return;
  if (navigator.share) { try { await navigator.share({ text, title }); } catch { /* closed */ } return; }
  await copy(text);
}
export async function copy(text) {
  try { await navigator.clipboard.writeText(text); toast(t("Copied. Paste it where you like.")); } catch { prompt(t("Copy this:"), text); }
}
export const whatsapp = (text, number = "") => `https://wa.me/${number}?text=${encodeURIComponent(text)}`;

const load = (src) => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = src; });
export const qrPath = (text) => { const m = qr(text); let d = ""; m.forEach((r, y) => r.forEach((on, x) => { if (on) d += `M${x} ${y}h1v1h-1z`; })); return { d, n: m.length }; };

/** A picture (1080 x 1350) for WhatsApp status, groups, or to print and hang up in the hallway. */
export async function poster(team, saved = null) {
  await Promise.all(["700 90px Anek", "500 40px Anek"].map((f) => document.fonts.load(f, "Aक₹"))).catch(() => {});
  const c = document.createElement("canvas"), g = c.getContext("2d"), W = c.width = 1080, H = c.height = 1350, INK = "#10231d", GREEN = "#0a6b4f";
  const pic = await load(`media/${themeOf(team.theme)}.webp`).catch(() => null);
  g.fillStyle = "#f3f6f4"; g.fillRect(0, 0, W, H); g.fillStyle = "#0c1a15"; g.fillRect(0, 0, W, 830);
  if (pic) {
    const k = Math.max(W / pic.width, 830 / pic.height), w = pic.width * k, h = pic.height * k;
    g.save(); g.beginPath(); g.rect(0, 0, W, 830); g.clip(); g.drawImage(pic, (W - w) / 2, (830 - h) / 2, w, h); g.restore();
    const shade = g.createLinearGradient(0, 0, 0, 830); shade.addColorStop(0, "#0c1a1500"); shade.addColorStop(.38, "#0c1a1526"); shade.addColorStop(1, "#0c1a15ee");
    g.fillStyle = shade; g.fillRect(0, 0, W, 830);
  }
  const write = (text, x, y, max, size, weight, face, color, lines = 2) => {
    g.fillStyle = color; g.textAlign = "left"; g.textBaseline = "alphabetic";
    for (; size > 28; size -= 4) { g.font = `${weight} ${size}px ${face}, sans-serif`; if (wrap(g, text, max).length <= lines) break; }
    wrap(g, text, max).slice(0, lines).forEach((l, i) => g.fillText(l, x, y + i * size * 1.04));
    return y + (Math.min(lines, wrap(g, text, max).length) - 1) * size * 1.04;
  };
  let y = write(saved ? t("I saved {money}", { money: saved.money }) : nameOf(team), 64, 640, 950, 112, 700, "Anek", "#fff");
  write(saved ? t("with my team: {thing}", { thing: nameOf(team) }) : [what(team), team.place].filter(Boolean).join(", "), 64, y + 66, 950, 46, 500, "Anek", "#fff");
  const link = teamLink(team.id), code = qr(link), box = 372, one = Math.floor((box - 32) / code.length), inset = (box - one * code.length) / 2;
  const qx = W - box - 60, qy = 900;
  g.fillStyle = "#fff"; g.beginPath(); g.roundRect(qx, qy, box, box, 28); g.fill();
  g.fillStyle = INK; code.forEach((r, yy) => r.forEach((on, xx) => { if (on) g.fillRect(qx + inset + xx * one, qy + inset + yy * one, one, one); }));
  const best = team.offers?.[0] && ["open", "won"].includes(team.offers[0].state) ? team.offers[0] : null;
  const room = qx - 64 - 40;
  if (saved) y = write(t("Everybody pays less when we buy together."), 64, 985, room, 62, 700, "Anek", INK, 4);
  else if (best) { write(t("Price now"), 64, 950, room, 40, 500, "Anek", INK, 1); y = write(money(each(team, best), team.currency, lang()), 64, 1062, room, 130, 700, "Anek", GREEN, 1); write(tn(team.people, "1 person so far. Every new one can make it cheaper.", "{n} people so far. Every new one can make it cheaper."), 64, y + 62, room, 42, 500, "Anek", INK, 4); }
  else { y = write(tn(team.people, "1 person wants this. You too?", "{n} people want this. You too?"), 64, 985, room, 72, 700, "Anek", INK, 3); write(t("The more we are, the less each of us pays."), 64, y + 66, room, 42, 500, "Anek", INK, 3); }
  write(saved ? t("Try it: scan the code") : t("Scan to join. Free."), 64, 1295, 640, 42, 700, "Anek", INK, 1);
  g.font = "700 48px Anek, sans-serif"; g.textAlign = "right"; g.fillStyle = GREEN; g.fillText("Team Price", W - 60, 1322);
  return c;
}
function wrap(g, text, max) {
  const out = [], wide = (s) => g.measureText(s).width > max; let line = "";
  const put = (part, gap) => { const next = line ? line + gap + part : part; if (line && wide(next)) { out.push(line); line = part; } else line = next; };
  for (const word of text.split(" ")) {
    if (!wide(word)) { put(word, " "); continue; }
    // Chinese, Japanese and Thai write whole sentences without a space: they may break between words, and a very long word anywhere.
    const cut = (s, granularity) => (Intl.Segmenter ? [...new Intl.Segmenter(lang(), { granularity }).segment(s)].map((x) => x.segment) : [...s]);
    cut(word, "word").flatMap((s) => (wide(s) ? cut(s, "grapheme") : [s])).forEach((s, i) => put(s, i ? "" : " "));
  }
  return [...out, line];
}
export async function sharePoster(canvas, name, text) {
  const blob = await new Promise((ok) => canvas.toBlob(ok, "image/jpeg", .9));
  if (inApp()) { const r = new FileReader(); r.onload = () => tellPhone({ do: "picture", data: r.result.split(",")[1], name, text }); r.readAsDataURL(blob); return; }
  const file = new File([blob], name + ".jpg", { type: "image/jpeg" });
  if (navigator.canShare?.({ files: [file] })) { try { await navigator.share({ files: [file], text }); } catch { /* closed */ } return; }
  save(blob, name + ".jpg");
}
export function save(blob, name) { const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 10000); }

// ---- times a shop offers: "2026-12-27T09:00/12:00", or the shop's own words
const SLOT = /^(\d{4})-(\d\d)-(\d\d)T(\d\d):(\d\d)\/(\d\d):(\d\d)$/;
export function slotTimes(s) { const m = SLOT.exec(s); if (!m) return null; const [y, mo, d, h, mi, h2, m2] = m.slice(1).map(Number); return [new Date(y, mo - 1, d, h, mi) / 1000, new Date(y, mo - 1, d, h2, m2) / 1000]; }
export function slotText(s) { const w = slotTimes(s); return w ? `${day(w[0])}, ${clock(w[0])} – ${clock(w[1])}` : s; }
export function calendar(team, shop, slot, code) {
  const [from, to] = slotTimes(slot), stamp = (x) => { const d = new Date(x * 1000), p = (n) => String(n).padStart(2, "0"); return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}T${p(d.getHours())}${p(d.getMinutes())}00`; };
  const safe = (s) => String(s).replace(/[\\;,]/g, "\\$&").replace(/\n/g, "\\n");
  const title = `${nameOf(team)}: ${shop.name}`, note = t("Your code: {code}", { code });
  if (tellPhone({ do: "calendar", title, note, from: from * 1000, to: to * 1000, place: `${shop.name}, ${shop.place}` })) return;
  save(new Blob([["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Team Price//EN", "BEGIN:VEVENT", `UID:${team.id}@team-price`, `DTSTAMP:${stamp(Date.now() / 1000)}`, `DTSTART:${stamp(from)}`, `DTEND:${stamp(to)}`, `SUMMARY:${safe(title)}`, `DESCRIPTION:${safe(note)}`, `LOCATION:${safe(`${shop.name}, ${shop.place}`)}`,
    "BEGIN:VALARM", "TRIGGER:-PT2H", "ACTION:DISPLAY", `DESCRIPTION:${safe(title)}`, "END:VALARM", "END:VEVENT", "END:VCALENDAR", ""].join("\r\n")], { type: "text/calendar" }), "team-price.ics");
}

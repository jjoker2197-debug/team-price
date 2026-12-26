// Everything that leaves the phone because somebody pressed Share: texts, the picture for WhatsApp, the calendar entry.
import { config } from "./api.js";
import { clock, day, nameOf, t, tn } from "./i18n.js";
import { money } from "./money.js";
import { qr } from "./qr.js";
import { crowd, themeOf } from "./scene.js";
import { inApp, tellPhone } from "./speech.js";
import { toast } from "./ui.js";
import { lang } from "./i18n.js";

export const teamLink = (id, more = "") => `${config.site.replace(/#.*$/, "")}#t/${id}${more}`;
const PER = { kg: "kg", g: "g", litre: "l", ml: "ml", metre: "m", sq_ft: "sq ft" };
/** "25 kg", "13 kg cylinder" or nothing when it is simply one piece or job. */
export function sizeText(unit, size) {
  const n = Number(size);
  if (PER[unit]) return `${size} ${PER[unit]}`;
  if (["job", "piece", "visit"].includes(unit)) return n === 1 ? "" : unit === "piece" ? t("{n} pieces", { n: size }) : `${size} ×`;
  const many = { bag: tn(n, "1 bag", "{n} bags"), dozen: tn(n, "1 dozen", "{n} dozen"), pack: tn(n, "1 pack", "{n} packs"), set: tn(n, "1 set", "{n} sets"), pair: tn(n, "1 pair", "{n} pairs"), person: tn(n, "1 person", "{n} people"),
    month: n === 1 ? t("per month") : tn(n, "1 month", "{n} months"), year: n === 1 ? t("per year") : tn(n, "1 year", "{n} years"), day: tn(n, "1 day", "{n} days"), hour: tn(n, "1 hour", "{n} hours"), night: tn(n, "1 night", "{n} nights"), bottle: tn(n, "1 bottle", "{n} bottles"),
    trip: tn(n, "1 trip", "{n} trips"), plate: tn(n, "1 plate", "{n} plates"), glass: tn(n, "1 glass", "{n} glasses"), acre: tn(n, "1 acre", "{n} acres") };
  return many[unit] || `${size} ${unit}`;
}
export const what = (x) => [sizeText(x.unit, x.size), x.details].filter(Boolean).join(", ");
const full = (x) => { const w = what(x); return nameOf(x) + (w ? ` (${w})` : ""); };

export function friendText(team) {
  const best = team.offers?.[0] && ["open", "won"].includes(team.offers[0].state) ? team.offers[0] : null;
  return [tn(team.people, "I want {thing} near {place} and look for others who want it too.", "{n} of us near {place} want {thing}.", { thing: full(team), place: team.place }),
    best ? t("Best price now: {price} each, everything included. More people make it cheaper.", { price: money(best.mine != null && !team.in_it ? best.mine : Math.ceil(best.total / team.qty), team.currency, lang()) }) : t("Together we get a better price."),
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
  await Promise.all(["800 90px 'Baloo 2'", "500 40px Mukta", "700 40px Mukta"].map((f) => document.fonts.load(f, "Aक₹"))).catch(() => {});
  const c = document.createElement("canvas"), g = c.getContext("2d"), W = c.width = 1080, H = c.height = 1350;
  const pic = await load(`media/${themeOf(team.theme)}.webp`).catch(() => null);
  g.fillStyle = "#d3125c"; g.fillRect(0, 0, W, H);
  if (pic) {
    const k = Math.max(W / pic.width, 820 / pic.height), w = pic.width * k, h = pic.height * k;
    g.save(); g.beginPath(); g.rect(0, 0, W, 820); g.clip(); g.drawImage(pic, (W - w) / 2, (820 - h) * .35, w, h); g.restore();
    const shade = g.createLinearGradient(0, 0, 0, 820); shade.addColorStop(0, "#d3125cf2"); shade.addColorStop(.42, "#d3125c99"); shade.addColorStop(.75, "#d3125c26");
    g.fillStyle = shade; g.fillRect(0, 0, W, 820);
  }
  g.fillStyle = "#ffd335"; g.beginPath(); g.moveTo(0, 770); g.quadraticCurveTo(W / 2, 700, W, 770); g.lineTo(W, H); g.lineTo(0, H); g.fill();
  const people = await load("data:image/svg+xml," + encodeURIComponent(String(crowd(9)).replace("<svg", '<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="198"')));
  g.drawImage(people, 0, 628, 1080, 198);
  const write = (text, x, y, max, size, weight, face, color, lines = 2) => {
    g.fillStyle = color; g.textAlign = "left"; g.textBaseline = "alphabetic";
    for (; size > 28; size -= 4) { g.font = `${weight} ${size}px ${face}, sans-serif`; if (wrap(g, text, max).length <= lines) break; }
    wrap(g, text, max).slice(0, lines).forEach((l, i) => g.fillText(l, x, y + i * size * 1.04));
    return y + (Math.min(lines, wrap(g, text, max).length) - 1) * size * 1.04;
  };
  let y = write(saved ? t("I saved {money}", { money: saved.money }) : nameOf(team), 64, 170, 950, 118, 800, "'Baloo 2'", "#fff");
  write(saved ? t("with my team: {thing}", { thing: nameOf(team) }) : [what(team), team.place].filter(Boolean).join(", "), 64, y + 66, 950, 46, 500, "Mukta", "#fff");
  g.fillStyle = "#2a0b22";
  const link = teamLink(team.id), code = qr(link), box = 372, one = Math.floor((box - 32) / code.length), inset = (box - one * code.length) / 2;
  const qx = W - box - 60, qy = 900;
  g.fillStyle = "#fff"; g.beginPath(); g.roundRect(qx, qy, box, box, 28); g.fill();
  g.fillStyle = "#2a0b22"; code.forEach((r, yy) => r.forEach((on, xx) => { if (on) g.fillRect(qx + inset + xx * one, qy + inset + yy * one, one, one); }));
  const best = team.offers?.[0] && ["open", "won"].includes(team.offers[0].state) ? team.offers[0] : null;
  const room = qx - 64 - 40;
  if (saved) y = write(t("Everybody pays less when we buy together."), 64, 985, room, 62, 800, "'Baloo 2'", "#2a0b22", 4);
  else if (best) { write(t("Price now"), 64, 950, room, 40, 500, "Mukta", "#2a0b22", 1); y = write(money(Math.ceil(best.total / team.qty), team.currency, lang()), 64, 1062, room, 130, 800, "'Baloo 2'", "#d3125c", 1); write(tn(team.people, "1 person so far. Every new one can make it cheaper.", "{n} people so far. Every new one can make it cheaper."), 64, y + 62, room, 42, 500, "Mukta", "#2a0b22", 4); }
  else { y = write(tn(team.people, "1 person wants this. You too?", "{n} people want this. You too?"), 64, 985, room, 72, 800, "'Baloo 2'", "#2a0b22", 3); write(t("The more we are, the less each of us pays."), 64, y + 66, room, 42, 500, "Mukta", "#2a0b22", 3); }
  write(saved ? t("Try it: scan the code") : t("Scan to join. Free."), 64, 1295, 640, 42, 700, "Mukta", "#2a0b22", 1);
  g.font = "800 48px 'Baloo 2', sans-serif"; g.textAlign = "right"; g.fillText("Team Price", W - 60, 1322);
  return c;
}
function wrap(g, text, max) {
  const out = []; let line = "";
  for (const word of text.split(" ")) { const next = line ? line + " " + word : word; if (line && g.measureText(next).width > max) { out.push(line); line = word; } else line = next; }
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

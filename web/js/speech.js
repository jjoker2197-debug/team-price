// Speaking instead of typing: the phone's own recogniser in the Android app, the browser's elsewhere.
import { lang } from "./i18n.js";

const phone = window.TeamPriceNative;
const Rec = window.SpeechRecognition || window.webkitSpeechRecognition;
export const canListen = () => !!(phone || Rec);
/** The language to listen for, as it is spoken where the person lives: "en-IN", "es-MX", "ta-LK". */
const SPOKEN = { en: "IN GB AU US NG KE ZA PH NZ CA IE SG GH TZ PK HK", es: "ES MX AR CO CL PE VE US EC GT BO CU DO HN PY SV NI CR PA UY PR", pt: "BR PT", fr: "FR CA BE CH", ar: "EG SA AE MA DZ TN IQ JO KW LB OM QA BH YE", de: "DE AT CH", bn: "BD IN", ur: "PK IN", ta: "IN LK SG MY", zh: "CN TW HK", it: "IT CH", nl: "NL BE", sw: "KE TZ" };
function speech() {
  let cc = ""; try { cc = JSON.parse(localStorage.getItem("tp.place"))?.cc; } catch { /* no place yet */ }
  if (SPOKEN[lang()]?.split(" ").includes(cc)) return `${lang()}-${cc}`;
  if (lang() === "en") return navigator.languages?.find((l) => l.startsWith("en-")) || "en-IN";
  try { const l = new Intl.Locale(lang()).maximize(); return lang() === "pa" ? "pa-Guru-IN" : `${l.language}-${l.region}`; } catch { return lang(); }
}
let now = null;

/** onText(text, finished); resolves when it stopped. Rejects with "denied" or "nothing". */
export function listen(onText) {
  if (phone) return new Promise((done, no) => { answer = (m) => { answer = null; if (m.text) { onText(m.text, true); done(); } else no(m.problem || "nothing"); }; phone.postMessage(JSON.stringify({ do: "listen", lang: speech() })); });
  return new Promise((done, no) => {
    const r = now = new Rec();
    let got = "";
    r.lang = speech(); r.interimResults = true; r.maxAlternatives = 1;
    r.onresult = (e) => { got = [...e.results].map((x) => x[0].transcript).join(""); onText(got, e.results[e.results.length - 1].isFinal); };
    r.onerror = (e) => { now = null; no(e.error === "not-allowed" || e.error === "service-not-allowed" ? "denied" : "nothing"); };
    r.onend = () => { now = null; got ? done() : no("nothing"); };
    r.start();
  });
}
export const stopListening = () => { now?.stop(); };

let answer = null;
if (phone) phone.onmessage = (e) => { const m = JSON.parse(e.data); if (m.type === "heard") answer?.(m); else window.dispatchEvent(new CustomEvent("phone", { detail: m })); };
export const tellPhone = (m) => { phone?.postMessage(JSON.stringify(m)); return !!phone; };
export const inApp = () => !!phone;

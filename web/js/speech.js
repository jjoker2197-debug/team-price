// Speaking instead of typing: the phone's own recogniser in the Android app, the browser's elsewhere.
import { lang } from "./i18n.js";

const phone = window.TeamPriceNative;
const Rec = window.SpeechRecognition || window.webkitSpeechRecognition;
export const canListen = () => !!(phone || Rec);
const speech = () => (lang() === "hi" ? "hi-IN" : navigator.languages?.find((l) => l.startsWith("en-")) || "en-IN");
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

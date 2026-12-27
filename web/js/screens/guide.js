// The guide: every part of the app, step by step, with small pictures made of the app's own parts (so they are always up to date and
// in the person's language), answers to common questions, and one short tip on each screen the first time somebody sees it.
import { store } from "../api.js";
import { num, t } from "../i18n.js";
import { film } from "../scene.js";
import { chips, head, html, icon } from "../ui.js";

const shot = (inner) => html`<div class="shot" aria-hidden="true" inert>${inner}</div>`;
const field = (text, pic = icon.search) => html`<div class="find">${pic}<span class="grow">${text}</span></div>`;
const row = (a, b, c = "") => html`<div class="row2"><span class="grow"><b>${a}</b><span class="q">${b}</span></span><b class="num">${c}</b></div>`;
const btn = (pic, text, cls = "") => html`<span class="btn ${cls}">${pic}${text}</span>`;

/** [id, photo, title, one line, steps [title, text, picture], button [label, link]] */
const CHAPTERS = () => [
  ["area", "street", t("Choose your place"), t("Any country, city, town or village"), [
    [t("Tap the place at the top"), t("It is on the first screen and on the shops screen. Prices, shops and teams all follow the place you choose."), shot(html`<span class="link">${icon.pin}${t("Choose your area")}</span>`)],
    [t("Type the name or the postal code"), t("Two letters are enough to begin. Villages are found too. Tap the right one in the list."), shot(html`${field("Ramp")}${row("Rampur", "Uttar Pradesh")}`)],
    [t("Or let the phone find you"), t("Tap “Use where I am now” and allow it. Only your area is used, never your exact address."), shot(btn(icon.pin, t("Use where I am now"), "plain"))],
    [t("Or pick it from the list"), t("Tap “Pick from all countries”, then your country, state, district and village. You can type to shorten every list.")],
  ], [t("Go to the first screen"), "#"]],
  ["price", "tomato", t("Find a price"), t("What it costs where you live"), [
    [t("Type or say what you need"), t("Use your own words: “25 kg rice”, “AC service”, “haircut”. For speaking, tap the microphone."), shot(field(t("25 kg rice"), icon.mic))],
    [t("Tap a suggestion"), t("You see the usual price for your country at once. You can also open a picture below, such as Food or Car, and look through everything in it."), shot(row(t("AC service"), t("Things and services")))],
    [t("Choose the size"), t("The price changes with the size, for example 5 kg or 25 kg."), shot(chips("x", [[1, "5 kg"], [2, "10 kg"], [3, "25 kg"]], 3))],
    [t("Compare"), t("Below you find prices really seen in markets and shops, with place and date, the same thing in other countries, and a search on the internet.")],
    [t("Know what is an estimate"), t("“Estimate” means: worked out from our price guide, not seen in a shop. “Really seen” means: somebody wrote it down there on that day.")],
  ], [t("Find a price now"), "#"]],
  ["shops", "shop", t("Find a shop or a service"), t("Everything around you, from A to Z"), [
    [t("Tap “Shops” at the bottom"), t("Your phone looks at open world maps with its own internet and lists what is around you."), shot(html`<span class="pick"><button aria-pressed="true">${icon.shop}${t("Shops")}</button></span>`)],
    [t("Pick a kind, or type a name"), t("Kinds stand from A to Z with their number: bakery, dentist, electrician, tailor and hundreds more."), shot(html`${row(t("Electrician"), "", "3")}${row(t("Tailor"), "", "7")}`)],
    [t("Change the circle"), t("1 km for the next streets, 25 km for a village. A bigger circle uses more internet; the page says how much."), shot(chips("x", [[1, t("{km} km", { km: 1 })], [2, t("{km} km", { km: 5 })], [3, t("{km} km", { km: 25 })]], 2))],
    [t("Tap a shop"), t("Call it, write to it, open its website, or let your map show you the way."), shot(html`<div class="acts"><a>${icon.phone}${t("Call")}</a><a>${icon.chat}WhatsApp</a><a>${icon.route}${t("Show me the way")}</a></div>`)],
    [t("“Not confirmed” means: call first"), t("The map is not sure about this shop. It may have moved or closed.")],
  ], [t("Look for shops"), "#shops"]],
  ["start", "ask", t("Start a team"), t("The first step to a lower price"), [
    [t("Say what you need on the first screen"), t("Press the yellow arrow. The app shows what it understood. If it is wrong, tap the right one or change it.")],
    [t("Check size and number"), t("How big is one, and how many do you want? All in the team buy the same thing."), shot(html`<div class="step"><b>${t("How many do you want?")}</b><div><button>${icon.minus}</button><output class="num">2</output><button>${icon.plus}</button></div></div>`)],
    [t("Say what you pay alone"), t("It is your secret. The app uses it only to show how much you really save.")],
    [t("Choose the time and the circle"), t("Three days and 5 km fit most things. Longer brings more people.")],
    [t("Tap “Start this team”"), t("It is free, and it is not an order yet. You decide at the end, when you see the final price."), shot(btn("", t("Start this team")))],
  ], [t("Start a team now"), "#"]],
  ["people", "together", t("Bring neighbours and shops"), t("More people, lower price"), [
    [t("Tap “Bring people”"), t("Send the link to your family, your building or your WhatsApp group. Nobody has to install anything."), shot(btn(icon.share, t("Bring people")))],
    [t("Hang up the poster"), t("Tap “Picture to share”. The app makes a picture with a code. Print it for the hallway or put it in your status. People scan it and are in.")],
    [t("Tap “Ask shops”"), t("You see real shops for this thing around you. One tap opens a message that is already written."), shot(btn(icon.shop, t("Ask shops"), "sun"))],
    [t("Watch the price"), t("Each shop makes one offer with every cost in it. Shops see the best price and can go lower. An offer can never go up.")],
  ], [t("My teams"), "#teams"]],
  ["join", "how2", t("Join a team"), t("When somebody already started"), [
    [t("Open “Teams near you”"), t("It is on the first screen. You see what they buy, how many they are, and what one costs now.")],
    [t("Tap “Join this team”"), t("Type your first name and how many you want. No password, no e-mail."), shot(btn("", t("Join this team")))],
    [t("Talk to each other"), t("Every team has a chat. Agree on brand, day and place there. Never write a password or a payment code.")],
    [t("Set an alert"), t("Nothing for you yet? Tap the bell under Teams and say what you wait for. You get a message when it starts."), shot(btn(icon.bell, t("Set an alert"), "plain"))],
  ], [t("See teams near you"), "#near"]],
  ["decide", "together", t("Decide"), t("Yes only if the price suits you"), [
    [t("Read the offer"), t("Tap “What you get”. You see every cost line by line, when you pay, and the days the shop can come.")],
    [t("Say which shop you want"), t("While the team is open you can tap “I want this shop”. The others see the votes.")],
    [t("Answer in time"), t("When the time is up, the best offer is fixed. You get a message and then say yes or no."), shot(html`${btn("", t("Yes, book it for me"))}<p></p>${btn("", t("No, not for me"), "plain")}`)],
    [t("Set your limit"), t("If others say no, the price for one can rise. You choose up to how much you still say yes. Above it you are not booked.")],
  ], null],
  ["get", "courier", t("Get it and pay the shop"), t("You pay the shop, never the app"), [
    [t("Show your code"), t("After booking you have a code with four signs. Show it when you get your thing. The shop types it in."), shot(html`<p class="q">${t("Show this code when you get it")}</p><b class="code">7 K 4 P</b>`)],
    [t("Pay the shop"), t("Pay exactly the sum on your ticket, the way the shop said: before, at delivery, or after the work. Ask for a receipt.")],
    [t("Say how it was"), t("Give stars and say if the price was as agreed. Only people who really bought can do this, so ratings are real.")],
    [t("See what you saved"), t("Under Teams, tap “What I saved”. Only real orders are counted, never estimates.")],
  ], [t("What I saved"), "#saved"]],
  ["seller", "seller", t("I have a shop"), t("Many customers with one offer"), [
    [t("Add your shop"), t("Tap Me, then My shop. Type the name, the place, and what you sell. It is free and there is no commission."), shot(btn("", t("Add my shop")))],
    [t("Make an offer to a team"), t("You see teams that look for you. Set a price for 1, for 5, for 20 people, and add every cost, such as delivery."), shot(html`<ol class="tiers"><li><b class="num">500</b><span>1–4</span></li><li class="on"><b class="num">420</b><span>5–19</span></li><li><b class="num">360</b><span>20+</span></li></ol>`)],
    [t("Set your secret lowest price"), t("If another shop is cheaper, the app lowers your offer step by step, never below this. Nobody else sees it.")],
    [t("Let offers come by themselves"), t("Write your team prices once. Every new team for it gets your offer in the same second.")],
    [t("Serve and type the code"), t("When you win, you see names, numbers and contacts. Type each customer's code when you have served them.")],
  ], [t("My shop"), "#shop"]],
  ["tools", "office", t("The small helpers"), t("They work without internet"), [
    [t("Is this price good?"), t("Type what you were offered and the price. The app says if it is low, usual or high for your country.")],
    [t("Which pack is cheaper?"), t("Type the prices and sizes of some packs. The one that gives most for your money gets the mark.")],
    [t("Share a bill exactly"), t("Say who had what. The sum fits to the last coin.")],
    [t("What does each pay?"), t("For shops and groups: price steps, fees and people give the price for each.")],
    [t("Is the trip worth it?"), t("Is the cheaper shop far away? The app counts your fuel too.")],
  ], [t("Open the tools"), "#tools"]],
  ["phone", "electronics", t("Make it yours"), t("Language, colours, messages, new phone"), [
    [t("Language"), t("Tap Me, then Language. The languages of your place stand on top."), shot(btn(icon.web, t("Language"), "plain"))],
    [t("Colours"), t("Tap Me. Choose a colour, and light or dark.")],
    [t("Messages"), t("Tap Me and switch on “Messages on this phone”. Then you hear about offers and bookings also when the app is closed.")],
    [t("Write down your recovery code"), t("Tap Me, then My recovery code. On a new phone it brings all your teams back. Keep it secret.")],
  ], [t("Open Me"), "#me"]],
  ["safe", "barista", t("Stay safe"), t("Six short rules"), [
    [t("Pay only the shop"), t("Never pay another member, and never pay because of a message in the chat.")],
    [t("Before you pay in advance, meet the shop"), t("See the shop, ask for a receipt, and start with a small order.")],
    [t("Never tell a code from your bank"), t("No shop and no neighbour needs it. Team Price never asks for it.")],
    [t("Look at the stars"), t("“New here” means nobody has bought there with the app yet. That is not bad, but look closer.")],
    [t("Meet in public"), t("Hand over things at the shop or at the entrance, not in your flat, if you do not know somebody.")],
    [t("Report what is wrong"), t("Tap the three dots in a team, or a name in the chat. Three reports hide it until somebody has looked.")],
  ], [t("Rules and privacy"), "#rules"]],
];
const ASKED = () => [
  [t("It says the server is waking up"), t("The team server sleeps when nobody uses it. Wait up to one minute, it comes by itself. Prices, places and shops work without it.")],
  [t("No shop is found"), t("Choose a bigger circle, or type another word. In some villages the free maps know few shops. Then tap “Google Maps” at the end of the list.")],
  [t("The shop is not there any more"), t("Open maps can be old. Call before you go, and choose shops that are not marked “Not confirmed”.")],
  [t("The price looks wrong"), t("Look if it is an estimate. Prices in your street can differ. Ask two or three shops: their answer counts more than the app.")],
  [t("The microphone does not work"), t("Allow it in the settings of your phone or browser. Some browsers cannot listen: then type.")],
  [t("My place is not found"), t("Try the postal code or another spelling, or pick it from the list of countries.")],
  [t("How much internet does it use?"), t("Looking for shops uses about 1 to 6 MB in a city and almost nothing in a village. The same circle is kept for two weeks. All the rest is small.")],
  [t("Does it cost anything?"), t("No. No fee, no commission, no advertising. Your phone company counts the internet you use.")],
  [t("Can I use it without internet?"), t("The tools and all pages you have opened before work. New prices, shops and teams need internet.")],
  [t("How do I delete everything?"), t("Tap Me, then “Delete everything about me”. It happens at once and cannot be undone.")],
];

let typed = "";
const step = ([a, b, pic]) => html`<li><b>${a}</b><p>${b}</p>${pic || ""}</li>`;
export const guide = {
  nav: "me",
  render() {
    const all = CHAPTERS(), one = all.find((c) => c[0] === guide.id), q = typed.toLowerCase();
    if (guide.id === "ask") return html`${head(t("Questions and answers"), t("How to use the app"))}<div class="pad narrow">${ASKED().map(([a, b]) => html`<details class="panel"><summary>${a}</summary><p>${b}</p></details>`)}</div>`;
    if (one) {
      const next = all[all.indexOf(one) + 1];
      return html`${head(one[2], t("How to use the app"))}<div class="wide two"><div class="left"><div class="cover">${film(one[1])}<div><h2>${one[2]}</h2><p>${one[3]}</p></div></div></div><div class="pad"><ol class="steps">${one[4].map(step)}</ol>
        <div class="foot">${one[5] ? html`<a class="btn" href="${one[5][1]}">${one[5][0]}</a>` : ""}${next ? html`<a class="btn plain" href="#guide/${next[0]}">${t("Next: {title}", { title: next[2] })}</a>` : html`<a class="btn plain" href="#guide/ask">${t("Questions and answers")}</a>`}</div></div></div>`;
    }
    const hits = q.length > 1 ? [...all.flatMap((c) => c[4].map((s) => [s, c])), ...ASKED().map((s) => [s, ["ask", "", t("Questions and answers")]])].filter(([s]) => `${s[0]} ${s[1]}`.toLowerCase().includes(q)) : null;
    return html`${head(t("How to use the app"))}<div class="pad"><div class="find">${icon.search}<input id="guide-q" data-in="type" autocomplete="off" placeholder="${t("What do you want to know?")}" aria-label="${t("What do you want to know?")}"></div>
      ${hits ? html`<div class="list">${hits.map(([s, c]) => html`<a class="row2" href="#guide/${c[0]}"><span class="grow"><b>${s[0]}</b><span class="q">${s[1]}</span></span>${icon.next}</a>`)}</div>${hits.length ? "" : html`<p class="q">${t("Nothing found with this word.")}</p>`}`
      : html`<nav class="guide">${all.map((c, i) => html`<a class="row2" href="#guide/${c[0]}"><img src="media/s/${c[1] === "how2" ? "india" : c[1]}.webp" alt="" width="76" height="76" loading="lazy"><span class="grow"><b>${num(i + 1)}. ${c[2]}</b><span class="q">${c[3]}</span></span>${icon.next}</a>`)}<a class="row2" href="#guide/ask"><img src="media/s/india.webp" alt="" width="76" height="76" loading="lazy"><span class="grow"><b>${t("Questions and answers")}</b><span class="q">${t("When something does not work")}</span></span>${icon.next}</a></nav>
      <button class="btn plain" data-do="tips">${icon.again}${t("Show the short tips again")}</button>`}</div>`;
  },
  enter(p) { guide.id = p[0] || ""; typed = ""; S_draw(); },
  acts: { type: (el) => { typed = el.value.trim(); S_draw(); }, tips: (el) => { store.set("tips", null); el.disabled = true; } },
};
let S_draw = () => {};
export const guideDraw = (f) => { S_draw = f; };

// ---------------------------------------------------------------- one tip per screen, once
const TIPS = () => ({
  home: [t("New here? Choose your place first. Then type anything, for example “rice” or “plumber”."), "area"],
  shops: [t("Tap a kind to see all of them near you. Tap a shop to call it or to see the way."), "shops"],
  item: [t("Choose the size first. “Estimate” is our guide, “really seen” was written down in a market or shop."), "price"],
  ask: [t("Look if the app understood you. You can change everything here. Nothing is ordered yet."), "start"],
  team: [t("Now bring people and ask shops. Every new member can lower the price for all."), "people"],
  shop: [t("Set prices for bigger groups lower: that is what teams look for."), "seller"],
});
export function tip(screen) {
  if (store.get("tips")?.[screen]) return "";
  const [text, chapter] = TIPS()[screen];
  return html`<div class="pad" data-k="tip-${screen}"><div class="tip">${icon.bulb}<p>${text} <a href="#guide/${chapter}">${t("Show me how")}</a></p><button class="round" data-do="tip-off" data-v="${screen}" aria-label="${t("Close")}">${icon.close}</button></div></div>`;
}
export const tipActs = { "tip-off": (el) => { store.set("tips", { ...store.get("tips"), [el.dataset.v]: 1 }); S_draw(); } };

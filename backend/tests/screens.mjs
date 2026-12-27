// The real screens on a stand-in page, with a server that is slow, late or gone: node screens.mjs <what>   Faults that people met, so that they stay repaired.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { WEB, kept, later, load, ok, world } from "./page.mjs";

kept.set("tp.place", JSON.stringify({ name: "Pune", label: "Maharashtra, India", cc: "IN", currency: "INR", lat: 18.5, lon: 73.8 }));
const never = () => new Promise(() => {}), soon = Date.now() / 1000 + 9e4, now = Date.now() / 1000;
const shop = { id: "s1", name: "Asha Stores", reviews: 0, stars: null };
const TEAM = { id: "abc2345", version: 1, title: "Rice", details: "", theme: "grocery", kind: "goods", unit: "kg", size: "25", currency: "INR", cc: "IN", place: "Pune", reach_km: 5, goal: 20, state: "open", why: "", ends_at: soon, decide_until: soon, now, code: null, names: {}, sizes: [],
  private: false, qty: 1, people: 1, started_by_me: false, in_it: false, offers: [], best: null, next: null, moves: [], usual: null };
const IN = { in_it: true, members: [], messages: [], asked: [], repeat: 0 };
const OFFER = { id: "o1", shop, state: "open", tiers: [[1, 50000]], fees: [], includes: "", slots: [], pay_when: "after", min_qty: 1, max_qty: null, unit: 50000, mine: 50000, total: 50000, alone: 50000, fits: true, votes: 0, lowered: 0, at: 0 };
const text = (h) => { const e = document.createElement("div"); e.innerHTML = String(h); return e.textContent.replace(/\s+/g, " "); };

const checks = {
  /** What somebody has typed survives every redraw, and a pressed button stays pressed until the server has answered. */
  async forms() {
    let near, posts = [];
    world({ api: (m, u, o) => u.startsWith("/v1/near") ? new Promise((d) => { near = d; }) : m === "POST" && u === "/v1/teams" ? (posts.push(JSON.parse(o.body)), never()) : never() });
    const { S } = await load("state.js"), A = await load("screens/ask.js"), Sh = await load("screens/shop.js"), { patch, $ } = await load("ui.js"), api = await load("api.js");
    let cur; S.draw = () => patch($("#view"), cur.render()); S.things = JSON.parse(readFileSync(new URL("data/things.json", WEB))); api.setToken("tp_x"); S.me = { name: "Asha", came: 0, missed: 0, shop: null };
    cur = Sh.editShop; await cur.enter();
    const typed = { "s-name": "Asha Stores", "s-phone": "+91 98765 43210", "s-about": "Since 1998" };
    for (const [id, v] of Object.entries(typed)) { $("#" + id).focus(); $("#" + id).value = v; }
    $("#s-ok").focus(); $("#s-ok").checked = true; S.draw();
    for (const [id, v] of Object.entries(typed)) assert.equal($("#" + id).value, v);
    assert.ok($("#s-ok").checked);
    $("#view").textContent = ""; cur = A.ask; await cur.enter(["25 kg rice"], "ask");
    $("#f-details").focus(); $("#f-details").value = "New harvest"; $("#f-alone").focus(); $("#f-alone").value = "2,500"; $("#f-want").focus();
    near(ok([])); await later(20);
    assert.deepEqual([$("#f-details").value, $("#f-alone").value], ["New harvest", "2,500"]);
    if ($("#f-size")) { $("#f-size").focus(); $("#f-size").value = "५०"; cur.acts["size-in"]($("#f-size")); }
    const form = $("form"), b = $(".foot .btn", form); cur.acts.start(form); await later(5); S.draw();
    assert.ok(b.disabled && b.classList.contains("busy"));
    assert.equal(posts.length, 1); assert.deepEqual([posts[0].size, posts[0].details, posts[0].alone_minor], [$("#f-size") ? "50" : "25", "New harvest", 250000]);
  },
  /** One price for one, for everybody who looks: strangers, people who said no, a team that failed. And a rating keeps its words. */
  async team() {
    world();
    const { S } = await load("state.js"), T = await load("screens/team.js"), { patch, $ } = await load("ui.js"); S.start = {}; S.things = { themes: [], things: [] };
    const usual = { low: 45000, high: 60000, basis: "guide", sources: [] };
    T.refresh({ ...TEAM, version: 1, usual, best: "o1", offers: [{ ...OFFER, total: 100000 }] });
    assert.match(text(T.team.render()), /Within the usual price/);
    T.refresh({ ...TEAM, ...IN, version: 2, state: "booked", qty: 2, people: 2, best: "o1", offers: [{ ...OFFER, state: "won", fees: [["Van", 30000, "team"]], mine: null, total: 130000 }], me: { qty: 1, state: "out", answer: "no", code: null } });
    let out = text(T.team.render()); assert.match(out, /₹650/); assert.doesNotMatch(out, /₹-|NaN|₹0|null|undefined/);
    T.refresh({ ...TEAM, ...IN, version: 3, state: "failed", why: "too_few_yes", qty: 0, people: 0, offers: [{ ...OFFER, state: "lost", mine: null, total: 0, fits: false }], me: { qty: 1, state: "in", answer: "no", code: null } });
    out = String(T.team.render()); assert.doesNotMatch(out + text(out), /₹-|NaN|₹0|null|undefined/);
    T.refresh({ ...TEAM, ...IN, version: 4, state: "done", qty: 2, people: 2, best: "o1", offers: [{ ...OFFER, state: "won" }], me: { qty: 1, state: "booked", code: "1234", pay_minor: 50000, normal_minor: 60000, served_at: 1, stars: null, words: null } });
    S.draw = () => patch($("#view"), T.team.render()); S.draw();
    $("#words").focus(); $("#words").value = "Very good rice"; const star = $("#view").querySelector('[data-do="star"]'); star.focus(); T.team.acts.star(star);
    assert.equal($("#words").value, "Very good rice");
    $("#say").focus(); $("#say").value = "Who takes mine?"; document.activeElement = document.body; S.draw(); assert.equal($("#say").value, "Who takes mine?");
  },
  /** The price rises between looking and pressing "yes": nobody agrees to the new one without seeing it. */
  async price() {
    let t = { ...TEAM, ...IN, state: "deciding", qty: 5, people: 5, best: "o1", offers: [{ ...OFFER, mine: 40000, total: 200000 }], me: { qty: 1, state: "in", answer: "", choices: [{ qty: 5, pay: 40000 }, { qty: 1, pay: 60000 }] } }, sent = [];
    world({ api: async (m, u, o) => { if (u.endsWith("/answer")) { sent.push(JSON.parse(o.body).most_minor); return sent.length === 1 ? ok({ error: "price_changed" }, 409) : ok({ ...t, version: 9, me: { ...t.me, answer: "yes", most_minor: sent[1] } }); } return ok(u.startsWith("/v1/teams/") ? t : []); } });
    const { S } = await load("state.js"), T = await load("screens/team.js"), { patch, $ } = await load("ui.js"), api = await load("api.js"); S.start = {}; api.setToken("tp_x"); S.draw = () => patch($("#view"), T.team.render());
    await T.team.enter(["abc2345"]); const yes = $("#view").querySelector('[data-do="yes"]');
    t = { ...t, version: 2, qty: 4, people: 4, offers: [{ ...OFFER, mine: 60000, total: 240000 }], me: { ...t.me, choices: [{ qty: 1, pay: 60000 }] } };
    await T.team.acts.yes(yes); await later(30);
    assert.equal(sent[0], 40000); assert.match($("#toast").textContent, /price has changed/); assert.match($("#view").textContent, /₹600/);
    await T.team.acts.yes(yes); assert.deepEqual(sent, [40000, 60000]);
  },
  /** An answer that comes late belongs to the screen it was asked for, not to the one that is open now. */
  async race() {
    const wait = {}; world({ api: (m, u) => new Promise((d) => { wait[u.split("?")[0]] = (x) => d(ok(x)); }) });
    const { S } = await load("state.js"), Sh = await load("screens/shop.js"), { patch, $ } = await load("ui.js"), api = await load("api.js"); api.setToken("tp_x"); S.start = {};
    S.me = { name: "A", shop: { name: "Asha Stores", currency: "INR", kinds: ["grocery"] } }; S.draw = () => patch($("#view"), Sh.offer.render());
    const team = (id, title) => ({ ...TEAM, id, title, people: 3, qty: 3, shop: { can_offer: true, why: null } });
    Sh.offer.enter(["aaaaaaa", "offer"], "offer"); await later(5); api.link.turn++; Sh.offer.enter(["bbbbbbb", "offer"], "offer"); await later(5);
    wait["/v1/teams/bbbbbbb"](team("bbbbbbb", "Cooking gas")); await later(5); $("#o-p0").focus(); $("#o-p0").value = "900";
    wait["/v1/teams/aaaaaaa"](team("aaaaaaa", "Rice")); await later(5);
    assert.match($("#view").querySelector("header").textContent, /Cooking gas/); assert.equal($("#o-p0").value, "900");
    Sh.offer.acts["o-send"]($("form")); await later(5); assert.deepEqual(asked.at(-1), ["PUT", "/v1/teams/bbbbbbb/offer"]);
  },
  /** On a slow network the kept answer from before joining does not throw the person out of the team again. */
  async slow() {
    let wait = 0, v = 1; const at = () => v === 1 ? TEAM : { ...TEAM, ...IN, version: 2, qty: 2, people: 2, me: { qty: 1, state: "in" } };
    world({ api: async (m, u) => { if (m === "POST" && u.endsWith("/join")) { v = 2; return ok(at()); } if (u.startsWith("/v1/teams/")) { await later(wait); return ok(u.includes("v=" + v) ? { same: true, now } : at()); } return ok([]); } });
    const { S } = await load("state.js"), T = await load("screens/team.js"), { patch, $, sheet } = await load("ui.js"), api = await load("api.js"); S.start = {}; api.setToken("tp_x"); S.me = { name: "A", shop: null };
    S.draw = () => patch($("#view"), T.team.render()); const joined = () => !$("#view").querySelector('[data-do="join"]');
    await T.team.enter(["abc2345"]); assert.ok(!joined()); await T.team.acts.join(); await sheet.acts["j-go"]($("#sheet").querySelector("form")); assert.ok(joined());
    wait = 3500; await later(4500 + 2700); assert.ok(joined()); T.team.leave(); const n = asked.length; await later(5500); assert.equal(asked.length, n);
  },
  /** The list of shops to ask is there again at the second visit. */
  async shops() {
    world(); globalThis.Worker = class { postMessage({ id }) { setTimeout(() => { for (const end of [false, true]) this.onmessage({ data: { id, end, done: 1, left: 0, bytes: 1000, failed: 0, shops: end ? [] : Array.from({ length: 12 }, (_, i) => ["g" + i, "Shop " + i, "grocery_store", "shopping/grocery_store", 18.5 + i / 2000, 73.8, "+919876500000", "http://shop.example", "", 1]) } }); }, 5); } };
    const { S } = await load("state.js"), T = await load("screens/team.js"), { patch, $ } = await load("ui.js"); await (await load("research.js")).ready();
    S.draw = () => patch($("#view"), T.askShops.render()); T.refresh({ ...TEAM, ...IN, code: "T-rice" });
    for (let i = 0; i < 2; i++) { await T.askShops.enter(["abc2345"]); await later(200); assert.ok($("#view").querySelectorAll("li").length >= 12, "visit " + i); assert.doesNotMatch($("#view").textContent, /Looking for shops around you/); }
  },
  /** The page of all shops says that it is looking only while it is looking. */
  async stores() {
    world(); let found = 3, broken = 0;
    const ODD = [["https://HTTPS://www.a.com/", "Moi Avenue null, Nairobi, Nairobi, <<not-applicable>>"], ["Http://b.com", "-, London"], ["c.com/x", "Nulland Street 5\uFFFD, Oslo"], ["none", "\\nMill Road\\\\, Leeds, <<not-appl"]];
    globalThis.Worker = class { postMessage({ id }) { setTimeout(() => this.onmessage({ data: { id, end: true, done: 1, left: 0, bytes: 1000, failed: broken, shops: found ? [...Array.from({ length: found }, (_, i) => ["g" + i, "Shop " + i, "grocery_store", "", 18.5 + i / 2000, 73.8, "", "", "5 Main Road, Pune, 411001", .6]), ["again", "shop 1", "grocery_store", "", 18.51, 73.8, "+91 20 1234", "", "5 Main Road, Pune, 411001", .9], ...ODD.map(([web, address], i) => ["odd" + i, "Odd\uFFFD " + i, "grocery_store", "", 18.6 + i / 100, 73.8, "", web, address, 1])] : [] } }), 30); } };
    const { S } = await load("state.js"), { stores } = await load("screens/stores.js"), { patch, $ } = await load("ui.js"), looking = /Looking for shops around you/; S.draw = () => patch($("#view"), stores.render());
    const place = S.place; S.place = null; stores.enter([]); await later(5); assert.doesNotMatch($("#view").textContent, looking); S.place = place;
    stores.enter([]); await later(5); assert.match($("#view").textContent, looking); await later(1500); assert.match($("#view").textContent, /7 shops and services within|3 shops and services within/);
    const { around } = await load("shops.js"); assert.deepEqual(ODD.map((_, i) => { const s = around.shops.get("odd" + i); return [s.name, s.web, s.address]; }), [["Odd 0", "https://www.a.com/", "Moi Avenue, Nairobi"], ["Odd 1", "http://b.com", "London"], ["Odd 2", "https://c.com/x", "Nulland Street 5, Oslo"], ["Odd 3", "", "Mill Road, Leeds"]]);
    assert.deepEqual([around.shops.size - ODD.length, around.shops.get("g1").phone, around.shops.get("g1").sure], [3, "+91201234", .9]); // one shop the map knows twice
    for (const [i, bad] of [0, 1].entries()) { found = 0; broken = bad; S.place = { ...place, name: "Elsewhere", lat: 40 + i, lon: 10 }; await stores.enter([]); await later(1500); assert.doesNotMatch($("#view").textContent, looking); assert.match($("#view").textContent, bad ? /map did not answer/ : /Nothing found in this circle/); }
  },
  /** A link to a team opens at once while the server wakes up, and the arrow leads to the first screen, not out of the app. */
  async back() {
    const { go } = world({ hash: "#t/abc2345", api: (m, u) => u.startsWith("/v1/teams/") ? never() : u.startsWith("/v1/start") ? never() : ok([]) });
    await load("app.js"); await later(700); assert.ok(!document.querySelector("#boot")); assert.ok(document.querySelector("#view").firstElementChild);
    visit("#guide"); await later(30); visit("#rules"); await later(30); window.tpBack(); await later(30); assert.equal(location.hash, "#guide"); window.tpBack(); await later(30); assert.equal(location.hash, "#t/abc2345");
    window.tpBack(); await later(30); assert.equal(location.hash, ""); window.tpBack(); await later(30); assert.equal(location.hash, "");
    assert.ok(go.length <= 1);
  },
};
const fine = setTimeout(() => { console.error("no end after 40 seconds"); process.exit(2); }, 40000);
await checks[process.argv[2]](); clearTimeout(fine); console.log("ok"); process.exit(0);

# Hand-off: where Team Price stands

Read this first when picking the work up again, in any account or on any computer.

## How it is published
Online since 27 December 2026: web https://jjoker2197-debug.github.io/team-price/ , server https://teamprice-api.onrender.com ,
project https://github.com/jjoker2197-debug/team-price .
Render was given only the public address of the project, not access to it, so **the server does not update by itself**: after a change in `backend/` or
`render.yaml` open Render > teamprice-api > Manual Deploy > Deploy latest commit. (To make it automatic, the owner allows Render to read the
project `team-price` in GitHub > Settings > Applications > Render.)

| Part | Where | How it updates |
|---|---|---|
| Server | Render free web service `teamprice-api`, made from `render.yaml` | By hand in Render, see above |
| Database | Neon (console.neon.tech), free project `teamprice`, region Oregon like the server; address in Render as `DATABASE_URL`. Connected on 27 December 2026 | Tables make themselves at the start of the server |
| Web app | GitHub Pages (Actions) | By itself on every push to `main` that changes `web/` |
| Android APK | GitHub Releases (Actions) | Push a tag `vX.Y.Z`; raise `versionCode` in `android/app/build.gradle.kts` first |

`web/config.json` holds the three public addresses (server, website, APK). `hourly.yml` wakes the server once an hour so that messages and
bookings are on time; GitHub switches it off after 60 days without a change in the repository.

## What the owner does (never anybody else)
1. Sign in to GitHub, Render and Neon, and type any codes.
2. **DATABASE_URL** (done): the address contains the password, so only the owner copies it (Neon > teamprice > Connect > Copy snippet) and pastes it in
   Render > teamprice-api > Environment. Without it every restart loses all teams, and the app says "Test version" on top. `/health` shows
   `"lasting": true` when it works. Free plan: 1 GB and 100 computing hours a month; the database sleeps when nobody uses the app and wakes by itself.
   So nothing may ask it regularly without a reason: the look once a minute asks `Service.wanted()` first (test in `tests/test_teams.py`).
3. **ADMIN_KEY:** Render makes it. Look it up in Render > Environment, open the app at `#admin`, type it in: there are the reports people sent.
   Look at them often. Three reports hide a message, a team or a shop until you decide; your decision can bring it back. Reports about teams and
   shops count only from people who are here for a day or were served before, so that new throw-away names cannot shut a shop.
4. **Signing key for Android updates** (Java needed; keep file and password safe, they can never be replaced):
   `keytool -genkeypair -v -keystore teamprice.jks -alias teamprice -keyalg RSA -keysize 2048 -validity 10000`
   Then GitHub > Settings > Secrets and variables > Actions: `TEAMPRICE_KEYSTORE_BASE64` (the file as base64) and `TEAMPRICE_KEYSTORE_PASSWORD`.
   Until then each release has its own key, and people must uninstall the old app first.

## The phone does the research, the server only teams
Everything on the first screens works over the person's own internet and without our server:

| What | Files in `web/js` | Where it comes from |
|---|---|---|
| Places | `world.js` | `web/places/`: 5 million places of GeoNames in small packed pieces (47 MB in all, a phone loads a few kB). Names typed: Photon, then two other free services |
| Things | `needs.js`, `data/needs.json` | our lists in `backend/data` (needs.txt, things/*.txt, world_names.txt) |
| Usual prices | `needs.js`, `research.js` | the price guide, adapted to the country and today's exchange rate. An estimate, labelled as one |
| Prices really seen | `research.js` | `web/prices/` (World Food Programme, markets of 63 countries), Open Prices (receipts), Wikipedia for text and photo |
| Shops, services | `shops.js`, `shops-worker.js` | Overture Maps tiles read directly by the phone, and OpenStreetMap (Overpass). 2,261 kinds in `data/kinds.json` |

The Android app leaves `places/` and `prices/` out of its package (`copyWeb` in `android/app/build.gradle.kts`) and reads them from the website.

## How a deal works
open (shops offer, people join, prices only fall) -> deciding (24 hours, each says yes up to a highest price) -> booked (each gets a code) ->
done (the shop types the code, the buyer rates). `backend/teamprice/deal.py` holds all the sums and has no database: change money rules only
there, and run `tests/test_deal.py`. The phone shows the same sums from `web/js/money.js`; `tests/test_phone.py` compares both.

- Money never passes through the app. Buyers pay the shop, normally after they got what they ordered.
- The contact a buyer gives goes only to the shop that won and is erased after 30 days.
- A person is a secret key on their phone. The recovery code is the only way back on a new phone; it cannot be looked up.

## Languages
English is the first language everywhere; the language sheet offers the languages of the person's place on top. The English sentence is the key.
- 51 languages, offered by place. Countries with 99 % of the world's people have one of their three most used languages among them, 196 of 246 countries the first one. For the
  others the language sheet says so; in a browser people can use its own translation.
- `web/i18n/<lang>.json` sentences, buttons and names of the best-known things; `i18n/kinds/` names of shop kinds; `i18n/things/` more names of things;
  `i18n/languages.json` the list. What has no translation shows in English.
- All were translated by computer in December 2026 and not read by native speakers. The app says so. Names of kinds are partly from OpenStreetMap's volunteers.
- New or changed sentences: `node tools/words.mjs hi ta ...` says what is missing (the tests do too). `python tools/pack_lang.py list <folder>` writes a
  numbered list for translators, `check <folder> <lang>` checks their lines and writes the file. A new language also goes into `languages.json`.
- `python tools/check_lang.py` looks for weak spots (button names that differ, English left over, two things with one name).
- `node tools/say.mjs` says the best-known things in every language and checks that the phone understands them (tested: at least 94 %).
- Most of the 11,776 things only have an English name in the smaller languages. They are found and shown in English there.
- Numbers of right-to-left pages: `ltr()` in `i18n.js` keeps "5 km" in order.

## Tools (each says at its top how to run it)
`make_places.py`, `make_market_prices.py`, `make_kinds.py`, `fetch_names.py` and `make_names.py`, `make_things.py` (after changing `needs.txt`, `data/things/*` or the price
guide), `check_things.py`, `make_pictures.py` (photos, films, credits), `make_icons.py`, `pack_lang.py`, `words.mjs`, `dev.py` (the whole app on your computer).

## Good to know
- What people say is understood by rules (`backend/data/needs.txt`, `needs.py`), not by a paid AI. `needs.js` does the same on the phone; a test compares
  both. Every wrong answer found goes into `tests/test_needs.py` first. Unknown things keep the person's own words; the app never guesses silently.
- Pictures and fonts are kept on phones for good. When one changes, give it a new name or raise `teamprice-media-2` in `web/sw.js`. Places and market
  prices are kept the same way.
- Both apps live under one web address (`jjoker2197-debug.github.io`), so they share the browser's storage: every name here starts with `tp.` or
  `teamprice-`. When the first app gets a new version it empties all offline copies, also this app's; they fill again at the next visit.
- Shops are kept for two weeks in `teamprice-shops-2` (`shops-worker.js` and `sw.js`): raise the number in both when the way of reading them changes.
- New files in `web/js` must be added to the list in `web/sw.js` (tested).
- Overpass and Photon are free public services with fair-use rules: one question at a time, answers kept for two weeks. With many thousands of users
  a day they will ask us to use our own copy or a paid service.
- Online prices are asked from the first app's server (`PRICEFAIR_API`), which has its own monthly limit.
- A shop can correct its price freely for 10 minutes (a typing mistake); after that the price can only go down, and only then other shops' offers react.
  A person's "yes" always carries the highest price they saw: if it is no longer enough, the server refuses (`price_changed`) and the phone shows the new one.
- New columns of the database go into `LATER` in `backend/teamprice/db.py`; existing databases get them at the next start.
- `backend/tests/screens.mjs` runs the real screens on a stand-in page with a slow, late or missing server. Every fault found there becomes a check.
- Insurance, alcohol, tobacco, medicines on prescription and baby formula are left out on purpose (laws on selling or advertising them).
- Android on a virtual phone: GitHub > Actions > Android test > Run workflow (or push to a `feat/...` branch). Two phones run at the same time,
  one with films and one with movement switched off; screenshots are under Artifacts of that run. A phone that stops without a result gets one
  more try, a failed check never. It has not been tried on a real phone by us.
  On 27 December 2026 these virtual phones stopped often ("device offline"), with the old app as well as with the new one: compare both versions side by
  side on a `feat/...` branch before looking for a fault in the app. `live-*.txt` in the result is the phone's diary up to the last second.
- The design must work in old browser engines (Android 14 without updates has Chromium 113, many iPhones stop at iOS 16). Colours for light and dark
  are written `var(--L,light) var(--D,dark)`, never `light-dark()`; `test_web.py` checks it. Look at the screenshots in the branches
  `ci-screens-...` after every change of the design.
- Films run only while they are on the screen (`films` in `web/js/app.js`): the Android app would otherwise play all of them at once.

## Still to do (most useful first)
1. Publish (see the top) and try it on real phones.
2. Native speakers should read their language, first Hindi.
3. Real teams need real people: start in one street or one apartment building, and ask three shops there to join.
4. Google Play / App Store (paid developer accounts). Google Play asks for a privacy page: `#rules` has the text.
5. A lawyer should read the rules page before many people use it.

## Rules the work has followed
- Never show invented teams, people, offers or savings. Label every estimate and say where it comes from.
- No names, phone numbers or places in our own web addresses or logs. No tracking, no advertising.
- The owner does every sign-in, code, payment and secret. No key is ever stored in this project.
- Pictures and films only with free licences, all listed. No other company's branding.
- Free services only, unless the owner agrees.

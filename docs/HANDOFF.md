# Hand-off: where Team Price stands

Read this first when picking the work up again, in any account or on any computer.

## How it is published
| Part | Where | How it updates |
|---|---|---|
| Server | Render free web service `teamprice-api`, made from `render.yaml` | By itself on every push to `main` |
| Database | A free PostgreSQL that stays (neon.tech), address in Render as `DATABASE_URL` | - |
| Web app | GitHub Pages (Actions) | By itself on every push to `main` that changes `web/` |
| Android APK | GitHub Releases (Actions) | Push a tag `vX.Y.Z`; raise `versionCode` in `android/app/build.gradle.kts` first |

`web/config.json` holds the three public addresses (server, website, APK). `hourly.yml` wakes the server once an hour so that messages and
bookings are on time; GitHub switches it off after 60 days without a change in the repository.

## What the owner does (never anybody else)
1. Sign in to GitHub, Render and Neon, and type any codes.
2. **DATABASE_URL:** make a free database at neon.tech, copy its connection string, paste it in Render > teamprice-api > Environment. Without it
   every restart loses all teams, and the app says "Test version" on top. `/health` shows `"lasting": true` when it works.
3. **ADMIN_KEY:** Render makes it. Look it up in Render > Environment, open the app at `#admin`, type it in: there are the reports people sent.
   Look at them often. Three reports hide a message, a team or a shop until you decide.
4. **Signing key for Android updates** (Java needed; keep file and password safe, they can never be replaced):
   `keytool -genkeypair -v -keystore teamprice.jks -alias teamprice -keyalg RSA -keysize 2048 -validity 10000`
   Then GitHub > Settings > Secrets and variables > Actions: `TEAMPRICE_KEYSTORE_BASE64` (the file as base64) and `TEAMPRICE_KEYSTORE_PASSWORD`.
   Until then each release has its own key, and people must uninstall the old app first.

## How a deal works
open (shops offer, people join, prices only fall) -> deciding (24 hours, each says yes up to a highest price) -> booked (each gets a code) ->
done (the shop types the code, the buyer rates). `backend/teamprice/deal.py` holds all the sums and has no database: change money rules only
there, and run `tests/test_deal.py`. The phone shows the same sums from `web/js/money.js`; `tests/test_phone.py` compares both.

- Money never passes through the app. Buyers pay the shop, normally after they got what they ordered.
- The contact a buyer gives goes only to the shop that won and is erased after 30 days.
- A person is a secret key on their phone. The recovery code is the only way back on a new phone; it cannot be looked up.

## Good to know
- What people say is understood by rules (`backend/data/needs.txt`, `needs.py`), not by a paid AI. Every wrong answer found goes into
  `tests/test_needs.py` first. Unknown things keep the person's own words; the app never guesses silently.
- After changing `needs.txt`: `python tools/make_things.py`. New sentences in the app: English is the key, add Hindi to `web/i18n/hi.json`;
  `node tools/words.mjs hi` lists what is missing (the tests do too).
- Pictures and fonts are kept on phones for good. When one changes, give it a new name or raise `teamprice-media-1` in `web/sw.js`.
- Both apps live under one web address (`jjoker2197-debug.github.io`), so they share the browser's storage: every name here starts with `tp.` or
  `teamprice-`. When the first app gets a new version it empties all offline copies, also this app's; they fill again at the next visit.
- New files in `web/js` must be added to the list in `web/sw.js` (tested).
- Overpass and Photon are free public services with fair-use rules: one question at a time, answers kept for two weeks.
- Online prices are asked from the first app's server (`PRICEFAIR_API`), which has its own monthly limit.
- Push to a `feat/...` branch to run the Android app on a virtual phone; the screenshots are under Artifacts of that run.

## Still to do (most useful first)
1. A native speaker should read the Hindi. More languages: add a file in `web/i18n`, and the name in `web/js/i18n.js`.
2. Real teams need real people: start in one street or one apartment building, and ask three shops there to join.
3. Google Play / App Store (paid developer accounts). Google Play asks for a privacy page: `#rules` has the text.
4. A lawyer should read the rules page before many people use it.

## Rules the work has followed
- Never show invented teams, people, offers or savings. Label every estimate and say where it comes from.
- No names, phone numbers or places in web addresses or logs. No tracking, no advertising.
- The owner does every sign-in, code, payment and secret. No key is ever stored in this project.
- Pictures and films only with free licences, all listed. No other company's branding.
- Free services only, unless the owner agrees.

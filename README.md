# Team Price: buy together, pay less

Say what you need ("25 kg rice", "my AC needs a service"). See what it usually costs where you live, find the shops around you, or let
neighbours who want the same join your team: real shops compete with offers, and everybody pays the lower price. Free, without fees,
passwords or advertising.

- `web/` the app: every screen, also used inside the Android app. No build step.
- `android/` the Android app: the same screens, plus voice, sharing pictures, calendar and messages while it is closed.
- `backend/` the server for teams, offers and messages: Python (FastAPI), PostgreSQL online or SQLite on your own computer.
- `docs/HANDOFF.md` how it works, how it is published, what is still to do, and the rules the work follows.

## The phone does the research
Places, things, usual prices, shops and services come over the person's own internet, straight from free public sources. Our server is only
needed for teams. So the first screens also work when the server sleeps.

| What | From | How much |
|---|---|---|
| Places | GeoNames; Photon (OpenStreetMap) for what is not in the list | about 5 million places: countries, states, districts, cities, towns, villages |
| Shops and services, A to Z | Overture Maps, OpenStreetMap | every kind both sources have, all over the world |
| Things and services to ask for | our list, made from free lists | about 11,800 |
| Usual prices | our price guide, adapted to each country | an estimate, always labelled as one |
| Prices really seen | World Food Programme (markets), Open Prices (receipts of shoppers) | where they have some, with date and place |
| Languages | English first; 50 more, offered by place | translated by computer, see `docs/HANDOFF.md` |

## Use it
- Web, also on iPhone and computers: https://jjoker2197-debug.github.io/team-price/
- Android: https://github.com/jjoker2197-debug/team-price/releases/latest/download/TeamPrice.apk

Teams, offers and chats are kept in a lasting database, so they stay when the server restarts. If that database is ever missing, the app says "Test version" on top.

## Try it on your own computer
```
python -m venv .venv
.venv/Scripts/pip install -r backend/requirements-test.txt
.venv/Scripts/python tools/dev.py 8131        # then open http://localhost:8131
```

## Check it
```
cd backend && ../.venv/Scripts/python -m pytest -q     # needs Node for the tests of the phone's side
npm install && npm run lint
```

## What is exact and what is not
- **Exact:** every sum of money. All amounts are whole paise or cents, a price step can never cost a buyer more than was shown, and phone
  and server calculate the same (tested with thousands of made-up teams).
- **Real:** every team, offer, rating and saving comes from people who use the app. Nothing is invented to look busy.
- **Estimates, always labelled as such:** "Usual price" comes from a price guide (India's prices, adapted to other countries) or from prices
  found online, with their source.
- **From others:** names, addresses and phone numbers of shops come from Overture Maps and OpenStreetMap. They can be old, and a shop that
  is in neither of them is not in the app until its owner adds it.

Pictures and films: free licences only, all named in the app under Me > Pictures and data and in `web/media/credits.json`.

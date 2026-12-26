# Team Price: buy together, pay less

Say what you need ("25 kg rice", "my AC needs a service"). Neighbours who want the same join your team, real shops compete
with offers, and everybody pays the lower price. Free, without fees, passwords or advertising.

- `web/` the app: every screen, also used inside the Android app. No build step.
- `android/` the Android app: the same screens, plus voice, sharing pictures, calendar and messages while it is closed.
- `backend/` the server: Python (FastAPI), PostgreSQL online or SQLite on your own computer.
- `docs/HANDOFF.md` how it is published, what is still to do, and the rules the work follows.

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
- **Real:** every team, shop, offer, rating and saving comes from people who use the app. Nothing is invented to look busy.
- **Estimates, always labelled as such:** "Usual price" comes from a price guide (India's prices, adapted to other countries) or from prices
  found online, with their source.
- **From others:** shop addresses come from OpenStreetMap and can be old.

Pictures and films: free licences only, all named in the app under Me > Pictures and data and in `web/media/credits.json`.

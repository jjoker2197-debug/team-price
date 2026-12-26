"""What a thing costs on the internet right now, asked from the first app's server ("Is This Price Fair?").

That server searches the web, needs at least two websites that agree, and returns the links. An answer is kept a week.
When it finds nothing, or sleeps, the app says so; it never fills in a number of its own.
"""

from __future__ import annotations

import logging
import os
from decimal import Decimal

import httpx

from .deal import exponent
from .places import AGENT

log = logging.getLogger("teamprice.market")
UNIT_WORDS = {"litre": "litre", "kg": "kg", "g": "g", "ml": "ml", "bag": "bags", "sq_ft": "sq ft", "dozen": "dozen", "metre": "metre"}


class Market:
    def __init__(self, db, base: str | None = None, http: httpx.Client | None = None):
        self.db = db
        self.base = (base if base is not None else os.environ.get("PRICEFAIR_API", "")).rstrip("/")
        self.http = http or httpx.Client(timeout=75, headers=AGENT)  # a sleeping free server needs up to a minute

    @property
    def on(self) -> bool:
        return bool(self.base)

    def look(self, team: dict, usual, now: int) -> dict:
        if not self.on:
            return {"found": None}
        title, details = team["title"], team["details"] or ""
        # "Rice" with "Basmati" is "Rice Basmati"; "AC service" with "AC service, foam wash" says it once.
        name = details if title.casefold() in details.casefold() else f"{title} {details}".strip()
        words = name + (f" {team['size']} {UNIT_WORDS[team['unit']]}" if team["unit"] in UNIT_WORDS else "")
        key = f"online|{team['cc']}|{words.casefold()}"
        kept = self.db.recall(key, now)
        if kept is not None:
            return kept
        # Their amounts always have two decimals; ours have as many as the currency has.
        scale = Decimal(100) / 10 ** exponent(team["currency"])
        near = int((usual.low + usual.high) // 2 * scale) if usual else 0
        line = {"description": words[:300], "qty": 1, **({"unit_price_minor": near, "line_total_minor": near} if near else {})}
        try:
            r = self.http.post(self.base + "/v1/research", json={"region_id": f"geo:country:{team['cc']}", "currency": team["currency"], "lines": [line], "language": "en"})
            r.raise_for_status()
            answer = self._read(r.json(), scale)
            found = answer["found"]
            # Far away from everything known about this thing: the pages were about something else.
            if found and usual and (found["high"] < usual.low / 3 or found["low"] > usual.high * 3):
                answer = {"found": None}
        except (httpx.HTTPError, ValueError, KeyError, TypeError) as e:
            log.warning("online prices: %s", type(e).__name__)
            return {"found": None, "asleep": True}
        self.db.keep(key, answer, now + 7 * 86400)
        return answer

    @staticmethod
    def _read(data: dict, scale: Decimal) -> dict:
        lines = data.get("lines") or []
        basis = (lines[0].get("basis") or {}) if lines else {}
        fair = lines[0].get("fair") if lines else None
        if basis.get("kind") not in ("live", "real") or not fair:  # an estimate of theirs is no news here
            return {"found": None}
        sources = [{"name": str(s.get("source"))[:80], "url": s["url"]} for s in basis.get("sources") or [] if str(s.get("url", "")).startswith("https://")]
        if not sources:
            return {"found": None}
        return {"found": {"low": int(fair["low"] / scale), "high": int(fair["high"] / scale), "kind": basis["kind"], "sources": sources[:5]}}

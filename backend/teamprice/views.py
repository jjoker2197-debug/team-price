"""What the screens show. Only reads. Every total here comes from deal.py, so a screen can never show a sum of its own."""

from __future__ import annotations

import json

from . import deal
from .db import Tx
from .places import box, distance_km
from .service import Refused, Service, _hash, _offer


def _each(total: int, qty: int) -> int:
    """What one costs when everything is shared. Rounded up, so that nobody ever pays more than what is shown."""
    return -(-total // qty)


def _one(o: deal.Offer, qty: int, people: int) -> int:
    """What one costs for this team. When the shop has no room for all of them, the most that one of those who get it pays."""
    return _each(deal.total(o, qty, people), qty) if deal.room(o, qty) == qty else deal.at_most(o, 1, qty)


class Views:
    def __init__(self, service: Service):
        self.s, self.db, self.needs = service, service.db, service.needs

    # ---------------------------------------------------------------- lists of teams
    @staticmethod
    def _load(t: Tx, ids) -> tuple[dict, dict]:
        """Sizes and offers of many teams with two questions, instead of two for every team."""
        ids = list(ids)
        if not ids:
            return {}, {}
        marks, offers = ", ".join("?" * len(ids)), {}
        for r in t.all("SELECT * FROM offers WHERE state = 'open' AND shop_id IN (SELECT id FROM shops WHERE status = 'ok') "
                       f"AND team_id IN ({marks}) ORDER BY created_at, id", *ids):
            offers.setdefault(r["team_id"], []).append(r)
        return {r["team_id"]: (int(r["q"]), int(r["n"])) for r in t.all("SELECT team_id, SUM(qty) AS q, COUNT(*) AS n FROM members WHERE state = 'in' AND answer <> 'no' "
                                                                       f"AND team_id IN ({marks}) GROUP BY team_id", *ids)}, offers

    def _brief(self, t: Tx, team: dict, ready: tuple[dict, dict], here: dict | None = None) -> dict:
        tid = team["id"]
        if team["state"] in ("booked", "done") and team["winner"]:  # the deal is made: those who are booked, with the shop that won
            # The price was fixed for everybody who said yes, also when one of them cancels later.
            r = t.one("SELECT COALESCE(SUM(qty), 0) AS q, COUNT(*) AS n, COALESCE(SUM(CASE WHEN state = 'booked' THEN 1 ELSE 0 END), 0) AS b "
                      "FROM members WHERE team_id = ? AND state IN ('booked', 'gave_up')", tid)
            qty, people, booked = int(r["q"]), int(r["n"]), int(r["b"])
            offers = [_offer(o) for o in t.all("SELECT * FROM offers WHERE id = ?", team["winner"])]
        else:
            qty, people = ready[0].get(tid, (0, 0))
            booked = people
            offers = [_offer(o) for o in ready[1].get(tid, [])]
        best = deal.rank(offers, qty, people)[0] if offers and people else None
        thing = self.needs.thing(team["item_code"])
        out = {k: team[k] for k in ("id", "title", "details", "theme", "kind", "unit", "size", "currency", "place", "goal", "state", "ends_at", "decide_until", "private", "version")}
        out |= {"code": team["item_code"], "names": thing.names if thing else {}, "qty": qty, "people": booked, "offers": len(offers),
                "one": _one(best, qty, people) if best else None,  # what one costs now, every fee shared in
                "alone": min((deal.alone(o, 1) for o in offers), default=None)}
        if here:
            out["km"] = round(distance_km(here["lat"], here["lon"], team["lat"], team["lon"]), 1)
        return out

    def near(self, pid: str | None, lat: float, lon: float, cc: str, km: int, code: str | None = None, theme: str | None = None) -> list[dict]:
        """Open teams this place can join, the nearly full and near ones first."""
        self.s.tick()
        south, north, west, east = box(lat, lon, max(km, 100))
        here = {"lat": lat, "lon": lon}
        with self.db.tx() as t:
            hidden = {r["blocked"] for r in t.all("SELECT blocked FROM blocks WHERE person_id = ?", pid)} if pid else set()
            mine = {r["team_id"] for r in t.all("SELECT team_id FROM members WHERE person_id = ? AND state = 'in'", pid)} if pid else set()
            rows = t.all("SELECT * FROM teams WHERE state = 'open' AND private = 0 AND cc = ? AND ends_at > ? AND "
                         "(reach_km = 0 OR (lat BETWEEN ? AND ? AND lon BETWEEN ? AND ?)) ORDER BY ends_at LIMIT 400",
                         cc, self.s.now(), south, north, west, east)
            rows = [r for r in rows if r["owner"] not in hidden and (not code or r["item_code"] == code) and (not theme or r["theme"] == theme)
                    and (not r["reach_km"] or distance_km(lat, lon, r["lat"], r["lon"]) <= max(r["reach_km"], km))]
            ready = self._load(t, [r["id"] for r in rows])
            out = [{**self._brief(t, r, ready, here), "mine": r["id"] in mine} for r in rows]
        out.sort(key=lambda b: (b["mine"], -min(1.0, b["qty"] / b["goal"]) + b["km"] / 20))
        return out[:60]

    def mine(self, pid: str) -> dict:
        self.s.tick()
        with self.db.tx() as t:
            rows = t.all("SELECT m.team_id, m.state AS m_state, m.answer, m.pay_minor, m.normal_minor, m.served_at, m.stars, m.code FROM members m JOIN teams x ON x.id = m.team_id "
                         "WHERE m.person_id = ? AND m.state <> 'left' AND x.state <> 'hidden' ORDER BY m.joined_at DESC LIMIT 100", pid)
            now, past, teams = [], [], self.s._fresh(t, [r["team_id"] for r in rows])
            ready = self._load(t, teams)
            for r in rows:
                team = teams[r["team_id"]]
                r2 = t.one("SELECT state AS m_state, answer, pay_minor, normal_minor, served_at, stars, missed_at FROM members WHERE team_id = ? AND person_id = ?", team["id"], pid)
                b = {**self._brief(t, team, ready), "me": r2, "started": team["owner"] == pid}
                (now if team["state"] in ("open", "deciding") or (team["state"] == "booked" and r2["m_state"] == "booked" and not r2["served_at"]) else past).append(b)
            watches = t.all("SELECT id, item_code AS code, title, theme, reach_km FROM watches WHERE person_id = ? ORDER BY at DESC", pid)
            repeats = t.all("SELECT r.team_id, r.every_days, r.next_at, x.title FROM repeats r JOIN teams x ON x.id = r.team_id WHERE r.person_id = ?", pid)
        return {"now": now, "past": past, "watches": watches, "repeats": repeats}

    def saved(self, pid: str) -> dict:
        """Money saved, only from orders that were really handed over, against a price that was really asked."""
        with self.db.tx() as t:
            rows = t.all("SELECT m.team_id, m.qty, m.pay_minor, m.normal_minor, m.alone_minor, m.served_at, x.title, x.item_code, x.theme, x.currency, x.kind, s.name AS shop "
                         "FROM members m JOIN teams x ON x.id = m.team_id JOIN offers o ON o.id = x.winner JOIN shops s ON s.id = o.shop_id "
                         "WHERE m.person_id = ? AND m.state = 'booked' AND m.served_at IS NOT NULL ORDER BY m.served_at DESC", pid)
        sums: dict[str, dict] = {}
        for r in rows:
            r["saved"] = max(0, r["normal_minor"] - r["pay_minor"]) if r["normal_minor"] is not None else 0
            r["against"] = "you" if r["alone_minor"] else "shops"
            r["names"] = (self.needs.thing(r["item_code"]) or _NONE).names
            s = sums.setdefault(r["currency"], {"saved": 0, "paid": 0, "deals": 0})
            s["saved"] += r["saved"]; s["paid"] += r["pay_minor"]; s["deals"] += 1
        return {"deals": rows, "sums": sums}

    def numbers(self, cc: str | None) -> dict:
        """Real counts only, for the first screen. The app shows nothing while they are zero."""
        with self.db.tx() as t:
            where, args = ("AND x.cc = ?", [cc]) if cc else ("", [])
            r = t.one("SELECT COUNT(*) AS deals, COUNT(DISTINCT m.team_id) AS teams FROM members m JOIN teams x ON x.id = m.team_id "
                      f"WHERE m.state = 'booked' AND m.served_at IS NOT NULL {where}", *args)
            sums = t.all("SELECT x.currency, SUM(m.normal_minor - m.pay_minor) AS saved FROM members m JOIN teams x ON x.id = m.team_id "
                         f"WHERE m.state = 'booked' AND m.served_at IS NOT NULL AND m.normal_minor > m.pay_minor {where} GROUP BY x.currency", *args)
            opened = t.one(f"SELECT COUNT(*) AS n FROM teams x WHERE x.state = 'open' AND x.private = 0 {where}", *args)["n"]
        return {"open": int(opened), "orders": int(r["deals"]), "teams": int(r["teams"]), "saved": {s["currency"]: int(s["saved"]) for s in sums}}

    # ---------------------------------------------------------------- one team
    def team(self, pid: str | None, tid: str, seen: int | None = None) -> dict:
        s = self.s
        with self.db.tx() as t:
            team = s._look(t, tid)
            if seen is not None and seen == team["version"]:
                return {"same": True, "now": s.now()}
            me = t.one("SELECT * FROM members WHERE team_id = ? AND person_id = ?", tid, pid) if pid else None
            in_it = bool(me) and me["state"] in ("in", "booked", "out", "gave_up")
            shop = t.one("SELECT * FROM shops WHERE owner = ? AND status <> 'closed'", pid) if pid else None
            rows = t.all("SELECT o.* FROM offers o JOIN shops s ON s.id = o.shop_id WHERE o.team_id = ? AND (o.state IN ('won','lost') OR o.id = ? OR (o.state = 'open' AND s.status = 'ok')) "
                         "ORDER BY o.created_at, o.id", tid, team["winner"] or "")
            own = t.one("SELECT * FROM offers WHERE team_id = ? AND shop_id = ?", tid, shop["id"]) if shop else None
            sells = bool(own) and own["state"] != "withdrawn"
            parts = s._parts(t, tid, pid) if team["state"] in ("open", "deciding") else []
            if team["state"] in ("booked", "done"):
                parts = [deal.Part(m["person_id"], m["qty"]) for m in t.all("SELECT person_id, qty FROM members WHERE team_id = ? AND state IN ('booked','gave_up') "
                                                                            "ORDER BY answered_at, person_id", tid)]
            qty, people = sum(p.qty for p in parts), len(parts)
            my_qty = me["qty"] if in_it else 1
            thing = self.needs.thing(team["item_code"])
            usual = self.needs.usual(team["item_code"], team["unit"], team["size"], team["cc"], team["currency"])
            out = {k: team[k] for k in ("id", "title", "details", "theme", "kind", "unit", "size", "currency", "cc", "place", "reach_km", "goal", "state", "why",
                                        "created_at", "ends_at", "decide_until", "booked_at", "version")}
            out |= {"now": s.now(), "code": team["item_code"], "names": thing.names if thing else {}, "sizes": thing.sizes if thing else [], "private": bool(team["private"]),
                    "qty": qty, "people": people, "started_by_me": team["owner"] == pid, "in_it": in_it, "sees_names": in_it,
                    "usual": vars(usual) if usual else None}
            out["offers"], out["best"] = self._offers(t, team, rows, parts, pid, in_it, my_qty, sells), None
            open_rows = [o for o in out["offers"] if o["state"] in ("open", "won")]
            if team["winner"]:
                out["best"] = team["winner"]
            elif open_rows and people:
                out["best"] = open_rows[0]["id"]
            out["next"] = self._next(rows, out["best"], qty) if team["state"] == "open" else None
            if in_it:
                out["me"] = self._me(team, me, rows, parts)
                out["members"] = self._members(t, team, pid)
                out |= {"lat": team["lat"], "lon": team["lon"]}  # rounded to about one kilometre; the members' phones look for shops around it
            if in_it or sells:
                blocked = {r["blocked"] for r in t.all("SELECT blocked FROM blocks WHERE person_id = ?", pid)}
                out["messages"] = [{"id": m["id"], "who": m["as_shop"] or m["name"] or "", "shop": bool(m["as_shop"]), "me": m["person_id"] == pid,
                                    "member": _hash(tid + m["person_id"])[:10], "body": m["body"], "at": m["at"]}
                                   for m in t.all("SELECT m.*, p.name FROM messages m JOIN people p ON p.id = m.person_id WHERE m.team_id = ? AND m.hidden = 0 "
                                                  "ORDER BY m.id DESC LIMIT 80", tid) if m["person_id"] not in blocked][::-1]
                out["asked"] = t.all("SELECT a.shop_key, a.name, a.how, a.at, p.name AS who FROM asked a JOIN people p ON p.id = a.person_id WHERE a.team_id = ? ORDER BY a.at DESC LIMIT 80", tid)
                out["repeat"] = (t.one("SELECT every_days FROM repeats WHERE person_id = ? AND team_id = ?", pid, tid) or {}).get("every_days", 0)
            out["moves"] = [{"at": m["at"], "what": m["what"], "qty": m["qty"], "people": m["people"], "unit": m["unit_minor"], "total": m["total_minor"]}
                            for m in t.all("SELECT * FROM moves WHERE team_id = ? ORDER BY at, id", tid)][-60:]
            if shop:
                out["shop"] = self._shop_side(t, team, shop, own, rows, qty, people, pid, in_it)
            return out

    def _offers(self, t: Tx, team: dict, rows: list[dict], parts: list, pid, in_it: bool, my_qty: int, sells: bool) -> list[dict]:
        qty, people = sum(p.qty for p in parts), len(parts)
        votes = {r["vote"]: r["n"] for r in t.all("SELECT vote, COUNT(*) AS n FROM members WHERE team_id = ? AND state = 'in' AND vote IS NOT NULL GROUP BY vote", team["id"])}
        order = [o.id for o in deal.rank([_offer(r) for r in rows], qty, people)]
        out = []
        for r in sorted(rows, key=lambda r: (r["state"] != "won", order.index(r["id"]))):
            o = _offer(r)
            shop = t.one("SELECT * FROM shops WHERE id = ?", r["shop_id"])
            # Not in the team yet: show the price with this person added, which is what they would get.
            # A shop that offers here cannot join, and after the end nobody can: they see the team as it is, and what one costs in it.
            as_is = in_it or (bool(parts) and (sells or team["state"] != "open"))
            with_me = parts if as_is else [*parts, deal.Part(pid or "?", my_qty)]
            q = deal.quote(o, with_me)
            mine = q.each.get(pid or "?")
            if mine is not None and deal.room(o, q.qty) < q.qty:  # not everybody can buy there: what those pay who can
                mine = deal.at_most(o, my_qty, q.qty)
            out.append({"id": r["id"], "shop": self.s._shop_view(t, shop), "state": r["state"], "tiers": [[n, p - o.cut] for n, p in o.tiers], "fees": [list(f) for f in o.fees],
                        "includes": r["includes"], "slots": json.loads(r["slots"]), "pay_when": r["pay_when"], "min_qty": o.min_qty, "max_qty": o.max_qty,
                        "unit": q.unit, "mine": mine if in_it or not as_is else _one(o, q.qty, q.people), "total": q.total, "alone": deal.alone(_first(r, o), my_qty), "fits": deal.fits(o, q.qty),
                        "votes": votes.get(r["id"], 0), "lowered": r["cut"], "at": r["created_at"], "auto": bool(r["auto"])})
        return out

    @staticmethod
    def _next(rows: list[dict], best: str | None, qty: int) -> dict | None:
        """How many more it takes until the best offer gets cheaper."""
        row = next((r for r in rows if r["id"] == best), None)
        if not row:
            return None
        o = _offer(row)
        now = deal.unit_price(o, qty)
        step = next(((n, deal.unit_price(o, n)) for n, _ in o.tiers if n > qty and deal.unit_price(o, n) < now), None)
        return {"more": step[0] - qty, "unit": step[1]} if step else None

    def _me(self, team: dict, me: dict, rows: list[dict], parts: list) -> dict:
        out = {k: me[k] for k in ("qty", "alone_minor", "want_minor", "state", "vote", "slot", "answer", "most_minor", "contact", "pay_minor", "normal_minor",
                                  "served_at", "missed_at", "stars", "as_agreed", "words")}
        out["code"] = me["code"] if me["state"] == "booked" else None
        if team["state"] == "deciding":
            out["choices"] = self._choices(_offer(next(r for r in rows if r["id"] == team["winner"])), me["person_id"], parts)
        return out

    @staticmethod
    def _choices(o: deal.Offer, who: str, parts: list) -> list[dict]:
        """What this member may have to pay if fewer people say yes: one line per price step, cheapest first.

        The amount is the most they could pay while at least `qty` are ordered: fees for the whole team are shared by that few.
        """
        mine = next(p.qty for p in parts if p.who == who)
        least = max(o.min_qty, mine)
        most = max(least, deal.room(o, sum(p.qty for p in parts)))
        out = []
        for q in sorted({least, most, *(n for n, _ in o.tiers if least < n < most)}, reverse=True):
            pay = deal.at_most(o, mine, q)
            if not out or pay > out[-1]["pay"]:
                out.append({"qty": q, "pay": pay})
            else:
                out[-1]["qty"] = q
        return out

    def _members(self, t: Tx, team: dict, pid: str) -> list[dict]:
        rows = t.all("SELECT m.person_id, m.qty, m.state, m.answer, m.served_at, p.name, p.came, p.missed FROM members m JOIN people p ON p.id = m.person_id "
                     "WHERE m.team_id = ? AND m.state IN ('in','booked') ORDER BY m.joined_at, m.person_id LIMIT 200", team["id"])
        return [{"id": _hash(team["id"] + r["person_id"])[:10], "name": r["name"], "qty": r["qty"], "me": r["person_id"] == pid, "starter": r["person_id"] == team["owner"],
                 "answered": bool(r["answer"]), "yes": r["answer"] == "yes"} for r in rows]

    # ---------------------------------------------------------------- the shop's side
    def _shop_side(self, t: Tx, team: dict, shop: dict, own: dict | None, rows: list[dict], qty: int, people: int, pid: str, in_it: bool) -> dict:
        why = None
        if shop["status"] == "held":
            why = "shop_held"
        elif in_it:
            why = "own_team"
        elif shop["currency"] != team["currency"]:
            why = "other_currency"
        elif own and own["state"] == "withdrawn":
            why = "withdrawn_before"
        elif team["state"] != "open":
            why = "too_late"
        out: dict = {"can_offer": why is None, "why": why}
        still = [_offer(r) for r in rows if r["state"] in ("open", "won")]
        if still and people:
            best = deal.rank(still, qty, people)[0]
            out["to_beat"] = {"total": deal.total(best, qty, people), "one": _one(best, qty, people), "mine": bool(own) and best.id == own["id"]}
        if own and own["state"] != "withdrawn":
            o = _offer(own)
            ranked = [x.id for x in deal.rank(still, qty, people)]
            out["offer"] = {"id": own["id"], "tiers": [[n, p - o.cut] for n, p in o.tiers], "fees": [list(f) for f in o.fees], "includes": own["includes"], "slots": json.loads(own["slots"]),
                            "pay_when": own["pay_when"], "min_qty": o.min_qty, "max_qty": o.max_qty, "max_cut": o.max_cut - o.cut, "state": own["state"], "auto": bool(own["auto"]),
                            "rank": ranked.index(own["id"]) + 1 if own["id"] in ranked else None, "of": len(ranked), "unit": deal.unit_price(o, max(qty, 1)), "total": deal.total(o, qty, people)}
            if own["state"] == "won":
                out["customers"] = [{"id": _hash(team["id"] + m["person_id"])[:10], "name": m["name"], "qty": m["qty"], "pay": m["pay_minor"], "slot": m["slot"] or "", "contact": m["contact"],
                                     "state": m["state"], "served": bool(m["served_at"]), "missed": bool(m["missed_at"]), "came": m["came"], "missed_before": m["missed"]}
                                    for m in t.all("SELECT m.*, p.name, p.came, p.missed FROM members m JOIN people p ON p.id = m.person_id WHERE m.team_id = ? "
                                                   "AND m.state IN ('booked','gave_up') ORDER BY m.slot, m.answered_at", team["id"])]
        return out

    def shop_teams(self, pid: str) -> dict:
        """Teams this shop can offer to, and the ones it already did."""
        self.s.tick()
        with self.db.tx() as t:
            shop = self.s._my_shop(t, pid, held=True)
            here = {"lat": shop["lat"], "lon": shop["lon"]}
            mine = {o["team_id"]: o for o in t.all("SELECT * FROM offers WHERE shop_id = ? ORDER BY created_at DESC LIMIT 200", shop["id"])}
            south, north, west, east = box(shop["lat"], shop["lon"], shop["reach_km"] + 100 if shop["reach_km"] else 20000)
            fresh, bought = [], {r["team_id"] for r in t.all("SELECT team_id FROM members WHERE person_id = ? AND state = 'in'", pid)}
            for r in t.all("SELECT * FROM teams WHERE state = 'open' AND private = 0 AND cc = ? AND ends_at > ? AND (reach_km = 0 OR (lat BETWEEN ? AND ? AND lon BETWEEN ? AND ?)) "
                           "ORDER BY created_at DESC LIMIT 400", shop["cc"], self.s.now(), south, north, west, east) if shop["status"] == "ok" else []:
                if r["id"] not in mine and r["owner"] != pid and r["id"] not in bought and self.s._shop_fits(shop, r):
                    fresh.append(r)
            offered, teams = [], self.s._fresh(t, mine)
            ready = self._load(t, [*teams, *(r["id"] for r in fresh)])
            for tid, o in mine.items():
                team = teams[tid]
                if team["state"] == "hidden":
                    continue
                state = t.one("SELECT state FROM offers WHERE id = ?", o["id"])["state"]
                left = t.one("SELECT COUNT(*) AS n FROM members WHERE team_id = ? AND state = 'booked' AND served_at IS NULL AND missed_at IS NULL", tid)["n"] if state == "won" else 0
                offered.append({**self._brief(t, team, ready, here), "offer_state": state, "to_serve": left})
            usual = []
            for r in t.all("SELECT * FROM standing WHERE shop_id = ? ORDER BY at DESC", shop["id"]):
                thing = self.needs.thing(r["item_code"])
                o = json.loads(r["offer"])
                usual.append({"id": r["id"], "code": r["item_code"], "title": r["title"], "names": thing.names if thing else {}, "theme": thing.theme if thing else "home",
                              **{k: (json.loads(v) if k in ("tiers", "fees", "slots") else v) for k, v in o.items()}})
            sums = t.one("SELECT COUNT(*) AS orders, COALESCE(SUM(m.pay_minor), 0) AS money FROM members m JOIN teams x ON x.id = m.team_id JOIN offers o ON o.id = x.winner "
                         "WHERE o.shop_id = ? AND m.state = 'booked' AND m.served_at IS NOT NULL", shop["id"])
            return {"shop": self.s._shop_view(t, shop, True), "fresh": [self._brief(t, r, ready, here) for r in fresh[:60]], "offered": offered, "usual": usual, "orders": int(sums["orders"]), "money": int(sums["money"])}

    def shop(self, sid: str) -> dict:
        with self.db.tx() as t:
            shop = t.one("SELECT * FROM shops WHERE id = ? AND status = 'ok'", sid)
            if not shop:
                raise Refused("gone", 404)
            words = t.all("SELECT m.stars, m.as_agreed, m.words, m.reviewed_at, p.name, x.title FROM members m JOIN offers o ON o.team_id = m.team_id AND o.state = 'won' "
                          "JOIN people p ON p.id = m.person_id JOIN teams x ON x.id = m.team_id WHERE o.shop_id = ? AND m.stars IS NOT NULL ORDER BY m.reviewed_at DESC LIMIT 40", sid)
            return {**self.s._shop_view(t, shop), "kinds": json.loads(shop["kinds"]), "words": words}

    def contact(self, pid: str, tid: str) -> dict:
        """The shop's phone number, only for its booked customers."""
        with self.db.tx() as t:
            row = t.one("SELECT s.name, s.phone, s.place FROM members m JOIN teams x ON x.id = m.team_id JOIN offers o ON o.id = x.winner JOIN shops s ON s.id = o.shop_id "
                        "WHERE m.team_id = ? AND m.person_id = ? AND m.state = 'booked'", tid, pid)
            if not row:
                raise Refused("not_your_deal", 403)
            return row

    def news(self, pid: str) -> list[dict]:
        self.s.tick()
        with self.db.tx() as t:
            rows = t.all("SELECT n.id, n.team_id, n.kind, n.data, n.at, n.read, x.title, x.item_code, x.currency, x.theme FROM news n LEFT JOIN teams x ON x.id = n.team_id "
                         "WHERE n.person_id = ? ORDER BY n.id DESC LIMIT 80", pid)
            for r in rows:
                r["exp"] = deal.exponent(r["currency"] or "")
                r["data"], r["names"] = json.loads(r["data"]), (self.needs.thing(r.pop("item_code")) or _NONE).names
            return rows

    def read_news(self, pid: str, tid: str | None = None) -> None:
        with self.db.tx() as t:
            t.run("UPDATE news SET read = 1 WHERE person_id = ?" + (" AND team_id = ?" if tid else ""), *([pid, tid] if tid else [pid]))


class _NONE:
    names: dict = {}


def _first(row: dict, o: deal.Offer) -> deal.Offer:
    """The offer as first written, for the price of one person alone."""
    return deal.Offer(o.id, ((1, row["first_minor"]),), o.fees)

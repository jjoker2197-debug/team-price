"""What people and shops can do. One method per action; every method is one transaction.

A team goes through these states, and only forward:
    open      people join, shops offer, prices fall            -> deciding | failed | cancelled
    deciding  the winning offer is fixed, each member answers  -> booked | failed
    booked    contacts are exchanged, the shop delivers        -> done
Moments that depend on the clock (`_advance`) are worked out when somebody looks, so a sleeping server misses nothing.
"""

from __future__ import annotations

import hashlib
import json
import logging
import re
import secrets
import time
from decimal import Decimal

from . import deal
from .db import DB, Tx
from .needs import Needs
from .places import box, clean, clean_lines, distance_km

log = logging.getLogger("teamprice")

HOUR, DAY = 3600, 86400
DECIDE = 24 * HOUR           # time to answer once the best offer is fixed
LATE, LONGER, MOST_LONGER = 5 * 60, 5 * 60, 12  # an offer in the last 5 minutes adds 5 minutes, at most 12 times
GRACE = 10 * 60              # a shop may correct a typing mistake upward this long, while it is still alone with it; until then nobody else goes lower because of it
KEEP_CONTACT = 30 * DAY      # phone and address given to a shop are erased this long after the booking
LETTERS = "23456789abcdefghjkmnpqrstuvwxyz"
MOST_OPEN, MOST_MEMBERS, HIDE_AFTER, MOST_ASKED = 12, 500, 3, 60
UNITS = {"piece", "job", "kg", "g", "litre", "ml", "metre", "sq_ft", "bag", "dozen", "pack", "set", "pair", "person", "month", "year", "day", "hour",
         "acre", "plate", "glass", "visit", "bottle", "trip", "km", "night", "gram", "cubic_ft", "strip", "kwh"}
THEMES = {"food", "grocery", "bike", "car", "fuel", "travel", "hotel", "health", "electronics", "appliance", "home", "build", "utility", "fashion",
          "beauty", "jewellery", "furniture", "education", "event", "fun", "pets", "farm", "courier", "office", "rent"}


class Refused(Exception):
    """The action is not possible. `code` is what the app shows in the person's language."""

    def __init__(self, code: str, status: int = 409, **more):
        super().__init__(code)
        self.code, self.status, self.more = code, status, more


def _hash(text: str) -> str:
    return hashlib.sha256(text.encode()).hexdigest()


def _size(text: str) -> str:
    """"2.50" and "2.5" are the same size, and must find each other."""
    if not re.fullmatch(r"\d{1,6}(\.\d{1,3})?", text) or float(text) <= 0:
        raise Refused("size", 422)
    return format(Decimal(text).normalize(), "f")


def _id() -> str:
    return secrets.token_urlsafe(9)


def _later() -> str:
    """An id that sorts in the order things happened, also within one second."""
    return f"{time.time_ns():016x}{secrets.token_hex(3)}"


def _code(n: int) -> str:
    return "".join(secrets.choice(LETTERS) for _ in range(n))


def _offer(row: dict) -> deal.Offer:
    return deal.Offer(row["id"], tuple((q, p) for q, p in json.loads(row["tiers"])), tuple((a, b, c) for a, b, c in json.loads(row["fees"])),
                      row["min_qty"], row["max_qty"], row["max_cut"], row["cut"], row["created_at"])


class Service:
    def __init__(self, db: DB, needs: Needs, clock=time.time, push=None):
        self.db, self.needs, self._clock, self.push = db, needs, clock, push
        self._ticked, self._seen, self._next = 0, -1, 0

    def now(self) -> int:
        return int(self._clock())

    # ================================================================ people
    def register(self, name: str, lang: str, place: dict | None) -> dict:
        token, recovery = "tp_" + secrets.token_urlsafe(32), "-".join(_code(4) for _ in range(5))
        now, pid = self.now(), _id()
        with self.db.tx() as t:
            t.add("people", id=pid, token_hash=_hash(token), recovery_hash=_hash(recovery), name=self._name(name), lang=lang,
                  place=json.dumps(place) if place else None, created_at=now, seen_at=now)
        return {"token": token, "recovery": recovery, "id": pid}

    def recover(self, recovery: str) -> dict:
        """The same person on a new phone. The old phone is signed out."""
        clean_code = re.sub(r"[^a-z0-9]", "", recovery.lower())
        typed = "-".join(clean_code[i:i + 4] for i in range(0, 20, 4))
        token = "tp_" + secrets.token_urlsafe(32)
        with self.db.tx() as t:
            row = t.one("SELECT id, status FROM people WHERE recovery_hash = ?", _hash(typed))
            if len(clean_code) != 20 or not row or row["status"] != "ok":
                raise Refused("wrong_recovery", 404)
            t.put("people", {"id": row["id"]}, token_hash=_hash(token), seen_at=self.now())
            t.run("DELETE FROM push WHERE person_id = ?", row["id"])
        return {"token": token, "id": row["id"]}

    def person(self, token: str) -> dict | None:
        with self.db.tx() as t:
            row = t.one("SELECT * FROM people WHERE token_hash = ?", _hash(token))
            if row and self.now() - row["seen_at"] > HOUR:
                t.put("people", {"id": row["id"]}, seen_at=self.now())
        return row

    def me(self, pid: str) -> dict:
        with self.db.tx() as t:
            p = t.one("SELECT * FROM people WHERE id = ?", pid)
            shop = t.one("SELECT * FROM shops WHERE owner = ? AND status <> 'closed'", pid)
            unread = t.one("SELECT COUNT(*) AS n FROM news WHERE person_id = ? AND read = 0", pid)["n"]
            return {"id": pid, "name": p["name"], "lang": p["lang"], "place": json.loads(p["place"]) if p["place"] else None, "came": p["came"],
                    "missed": p["missed"], "unread": unread, "shop": self._shop_view(t, shop, True) if shop else None}

    def change_me(self, pid: str, name: str | None, lang: str | None, place: dict | None) -> dict:
        new = {}
        if name is not None:
            new["name"] = self._name(name)
        if lang:
            new["lang"] = lang
        if place:
            new["place"] = json.dumps(place)
        if new:
            with self.db.tx() as t:
                t.put("people", {"id": pid}, **new)
        return self.me(pid)

    def delete_me(self, pid: str) -> None:
        """Erase the person. Numbers of finished deals stay, without anything that points to them."""
        with self.db.tx() as t:
            shop = t.one("SELECT * FROM shops WHERE owner = ?", pid)
            self._hold(t, [r["team_id"] for r in t.all("SELECT team_id FROM members WHERE person_id = ? AND state IN ('in','booked')", pid)] + (self._shop_teams(t, shop) if shop else []))
            for row in t.all("SELECT team_id FROM members WHERE person_id = ? AND state = 'in'", pid):
                team = self._advance(t, t.lock("teams", row["team_id"]))
                if team["state"] in ("open", "deciding"):
                    self._leave(t, team, pid)
            for row in t.all("SELECT team_id FROM members WHERE person_id = ? AND state = 'booked' AND served_at IS NULL AND missed_at IS NULL", pid):
                team = self._advance(t, t.lock("teams", row["team_id"]))
                if team["state"] == "booked":
                    self._cancel_booking(t, team, pid)
            t.run("UPDATE members SET state = 'left' WHERE person_id = ? AND state = 'in'", pid)  # in teams that are hidden now
            if shop:
                self._close_shop(t, shop)
            for table in ("news", "watches", "push", "repeats", "messages", "asked"):
                t.run(f"DELETE FROM {table} WHERE person_id = ?", pid)
            t.run("DELETE FROM blocks WHERE person_id = ? OR blocked = ?", pid, pid)
            t.run("UPDATE members SET contact = '', words = NULL WHERE person_id = ?", pid)
            t.put("people", {"id": pid}, name="", place=None, token_hash="gone-" + _id(), recovery_hash=None, status="gone")

    def _name(self, name: str) -> str:
        name = clean(name, 30)
        if not name or not self.needs.sayable(name):
            raise Refused("name", 422)
        return name

    # ================================================================ teams
    def _title(self, code, title, details, theme, kind, unit, size) -> dict:
        """The checked description of what is wanted. A thing on the list keeps the list's own name."""
        thing = self.needs.thing(code)
        details = clean(details, 200)
        if thing:
            title, theme, kind = thing.title, thing.theme, thing.kind
        title = clean(title, 60)
        if len(title) < 2 or theme not in THEMES or kind not in ("goods", "service", "monthly") or unit not in UNITS:
            raise Refused("need", 422)
        if not self.needs.allowed("" if thing else title, details):
            raise Refused("not_here", 422)
        size = _size(size)
        return {"item_code": thing.code if thing else None, "title": title, "details": details, "theme": theme, "kind": kind, "unit": unit,
                "size": (size.rstrip("0").rstrip(".") if "." in size else size)}

    def start_team(self, pid: str, *, code=None, title="", details="", theme="home", kind="goods", unit="piece", size="1", qty=1, alone_minor=None,
                   want_minor=None, goal=20, reach_km=5, hours=72, private=False, place: dict, copied_from=None) -> str:
        what, now = self._title(code, title, details, theme, kind, unit, size), self.now()
        with self.db.tx() as t:
            if t.one("SELECT COUNT(*) AS n FROM teams WHERE owner = ? AND state IN ('open','deciding')", pid)["n"] >= MOST_OPEN:
                raise Refused("too_many_teams")
            tid = _code(7)
            t.add("teams", id=tid, owner=pid, **what, currency=place["currency"], cc=place["cc"], place=place["name"], lat=place["lat"], lon=place["lon"],
                  reach_km=reach_km, goal=goal, private=int(private), created_at=now, ends_at=now + hours * HOUR, copied_from=copied_from)
            t.add("members", team_id=tid, person_id=pid, qty=qty, alone_minor=alone_minor, want_minor=want_minor, joined_at=now)
            if not private:
                self._tell_watchers(t, tid)
                self._usual_offers(t, tid)
        return tid

    def _tell_watchers(self, t: Tx, tid: str) -> None:
        team = t.one("SELECT * FROM teams WHERE id = ?", tid)
        told = {team["owner"]}
        for w in t.all("SELECT * FROM watches WHERE cc = ? AND (item_code = ? OR (item_code IS NULL AND theme = ?))", team["cc"], team["item_code"], team["theme"]):
            if w["person_id"] not in told and (w["reach_km"] == 0 or distance_km(w["lat"], w["lon"], team["lat"], team["lon"]) <= max(w["reach_km"], team["reach_km"])):
                told.add(w["person_id"])
                self._tell(t, w["person_id"], tid, "watch")
        for s in t.all("SELECT * FROM shops WHERE cc = ? AND status = 'ok'", team["cc"]):
            if s["owner"] not in told and self._shop_fits(s, team):
                told.add(s["owner"])
                self._tell(t, s["owner"], tid, "shop_new_team")

    def join(self, pid: str, tid: str, qty: int, alone_minor=None, want_minor=None) -> None:
        with self.db.tx() as t:
            team = self._open(t, tid)
            me = t.one("SELECT * FROM members WHERE team_id = ? AND person_id = ?", tid, pid)
            count = t.one("SELECT COUNT(*) AS n FROM members WHERE team_id = ? AND state = 'in'", tid)["n"]
            if self._rival(t, tid, pid):
                raise Refused("own_shop")
            if t.one("SELECT 1 AS x FROM blocks WHERE person_id = ? AND blocked = ?", team["owner"], pid):
                raise Refused("not_possible")
            if not (me and me["state"] == "in") and count >= MOST_MEMBERS:
                raise Refused("team_full")
            new = {"qty": qty, "alone_minor": alone_minor, "want_minor": want_minor, "want_told": 0, "state": "in"}
            if me:
                t.put("members", {"team_id": tid, "person_id": pid}, **new, **({} if me["state"] == "in" else {"joined_at": self.now()}))
            else:
                t.add("members", team_id=tid, person_id=pid, joined_at=self.now(), **new)
            if not (me and me["state"] == "in"):
                self._tell(t, team["owner"], tid, "joined", but=pid, name=self._first_name(t, pid), people=count + 1)
            self._changed(t, team, "people")
            wanted = self._size(t, tid)[0]
            if wanted >= team["goal"] and not team["told_goal"]:
                t.put("teams", {"id": tid}, told_goal=1)
                self._tell_team(t, tid, "goal", but=pid, qty=wanted)
                for o in t.all("SELECT s.owner FROM offers o JOIN shops s ON s.id = o.shop_id WHERE o.team_id = ? AND o.state = 'open'", tid):
                    self._tell(t, o["owner"], tid, "goal", qty=wanted)

    def leave(self, pid: str, tid: str) -> None:
        with self.db.tx() as t:
            team = self._look(t, tid)
            if team["state"] == "booked":
                self._cancel_booking(t, team, pid)
            elif team["state"] in ("open", "deciding"):
                self._leave(t, team, pid)
            else:
                raise Refused("too_late")

    def _leave(self, t: Tx, team: dict, pid: str) -> None:
        tid = team["id"]
        if not t.run("UPDATE members SET state = 'left', vote = NULL, answer = '', contact = '' WHERE team_id = ? AND person_id = ? AND state = 'in'", tid, pid):
            return
        if team["owner"] == pid:
            heir = t.one("SELECT person_id FROM members WHERE team_id = ? AND state = 'in' ORDER BY joined_at, person_id LIMIT 1", tid)
            if heir:
                t.put("teams", {"id": tid}, owner=heir["person_id"])
                self._tell(t, heir["person_id"], tid, "you_lead")
            else:
                t.put("teams", {"id": tid}, state="cancelled", why="empty", done_at=self.now(), version=team["version"] + 1)
                t.run("UPDATE offers SET state = 'lost' WHERE team_id = ? AND state = 'open'", tid)
                return
        self._changed(t, team, "people")
        if team["state"] == "deciding":
            self._maybe_settle(t, team)

    def _cancel_booking(self, t: Tx, team: dict, pid: str) -> None:
        m = t.one("SELECT * FROM members WHERE team_id = ? AND person_id = ? AND state = 'booked'", team["id"], pid)
        if not m or m["served_at"] or m["missed_at"]:
            raise Refused("too_late")
        t.put("members", {"team_id": team["id"], "person_id": pid}, state="gave_up", contact="")
        t.put("teams", {"id": team["id"]}, version=team["version"] + 1)
        shop = t.one("SELECT s.owner FROM offers o JOIN shops s ON s.id = o.shop_id WHERE o.id = ?", team["winner"])
        self._tell(t, shop["owner"], team["id"], "customer_cancelled", name=self._first_name(t, pid))
        self._maybe_done(t, team["id"])

    def vote(self, pid: str, tid: str, offer_id: str | None) -> None:
        with self.db.tx() as t:
            team = self._open(t, tid)
            if offer_id and not t.one("SELECT 1 AS x FROM offers WHERE id = ? AND team_id = ? AND state = 'open'", offer_id, tid):
                raise Refused("offer_gone")
            if not t.run("UPDATE members SET vote = ? WHERE team_id = ? AND person_id = ? AND state = 'in'", offer_id, tid, pid):
                raise Refused("not_in_team", 403)
            t.put("teams", {"id": tid}, version=team["version"] + 1)

    def close_now(self, pid: str, tid: str) -> None:
        """The person who started the team stops the bidding early and asks everybody to decide."""
        with self.db.tx() as t:
            team = self._open(t, tid)
            if team["owner"] != pid:
                raise Refused("only_starter", 403)
            qty, people = self._size(t, tid)
            if not deal.winner([_offer(o) for o in self._offers(t, tid)], qty, people, {}):
                raise Refused("no_offer_yet")
            self._to_deciding(t, team)

    def cancel(self, pid: str, tid: str) -> None:
        with self.db.tx() as t:
            team = self._look(t, tid)
            if team["owner"] != pid:
                raise Refused("only_starter", 403)
            if team["state"] != "open":
                raise Refused("too_late")
            self._end(t, team, "cancelled", "starter")

    def answer(self, pid: str, tid: str, yes: bool, most_minor: int | None = None, slot: str = "", contact: str = "") -> None:
        with self.db.tx() as t:
            team = self._look(t, tid)
            if team["state"] != "deciding":
                raise Refused("too_late")
            if not t.one("SELECT 1 AS x FROM members WHERE team_id = ? AND person_id = ? AND state = 'in'", tid, pid):
                raise Refused("not_in_team", 403)
            row = t.one("SELECT * FROM offers WHERE id = ?", team["winner"])
            if yes:
                slots = json.loads(row["slots"])
                if slots and slot not in slots:
                    raise Refused("pick_slot", 422)
                if row["max_qty"] is not None:
                    taken = t.one("SELECT COALESCE(SUM(qty), 0) AS n FROM members WHERE team_id = ? AND answer = 'yes' AND state = 'in' AND person_id <> ?", tid, pid)["n"]
                    mine = t.one("SELECT qty FROM members WHERE team_id = ? AND person_id = ?", tid, pid)["qty"]
                    if taken + mine > row["max_qty"]:
                        raise Refused("shop_full")
                parts = self._parts(t, tid, pid)
                least = deal.at_most(_offer(row), next(p.qty for p in parts if p.who == pid), sum(p.qty for p in parts))
                if most_minor is None:
                    most_minor = least
                elif most_minor < least:  # they saw an older price; nobody is ever booked above what they agreed to
                    raise Refused("price_changed")
            t.put("members", {"team_id": tid, "person_id": pid}, answer="yes" if yes else "no", answered_at=self.now(), most_minor=most_minor if yes else None,
                  slot=slot if yes else "", contact=clean(contact, 200) if yes else "")
            t.put("teams", {"id": tid}, version=team["version"] + 1)
            self._maybe_settle(t, team)

    # ================================================================ the clock
    def _look(self, t: Tx, tid: str) -> dict:
        """The team, locked and up to date with the clock."""
        team = t.lock("teams", tid)
        if not team or team["state"] == "hidden":
            raise Refused("no_team", 404)
        return self._advance(t, team)

    @staticmethod
    def _hold(t: Tx, ids) -> None:
        """Lock several teams, everybody in the same order, so that two requests never wait for each other."""
        for tid in sorted(set(ids)):
            t.lock("teams", tid)

    def _fresh(self, t: Tx, ids) -> dict[str, dict]:
        """Many teams, up to date with the clock. Locks only those where something is due."""
        now, out = self.now(), {}
        for tid in sorted(set(ids)):
            team = t.one("SELECT * FROM teams WHERE id = ?", tid)
            due = {"open": team["ends_at"], "deciding": team["decide_until"], "booked": (team["booked_at"] or 0) + KEEP_CONTACT}.get(team["state"])
            out[tid] = self._advance(t, t.lock("teams", tid)) if due is not None and now >= due else team
        return out

    def _open(self, t: Tx, tid: str) -> dict:
        team = self._look(t, tid)
        if team["state"] != "open":
            raise Refused("too_late")
        return team

    def _advance(self, t: Tx, team: dict) -> dict:
        now, before = self.now(), None
        while before != team["state"]:
            before = team["state"]
            if team["state"] == "open" and now >= team["ends_at"]:
                self._to_deciding(t, team)
            elif team["state"] == "open" and t.run("UPDATE offers SET firm = 1 WHERE team_id = ? AND state = 'open' AND firm = 0 AND updated_at < ?", team["id"], now - GRACE):
                self._changed(t, team, "auto")
            elif team["state"] == "deciding" and now >= team["decide_until"]:
                self._settle(t, team)
            elif team["state"] == "booked" and now >= team["booked_at"] + KEEP_CONTACT:
                t.run("UPDATE members SET contact = '' WHERE team_id = ?", team["id"])
                t.put("teams", {"id": team["id"]}, state="done", done_at=now, version=team["version"] + 1)
            else:
                break
            team = t.one("SELECT * FROM teams WHERE id = ?", team["id"])
        return team

    def wanted(self) -> bool:
        """Is there a reason for `tick`: did anybody use the app since the last one, or is something due? A free database counts the
        hours in which it is awake, and it only falls asleep when nobody asks it anything, not even once a minute."""
        return self.db.uses != self._seen or self.now() >= self._next

    def tick(self) -> int:
        """Everything that is due, for all teams. Safe to call at any time, by anybody."""
        now, done = self.now(), 0
        if now - self._ticked < 20:
            return 0
        self._ticked, uses = now, self.db.uses
        with self.db.tx(count=False) as t:
            due = [r["id"] for r in t.all("SELECT id FROM teams WHERE (state = 'open' AND ends_at <= ?) OR (state = 'deciding' AND decide_until <= ?) "
                                          "OR (state = 'booked' AND booked_at <= ?) OR (state = 'open' AND id IN (SELECT team_id FROM offers WHERE state = 'open' AND firm = 0 "
                                          "AND updated_at < ?)) ORDER BY id LIMIT 200", now, now, now - KEEP_CONTACT, now - GRACE)]
            soon = [r["id"] for r in t.all("SELECT id FROM teams WHERE told_soon = 0 AND ((state = 'open' AND ends_at <= ? AND ends_at - created_at > ?) "
                                           "OR (state = 'deciding' AND decide_until <= ?)) LIMIT 200", now + 2 * HOUR, 6 * HOUR, now + 4 * HOUR)]
        for tid in due:
            with self.db.tx(count=False) as t:
                team = t.lock("teams", tid)
                self._advance(t, team)
                done += 1
        for tid in soon:
            with self.db.tx(count=False) as t:
                team = t.lock("teams", tid)
                if team["told_soon"] or team["state"] not in ("open", "deciding"):
                    continue
                t.put("teams", {"id": tid}, told_soon=1)
                if team["state"] == "open":
                    self._tell_team(t, tid, "ends_soon")
                else:
                    for m in t.all("SELECT person_id FROM members WHERE team_id = ? AND state = 'in' AND answer = ''", tid):
                        self._tell(t, m["person_id"], tid, "answer_soon")
        with self.db.tx(count=False) as t:
            for r in t.all("SELECT * FROM repeats WHERE next_at <= ? LIMIT 200", now):
                self._tell(t, r["person_id"], r["team_id"], "again")
                step = r["every_days"] * DAY
                t.put("repeats", {"person_id": r["person_id"], "team_id": r["team_id"]}, next_at=r["next_at"] + ((now - r["next_at"]) // step + 1) * step)
            t.run("DELETE FROM kept WHERE until < ?", now)
            t.run("DELETE FROM news WHERE at < ?", now - 90 * DAY)
            times = t.one("SELECT (SELECT MIN(ends_at) FROM teams WHERE state = 'open') AS a, (SELECT MIN(decide_until) FROM teams WHERE state = 'deciding') AS b, "
                          "(SELECT MIN(booked_at) FROM teams WHERE state = 'booked') + ? AS c, (SELECT MIN(next_at) FROM repeats) AS d, "
                          "(SELECT MIN(ends_at) FROM teams WHERE state = 'open' AND told_soon = 0 AND ends_at - created_at > ?) - ? AS e, "
                          "(SELECT MIN(decide_until) FROM teams WHERE state = 'deciding' AND told_soon = 0) - ? AS f, "
                          "(SELECT MIN(o.updated_at) FROM offers o JOIN teams x ON x.id = o.team_id WHERE x.state = 'open' AND o.state = 'open' AND o.firm = 0) + ? AS g",
                          KEEP_CONTACT, 6 * HOUR, 2 * HOUR, 4 * HOUR, GRACE + 1)
        self._seen, self._next = uses, min((x for x in times.values() if x is not None), default=now + 365 * DAY)
        return done

    def _to_deciding(self, t: Tx, team: dict) -> None:
        tid, now = team["id"], self.now()
        qty, people = self._size(t, tid)
        t.run("UPDATE offers SET firm = 1 WHERE team_id = ? AND state = 'open'", tid)  # the prices are final now, so everybody may answer the last ones
        cuts = self._bid(t, team, qty, people)
        rows = self._offers(t, tid)
        if cuts:
            top = deal.rank([_offer(o) for o in rows], qty, people)[0]
            self._move(t, tid, top.id, "auto", qty, people, deal.unit_price(top, qty), deal.total(top, qty, people))
        votes = {r["vote"]: r["n"] for r in t.all("SELECT vote, COUNT(*) AS n FROM members WHERE team_id = ? AND state = 'in' AND vote IS NOT NULL GROUP BY vote", tid)}
        best = deal.winner([_offer(o) for o in rows], qty, people, votes)
        if best is None:
            return self._end(t, team, "failed", "too_few" if rows else "no_offer")
        t.put("teams", {"id": tid}, state="deciding", winner=best.id, decide_until=now + DECIDE, told_soon=0, version=team["version"] + 1)
        for r in t.all("SELECT o.id, s.owner FROM offers o JOIN shops s ON s.id = o.shop_id WHERE o.team_id = ? AND o.state = 'open'", tid):
            self._tell(t, r["owner"], tid, "shop_chosen" if r["id"] == best.id else "shop_not_chosen")
        self._tell_team(t, tid, "decide")

    def _maybe_settle(self, t: Tx, team: dict) -> None:
        """Do not wait for the clock when everybody has answered."""
        left = t.one("SELECT COUNT(*) AS n FROM members WHERE team_id = ? AND state = 'in' AND answer = ''", team["id"])["n"]
        if not left:
            self._settle(t, t.one("SELECT * FROM teams WHERE id = ?", team["id"]))

    def _settle(self, t: Tx, team: dict) -> None:
        tid, now = team["id"], self.now()
        offer = _offer(t.one("SELECT * FROM offers WHERE id = ?", team["winner"]))
        if t.one("SELECT s.status FROM offers o JOIN shops s ON s.id = o.shop_id WHERE o.id = ?", offer.id)["status"] != "ok":
            return self._end(t, team, "failed", "shop_left")
        yes = t.all("SELECT * FROM members WHERE team_id = ? AND state = 'in' AND answer = 'yes' ORDER BY answered_at, person_id", tid)
        booked, quote = deal.settle(offer, [deal.Part(m["person_id"], m["qty"], m["most_minor"]) for m in yes])
        if not booked:
            return self._end(t, team, "failed", "too_few_yes")
        single, codes = self._cheapest_alone(t, tid), set()
        for m in yes:
            key = {"team_id": tid, "person_id": m["person_id"]}
            if m["person_id"] not in quote.each:
                t.put("members", key, state="out", contact="")
                self._tell(t, m["person_id"], tid, "left_out")
                continue
            while (code := f"{secrets.randbelow(10000):04d}") in codes:
                pass
            codes.add(code)
            normal = m["alone_minor"] * m["qty"] if m["alone_minor"] else single(m["qty"])
            t.put("members", key, state="booked", code=code, pay_minor=quote.each[m["person_id"]], normal_minor=normal)
            self._tell(t, m["person_id"], tid, "booked", pay=quote.each[m["person_id"]])
        t.run("UPDATE members SET state = 'out', contact = '' WHERE team_id = ? AND state = 'in'", tid)
        t.run("UPDATE offers SET state = CASE WHEN id = ? THEN 'won' ELSE 'lost' END WHERE team_id = ? AND state = 'open'", offer.id, tid)
        t.put("teams", {"id": tid}, state="booked", booked_at=now, version=team["version"] + 1)
        self._move(t, tid, offer.id, "booked", quote.qty, quote.people, quote.unit, quote.total)
        shop = t.one("SELECT s.owner FROM offers o JOIN shops s ON s.id = o.shop_id WHERE o.id = ?", offer.id)
        self._tell(t, shop["owner"], tid, "shop_won", people=quote.people, qty=quote.qty, total=quote.total)

    def _end(self, t: Tx, team: dict, state: str, why: str) -> None:
        t.put("teams", {"id": team["id"]}, state=state, why=why, done_at=self.now(), version=team["version"] + 1)
        self._tell_team(t, team["id"], "cancelled" if state == "hidden" else state, why=why)
        for r in t.all("SELECT s.owner FROM offers o JOIN shops s ON s.id = o.shop_id WHERE o.team_id = ? AND o.state = 'open'", team["id"]):
            self._tell(t, r["owner"], team["id"], "shop_ended", why=why)
        t.run("UPDATE offers SET state = 'lost' WHERE team_id = ? AND state = 'open'", team["id"])
        t.run("UPDATE members SET contact = '' WHERE team_id = ?", team["id"])

    def _cheapest_alone(self, t: Tx, tid: str):
        """What one person would pay without the team: the cheapest first price among all offers, as first written."""
        offers = [(o["first_minor"], json.loads(o["fees"])) for o in t.all(
            "SELECT first_minor, fees FROM offers WHERE team_id = ? AND state <> 'withdrawn'", tid)]
        return lambda qty: min((deal.alone(deal.Offer("x", ((1, first),), tuple(map(tuple, fees))), qty) for first, fees in offers), default=None)

    # ================================================================ shops
    def save_shop(self, pid: str, *, name: str, about: str, phone: str, kinds: list[str], place: dict, reach_km: int) -> dict:
        name, kinds = clean(name, 60), [k for k in dict.fromkeys(kinds) if k in THEMES]
        if len(name) < 2 or not kinds or not self.needs.allowed(name) or not self.needs.sayable(about):
            raise Refused("shop", 422)
        phone = re.sub(r"[^\d+]", "", phone)
        if not re.fullmatch(r"\+?\d{6,15}", phone):
            raise Refused("phone", 422)
        values = {"name": name, "about": clean_lines(about, 400), "phone": phone, "kinds": json.dumps(kinds), "place": place["name"], "cc": place["cc"],
                  "currency": place["currency"], "lat": place["lat"], "lon": place["lon"], "reach_km": reach_km}
        with self.db.tx() as t:
            shop = t.one("SELECT * FROM shops WHERE owner = ?", pid)
            if shop:
                if shop["status"] == "held":
                    raise Refused("shop_held", 403)
                if shop["currency"] != values["currency"]:  # 500 rupees must not become 500 dollars
                    t.run("DELETE FROM standing WHERE shop_id = ?", shop["id"])
            new = {"id": _id(), "owner": pid, "created_at": self.now(), "status": "ok", **values}
            t.run(f"INSERT INTO shops ({', '.join(new)}) VALUES ({', '.join('?' * len(new))}) ON CONFLICT (owner) DO UPDATE SET "
                  + ", ".join(f"{k} = excluded.{k}" for k in ("status", *values)), *new.values())
            return self._shop_view(t, t.one("SELECT * FROM shops WHERE owner = ?", pid), True)

    def close_shop(self, pid: str) -> None:
        with self.db.tx() as t:
            shop = self._my_shop(t, pid)
            self._hold(t, self._shop_teams(t, shop))
            if t.one("SELECT 1 AS x FROM offers o JOIN teams x ON x.winner = o.id JOIN members m ON m.team_id = x.id WHERE o.shop_id = ? AND x.state = 'booked' "
                     "AND m.state = 'booked' AND m.served_at IS NULL AND m.missed_at IS NULL", shop["id"]):
                raise Refused("customers_wait")
            self._close_shop(t, shop)

    def _shop_teams(self, t: Tx, shop: dict) -> list[str]:
        """The teams that would notice when this shop went away, in the order in which they are locked."""
        return sorted(r["team_id"] for r in t.all("SELECT o.team_id FROM offers o JOIN teams x ON x.id = o.team_id WHERE o.shop_id = ? AND o.state IN ('open','won') "
                                                  "AND x.state IN ('open','deciding','booked')", shop["id"]))

    def _close_shop(self, t: Tx, shop: dict) -> None:
        for tid in self._shop_teams(t, shop):
            team = self._advance(t, t.lock("teams", tid))
            o = t.one("SELECT * FROM offers WHERE team_id = ? AND shop_id = ?", tid, shop["id"])
            if team["state"] == "open":
                t.put("offers", {"id": o["id"]}, state="withdrawn")
                self._changed(t, team, "withdrawn")
            elif team["state"] == "deciding" and team["winner"] == o["id"]:
                self._end(t, team, "failed", "shop_left")
            elif team["state"] == "booked" and team["winner"] == o["id"]:  # only when the owner erases the account
                waiting = "team_id = ? AND state = 'booked' AND served_at IS NULL AND missed_at IS NULL"
                for m in t.all(f"SELECT person_id FROM members WHERE {waiting}", tid):
                    self._tell(t, m["person_id"], tid, "failed", why="shop_left")
                t.run(f"UPDATE members SET state = 'out', contact = '' WHERE {waiting}", tid)
                some = t.one("SELECT 1 AS x FROM members WHERE team_id = ? AND state = 'booked'", tid)
                t.put("teams", {"id": tid}, state="done" if some else "failed", why="shop_left", done_at=self.now(), version=team["version"] + 1)
        t.run("DELETE FROM standing WHERE shop_id = ?", shop["id"])
        t.put("shops", {"id": shop["id"]}, status="closed", phone="", about="")

    def _my_shop(self, t: Tx, pid: str, held: bool = False) -> dict:
        """held: also a shop that is on hold, which may still look after the customers it has."""
        shop = t.one("SELECT * FROM shops WHERE owner = ? AND status <> 'closed'", pid)
        if not shop:
            raise Refused("no_shop", 403)
        if shop["status"] == "held" and not held:
            raise Refused("shop_held", 403)
        return shop

    def _rival(self, t: Tx, tid: str, pid: str) -> bool:
        return bool(t.one("SELECT 1 AS x FROM offers o JOIN shops s ON s.id = o.shop_id WHERE o.team_id = ? AND s.owner = ? AND o.state <> 'withdrawn'", tid, pid))

    def _shop_fits(self, shop: dict, team: dict) -> bool:
        return (team["theme"] in json.loads(shop["kinds"]) and shop["currency"] == team["currency"] and shop["cc"] == team["cc"] and not team["private"]
                and (0 in (shop["reach_km"], team["reach_km"]) or distance_km(shop["lat"], shop["lon"], team["lat"], team["lon"]) <= shop["reach_km"] + team["reach_km"]))

    def _checked_offer(self, currency: str, o: dict) -> dict:
        tiers = sorted(([int(q), int(p)] for q, p in o["tiers"]), key=lambda x: x[0])
        tiers = [x for x in tiers if x[0] <= (o.get("max_qty") or x[0])] or tiers  # nobody can ever get a price for more than the shop takes
        fees = [[clean(label, 40), int(amount), per] for label, amount, per in o.get("fees") or [] if amount]
        slots = [s for s in dict.fromkeys(clean(s, 60) for s in o.get("slots") or []) if s][:8]
        made = deal.Offer("new", tuple(map(tuple, tiers)), tuple(map(tuple, fees)), o.get("min_qty") or 1, o.get("max_qty"), o.get("max_cut") or 0)
        wrong = deal.problem(made)
        if wrong or any(not f[0] for f in fees):
            raise Refused("offer_" + (wrong or "fees"), 422)
        if not self.needs.sayable(o.get("includes") or "", *slots, *(f[0] for f in fees)):
            raise Refused("not_here", 422)
        return {"tiers": json.dumps(tiers), "fees": json.dumps(fees, ensure_ascii=False), "includes": clean_lines(o.get("includes"), 400), "slots": json.dumps(slots, ensure_ascii=False),
                "pay_when": o.get("pay_when") or "after", "min_qty": made.min_qty, "max_qty": made.max_qty, "max_cut": made.max_cut}

    def put_offer(self, pid: str, tid: str, o: dict) -> str:
        with self.db.tx() as t:
            team, shop = self._open(t, tid), self._my_shop(t, pid)
            return self._put_offer(t, team, shop, self._checked_offer(team["currency"], o), auto=False)

    def _put_offer(self, t: Tx, team: dict, shop: dict, new: dict, auto: bool) -> str:
        tid, now = team["id"], self.now()
        if shop["currency"] != team["currency"]:
            raise Refused("other_currency")
        if t.one("SELECT 1 AS x FROM members WHERE team_id = ? AND person_id = ? AND state = 'in'", tid, shop["owner"]):
            raise Refused("own_team")
        old = t.one("SELECT * FROM offers WHERE team_id = ? AND shop_id = ?", tid, shop["id"])
        if old and old["state"] == "withdrawn":
            raise Refused("withdrawn_before")
        first = json.loads(new["tiers"])[0][1]
        if old:
            alone_with_it = now - old["created_at"] <= GRACE and not t.one("SELECT 1 AS x FROM members WHERE team_id = ? AND vote = ?", tid, old["id"])
            if not alone_with_it and not _only_cheaper(_offer(old), _offer({**old, **new, "cut": 0})):
                raise Refused("only_cheaper")
            t.put("offers", {"id": old["id"]}, **new, cut=0, updated_at=now, firm=0, auto=int(auto),
                  first_minor=first if alone_with_it else old["first_minor"])
            oid = old["id"]
        else:
            if t.one("SELECT COUNT(*) AS n FROM offers WHERE team_id = ? AND state = 'open'", tid)["n"] >= 30:
                raise Refused("many_offers")
            oid = _id()
            t.add("offers", id=oid, team_id=tid, shop_id=shop["id"], **new, first_minor=first, created_at=now, updated_at=now, auto=int(auto))
        if team["ends_at"] - now < LATE and team["extended"] < MOST_LONGER:  # a last-second offer never wins by surprise
            t.put("teams", {"id": tid}, ends_at=now + LONGER, extended=team["extended"] + 1)
        self._changed(t, team, "lower" if old else "offer")
        if not old:
            self._tell_team(t, tid, "offer", but=shop["owner"], shop=shop["name"])
        return oid

    def withdraw(self, pid: str, tid: str) -> None:
        with self.db.tx() as t:
            team, shop = self._open(t, tid), self._my_shop(t, pid)
            row = t.one("SELECT * FROM offers WHERE team_id = ? AND shop_id = ? AND state = 'open'", tid, shop["id"])
            if not row:
                raise Refused("offer_gone")
            t.put("offers", {"id": row["id"]}, state="withdrawn", updated_at=self.now())
            t.run("UPDATE members SET vote = NULL WHERE team_id = ? AND vote = ?", tid, row["id"])
            self._changed(t, team, "withdrawn")

    # ---- prices a shop always offers: the app makes the offer by itself for every fitting team
    def save_usual(self, pid: str, code: str, unit: str, size: str, o: dict) -> str:
        thing = self.needs.thing(code)
        if not thing or unit not in UNITS:
            raise Refused("need", 422)
        with self.db.tx() as t:
            shop = self._my_shop(t, pid)
            offer = {**self._checked_offer(shop["currency"], o), "unit": unit, "size": _size(size)}
            t.lock("shops", shop["id"])  # one after the other, also when the button was pressed twice
            row = t.one("SELECT id FROM standing WHERE shop_id = ? AND item_code = ?", shop["id"], thing.code)
            sid = row["id"] if row else _id()
            if row:
                t.put("standing", {"id": sid}, offer=json.dumps(offer), live=1, at=self.now())
            else:
                if t.one("SELECT COUNT(*) AS n FROM standing WHERE shop_id = ?", shop["id"])["n"] >= 40:
                    raise Refused("too_many")
                t.add("standing", id=sid, shop_id=shop["id"], item_code=thing.code, title=thing.title, offer=json.dumps(offer), at=self.now())
            waiting = [r["id"] for r in t.all("SELECT id FROM teams WHERE state = 'open' AND private = 0 AND item_code = ? AND cc = ? AND ends_at > ? LIMIT 100",
                                              thing.code, shop["cc"], self.now())]
        for tid in waiting:
            with self.db.tx() as t:
                if self._advance(t, t.lock("teams", tid))["state"] == "open":
                    self._usual_offers(t, tid, only=shop["id"])
        return sid

    def drop_usual(self, pid: str, sid: str) -> None:
        with self.db.tx() as t:
            t.run("DELETE FROM standing WHERE id = ? AND shop_id = ?", sid, self._my_shop(t, pid)["id"])

    def _usual_offers(self, t: Tx, tid: str, only: str | None = None) -> None:
        team = t.one("SELECT * FROM teams WHERE id = ?", tid)
        if not team["item_code"]:
            return
        for row in t.all("SELECT st.offer, sh.* FROM standing st JOIN shops sh ON sh.id = st.shop_id WHERE st.item_code = ? AND st.live = 1 AND sh.status = 'ok' "
                         "AND sh.cc = ? ORDER BY st.at", team["item_code"], team["cc"]):
            offer = json.loads(row.pop("offer"))
            same = offer.pop("unit") == team["unit"] and offer.pop("size") == team["size"]
            if not same or (only and row["id"] != only) or not self._shop_fits(row, team):
                continue
            if t.one("SELECT 1 AS x FROM offers WHERE team_id = ? AND shop_id = ?", tid, row["id"]):
                continue
            try:
                self._put_offer(t, t.one("SELECT * FROM teams WHERE id = ?", tid), row, offer, auto=True)
            except Refused as e:
                log.info("usual offer not made: %s", e.code)

    # ================================================================ prices move
    def _offers(self, t: Tx, tid: str) -> list[dict]:
        """The offers that count. Those of a shop on hold do not, until the owner of the app has looked."""
        return t.all("SELECT * FROM offers WHERE team_id = ? AND state = 'open' AND shop_id IN (SELECT id FROM shops WHERE status = 'ok') ORDER BY created_at, id", tid)

    def _parts(self, t: Tx, tid: str, pid: str | None = None) -> list[deal.Part]:
        """Who may still buy: everybody who has not said no. pid: this one counts in any case, they can change their mind."""
        return [deal.Part(m["person_id"], m["qty"]) for m in t.all(
            "SELECT person_id, qty FROM members WHERE team_id = ? AND state = 'in' AND (answer <> 'no' OR person_id = ?) ORDER BY joined_at, person_id", tid, pid or "")]

    def _size(self, t: Tx, tid: str) -> tuple[int, int]:
        r = t.one("SELECT COALESCE(SUM(qty), 0) AS q, COUNT(*) AS n FROM members WHERE team_id = ? AND state = 'in' AND answer <> 'no'", tid)
        return int(r["q"]), int(r["n"])

    def _bid(self, t: Tx, team: dict, qty: int, people: int) -> dict[str, int]:
        """The shops that allowed it go lower, against offers that stand for good and could really serve this team."""
        rows = self._offers(t, team["id"])
        cuts = deal.compete([o for o in map(_offer, rows) if deal.fits(o, qty)], qty, people, team["currency"], {r["id"] for r in rows if r["firm"]})
        for oid, cut in cuts.items():
            t.put("offers", {"id": oid}, cut=cut)
        return cuts

    def _changed(self, t: Tx, team: dict, what: str) -> None:
        """After anything that can move a price: let the shops bid, write down the new best price, tell who should know."""
        tid = team["id"]
        qty, people = self._size(t, tid)
        cuts = self._bid(t, team, qty, people) if people and team["state"] == "open" else {}
        if what == "auto" and not cuts:
            return
        t.run("UPDATE teams SET version = version + 1 WHERE id = ?", tid)
        offers = [_offer(r) for r in self._offers(t, tid)]
        if not offers or not people or team["state"] != "open":
            return
        old_best = t.one("SELECT * FROM moves WHERE team_id = ? AND total_minor IS NOT NULL ORDER BY at DESC, id DESC LIMIT 1", tid)
        best = deal.rank(offers, qty, people)[0]
        unit, whole = deal.unit_price(best, qty), deal.total(best, qty, people)
        self._move(t, tid, best.id, "auto" if cuts and what in ("offer", "lower") else what, qty, people, unit, whole)
        # who was cheapest before and is not any more
        was = old_best["offer_id"] if old_best else None
        if was and was != best.id and any(o.id == was for o in offers):
            owner = t.one("SELECT s.owner FROM offers o JOIN shops s ON s.id = o.shop_id WHERE o.id = ?", was)["owner"]
            self._tell(t, owner, tid, "outbid")
        cheaper = bool(old_best) and whole * old_best["qty"] < old_best["total_minor"] * qty
        each = deal.quote(best, self._parts(t, tid)).each
        for m in t.all("SELECT * FROM members WHERE team_id = ? AND state = 'in'", tid):
            if m["want_minor"] and not m["want_told"] and each[m["person_id"]] <= m["want_minor"] * m["qty"]:
                t.put("members", {"team_id": tid, "person_id": m["person_id"]}, want_told=1)
                self._tell(t, m["person_id"], tid, "want", pay=each[m["person_id"]])
            elif cheaper and what != "people":
                self._tell(t, m["person_id"], tid, "cheaper", pay=each[m["person_id"]])

    def _move(self, t: Tx, tid: str, oid, what: str, qty: int, people: int, unit: int, total: int) -> None:
        last = t.one("SELECT COUNT(*) AS n FROM moves WHERE team_id = ?", tid)["n"]
        t.add("moves", id=f"{tid}-{last:06d}", team_id=tid, offer_id=oid, at=self.now(), what=what, qty=qty, people=people, unit_minor=unit, total_minor=total)

    # ================================================================ after the deal
    def served(self, pid: str, tid: str, code: str) -> dict:
        """The shop types the customer's code: proof that both met."""
        with self.db.tx() as t:
            team, m = self._customer(t, pid, tid, "code = ?", re.sub(r"\D", "", code))
            if m["served_at"]:
                raise Refused("already_served")
            t.put("members", {"team_id": tid, "person_id": m["person_id"]}, served_at=self.now(), missed_at=None)
            t.run("UPDATE people SET came = came + 1" + (", missed = missed - 1" if m["missed_at"] else "") + " WHERE id = ?", m["person_id"])
            t.put("teams", {"id": tid}, version=team["version"] + 1)
            self._tell(t, m["person_id"], tid, "rate")
            self._maybe_done(t, tid)
            return {"name": self._first_name(t, m["person_id"]), "qty": m["qty"], "pay_minor": m["pay_minor"]}

    def missed(self, pid: str, tid: str, member_id: str) -> None:
        with self.db.tx() as t:
            team = self._look(t, tid)
            self._winner_only(t, team, pid)
            m = next((m for m in t.all("SELECT * FROM members WHERE team_id = ? AND state = 'booked'", tid) if _hash(tid + m["person_id"])[:10] == member_id), None)
            if not m or m["served_at"] or m["missed_at"]:
                raise Refused("too_late")
            t.put("members", {"team_id": tid, "person_id": m["person_id"]}, missed_at=self.now())
            t.run("UPDATE people SET missed = missed + 1 WHERE id = ?", m["person_id"])
            t.put("teams", {"id": tid}, version=team["version"] + 1)
            self._tell(t, m["person_id"], tid, "marked_missed")
            self._maybe_done(t, tid)

    def _winner_only(self, t: Tx, team: dict, pid: str) -> None:
        shop = t.one("SELECT s.owner FROM offers o JOIN shops s ON s.id = o.shop_id WHERE o.id = ?", team["winner"]) if team["winner"] else None
        if team["state"] not in ("booked", "done") or not shop or shop["owner"] != pid:
            raise Refused("not_your_deal", 403)

    def _customer(self, t: Tx, pid: str, tid: str, where: str, value) -> tuple[dict, dict]:
        team = self._look(t, tid)
        self._winner_only(t, team, pid)
        m = t.one(f"SELECT * FROM members WHERE team_id = ? AND state = 'booked' AND {where}", tid, value)
        if not m:
            raise Refused("wrong_code", 404)
        return team, m

    def _maybe_done(self, t: Tx, tid: str) -> None:
        left = t.one("SELECT COUNT(*) AS n FROM members WHERE team_id = ? AND state = 'booked' AND served_at IS NULL AND missed_at IS NULL", tid)["n"]
        if not left:
            t.run("UPDATE teams SET state = 'done', done_at = ?, version = version + 1 WHERE id = ? AND state = 'booked'", self.now(), tid)
            t.run("UPDATE members SET contact = '' WHERE team_id = ?", tid)

    def review(self, pid: str, tid: str, stars: int, as_agreed: bool, words: str) -> None:
        with self.db.tx() as t:
            team = self._look(t, tid)
            m = t.one("SELECT * FROM members WHERE team_id = ? AND person_id = ? AND state = 'booked'", tid, pid)
            if not m or team["state"] not in ("booked", "done"):
                raise Refused("not_your_deal", 403)
            if not m["served_at"] and self.now() < team["booked_at"] + DAY:
                raise Refused("too_early")
            if not self.needs.sayable(words):
                raise Refused("not_here", 422)
            t.put("members", {"team_id": tid, "person_id": pid}, stars=stars, as_agreed=int(as_agreed), words=clean(words, 300), reviewed_at=self.now())
            t.put("teams", {"id": tid}, version=team["version"] + 1)
            shop = t.one("SELECT s.owner FROM offers o JOIN shops s ON s.id = o.shop_id WHERE o.id = ?", team["winner"])
            self._tell(t, shop["owner"], tid, "reviewed", stars=stars)

    def repeat(self, pid: str, tid: str, every_days: int) -> None:
        with self.db.tx() as t:
            if not every_days:
                t.run("DELETE FROM repeats WHERE person_id = ? AND team_id = ?", pid, tid)
            elif not t.one("SELECT 1 AS x FROM members WHERE team_id = ? AND person_id = ?", tid, pid):
                raise Refused("not_in_team", 403)
            else:
                t.run("INSERT INTO repeats (person_id, team_id, every_days, next_at) VALUES (?, ?, ?, ?) ON CONFLICT (person_id, team_id) DO UPDATE SET "
                      "every_days = excluded.every_days, next_at = excluded.next_at", pid, tid, every_days, self.now() + every_days * DAY)

    # ================================================================ talking, reporting, blocking
    def say(self, pid: str, tid: str, body: str) -> None:
        body = clean(body.replace("\n", " "), 500)
        if not body:
            raise Refused("empty", 422)
        if not self.needs.sayable(body):
            raise Refused("not_here", 422)
        with self.db.tx() as t:
            team = self._look(t, tid)
            member = t.one("SELECT state FROM members WHERE team_id = ? AND person_id = ? AND state IN ('in','booked')", tid, pid)
            shop = None if member else t.one("SELECT s.* FROM offers o JOIN shops s ON s.id = o.shop_id WHERE o.team_id = ? AND s.owner = ? AND s.status = 'ok' "
                                             "AND o.state IN ('open','won')", tid, pid)
            if not member and not shop:
                raise Refused("not_in_team", 403)
            t.add("messages", id=_later(), team_id=tid, person_id=pid, as_shop=shop["name"] if shop else None, body=body, at=self.now())
            t.put("teams", {"id": tid}, version=team["version"] + 1)
            who = shop["name"] if shop else self._first_name(t, pid)
            for r in t.all("SELECT person_id AS p FROM members WHERE team_id = ? AND state IN ('in','booked') UNION SELECT s.owner AS p FROM offers o JOIN shops s ON s.id = o.shop_id "
                           "WHERE o.team_id = ? AND o.state IN ('open','won') ORDER BY p", tid, tid):
                if not t.one("SELECT 1 AS x FROM blocks WHERE person_id = ? AND blocked = ?", r["p"], pid):
                    self._tell(t, r["p"], tid, "message", but=pid, name=who)

    def report(self, pid: str, kind: str, target: str, why: str) -> None:
        """Three different people reporting the same thing hides it until the owner of the app has looked. For a team or a shop only
        people count who have been here for a day or were served before, so nobody can hide one with three quick new names."""
        table = {"message": "messages", "team": "teams", "shop": "shops"}[kind]
        with self.db.tx() as t:
            if not t.one(f"SELECT 1 AS x FROM {table} WHERE id = ?", target):
                raise Refused("gone", 404)
            t.run("INSERT INTO reports (id, person_id, target_kind, target_id, why, at) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT DO NOTHING",
                  _id(), pid, kind, target, clean(why, 300), self.now())
            if t.one("SELECT COUNT(*) AS n FROM reports r JOIN people p ON p.id = r.person_id WHERE r.target_kind = ? AND r.target_id = ? AND (r.target_kind = 'message' OR p.came > 0 "
                     "OR p.created_at <= ?)", kind, target, self.now() - DAY)["n"] >= HIDE_AFTER:
                self._hide(t, kind, target)

    def _hide(self, t: Tx, kind: str, target: str) -> None:
        """Out of sight, and nothing is lost: `judge` brings it back or ends it."""
        if kind == "message":
            self._show_message(t, target, 1)
        elif kind == "team":
            team = self._advance(t, t.lock("teams", target))
            if team["state"] in ("open", "deciding"):  # `why` keeps where it was
                t.put("teams", {"id": target}, state="hidden", why=team["state"], version=team["version"] + 1)
        else:
            self._shop_status(t, target, "ok", "held")

    def _show_message(self, t: Tx, mid: str, hidden: int) -> None:
        row = t.one("SELECT team_id FROM messages WHERE id = ?", mid)
        if row:
            t.put("messages", {"id": mid}, hidden=hidden)
            t.run("UPDATE teams SET version = version + 1 WHERE id = ?", row["team_id"])

    def _shop_status(self, t: Tx, sid: str, old: str, new: str) -> None:
        teams = self._shop_teams(t, {"id": sid})
        self._hold(t, teams)
        if t.run("UPDATE shops SET status = ? WHERE id = ? AND status = ?", new, sid, old):
            for tid in teams:  # its offers count again, or not any more
                self._changed(t, self._advance(t, t.lock("teams", tid)), "offer" if new == "ok" else "withdrawn")

    def block(self, pid: str, tid: str, member: str, on: bool) -> None:
        with self.db.tx() as t:
            other = next((r["person_id"] for r in t.all("SELECT person_id FROM members WHERE team_id = ? UNION SELECT person_id FROM messages WHERE team_id = ?", tid, tid)
                          if _hash(tid + r["person_id"])[:10] == member), None)
            if not other or other == pid:
                raise Refused("gone", 404)
            if on:
                t.run("INSERT INTO blocks (person_id, blocked) VALUES (?, ?) ON CONFLICT DO NOTHING", pid, other)
            else:
                t.run("DELETE FROM blocks WHERE person_id = ? AND blocked = ?", pid, other)
            t.run("UPDATE teams SET version = version + 1 WHERE id = ?", tid)

    def reports(self) -> list[dict]:
        with self.db.tx() as t:
            rows = t.all("SELECT target_kind, target_id, COUNT(*) AS n, MIN(why) AS why, MAX(at) AS at FROM reports GROUP BY target_kind, target_id ORDER BY MAX(at) DESC LIMIT 200")
            for r in rows:
                table, column = {"message": ("messages", "body"), "team": ("teams", "title"), "shop": ("shops", "name")}[r["target_kind"]]
                r["text"] = (t.one(f"SELECT {column} AS x FROM {table} WHERE id = ?", r["target_id"]) or {}).get("x", "")
            return rows

    def judge(self, kind: str, target: str, keep: bool) -> None:
        """The owner of the app has looked: bring it back as it was, or end it for good."""
        with self.db.tx() as t:
            if kind == "message":
                self._show_message(t, target, int(not keep))
            elif kind == "team":
                team, later = t.lock("teams", target), self.now() + DAY
                if team and team["state"] == "hidden" and team["why"] in ("open", "deciding"):  # with at least a day, because nobody could see it
                    t.put("teams", {"id": target}, state=team["why"], why="", ends_at=max(team["ends_at"], later) if team["why"] == "open" else team["ends_at"],
                          decide_until=max(team["decide_until"], later) if team["decide_until"] else None, version=team["version"] + 1)
                    team = t.one("SELECT * FROM teams WHERE id = ?", target)
                if team and not keep and team["state"] in ("open", "deciding"):
                    self._end(t, team, "hidden", "reported")
            elif keep:
                self._shop_status(t, target, "held", "ok")
            else:
                self._shop_status(t, target, "ok", "held")
                t.run("UPDATE offers SET state = 'withdrawn' WHERE shop_id = ? AND state = 'open' AND team_id IN (SELECT id FROM teams WHERE state = 'open')", target)
            t.run("DELETE FROM reports WHERE target_kind = ? AND target_id = ?", kind, target)

    def asked(self, pid: str, tid: str, key: str, name: str, how: str) -> None:
        """Somebody in the team wrote to this shop, so the others need not."""
        with self.db.tx() as t:
            if not t.one("SELECT 1 AS x FROM members WHERE team_id = ? AND person_id = ? AND state = 'in'", tid, pid):
                raise Refused("not_in_team", 403)
            if not self.needs.sayable(name):
                raise Refused("not_here", 422)
            if t.one("SELECT COUNT(*) AS n FROM asked WHERE team_id = ?", tid)["n"] >= MOST_ASKED:
                return
            t.run("INSERT INTO asked (team_id, shop_key, name, person_id, how, at) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT DO NOTHING",
                  tid, clean(key, 40), clean(name, 80), pid, how, self.now())
            t.run("UPDATE teams SET version = version + 1 WHERE id = ?", tid)

    # ================================================================ alerts and news
    def watch(self, pid: str, code: str | None, title: str, theme: str, place: dict, reach_km: int) -> str:
        thing, wid = self.needs.thing(code), _id()
        with self.db.tx() as t:
            if t.one("SELECT COUNT(*) AS n FROM watches WHERE person_id = ?", pid)["n"] >= 30:
                raise Refused("too_many")
            t.add("watches", id=wid, person_id=pid, item_code=thing.code if thing else None, title=thing.title if thing else clean(title, 60), theme=thing.theme if thing else theme,
                  cc=place["cc"], lat=place["lat"], lon=place["lon"], reach_km=reach_km, at=self.now())
        return wid

    def unwatch(self, pid: str, wid: str) -> None:
        with self.db.tx() as t:
            t.run("DELETE FROM watches WHERE id = ? AND person_id = ?", wid, pid)

    def _tell(self, t: Tx, pid: str, tid: str | None, kind: str, but: str | None = None, **data) -> None:
        if pid == but:
            return
        now = self.now()
        # News of the same kind about the same team that nobody read yet is replaced, so ten joins are one line.
        t.run("DELETE FROM news WHERE person_id = ? AND team_id = ? AND kind = ? AND read = 0", pid, tid, kind)
        t.add("news", id=_later(), person_id=pid, team_id=tid, kind=kind, data=json.dumps(data, ensure_ascii=False), at=now)
        if self.push and self.push.wanted(kind):
            subs = t.all("SELECT endpoint, keys FROM push WHERE person_id = ?", pid)
            if subs:
                team = t.one("SELECT title, item_code, currency FROM teams WHERE id = ?", tid) or {}
                person = t.one("SELECT lang FROM people WHERE id = ?", pid)
                thing = self.needs.thing(team.get("item_code"))
                words = {"kind": kind, "team": tid, "title": (thing.names.get(person["lang"]) if thing else None) or team.get("title", ""),
                         "currency": team.get("currency"), "exp": deal.exponent(team.get("currency") or ""), "lang": person["lang"], **data}
                t.after.append(lambda: self.push.send(subs, words))

    def _tell_team(self, t: Tx, tid: str, kind: str, but: str | None = None, **data) -> None:
        for m in t.all("SELECT person_id FROM members WHERE team_id = ? AND state IN ('in','booked')", tid):
            self._tell(t, m["person_id"], tid, kind, but=but, **data)

    def _first_name(self, t: Tx, pid: str) -> str:
        row = t.one("SELECT name FROM people WHERE id = ?", pid)
        return row["name"] if row else ""

    # ================================================================ what the screens show (views.py)
    def _shop_view(self, t: Tx, shop: dict, mine: bool = False) -> dict:
        r = t.one("SELECT COUNT(m.stars) AS n, AVG(m.stars) AS stars, SUM(m.as_agreed) AS agreed, COUNT(m.served_at) AS served "
                  "FROM offers o JOIN members m ON m.team_id = o.team_id AND m.state = 'booked' WHERE o.shop_id = ? AND o.state = 'won'", shop["id"])
        out = {"id": shop["id"], "name": shop["name"], "about": shop["about"], "place": shop["place"], "since": shop["created_at"], "reviews": int(r["n"]),
               "stars": round(float(r["stars"]), 1) if r["n"] else None, "as_agreed": int(r["agreed"] or 0), "served": int(r["served"])}
        if mine:
            out |= {"phone": shop["phone"], "kinds": json.loads(shop["kinds"]), "cc": shop["cc"], "currency": shop["currency"], "lat": shop["lat"], "lon": shop["lon"],
                    "reach_km": shop["reach_km"], "status": shop["status"]}
        return out


def _only_cheaper(old: deal.Offer, new: deal.Offer) -> bool:
    """No team of any size would pay more under the new offer."""
    sizes = {q for q, _ in old.tiers + new.tiers}
    fee = lambda o, per: sum(f for _, f, p in o.fees if p == per)
    return (all(deal.unit_price(new, q) + fee(new, "unit") <= deal.unit_price(old, q) + fee(old, "unit") for q in sizes)
            and fee(new, "person") <= fee(old, "person") and fee(new, "team") <= fee(old, "team"))

"""The web address of every action. Run with:  uvicorn teamprice.api:app --reload

Settings (environment):  DATABASE_URL  PostgreSQL address, needed to keep teams for good
                         ADMIN_KEY     long random text that opens the reports page (#admin)
                         PRICEFAIR_API address of the first app's server, for prices found online
"""

import hmac
import json
import logging
import os
import re
import threading
import time
from collections import defaultdict, deque
from pathlib import Path
from typing import Annotated, Literal

from fastapi import Body, Depends, FastAPI, Header, Query, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.gzip import GZipMiddleware
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field, field_validator

from . import __doc__ as ABOUT
from .db import DB
from .market import Market
from .needs import Needs
from .places import CURRENCY, Places, Unavailable, clean
from .service import Refused, Service
from .views import Views

log = logging.getLogger("teamprice.api")
Money = Annotated[int, Field(ge=0, le=10**13)]
Price = Annotated[int, Field(gt=0, le=10**13)]
Text = Annotated[str, Field(max_length=500)]
TeamId = Annotated[str, Field(pattern=r"^[a-z0-9]{5,12}$")]


class PlaceIn(BaseModel):
    name: str = Field(min_length=1, max_length=60)
    label: str = Field(default="", max_length=160)
    cc: str = Field(pattern=r"^[A-Z]{2}$")
    lat: float = Field(ge=-90, le=90)
    lon: float = Field(ge=-180, le=180)

    @field_validator("cc")
    @classmethod
    def known(cls, v: str) -> str:
        if v not in CURRENCY:
            raise ValueError("unknown country")
        return v

    def out(self) -> dict:
        return {"name": clean(self.name), "label": clean(self.label, 160), "cc": self.cc, "currency": CURRENCY[self.cc], "lat": round(self.lat, 2), "lon": round(self.lon, 2)}


class PersonIn(BaseModel):
    name: str = Field(min_length=1, max_length=40)
    lang: str = Field(default="en", pattern=r"^[a-z]{2,3}$")
    place: PlaceIn | None = None
    accept_rules: Literal[True]


class PersonChange(BaseModel):
    name: str | None = Field(default=None, max_length=40)
    lang: str | None = Field(default=None, pattern=r"^[a-z]{2,3}$")
    place: PlaceIn | None = None


class TeamIn(BaseModel):
    code: str | None = Field(default=None, max_length=80)
    title: str = Field(default="", max_length=80)
    details: str = Field(default="", max_length=300)
    theme: str = Field(default="home", max_length=20)
    kind: Literal["goods", "service", "monthly"] = "goods"
    unit: str = Field(default="piece", max_length=12)
    size: str = Field(default="1", max_length=10)
    qty: int = Field(default=1, ge=1, le=500)
    alone_minor: Price | None = None
    want_minor: Price | None = None
    goal: int = Field(default=20, ge=2, le=1000)
    reach_km: Literal[0, 2, 5, 10, 25, 50, 100] = 5
    hours: int = Field(default=72, ge=1, le=24 * 21)
    private: bool = False
    place: PlaceIn
    copied_from: TeamId | None = None


class JoinIn(BaseModel):
    qty: int = Field(default=1, ge=1, le=500)
    alone_minor: Price | None = None
    want_minor: Price | None = None


class OfferIn(BaseModel):
    tiers: list[tuple[Annotated[int, Field(ge=1, le=100_000)], Price]] = Field(min_length=1, max_length=8)
    fees: list[tuple[Annotated[str, Field(max_length=60)], Money, Literal["unit", "person", "team"]]] = Field(default_factory=list, max_length=6)
    includes: Text = ""
    slots: list[Annotated[str, Field(max_length=60)]] = Field(default_factory=list, max_length=8)
    pay_when: Literal["after", "delivery", "monthly", "before"] = "after"
    min_qty: int = Field(default=1, ge=1, le=100_000)
    max_qty: int | None = Field(default=None, ge=1, le=1_000_000)
    max_cut: Money = 0


class UsualIn(OfferIn):
    code: str = Field(max_length=80)
    unit: str = Field(max_length=12)
    size: str = Field(max_length=10)


class AnswerIn(BaseModel):
    yes: bool
    most_minor: Price | None = None
    slot: str = Field(default="", max_length=60)
    contact: str = Field(default="", max_length=250)


class ShopIn(BaseModel):
    name: str = Field(min_length=2, max_length=80)
    about: Text = ""
    phone: str = Field(min_length=6, max_length=25)
    kinds: list[str] = Field(min_length=1, max_length=25)
    place: PlaceIn
    reach_km: Literal[0, 2, 5, 10, 25, 50, 100] = 10


class Limits:
    """How often one person or one address may do something. Kept in memory: enough to stop a runaway script."""

    def __init__(self, on: bool = True):
        self.on, self._seen, self._lock = on, defaultdict(deque), threading.Lock()

    def check(self, who: str, what: str, most: int, seconds: int, add: bool = True) -> None:
        """add=False: only look whether the limit is reached already."""
        if not self.on:
            return
        now, key = time.monotonic(), (who, what)
        with self._lock:
            if len(self._seen) > 50_000:
                self._seen.clear()
            times = self._seen[key]
            while times and now - times[0] > seconds:
                times.popleft()
            if len(times) >= most:
                raise Refused("slow_down", 429)
            if add:
                times.append(now)


PUSH_HOSTS = re.compile(r"^https://(?:fcm\.googleapis\.com|[\w.-]+\.push\.services\.mozilla\.com|[\w.-]+\.push\.apple\.com|[\w.-]+\.notify\.windows\.com)/\S+$")


class Guard:
    """Whatever goes wrong inside, the phone gets an answer it can read. Without this a fault would leave without the CORS headers, and look like no internet."""

    def __init__(self, app):
        self.app = app

    async def __call__(self, scope, receive, send):
        begun = False

        async def out(message):
            nonlocal begun
            begun = True
            await send(message)
        try:
            await self.app(scope, receive, out)
        except Exception as e:
            if scope["type"] != "http" or begun:
                raise
            log.exception("fault: %s %s", scope["method"], scope["path"])
            await JSONResponse({"error": "server"}, status_code=500)(scope, receive, send)


def create_app(db: DB | None = None, places: Places | None = None, market: Market | None = None, needs: Needs | None = None, clock=time.time, limits: bool = True,
               background: bool = False) -> FastAPI:
    url = os.environ.get("DATABASE_URL", "").strip()
    lasting = url.startswith("postgres")
    db = db or DB(url or os.environ.get("TEAMPRICE_DB", ""))
    needs, places = needs or Needs(), places or Places()
    try:
        from .push import Push
        push = Push(db)
    except Exception as e:  # the app works without phone messages
        log.error("push is off: %s", type(e).__name__)
        push = None
    service = Service(db, needs, clock, push)
    views, market, limit = Views(service), market or Market(db), Limits(limits)

    app = FastAPI(title="Team Price", description=ABOUT, version="1.0.1")
    app.add_middleware(Guard)
    app.add_middleware(GZipMiddleware, minimum_size=800)
    app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_methods=["GET", "POST", "PUT", "DELETE"], allow_headers=["Content-Type", "Authorization", "X-Admin"], max_age=86400)
    app.state.service, app.state.views, app.state.db = service, views, db

    @app.exception_handler(Refused)
    def refused(_: Request, e: Refused):
        return JSONResponse({"error": e.code, **e.more}, status_code=e.status)

    @app.exception_handler(RequestValidationError)
    def not_possible(_: Request, e: RequestValidationError):
        """Which field and why, but not what was in it: that can be something no answer can carry, or something private."""
        return JSONResponse({"error": "check_input", "detail": [{"loc": [str(x) for x in d["loc"]], "type": d["type"], "msg": d["msg"]} for d in e.errors()]}, status_code=422)

    def odd(_: Request, e: Exception):
        """Text no database can store: half an emoji, a zero byte, a number without end."""
        log.warning("odd input: %s", type(e).__name__)
        return JSONResponse({"error": "check_input"}, status_code=422)

    def away(_: Request, e: Exception):
        log.error("database: %s", type(e).__name__)
        return JSONResponse({"error": "no_answer"}, status_code=503)
    app.add_exception_handler(UnicodeEncodeError, odd)
    app.add_exception_handler(OverflowError, odd)
    if db.postgres:
        import psycopg
        app.add_exception_handler(psycopg.DataError, odd)
        app.add_exception_handler(psycopg.OperationalError, away)

    def address(request: Request) -> str:
        """The visitor's address. Render's doorkeeper (Cloudflare) writes it into cf-connecting-ip itself; the first part of
        x-forwarded-for can be made up by the visitor, so it only counts when there is nothing better."""
        h = request.headers
        return (h.get("cf-connecting-ip") or h.get("x-forwarded-for") or (request.client.host if request.client else "")).split(",")[0].strip()

    def anybody(authorization: Annotated[str, Header()] = "") -> dict | None:
        token = authorization.removeprefix("Bearer ").strip()
        return service.person(token) if token.startswith("tp_") else None

    def somebody(person: Annotated[dict | None, Depends(anybody)]) -> str:
        if not person or person["status"] != "ok":
            raise Refused("sign_in", 401)
        return person["id"]

    Me = Annotated[str, Depends(somebody)]
    Maybe = Annotated[dict | None, Depends(anybody)]

    # ---------------------------------------------------------------- general
    @app.get("/health")
    async def health() -> dict:  # async: it also answers while every other question waits for the database
        return {"ok": True, "version": app.version, "things": len(needs.things), "lasting": lasting, "push": push is not None, "online_prices": market.on}

    @app.get("/v1/start")
    def start(cc: str = Query(default="", max_length=2)) -> dict:
        return {"numbers": views.numbers(cc.upper() or None), "push_key": push.public if push else None, "lasting": lasting, "online_prices": market.on}

    @app.post("/v1/tick")
    def tick() -> dict:
        return {"done": service.tick()}

    @app.get("/v1/places")
    def find_place(request: Request, q: str = Query(min_length=2, max_length=100), lang: str = Query(default="en", max_length=8)) -> list[dict]:
        limit.check(address(request), "places", 120, 600)
        try:
            return places.search(q, lang)
        except Unavailable:
            raise Refused("places_busy", 503)

    @app.get("/v1/places/near")
    def place_here(request: Request, lat: float = Query(ge=-90, le=90), lon: float = Query(ge=-180, le=180), lang: str = Query(default="en", max_length=8)) -> dict:
        limit.check(address(request), "places", 120, 600)
        try:
            found = places.near(lat, lon, lang)
        except Unavailable:
            raise Refused("places_busy", 503)
        if not found:
            raise Refused("no_place", 404)
        return found

    @app.get("/v1/understand")
    def understand(request: Request, text: str = Query(min_length=1, max_length=400), cc: str = Query(pattern=r"^[A-Z]{2}$"), tz: int = Query(default=0, ge=-840, le=840)) -> list[dict]:
        limit.check(address(request), "understand", 200, 600)
        currency = CURRENCY.get(cc, "USD")
        if not needs.allowed(text):
            raise Refused("not_here", 422)
        out = needs.understand(text, currency, service.now(), tz)
        for n in out:
            usual = needs.usual(n["code"], n["unit"], n["size"], cc, currency)
            n["usual"] = vars(usual) if usual else None
        return out

    @app.get("/v1/things/{code}")
    def thing(code: str, cc: str = Query(pattern=r"^[A-Z]{2}$"), unit: str = Query(default="", max_length=12), size: str = Query(default="", pattern=r"^(\d{1,6}(\.\d{1,3})?)?$"),
              count: int | None = Query(default=None, ge=1, le=99_999)) -> dict:
        """What is known about one thing. With count: that many of it, as the right size and number."""
        found = needs.thing(code)
        if not found:
            raise Refused("gone", 404)
        unit, size, sizes, qty = unit or found.unit, size or found.sizes[0], found.sizes, 1
        if count:
            unit, size, sizes, qty = needs.counted(found, count)
        usual = needs.usual(code, unit, size, cc, CURRENCY.get(cc, "USD"))
        return {"code": code, "title": found.title, "names": found.names, "kind": found.kind, "theme": found.theme, "unit": unit, "size": size, "sizes": sizes, "qty": qty,
                "usual": vars(usual) if usual else None}

    @app.get("/v1/suggest")
    def suggest(q: str = Query(min_length=1, max_length=60), lang: str = Query(default="en", max_length=8)) -> list[dict]:
        return needs.suggest(q, lang)

    # ---------------------------------------------------------------- people
    @app.post("/v1/me")
    def register(body: PersonIn, request: Request) -> dict:
        limit.check(address(request), "register", 40, 3600)
        made = service.register(body.name, body.lang, body.place.out() if body.place else None)
        return {**made, "me": service.me(made["id"])}

    @app.post("/v1/recover")
    def recover(request: Request, code: str = Body(embed=True, min_length=10, max_length=40)) -> dict:
        limit.check(address(request), "recover", 10, 3600)
        made = service.recover(code)
        return {**made, "me": service.me(made["id"])}

    @app.get("/v1/me")
    def me(pid: Me) -> dict:
        return service.me(pid)

    @app.put("/v1/me")
    def change_me(body: PersonChange, pid: Me) -> dict:
        return service.change_me(pid, body.name, body.lang, body.place.out() if body.place else None)

    @app.delete("/v1/me")
    def delete_me(pid: Me) -> dict:
        service.delete_me(pid)
        return {"ok": True}

    @app.get("/v1/news")
    def news(pid: Me) -> list[dict]:
        return views.news(pid)

    @app.post("/v1/news/read")
    def read_news(pid: Me, team: str | None = Body(default=None, embed=True, max_length=12)) -> dict:
        views.read_news(pid, team)
        return {"ok": True}

    @app.get("/v1/mine")
    def mine(pid: Me) -> dict:
        return views.mine(pid)

    @app.get("/v1/saved")
    def saved(pid: Me) -> dict:
        return views.saved(pid)

    @app.post("/v1/push")
    def subscribe(pid: Me, endpoint: Annotated[str, Body(max_length=1000)], p256dh: Annotated[str, Body(pattern=r"^[\w-]{80,100}=*$")],
                  auth: Annotated[str, Body(pattern=r"^[\w-]{16,40}=*$")]) -> dict:
        if not PUSH_HOSTS.match(endpoint):  # the server writes only to the browsers' own message services
            raise Refused("push_host", 422)
        with db.tx() as t:
            t.run("INSERT INTO push (endpoint, person_id, keys, at) VALUES (?, ?, ?, ?) ON CONFLICT (endpoint) DO UPDATE SET person_id = excluded.person_id, keys = excluded.keys, "
                  "at = excluded.at", endpoint, pid, json.dumps({"p256dh": p256dh, "auth": auth}), service.now())
            t.run("DELETE FROM push WHERE person_id = ? AND endpoint NOT IN (SELECT endpoint FROM push WHERE person_id = ? ORDER BY at DESC, endpoint LIMIT 5)", pid, pid)
        return {"ok": True}

    @app.delete("/v1/push")
    def unsubscribe(pid: Me) -> dict:
        with db.tx() as t:
            t.run("DELETE FROM push WHERE person_id = ?", pid)
        return {"ok": True}

    @app.post("/v1/watches")
    def watch(pid: Me, place: PlaceIn, code: str | None = Body(default=None, max_length=80), title: str = Body(default="", max_length=80), theme: str = Body(default="home", max_length=20),
              reach_km: int = Body(default=10, ge=0, le=100)) -> dict:
        return {"id": service.watch(pid, code, title, theme, place.out(), reach_km)}

    @app.delete("/v1/watches/{wid}")
    def unwatch(wid: str, pid: Me) -> dict:
        service.unwatch(pid, wid)
        return {"ok": True}

    # ---------------------------------------------------------------- teams
    @app.get("/v1/near")
    def near(person: Maybe, lat: float = Query(ge=-90, le=90), lon: float = Query(ge=-180, le=180), cc: str = Query(pattern=r"^[A-Z]{2}$"), km: int = Query(default=10, ge=1, le=100),
             code: str | None = Query(default=None, max_length=80), theme: str | None = Query(default=None, max_length=20)) -> list[dict]:
        return views.near(person["id"] if person else None, round(lat, 2), round(lon, 2), cc, km, code, theme)

    @app.post("/v1/teams")
    def start_team(body: TeamIn, pid: Me) -> dict:
        limit.check(pid, "start", 15, 86400)
        values = body.model_dump(exclude={"place"})
        tid = service.start_team(pid, place=body.place.out(), **values)
        return views.team(pid, tid)

    @app.get("/v1/teams/{tid}")
    def team(tid: TeamId, person: Maybe, v: int | None = None) -> dict:
        return views.team(person["id"] if person else None, tid, v)

    def act(what, pid: str, tid: str, *args, **more) -> dict:
        what(pid, tid, *args, **more)
        return views.team(pid, tid)

    @app.post("/v1/teams/{tid}/join")
    def join(tid: TeamId, body: JoinIn, pid: Me) -> dict:
        limit.check(pid, "join", 60, 3600)
        return act(service.join, pid, tid, body.qty, body.alone_minor, body.want_minor)

    @app.post("/v1/teams/{tid}/leave")
    def leave(tid: TeamId, pid: Me) -> dict:
        return act(service.leave, pid, tid)

    @app.post("/v1/teams/{tid}/vote")
    def vote(tid: TeamId, pid: Me, offer: str | None = Body(default=None, embed=True, max_length=20)) -> dict:
        return act(service.vote, pid, tid, offer)

    @app.post("/v1/teams/{tid}/close")
    def close(tid: TeamId, pid: Me) -> dict:
        return act(service.close_now, pid, tid)

    @app.post("/v1/teams/{tid}/cancel")
    def cancel(tid: TeamId, pid: Me) -> dict:
        return act(service.cancel, pid, tid)

    @app.post("/v1/teams/{tid}/answer")
    def answer(tid: TeamId, body: AnswerIn, pid: Me) -> dict:
        return act(service.answer, pid, tid, body.yes, body.most_minor, body.slot, body.contact)

    @app.post("/v1/teams/{tid}/say")
    def say(tid: TeamId, pid: Me, text: Annotated[str, Body(embed=True, min_length=1, max_length=500)]) -> dict:
        limit.check(pid, "say", 30, 600)
        return act(service.say, pid, tid, text)

    @app.get("/v1/teams/{tid}/contact")
    def contact(tid: TeamId, pid: Me) -> dict:
        return views.contact(pid, tid)

    @app.post("/v1/teams/{tid}/review")
    def review(tid: TeamId, pid: Me, stars: int = Body(ge=1, le=5), as_agreed: bool = Body(), words: str = Body(default="", max_length=400)) -> dict:
        return act(service.review, pid, tid, stars, as_agreed, words)

    @app.post("/v1/teams/{tid}/repeat")
    def repeat(tid: TeamId, pid: Me, days: int = Body(embed=True, ge=0, le=400)) -> dict:
        return act(service.repeat, pid, tid, days)

    @app.post("/v1/teams/{tid}/asked")
    def asked(tid: TeamId, pid: Me, key: str = Body(max_length=40), name: str = Body(max_length=100), how: Literal["whatsapp", "call", "sms", "email", "website", "visit"] = Body(default="whatsapp")) -> dict:
        return act(service.asked, pid, tid, key, name, how)

    @app.get("/v1/teams/{tid}/online")
    def online(tid: TeamId, pid: Me) -> dict:
        """What the thing costs on the internet, with links, from the first app's price search."""
        limit.check(pid, "online", 12, 3600)
        with db.tx() as t:
            row = t.one("SELECT * FROM teams WHERE id = ? AND state <> 'hidden'", tid)
        if not row:
            raise Refused("no_team", 404)
        usual = needs.usual(row["item_code"], row["unit"], row["size"], row["cc"], row["currency"])
        return market.look(row, usual, service.now())

    @app.get("/v1/online")
    def online_price(request: Request, title: str = Query(min_length=2, max_length=60), details: str = Query(default="", max_length=200), code: str | None = Query(default=None, max_length=80),
                     unit: str = Query(max_length=12), size: str = Query(pattern=r"^\d{1,6}(\.\d{1,3})?$"), cc: str = Query(pattern=r"^[A-Z]{2}$")) -> dict:
        """The same search without a team, for the price check in the tools."""
        limit.check(address(request), "online", 12, 3600)
        if not needs.allowed(title, details):
            raise Refused("not_here", 422)
        currency = CURRENCY.get(cc, "USD")
        asked = {"title": clean(title, 60), "details": clean(details, 200), "item_code": code if needs.thing(code) else None, "unit": unit, "size": size, "cc": cc, "currency": currency}
        return market.look(asked, needs.usual(code, unit, size, cc, currency), service.now())

    @app.post("/v1/report")
    def report(pid: Me, kind: Literal["message", "team", "shop"] = Body(), target: str = Body(max_length=40), why: str = Body(default="", max_length=300)) -> dict:
        limit.check(pid, "report", 20, 86400)
        service.report(pid, kind, target, why)
        return {"ok": True}

    @app.post("/v1/teams/{tid}/block")
    def block(tid: TeamId, pid: Me, member: str = Body(max_length=12), on: bool = Body(default=True)) -> dict:
        return act(service.block, pid, tid, member, on)

    # ---------------------------------------------------------------- shops
    @app.put("/v1/shop")
    def save_shop(body: ShopIn, pid: Me) -> dict:
        limit.check(pid, "shop", 20, 86400)
        return service.save_shop(pid, name=body.name, about=body.about, phone=body.phone, kinds=body.kinds, place=body.place.out(), reach_km=body.reach_km)

    @app.delete("/v1/shop")
    def close_shop(pid: Me) -> dict:
        service.close_shop(pid)
        return {"ok": True}

    @app.get("/v1/shop")
    def shop_teams(pid: Me) -> dict:
        return views.shop_teams(pid)

    @app.get("/v1/shops/{sid}")
    def shop(sid: str) -> dict:
        return views.shop(sid)

    @app.put("/v1/teams/{tid}/offer")
    def put_offer(tid: TeamId, body: OfferIn, pid: Me) -> dict:
        limit.check(pid, "offer", 120, 3600)
        return act(service.put_offer, pid, tid, body.model_dump())

    @app.delete("/v1/teams/{tid}/offer")
    def withdraw(tid: TeamId, pid: Me) -> dict:
        return act(service.withdraw, pid, tid)

    @app.post("/v1/teams/{tid}/served")
    def served(tid: TeamId, pid: Me, code: str = Body(embed=True, max_length=8)) -> dict:
        limit.check(pid, f"wrong-{tid}", 30, 86400, add=False)  # a shop cannot try all codes
        try:
            who = service.served(pid, tid, code)
        except Refused as e:
            if e.code == "wrong_code":
                limit.check(pid, f"wrong-{tid}", 30, 86400)
            raise
        return {"who": who, "team": views.team(pid, tid)}

    @app.post("/v1/teams/{tid}/missed")
    def missed(tid: TeamId, pid: Me, member: str = Body(embed=True, max_length=12)) -> dict:
        return act(service.missed, pid, tid, member)

    @app.post("/v1/shop/usual")
    def save_usual(body: UsualIn, pid: Me) -> dict:
        service.save_usual(pid, body.code, body.unit, body.size, body.model_dump(exclude={"code", "unit", "size"}))
        return views.shop_teams(pid)

    @app.delete("/v1/shop/usual/{sid}")
    def drop_usual(sid: str, pid: Me) -> dict:
        service.drop_usual(pid, sid)
        return views.shop_teams(pid)

    # ---------------------------------------------------------------- the owner of the app
    def owner(request: Request, x_admin: Annotated[str, Header()] = "") -> None:
        limit.check(address(request), "admin", 60, 600)
        key = os.environ.get("ADMIN_KEY", "")
        if len(key) < 16 or not hmac.compare_digest(key.encode(), x_admin.encode()):
            raise Refused("not_owner", 403)

    @app.get("/v1/admin/reports", dependencies=[Depends(owner)])
    def reports() -> list[dict]:
        return service.reports()

    @app.post("/v1/admin/judge", dependencies=[Depends(owner)])
    def judge(kind: Literal["message", "team", "shop"] = Body(), target: str = Body(max_length=40), keep: bool = Body()) -> dict:
        service.judge(kind, target, keep)
        return {"ok": True}

    if background:
        def every_minute():
            while True:
                time.sleep(60)
                try:
                    if service.wanted():
                        service.tick()
                except Exception as e:  # also when the database is away: the next minute tries again
                    log.warning("tick: %s", type(e).__name__)
        threading.Thread(target=every_minute, daemon=True, name="tick").start()

    web = Path(__file__).resolve().parent.parent.parent / "web"
    if web.is_dir():  # on your own computer the server also shows the app
        app.mount("/", StaticFiles(directory=web, html=True))
    return app


app = create_app(background=True) if os.environ.get("TEAMPRICE_NO_AUTOCREATE") != "1" else None

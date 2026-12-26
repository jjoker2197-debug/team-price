import os
import sys
from pathlib import Path
from urllib.parse import parse_qsl

os.environ["TEAMPRICE_NO_AUTOCREATE"] = "1"
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

import httpx
import pytest

DELHI = {"name": "Lajpat Nagar", "label": "Delhi, India", "cc": "IN", "lat": 28.57, "lon": 77.24}
NOIDA = {"name": "Noida", "label": "Uttar Pradesh, India", "cc": "IN", "lat": 28.57, "lon": 77.32}   # 8 km east
MUMBAI = {"name": "Andheri", "label": "Mumbai, India", "cc": "IN", "lat": 19.12, "lon": 72.85}
LONDON = {"name": "Brixton", "label": "London, United Kingdom", "cc": "GB", "lat": 51.46, "lon": -0.11}


class Clock:
    def __init__(self):
        self.t = 1_798_300_000

    def __call__(self):
        return self.t

    def on(self, hours=0, seconds=0):
        self.t += int(hours * 3600 + seconds)


class World:
    """The whole app with a clock we can turn, and short words for what people do."""

    def __init__(self, app, clock):
        from fastapi.testclient import TestClient
        self.app, self.clock, self.http = app, clock, TestClient(app)

    def call(self, method, path, who=None, status=200, **more):
        head = {"Authorization": f"Bearer {who}"} if who else {}
        if method == "POST" and "?" in path and "json" not in more:  # short to write here; the app itself sends it in the body
            path, _, rest = path.partition("?")
            more["json"] = dict(parse_qsl(rest))
        r = self.http.request(method, path, headers={**head, **more.pop("headers", {})}, **more)
        assert r.status_code == status, (method, path, r.status_code, r.text[:400])
        return r.json()

    def person(self, name="Asha", place=DELHI):
        return self.call("POST", "/v1/me", json={"name": name, "place": place, "accept_rules": True})["token"]

    def shop(self, name, kinds=("appliance",), place=DELHI, reach=10, phone="+911234567890"):
        who = self.person(name + " owner", place)
        self.call("PUT", "/v1/shop", who, json={"name": name, "phone": phone, "kinds": list(kinds), "place": place, "reach_km": reach})
        return who

    def start(self, who, code="T-ac-service", place=DELHI, **more):
        return self.call("POST", "/v1/teams", who, json={"code": code, "unit": "job", "size": "1", "place": place, **more})

    def join(self, who, tid, status=200, **more):
        return self.call("POST", f"/v1/teams/{tid}/join", who, status, json=more)

    def offer(self, who, tid, tiers, status=200, **more):
        return self.call("PUT", f"/v1/teams/{tid}/offer", who, status, json={"tiers": tiers, **more})

    def team(self, who, tid, status=200):
        return self.call("GET", f"/v1/teams/{tid}", who, status)

    def answer(self, who, tid, yes=True, status=200, **more):
        return self.call("POST", f"/v1/teams/{tid}/answer", who, status, json={"yes": yes, **more})

    def news(self, who):
        return [n["kind"] for n in self.call("GET", "/v1/news", who)]


@pytest.fixture(scope="session")
def postgres():
    """A real PostgreSQL for the same tests, when TEST_POSTGRES says where, or pgserver is installed and it says 'pgserver'."""
    where = os.environ.get("TEST_POSTGRES", "")
    if where == "pgserver":
        import tempfile
        import pgserver
        server = pgserver.get_server(tempfile.mkdtemp(prefix="pg"), cleanup_mode="stop")
        yield server.get_uri()
        server.cleanup()
    else:
        yield where


@pytest.fixture(scope="session")
def things():
    from teamprice.needs import Needs
    return Needs()


@pytest.fixture
def world(postgres, things):
    from teamprice.api import create_app
    from teamprice.db import DB
    from teamprice.market import Market
    from teamprice.places import Places
    from teamprice.shops import Finder
    if postgres:
        import psycopg
        with psycopg.connect(postgres, autocommit=True) as c:
            c.execute("DROP SCHEMA public CASCADE; CREATE SCHEMA public")
    db, clock = DB(postgres), Clock()
    nowhere = httpx.Client(transport=httpx.MockTransport(lambda r: httpx.Response(503)))  # no test ever leaves this computer
    app = create_app(db=db, needs=things, clock=clock, limits=False, places=Places(nowhere), finder=Finder(db, nowhere), market=Market(db, "", nowhere))
    yield World(app, clock)
    db.close()

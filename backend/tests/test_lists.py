"""What the short lists say, what a shop sees, messages for the phone, and prices from the internet."""

import json

import httpx
from test_teams import fill

from teamprice.market import Market


def test_lists_after_the_deal(world):
    w = world
    meera, corner = w.person("Meera"), None
    tid = w.start(meera, goal=5)["id"]
    corner = w.shop("Corner Nine")
    w.offer(corner, tid, [[1, 60000], [3, 50001]], fees=[["Visit", 10000, "team"]])
    a, b = fill(w, tid, 2)
    row = w.call("GET", "/v1/mine", meera)["now"][0]
    assert (row["state"], row["people"], row["offers"], row["one"]) == ("open", 3, 1, 53335)  # 160003 / 3, rounded up
    w.clock.on(73)
    for p in (meera, a, b):
        t = w.team(p, tid)
        w.answer(p, tid, most_minor=t["me"]["choices"][-1]["pay"])
    row = w.call("GET", "/v1/mine", meera)["now"][0]
    pays = [w.call("GET", "/v1/mine", p)["now"][0]["me"]["pay_minor"] for p in (meera, a, b)]
    assert (row["state"], row["people"], row["offers"], row["one"]) == ("booked", 3, 1, 53335) and sum(pays) == 160003 and max(pays) == 53335
    # One cancels: the others keep their price, and the list says how many are left.
    w.call("POST", f"/v1/teams/{tid}/leave", b)
    row = w.call("GET", "/v1/mine", meera)["now"][0]
    assert (row["people"], row["one"], row["me"]["pay_minor"]) == (2, 53335, pays[0])
    mine = w.call("GET", "/v1/shop", corner)["offered"][0]
    assert (mine["people"], mine["to_serve"], mine["one"]) == (2, 2, 53335)


def test_a_shop_sees_the_team_as_it_is(world):
    w = world
    tid = w.start(w.person("Meera"))["id"]
    fill(w, tid, 1)
    corner, other = w.shop("Corner Nine"), w.person("Zoya")
    seen = w.offer(corner, tid, [[1, 175000], [5, 159950]], fees=[["Delivery", 10100, "team"]])
    o = seen["offers"][0]
    assert (o["total"], o["mine"], seen["qty"]) == (360100, 180050, 2)  # two people, not three
    o = w.team(other, tid)["offers"][0]  # somebody who may join sees the price with them in it
    assert (o["total"], o["mine"]) == (535100, 178366) or (o["total"], o["mine"]) == (535100, 178367)


def test_messages_say_how_money_is_written(world):
    w = world
    meera = w.person("Meera")
    tid = w.start(meera)["id"]
    w.offer(w.shop("Corner Nine"), tid, [[1, 60000]])
    news = w.call("GET", "/v1/news", meera)
    assert news and all(n["exp"] == 2 for n in news)


ANSWER = {"lines": [{"basis": {"kind": "live", "sources": [{"source": "shop.example", "url": "https://shop.example/rice"}, {"source": "bad", "url": "javascript:alert(1)"}]}, "fair": {"low": 120000, "high": 180000}}]}


def ask(world, answer, status=200):
    """The app with a stand-in for the first app's price search."""
    asked = []
    def reply(request):
        asked.append(json.loads(request.content))
        return httpx.Response(status, json=answer)
    http = httpx.Client(transport=httpx.MockTransport(reply))
    from teamprice.db import DB
    db = DB("")
    return Market(db, "https://prices.example", http), asked, db


TEAM = {"title": "Rice", "details": "Basmati", "item_code": "T-rice", "unit": "kg", "size": "25", "cc": "IN", "currency": "INR"}


def test_prices_from_the_internet(world, things):
    usual = things.usual("T-rice", "kg", "25", "IN", "INR")
    market, asked, db = ask(world, ANSWER)
    got = market.look(TEAM, usual, 1000)["found"]
    assert (got["low"], got["high"]) == (120000, 180000) and [s["url"] for s in got["sources"]] == ["https://shop.example/rice"]
    assert "Rice" in asked[0]["lines"][0]["description"] and "25" in asked[0]["lines"][0]["description"] and asked[0]["region_id"] == "geo:country:IN"
    assert asked[0]["lines"][0]["description"] == "Rice Basmati 25 kg"
    market.look(TEAM, usual, 2000)
    assert len(asked) == 1  # kept for a week
    db.close()
    # An estimate, a price far away from everything known, no source, or no answer: nothing is shown.
    for change in ({"basis": {**ANSWER["lines"][0]["basis"], "kind": "estimate"}}, {"fair": {"low": 900, "high": 1500}}, {"basis": {"kind": "live", "sources": []}}):
        market, _, db = ask(world, {"lines": [{**ANSWER["lines"][0], **change}]})
        assert market.look(TEAM, usual, 1000) == {"found": None}, change
        db.close()
    market, _, db = ask(world, {}, 503)
    assert market.look(TEAM, usual, 1000) == {"found": None, "asleep": True}
    db.close()


def test_price_check_without_a_team(world):
    w = world
    assert w.call("GET", "/v1/online?title=Rice&unit=kg&size=25&cc=IN")["found"] is None  # switched off here
    for bad in ("title=R&unit=kg&size=25&cc=IN", "title=Rice&unit=kg&size=-1&cc=IN", "title=Rice&unit=kg&size=25&cc=india", "title=Heroin&unit=g&size=1&cc=IN"):
        w.call("GET", "/v1/online?" + bad, status=422)

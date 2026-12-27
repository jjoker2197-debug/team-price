"""Many people doing random things, also at the same moment. Whatever happens, the money must add up."""

import random
import threading

import pytest

from teamprice import deal
from teamprice.service import GRACE, Refused, _hash, _offer

PLACE = {"name": "X", "label": "", "cc": "IN", "currency": "INR", "lat": 28.57, "lon": 77.24}


def check(world, tid, lowest):
    with world.app.state.db.tx() as t:
        team = t.one("SELECT * FROM teams WHERE id = ?", tid)
        rows = t.all("SELECT * FROM offers WHERE team_id = ?", tid)
        for r in rows:
            o = _offer(r)
            assert deal.problem(o) is None and 0 <= o.cut <= o.max_cut
            now = deal.unit_price(o, 1)
            if r["state"] == "open" and world.clock.t - r["created_at"] > GRACE:  # before that a shop may correct a mistake
                assert now <= lowest.get(r["id"], now)
                lowest[r["id"]] = now
        booked = t.all("SELECT * FROM members WHERE team_id = ? AND state = 'booked'", tid)
        took_part = t.all("SELECT * FROM members WHERE team_id = ? AND state IN ('booked','gave_up')", tid)
        if team["state"] in ("booked", "done"):
            won = _offer(next(r for r in rows if r["id"] == team["winner"]))
            assert sum(m["pay_minor"] for m in took_part) == deal.total(won, sum(m["qty"] for m in took_part), len(took_part))
            assert all(m["pay_minor"] <= m["most_minor"] for m in booked) and len({m["code"] for m in booked}) == len(booked)
        else:
            assert not booked
        return team


@pytest.mark.parametrize("seed", range(24))
def test_random_days(world, seed):
    r, s, clock = random.Random(seed), world.app.state.service, world.clock
    people = [s.register(f"P{i}", "en", PLACE)["id"] for i in range(12)]
    owners = [s.register(f"S{i}", "en", PLACE)["id"] for i in range(5)]
    for i, o in enumerate(owners):
        s.save_shop(o, name=f"Shop {i}", about="", phone="+91123456789", kinds=["appliance"], place=PLACE, reach_km=10)
    tid = s.start_team(people[0], code="T-ac-service", unit="job", size="1", place=PLACE, hours=48, goal=8)
    lowest: dict = {}

    def offer():
        prices = sorted((r.randint(300, 900) * 100 + r.choice([0, 0, 50, 99]) for _ in range(r.randint(1, 4))), reverse=True)
        steps = [1, *sorted(r.sample(range(2, 25), len(prices) - 1))]
        fees = [("Visit", r.randint(1, 9000), r.choice(["unit", "person", "team"]))] if r.random() < .5 else []
        return {"tiers": list(zip(steps, prices)), "fees": fees, "max_cut": r.randint(0, prices[-1] // 2), "min_qty": r.choice([1, 1, 3, 6]), "max_qty": r.choice([None, None, 10]),
                "slots": r.choice([[], ["Sat", "Sun"]])}

    acts = {
        "join": lambda: s.join(r.choice(people), tid, r.randint(1, 4), r.choice([None, 69900])), "leave": lambda: s.leave(r.choice(people), tid),
        "offer": lambda: s.put_offer(r.choice(owners), tid, offer()), "withdraw": lambda: s.withdraw(r.choice(owners), tid),
        "vote": lambda: s.vote(r.choice(people), tid, r.choice(list(lowest) or [None])), "say": lambda: s.say(r.choice(people + owners), tid, "hello"),
        "yes": lambda: s.answer(r.choice(people), tid, True, r.choice([None, 50000, 300000]), r.choice(["", "Sat"])), "no": lambda: s.answer(r.choice(people), tid, False),
        "time": lambda: clock.on(r.choice([0.1, 1, 6])), "close": lambda: s.close_now(people[0], tid)}
    weights = {"join": 9, "leave": 2, "offer": 7, "withdraw": 1, "vote": 3, "say": 1, "yes": 14, "no": 1, "time": 4, "close": .4}
    done = 0
    for _ in range(110):
        try:
            acts[r.choices(list(acts), [weights[a] for a in acts])[0]]()
            done += 1
        except Refused:
            pass
        team = check(world, tid, lowest)
        for who in (r.choice(people), r.choice(owners), None):
            v = world.app.state.views.team(who, tid)
            for o in v["offers"]:
                assert o["total"] >= 0 and "max_cut" not in o
            if v["state"] == "open" and v["offers"] and v["people"]:
                totals = [o["total"] for o in v["offers"] if o["fits"]]
                assert not totals or v["in_it"] is False or totals == sorted(totals)
    for _ in range(2):  # the time to answer starts when the end is noticed, so nobody loses a part of their 24 hours
        clock.on(100)
        s.tick()
    for p in people:
        world.app.state.views.mine(p); world.app.state.views.saved(p)
    assert check(world, tid, lowest)["state"] in ("booked", "failed", "cancelled", "done") and done > 5


def test_everybody_at_once(world):
    """Twelve people say yes in the same moment to a shop that can take five."""
    s, w = world.app.state.service, world
    people = [s.register(f"P{i}", "en", PLACE)["id"] for i in range(12)]
    owner = s.register("S", "en", PLACE)["id"]
    s.save_shop(owner, name="Shop", about="", phone="+91123456789", kinds=["appliance"], place=PLACE, reach_km=10)
    tid = s.start_team(people[0], code="T-ac-service", unit="job", size="1", place=PLACE)
    failed = []

    def run(what):
        def go(p):
            try:
                what(p)
            except Refused as e:
                failed.append(e.code)
            except Exception as e:  # noqa: BLE001 - anything else is a real fault
                failed.append(repr(e))
        threads = [threading.Thread(target=go, args=(p,)) for p in people]
        [t.start() for t in threads]; [t.join() for t in threads]

    run(lambda p: s.join(p, tid, 1))
    assert failed == [] and w.app.state.views.team(people[0], tid)["people"] == 12
    s.put_offer(owner, tid, {"tiers": [(1, 50000), (5, 40000)], "max_qty": 5})
    s.close_now(people[0], tid)
    run(lambda p: s.answer(p, tid, True, 60000))
    assert failed == ["shop_full"] * 7
    w.clock.on(25)
    s.tick()
    team = check(w, tid, {})
    assert team["state"] == "booked"


def test_the_same_button_twice_and_lists_at_once(world):
    """The same request in the same moment, and people looking at the same teams in another order: no fault, no waiting for each other."""
    s, v, w = world.app.state.service, world.app.state.views, world
    people = [s.register(f"P{i}", "en", PLACE)["id"] for i in range(6)]
    owner = s.register("S", "en", PLACE)["id"]
    teams = [s.start_team(p, code="T-ac-service", unit="job", size="1", place=PLACE, hours=h) for p, h in zip(people, (1, 1, 1, 48, 48, 48))]
    for i, p in enumerate(people):
        for tid in (teams if i % 2 else teams[::-1]):
            w.clock.on(0, 1)
            s.join(p, tid, 1)
    faults = []

    def at_once(jobs):
        def go(job):
            try:
                job()
            except Refused:
                pass
            except Exception as e:  # noqa: BLE001 - anything else is a real fault
                faults.append(repr(e)[:300])
        threads = [threading.Thread(target=go, args=(j,)) for j in jobs]
        [t.start() for t in threads]; [t.join(30) for t in threads]
        assert not any(t.is_alive() for t in threads) and faults == []

    shop = lambda: s.save_shop(owner, name="Shop", about="", phone="+91123456789", kinds=["appliance"], place=PLACE, reach_km=10)
    at_once([shop] * 5)
    usual = {"tiers": [(1, 50000), (5, 40000)], "max_cut": 100}
    at_once([lambda: s.save_usual(owner, "T-ac-service", "job", "1", dict(usual))] * 4)
    at_once([lambda: s.repeat(people[0], teams[0], 30)] * 4 + [lambda: s.block(people[0], teams[0], _hash(teams[0] + people[1])[:10], True)] * 4
            + [lambda: s.asked(people[0], teams[3], "k", "Cool Air", "call")] * 3)
    w.clock.on(2)  # three teams are due, and everybody opens their list in the same moment
    at_once([lambda p=p: v.mine(p) for p in people] + [lambda: v.shop_teams(owner)] * 3 + [lambda t=t: v.team(people[0], t) for t in teams])
    w.clock.on(60)
    at_once([lambda p=p: v.mine(p) for p in people] + [lambda: v.shop_teams(owner)] * 3 + [lambda: s.delete_me(people[2]), lambda: s.delete_me(owner), s.tick])
    for tid in teams:
        check(w, tid, {})

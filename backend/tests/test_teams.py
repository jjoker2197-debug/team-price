"""The whole way of a team, through the same web addresses the app uses."""

from conftest import DELHI, LONDON, MUMBAI, NOIDA


def fill(w, tid, n, **more):
    people = [w.person(f"P{i}") for i in range(n)]
    for p in people:
        w.join(p, tid, **more)
    return people


def test_a_whole_deal(world):
    w = world
    meera = w.person("Meera")
    t = w.start(meera, alone_minor=69900, goal=5)
    tid = t["id"]
    assert (t["people"], t["qty"], t["state"], t["currency"], t["title"]) == (1, 1, "open", "INR", "AC service")
    assert t["usual"]["basis"] == "real" and t["best"] is None and t["next"] is None
    blue, corner, red = w.shop("Blue Door"), w.shop("Corner Nine"), w.shop("Red Stairs")
    assert w.news(corner) == ["shop_new_team"] or w.news(corner) == []  # the shop opened after the team started
    v = w.offer(blue, tid, [[1, 69900], [3, 60000]], max_cut=5000)
    assert v["shop"]["offer"]["rank"] == 1 and v["shop"]["to_beat"] == {"total": 69900, "one": 69900, "mine": True}
    people = fill(w, tid, 4)
    t = w.team(meera, tid)
    assert t["people"] == 5 and t["offers"][0]["unit"] == 60000 and t["offers"][0]["total"] == 300000 and t["offers"][0]["mine"] == 60000
    assert "goal" in w.news(meera) and "offer" in w.news(meera)

    # Corner Nine may go down to 520; Blue Door can only go down to 550.
    v = w.offer(corner, tid, [[1, 68000], [5, 58000]], max_cut=6000, includes="Full wash, gas check", slots=["Saturday", "Sunday"])
    assert v["shop"]["offer"]["rank"] == 1 and v["shop"]["offer"]["unit"] == 54900 and v["shop"]["offer"]["max_cut"] == 6000 - 3100
    t = w.team(meera, tid)
    assert [o["shop"]["name"] for o in t["offers"]] == ["Corner Nine", "Blue Door"] and [o["unit"] for o in t["offers"]] == [54900, 55000]
    assert "outbid" in w.news(blue) and "cheaper" in w.news(meera)
    # A low headline price with a hidden fee does not win.
    w.offer(red, tid, [[1, 45000]], fees=[["Visit", 13500, "person"]])
    t = w.team(meera, tid)
    assert t["offers"][-1]["shop"]["name"] == "Red Stairs" and t["offers"][-1]["mine"] == 58500
    # what a shop may still cut is its secret
    assert "max_cut" not in str(t["offers"]) and "shop" not in t

    w.clock.on(73)
    t = w.team(meera, tid)
    assert t["state"] == "deciding" and t["best"] == t["offers"][0]["id"] and "decide" in w.news(meera)
    assert "shop_chosen" in w.news(corner) and "shop_not_chosen" in w.news(red)
    w.answer(meera, tid, status=422)  # must pick a day
    w.answer(meera, tid, slot="Saturday", contact="House 4, 98765 43210")
    for p in people[:3]:
        w.answer(p, tid, slot="Sunday", most_minor=70000)
    t = w.answer(people[3], tid, yes=False)
    # 4 of 5 said yes: the price of 5 is gone, so 680 - 31 = 649. Meera only agreed to 549 and is left out; then 3 are left.
    assert t["state"] == "booked"
    assert w.team(meera, tid)["me"]["state"] == "out" and "left_out" in w.news(meera)
    first = w.team(people[0], tid)
    assert first["me"]["pay_minor"] == 64900 and len(first["me"]["code"]) == 4 and first["me"]["normal_minor"] == 58500
    shop = w.team(corner, tid)["shop"]
    assert [c["pay"] for c in shop["customers"]] == [64900] * 3 and shop["offer"]["state"] == "won"
    assert w.call("GET", f"/v1/teams/{tid}/contact", people[0])["phone"] == "+911234567890"
    w.call("GET", f"/v1/teams/{tid}/contact", meera, 403)

    for p in people[:3]:
        code = w.team(p, tid)["me"]["code"]
        w.call("POST", f"/v1/teams/{tid}/served?code={code}", blue, 403)
        w.call("POST", f"/v1/teams/{tid}/served?code={code}", corner)
        w.call("POST", f"/v1/teams/{tid}/served?code={code}", corner, 409)
    assert w.team(people[0], tid)["state"] == "done"
    w.call("POST", f"/v1/teams/{tid}/review?stars=5&as_agreed=true&words=Very%20clean", people[0])
    w.call("POST", f"/v1/teams/{tid}/review?stars=4&as_agreed=true", people[1])
    w.call("POST", f"/v1/teams/{tid}/review?stars=1&as_agreed=false", meera, 403)
    seen = w.team(people[0], tid)["offers"][0]["shop"]
    assert (seen["name"], seen["stars"], seen["reviews"], seen["as_agreed"], seen["served"]) == ("Corner Nine", 4.5, 2, 2, 3)
    assert w.call("GET", "/v1/start")["numbers"] == {"open": 0, "orders": 3, "teams": 1, "saved": {}}  # 649 is not below the 585 anyone could have paid: nothing saved, nothing claimed


def test_savings_are_counted_against_a_real_price(world):
    w = world
    a, b, c = w.person("A"), w.person("B"), w.shop("Shop")
    tid = w.start(a, alone_minor=69900, goal=2)["id"]
    w.join(b, tid, qty=2)
    w.offer(c, tid, [[1, 65000], [3, 50000]], fees=[["Van", 10000, "team"]])
    w.call("POST", f"/v1/teams/{tid}/close", b, 403)
    w.call("POST", f"/v1/teams/{tid}/close", a)
    t = w.team(a, tid)
    assert t["me"]["choices"][0] == {"qty": 3, "pay": 53334 if t["offers"][0]["mine"] == 53334 else t["offers"][0]["mine"]}
    w.answer(a, tid); w.answer(b, tid)
    pays = [w.team(p, tid)["me"]["pay_minor"] for p in (a, b)]
    assert sum(pays) == 160000 and pays in ([53333, 106667], [53334, 106666])
    for p in (a, b):
        w.call("POST", f"/v1/teams/{tid}/served?code={w.team(p, tid)['me']['code']}", c)
    mine = w.call("GET", "/v1/saved", a)
    assert mine["deals"][0]["against"] == "you" and mine["sums"]["INR"]["saved"] == 69900 - pays[0]
    other = w.call("GET", "/v1/saved", b)  # said nothing about their price: compared with the shop's own price for one buyer
    assert other["deals"][0]["against"] == "shops" and other["sums"]["INR"]["saved"] == 2 * 65000 + 10000 - pays[1]
    assert w.call("GET", "/v1/start?cc=in")["numbers"]["saved"] == {"INR": 69900 - pays[0] + 140000 - pays[1]}


def test_prices_only_fall(world):
    w = world
    a, s = w.person(), w.shop("Shop S")
    tid = w.start(a)["id"]
    w.offer(s, tid, [[1, 60000]])
    w.offer(s, tid, [[1, 65000]])                      # a typing mistake may be corrected in the first ten minutes
    w.clock.on(1)
    assert w.offer(s, tid, [[1, 66000]], 409)["error"] == "only_cheaper"
    assert w.offer(s, tid, [[1, 60000]], 409, fees=[["Visit", 100, "person"]])["error"] == "only_cheaper"
    assert w.offer(s, tid, [[1, 65000], [5, 40000]])["offers"][0]["alone"] == 65000
    assert w.offer(s, tid, [[2, 100]], 422)["error"] == "offer_tiers_start"
    assert w.offer(s, tid, [[1, 100], [2, 200]], 422)["error"] == "offer_tiers_rise"
    w.call("DELETE", f"/v1/teams/{tid}/offer", s)
    assert w.offer(s, tid, [[1, 100]], 409)["error"] == "withdrawn_before"


def test_late_offers_give_the_others_time(world):
    w = world
    a, s, r = w.person(), w.shop("Shop S"), w.shop("Shop R")
    t = w.start(a, hours=1)
    w.offer(s, t["id"], [[1, 60000]])
    w.clock.on(0, 3590)
    w.offer(r, t["id"], [[1, 59000]])
    assert w.team(a, t["id"])["ends_at"] == w.clock.t + 300
    w.clock.on(0, 299)
    assert w.team(a, t["id"])["state"] == "open"
    w.clock.on(0, 2)
    assert w.team(a, t["id"])["state"] == "deciding"


def test_more_than_half_can_choose_another_shop(world):
    w = world
    a, cheap, good = w.person(), w.shop("Cheap"), w.shop("Good")
    tid = w.start(a)["id"]
    b, c = fill(w, tid, 2)
    w.offer(cheap, tid, [[1, 40000]]); w.offer(good, tid, [[1, 45000]])
    want = next(o["id"] for o in w.team(a, tid)["offers"] if o["shop"]["name"] == "Good")
    for p in (a, b):
        w.call("POST", f"/v1/teams/{tid}/vote?offer={want}", p)
    w.call("POST", f"/v1/teams/{tid}/close", a)
    assert w.team(a, tid)["best"] == want


def test_nothing_offered_and_too_few(world):
    w = world
    a, s = w.person(), w.shop("Shop S")
    one, two = w.start(a)["id"], w.start(a, code="T-car-wash")["id"]
    s2 = w.shop("Washer", ["car"])
    w.offer(s2, two, [[1, 30000]], min_qty=5)
    w.clock.on(80)
    assert (w.team(a, one)["state"], w.team(a, one)["why"]) == ("failed", "no_offer")
    assert (w.team(a, two)["state"], w.team(a, two)["why"]) == ("failed", "too_few")
    assert w.join(w.person(), one, 409)["error"] == "too_late"
    assert w.offer(s, one, [[1, 5]], 409)["error"] == "too_late"


def test_silence_is_no(world):
    w = world
    a, s = w.person(), w.shop("Shop S")
    tid = w.start(a)["id"]
    b = fill(w, tid, 1)[0]
    w.offer(s, tid, [[1, 50000]])
    w.call("POST", f"/v1/teams/{tid}/close", a)
    w.answer(a, tid)
    w.clock.on(25)
    assert w.team(a, tid)["me"]["state"] == "booked" and w.team(b, tid)["me"]["state"] == "out"


def test_a_full_shop_takes_the_first(world):
    w = world
    a, s = w.person(), w.shop("Shop S")
    tid = w.start(a)["id"]
    b = fill(w, tid, 1)[0]
    w.offer(s, tid, [[1, 50000]], max_qty=1)
    w.call("POST", f"/v1/teams/{tid}/close", a)
    w.answer(b, tid)
    assert w.answer(a, tid, status=409)["error"] == "shop_full"


def test_who_sees_what(world):
    w = world
    a, s, other = w.person("Meera"), w.shop("Shop S"), w.person("Looker")
    tid = w.start(a)["id"]
    w.offer(s, tid, [[1, 50000]])
    w.call("POST", f"/v1/teams/{tid}/say?text=Is%20Sunday%20ok", a)
    w.call("POST", f"/v1/teams/{tid}/say?text=Yes%20it%20is", s)
    w.call("POST", f"/v1/teams/{tid}/say?text=hello", other, 403)
    for who in (None, other):
        t = w.team(who, tid)
        assert t["people"] == 1 and "members" not in t and "messages" not in t and "Meera" not in str(t) and "1234567890" not in str(t)
    t = w.team(a, tid)
    assert [m["body"] for m in t["messages"]] == ["Is Sunday ok", "Yes it is"] and t["messages"][1]["shop"] and "1234567890" not in str(t)
    assert t["messages"][1]["who"] == "Shop S"
    # one more person makes it cheaper for the looker: the price is shown as if they were in already
    assert w.team(other, tid)["offers"][0]["mine"] == 50000
    assert w.call("GET", f"/v1/teams/{tid}?v={t['version']}", a)["same"]


def test_near_and_far(world):
    w = world
    a = w.person()
    small, big = w.start(a, reach_km=5)["id"], w.start(a, code="T-rice", unit="kg", size="25", reach_km=0)["id"]
    hidden = w.start(a, private=True)["id"]
    near = lambda p, km=5, more="": [x["id"] for x in w.call("GET", f"/v1/near?lat={p['lat']}&lon={p['lon']}&cc={p['cc']}&km={km}{more}")]
    assert set(near(DELHI)) == {small, big} and near(NOIDA) == [big] and set(near(NOIDA, 10)) == {small, big}
    assert near(MUMBAI) == [big] and near(LONDON) == [] and near(DELHI, 5, "&code=T-rice") == [big]
    assert w.team(None, hidden)["title"] == "AC service"  # whoever has the link


def test_own_shop_and_own_team(world):
    w = world
    s = w.shop("Shop S")
    tid = w.start(s)["id"]
    assert w.offer(s, tid, [[1, 100]], 409)["error"] == "own_team"
    other = w.start(w.person())["id"]
    w.offer(s, other, [[1, 100]])
    assert w.join(s, other, 409)["error"] == "own_shop"


def test_usual_offers_come_by_themselves(world):
    w = world
    s = w.shop("Fast")
    before = w.start(w.person())["id"]
    w.call("POST", "/v1/shop/usual", s, json={"code": "T-ac-service", "unit": "job", "size": "1", "tiers": [[1, 55000], [10, 45000]]})
    after = w.start(w.person())["id"]
    far = w.start(w.person(place=MUMBAI), place=MUMBAI)["id"]
    rice = w.start(w.person(), code="T-rice", unit="kg", size="25")["id"]
    assert [len(w.team(None, t)["offers"]) for t in (before, after, far, rice)] == [1, 1, 0, 0]
    page = w.call("GET", "/v1/shop", s)
    assert {x["id"] for x in page["offered"]} == {before, after} and page["usual"][0]["tiers"] == [[1, 55000], [10, 45000]]


def test_a_customer_who_never_came(world):
    w = world
    a, s = w.person("A"), w.shop("Shop S")
    tid = w.start(a)["id"]
    w.offer(s, tid, [[1, 50000]])
    w.call("POST", f"/v1/teams/{tid}/close", a); w.answer(a, tid)
    c = w.team(s, tid)["shop"]["customers"][0]
    w.call("POST", f"/v1/teams/{tid}/missed?member={c['id']}", s)
    assert w.call("GET", "/v1/me", a)["missed"] == 1 and w.team(a, tid)["state"] == "done"
    w.call("POST", f"/v1/teams/{tid}/served?code={w.team(a, tid)['me']['code']}", s)  # they came after all
    assert (w.call("GET", "/v1/me", a)["missed"], w.call("GET", "/v1/me", a)["came"]) == (0, 1)


def test_leaving(world):
    w = world
    a, s = w.person("A"), w.shop("Shop S")
    tid = w.start(a)["id"]
    b = fill(w, tid, 1)[0]
    w.offer(s, tid, [[1, 60000], [2, 50000]])
    w.call("POST", f"/v1/teams/{tid}/leave", a)
    t = w.team(b, tid)
    assert t["people"] == 1 and t["started_by_me"] and t["offers"][0]["mine"] == 60000 and "you_lead" in w.news(b)
    w.call("POST", f"/v1/teams/{tid}/leave", b)
    assert w.team(None, tid)["state"] == "cancelled"


def test_giving_up_a_booking(world):
    w = world
    a, s = w.person("A"), w.shop("Shop S")
    tid = w.start(a)["id"]
    b = fill(w, tid, 1)[0]
    w.offer(s, tid, [[1, 60000]])
    w.call("POST", f"/v1/teams/{tid}/close", a); w.answer(a, tid, contact="Flat 2"); w.answer(b, tid)
    w.call("POST", f"/v1/teams/{tid}/leave", a)
    assert "customer_cancelled" in w.news(s) and "Flat 2" not in str(w.team(s, tid))
    assert w.team(b, tid)["me"]["pay_minor"] == 60000


def test_alerts(world):
    w = world
    a, b = w.person("A"), w.person("B")
    w.call("POST", "/v1/watches", b, json={"code": "T-ac-service", "reach_km": 10, "place": NOIDA})
    tid = w.start(a, want_minor=50000)["id"]
    assert w.news(b) == ["watch"]
    s = w.shop("Shop S")
    w.offer(s, tid, [[1, 60000]])
    assert "want" not in w.news(a)
    w.offer(s, tid, [[1, 49900]])
    assert "want" in w.news(a)
    w.call("POST", f"/v1/teams/{tid}/repeat?days=30", a)
    w.clock.on(24 * 30 + 1)
    assert "again" in w.news(a)


def test_new_phone_and_deleting(world):
    w = world
    made = w.call("POST", "/v1/me", json={"name": "Zed", "place": DELHI, "accept_rules": True})
    tid = w.start(made["token"])["id"]
    new = w.call("POST", f"/v1/recover?code={made['recovery'].upper().replace('-', ' ')}")
    w.call("GET", "/v1/me", made["token"], 401)
    assert w.call("GET", "/v1/me", new["token"])["name"] == "Zed"
    w.call("POST", "/v1/recover?code=aaaa-bbbb-cccc-dddd-eeee", status=404)
    b = fill(w, tid, 1)[0]
    w.call("POST", f"/v1/teams/{tid}/say?text=Hi", new["token"])
    w.call("DELETE", "/v1/me", new["token"])
    w.call("GET", "/v1/me", new["token"], 401)
    t = w.team(b, tid)
    assert t["people"] == 1 and t["messages"] == [] and "Zed" not in str(t)
    w.call("POST", "/v1/me", json={"name": "Zed", "accept_rules": False}, status=422)


def test_reports_and_blocks(world, monkeypatch):
    w = world
    a = w.person("A")
    tid = w.start(a)["id"]
    people = fill(w, tid, 4)
    w.call("POST", f"/v1/teams/{tid}/say?text=rude", people[0])
    msg = w.team(a, tid)["messages"][0]
    w.call("POST", f"/v1/teams/{tid}/block?member={msg['member']}", people[1])
    assert w.team(people[1], tid)["messages"] == [] and len(w.team(a, tid)["messages"]) == 1
    for p in (a, a, people[2]):
        w.call("POST", f"/v1/report?kind=message&target={msg['id']}&why=rude", p)
    assert len(w.team(a, tid)["messages"]) == 1  # the same person counts once
    w.call("POST", f"/v1/report?kind=message&target={msg['id']}", people[3])
    assert w.team(a, tid)["messages"] == []
    w.call("GET", "/v1/admin/reports", headers={"X-Admin": "x"}, status=403)
    monkeypatch.setenv("ADMIN_KEY", "a-long-test-value-123")
    head = {"X-Admin": "a-long-test-value-123"}
    assert w.call("GET", "/v1/admin/reports", headers=head)[0]["n"] == 3
    w.call("POST", f"/v1/admin/judge?kind=message&target={msg['id']}&keep=true", headers=head)
    assert len(w.team(a, tid)["messages"]) == 1
    for p in people[1:]:
        w.call("POST", f"/v1/report?kind=team&target={tid}", p)
    w.team(a, tid, 404)


def test_a_reported_shop_is_held(world):
    w = world
    a, s = w.person(), w.shop("Bad")
    tid = w.start(a)["id"]
    w.offer(s, tid, [[1, 100]])
    sid = w.team(a, tid)["offers"][0]["shop"]["id"]
    for p in [a, *fill(w, tid, 2)]:
        w.call("POST", f"/v1/report?kind=shop&target={sid}", p)
    assert w.team(a, tid)["offers"] == []
    w.call("GET", f"/v1/shops/{sid}", status=404)
    w.call("GET", "/v1/shop", s, 403)


def test_not_everything_is_sold_here(world):
    w = world
    a = w.person()
    for title in ("Beer crate", "Handgun", "बीड़ी और सिगरेट", "Personal loan"):
        assert w.call("POST", "/v1/teams", a, 422, json={"title": title, "place": DELHI})["error"] == "not_here"
    w.call("GET", "/v1/understand?text=whisky&cc=IN", status=422)


def test_people_are_asked_once(world):
    w = world
    a = w.person("Meera")
    tid = w.start(a)["id"]
    b = fill(w, tid, 1)[0]
    w.call("POST", f"/v1/teams/{tid}/asked?key=n12&name=Cool%20Air&how=whatsapp", a)
    t = w.call("POST", f"/v1/teams/{tid}/asked?key=n12&name=Cool%20Air&how=call", b)
    assert [(x["name"], x["who"], x["how"]) for x in t["asked"]] == [("Cool Air", "Meera", "whatsapp")]


def test_other_money(world):
    w = world
    tokyo = {"name": "Shibuya", "label": "Tokyo", "cc": "JP", "lat": 35.66, "lon": 139.7}
    a, s = w.person(place=tokyo), w.shop("Shop S", place=tokyo)
    tid = w.start(a, place=tokyo)["id"]
    fill(w, tid, 2)
    w.offer(s, tid, [[1, 9000]], fees=[["Van", 1000, "team"]])
    t = w.team(a, tid)
    assert t["currency"] == "JPY" and t["offers"][0]["total"] == 28000 and t["offers"][0]["mine"] in (9333, 9334)
    delhi = w.shop("Shop D")
    assert w.offer(delhi, tid, [[1, 100]], 409)["error"] == "other_currency"


def test_nothing_private_in_addresses(world):
    """Addresses end up in log files, so codes and words only count when they are in the body."""
    w = world
    a = w.person("A")
    tid = w.start(a)["id"]
    head = {"Authorization": f"Bearer {a}"}
    for path in ("/v1/recover?code=aaaa-bbbb-cccc-dddd-eeee", f"/v1/teams/{tid}/say?text=hello", f"/v1/teams/{tid}/served?code=1234", f"/v1/report?kind=team&target={tid}", f"/v1/teams/{tid}/review?stars=5&as_agreed=true"):
        assert w.http.post(path, headers=head, json={}).status_code == 422, path
    w.call("POST", f"/v1/teams/{tid}/say", a, json={"text": "Is Sunday ok?"})
    assert w.team(a, tid)["messages"][-1]["body"] == "Is Sunday ok?"


def test_guessing_codes_is_stopped(world):
    """Eleven tries for a recovery code from one address, each with another made-up x-forwarded-for."""
    from fastapi.testclient import TestClient

    from teamprice.api import create_app
    with TestClient(create_app(db=world.app.state.db, needs=world.app.state.views.needs, clock=world.clock)) as http:
        seen = [http.post("/v1/recover", json={"code": "aaaa-bbbb-cccc-dddd-eeee"}, headers={"cf-connecting-ip": "203.0.113.9", "x-forwarded-for": f"10.0.0.{i}"}).status_code for i in range(12)]
        assert seen[:10] == [404] * 10 and seen[10:] == [429] * 2, seen
        assert http.post("/v1/recover", json={"code": "aaaa-bbbb-cccc-dddd-eeee"}, headers={"cf-connecting-ip": "203.0.113.10"}).status_code == 404


def test_the_server_leaves_a_sleeping_database_alone(world):
    """The free database counts the hours in which it is awake. The look once a minute happens only when somebody used the app or something is due."""
    w, s = world, world.app.state.service

    def minutes(n):
        looks = 0
        for _ in range(n):
            w.clock.on(0, 60)
            if s.wanted():
                s.tick()
                looks += 1
        return looks
    assert minutes(30) == 1  # once after the start
    w.call("GET", "/health")
    assert minutes(30) == 0
    a = w.person("Asha")
    t = w.start(a)
    assert minutes(60) == 1  # once after people did something
    w.clock.on(0, t["ends_at"] - w.clock.t - 2 * 3600 - 600)
    assert not s.wanted() and minutes(20) == 1 and "ends_soon" in w.news(a)  # exactly when the message "2 hours left" is due
    assert minutes(60) == 1
    w.clock.on(0, t["ends_at"] - w.clock.t - 300)
    assert not s.wanted() and minutes(10) == 1 and "failed" in w.news(a)  # and when the team ends, without anybody opening the app
    assert minutes(600) == 1

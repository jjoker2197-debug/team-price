"""The price maths, checked by hand on small cases and with thousands of random ones."""

from hypothesis import given, settings, strategies as st

from teamprice.deal import (Offer, Part, alone, at_most, compete, exponent, problem, quote, rank, settle, split, total, unit_price,
                            winner, with_cut)

settings.register_profile("fast", max_examples=1500, deadline=None)
settings.load_profile("fast")


@st.composite
def offers(draw, name="a"):
    prices = sorted(draw(st.lists(st.integers(50, 5_000_000), min_size=1, max_size=5)), reverse=True)
    steps = sorted(draw(st.sets(st.integers(2, 200), min_size=len(prices) - 1, max_size=len(prices) - 1)))
    fees = draw(st.lists(st.tuples(st.sampled_from(["visit", "delivery"]), st.integers(0, 90_000),
                                   st.sampled_from(["unit", "person", "team"])), max_size=3))
    max_cut = draw(st.integers(0, prices[-1] - 1))
    lo = draw(st.integers(1, 20))
    return Offer(name, tuple(zip([1, *steps], prices)), tuple(fees), min_qty=lo,
                 max_qty=draw(st.none() | st.integers(lo, 400)), max_cut=max_cut,
                 cut=draw(st.integers(0, max_cut)), since=draw(st.integers(0, 5)))


many = st.lists(st.integers(0, 0), min_size=1, max_size=6).flatmap(
    lambda xs: st.tuples(*[offers(f"o{i}") for i in range(len(xs))])).map(list)
teams = st.lists(st.integers(1, 40), min_size=1, max_size=30).map(lambda qs: [Part(f"p{i}", q) for i, q in enumerate(qs)])

AC = Offer("ac", ((1, 69900), (5, 63700), (10, 57400), (20, 49900)), min_qty=5)


def test_by_hand():
    assert [unit_price(AC, n) for n in (1, 4, 5, 9, 10, 19, 20, 99)] == [69900, 69900, 63700, 63700, 57400, 57400, 49900, 49900]
    fee = Offer("x", ((1, 1000),), (("van", 100, "team"), ("bag", 5, "unit"), ("visit", 20, "person")))
    q = quote(fee, [Part("a", 1), Part("b", 2), Part("c", 4)])
    # 1005 each, 20 per person, and 100 shared 1:2:4 = 14, 29, 57
    assert q.each == {"a": 1005 + 20 + 14, "b": 2010 + 20 + 29, "c": 4020 + 20 + 57} and q.total == 7 * 1005 + 60 + 100
    assert alone(fee, 2) == 2 * 1005 + 20 + 100


def test_currencies():
    assert (exponent("INR"), exponent("JPY"), exponent("KWD")) == (2, 0, 3)


def test_hidden_fee_does_not_win():
    cheap = Offer("trick", ((1, 41300),), (("visit", 13500, "person"),))
    honest = Offer("honest", ((1, 44900),))
    assert rank([cheap, honest], 20, 20)[0].id == "honest"


def test_bidding_by_hand():
    a = Offer("a", ((1, 50000),), max_cut=10000, since=1)   # may go down to 400
    b = Offer("b", ((1, 48000),), max_cut=4000, since=2)    # may go down to 440
    new = compete([a, b], 10, 10, "INR")
    assert new == {"a": 6100, "b": 4000}                    # 439 beats 440 by one rupee
    a, b = with_cut(a, new["a"]), with_cut(b, new["b"])
    assert compete([a, b], 10, 10, "INR") == {}             # nothing more to do
    same = Offer("c", ((1, 40000),), since=9)               # just as low as a can go, but later: a keeps the lead
    assert compete([a, b, same], 10, 10, "INR") == {"a": 10000}
    assert rank([with_cut(a, 10000), b, same], 10, 10)[0].id == "a"


def test_votes_need_more_than_half():
    a, b = Offer("a", ((1, 100),)), Offer("b", ((1, 120),))
    assert winner([a, b], 4, 4, {"b": 2}).id == "a"
    assert winner([a, b], 4, 4, {"b": 3}).id == "b"
    assert winner([Offer("c", ((1, 5),), min_qty=9)], 4, 4, {}) is None


def test_settle_by_hand():
    yes = [Part(f"p{i}", 1, 49900) for i in range(3)] + [Part(f"q{i}", 1, 70000) for i in range(9)]
    booked, q = settle(AC, yes)  # 12 people: 574 each, too much for the first three, 9 left: 637
    assert len(booked) == 9 and q.unit == 63700 and q.total == 9 * 63700
    assert settle(AC, yes[:7])[0] == []  # 4 left who would pay 699: fewer than the shop's five


@given(st.integers(0, 10**9), st.lists(st.integers(1, 500), min_size=1, max_size=40))
def test_split_adds_up_and_is_fair(amount, weights):
    shares = split(amount, weights)
    assert sum(shares) == amount and min(shares) >= 0
    for s, w in zip(shares, weights):
        assert abs(s * sum(weights) - amount * w) < sum(weights)  # never more than one paisa off the exact share


@given(offers(), teams)
def test_everyone_together_pays_the_total(offer, team):
    q = quote(offer, team)
    assert sum(q.each.values()) == q.total == total(offer, q.qty, len(team))
    assert problem(offer) is None


@given(many, teams, st.sampled_from(["INR", "JPY", "KWD", "USD"]))
def test_bidding_rules(shops, team, currency):
    qty, people = sum(p.qty for p in team), len(team)
    new = compete(shops, qty, people, currency)
    after = [with_cut(o, new.get(o.id, o.cut)) for o in shops]
    for old, now in zip(shops, after):
        assert old.cut <= now.cut <= old.max_cut and problem(now) is None      # only down, never below the shop's limit
        assert total(now, qty, people) <= total(old, qty, people)
    if len(shops) > 1:
        lowest = min(total(o, qty, people, o.max_cut) for o in shops)
        best = min(after, key=lambda o: (total(o, qty, people), o.since, o.id))
        assert total(best, qty, people, best.max_cut) == lowest                 # who can go lowest leads
        assert compete(after, qty, people, currency) == {}                      # and it settles in one go


@given(offers(), teams, st.data())
def test_nobody_pays_more_than_agreed(offer, team, data):
    yes = [Part(p.who, p.qty, data.draw(st.none() | st.integers(0, 6_000_000 * p.qty))) for p in team]
    booked, q = settle(offer, yes)
    assert sum(q.each.values()) == q.total
    for p in booked:
        assert p.most is None or q.each[p.who] <= p.most
    if booked:
        assert sum(p.qty for p in booked) >= offer.min_qty
        # Nobody was left out for nothing: if everybody could have stayed, everybody did.
        everyone = quote(offer, yes)
        if everyone.qty >= offer.min_qty and all(p.most is None or everyone.each[p.who] <= p.most for p in yes):
            assert len(booked) == len(yes)


@given(offers(), st.integers(1, 300), st.integers(1, 300))
def test_a_bigger_team_never_pays_more_for_one(offer, a, b):
    low, high = sorted((a, b))
    assert unit_price(offer, high) <= unit_price(offer, low)


@given(offers(), teams, st.data())
def test_at_most_is_a_promise(offer, team, data):
    """Whoever agrees to the price for q pieces never pays more while at least q are ordered, whoever else buys and in whatever order they answered."""
    team = data.draw(st.permutations(team))
    q = quote(offer, team)
    if offer.max_qty is not None and q.qty > offer.max_qty:
        return
    for p in team:
        least = data.draw(st.integers(p.qty, q.qty))
        assert q.each[p.who] <= at_most(offer, p.qty, least)
        assert at_most(offer, p.qty, q.qty) - q.each[p.who] <= 1 + sum(1 for _ in offer.fees)


@given(many, teams, st.data())
def test_new_offers_move_nobody_else(shops, team, data):
    qty, people = sum(p.qty for p in team), len(team)
    firm = {o.id for o in shops if data.draw(st.booleans())}
    new = compete(shops, qty, people, "INR", firm)
    alone_ = compete([o for o in shops if o.id in firm], qty, people, "INR")
    assert {i: c for i, c in new.items() if i in firm} == alone_
    after = [with_cut(o, new.get(o.id, o.cut)) for o in shops]
    assert all(o.cut <= a.cut <= o.max_cut for o, a in zip(shops, after)) and compete(after, qty, people, "INR", firm) == {}

"""What people say, and what the app must understand. Every wrong answer found while building is here."""

from decimal import Decimal

import pytest

NOW = 1_798_300_000  # Saturday 26 Dec 2026, 21:16 in India
HOUR = 3600


def one(things, text, currency="INR"):
    found = things.understand(text, currency, NOW, 330)
    assert len(found) == 1, [f["title"] for f in found]
    return found[0]


@pytest.mark.parametrize("text, title, size, unit, qty", [
    ("My AC needs a service", "AC service", "1", "job", 1),
    ("I need 15 litres of cooking oil", "Cooking oil", "15", "litre", 1),
    ("2 split ac installation under 3000", "AC installation", "1", "job", 2),
    ("मुझे 25 किलो चावल चाहिए", "Rice", "25", "kg", 1),
    ("एसी की सर्विस करवानी है", "AC service", "1", "job", 1),
    ("refill my cooking gas", "Cooking gas refill", "1", "piece", 1),
    ("necesito 5 kg arroz", "Rice", "5", "kg", 1),
    ("大米 5公斤", "Rice", "5", "kg", 1),
    ("clean my sofa", "Sofa cleaning", "1", "job", 1),
    ("bike service", "Bike service", "1", "job", 1),
    ("washing mashine", "Washing machine", "1", "piece", 1),
    ("plumbr", "Plumber", "1", "job", 1),
    ("500 g paneer", "Paneer", "500", "g", 1),
    ("cement 50 bags", "Cement", "50", "bag", 1),
    ("house painting 1200 sq ft", "House painting", "1200", "sq_ft", 1),
    ("rice cooker", "Rice cooker", "1", "piece", 1),
    ("packers and movers", "House moving", "1", "job", 1),
    ("20 kg atta", "Wheat flour", "20", "kg", 1),
    ("bus for 40 people", "Bus for a group", "1", "day", 1),
    ("cctv camera installation", "CCTV cameras fitted", "1", "job", 1),
    ("tutor for maths", "Home tuition", "1", "month", 1),
    ("milk 1 litre daily", "Milk every day", "1", "month", 1),
])
def test_understands(things, text, title, size, unit, qty):
    n = one(things, text)
    assert (n["title"], n["size"], n["unit"], n["qty"]) == (title, size, unit, qty) and n["code"]


@pytest.mark.parametrize("text, never", [("dosa batter", "Car battery"), ("drone for my cat", "Pet food"), ("rice husk", "Rice"), ("phone cover", "Mobile phone"),
                                         ("solar lights for my house", "Solar power for home"), ("water", "Water tank"), ("nurse at home", "Purse")])
def test_does_not_guess(things, text, never):
    assert one(things, text)["title"] != never


def test_keeps_what_the_person_said(things):
    assert one(things, "iPhone 15")["details"] == "iPhone 15"
    assert "class 5" in one(things, "School books for class 5")["details"]
    n = one(things, "Handmade Diwali lamps")
    assert n["code"] is None and n["title"] == "Handmade Diwali lamps"
    assert {"AC service", "New AC"} <= {o["title"] for o in one(things, "ac")["others"]}


def test_several_at_once(things):
    assert [(n["title"], n["size"]) for n in things.understand("25 kg rice and 10 kg sugar", "INR", NOW)] == [("Rice", "25"), ("Sugar", "10")]
    assert [n["title"] for n in things.understand("rice, wheat flour and sugar", "INR", NOW)] == ["Rice", "Wheat flour", "Sugar"]
    assert things.understand("...", "INR", NOW) == []


@pytest.mark.parametrize("text, minor", [("2 kg tomatoes under rs 80", 8000), ("wheat flour 10 kg under ₹400", 40000), ("sofa budget 25k", 2500000), ("ac service", None), ("car wash 300 rupees", 30000)])
def test_budget(things, text, minor):
    assert one(things, text)["budget_minor"] == minor


def test_days(things):
    left = lambda text: (one(things, text)["ends_at"] - NOW) / HOUR
    assert left("plumber today") == 4 and left("plumber tomorrow") == 6
    assert 110 < left("water tank cleaning by friday") < 125  # the evening before Friday
    assert one(things, "plumber")["ends_at"] is None


def test_usual_prices(things):
    real = things.usual("T-ac-service", "job", "1", "IN", "INR")
    assert real.basis == "real" and real.sources and 30000 < real.low < real.high < 100000
    oil = things.usual("T-cooking-oil", "litre", "15", "IN", "INR")
    assert oil.basis == "guide" and (oil.low, oil.high) == (190000, 280000)  # 125 to 190 a litre, two digits
    assert things.usual("T-cooking-oil", "litre", "5", "GB", "GBP").low < 3000
    assert things.usual("T-cooking-oil", "piece", "1", "IN", "INR") is None  # no price for a unit it does not know
    assert things.usual("T-ac-service", "job", "1", "IN", "USD") is None and things.usual(None, "job", "1", "IN", "INR") is None
    half = things.usual("T-paneer", "g", "500", "IN", "INR")
    full = things.usual("T-paneer", "kg", "1", "IN", "INR")
    assert abs(half.low * 2 - full.low) <= 1000


def test_every_line_of_the_list_is_sound(things):
    from teamprice.service import THEMES, UNITS
    from teamprice.shops import BY_THEME, TAGS
    known = [t for t in things.things.values() if t.known]
    assert len(known) > 170 and set(BY_THEME) == THEMES
    for t in known:
        assert t.theme in THEMES and t.unit in UNITS and t.kind in ("goods", "service", "monthly") and t.shops and set(t.shops) <= set(TAGS), t.title
        assert all(Decimal(s) > 0 for s in t.sizes) and things.allowed(t.title), t.title
        assert any(n["code"] == t.code for n in things.understand(t.title, "INR", NOW)), t.title  # its own name leads to it

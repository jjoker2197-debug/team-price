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
    ("2 packs 5 litres of cooking oil", "Cooking oil", "5", "litre", 2),
    ("two cylinders of gas", "Cooking gas refill", "1", "piece", 2),
    ("do kilo chawal", "Rice", "2", "kg", 1),
    ("दो किलो प्याज", "Onions", "2", "kg", 1),
    ("half kg paneer", "Paneer", "0.5", "kg", 1),
    ("a dozen eggs", "Eggs", "1", "dozen", 1),
    ("clean my water tank 1000 litre", "Water tank cleaning", "1", "job", 1),
    ("washing machine 7 kg lg", "Washing machine", "1", "piece", 1),
    ("two wheeler service", "Bike service", "1", "job", 1),
    ("honda activa service", "Bike service", "1", "job", 1),
    ("100 mbps internet", "Home internet", "1", "month", 1),
    ("nike shoes size 9", "Shoes", "1", "pair", 1),
    ("fridge thanda nahi kar raha", "Fridge repair", "1", "job", 1),
    ("fifteen chairs", "Chair", "1", "piece", 15),
    ("full body health checkup", "Full body health check-up", "1", "job", 1),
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


@pytest.mark.parametrize("text, details", [
    ("toor dal 2 kg", "Toor dal"), ("sona masoori rice 25 kg", ""), ("cement ultratech", "Cement ultratech"), ("atta aashirvaad 10 kg", "Atta aashirvaad"), ("leaking tap", "Leaking tap"),
    ("sunflower oil 5 litre", "Sunflower oil"), ("clean my water tank 1000 litre", "Clean water tank, 1000 litre"), ("washing machine 7 kg LG", "Washing machine LG, 7 kg"), ("2 split ac daikin", "Split ac daikin"),
    ("honda activa service", "Honda activa service"), ("gst filing", "Gst filing"), ("dog food 10 kg", "Dog food"),
    # and nothing is said twice when it means just the title
    ("My AC needs a service", ""), ("air conditioner service", ""), ("aloo 5 kg", ""), ("gas cylinder", ""), ("chawal 25 kg", ""), ("limpieza de casa", ""), ("5 kg arroz", ""), ("एसी की सर्विस", "")])
def test_special_kinds_are_kept(things, text, details):
    assert one(things, text)["details"] == details


REFUSED = ["car insurance", "whisky", "home loan", "medicine for fever", "बीमा", "a gun", "handgun", "shotgun", "gun", "water gun and a real gun", "9 mm pistol", "weed", "10 g weed", "red wine", "wine", "beer", "beer crate", "2 crates of beer", "rum", "old monk rum",
           "alcohol", "cigars", "box of cigars", "cigarettes", "chewing tobacco", "vape", "drugs", "sleeping pills prescription", "antibiotics", "steroids", "personal loan", "sex", "escort", "casino chips", "fake passport", "passport", "fake shoes", "fake rolex",
           "first copy watch", "replica rolex", "ivory", "ivory statue", "kidney", "organs for sale", "puppy", "parrot", "bullets", "lottery ticket", "health insurance", "दवा", "बुखार की दवा", "शराब की बोतल", "सिगरेट", "बीड़ी और सिगरेट", "no fake but a pistol"]
FINE = ["full body health checkup", "eye test", "teeth cleaning", "rummy cards", "weeding the garden", "weed killer", "remove weed from garden", "weed control mat", "wine glasses set of 6", "wine colour saree", "gun metal paint", "glue gun", "nail gun", "heat gun", "water gun for holi",
        "shotgun microphone", "bullet journal", "Royal Enfield Bullet 350 service", "medicine box", "pill organiser", "medicine ball 5 kg", "kidney beans 2 kg", "kidney function test", "lamb kidneys", "mouth organ", "church organ repair", "fake plants", "fake eyelashes",
        "prescription glasses", "rubbing alcohol for cleaning", "alcohol free hand wash", "alcohol wipes", "beer batter fish", "root beer", "ginger beer", "rum cake", "sex education books", "tobacco free soap", "vape detector for school", "loan of a ladder", "ivory paint", "ivory silk saree",
        "parrot green saree", "kitten heels", "passport size photos", "passport application form help", "insurance papers holder", "movers with insurance", "antibiotic free chicken", "drug store shelves", "drug test for a job", "cigar box guitar", "casino theme party decoration", "ethical hacking course",
        "original only, no fake", "catering without alcohol", "Escorts tractor service", "gunny bags", "drugstore soap", "tabletop", "तालाब खुदवाना", "कान छिदवाना", "कॉकरोच की दवा", "पौधों पर दवा छिड़काव", "hacksaw"]


def test_not_sold_here(things):
    assert [t for t in REFUSED if things.allowed(t)] == [] == [t for t in FINE if not things.allowed(t)]


def test_our_own_things_are_allowed_in_every_language(things):
    assert [(c, n) for c, t in things.things.items() for n in (t.title, *t.names.values()) if not things.allowed(n)] == []
    assert {"M-kidney-beans", "M-root-beer", "M-passport-application-help"} <= set(things.things)


def test_talk_is_free(things):
    for text in ("Is insurance included?", "Is it fake or original?", "I take my medicine at 9, please come later", "No alcohol please", "He is in Berlin rum um die Uhr", "do you give a loan of the ladder", "the prescription is with me"):
        assert things.sayable(text), text
    for text in ("cocaine here", "cheap loans, call me", "I sell a pistol", "sex", "online casino bonus", "शराब भी मिलेगी"):
        assert not things.sayable(text), text


def test_several_at_once(things):
    assert [(n["title"], n["size"]) for n in things.understand("25 kg rice and 10 kg sugar", "INR", NOW)] == [("Rice", "25"), ("Sugar", "10")]
    assert [n["title"] for n in things.understand("rice, wheat flour and sugar", "INR", NOW)] == ["Rice", "Wheat flour", "Sugar"]
    assert things.understand("...", "INR", NOW) == []


@pytest.mark.parametrize("text, title", [("चॉकलेट", "Milk chocolate bar"), ("ब्रोकली", "Broccoli"), ("İçli köfte", "İçli köfte"), ("सोमवार तक चॉकलेट", "Milk chocolate bar")])
def test_no_letters_get_lost(things, text, title):
    """"कल" (tomorrow) stands inside "चॉकलेट"; a small "İ" is two signs in Unicode."""
    assert one(things, text)["title"] == title


@pytest.mark.parametrize("text, minor", [("2 kg tomatoes under rs 80", 8000), ("wheat flour 10 kg under ₹400", 40000), ("sofa budget 25k", 2500000), ("ac service", None), ("car wash 300 rupees", 30000),
                                         ("Skolböcker för årskurs 5", None), ("english kurs 5", None), ("rs500 rice", 50000), ("sofa unter 300 €", 30000), ("चावल 500 रुपये से कम", 50000)])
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


@pytest.mark.parametrize("text, title, size, unit, qty", [
    ("4 winter tyres 205/55 R16", "Car tyres", "4", "piece", 1), ("3 winter tyres", "Car tyres", "1", "piece", 3), ("30 eggs", "Eggs", "30", "piece", 1), ("60 eggs", "Eggs", "5", "dozen", 1),
    ("2 trays of eggs", "Eggs", "30", "piece", 2), ("2000 bricks", "Bricks", "2000", "piece", 1), ("10 led bulbs", "LED bulbs", "10", "piece", 1), ("3 led bulbs", "LED bulbs", "3", "piece", 1),
    ("catering for 80 people", "Catering", "80", "person", 1), ("80 लोगों का खाना", "Catering", "80", "person", 1), ("veg thali for 10 people", "Veg thali", "1", "plate", 10),
    ("gym membership 6 months", "Gym membership", "6", "month", 1), ("taxi for 3 days", "Taxi for a trip", "3", "day", 1), ("harvest 5 acres wheat", "Harvesting", "5", "acre", 1),
    ("3 mangoes", "Mangoes", "1", "piece", 3), ("6 bottles olive oil", "Olive oil", "1", "bottle", 6), ("48 diapers", "Baby diapers", "48", "piece", 1), ("2 packs of diapers", "Baby diapers", "1", "pack", 2),
    ("3 bags of 25 kg rice", "Rice", "25", "kg", 3), ("25 kg rice 2 bags", "Rice", "25", "kg", 2), ("2 x 25 kg rice", "Rice", "25", "kg", 2), ("drinking water 20 litre 10 cans", "Drinking water cans", "20", "litre", 10),
    ("400 thread count bed sheets", "Curtains and bed sheets", "1", "piece", 1), ("2 boxes of tiles", "Floor tiles", "1", "piece", 2),
])
def test_numbers_mean_what_was_said(things, text, title, size, unit, qty):
    n = one(things, text)
    assert (n["title"], n["size"], n["unit"], n["qty"]) == (title, size, unit, qty)


def test_a_box_stays_a_box(things):
    assert one(things, "2 boxes of tiles")["details"] == "Boxes of tiles"


def test_any_number_of_anything_stays_that_number(things):
    """n of a thing are together exactly n of it: no size may be multiplied in silently."""
    for thing in things.things.values():
        for n in (1, 2, 3, 4, 5, 7, 10, 12, 24, 30, 100, 144, 500, 750, 2000):
            unit, size, sizes, qty = things.counted(thing, n)
            assert Decimal(size) * qty * (12 if unit == "dozen" else 1) == n and 1 <= qty <= 500, (thing.title, n, unit, size, qty)


def test_price_of_eggs_by_the_piece(things):
    dozen, tray = things.usual("T-eggs", "dozen", "5", "IN", "INR"), things.usual("T-eggs", "piece", "60", "IN", "INR")
    assert dozen and vars(dozen) == vars(tray)

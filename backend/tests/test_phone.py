"""The phone's own maths (web/js/money.js) against the server's (deal.py), and its QR codes against a real reader."""

import json
import random
import shutil
import subprocess
from fractions import Fraction
from pathlib import Path

import pytest

from teamprice import deal

ROOT = Path(__file__).resolve().parent.parent.parent
pytestmark = pytest.mark.skipif(not shutil.which("node"), reason="needs Node")


def phone(ask):
    empty = {"quotes": [], "splits": [], "parse": [], "round": [], "packs": [], "qr": [], "langs": []}
    r = subprocess.run(["node", str(ROOT / "tools/check_money.mjs")], input=json.dumps(empty | ask).encode(), capture_output=True, timeout=60)
    assert r.returncode == 0, r.stderr.decode()[-800:]
    return json.loads(r.stdout)


def test_same_prices_as_the_server():
    r, quotes, splits = random.Random(7), [], []
    for _ in range(4000):
        steps = [1, *sorted(r.sample(range(2, 60), r.randint(0, 5)))]
        prices = sorted((r.randint(1, 10 ** r.randint(1, 9)) for _ in steps), reverse=True)
        fees = [["f", r.randint(0, 99999), r.choice(deal.FEE_PER)] for _ in range(r.randint(0, 4))]
        quotes.append({"o": {"tiers": list(zip(steps, prices)), "fees": fees}, "q": [r.randint(1, 30) for _ in range(r.randint(1, 40))]})
        splits.append([r.randint(0, 10 ** r.randint(1, 13)), [r.randint(1, 1000) for _ in range(r.randint(1, 30))]])
    got = phone({"quotes": quotes, "splits": splits})
    for ask, js in zip(quotes, got["quotes"]):
        o = deal.Offer("x", tuple(map(tuple, ask["o"]["tiers"])), tuple(map(tuple, ask["o"]["fees"])))
        py = deal.quote(o, [deal.Part(str(i), q) for i, q in enumerate(ask["q"])])
        assert js["quote"] == {"qty": py.qty, "unit": py.unit, "total": py.total, "each": list(py.each.values())}
        assert js["total"] == deal.total(o, py.qty, py.people) == py.total and js["alone"] == deal.alone(o, ask["q"][0])
    assert got["splits"] == [deal.split(a, w) for a, w in splits]


def test_typed_amounts():
    cases = [("1,299.50", "INR", 129950), ("1.299,50", "EUR", 129950), ("₹ १२९९", "INR", 129900), ("1299", "INR", 129900), ("1,00,000", "INR", 10000000), ("1.299", "EUR", 129900), ("0.5", "USD", 50),
             (".99", "USD", 99), ("12,5", "EUR", 1250), ("1,299", "JPY", 1299), ("1299.50", "JPY", None), ("1299.00", "JPY", 1299), ("1.250", "KWD", 1250), ("1,250", "KWD", 1250000), ("1,250.750", "KWD", 1250750),
             ("", "INR", None), ("abc", "INR", None), ("1 299,99 €", "EUR", 129999), ("1.234.567", "EUR", 123456700), ("99999999999999999", "INR", None), ("12.345", "USD", 1234500), ("٣٥٠", "SAR", 35000)]
    r = random.Random(1)
    amounts = [(r.randint(1, 10 ** r.randint(1, 11)), r.choice(["INR", "JPY", "KWD", "USD", "EUR", "XOF"])) for _ in range(3000)]
    got = phone({"parse": [c[:2] for c in cases], "round": amounts})
    assert [(c[0], g) for c, g in zip(cases, got["parsed"])] == [(c[0], c[2]) for c in cases]
    assert got["round"] == [m for m, _ in amounts]
    assert got["shown"] == [m for m, c in amounts]  # what the screen shows reads back as the same amount


def test_which_pack_is_cheaper():
    r = random.Random(3)
    packs = [[{"price": r.randint(1, 10**6), "size": r.choice([0.1, 0.25, 0.4, 0.5, 0.75, 1, 1.5, 2, 5, 10, 14.2, 25])} for _ in range(r.randint(2, 5))] for _ in range(2000)]
    for ask, js in zip(packs, phone({"packs": packs})["packs"]):
        per = [Fraction(p["price"]) / Fraction(str(p["size"])) for p in ask]
        assert per[js["best"]] == min(per)
        assert all(abs(float(p / min(per) - 1) * 100 - m) <= 0.06 for p, m in zip(per, js["more"]))


def test_qr_codes_can_be_read():
    zxingcpp = pytest.importorskip("zxingcpp")
    import numpy as np
    texts = ["https://jjoker2197-debug.github.io/team-price/#t/abc2345", "a", "नमस्ते टीम", *("https://example.com/#t/" + "k" * n for n in (5, 20, 40, 60, 80, 110, 140, 170, 200, 230, 260))]
    for text, rows in zip(texts, phone({"qr": texts})["qr"]):
        img = np.kron(np.pad(1 - np.array(rows, np.uint8), 4, constant_values=1), np.ones((8, 8), np.uint8)) * 255
        found = zxingcpp.read_barcodes(img)
        assert [f.text for f in found] == [text], (len(rows), text)


def test_no_square_of_the_map_is_lost():
    """Three squares are asked for at once; the first ones must wait until the map is open."""
    r = subprocess.run(["node", str(Path(__file__).parent / "shops_worker.mjs")], capture_output=True, timeout=60)
    assert r.returncode == 0, r.stderr.decode("utf-8")[-800:]
    x = json.loads(r.stdout)
    assert (x["failed"], x["left"]) == (0, 0) and x["done"] > 9
    assert x["ranges"].count("bytes=0-16383") == 1 and not [k for k in x["ranges"] if "NaN" in k]


def test_old_phones_load_the_whole_file_of_a_country():
    r = subprocess.run(["node", str(Path(__file__).parent / "places.mjs")], capture_output=True, timeout=60)
    assert r.returncode == 0, r.stderr.decode("utf-8")[-800:]
    x = json.loads(r.stdout)
    assert x["found"] == x["wanted"] > 3 and x["asked"][-2:] == [["places/IS.pack", True], ["places/IS.pack", False]]


def test_a_new_person_sees_the_first_screen_without_our_server():
    r = subprocess.run(["node", str(Path(__file__).parent / "first_screen.mjs")], capture_output=True, timeout=60)
    assert r.returncode == 0, r.stderr.decode("utf-8")[-800:]
    x = json.loads(r.stdout)
    assert x["place"] is None and x["drawn"] >= 1 and x["search"]


@pytest.mark.parametrize("what", ["forms", "team", "price", "race", "slow", "shops", "stores", "back"])
def test_screens_with_a_difficult_server(what):
    """The real screens with a server that is slow, late or gone. What each one checks is written in screens.mjs."""
    r = subprocess.run(["node", str(Path(__file__).parent / "screens.mjs"), what], capture_output=True, timeout=60)
    assert r.returncode == 0 and r.stdout.decode().strip().endswith("ok"), r.stderr.decode()[-1500:]


def test_numbers_as_people_write_them():
    """Every language with its own digits and signs: what the screen shows reads back, and a size or a number of people can be typed in it."""
    langs = [("fr", "TND"), ("de", "EUR"), ("ar-EG", "EGP"), ("ar-TN", "TND"), ("ar", "KWD"), ("fa", "IRR"), ("hi", "INR"), ("mr-IN-u-nu-deva", "INR"), ("bn", "BDT"), ("ne", "NPR"), ("my", "MMK"), ("km-u-nu-khmr", "KHR"),
             ("en", "OMR"), ("es", "CLP"), ("pt-BR", "BRL"), ("ru", "RUB"), ("sv", "SEK"), ("ja", "JPY"), ("ur-PK-u-nu-arabext", "PKR"), ("cs", "CZK")]
    amounts = [1, 7, 99, 100, 1250, 12345, 129950, 1000000, 123456789]
    got = phone({"langs": [[lang, cur, amounts] for lang, cur in langs]})["langs"]
    for (lang, cur), g in zip(langs, got):
        assert g["back"] == amounts, (lang, cur, g["shown"])
        assert g["sizes"] == ["2.5", "15", None, None, None] and g["whole"] == [12, None], (lang, g)

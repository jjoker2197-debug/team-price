"""Other people's services, played by a stand-in: maps, places, online prices. A wrong or missing answer must never become a number."""

import httpx
import pytest

from teamprice.db import DB
from teamprice.market import Market
from teamprice.places import Places, Unavailable, box, distance_km
from teamprice.shops import Busy, Finder, query, read
from teamprice.needs import Usual

NOW = 1_798_300_000


def web(answer):
    return httpx.Client(transport=httpx.MockTransport(answer))


def test_shops_are_read_from_the_map():
    found = read([
        {"type": "node", "id": 1, "lat": 28.571, "lon": 77.241, "tags": {"name": "Cool Air", "phone": "+91 98765 43210; 011-2345", "website": "https://cool.example"}},
        {"type": "way", "id": 2, "center": {"lat": 28.58, "lon": 77.25}, "tags": {"name": "Far & Cold <b>", "contact:email": "a@b.co", "website": "javascript:alert(1)"}},
        {"type": "node", "id": 3, "lat": 28.57, "lon": 77.24, "tags": {"name": "No phone"}},
        {"type": "node", "id": 4, "lat": 28.57, "lon": 77.24, "tags": {"shop": "x"}},
        {"type": "node", "id": 1, "lat": 28.571, "lon": 77.241, "tags": {"name": "Cool Air", "phone": "+91 98765 43210"}},
        {"type": "node", "id": 5, "lat": 28.57, "lon": 77.24, "tags": {"name": "Local", "phone": "011 2345 678"}}], 28.57, 77.24)
    assert [s["name"] for s in found] == ["Local", "Cool Air", "Far & Cold <b>", "No phone"]  # reachable ones first, then the nearest
    cool = found[1]
    assert (cool["phone"], cool["whatsapp"], cool["key"]) == ("+919876543210", "919876543210", "n1")
    assert found[0]["whatsapp"] == "" and found[2]["website"] == "" and found[2]["email"] == "a@b.co"
    assert 'around:6000,28.57,77.24' in query(["ac"], 28.57, 77.24, 6)


def test_shops_are_asked_once_and_never_made_up():
    asked = []

    def answer(request):
        asked.append(request.url.host)
        return httpx.Response(200, json={"elements": [{"type": "node", "id": 1, "lat": 1, "lon": 1, "tags": {"name": "A"}}]}) if len(asked) > 1 else httpx.Response(429)

    f = Finder(DB(), web(answer))
    assert [s["name"] for s in f.near(["ac"], "home", 1, 1, NOW)] == ["A"] and len(asked) == 2
    f.near(["ac"], "home", 1.001, 1.001, NOW + 86400)
    assert len(asked) == 2  # kept
    with pytest.raises(Busy):
        Finder(DB(), web(lambda r: httpx.Response(504))).near(["ac"], "home", 1, 1, NOW)


TEAM = {"cc": "IN", "currency": "INR", "title": "Cooking oil", "details": "", "size": "15", "unit": "litre", "item_code": "T-cooking-oil"}


def priced(kind="live", low=150000, high=300000, url="https://a.example/x"):
    return {"lines": [{"fair": {"low": low, "high": high}, "basis": {"kind": kind, "sources": [{"source": "a.example", "url": url}]}}]}


@pytest.mark.parametrize("answer, low", [(priced(), 150000), (priced(kind="estimate"), None), (priced(low=100, high=900), None), (priced(url="http://x"), None), ({"lines": []}, None), ({}, None)])
def test_online_prices_need_sources_and_sense(answer, low):
    m = Market(DB(), "https://x.example", web(lambda r: httpx.Response(200, json=answer)))
    found = m.look(TEAM, Usual(190000, 280000, "guide", []), NOW)["found"]
    assert (found and found["low"]) == low


def test_online_prices_asleep_is_not_kept():
    answers = [httpx.Response(502), httpx.Response(200, json=priced())]
    m = Market(DB(), "https://x.example", web(lambda r: answers.pop(0)))
    assert m.look(TEAM, None, NOW) == {"found": None, "asleep": True} and m.look(TEAM, None, NOW)["found"] and m.look(TEAM, None, NOW)["found"]
    yen = Market(DB(), "https://x.example", web(lambda r: httpx.Response(200, json=priced(low=90000, high=120000))))
    assert yen.look({**TEAM, "currency": "JPY", "cc": "JP"}, None, NOW)["found"]["low"] == 900  # their 900.00 yen is our 900


def test_places():
    photon = {"features": [{"geometry": {"coordinates": [77.2432, 28.5677]}, "properties": {"name": "Lajpat Nagar", "city": "Delhi", "country": "India", "countrycode": "IN", "osm_value": "suburb"}},
                           {"geometry": {"coordinates": [1, 1]}, "properties": {"name": "Nowhere", "countrycode": "XX", "osm_value": "city"}}]}
    p = Places(web(lambda r: httpx.Response(200, json=photon)))
    assert p.search("lajpat") == [{"name": "Lajpat Nagar", "label": "Delhi, India", "cc": "IN", "currency": "INR", "lat": 28.57, "lon": 77.24}]
    with pytest.raises(Unavailable):
        Places(web(lambda r: httpx.Response(500))).near(1, 1)
    assert abs(distance_km(28.6139, 77.2090, 19.0760, 72.8777) - 1148) < 5  # Delhi to Mumbai
    s, n, w, e = box(28.57, 77.24, 10)
    assert s < 28.48 and n > 28.66 and distance_km(28.57, 77.24, 28.57, e) >= 10


def test_push_messages(monkeypatch):
    import base64, os, time as clock
    import pywebpush
    from cryptography.hazmat.primitives.asymmetric import ec
    from cryptography.hazmat.primitives import serialization as ser
    from teamprice.push import Push
    db, sent = DB(), []
    push = Push(db)
    assert Push(db).public == push.public and len(push.public) == 87  # the same key after a restart

    class Session:
        def post(self, url, **k):
            sent.append((url, k["headers"]))
            return type("R", (), {"status_code": 201, "text": "", "headers": {}})()

    real = pywebpush.webpush
    monkeypatch.setattr(pywebpush, "webpush", lambda *a, **k: real(*a, **k, requests_session=Session()))
    point = ec.generate_private_key(ec.SECP256R1()).public_key().public_bytes(ser.Encoding.X962, ser.PublicFormat.UncompressedPoint)
    b64 = lambda b: base64.urlsafe_b64encode(b).rstrip(b"=").decode()
    push._one("https://fcm.googleapis.com/fcm/send/abc", {"p256dh": b64(point), "auth": b64(os.urandom(16))}, '{"kind":"offer"}')
    assert sent and "vapid" in sent[0][1]["authorization"].lower() if "authorization" in sent[0][1] else sent[0][1]["Authorization"]

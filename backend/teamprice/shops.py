"""Real shops near a place, from OpenStreetMap (© OpenStreetMap contributors, ODbL), so a team can ask them for an offer.

Only what a shop itself made public there is shown: name, phone, website, address. The app never contacts a shop by itself:
a person taps "WhatsApp", "Call" or "Email" and sends the ready-made message from their own phone.
"""

from __future__ import annotations

import logging
import re
import threading
import time

import httpx

from .places import AGENT, clean, distance_km

log = logging.getLogger("teamprice.shops")

# Free public servers with fair-use limits: one question at a time, answers kept for two weeks, the next one is tried when one is busy.
SERVERS = ("https://overpass-api.de/api/interpreter", "https://overpass.private.coffee/api/interpreter")
KEEP = 14 * 86400

# Kind of shop -> how OpenStreetMap marks it. Names in data/needs.txt.
TAGS: dict[str, str] = {
    "ac": "craft=hvac shop=appliance shop=hvac", "repair": "shop=appliance craft=electronics_repair shop=repair craft=electrician",
    "heating": "craft=hvac craft=plumber shop=heating", "clean": "craft=cleaning office=cleaning shop=cleaning",
    "pest": "shop=pest_control craft=pest_control office=pest_control", "plumber": "craft=plumber shop=plumber shop=bathroom_furnishing",
    "electrician": "craft=electrician shop=electrical shop=lighting", "carpenter": "craft=carpenter craft=joiner",
    "painter": "craft=painter shop=paint", "garden": "craft=gardener shop=garden_centre", "nursery": "shop=garden_centre landuse=plant_nursery",
    "mover": "office=moving_company shop=moving shop=storage_rental", "locksmith": "craft=locksmith shop=locksmith",
    "hardware": "shop=hardware shop=doityourself", "security": "shop=security shop=electronics office=security",
    "roof": "craft=roofer craft=insulation", "laundry": "shop=laundry shop=dry_cleaning", "tailor": "shop=tailor craft=tailor craft=dressmaker",
    "homegoods": "shop=houseware shop=curtain shop=bed", "solar": "craft=solar shop=energy craft=photovoltaic", "builder": "craft=builder office=construction_company craft=stonemason craft=tiler",
    "carwash": "amenity=car_wash", "garage": "shop=car_repair", "motorcycle": "shop=motorcycle shop=motorcycle_repair", "bicycle": "shop=bicycle",
    "tyre": "shop=tyres shop=car_repair", "insurance": "office=insurance", "driving": "amenity=driving_school", "taxi": "amenity=taxi office=taxi amenity=car_rental",
    "grocer": "shop=supermarket shop=wholesale shop=convenience shop=general", "mill": "craft=grinding_mill shop=wholesale", "dairy": "shop=dairy shop=cheese",
    "veg": "shop=greengrocer shop=farm amenity=marketplace", "meat": "shop=butcher", "fish": "shop=seafood", "water": "shop=water shop=beverages",
    "restaurant": "amenity=restaurant craft=caterer", "pizza": "cuisine=pizza", "bakery": "shop=bakery shop=pastry", "sweets": "shop=confectionery shop=pastry",
    "baby": "shop=baby_goods amenity=pharmacy", "gas": "shop=gas", "fuel": "shop=fuel shop=gas", "wood": "shop=firewood shop=fuel",
    "energy": "office=energy_supplier shop=energy", "electronics": "shop=electronics shop=appliance", "hire": "shop=rental amenity=rental shop=tool_hire",
    "internet": "office=telecommunication shop=telecommunication", "phone": "shop=mobile_phone", "computer": "shop=computer", "furniture": "shop=furniture",
    "bed": "shop=bed", "building": "shop=trade shop=building_materials shop=doityourself", "tiles": "shop=tiles shop=flooring", "paint": "shop=paint",
    "books": "shop=books shop=stationery", "clothes": "shop=clothes shop=boutique shop=fabric", "shoes": "shop=shoes", "tuition": "amenity=prep_school amenity=language_school office=educational_institution",
    "dance": "amenity=music_school leisure=dance amenity=dancing_school", "toys": "shop=toys", "photo": "craft=photographer shop=photo", "caterer": "craft=caterer amenity=restaurant",
    "party": "shop=party shop=florist office=event_management", "beauty": "shop=beauty", "hair": "shop=hairdresser", "gym": "leisure=fitness_centre",
    "swim": "leisure=swimming_pool sport=swimming", "optician": "shop=optician", "lab": "healthcare=laboratory amenity=clinic", "dentist": "amenity=dentist healthcare=dentist", "printing": "shop=copyshop craft=printer shop=printing", "travel": "shop=travel_agency",
    "pet": "shop=pet shop=pet_grooming", "vet": "amenity=veterinary", "farm": "shop=agrarian shop=farm", "accountant": "office=accountant office=tax_advisor",
    "web": "office=it office=advertising_agency",
}
# For things outside the hand-made list: which shops fit the look.
BY_THEME = {"food": "restaurant bakery", "grocery": "grocer veg", "bike": "motorcycle bicycle", "car": "garage", "fuel": "gas fuel", "travel": "travel taxi",
            "hotel": "travel", "health": "optician", "electronics": "electronics phone computer", "appliance": "electronics repair", "home": "hardware homegoods",
            "build": "building hardware", "utility": "internet", "fashion": "clothes tailor", "beauty": "beauty hair", "jewellery": "clothes", "furniture": "furniture",
            "education": "books tuition", "event": "party caterer", "fun": "toys gym", "pets": "pet vet", "farm": "farm", "courier": "mover", "office": "printing computer", "rent": "builder"}


class Busy(RuntimeError):
    """No map server answered. Nothing is made up instead."""


def query(kinds: list[str], lat: float, lon: float, km: float) -> str:
    tags = sorted({t for k in kinds for t in TAGS[k].split()})
    keys: dict[str, list[str]] = {}
    for t in tags:
        k, v = t.split("=")
        keys.setdefault(k, []).append(v)
    around = f"(around:{round(km * 1000)},{lat:.2f},{lon:.2f})"
    parts = "".join(f'nwr["name"]["{k}"~"^({"|".join(vs)})$"]{around};' for k, vs in keys.items())
    return f"[out:json][timeout:15];({parts});out tags center 120;"


def read(elements: list[dict], lat: float, lon: float) -> list[dict]:
    out, seen = [], set()
    for e in elements:
        t = e.get("tags") or {}
        at = e.get("center") or e
        name = clean(t.get("name:en") or t.get("name"), 80)
        if not name or "lat" not in at or t.get("disused") == "yes":
            continue
        km = distance_km(lat, lon, at["lat"], at["lon"])
        phone = _phone(t.get("contact:mobile") or t.get("phone") or t.get("contact:phone") or t.get("mobile"))
        whatsapp = _phone(t.get("contact:whatsapp") or t.get("whatsapp")) or (phone if phone.startswith("+") else "")
        site = (t.get("website") or t.get("contact:website") or "").strip()
        mail = (t.get("email") or t.get("contact:email") or "").split(";")[0].strip()
        key = (name.casefold(), phone or round(km, 1))
        if key in seen:
            continue
        seen.add(key)
        out.append({"key": f"{e.get('type', 'n')[0]}{e.get('id')}", "name": name, "km": round(km, 1), "phone": phone,
                    "whatsapp": whatsapp.lstrip("+") if whatsapp.startswith("+") else "",
                    "website": site if re.match(r"https?://[^\s\"<>]+$", site) else "",
                    "email": mail if re.match(r"[^@\s<>\"]+@[^@\s<>\"]+\.\w+$", mail) else "", "hours": clean(t.get("opening_hours"), 80),
                    "address": clean(" ".join(filter(None, [t.get("addr:housenumber"), t.get("addr:street")])), 80),
                    "lat": round(at["lat"], 5), "lon": round(at["lon"], 5)})
    out.sort(key=lambda s: (not (s["phone"] or s["email"]), s["km"]))  # those a person can reach first
    return out[:40]


def _phone(text: str | None) -> str:
    first = re.split(r"[;,/]", text or "")[0]
    digits = re.sub(r"\D", "", first)
    return ("+" if first.strip().startswith(("+", "00")) else "") + (digits[2:] if first.strip().startswith("00") else digits) if 6 <= len(digits) <= 17 else ""


class Finder:
    def __init__(self, db, http: httpx.Client | None = None):
        self.db, self.http, self._one = db, http or httpx.Client(timeout=22, headers=AGENT), threading.Lock()

    def near(self, kinds: list[str], theme: str, lat: float, lon: float, now: int, km: float = 6) -> list[dict]:
        kinds = [k for k in kinds if k in TAGS] or BY_THEME.get(theme, "grocer").split()
        lat, lon = round(float(lat), 2), round(float(lon), 2)
        name = f"shops|{','.join(sorted(kinds))}|{lat}|{lon}|{km}"
        kept = self.db.recall(name, now)
        if kept is not None:
            return kept
        with self._one:  # never two questions at once
            kept = self.db.recall(name, now)
            if kept is not None:
                return kept
            found = read(self._ask(query(kinds, lat, lon, km)), lat, lon)
            self.db.keep(name, found, now + (KEEP if found else 86400))
        return found

    def _ask(self, q: str) -> list[dict]:
        for i, server in enumerate(SERVERS):
            try:
                r = self.http.post(server, data={"data": q})
                if r.status_code == 200:
                    return r.json().get("elements", [])
                log.warning("shops: %s answered %s", server, r.status_code)
            except (httpx.HTTPError, ValueError) as e:
                log.warning("shops: %s %s", server, type(e).__name__)
            if i + 1 < len(SERVERS):
                time.sleep(0.5)
        raise Busy

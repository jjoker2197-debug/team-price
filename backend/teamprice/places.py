"""Places: a town or part of a town with a rough position, from OpenStreetMap (© OpenStreetMap contributors, ODbL).

A position is always rounded to two decimals (about 1 km) before anything is done with it: enough to find neighbours and
shops, never enough to find a home.
"""

from __future__ import annotations

import logging
import math
import re
import threading
import time
import unicodedata

import httpx

log = logging.getLogger("teamprice.places")
PHOTON = "https://photon.komoot.io"
NOMINATIM = "https://nominatim.openstreetmap.org"  # at most one request a second, answers kept
AGENT = {"User-Agent": "team-price-app/1.0"}

CURRENCY = dict(item.split(":") for item in """
AD:EUR AE:AED AF:AFN AG:XCD AI:XCD AL:ALL AM:AMD AO:AOA AR:ARS AS:USD AT:EUR AU:AUD AW:AWG AX:EUR AZ:AZN
BA:BAM BB:BBD BD:BDT BE:EUR BF:XOF BG:EUR BH:BHD BI:BIF BJ:XOF BL:EUR BM:BMD BN:BND BO:BOB BQ:USD BR:BRL
BS:BSD BT:BTN BW:BWP BY:BYN BZ:BZD CA:CAD CC:AUD CD:CDF CF:XAF CG:XAF CH:CHF CI:XOF CK:NZD CL:CLP CM:XAF
CN:CNY CO:COP CR:CRC CU:CUP CV:CVE CW:ANG CX:AUD CY:EUR CZ:CZK DE:EUR DJ:DJF DK:DKK DM:XCD DO:DOP DZ:DZD
EC:USD EE:EUR EG:EGP EH:MAD ER:ERN ES:EUR ET:ETB FI:EUR FJ:FJD FK:FKP FM:USD FO:DKK FR:EUR GA:XAF GB:GBP
GD:XCD GE:GEL GF:EUR GG:GBP GH:GHS GI:GIP GL:DKK GM:GMD GN:GNF GP:EUR GQ:XAF GR:EUR GT:GTQ GU:USD GW:XOF
GY:GYD HK:HKD HN:HNL HR:EUR HT:HTG HU:HUF ID:IDR IE:EUR IL:ILS IM:GBP IN:INR IO:USD IQ:IQD IR:IRR IS:ISK
IT:EUR JE:GBP JM:JMD JO:JOD JP:JPY KE:KES KG:KGS KH:KHR KI:AUD KM:KMF KN:XCD KP:KPW KR:KRW KW:KWD KY:KYD
KZ:KZT LA:LAK LB:LBP LC:XCD LI:CHF LK:LKR LR:LRD LS:LSL LT:EUR LU:EUR LV:EUR LY:LYD MA:MAD MC:EUR MD:MDL
ME:EUR MF:EUR MG:MGA MH:USD MK:MKD ML:XOF MM:MMK MN:MNT MO:MOP MP:USD MQ:EUR MR:MRU MS:XCD MT:EUR MU:MUR
MV:MVR MW:MWK MX:MXN MY:MYR MZ:MZN NA:NAD NC:XPF NE:XOF NF:AUD NG:NGN NI:NIO NL:EUR NO:NOK NP:NPR NR:AUD
NU:NZD NZ:NZD OM:OMR PA:PAB PE:PEN PF:XPF PG:PGK PH:PHP PK:PKR PL:PLN PM:EUR PN:NZD PR:USD PS:ILS PT:EUR
PW:USD PY:PYG QA:QAR RE:EUR RO:RON RS:RSD RU:RUB RW:RWF SA:SAR SB:SBD SC:SCR SD:SDG SE:SEK SG:SGD SH:SHP
SI:EUR SJ:NOK SK:EUR SL:SLE SM:EUR SN:XOF SO:SOS SR:SRD SS:SSP ST:STN SV:USD SX:ANG SY:SYP SZ:SZL TC:USD
TD:XAF TF:EUR TG:XOF TH:THB TJ:TJS TK:NZD TL:USD TM:TMT TN:TND TO:TOP TR:TRY TT:TTD TV:AUD TW:TWD TZ:TZS
UA:UAH UG:UGX UM:USD US:USD UY:UYU UZ:UZS VA:EUR VC:XCD VE:VES VG:USD VI:USD VN:VND VU:VUV WF:XPF WS:WST
XK:EUR YE:YER YT:EUR ZA:ZAR ZM:ZMW ZW:ZWG
""".split())
SETTLED = {"city", "town", "village", "hamlet", "suburb", "quarter", "neighbourhood", "borough", "locality", "municipality",
           "district", "city_district", "county"}


class Unavailable(RuntimeError):
    """The place service did not answer."""


def clean(text, most: int = 60) -> str:
    text = "".join(" " if c in "\n\r\t" else c for c in unicodedata.normalize("NFC", str(text or "")) if c in "\n\r\t" or unicodedata.category(c)[0] != "C" or c in "\u200c\u200d")  # these two join letters in Persian and Indian scripts
    return re.sub(r"\s+", " ", text).strip()[:most].strip()


def clean_lines(text, most: int) -> str:
    """The same for a longer text, where the person's own lines stay lines."""
    return "\n".join(line for line in map(lambda x: clean(x, most), str(text or "").splitlines()) if line)[:most].strip()


def distance_km(a_lat: float, a_lon: float, b_lat: float, b_lon: float) -> float:
    p, q = math.radians(a_lat), math.radians(b_lat)
    h = math.sin((q - p) / 2) ** 2 + math.cos(p) * math.cos(q) * math.sin(math.radians(b_lon - a_lon) / 2) ** 2
    return 2 * 6371.0088 * math.asin(min(1.0, math.sqrt(h)))


def box(lat: float, lon: float, km: float) -> tuple[float, float, float, float]:
    """(south, north, west, east) that surely holds everything within km. Near the poles or the date line: every longitude."""
    up = km / 110.5
    wide = km / max(1e-6, 111.1 * math.cos(math.radians(min(89.9, abs(lat) + up))))
    west, east = lon - wide, lon + wide
    return (lat - up, lat + up, -180.0, 180.0) if west < -180 or east > 180 else (lat - up, lat + up, west, east)


def _place(name, around: list, country, cc, lat, lon) -> dict | None:
    name, cc = clean(name), str(cc or "").upper()
    if not name or cc not in CURRENCY or lat is None or lon is None:
        return None
    seen, label = {name.casefold()}, []
    for part in [*around, country]:
        part = clean(part)
        if part and part.casefold() not in seen:
            seen.add(part.casefold())
            label.append(part)
    return {"name": name, "label": ", ".join(label), "cc": cc, "currency": CURRENCY[cc],
            "lat": round(float(lat), 2), "lon": round(float(lon), 2)}


def from_photon(feature: dict) -> dict | None:
    p = feature.get("properties") or {}
    at = (feature.get("geometry") or {}).get("coordinates") or [None, None]
    return _place(p.get("name"), [p.get("city"), p.get("county"), p.get("state")], p.get("country"), p.get("countrycode"), at[1], at[0])


def from_nominatim(r: dict) -> dict | None:
    a = r.get("address") or {}
    name = r.get("name") or a.get("suburb") or a.get("village") or a.get("town") or a.get("city")
    return _place(name, [a.get("city") or a.get("town"), a.get("county") or a.get("state_district"), a.get("state")],
                  a.get("country"), a.get("country_code"), r.get("lat"), r.get("lon"))


class Places:
    def __init__(self, http: httpx.Client | None = None):
        self.http = http or httpx.Client(timeout=8, headers=AGENT)
        self._kept: dict[str, tuple[float, list[dict]]] = {}
        self._lock, self._slow, self._last = threading.Lock(), threading.Lock(), 0.0

    def _get(self, base: str, path: str, params: dict):
        try:
            if base == NOMINATIM:
                with self._slow:
                    time.sleep(max(0.0, self._last + 1.1 - time.monotonic()))
                    self._last = time.monotonic()
                    r = self.http.get(base + path, params={**params, "format": "jsonv2", "addressdetails": 1})
            else:
                r = self.http.get(base + path, params=params)
            r.raise_for_status()
            return r.json()
        except (httpx.HTTPError, ValueError) as e:
            log.warning("places: %s %s", base, type(e).__name__)
            raise Unavailable from e

    def _remember(self, key: str, make) -> list[dict]:
        hit = self._kept.get(key)
        if hit and time.monotonic() - hit[0] < 86400:
            return hit[1]
        found = [p for p in make() if p]
        with self._lock:
            if len(self._kept) > 4000:
                self._kept.clear()
            self._kept[key] = (time.monotonic(), found)
        return found

    def search(self, text: str, lang: str = "en") -> list[dict]:
        text = clean(text, 100)
        lang = lang.split("-")[0].lower()

        def make():
            try:
                params = {"q": text, "limit": 15, "osm_tag": "place"}
                if lang in ("en", "de", "fr"):
                    params["lang"] = lang
                got = self._get(PHOTON, "/api/", params).get("features", [])
                found = [from_photon(f) for f in got if (f.get("properties") or {}).get("osm_value") in SETTLED]
            except Unavailable:
                got = self._get(NOMINATIM, "/search", {"q": text, "limit": 12, "featureType": "settlement", "accept-language": lang})
                found = [from_nominatim(r) for r in got]
            out, seen = [], set()
            for p in filter(None, found):
                key = (p["name"], p["label"])
                if key not in seen:
                    seen.add(key)
                    out.append(p)
            return out[:8]

        return self._remember(f"s|{lang}|{text.casefold()}", make)

    def near(self, lat: float, lon: float, lang: str = "en") -> dict | None:
        lat, lon = round(lat, 2), round(lon, 2)
        lang = lang.split("-")[0].lower()

        def make():
            r = self._get(NOMINATIM, "/reverse", {"lat": lat, "lon": lon, "zoom": 14, "accept-language": lang})
            found = from_nominatim({**r, "lat": lat, "lon": lon}) if r.get("address") else None
            return [found]

        found = self._remember(f"r|{lang}|{lat}|{lon}", make)
        return found[0] if found else None

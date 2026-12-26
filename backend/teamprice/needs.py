"""Turns what a person says ("I need 15 litres of cooking oil by Friday, under 2500") into a clear need.

data/needs.txt is a hand-made list of what people buy together. The first app's item list (about 1,200 things, everyday ones
in 25 languages) stands behind it. A thing is only named when its words are clearly there; otherwise the person's own words
become the title and close things are offered as a question. The person sees everything it understood and can change it.
"""

from __future__ import annotations

import csv
import re
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from decimal import Decimal
from pathlib import Path

from .deal import exponent
from .know.amounts import parse_amount
from .know.guide import default_scale, load_fx, load_guide
from .know.taxonomy import Catalogue, Item, _similar, _split_no_space, normalise
from .know.textnorm import has_no_space_script, norm
from .places import clean

DATA = Path(__file__).resolve().parent.parent / "data"

# Measures people buy in packs of a size ("a 15 litre tin"); everything else is counted ("2 lamps").
UNIT_WORDS = {
    "kg": "kg kgs kilo kilos kilogram kilograms kilogramme किलो किग्रा কেজি கிலோ కిలో કિલો ಕಿಲೋ കിലോ ਕਿਲੋ کلو كيلو كجم кг กก 公斤 キロ 킬로",
    "g": "g gm gms gram grams gramme ग्राम গ্রাম கிராம் గ్రాములు ગ્રામ ಗ್ರಾಂ ഗ്രാം ਗ੍ਰਾਮ گرام جرام гр г",
    "litre": "l lt ltr ltrs litre litres liter liters litro litros लीटर লিটার லிட்டர் లీటర్ લિટર ಲೀಟರ್ ലിറ്റർ ਲੀਟਰ لیٹر لتر ลิตร литр литров リットル",
    "ml": "ml millilitre milliliter मिली",
    "metre": "m mtr metre metres meter meters मीटर",
    "sq_ft": "sqft sft वर्गफुट",
    "bag": "bag bags sack sacks bora bori बोरी बोरा",
    "dozen": "dozen dozens दर्जन",
}
_UNIT_OF = {w: unit for unit, line in UNIT_WORDS.items() for w in line.split()}
_AMOUNT = re.compile(r"(?<![\w.,])(\d{1,5}(?:[.,]\d{1,3})?)\s*(sq\.?\s?ft|square\s?f(?:ee|oo)?t|" + "|".join(
    sorted(map(re.escape, _UNIT_OF), key=len, reverse=True)) + r")(?!\w)")
_MONEY_SIGN = re.compile(r"(?:rs\.?|inr|₹|\$|€|£|¥|₦|৳|₱|₩|฿|₫|₺|₽|kes|ksh|ngn|usd|eur|gbp|aed|sar|rp|rm|r\$)\s?(\d[\d,. ]*\d|\d)\s*(k\b)?"
                         r"|(\d[\d,.]*\d|\d)\s*(k\b)?\s?(?:rs\b|rupees?\b|rupaye\b|रुपये|रुपए|रु\b|₹|€|£|₽|₫|dollars?\b|euros?\b|pounds?\b|inr\b|usd\b|eur\b|gbp\b|naira\b|shillings?\b|taka\b|टाका)")
_BUDGET = re.compile(r"(?:under|below|less than|up to|upto|max(?:imum)?|within|budget(?: of| is)?|not more than|menos de|moins de|unter)\s+(\d[\d,.]*\d|\d)\s*(k\b)?")
_FILLER = re.compile(r"\b(?:hi|hello|hey|please|pls|i|we|you|need|needs|needed|want|wants|wanted|would like|like to|looking|look for|find me|get me|buy|purchase|order|"
                     r"book|some|my|our|your|his|her|is|are|am|the|a|an|at home|for home|at my home|to|yearly|its|it|have|has|gets|get|done|cheap|cheaper|best|good|new|price|"
                     r"near me|nearby|in my area|asap|urgent|urgently|broken|not working|mujhe|mereko|muje|chahiye|chaiye|karwana|karwani|karana|hai|ka|ki|ke|mera|meri|"
                     r"necesito|quiero|busco|un|una|je veux|j ai besoin de|ich brauche|preciso de|quero|nahitaji|saya butuh|saya perlu)\b"
                     r"|मुझे|मेरे|मेरा|मेरी|हमें|चाहिए|चाहिये|करवाना|करवानी|कराना|है|हैं|का|की|के|को|लिए|আমার|লাগবে|চাই|எனக்கு|வேண்டும்|నాకు|కావాలి|أريد|أحتاج")
_SPLIT = re.compile(r"\s*(?:[;\n+]|,(?!\d)|\band\b|&|\baur\b|\bor\b|और|तथा|এবং|\by\b|\bet\b|\bund\b|\be\b| و )\s*")
_DAYS = {"monday": 0, "tuesday": 1, "wednesday": 2, "thursday": 3, "friday": 4, "saturday": 5, "sunday": 6,
         "सोमवार": 0, "मंगलवार": 1, "बुधवार": 2, "गुरुवार": 3, "शुक्रवार": 4, "शनिवार": 5, "रविवार": 6}
_WHEN = re.compile(r"\b(?:(?:by|on|before|this|next|until|till)\s+)?(today|tonight|now|immediately|tomorrow|day after tomorrow|weekend|"
                   + "|".join(d for d in _DAYS if d.isascii()) + r"|this week|next week|this month)\b|(आज|कल|" + "|".join(d for d in _DAYS if not d.isascii()) + ")")
_HOUR = 3600
# Words that describe a thing without changing what it is: "fresh rice" is rice, but a "rice cooker" is not.
_TO_BUY = re.compile(r"\b(?:new|buy|purchase|nuevo|nueva|neue|novo|nova|naya|nayi)\b|नया|नयी|नई|खरीद")
_HARMLESS = set("""fresh organic big small large medium family house home kid kids school full half double single branded brand original
quality good pure natural white black red blue green yellow brown silver gold gray grey local daily weekly monthly every month week year per day
1st 2nd first second old new used split window inverter fast faster quick simple basic electric automatic smart people person persons members
flat apartment villa office shop room rooms bhk floor two one three four five six star ton set pair piece pieces pack packs packet packets box boxes
tin tins bottle bottles nos no pcs of for with in on at by the and samsung lg sony apple whirlpool bosch daikin voltas haier godrej xiaomi mi
nike adidas bata tata fortune aashirvaad india gate amul hero honda bajaj tvs yamaha suzuki hyundai toyota maruti ford bmw""".split())
# Nothing here is sold through a team: the law treats these differently in every country, and app stores do not allow them.
_NOT_HERE = re.compile(r"\b(?:(?:hand|shot)?guns?|pistols?|rifles?|weapons?|ammunition|ammo|bullets?|grenades?|explosives?|fireworks?|cigarettes?|cigars?|tobacco|vapes?|vaping|e cigarettes?|"
                       r"gutkha|hookah|alcohol|whisky|whiskey|vodka|rum|beer|wine|liquor|daru|sharab|drugs?|cannabis|weed|marijuana|ganja|cocaine|heroin|opium|steroids?|"
                       r"antibiotics?|prescription|medicines?|tablets for|viagra|sex|escorts?|porn|gambling|betting|casino|lottery|loans?|crypto|bitcoins?|forex|"
                       r"puppy|puppies|kittens?|parrots?|ivory|kidneys?|organs?|passports?|fake|counterfeit|first copy|replica|stolen|hack(?:ed|ing)?)\b"
                       r"|शराब|सिगरेट|तंबाकू|बंदूक|दवाई|दवा")


@dataclass
class Thing:
    """Something people buy together."""
    code: str
    title: str
    kind: str      # goods | service | monthly
    theme: str     # which photo and shops it goes with
    unit: str
    sizes: list[str]
    shops: list[str]
    names: dict[str, str]
    known: bool    # from the hand-made list


@dataclass
class Usual:
    low: int
    high: int
    basis: str     # "real": prices found in shops of this country; "guide": a written estimate
    sources: list[dict]


def _words(text: str) -> list[str]:
    """Words to compare, plurals and singulars alike."""
    out = []
    for w in normalise(text).split():
        for part in (_split_no_space(w) if has_no_space_script(w) else [w]):
            if part.isascii() and len(part) > 3 and part.endswith("s") and not part.endswith("ss"):
                part = part[:-3] + "y" if part.endswith("ies") and len(part) > 4 else part[:-1]
            out.append(part)
    return out


_QUIET = {"a", "an", "the", "of", "for", "and", "to", "in", "on", "at", "by", "with", "per", "no"}


class Needs:
    def __init__(self, data: Path = DATA):
        cat = Catalogue.load(data / "catalogue.csv", data / "synonyms.csv")
        guide = load_guide(data / "world_guide.txt")
        cat.add([item for item, *_ in guide])
        by_name = {i.name_en: i for i in cat.items}
        self.item_prices: dict[str, tuple[float, float, float, list[dict]]] = {i.code: (lo, hi, sc, []) for i, lo, hi, sc in guide if i.unit != "percent"}
        self._read_real(data / "real_prices.csv", cat)
        self.fx = load_fx(data / "fx_rates.csv")
        self.level: dict[str, tuple[str, float]] = {}
        with open(data / "price_levels.csv", encoding="utf-8", newline="") as f:
            for r in csv.DictReader(line for line in f if not line.startswith("#")):
                self.level[r["country_code"]] = (r["currency"], float(r["per_rupee"]))

        self.things: dict[str, Thing] = {}
        self.price_of: dict[str, str] = {}          # thing -> item whose usual price it has
        self._phrases: dict[str, list[tuple[frozenset, str, bool]]] = {}  # word -> (all words of the phrase, thing, hand-made)
        for no, raw in enumerate((data / "needs.txt").read_text(encoding="utf-8").splitlines(), 1):
            if not raw.strip() or raw.startswith("#"):
                continue
            title, kind, theme, unit, sizes, shops, item, words = (c.strip() for c in raw.split(" | "))
            code = "T-" + re.sub(r"[^a-z0-9]+", "-", title.lower()).strip("-")
            if code in self.things or (item != "-" and item not in by_name):
                raise ValueError(f"needs.txt:{no}: {title!r} is there twice, or its price item {item!r} is unknown")
            phrases = [w.strip() for w in words.split(";") if w.strip()]
            names = {}
            if item != "-":
                self.price_of[code] = by_name[item].code
                if norm(by_name[item].name_en) == norm(title):
                    names = _names(by_name[item])
                    phrases += [n for ns in by_name[item].names_by_lang.values() for n in ns]
            hindi = next((p for p in phrases if re.search("[\u0900-\u097f]", p)), None)
            if hindi and "hi" not in names:
                names["hi"] = hindi
            self.things[code] = Thing(code, title, kind, theme, unit, sizes.split(","), shops.split(";"), names, True)
            for p in [title, *phrases]:
                self._learn(p, code, True)
        for i in cat.items:
            if i.unit == "percent" or i.category in ("any", "health") or i.name_en in _SKIP:
                continue
            self.things[i.code] = Thing(i.code, i.name_en, kind_of(i), i.theme, i.unit, ["1"], [], _names(i), False)
            self.price_of[i.code] = i.code
            for name in i.names:
                self._learn(name, i.code, False)

    def _read_real(self, path: Path, cat: Catalogue) -> None:
        """Prices collected in India with their source. They take the place of the written guide there."""
        rows: dict[str, list[dict]] = {}
        with open(path, encoding="utf-8", newline="") as f:
            for r in csv.DictReader(line for line in f if not line.startswith("#")):
                rows.setdefault(r["item_code"], []).append(r)
        for code, rs in rows.items():
            item = cat.by_code.get(code)
            if item:
                self.item_prices[code] = (min(float(r["low"]) for r in rs), max(float(r["high"]) for r in rs), default_scale(item),
                                          [{"name": r["source"], "url": r["url"], "on": r["checked_on"]} for r in rs])

    def _learn(self, phrase: str, code: str, known: bool) -> None:
        words = frozenset(w for w in _words(phrase) if w not in _QUIET)
        for w in words:
            self._phrases.setdefault(w, []).append((words, code, known))

    def thing(self, code: str | None) -> Thing | None:
        return self.things.get(code or "")

    # ---------------------------------------------------------------- the usual price
    def usual(self, code: str | None, unit: str, size: str, cc: str, currency: str) -> Usual | None:
        """The usual price of one pack in smallest units, two digits exact, or None when it is not known.

        In India: collected shop prices where there are some. Elsewhere, and for the rest: India's range x exchange rate
        x (how much dearer everyday life is there ^ how local the work is), which is only a rough guide and says so.
        """
        thing, item = self.thing(code), self.price_of.get(code or "")
        row, rate, level = self.item_prices.get(item or ""), self.fx.get(currency), self.level.get(cc)
        home = cc == "IN" and currency == "INR"
        if not thing or not row or not home and (not rate or not level or level[0] != currency):
            return None
        amount = Decimal(size)
        if unit in ("g", "ml"):
            unit, amount = {"g": "kg", "ml": "litre"}[unit], amount / 1000
        if unit != thing.unit:
            return None
        low, high, scale, sources = row
        factor = float(amount) * 10 ** exponent(currency) * (1 if home else rate * (level[1] / rate) ** scale)
        return Usual(_two_digits(low * factor), _two_digits(high * factor), "real" if sources and home else "guide",
                     sources[:3] if home else [])

    # ---------------------------------------------------------------- understanding
    def allowed(self, *texts: str) -> bool:
        return not any(_NOT_HERE.search(normalise(t)) for t in texts)

    def understand(self, text: str, currency: str, now: int, tz_minutes: int = 0) -> list[dict]:
        """One or more needs in the order they were said. Empty only for a text without words."""
        written = {w.casefold(): w for w in re.findall(r"[^\s,.;?!]+", clean(text, 400))}  # "iPhone", as the person wrote it
        said, budget = _money(norm(clean(text, 400)), currency)
        ends = _when(said, now, tz_minutes)
        said = _WHEN.sub(" ", said)
        whole = self._one(said)
        found = [whole] if whole else []
        parts = [p for p in _SPLIT.split(said) if _words(_FILLER.sub(" ", _AMOUNT.sub(" ", p)))]
        if len(parts) > 1 and whole:
            each = [self._one(p) for p in parts[:6]]
            # "packers and movers" is one thing: split only when every part is known, and the parts are different things.
            if all(e and e["code"] for e in each) and not (whole["code"] and whole["words_used"] > max(e["words_used"] for e in each)):
                found = each
        out: list[dict] = []
        for need in found:
            if need["code"] and any(o["code"] == need["code"] and o["size"] == need["size"] for o in out):
                continue
            for key in ("details", "title", "said"):
                if key != "title" or not need["code"]:
                    again = " ".join(written.get(w.casefold(), w) for w in need[key].split(" "))
                    need[key] = again[:1].upper() + again[1:] if again.split(" ")[0].islower() else again
            out.append({**need, "budget_minor": budget if len(found) == 1 else None, "ends_at": ends})
        return out

    def _one(self, part: str) -> dict | None:
        size, unit, qty, rest = None, "", 1, part
        m = _AMOUNT.search(part)
        if m:
            size, word = parse_amount(m.group(1), "."), m.group(2)
            unit = "sq_ft" if word.startswith("sq") else _UNIT_OF[word]
            rest = part[:m.start()] + " " + part[m.end():]
        said = re.sub(r"\s+", " ", _FILLER.sub(" ", re.sub(r"[?!।.,]+(?=\s|$)", " ", rest))).strip(" ,-'")
        # A number before the thing is how many ("2 lamps"); after it, it is part of the name ("iPhone 15", "class 5").
        c = re.match(r"(\d{1,3})\s+(?!inch|bhk|ton|star|seater|door|burner)(?=\D)", said)
        if c and 1 <= int(c.group(1)) <= 500:
            qty, said = int(c.group(1)), said[c.end():]
        said = re.sub(r"^(?:(?:for|of|with|in|on|at)\s+)+|(?:\s+(?:for|of|with|from|in|by|on|at))+$", "", said)
        words = [w for w in _words(said) if w not in _QUIET]
        if not words:
            return None
        thing, used, maybe = self._match(words)
        if not thing and _TO_BUY.search(rest):  # "ac" may be a service or a new one, "new ac" is clear
            bought = self._match(["new", *words])
            if bought[0] and "new" in bought[1]:
                thing, used, maybe = bought
        if unit == "g" and size and size >= 1000:
            unit, size = "kg", size / 1000
        if unit == "ml" and size and size >= 1000:
            unit, size = "litre", size / 1000
        plain = clean(said, 60)
        plain = plain[:1].upper() + plain[1:]
        if thing and unit and unit not in (thing.unit, {"kg": "g", "litre": "ml"}.get(thing.unit)):
            # "cement 50 bags" fits the list; "1 litre paneer" does not: then the person's own measure counts.
            unit_out, sizes = unit, []
        else:
            unit_out, sizes = unit or (thing.unit if thing else "piece"), thing.sizes if thing else []
        if thing and thing.kind == "monthly" and unit_out != thing.unit:  # "1 litre of milk a day": paid by the month
            plain, unit_out, sizes, size = f"{plain}, {_plain(size)} {unit}", thing.unit, thing.sizes, None
        extra = bool(thing) and (any(w not in used for w in words) or any(ch.isdigit() for ch in plain))
        return {"code": thing.code if thing else None, "title": thing.title if thing else plain, "names": thing.names if thing else {},
                "details": plain if extra else "", "said": plain, "words_used": len(used), "asked_size": size is not None,
                "kind": thing.kind if thing else "goods", "theme": thing.theme if thing else "home", "unit": unit_out,
                "size": _plain(size) if size is not None else (thing.sizes[0] if thing else "1"), "sizes": sizes, "qty": qty,
                "others": [{"code": t.code, "title": t.title, "names": t.names} for t in maybe]}

    def _match(self, words: list[str]) -> tuple[Thing | None, set, list[Thing]]:
        """(the thing these words clearly name or None, the words that named it, things they may mean)."""
        have = set(words)
        spelled = {}
        for w in have:  # one wrong letter in a longer word is forgiven, if no known word is spelled like that
            if w not in self._phrases and len(w) >= 5 and not w.isdigit():
                near = [(k, _similar(w, k)) for k in self._phrases if abs(len(k) - len(w)) <= 1 and k[0] == w[0]]
                best = max(near, key=lambda x: x[1], default=None)
                if best and best[1] >= 0.85:
                    spelled[best[0]] = w
        known_words = have | set(spelled)
        best: dict[str, tuple] = {}
        for w in known_words:
            for phrase, code, known in self._phrases.get(w, ()):
                if phrase <= known_words:
                    used = {spelled.get(p, p) for p in phrase}
                    left = [x for x in have if x not in used and x not in _HARMLESS and not x[0].isdigit()]
                    rank = (len(phrase) - 0.6 * len(left) + 0.7 * known, sum(map(len, phrase)))
                    if code not in best or rank > best[code][0]:
                        best[code] = (rank, used, left, known, len(phrase))
        order = sorted(best, key=lambda c: best[c][0], reverse=True)
        maybe = [self.things[c] for c in order]
        for c in order:
            _, used, left, known, n = best[c]
            if not left or (known and n >= 2 and len(left) <= 2):
                t = self.things[c]
                return t, used, self._different(maybe, t)[:4]
        # A single word inside something else ("rice for my cat") is only offered as a question, and so is everything a
        # word alone could mean ("ac": a service or a new one?).
        maybe = [t for t in maybe if t.known or len(best[t.code][2]) < 2]
        wider = {c for w in have if len(w) > 1 for phrase, c, known in self._phrases.get(w, ()) if known and len(phrase) <= 3}
        named = lambda t: not have & set(_words(t.title))  # things with the word in their title first
        maybe = [t for t in maybe if best[t.code][1] <= have]
        maybe += sorted((t for c, t in self.things.items() if c in wider and t not in maybe), key=named)
        return None, set(), self._different(maybe, None)[:6]

    def _different(self, things: list[Thing], but: Thing | None) -> list[Thing]:
        out, seen = [], {norm(but.title), self.price_of.get(but.code)} if but else set()
        for t in things:
            if norm(t.title) not in seen and (not but or self.price_of.get(t.code) not in seen):
                seen.add(norm(t.title))
                out.append(t)
        return out

    def suggest(self, text: str, lang: str = "en", limit: int = 7) -> list[dict]:
        """Things whose name begins like this, for the box while typing. The hand-made list first."""
        t = norm(clean(text, 60))
        if len(t) < 2:
            return []
        hits = []
        for thing in self.things.values():
            for name in (thing.title, thing.names.get(lang, "")):
                n = norm(name)
                if n and (n.startswith(t) or f" {t}" in n):
                    hits.append((not thing.known, not n.startswith(t), len(n), thing))
                    break
        hits.sort(key=lambda h: h[:3])
        out, seen = [], set()
        for *_, thing in hits:
            if thing.title not in seen and self.allowed(thing.title):
                seen.add(thing.title)
                out.append({"code": thing.code, "title": thing.title, "names": thing.names, "theme": thing.theme})
        return out[:limit]


_SKIP = {"Cigarettes pack", "Fireworks", "Puppy", "Goat", "Cow", "Hen", "Coffin", "Funeral", "Used phone", "Nightclub entry", "Bank charges",
         "Loan processing fee", "Traffic fine", "Passport fee", "Credit card annual fee", "Money transfer fee", "Cheque bounce charge"}


def _names(item: Item) -> dict[str, str]:
    return {lang: names[0] for lang, names in item.names_by_lang.items() if names}


def kind_of(item: Item) -> str:
    if item.unit in ("month", "year"):
        return "monthly"
    return "goods" if item.line_kind in ("part", "consumable") else "service"


def _plain(d: Decimal) -> str:
    return format(d.normalize(), "f")


def _two_digits(v: float) -> int:
    """12,345 -> 12,000: a guide never looks more exact than it is."""
    n = round(v)
    if n < 100:
        return max(1, n)
    unit = 10 ** (len(str(n)) - 2)
    return round(n / unit) * unit


def _money(said: str, currency: str) -> tuple[str, int | None]:
    """(text without the money, the budget in smallest units)."""
    for pattern in (_MONEY_SIGN, _BUDGET):
        m = pattern.search(said)
        if m:
            groups = m.groups()
            number, thousand = next((groups[i], groups[i + 1]) for i in range(0, len(groups), 2) if groups[i])
            value = parse_amount(number.strip(" .,"), ".")
            if value:
                value = value * 1000 if thousand else value
                rest = re.sub(r"\b(?:under|below|less than|up to|upto|max(?:imum)?|within|budget(?: of| is)?|not more than|for|at|around|about)\s*$", "",
                              said[:m.start()].rstrip())
                return rest + " " + said[m.end():], int(value * 10 ** exponent(currency))
    return said, None


def _when(said: str, now: int, tz_minutes: int) -> int | None:
    """When the person needs it, as the last moment shops may offer; None when they did not say."""
    m = _WHEN.search(said)
    if not m:
        return None
    word = m.group(1) or m.group(2)
    zone = timezone(timedelta(minutes=tz_minutes))
    local = datetime.fromtimestamp(now, zone)
    evening = local.replace(hour=20, minute=0, second=0, microsecond=0)
    if word in ("today", "tonight", "now", "immediately", "आज"):
        return now + 4 * _HOUR
    if word in ("tomorrow", "कल"):
        return max(now + 6 * _HOUR, int(evening.timestamp()))
    if word == "day after tomorrow":
        return int((evening + timedelta(days=1)).timestamp())
    if word in _DAYS or word == "weekend":
        ahead = (_DAYS.get(word, 5) - local.weekday()) % 7 or 7
        return max(now + 6 * _HOUR, int((evening + timedelta(days=ahead - 1)).timestamp()))  # the evening before that day
    return now + {"this week": 3, "next week": 6, "this month": 10}[word] * 24 * _HOUR

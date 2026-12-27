"""Looks for weak spots in the translations: python tools/check_lang.py [lang ...]

- a button named in a sentence (“Ask shops”) must be called the same as the button itself
- longer sentences that are still English
- menu words and short buttons that are much longer than in English
- different things with the same name ("Groceries" and "Spices")
"""

import json
import re
import sys
from pathlib import Path

I18N = Path(__file__).resolve().parent.parent / "web" / "i18n"
QUOTED = re.compile(r"“([^”]+)”")
QUOTES = re.compile(r"[“”„«»‹›\"'‘’「」『』《》״]")
THEMES = {"Groceries", "Food", "Home help", "Machines and AC", "Phones and TV", "Building", "Furniture", "Clothes", "Beauty", "Car", "Bike", "Events", "Travel", "Hotels", "Fun", "Health", "Farm", "Pets", "Office", "Parcels", "Jewellery", "School"}
FINE = [{"Water heater", "Geyser service", "Boiler service", "Furnace service"}, {"Mobile phone", "Phones and TV"}, {"Clothes", "Fashion"}, {"Mutton", "Meat"}, {"Water purifier", "Water filter"}, {"Computer", "Laptop"}, {"Home help", "House help", "Maid"}, {"Furniture", "Sofa"}]
plain = lambda s: re.sub(r"\s+", " ", QUOTES.sub("", s)).strip(" .:…").casefold()


def look(lang: str) -> int:
    w = json.loads((I18N / f"{lang}.json").read_text("utf-8"))
    other, english, long = [], [], []
    for en, own in w.items():
        for name in QUOTED.findall(en):
            if name in w and plain(w[name]) not in plain(own):
                other.append(f"“{name}” = {w[name]!r}, but: {own}")
        if own == en and len(en) > 22 and "{" not in en:
            english.append(en)
        if en in ("Home", "Shops", "Teams", "Tools", "Me") and len(re.sub(r"[\u0300-\u036f\u0900-\u0903\u093a-\u094f\u0980-\u0983\u09bc-\u09d7]", "", own)) > 11 or 3 < len(en) < 16 and len(own) > 2.6 * len(en) + 6:
            long.append(f"{en} = {own}")
    names = {x["title"] for x in json.loads((I18N.parent / "data/things.json").read_text("utf-8"))["things"]} | THEMES
    same = {}
    for en in names & set(w):
        same.setdefault(plain(w[en]), []).append(en)
    same = [f"{own} = {' / '.join(sorted(ens))}" for own, ens in same.items() if len(ens) > 1 and not any(set(ens) <= x for x in FINE)]
    print(f"== {lang}: other button name {len(other)}, English {len(english)}, long {len(long)}, same name {len(same)}")
    for line in [*other[:SHOW], *english[:SHOW], *long[:SHOW], *same[:40]]:
        print("  ", line[:230])
    return len(other) + len(english)


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    SHOW = 40 if sys.argv[1:] else 3
    langs = sys.argv[1:] or [p.stem for p in sorted(I18N.glob("*.json")) if p.stem != "languages"]
    sum(look(x) for x in langs)

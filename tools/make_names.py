"""Names of shop kinds and of things in many languages, from free word lists made by people (only the most common kinds were translated for this app).

    python tools/make_names.py <idt folder> <english idt file> <off.json> <wikidata.json> [folder with <lang>.kinds.txt: "bakery|name", made for the most common kinds]

idt: https://cdn.jsdelivr.net/npm/@openstreetmap/id-tagging-schema@6/dist/translations/<lang>.min.json (ISC licence, translated by OpenStreetMap volunteers)
off.json: https://static.openfoodfacts.org/data/taxonomies/categories.json (Open Food Facts, ODbL)
wikidata.json: from tools/fetch_names.py (CC0)
Writes web/i18n/kinds/<lang>.json {kind: name} and web/i18n/things/<lang>.json {code: name}. What has no name there is shown in English.
"""

import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "tools"))
from pack_lang import SCRIPT  # noqa: E402
ALSO = {"pt": ["pt-br", "pt"], "zh": ["zh-hans", "zh-cn", "zh"], "fil": ["tl"]}
FILES = {"pt": "pt-BR", "zh": "zh-CN", "fil": "tl"}
read = lambda p: json.loads(Path(p).read_text("utf-8"))
SAME = {"dentistry": "dentist", "general dentistry": "dentist", "automotive repair": "car repair", "hvac": "hvac", "hair salon": "hairdresser", "beauty salon": "beauty", "grocery": "grocery", "pharmacy and drug": "pharmacy", "doctors office": "doctor",
        "mobile phone": "mobile phone", "auto parts": "car parts", "bank": "bank", "gas station": "gas station", "plumbing": "plumber", "painting": "painter", "tire": "tire", "college university": "university", "laundry": "laundry", "tutoring": "tutoring center"}


def plain(name: str) -> str:
    s = re.sub(r"[^a-z0-9 ]+", " ", name.lower().replace("'", ""))
    s = re.sub(r"\b(shop|store|stores|service|services|office|the|a|and|or|of)\b", " ", s)
    s = " ".join(re.sub(r"(?<=[^s])s$", "", w) for w in s.split())
    return SAME.get(s, s)


def write(folder: str, lang: str, names: dict) -> int:
    f = ROOT / "web" / "i18n" / folder / f"{lang}.json"
    f.parent.mkdir(parents=True, exist_ok=True)
    f.write_text(json.dumps(names, ensure_ascii=False, separators=(",", ":"), sort_keys=True) + "\n", "utf-8", newline="\n")
    return len(names)


def main():
    sys.path.insert(0, str(ROOT / "backend"))
    from teamprice.needs import Needs
    folder, english, off, wiki = Path(sys.argv[1]), read(sys.argv[2]), read(sys.argv[3]), read(sys.argv[4])
    presets = english["en"]["presets"]["presets"]
    by_name = {}
    for path, p in sorted(presets.items(), key=lambda x: (x[0].count("/"), not x[0].startswith(("shop", "craft", "amenity", "office", "healthcare", "leisure", "tourism")))):
        for n in [p.get("name", ""), *(p.get("aliases") or [] if isinstance(p.get("aliases", []), list) else p["aliases"].split("\n"))]:
            if n and not n.startswith("{") and path.split("/")[0] in ("shop", "craft", "amenity", "office", "healthcare", "leisure", "tourism", "club", "public_transport", "aeroway"):
                by_name.setdefault(plain(n), path)
    kinds = {code: by_name[plain(name)] for code, name, *_ in read(ROOT / "web/data/kinds.json") if plain(name) in by_name}
    known = {r[0] for r in read(ROOT / "web/data/kinds.json")}
    things = {t.code: t for t in Needs().things.values()}
    foods = {}
    for tag, x in off.items():
        if x.get("name", {}).get("en"):
            foods.setdefault(plain(x["name"]["en"]), x["name"])
    for lang in read(ROOT / "web/i18n/languages.json"):
        if lang == "en":
            continue
        f, words = folder / f"{FILES.get(lang, lang)}.json", {}
        if f.exists():
            words = next(iter(read(f).values()), {}).get("presets", {}).get("presets", {})
        clean = lambda n: n.split("{")[0].strip()
        named = {c: clean(words[p]["name"]) for c, p in kinds.items() if words.get(p, {}).get("name") and clean(words[p]["name"])}
        for line in ((Path(sys.argv[5]) / f"{lang}.kinds.txt").read_text("utf-8-sig").splitlines() if len(sys.argv) > 5 and (Path(sys.argv[5]) / f"{lang}.kinds.txt").exists() else []):
            code, _, name = line.partition("|")
            if name.strip() and code.strip() in known:
                named[code.strip()] = name.strip()
        own = {c: t.names[lang] for c, t in things.items() if t.names.get(lang) and lang != "hi"}  # Hindi names are in needs.json
        food = {c: foods[plain(t.title)][lang] for c, t in things.items() if t.theme in ("grocery", "food") and not t.names.get(lang) and foods.get(plain(t.title), {}).get(lang)}
        more = {}
        for c, names in wiki.items():
            n = next((names[k] for k in ALSO.get(lang, [lang]) if k in names), "").split(" (")[0].strip()
            if c in things and n and not things[c].names.get(lang) and (lang not in SCRIPT or re.search(f"[{SCRIPT[lang]}]", n)):
                more[c] = n
        print(lang, write("kinds", lang, named), "kinds,", write("things", lang, more | food | own), "things", end="; ")


if __name__ == "__main__":
    main()

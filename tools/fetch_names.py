"""Names of our things in other languages from Wikidata (CC0): python tools/fetch_names.py <folder>   -> <folder>/wikidata.json, for tools/make_names.py

A thing gets names only when the English Wikipedia has an article with exactly its name. One question at a time with a pause, as Wikimedia asks;
the first part takes about ten minutes. What was already answered is kept in the folder.
"""

import collections
import json
import re
import sys
import time
import urllib.parse
import urllib.request
from pathlib import Path

ROOT, OUT = Path(__file__).resolve().parent.parent, Path(sys.argv[1])
read = lambda p: json.loads(p.read_text("utf-8"))
# articles with our word for a title that are about something else: Turkey the country, Cologne the city, Iron the metal
OTHER = re.compile(r"disambiguation|family name|given name|^country|\bcity in\b|village in|human settlement|film directed|\d{4} .*film|chemical element|software agent", re.I)


def ask(host: str, **p) -> dict:
    for _ in range(5):
        try:
            time.sleep(2 if "wikidata" in host else .3)
            data = urllib.parse.urlencode({**p, "format": "json", "formatversion": 2}).encode()
            r = json.load(urllib.request.urlopen(urllib.request.Request(f"https://{host}/w/api.php", data=data, headers={"User-Agent": "team-price-app/1.0"}), timeout=40))
            if "error" not in r:
                return r
            why, wait = r["error"], 5
        except urllib.error.HTTPError as e:
            why, wait = e, int(e.headers.get("Retry-After") or 10)
        except OSError as e:
            why, wait = e, 10
        time.sleep(wait)
    raise SystemExit(f"no answer: {why}")


def single(t: str) -> str:
    for a, b in (("ies", "y"), ("oes", "o"), ("ches", "ch"), ("shes", "sh"), ("sses", "ss"), ("s", "")):
        if t.endswith(a) and not t.endswith("ss") and len(t) > 4:
            return t[:-len(a)] + b
    return t


def main():
    keep = {"nb", "tl", "pt-br", "zh-hans", "zh-cn", *read(ROOT / "web/i18n/languages.json")}
    tries = {}
    for t in read(ROOT / "web/data/needs.json")["things"]:
        if len(t[1]) < 60 and not re.search(r"[\d/()#|\[\]{}<>]", t[1]):
            for name in (t[1], single(t[1])):
                tries.setdefault(name[:1].upper() + name[1:], t[0])
    ids_file, info_file = OUT / "wikidata_ids.json", OUT / "wikidata_info.json"
    if not ids_file.exists():
        ids, todo = {}, list(tries)
        for i in range(0, len(todo), 50):
            r = ask("en.wikipedia.org", action="query", titles="|".join(todo[i:i + 50]), prop="pageprops", ppprop="wikibase_item|disambiguation")
            ids |= {p["title"]: p["pageprops"]["wikibase_item"] for p in r["query"]["pages"] if "wikibase_item" in p.get("pageprops", {}) and "disambiguation" not in p["pageprops"]}
        ids_file.write_text(json.dumps(ids), "utf-8")
    ids = read(ids_file)
    info = read(info_file) if info_file.exists() else {}
    todo = [q for q in dict.fromkeys(ids.values()) if q not in info]
    for i in range(0, len(todo), 50):
        r = ask("www.wikidata.org", action="wbgetentities", ids="|".join(todo[i:i + 50]), props="labels|descriptions")
        info |= {q: [e.get("descriptions", {}).get("en", {}).get("value", ""), {k: v["value"] for k, v in e.get("labels", {}).items() if k in keep}] for q, e in r["entities"].items()}
        info_file.write_text(json.dumps(info, ensure_ascii=False), "utf-8")
    names = {}
    for t, q in ids.items():
        if t in tries and q in info and not OTHER.search(info[q][0]):
            said = info[q][1]
            many = collections.Counter(said.values())  # "Vigna angularis" in ten languages is the name for botanists
            names[tries[t]] = {k: v for k, v in said.items() if not (many[v] > 2 and re.fullmatch(r"[A-Z][a-z]+ [a-z]+( [a-z]+)?", v) and re.search("species|genus|plant|fish", info[q][0]))}
    (OUT / "wikidata.json").write_text(json.dumps(names, ensure_ascii=False), "utf-8")
    print(len(names), "things")


if __name__ == "__main__":
    main()

"""data/shop_kinds.csv + data/kinds.txt + the OpenStreetMap tags -> web/data/kinds.json: [[code, name, path, "shop=x craft=y"]]"""

import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).parents[1]
sys.path.insert(0, str(ROOT / "backend"))
from teamprice.shops import TAGS  # noqa: E402

rows = [line.split(",") for line in (ROOT / "backend/data/shop_kinds.csv").read_text(encoding="utf-8").splitlines()[2:]]
own = dict(re.split(r"\s*\|\s*", line, maxsplit=1) for line in (ROOT / "backend/data/kinds.txt").read_text(encoding="utf-8").splitlines() if line and line[0] != "#")
osm: dict[str, str] = {}
for kind, codes in own.items():
    for c in codes.split()[:2]:  # the first ones are exactly this kind
        osm.setdefault(c, TAGS[kind])
PROPER = set("African American Apostolic Asian Buddhist Calvinist Catholic Chinese Creole Dutch Eastern Episcopal European Hindu Indian Jewish Kong Lankan Muslim Orthodox Rican Syrian Tewahedo Thai Zealand Chi Jitsu Jiu Na".split())
def plain_name(name: str) -> str:
    """"Hair Salon" -> "Hair salon": as people write it, names of peoples and short forms stay big."""
    first, *rest = name.split(" ")
    return " ".join([first, *(w if w in PROPER or w.isupper() else w.lower() for w in rest)])


out = [[code, plain_name(name), path, osm.get(code, "")] for code, name, path in rows if not path.startswith("geographic_entities")]
(ROOT / "web/data/kinds.json").write_text(json.dumps(out, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
print(len(out), "kinds,", len(osm), "with OpenStreetMap tags")

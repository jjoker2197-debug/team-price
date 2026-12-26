"""Writes web/data/things.json: the list of things the app shows without asking the server. Run after changing backend/data/needs.txt."""

import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "backend"))
ORDER = "grocery home appliance fuel electronics utility education build furniture food fashion beauty car bike event travel fun health farm pets office courier".split()


def make() -> str:
    from teamprice.needs import Needs
    things = [t for t in Needs().things.values() if t.known]
    have = {t.theme for t in things}
    data = {"themes": [t for t in ORDER if t in have] + sorted(have - set(ORDER)),
            "things": [{"code": t.code, "title": t.title, "names": {k: v for k, v in t.names.items() if k == "hi"}, "theme": t.theme, "kind": t.kind, "unit": t.unit, "size": t.sizes[0]} for t in things]}
    return json.dumps(data, ensure_ascii=False, separators=(",", ":"))


if __name__ == "__main__":
    (ROOT / "web/data/things.json").write_text(make(), encoding="utf-8", newline="\n")

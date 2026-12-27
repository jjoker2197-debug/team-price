"""Everything the phone needs to understand a request and know its usual price without a server. Writes
web/data/things.json (small: for the first screen) and web/data/needs.json (all things, words, rules and prices).
Run after changing backend/data/needs.txt, backend/data/things/*, the price guide or the rules in teamprice/needs.py."""

import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "backend"))
ORDER = "grocery home appliance fuel electronics utility education build furniture food fashion beauty car bike event travel hotel fun health farm pets office courier jewellery rent".split()
LETTER = r"\p{L}\p{N}_"


def js(pattern: str) -> str:
    """A Python pattern in the words of JavaScript (flag u), where \\w and \\b only know a to z."""
    out, i, inside = [], 0, False
    while i < len(pattern):
        c = pattern[i]
        if c == "\\":
            n = pattern[i + 1]
            i += 2
            if n == "w":
                out.append(LETTER if inside else f"[{LETTER}]")
            elif n == "b" and not inside:
                out.append(f"(?:(?<=[{LETTER}])(?![{LETTER}])|(?<![{LETTER}])(?=[{LETTER}]))")
            elif n in "dDsSn" or n in r"\^$.*+?()[]{}|/":
                out.append("\\" + n)
            elif n == "u":
                raise ValueError("write the letter itself, not \\u....: " + pattern[max(0, i - 20):i + 10])
            elif n == "-" and inside:
                out.append("\\-")
            else:
                out.append(n)
            continue
        if c == "[" and not inside:
            inside = True
        elif c == "]" and inside:
            inside = False
        out.append(c)
        i += 1
    return "".join(out)


def make() -> tuple[str, str]:
    from teamprice import needs as n
    from teamprice.shops import BY_THEME
    all_ = n.Needs()
    own = dict(re.split(r"\s*\|\s*", line, maxsplit=1) for line in (ROOT / "backend/data/kinds.txt").read_text(encoding="utf-8").splitlines() if line and line[0] != "#")
    codes = lambda kinds: list(dict.fromkeys(c for k in kinds for c in (own[k].split() if k in own else [k])))
    have = {t.theme for t in all_.things.values()}
    themes = [t for t in ORDER if t in have] + sorted(have - set(ORDER))
    known = [t for t in all_.things.values() if t.known]
    small = {"themes": themes, "count": len(all_.things), "things": [{"code": t.code, "title": t.title, "names": {k: v for k, v in t.names.items() if k == "hi"}, "theme": t.theme, "kind": t.kind, "unit": t.unit, "size": t.sizes[0]} for t in known]}
    rows, prices, real = [], {}, {}
    for t in all_.things.values():
        item = all_.price_of.get(t.code)
        if item in all_.item_prices:
            low, high, scale, sources = all_.item_prices[item]
            prices[item] = [round(low, 2), round(high, 2), scale]
            if sources:
                real[item] = [[s["name"], s["url"], s["on"]] for s in sources[:3]]
        rows.append([t.code, t.title, "gsm"["goods service monthly".split().index(t.kind)], themes.index(t.theme), t.unit, ",".join(t.sizes), int(t.known), t.group, all_.words_of.get(t.code, []), t.names, codes(t.shops), item or 0, ",".join(t.where)])
    rules = {k.strip("_").lower(): js(getattr(n, k).pattern) for k in "_AMOUNT _MONEY_SIGN _BUDGET _LIMIT _LIMIT_AFTER _FILLER _SPLIT _WHEN _TO_BUY _BRAND_NAMES _NUMBER_OF _A_UNIT _COUNT_WORD _COUNT _TIMES _TRAY _CONTAINER _NOT_HERE _FINE".split()}
    big = {"rules": rules, "sold_by": {u: js(p.pattern) for u, p in n._SOLD_BY.items()}, "units": n._UNIT_OF, "numbers": n._NUMBERS, "days": n._DAYS, "weighed": list(n._WEIGHED),
           "harmless": sorted(n._HARMLESS), "brands": sorted(n._BRANDS), "same": sorted(all_._same), "quiet": sorted(n._QUIET),
           "themes": themes, "by_theme": {k: codes(v.split()) for k, v in BY_THEME.items()}, "things": rows, "prices": prices, "real": real,
           "fx": all_.fx, "level": all_.level}
    dump = lambda x: json.dumps(x, ensure_ascii=False, separators=(",", ":"))
    return dump(small), dump(big)


if __name__ == "__main__":
    small, big = make()
    (ROOT / "web/data/things.json").write_text(small, encoding="utf-8", newline="\n")
    (ROOT / "web/data/needs.json").write_text(big, encoding="utf-8", newline="\n")
    print(len(json.loads(big)["things"]), "things,", len(big.encode()) // 1000, "KB")

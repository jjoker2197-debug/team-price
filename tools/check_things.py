"""Checks the lists of things in backend/data/things/: python tools/check_things.py [file ...]"""

import re
import sys
from pathlib import Path

ROOT = Path(__file__).parents[1]
THEMES = "food grocery bike car fuel travel hotel health electronics appliance home build utility fashion beauty jewellery furniture education event fun pets farm courier office rent".split()
UNITS = "piece job kg g litre ml bag dozen pack set pair metre sq_ft person month year day hour trip plate bottle acre".split()
SCALES = "goods fuel clothes parts energy grocery hotel rent dining ride lab service expert".split()
KINDS = {line.split(",")[0] for line in (ROOT / "backend/data/shop_kinds.csv").read_text(encoding="utf-8").splitlines()[2:]}


def check(path: Path) -> tuple[int, list[str]]:
    wrong, seen, head, n = [], {}, None, 0
    for no, raw in enumerate(path.read_text(encoding="utf-8").splitlines(), 1):
        line, at = raw.strip(), f"{path.name}:{no}"
        if not line or line.startswith("# "):
            continue
        cells = [c.strip() for c in line.removeprefix("##").split("|")]
        if line.startswith("##"):
            head = cells
            if len(cells) != 7:
                wrong.append(f"{at}: a group needs 7 parts: name | theme | kind | unit | sizes | shops | scale")
                continue
            _, theme, kind, unit, sizes, shops, scale = cells
            bad = [f"theme {theme}"] * (theme not in THEMES) + [f"kind {kind}"] * (kind not in ("goods", "service", "monthly")) + [f"unit {unit}"] * (unit not in UNITS) + [f"scale {scale}"] * (scale not in SCALES)
            bad += [f"size {s}" for s in sizes.split(",") if not re.fullmatch(r"\d{1,5}(\.\d+)?", s.strip())] + [f"shop {s}" for s in shops.split(";") if s.strip() not in KINDS]
            wrong += [f"{at}: unknown {b}" for b in bad]
            continue
        if not head or len(cells) != 4:
            wrong.append(f"{at}: a thing needs 4 parts: names | low | high | countries")
            continue
        names, low, high, where = cells
        title = names.split(";")[0].strip()
        n += 1
        if title.casefold() in seen:
            wrong.append(f"{at}: {title!r} is already in line {seen[title.casefold()]}")
        seen[title.casefold()] = no
        if not 2 <= len(title) <= 60:
            wrong.append(f"{at}: the name is too short or too long")
        if (low, high) != ("-", "-"):
            try:
                if not 0 < float(low) <= float(high):
                    raise ValueError
            except ValueError:
                wrong.append(f"{at}: prices {low!r} and {high!r}")
        wrong += [f"{at}: country {c!r}" for c in where.split(",") if where and not re.fullmatch("[A-Z]{2}", c.strip())]
    return n, wrong


if __name__ == "__main__":
    total = 0
    for p in [Path(a) for a in sys.argv[1:]] or sorted((ROOT / "backend/data/things").glob("*.txt")):
        n, wrong = check(p)
        total += n
        print(f"{p.name}: {n} things, {len(wrong)} problems")
        print("\n".join(wrong[:40]))
    print("together", total)

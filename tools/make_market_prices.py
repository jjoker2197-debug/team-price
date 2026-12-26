"""Real food prices collected in markets of 70 countries -> web/prices/XX.json: python tools/make_market_prices.py <wfp_food_prices_global_YEAR.csv>

Source: World Food Programme, "Global WFP food prices" (https://data.humdata.org/dataset/global-wfp-food-prices), CC BY-IGO.
Kept: the newest retail price of every good in every market, only prices that were really seen ("actual").
XX.json: {"cur": "INR", "markets": [[name, state, lat, lon]], "goods": [[name, unit, amount, [[market, price, "2026-11"], ...]]]}
"""

import csv
import json
import re
import shutil
import sys
from collections import defaultdict
from pathlib import Path

ROOT = Path(__file__).parents[1]
UNIT = {"KG": ("kg", 1), "G": ("g", 1), "L": ("litre", 1), "ML": ("ml", 1), "Unit": ("piece", 1), "Piece": ("piece", 1), "Dozen": ("dozen", 1), "Pound": ("g", 453.592), "Libra": ("g", 460), "Loaf": ("piece", 1), "Head": ("piece", 1), "MT": ("kg", 1000)}


def unit(text: str):
    m = re.fullmatch(r"([\d.]+)?\s*([A-Za-z]+)", text.strip())
    if not m or m.group(2) not in UNIT:
        return None
    name, times = UNIT[m.group(2)]
    return name, round(float(m.group(1) or 1) * times, 3)


def main() -> None:
    iso = {line.split("\t")[1]: line.split("\t")[0] for line in (Path(sys.argv[1]).parent.parent / "geo/countryInfo.txt").read_text(encoding="utf-8").splitlines() if line and line[0] != "#"}
    newest: dict[tuple, tuple] = {}
    with open(sys.argv[1], encoding="utf-8", newline="") as f:
        for r in csv.DictReader(f):
            if r["countryiso3"] not in iso or r["pricetype"] != "Retail" or "actual" not in r["priceflag"] or not (u := unit(r["unit"])) or r["category"] in ("non-food", "miscellaneous food") and not re.search("Salt|Sugar|Fuel|Soap", r["commodity"]):
                continue
            k = (iso[r["countryiso3"]], r["commodity"], u, r["market_id"])
            if r["latitude"] and float(r["price"]) > 0 and (k not in newest or r["date"] > newest[k][0]):
                newest[k] = (r["date"][:7], float(r["price"]), r["currency"], (r["market"], r["admin1"], round(float(r["latitude"]), 2), round(float(r["longitude"]), 2)))
    out, n = ROOT / "web/prices", 0
    shutil.rmtree(out, ignore_errors=True)
    out.mkdir()
    land: dict[str, dict] = defaultdict(lambda: {"cur": "", "markets": [], "goods": defaultdict(list)})
    for (cc, good, u, _), (month, price, cur, market) in sorted(newest.items()):
        c = land[cc]
        if c["cur"] and cur != c["cur"]:
            continue
        c["cur"] = cur
        if market not in c["markets"]:
            c["markets"].append(market)
        c["goods"][(good, *u)].append([c["markets"].index(market), price, month])
        n += 1
    for cc, c in land.items():
        c["goods"] = [[*k, v] for k, v in c["goods"].items()]
        (out / f"{cc}.json").write_text(json.dumps(c, ensure_ascii=False, separators=(",", ":")), encoding="utf-8", newline="\n")
    (out / "countries.json").write_text(json.dumps(sorted(land)), encoding="utf-8")
    print(n, "prices,", sum(len(c["markets"]) for c in land.values()), "markets,", len(land), "countries,", sum(p.stat().st_size for p in out.iterdir()) // 1000, "KB")


if __name__ == "__main__":
    main()

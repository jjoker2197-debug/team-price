"""Packs every populated place of the world for the app: python tools/make_places.py <folder with the GeoNames files> [web/places]

From GeoNames (https://www.geonames.org, CC BY 4.0): allCountries.zip, countryInfo.txt, admin1.txt (admin1CodesASCII), admin2.txt (admin2Codes).
Out come: world.json     countries: [code, English name, places, lat, lon of the capital, currency, languages (most spoken first)]
          cities.txt     about 30,000 bigger towns for typing without waiting
          XX.json        states of a country, each with its districts and where their places stand in XX.pack
          XX.pack        the places, one small gzip piece per district; the phone asks only for the bytes it needs
"""

import gzip
import json
import shutil
import sys
import unicodedata
import zipfile
from collections import defaultdict
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parents[1] / "backend"))
from teamprice.places import CURRENCY  # noqa: E402

GONE = {b"PPLH", b"PPLW", b"PPLQ", b"PPLCH"}  # historical, destroyed, abandoned


def key(s: str) -> str:
    return "".join(c for c in unicodedata.normalize("NFKD", s) if not unicodedata.combining(c)).casefold()


def kind(code: str, pop: int) -> str:
    """c city, t town, a part of a town, or nothing when it is not known."""
    if code == "PPLX":
        return "a"
    if pop >= 100_000 or code in ("PPLC", "PPLA"):
        return "c"
    return "t" if pop >= 5_000 or code in ("PPLA2", "PPLA3") else ""


def country(job):
    cc, rows, a1, a2, out = job
    states = defaultdict(lambda: defaultdict(dict))
    big = []
    for c1, c2, name, ascii_, lat, lon, code, pop in rows:
        lat, lon, pop = round(float(lat) * 100), round(float(lon) * 100), int(pop or 0)
        same, had = (key(name), lat, lon), states[c1][c2]
        if same not in had or had[same][3] < pop:
            had[same] = (name, lat, lon, pop, kind(code, pop))
        if pop >= 15_000:
            big.append((pop, name, a1.get(f"{cc}.{c1}", ""), cc, lat, lon))
    index, total, at = [], 0, 0
    with open(out / f"{cc}.pack", "wb") as pack:
        for c1, districts in states.items():
            all_, pieces = [p for d in districts.values() for p in d.values()], []
            for c2, places in districts.items():
                text = "\n".join("\t".join((n, str(la), str(lo), str(p or ""), k)).rstrip("\t") for n, la, lo, p, k in sorted(places.values(), key=lambda x: key(x[0])))
                raw = gzip.compress(text.encode(), 9, mtime=0)
                pack.write(raw)
                pieces.append([a2.get(f"{cc}.{c1}.{c2}", ""), len(places), at, len(raw)])
                at += len(raw)
            pieces.sort(key=lambda x: (not x[0], key(x[0])))
            top = max(all_, key=lambda p: p[3])  # where the state is, for the map and "near me"
            index.append([a1.get(f"{cc}.{c1}", ""), len(all_), top[1] / 100, top[2] / 100, pieces])
            total += len(all_)
    index.sort(key=lambda x: (not x[0], key(x[0])))
    (out / f"{cc}.json").write_text(json.dumps(index, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    return cc, total, len(index), sum(len(s[4]) for s in index), big


def main() -> None:
    src, out = Path(sys.argv[1]), Path(sys.argv[2] if len(sys.argv) > 2 else Path(__file__).parents[1] / "web/places")
    shutil.rmtree(out, ignore_errors=True)
    out.mkdir(parents=True)
    names = lambda f: {c[0]: c[1] for c in (line.split("\t") for line in (src / f).read_text(encoding="utf-8").splitlines())}
    a1, a2 = names("admin1.txt"), names("admin2.txt")
    by = defaultdict(list)
    ready = src / "p.tsv"
    if ready.exists():
        for line in ready.read_bytes().decode().splitlines():
            c = line.split("\t")
            by[c[0]].append(c[1:])
    else:
        with zipfile.ZipFile(src / "allCountries.zip") as z, z.open("allCountries.txt") as f:
            for line in f:
                c = line.split(b"\t")
                if c[6] == b"P" and c[7] not in GONE:
                    c = [x.decode() for x in (c[8], c[10], c[11], c[1], c[2], c[4], c[5], c[7], c[14])]
                    by[c[0]].append(c[1:])
    by.pop("", None)
    jobs = [(cc, rows, {k: v for k, v in a1.items() if k.startswith(cc + ".")}, {k: v for k, v in a2.items() if k.startswith(cc + ".")}, out) for cc, rows in sorted(by.items(), key=lambda x: -len(x[1]))]
    with ProcessPoolExecutor(3) as pool:
        done = {r[0]: r for r in pool.map(country, jobs)}
    info = [line.split("\t") for line in (src / "countryInfo.txt").read_text(encoding="utf-8").splitlines() if line and line[0] != "#"]
    capital = {cc: next(((float(r[4]), float(r[5])) for r in rows if r[6] == "PPLC"), (float(rows[0][4]), float(rows[0][5]))) for cc, rows in by.items()}
    world = [[c[0], c[4], done[c[0]][1], *(round(x, 2) for x in capital[c[0]]), CURRENCY[c[0]], ",".join(dict.fromkeys(x.split("-")[0] for x in c[15].split(",") if x))] for c in info if c[0] in done and c[0] in CURRENCY]
    world.sort(key=lambda x: key(x[1]))
    (out / "world.json").write_text(json.dumps(world, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    big = sorted((b for r in done.values() for b in r[4]), reverse=True)
    (out / "cities.txt").write_text("\n".join("\t".join(map(str, b[1:])) for b in big), encoding="utf-8", newline="\n")
    print(json.dumps({"countries": len(world), "states": sum(r[2] for r in done.values()), "districts": sum(r[3] for r in done.values()), "places": sum(r[1] for r in done.values()), "bigger towns": len(big),
                      "MB": round(sum(p.stat().st_size for p in out.iterdir()) / 1e6, 1), "not packed": sorted(set(done) - {w[0] for w in world})}))


if __name__ == "__main__":
    main()

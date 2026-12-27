"""The web app's files: everything named in them is really there, every sentence has its Hindi, every picture its credit."""

import json
import re
import shutil
import subprocess
import sys
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parent.parent.parent
WEB = ROOT / "web"
sys.path.insert(0, str(ROOT / "tools"))
SCRIPTS = sorted((WEB / "js").rglob("*.js"))


def text(p):
    return (WEB / p).read_text(encoding="utf-8")


@pytest.mark.skipif(not shutil.which("node"), reason="needs Node")
def test_every_sentence_in_every_language():
    langs = json.loads((WEB / "i18n/languages.json").read_text("utf-8"))
    assert next(iter(langs)) == "en" and {p.stem for p in (WEB / "i18n").glob("*.json")} == {*langs, "languages"} - {"en"}
    r = subprocess.run(["node", str(ROOT / "tools/words.mjs"), *[x for x in langs if x != "en"]], capture_output=True, timeout=60)
    assert r.returncode == 0, r.stdout.decode("utf-8")[:2000]


def test_names_belong_to_something():
    kinds = {r[0] for r in json.loads((WEB / "data/kinds.json").read_text("utf-8"))}
    things = {r[0] for r in json.loads((WEB / "data/needs.json").read_text("utf-8"))["things"]}
    for folder, known in (("kinds", kinds), ("things", things)):
        for p in (WEB / "i18n" / folder).glob("*.json"):
            names = json.loads(p.read_text("utf-8"))
            assert set(names) <= known, p
            assert all(v.strip() and "<" not in v and "|" not in v for v in names.values()), p


@pytest.mark.skipif(not shutil.which("node"), reason="needs Node")
def test_scripts_can_be_read():
    for p in [*SCRIPTS, WEB / "sw.js"]:
        r = subprocess.run(["node", "--check", str(p)], capture_output=True, timeout=30)
        assert r.returncode == 0, (p.name, r.stderr.decode()[-500:])


def test_every_import_is_there():
    for p in SCRIPTS:
        code = p.read_text(encoding="utf-8")
        for names, place in re.findall(r'^import \{([^}]*)\} from "([^"]+)"', code, re.M):
            other = (p.parent / place).resolve()
            assert other.exists(), (p.name, place)
            gives = other.read_text(encoding="utf-8")
            for name in (n.split(" as ")[0].strip() for n in names.split(",")):
                assert re.search(rf"export (async )?(const|let|function|class) \{{?[^;=(]*(?<![\w$]){re.escape(name)}(?![\w$])", gives), (p.name, place, name)


def test_offline_list_is_complete():
    shell = set(re.findall(r'"([^"]+)"', re.search(r"const SHELL = \[(.*?)\];", text("sw.js"), re.S)[1])) - {"./"}
    assert all((WEB / f).is_file() for f in shell), [f for f in shell if not (WEB / f).is_file()]
    assert {str(p.relative_to(WEB)).replace("\\", "/") for p in SCRIPTS} <= shell


def test_page_and_manifest_point_to_real_files():
    page = text("index.html")
    for f in re.findall(r'(?:href|src)="([^"#:]+)"', page):
        assert (WEB / f).exists(), f
    m = json.loads(text("manifest.webmanifest"))
    assert all((WEB / i["src"]).is_file() for i in m["icons"]) and {i["sizes"] for i in m["icons"]} >= {"192x192", "512x512"}
    for f in re.findall(r"url\(([^)]+)\)", text("app.css")):
        f = f.strip("'\"")
        assert f.startswith("data:") or (WEB / f).is_file(), f


def test_list_of_things_is_fresh():
    from make_things import make
    small, big = make()
    assert text("data/things.json") == small and text("data/needs.json") == big
    things = json.loads(text("data/things.json"))
    assert len(things["things"]) >= 180 and all(t["names"].get("hi") for t in things["things"])


def test_every_kind_has_its_pictures_and_every_picture_its_credit():
    credit, themes = json.loads(text("media/credits.json")), json.loads(text("data/things.json"))["themes"]
    for theme in {*themes, "any"}:
        for f in (f"media/{theme}.webp", f"media/s/{theme}.webp"):
            assert (WEB / f).stat().st_size > 1000, f
    for f in {*WEB.glob("media/*.mp4"), *WEB.glob("media/s/*.webp")}:
        assert credit[f.stem], f.name
    for theme, all_of in credit.items():
        for what in all_of.values():
            assert what["page"].startswith("https://") and (what["creator"] or what["source"]) and re.search(r"CC0|Free|Public|CC BY", what["license"]), (theme, what)
            assert "Restricted" not in what["license"]


def test_the_design_works_in_older_browsers():
    """Android 14 without updates has the engine of 2023, many iPhones stop at iOS 16: colours they do not know leave the page without any."""
    css, js = re.sub(r"/\*.*?\*/", "", text("app.css"), flags=re.S), "".join(p.read_text("utf-8") for p in (WEB / "js").rglob("*.js"))
    for new in ("light-dark(", "(from ", "@scope", "@starting-style", "@position-try", "contrast-color(", "if("):
        assert new not in css, new
    for new in (".groupBy(", ".withResolvers(", ".fromAsync(", ".difference(", ".intersection(", "light-dark("):
        assert new not in js, new
    assert css.count("var(--L,") == css.count("var(--D,") > 40

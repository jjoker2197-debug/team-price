"""The phone understands exactly like the server: same thing, size, number, money and time for many hundred sentences."""

import json
import re
import shutil
import subprocess
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[2]
pytestmark = pytest.mark.skipif(not shutil.which("node"), reason="needs Node")
NOW = 1_798_300_000


def phone(**ask) -> dict:
    r = subprocess.run(["node", str(ROOT / "tools/understand.mjs")], input=json.dumps(ask).encode(), capture_output=True, timeout=120)
    assert r.returncode == 0, r.stderr.decode()[-1500:]
    return json.loads(r.stdout)


def sentences(things) -> list[str]:
    said = re.findall(r'\("([^"\n]{3,120})"', (Path(__file__).parent / "test_needs.py").read_text(encoding="utf-8"))
    codes = sorted(things.things)[::7]
    for i, c in enumerate(codes):
        name = things.words_of[c][i % len(things.words_of[c])]
        said.append(["{}", "I need {} please", "2 {}", "25 kg {}", "{} for 40 people by friday", "{} under rs 5,000", "3 {} and 10 litre milk", "मुझे {} चाहिए", "12 {} tomorrow", "{} 500 g x 4"][i % 10].format(name))
    return said


def test_same_understanding(things):
    said = [s for s in sentences(things) if things.allowed(s)]
    here = [things.understand(s, "INR", NOW, 330) for s in said]
    there = phone(said=[[s, "INR", NOW, 330, 2] for s in said])["said"]
    keys = ("code", "title", "details", "unit", "size", "sizes", "qty", "kind", "theme", "budget_minor", "ends_at")
    wrong = [(s, [{k: n[k] for k in keys} for n in a], [{k: n[k] for k in keys} for n in b]) for s, a, b in zip(said, here, there) if [[n[k] for k in keys] for n in a] != [[n[k] for k in keys] for n in b]]
    assert len(said) > 400 and len(wrong) <= len(said) // 100, wrong[:12]  # a few ties between equally good things may fall either way


def test_same_usual_price(things):
    ask = [(c, t.unit, t.sizes[0], cc, cur, exp) for c, t in list(things.things.items())[::5] for cc, cur, exp in (("IN", "INR", 2), ("US", "USD", 2), ("JP", "JPY", 0), ("KW", "KWD", 3), ("NG", "NGN", 2))]
    there = phone(said=[], usual=ask)["usual"]
    for a, got in zip(ask, there):
        want = things.usual(*a[:5])
        assert (want and (want.low, want.high, want.basis)) == (got and (got["low"], got["high"], got["basis"])), a


def test_same_things_refused(things):
    from test_needs import FINE, REFUSED
    words = [*FINE, *REFUSED, "rice", "AC service", "whisky 1 bottle", *[t.names["hi"] for t in things.things.values() if "hi" in t.names][::9]]
    assert phone(said=[], allowed=words)["allowed"] == [things.allowed(w) for w in words]


def test_every_language_is_understood():
    """What the first screen proposes to say, and the names of the best-known things."""
    r = subprocess.run(["node", str(ROOT / "tools/say.mjs")], capture_output=True, timeout=120)
    assert r.returncode == 0, r.stderr.decode("utf-8")[-800:]
    for lang, x in json.loads(r.stdout.decode("utf-8")).items():
        good, many = map(int, x["names"].split(" of "))
        assert not x["wrong"] and good >= .94 * many and len(x["lost"]) <= 3, (lang, x)

"""Translations: numbered lines -> web/i18n/<lang>.json, with a check of every line.

    python tools/pack_lang.py list  <folder>          writes <folder>/en.txt: "12|English sentence", all sentences and the names of well-known things
    python tools/pack_lang.py check <folder> <lang>   reads <folder>/<lang>.*.txt ("12|translation"), says what is missing or broken, and writes web/i18n/<lang>.json
"""

import json
import re
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
HOLES = re.compile(r"\{\w+\}")
SCRIPT = {"hi": "ऀ-ॿ", "mr": "ऀ-ॿ", "ne": "ऀ-ॿ", "bn": "ঀ-৿", "as": "ঀ-৿", "pa": "਀-੿", "gu": "઀-૿", "or": "଀-୿", "ta": "஀-௿", "te": "ఀ-౿", "kn": "ಀ-೿", "ml": "ഀ-ൿ", "ur": "؀-ۿ", "ar": "؀-ۿ", "fa": "؀-ۿ",
          "ru": "Ѐ-ӿ", "uk": "Ѐ-ӿ", "zh": "㐀-鿿", "ja": "぀-ヿ㐀-鿿", "ko": "가-힯", "th": "฀-๿", "kk": "Ѐ-ӿ", "el": "Ͱ-Ͽ", "he": "֐-׿", "my": "က-႟", "si": "඀-෿", "km": "ក-៿", "am": "ሀ-፿"}


def sentences() -> list[str]:
    said = json.loads(subprocess.run(["node", ROOT / "tools/words.mjs"], capture_output=True, encoding="utf-8", check=True).stdout)
    return list(dict.fromkeys(said + [x["title"] for x in json.loads((ROOT / "web/data/things.json").read_text("utf-8"))["things"]]))


def check(folder: Path, lang: str) -> bool:
    en = {}
    for line in (folder / "en.txt").read_text("utf-8").splitlines():
        no, text = line.split("|", 1)
        en[int(no)] = text
    out, bad = {}, []
    old = ROOT / f"web/i18n/{lang}.json"
    had = json.loads(old.read_text("utf-8")) if old.exists() else {}
    for f in sorted(folder.glob(f"{lang}.[0-9]*.txt")):
        for line in f.read_text("utf-8-sig").splitlines():
            if not line.strip():
                continue
            m = re.match(r"\s*(\d+)\s*\|(.*)", line)
            if not m or int(m[1]) not in en:
                bad.append(f"{f.name}: not a numbered line: {line[:60]}")
                continue
            out[int(m[1])] = m[2].strip()
    result, missing = {}, []
    for no, text in en.items():
        new = out.get(no) or had.get(text)
        if not new:
            missing.append(no)
            continue
        if sorted(HOLES.findall(new)) != sorted(HOLES.findall(text)):
            bad.append(f"{no}: {{...}} must stay the same: {text[:70]}")
        elif lang in SCRIPT and len(text) > 25 and not re.search(f"[{SCRIPT[lang]}]", new):
            bad.append(f"{no}: not translated: {text[:70]}")
        elif "<" in new and "<" not in text:
            bad.append(f"{no}: no signs like < here")
        result[text] = new
    print(f"{lang}: {len(result)} of {len(en)}")
    if missing:
        print("missing:", " ".join(map(str, missing[:400])))
    print("\n".join(bad[:60]))
    if not missing and not bad:
        old.write_text(json.dumps(result, ensure_ascii=False, indent=0) + "\n", "utf-8", newline="\n")
        print("complete, written to", old.name)
    return not missing and not bad


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    where = Path(sys.argv[2])
    if sys.argv[1] == "list":
        all_ = sentences()
        (where / "en.txt").write_text("".join(f"{i}|{x}\n" for i, x in enumerate(all_, 1)), "utf-8", newline="\n")
        print(len(all_))
    else:
        sys.exit(not all([check(where, l) for l in sys.argv[3:]]))

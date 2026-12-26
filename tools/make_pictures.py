"""The app's photos and films, from professional free originals in media-src/ (not kept in git; sources in web/media/credits.json).

    python tools/make_pictures.py            photos: web/media/<name>.webp (big) and web/media/s/<name>.webp (square)
    python tools/make_pictures.py films      silent loops without a jump: web/media/<name>.mp4 and their first picture

media-src/pro/choice.json says which original is used; FOCUS says what must stay visible when a photo is cut (x, y from 0 to 1).
"""

import json
import subprocess
import sys
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT, SRC = ROOT / "web" / "media", ROOT / "media-src"
FOCUS = {"electronics": (.55, .5), "home": (.35, .6), "build": (.5, .5), "furniture": (.55, .55), "utility": (.62, .5), "fuel": (.5, .55), "beauty": (.5, .35), "health": (.5, .45), "car": (.7, .5), "bike": (.35, .55), "hotel": (.6, .5),
         "event": (.5, .4), "fun": (.45, .45), "pets": (.5, .45), "farm": (.55, .5), "office": (.55, .55), "courier": (.55, .4), "jewellery": (.5, .5), "rent": (.4, .6), "any": (.45, .5), "shop": (.55, .4), "ask": (.55, .4), "seller": (.35, .45), "barista": (.65, .4), "india": (.3, .4), "together": (.5, .45)}
FILMS = {"hero": ("983", 3, 8), "how": ("21605", .5, 7), "how2": ("4725", 1, 6), "how3": ("4742", 1, 7), "how4": ("4709", .5, 7)}


def cut(im, w, h, fx, fy):
    from PIL import Image
    k = max(w / im.width, h / im.height)
    im = im.resize((round(im.width * k), round(im.height * k)), Image.LANCZOS)
    x = min(max(0, round(im.width * fx - w / 2)), im.width - w)
    y = min(max(0, round(im.height * fy - h / 2)), im.height - h)
    return im.crop((x, y, x + w, y + h))


def photo(name):
    from PIL import Image, ImageEnhance, ImageFilter, ImageOps
    im = Image.open(SRC / "pro" / f"{name}.jpg")
    im.draft("RGB", (2400, 2400))
    im = ImageOps.exif_transpose(im).convert("RGB")
    fx, fy = FOCUS.get(name, (.5, .5))
    out = []
    for folder, w, h, q in (("", 1280, 960, 76), ("s", 420, 420, 74)):
        a = cut(im, w, h, fx, fy)
        a = ImageEnhance.Color(ImageEnhance.Contrast(a).enhance(1.05)).enhance(1.07).filter(ImageFilter.UnsharpMask(1.1, 45, 2))
        f = OUT / folder / f"{name}.webp"
        a.save(f, quality=q, method=6)
        out.append(f.stat().st_size // 1000)
    return name, *out


def film(name):
    src, start, length = FILMS[name]
    fade, f = 1, OUT / f"{name}.mp4"
    # The end is faded over the beginning, so the loop never jumps.
    graph = (f"[0:v]trim={start}:{start + length + fade},setpts=PTS-STARTPTS,fps=25,scale=960:540,split[a][b];[a]trim={fade}:{length + fade},setpts=PTS-STARTPTS[main];"
             f"[b]trim=0:{fade},setpts=PTS-STARTPTS+{length - fade}/TB,format=yuva420p,fade=in:st={length - fade}:d={fade}:alpha=1[over];[main][over]overlay=eof_action=pass,eq=contrast=1.04:saturation=1.08,format=yuv420p[v]")
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", SRC / "films" / f"{src}.mp4", "-filter_complex", graph, "-map", "[v]", "-an", "-c:v", "libx264", "-preset", "slow", "-crf", "28", "-movflags", "+faststart", f], check=True)
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", f, "-frames:v", "1", "-quality", "74", OUT / f"{name}.webp"], check=True)
    return name, f.stat().st_size // 1000


def credits():
    """web/media/credits.json: who made each photo and film."""
    who = {k: {"photo": v} for k, v in json.loads((SRC / "pro/credits.json").read_text("utf-8")).items()}
    films = json.loads((SRC / "films/list.json").read_text("utf-8"))
    for name, (number, *_) in FILMS.items():
        page, title = films[number]
        who[name] = {"video": {"page": "https://mixkit.co" + page, "creator": "", "source": "Mixkit", "title": title, "license": "Free (Mixkit licence)"}}
    (OUT / "credits.json").write_text(json.dumps(who, ensure_ascii=False, indent=1) + "\n", "utf-8")
    print(len(who), "credits")


if __name__ == "__main__" and "credits" in sys.argv:
    credits()
elif __name__ == "__main__":
    names = sys.argv[2:] or list(FILMS if "films" in sys.argv else json.loads((SRC / "pro/choice.json").read_text()))
    with ProcessPoolExecutor(3) as ex:
        for r in ex.map(film if "films" in sys.argv else photo, names):
            print(*r, end="; ")

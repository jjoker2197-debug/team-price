"""The app's icon and the picture that shows when somebody shares a link: python tools/make_icons.py   (pip install resvg-py fonttools brotli pillow)"""

import io
import tempfile
from pathlib import Path

import resvg_py
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont
from PIL import Image, ImageDraw, ImageFont, ImageOps

WEB = Path(__file__).resolve().parent.parent / "web"
GREEN, DEEP, SUN, INK = "#12805f", "#05382a", "#ffb224", "#10231d"
TAG = "M118 176A62 62 0 0 1 180 114H282A44 44 0 0 1 313 127L424 238A58 58 0 0 1 424 320L322 422A58 58 0 0 1 240 422L131 313A44 44 0 0 1 118 282Z"


def ground():
    return f'<defs><linearGradient id="g" x1="0" y1="0" x2=".7" y2="1"><stop offset="0" stop-color="{GREEN}"/><stop offset="1" stop-color="{DEEP}"/></linearGradient></defs><rect width="512" height="512" fill="url(#g)"/>'


def tag(k=1, dy=0):
    """A price tag with four people on it."""
    dots = "".join(f'<circle cx="{x}" cy="{y}" r="24"/>' for x, y in ((265, 235), (335, 265), (235, 305), (305, 335)))
    return (f'<defs><linearGradient id="t" x1="0" y1="0" x2=".8" y2="1"><stop offset="0" stop-color="#ffd277"/><stop offset=".55" stop-color="{SUN}"/><stop offset="1" stop-color="#f29a00"/></linearGradient>'
            f'<filter id="s" x="-30%" y="-30%" width="160%" height="170%"><feGaussianBlur stdDeviation="14"/></filter></defs>'
            f'<g transform="translate(256 {256 + dy}) scale({k}) translate(-276 -272)"><path d="{TAG}" transform="translate(0 20)" fill="#021f17" opacity=".55" filter="url(#s)"/><path d="{TAG}" fill="url(#t)"/><circle cx="181" cy="177" r="25" fill="{DEEP}"/><g fill="{INK}">{dots}</g></g>')


def png(svg, w, h):
    return Image.open(io.BytesIO(bytes(resvg_py.svg_to_bytes(svg_string=svg, width=w, height=h)))).convert("RGBA")


def icon(k, corner):
    return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><clipPath id="c"><rect width="512" height="512" rx="{corner}"/></clipPath><g clip-path="url(#c)">{ground()}{tag(k)}</g></svg>'


def main():
    out = WEB / "icons"
    out.mkdir(exist_ok=True)
    (out / "icon.svg").write_text(icon(1.08, 116), "utf-8")
    for size in (192, 512):
        png(icon(1.08, 116), size, size).save(out / f"icon-{size}.png", optimize=True)
        png(icon(.82, 0), size, size).convert("RGB").save(out / f"mask-{size}.png", optimize=True)  # Android cuts its own shape
    png(icon(.98, 0), 180, 180).convert("RGB").save(out / "apple-180.png", optimize=True)
    white = f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="100 96 352 352"><path fill="#fff" fill-rule="evenodd" d="{TAG}M181 149a28 28 0 1 0 .1 0ZM300 240a46 46 0 1 0 .1 0Z"/></svg>'
    png(white, 96, 96).save(out / "badge-96.png", optimize=True)  # the small sign in the phone's top line

    # Android cuts the middle two thirds out of these two layers and moves them a little against each other.
    res = WEB.parent / "android" / "app" / "src" / "main" / "res" / "drawable-nodpi"
    res.mkdir(parents=True, exist_ok=True)
    box = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">{}</svg>'
    png(box.format(ground()), 432, 432).save(res / "ic_launcher_background.webp", quality=90)
    png(box.format(tag(.62)), 432, 432).save(res / "ic_launcher_foreground.webp", quality=90)

    page = ImageOps.fit(Image.open(WEB / "media" / "together.webp").convert("RGB"), (1200, 630), Image.LANCZOS, centering=(.5, .3))
    shade = png(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 630"><defs><linearGradient id="a" x1="0" x2="1" y1=".2" y2="0"><stop offset="0" stop-color="{DEEP}" stop-opacity=".97"/><stop offset=".48" stop-color="{DEEP}" stop-opacity=".8"/><stop offset="1" stop-color="{DEEP}" stop-opacity=".08"/></linearGradient></defs><rect width="1200" height="630" fill="url(#a)"/></svg>', 1200, 630)
    page.paste(shade, (0, 0), shade)
    small = png(icon(1.08, 116), 84, 84)
    page.paste(small, (68, 62), small)
    with tempfile.TemporaryDirectory() as d:
        pen = ImageDraw.Draw(page)
        for text, x, y, size, weight, colour in (("Team Price", 172, 74, 50, 700, "#ffffff"), ("Buy together,", 66, 214, 118, 750, "#ffffff"), ("pay less.", 66, 330, 118, 750, SUN), ("Prices, shops and neighbours, wherever you live", 70, 500, 36, 500, "#ffffff")):
            font = TTFont(WEB / "fonts" / "anek-latin.woff2")
            font.flavor = None
            font = instantiateVariableFont(font, {"wght": weight, "wdth": 90 if size > 100 else 100})
            path = Path(d) / f"{y}.ttf"
            font.save(path)
            pen.text((x, y), text, colour, ImageFont.truetype(str(path), size))
        page.save(WEB / "media" / "share.jpg", quality=88, optimize=True)
    print(sorted(p.name for p in out.iterdir()))


if __name__ == "__main__":
    main()

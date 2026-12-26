"""The app's icon and the picture that shows when somebody shares a link: python tools/make_icons.py   (pip install resvg-py fonttools brotli pillow)"""

import base64
import io
import math
import tempfile
from pathlib import Path

import resvg_py
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont
from PIL import Image, ImageDraw, ImageFont

WEB = Path(__file__).resolve().parent.parent / "web"


def rays(w, h, cx, cy, a, b, n=20):
    r = w + h
    cut = "".join(f"M{cx} {cy}L{cx + r * math.cos(t):.1f} {cy + r * math.sin(t):.1f} {cx + r * math.cos(t + math.pi / n):.1f} {cy + r * math.sin(t + math.pi / n):.1f}Z" for t in (2 * math.pi * i / n + .06 for i in range(n)))
    return f'<rect width="{w}" height="{h}" fill="{a}"/><path d="{cut}" fill="{b}"/>'


def arm(x, y, colour, skin, lean=0):
    return f'<path d="M{x} {y}L{x + lean} 292" stroke="{skin}" stroke-width="40" stroke-linecap="round"/><path d="M{x} {y}L{x + lean * .42} 398" stroke="{colour}" stroke-width="62" stroke-linecap="round"/>'


def board(k=1):
    """Hands pull a price board down on its ropes."""
    return (f'<g transform="translate(256 256) scale({k}) translate(-256 -256)"><path d="M150 -300V130M362 -300V130" stroke="#fff" stroke-width="13"/>'
            f'<rect x="74" y="122" width="364" height="176" rx="38" fill="#2a0b22" transform="translate(9 12)" opacity=".45"/><rect x="74" y="122" width="364" height="176" rx="38" fill="#ffd335" stroke="#2a0b22" stroke-width="16"/>'
            '<path d="M256 152V250M210 209l46 46 46-46" fill="none" stroke="#2a0b22" stroke-width="27" stroke-linecap="round" stroke-linejoin="round"/>'
            f'{arm(128, 640, "#ffffff", "#c98a5e", 14)}{arm(256, 640, "#0d7f86", "#8a5433")}{arm(384, 640, "#ef5b25", "#e8b48c", -14)}</g>')


def png(svg, w, h, **more):
    return Image.open(io.BytesIO(bytes(resvg_py.svg_to_bytes(svg_string=svg, width=w, height=h, **more)))).convert("RGBA")


def icon(k, round_corner):
    return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><clipPath id="c"><rect width="512" height="512" rx="{round_corner}"/></clipPath><g clip-path="url(#c)">{rays(512, 512, 256, 200, "#d3125c", "#e02f73")}{board(k)}</g></svg>'


def main():
    out = WEB / "icons"
    out.mkdir(exist_ok=True)
    (out / "icon.svg").write_text(icon(1, 112), "utf-8")
    for size in (192, 512):
        png(icon(1, 112), size, size).save(out / f"icon-{size}.png", optimize=True)
        png(icon(.74, 0), size, size).convert("RGB").save(out / f"mask-{size}.png", optimize=True)  # Android cuts its own shape
    png(icon(.86, 0), 180, 180).convert("RGB").save(out / "apple-180.png", optimize=True)

    white = f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><rect x="2.5" y="6" width="19" height="12" rx="3"/><path d="M12 8.8v6M9 12l3 3 3-3M7 2v4M17 2v4"/></svg>'
    png(white, 96, 96).save(out / "badge-96.png", optimize=True)  # the small sign in the phone's top line

    # Android cuts the middle two thirds out of these two layers and moves them a little against each other.
    res = WEB.parent / "android" / "app" / "src" / "main" / "res" / "drawable-nodpi"
    res.mkdir(parents=True, exist_ok=True)
    box = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">{}</svg>'
    png(box.format(rays(512, 512, 256, 219, "#d3125c", "#e02f73")), 432, 432).save(res / "ic_launcher_background.webp", quality=90)
    png(box.format(board(.5)), 432, 432).save(res / "ic_launcher_foreground.webp", quality=90)

    with tempfile.TemporaryDirectory() as d:
        font = TTFont(WEB / "fonts" / "baloo2-700_800-latin.woff2")
        font.flavor = None
        font = instantiateVariableFont(font, {"wght": 800})
        path = Path(d) / "b.ttf"
        font.save(path)

        def thing(n, x, y, w):
            im = Image.open(WEB / "media" / "c" / f"{n}.webp")
            b = io.BytesIO()
            im.save(b, "PNG")
            h = w * im.height / im.width
            return f'<image href="data:image/png;base64,{base64.b64encode(b.getvalue()).decode()}" x="{x}" y="{y - h:.0f}" width="{w}" height="{h:.0f}"/>'

        svg = (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 630">{rays(1200, 630, 860, 430, "#d3125c", "#e02f73", 26)}'
               f'{thing("appliance", 760, 470, 300)}{thing("bike", 905, 330, 250)}{thing("grocery", 1010, 610, 170)}{thing("fuel", 640, 610, 140)}{thing("food", 800, 612, 190)}{thing("travel", 430, 612, 130)}{thing("education", 210, 612, 150)}{thing("electronics", 70, 612, 100)}</svg>')
        page = png(svg, 1200, 630).convert("RGB")
        pen = ImageDraw.Draw(page)
        for text, y, size, colour in (("Team Price", 62, 46, "#ffffff"), ("Buy together,", 122, 126, "#ffffff"), ("pay less.", 242, 126, "#ffd335")):
            pen.text((70, y), text, colour, ImageFont.truetype(str(path), size))
        page.save(WEB / "media" / "share.jpg", quality=86, optimize=True)
    print(sorted(p.name for p in out.iterdir()))


if __name__ == "__main__":
    main()

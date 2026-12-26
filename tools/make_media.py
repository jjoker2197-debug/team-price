"""Team Price's own graphics, made from free photos and films (media-src/, not kept in git; sources in web/media/credits.json).

    pip install rembg onnxruntime opencv-python-headless pillow     (ffmpeg must be installed)
    python tools/make_media.py cut  <theme> <photo> [x0 y0 x1 y1]   cut-out with a sticker edge: media/c/<theme>.webp and the square media/s/<theme>.webp
    python tools/make_media.py bag  <theme> <bag photo> <photo,x,y,width,turn> ...   a collage of things in a bag
    python tools/make_media.py film <name> <film|photo> <start> [duo] [centre 0..1]   a loop without a jump: media/<name>.mp4 and .webp
"""

import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "web" / "media"
GROUND = {"pink": ("#d3125c", "#e8407f"), "sun": ("#ffd335", "#ffe680"), "sea": ("#0d7f86", "#2ba3a8"), "clay": ("#ef5b25", "#ff8a57"), "plum": ("#5d2390", "#8447bd")}
ON = dict(grocery="sun", home="sea", appliance="pink", fuel="sun", electronics="plum", utility="pink", education="clay", build="sea", furniture="sun", food="pink", fashion="sea", beauty="plum",
          car="clay", bike="pink", event="sea", travel="sun", fun="clay", farm="sea", pets="sun", office="plum", courier="pink", health="sea", jewellery="pink", hotel="plum", rent="clay", any="sun")


def subject(photo, *box):
    """The thing in the photo, without its background."""
    import cv2
    import numpy as np
    from PIL import Image
    from rembg import new_session, remove

    im = Image.open(photo).convert("RGB")
    solid = "solid" in box  # one closed shape without holes, such as a cushion
    wipe = [b[5:].split(":") for b in box if b.startswith("wipe=")]  # something that does not belong to it, in parts of the cut picture
    box = [b for b in box if b[0].isdigit() or b[0] == "."]
    if box:
        w, h = im.size
        x0, y0, x1, y1 = map(float, box)
        im = im.crop((int(x0 * w), int(y0 * h), int(x1 * w), int(y1 * h)))
    im.thumbnail((1400, 1400))
    done = np.array(remove(im, session=new_session("isnet-general-use"), alpha_matting=False).convert("RGBA"))
    alpha = done[..., 3]
    alpha[alpha < 40] = 0
    for area in wipe:
        x0, y0, x1, y1 = (int(float(v) * alpha.shape[i % 2 == 0]) for i, v in enumerate(area))
        alpha[y0:y1, x0:x1] = 0
    n, marks, stats, _ = cv2.connectedComponentsWithStats((alpha > 90).astype("uint8"))
    big = stats[1:, cv2.CC_STAT_AREA].max()
    for i in range(1, n):  # crumbs of the background go
        if stats[i, cv2.CC_STAT_AREA] < big * .04:
            alpha[marks == i] = 0
    if solid:
        hull = cv2.convexHull(cv2.findNonZero(cv2.morphologyEx((alpha > 90).astype("uint8"), cv2.MORPH_OPEN, np.ones((25, 25)))))
        done[..., :3] = np.array(im)
        alpha[:] = 0
        whole = np.zeros(alpha.shape, "uint8")
        cv2.fillConvexPoly(whole, hull, 255)
        alpha[:] = whole
    ys, xs = np.where(alpha > 90)
    return Image.fromarray(done).crop((xs.min(), ys.min(), xs.max() + 1, ys.max() + 1))


def cut(theme, photo, *box):
    finish(theme, subject(photo, *box))


def bag(theme, bag_photo, *parts):
    """A collage: things look out of a shopping bag. Each part: photo,x,y,width,turn (parts of the bag's width)."""
    from PIL import Image

    front = subject(bag_photo)
    front = front.resize((700, round(front.height * 700 / front.width)), Image.LANCZOS)
    page = Image.new("RGBA", (1100, front.height + 420))
    at = (200, 420)
    page.alpha_composite(front, at)
    for part in parts:
        photo, x, y, w, turn, *box = part.split(",")
        im = subject(photo, *box)
        im = im.resize((round(700 * float(w)), round(im.height * 700 * float(w) / im.width)), Image.LANCZOS).rotate(float(turn), expand=True, resample=Image.BICUBIC)
        page.alpha_composite(im, (at[0] + round(700 * float(x)), at[1] + round(700 * float(y))))
    mouth = front.crop((0, round(front.height * .235), 700, front.height))
    page.alpha_composite(mouth, (at[0], at[1] + round(front.height * .235)))
    finish(theme, page.crop(page.getbbox()))


def finish(theme, im):
    import cv2
    import numpy as np
    from PIL import Image, ImageFilter

    k = 400 / max(im.size)
    im = im.resize((max(1, round(im.width * k)), max(1, round(im.height * k))), Image.LANCZOS)
    pad = 16
    canvas = Image.new("RGBA", (im.width + 2 * pad, im.height + 2 * pad))
    canvas.paste(im, (pad, pad))
    a = np.array(canvas)[..., 3]
    edge = cv2.GaussianBlur(cv2.dilate((a > 110).astype("uint8") * 255, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (19, 19))), (5, 5), 0)
    edge = np.clip((edge.astype(int) - 90) * 3, 0, 255).astype("uint8")
    sticker = Image.new("RGBA", canvas.size, (255, 255, 255, 0))
    sticker.putalpha(Image.fromarray(edge))
    sticker.alpha_composite(canvas)
    small = sticker.copy()
    small.thumbnail((300, 300), Image.LANCZOS)
    small.save(OUT / "c" / f"{theme}.webp", quality=82, method=6)

    ground, light = GROUND[ON.get(theme, "sun")]
    S = 480
    tile = Image.new("RGBA", (S, S), ground)
    yy, xx = np.mgrid[0:S, 0:S]
    beam = ((np.arctan2(yy - S * .62, xx - S * .5) / np.pi * 9) % 2 < 1) * 255  # sun rays, like a hand-painted shop board
    rays = Image.new("RGBA", (S, S), light)
    rays.putalpha(Image.fromarray(beam.astype("uint8")).filter(ImageFilter.GaussianBlur(1)))
    tile.alpha_composite(rays)
    k = min(S * .84 / sticker.width, S * .8 / sticker.height)
    it = sticker.resize((round(sticker.width * k), round(sticker.height * k)), Image.LANCZOS)
    x, y = (S - it.width) // 2, (S - it.height) // 2
    shade = Image.new("RGBA", (S, S))
    shade.paste(Image.new("RGBA", it.size, (42, 11, 34, 120)), (x + 9, y + 11), it)
    tile.alpha_composite(shade)
    tile.alpha_composite(it, (x, y))
    tile.convert("RGB").resize((240, 240), Image.LANCZOS).save(OUT / "s" / f"{theme}.webp", quality=82, method=6)
    print(theme, small.size)


def film(name, source, start="0", *more):
    duo = "duo" in more
    centre = next((float(m) for m in more if m != "duo"), .5)
    W, H, LONG, FADE = 720, 880, 6, 1
    colour = ",hue=s=0,curves=r='0/0.13 0.4/0.74 0.8/1 1/1':g='0/0.03 0.4/0.06 0.8/0.7 1/0.95':b='0/0.1 0.4/0.32 0.8/0.2 1/0.75'" if duo else ",eq=saturation=1.12:contrast=1.04"
    still = Path(source).suffix.lower() in (".jpg", ".jpeg", ".png", ".webp")
    shape = f"scale={W}:{H}:force_original_aspect_ratio=increase,crop={W}:{H}:(iw-{W})*{centre}:(ih-{H})/2"
    if still:  # a slow camera move that ends where it began
        n = LONG * 24
        chain = f"[0:v]scale={W * 2}:{H * 2}:force_original_aspect_ratio=increase,crop={W * 2}:{H * 2}:(iw-ow)*{centre}:(ih-oh)/2{colour},zoompan=z='1.10-0.06*cos(2*PI*on/{n})':x='(iw-iw/zoom)*(0.5+0.35*sin(2*PI*on/{n}))':y='(ih-ih/zoom)/2':d={n}:s={W}x{H}:fps=24[v]"
        source_args = ["-i", source]
    else:
        chain = (f"[0:v]fps=24,{shape}{colour},setsar=1,split[a][b];[a]trim=0:{FADE},setpts=PTS-STARTPTS[head];[b]trim={FADE}:{LONG + FADE},setpts=PTS-STARTPTS[body];"
                 f"[body][head]xfade=transition=fade:duration={FADE}:offset={LONG - FADE}[v]")
        source_args = ["-ss", start, "-t", str(LONG + FADE + .5), "-i", source]
    subprocess.run(["ffmpeg", "-v", "error", "-y", *source_args, "-filter_complex", chain, "-map", "[v]", "-an", "-t", str(LONG), "-c:v", "libx264", "-preset", "slow", "-crf", "29", "-pix_fmt", "yuv420p", "-movflags", "+faststart", str(OUT / f"{name}.mp4")], check=True)
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", str(OUT / f"{name}.mp4"), "-frames:v", "1", "-c:v", "libwebp", "-quality", "74", str(OUT / f"{name}.webp")], check=True)
    print(name, (OUT / f"{name}.mp4").stat().st_size // 1024, "KB")


if __name__ == "__main__":
    for d in ("c", "s"):
        (OUT / d).mkdir(parents=True, exist_ok=True)
    {"cut": cut, "film": film, "bag": bag}[sys.argv[1]](*sys.argv[2:])

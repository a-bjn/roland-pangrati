"""Simulates painting each artwork and stores *when* every pixel gets painted.

Output per artwork, in public/art:
  <id>.webp       the artwork, resized for the web
  <id>-map.webp   grayscale atlas, three equal bands stacked top to bottom:
                    1. wash   time (0 = first stroke, 255 = last) of the broad brush
                    2. detail time of the fine brush
                    3. line   strength of the chalk underdrawing
  <id>-wash.webp  the loose first layer: every broad stroke in one colour
  phone/          the strokes (map and wash), smaller

The story scrolls (laid out by make-scrolls.mjs) get the same treatment, except
that their lettering is written: line after line, from left to right.

Run:  python scripts/make-strokes.py [id ...]
Needs Pillow and numpy.
"""
import json
import sys
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

import numpy as np
from PIL import Image, ImageFilter

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "reference" / "originals"
OUT = ROOT / "public" / "art"

# id: (source file, longest side of the web image)
WORKS = {
    "found": ("exhibitions__resonance__4.jpg", 1791),
    "visionary": ("2016-2015__roland-pangrati-2016-2015-01.jpg", 1800),
    "promise": ("exhibitions__resonance__1.jpg", 1200),
    "compass": ("exhibitions__resonance__3.jpg", 1791),
    "connection": ("exhibitions__resonance__5.jpg", 4096),
    "chance": ("artworks__1__i4.jpg", 1400),
    "voice": ("artworks__1__i3.jpg", 1300),
    "monolith": ("artworks__1__i5.jpg", 1400),
    "withme": ("artworks__1__i6.jpg", 1500),
    "sun": ("exhibitions__resonance__8.jpg", 2400),
    "within": ("artworks__1__1.jpg", 1900),
    "catharsis": ("artworks__1__i7.jpg", 1400),
    "concert": ("artworks__1__2.jpg", 1800),
    "rendezvous": ("artworks__1__i8.jpg", 1500),
    "idol": ("artworks__1__3.jpg", 1600),
    "reverberation": ("exhibitions__resonance__2.jpg", 1200),
    "lonelyfire": ("2018__10.jpg", 1300),
    "medusa": ("2018__05.jpg", 1500),
    "fragment": ("2018__01.jpg", 1800),
    "framed": ("2018__12.jpg", 1800),
}


SCROLLS = ROOT / "reference" / "scrolls"
STORY = [s["id"] for s in json.loads((ROOT / "src/lib/story.json").read_text("utf8"))]


def blur(a, r):
    im = Image.fromarray(np.clip(a * 255, 0, 255).astype(np.uint8))
    return np.asarray(im.filter(ImageFilter.GaussianBlur(r)), np.float32) / 255


def blur_f(a, r):
    """Gaussian blur of a signed float field."""
    lo, hi = float(a.min()), float(a.max())
    return blur((a - lo) / (hi - lo + 1e-9), r) * (hi - lo) + lo


def orientation(gray, r):
    """Direction that runs along the shapes (perpendicular to the gradient)."""
    g = blur(gray, r)
    gy, gx = np.gradient(g)
    jxx, jyy, jxy = (blur_f(v, r * 2) for v in (gx * gx, gy * gy, gx * gy))
    return 0.5 * np.arctan2(2 * jxy, jxx - jyy) + np.pi / 2


def chalk(gray):
    """Thin contour lines, as an artist would sketch them before painting."""
    g = blur(blur(gray, 4), 3)
    gy, gx = np.gradient(g)
    mag = np.hypot(gx, gy)
    dx = np.where(np.abs(gx) >= np.abs(gy) * 0.41, np.sign(gx), 0).astype(int)
    dy = np.where(np.abs(gy) >= np.abs(gx) * 0.41, np.sign(gy), 0).astype(int)
    h, w = mag.shape
    yy, xx = np.mgrid[0:h, 0:w]
    ahead = mag[np.clip(yy + dy, 0, h - 1), np.clip(xx + dx, 0, w - 1)]
    back = mag[np.clip(yy - dy, 0, h - 1), np.clip(xx - dx, 0, w - 1)]
    crest = (mag >= ahead) & (mag > back)
    strength = np.clip((mag / np.percentile(mag, 96) - 0.3) / 0.7, 0, 1)
    return np.clip(blur((crest * strength).astype(np.float32), 0.8) * 2.6, 0, 1)


def paint(gray, rng, width, length, spacing, dur, wander, rgb=None):
    """Lays strokes until the sheet is covered.

    Returns the first-touch time per pixel and, given rgb, the stroke colours.
    """
    h, w = gray.shape
    theta = orientation(gray, max(1.5, width * 0.35))
    gx = np.arange(-spacing, w + spacing, spacing)
    gy = np.arange(-spacing, h + spacing, spacing)
    px, py = np.meshgrid(gx, gy)
    pts = np.stack([px.ravel(), py.ravel()], 1) + rng.normal(0, spacing * 0.3, (px.size, 2))

    # A painter works area by area, not in rows: order by a smooth random field.
    field = blur(rng.random((h // 8 + 1, w // 8 + 1)).astype(np.float32), max(h, w) / 8 / 9)
    field = (field - field.min()) / (np.ptp(field) + 1e-9)
    ix = np.clip(pts[:, 0], 0, w - 1).astype(int)
    iy = np.clip(pts[:, 1], 0, h - 1).astype(int)
    key = field[iy // 8, ix // 8] * wander + iy / h * (1 - wander) + rng.normal(0, 0.05, len(pts))
    order = np.argsort(key)

    t = np.full((h, w), 9.0, np.float32)
    if rgb is not None:
        rgb = np.stack([blur(rgb[..., c], width * 0.16) for c in range(3)], -1)
        colour = rgb.copy()
    n = len(order)
    steps = 7
    for rank, k in enumerate(order):
        t0 = rank / n * (1 - dur)
        x, y = pts[k]
        th0 = theta[iy[k], ix[k]]
        half = width * rng.uniform(0.7, 1.15) / 2
        ds = length * rng.uniform(0.65, 1.3) / steps
        sign = 1 if np.cos(th0) >= 0 else -1  # mostly left to right, like a right hand
        path, d = [(x, y)], np.array([np.cos(th0), np.sin(th0)]) * sign
        x, y = x - d[0] * ds * steps / 2, y - d[1] * ds * steps / 2
        path = [(x, y)]
        for _ in range(steps):
            a = theta[int(np.clip(y, 0, h - 1)), int(np.clip(x, 0, w - 1))]
            v = np.array([np.cos(a), np.sin(a)])
            v = v if v @ d >= 0 else -v
            d = d * 0.55 + v * 0.45
            d /= np.hypot(*d) + 1e-9
            x, y = x + d[0] * ds, y + d[1] * ds
            path.append((x, y))
        p = np.array(path)
        x0, y0 = np.floor(p.min(0) - half - 1).astype(int)
        x1, y1 = np.ceil(p.max(0) + half + 2).astype(int)
        x0, y0, x1, y1 = max(x0, 0), max(y0, 0), min(x1, w), min(y1, h)
        if x1 <= x0 or y1 <= y0:
            continue
        yy, xx = np.mgrid[y0:y1, x0:x1].astype(np.float32)
        best = np.full(xx.shape, 1e9, np.float32)
        along = np.zeros_like(best)
        across = np.zeros_like(best)
        for i in range(steps):
            ax, ay = p[i]
            bx, by = p[i + 1] - p[i]
            L2 = bx * bx + by * by + 1e-9
            u = np.clip(((xx - ax) * bx + (yy - ay) * by) / L2, 0, 1)
            ex, ey = xx - ax - u * bx, yy - ay - u * by
            dist = np.hypot(ex, ey)
            m = dist < best
            best[m] = dist[m]
            along[m] = (i + u[m]) / steps
            across[m] = (np.sign(bx * ey - by * ex) * dist)[m]
        # Bristles: each hair starts late and runs dry at its own point.
        nb = max(5, int(width / 2.2))
        lag, dry = rng.random(nb) * 0.35, 1 - rng.random(nb) ** 2 * 0.35
        b = np.clip((across / half * 0.5 + 0.5) * (nb - 1), 0, nb - 1)
        b0 = b.astype(int)
        b1, f = np.minimum(b0 + 1, nb - 1), b - b0
        lg, dr = lag[b0] * (1 - f) + lag[b1] * f, dry[b0] * (1 - f) + dry[b1] * f
        inside = (best < half) & (along < dr)
        tt = t0 + dur * np.clip(along * 0.7 + lg, 0, 1)
        view = t[y0:y1, x0:x1]
        wet = inside & (tt < view)
        if rgb is not None:
            hair = 0.86 + 0.28 * rng.random(nb)
            shade = (hair[b0] * (1 - f) + hair[b1] * f)[..., None]
            colour[y0:y1, x0:x1][wet] = (rgb[iy[k], ix[k]] * shade)[wet]
        np.copyto(view, tt.astype(np.float32), where=wet)

    # Anything the brush missed is filled by the neighbouring strokes.
    for _ in range(60):
        hole = t > 1.5
        if not hole.any():
            break
        q = np.pad(t, 1, mode="edge")
        nb4 = np.minimum.reduce([q[:-2, 1:-1], q[2:, 1:-1], q[1:-1, :-2], q[1:-1, 2:]])
        t[hole] = nb4[hole] + 0.004
    t = np.clip(t, 0, 1)
    # Even pacing: equal scroll paints equal area.
    hist, edges = np.histogram(t, 512, (0, 1))
    cdf = np.concatenate([[0], np.cumsum(hist) / t.size])
    t = np.interp(t, edges, cdf).astype(np.float32)
    return t if rgb is None else (t, np.clip(colour, 0, 1))


def build(item):
    wid, (name, side) = item
    rng = np.random.default_rng(sum(map(ord, wid)))
    im = Image.open(SRC / name).convert("RGB")
    if wid == "connection":
        # The photo shows a white gap between the two six-fold screens: close it.
        a = np.asarray(im)
        im = Image.fromarray(a[:, a.min(2).mean(0) < 200])
    im.thumbnail((side, side), Image.LANCZOS)
    im.save(OUT / f"{wid}.webp", quality=84, method=6)

    # Map resolution: about 760 px on the short side is plenty for bristles.
    s = min(1, 760 / min(im.size), 3400 / max(im.size))
    mw, mh = round(im.width * s), round(im.height * s)
    small = im.resize((mw, mh), Image.LANCZOS)
    gray = np.asarray(small.convert("L"), np.float32) / 255
    m = min(mw, mh)

    rgb = np.asarray(small, np.float32) / 255
    wash, colour = paint(gray, rng, m * 0.095, m * 0.4, m * 0.046, 0.06, 0.8, rgb)
    detail = paint(gray, rng, m * 0.034, m * 0.15, m * 0.021, 0.035, 0.75)
    Image.fromarray((colour * 255).round().astype(np.uint8)).save(
        OUT / f"{wid}-wash.webp", quality=80, method=6
    )
    line = chalk(gray)

    atlas = np.concatenate([wash, detail, line], 0)
    Image.fromarray((atlas * 255).round().astype(np.uint8)).convert("RGB").save(
        OUT / f"{wid}-map.webp", quality=82, method=6
    )
    size = [(OUT / f"{wid}{x}.webp").stat().st_size // 1024 for x in ("", "-map", "-wash")]
    return wid, im.size, size


def write(wid):
    """A story scroll: picture and ground are painted, then the words are written."""
    rng = np.random.default_rng(sum(map(ord, wid)))
    full, bare = (
        np.asarray(Image.open(SCROLLS / f"{wid}{x}.png").convert("RGB"), np.float32) / 255
        for x in ("", "-bare")
    )
    lines = json.loads((SCROLLS / f"{wid}.json").read_text())
    h, w = full.shape[:2]
    # Long paper fibres in the dyed ground, and gold that is not quite even.
    ground = np.abs(bare - np.array([10, 17, 36]) / 255).max(2, keepdims=True) < 0.02
    fibre = blur_f(rng.normal(0, 1, (h, w)).astype(np.float32), 1) * 0.6
    cloud = blur_f(rng.normal(0, 1, (h // 16 + 1, w // 16 + 1)).astype(np.float32), 5)
    cloud = np.asarray(Image.fromarray(cloud / (np.abs(cloud).max() + 1e-9)).resize((w, h), Image.BICUBIC))
    tone = (1 + fibre * 0.5 + cloud * 0.16)[..., None]
    gold = np.abs(full - bare).max(2, keepdims=True)
    art = np.where(ground, full * (tone * (1 - gold) + (0.96 + cloud[..., None] * 0.14) * gold), full)
    im = Image.fromarray((np.clip(art, 0, 1) * 255).round().astype(np.uint8))
    im.save(OUT / f"{wid}.webp", quality=88, method=6)

    mw, mh = 760, round(760 * h / w)
    small = Image.fromarray((bare * 255).astype(np.uint8)).resize((mw, mh), Image.LANCZOS)
    gray = np.asarray(small.convert("L"), np.float32) / 255
    rgb = np.asarray(small, np.float32) / 255
    wash, colour = paint(gray, rng, mw * 0.095, mw * 0.4, mw * 0.046, 0.06, 0.6, rgb)
    detail = paint(gray, rng, mw * 0.034, mw * 0.15, mw * 0.021, 0.035, 0.6) * 0.34

    # Rows meet halfway between two lines; long lines take longer to write.
    lengths = np.array([r[2] - r[0] for r in lines]) + 0.05
    starts = 0.26 + 0.74 * np.concatenate([[0], np.cumsum(lengths)]) / lengths.sum()
    edges = [lines[0][1]] + [(a[3] + b[1]) / 2 for a, b in zip(lines, lines[1:])] + [1]
    x = (np.arange(mw) + 0.5) / mw
    for (left, _, right, _), y0, y1, a, b in zip(lines, edges, edges[1:], starts, starts[1:]):
        along = np.clip((x - left) / (right - left), 0, 1)
        detail[round(y0 * mh):round(y1 * mh)] = a + (b - a) * along

    atlas = np.concatenate([wash, detail, chalk(gray)], 0)
    Image.fromarray((np.clip(atlas, 0, 1) * 255).round().astype(np.uint8)).convert("RGB").save(
        OUT / f"{wid}-map.webp", quality=88, method=6
    )
    Image.fromarray((colour * 255).round().astype(np.uint8)).save(OUT / f"{wid}-wash.webp", quality=80, method=6)
    return wid, im.size, [(OUT / f"{wid}{s}.webp").stat().st_size // 1024 for s in ("", "-map", "-wash")]


def for_phones(wid):
    """The brush strokes at two thirds of the size, to save memory; the artwork itself stays whole, to stay sharp."""
    (OUT / "phone").mkdir(exist_ok=True)
    for part in ("-map", "-wash"):
        im = Image.open(OUT / f"{wid}{part}.webp").convert("RGB")
        # Whole thirds, so the three bands of a map stay equal.
        w, h = round(im.width * 2 / 3), round(im.height * 2 / 9) * 3
        im.resize((w, h), Image.LANCZOS).save(OUT / "phone" / f"{wid}{part}.webp", quality=84, method=6)


def make(wid):
    done = write(wid) if wid in STORY else build((wid, WORKS[wid]))
    for_phones(wid)
    return done


if __name__ == "__main__":
    OUT.mkdir(parents=True, exist_ok=True)
    pick = sys.argv[1:] or [*WORKS, *STORY]
    with ProcessPoolExecutor(4) as pool:
        for wid, dims, kb in pool.map(make, pick):
            print(wid, *dims, "KB:", json.dumps(kb), flush=True)

# Retouches product photos for the site: white backdrop -> studio gray, warm cast removed on charcoal flat-lays, 3:4 framing.
# Usage: python3 tools/retouch_products.py <folder with 1.JPEG..17.JPEG> images/products   (edit PLAN to map new photos)
import os, sys
import numpy as np
from PIL import Image, ImageOps, ImageFilter

SRC, OUT = sys.argv[1], sys.argv[2]
os.makedirs(OUT, exist_ok=True)
BG = 232            # soft light-gray studio background (matches site cards)
W, H = 1200, 1600   # 3:4, same as product cards

PLAN = {  # product -> [(source number, kind)] in display order; kind: flat = flat-lay, model = on-body
    "flannel":    [(16, "flat"), (17, "flat"), (6, "model"), (5, "model"), (7, "model"), (8, "model")],
    "sweatpants": [(1, "flat"), (2, "flat"), (12, "model"), (13, "model"), (14, "model")],
    "shorts":     [(3, "flat"), (4, "flat"), (9, "model"), (10, "model"), (11, "model")],
}
NEUTRALIZE = {1, 2, 3, 4}   # warm-cast flat-lays of the charcoal pieces
WARM_FLATS = {16, 17}       # flannel flat-lays shot warmer than the on-model photos


def blur_f(x, radius):
    """Approximate Gaussian blur of a float array: three separable box blurs (numpy only)."""
    r = max(1, int(round(radius * 0.58)))
    def box(v, axis):
        pad = [(0, 0), (0, 0)]; pad[axis] = (r + 1, r)
        c = np.cumsum(np.pad(v, pad, mode="edge"), axis=axis, dtype=np.float64)
        hi = np.take(c, np.arange(2 * r + 1, c.shape[axis]), axis=axis)
        lo = np.take(c, np.arange(0, c.shape[axis] - 2 * r - 1), axis=axis)
        return ((hi - lo) / (2 * r + 1)).astype(np.float32)
    out = x.astype(np.float32)
    for _ in range(3):
        out = box(box(out, 0), 1)
    return out


def even_lighting(a, radius, strength, glare_knee=0.0, max_gain=1.6):
    """Remove broad light falloff and glare from the subject, keep fabric detail.
    Divides out a large-scale estimate of the lighting (measured only on the subject),
    then optionally soft-compresses remaining hot spots."""
    subj = (a.min(axis=2) < 238).astype(np.float32)
    subj = blur_f(subj, 2) > 0.5
    m = subj.astype(np.float32)
    L = a.mean(axis=2) / 255
    illum = blur_f(L * m, radius) / np.maximum(blur_f(m, radius), 1e-3)
    target = np.median(illum[subj])
    gain = (target / np.maximum(illum, 1e-3)) ** strength
    gain = np.clip(gain, 0.6, max_gain)
    out = a.copy()
    out[subj] *= gain[subj][:, None]
    if glare_knee:
        # soften glare: compress the brightest broad areas, not small details like the SW embroidery
        Lb = blur_f(out.mean(axis=2) / 255 * m, 6) / np.maximum(blur_f(m, 6), 1e-3)
        sat = a.max(axis=2) - a.min(axis=2)
        knee = np.quantile(Lb[subj], glare_knee)
        over = np.clip(Lb - knee, 0, None)
        squeeze = 1 - over / np.maximum(Lb, 1e-3) * 0.55
        logo = (a.min(axis=2) > 185) & (sat < 25)       # the white embroidery stays bright
        squeeze[logo] = 1
        out[subj] *= squeeze[subj][:, None]
    return np.clip(out, 0, 255)


def soften_sheen(a, hi=0.6, lo=0.25):
    """Tone down sun glare on folds: shrink the mid-size light/dark band (fold highlights and
    their hard shadows), keep fine fabric texture and the white SW embroidery untouched."""
    subj = blur_f((a.min(axis=2) < 238).astype(np.float32), 2) > 0.5
    m = subj.astype(np.float32)
    L = a.mean(axis=2) / 255
    near = blur_f(L * m, 3) / np.maximum(blur_f(m, 3), 1e-3)
    far = blur_f(L * m, 22) / np.maximum(blur_f(m, 22), 1e-3)
    band = near - far
    k = np.where(band > 0, hi, lo)
    sat = a.max(axis=2) - a.min(axis=2)
    logo = blur_f(((a.min(axis=2) > 185) & (sat < 25)).astype(np.float32), 6) > 0.05
    k[logo] = 0
    newL = np.clip(L - k * band, 0.02, 1)
    out = a.copy()
    out[subj] *= (newL / np.maximum(L, 1e-3))[subj][:, None]
    return np.clip(out, 0, 255)


def cool_down(a, strength=0.35):
    garment = a.min(axis=2) < 225
    mean = a[garment].mean(axis=0)
    out = a.copy(); out[garment] *= (mean.mean() / mean) ** strength
    return np.clip(out, 0, 255)


def load(n):
    return np.asarray(ImageOps.exif_transpose(Image.open(f"{SRC}/{n}.JPEG")).convert("RGB"), np.float32)


def neutralize(a, strength=0.85):
    garment = a.min(axis=2) < 225
    mean = a[garment].mean(axis=0)
    gain = (mean.mean() / mean) ** strength          # gray-world on the garment only
    out = a.copy()
    out[garment] *= gain
    # small lift so flat-lays aren't murkier than the on-body shots
    out[garment] = 255 * (out[garment] / 255) ** 0.92
    return np.clip(out, 0, 255)


def backdrop_mask(orig):
    """Pure-white area connected to the photo's border = the real backdrop.
    White highlights inside the product or on skin aren't connected, so they're kept."""
    from PIL import ImageDraw
    nearwhite = (orig.min(axis=2) >= 246)
    m = Image.fromarray((nearwhite * 255).astype(np.uint8)).copy()   # copy: fromarray views are read-only
    h, w = nearwhite.shape
    seeds = [(x, 0) for x in range(0, w, 6)] + [(x, h - 1) for x in range(0, w, 6)] + \
            [(0, y) for y in range(0, h, 6)] + [(w - 1, y) for y in range(0, h, 6)]
    for xy in seeds:
        if m.getpixel(xy) == 255:
            ImageDraw.floodfill(m, xy, 128)
    return np.asarray(m) == 128


def white_to_gray(a, orig, kind):
    if kind == "model":
        # On-body shots: smooth highlight ramp. Also blends the original cut-out's pinholes in
        # bright skin into the backdrop tone instead of leaving white specks.
        lum = a.mean(axis=2, keepdims=True)
        t = np.clip((lum - 200) / 55, 0, 1)
        t = t * t * (3 - 2 * t)
        return a - t * (255 - BG)
    # Flat-lays: only the real backdrop (border-connected white) turns gray, so the white SW
    # embroidery stays bright. Soft 2px blend into the edge so there's no halo.
    bg = backdrop_mask(orig).astype(np.float32)
    near_bg = blur_f(bg, 2) > 0.02
    ramp = np.clip((orig.min(axis=2) - 200) / 55, 0, 1)
    t = np.maximum(bg, ramp * near_bg)[..., None]
    t = t * t * (3 - 2 * t)
    return a * (1 - t) + t * BG


def frame(im, kind):
    a = np.asarray(im, np.float32)
    content = a.min(axis=2) < BG - 6
    ys, xs = np.where(content)
    x0, x1, y0, y1 = xs.min(), xs.max(), ys.min(), ys.max()
    canvas = Image.new("RGB", (W, H), (BG,) * 3)
    if kind == "flat":
        crop = im.crop((x0, y0, x1 + 1, y1 + 1))
        s = min(W * 0.80 / crop.width, H * 0.80 / crop.height)
        crop = crop.resize((round(crop.width * s), round(crop.height * s)), Image.LANCZOS)
        canvas.paste(crop, ((W - crop.width) // 2, (H - crop.height) // 2))
    else:
        # on-body: keep the photographer's crop, just fit the full frame to 3:4 (pads the sides)
        s = H / im.height
        r = im.resize((round(im.width * s), H), Image.LANCZOS)
        canvas.paste(r, ((W - r.width) // 2, 0))
    return canvas


for product, shots in PLAN.items():
    for i, (n, kind) in enumerate(shots, 1):
        a = load(n)
        orig = a.copy()
        if n in NEUTRALIZE:
            a = neutralize(a)
        if n in WARM_FLATS:
            a = cool_down(a, strength=0.12)
        if kind == "flat":
            a = even_lighting(a, radius=70, strength=0.9, glare_knee=0.85)
            if n not in WARM_FLATS:      # plain fabric only: on plaid the "fold band" is the pattern itself
                a = soften_sheen(a)
        # on-body shots were lit softly already; relighting them only hurts skin tones
        a = white_to_gray(a, orig, kind)
        im = Image.fromarray(a.astype(np.uint8))
        im = frame(im, kind).filter(ImageFilter.UnsharpMask(radius=1.2, percent=40, threshold=2))
        path = f"{OUT}/{product}-{i}.jpg"
        im.save(path, quality=84, optimize=True, progressive=True)
        print(path, os.path.getsize(path) // 1024, "KB")

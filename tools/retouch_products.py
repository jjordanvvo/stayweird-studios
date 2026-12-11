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


def white_to_gray(a):
    # Map highlights toward BG: pure white -> BG, darks untouched. Smooth, so no cut-out halos.
    lum = a.mean(axis=2, keepdims=True)
    t = np.clip((lum - 200) / 55, 0, 1)
    t = t * t * (3 - 2 * t)
    return a - t * (255 - BG)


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
        if n in NEUTRALIZE:
            a = neutralize(a)
        a = white_to_gray(a)
        im = Image.fromarray(a.astype(np.uint8))
        im = frame(im, kind).filter(ImageFilter.UnsharpMask(radius=1.2, percent=40, threshold=2))
        path = f"{OUT}/{product}-{i}.jpg"
        im.save(path, quality=84, optimize=True, progressive=True)
        print(path, os.path.getsize(path) // 1024, "KB")

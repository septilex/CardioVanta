"""
Step 3 of 3: seamless tissue maps from the Anatomy Atelier patches (see README.md in this folder).

  python -I make_maps.py <patchDir> <publicTextureDir>

Per tissue, two 512 px tiles for the Explorer's triplanar shader (src/lib/explorer/engine/realism/tissue.ts):
  atelier-<tissue>-normal.webp  tangent-space normal from the patch's relief, the large-scale curvature removed
  atelier-<tissue>-tint.webp    colour relative to the patch's own mean (mid grey 128 = unchanged), so it varies the
                                heart's existing tissue colours instead of replacing them
Prints, as JSON, the file names and the physical tile length (the Atelier heart's ventricles scaled to the v3 heart: one
unit is about 90 mm).
"""
import hashlib
import json
import os
import sys

import numpy as np
from PIL import Image, ImageFilter

src, out = sys.argv[1:3]
os.makedirs(out, exist_ok=True)
N = 512
MM_PER_UNIT = 90
SIZE = {"muscle": 0.30, "lobule": 0.34, "vessel": 0.13}
# large-scale shape and shading removed above this many pixels
HIGHPASS = {"muscle": 34, "lobule": 60, "vessel": 34}


def blur(A, s):
    k = int(3 * s)
    g = np.exp(-0.5 * (np.arange(-k, k + 1) / s) ** 2)
    g /= g.sum()
    P = np.pad(A, k, mode="reflect")
    P = np.apply_along_axis(lambda v: np.convolve(v, g, "valid"), 0, P)
    return np.apply_along_axis(lambda v: np.convolve(v, g, "valid"), 1, P)


def seamless(A):
    """Cross-fades the tile with its half-shifted copy near the border, one axis at a time, so opposite edges match."""
    m = A.mean((0, 1), keepdims=True)
    A = A - m
    for axis in (0, 1):
        d = np.abs(np.linspace(-1, 1, N))
        w = np.clip((0.96 - d) / 0.45, 0, 1)
        w = w * w * (3 - 2 * w)
        w = w.reshape([-1 if i == axis else 1 for i in range(A.ndim)])
        A = (A * w + np.roll(A, N // 2, axis) * (1 - w)) / np.sqrt(w**2 + (1 - w) ** 2)  # keeps the contrast of the blend zone
    return A + m


info = {}
for name, size in SIZE.items():
    H = np.load(os.path.join(src, name + ".npy"))
    bad = np.isnan(H)
    if bad.mean() > 0.001:
        raise SystemExit(f"{name}: {bad.mean():.1%} of the patch misses the surface; move the patch")
    H[bad] = np.nanmean(H)
    hp = HIGHPASS[name]
    H = seamless(blur(H, 1.0) - blur(H, hp))
    px = size / N
    gy, gx = np.gradient(np.pad(H, 2, mode="wrap"))
    gx, gy = gx[2:-2, 2:-2] / px, gy[2:-2, 2:-2] / px
    n = np.stack([-gx, gy, np.ones_like(gx)], -1)
    n /= np.linalg.norm(n, axis=-1, keepdims=True)
    rgb = np.asarray(Image.open(os.path.join(src, name + ".png")).convert("RGB").filter(ImageFilter.GaussianBlur(0.6)), float) / 255
    lin = np.where(rgb <= 0.04045, rgb / 12.92, ((rgb + 0.055) / 1.055) ** 2.4)
    ratio = np.stack([lin[..., c] / blur(lin[..., c], hp * 1.6) for c in range(3)], -1)
    ratio = np.clip(seamless(ratio), 0.0, 1.99)
    info[name] = {"tileMm": round(size * MM_PER_UNIT, 1), "slopeRms": round(float(np.sqrt((gx**2 + gy**2).mean())), 3), "tintRms": round(float(ratio.std()), 3)}
    for kind, img in (("normal", n * 0.5 + 0.5), ("tint", ratio / 2)):
        im = Image.fromarray((np.clip(img, 0, 1) * 255 + 0.5).astype(np.uint8))
        tmp = os.path.join(out, f"atelier-{name}-{kind}.webp")
        im.save(tmp, quality=88, method=6)
        h = hashlib.sha256(open(tmp, "rb").read()).hexdigest()[:8]
        final = os.path.join(out, f"atelier-{name}-{kind}.{h}.webp")
        os.replace(tmp, final)
        info[name][kind] = {"file": os.path.basename(final), "bytes": os.path.getsize(final)}
print(json.dumps(info, indent=1))

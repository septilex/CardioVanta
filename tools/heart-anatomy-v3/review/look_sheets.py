"""Before/after sheets from two look.mjs runs: look_sheets.py <before> <after> <dream image> <out>. Only crops and scales."""
import sys
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

before, after, dream, out = map(Path, sys.argv[1:5])
out.mkdir(parents=True, exist_ok=True)
font = ImageFont.truetype("arial.ttf", 30)


def sheet(name, rows, width, height):
    """rows: lists of (caption, image); every image is fitted whole into width x height."""
    pad, cap = 16, 52
    columns = max(map(len, rows))
    page = Image.new("RGB", (pad + columns * (width + pad), pad + len(rows) * (height + cap + pad)), "#fffdfa")
    draw = ImageDraw.Draw(page)
    for r, row in enumerate(rows):
        for c, (caption, image) in enumerate(row):
            x, y = pad + c * (width + pad), pad + r * (height + cap + pad)
            fitted = image.copy()
            k = min(width / image.width, height / image.height)
            fitted = fitted.resize((round(image.width * k), round(image.height * k)), Image.LANCZOS)
            draw.text((x + 4, y + 8), caption, fill="#4a1020", font=font)
            page.paste(fitted, (x + (width - fitted.width) // 2, y + cap))
    page.save(out / name, quality=92)


load = lambda folder, name: Image.open(folder / f"{name}.png").convert("RGB")

# The dream heart cropped so that the heart fills the same share of the frame height as in the Explorer (0.89).
art = Image.open(dream).convert("RGB")
s = art.width / 1200
height = 353 / 0.89
centre = (620, 313)
w = height * 1174 / 950
crop = art.crop(tuple(round(v * s) for v in (centre[0] - w / 2, centre[1] - height / 2, centre[0] + w / 2, centre[1] + height / 2)))
sheet("01-dream-before-after.jpg", [[("Dream (concept art)", crop), ("Before", load(before, "front")), ("After Phase B", load(after, "front"))]], 1000, 809)
pairs = lambda names: [[(f"Before: {label}", load(before, n)), (f"After: {label}", load(after, n))] for n, label in names]
sheet("02-internal-before-after.jpg", pairs([("internal-left-ventricle", "left ventricle"), ("internal-right-ventricle", "right ventricle"), ("internal-left-atrium", "left atrium"), ("internal-right-atrium", "right atrium")]), 1000, 809)
sheet("03-cross-sections-before-after.jpg", pairs([("cut-four-chamber", "four-chamber"), ("cut-short-axis", "short-axis"), ("cut-valve-plane", "valve plane")]), 1000, 809)
sheet("04-mobile-before-after.jpg", [[("Before", load(before, "mobile-front-page")), ("After", load(after, "mobile-front-page")), ("After: Internal View", load(after, "mobile-internal-left-ventricle-page"))]], 780, 1688)
for name in ("front-page", "internal-left-ventricle-page", "mobile-front-page"):
    load(after, name).save(out / f"after-{name}.jpg", quality=90)
    load(before, name).save(out / f"before-{name}.jpg", quality=90)

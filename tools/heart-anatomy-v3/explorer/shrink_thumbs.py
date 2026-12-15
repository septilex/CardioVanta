"""python -I tools/heart-anatomy-v3/explorer/shrink_thumbs.py <rawDir>
Resizes the pictures thumbs.mjs rendered to 192 px squares with a 128-colour palette, into public/explorer/thumbs, and
the card pictures (card-<name>.png) to 348 x 300 WebP, into public/explorer/cards."""
import glob, os, sys
from PIL import Image

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", ".."))
OUT = os.path.join(ROOT, "public", "explorer", "thumbs")
CARDS = os.path.join(ROOT, "public", "explorer", "cards")
os.makedirs(OUT, exist_ok=True)
os.makedirs(CARDS, exist_ok=True)
for path in sorted(glob.glob(os.path.join(sys.argv[1], "*.png"))):
    name = os.path.basename(path)
    if name.startswith("card-"):
        Image.open(path).convert("RGB").resize((348, 300), Image.LANCZOS).save(os.path.join(CARDS, name[5:-4] + ".webp"), quality=84)
        continue
    im = Image.open(path).convert("RGB").resize((192, 192), Image.LANCZOS)
    im.quantize(colors=128, method=Image.MEDIANCUT).save(os.path.join(OUT, os.path.basename(path)), optimize=True)
print("thumbs", len(os.listdir(OUT)))

"""python -I tools/heart-anatomy-v3/explorer/shrink_thumbs.py <rawDir>
Resizes the pictures thumbs.mjs rendered to 192 px squares with a 128-colour palette, into public/explorer/thumbs."""
import glob, os, sys
from PIL import Image

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", ".."))
OUT = os.path.join(ROOT, "public", "explorer", "thumbs")
os.makedirs(OUT, exist_ok=True)
for path in sorted(glob.glob(os.path.join(sys.argv[1], "*.png"))):
    im = Image.open(path).convert("RGB").resize((192, 192), Image.LANCZOS)
    im.quantize(colors=128, method=Image.MEDIANCUT).save(os.path.join(OUT, os.path.basename(path)), optimize=True)
print("thumbs", len(os.listdir(OUT)))

"""Find cell nuclei in a stained slide and export them for the sketch.

Usage (from the project folder, with the venv active):
    python python/nuclei.py data/raw/slide.jpg
Writes data/nuclei.js and data/nuclei_preview.png
"""
import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw
from skimage import color, feature, filters, io

W, H = 2160, 3840          # poster size, so the slide is cropped to the same shape
MAX_NUCLEI = 1200          # keep the strongest peaks only

path = Path(sys.argv[1])
out_dir = Path(__file__).resolve().parent.parent / "data"
out_dir.mkdir(exist_ok=True)

img = io.imread(path)[..., :3]                 # drop the alpha channel if there is one

# 1. Crop the slide to the poster's portrait shape (no stretching)
h, w = img.shape[:2]
target = W / H
if w / h > target:                             # too wide: trim the sides
    new_w = int(h * target)
    x0 = (w - new_w) // 2
    img = img[:, x0:x0 + new_w]
else:                                          # too tall: trim top and bottom
    new_h = int(w / target)
    y0 = (h - new_h) // 2
    img = img[y0:y0 + new_h]
h, w = img.shape[:2]

# 2. Separate the stains. Channel 0 is hematoxylin, the purple that colours nuclei.
hema = color.rgb2hed(img)[..., 0]
hema = filters.gaussian(hema, sigma=2)         # blur so each nucleus is one smooth bump

# 3. Each nucleus is a local peak in that channel
peaks = feature.peak_local_max(
    hema,
    min_distance=max(4, w // 90),              # nuclei can't sit closer than this
    threshold_rel=0.25,                        # ignore faint peaks
)
strength = hema[peaks[:, 0], peaks[:, 1]]
order = np.argsort(strength)[::-1][:MAX_NUCLEI]
peaks, strength = peaks[order], strength[order]

# 4. Export as 0..1 coordinates. A .js file (not .json) because browsers block
#    fetch() on local files, but a script tag works fine.
pts = [[round(float(c) / w, 4), round(float(r) / h, 4)] for r, c in peaks]
(out_dir / "nuclei.js").write_text("const NUCLEI = " + json.dumps({"n": len(pts), "pts": pts}) + ";\n")

# 5. Preview so you can check it found real nuclei
prev = Image.fromarray(img).convert("RGB")
d = ImageDraw.Draw(prev)
rad = max(2, w // 200)
for r, c in peaks:
    d.ellipse([c - rad, r - rad, c + rad, r + rad], outline=(0, 255, 0))
prev.save(out_dir / "nuclei_preview.png")
print(f"{len(pts)} nuclei found in {path.name}. Check data/nuclei_preview.png")
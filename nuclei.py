"""Prepare tissue slides for the sketch: find the cell nuclei and pack the image.

Usage (from the project folder, with the venv active):
    python nuclei.py data/raw/muscle.jpg data/raw/skin.jpg ...   # your own slides
    python nuclei.py --demo                                       # scikit-image sample slide

Writes:
    data/tissue.js          every slide: its name, the image, and its nuclei
    data/preview/<name>.png check these to make sure real nuclei were found

Use slides at least ~1500 px wide. The screen is 4K, so small images look soft.
"""
# AI-assisted (Claude, Dec 9 2026): multi-slide support, image export, --demo,
# the output path fix, and stain detection that works beyond hematoxylin (Dec 9).
import base64
import io as pyio
import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw
from skimage import feature, filters, io

W, TISSUE_H = 2160, 2980   # tissue area of the poster (must match W and BAND_Y0 in sketch.js)
MAX_NUCLEI = 1200          # keep the strongest peaks only
IMG_MAX_W = 1200           # image width stored for the screen (keeps tissue.js small)

ROOT = Path(__file__).resolve().parent
out_dir = ROOT / "data"
(out_dir / "preview").mkdir(parents=True, exist_ok=True)


def crop_to_tissue(img):
    """Crop to the tissue area's shape (no stretching)."""
    h, w = img.shape[:2]
    target = W / TISSUE_H
    if w / h > target:                         # too wide: trim the sides
        new_w = int(h * target)
        x0 = (w - new_w) // 2
        return img[:, x0:x0 + new_w]
    new_h = int(w / target)                    # too tall: trim top and bottom
    y0 = (h - new_h) // 2
    return img[y0:y0 + new_h]


def find_nuclei(img):
    h, w = img.shape[:2]
    rgb = img.astype(float) / 255
    # Stain strength = how much green light is absorbed. Hematoxylin purple, eosin pink,
    # safranin magenta and red all absorb green; pale cytoplasm and bright gaps do not.
    stain = 1 - rgb[..., 1]
    # Ignore the black around a microscope's circular view (dark and grey, not stained)
    lum = rgb.mean(axis=2)
    sat = rgb.max(axis=2) - rgb.min(axis=2)
    stain[(lum < 0.3) & (sat < 0.25)] = 0
    stain = filters.gaussian(stain, sigma=max(1.5, w / 160))   # each nucleus becomes one smooth bump
    # Each nucleus is a local peak
    peaks = feature.peak_local_max(
        stain,
        min_distance=max(3, w // 70),          # nuclei can't sit closer than this
        threshold_rel=0.3,                     # ignore faint peaks
    )
    strength = stain[peaks[:, 0], peaks[:, 1]]
    order = np.argsort(strength)[::-1][:MAX_NUCLEI]
    return peaks[order]


def pack_image(img):
    """Image as a JPEG data URL. A data URL (not a file path) keeps the canvas
    exportable when the page is opened straight from disk (file://)."""
    im = Image.fromarray(img).convert("RGB")
    if im.width > IMG_MAX_W:
        im = im.resize((IMG_MAX_W, round(im.height * IMG_MAX_W / im.width)), Image.LANCZOS)
    buf = pyio.BytesIO()
    im.save(buf, "JPEG", quality=82)
    return "data:image/jpeg;base64," + base64.b64encode(buf.getvalue()).decode()


def load_slides(args):
    if args == ["--demo"]:
        from skimage import data
        # Colonic glands, IHC + hematoxylin. Center for Microscopy And Molecular
        # Imaging (CMMI), via scikit-image. No known copyright restrictions.
        return [("colon gland", data.immunohistochemistry())]
    return [(Path(a).stem.replace("_", " ").replace("-", " "), io.imread(a)) for a in args]


if len(sys.argv) < 2:
    sys.exit(__doc__)

slides = []
for name, img in load_slides(sys.argv[1:]):
    img = crop_to_tissue(img[..., :3])
    h, w = img.shape[:2]
    peaks = find_nuclei(img)
    pts = [[round(float(c) / w, 4), round(float(r) / h, 4)] for r, c in peaks]
    slides.append({"name": name, "src": pack_image(img), "n": len(pts), "pts": pts})

    # Preview so you can check it found real nuclei
    prev = Image.fromarray(img).convert("RGB")
    d = ImageDraw.Draw(prev)
    rad = max(2, w // 200)
    for r, c in peaks:
        d.ellipse([c - rad, r - rad, c + rad, r + rad], outline=(0, 255, 0))
    prev.save(out_dir / "preview" / f"{name.replace(' ', '_')}.png")
    print(f"{name}: {len(pts)} nuclei, {w}x{h}px")

# A .js file (not .json) because browsers block fetch() on local files, but a script tag works fine.
(out_dir / "tissue.js").write_text("const TISSUES = " + json.dumps(slides) + ";\n")
print(f"Wrote data/tissue.js with {len(slides)} slide(s). Check data/preview/")

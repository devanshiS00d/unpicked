"""Run a slide through VGG16 and export the deep-layer activations as a barcode matrix.

Usage (from the project folder, with the venv active):
    python python/bands.py data/raw/slide.jpg
Writes data/bands.js
"""
import json
import sys
from pathlib import Path

import numpy as np
import torch
from PIL import Image
from torchvision import models, transforms

W, H = 2160, 3840            # poster shape, so the crop matches nuclei.py
COLS = 72                    # columns in the barcode
ROWS_PER_LAYER = 10          # channels kept from each layer
# indices inside vgg16.features, and what they are called
LAYERS = {15: "relu3_3", 22: "relu4_3", 29: "relu5_3"}


def rows_from_activation(act, k=ROWS_PER_LAYER, cols=COLS):
    """act has shape [channels, height, width]. Returns k strings of 0/1, length cols.

    For each channel, take the strongest response down each column (max over height),
    keep the k channels whose response changes most across the width, stretch each
    to `cols` columns, and switch a cell on where it is above that channel's 65th percentile.
    """
    profile = act.max(axis=1)                          # [channels, width]
    keep = np.argsort(profile.var(axis=1))[::-1][:k]   # most varied channels
    rows = []
    for ch in keep:
        line = np.interp(np.linspace(0, profile.shape[1] - 1, cols),
                         np.arange(profile.shape[1]), profile[ch])
        on = line > np.percentile(line, 65)
        rows.append("".join("1" if v else "0" for v in on))
    return rows


if __name__ == "__main__":
    path = Path(sys.argv[1])
    out_dir = Path(__file__).resolve().parent.parent / "data"
    out_dir.mkdir(exist_ok=True)

    img = Image.open(path).convert("RGB")

    # 1. Same portrait crop as the nuclei script
    w, h = img.size
    target = W / H
    if w / h > target:
        new_w = int(h * target); x0 = (w - new_w) // 2
        img = img.crop((x0, 0, x0 + new_w, h))
    else:
        new_h = int(w / target); y0 = (h - new_h) // 2
        img = img.crop((0, y0, w, y0 + new_h))
    img = img.resize((576, 1024))                      # VGG accepts any size here

    # 2. Standard ImageNet preprocessing, then run the network layer by layer
    prep = transforms.Compose([
        transforms.ToTensor(),
        transforms.Normalize([0.485, 0.456, 0.406], [0.229, 0.224, 0.225]),
    ])
    x = prep(img).unsqueeze(0)
    vgg = models.vgg16(weights=models.VGG16_Weights.IMAGENET1K_V1).features.eval()

    groups = []
    with torch.no_grad():
        for i, layer in enumerate(vgg):
            x = layer(x)
            if i in LAYERS:
                act = x[0].numpy().copy()              # [channels, height, width]
                groups.append({"name": LAYERS[i], "rows": rows_from_activation(act)})

    (out_dir / "bands.js").write_text(
        "const BAND = " + json.dumps({"cols": COLS, "layers": groups}) + ";\n")
    print("Wrote data/bands.js with", sum(len(g["rows"]) for g in groups), "rows")
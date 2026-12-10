# Unpicked

Living tissue, consumed by a neural network and rewoven as data.

A generative signage piece for a vertical 4K screen (2160 × 3840) with an A3 pen-plotter output from the same system. It's built in plain HTML, Canvas and JavaScript and runs from a local file, with no server or build step.

## Concept

Neural networks are trying to turn life into statistics. This piece follows a real microscope slide of human tissue as it is read by a network. At the top it's alive: the slide's real cells, breathing slightly. Moving down, it's unpicked into a colour mosaic, its cell walls fray and drop loose threads, then everything is rewoven onto a grid, with nuclei turned into cross-stitches. At the bottom there's only data: rows of feature maps from convolution kernels run over the same slide.

The poster reads top to bottom like Georg Nees's *Schotter* (1968), but each step adds abstraction instead of randomness. The stitch vocabulary comes from Amir Zolfaqari's grid works, the idea of by-products from Olah et al., *Feature Visualization* (Distill, 2017), and the final band from Ryoji Ikeda's *test pattern*.

| Stage | What happens | Pen |
|---|---|---|
| 01 tissue | the real slide, Voronoi cell walls around its detected nuclei, hatched nuclei | 1 oxblood, 2 plum |
| 02 unpicked | slide breaks into palette squares; walls vanish, dash or droop | 1 oxblood |
| 03 rewoven | walls snap to a 60 px grid with elbow routing; nuclei become X stitches | 2 plum |
| threads | ~30 nuclei send a thread down to the band column that reads their part of the slide: a wobbling fibre in the tissue, then a circuit trace on the grid (45° jogs, vias, pads). On screen a pulse travels down each one. | 3 mustard |
| 04 data | 3 kernels × 10 channels; a stroke marks a channel firing | 3 mustard |

## Run it

Open `index.html` in Chrome (double-click it) and make it full screen on the 4K display. No server or build step.

| File | What it is |
|---|---|
| `index.html` | **the signage**: the nine stages full screen, one at a time, a filter passing between them |
| `poster.html` | the A3 sheet: all nine stages as a plot-ready SVG (button top-left) |
| `grid.html` | a variation: the nine stages side by side, with the specimen above |
| `flow.html` | a variation: one continuous image, tissue at the top to data at the bottom |

**How the signage moves.** Each stage holds as a still, drawn like its poster panel (5 s). Then a **filter** passes over it slowly (12 s), alternately top to bottom and left to right. What it has passed becomes the next stage and what is ahead stays the current one, along a ragged, drifting edge (2D noise), so the tissue is consumed in patches rather than wiped. At the filter, lines are caught and dragged along like pulled thread, and loose threads trail behind it in the new stage's ink. The tissue is woven together (cells → lattice → stitches → grid) and then unwoven into data. After stage 9 one more pass regrows fresh tissue with a new variant, and every second cycle the slide changes. About 2.5 minutes per cycle, and it never exactly repeats. Every frame is computed from the rules; nothing is a saved image.

Move the mouse to see the keys: **S** A3 SVG of this frame (plot-ready, one layer per ink), **P** PNG, **Space** pause, **R** new variant, **N** next slide. URL: `?t=40` jumps to a moment, `&paused`, `&variant=3`, `&slide=1`.

## Adding tissue slides

```
python -m venv .venv && source .venv/bin/activate
pip install numpy pillow scikit-image
python nuclei.py data/raw/root_tip.png data/raw/stem_section.jpg
```

This writes `data/tissue.js` (each slide's image, name and nuclei) and check images in `data/preview/`. `data/raw/` is git-ignored, so keep your originals there. Use slides at least ~1500 px wide, because the screen is 4K. `python nuclei.py --demo` rebuilds the demo slide.

## A3 poster: nine stages (poster.html)

Open `poster.html` (double-click it). It runs the same system nine times with the abstraction field frozen at one value per panel: 01 cells, 02 membranes, 03 first read, 04 unpicking, 05 stitched, 06 snapping, 07 sewn, 08 rewoven, 09 data. Each panel has its own ink, running from blood reds through ochre to machine blues. The bitmap title and tagline sit underneath; all type is outlined DM Sans, so the whole sheet plots. Click **download A3 svg**.

Layers: `grid` (faint reference grid and panel outlines), `stage1` … `stage9` (one pen each), `type`. Variations: `poster.html?slide=1` (stem section), `&variant=3`, `&x=580&y=700&size=1000` (the window into the slide, in px).

## Plotting

Every SVG export is plot-ready: A3 portrait (297 × 420 mm), lines only, no fills, no images, no live text (DM Sans is converted to outlines), at least 17 mm margins.

**Plot-safe by design.** A 0.4 mm pen can't draw lines closer than its own width without blotting, so exports use wider spacing than the screen: membrane rings 0.9 mm apart (at most 4 per cell), nuclei as 2 rings and a dot, stitch hatching 0.8 mm apart, cross-stitch 2 × 2. Strokes under 0.3 mm are dropped. Hatching is drawn as zigzags (one stroke per square) and strokes are merged and ordered to cut pen travel. About 9,000 strokes, 65–80 m of line: roughly an hour on an AxiDraw-style plotter.

**Layers are numbered in plotting order**, one pen each: `1 grid`, `2 stage 1 cells` … `10 stage 9 data`, `11 type`. AxiDraw can plot a single layer by its number. With fewer pens, plot several layers with the same pen: for example reds (2–4), ochres (5–7), blues (8–10).

**Design file (Inkscape):**
1. Open the SVG. Check the Layers panel (Layer → Layers and Objects): 11 layers.
2. Hide every layer except one and confirm it's the pen you expect.
3. Optional: add your name in Hershey Text (Extensions → Text → Hershey Text) on the `11 type` layer.
4. Save as Inkscape SVG for your design file, and as Plain SVG for the plotter.

## Membranes: the lattice

On the screen and the poster, cell walls are drawn as a **lattice**, after the "fig. 01" reference on the mood board. A regular grid of lines is laid over the tissue and each point is pulled toward its nearest cell wall, so the lines gather into woven bands along the walls and the cell interiors stay open around each nucleus. The grid is there from the start; the cells bend it. As the machine reads, the pull relaxes and the lattice straightens into the grid. `flow.html` uses ring membranes by default for speed (`flow.html?membranes=lattice` to compare); `?membranes=rings` works on every page.

## Type

The layout is set like a scientific figure: a thin frame around the system, a small header (`fig. 01 / root tip`), a ruler and stage labels up the left margin, and an ochre hairline that marks the front with its live position.


All text is lowercase DM Sans, to match the mood board. The title `unpicked` is a bitmap face I drew on a grid of blocks (see `GLYPHS` in `sketch.js`), after the pixel "g" on the mood board. Every few seconds a few of its blocks are unpicked to outlines. DM Sans is embedded in `fonts/dm-sans.js` because Chrome won't load a font file from a page opened from disk.

## Files

- `index.html`, `live.js`: the signage
- `grid.html`, `screen.js`: the nine-panel variation
- `stages.js`: the nine stages, shared by screen and poster
- `sketch.js`: the generative system (cells, fray, membranes, stitches, threads, kernels); `flow.html` runs it as one continuous image
- `style.css`
- `nuclei.py`: slide prep (nuclei detection and image packing)
- `data/tissue.js`: generated slide data
- `poster.html`, `poster.js`: the nine-stage A3 poster
- `fonts/dm-sans-ttf.js`: DM Sans as TrueType, for text outlines in the poster
- `libs/opentype.min.js`: text to outlines (opentype.js 2.0.1, MIT)
- `fonts/dm-sans.js`: DM Sans 400/500 (SIL Open Font License, `fonts/DM-Sans-OFL.txt`)
- `libs/d3-delaunay.min.js`: Voronoi (d3-delaunay v6, ISC license)

## Credits

- Slides: plant root tip (longitudinal section) and stem cross-section, stained micrographs I chose for the piece. *Add their sources here before submitting.*
- `python nuclei.py --demo` slide: colonic glands, IHC with hematoxylin. Center for Microscopy and Molecular Imaging (CMMI), via scikit-image; "no known copyright restrictions".
- AI-assisted code is marked in the source with `AI-assisted (Claude, <date>)` or `adapted from Claude`.

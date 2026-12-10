// Unpicked: a generative piece where a network consumes tissue and reweaves it as data.
// Screen (2160 x 3840) and A3 plotter SVG both come from one list of paths.
//
// Reading the poster top to bottom:
//   01 TISSUE    the real slide, its cell walls and nuclei (organic, slowly breathing)
//   02 UNPICKED  the slide breaks into a colour mosaic; walls fray, break and droop
//   03 REWOVEN   walls snap to the grid, nuclei become cross-stitches
//   04 DATA      feature maps from convolution kernels run over the slide
//
// AI-ASSISTED SECTIONS are marked "AI-assisted (Claude, <date>)". Unmarked code is mine.

// Fail loudly on the page if the library file is missing
if (typeof d3 === 'undefined') {
  document.body.insertAdjacentHTML('afterbegin',
    '<p style="color:white;font-size:40px">d3 did not load. Check libs/d3-delaunay.min.js</p>');
  throw new Error('d3 missing');
}

const W = 2160, H = 3840;                    // 4K portrait canvas
const GRID = 40;                             // grid spacing in px where the weave is fully digital (finer, Dec 9)
// AI-assisted (Claude, Dec 9 2026): the figure frame. The system draws inside it; type sits in the margins.
const FRAME = { x0: 110, y0: 170, x1: 2160 - 110, y1: 3330 };
const LAYERS = { 1: '#6b1f2a', 2: '#7a4a8c', 3: '#c99a2e' };  // pen 1 oxblood, pen 2 plum, pen 3 mustard
const BAND_Y0 = 2980, BAND_Y1 = 3290;        // the data band's zone, in px (BAND_Y0 matches TISSUE_H in nuclei.py)
const ctx = document.getElementById('c').getContext('2d');

// AI-assisted (Claude, Dec 9 2026): settings for motion, slides and export
const LASTNAME = 'LastName';                 // used in exported file names: change before submitting
const FPS = 12;                              // slow motion stays smooth while halving full-canvas work
const IMAGE_FPS = 4;                         // masks change slowly; reuse them between updates
const SLIDE_SECONDS = 180;                   // with several slides, each one is shown this long
const PAPER = '#efe6d2';                     // cream paper
const TITLE_INK = '#111111';                 // the bitmap title is black on every version (Dec 10)
// Mood board palette: the mosaic stage snaps the slide's colours to these
const PALETTE = ['#efe6d2', '#d9c6a0', '#c99a2e', '#b8b23a', '#6b6a4a', '#8a5a7e', '#7a4a8c', '#6b1f2a', '#3b2620'];

// Seeded random, so a frame can be reproduced exactly
let seed = 7;
function rand() { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; }

// Smooth 1D noise: the fray edge wobbles left to right
function hash(i) { const s = Math.sin(i * 127.1) * 43758.5453; return s - Math.floor(s); }
function noise1(x) {
  const i = Math.floor(x), f = x - i, t = f * f * (3 - 2 * f);
  return hash(i) + (hash(i + 1) - hash(i)) * t;
}
function smoothstep(a, b, x) {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

// ---------------------------------------------------------------------------
// AI-assisted (Claude, Dec 9 2026): time. T is the system's clock in seconds.
// The front (where tissue turns into grid) drifts up and down on two slow,
// unrelated sine waves, and the fray noise scrolls sideways, so the piece never
// exactly repeats but always stays inside the same range (safe for hours).
// ---------------------------------------------------------------------------
const params = new URLSearchParams(location.search);
let T = +params.get('t') || 0;               // ?t=120 starts at 2 minutes (handy for curating)
let variant = +params.get('variant') || 0;   // ?variant=3, or press R

function frontY(t) {
  return 1900 + 380 * Math.sin(t * 2 * Math.PI / 97) + 120 * Math.sin(t * 2 * Math.PI / 41);
}

// Abstraction a(x,y): 0 = organic tissue, 1 = digital grid. The noise shifts
// where the change happens, which makes the frayed boundary.
// AI-assisted (Claude, Dec 10 2026): poster.html freezes the whole field at one stage
let A_FIXED = null;
// AI-assisted (Claude, Dec 10 2026): index.html (live.js) supplies its own moving field
let A_FIELD = null;
function abstraction(x, y) {
  if (A_FIXED !== null) return A_FIXED;
  if (A_FIELD) return A_FIELD(x, y);
  const drift = T * 0.05 + variant * 31.7;
  const fray = (noise1(x * 0.004 + drift) - 0.5) * 500 + (noise1(x * 0.02 - drift * 2) - 0.5) * 120;
  const c = frontY(T) + fray;
  return smoothstep(c - 500, c + 500, y);
}

// Move a point toward its nearest grid corner by amount a
function warp(x, y) {
  const a = abstraction(x, y);
  const gx = Math.round(x / GRID) * GRID, gy = Math.round(y / GRID) * GRID;
  return [x + (gx - x) * a, y + (gy - y) * a];
}

// ---------------------------------------------------------------------------
// AI-assisted (Claude, Dec 9 2026): slides. data/tissue.js (made by nuclei.py)
// holds every slide's image and nuclei. Older data/nuclei.js files still work.
// ---------------------------------------------------------------------------
function loadSlideList() {
  if (typeof TISSUES !== 'undefined' && TISSUES.length)
    return TISSUES.map(s => ({ name: s.name, src: s.src, base: s.pts.map(([u, v]) => [u * W, v * BAND_Y0]) }));
  if (typeof NUCLEI !== 'undefined')         // old format: coordinates over the whole poster
    return [{ name: 'tissue', base: NUCLEI.pts.map(([u, v]) => [u * W, v * H]) }];
  console.warn('no tissue data loaded: using random placeholder nuclei');
  const base = [];
  for (let i = 0; i < 700; i++) base.push([rand() * W, rand() * BAND_Y0]);
  return [{ name: 'placeholder', base }];
}
const SLIDES = loadSlideList();
let slide = null, slideIndex = -1;

function setSlide(i) {
  slideIndex = i;
  slide = SLIDES[i];
  lastImageT = -Infinity;
  if (!slide.maps) slide.maps = featureMaps(slide);   // nuclei-only maps until the image loads
  if (slide.src && !slide.img) {
    const img = new Image();
    img.onload = () => { slide.img = img; prepareImage(slide); lastImageT = -Infinity; };
    img.src = slide.src;
  }
}

// Downsampled copies of the slide: one at grid resolution, its colours snapped
// to the palette (the mosaic stage), plus the feature maps for the data band.
function prepareImage(s) {
  const cols = W / GRID, rows = Math.ceil(BAND_Y0 / GRID);
  const m = document.createElement('canvas');
  m.width = cols; m.height = rows;
  const mc = m.getContext('2d');
  mc.drawImage(s.img, 0, 0, cols, rows);
  const px = mc.getImageData(0, 0, cols, rows);
  const pal = PALETTE.map(h => [1, 3, 5].map(k => parseInt(h.slice(k, k + 2), 16)));
  s.mosaicIdx = new Uint8Array(cols * rows);   // palette index per grid cell, for the stitches
  for (let k = 0; k < px.data.length; k += 4) {
    let best = pal[0], bd = Infinity;
    for (const c of pal) {
      const d = (c[0] - px.data[k]) ** 2 + (c[1] - px.data[k + 1]) ** 2 + (c[2] - px.data[k + 2]) ** 2;
      if (d < bd) { bd = d; best = c; }
    }
    s.mosaicIdx[k / 4] = pal.indexOf(best);
    px.data[k] = best[0]; px.data[k + 1] = best[1]; px.data[k + 2] = best[2];
  }
  mc.putImageData(px, 0, 0);
  s.mosaic = m;
  s.maps = featureMaps(s);
}

// ---------------------------------------------------------------------------
// AI-assisted (Claude, Dec 9 2026): the "network". A tiny convolution stage
// written by hand: three 3x3 kernels run over the slide at 72 x 128 cells.
//   group 0: vertical edges (Sobel x) on darkness
//   group 1: horizontal edges (Sobel y) on darkness
//   group 2: blobs (negative Laplacian) on hematoxylin blue = nuclei
// Each map keeps its strongest 38% of cells as 1s. Without an image, the maps
// come from a density map of the nuclei instead.
// ---------------------------------------------------------------------------
const FC = 72, FR = 128;
function featureMaps(s) {
  const dark = new Float32Array(FC * FR), blue = new Float32Array(FC * FR);
  if (s.img) {
    const c = document.createElement('canvas');
    c.width = FC; c.height = FR;
    const cc = c.getContext('2d');
    cc.drawImage(s.img, 0, 0, FC, FR);
    const d = cc.getImageData(0, 0, FC, FR).data;
    for (let i = 0; i < FC * FR; i++) {
      const r = d[i * 4], g = d[i * 4 + 1], b = d[i * 4 + 2];
      dark[i] = 1 - (0.299 * r + 0.587 * g + 0.114 * b) / 255;
      blue[i] = (b - (r + g) / 2) / 255;
    }
  } else {
    for (const [x, y] of s.base) {             // splat each nucleus into the grid
      const cx = Math.floor(x / W * FC), cy = Math.floor(y / BAND_Y0 * FR);
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const X = cx + dx, Y = cy + dy;
        if (X < 0 || Y < 0 || X >= FC || Y >= FR) continue;
        const w = dx || dy ? 0.4 : 1;
        dark[Y * FC + X] += w; blue[Y * FC + X] += w;
      }
    }
  }
  const conv = (src, k) => {
    const out = new Float32Array(FC * FR);
    for (let y = 1; y < FR - 1; y++) for (let x = 1; x < FC - 1; x++) {
      let v = 0;
      for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) v += src[(y + j) * FC + x + i] * k[(j + 1) * 3 + i + 1];
      out[y * FC + x] = v;
    }
    return out;
  };
  const binarise = m => {
    const sorted = Array.from(m).sort((a, b) => a - b);
    const cut = sorted[Math.floor(sorted.length * 0.62)];
    return m.map(v => (v > cut ? 1 : 0));
  };
  return [
    binarise(conv(dark, [-1, 0, 1, -2, 0, 2, -1, 0, 1]).map(Math.abs)),
    binarise(conv(dark, [-1, -2, -1, 0, 0, 0, 1, 2, 1]).map(Math.abs)),
    binarise(conv(blue, [0, -1, 0, -1, 4, -1, 0, -1, 0])),
  ];
}

// AI-assisted (Claude, Dec 9 2026): nuclei breathe. Each one wanders a few px on
// its own slow loop; the grid snap below cancels the motion, so life moves at
// the top and the data is still at the bottom.
function liveSites() {
  return slide.base.map(([x, y], i) => {
    const ph = hash(i * 1.7 + variant) * 6.283;
    return [x + 7 * Math.sin(T * 0.37 + ph), y + 7 * Math.cos(T * 0.29 + ph * 1.3)];
  });
}

// adapted from Claude, Dec 2 2026
// The fray. Inside the transition zone some walls vanish, some break into dashes,
// and some leave a loose drooping thread. Every choice comes from a stable random
// number h for the wall, so the same wall always makes the same choice.
// Returns true if the wall was handled here and should not be drawn normally.
// (Dec 9: h and id now come from the wall's two cells, so moving walls don't flicker.)
function fray(p, q, a, layer, paths, h, id, t) {
  const bump = 4 * a * (1 - a);                // 0 at the ends of the transition, 1 in the middle
  if (h < 0.30 * bump) return true;            // wall is unpicked entirely
  if (h < 0.50 * bump) {                       // wall breaks into two dashes
    const at = t => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t];
    paths.push({ layer, pts: [at(0), at(0.35)] });
    paths.push({ layer, pts: [at(0.55), at(0.9)] });
    return true;
  }
  if (h > 1 - 0.25 * bump) {                   // wall stays, plus a loose thread off its end
    const dx = q[0] - p[0], dy = q[1] - p[1], len = Math.hypot(dx, dy) || 1;
    const reach = 60 + 160 * hash(id * 0.53 + 1.1);
    const ux = dx / len, uy = dy / len;
    const sway = Math.sin(3 * 2 * Math.PI * T / SLIDE_SECONDS + 6.28 * h) * reach * 0.12;   // threads sway, 3 swings per slide
    paths.push({ layer, pts: [
      q,
      [q[0] + ux * reach * 0.5 + sway * 0.5, q[1] + uy * reach * 0.5 + reach * 0.1],
      [q[0] + ux * reach + sway, q[1] + uy * reach + reach * 0.4]       // droops with gravity
    ] });
  }
  return false;
}

// AI-assisted (Claude, Dec 9 2026): nuclei, which were not drawn before.
// Organic: a small hatched circle, like the hatched nuclei in my sketches.
// Rewoven: a cross-stitch X in its grid cell (Zolfaqari). Which one a nucleus
// becomes is decided by comparing its own random number to a, so the change
// is scattered through the fray rather than a straight line.
function addNuclei(sites, paths) {
  sites.forEach(([x, y], i) => {
    if (y > BAND_Y0 - 60) return;
    const a = abstraction(x, y);
    const h = hash(i * 3.17 + variant * 0.13);
    if (h < a) {
      const cx = Math.floor(x / GRID) * GRID + GRID / 2, cy = Math.floor(y / GRID) * GRID + GRID / 2;
      const px = x + (cx - x) * a, py = y + (cy - y) * a;
      const s = GRID * 0.2 * Math.min(1, 0.4 + a);
      paths.push({ layer: 2, pts: [[px - s, py - s], [px + s, py + s]] });
      paths.push({ layer: 2, pts: [[px - s, py + s], [px + s, py - s]] });
    } else {
      // Dec 10: concentric rings and a centre dot, after the "fig. 01" reference
      const r = (14 + 10 * hash(i * 5.3)) * (1 - 0.5 * a) * NUCLEUS_SCALE;
      for (const f of NUCLEUS_RINGS) {          // the smallest ring is the dot
        const ring = [], n = f < 0.2 ? 8 : 28;
        for (let k = 0; k <= n; k++) ring.push([x + r * f * Math.cos(k / n * 6.283), y + r * f * Math.sin(k / n * 6.283)]);
        paths.push({ layer: 2, pts: ring });
      }
    }
  });
}

// ---------------------------------------------------------------------------
// AI-assisted (Claude, Dec 10 2026): membranes. Each organic cell is drawn as a
// bundle of nested, rounded outlines (the polygon shrunk toward its nucleus,
// then corner-cut with Chaikin smoothing). The rings bunch up near the wall,
// so neighbouring cells overlap into a dense woven band, a moire like
// stitched membrane. As a rises the bundle thins out to a single wall.
// ---------------------------------------------------------------------------
function chaikin(pts, times) {                 // round the corners of a closed polygon
  for (let t = 0; t < times; t++) {
    const out = [];
    for (let i = 0; i < pts.length - 1; i++) {
      const [x0, y0] = pts[i], [x1, y1] = pts[i + 1];
      out.push([x0 * 0.75 + x1 * 0.25, y0 * 0.75 + y1 * 0.25], [x0 * 0.25 + x1 * 0.75, y0 * 0.25 + y1 * 0.75]);
    }
    out.push(out[0]);
    pts = out;
  }
  return pts;
}
const RINGS = [0.99, 0.95, 0.89, 0.81, 0.71];
// AI-assisted (Claude, Dec 10 2026): plot-safe settings, set by poster.js. A pen can't
// draw lines closer than its own width without blotting, so the poster asks for rings
// and stitches at a fixed minimum gap (in system px) instead of the screen's tight ones.
let MEMBRANE_GAP = null, MEMBRANE_MAX = 8, STITCH_GAP = null, STITCH_X = 3, NUCLEUS_RINGS = [1, 0.72, 0.46, 0.12], NUCLEUS_SCALE = 1.6;
function addMembranes(vor, sites, paths) {
  for (let i = 0; i < sites.length; i++) {
    const [sx, sy] = sites[i];
    if (sy > BAND_Y0 - 80) continue;
    const a = abstraction(sx, sy);
    if (a > 0.45) continue;                    // past here, walls take over (see build)
    const cell = vor.cellPolygon(i);
    if (!cell) continue;
    let fs;
    if (MEMBRANE_GAP) {                        // rings a fixed distance apart
      const r = cell.reduce((m, [x, y]) => m + Math.hypot(x - sx, y - sy), 0) / cell.length;
      const fit = Math.max(1, Math.floor(r * 0.5 / MEMBRANE_GAP));
      const n = Math.max(1, Math.round(Math.min(MEMBRANE_MAX, fit) * (1 - a / 0.45)));
      fs = Array.from({ length: n }, (_, k) => 1 - (k + 0.15) * MEMBRANE_GAP / r);
    } else {
      fs = RINGS.slice(0, Math.max(1, Math.round(RINGS.length * (1 - a / 0.45))));
    }
    for (const f of fs) {
      const shrunk = cell.map(([x, y]) => [sx + (x - sx) * f, sy + (y - sy) * f]);
      paths.push({ layer: 1, pts: chaikin(shrunk, 2) });
    }
  }
}

// ---------------------------------------------------------------------------
// AI-assisted (Claude, Dec 10 2026): lattice membranes, after the "fig. 01"
// reference on my mood board. A regular grid of lines is laid over the tissue and
// every point is pulled toward its nearest cell wall, so the lines bunch into
// dense woven bands where cells meet and open out around each nucleus. The grid
// is there from the start: the cells bend it. As the machine reads (a rises) the
// pull relaxes and the lattice straightens, until only walls are left (a >= 0.45).
//   nearest wall: for the nucleus i nearest a point, the wall with neighbour j is
//   the bisector; its distance is |sj - si| / 2 - (p - si) . n,  n = unit(sj - si)
//   pull: d -> R (d/R)^g for d < R (R = half the gap to j), g = 1 + 1.4 * pull,
//   never squeezing lines below 35% of their spacing (so a pen can still draw them)
// ---------------------------------------------------------------------------
// lattice on the screen and poster; rings in flow.html, where the lattice over the whole slide every frame is too slow
let MEMBRANE_STYLE = new URLSearchParams(location.search).get('membranes') || (window.POSTER_MODE ? 'lattice' : 'rings');
let LATTICE_STEP = 16, LATTICE_REGION = null; // poster/screen set the region to the reading window
function nearestWall(del, sites, x, y, hint) {
  // Soft minimum over the walls of the nearest cell: near a corner, both walls
  // count, which rounds the corners off (cells read as soft and round).
  const i = del.find(x, y, hint);
  const [sx, sy] = sites[i];
  const ws = [];
  for (const j of del.neighbors(i)) {
    const [tx, ty] = sites[j], L = Math.hypot(tx - sx, ty - sy) || 1;
    const nx = (tx - sx) / L, ny = (ty - sy) / L;
    ws.push({ d: L / 2 - ((x - sx) * nx + (y - sy) * ny), nx, ny, R: L / 2 });
  }
  if (!ws.length) return { d: 0, nx: 0, ny: 0, R: 1, i };
  const R = Math.min(...ws.map(w => w.R)), k = R * 0.18;
  let sum = 0, nx = 0, ny = 0;
  const dmin = Math.min(...ws.map(w => w.d));
  for (const w of ws) { const e = Math.exp(-(w.d - dmin) / k); sum += e; nx += w.nx * e; ny += w.ny * e; }
  const n = Math.hypot(nx, ny) || 1;
  return { d: dmin - k * Math.log(sum), nx: nx / n, ny: ny / n, R, i };
}
function addLattice(del, sites, paths) {
  const reg = LATTICE_REGION || { x: 0, y: 0, w: W, h: BAND_Y0 - 80 };
  const step = LATTICE_STEP, ds = Math.max(4, step * 0.4);
  let hint = 0;
  const pulled = (x, y) => {
    if (y > BAND_Y0 - 80) return null;
    const a = abstraction(x, y);
    if (a >= 0.45) return null;
    const pull = 1 - a / 0.45;
    const w = nearestWall(del, sites, x, y, hint);
    hint = w.i;
    const band = w.R * (0.22 + 0.33 * pull);  // lattice only along the walls; cell interiors stay open
    if (w.d >= band) return null;
    if (w.d <= 0) return [x, y];
    const g = 1 + 1.4 * pull;
    const d2 = Math.max(w.d * 0.35, band * Math.pow(w.d / band, g));
    return [x + w.nx * (w.d - d2), y + w.ny * (w.d - d2)];
  };
  const trace = (fixed, from, to, horizontal) => {
    let line = [];
    for (let v = from; v <= to; v += ds) {
      const p = horizontal ? pulled(v, fixed) : pulled(fixed, v);
      if (p) line.push(p);
      else { if (line.length > 1) paths.push({ layer: 1, pts: line }); line = []; }
    }
    if (line.length > 1) paths.push({ layer: 1, pts: line });
  };
  for (let y = Math.ceil(reg.y / step) * step; y <= reg.y + reg.h; y += step) trace(y, reg.x, reg.x + reg.w, true);
  for (let x = Math.ceil(reg.x / step) * step; x <= reg.x + reg.w; x += step) trace(x, reg.y, reg.y + reg.h, false);
}

// ---------------------------------------------------------------------------
// AI-assisted (Claude, Dec 10 2026): stitches. The colour mosaic as plottable
// line textures (the plot can't use the raster). Each grid cell that switches
// on gets a texture by its palette colour, after Zolfaqari's stitched grids:
//   plums / olive        -> pen 2, cross-stitch (3 x 3 small Xs)
//   reds / browns        -> pen 1, diagonal hatching
//   mustard / tan / lime -> pen 3, horizontal stripes
// Same on/off rule as the screen mosaic, so the two line up.
// ---------------------------------------------------------------------------
const STITCH_OF = [null, 3, 3, 3, 2, 2, 2, 1, 1];  // by PALETTE index (0 = cream: left empty)
function mosaicOn(cx, cy) {
  const Y = (cy + 0.5) * GRID;
  if (Y > BAND_Y0 - GRID) return false;
  const a = abstraction((cx + 0.5) * GRID, Y);
  const bump = 4 * a * (1 - a);
  return hash(cx * 7.3 + cy * 13.1 + variant) < (STITCH_CURVE ? STITCH_CURVE(a) : bump * 0.9);
}
// poster.js swaps in its own curve so stitching builds up and falls away across the nine stages
let STITCH_CURVE = null;
function addStitches(paths) {
  if (!slide.mosaicIdx) return;
  const cols = W / GRID, rows = Math.ceil(BAND_Y0 / GRID), pad = 4, sz = GRID - pad * 2;
  for (let cy = 0; cy < rows; cy++) for (let cx = 0; cx < cols; cx++) {
    if (!mosaicOn(cx, cy)) continue;
    const layer = STITCH_OF[slide.mosaicIdx[cy * cols + cx]];
    if (!layer) continue;
    const x0 = cx * GRID + pad, y0 = cy * GRID + pad;
    paths.push({ layer, pts: [[x0, y0], [x0 + sz, y0], [x0 + sz, y0 + sz], [x0, y0 + sz], [x0, y0]] });
    if (layer === 2) {
      const c = sz / STITCH_X, s = c * 0.32;
      for (let j = 0; j < STITCH_X; j++) for (let k = 0; k < STITCH_X; k++) {
        const mx = x0 + c * (j + 0.5), my = y0 + c * (k + 0.5);
        paths.push({ layer, pts: [[mx - s, my - s], [mx + s, my + s]] });
        paths.push({ layer, pts: [[mx - s, my + s], [mx + s, my - s]] });
      }
    } else if (layer === 1) {
      // diagonal hatching as one zigzag stroke (fewer pen lifts on the plotter)
      const zig = [], g = STITCH_GAP || 5;
      let flip = false;
      for (let d = g; d < sz * 2; d += g) {
        const ax = Math.max(0, d - sz), bx = Math.min(d, sz);
        const a = [x0 + ax, y0 + d - ax], b = [x0 + bx, y0 + d - bx];
        zig.push(...(flip ? [b, a] : [a, b]));
        flip = !flip;
      }
      paths.push({ layer, pts: zig });
    } else {
      const zig = [], g = STITCH_GAP || 4;     // stripes as one zigzag stroke
      let flip = false;
      for (let d = g; d < sz; d += g) {
        const a = [x0, y0 + d], b = [x0 + sz, y0 + d];
        zig.push(...(flip ? [b, a] : [a, b]));
        flip = !flip;
      }
      paths.push({ layer, pts: zig });
    }
  }
}

// ---------------------------------------------------------------------------
// AI-assisted (Claude, Dec 10 2026): circuit threads, the layers sewn together.
// A few nuclei each send a thread down to the data band column that reads
// their part of the slide (the band's 72 columns are the slide's 72 columns).
//   tissue  : the thread wobbles like a fibre, less as a rises
//   rewoven : it snaps onto the nearest grid line with a 45 degree jog and a via
//   data    : one more jog to its column, ending in a pad on the band
// THREADS keeps each route so the screen can send a pulse along it.
// ---------------------------------------------------------------------------
let THREADS = [];
const VIA_R = 5;
function circle(x, y, r, n = 10) {
  const pts = [];
  for (let k = 0; k <= n; k++) pts.push([x + r * Math.cos(k / n * 6.283), y + r * Math.sin(k / n * 6.283)]);
  return pts;
}
function addThreads(sites, paths) {
  THREADS = [];
  const bx0 = FRAME.x0 + 40, cw = (FRAME.x1 - 40 - bx0) / FC;
  const picked = sites.map((p, i) => [p, i]).filter(([[x, y], i]) => x > bx0 + 20 && x < FRAME.x1 - 60 && y > FRAME.y0 && y < BAND_Y0 - 300 && hash(i * 2.9 + 11 + variant) < 0.08).slice(0, 30);
  picked.forEach(([[x, y], i], n) => {
    const h = hash(i * 4.1 + 2);
    const route = [];
    // 1. fibre: wobble down until the tissue is half rewoven
    let yy = y;
    while (yy < BAND_Y0 - 300 && abstraction(x, yy) < 0.5) {
      const a = abstraction(x, yy);
      route.push([x + 16 * (1 - a) * Math.sin(yy * 0.025 + h * 6.28), yy]);
      yy += 12;
    }
    route.push([x, yy]);
    // 2. trace: jog onto the nearest grid line and run down it
    const gx = Math.round(x / GRID) * GRID;
    const yJog = yy + Math.abs(gx - x);
    route.push([gx, yJog]);
    // 3. into its column on the band, with lanes staggered so traces don't merge
    const col = Math.min(FC - 1, Math.max(0, Math.floor((x - bx0) / cw)));
    const tx = bx0 + cw * (col + 0.5);
    const yB = BAND_Y0 - 60 - (n % 5) * 14;
    route.push([gx, Math.max(yJog, yB - Math.abs(tx - gx))], [tx, Math.max(yJog, yB - Math.abs(tx - gx)) + Math.abs(tx - gx)], [tx, BAND_Y0 - 6]);
    paths.push({ layer: 3, pts: route, kind: 'thread' });
    paths.push({ layer: 3, pts: circle(gx, yJog, VIA_R) });                       // via where it is rewoven
    paths.push({ layer: 3, pts: [[tx - 6, BAND_Y0 - 12], [tx + 6, BAND_Y0 - 12], [tx + 6, BAND_Y0], [tx - 6, BAND_Y0], [tx - 6, BAND_Y0 - 12]] });  // pad
    THREADS.push({ route, phase: h });
  });
}
// Screen only: a pulse travelling down each thread, tissue to data
function drawPulses() {
  ctx.fillStyle = LAYERS[3];
  for (const { route, phase } of THREADS) {
    const lens = [0];
    for (let k = 1; k < route.length; k++) lens.push(lens[k - 1] + Math.hypot(route[k][0] - route[k - 1][0], route[k][1] - route[k - 1][1]));
    const total = lens.at(-1), d = ((T * 0.08 + phase) % 1) * total;
    let k = 1;
    while (k < lens.length - 1 && lens[k] < d) k++;
    const t = (d - lens[k - 1]) / (lens[k] - lens[k - 1] || 1);
    const x = route[k - 1][0] + (route[k][0] - route[k - 1][0]) * t, y = route[k - 1][1] + (route[k][1] - route[k - 1][1]) * t;
    ctx.beginPath(); ctx.arc(x, y, 9, 0, 6.283); ctx.fill();
  }
}

//  Dec 2 2026
// Data band: the machine's view. Each row is one channel, and a horizontal
// stroke means that channel fired across that span. No tissue left.
// (Dec 9, AI-assisted: rows now come from featureMaps() and scroll as the
// scanner moves down the slide; data/bands.js still overrides if present.)
function bandRows() {
  if (typeof BAND !== 'undefined') return BAND.layers.map(l => l.rows.map(r => Array.from(r, ch => ch === '1')));
  const scan = Math.floor(T * 2);              // 2 slide rows per second
  return slide.maps.map((m, g) => Array.from({ length: 10 }, (_, r) => {
    const y = (scan + r * 4 + g * 7) % FR;
    return Array.from({ length: FC }, (_, x) => m[y * FC + x] === 1);
  }));
}
const BAND_TURNS = [5, 3, 1];                // band groups scroll 5, 3 and 1 turns per slide, like Ikeda's data.matrix
function addBand(paths) {
  const groups = bandRows();
  const x0 = FRAME.x0 + 40, x1 = FRAME.x1 - 40, gap = 18;  // gap separates the layers
  const nRows = groups.reduce((n, g) => n + g.length, 0);
  const rowH = (BAND_Y1 - BAND_Y0 - gap * (groups.length - 1)) / nRows;
  let y = BAND_Y0;
  // Rows are arrays of true/false, so they rotate with concat (string + would turn
  // them into text and every cell would read as "on").
  groups.forEach((rows, g) => {
    for (const row0 of rows) {
      const n = row0.length;
      const k = Math.floor(T * n * BAND_TURNS[g % BAND_TURNS.length] / SLIDE_SECONDS) % n;   // columns scrolled so far
      const row = row0.slice(k).concat(row0.slice(0, k));
      const cw = (x1 - x0) / n;
      let c = 0;
      while (c < row.length) {
        if (!row[c]) { c++; continue; }
        let e = c;
        while (e < row.length && row[e]) e++;                      // end of this run of 1s
        paths.push({ layer: 3, pts: [[x0 + c * cw, y + rowH / 2], [x0 + e * cw, y + rowH / 2]] });
        c = e;
      }
      y += rowH;
    }
    y += gap;
  });
}

// elbow routing and fray added Dec 2
// Build every line as data first. Screen and SVG both draw from this list.
function build() {
  const sites = liveSites();
  const del = d3.Delaunay.from(sites);
  const vor = del.voronoi([0, 0, W, H]);
  const paths = [], seen = new Set(), seenId = new Set();
  for (let i = 0; i < sites.length; i++) {
    const cell = vor.cellPolygon(i);
    if (!cell) continue;
    for (let j = 0; j < cell.length - 1; j++) {
      const A = cell[j], B = cell[j + 1];
      // AI-assisted (Claude, Dec 9 2026): name each wall by the two cells it
      // separates (found by stepping just past the wall), so its random
      // choices stay the same while the cells breathe.
      const mx0 = (A[0] + B[0]) / 2, my0 = (A[1] + B[1]) / 2;
      const nb = del.find(mx0 + (mx0 - sites[i][0]) * 0.2, my0 + (my0 - sites[i][1]) * 0.2, i);
      const id = nb === i ? -(i * 64 + j + 1) : Math.min(i, nb) * 100003 + Math.max(i, nb);
      if (seenId.has(id)) continue;
      seenId.add(id);
      const h = hash(id * 0.0137 + variant * 7.1);

      const p = warp(...A), q = warp(...B);
      // Neighbouring cells can snap onto the same grid line, so skip duplicates (no double pen strokes)
      const key = [p, q].map(v => v.map(n => n.toFixed(1)).join(',')).sort().join('|');
      if (seen.has(key)) continue;
      seen.add(key);
      if (Math.hypot(q[0] - p[0], q[1] - p[1]) < 2) continue;     // wall collapsed to a point
      if (Math.max(p[1], q[1]) > BAND_Y0 - 40) continue;          // leave room for the data band
      const a = abstraction((p[0] + q[0]) / 2, (p[1] + q[1]) / 2);
      if (a < 0.35) continue;                  // organic walls are drawn as membranes instead (Dec 10)
      const layer = a < 0.5 ? 1 : 2;
      if (fray(p, q, a, layer, paths, h, id, T)) continue;
      // Elbow: at a=0 the middle point sits on the straight line, at a=1 on the corner
      const corner = hash(id * 0.71 + 3.3) < 0.5 ? [q[0], p[1]] : [p[0], q[1]];
      const mx = (p[0] + q[0]) / 2, my = (p[1] + q[1]) / 2;
      const mid = [mx + (corner[0] - mx) * a, my + (corner[1] - my) * a];
      paths.push({ layer, pts: [p, mid, q] });
    }
  }
  if (MEMBRANE_STYLE === 'lattice') addLattice(del, sites, paths);
  else addMembranes(vor, sites, paths);
  addStitches(paths);
  addNuclei(sites, paths);
  addThreads(sites, paths);
  addBand(paths);
  return paths;
}

// ---------------------------------------------------------------------------
// AI-assisted (Claude, Dec 9 2026): screen-only image layers (the plot stays
// line-only). Two masks, computed from a(x,y) each frame:
//   photo  : the real slide, fading out as a rises
//   mosaic : the slide as palette squares, each square switching on at its own
//            moment inside the fray, so the image breaks into pixels
// ---------------------------------------------------------------------------
// Composited at half size: the slide is at most 1200 px wide, so full 4K adds nothing but cost
const CW = W / 2, CH = H / 2;
const comp = document.createElement('canvas'); comp.width = CW; comp.height = CH;
const cctx = comp.getContext('2d');
const MW = 216, MH = 384;                      // photo mask: 10 px cells
const photoMask = document.createElement('canvas'); photoMask.width = MW; photoMask.height = MH;
const GC = W / GRID, GR = H / GRID;            // mosaic mask: one pixel per grid cell
const mosaicMask = document.createElement('canvas'); mosaicMask.width = GC; mosaicMask.height = GR;
let lastImageT = -Infinity;

function paintMask(canvas, cols, rows, alphaAt) {
  const c = canvas.getContext('2d'), im = c.createImageData(cols, rows);
  for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
    const k = (y * cols + x) * 4;
    im.data[k + 3] = 255 * alphaAt(x, y);
  }
  c.putImageData(im, 0, 0);
}
function layerThrough(src, mask, smooth, alpha) {
  cctx.globalCompositeOperation = 'copy';
  cctx.imageSmoothingEnabled = smooth;
  cctx.drawImage(src, 0, 0, CW, BAND_Y0 / 2);
  cctx.globalCompositeOperation = 'destination-in';
  cctx.imageSmoothingEnabled = smooth;
  cctx.drawImage(mask, 0, 0, CW, CH);
  ctx.globalAlpha = alpha;
  ctx.imageSmoothingEnabled = smooth;
  ctx.drawImage(comp, 0, 0, W, H);
  ctx.imageSmoothingEnabled = true;
  ctx.globalAlpha = 1;
}
function drawImages() {
  if (!slide.img) return;
  // Masks are repainted IMAGE_FPS times a second, but the layers are drawn every frame
  // (the background is repainted every frame, so skipping them would flicker).
  const repaint = T - lastImageT >= 1 / IMAGE_FPS;
  if (repaint) lastImageT = T;
  const sy = H / MH, sx = W / MW;
  if (repaint) paintMask(photoMask, MW, MH, (x, y) => {
    const Y = (y + 0.5) * sy;
    if (Y > BAND_Y0) return 0;
    return Math.pow(1 - abstraction((x + 0.5) * sx, Y), 1.6);
  });
  layerThrough(slide.img, photoMask, true, 0.92);
  if (repaint) paintMask(mosaicMask, GC, GR, (x, y) => {
    const Y = (y + 0.5) * GRID;
    if (Y > BAND_Y0 - GRID) return 0;
    const a = abstraction((x + 0.5) * GRID, Y);
    const bump = 4 * a * (1 - a);
    return hash(x * 7.3 + y * 13.1 + variant) < bump * 0.9 ? 1 : 0;
  });
  layerThrough(slide.mosaic, mosaicMask, false, 0.85);
}

function drawLines(paths) {
  ctx.lineWidth = 3;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (const layer of [1, 2, 3]) {           // one pen colour at a time
    ctx.beginPath();
    ctx.lineWidth = layer === 3 ? 3.5 : 2.6;   // stronger contours remain crisp at signage distance
    ctx.strokeStyle = LAYERS[layer];
    for (const path of paths) {
      if (path.layer !== layer) continue;
      ctx.moveTo(path.pts[0][0], path.pts[0][1]);
      for (let i = 1; i < path.pts.length; i++) ctx.lineTo(path.pts[i][0], path.pts[i][1]);
    }
    ctx.stroke();
  }
}

// ---------------------------------------------------------------------------
// AI-assisted (Claude, Dec 9 2026): signage type. All lowercase DM Sans, to
// match the mood board. Stage labels follow the front; a live readout rewards
// a close look.
// ---------------------------------------------------------------------------
const SANS = '"DM Sans", "Helvetica Neue", Arial, sans-serif';
// fonts/dm-sans.js holds the font as data, because Chrome won't load a font file from disk
function loadFonts() {
  if (typeof DM_SANS_400 === 'undefined') return Promise.resolve();
  const faces = [[DM_SANS_400, '400'], [DM_SANS_500, '500']].map(([src, weight]) =>
    new FontFace('DM Sans', `url(${src})`, { weight }).load().then(f => document.fonts.add(f)));
  return Promise.all(faces).catch(e => console.warn('DM Sans failed to load', e));
}
function clock(t) {
  const s = Math.floor(t);
  return [s / 3600, (s / 60) % 60, s % 60].map(v => String(Math.floor(v)).padStart(2, '0')).join(':');
}

// ---------------------------------------------------------------------------
// AI-assisted (Claude, Dec 9 2026): bitmap title. My own pixel letters, drawn
// as blocks on a grid like the reference "g" on my mood board. Rows 0-1 are
// ascenders, 2-6 the x-height, 7-8 descenders. Every few seconds a handful of
// blocks are "unpicked" to outlines, so the title is being read too.
// ---------------------------------------------------------------------------
const GLYPHS = {
  u: [2, ['X...X', 'X...X', 'X...X', 'X..XX', '.XX.X']],
  n: [2, ['X.XX.', 'XX..X', 'X...X', 'X...X', 'X...X']],
  p: [2, ['X.XX.', 'XX..X', 'X...X', 'XX..X', 'X.XX.', 'X....', 'X....']],
  i: [0, ['X', '.', 'X', 'X', 'X', 'X', 'X']],
  c: [2, ['.XXX.', 'X...X', 'X....', 'X...X', '.XXX.']],
  k: [0, ['X...', 'X...', 'X..X', 'X.X.', 'XX..', 'X.X.', 'X..X']],
  e: [2, ['.XXX.', 'X...X', 'XXXXX', 'X....', '.XXX.']],
  d: [0, ['....X', '....X', '.XX.X', 'X..XX', 'X...X', 'X..XX', '.XX.X']],
};
// Block positions (in block units) for a word
function bitmapBlocks(word) {
  const out = [];
  let col = 0;
  for (const ch of word) {
    const [top, rows] = GLYPHS[ch];
    rows.forEach((row, r) => [...row].forEach((v, c) => { if (v === 'X') out.push([col + c, top + r]); }));
    col += rows[0].length + 1;               // one empty column between letters
  }
  return out;
}
const TITLE = bitmapBlocks('unpicked');
const TB = 34, TX = FRAME.x0, TY = 3460;      // block size and top-left of the title, in px
function drawTitle() {
  const beat = Math.floor(T / 2.5);
  ctx.fillStyle = TITLE_INK;
  ctx.strokeStyle = TITLE_INK;
  ctx.lineWidth = 4;
  TITLE.forEach(([c, r], i) => {
    const x = TX + c * TB + TB * 0.07, y = TY + r * TB + TB * 0.07, s = TB * 0.86;
    ctx.beginPath();
    ctx.roundRect(x, y, s, s, TB * 0.16);
    if (hash(i * 9.1 + beat * 0.77) < 0.05) ctx.stroke();   // unpicked block
    else ctx.fill();
  });
}

// AI-assisted (Claude, Dec 9 2026): figure-style type, after the "fig. 01"
// reference on my mood board. Small lowercase labels in the margins, a ruler
// down the left edge, and a hairline marking the front with its live value.
function small(text, x, y, align = 'left', size = 24, color = '#6b6a4a') {
  ctx.font = `400 ${size}px ${SANS}`;
  ctx.textAlign = align;
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = color;
  ctx.fillText(text, x, y);
}
function drawType(nNuclei) {
  const f = frontY(T), ink = '#3b2620';
  // frame
  ctx.strokeStyle = ink; ctx.globalAlpha = 0.5; ctx.lineWidth = 1.5;
  ctx.strokeRect(FRAME.x0, FRAME.y0, FRAME.x1 - FRAME.x0, FRAME.y1 - FRAME.y0);
  ctx.globalAlpha = 1;

  // header
  small(`fig. 0${slideIndex + 1}  /  `, FRAME.x0, FRAME.y0 - 40, 'left', 26, ink);
  const w0 = ctx.measureText(`fig. 0${slideIndex + 1}  /  `).width;
  small(slide.name.toLowerCase(), FRAME.x0 + w0, FRAME.y0 - 40, 'left', 26, LAYERS[1]);
  small('tissue  /  representation  /  data', FRAME.x1, FRAME.y0 - 40, 'right', 26, ink);

  // left ruler: a tick every 120 px, longer every 600
  ctx.strokeStyle = ink; ctx.globalAlpha = 0.45; ctx.lineWidth = 1.5;
  ctx.beginPath();
  for (let y = FRAME.y0; y <= FRAME.y1; y += 120) {
    const long = (y - FRAME.y0) % 600 === 0;
    ctx.moveTo(FRAME.x0 - (long ? 34 : 18), y); ctx.lineTo(FRAME.x0 - 6, y);
  }
  ctx.stroke(); ctx.globalAlpha = 1;

  // stage labels, written up the left margin
  const stages = [
    ['01 tissue', (FRAME.y0 + f - 500) / 2],
    ['02 unpicked', f - 220],
    ['03 rewoven', Math.min(BAND_Y0 - 260, f + 420)],
    ['04 data', (BAND_Y0 + BAND_Y1) / 2],
  ];
  for (const [text, y] of stages) {
    ctx.save();
    ctx.translate(FRAME.x0 - 52, Math.max(FRAME.y0 + 120, y));
    ctx.rotate(-Math.PI / 2);
    small(text, 0, 0, 'center', 22, ink);
    ctx.restore();
  }

  // the front: a hairline with a dot and its live position
  ctx.strokeStyle = LAYERS[3]; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(FRAME.x0, f); ctx.lineTo(FRAME.x1 + 14, f); ctx.stroke();
  ctx.fillStyle = LAYERS[3];
  ctx.beginPath(); ctx.arc(FRAME.x1 + 22, f, 8, 0, 6.283); ctx.fill();
  ctx.font = `500 22px ${SANS}`;
  const tag = `front held  /  y ${Math.round(f)}`, tw = ctx.measureText(tag).width;
  ctx.fillStyle = PAPER; ctx.fillRect(FRAME.x1 - tw - 22, f - 42, tw + 16, 32);
  small(tag, FRAME.x1 - 14, f - 18, 'right', 22, LAYERS[3]);

  // footer: subtitle, bitmap title, readout
  small('living tissue, consumed by a neural network and rewoven as data', FRAME.x0, 3395, 'left', 30, ink);
  drawTitle();
  const scanRow = String(Math.floor(T * 2) % FR).padStart(3, '0');
  small(`${nNuclei} nuclei  /  ${THREADS.length} threads`, FRAME.x1, 3480, 'right', 24);
  small('kernels edge-v / edge-h / blob', FRAME.x1, 3518, 'right', 24);
  small(`scan ${scanRow} of ${FR}  /  t+${clock(T)}  /  v${variant}`, FRAME.x1, 3556, 'right', 24);
  small('generative system, html canvas, 2026', FRAME.x1, 3788, 'right', 22);
}

// AI-assisted (Claude, Dec 9 2026): the A3 window, shown while curating
let plotYOff = 700;                            // default window: includes the data band
const TB_MM = 3.4;                             // title block size on the A3, in mm
const PLOT_H_PX = (420 - 12 - 9 * TB_MM - 8) * W / 297;  // tissue part of the A3 sheet, in screen px
function drawPlotWindow() {
  ctx.save();
  ctx.strokeStyle = '#000';
  ctx.lineWidth = 6;
  ctx.setLineDash([30, 20]);
  ctx.strokeRect(8, plotYOff, W - 16, PLOT_H_PX);
  ctx.restore();
}

function draw(paths, forExport = false) {
  ctx.fillStyle = PAPER;
  ctx.fillRect(0, 0, W, H);
  ctx.save();                                  // the system stays inside the frame
  ctx.beginPath(); ctx.rect(FRAME.x0, FRAME.y0, FRAME.x1 - FRAME.x0, FRAME.y1 - FRAME.y0); ctx.clip();
  if (params.has('photo')) drawImages();       // clean line version by default (Dec 10); ?photo shows the slide and mosaic
  drawLines(paths);
  drawPulses();
  ctx.restore();
  drawType(slide.base.length);
  if (SLIDES.length > 1) {                     // fade through paper between slides
    const local = T % SLIDE_SECONDS;
    const f = 1 - Math.min(1, local / 3, (SLIDE_SECONDS - local) / 3);
    if (f > 0) { ctx.globalAlpha = f; ctx.fillStyle = PAPER; ctx.fillRect(0, 0, W, H); ctx.globalAlpha = 1; }
  }
  if (!forExport && document.body.classList.contains('ui')) drawPlotWindow();
}


// Cut a segment to a rectangle (Liang-Barsky). Returns null if fully outside.
function clipSeg(a, b, x0, y0, x1, y1) {
  let t0 = 0, t1 = 1;
  const dx = b[0] - a[0], dy = b[1] - a[1];
  const P = [-dx, dx, -dy, dy];
  const Q = [a[0] - x0, x1 - a[0], a[1] - y0, y1 - a[1]];
  for (let i = 0; i < 4; i++) {
    if (P[i] === 0) { if (Q[i] < 0) return null; }
    else {
      const t = Q[i] / P[i];
      if (P[i] < 0) { if (t > t1) return null; if (t > t0) t0 = t; }
      else { if (t < t0) return null; if (t < t1) t1 = t; }
    }
  }
  return [[a[0] + t0 * dx, a[1] + t0 * dy], [a[0] + t1 * dx, a[1] + t1 * dy]];
}
// adapted from Claude, Dec 2 2026
// Join segments that touch end to end into long strokes
function mergeSegs(segs) {
  const key = p => p[0].toFixed(2) + ',' + p[1].toFixed(2);
  const ends = new Map();
  segs.forEach((sg, i) => sg.forEach(p => {
    const k = key(p); if (!ends.has(k)) ends.set(k, []); ends.get(k).push(i);
  }));
  const used = new Array(segs.length).fill(false);
  const out = [];
  const next = p => {
    for (const i of ends.get(key(p)) || []) {
      if (used[i]) continue;
      used[i] = true;
      const [a, b] = segs[i];
      return key(a) === key(p) ? b : a;
    }
    return null;
  };
  for (let i = 0; i < segs.length; i++) {
    if (used[i]) continue;
    used[i] = true;
    const line = [segs[i][0], segs[i][1]];
    let n;
    while ((n = next(line[line.length - 1]))) line.push(n);
    while ((n = next(line[0]))) line.unshift(n);
    out.push(line);
  }
  return out;
}
// adapted from Claude, Dec 2 2026
// Order strokes so the pen travels the least between them
function sortLines(lines) {
  const out = []; let pos = [0, 0]; const rest = lines.slice();
  while (rest.length) {
    let best = 0, bestD = Infinity, flip = false;
    rest.forEach((ln, i) => {
      const d0 = Math.hypot(ln[0][0] - pos[0], ln[0][1] - pos[1]);
      const d1 = Math.hypot(ln.at(-1)[0] - pos[0], ln.at(-1)[1] - pos[1]);
      if (d0 < bestD) { bestD = d0; best = i; flip = false; }
      if (d1 < bestD) { bestD = d1; best = i; flip = true; }
    });
    const ln = rest.splice(best, 1)[0];
    if (flip) ln.reverse();
    out.push(ln); pos = ln[ln.length - 1];
  }
  return out;
}

function download(blob, name) {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = name;
  link.click();
}

// adapted from Claude, Dec 2 2026
// A3 is 297 x 420 mm, a different shape from 9:16, so the plot is a window into
// the system, not a scaled copy. yOff slides that window up and down.
// (Dec 9: exports the current frozen moment, with nuclei, and names the file.)
function buildSVG(paths, yOff) {
  const s = 297 / W, M = 12;                      // px to mm, and margin in mm
  const TITLE_H = 9 * TB_MM;                      // bitmap title at the foot of the sheet (Dec 9)
  const CLIP_Y1 = 420 - M - TITLE_H - 8;          // the tissue window stops above it
  let svg = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:inkscape="http://www.inkscape.org/namespaces/inkscape" width="297mm" height="420mm" viewBox="0 0 297 420">`;
  svg += `<!-- Unpicked | slide: ${slide.name} | t=${T.toFixed(1)}s | variant ${variant} | window y=${yOff}px -->`;
  for (const L of [1, 2, 3]) {
    // 1. polylines become segments in mm, cut to the margin box
    const segs = [];
    for (const p of paths) {
      if (p.layer !== L) continue;
      const mm = p.pts.map(([x, y]) => [x * s, (y - yOff) * s]);
      for (let k = 0; k < mm.length - 1; k++) {
        const c = clipSeg(mm[k], mm[k + 1], M, M, 297 - M, CLIP_Y1);
        if (c && Math.hypot(c[1][0] - c[0][0], c[1][1] - c[0][1]) > 0.05) segs.push(c);
      }
    }
    // 2. join into long strokes, then order them for the pen
    const lines = sortLines(mergeSegs(segs));
    svg += `<g id="pen${L}" inkscape:groupmode="layer" inkscape:label="pen${L}" fill="none" stroke="${LAYERS[L]}" stroke-width="0.4" stroke-linecap="round">`;
    for (const line of lines) {
      const d = line.map(([x, y], k) => `${k ? 'L' : 'M'}${x.toFixed(2)} ${y.toFixed(2)}`).join(' ');
      svg += `<path d="${d}"/>`;
    }
    svg += `</g>`;
  }
  // AI-assisted (Claude, Dec 9 2026): the title on its own layer. Each block is
  // an outlined square filled with hatching at pen spacing, so it plots solid.
  svg += `<g id="type" inkscape:groupmode="layer" inkscape:label="type" fill="none" stroke="${LAYERS[1]}" stroke-width="0.4" stroke-linecap="round">`;
  svg += `<path d="M${M} ${M} H${297 - M} V${CLIP_Y1} H${M} Z"/>`;   // frame around the tissue window
  const ty = 420 - M - TITLE_H, inset = TB_MM * 0.07, size = TB_MM * 0.86;
  for (const [c, r] of TITLE) {
    const x = M + c * TB_MM + inset, y = ty + r * TB_MM + inset;
    let d = `M${x.toFixed(2)} ${y.toFixed(2)} h${size.toFixed(2)} v${size.toFixed(2)} h${(-size).toFixed(2)} Z`;
    for (let k = 0.45; k < size; k += 0.45) d += ` M${x.toFixed(2)} ${(y + k).toFixed(2)} h${size.toFixed(2)}`;
    svg += `<path d="${d}"/>`;
  }
  svg += `</g>`;
  return svg + `</svg>`;
}
function stamp() { return `t${Math.floor(T)}_v${variant}`; }
function exportSVG() {
  // AI-assisted (Claude, Dec 10 2026): build this frame with plot-safe spacing
  // (lines >= ~0.8 mm apart at 297/2160 mm per px), then restore the screen settings
  const keep = [MEMBRANE_GAP, MEMBRANE_MAX, STITCH_GAP, STITCH_X, NUCLEUS_RINGS];
  const mmPerPx = 297 / W;
  MEMBRANE_GAP = 0.9 / mmPerPx; MEMBRANE_MAX = 4; STITCH_GAP = 0.8 / mmPerPx; STITCH_X = 2; NUCLEUS_RINGS = [1, 0.5, 0.12];
  const frame = build();
  [MEMBRANE_GAP, MEMBRANE_MAX, STITCH_GAP, STITCH_X, NUCLEUS_RINGS] = keep;
  const svg = buildSVG(frame, plotYOff);
  download(new Blob([svg], { type: 'image/svg+xml' }), `${LASTNAME}_FinalProject_plot_${stamp()}.svg`);
}
function exportPNG() {
  draw(build(), true);                         // redraw without the curating overlay
  document.getElementById('c').toBlob(b => download(b, `${LASTNAME}_FinalProject_frame_${stamp()}.png`));
}

// ---------------------------------------------------------------------------
// AI-assisted (Claude, Dec 9 2026): loop and controls. Controls only appear
// when the mouse moves, so nothing shows on the signage screen.
//   S  export A3 SVG of this moment     P  save this frame as PNG
//   Space  pause / play                 R  new variant
//   Up / Down  move the A3 window       N  next slide
// ---------------------------------------------------------------------------
let paused = params.has('paused'), last = 0, uiTimer = 0;
function frame(now) {
  requestAnimationFrame(frame);
  if (now - last < 1000 / FPS) return;
  const dt = Math.min(0.5, (now - last) / 1000);
  last = now;
  if (!paused) T += dt;
  const want = Math.floor(T / SLIDE_SECONDS) % SLIDES.length;
  if (want !== slideIndex) setSlide(want);
  draw(build());
}

function showUI() {
  document.body.classList.add('ui');
  clearTimeout(uiTimer);
  uiTimer = setTimeout(() => document.body.classList.remove('ui'), 3000);
}
window.addEventListener('mousemove', () => { if (!window.POSTER_MODE) showUI(); });
window.addEventListener('keydown', e => {
  if (window.POSTER_MODE) return;              // poster.html / index.html handle their own keys
  showUI();
  const k = e.key.toLowerCase();
  if (k === 's') exportSVG();
  else if (k === 'p') exportPNG();
  else if (k === 'r') variant++;
  else if (k === 'n') T = (Math.floor(T / SLIDE_SECONDS) + 1) * SLIDE_SECONDS + 3.5;
  else if (k === ' ') { paused = !paused; e.preventDefault(); }
  else if (k === 'arrowup') plotYOff = Math.max(0, plotYOff - 60);
  else if (k === 'arrowdown') plotYOff = Math.min(H - PLOT_H_PX, plotYOff + 60);
  else return;
  e.preventDefault();
});
setSlide(0);
// poster.html and index.html set POSTER_MODE and drive the system themselves
if (!window.POSTER_MODE) {
  document.getElementById('save').onclick = exportSVG;
  document.getElementById('png').onclick = exportPNG;
  loadFonts().then(() => requestAnimationFrame(frame));
}

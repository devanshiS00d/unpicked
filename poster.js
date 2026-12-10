// Unpicked: A3 poster. Nine frozen stages of the same system, from cells to interwoven data.
// Each panel runs build() from sketch.js with the abstraction field fixed at one value,
// then crops a square window of the slide. Everything is lines, so it plots.
//
// AI-assisted (Claude, Dec 10 2026): this whole file.
//
// URL options: poster.html?slide=1 (stem section)  &variant=2  &x=580&y=700&size=1000 (window, px)

const P_W = 297, P_H = 420;                    // A3 portrait, mm
const PANEL = 82, GAP = 8;                     // panel size and gap, mm
const PX0 = (P_W - (PANEL * 3 + GAP * 2)) / 2; // left edge of the grid of panels
const PY0 = 40;                                // top edge
// ---------------------------------------------------------------------------
// Geometry for one panel: segments in mm, grouped by pen
// ---------------------------------------------------------------------------
function panelOrigin(k) {
  return [PX0 + (k % 3) * (PANEL + GAP), PY0 + Math.floor(k / 3) * (PANEL + GAP + 6)];
}
function toPanel(k) {
  const [ox, oy] = panelOrigin(k), s = PANEL / WIN.size;
  return ([x, y]) => [ox + (x - WIN.x) * s, oy + (y - WIN.y) * s];
}
function clipToPanel(k, pts, out) {
  const [ox, oy] = panelOrigin(k), f = toPanel(k);
  const mm = pts.map(f);
  for (let i = 0; i < mm.length - 1; i++) {
    const c = clipSeg(mm[i], mm[i + 1], ox, oy, ox + PANEL, oy + PANEL);
    if (c && Math.hypot(c[1][0] - c[0][0], c[1][1] - c[0][1]) > 0.03) out.push(c);
  }
}

function stagePaths(k) {
  const st = STAGES[k], segs = [];
  if (st.data) {
    // The machine's view: 36 rows taken from the three feature maps, runs of 1s as strokes
    const [ox, oy] = panelOrigin(k), rows = 36, rh = PANEL / rows, cw = PANEL / FC;
    for (let r = 0; r < rows; r++) {
      const m = slide.maps[r % 3], y = Math.floor(r / 3) * 10 + (r % 3) * 3 + 4;
      let c = 0;
      while (c < FC) {
        if (!m[y * FC + c]) { c++; continue; }
        let e = c;
        while (e < FC && m[y * FC + e]) e++;
        const yy = oy + rh * (r + 0.5);
        segs.push([[ox + c * cw + 0.3, yy], [ox + e * cw - 0.3, yy]]);
        c = e;
      }
    }
    return segs;
  }
  A_FIXED = st.a;
  for (const p of build()) {
    if (p.kind === 'thread' && !st.threads) continue;
    clipToPanel(k, p.pts, segs);
  }
  A_FIXED = null;
  return segs;
}

// Faint reference grid (every 6 system grid cells) and the panel outline
function gridPaths(k) {
  const [ox, oy] = panelOrigin(k), segs = [], step = GRID * 6, s = PANEL / WIN.size;
  for (let x = Math.ceil(WIN.x / step) * step; x < WIN.x + WIN.size; x += step)
    segs.push([[ox + (x - WIN.x) * s, oy], [ox + (x - WIN.x) * s, oy + PANEL]]);
  for (let y = Math.ceil(WIN.y / step) * step; y < WIN.y + WIN.size; y += step)
    segs.push([[ox, oy + (y - WIN.y) * s], [ox + PANEL, oy + (y - WIN.y) * s]]);
  segs.push([[ox, oy], [ox + PANEL, oy]], [[ox + PANEL, oy], [ox + PANEL, oy + PANEL]],
            [[ox + PANEL, oy + PANEL], [ox, oy + PANEL]], [[ox, oy + PANEL], [ox, oy]]);
  return segs;
}

// ---------------------------------------------------------------------------
// Type: DM Sans turned into outlines with opentype.js, plus the bitmap title
// ---------------------------------------------------------------------------
const b64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0)).buffer;
const FONT = { 400: opentype.parse(b64(DM_SANS_TTF_400)), 500: opentype.parse(b64(DM_SANS_TTF_500)) };
function text(str, x, y, size, weight = 400, align = 'left') {
  const f = FONT[weight];
  const w = f.getAdvanceWidth(str, size);
  const x0 = align === 'right' ? x - w : align === 'center' ? x - w / 2 : x;
  return f.getPath(str, x0, y, size).toPathData(2);
}
function titlePaths(x, y, b) {                // bitmap "unpicked": outlined blocks with hatching
  let d = '';
  const inset = b * 0.07, size = b * 0.86;
  for (const [c, r] of TITLE) {
    const bx = x + c * b + inset, by = y + r * b + inset;
    // outline, then the hatching as one zigzag: one stroke per block
    d += `M${bx.toFixed(2)} ${by.toFixed(2)}h${size.toFixed(2)}v${size.toFixed(2)}h${(-size).toFixed(2)}Z`;
    let flip = false;
    d += `M${bx.toFixed(2)} ${(by + 0.7).toFixed(2)}`;
    for (let k = 0.7; k < size; k += 0.7) {
      d += `h${(flip ? -size : size).toFixed(2)}`;
      if (k + 0.7 < size) d += `v0.7`;
      flip = !flip;
    }
  }
  return d;
}

// ---------------------------------------------------------------------------
// Assemble the SVG: one Inkscape layer per pen
// ---------------------------------------------------------------------------
function layer(id, ink, inner, width = 0.35) {
  return `<g id="layer-${id.replace(/\s+/g, '-')}" inkscape:groupmode="layer" inkscape:label="${id}" fill="none" stroke="${ink}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round">${inner}</g>`;
}
function lineLength(l) { let L = 0; for (let i = 1; i < l.length; i++) L += Math.hypot(l[i][0] - l[i - 1][0], l[i][1] - l[i - 1][1]); return L; }
function segsToPaths(segs) {
  return sortLines(mergeSegs(segs).filter(l => lineLength(l) >= 0.3)).map(l => `<path d="${l.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(2)} ${y.toFixed(2)}`).join('')}"/>`).join('');
}

function buildPoster() {
  let svg = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:inkscape="http://www.inkscape.org/namespaces/inkscape" width="${P_W}mm" height="${P_H}mm" viewBox="0 0 ${P_W} ${P_H}">`;
  svg += `<!-- Unpicked poster | slide: ${slide.name} | variant ${variant} | window ${WIN.x},${WIN.y},${WIN.size}px -->`;

  // the reference grid under everything
  let grid = [];
  STAGES.forEach((_, k) => { grid = grid.concat(gridPaths(k)); });
  // Layers are numbered in plotting order (AxiDraw plots "1 ...", "2 ...": one pen per layer)
  svg += layer('1 grid', GRID_INK, segsToPaths(grid), PEN_MM);

  // one pen per stage
  STAGES.forEach((st, k) => {
    svg += layer(`${k + 2} stage ${k + 1} ${st.name}`, st.ink, segsToPaths(stagePaths(k)), PEN_MM);
  });

  // type: captions, rule, title, tagline, info
  let t = '';
  STAGES.forEach((st, k) => {
    const [ox, oy] = panelOrigin(k);
    t += `<path d="${text(`${String(k + 1).padStart(2, '0')}  ${st.name}`, ox, oy + PANEL + 5, 3.2, 500)}"/>`;
    t += `<path d="${text(st.data ? 'kernels' : `a ${st.a.toFixed(2)}`, ox + PANEL, oy + PANEL + 5, 3.2, 400, 'right')}"/>`;
  });
  const R = P_W - PX0, footY = PY0 + 3 * PANEL + 2 * (GAP + 6) + 14;
  t += `<path d="M${PX0} ${footY}H${R}"/>`;
  t += `<path d="${text('what a machine keeps', R, footY + 20, 6.2, 500, 'right')}"/>`;
  t += `<path d="${text('when it reads a living thing', R, footY + 28.5, 6.2, 500, 'right')}"/>`;
  const info = [
    `nine stages of one generative system, from cells to interwoven data`,
    `${slide.name} slide  ·  ${slide.base.length} detected nuclei  ·  voronoi cells, convolution kernels, stitched grid`,
    `ink runs from blood to bone to machine blue`,
  ];
  info.forEach((line, i) => { t += `<path d="${text(line, R, footY + 48 + i * 5.2, 3.2, 400, 'right')}"/>`; });
  svg += layer('11 type', TYPE_INK, t, PEN_MM);
  svg += layer('12 title', TITLE_INK, `<path d="${titlePaths(PX0, footY + 12, 3.6)}"/>`, PEN_MM);   // black title, its own pen
  return svg + '</svg>';
}

// ---------------------------------------------------------------------------
// Run: wait for the slide image (the stitches need it), draw, and offer the download
// ---------------------------------------------------------------------------
let POSTER_SVG = '';
// ---------------------------------------------------------------------------
// Plot-safe settings (AI-assisted, Claude, Dec 10 2026). The panels are drawn at
// PANEL / WIN.size mm per system px (0.082). With a 0.4 mm pen, lines need to be
// at least ~0.7 mm apart or the ink merges, so:
//   membrane rings 0.9 mm apart, at most 4 per cell; nuclei 2 rings + dot;
//   stitch hatching 0.8 mm apart, cross-stitch 2 x 2; strokes under 0.3 mm dropped.
// ---------------------------------------------------------------------------
const PEN_MM = 0.4;
const MM_PER_PX = PANEL / WIN.size;
MEMBRANE_GAP = 0.9 / MM_PER_PX; MEMBRANE_MAX = 4;
STITCH_GAP = 0.8 / MM_PER_PX; STITCH_X = 2;
NUCLEUS_RINGS = [1, 0.62, 0.26, 0.08]; NUCLEUS_SCALE = 1.9;   // bigger nuclei, rings ~1 mm apart
LATTICE_STEP = 1.1 / MM_PER_PX;                 // lattice lines 1.1 mm apart before the cells pull them
LATTICE_REGION = { x: WIN.x - 20, y: WIN.y - 20, w: WIN.size + 40, h: WIN.size + 40 };
STITCH_CURVE = a => (4 * a * (1 - a)) ** 2 * 0.55;   // sparser than the old flow: peaks at stage 5
function ready() { return slide && slide.img && slide.mosaicIdx; }
function posterFileName() { return `${LASTNAME}_FinalProject_poster_${slide.name.replace(' ', '_')}_v${variant}.svg`; }
function downloadPoster() { download(new Blob([buildPoster()], { type: 'image/svg+xml' }), posterFileName()); }

// On poster.html: draw the sheet. (index.html loads this file only for buildPoster.)
if (document.getElementById('sheet')) {
  document.getElementById('dl').onclick = () => download(new Blob([POSTER_SVG], { type: 'image/svg+xml' }), posterFileName());
  setSlide(+opt.get('slide') || 0);
  (function wait() {
    if (!ready()) return setTimeout(wait, 100);
    POSTER_SVG = buildPoster();
    document.getElementById('sheet').innerHTML = POSTER_SVG;
    window.POSTER_DONE = true;
  })();
}

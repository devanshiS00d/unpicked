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
const opt = new URLSearchParams(location.search);
const WIN = { x: +opt.get('x') || 580, y: +opt.get('y') || 700, size: +opt.get('size') || 1000 };

// Nine stages. a = how far the machine has read (0 = tissue, 1 = grid).
// Ink runs blood -> bone -> machine blue, so colour tells the same story.
const STAGES = [
  { name: 'cells',     a: 0.00, ink: '#9e1b2f' },
  { name: 'membranes', a: 0.14, ink: '#6b0f1a' },
  { name: 'first read', a: 0.26, ink: '#b8325a' },
  { name: 'unpicking', a: 0.38, ink: '#b5701b' },
  { name: 'stitched',  a: 0.50, ink: '#a67c00' },
  { name: 'snapping',  a: 0.64, ink: '#6f7d1c', threads: true },
  { name: 'sewn',      a: 0.80, ink: '#2f5d8a', threads: true },
  { name: 'rewoven',   a: 1.00, ink: '#1d3557', threads: true },
  { name: 'data',      data: true, ink: '#0b1a33' },
];
const GRID_INK = '#9fb3c8', TYPE_INK = '#3b1218';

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
    d += `M${bx.toFixed(2)} ${by.toFixed(2)}h${size.toFixed(2)}v${size.toFixed(2)}h${(-size).toFixed(2)}Z`;
    for (let k = 0.45; k < size; k += 0.45) d += `M${bx.toFixed(2)} ${(by + k).toFixed(2)}h${size.toFixed(2)}`;
  }
  return d;
}

// ---------------------------------------------------------------------------
// Assemble the SVG: one Inkscape layer per pen
// ---------------------------------------------------------------------------
function layer(id, ink, inner, width = 0.35) {
  return `<g id="${id}" inkscape:groupmode="layer" inkscape:label="${id}" fill="none" stroke="${ink}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round">${inner}</g>`;
}
function segsToPaths(segs) {
  return sortLines(mergeSegs(segs)).map(l => `<path d="${l.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(2)} ${y.toFixed(2)}`).join('')}"/>`).join('');
}

function buildPoster() {
  let svg = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:inkscape="http://www.inkscape.org/namespaces/inkscape" width="${P_W}mm" height="${P_H}mm" viewBox="0 0 ${P_W} ${P_H}">`;
  svg += `<!-- Unpicked poster | slide: ${slide.name} | variant ${variant} | window ${WIN.x},${WIN.y},${WIN.size}px -->`;

  // the reference grid under everything
  let grid = [];
  STAGES.forEach((_, k) => { grid = grid.concat(gridPaths(k)); });
  svg += layer('grid', GRID_INK, segsToPaths(grid), 0.25);

  // one pen per stage
  STAGES.forEach((st, k) => {
    svg += layer(`stage${k + 1}_${st.name.replace(' ', '-')}`, st.ink, segsToPaths(stagePaths(k)));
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
  t += `<path d="${titlePaths(PX0, footY + 12, 3.6)}"/>`;
  t += `<path d="${text('what a machine keeps', R, footY + 20, 6.2, 500, 'right')}"/>`;
  t += `<path d="${text('when it reads a living thing', R, footY + 28.5, 6.2, 500, 'right')}"/>`;
  const info = [
    `nine stages of one generative system, from cells to interwoven data`,
    `${slide.name} slide  ·  ${slide.base.length} detected nuclei  ·  voronoi cells, convolution kernels, stitched grid`,
    `ink runs from blood to bone to machine blue`,
  ];
  info.forEach((line, i) => { t += `<path d="${text(line, R, footY + 48 + i * 5.2, 3.2, 400, 'right')}"/>`; });
  svg += layer('type', TYPE_INK, t, 0.3);
  return svg + '</svg>';
}

// ---------------------------------------------------------------------------
// Run: wait for the slide image (the stitches need it), draw, and offer the download
// ---------------------------------------------------------------------------
let POSTER_SVG = '';
STITCH_CURVE = a => (4 * a * (1 - a)) ** 2 * 0.55;   // sparser than the screen: peaks at stage 5
function ready() { return slide && slide.img && slide.mosaicIdx; }
function render() {
  POSTER_SVG = buildPoster();
  document.getElementById('sheet').innerHTML = POSTER_SVG;
  window.POSTER_DONE = true;
}
document.getElementById('dl').onclick = () =>
  download(new Blob([POSTER_SVG], { type: 'image/svg+xml' }), `${LASTNAME}_FinalProject_poster_${slide.name.replace(' ', '_')}_v${variant}.svg`);

setSlide(+opt.get('slide') || 0);
(function wait() { ready() ? render() : setTimeout(wait, 100); })();

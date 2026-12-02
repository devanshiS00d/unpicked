// 4K portrait canvas, with a frayed boundary between organic and digital zones


const W = 2160, H = 3840;
// 4K portrait canvas
const GRID = 60;
// grid spacing in px where the weave is fully digital
const LAYERS = { 1: '#6b1f2a', 2: '#7a4a8c' };  // pen 1 oxblood, pen 2 plum
const ctx = document.getElementById('c').getContext('2d');

// Seeded random, so a frame can be reproduced exactly
let seed = 7;
function rand() { 
    seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; }

// smooth 1D noise: the fray edge wobbles left to right
function hash(i) { const s = Math.sin(i * 127.1) * 43758.5453; return s - Math.floor(s); }
function noise1(x) {
  const i = Math.floor(x), f = x - i, t = f * f * (3 - 2 * f);
  return hash(i) + (hash(i + 1) - hash(i)) * t;
}
function smoothstep(a, b, x) {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

// Abstraction a(x,y): 0 = organic tissue, 1 = digital grid. The noise shifts
// where the change happens, which makes the frayed boundary.
function abstraction(x, y) {
  const fray = (noise1(x * 0.004) - 0.5) * 500 + (noise1(x * 0.02) - 0.5) * 120;
  return smoothstep(1400 + fray, 2400 + fray, y);
}

// move a point toward its nearest grid corner by amount a
function warp(x, y) {
  const a = abstraction(x, y);
  const gx = Math.round(x / GRID) * GRID, gy = Math.round(y / GRID) * GRID;
  return [x + (gx - x) * a, y + (gy - y) * a];
}

function draw(paths) {
  ctx.lineWidth = 2;
  ctx.lineCap = 'round';
  for (const layer of [1, 2]) {
    ctx.beginPath();
    ctx.strokeStyle = LAYERS[layer];
    for (const path of paths) {
      if (path.layer !== layer) continue;
      ctx.moveTo(path.pts[0][0], path.pts[0][1]);
      for (let i = 1; i < path.pts.length; i++) {
        ctx.lineTo(path.pts[i][0], path.pts[i][1]);
      }
    }
    ctx.stroke();
  }
}

// Build every line as data first. Screen and SVG both draw from this list.
function build() {
  const sites = [];
  for (let i = 0; i < 700; i++) sites.push([rand() * W, rand() * H]);  // cell nuclei
  const vor = d3.Delaunay.from(sites).voronoi([0, 0, W, H]);
  const paths = [], seen = new Set();
  for (let i = 0; i < sites.length; i++) {
    const cell = vor.cellPolygon(i);
    if (!cell) continue;
    for (let j = 0; j < cell.length - 1; j++) {
      const p = warp(...cell[j]), q = warp(...cell[j + 1]);
      // Neighbouring cells share walls, so skip duplicates (no double pen strokes)
      const key = [p, q].map(v => v.map(n => n.toFixed(1)).join(',')).sort().join('|');
      if (seen.has(key)) continue;
      seen.add(key);
      const a = abstraction((p[0] + q[0]) / 2, (p[1] + q[1]) / 2);
      if (Math.hypot(q[0] - p[0], q[1] - p[1]) < 2) continue;
      // drop walls that collapsed to a point
        const corner = hash(p[0] * 0.13 + p[1] * 0.71) < 0.5 ? [q[0], p[1]] : [p[0], q[1]];
        const mx = (p[0] + q[0]) / 2, my = (p[1] + q[1]) / 2;
        const mid = [mx + (corner[0] - mx) * a, my + (corner[1] - my) * a];
        paths.push({ layer: a < 0.5 ? 1 : 2, pts: [p, mid, q] });
    }

  }
  return paths;
}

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

// Join segments that touch end to end into long strokes
function mergeSegs(segs) {
  const key = p => p[0].toFixed(2) + ',' + p[1].toFixed(2);
  const ends = new Map();                        // endpoint -> which segments touch it
  segs.forEach((sg, i) => sg.forEach(p => {
    const k = key(p);
    if (!ends.has(k)) ends.set(k, []);
    ends.get(k).push(i);
  }));
  const used = new Array(segs.length).fill(false);
  const out = [];
  const next = p => {                            // find an unused segment at p, return its far end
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
    while ((n = next(line[line.length - 1]))) line.push(n);   // grow forward
    while ((n = next(line[0]))) line.unshift(n);              // grow backward
    out.push(line);
  }
  return out;
}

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
    if (flip) ln.reverse();                       // start from the nearer end
    out.push(ln); pos = ln[ln.length - 1];
  }
  return out;
}

function exportSVG(paths, yOff = 400) {
  const s = 297 / W, M = 12;                      // px to mm, and margin in mm
  let svg = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:inkscape="http://www.inkscape.org/namespaces/inkscape" width="297mm" height="420mm" viewBox="0 0 297 420">`;
  for (const L of [1, 2]) {
    // 1. polylines become segments in mm, cut to the margin box
    const segs = [];
    for (const p of paths) {
      if (p.layer !== L) continue;
      const mm = p.pts.map(([x, y]) => [x * s, (y - yOff) * s]);
      for (let k = 0; k < mm.length - 1; k++) {
        const c = clipSeg(mm[k], mm[k + 1], M, M, 297 - M, 420 - M);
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
  svg += `</svg>`;
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
  link.download = 'test_plot.svg';
  link.click();
}

const paths = build();
draw(paths);
document.getElementById('save').onclick = () => exportSVG(paths);
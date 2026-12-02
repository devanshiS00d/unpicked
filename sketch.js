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
      paths.push({ layer: a < 0.5 ? 1 : 2, pts: [p, q] });   // two pens by zone
    }
  }
  return paths;
}

function draw(paths) {
  ctx.fillStyle = '#efe6d2'; ctx.fillRect(0, 0, W, H);       // cream paper
  ctx.lineWidth = 3; ctx.lineCap = 'round';
  for (const p of paths) {
    ctx.strokeStyle = LAYERS[p.layer];
    ctx.beginPath(); ctx.moveTo(...p.pts[0]); ctx.lineTo(...p.pts[1]); ctx.stroke();
  }
}

// A3 is 297 x 420 mm, a different shape from 9:16. So the plot is a window
// into the system, not a scaled copy. yOff picks which slice you curate.
function exportSVG(paths, yOff = 400) {
  const s = 297 / W, hPx = W * 420 / 297;
  let svg = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:inkscape="http://www.inkscape.org/namespaces/inkscape" width="297mm" height="420mm" viewBox="0 0 297 420">`;
  for (const L of [1, 2]) {
    svg += `<g id="pen${L}" inkscape:groupmode="layer" inkscape:label="pen${L}" fill="none" stroke="${LAYERS[L]}" stroke-width="0.4" stroke-linecap="round">`;
    for (const p of paths) {
      if (p.layer !== L) continue;
      if (!p.pts.every(([, y]) => y >= yOff && y <= yOff + hPx)) continue;  // outside the window
      const [a, b] = p.pts;
      svg += `<path d="M${(a[0] * s).toFixed(2)} ${((a[1] - yOff) * s).toFixed(2)} L${(b[0] * s).toFixed(2)} ${((b[1] - yOff) * s).toFixed(2)}"/>`;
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
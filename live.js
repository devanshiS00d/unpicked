// Unpicked: 4K signage (2160 x 3840). The nine poster stages, full screen, one at a time.
//
// AI-assisted (Claude, Dec 10 2026): this whole file. It drives the generative system in
// sketch.js; every frame is computed from the rules, nothing is a saved image.
//
// The rhythm: each stage HOLDS as a still (drawn like its poster panel), then a FILTER
// passes over it, alternately top-to-bottom and left-to-right. Whatever the filter has
// passed becomes the next stage; whatever is ahead stays the current one. The edge
// where the change happens is ragged and moving (2D noise), so the tissue is woven
// together (cells -> lattice -> stitches -> grid) and then unwoven into data in
// patches, not as a straight wipe. At the filter, lines are caught and dragged in its
// direction, and loose threads trail behind it in the new stage's ink, like stitches
// being picked out. After stage 9 (data) one more pass regrows fresh tissue with a new
// variant; every second cycle the slide changes. It never exactly repeats.
//
// Per point, the system reads two numbers:
//   a  0 tissue ... 1 grid   (lattice, fray, stitches, snapping, nuclei, threads)
//   d  0 grid   ... 1 data   (walls unpicked; squares become scrolling feature-map dashes)
//
// Keys (move the mouse to see them): S  A3 SVG of this frame   P  PNG   Space  pause
//                                    R  new variant            N  next slide

const FX = 120, FY = 200, FW = 1920, FH = 2960;      // the big frame on the screen
const REG = { x: 480, y: 450, w: 1200, h: 1850 };    // the part of the slide it shows (system px)
const SC = FW / REG.w;                               // screen px per system px
const HOLD = 5, PASS = 12;                           // seconds a still holds, seconds a filter pass takes (slow, so the change can be watched)
const STEP_T = HOLD + PASS;
const FPS_LIVE = 15;
const INKS = STAGES.map(s => s.ink);
const STAGE_A = [0, 0.14, 0.26, 0.38, 0.5, 0.64, 0.8, 1.0, 1.0];
const STAGE_D = [0, 0, 0, 0, 0, 0, 0, 0, 1];
const EDGE = 110;                                    // softness of the changing edge (system px)

LATTICE_STEP = 15;
LATTICE_REGION = { x: REG.x - 30, y: REG.y - 30, w: REG.w + 60, h: REG.h + 60 };
NUCLEUS_SCALE = 1.5;
STITCH_CURVE = a => (4 * a * (1 - a)) ** 2 * 0.6;    // stitches peak mid-way, as on the poster

// ---------------------------------------------------------------------------
// Where we are: which still, and how far the filter has got
// ---------------------------------------------------------------------------
function vnoise(x, y) {                              // smooth 2D value noise, 0..1
  const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  const h = (i, j) => hash(i * 57.13 + j * 131.7 + variant * 9.1);
  const a = h(xi, yi), b = h(xi + 1, yi), c = h(xi, yi + 1), d = h(xi + 1, yi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
const ease = u => u * u * (3 - 2 * u);
const clamp01 = v => Math.min(1, Math.max(0, v));

// state for this frame
const S = { from: 0, to: 1, pass: 0, vertical: false, step: 0 };
function updateState() {
  const step = Math.floor(T / STEP_T), u = (T % STEP_T);
  S.step = step;
  S.from = step % 9;
  S.to = (step + 1) % 9;
  // 0 = holding the still, 0..1 = filter passing: an even pace with only soft starts and stops
  const v = u < HOLD ? 0 : (u - HOLD) / PASS;
  S.pass = u < HOLD ? 0 : 0.3 * ease(v) + 0.7 * v;
  S.vertical = step % 2 === 1;                       // alternate: horizontal bar, then vertical bar
}

// The filter's straight line, in system px along its direction of travel
function barPos() {
  const span = S.vertical ? REG.w : REG.h, start = S.vertical ? REG.x : REG.y;
  return start - EDGE * 2 - 320 + S.pass * (span + EDGE * 4 + 640);   // overshoot so the ragged edge clears the frame
}
// 0 = still the current stage, 1 = passed by the filter: a ragged, drifting edge
function passed(x, y) {
  if (S.pass <= 0) return 0;
  const along = S.vertical ? x : y, across = S.vertical ? y : x;
  // ragged, drifting edge: broad tongues, finer fraying, and a little dependence on the
  // point's own position along the pass so some patches are read early and some late
  const wob = 340 * (vnoise(across * 0.0035 + S.step * 3.1, T * 0.12) - 0.5)
            + 110 * (vnoise(across * 0.014, T * 0.3 + 40) - 0.5)
            + 160 * (vnoise(across * 0.006 + 17, along * 0.006 + S.step) - 0.5);
  return ease(clamp01((barPos() + wob - along) / EDGE * 0.5 + 0.5));
}
const lerp = (p, q, t) => p + (q - p) * t;
function fieldA(x, y) { const m = passed(x, y); return lerp(STAGE_A[S.from], STAGE_A[S.to], m); }
function fieldD(x, y) { const m = passed(x, y); return lerp(STAGE_D[S.from], STAGE_D[S.to], m); }
A_FIELD = fieldA;

function inkIndex(x, y) {
  if (fieldD(x, y) > 0.5) return 8;
  const a = fieldA(x, y);
  let k = 0, best = 9;
  for (let i = 0; i < 8; i++) if (Math.abs(a - STAGE_A[i]) < best) { best = Math.abs(a - STAGE_A[i]); k = i; }
  return k;
}

// ---------------------------------------------------------------------------
// One frame of line work, grouped by ink
// ---------------------------------------------------------------------------
function frameLines() {
  const byInk = INKS.map(() => []);
  const inReg = (x, y) => x > REG.x - 80 && x < REG.x + REG.w + 80 && y > REG.y - 80 && y < REG.y + REG.h + 80;
  const bp = barPos(), dirX = S.vertical ? 1 : 0, dirY = S.vertical ? 0 : 1;
  for (const p of build()) {
    const m = p.pts[Math.floor(p.pts.length / 2)];
    if (!inReg(m[0], m[1]) && !inReg(...p.pts[0])) continue;
    const d = fieldD(m[0], m[1]);              // grid unpicked into data, one line at a time
    if (d > 0 && hash(Math.round(m[0] / 10) * 7.1 + Math.round(m[1] / 10) * 13.7) < d * 1.15) continue;
    let pts = p.pts;
    // caught by the filter: points just ahead of it are dragged along, like a thread pulled
    if (S.pass > 0) {
      pts = pts.map(([x, y]) => {
        const dist = (S.vertical ? x : y) - bp;
        if (dist < -40 || dist > 170) return [x, y];
        const f = (1 - Math.abs(dist - 50) / 120) ** 2;
        const pull = 46 * f * (0.35 + hash(Math.round(x / 9) * 3.7 + Math.round(y / 9) * 11.3));
        return [x - dirX * pull, y - dirY * pull];
      });
    }
    byInk[inkIndex(m[0], m[1])].push(pts);
  }
  addData(byInk[8]);
  if (S.pass > 0 && S.pass < 1) addLooseThreads(byInk[S.to], bp);
  return byInk;
}

// Data: each square that has dissolved shows its slice of the three feature maps
// (edge-v, edge-h, blob) as dashes, scrolling sideways like Ikeda's data.matrix
function addData(dash) {
  for (let gy = Math.floor(REG.y / GRID) * GRID; gy < REG.y + REG.h; gy += GRID) {
    for (let gx = Math.floor(REG.x / GRID) * GRID; gx < REG.x + REG.w; gx += GRID) {
      const d = fieldD(gx + GRID / 2, gy + GRID / 2);
      if (d <= 0 || hash(gx * 0.31 + gy * 0.77 + variant) > d) continue;
      for (let g = 0; g < 3; g++) {
        const m = slide.maps[g];
        const y = gy + GRID * (g + 0.5) / 3;
        const fy = Math.min(FR - 1, Math.floor(y / BAND_Y0 * FR));
        const shift = Math.floor(T * (3 - g) * 0.8);
        for (let k = 0; k < 4; k++) {
          const fx = (Math.floor((gx + k * GRID / 4) / W * FC) + shift) % FC;
          if (m[fy * FC + fx]) dash.push([[gx + k * GRID / 4 + 1.5, y], [gx + (k + 1) * GRID / 4 - 1.5, y]]);
        }
      }
    }
  }
}

// Loose threads trailing behind the filter in the new stage's ink
function addLooseThreads(list, bp) {
  const span = S.vertical ? REG.h : REG.w, start = S.vertical ? REG.y : REG.x;
  for (let i = 0; i < 22; i++) {
    const h = hash(i * 7.7 + S.step * 1.3);
    const c = start + span * (i + 0.2 + 0.6 * h) / 22;
    const len = 90 + 170 * hash(i * 3.3 + S.step);
    const pts = [];
    for (let s = 0; s <= len; s += 8) {
      const sway = (10 + s * 0.08) * Math.sin(s * 0.05 + T * 2.2 + h * 6.28);
      const along = bp + 20 - s;               // trailing behind the bar
      pts.push(S.vertical ? [along, c + sway] : [c + sway, along]);
    }
    list.push(pts);
  }
}

// ---------------------------------------------------------------------------
// Screen
// ---------------------------------------------------------------------------
function txt(str, x, y, size, weight = 400, color = TYPE_INK, align = 'left') {
  ctx.font = `${weight} ${size}px ${SANS}`;
  ctx.textAlign = align; ctx.textBaseline = 'alphabetic'; ctx.fillStyle = color;
  ctx.fillText(str, x, y);
}
function drawTitleAt(x0, y0, b) {
  const beat = Math.floor(T / 2.5);
  ctx.fillStyle = TITLE_INK; ctx.strokeStyle = TITLE_INK; ctx.lineWidth = 3;
  TITLE.forEach(([c, r], i) => {
    ctx.beginPath();
    ctx.roundRect(x0 + c * b + b * 0.07, y0 + r * b + b * 0.07, b * 0.86, b * 0.86, b * 0.16);
    hash(i * 9.1 + beat * 0.77) < 0.05 ? ctx.stroke() : ctx.fill();
  });
}

function drawLive(byInk) {
  const R = FX + FW, muted = '#6b6a4a';
  ctx.fillStyle = PAPER; ctx.fillRect(0, 0, W, H);
  txt(`fig. 0${slideIndex + 1}  /  ${slide.name}`, FX, 150, 36, 500);
  txt('tissue  /  representation  /  data', R, 150, 36, 400, TYPE_INK, 'right');

  // the specimen
  ctx.save();
  ctx.fillStyle = '#f7f1e4'; ctx.fillRect(FX, FY, FW, FH);
  ctx.beginPath(); ctx.rect(FX, FY, FW, FH); ctx.clip();
  ctx.setTransform(SC, 0, 0, SC, FX - REG.x * SC, FY - REG.y * SC);
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  byInk.forEach((list, k) => {
    ctx.strokeStyle = INKS[k];
    ctx.lineWidth = (k === 8 ? 4.2 : 2.6) / SC;
    ctx.beginPath();
    for (const pts of list) {
      ctx.moveTo(pts[0][0], pts[0][1]);
      for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
    }
    ctx.stroke();
  });
  ctx.restore();

  // the filter: a hairline band with a dot and its label
  if (S.pass > 0 && S.pass < 1) {
    const b = barPos(), pos = S.vertical ? FX + (b - REG.x) * SC : FY + (b - REG.y) * SC;
    ctx.fillStyle = 'rgba(239, 230, 210, 0.45)';
    if (S.vertical) ctx.fillRect(pos - 26, FY, 52, FH); else ctx.fillRect(FX, pos - 26, FW, 52);
    ctx.strokeStyle = TYPE_INK; ctx.lineWidth = 2.5;
    ctx.beginPath();
    if (S.vertical) { ctx.moveTo(pos, FY); ctx.lineTo(pos, FY + FH); } else { ctx.moveTo(FX, pos); ctx.lineTo(FX + FW, pos); }
    ctx.stroke();
    ctx.fillStyle = TYPE_INK;
    ctx.beginPath();
    if (S.vertical) ctx.arc(pos, FY - 22, 9, 0, 6.283); else ctx.arc(FX + FW + 24, pos, 9, 0, 6.283);
    ctx.fill();
    const label = `filter  ${String(S.from + 1).padStart(2, '0')} ${STAGES[S.from].name}  →  ${String(S.to + 1).padStart(2, '0')} ${S.to === 0 ? 'new tissue' : STAGES[S.to].name}`;
    ctx.font = `500 28px ${SANS}`;
    const tw = ctx.measureText(label).width;
    const lx = S.vertical ? Math.min(Math.max(pos + 18, FX + 10), FX + FW - tw - 30) : FX + FW - tw - 30;
    const ly = S.vertical ? FY + 60 : pos - 40;
    ctx.fillStyle = PAPER; ctx.fillRect(lx - 12, ly - 34, tw + 24, 48);
    txt(label, lx, ly, 28, 500, TYPE_INK);
  }
  ctx.strokeStyle = TYPE_INK; ctx.globalAlpha = 0.5; ctx.lineWidth = 2;
  ctx.strokeRect(FX, FY, FW, FH); ctx.globalAlpha = 1;

  // footer, in a box: the nine stages, the title, the tagline
  const bx = FX, by = FY + FH + 50, bw = FW, bh = H - by - 70;
  ctx.fillStyle = '#f7f1e4'; ctx.fillRect(bx, by, bw, bh);
  ctx.strokeStyle = TYPE_INK; ctx.lineWidth = 2; ctx.strokeRect(bx, by, bw, bh);
  const pad = 44, cw = (bw - pad * 2) / 9, ty = by + 62;
  const showing = S.pass >= 0.5 ? S.to : S.from;
  STAGES.forEach((st, k) => {
    const on = k === showing;
    txt(`${String(k + 1).padStart(2, '0')} ${st.name}`, bx + pad + cw * k, ty, 24, on ? 500 : 400, on ? st.ink : muted);
  });
  ctx.fillStyle = INKS[showing];
  ctx.fillRect(bx + pad + cw * showing, ty + 16, cw - 24, 6);
  ctx.strokeStyle = TYPE_INK; ctx.globalAlpha = 0.35; ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.moveTo(bx + pad, ty + 50); ctx.lineTo(bx + bw - pad, ty + 50); ctx.stroke(); ctx.globalAlpha = 1;
  drawTitleAt(bx + pad, ty + 86, 24);
  txt('what a machine keeps', bx + bw - pad, ty + 140, 50, 500, TYPE_INK, 'right');
  txt('when it reads a living thing', bx + bw - pad, ty + 204, 50, 500, TYPE_INK, 'right');
  // info on its own row at the bottom of the box, so it never runs into the title
  const iy = by + bh - 34;
  ctx.strokeStyle = TYPE_INK; ctx.globalAlpha = 0.35; ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.moveTo(bx + pad, iy - 40); ctx.lineTo(bx + bw - pad, iy - 40); ctx.stroke(); ctx.globalAlpha = 1;
  txt(`${slide.name}  ·  ${slide.base.length} nuclei`, bx + pad, iy, 24, 400, muted);
  txt(`voronoi cells  ·  lattice membranes  ·  convolution kernels  ·  stitched grid  ·  v${variant}`, bx + bw - pad, iy, 24, 400, muted, 'right');
}

// ---------------------------------------------------------------------------
// A3 SVG of the current frame (plot-ready: lines only, one numbered layer per ink)
// ---------------------------------------------------------------------------
function exportFrameSVG(byInk) {
  const M = 12, TB = 3.4, titleH = 9 * TB;
  const boxH = 420 - M * 2 - titleH - 14, mm = boxH / REG.h, boxW = REG.w * mm;
  const ox = (297 - boxW) / 2, oy = M;
  const toMM = ([x, y]) => [ox + (x - REG.x) * mm, oy + (y - REG.y) * mm];
  const len = l => l.reduce((L, p, i) => i ? L + Math.hypot(p[0] - l[i - 1][0], p[1] - l[i - 1][1]) : 0, 0);
  let svg = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:inkscape="http://www.inkscape.org/namespaces/inkscape" width="297mm" height="420mm" viewBox="0 0 297 420">`;
  svg += `<!-- Unpicked live frame | ${slide.name} | t=${T.toFixed(1)}s | v${variant} | stage ${S.from + 1} -> ${S.to + 1} at ${(S.pass * 100).toFixed(0)}% -->`;
  byInk.forEach((list, k) => {
    const segs = [];
    for (const pts of list) {
      const m = pts.map(toMM);
      for (let i = 0; i < m.length - 1; i++) {
        const c = clipSeg(m[i], m[i + 1], ox, oy, ox + boxW, oy + boxH);
        if (c && Math.hypot(c[1][0] - c[0][0], c[1][1] - c[0][1]) > 0.05) segs.push(c);
      }
    }
    const lines = sortLines(mergeSegs(segs).filter(l => len(l) >= 0.3));
    if (!lines.length) return;
    svg += `<g id="layer-${k + 1}" inkscape:groupmode="layer" inkscape:label="${k + 1} ${STAGES[k].name}" fill="none" stroke="${INKS[k]}" stroke-width="0.4" stroke-linecap="round">`;
    for (const l of lines) svg += `<path d="${l.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(2)} ${y.toFixed(2)}`).join('')}"/>`;
    svg += '</g>';
  });
  svg += `<g id="layer-10" inkscape:groupmode="layer" inkscape:label="10 frame" fill="none" stroke="${TYPE_INK}" stroke-width="0.4"><path d="M${ox.toFixed(2)} ${oy}h${boxW.toFixed(2)}v${boxH.toFixed(2)}h${(-boxW).toFixed(2)}Z"/></g>`;
  let d = '';
  const ty = 420 - M - titleH;
  for (const [c, r] of TITLE) {
    const bx = ox + c * TB + TB * 0.07, by = ty + r * TB + TB * 0.07, s = TB * 0.86;
    d += `M${bx.toFixed(2)} ${by.toFixed(2)}h${s.toFixed(2)}v${s.toFixed(2)}h${(-s).toFixed(2)}Z`;
    let flip = false;
    d += `M${bx.toFixed(2)} ${(by + 0.7).toFixed(2)}`;
    for (let k = 0.7; k < s; k += 0.7) { d += `h${(flip ? -s : s).toFixed(2)}`; if (k + 0.7 < s) d += 'v0.7'; flip = !flip; }
  }
  svg += `<g id="layer-11" inkscape:groupmode="layer" inkscape:label="11 title" fill="none" stroke="${TITLE_INK}" stroke-width="0.4" stroke-linecap="round"><path d="${d}"/></g>`;
  return svg + '</svg>';
}

// ---------------------------------------------------------------------------
// Loop. During a hold only the breathing changes, so the lines are rebuilt
// 4 times a second; during a pass, every frame.
// ---------------------------------------------------------------------------
let lastF = 0, lastBuild = -1, livePaused = new URLSearchParams(location.search).has('paused'), current = null, cycleSeen = null;
function syncCycle() {
  const cycle = Math.floor((T + HOLD) / (STEP_T * 9));   // a new cycle begins as the regrow pass starts
  if (cycle === cycleSeen) return;
  cycleSeen = cycle;
  variant = (+opt.get('variant') || 0) + cycle;
  const want = Math.floor(cycle / 2) % SLIDES.length;
  if (want !== slideIndex) setSlide(want);
}
function frameNow() {
  syncCycle();
  updateState();
  current = frameLines();
  drawLive(current);
}
function tick(now) {
  requestAnimationFrame(tick);
  if (now - lastF < 1000 / FPS_LIVE) return;
  const dt = Math.min(0.5, (now - lastF) / 1000);
  lastF = now;
  if (!livePaused) T += dt;
  updateState();
  if (S.pass > 0 && S.pass < 1 || T - lastBuild > 0.25 || !current) { lastBuild = T; frameNow(); }
}
let hide = 0;
window.addEventListener('mousemove', () => {
  document.body.classList.add('ui'); clearTimeout(hide);
  hide = setTimeout(() => document.body.classList.remove('ui'), 3000);
});
window.addEventListener('keydown', e => {
  const k = e.key.toLowerCase();
  if (k === 's' && current) download(new Blob([exportFrameSVG(current)], { type: 'image/svg+xml' }), `${LASTNAME}_FinalProject_frame_t${Math.floor(T)}_v${variant}.svg`);
  else if (k === 'p') document.getElementById('c').toBlob(b => download(b, `${LASTNAME}_FinalProject_screen_t${Math.floor(T)}.png`));
  else if (k === ' ') livePaused = !livePaused;
  else if (k === 'r') { variant++; frameNow(); }
  else if (k === 'n') { setSlide((slideIndex + 1) % SLIDES.length); frameNow(); }
  else return;
  e.preventDefault();
});

T = +opt.get('t') || 0;
setSlide(+opt.get('slide') || 0);
loadFonts().then(function wait() {
  if (!(slide.img && slide.mosaicIdx)) return setTimeout(wait, 50);
  frameNow();
  requestAnimationFrame(tick);
});

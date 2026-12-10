// Unpicked: 4K signage (2160 x 3840). The specimen at the top, the nine stages of the
// machine reading it in the middle, the title and tagline at the bottom.
//
// AI-assisted (Claude, Dec 10 2026): this whole file. It drives the system in sketch.js
// (build() with the abstraction fixed per stage) and shares the stages with the A3 poster.
//
// Why it's light: each stage panel is drawn once into its own small canvas and reused.
// Every 1.4 s one panel re-grows from the current time and fades in, so the grid keeps
// evolving without rebuilding everything 24 times a second.
//
// Keys (move the mouse to see them):
//   S  A3 poster SVG of the current state     P  PNG of this frame
//   Space  pause    R  new variant    N  next slide

const CX0 = 120, COLW = 1920;                    // content column
const HERO = { x: CX0, y: 200, w: COLW, h: 1080 };
const PX = 580, PGX = 90, GY = 1400, PITCH = 670;   // panel size, gap, grid top, row pitch
const STEP = 2.4;                              // seconds the reading pulse spends on each stage
const REFRESH = 1.4, FADE = 1.2;               // one panel re-grows every 1.4 s and fades in over 1.2 s
const VARIANT_EVERY = 360;                     // a new variant every 6 minutes, for long runs

const panels = STAGES.map(() => ({ cur: null, prev: null, t0: 0 }));
let hero = null, refreshAt = 0, refreshIdx = 0, wallT = 0;

function panelXY(k) { return [CX0 + (k % 3) * (PX + PGX), GY + Math.floor(k / 3) * PITCH]; }

// Window of the slide image that the stages show (image covers W x BAND_Y0 of the system)
function winSource(img) {
  return [WIN.x / W * img.width, WIN.y / BAND_Y0 * img.height, WIN.size / W * img.width, WIN.size / BAND_Y0 * img.height];
}

// ---------------------------------------------------------------------------
// One stage, drawn once into a small canvas
// ---------------------------------------------------------------------------
function renderPanel(k) {
  const st = STAGES[k], c = document.createElement('canvas');
  c.width = c.height = PX;
  const g = c.getContext('2d');
  g.fillStyle = '#f7f1e4';
  g.fillRect(0, 0, PX, PX);

  // the living image fades out as the machine reads further
  const photo = st.data ? 0 : Math.max(0, 0.55 * (1 - st.a / 0.7));
  if (photo > 0 && slide.img) {
    g.globalAlpha = photo;
    g.drawImage(slide.img, ...winSource(slide.img), 0, 0, PX, PX);
    g.globalAlpha = 1;
  }

  const s = PX / WIN.size;
  g.strokeStyle = GRID_INK;                    // faint reference grid, as on the poster
  g.lineWidth = 1;
  g.beginPath();
  for (let x = Math.ceil(WIN.x / (GRID * 6)) * GRID * 6; x < WIN.x + WIN.size; x += GRID * 6) { g.moveTo((x - WIN.x) * s, 0); g.lineTo((x - WIN.x) * s, PX); }
  for (let y = Math.ceil(WIN.y / (GRID * 6)) * GRID * 6; y < WIN.y + WIN.size; y += GRID * 6) { g.moveTo(0, (y - WIN.y) * s); g.lineTo(PX, (y - WIN.y) * s); }
  g.stroke();

  g.strokeStyle = st.ink;
  g.lineCap = 'round';
  g.lineJoin = 'round';
  g.beginPath();
  if (st.data) {                               // the machine's view: rows of the feature maps
    const rows = 36, rh = PX / rows, cw = PX / FC;
    for (let r = 0; r < rows; r++) {
      const m = slide.maps[r % 3], y = Math.floor(r / 3) * 10 + (r % 3) * 3 + 4;
      for (let c0 = 0; c0 < FC;) {
        if (!m[y * FC + c0]) { c0++; continue; }
        let e = c0;
        while (e < FC && m[y * FC + e]) e++;
        g.moveTo(c0 * cw + 2, rh * (r + 0.5)); g.lineTo(e * cw - 2, rh * (r + 0.5));
        c0 = e;
      }
    }
    g.lineWidth = 3.2;
  } else {
    A_FIXED = st.a;
    const paths = build();
    A_FIXED = null;
    for (const p of paths) {
      if (p.kind === 'thread' && !st.threads) continue;
      const [x0, y0] = p.pts[0];
      g.moveTo((x0 - WIN.x) * s, (y0 - WIN.y) * s);
      for (let i = 1; i < p.pts.length; i++) g.lineTo((p.pts[i][0] - WIN.x) * s, (p.pts[i][1] - WIN.y) * s);
    }
    g.lineWidth = 1.7;
  }
  g.stroke();
  return c;
}

function regrow(k, now) {
  const p = panels[k];
  p.prev = p.cur;
  p.cur = renderPanel(k);
  p.t0 = now;
}

// The specimen: the real slide, with everything outside the reading window dimmed
function renderHero() {
  const c = document.createElement('canvas');
  c.width = HERO.w; c.height = HERO.h;
  const g = c.getContext('2d'), img = slide.img;
  const span = W * HERO.h / HERO.w;            // system px shown vertically
  const y0 = Math.min(Math.max(0, WIN.y + WIN.size / 2 - span / 2), BAND_Y0 - span);
  g.drawImage(img, 0, y0 / BAND_Y0 * img.height, img.width, span / BAND_Y0 * img.height, 0, 0, HERO.w, HERO.h);
  const s = HERO.w / W, wx = WIN.x * s, wy = (WIN.y - y0) * s, ws = WIN.size * s;
  g.fillStyle = 'rgba(239, 230, 210, 0.55)';
  g.beginPath(); g.rect(0, 0, HERO.w, HERO.h); g.rect(wx, wy, ws, ws); g.fill('evenodd');
  g.strokeStyle = TYPE_INK; g.lineWidth = 3;
  g.strokeRect(wx, wy, ws, ws);
  return { c, wx: HERO.x + wx, wy: HERO.y + wy, ws };
}

// ---------------------------------------------------------------------------
// Frame
// ---------------------------------------------------------------------------
function txt(str, x, y, size, weight = 400, color = TYPE_INK, align = 'left') {
  ctx.font = `${weight} ${size}px ${SANS}`;
  ctx.textAlign = align;
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = color;
  ctx.fillText(str, x, y);
}

function drawScreen(now) {
  const R = CX0 + COLW, muted = '#6b6a4a';
  const active = Math.floor(T / STEP) % STAGES.length;
  ctx.fillStyle = PAPER;
  ctx.fillRect(0, 0, W, H);

  // header
  txt(`fig. 0${slideIndex + 1}  /  ${slide.name}`, CX0, 150, 36, 500);
  txt('tissue  /  representation  /  data', R, 150, 36, 400, TYPE_INK, 'right');

  // specimen, with the scan line moving down the reading window in step with the stages
  ctx.drawImage(hero.c, HERO.x, HERO.y);
  const prog = (T % (STEP * STAGES.length)) / (STEP * STAGES.length);
  const sy = hero.wy + hero.ws * prog;
  ctx.strokeStyle = LAYERS[3]; ctx.lineWidth = 4;
  ctx.beginPath(); ctx.moveTo(hero.wx - 30, sy); ctx.lineTo(hero.wx + hero.ws + 30, sy); ctx.stroke();
  ctx.fillStyle = LAYERS[3];
  ctx.beginPath(); ctx.arc(hero.wx + hero.ws + 42, sy, 10, 0, 6.283); ctx.fill();
  ctx.strokeStyle = TYPE_INK; ctx.globalAlpha = 0.5; ctx.lineWidth = 2;
  ctx.strokeRect(HERO.x, HERO.y, HERO.w, HERO.h);
  ctx.globalAlpha = 1;
  txt(`specimen  ·  ${slide.base.length} nuclei found`, CX0, HERO.y + HERO.h + 58, 30, 400, muted);
  txt('the reading window, in nine stages', R, HERO.y + HERO.h + 58, 30, 400, muted, 'right');

  // the nine stages
  STAGES.forEach((st, k) => {
    const [x, y] = panelXY(k), p = panels[k];
    const f = Math.min(1, (now - p.t0) / FADE);
    if (p.prev && f < 1) ctx.drawImage(p.prev, x, y);
    ctx.globalAlpha = p.prev ? f : 1;
    ctx.drawImage(p.cur, x, y);
    ctx.globalAlpha = 1;
    const on = k === active;
    ctx.strokeStyle = on ? st.ink : GRID_INK;
    ctx.lineWidth = on ? 8 : 2;
    ctx.strokeRect(x, y, PX, PX);
    txt(`${String(k + 1).padStart(2, '0')}  ${st.name}`, x, y + PX + 46, 36, 500, on ? st.ink : TYPE_INK);
    txt(st.data ? 'kernels' : `a ${st.a.toFixed(2)}`, x + PX, y + PX + 46, 30, 400, muted, 'right');
  });

  // footer: bitmap title and tagline
  const fy = GY + 3 * PITCH + 10;
  ctx.strokeStyle = TYPE_INK; ctx.globalAlpha = 0.6; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(CX0, fy); ctx.lineTo(R, fy); ctx.stroke();
  ctx.globalAlpha = 1;
  drawTitleAt(CX0, fy + 44, 26);
  txt('what a machine keeps', R, fy + 100, 54, 500, TYPE_INK, 'right');
  txt('when it reads a living thing', R, fy + 168, 54, 500, TYPE_INK, 'right');
  txt('voronoi cells  ·  convolution kernels  ·  stitched grid', R, fy + 250, 26, 400, muted, 'right');
  txt(`stage ${active + 1} of 9  ·  t+${clock(T)}  ·  v${variant}`, R, fy + 290, 26, 400, muted, 'right');
}

// Bitmap title at any position and block size (blocks occasionally unpicked to outlines)
function drawTitleAt(x0, y0, b) {
  const beat = Math.floor(T / 2.5);
  ctx.fillStyle = LAYERS[1]; ctx.strokeStyle = LAYERS[1]; ctx.lineWidth = 3;
  TITLE.forEach(([c, r], i) => {
    ctx.beginPath();
    ctx.roundRect(x0 + c * b + b * 0.07, y0 + r * b + b * 0.07, b * 0.86, b * 0.86, b * 0.16);
    hash(i * 9.1 + beat * 0.77) < 0.05 ? ctx.stroke() : ctx.fill();
  });
}

// ---------------------------------------------------------------------------
// Loop
// ---------------------------------------------------------------------------
let running = false, lastFrame = 0, isPaused = new URLSearchParams(location.search).has('paused');
function startSlide(i, now) {
  setSlide(i);
  (function wait() {
    if (!(slide.img && slide.mosaicIdx)) return setTimeout(wait, 50);
    hero = renderHero();
    STAGES.forEach((_, k) => { panels[k].prev = null; panels[k].cur = renderPanel(k); panels[k].t0 = now; });
    if (!running) { running = true; requestAnimationFrame(loop); }
  })();
}
function loop(now) {
  requestAnimationFrame(loop);
  if (now - lastFrame < 1000 / 30) return;
  const dt = Math.min(0.5, (now - lastFrame) / 1000);
  lastFrame = now;
  if (!isPaused) T += dt;
  wallT = now / 1000;
  const want = Math.floor(T / SLIDE_SECONDS) % SLIDES.length;
  if (want !== slideIndex) { running = false; return startSlide(want, wallT); }
  if (!isPaused && T > refreshAt) {            // one panel re-grows from the current moment
    refreshAt = T + REFRESH;
    regrow(refreshIdx++ % STAGES.length, wallT);
  }
  if (!isPaused) variant = (+opt.get('variant') || 0) + Math.floor(T / VARIANT_EVERY);
  drawScreen(wallT);
}

// controls
let hideTimer = 0;
window.addEventListener('mousemove', () => {
  document.body.classList.add('ui');
  clearTimeout(hideTimer);
  hideTimer = setTimeout(() => document.body.classList.remove('ui'), 3000);
});
window.addEventListener('keydown', e => {
  const k = e.key.toLowerCase();
  if (k === 's') downloadPoster();
  else if (k === 'p') { drawScreen(wallT); document.getElementById('c').toBlob(b => download(b, `${LASTNAME}_FinalProject_screen_t${Math.floor(T)}.png`)); }
  else if (k === ' ') isPaused = !isPaused;
  else if (k === 'r') { T += VARIANT_EVERY; STAGES.forEach((_, i) => regrow(i, wallT)); }
  else if (k === 'n') T = (Math.floor(T / SLIDE_SECONDS) + 1) * SLIDE_SECONDS;
  else return;
  e.preventDefault();
});

loadFonts().then(() => startSlide(Math.floor(T / SLIDE_SECONDS) % SLIDES.length, performance.now() / 1000));

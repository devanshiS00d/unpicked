// The nine stages, shared by the screen (index.html) and the A3 poster (poster.html).
// AI-assisted (Claude, Dec 10 2026)
//
// a = how far the machine has read (0 = tissue, 1 = grid). Ink runs blood -> bone ->
// machine blue, so colour tells the same story as the forms.
const STAGES = [
  { name: 'cells',      a: 0.00, ink: '#9e1b2f' },
  { name: 'membranes',  a: 0.14, ink: '#6b0f1a' },
  { name: 'first read', a: 0.26, ink: '#b8325a' },
  { name: 'unpicking',  a: 0.38, ink: '#b5701b' },
  { name: 'stitched',   a: 0.50, ink: '#a67c00' },
  { name: 'snapping',   a: 0.64, ink: '#6f7d1c', threads: true },
  { name: 'sewn',       a: 0.80, ink: '#2f5d8a', threads: true },
  { name: 'rewoven',    a: 1.00, ink: '#1d3557', threads: true },
  { name: 'data',       data: true, ink: '#0b1a33' },
];
const GRID_INK = '#9fb3c8', TYPE_INK = '#3b1218';

// The reading window: the square of the slide that every stage shows (system px).
// URL: ?x=580&y=700&size=1000
const opt = new URLSearchParams(location.search);
const WIN = { x: +opt.get('x') || 580, y: +opt.get('y') || 700, size: +opt.get('size') || 1000 };

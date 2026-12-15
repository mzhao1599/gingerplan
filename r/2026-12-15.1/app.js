import { buildHouse, doughText, piecesOf } from './house.js';
import { buildPrint } from './print.js';
import { PRESETS, MAX_CORNERS, shapeFor } from './shapes.js';
import { encode, decode } from './share.js';
import { LETTERS } from './font.js';

const $ = id => document.getElementById(id);
const NS = 'http://www.w3.org/2000/svg';
const DEFAULT = { letter: 'G', w: 24, h: 8, a: 45 };
const MAX_PAGES = 60;
const QUERY = new URLSearchParams(location.search);
const leaveDrawing = () => { drawing = null; $('drawrow').hidden = true; };
let state = { ...DEFAULT }, drawing = null, house = null, shape = null;

const el = (tag, attrs, parent) => { const e = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v); parent?.append(e); return e; };

// ---------------------------------------------------------------- the footprint pad
// Shapes are shown fitted into the 12 x 12 pad; a shape being drawn is shown in grid units as is.
function padTransform(s) {
  if (!s || state.points) return { X: x => x, Y: y => 12 - y, k: 1 };
  const all = s.outer, minx = Math.min(...all.map(p => p[0])), maxx = Math.max(...all.map(p => p[0]));
  const miny = Math.min(...all.map(p => p[1])), maxy = Math.max(...all.map(p => p[1]));
  const k = 11 / Math.max(maxx - minx, maxy - miny), ox = (12 - (maxx - minx) * k) / 2, oy = (12 - (maxy - miny) * k) / 2;
  return { X: x => ox + (x - minx) * k, Y: y => 12 - (oy + (y - miny) * k), k };
}

function drawPad() {
  const pad = $('pad'); pad.replaceChildren();
  const g = el('g', { fill: '#d8c9b6' }, pad);
  for (let x = 0; x <= 12; x++) for (let y = 0; y <= 12; y++) el('circle', { cx: x, cy: y, r: 0.07 }, g);
  if (drawing) {
    const P = drawing.pts;
    if (P.length) el('polyline', { points: P.map(([x, y]) => `${x},${12 - y}`).join(' '), fill: 'none', stroke: '#a8431f', 'stroke-width': 0.12 }, pad);
    P.forEach(([x, y], i) => el('circle', { cx: x, cy: 12 - y, r: i ? 0.16 : 0.28, fill: i ? '#a8431f' : '#2b1d14' }, pad));
    return;
  }
  if (!shape) return;
  const T = padTransform(shape), path = P => 'M' + P.map(([x, y]) => `${T.X(x).toFixed(3)} ${T.Y(y).toFixed(3)}`).join('L') + 'Z';
  el('path', { d: [shape.outer, ...(shape.holes || [])].map(path).join(''), fill: '#f6e2c9', 'fill-rule': 'evenodd', stroke: '#2b1d14', 'stroke-width': 0.1 }, pad);
  if (!house) return;
  // roof seams, back from house cm to shape units
  const all = [shape.outer, ...(shape.holes || [])].flat(), minx = Math.min(...all.map(p => p[0])), miny = Math.min(...all.map(p => p[1]));
  const k = house.scale, S = ([x, y]) => [x / k + minx, y / k + miny];
  const seams = el('g', { stroke: '#b0122b', 'stroke-width': 0.07, 'stroke-linecap': 'round' }, pad);
  house.roof3d.forEach((pts, i) => house.roofs[i].sides.forEach((s, j) => {
    if (s.kind !== 'seam') return;
    const a = S(pts[j]), b = S(pts[(j + 1) % pts.length]);
    el('line', { x1: T.X(a[0]), y1: T.Y(a[1]), x2: T.X(b[0]), y2: T.Y(b[1]) }, seams);
  }));
}

function padPoint(ev) {
  const pad = $('pad'), pt = pad.createSVGPoint(); pt.x = ev.clientX; pt.y = ev.clientY;
  const q = pt.matrixTransform(pad.getScreenCTM().inverse()), snap = $('snap').checked;
  const r = v => Math.min(12, Math.max(0, snap ? Math.round(v) : Math.round(v * 10) / 10));
  return [r(q.x), r(12 - q.y)];
}

$('pad').addEventListener('pointerdown', ev => {
  if (!drawing) startDrawing();
  const p = padPoint(ev), P = drawing.pts, last = P[P.length - 1];
  if (P.length >= 3 && Math.hypot(p[0] - P[0][0], p[1] - P[0][1]) < 0.45) return closeDrawing();
  if (last && last[0] === p[0] && last[1] === p[1]) return;
  if (P.length >= MAX_CORNERS) return say(`A footprint can have at most ${MAX_CORNERS} corners. Close the shape.`);
  P.push(p); drawPad(); say(P.length < 3 ? 'Tap more corners. Tap the first corner (black) or "Close the shape" to finish.' : '');
});

function startDrawing() {
  drawing = { pts: [] }; house = null; view.show(null); $('drawrow').hidden = false; $('facts').textContent = ''; $('printbtn').disabled = true; say('');
  for (const b of $('presets').children) b.setAttribute('aria-pressed', 'false');
  $('letter').value = ''; $('padhint').textContent = 'Tap grid points to place corners, in order around the shape.';
  drawPad();
}
function closeDrawing() {
  if (!drawing || drawing.pts.length < 3) return say('A footprint needs at least 3 corners.');
  const points = drawing.pts.slice(); leaveDrawing();
  set({ points, letter: undefined, preset: undefined });
}
$('draw').addEventListener('click', startDrawing);
$('undo').addEventListener('click', () => { drawing?.pts.pop(); drawPad(); });
$('close').addEventListener('click', closeDrawing);

// ---------------------------------------------------------------- footprint choices and sliders
for (const name of Object.keys(PRESETS)) {
  const b = Object.assign(document.createElement('button'), { textContent: name, type: 'button' });
  b.addEventListener('click', () => { leaveDrawing(); set({ preset: name, letter: undefined, points: undefined }); });
  $('presets').append(b);
}
$('letter').addEventListener('input', () => {
  const ch = $('letter').value.toUpperCase();
  if (!ch) return;
  if (ch.length !== 1 || !LETTERS.includes(ch)) return say(`"${ch}" isn't in the block alphabet: use A–Z or 0–9.`);
  leaveDrawing(); set({ letter: ch, preset: undefined, points: undefined });
});
for (const k of ['w', 'h', 'a']) $(k).addEventListener('input', () => set({ [k]: +$(k).value }));

const say = t => { $('msg').textContent = t || ''; };

function set(patch) {
  state = { ...state, ...patch };
  for (const k of Object.keys(state)) if (state[k] === undefined) delete state[k];
  history.replaceState(null, '', '#' + encode(state));
  update();
}

function update() {
  $('w').value = state.w; $('h').value = state.h; $('a').value = state.a;
  $('wo').textContent = state.w + ' cm'; $('ho').textContent = state.h + ' cm'; $('ao').textContent = state.a + '°';
  if (drawing) return; // the new size applies when the shape is closed
  for (const b of $('presets').children) b.setAttribute('aria-pressed', String(b.textContent === state.preset));
  if (state.letter && $('letter').value.toUpperCase() !== state.letter) $('letter').value = state.letter;
  if (!state.letter) $('letter').value = '';
  $('padhint').textContent = 'Red lines are the roof seams. Tap the grid to draw your own shape.';
  shape = shapeFor(state);
  house = null;
  say('');
  if (shape) {
    const t0 = performance.now(), hs = buildHouse(shape, { sizeCm: state.w, wallCm: state.h, pitchDeg: state.a }), ms = performance.now() - t0;
    if (hs.ok) {
      house = hs;
      $('facts').innerHTML = `<b>${hs.walls.length} walls + ${hs.roofs.length} roof pieces</b>, ${hs.seams.length} roof seams · footprint ${hs.widthCm.toFixed(1)} × ${hs.depthCm.toFixed(1)} cm · peak ${hs.peakCm.toFixed(1)} cm · ${doughText(piecesOf(hs))} · roof solved in ${ms.toFixed(1)} ms`;
    } else {
      $('facts').textContent = '';
      say(`No roof for this shape: ${hs.reason}. Try another shape.`);
    }
  }
  view.show(house);
  drawPad();
  $('printbtn').disabled = !house;
}

// ---------------------------------------------------------------- print and share
function preparePrint(paper) {
  const doc = buildPrint(house, paper, shape.label);
  if (doc.pages > MAX_PAGES) return doc; // too many to print: the caller says so, nothing is put in the page
  $('print').innerHTML = doc.html;
  let st = $('pagesize'); if (!st) { st = document.createElement('style'); st.id = 'pagesize'; document.head.append(st); }
  st.textContent = `@page { size: ${doc.css}; margin: 0; }`;
  return doc;
}
$('printbtn').addEventListener('click', () => {
  if (!house) return;
  const doc = preparePrint($('paper').value);
  if (doc.pages > MAX_PAGES) return say(`That would be ${doc.pages} pages: too many to print. Make the house smaller.`);
  say(`${doc.pages} pages. Print at 100% ("Actual size"), then check the 10 cm bar with a ruler.${doc.tiled.length ? ` ${doc.tiled.join(', ')} ${doc.tiled.length > 1 ? 'are' : 'is'} bigger than the paper and split across pages.` : ''}`);
  window.print();
});
$('share').addEventListener('click', async () => {
  const url = location.href.split('#')[0] + '#' + encode(state);
  try { await navigator.clipboard.writeText(url); say('Link copied: it rebuilds this exact house.'); } catch { say(url); }
});

// ---------------------------------------------------------------- start
let view;
if (QUERY.has('og')) {
  // ?og: the page becomes the 1200 x 630 social card (og.png comes from a headless screenshot of it)
  document.body.classList.add('og');
  const { createView } = await import('./view3d.js');
  const v = createView($('ogview'), { auto: false, still: true, snow: false });
  const s = shapeFor({ letter: QUERY.get('og') || 'G' });
  const hs = buildHouse(s, { sizeCm: 24, wallCm: 6, pitchDeg: 40 });
  v.show(hs);
  v.camera.position.lerp(v.controls.target, 0.08); v.controls.update(); // the app's front view, a little closer
  v.render(); window.__ogReady = true;
} else {
  try { view = (await import('./view3d.js')).createView($('view')); } catch (err) { // no WebGL or no CDN: all but the 3D view works
    console.warn('gingerplan: no 3D preview', err);
    view = { show() {} };
    $('view').replaceWith(Object.assign(document.createElement('p'), { className: 'hint', textContent: 'The 3D preview is not available here (no WebGL, or three.js did not load). The plan and the templates still work.' }));
  }
  const fromLink = decode(location.hash);
  state = { ...DEFAULT, ...(fromLink.letter || fromLink.preset || fromLink.points ? { letter: undefined } : {}), ...fromLink };
  set({});
  const pp = QUERY.get('print'); // ?print=A4|Letter: templates ready for a headless print
  if (house && (pp === 'A4' || pp === 'Letter')) { $('paper').value = pp; preparePrint(pp); }
  addEventListener('hashchange', () => { const d = decode(location.hash); if (encode({ ...state, ...d }) !== encode(state)) { drawing = null; state = { w: state.w, h: state.h, a: state.a, ...d }; update(); } });
}

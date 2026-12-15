// Fixed checks for the library: node test/check.mjs   (exits 1 on any failure)
// 1. the twelve kill-test footprints, unperturbed: ok, flat faces, every seam paired, watertight, simple pieces
// 2. every block letter and digit, plain and turned by an odd angle
// 3. bad input is refused with a reason (never a throw, never a roof)
// 4. regressions found by the fuzz
// 5. timings on large inputs
import { straightSkeleton, hipRoof } from '../lib/straight-skeleton.mjs';
import { SHAPES } from './shapes.mjs';
import { LETTERS, letterRings } from '../font.js';
import { readFileSync } from 'fs';

let failed = 0;
const fail = msg => { failed++; console.log('FAIL', msg); };
const area = P => P.reduce((s, p, i) => { const q = P[(i + 1) % P.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0) / 2;

// independent re-check of a result (same properties the library checks, recomputed here from the output alone)
function audit(name, outer, holes = []) {
  const sk = hipRoof(outer, { holes, slope: 1 });
  if (!sk.ok) return fail(`${name}: refused (${sk.reason})`);
  let planar = 0, sum = 0;
  const half = new Map();
  for (const f of sk.faces) {
    const { a, b } = sk.edges[f.edge], L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    for (const [x, y, z] of f.points) planar = Math.max(planar, Math.abs(z - (-(b[1] - a[1]) * (x - a[0]) + (b[0] - a[0]) * (y - a[1])) / L));
    sum += area(f.points);
    f.nodes.forEach((k, i) => { const key = k + '>' + f.nodes[(i + 1) % f.nodes.length]; half.set(key, (half.get(key) || 0) + 1); });
  }
  let unpaired = 0;
  for (const f of sk.faces) f.nodes.forEach((k, i) => { if (i && !half.has(f.nodes[(i + 1) % f.nodes.length] + '>' + k)) unpaired++; });
  const foot = Math.abs(area(sk.rings[0])) - sk.rings.slice(1).reduce((s, P) => s + Math.abs(area(P)), 0);
  const peak = sk.height, rel = Math.abs(sum - foot) / foot;
  if (planar > 1e-9 * Math.max(1, peak) * 10 || unpaired || rel > 1e-9) fail(`${name}: planar ${planar} unpaired ${unpaired} area ${rel}`);
  return { name, n: sk.edges.length, faces: sk.faces.length, planar, unpaired, areaRelErr: rel, ms: sk.stats.ms };
}

console.log('1. kill-test footprints (no perturbation)');
for (const s of SHAPES) { const r = audit(s.name, s.P); if (r) console.log(`  ${s.name.padEnd(17)} ${String(r.n).padStart(3)} walls  planar ${r.planar.toExponential(1)}  seams unpaired ${r.unpaired}  area err ${r.areaRelErr.toExponential(1)}  ${r.ms.toFixed(2)} ms`); }

console.log('2. block letters, plain and turned');
let letters = 0;
for (const ch of LETTERS) {
  const { outer, holes } = letterRings(ch);
  const a = 0.6180339887, c = Math.cos(a), s = Math.sin(a), turn = P => P.map(([x, y]) => [x * c - y * s + 3.3, x * s + y * c - 1.7]);
  if (audit(ch, outer, holes) && audit(ch + ' turned', turn(outer), holes.map(turn))) letters++;
}
console.log(`  ${letters}/${LETTERS.length} letters pass both ways`);

console.log('3. bad input is refused');
const bad = {
  'bow tie': [[0, 0], [1, 1], [1, 0], [0, 1]],
  'two points': [[0, 0], [1, 0]],
  'not a number': [[0, 0], [1, NaN], [0, 1]],
  'zero-width spike': [[0, 0], [2, 0], [2, 1], [1, 1], [1, 3], [1, 1], [0, 1]],
  'all on a line': [[0, 0], [1, 0], [2, 0]],
};
for (const [name, P] of Object.entries(bad)) { const r = straightSkeleton(P); if (r.ok) fail(`${name} was accepted`); else console.log(`  ${name.padEnd(17)} refused: ${r.reason}`); }
const hole = straightSkeleton([[0, 0], [4, 0], [4, 4], [0, 4]], { holes: [[[5, 5], [6, 5], [6, 6]]] });
if (hole.ok) fail('hole outside accepted'); else console.log(`  hole outside      refused: ${hole.reason}`);

console.log('4. fuzz regressions');
for (const f of ['regress-sliver-loop.json', 'regress-split-near-end.json', 'regress-rstar200.json']) {
  const s = JSON.parse(readFileSync(new URL(f, import.meta.url)));
  const r = audit(f, s.outer || s, s.holes || []);
  if (r) console.log(`  ${f} ok (${r.n} walls)`);
}

console.log('4b. near-ties (break-it repros): solved, not refused');
const mid = 10.37;
for (const [name, P] of Object.entries({
  'rect 20x10, corner +1e-7': [[0, 0], [20, 0], [20, 10 + 1e-7], [0, 10]],
  'lon/lat rect, 1e-7 noise': [[-122.1700001, 37.4300002], [-122.1600003, 37.4300001], [-122.1600001, 37.4400002], [-122.1700002, 37.4400001]],
  'flat reflex 1e-7': [[0, 0], [10, 1e-7], [20, 0], [20, 10], [0, 10]],
  'L, tilt 1e-3': [[0, 0], [mid, 5e-4], [20, 0], [20, 8], [8, 8], [8, 20], [0, 20]],
})) { const r = audit(name, P); if (r) console.log(`  ${name.padEnd(26)} ok (${r.n} walls, planar ${r.planar.toExponential(1)})`); }
const huge = Array.from({ length: 1001 }, (_, i) => [Math.cos(i * 2 * Math.PI / 1001), Math.sin(i * 2 * Math.PI / 1001)]);
if (straightSkeleton(huge).ok) fail('maxCorners not enforced'); else console.log('  1001 corners refused at once (maxCorners)');
for (const slope of [NaN, 0, -1, Infinity]) if (hipRoof([[0, 0], [1, 0], [0, 1]], { slope }).ok) fail(`slope ${slope} accepted`);

console.log('5. timings (one run each; includes the self-check)');
const big = [];
for (const n of [100, 1000]) big.push([`regular ${n}-gon`, Array.from({ length: n }, (_, i) => [Math.cos(i * 2 * Math.PI / n), Math.sin(i * 2 * Math.PI / n)])]);
const star = n => Array.from({ length: n }, (_, i) => { const r = i % 2 ? 0.4 + 0.1 * Math.sin(i * 7.3) : 1; return [r * Math.cos(i * 2 * Math.PI / n), r * Math.sin(i * 2 * Math.PI / n)]; });
big.push(['spiky star 200', star(200)], ['spiky star 400', star(400)]);
const comb = k => { const P = [[0, 0], [4 * k - 2, 0]]; for (let i = k - 1; i >= 0; i--) { P.push([4 * i + 2, 10], [4 * i, 10]); if (i) P.push([4 * i, 4], [4 * i - 2, 4]); } return P; };
big.push(['comb of 50 teeth', comb(50)]);
for (const [name, P] of big) {
  const t0 = performance.now(), r = straightSkeleton(P), ms = performance.now() - t0;
  if (!r.ok) fail(`${name}: ${r.reason}`);
  console.log(`  ${name.padEnd(17)} ${String(r.ok ? r.edges.length : P.length).padStart(4)} corners  ${ms.toFixed(1)} ms  ${r.ok ? 'ok' : r.reason}`);
}

console.log(failed ? `${failed} FAILED` : 'all checks pass');
process.exit(failed ? 1 : 0);

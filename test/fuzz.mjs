// Fuzz: random polygons of ten kinds (five exact, five with float noise), each solved by the library and compared with the brute-force oracle.
//   node test/fuzz.mjs [count=2400] [seed=1]     prints one line per kind and a summary; exits 1 on any wrong roof or a noisy kind under 99% agree
// A case "agrees" when every sample point's roof height is within TOL of the oracle's. The oracle itself sometimes
// mishandles near-ties left by its jitter (it loses or keeps a loop it shouldn't); so a disagreement is re-run with up
// to two more runs with other jitter (3e-4, then 1e-6 of the size), finer steps and other seeds, and the case agrees if any oracle run agrees. Retries are counted and reported. "Refused" means the library said
// ok: false (allowed, counted, never silently wrong). "Wrong" = library said ok but the oracle disagrees.
import { straightSkeleton } from '../lib/straight-skeleton.mjs';
import { cellsToRings, letterRings, LETTERS } from '../font.js';
import { bruteHeights, inRings } from './brute.mjs';

export function mulberry(seed) { let a = seed >>> 0; return () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

const area = P => P.reduce((s, p, i) => { const q = P[(i + 1) % P.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0);

export const KINDS = {
  // star-shaped with random radii: spiky, sharp corners, no ties
  spiky(r) {
    const n = 8 + Math.floor(r() * 23), a = Array.from({ length: n }, () => r() * Math.PI * 2).sort((x, y) => x - y);
    for (let i = 1; i < n; i++) if (a[i] - a[i - 1] < 0.01) a[i] = a[i - 1] + 0.01;
    const gaps = a.map((x, i) => (i ? x - a[i - 1] : x + Math.PI * 2 - a[n - 1]));
    if (Math.min(...gaps) < 0.01 || Math.max(...gaps) >= Math.PI) return KINDS.spiky(r); // not a star round the origin: draw again
    return { outer: a.map(t => { const R = 0.15 + 0.85 * r(); return [R * Math.cos(t), R * Math.sin(t)]; }) };
  },
  // random polyomino on an integer grid (often with holes): every tie there is
  grid(r) {
    for (;;) {
      const cells = new Set(['0,0']), list = [[0, 0]], want = 6 + Math.floor(r() * 55);
      while (list.length < want) {
        const [x, y] = list[Math.floor(r() * list.length)], d = [[1, 0], [-1, 0], [0, 1], [0, -1]][Math.floor(r() * 4)];
        const k = (x + d[0]) + ',' + (y + d[1]);
        if (!cells.has(k)) { cells.add(k); list.push([x + d[0], y + d[1]]); }
      }
      try { return cellsToRings((x, row) => cells.has((x - 20) + ',' + (20 - row)), 41, 41); } catch { /* touching corners: try again */ }
    }
  },
  // a block letter, scaled, sometimes turned by an odd angle (ties that are only nearly exact)
  letter(r) {
    const ch = LETTERS[Math.floor(r() * LETTERS.length)], { outer, holes } = letterRings(ch);
    const a = r() < 0.5 ? Math.floor(r() * 4) * Math.PI / 2 : r() * Math.PI * 2, s = 0.5 + 5 * r(), c = Math.cos(a), si = Math.sin(a);
    const f = P => P.map(([x, y]) => [s * (x * c - y * si) + 3, s * (x * si + y * c) - 7]);
    return { outer: f(outer), holes: holes.map(f), name: ch };
  },
  // regular polygon, sometimes with a concentric hole: everything meets at once
  regular(r) {
    const n = 3 + Math.floor(r() * 22), a0 = r() < 0.5 ? 0 : r(), ring = (R, rot) => Array.from({ length: n }, (_, i) => [R * Math.cos(a0 + rot + i * 2 * Math.PI / n), R * Math.sin(a0 + rot + i * 2 * Math.PI / n)]);
    if (r() < 0.5) return { outer: ring(1, 0) };
    const turn = r() < 0.5, R = (turn ? Math.cos(Math.PI / n) ** 2 : 1) * (0.25 + 0.6 * r()); // a turned hole must fit inside the inner circle
    return { outer: ring(1, 0), holes: [ring(R, turn ? Math.PI / n : 0).reverse()] };
  },
  // rectangle with rectangular holes on a grid (courtyards; hole walls tie with outer walls)
  rooms(r) {
    const W = 6 + Math.floor(r() * 14), H = 6 + Math.floor(r() * 14), holes = [];
    for (let tries = 0; tries < 30 && holes.length < 3; tries++) {
      const w = 1 + Math.floor(r() * 5), h = 1 + Math.floor(r() * 5), x = 1 + Math.floor(r() * (W - w - 1)), y = 1 + Math.floor(r() * (H - h - 1));
      if (x + w > W - 1 || y + h > H - 1 || holes.some(o => x < o.x + o.w + 1 && o.x < x + w + 1 && y < o.y + o.h + 1 && o.y < y + h + 1)) continue;
      holes.push({ x, y, w, h });
    }
    return { outer: [[0, 0], [W, 0], [W, H], [0, H]], holes: holes.map(o => [[o.x, o.y], [o.x, o.y + o.h], [o.x + o.w, o.y + o.h], [o.x + o.w, o.y]]) };
  },
};

// Noisy kinds: the same shapes with every point moved by up to `noise` x size (noise from 1e-10 to 1e-4), as float
// data from CAD, GPS or a rotation has. Ties become near-ties. Also a lon/lat-sized room far from the origin.
const NOISE = [1e-10, 1e-9, 1e-8, 1e-7, 1e-6, 1e-5, 1e-4];
const lonlat = r => {
  const w = 0.002 + 0.01 * r(), h = 0.002 + 0.01 * r(), x = -122.17 + r() * 0.01, y = 37.43 + r() * 0.01, k = r() < 0.5 ? 0.4 + 0.3 * r() : 1;
  return { outer: k < 1 ? [[x, y], [x + w, y], [x + w, y + h * k], [x + w * k, y + h * k], [x + w * k, y + h], [x, y + h]] : [[x, y], [x + w, y], [x + w, y + h], [x, y + h]] };
};
for (const k of ['grid', 'letter', 'regular', 'rooms', 'lonlat']) KINDS[k + '~'] = r => {
  const clean = (k === 'lonlat' ? lonlat : KINDS[k])(r), noise = NOISE[Math.floor(r() * NOISE.length)];
  const all = [clean.outer, ...(clean.holes || [])].flat(), xs = all.map(p => p[0]), ys = all.map(p => p[1]);
  const J = noise * Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys));
  const move = P => P.map(([x, y]) => [x + J * (r() - 0.5), y + J * (r() - 0.5)]);
  return { outer: move(clean.outer), holes: (clean.holes || []).map(move), clean, noise };
};

// Height of the library's roof (slope 1) at (x, y): the face whose footprint contains the point.
function libHeight(sk, x, y) {
  for (const f of sk.faces) {
    const P = f.nodes.map(k => [sk.nodes[k].x, sk.nodes[k].y]);
    if (!inRings(x, y, [P])) continue;
    const { a, b } = sk.edges[f.edge], L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    return (-(b[1] - a[1]) * (x - a[0]) + (b[0] - a[0]) * (y - a[1])) / L;
  }
  return NaN;
}

export function runCase(shape, r, { samples = 200, steps = 800, jitter = 1e-4 } = {}) {
  const t0 = performance.now();
  const sk = straightSkeleton(shape.outer, { holes: shape.holes || [] });
  const ms = performance.now() - t0;
  if (!sk.ok) return { ok: false, reason: sk.reason, ms, n: shape.outer.length };
  // oracle on a jittered copy, oriented outer CCW / holes CW
  const rings = sk.rings.map(P => P.map(p => p.slice()));
  let minx = Infinity, maxx = -Infinity, miny = Infinity, maxy = -Infinity;
  for (const [x, y] of rings[0]) { minx = Math.min(minx, x); maxx = Math.max(maxx, x); miny = Math.min(miny, y); maxy = Math.max(maxy, y); }
  const size = Math.max(maxx - minx, maxy - miny), J = jitter * size;
  const jit = rings.map((P, i) => { const Q = P.map(([x, y]) => [x + J * (r() - 0.5), y + J * (r() - 0.5)]); return (area(Q) > 0) === (i === 0) ? Q : Q.reverse(); });
  const pts = [];
  for (let guard = 0; pts.length < samples && guard < samples * 200; guard++) {
    const x = minx + r() * (maxx - minx), y = miny + r() * (maxy - miny);
    if (inRings(x, y, rings) && inRings(x, y, jit)) pts.push([x, y]);
  }
  const { H, step } = bruteHeights(jit, pts, steps);
  let worst = 0, missing = 0, unswept = 0;
  pts.forEach(([x, y], i) => {
    const z = libHeight(sk, x, y);
    if (Number.isNaN(z)) { missing++; return; }
    if (Number.isNaN(H[i])) { unswept++; return; }
    worst = Math.max(worst, Math.abs(z - H[i]));
  });
  // a noisy shape's roof must also stay within 100 x noise of the exact shape's roof (a much sharper test than 1%)
  let drift = 0;
  const c = shape.clean && straightSkeleton(shape.clean.outer, { holes: shape.clean.holes || [] });
  if (c?.ok) for (const [x, y] of pts) { const a = libHeight(c, x, y), b = libHeight(sk, x, y); if (!Number.isNaN(a) && !Number.isNaN(b)) drift = Math.max(drift, Math.abs(a - b) / size); }
  return { ok: true, ms, n: sk.edges.length, worst: worst / sk.height, step: step / sk.height, missing, unswept, peak: sk.height, events: sk.stats.events,
    drift, driftOk: !shape.clean || drift <= 100 * shape.noise + 1e-12 };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const count = +(process.argv[2] || 2400), seed = +(process.argv[3] || 1), r = mulberry(seed);
  const TOL = 0.01; // 1% of the roof's peak height
  const kinds = Object.keys(KINDS), per = {}, wrong = [];
  const t0 = performance.now();
  for (let i = 0; i < count; i++) {
    const kind = kinds[i % kinds.length], shape = KINDS[kind](r);
    let res = runCase(shape, r), tries = 1;
    const good = q => q.ok && q.worst <= TOL && !q.missing && q.driftOk;
    while (res.ok && !good(res) && tries < 3) { const q = runCase(shape, mulberry(seed * 1000 + i * 7 + tries), { jitter: [0, 3e-4, 1e-6][tries++], steps: 1500 }); if (good(q) || q.worst < res.worst) res = q; }
    const s = per[kind] ??= { cases: 0, agree: 0, refused: 0, wrong: 0, worst: 0, drift: 0, ms: [], n: 0, reasons: {}, retried: 0 };
    if (tries > 1 && good(res)) s.retried++;
    s.cases++; s.ms.push(res.ms); s.n = Math.max(s.n, res.n);
    if (!res.ok) { s.refused++; s.reasons[res.reason] = (s.reasons[res.reason] || 0) + 1; continue; }
    s.worst = Math.max(s.worst, res.worst);
    if (shape.noise) s.drift = Math.max(s.drift, res.drift / shape.noise);
    if (good(res)) s.agree++; else { s.wrong++; wrong.push({ i, kind, worst: res.worst, missing: res.missing, shape }); }
  }
  const out = { count, seed, tolerance: '1% of peak height', seconds: +((performance.now() - t0) / 1000).toFixed(1), kinds: {} };
  for (const [k, s] of Object.entries(per)) {
    s.ms.sort((a, b) => a - b);
    out.kinds[k] = { cases: s.cases, agree: s.agree, refused: s.refused, wrong: s.wrong, worstErrPctOfPeak: +(s.worst * 100).toFixed(3),
      maxVertices: s.n, msMedian: +s.ms[s.ms.length >> 1].toFixed(2), msMax: +s.ms[s.ms.length - 1].toFixed(2), refusals: s.reasons, agreedOnOracleRetry: s.retried };
    console.log(k.padEnd(8), `${s.agree}/${s.cases} agree (${s.retried} on an oracle retry), ${s.refused} refused, ${s.wrong} wrong; worst ${(s.worst * 100).toFixed(3)}% of peak; ` +
      (k.endsWith('~') ? `drift ${s.drift.toFixed(1)} x noise; ` : '') + `${s.n} corners max; library ${s.ms[s.ms.length >> 1].toFixed(2)} ms median, ${s.ms[s.ms.length - 1].toFixed(2)} ms max`);
  }
  out.wrong = wrong.slice(0, 10).map(w => ({ ...w, shape: JSON.stringify(w.shape) }));
  console.log(JSON.stringify(out));
  // noisy kinds must agree in at least 99% of cases (exact kinds: every case is expected to agree, see README)
  const low = Object.entries(per).filter(([k, s]) => k.endsWith('~') && s.agree < 0.99 * s.cases).map(([k]) => k);
  if (low.length) console.log('FAIL: under 99% agree:', low.join(' '));
  process.exit(wrong.length || low.length ? 1 : 0);
}

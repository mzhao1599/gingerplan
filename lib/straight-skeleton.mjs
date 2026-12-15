// straight-skeleton.mjs: the straight skeleton of a simple polygon (with holes), and its hip roof.
// Zero dependencies. MIT licence.
//
//   import { straightSkeleton, hipRoof } from './straight-skeleton.mjs';
//   const sk = straightSkeleton([[0,0],[20,0],[20,8],[8,8],[8,20],[0,20]], { holes: [] });
//   if (!sk.ok) console.log(sk.reason);            // refused: says why, never a wrong answer
//   const roof = hipRoof(outer, { holes, slope: 1 }); // roof.faces[i].points = [[x,y,z], ...]
//
// Method: the wavefront (every edge moving inward at speed 1) is simulated exactly event by event. Each wavefront
// vertex is a ray (origin, start time, velocity), so collinear and parallel edges never divide by zero. All events
// that happen at the same time are handled together: vertices that meet are merged into one skeleton node, vertices
// that land on an edge split it there, and the wavefront is re-linked around each node by which directions stay
// inside every piece that meets there. This handles the ties that grid and letter shapes are full of (several
// vertices meeting at one point, two parallel edges meeting along a ridge, collinear edges becoming neighbours)
// without perturbing the input. Afterwards a self-check proves the result is a closed roof (see verify()); if it
// fails, ok is false and reason says why.

const TAU = 2 * Math.PI;
const DEFAULT_MAX_CORNERS = 1000; // default input size limit (see README: measured times by size)
const TOLERANCE = 1e-8; // default: points and events closer than this (shape scaled to a unit box) are the same

const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

// ---------------------------------------------------------------- input
function area2(P) { let a = 0; for (let i = 0, n = P.length; i < n; i++) { const p = P[i], q = P[(i + 1) % n]; a += p[0] * q[1] - q[0] * p[1]; } return a; }

function cleanRing(ring, ccw, scale, minx, miny, eps) {
  if (!Array.isArray(ring)) throw new Refuse('a ring is not an array of points');
  let P = ring.map(p => {
    const x = +p[0], y = +p[1];
    if (!Number.isFinite(x) || !Number.isFinite(y)) throw new Refuse('a point is not a finite number');
    return [(x - minx) / scale, (y - miny) / scale];
  });
  // drop repeated points (including a closing copy of the first point) and points within eps of the line through
  // their neighbours (measured for every original point dropped so far, so dropping never creeps); a point where the
  // outline doubles back on itself is refused
  P = P.filter((p, i) => { const q = P[(i + 1) % P.length]; return Math.hypot(p[0] - q[0], p[1] - q[1]) > eps; });
  let K = P.map(p => ({ p, gone: [] })); // gone: dropped original points between this one and the next
  const off = (a, c, q) => { const sx = c[0] - a[0], sy = c[1] - a[1]; return Math.abs(sx * (q[1] - a[1]) - sy * (q[0] - a[0])) / Math.hypot(sx, sy); };
  for (let changed = true; changed && K.length >= 3;) {
    changed = false;
    for (let i = 0; i < K.length; i++) {
      const A = K[(i + K.length - 1) % K.length], B = K[i], C = K[(i + 1) % K.length], a = A.p, b = B.p, c = C.p;
      if ([b, ...A.gone, ...B.gone].some(q => off(a, c, q) > eps)) continue;
      if ((b[0] - a[0]) * (c[0] - b[0]) + (b[1] - a[1]) * (c[1] - b[1]) < 0) throw new Refuse('the outline doubles back on itself (a zero-width spike)');
      A.gone.push(b, ...B.gone); K.splice(i, 1); changed = true; break;
    }
  }
  P = K.map(k => k.p);
  if (P.length < 3) throw new Refuse('a ring has fewer than 3 corners');
  const A = area2(P);
  if (Math.abs(A) < 1e-14) throw new Refuse('the outline has no area (it may cross itself)');
  if ((A > 0) !== ccw) P.reverse();
  return P;
}

function segsTouch(p, q, r, s) {
  const o = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  const on = (a, b, c) => Math.min(a[0], b[0]) - 1e-12 <= c[0] && c[0] <= Math.max(a[0], b[0]) + 1e-12 &&
    Math.min(a[1], b[1]) - 1e-12 <= c[1] && c[1] <= Math.max(a[1], b[1]) + 1e-12;
  const d1 = o(r, s, p), d2 = o(r, s, q), d3 = o(p, q, r), d4 = o(p, q, s), e = 1e-14;
  if (((d1 > e && d2 < -e) || (d1 < -e && d2 > e)) && ((d3 > e && d4 < -e) || (d3 < -e && d4 > e))) return true;
  return (Math.abs(d1) <= e && on(r, s, p)) || (Math.abs(d2) <= e && on(r, s, q)) ||
    (Math.abs(d3) <= e && on(p, q, r)) || (Math.abs(d4) <= e && on(p, q, s));
}

function pointInRing(x, y, P) {
  let inside = false;
  for (let i = 0, j = P.length - 1; i < P.length; j = i++) {
    const a = P[i], b = P[j];
    if ((a[1] > y) !== (b[1] > y) && x < (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]) + a[0]) inside = !inside;
  }
  return inside;
}

function checkSimple(rings) {
  const segs = [];
  rings.forEach((P, r) => P.forEach((p, i) => segs.push({ r, i, n: P.length, a: p, b: P[(i + 1) % P.length] })));
  const box = s => [Math.min(s.a[0], s.b[0]), Math.max(s.a[0], s.b[0])];
  const order = segs.map((s, k) => k).sort((k, l) => box(segs[k])[0] - box(segs[l])[0]);
  for (let x = 0; x < order.length; x++) {
    const s = segs[order[x]], sx = box(s)[1];
    for (let y = x + 1; y < order.length; y++) {
      const t = segs[order[y]];
      if (box(t)[0] > sx + 1e-12) break;
      if (s.r === t.r && (Math.abs(s.i - t.i) === 1 || Math.abs(s.i - t.i) === s.n - 1)) continue; // neighbours
      if (segsTouch(s.a, s.b, t.a, t.b)) throw new Refuse('the outline crosses or touches itself');
    }
  }
  for (let h = 1; h < rings.length; h++) {
    const [x, y] = rings[h][0];
    if (!pointInRing(x, y, rings[0])) throw new Refuse('a hole is not inside the outline');
    for (let g = 1; g < rings.length; g++) if (g !== h && pointInRing(x, y, rings[g])) throw new Refuse('a hole is inside another hole');
  }
}

class Refuse extends Error {}

// ---------------------------------------------------------------- the wavefront
function velocity(A, B) {
  // the point that stays on both offset lines moves at (nA + nB) / (1 + nA.nB). 1 + nA.nB = |nA + nB|^2 / 2, and the
  // right-hand form keeps its digits when the edges are nearly opposite (the vertex is then very fast).
  const sx = A.nx + B.nx, sy = A.ny + B.ny, c = (sx * sx + sy * sy) / 2;
  if (!(c > 1e-30)) return null;
  return [sx / c, sy / c];
}

// Near-ties are snapped at `tolerance` (a fraction of the shape's size). Input whose near-ties sit at about that size
// can't be snapped consistently; if the roof is refused for that reason it is built again at 100 x, 1/100 x, then 1/10,000 x tolerance.
export function straightSkeleton(outer, options = {}) {
  const start = now(), tol = options.tolerance ?? TOLERANCE;
  let res;
  const ladder = [tol, tol * 100, tol / 100, tol / 1e4].filter((e, i) => i === 0 || (e <= 1e-3 && e >= 1e-12));
  for (const eps of ladder) {
    const stage = { input: true };
    try {
      const sk = build(outer, options.holes || [], options, eps, stage);
      const check = verify(sk);
      sk.ok = check.ok; if (!check.ok) sk.reason = check.reason;
      res = finish(sk);
    } catch (err) {
      res = { ok: false, reason: err instanceof Refuse ? err.message : 'internal error: ' + (err && err.message), stats: {} };
    }
    res.stats.tolerance = eps;
    if (res.ok || stage.input) break;
  }
  res.stats.ms = now() - start;
  return res;
}

function build(outerIn, holesIn, { maxEvents, maxCorners = DEFAULT_MAX_CORNERS }, eps, stage) {
  if (!(eps >= 1e-12 && eps <= 1e-3)) throw new Refuse('tolerance must be between 1e-12 and 1e-3');
  const ANG = eps / 2; // two directions closer than this (radians) are the same direction
  if (!Array.isArray(outerIn) || !Array.isArray(holesIn)) throw new Refuse('the outline is not an array of points');
  const all = [outerIn, ...holesIn].flat();
  if (!all.length) throw new Refuse('no points');
  if (all.length > maxCorners) throw new Refuse(`${all.length} corners is more than maxCorners (${maxCorners}); random 1000-corner shapes take about 1-3 s and 2000-corner ones about 9-15 s, so raise options.maxCorners only if you can wait`);
  if (!all.every(p => Array.isArray(p) && Number.isFinite(+p[0]) && Number.isFinite(+p[1]))) throw new Refuse('a point is not a pair of finite numbers');
  let minx = Infinity, miny = Infinity, maxx = -Infinity, maxy = -Infinity;
  for (const p of all) { minx = Math.min(minx, +p[0]); miny = Math.min(miny, +p[1]); maxx = Math.max(maxx, +p[0]); maxy = Math.max(maxy, +p[1]); }
  const scale = Math.max(maxx - minx, maxy - miny);
  if (!(scale > 0) || !Number.isFinite(scale)) throw new Refuse('the shape has no size');
  const rings = [cleanRing(outerIn, true, scale, minx, miny, eps), ...holesIn.map(h => cleanRing(h, false, scale, minx, miny, eps))];
  checkSimple(rings);
  stage.input = false;

  const edges = [], nodes = [], traj = [], consumed = [];
  const addNode = (x, y, t) => { nodes.push({ x, y, t }); return nodes.length - 1; };
  let vid = 0;
  const mkVert = (ein, eout, x, y, t, node) => {
    const v = velocity(edges[ein], edges[eout]);
    if (!v) throw new Refuse('two opposite edges met head-on at a point (a slit); not supported');
    return { id: vid++, ein, eout, ox: x, oy: y, t0: t, vx: v[0], vy: v[1], node, next: null, prev: null,
      reflex: edges[ein].dx * edges[eout].dy - edges[ein].dy * edges[eout].dx < -1e-12 };
  };
  const pos = (v, t) => [v.ox + v.vx * (t - v.t0), v.oy + v.vy * (t - v.t0)];

  // regions: each is a list of loops (a loop = one of its vertices); the outer loop and the holes inside it
  const region = [];
  rings.forEach((P, r) => {
    const base = edges.length, n = P.length;
    for (let i = 0; i < n; i++) {
      const a = P[i], b = P[(i + 1) % n], len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const dx = (b[0] - a[0]) / len, dy = (b[1] - a[1]) / len;
      edges.push({ id: base + i, ring: r, index: i, a, b, dx, dy, nx: -dy, ny: dx, d: -dy * a[0] + dx * a[1], len });
    }
    const vs = P.map((p, i) => mkVert(base + (i + n - 1) % n, base + i, p[0], p[1], 0, addNode(p[0], p[1], 0)));
    vs.forEach((v, i) => { v.next = vs[(i + 1) % n]; v.prev = vs[(i + n - 1) % n]; });
    edges.slice(base).forEach((e, i) => { e.n0 = vs[i].node; e.n1 = vs[(i + 1) % n].node; });
    region.push(vs[0]);
  });
  let regions = [region];
  const loopVerts = v0 => { const out = [v0]; for (let v = v0.next; v !== v0; v = v.next) { out.push(v); if (out.length > 1e6) throw new Error('broken loop'); } return out; };

  // edge event: the edge v -> v.next shrinks to nothing
  const edgeEvent = (v, t) => {
    const w = v.next, E = edges[v.eout], pv = pos(v, t), pw = pos(w, t);
    const L0 = E.dx * (pw[0] - pv[0]) + E.dy * (pw[1] - pv[1]), rate = E.dx * (w.vx - v.vx) + E.dy * (w.vy - v.vy);
    return rate < 0 ? t - L0 / rate : Infinity;
  };
  // split event: reflex vertex u reaches the edge a -> a.next (inside its ends, give or take eps)
  const splitCandidate = (u, a, t) => {
    const b = a.next;
    if (a === u || b === u) return;
    const E = edges[a.eout], pu = pos(u, t), f0 = E.nx * pu[0] + E.ny * pu[1] - E.d - t, rate = E.nx * u.vx + E.ny * u.vy - 1;
    if (!(rate < 0) || f0 <= 0) return;
    const te = t - f0 / rate;
    if (!(te > t) || te >= u.se.te) return;
    const q = pos(u, te), qa = pos(a, te), qb = pos(b, te);
    const s = E.dx * q[0] + E.dy * q[1], sa = E.dx * qa[0] + E.dy * qa[1], sb = E.dx * qb[0] + E.dy * qb[1];
    if (s >= sa - eps && s <= sb + eps) u.se = { te, a, b };
  };

  let t = 0, events = 0, batches = 0;
  const limit = maxEvents || 50 * edges.length + 200;
  for (;;) {
    // next event time over every region. Each vertex keeps its next edge event and, if reflex, its next split event;
    // they are recomputed only where the wavefront next to them changed, not for every pair of corners each batch.
    let tNext = Infinity;
    const round = batches, vertsOf = regions.map(reg => reg.flatMap(loopVerts));
    vertsOf.forEach((verts, ri) => { for (const v of verts) { v.round = round; v.reg = ri; } });
    vertsOf.forEach((verts, ri) => {
      const fresh = verts.filter(a => a.segNext !== a.next); // edges new since the last look
      for (const a of fresh) a.segNext = a.next;
      for (const v of verts) {
        if (!v.ee || v.ee.w !== v.next) v.ee = { w: v.next, te: edgeEvent(v, t) };
        if (v.ee.te > t && v.ee.te < tNext) tNext = v.ee.te;
      }
      for (const u of verts) {
        if (!u.reflex) continue;
        const c = u.se;
        if (!c || !(c.te > t) || (c.a && (c.a.round !== round || c.a.reg !== ri || c.a.next !== c.b))) {
          u.se = { te: Infinity, a: null, b: null };
          for (const a of verts) splitCandidate(u, a, t);
        } else for (const a of fresh) splitCandidate(u, a, t);
        if (u.se.te < tNext) tNext = u.se.te;
      }
    });
    if (tNext === Infinity) {
      if (regions.length) throw new Refuse('the wavefront stopped with pieces left (no further event)');
      break;
    }
    t = tNext;
    if (++batches > limit) throw new Refuse('too many events; gave up');
    const next = [];
    for (const reg of regions) next.push(...step(reg, t));
    regions = next;
  }

  // one event time: merge, split, re-link (see the header). Returns the regions that remain.
  function step(reg, t) {
    const verts = reg.flatMap(loopVerts);
    const P = verts.map(v => pos(v, t));
    // cluster vertices that meet (closer than eps); a vertex within eps of an edge's end joins that end
    const parent = verts.map((_, i) => i), find = i => { while (parent[i] !== i) i = parent[i] = parent[parent[i]]; return i; };
    const byX = verts.map((_, i) => i).sort((i, j) => P[i][0] - P[j][0]);
    for (let x = 0; x < byX.length; x++) for (let y = x + 1; y < byX.length; y++) {
      const i = byX[x], j = byX[y];
      if (P[j][0] - P[i][0] > eps) break;
      if (Math.abs(P[j][1] - P[i][1]) <= eps && Math.hypot(P[j][0] - P[i][0], P[j][1] - P[i][1]) <= eps) parent[find(i)] = find(j);
    }
    const index = new Map(verts.map((v, i) => [v, i]));
    let clusters, clusterOf, touches;
    for (let again = true; again;) {
      again = false;
      clusters = new Map(); clusterOf = new Map();
      verts.forEach((v, i) => {
        const r = find(i);
        if (!clusters.has(r)) clusters.set(r, { verts: [], x: 0, y: 0, node: -1, passages: [], r });
        const c = clusters.get(r); c.verts.push(v); c.x += P[i][0]; c.y += P[i][1]; clusterOf.set(v, c);
      });
      for (const c of clusters.values()) {
        c.x /= c.verts.length; c.y /= c.verts.length;
        for (const v of c.verts) { const p = P[index.get(v)]; if (Math.hypot(p[0] - c.x, p[1] - c.y) > 4 * eps) throw new Refuse(`too many corners meet near one point at time ${t.toPrecision(6)}`); }
      }
      // vertices that land inside an edge: split the edge there. A grid of cluster centres (cells >= 2 eps) means each
      // edge only looks at the clusters in the cells it passes through and their neighbours.
      touches = new Map(); // vertex a (edge a -> a.next) -> [{s, c}]
      const cl = [...clusters.values()];
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      for (const c of cl) { x0 = Math.min(x0, c.x); y0 = Math.min(y0, c.y); x1 = Math.max(x1, c.x); y1 = Math.max(y1, c.y); }
      const G = Math.ceil(Math.sqrt(cl.length)), h = Math.max(2 * eps, Math.max(x1 - x0, y1 - y0) / G), grid = new Map();
      const key = (ix, iy) => ix * 4194304 + iy; // ix, iy stay within -1..G+1
      for (const c of cl) { const k = key(Math.floor((c.x - x0) / h), Math.floor((c.y - y0) / h)); if (!grid.has(k)) grid.set(k, []); grid.get(k).push(c); }
      let stamp = 0;
      for (const a of verts) {
        const b = a.next, ca = clusterOf.get(a), cb = clusterOf.get(b), pa = P[index.get(a)], pb = P[index.get(b)];
        const sx = pb[0] - pa[0], sy = pb[1] - pa[1], L = Math.hypot(sx, sy), m = Math.max(1, Math.ceil(L / h)), near = [];
        stamp++;
        for (let k = 0; k <= m; k++) {
          const ix = Math.floor((pa[0] + sx * k / m - x0) / h), iy = Math.floor((pa[1] + sy * k / m - y0) / h);
          for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) for (const c of grid.get(key(ix + dx, iy + dy)) || []) if (c.stamp !== stamp) { c.stamp = stamp; near.push(c); }
        }
        for (const c of near) {
          if (ca === c || cb === c) continue;
          const qx = c.x - pa[0], qy = c.y - pa[1];
          if (L <= eps) { if (Math.hypot(qx, qy) <= eps) { parent[find(c.r)] = find(index.get(a)); again = true; } continue; }
          if (Math.abs(qx * sy - qy * sx) / L > eps) continue;
          const s = (qx * sx + qy * sy) / L;
          if (s < -eps || s > L + eps) continue;
          if (s <= eps || s >= L - eps) { parent[find(c.r)] = find(index.get(s <= eps ? a : b)); again = true; continue; }
          if (!touches.has(a)) touches.set(a, []);
          touches.get(a).push({ s, c });
        }
      }
    }
    // walk each loop as a cycle of (cluster, outgoing edge) stops; repeated clusters in a row are one passage
    const subs = [];
    const loops = [];
    for (const v0 of reg) {
      const stops = [];
      for (const v of loopVerts(v0)) {
        stops.push({ c: clusterOf.get(v), verts: [v], ein: v.ein, eout: v.eout });
        for (const { c } of (touches.get(v) || []).sort((p, q) => p.s - q.s)) stops.push({ c, verts: [], ein: v.eout, eout: v.eout });
      }
      loops.push(stops);
    }
    let anything = false;
    for (const c of clusters.values()) if (c.verts.length > 1) anything = true;
    if (touches.size) anything = true;
    if (!anything) return [reg]; // nothing happens in this region at time t
    events++;
    for (const stops of loops) {
      // merge runs of the same cluster (cyclically)
      let k = stops.findIndex((s, i) => s.c !== stops[(i + stops.length - 1) % stops.length].c);
      if (k < 0) { // the whole loop shrank to one point
        stops[0].c.dies = true; continue;
      }
      const rot = stops.slice(k).concat(stops.slice(0, k)), runs = [];
      for (const s of rot) {
        const last = runs[runs.length - 1];
        if (last && last.c === s.c) { last.verts.push(...s.verts); last.eout = s.eout; } else runs.push({ ...s, verts: [...s.verts] });
      }
      for (let i = 0; i < runs.length; i++) {
        const a = runs[i], b = runs[(i + 1) % runs.length];
        if (a.eout !== b.ein) throw new Error('loop bookkeeping');
        const sub = { from: a.c, to: b.c, e: a.eout, out: null, in: null };
        subs.push(sub); a.outSub = sub; b.inSub = sub;
      }
      for (const r of runs) r.c.passages.push(r);
    }
    // two pieces running between the same two points in opposite directions lie on top of each other: the wavefront
    // has met itself along that line (a ridge), or they bound a loop with no area. Either way both end there: the
    // passages on each side of them join up.
    const byEnds = new Map();
    for (const sub of subs) if (sub.from !== sub.to) { const k = sub.from.r + '>' + sub.to.r; if (!byEnds.has(k)) byEnds.set(k, []); byEnds.get(k).push(sub); }
    const join = (c, sOut, sIn) => { // at c, the passage leaving by sOut and the passage arriving by sIn lose them
      const P1 = c.passages.find(p => p.outSub === sOut), P2 = c.passages.find(p => p.inSub === sIn);
      c.passages = c.passages.filter(p => p !== P1 && p !== P2);
      if (P1 !== P2) c.passages.push({ c, verts: [...P1.verts, ...P2.verts], inSub: P1.inSub, outSub: P2.outSub, joined: true });
    };
    for (const s1 of subs) {
      const back = s1.from !== s1.to && !s1.dead && byEnds.get(s1.to.r + '>' + s1.from.r)?.find(q => !q.dead);
      if (!back) continue;
      s1.dead = back.dead = true;
      join(s1.from, s1, back); join(s1.to, back, s1);
    }
    // re-link at every cluster
    const made = [];
    for (const c of clusters.values()) {
      const ps = c.passages;
      if (!c.dies && ps.length === 1 && !ps[0].joined && ps[0].verts.length === 1 && c.verts.length === 1) { // untouched vertex: keep it
        const v = ps[0].verts[0]; v.inSub = ps[0].inSub; v.outSub = ps[0].outSub; ps[0].inSub.in = v; ps[0].outSub.out = v; made.push(v); continue;
      }
      c.node = addNode(c.x, c.y, t);
      for (const v of c.verts) traj.push({ from: v.node, to: c.node, ein: v.ein, eout: v.eout });
      if (!ps.length) continue;
      // each passage covers the wedge from its outgoing direction counter-clockwise to its incoming edge reversed
      const ang = (x, y) => { const a = Math.atan2(y, x); return a < 0 ? a + TAU : a; };
      const wedges = [];
      for (const p of ps) {
        const Ei = edges[p.inSub.e], Eo = edges[p.outSub.e];
        const ao = ang(Eo.dx, Eo.dy), ai = ang(-Ei.dx, -Ei.dy);
        let w = ai - ao; if (w < 0) w += TAU;
        // zero-width needle (the two edges are opposite to within ANG): it has no inside left. Decided from the pair of
        // edges, not from w, so both ends of a sliver decide the same way.
        if (Ei.dx * Eo.dx + Ei.dy * Eo.dy < 0 && Math.abs(Ei.dx * Eo.dy - Ei.dy * Eo.dx) < ANG) continue;
        wedges.push({ p, ao, ai, w });
      }
      if (!wedges.length) continue;
      const dirs = [];
      for (const q of wedges) dirs.push(q.ao, q.ai);
      dirs.sort((a, b) => a - b);
      const groups = [];
      for (const a of dirs) if (!groups.length || a - groups[groups.length - 1] > ANG) groups.push(a);
      if (groups.length > 1 && groups[0] + TAU - groups[groups.length - 1] <= ANG) groups.pop();
      const near = (a, b) => { const d = Math.abs(a - b); return Math.min(d, TAU - d) <= ANG; };
      const k = wedges.length;
      for (let g = 0; g < groups.length; g++) {
        const g0 = groups[g], g1 = g + 1 < groups.length ? groups[g + 1] : groups[0] + TAU;
        if (g1 - g0 <= ANG) continue;
        const mid = (g0 + g1) / 2;
        let cover = 0;
        for (const q of wedges) { let d = mid - q.ao; d = ((d % TAU) + TAU) % TAU; if (d < q.w) cover++; }
        if (cover !== k) continue;
        const outs = wedges.filter(q => near(q.ao, g0)), ins = wedges.filter(q => near(q.ai, g1 % TAU));
        if (outs.length !== 1 || ins.length !== 1) throw new Refuse('two pieces of the wavefront overlap along a line');
        const outSub = outs[0].p.outSub, inSub = ins[0].p.inSub;
        if (outSub.out || inSub.in) throw new Error('edge used twice');
        const v = mkVert(inSub.e, outSub.e, c.x, c.y, t, c.node);
        v.inSub = inSub; v.outSub = outSub; inSub.in = v; outSub.out = v; made.push(v);
      }
    }
    for (const s of subs) {
      if (!s.out !== !s.in) throw new Refuse(`the wavefront came apart at time ${t.toPrecision(6)} (an edge kept at one end only)`);
      if (!s.out) consumed.push({ e: s.e, from: s.from.node, to: s.to.node });
    }
    for (const v of made) { v.next = v.outSub.in; v.next.prev = v; }
    // a vertex between two pieces of the same edge is just a point on that edge: drop it
    const live = new Set(made);
    for (const v of made) {
      if (v.ein !== v.eout || !live.has(v)) continue;
      if (v.next === v) throw new Refuse('a loop shrank to a single edge');
      v.prev.next = v.next; v.next.prev = v.prev; live.delete(v);
    }
    // trace the new loops and group them into regions (outer loop + the holes inside it)
    const seen = new Set(), outers = [], holes = [];
    for (const v of live) {
      if (seen.has(v)) continue;
      const vs = loopVerts(v); vs.forEach(u => seen.add(u));
      const pts = vs.map(u => pos(u, t)), A = area2(pts);
      let span = 0;
      for (const p of pts) span = Math.max(span, Math.abs(p[0] - pts[0][0]), Math.abs(p[1] - pts[0][1]));
      if (vs.length < 3 || span < eps) {
        // a loop of fewer than 3 corners has no area, and one whose corners are all within eps is a point: it ends here
        const ends = vs.map((u, i) => {
          if (u.t0 === t) return u.node;
          const k = addNode(pts[i][0], pts[i][1], t); traj.push({ from: u.node, to: k, ein: u.ein, eout: u.eout }); return k;
        });
        vs.forEach((u, i) => { if (ends[i] !== ends[(i + 1) % vs.length]) consumed.push({ e: u.eout, from: ends[i], to: ends[(i + 1) % vs.length] }); });
        continue;
      }
      if (Math.abs(A) < 1e-18) throw new Refuse('a wavefront loop with no area');
      (A > 0 ? outers : holes).push({ v, pts, A });
    }
    if (!outers.length && holes.length) throw new Refuse('a hole outlived its outline');
    const out = outers.map(o => [o.v]);
    for (const h of holes) {
      let best = -1;
      if (outers.length === 1) best = 0;
      else {
        const [p, q] = [h.pts[0], h.pts[1]], mx = (p[0] + q[0]) / 2, my = (p[1] + q[1]) / 2;
        outers.forEach((o, i) => { if (pointInRing(mx, my, o.pts) && (best < 0 || o.A < outers[best].A)) best = i; });
      }
      if (best < 0) throw new Refuse('a hole could not be placed in an outline');
      out[best].push(h.v);
    }
    return out;
  }

  return { edges, nodes, traj, consumed, rings, scale, minx, miny, eps, stats: { events, batches, vertices: edges.length } };
}

// ---------------------------------------------------------------- faces and the self-check
// Each face is the area swept by one input edge, walked counter-clockwise starting along the edge itself (the eave).
function assembleFaces(sk) {
  const { edges, traj, consumed } = sk;
  const segs = edges.map(e => [[e.n0, e.n1]]);
  for (const s of traj) {
    if (s.from === s.to) continue;
    if (s.ein !== s.eout) { segs[s.ein].push([s.from, s.to]); segs[s.eout].push([s.to, s.from]); }
  }
  for (const s of consumed) segs[s.e].push([s.to, s.from]);
  const faces = [];
  for (const e of edges) {
    const next = new Map();
    for (const [a, b] of segs[e.id]) {
      if (next.has(a)) return { reason: `the face of edge ${e.index + 1} touches itself` };
      next.set(a, b);
    }
    const loop = [e.n0];
    for (let v = next.get(e.n0); v !== e.n0; v = next.get(v)) {
      if (v === undefined || loop.length > segs[e.id].length) return { reason: `the face of edge ${e.index + 1} is not closed` };
      loop.push(v);
    }
    if (loop.length !== segs[e.id].length) return { reason: `the face of edge ${e.index + 1} has a stray piece` };
    faces.push({ edge: e.id, nodes: loop });
  }
  return { faces };
}

export function verify(sk) {
  const { edges, nodes, rings } = sk;
  const asm = assembleFaces(sk);
  if (asm.reason) return { ok: false, reason: asm.reason };
  const faces = sk.faces = asm.faces;
  const tol = Math.max(1e-8, 10 * sk.eps); // corners merged within eps sit off their planes by at most a few eps
  // 1. planar: every corner of a face lies on its edge's roof plane (height = distance to the edge's line)
  for (const f of faces) {
    const e = edges[f.edge];
    for (const k of f.nodes) {
      const n = nodes[k];
      if (Math.abs(e.nx * n.x + e.ny * n.y - e.d - n.t) > tol) return { ok: false, reason: `face ${f.edge + 1} is not flat` };
    }
  }
  // 2. seams: every roof edge that is not an eave is shared by exactly one other face, in the opposite direction
  const dir = new Map();
  for (const f of faces) f.nodes.forEach((a, i) => {
    const b = f.nodes[(i + 1) % f.nodes.length], key = a + ',' + b;
    if (dir.has(key)) return dir.set(key, -3);
    dir.set(key, f.edge);
  });
  for (const f of faces) {
    f.neighbors = f.nodes.map((a, i) => {
      if (i === 0) return -1;
      const b = f.nodes[(i + 1) % f.nodes.length], o = dir.get(b + ',' + a);
      return o === undefined ? -2 : o;
    });
    if (f.neighbors.some(x => x === -2 || x === -3 || x === f.edge) || dir.get(f.nodes[0] + ',' + f.nodes[1]) === -3) return { ok: false, reason: `a seam of face ${f.edge + 1} has no single partner` };
  }
  // 3. simple pieces with area, and 4. watertight: the pieces cover the footprint exactly once
  let sum = 0;
  for (const f of faces) {
    const P = f.nodes.map(k => [nodes[k].x, nodes[k].y]), A = area2(P) / 2;
    if (!(A > 0)) return { ok: false, reason: `face ${f.edge + 1} is flipped or has no area` };
    for (let i = 0; i < P.length; i++) for (let j = i + 2; j < P.length; j++) {
      if (i === 0 && j === P.length - 1) continue;
      if (segsTouch(P[i], P[(i + 1) % P.length], P[j], P[(j + 1) % P.length])) return { ok: false, reason: `face ${f.edge + 1} crosses itself` };
    }
    sum += A;
  }
  const foot = rings.reduce((s, P) => s + area2(P) / 2, 0);
  if (Math.abs(sum - foot) > 1e-9 * Math.max(1, foot)) return { ok: false, reason: 'the roof pieces do not cover the footprint exactly' };
  // 5. no corner is higher than its distance to the outline (a roof point can't be further in than the outline allows)
  const segs = rings.flatMap(P => P.map((p, i) => [p, P[(i + 1) % P.length]]));
  for (const n of nodes) {
    let d = Infinity;
    for (const [a, b] of segs) d = Math.min(d, distSeg(n.x, n.y, a, b));
    if (n.t > d + tol) return { ok: false, reason: 'a roof corner is higher than the walls allow' };
  }
  return { ok: true };
}
function distSeg(x, y, a, b) {
  const sx = b[0] - a[0], sy = b[1] - a[1], L2 = sx * sx + sy * sy;
  let u = ((x - a[0]) * sx + (y - a[1]) * sy) / L2; u = Math.max(0, Math.min(1, u));
  return Math.hypot(x - a[0] - u * sx, y - a[1] - u * sy);
}

// Back to the caller's units, with straight-through corners removed where both sides have the same neighbour.
function finish(sk) {
  const { scale, minx, miny } = sk;
  const res = { ok: sk.ok, stats: sk.stats };
  if (!sk.ok) { res.reason = sk.reason; return res; }
  res.nodes = sk.nodes.map(n => ({ x: n.x * scale + minx, y: n.y * scale + miny, t: n.t * scale }));
  res.edges = sk.edges.map(e => ({ ring: e.ring, index: e.index, a: [e.a[0] * scale + minx, e.a[1] * scale + miny], b: [e.b[0] * scale + minx, e.b[1] * scale + miny] }));
  res.rings = sk.rings.map(P => P.map(p => [p[0] * scale + minx, p[1] * scale + miny]));
  res.faces = sk.faces.map(f => {
    let ns = f.nodes.slice(), nb = f.neighbors.slice();
    for (let changed = true; changed;) {
      changed = false;
      for (let i = 1; i < ns.length; i++) { // corner i sits between side i-1 and side i
        const a = sk.nodes[ns[i - 1]], b = sk.nodes[ns[i]], c = sk.nodes[ns[(i + 1) % ns.length]];
        if (nb[i - 1] !== nb[i] || nb[i] < 0) continue;
        const ux = b.x - a.x, uy = b.y - a.y, wx = c.x - b.x, wy = c.y - b.y;
        if (Math.abs(ux * wy - uy * wx) <= 1e-9 * Math.hypot(ux, uy) * Math.hypot(wx, wy) && ux * wx + uy * wy > 0) {
          ns.splice(i, 1); nb.splice(i, 1); changed = true; break;
        }
      }
    }
    return { edge: f.edge, nodes: ns, neighbors: nb };
  });
  res.height = Math.max(...res.nodes.map(n => n.t));
  return res;
}

// The hip roof: every face rises at `slope` (rise over run; 1 = 45 degrees) from its edge. Points are [x, y, z].
export function hipRoof(outer, options = {}) {
  const slope = options.slope ?? 1;
  if (!(typeof slope === 'number' && slope > 0 && slope < Infinity)) return { ok: false, reason: 'slope must be a positive number', stats: {} };
  const sk = straightSkeleton(outer, options);
  if (!sk.ok) return sk;
  return { ...sk, slope, faces: sk.faces.map(f => ({ ...f, points: f.nodes.map(k => { const n = sk.nodes[k]; return [n.x, n.y, n.t * slope]; }) })) };
}

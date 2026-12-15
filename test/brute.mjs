// Independent oracle: a brute-force wavefront. Time moves in many small fixed steps; inside a step, events are found
// by looking (an edge that turned inside out, a reflex corner that crossed an edge) rather than solved for, the
// earliest is pinned down by bisection, and they are handled one at a time. It shares no code with the library. It needs a slightly jittered copy of the shape, because
// exact ties (the library's hard part) are not what it is for. heightAt(x, y) is the time the wavefront passed (x, y).

function solve2(a, b, c, d, e, f) { const det = a * d - b * c; return [(e * d - b * f) / det, (a * f - e * c) / det]; }

export function bruteHeights(rings, samples, steps = 400) {
  // rings: outer counter-clockwise, holes clockwise (interior on the left of every edge)
  const E = [], V = [];
  let horizon = 0;
  for (const [x, y] of samples) horizon = Math.max(horizon, distToRings(x, y, rings)); // the roof is never higher
  horizon *= 1.02;
  for (const P of rings) {
    const base = E.length, n = P.length;
    for (let i = 0; i < n; i++) {
      const a = P[i], b = P[(i + 1) % n], L = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const dx = (b[0] - a[0]) / L, dy = (b[1] - a[1]) / L;
      E.push({ dx, dy, nx: -dy, ny: dx, d: -dy * a[0] + dx * a[1] });
    }
    const vs = P.map((_, i) => mk(base + (i + n - 1) % n, base + i));
    vs.forEach((v, i) => { v.next = vs[(i + 1) % n]; v.prev = vs[(i + n - 1) % n]; V.push(v); });
  }
  function mk(i, o) { return { ein: i, eout: o, reflex: E[i].dx * E[o].dy - E[i].dy * E[o].dx < 0, next: null, prev: null, live: true }; }
  const pos = (v, t) => { const A = E[v.ein], B = E[v.eout]; return solve2(A.nx, A.ny, B.nx, B.ny, A.d + t, B.d + t); };
  let live = new Set(V);
  const H = new Float64Array(samples.length).fill(NaN);
  let tc = 0; // the wavefront is valid (no event pending) at time tc
  // Look for something that went wrong between tc and t: an edge turned inside out, or a reflex corner crossed an edge.
  function detect(t) {
    let worst = null;
    for (const a of live) {
      const b = a.next, pa = pos(a, t), pb = pos(b, t), e = E[a.eout];
      const len = (pb[0] - pa[0]) * e.dx + (pb[1] - pa[1]) * e.dy;
      if (len < 0 && (!worst || len < worst.len)) worst = { kind: 'edge', len, a, b };
    }
    if (worst) return worst;
    let hit = null;
    for (const v of live) {
      if (!v.reflex) continue;
      const pv = pos(v, t), pp = pos(v, tc);
      for (const a of live) {
        const b = a.next;
        if (a === v || b === v || a === v.next || b === v.prev) continue;
        if (a.eout === v.ein || a.eout === v.eout) continue; // a corner moves along its own edges' lines
        const e = E[a.eout], f = e.nx * pv[0] + e.ny * pv[1] - e.d - t;
        if (f >= 0) continue;
        const fp = e.nx * pp[0] + e.ny * pp[1] - e.d - tc;
        if (fp < -1e-12) continue;
        // was the corner inside the edge's extent at the moment it crossed the line? (f is linear in time between
        // events, so that moment is found by interpolation; testing at t instead misses splits near a shrinking end)
        const tx = tc + (t - tc) * fp / (fp - f), qv = pos(v, tx), pa = pos(a, tx), pb = pos(b, tx);
        const s = (qv[0] - pa[0]) * e.dx + (qv[1] - pa[1]) * e.dy, L = (pb[0] - pa[0]) * e.dx + (pb[1] - pa[1]) * e.dy;
        if (s < 0 || s > L) continue;
        if (!hit || f > hit.f) hit = { kind: 'split', f, v, a, b };
      }
    }
    return hit;
  }
  function apply(ev) {
    if (ev.kind === 'edge') {
      const { a, b } = ev;
      if (b.next === a.prev) { live.delete(a); live.delete(b); live.delete(b.next); return; } // a triangle ends
      const c = mk(a.ein, b.eout); c.prev = a.prev; c.next = b.next; a.prev.next = c; b.next.prev = c;
      live.delete(a); live.delete(b); live.add(c); return;
    }
    const { v, a, b } = ev, q = v.next, p = v.prev;
    const v1 = mk(a.eout, v.eout), v2 = mk(v.ein, a.eout);
    a.next = v1; v1.prev = a; v1.next = q; q.prev = v1;
    p.next = v2; v2.prev = p; v2.next = b; b.prev = v2;
    live.delete(v); live.add(v1); live.add(v2);
  }
  const tiny = horizon * 1e-11;
  for (let k = 1; k <= steps; k++) {
    const t = horizon * k / steps;
    for (let guard = 0; guard < 100000; guard++) {
      for (const v of live) if (v.next.next === v || v.next === v) { live.delete(v); live.delete(v.next); } // loops of < 3 corners end
      if (!detect(t)) { tc = t; break; }
      let lo = tc, hi = t; // bisect for the earliest event, then handle just that one
      while (hi - lo > tiny) { const mid = (lo + hi) / 2; if (detect(mid)) hi = mid; else lo = mid; }
      const ev = detect(hi);
      tc = hi;
      if (ev) apply(ev);
    }
    // which samples are now outside every wavefront loop (even-odd over all loops)
    const segs = [];
    for (const v of live) segs.push([pos(v, t), pos(v.next, t)]);
    for (let i = 0; i < samples.length; i++) {
      if (!Number.isNaN(H[i])) continue;
      const [x, y] = samples[i];
      let inside = false;
      for (const [a, b] of segs) if ((a[1] > y) !== (b[1] > y) && x < (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]) + a[0]) inside = !inside;
      if (!inside) H[i] = t - horizon / steps / 2;
    }
    if (!live.size) break;
  }
  return { H, step: horizon / steps, horizon };
}

export function distToRings(x, y, rings) {
  let d = Infinity;
  for (const P of rings) for (let i = 0; i < P.length; i++) {
    const a = P[i], b = P[(i + 1) % P.length], sx = b[0] - a[0], sy = b[1] - a[1];
    let u = ((x - a[0]) * sx + (y - a[1]) * sy) / (sx * sx + sy * sy); u = Math.max(0, Math.min(1, u));
    d = Math.min(d, Math.hypot(x - a[0] - u * sx, y - a[1] - u * sy));
  }
  return d;
}

export function inRings(x, y, rings) {
  let inside = false;
  for (const P of rings) for (let i = 0, j = P.length - 1; i < P.length; j = i++) {
    const a = P[i], b = P[j];
    if ((a[1] > y) !== (b[1] > y) && x < (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]) + a[0]) inside = !inside;
  }
  return inside;
}

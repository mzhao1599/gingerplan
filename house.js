// From a footprint to a gingerbread house: wall and roof pieces (true size, cm), matching seam letters, 3D geometry.
import { hipRoof } from './lib/straight-skeleton.mjs';

const ringArea = P => P.reduce((s, p, i) => { const q = P[(i + 1) % P.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0) / 2;
export const seamName = k => { let s = ''; k++; while (k > 0) { k--; s = String.fromCharCode(65 + (k % 26)) + s; k = Math.floor(k / 26); } return s; };

// shape: { outer, holes } in any units; opts: { sizeCm (the footprint's longer side), wallCm, pitchDeg }
export function buildHouse(shape, { sizeCm, wallCm, pitchDeg }) {
  const all = [shape.outer, ...(shape.holes || [])].flat();
  const minx = Math.min(...all.map(p => p[0])), maxx = Math.max(...all.map(p => p[0])), miny = Math.min(...all.map(p => p[1]));
  const maxy = Math.max(...all.map(p => p[1]));
  if (!(maxx > minx && maxy > miny)) return { ok: false, reason: 'the shape has no width' };
  const k = sizeCm / Math.max(maxx - minx, maxy - miny), fit = P => P.map(([x, y]) => [(x - minx) * k, (y - miny) * k]);
  const slope = Math.tan(pitchDeg * Math.PI / 180);
  const roof = hipRoof(fit(shape.outer), { holes: (shape.holes || []).map(fit), slope });
  if (!roof.ok) return { ok: false, reason: roof.reason };

  const N = roof.nodes, E = roof.edges;
  const walls = E.map((e, i) => ({ name: 'W' + (i + 1), len: Math.hypot(e.b[0] - e.a[0], e.b[1] - e.a[1]), h: wallCm, ring: e.ring, a: e.a, b: e.b }));
  // wall corners: the next and previous wall in the same ring
  E.forEach((e, i) => {
    const ring = E.filter(f => f.ring === e.ring), j = ring.indexOf(e);
    walls[i].next = walls[E.indexOf(ring[(j + 1) % ring.length])].name;
    walls[i].prev = walls[E.indexOf(ring[(j + ring.length - 1) % ring.length])].name;
  });
  // seams between roof pieces: one letter per shared side (a pair of nodes)
  const seams = [], seamOf = new Map();
  const roofs = roof.faces.map((f, i) => {
    const e = E[f.edge], L = walls[f.edge].len;
    const dx = (e.b[0] - e.a[0]) / L, dy = (e.b[1] - e.a[1]) / L, up = Math.sqrt(1 + slope * slope);
    const flat = f.nodes.map(n => { const px = N[n].x - e.a[0], py = N[n].y - e.a[1]; return [dx * px + dy * py, (-dy * px + dx * py) * up]; });
    const sides = f.nodes.map((n, j) => {
      const m = f.nodes[(j + 1) % f.nodes.length], len = Math.hypot(flat[(j + 1) % flat.length][0] - flat[j][0], flat[(j + 1) % flat.length][1] - flat[j][1]);
      if (j === 0) return { kind: 'eave', label: walls[f.edge].name, len };
      const key = Math.min(n, m) + '-' + Math.max(n, m);
      if (!seamOf.has(key)) { seamOf.set(key, seams.length); seams.push({ label: seamName(seams.length), pieces: [], len, a: n, b: m }); }
      const s = seams[seamOf.get(key)]; s.pieces.push('R' + (f.edge + 1));
      return { kind: 'seam', label: s.label, len, to: 'R' + (f.neighbors[j] + 1) };
    });
    return { name: 'R' + (f.edge + 1), wall: walls[f.edge].name, flat, sides, area: Math.abs(ringArea(flat)) };
  });
  for (const s of seams) if (s.pieces.length !== 2) return { ok: false, reason: 'a roof seam does not join exactly two pieces' };

  // 3D (cm, z up): walls, roof faces on top of the walls, and the icing lines along every joint
  const top = wallCm, P3 = n => [N[n].x, N[n].y, top + N[n].t * slope];
  const icing = [];
  for (const s of seams) icing.push([P3(s.a), P3(s.b)]);
  for (const w of walls) icing.push([[...w.a, top], [...w.b, top]], [[...w.a, 0], [...w.a, top]]);
  return {
    ok: true, walls, roofs, seams, pitchDeg, wallCm, scale: k, widthCm: (maxx - minx) * k,
    depthCm: Math.max(...N.map(n => n.y)), peakCm: top + roof.height * slope,
    footprint: roof.rings, roof3d: roof.faces.map(f => f.nodes.map(P3)), icing,
  };
}

// ---------------------------------------------------------------- laying pieces out on paper or dough
// Each piece: { name, poly: [[x,y]] in cm }. Turns each piece to its smallest bounding box, then fills rows.
export function orient(poly) {
  let best = null;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (L < 1e-9) continue;
    const c = (b[0] - a[0]) / L, s = (b[1] - a[1]) / L;
    const r = poly.map(([x, y]) => [x * c + y * s, -x * s + y * c]);
    const xs = r.map(p => p[0]), ys = r.map(p => p[1]);
    let w = Math.max(...xs) - Math.min(...xs), h = Math.max(...ys) - Math.min(...ys), pts = r.map(([x, y]) => [x - Math.min(...xs), y - Math.min(...ys)]);
    if (h > w) { pts = pts.map(([x, y]) => [y, w - x]); [w, h] = [h, w]; } // lying flat: wide rather than tall
    if (!best || w * h < best.w * best.h - 1e-9) best = { pts, w, h };
  }
  return best;
}

// Shelf packing into W x H areas (cm). Returns { sheets: [[{piece, x, y, pts, w, h}]], tooBig: [piece] }.
export function pack(pieces, W, H, gap = 0.6) {
  const items = pieces.map(p => ({ piece: p, ...orient(p.poly) }))
    .map(it => (it.w > W && it.h <= W && it.w <= H) ? { ...it, pts: it.pts.map(([x, y]) => [it.h - y, x]), w: it.h, h: it.w } : it);
  const tooBig = items.filter(it => it.w > W + 1e-9 || it.h > H + 1e-9).map(it => it.piece);
  const fits = items.filter(it => !(it.w > W + 1e-9 || it.h > H + 1e-9)).sort((a, b) => b.h - a.h || b.w - a.w);
  const sheets = [];
  for (const it of fits) {
    let placed = false;
    for (const sh of sheets) { // first sheet with room on its last shelf or below it
      const shelf = sh.shelves[sh.shelves.length - 1];
      if (shelf.x + it.w <= W + 1e-9 && it.h <= shelf.h + 1e-9) { sh.items.push({ ...it, x: shelf.x, y: shelf.y }); shelf.x += it.w + gap; placed = true; break; }
      const y = shelf.y + shelf.h + gap;
      if (y + it.h <= H + 1e-9) { sh.shelves.push({ x: it.w + gap, y, h: it.h }); sh.items.push({ ...it, x: 0, y }); placed = true; break; }
    }
    if (!placed) sheets.push({ shelves: [{ x: it.w + gap, y: 0, h: it.h }], items: [{ ...it, x: 0, y: 0 }] });
  }
  return { sheets: sheets.map(s => s.items), tooBig };
}

// the dough count: pieces that fit go on W x H sheets; a piece bigger than a sheet is named, never counted as one
export function doughText(pieces, W = 30, H = 40) {
  const { sheets, tooBig } = pack(pieces, W, H, 1), n = sheets.length;
  return `about ${n} dough sheet${n === 1 ? '' : 's'} (${W} × ${H} cm)` + (tooBig.length ? `, plus ${tooBig.map(p => p.name).join(' ')} rolled out separately (bigger than a sheet)` : '');
}

export function piecesOf(house) {
  return [
    ...house.walls.map(w => ({ name: w.name, kind: 'wall', poly: [[0, 0], [w.len, 0], [w.len, w.h], [0, w.h]], w })),
    ...house.roofs.map(r => ({ name: r.name, kind: 'roof', poly: r.flat, r })),
  ];
}

// True-size printable templates: every piece labelled, matching seam letters, a 10 cm check bar on every page.
// Everything is drawn in an SVG whose user unit is 1 mm (width="..mm" + viewBox in mm), so print at 100% = true size.
import { pack, piecesOf } from './house.js';

export const PAPER = { A4: { w: 210, h: 297, css: 'A4' }, Letter: { w: 215.9, h: 279.4, css: 'letter' } };
const M = 10, HEAD = 11, FOOT = 17; // margins and bands, mm
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const f = v => +v.toFixed(2);

function checkBar(W, H) {
  const y = H - 12, ticks = Array.from({ length: 11 }, (_, i) => `<line x1="${i * 10}" y1="${y}" x2="${i * 10}" y2="${y + (i % 5 ? 2.5 : 4)}" stroke="#000" stroke-width="0.25"/>`).join('');
  return `<g class="checkbar"><rect id="checkbar" x="0" y="${y - 4}" width="100" height="4" fill="#000"/>${ticks}
<text x="103" y="${y - 0.6}" font-size="3.1">← this bar must measure exactly 10 cm.</text>
<text x="103" y="${y + 3.6}" font-size="2.7" fill="#444">If not, print again at 100% / "Actual size" (not "Fit to page").</text></g>`;
}

function header(W, text, page, pages) {
  return `<text x="0" y="5" font-size="4.2" font-weight="700">Gingerplan</text><text x="27" y="5" font-size="3.2">${esc(text)}</text>
<text x="${W}" y="5" font-size="3.2" text-anchor="end">page ${page} of ${pages} · print at 100%</text>
<line x1="0" y1="7.5" x2="${W}" y2="7.5" stroke="#999" stroke-width="0.2"/>`;
}

const sideLabels = p => p.kind === 'wall'
  ? [`base`, `${p.w.next} →`, `${p.name.replace('W', 'R')} sits here`, `← ${p.w.prev}`]
  : p.r.sides.map(s => s.kind === 'eave' ? `on top of ${s.label}` : s.label);

// pts in cm, piece frame (y up). ox, oy: top-left of the piece's box on the page (mm). Returns SVG.
function drawPiece(p, pts, w, h, ox, oy) {
  const P = pts.map(([x, y]) => [ox + x * 10, oy + (h - y) * 10]);
  const d = 'M' + P.map(q => q.map(f).join(' ')).join('L') + 'Z';
  const labels = sideLabels(p), small = Math.min(w, h) * 10;
  const fs = Math.max(2.2, Math.min(3.6, small / 9));
  let out = `<path d="${d}" fill="${p.kind === 'wall' ? '#fbf3e8' : '#f6e7d6'}" stroke="#000" stroke-width="0.35"/>`;
  pts.forEach((a, i) => {
    const b = pts[(i + 1) % pts.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]) * 10;
    if (L < 4) return;
    const ux = (b[0] - a[0]) * 10 / L, uy = (b[1] - a[1]) * 10 / L; // along the side, y up
    const nx = -uy, ny = ux, inset = fs * 0.95;                       // into the piece (pieces run counter-clockwise)
    const mx = (a[0] + b[0]) * 5 + nx * inset, my = (a[1] + b[1]) * 5 + ny * inset;
    let ang = Math.atan2(-uy, ux) * 180 / Math.PI; if (ang > 90) ang -= 180; if (ang < -90) ang += 180;
    const text = labels[i], seam = p.kind === 'roof' && p.r.sides[i].kind === 'seam';
    const t = seam ? `${text}` : text, size = seam ? fs * 1.25 : fs * 0.85;
    if (t.length * size * 0.55 > L) return;
    out += `<text x="${f(ox + mx)}" y="${f(oy + h * 10 - my)}" font-size="${f(size)}" text-anchor="middle" dominant-baseline="middle" transform="rotate(${f(ang)} ${f(ox + mx)} ${f(oy + h * 10 - my)})"${seam ? ' font-weight="700" fill="#b0122b"' : ' fill="#333"'}>${esc(t)}</text>`;
  });
  // the piece name at the centre of mass
  let A = 0, cx = 0, cy = 0;
  P.forEach((a, i) => { const b = P[(i + 1) % P.length], c = a[0] * b[1] - b[0] * a[1]; A += c; cx += (a[0] + b[0]) * c; cy += (a[1] + b[1]) * c; });
  cx /= 3 * A; cy /= 3 * A;
  const big = Math.max(3, Math.min(9, small / 4));
  out += `<text x="${f(cx)}" y="${f(cy)}" font-size="${f(big)}" font-weight="800" text-anchor="middle" dominant-baseline="middle">${p.name}</text>`;
  const dims = p.kind === 'wall' ? `${(p.w.len).toFixed(1)} × ${p.w.h.toFixed(1)} cm` : 'roof';
  if (small > 18) out += `<text x="${f(cx)}" y="${f(cy + big * 0.85)}" font-size="${f(big * 0.36)}" text-anchor="middle" fill="#555">${dims}</text>`;
  return out;
}

// Plan of the house (not to scale): walls numbered, roof seams lettered as they are on the pieces.
function plan(house, x0, y0, W, H) {
  const all = house.footprint.flat(), minx = Math.min(...all.map(p => p[0])), maxx = Math.max(...all.map(p => p[0]));
  const miny = Math.min(...all.map(p => p[1])), maxy = Math.max(...all.map(p => p[1]));
  const k = Math.min((W - 16) / (maxx - minx), (H - 16) / (maxy - miny)), X = x => x0 + 8 + (x - minx) * k, Y = y => y0 + 8 + (maxy - y) * k;
  let out = house.footprint.map(P => `<path d="M${P.map(p => f(X(p[0])) + ' ' + f(Y(p[1]))).join('L')}Z" fill="#f6e7d6" stroke="#000" stroke-width="0.4"/>`).join('');
  house.roof3d.forEach((pts, i) => {
    const r = house.roofs[i];
    r.sides.forEach((s, j) => {
      if (s.kind !== 'seam') return;
      const a = pts[j], b = pts[(j + 1) % pts.length];
      out += `<line x1="${f(X(a[0]))}" y1="${f(Y(a[1]))}" x2="${f(X(b[0]))}" y2="${f(Y(b[1]))}" stroke="#b0122b" stroke-width="0.3"/>`;
      if (r.name === house.seams.find(q => q.label === s.label).pieces[0] && Math.hypot(a[0] - b[0], a[1] - b[1]) * k > 5)
        out += `<text x="${f(X((a[0] + b[0]) / 2))}" y="${f(Y((a[1] + b[1]) / 2))}" font-size="2.6" fill="#b0122b" font-weight="700" text-anchor="middle" dominant-baseline="middle" paint-order="stroke" stroke="#fff" stroke-width="0.8">${s.label}</text>`;
    });
  });
  for (const w of house.walls) {
    const dx = (w.b[0] - w.a[0]) / w.len, dy = (w.b[1] - w.a[1]) / w.len, mx = (w.a[0] + w.b[0]) / 2 + dy * 3.2 / k, my = (w.a[1] + w.b[1]) / 2 - dx * 3.2 / k;
    out += `<text x="${f(X(mx))}" y="${f(Y(my))}" font-size="2.8" font-weight="700" text-anchor="middle" dominant-baseline="middle">${w.name}</text>`;
  }
  return out;
}

export function buildPrint(house, paperName, title) {
  const paper = PAPER[paperName], W = paper.w - 2 * M, H = paper.h - 2 * M, AH = H - HEAD - FOOT;
  const pieces = piecesOf(house), { sheets, tooBig } = pack(pieces, W / 10, AH / 10, 0.5);
  const dough = pack(pieces, 30, 40, 1);
  const tiles = [];
  for (const p of tooBig) { // a piece bigger than the paper: split across pages, to be taped together
    const o = (() => { const xs = p.poly.map(q => q[0]), ys = p.poly.map(q => q[1]); return { pts: p.poly.map(([x, y]) => [x - Math.min(...xs), y - Math.min(...ys)]), w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) }; })();
    const nx = Math.ceil(o.w * 10 / W), ny = Math.ceil(o.h * 10 / AH);
    for (let r = 0; r < ny; r++) for (let c = 0; c < nx; c++) tiles.push({ p, o, r, c, nx, ny });
  }
  const pages = 1 + sheets.length + tiles.length, out = [];
  const svg = (inner, n, text) => `<section class="page"><svg xmlns="http://www.w3.org/2000/svg" width="${W}mm" height="${H}mm" viewBox="0 0 ${W} ${H}" font-family="Helvetica, Arial, sans-serif">${header(W, text, n, pages)}${inner}${checkBar(W, H)}</svg></section>`;
  // page 1: what you are making, how to put it together, the plan
  const lines = [
    `${esc(title)} · ${house.widthCm.toFixed(1)} × ${house.depthCm.toFixed(1)} cm footprint · walls ${house.wallCm.toFixed(1)} cm · roof ${house.pitchDeg}° · peak ${house.peakCm.toFixed(1)} cm`,
    `${house.walls.length} walls (W) + ${house.roofs.length} roof pieces (R) = ${pieces.length} pieces · ${house.seams.length} roof seams (red letters) · about ${dough.sheets.length + dough.tooBig.length} dough sheet${dough.sheets.length + dough.tooBig.length === 1 ? '' : 's'} of 30 × 40 cm`,
    '1. Cut every piece out of paper on its outline. Lay it on rolled dough (5 mm), cut round it, bake, let cool flat.',
    '2. Stand the walls on the plan below: wall labels show their neighbours (W2 → means the next wall is W2).',
    '3. Each roof piece R sits on top of the wall with the same number. Join roof pieces where the red letters match (A to A).',
    '4. Pipe icing along every joint; hold each piece until it sets. Roof pieces are hip roofs: every side slopes, no gables.',
  ];
  const cover = lines.map((t, i) => `<text x="0" y="${16 + i * 6.2}" font-size="${i < 2 ? 3.4 : 3.1}"${i === 0 ? ' font-weight="700"' : ''}>${t}</text>`).join('') +
    plan(house, 0, 16 + lines.length * 6.2, W, AH - lines.length * 6.2 - 2);
  out.push(svg(cover, 1, 'plan and steps'));
  sheets.forEach((items, s) => {
    const inner = items.map(it => drawPiece(it.piece, it.pts, it.w, it.h, it.x * 10, HEAD + it.y * 10)).join('');
    out.push(svg(inner, 2 + s, `pieces: ${items.map(it => it.piece.name).join(' ')}`));
  });
  tiles.forEach((t, i) => {
    const { p, o, r, c, nx, ny } = t, x0 = c * W, y0 = r * AH;
    const inner = `<defs><clipPath id="clip${i}"><rect x="0" y="${HEAD}" width="${W}" height="${AH}"/></clipPath></defs>
<g clip-path="url(#clip${i})">${drawPiece(p, o.pts, o.w, o.h, -x0, HEAD - y0)}</g>
<rect x="0" y="${HEAD}" width="${W}" height="${AH}" fill="none" stroke="#777" stroke-width="0.3" stroke-dasharray="2 1.5"/>
<text x="${W / 2}" y="${HEAD + AH + 3.5}" font-size="3" text-anchor="middle">${p.name} is bigger than the paper: part ${r * nx + c + 1} of ${nx * ny} (row ${r + 1}, column ${c + 1}). Trim to the dashed line and tape the parts edge to edge.</text>`;
    out.push(svg(inner, 2 + sheets.length + i, `${p.name}, part ${r * nx + c + 1} of ${nx * ny}`));
  });
  return { html: out.join(''), pages, css: paper.css, dough: dough.sheets.length + dough.tooBig.length, tiled: tooBig.map(p => p.name) };
}

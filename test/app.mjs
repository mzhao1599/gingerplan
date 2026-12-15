// App-level checks (node test/app.mjs): every preset and letter builds a house whose pieces fit together, the print
// pages all carry a 100 mm check bar, and share links round-trip. Exits 1 on any failure.
import { buildHouse, pack, piecesOf } from '../house.js';
import { buildPrint } from '../print.js';
import { PRESETS, shapeFor } from '../shapes.js';
import { LETTERS } from '../font.js';
import { encode, decode } from '../share.js';

let failed = 0, n = 0;
const fail = m => { failed++; console.log('FAIL', m); };
const specs = [...Object.keys(PRESETS).map(preset => ({ preset })), ...[...LETTERS].map(letter => ({ letter }))];
for (const spec of specs) for (const [w, h, a] of [[24, 8, 45], [12, 5, 30], [40, 15, 60]]) {
  const hs = buildHouse(shapeFor(spec), { widthCm: w, wallCm: h, pitchDeg: a }), tag = JSON.stringify(spec) + ` ${w}/${h}/${a}`;
  if (!hs.ok) { fail(`${tag}: ${hs.reason}`); continue; }
  n++;
  // each seam letter is on exactly two roof pieces, and the two edges have the same length
  const sides = new Map();
  for (const r of hs.roofs) for (const s of r.sides) if (s.kind === 'seam') (sides.get(s.label) || sides.set(s.label, []).get(s.label)).push(s.len);
  for (const [lab, L] of sides) if (L.length !== 2 || Math.abs(L[0] - L[1]) > 1e-6) fail(`${tag}: seam ${lab} ${L}`);
  // each roof piece's eave is as long as its wall; the footprint width is what was asked for
  hs.roofs.forEach((r, i) => { if (Math.abs(r.sides[0].len - hs.walls[i].len) > 1e-6) fail(`${tag}: eave ${r.name}`); });
  if (Math.abs(Math.max(...hs.footprint[0].map(p => p[0])) - w) > 1e-9) fail(`${tag}: width`);
  // the roof's plan area equals the footprint's: unfolded area x cos(pitch)
  const plan = hs.roofs.reduce((s, r) => s + r.area, 0) * Math.cos(a * Math.PI / 180);
  const foot = hs.footprint.reduce((s, P) => s + P.reduce((t, p, i) => { const q = P[(i + 1) % P.length]; return t + p[0] * q[1] - q[0] * p[1]; }, 0) / 2, 0);
  if (Math.abs(plan - Math.abs(foot)) > 1e-6 * Math.abs(foot)) fail(`${tag}: roof area ${plan} vs ${foot}`);
  for (const paper of ['A4', 'Letter']) {
    const doc = buildPrint(hs, paper, 'test'), bars = doc.html.match(/<rect id="checkbar" x="0" y="[\d.]+" width="100" height="4"/g) || [];
    if (bars.length !== doc.pages) fail(`${tag} ${paper}: ${bars.length} check bars on ${doc.pages} pages`);
  }
  const { sheets, tooBig } = pack(piecesOf(hs), 19, 25);
  const placed = sheets.flat().length + tooBig.length;
  if (placed !== hs.walls.length + hs.roofs.length) fail(`${tag}: packed ${placed}`);
}
// share links
for (const st of [{ letter: 'Q', w: 20, h: 7, a: 40 }, { preset: 'Star', w: 31, h: 9.5, a: 55 }, { points: [[0, 0], [5, 0], [5, 2.5], [0, 4]], w: 14, h: 6, a: 33 }]) {
  const back = decode('#' + encode(st));
  for (const k of Object.keys(st)) if (JSON.stringify(back[k]) !== JSON.stringify(st[k])) fail(`share ${k}: ${JSON.stringify(st[k])} -> ${JSON.stringify(back[k])}`);
}
for (const junk of ['', '#', '#letter=%%%', '#pts=1,2;3', '#w=1e999&a=-5', '#pts=' + '1,1;'.repeat(5000)]) { try { decode(junk); } catch { fail('decode threw on ' + junk.slice(0, 20)); } }
if (decode('#w=1000').w !== 40) fail('width not clamped');
console.log(failed ? `${failed} FAILED` : `all app checks pass (${n} houses, ${specs.length} shapes x 3 sizes, A4 + Letter)`);
process.exit(failed ? 1 : 0);

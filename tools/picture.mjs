// Draws docs/skeletons.svg for the README: footprints with their straight skeletons (the roof seams).
//   node tools/picture.mjs
import { writeFileSync } from 'fs';
import { straightSkeleton } from '../lib/straight-skeleton.mjs';
import { letterRings } from '../font.js';
import { SHAPES } from '../test/shapes.mjs';
const hex = (R, a = 0) => Array.from({ length: 6 }, (_, i) => [R * Math.cos(a + i * Math.PI / 3), R * Math.sin(a + i * Math.PI / 3)]);
const by = n => SHAPES.find(s => s.name === n).P;
const items = [
  ['G', letterRings('G')], ['R', letterRings('R')], ['8', letterRings('8')],
  ['plus', { outer: by('plus') }], ['comb4', { outer: by('comb4') }], ['ortho26', { outer: by('HARD_ortho26') }],
  ['star8', { outer: by('star8') }], ['skew12', { outer: by('HARD_skew12') }], ['hexagon + hole', { outer: hex(1), holes: [hex(0.45, Math.PI / 6).reverse()] }],
];
const C = 230, cols = 3, out = [];
items.forEach(([name, s], i) => {
  const sk = straightSkeleton(s.outer, { holes: s.holes || [] });
  if (!sk.ok) throw new Error(name + ': ' + sk.reason);
  const pts = sk.nodes, xs = sk.rings[0].map(p => p[0]), ys = sk.rings[0].map(p => p[1]);
  const minx = Math.min(...xs), miny = Math.min(...ys), k = (C - 50) / Math.max(Math.max(...xs) - minx, Math.max(...ys) - miny);
  const ox = (i % cols) * C + 25, oy = Math.floor(i / cols) * C + 15, X = x => (ox + (x - minx) * k).toFixed(2), Y = y => (oy + C - 50 - (y - miny) * k).toFixed(2);
  const H = sk.height;
  for (const f of sk.faces) {
    const t = f.nodes.reduce((a, n) => a + pts[n].t, 0) / f.nodes.length / H, l = Math.round(92 - 30 * t);
    out.push(`<path d="M${f.nodes.map(n => X(pts[n].x) + ' ' + Y(pts[n].y)).join('L')}Z" fill="hsl(28 55% ${l}%)" stroke="#b0122b" stroke-width="1" stroke-linejoin="round"/>`);
  }
  out.push(...sk.rings.map(P => `<path d="M${P.map(p => X(p[0]) + ' ' + Y(p[1])).join('L')}Z" fill="none" stroke="#2b1d14" stroke-width="2"/>`));
  out.push(`<text x="${ox + (C - 50) / 2}" y="${oy + C - 22}" text-anchor="middle" font-size="14">${name}</text>`);
});
writeFileSync(new URL('../docs/skeletons.svg', import.meta.url), `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${cols * C} ${Math.ceil(items.length / cols) * C}" font-family="Helvetica, Arial, sans-serif"><rect width="100%" height="100%" fill="#fffdf9"/>${out.join('')}</svg>\n`);
console.log('wrote docs/skeletons.svg');

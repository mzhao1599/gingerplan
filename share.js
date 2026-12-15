// Share links: the whole design travels in the #fragment (it never reaches a server) and rebuilds the same house.
//   #letter=A&w=24&h=9&a=40      #preset=L&...      #pts=0,0;8,0;8,5;0,5&...
// w = size (cm, the footprint's longer side), h = wall height (cm), a = roof pitch (degrees). pts are pad points
// (0..12, at most MAX_CORNERS). Anything malformed or out of range is ignored (never throws).
import { PRESETS, MAX_CORNERS } from './shapes.js';
import { LETTERS } from './font.js';

export const LIMITS = { w: [10, 40], h: [4, 15], a: [25, 60] }; // the sliders' ranges
const NUM = /^\d{1,2}(\.\d{1,2})?$/; // a pad coordinate, 0..12
const clamp = (v, [lo, hi]) => Math.min(hi, Math.max(lo, v));

export function encode(state) {
  const p = new URLSearchParams();
  if (state.letter) p.set('letter', state.letter);
  else if (state.preset) p.set('preset', state.preset);
  else if (state.points) p.set('pts', state.points.map(q => q.map(v => +v.toFixed(2)).join(',')).join(';'));
  p.set('w', state.w); p.set('h', state.h); p.set('a', state.a);
  return p.toString().replace(/%2C/g, ',').replace(/%3B/g, ';');
}

export function decode(hash) {
  try {
    const p = new URLSearchParams(String(hash).replace(/^#/, '')), out = {};
    for (const k of ['w', 'h', 'a']) { const v = parseFloat(p.get(k)); if (Number.isFinite(v)) out[k] = clamp(v, LIMITS[k]); }
    const letter = (p.get('letter') || '').toUpperCase();
    if (letter.length === 1 && LETTERS.includes(letter)) out.letter = letter;
    else if (Object.hasOwn(PRESETS, p.get('preset') || '')) out.preset = p.get('preset');
    else if (p.get('pts')) {
      const pts = p.get('pts').split(';').map(s => s.split(','));
      if (pts.length >= 3 && pts.length <= MAX_CORNERS && pts.every(q => q.length === 2 && q.every(v => NUM.test(v) && +v <= 12))) out.points = pts.map(q => q.map(Number));
    }
    return out;
  } catch { return {}; }
}

// Preset footprints (grid units, y up) and the block-letter footprints.
import { letterRings } from './font.js';

const star = () => Array.from({ length: 10 }, (_, i) => {
  const r = i % 2 ? 2.4 : 6, a = Math.PI / 2 + i * Math.PI / 5;
  return [+(6 + r * Math.cos(a)).toFixed(3), +(6 + r * Math.sin(a)).toFixed(3)];
});

export const MAX_CORNERS = 60; // a drawn footprint (and a share link) has at most this many corners

export const PRESETS = {
  Cottage: [[0, 0], [8, 0], [8, 5], [0, 5]],
  L: [[0, 0], [10, 0], [10, 4], [4, 4], [4, 10], [0, 10]],
  T: [[3, 0], [7, 0], [7, 6], [10, 6], [10, 10], [0, 10], [0, 6], [3, 6]],
  U: [[0, 0], [10, 0], [10, 9], [7, 9], [7, 4], [3, 4], [3, 9], [0, 9]],
  Plus: [[4, 0], [8, 0], [8, 4], [12, 4], [12, 8], [8, 8], [8, 12], [4, 12], [4, 8], [0, 8], [0, 4], [4, 4]],
  Star: star(),
};

export function shapeFor(spec) {
  if (spec.letter) { const r = letterRings(spec.letter); return r && { ...r, label: spec.letter.toUpperCase() }; }
  if (spec.preset && Object.hasOwn(PRESETS, spec.preset)) return { outer: PRESETS[spec.preset], holes: [], label: spec.preset };
  if (spec.points && spec.points.length >= 3) return { outer: spec.points, holes: [], label: 'Your shape' };
  return null;
}

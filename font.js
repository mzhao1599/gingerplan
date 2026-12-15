// Block letters for footprints: every letter and digit on a 5 x 5 grid of square cells, drawn so that no two cells
// touch only at a corner (that would make an outline that touches itself). Enclosed counters (A, B, D, O, P, Q, R,
// 0, 4, 6, 8, 9) become holes: a courtyard in the house.

const GLYPHS = {
  A: ['#####', '#...#', '#####', '#...#', '#...#'], B: ['####.', '#..#.', '#####', '#...#', '#####'],
  C: ['#####', '#....', '#....', '#....', '#####'], D: ['####.', '#..##', '#...#', '#..##', '####.'],
  E: ['#####', '#....', '####.', '#....', '#####'], F: ['#####', '#....', '####.', '#....', '#....'],
  G: ['#####', '#....', '#.###', '#...#', '#####'], H: ['#...#', '#...#', '#####', '#...#', '#...#'],
  I: ['#####', '..#..', '..#..', '..#..', '#####'], J: ['..###', '...#.', '...#.', '#..#.', '####.'],
  K: ['#..##', '#..#.', '####.', '#..#.', '#..##'], L: ['#....', '#....', '#....', '#....', '#####'],
  M: ['#####', '#.#.#', '#.#.#', '#.#.#', '#.#.#'], N: ['#####', '#...#', '#...#', '#...#', '#...#'],
  O: ['#####', '#...#', '#...#', '#...#', '#####'], P: ['#####', '#...#', '#####', '#....', '#....'],
  Q: ['#####', '#...#', '#...#', '#####', '...##'], R: ['#####', '#...#', '#####', '#.##.', '#..##'],
  S: ['#####', '#....', '#####', '....#', '#####'], T: ['#####', '..#..', '..#..', '..#..', '..#..'],
  U: ['#...#', '#...#', '#...#', '#...#', '#####'], V: ['#...#', '#...#', '##.##', '.###.', '..#..'],
  W: ['#.#.#', '#.#.#', '#.#.#', '#.#.#', '#####'], X: ['##.##', '.###.', '..#..', '.###.', '##.##'],
  Y: ['#...#', '#...#', '#####', '..#..', '..#..'], Z: ['#####', '...##', '..##.', '.##..', '#####'],
  0: ['.###.', '##.##', '#...#', '##.##', '.###.'], 1: ['.##..', '..#..', '..#..', '..#..', '#####'],
  2: ['#####', '....#', '#####', '#....', '#####'], 3: ['#####', '....#', '.####', '....#', '#####'],
  4: ['#...#', '#...#', '#####', '....#', '....#'], 5: ['#####', '#....', '#####', '....#', '#####'],
  6: ['#####', '#....', '#####', '#...#', '#####'], 7: ['#####', '....#', '...##', '...#.', '...#.'],
  8: ['#####', '#...#', '#####', '#...#', '#####'], 9: ['#####', '#...#', '#####', '....#', '#####'],
};
export const LETTERS = Object.keys(GLYPHS).join('');

// Outlines of a filled cell set: { outer, holes } with corners in cell units, y up, straight runs merged.
export function cellsToRings(filled, W, H) {
  const at = (x, y) => x >= 0 && y >= 0 && x < W && y < H && filled(x, y);
  const next = new Map(), key = (x, y) => x + ',' + y;
  const add = (a, b) => { if (next.has(key(...a))) throw new Error('cells touch at a corner'); next.set(key(...a), b); };
  // grid row r (top = 0) becomes y = H - r; each boundary side runs with the filled cell on its left
  for (let r = 0; r < H; r++) for (let x = 0; x < W; x++) {
    if (!at(x, r)) continue;
    const y = H - r - 1;
    if (!at(x, r + 1)) add([x, y], [x + 1, y]);
    if (!at(x + 1, r)) add([x + 1, y], [x + 1, y + 1]);
    if (!at(x, r - 1)) add([x + 1, y + 1], [x, y + 1]);
    if (!at(x - 1, r)) add([x, y + 1], [x, y]);
  }
  const rings = [];
  while (next.size) {
    const [k0] = next.keys(), ring = [];
    for (let k = k0; next.has(k);) { const p = k.split(',').map(Number), q = next.get(k); next.delete(k); ring.push(p); k = key(...q); }
    rings.push(ring.filter((p, i) => { // drop corners on a straight run
      const a = ring[(i + ring.length - 1) % ring.length], c = ring[(i + 1) % ring.length];
      return (p[0] - a[0]) * (c[1] - p[1]) - (p[1] - a[1]) * (c[0] - p[0]) !== 0;
    }));
  }
  const area = P => P.reduce((s, p, i) => { const q = P[(i + 1) % P.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0);
  const outers = rings.filter(P => area(P) > 0), holes = rings.filter(P => area(P) < 0);
  if (outers.length !== 1) throw new Error('cells are not one piece');
  return { outer: outers[0], holes };
}

export function letterRings(ch) {
  const g = GLYPHS[String(ch).toUpperCase()];
  if (!g) return null;
  return cellsToRings((x, r) => g[r][x] === '#', 5, 5);
}

# Gingerplan

**Bake a gingerbread house in the shape of any letter, or any footprint you draw.**
Live: https://maxzhao.us/gingerplan/

Type a letter (or pick L, T, U, plus, star, or tap out your own footprint), set the width, wall height and roof
pitch, and get:

- a 3D house you can spin, with icing on every joint;
- **true-size printable templates** (A4 or US Letter): every wall `W1…` and roof piece `R1…` labelled, matching
  red seam letters on the roof pieces (`A` meets `A`), a 10 cm check bar on every page, a plan page with steps,
  and pieces too big for the paper split across pages;
- a count of the dough sheets you need, and a share link that rebuilds the same house.

The roof is a **hip roof**: every wall gets one roof piece rising from it at the same pitch. Finding where those
pieces meet is a classic geometry problem, the *straight skeleton*. It lives in its own library, below.

## The library: `lib/straight-skeleton.mjs`

A zero-dependency straight skeleton of a simple polygon **with holes**, and the hip roof over it.
One file, ~480 lines, MIT. Works in browsers, Node, Deno and Bun.

![Footprints with their straight skeletons: block letters, a plus, a comb, a random grid polygon, a star, a skewed polygon and a hexagon with a hole](docs/skeletons.svg)

```js
import { straightSkeleton, hipRoof } from './lib/straight-skeleton.mjs';

const outer = [[0, 0], [20, 0], [20, 8], [8, 8], [8, 20], [0, 20]];   // any orientation
const holes = [];                                                     // optional: inner rings

const sk = straightSkeleton(outer, { holes });
if (!sk.ok) console.log('refused:', sk.reason);   // never a wrong answer: a refusal says why

sk.nodes   // [{ x, y, t }]   t = time the wavefront reached this point (= height at slope 1)
sk.edges   // [{ ring, index, a, b }]   the input edges after cleanup (ring 0 = outline, 1.. = holes)
sk.faces   // [{ edge, nodes, neighbors }]   one face per edge, counter-clockwise, starting along its edge;
           //   neighbors[i] = the face across side i (-1 for the edge itself)
sk.height  // the highest t
sk.stats   // { events, batches, vertices, ms }

const roof = hipRoof(outer, { holes, slope: Math.tan(40 * Math.PI / 180) });
roof.faces[0].points   // [[x, y, z], ...]  a flat roof panel in 3D
```

### What makes it different

- **Exact ties, no perturbation.** Grid footprints, letters and regular polygons are full of simultaneous events:
  four corners meeting at one point, two parallel walls meeting along a whole ridge, collinear edges becoming
  neighbours. Many implementations nudge the input (and leave hair-thin sliver faces) or crash. This one batches
  every event at the same time and re-links the wavefront around each meeting point by which directions stay inside
  every piece that meets there. Wavefront corners are stored as rays (origin, start time, velocity), so parallel
  and collinear edges never divide by zero.
- **Never silently wrong.** Every result is self-checked before it is returned: each face is flat (every corner
  on its edge's plane), every seam is shared by exactly one other face in the opposite direction, every face is a
  simple polygon with area, the faces cover the footprint exactly once, and no corner is higher than its distance to
  the outline. If any check fails, `ok` is `false` and `reason` says which.
- **Holes** (courtyards) are handled by the same re-linking: a corner of the outline running into a hole's edge
  merges the two loops.

### Tested against an independent brute force

`test/brute.mjs` is a separate brute-force wavefront that shares no code with the library: time moves in small
steps, events are found by looking (an edge turned inside out, a corner crossed an edge), the earliest is pinned
down by bisection, and handled one at a time. `test/fuzz.mjs` compares roof heights at 200 random points per
polygon over five kinds of random polygons:

| kind | what | cases | agree | refused | library wrong |
|---|---|---|---|---|---|
| spiky | random star polygons, 8–30 corners, sharp spikes | 960 | 959 (+1, see below) | 0 | 0 |
| grid | random polyominoes on an integer grid (often with holes) | 960 | 960 | 0 | 0 |
| letter | block letters, scaled, turned by exact or odd angles | 960 | 960 | 0 | 0 |
| regular | regular 3–24-gons, half with a concentric hole | 960 | 960 | 0 | 0 |
| rooms | rectangles with up to 3 rectangular holes on a grid | 960 | 960 | 0 | 0 |

Two runs of 2400 polygons (seeds 1 and 2, about 55 s each with the oracle). "Agree" means every sample point is
within 1% of the peak height; the worst agreeing case was 0.35%, typically 0.2% (the oracle's step size and
jitter). 14 of the 4799 agreeing cases agreed only on an oracle re-run (below).

The oracle needs a tiny jitter (it cannot do exact ties; that is the library's job), and it occasionally mishandles
a near-tie that its jitter creates. A disagreement is therefore re-run with two other jitters, and the counts of
cases that needed a re-run are printed. One spiky polygon still disagreed after the re-runs; on it the oracle agrees
with the library in only 4 of 10 seeds at one jitter and 8 of 10 at another, and a third, independent event-driven
solver agreed with the library at all 959 disputed sample points. It is kept as a regression
(`test/regress-oracle-tie.json`) and `fuzz.mjs` still reports it as a disagreement rather than hiding it.

`test/check.mjs` also runs the twelve hard footprints from the kill test (rectangle, L, T, U, plus, H, M, 8-point
star, comb, a 24-corner random grid polygon, a skewed 12-gon, a 10:1 sliver) and all 36 block letters and digits,
plain and turned: flat to 1e-14, all seams paired, area exact.

### Speed

Measured on an Apple laptop under load (one run each, including the self-check):

| input | corners | time |
|---|---|---|
| typical house (letters, presets) | 4–28 | 0.1–1 ms |
| random fuzz polygons | up to 48 | median 0.2–0.6 ms (max 8–96 ms: the machine was under load) |
| regular 1000-gon (one event, 1000 corners meeting) | 1000 | ~70 ms |
| spiky star | 400 | ~220 ms |
| comb of 50 teeth | 200 | ~8 ms |

The event loop is simple (O(n²) work per event time), so it is meant for hundreds of corners, not millions.

### Limits

- Simple polygons with holes only: the outline may not touch itself; holes may not touch the outline or each other
  (refused with a reason).
- All edges move at the same speed (unweighted skeleton), so every roof face has the same pitch.
- Two opposite edges meeting tip-on at a single point with nothing between them (a 360° slit) is refused.

## Running it

```sh
python3 tools/serve.py 8823        # then open http://127.0.0.1:8823/
node test/check.mjs                # fixed checks + timings
node test/app.mjs                  # every letter and preset, three sizes, print pages, share links
node test/fuzz.mjs 2400 1          # 2400 random polygons against the brute force
```

No build step: static ES modules. three.js 0.170.0 comes from a pinned CDN URL for the 3D view only.
Hosting notes: `tools/HOSTING.md`.

## Honest notes about the house

- Hip roofs only (no gables), no overhang.
- Templates are drawn at the footprint line: dough thickness is not subtracted.
- Letters are block letters on a 5 × 5 grid; letters with holes get a courtyard.

MIT licence.

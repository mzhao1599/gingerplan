# Gingerplan

**Bake a gingerbread house in the shape of any letter, or any footprint you draw.**
Live: https://maxzhao.us/gingerplan/

Type a letter (or pick L, T, U, plus, star, or tap out your own footprint), set the size (the longer side), wall
height and roof pitch, and get:

- a 3D house you can spin, with icing on every joint;
- **true-size printable templates** (A4 or US Letter): every wall `W1…` and roof piece `R1…` labelled, matching
  red seam letters on the roof pieces (`A` meets `A`), a 10 cm check bar on every page, a plan page with steps,
  and pieces too big for the paper split across pages;
- a count of the dough sheets you need, and a share link that rebuilds the same house.

The roof is a **hip roof**: every wall gets one roof piece rising from it at the same pitch. Finding where those
pieces meet is a classic geometry problem, the *straight skeleton*. It lives in its own library, below.

## The library: `lib/straight-skeleton.mjs`

A zero-dependency straight skeleton of a simple polygon **with holes**, and the hip roof over it.
One file, ~550 lines, MIT. Works in browsers, Node, Deno and Bun.

![Footprints with their straight skeletons: block letters, a plus, a comb, a random grid polygon, a star, a skewed polygon and a hexagon with a hole](docs/skeletons.svg)

```js
import { straightSkeleton, hipRoof } from './lib/straight-skeleton.mjs';

const outer = [[0, 0], [20, 0], [20, 8], [8, 8], [8, 20], [0, 20]];   // any orientation
const holes = [];                                                     // optional: inner rings

const sk = straightSkeleton(outer, { holes });   // options: holes, tolerance (1e-8), maxCorners (1000)
if (!sk.ok) console.log('refused:', sk.reason);   // never a wrong answer: a refusal says why

sk.nodes   // [{ x, y, t }]   t = time the wavefront reached this point (= height at slope 1)
sk.edges   // [{ ring, index, a, b }]   the input edges after cleanup (ring 0 = outline, 1.. = holes)
sk.faces   // [{ edge, nodes, neighbors }]   one face per edge, counter-clockwise, starting along its edge;
           //   neighbors[i] = the face across side i (-1 for the edge itself)
sk.height  // the highest t
sk.stats   // { events, batches, vertices, tolerance, ms }   tolerance = the one the result was built with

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
- **Near-ties too.** Real coordinates (CAD exports, GPS, a rotated shape) turn those ties into near-ties: a
  rectangle whose corner is off by 1e-7, letters with 1e-9 float noise. Points closer than `tolerance` × the shape's
  size (default 1e-8) are one point, a corner closer than that to an edge lands on it, and two wavefront pieces that
  end up running between the same two points cancel (they are a ridge, or a loop with no area). A corner moving
  along two nearly opposite walls is very fast; its speed is computed in a form that keeps its digits. If the input's
  near-ties sit right at the tolerance, so that they cannot be snapped consistently, the roof is built once more at
  100 × the tolerance; `stats.tolerance` says which one was used.
- **Never silently wrong.** Every result is self-checked before it is returned: each face is flat (every corner
  on its edge's plane), every seam is shared by exactly one other face in the opposite direction, every face is a
  simple polygon with area, the faces cover the footprint exactly once, and no corner is higher than its distance to
  the outline. If any check fails, `ok` is `false` and `reason` says which.
- **The guarantee, in numbers.** With `s` = the shape's size (the longer side of its bounding box) and `tol` =
  `stats.tolerance`: when `ok` is true, every face corner is within `max(1e-8, 10 × tol) × s` of its wall's roof plane (so
  within 1e-7 × s at the default, 1e-5 × s after the retry), the faces' areas add up to the footprint's within 1e-9
  (relative), every seam is shared by exactly two faces, and no corner is higher than its distance to the outline
  plus that same amount. Input points within `tol × s` of the line through their neighbours are dropped. On exact
  input the faces come out flat to about 1e-14 × s. On noisy input (fuzz below), the roof stayed within 4 × the
  noise of the exact shape's roof.
- **Holes** (courtyards) are handled by the same re-linking: a corner of the outline running into a hole's edge
  merges the two loops.

### Tested against an independent brute force

`test/brute.mjs` is a separate brute-force wavefront that shares no code with the library: time moves in small
steps, events are found by looking (an edge turned inside out, a corner crossed an edge), the earliest is pinned
down by bisection, and handled one at a time. `test/fuzz.mjs` compares roof heights at 200 random points per
polygon over ten kinds of random polygons: five exact kinds, and the same shapes with every point moved by
random float noise (1e-10 to 1e-4 of the size), plus lon/lat-sized rooms far from the origin. A noisy case must also
stay within 100 × the noise of the library's roof for the exact shape:

| kind | what | cases | agree | refused | wrong |
|---|---|---|---|---|---|
| spiky | random star polygons, 8–30 corners, sharp spikes | 960 | 960 | 0 | 0 |
| grid | random polyominoes on an integer grid (often with holes) | 960 | 960 | 0 | 0 |
| letter | block letters, scaled, turned by exact or odd angles | 960 | 960 | 0 | 0 |
| regular | regular 3–24-gons, half with a concentric hole | 960 | 960 | 0 | 0 |
| rooms | rectangles with up to 3 rectangular holes on a grid | 960 | 960 | 0 | 0 |
| grid~ letter~ regular~ rooms~ | the four tie-heavy kinds with float noise | 3840 | 3840 | 0 | 0 |
| lonlat~ | rectangles and L shapes at lon/lat scale (-122.17, 37.43) with noise | 960 | 960 | 0 | 0 |

Two runs of 4800 polygons (seeds 1 and 2, 34–39 s each with the oracle, load average about 4 on 10 cores).
"Agree" means every sample point is within 1% of the peak height; the worst case was 0.73%, typically 0.2% (the
oracle's step size and jitter). Noisy roofs stayed within 3.8 × the noise of the exact roof. `fuzz.mjs` fails if
any case is wrong or a noisy kind agrees in under 99% of cases.

The oracle needs a tiny jitter (exact ties are the library's job, not its), and a jittered near-tie can still trip
it, so a disagreement is re-run with two other jitters; how many cases needed that is printed (1 of 4800). The fuzz
also caught a bug in the oracle itself: it tested whether a corner was inside an edge's extent at the end of a time
step instead of at the moment it crossed, and missed a split near an edge's shrinking end. A side-by-side trace of
both event lists found it; that polygon is kept as `test/regress-split-near-end.json`.

`test/check.mjs` also runs the twelve hard footprints from the kill test (rectangle, L, T, U, plus, H, M, 8-point
star, comb, a 24-corner random grid polygon, a skewed 12-gon, a 10:1 sliver) and all 36 block letters and digits,
plain and turned: flat to 1e-14, all seams paired, area exact.

### Speed

Measured on an Apple laptop with load average about 4 on 10 cores (one run each, including the self-check):

| input | corners | time |
|---|---|---|
| typical house (letters, presets) | 4–28 | 0.1–1 ms |
| random fuzz polygons | up to 48 | median 0.04–0.4 ms, max 7 ms |
| regular 1000-gon (one event, 1000 corners meeting) | 1000 | ~60 ms |
| spiky star | 400 | ~310 ms |
| comb of 50 teeth | 200 | ~5 ms |
| random star polygon (median of 10 / 20 / 6) | 500 / 1000 / 2000 | 0.36 s / 1.3 s / 8.7 s |

Each corner keeps its next event, so only the wavefront near a change is re-solved; the batch step still looks at
the whole region, so time grows faster than n (measured ×3.6 from 500 to 1000 corners, ×6.7 from 1000 to 2000;
slowest 2000-corner run 14.7 s). Inputs over `maxCorners` (default 1000) are refused at once with a message instead
of freezing a page; raise it if you can wait.

### Limits

- Simple polygons with holes only: the outline may not touch itself; holes may not touch the outline or each other
  (refused with a reason).
- All edges move at the same speed (unweighted skeleton), so every roof face has the same pitch.
- Two opposite edges meeting tip-on at a single point with nothing between them (a 360° slit) is refused.
- Big random polygons: near-coincidences right at the tolerance can't always be snapped consistently, so a refused
  build is retried at 100 x, 1/100 x and 1/10,000 x the tolerance. Measured: 0 of 20 refused at 1000 corners
  (1 needed a retry), 0 of 6 at 2000 (1 needed a retry; slowest 20 s with the retries). A refusal, if one ever
  happens, says why; it is never a wrong roof.
- Points are `[x, y]` pairs of finite numbers (numeric strings are converted).

## Running it

```sh
python3 tools/serve.py 8823        # then open http://127.0.0.1:8823/
node test/check.mjs                # fixed checks + timings
node test/app.mjs                  # every letter and preset, three sizes, print pages, share links
node test/fuzz.mjs 4800 1          # 4800 random polygons (exact and noisy) against the brute force
```

No build step: static ES modules. three.js 0.170.0 comes from a pinned CDN URL for the 3D view only.
Hosting notes: `tools/HOSTING.md`.

## Honest notes about the house

- Hip roofs only (no gables), no overhang.
- Templates are drawn at the footprint line: dough thickness is not subtracted.
- Letters are block letters on a 5 × 5 grid; letters with holes get a courtyard.

MIT licence.

# Reconstruction fidelity benchmark

This benchmark is a deterministic regression gate for the geometry pipeline that turns
labelled source candidates into an editable building. It exercises the same path used for Gemini reconstructions:

1. `reconcile` merges measured/AI candidates, collapses duplicate wall bands and inserts
   canonical wall intersections.
2. `convertProposal` compiles walls, hosted openings, rooms, slabs and furniture.
3. `evaluateReconstruction` independently reports source-to-model coverage, duplicate
   traces, room overlap, opening host errors and segment precision.

It does not call Gemini and therefore does not measure model extraction accuracy. It proves
that a correct source interpretation is converted without inventing, duplicating or losing
geometry. Model accuracy still requires the labelled-plan gate described in
[HYBRID_INTERPRETATION.md](HYBRID_INTERPRETATION.md).

## Operational capture

Every backend rebuild analysis that compiles successfully now stores the same evaluator's
output as `fidelity` on `analyses.result`, next to `quality`. It is computed from the
analysis's own reconciled candidates and compiled document, so it records source wall
coverage, duplicate traces, room overlap, opening-host errors and aggregate token usage
without another model call. The field is diagnostic: it does not alter acceptance, and a
metrics failure is ignored rather than blocking an otherwise valid reconstruction.

## Recorded baseline

Run:

```sh
cd api
bun test tests/reconstruction-benchmark.test.ts
```

The test fails if any recorded value changes, so pipeline edits must update the table
deliberately and preserve or improve these numbers.

| Scenario                    | Source walls | Compiled segments | Missing | Duplicate traces | Recall | Precision | Rooms | Slabs | Furniture |
| --------------------------- | -----------: | ----------------: | ------- | ---------------: | -----: | --------: | ----: | ----: | --------: |
| Clean two-room flat         |            5 |                 7 | 0       |                0 |   1.00 |      1.00 |     2 |     2 |         2 |
| Cross-junction, four rooms  |            6 |                12 | 0       |                0 |   1.00 |      1.00 |     4 |     4 |         0 |
| Duplicate AI trace          |            7 |                 7 | 0       |                2 |   1.00 |      1.00 |     2 |     2 |         2 |
| Staggered T-partitions      |            6 |                10 | 0       |                0 |   1.00 |      1.00 |     3 |     3 |         1 |
| Mansion ground floor (live) |          460 |                84 |   401   |               86 |   0.29 |      1.00 |    13 |    13 |         3 |

Compiled segments exceed source walls because canonical intersections split a wall at each
T- or X-junction while retaining its source ID. The evaluator credits every split segment
to the original candidate; it does not report splits as missing or unmatched walls.

## Mansion conversion replay (before/after)

The recorded Gemini proposal from the live mansion run is replayed through `convertProposal`
without another model call (`api/.local/mansion-after-fidelity.ts`, output in
`api/.local/mansion-live/after.json`). The same independent evaluator is used for both
columns, so these are deterministic conversion changes, not a new AI assessment.

| Metric                    | Live baseline | After conversion fixes |
| ------------------------- | ------------: | ---------------------: |
| Compiled wall segments    |            84 |                     80 |
| Doors                     |             7 |                     14 |
| Sectional garage doors    |             0 |                      5 |
| Windows                   |             5 |                      6 |
| Rooms                     |            13 |                     17 |
| Slabs                     |            13 |                     17 |
| Furniture                 |             3 |                      4 |
| Stair guides              |        2 (dup) |                      1 |
| Room overlaps             |             0 |                      0 |
| Opening host issues       |             0 |                      0 |
| Invalid openings          |             0 |                      0 |
| Unmatched compiled walls  |             0 |                      0 |
| Wall segment precision    |          1.00 |                   1.00 |
| Wall candidate recall     |         0.293 |                  0.296 |

Recovered openings: three 3-car garage doors and two 2-car garage doors (now sectional
metal doors), the main entry double door, the foyer/office door, and the master-bedroom
window. The window's declared host was correct but its points were 1.26 m off the wall;
they are snapped back with a review warning rather than dropped. Kitchen, Pantry, the
side Covered Porch and the second 1/2 Bath are no longer dropped; their overhanging
polygons are trimmed to the wall they span instead of overlapping a neighbour. The
foyer/office partition is backed by measured source segments, so no compiled wall is
unmatched. Bridging is limited to a contiguous wall/opening cluster, which keeps unrelated
collinear fragments in other rooms from being joined into invented wall runs.

The duplicate scenario submits a second top wall and a second partition. Both duplicate
source traces are reported, recall still credits the surviving geometry, and the compiled
model contains no duplicate wall bands.

## Architecture details

Articulation footprint rules match what the geometry compiler can actually emit. A polygon
boundary is a platform for `canopy`, `balcony` and `veranda`, and a perimeter run for
`railing`; a deck railing traced around its deck is therefore erected as rails and posts
rather than rejected as an invalid platform. If Gemini sends a polygon for any other linear
profile (for example a screened-porch `cladding`), conversion keeps its two-point source
span and omits the unsupported footprint instead of failing the whole preview. The detail
stays editable and is not silently upgraded into a platform.

Wall strokes traced inside a recognised stair footprint are consumed as stair geometry.
They are reported as a conversion note and are not counted as lost walls, so a correct
stair reading does not block the preview with `WALL_CONVERSION_LOST`.

## Limits

- Fixtures are hand-labelled and intentionally small; they are not a substitute for scans,
  CAD exports, poor-quality photographs or the typology set in the accuracy gate.
- Furniture metrics cover only placement acceptance, not whether every source object was
  detected.
- Token usage is aggregated from `ai_calls` by the operational capture; elapsed duration is
  measured per live analysis, not by this deterministic test.

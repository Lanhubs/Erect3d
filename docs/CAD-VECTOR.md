# CAD vector reading

A DXF or DWG drawing states its geometry exactly. This document describes how that geometry is
read, which drawing conventions are recognised, and how the reading reaches the interpreter. Two
products come out of one parse:

- the **raster** — the PNG the reader already saw. Its bytes are unchanged; a golden SHA-256 in
  `api/tests/cad-vector.test.ts` pins them.
- the **vector manifest** — the exact geometry, as a structured document beside the raster.

The manifest is authoritative. The model may classify it, label it and add detail, but it may only
discard a vector element with a recorded reason.

## The pipeline

```
DWG ──(dwg2dxf, operator-installed, GPLv3, opt-in)──┐
                                                    ├─► DXF text
DXF (ASCII) ───────────────────────────────────────┘
      │  parseDxf → placeEntities (INSERT expanded; entity budget enforced)
      ▼
   describe()          every entity keeps { type, layer, blockName, points, closed, curved, text }
      │  segment()     the sheet is split into the plans it holds
      ▼
   per layout ──┬──► tessellate() → sceneToSvg → PNG      (the raster, unchanged)
                └──► classifyLayout() → VectorManifest     (the vector reading)
```

`api/src/modules/cad/layout.ts` holds the drawing→page transform shared by the rasteriser and the
vector mapper, so a vector wall lands on exactly the line the raster shows.

## The case matrix

There is no generic "geometry fallback". Every convention gets its own detector, its own handler
and its own recorded evidence. The `case` field on each manifest element names the convention.

### Walls

| Case | Convention          | Detection                                                                          | Handling                                                   | Recorded evidence                        |
| ---- | ------------------- | ---------------------------------------------------------------------------------- | ---------------------------------------------------------- | ---------------------------------------- |
| C4   | Double-line walls   | two near-parallel strokes, gap within 2.5 % of the plan's long side, ≥50 % overlap | merged into one centreline, gap becomes the thickness      | `paired wall band, N units wide`         |
| C5   | Single-line walls   | a lone stroke ≥12 % of the plan's long side                                        | centreline as drawn, thickness from the typology default   | `single stroke wall, thickness inferred` |
| C6   | Hatched poché walls | a filled `SOLID` band                                                              | centreline from the band's two faces, gap is the thickness | `filled wall band, N units wide`         |
| C7   | Wall footprints     | a closed polyline whose two longest edges bound a plausible band                   | as C6                                                      | `closed wall footprint, N units wide`    |
| C19  | Curved walls        | an arc that fits a circle to within 5 % of its radius and closes on no wall        | the curve is kept, not flattened                           | `arc wall, r=N units`                    |

### Openings

Openings always carry **gap geometry, never leaf geometry**.

| Case | Convention                | Detection                                                              | Handling                                                 | Recorded evidence                       |
| ---- | ------------------------- | ---------------------------------------------------------------------- | -------------------------------------------------------- | --------------------------------------- |
| C8   | Swing-arc doors           | a curve whose ends both rest on the same wall                          | a gap on the host wall; the leaf and swing are discarded | `door swing, radius N units`            |
| C9   | Block door/window symbols | an `INSERT` whose name matches a door or window vocabulary             | a gap on the nearest host wall, axis across the wall     | `door block NAME` / `window block NAME` |
| C10  | Gaps in the wall line     | a discontinuity in a wall band                                         | the gap itself is the opening                            | `wall gap N units`                      |
| C11  | Window bands              | a parallel stroke inside a measured band, or a thin pair nested in one | a window with a sill height                              | `window band N units wide`              |

### Rooms

| Case | Convention             | Detection                                                      | Handling                                                          | Recorded evidence         |
| ---- | ---------------------- | -------------------------------------------------------------- | ----------------------------------------------------------------- | ------------------------- |
| C12  | Closed room boundaries | a closed polyline that is not a wall band, column or furniture | a room candidate with its polygon                                 | `closed room boundary`    |
| C13  | Room labels only       | a `TEXT`/`MTEXT` whose content reads like a room name          | a room candidate with a point and a name, **no invented polygon** | `room label TEXT`         |
| C14  | Label and boundary     | both present                                                   | the polygon from the boundary, the name from the text             | `room NAME from boundary` |
| C26  | Neither                | a closed region with no readable label                         | **not invented**; recorded as an open question                    | an ambiguity entry        |

### Scale and units

| Case | Convention                  | Detection                                                | Handling                                                           | Recorded evidence               |
| ---- | --------------------------- | -------------------------------------------------------- | ------------------------------------------------------------------ | ------------------------------- |
| C1   | Declared units              | `$INSUNITS` ∈ mm/cm/m/in/ft                              | the declared scale is exact                                        | `unitsOrigin: 'header'`         |
| C2   | No declared units           | the header is absent or 0                                | inferred from the modal wall thickness and opening width           | `unitsOrigin: 'inferred'`       |
| C3   | Header contradicts geometry | the declared unit is about a decade off the inferred one | **the geometry wins**                                              | warning `units-header-mismatch` |
| C25  | Annotated scale             | text matching `1:100`, `1/100`                           | the annotated ratio is kept and the unit follows the plotted sheet | `unitsOrigin: 'annotated'`      |

Inference needs at least 8 classified walls and 3 openings, and accepts only a unit every
measurement agrees on. A reading that could go either way is left open: `metresPerUnit` stays
`null` and the existing inferred-scale fallback applies. **No silent scale is invented.**

### Sheet content

| Case | Convention                                             | Detection                                                   | Handling                                                                         | Recorded evidence                      |
| ---- | ------------------------------------------------------ | ----------------------------------------------------------- | -------------------------------------------------------------------------------- | -------------------------------------- |
| C15  | Title block, borders, dimensions, leaders, north arrow | layer role, block name, or geometry outside the plan extent | excluded from the model, **listed in the manifest's `ignored` list**             | `ignored: 'title block, N entries'`    |
| C16  | Furniture                                              | block or layer vocabulary                                   | a furniture candidate, never a wall                                              | `furniture block NAME`                 |
| C17  | Columns                                                | a small closed shape, under 1 % of the plan area            | a column candidate                                                               | `column footprint N units across`      |
| C18  | Stairs                                                 | ≥6 repeated parallel treads, or a stair block               | a stair candidate with a polygon                                                 | `stair treads xN` / `stair block NAME` |
| C21  | Nested blocks and XREFs                                | `INSERT` with a block reference                             | already expanded by `placeEntities` (max depth 8); the depth reached is reported | warning `block depth N`                |
| C22  | Binary DXF                                             | the file signature                                          | rejected with a clear message — never a silent failure                           | error `BINARY_DXF_UNSUPPORTED`         |
| C23  | DWG-normalised layers                                  | half or more of the layer names are numeric                 | layer names are unreliable, so the geometry cases carry the weight               | warning `layers-normalized`            |
| C24  | 3D entities in a plan                                  | `SOLID`/`3DFACE`/extrusion                                  | projected to plan view; unusable ones are recorded                               | `ignored: '3D solid, N entries'`       |

### Several plans on one sheet

| Case | Convention                       | Detection                              | Handling                                                                                              |
| ---- | -------------------------------- | -------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| C20  | Several floor plans on one sheet | spatial clustering of the entity graph | the sheet is segmented into **layouts**; each becomes a page with its own raster and its own manifest |

A single-plan drawing segments into exactly one layout. A layout must hold at least 4 entities and
between 4 % and 92 % of the sheet area, so a title block never becomes a page of its own. The page
model already exists for PDFs (`source.pages`, `source_plans.page`, the client's page picker), so a
CAD layout reuses it: the client picks the plan with the existing page control and the server
converts only that page.

## The layer profile

`api/src/modules/cad/layer-roles.ts` maps a layer name to a role: `wall`, `opening`, `room`,
`furniture`, `column`, `stair`, `annotation`, `dimension`, `title` or `unknown`. Exact names are
matched first, then ordered patterns, and an unrecognised layer stays **unknown** rather than
silently becoming a wall. Casing never decides a role.

The profile is seeded from this application's own export vocabulary (`A-WALL`, `A-DOOR`,
`A-WINDOW`, `A-ROOM`, `A-ANNO`, …) plus common third-party names. It is a hint, not the reading:
the geometry cases carry the weight, so a drawing whose layers mean nothing is still read
correctly. When a converter has flattened the layer names to numbers, the manifest records the
`layers-normalized` warning and the geometry takes over.

## The ambiguity ledger

Where a drawing admits more than one reading, the interpretation does not quietly pick one. Each
such point becomes an entry in the manifest's `ambiguities`:
`{ id, question, options[], chosen, evidence, confidence, about[] }`.

The mechanism has three parts:

1. **The vector handlers record the options, not just the answer.** A paired band records both
   "one 0.20 m wall" and "two 0.10 m walls", and the evidence that broke the tie.
2. **The model is given the alternatives and must choose with a reason**
   (`api/src/modules/ai/vector-instructions.ts`). Its answer travels back in `ambiguities` and
   reaches `understanding.ambiguities`.
3. **The reading is checked against the manifest after the proposal**
   (`api/src/modules/plan-analysis/vector-reading.ts`). An opening whose host wall does not exist,
   a room outside the declared footprint, a stated band the reading dropped without a reason, a
   traced wall that duplicates a stated band — each becomes a recorded question with the code
   `VECTOR_*`, repaired by the existing consistency pass and surfaced to the reviewer.

**Nothing is dropped quietly.** The manifest keeps an `ignored` list and an `ambiguities` list, and
both travel with the drawing.

## The manifest

`api/src/modules/cad/vector-manifest.ts` is the contract, validated with zod and capped: 1200
walls, 600 openings, 300 rooms, 500 elements, 1000 texts, 200 ignored entries, 100 ambiguities.

Coordinates are normalised to the page, in the same space the interpreter reads images in, so the
manifest and the raster describe one drawing. Wall thickness and opening width are given both as a
share of the page width and in metres when the drawing's scale is known.

The manifest is stored twice: as a derived asset (`application/json`) beside the raster, and in
`cad_vector_indexes` (migration `014_cad_vector_indexes.sql`), which is keyed by the raster asset
id. That table is **separate from `source_plans`** on purpose: the maintenance sweep retires a
`source_plans` row after 24 hours unless a snapshot names its source, and the exact geometry must
not be swept away with it. The manifest asset reaches the client through the ordinary asset
endpoint, which returns a 120-second signed URL; the signed URL is never stored.

## How the reading reaches the interpreter

`api/src/workers/vector-evidence.ts` reads the stored index for the analysed raster and returns
two views: the bounded geometry for the prompt, and the same elements as candidates so they join
the list the interpreter already reads.

Two couplings are guarded by tests:

1. **The wall-reference array stays `cv_`-only.** Vector walls travel in their own block,
   addressed by id. `vx_` ids never enter `wallRefs` or `uncertainWallRefs`, and both the prompt
   and the expansion read one shared predicate.
2. **The candidate budget is reserved.** The merged candidate list is trimmed to 2000, so the
   vector candidates are appended within a reserved share rather than sliced off the end.

Vector walls are authoritative: they are exempt from the "not established as a building element"
demotion, but an explicit `reject` disposition with a reason still removes one.

## DWG

No new DWG code. A DWG becomes `dwg2dxf` output and enters the identical DXF pipeline. What DWG
changes is the reliability of two cases: LibreDWG's output frequently omits `$INSUNITS`, which
makes **C2** load-bearing, and it normalises layer names, which makes the geometry cases
load-bearing and makes **C23** fire.

The converter is an operator-installed GPLv3 binary and is never vendored. The container installs
it only when built with `--build-arg WITH_LIBREDWG=1`; `DWG_CONVERTER_PATH` points at it and
`GET /ready` reports the `dwgImport` capability. The same two binaries work on the host, with
the build steps and the two variables in `api/docs/CAD_DRAWINGS.md`. The client fallback — export
the drawing as ASCII DXF — is preserved.

## Tests

One file per case group, so no case is left untested:

| File                                       | Covers                                                                                                                          |
| ------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------- |
| `api/tests/cad-wall-cases.test.ts`         | C4, C5, C6, C7, C19                                                                                                             |
| `api/tests/cad-opening-cases.test.ts`      | C8, C9, C10, C11                                                                                                                |
| `api/tests/cad-room-cases.test.ts`         | C12, C13, C14, C26                                                                                                              |
| `api/tests/cad-scale-cases.test.ts`        | C1, C2, C3, C25                                                                                                                 |
| `api/tests/cad-sheet-cases.test.ts`        | C15, C16, C17, C18, C21, C22, C23, C24                                                                                          |
| `api/tests/cad-layout-pages.test.ts`       | C20 — a three-plan sheet yields three pages, each with its own raster and manifest                                              |
| `api/tests/cad-vector.test.ts`             | the manifest contract, the ambiguity ledger, the caps, the **golden PNG hash**                                                  |
| `api/tests/cad-vector.integration.test.ts` | upload → convert → manifest asset and index → the analysis job sees `vx_*`; over-budget → `DXF_TOO_COMPLEX` and **no** manifest |
| `api/tests/compact-vector.test.ts`         | the wall-reference array contains only `cv_` walls; `vectorRefs` resolve to a `wallId`; ambiguities reach `understanding`       |
| `api/tests/vector-reading.test.ts`         | a reading that contradicts the manifest becomes an ambiguity, not a silent result                                               |

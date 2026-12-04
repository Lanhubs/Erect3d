# Architectural geometry

## Canonical coordinates and units

The architectural document uses **metres** throughout. A plan lies in the **XZ plane**, with **Y up**.
A wall is a centreline from `start` to `end`, with `thickness`, `height` and an optional circular
`curve`. Door, window and passage offsets are distances along that centreline (arc length for a curved
wall). A level's `elevation` is applied by the scene as a group transform, not baked into the document's
wall coordinates. Imported plan calibration therefore changes the source-to-world scale once, rather
than introducing a second modelling unit.

`Wall`, `Door`, `WindowUnit`, `Passage`, `Slab`, `Room`, `Stair` and `Level` remain the semantic source
of truth in `client/src/domain/types.ts`. Render meshes are derived output, never architectural state.

## Wall junction resolution

`client/src/geometry/junctions/` resolves straight-wall junctions before openings become meshes:

1. `resolve.ts` finds shared endpoints within 35 mm, endpoints terminating on another wall's span, and
   proper mid-span crossings.
2. `caps.ts` computes each wall end. Shared-end walls form an angular fan and adjacent faces meet at a
   mitre. A terminating wall butts both of its faces against the through wall's face. At a crossing,
   exterior, thicker and taller walls run through in that priority order, with the id as the final tie
   breaker; the other wall splits at both through-wall faces. Excessive mitres fall back to a square cap.
3. `spans.ts` clips opening-aware solids to the resolved spans. `pieces.ts` produces the full body or a
   recessed core and two skins. Skins stop short of **free** opening ends, but run all the way to joined
   ends, so a corner no longer gets a false jamb notch.
4. `geometry.ts` extrudes the footprints and measures UVs along the actual wall, in metres.

The WebGL wall renderer, software preview, linked-floor packages and DXF wall export all consume this
same resolution. The old blanket 5 mm wall-length extension is not used by the prism path.

## Roof seat and plane intersections

`roofSeat.ts` owns the shared 90 mm roof build-up. `roofEaveHeight()` derives the surface height at the
expanded eave so the soffit, rather than an arbitrary visual offset, seats on the supporting wall top.
The surface, soffit, framing, porch roofs and wall-closure panels all use this datum. Fascia is a 45 mm
board by default, with raked barge edges emitted separately from horizontal eaves.

`planarRoof.ts` resolves intersecting roof planes as an exact upper envelope. Convex plane domains are
split at their pairwise height intersections, coincident sheets have deterministic ownership, and the
resulting regions are triangulated without a sampled height grid. Shared edges are split at T-junctions
and classified as ridge, hip or valley folds; single-owner boundary edges become eaves or barge trim.
`crossRoof.ts` supplies perpendicular main and wing domains. A cross-hip hips the main roof and leaves
real gable ends on its crossing wing: nesting a second complete hip envelope inside the first would hide
that wing completely. Equal-pitch hip ridges follow the longer span, even if a shorter gable direction
was requested, because the alternative inverts the hip end triangles.

The WebGL closure mesh, footprint clipping and quantity takeoff consume the resulting faces and edges.
`roofBoundaryEdges()` splits triangulated boundaries at T-junctions, so clipped L-shaped and courtyard
roofs emit their complete new perimeter instead of mistaking an internal fold for an outer shell. Every
roof form uses one combined covering, soffit and outer shell; per-plane skirts and the separate cross-roof
infill sampler have been removed. Horizontal eaves receive a 75 mm half-round gutter with a 3 mm wall,
and 40 mm downpipes at measured maximum 6 m spacing connect back to the nearest supporting wall ring.
Porch roofs and flat/terrace roofs do not receive invented external downpipes. Fascia depth and thickness
are editable semantic roof fields and survive project sync.

`client/tests/crossRoof.test.ts` checks exact plan coverage, analytic/surface agreement, fold endpoints,
wall-corner seating and both ridge-direction requests. `client/tests/roofSeat.test.ts` covers the common
roof build-up, porch attachment and trim roles. `client/tests/roofDrainage.test.ts` checks the gutter
section, outward offset, downpipe spacing and wall connections. Covering UVs use an eave-parallel axis
and true slope distance in metres, rather than an X/Z projection that stretches with pitch.

## Ceiling and slab datums

A level's slab elevation is its finished floor datum; the solid slab extends downward by its own
thickness. `ceilingPlan()` derives the structural underside from the actual next slab, or the supporting
wall top when there is no upper level. The 80 mm ceiling build-up hangs **below** that datum, so its top
meets the slab or roof soffit and its finished underside is not coplanar with either. Outdoor rooms,
open-to-below spaces and real stair/shaft openings stay open. `client/tests/ceilingBuildUp.test.ts`
asserts the mesh bounds against these structural datums.

## Validation

`validateWallGeometry(level)` checks finite, non-degenerate footprints and positive solid heights, then
checks pairs of wall solids for unintended plan-area overlap. Door and window voids are intentional and
are excluded before this test. `client/tests/wallJunctionValidation.test.ts` covers rectangular,
L-shaped and T-shaped plans and includes a negative control proving that a genuine overlap is reported.
`client/tests/wallJunctions.test.ts` covers mitres, butt joins, crossings, acute and obtuse corners,
mixed wall sizes, multi-wall fans, openings and reveal ends.

`validateRoofLayout()` checks resolved roof sheets for non-finite coordinates, degeneracy, projected
coverage against the expanded perimeter, and support at every closed wall ring or open porch support
line. `RoofAssembly` reports these through the existing scene-issue channel. The validator caught and
now prevents the butterfly valley dropping through a gable-end wall. Coverage, concave, porch and
negative-control fixtures live in `client/tests/roofValidation.test.ts`.

Batched facade windows and individually selected windows both consume `windowAssembly()`; there is no
second simplified mullion or frame-depth contract. Stone sills retain a separate instanced material
batch. Door jambs continue to use the actual host-wall thickness. The unused duplicate
`rendering/analyze.ts` worker has been removed; `workers/analyze.ts` and `workers/wallScan.ts` remain the
only active plan-analysis path.

## Billing and credit metering

Billing is handled exclusively through Bachs.io (hosted checkout only; no Paystack/Flutterwave/Stripe
fallback). The `@bachs/sdk` 2.0.0 client talks to `sandbox-api.bachs.io` with `sk_sandbox_` keys.
Webhooks are signed raw-body events mounted outside `originGuard`, the 2 MiB `bodyLimit` and the
fail-closed rate limiter, and are the source of truth for subscription state.

Three plan tiers are defined centrally in `api/src/modules/billing/credits.ts`:

| Plan     | Price   | AI credits/mo | Guide credits/mo |
| -------- | ------- | ------------- | ---------------- |
| Free     | ₦0      | 0             | 0                |
| Personal | ₦5,000  | 15            | 1                |
| Premium  | ₦15,000 | 60            | 4                |

Server-authoritative atomic credit flow: authenticate → check → calculate → reserve → execute →
record → finalize → release on failure. Idempotency keys and `pg_advisory_xact_lock` make the flow
concurrency-safe; client balances are never trusted. A single free introductory AI operation
(interpret or create, not both) is consumed only on success and is not resettable; guide generation
is premium from the start.

`memberTraffic` classifies `POST /api/v1/projects/{id}/build-guide/narrative` as AI traffic, and the
route checks `AI_DAILY_LIMIT` and writes to `ai_usage` before enqueuing, closing the previous
unmetered `build.guide` hole. Contextual paywalls return `402 SUBSCRIPTION_REQUIRED` when allowances
are exhausted; the editor stays usable and existing projects are never locked when a subscription
lapses.

## Current limits

- Curved walls still use their existing tessellated boxes; junction mitres currently apply to straight
  walls. Their openings and walk collision behaviour are unchanged.
- Joined straight walls use resolved prisms instead of the box-only facade instancer. Linked floors are
  still merged into bounded packages. A merged, selectable prism batch is the performance follow-up for
  unusually large procedurally generated buildings.
- Cross-hip currently models a hipped main roof intersecting a gable-ended wing. It does not yet solve
  two mutually projecting, fully hipped wings over a non-rectangular cross plan.
- Roof valleys currently receive a narrow trim member, not a formed sheet-metal flashing profile.
  Flat/terrace drainage and butterfly-roof central drains are not yet modelled; external gutters and
  downpipes are limited to horizontal outer eaves.

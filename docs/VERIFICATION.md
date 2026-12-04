# Verification

Use Bun 1.4.4 and a PostgreSQL 17 database ending in `_test`. Install with one
`bun install --frozen-lockfile` at the repository root; the three runtime packages are
workspace members sharing that single committed lockfile. The root `test:prepare`
command requires `TEST_DATABASE_URL`, overrides migration `DATABASE_URL` only in the
child process, and never migrates a live development database by fallback.

`bun run verify` runs lint, formatting, types, all three package suites and production web
builds. `bun run test:repository` checks repository tooling. `bun run test` runs the package
suites: with a disposable `TEST_DATABASE_URL` it runs everything, and without one it runs only
the suites that need no database and prints the name of every `*.integration.test.ts` file it
skipped, so a fresh clone has a runnable command that cannot pretend to be the full suite.
`bun run test:unit` and `bun run test:integration` request either half explicitly, and
`test:integration` refuses to start without the isolated database. `bun run check:startup` also
requires that database: it overrides `DATABASE_URL` with `TEST_DATABASE_URL` in the child process,
boots the real API on loopback port 44001 and checks `/ready`, `/health` and that an
unauthenticated `GET /api/v1/projects` is rejected with 401. CI additionally runs coverage,
Redis integration, a production API Docker build, dependency audits and secret scanning.

## Coverage scope and gates

`bun run coverage` executes the full tests under each package with Bun's LCOV reporter.
It counts owned production modules imported by those tests, excluding test modules and
cross-package imports from that package's numerator/denominator. API adapter modules are
also owned source. Bun does not automatically instrument every unimported UI file:
these percentages must not be advertised as whole-application coverage.

`coverage/summary.json` publishes line/function coverage, instrumented production-file
counts, the Bun release that measured them and source inventory counts. CI uploads that file
and the three LCOV reports. `tools/coverage-baselines.json` holds the measured floors, keyed by
the Bun release that produced each set, because a percentage is only comparable to a floor
measured by the same instrument. CI fails if line or function coverage or the instrumented
production-file count decreases below the entry for its own release, and fails outright if that
release has no entry. The baseline is
rounded down to whole percentage points to avoid failures from sub-point platform differences. It is
not rewritten by CI. Add behavior tests toward at least 60% and review changes in scope;
never exclude production features simply to improve a percentage.

After a deliberate local review, regenerate baselines with
`bun scripts/coverage.mjs --record-baseline`. A green coverage gate does not replace
browser interaction, graphics, security or external-provider verification.

## Independent checks

Live Gemini and storage checks remain opt-in scripts in `api/README.md`; they can spend
quota or write private objects. Normal CI uses fakes and does not require their credentials.
Film MP4 export is optional local tooling, separate from its web build and timeline tests.
Coverage instrumentation uses a 20-second test deadline; it does not change production
request/AI timeouts. The ordinary backend suite uses the same bounded deadline for its
real database and image-processing integration cases.

## Logging and incident reporting checks

`api/tests/observability.test.ts` and `api/tests/observability-http.test.ts` assert the JSON line
contract (one document per event, `level`/`at`/`event`, request id correlation, level escalation)
and the redaction of credentials, URLs and bearer tokens. They need no database and no logger
dependency beyond pino.

`api/tests/monitoring.test.ts` asserts the reporting policy and option mapping, including that an
empty `SENTRY_DSN` leaves the Hono application with exactly one route attached, and rejects the five
malformed DSN shapes. `api/tests/sentry-reporting.test.ts` proves the capture path without any
account: it spawns `api/tests/sentry-probe.ts`, which binds an ingest endpoint on an ephemeral
loopback port, points the SDK at it with a synthetic key, throws a controlled exception and reads
the envelopes the SDK serialized itself. The probe drives the same routes with reporting on and off
and deep-compares every response, so a change in the client-visible error contract fails this suite.
Both files pass with `SENTRY_DSN` unset, produce no traffic beyond `127.0.0.1` and commit no
credential — the DSN, cookie value and connection string in them are placeholders.

The 30 integration suites, `bun run coverage` and `bun run check:startup` need the disposable
PostgreSQL database; nothing above substitutes for them. They have been executed locally against
loopback-only PostgreSQL instances — both the `postgres:17` containers with their data directory
on a tmpfs and a native PostgreSQL 17 on port 55432 — and all 29 database-backed suites pass; the
Redis suite passes when `TEST_REDIS_URL` is set and is otherwise reported as skipped. See
[assessment evidence](REASSESSMENT.md). Running them found and fixed a real regression in the
worker log sink, so a unit-only pass is not sufficient evidence for a logging change.

`bun run check:startup` boots the real API on loopback and reads `/ready`, `/health` and the
authentication boundary. Readiness probes the configured object store, so the check reaches
whatever bucket the configuration names. On a host that cannot resolve that endpoint the probe
fails with `DNSResolveFailed` before the API is ready; running it with `STORAGE_BACKEND=filesystem`,
a `STORAGE_ROOT` and a signing key of at least 32 characters exercises the same API without
leaving the machine, and it passes.

## The URL rule for stored files

One uniform rule for every stored file — floor-plan image, PDF original, CAD original, CAD raster,
vector manifest, export. **No CAD exception.** The database holds a canonical, unsigned locator and
never a bare object key.

| Backend    | Stored URL                                     | Key recovered by                |
| ---------- | ---------------------------------------------- | ------------------------------- |
| R2         | `https://{R2_ENDPOINT host}/{R2_BUCKET}/{key}` | strip the origin and the bucket |
| Filesystem | `local://{key}`                                | strip `local://`                |

Both forms end with the key, because the key is the signing input: a signed URL is a 120-second
bearer credential and must never be persisted. `api/src/storage/object-url.ts` holds the two rules
in one place, and `keyFromUrl` is round-trip tested for both backends
(`api/tests/object-url.test.ts`). A locator that names another endpoint or bucket, uses an
insecure scheme, or recovers a key that is not a plain relative path is refused. A recovered key
is still validated as a relative path, so a locator cannot address anything outside the bucket.

Migration `013_asset_object_urls.sql` adds `assets.object_url`, backfills it as `local://{key}` —
derivable in SQL, so the migration needs no access to the storage configuration — sets it
`NOT NULL`, adds a unique index and drops `assets.object_key`. The transitional form is already
canonical for the filesystem backend. `api/scripts/backfill-object-urls.ts` rewrites those rows to
the R2 endpoint form once the deployment's own configuration is known; it is idempotent and
reports how many rows it changed.

The rule holds everywhere a key used to appear: writers store the URL, readers derive the key,
the `asset.purge` job payload carries `{ objectUrl }` rather than `{ key }`, and the asset list and
download responses return `objectUrl` beside the signed `downloadUrl`. `object_key` is not returned
by any endpoint and no longer exists as a column. `api/tests/object-url.integration.test.ts`
asserts all of that against the real schema.

No new environment variable is needed: `R2_ENDPOINT` and `R2_BUCKET` are already configured.

## The vector reading of a drawing

A DXF or DWG is parsed once and produces two products: the raster the reader already saw, whose
bytes are pinned by a golden SHA-256, and the vector manifest beside it. The manifest is
authoritative: the model may classify and label it, but may only discard a vector element with a
recorded reason. The conventions, their detectors and the ambiguity ledger are described in
[CAD vector reading](CAD-VECTOR.md).

Verification is split by concern:

- **The raster did not drift.** `api/tests/cad-vector.test.ts` pins the PNG's SHA-256 to the value
  taken from the implementation that predates the vector path, and checks its dimensions.
- **Every convention is detected by its own test.** One file per case group:
  `cad-wall-cases`, `cad-opening-cases`, `cad-room-cases`, `cad-scale-cases`, `cad-sheet-cases`
  and `cad-layout-pages`. A convention that stopped being detected fails its file.
- **The manifest obeys its contract.** The zod schema, the collection caps and the ambiguity
  ledger's shape are asserted directly. A drawing that states more of a family than the manifest
  carries is read with the excess dropped and recorded in `ignored`, not refused; the cap itself
  is asserted in `api/tests/cad-vector.test.ts`.
- **The reading reaches the interpreter.** `api/tests/cad-vector.integration.test.ts` converts a
  drawing end to end and asserts that a manifest asset and an index row exist, that the analysis
  job sees `vx_*` candidates, and that a drawing which expands past the entity budget still fails
  with `DXF_TOO_COMPLEX` and produces **no** manifest. `api/tests/compact-vector.test.ts` asserts
  the wall-reference array holds only `cv_` walls, that `vectorRefs` resolve to a `wallId`, and
  that ambiguities reach `understanding`.
- **A reading that contradicts the drawing is recorded, not applied.**
  `api/tests/vector-reading.test.ts` covers the five conflict codes.
- **A sheet with several plans becomes several pages.** `api/tests/cad-layout-pages.test.ts`
  asserts that a three-plan sheet yields three pages, each with its own raster and manifest, and
  that a single-plan drawing yields exactly one.
- **The sheet grouping is exact, not an approximation.** `api/tests/cad-spatial.test.ts` compares
  the indexed search against a search through every pair on 300 random sheets and asserts that
  both find the same groups; it also asserts that two boxes that touch are still compared where
  the cells of the grid end, and that a sheet of 20,000 entities is grouped in time rather than by
  comparing every pair.

The vector index lives in `cad_vector_indexes` (migration `014_cad_vector_indexes.sql`), keyed by
the raster asset id. It is deliberately **not** in `source_plans`, whose rows the maintenance
sweep retires after 24 hours unless a snapshot names the source — the exact geometry must not be
swept away with it.

### Real drawings, not only fixtures

The fixtures above are written by this repository. The DWG path was also run over the 141 real
AutoCAD drawings that ship with LibreDWG as its own test corpus, one drawing per process so that
a single pathological file cannot stall the run, each under a 60 second budget:

- **141 of 141 are converted and read; none fails to convert.** Every drawing is converted with
  `dwg2dxf` and then parsed, placed and classified through the production path. 113 of them yield
  a drawing; the other 28 are refused with `DXF_EMPTY` because they carry no model-space geometry
  at all — they are AutoCAD entity-type test files (`ConstructionLine`, `Helix`, `Multiline`,
  `RAY`, `Cone`, `PolyLine2D`, `Underlay`) and one empty block file, not plans. The refusal is
  about the drawing's content, not about the converter.
- The heaviest of them, `2018/Dynblocks.dwg`, expands to 76,583 placed entities. The read —
  convert, parse, place, classify — takes **8.2–11.9 s** (four runs of the same drawing) and
  yields one page with 408 walls, 29 rooms and 14,509 manifest points.
- `example_r13.dwg` yields 432 walls over two rooms, and the R9–R14 drawings that carry no plan at
  all are read as empty rather than refused.

The corpus found three defects that the fixtures did not: a drawing whose `POLYLINE` is never
closed hung the reader (`api/src/modules/cad/dxf-repair.ts` closes it first), and the sheet
segmentation and the wall-band nesting were quadratic — 91 s and 22 s on that one drawing. Both
are now found through an index of where the geometry stands (`api/src/modules/cad/spatial.ts` and
`api/src/modules/cad/point-grid.ts`). The index only offers candidates: every candidate pair is
then tested against the distance relation itself, so the grouping is the pairwise result and not
an approximation of it. Grouping the 76,583 entities of that drawing takes **60–72 ms**, and the
read of the whole drawing fell from 91 s to the 8–12 s above without changing what it says: the
wall, room and point counts are identical before and after.

A DWG upload was then proved live against the real API and the real worker: the upload is
accepted (`format: dwg-original`), the `cad.convert` job completes, the raster asset is a
3000 × 2254 PNG, the `cad_vector_indexes` row carries the units and their origin, and the
manifest asset holds the walls, openings, rooms and elements.

## The realism of the 3D result

The realism work is covered by behaviour tests rather than by a screenshot:

- `client/tests/roof-form.test.ts` asserts the roof rules: a stated roof form wins over what the
  footprint implies, a flat typology stays flat, a long single-storey plan takes a gable, a square
  or re-entrant plan takes a hip, the ridge follows the longer axis unless the reading states
  otherwise, and a generated roof is repaired after an edit.
- `client/tests/wall-reveals.test.ts` asserts the reveal geometry: a solid yields one core and two
  skins, the core keeps at least a 20 mm wall core, the base shadow gap differs from a lintel, and
  a curved wall produces trimmed skins per span.
- `api/tests/ai-realism.test.ts` and `api/tests/finishes.test.ts` assert the model side: the
  storey heights, the roof intent and the room finishes the reconstruction must carry.

Ambient occlusion is deliberately **not** claimed as verified by a unit test. The composer path is
isolated in `client/src/rendering/ambientOcclusion.ts`, is mutually exclusive with the WebGPU
path, and falls back to the direct render on any error, so it cannot stop the viewport. Its
visual result still needs a before/after screenshot in a browser with a working GPU, and that has
not been captured here. The unit suites prove the geometry and the fall-back path, not the
appearance.

The in-app browser used during development is not the reason for that gap — WebGL2 is available
there (ANGLE over D3D11 on an AMD Radeon Vega 8, `getContext('webgl2')` returns a context). The
gap is that its surface reports `document.visibilityState === 'hidden'`, so the browser never
delivers an animation frame: the editor stays on "Graphics initialization", the canvas never
records a rendered frame, and a screenshot request is refused with
`NATIVE_BROWSER_VIEWPORT_UNAVAILABLE` ("did not provide a visible surface with a positive
viewport"). Forcing `requestAnimationFrame` onto a timer does not help either — the editor mounts
its canvas but the render preparation never completes. Capturing the comparison needs a browser
whose surface is actually visible.

## Running the matrix for this work

```bash
export PATH="/c/tmp/bun-144/bun-windows-x64:$PATH"   # Bun 1.4.4, the pinned release
bun install --frozen-lockfile
bun run typecheck            # includes both file-size guards
bun run lint
bun run format:check
bun run test:unit
bun run test:repository

# disposable Postgres 55432 / Redis 56379, started by the operator
docker compose up -d postgres
docker compose --profile redis up -d redis
export TEST_DATABASE_URL="postgres://erect_dev:local-development-only@127.0.0.1:55432/erect_api_test"
export TEST_REDIS_URL="redis://127.0.0.1:56379"
bun run test:prepare
bun run test:integration
bun run coverage             # floors keyed by Bun release; never lowered
bun run build
```

`bun run test:prepare` is the only supported way to migrate a test database. Never run
`cd api && bun run migrate`: Bun auto-loads `api/.env`, and that path migrates the developer's live
database. The local PostgreSQL on port 5432 is the developer's own instance and must not be used;
the disposable containers listen on 55432 and 56379.

The Redis on 56379 must speak RESP3. Bun's `RedisClient` opens every connection with `HELLO 3`, so a
server without `HELLO` closes the connection before the first command and
`api/tests/redis.integration.test.ts` fails with `ERR_REDIS_CONNECTION_CLOSED` — a property of the
server, not of the code. `redis:7-alpine` in `compose.yml` answers `HELLO`; the Redis 5.0.14.1
build that ships with Windows does not. Check with `redis-cli -p 56379 hello 3` before blaming the
suite.

Coverage floors are keyed by the Bun release that measured them. The floors were originally
recorded under 1.4.2, and consolidating the workspace made 1.4.4 mandatory; 1.4.4 instruments 1406
fewer lines and 39 fewer functions in the same files, so every package missed a floor with no code
change at all. `bun run coverage` now compares only against the entry for `Bun.version`, records
that release in `coverage/summary.json`, and stops with a message asking for a deliberate
`--record-baseline` run when the current release has no floors. See
[assessment evidence](REASSESSMENT.md) for the measurement that proved it.

A reproducibility defect found in this pass is closed. The editor stylesheet imports Tailwind CSS,
which no package manifest declared, so a production build on a clean machine failed to resolve that
import even though every test and type check passed. `tailwindcss` and `@tailwindcss/vite` are now
client devDependencies and `client/vite.config.ts` registers the plugin; a clone in an unrelated
path, installed from the committed lockfile with `--frozen-lockfile`, now completes the documented
workflow and emits a stylesheet byte for byte identical to this tree's.

One open defect replaces it, recorded in [assessment evidence](REASSESSMENT.md). With the plugin
enabled the built editor stylesheet contains no `@import` at all, and no `@font-face` or font binary
is inlined in its place, so the built stylesheet never requests DM Sans or IBM Plex Mono while still
naming those families 46 times. Text silently falls back to the platform sans-serif,
which is a visible typography change across the application. Serving the fonts from a `<link>` in
`client/index.html` is the usual remedy, and it is left to the repository owner because it changes
rendering.

The formatting pass expanded formerly dense API files, so size is guarded rather than freely
rewritten. `client/scripts/check-lines.ts` and `api/scripts/check-lines.ts` run inside
`bun run typecheck`. Each source file is compared with a limit from
`tools/client-file-size-baselines.json` or `tools/api-file-size-baselines.json`: a listed file may
not grow past its recorded line count, and a file that is not listed is limited to 200 lines. The
guards report the largest file they saw instead of enforcing an absolute ceiling. 300 lines is the
reviewed target for work that touches an oversized legacy file, so such work should shrink the
file, and any deliberate exception is a baseline edit that a reviewer sees in the diff. This
avoids changing working modules merely to counter line wrapping; larger legacy files should be
extracted when behavior changes.
The native WebGPU tower startup defect remains open and must not be represented as fixed
by passing unit tests or WebGL screenshots.

## What this pass measured

Every command below was run in this tree with Bun 1.4.4 and a disposable PostgreSQL 17 on
`127.0.0.1:55432` and a RESP3 Redis on `127.0.0.1:56379`:

| Command                    | Result                                                                                                                     |
| -------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| `bun run typecheck`        | exit 0, both file-size guards included                                                                                     |
| `bun run lint`             | exit 0, 150 warnings and 0 errors; no warning is new — each one in a changed file is identical to the same warning at HEAD |
| `bun run format:check`     | 1019 files checked, 0 need formatting                                                                                      |
| `bun run test:unit`        | repository 24 pass, api 333 pass, client 304 pass, motion-video 2 pass, 0 fail                                             |
| `bun run test:integration` | 100 pass, 0 fail across 30 files                                                                                           |
| `bun run coverage`         | client 60.53% lines / 75.87% functions, api 88.19% / 88.46%, motion-video 84.16% / 96.87%, all above the 1.4.4 floors      |
| `bun run build`            | exit 0 for all three packages                                                                                              |

The lint comparison is a measurement, not an assertion: the HEAD versions of the four changed
files that produce warnings were extracted and linted with the same config, and each reported the
same rule at the same place, only shifted by the lines this work added.

Two things this pass does **not** claim. The ambient-occlusion appearance has no before/after
screenshot: WebGL2 exists in the browser available here, but that surface is hidden, so no
animation frame is delivered and a screenshot is refused outright. And the first integration run
failed one case, `native Redis atomic limits are shared by separate clients and TTL is applied`,
with `ERR_REDIS_CONNECTION_CLOSED`: the Redis on the machine answered no `HELLO 3`, which is the
handshake Bun's client opens with. Swapping in a RESP3-capable server made that case pass and the
whole suite green; no code changed between the two runs.

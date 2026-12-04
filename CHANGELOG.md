# Changelog

## Unreleased

- Straight-wall junctions are now resolved as architectural assemblies instead of overlapping boxes.
  Shared ends form mitred corner fans, terminating walls butt against the through wall's face, and a
  deterministic priority splits the lower-priority wall at a crossing. Opening solids, reveal skins,
  linked floors, the software preview and DXF export all use the same resolved footprints. A geometry
  validator checks for degenerate prisms and unintended coincident wall volumes, with rectangular,
  L-shaped, T-shaped, angled, mixed-size and negative-control fixtures. Curved walls keep their existing
  tessellation for now; the coordinate and junction contract is documented in
  `docs/ARCHITECTURAL_GEOMETRY.md`.

- Roofs now seat on their supporting walls through one shared 90 mm build-up instead of a hard-coded
  visual lift. Porch roofs use the same wall datum, gable barge boards are distinct from horizontal
  fascia, and the fascia board is 45 mm rather than an oversized junction-hiding strip. Cross-gable and
  cross-hip roofs now use exact plane-pair intersections instead of a sampled height grid: their sheets
  cover the footprint once, and real eave, ridge, hip and valley edges drive the trim. The previous
  arbitrary cross-hip wing lift is gone. Roof-to-wall infill and guide quantities consume the same
  resolved surfaces, with regression coverage for rectangular, concave, courtyard and porch roofs.
  All roof planes now share one covering, soffit and T-junction-safe outer shell instead of drawing
  overlapping skirts at every ridge. Horizontal eaves have dimensioned half-round gutters and downpipes
  connected to actual wall rings, and both fascia depth and thickness are editable and synced. Roof
  covering UVs now follow the eave and true slope distance instead of stretching across an X/Z
  projection. Ceiling panels hang below the actual slab or roof datum rather than leaving their lower
  face coplanar with the roof soffit, with mesh-bound tests against the upper slab thickness. A runtime
  roof validator now reports non-finite or degenerate sheets, coverage drift and unsupported wall edges;
  it also caught and fixed a butterfly valley that cut through its gable-end walls. Porch closure uses
  an open host-wall polyline rather than inventing walls on the open sides. Batched and selected windows
  now share the full dimensioned window assembly, including real frame depths, divisions and stone
  sills, and the unused duplicate rendering analyzer was removed.

- Billing is handled exclusively through Bachs.io (hosted checkout only; no Paystack/Flutterwave/Stripe
  fallback). Signed raw-body webhooks are mounted outside `originGuard`, the body limit and the rate
  limiter, and are the source of truth for subscription state. Three centralised plan tiers — Personal
  ₦5,000/mo (15 AI credits, 1 guide), Premium ₦15,000/mo (60 AI credits, 4 guides) — drive
  server-authoritative atomic credit reservation: authenticate → check → calculate → reserve → execute
  → record → finalize → release on failure, with idempotency keys and advisory locking. A single free
  introductory AI operation is consumed only on success and is not resettable; guide generation is
  premium from the start. `build.guide` narrative jobs now check `AI_DAILY_LIMIT` and write to
  `ai_usage`, closing the previous unmetered hole. Contextual paywalls return `402` without locking
  existing projects.

- The build guide's cash-flow chart no longer paints its dark progress bars over the phase names. Each
  row has separate label, percentage and bar columns with explicit spacing.

- A self-builder can now ask for a build guide and a budget from the building they have drawn. The
  **Guide** button in the workspace view dock opens a wizard that asks where the building is and
  what the land is like —
  country and region, flat, sloped or rocky ground, access for materials, mains or off-grid,
  finish quality, who manages the site, season, contingency and optional allowances for
  professional fees, permits and other sums. From those answers and the model, a deterministic
  engine produces the construction cost from shell to full build in three tiers, a phase-by-phase
  programme with crew norms and a cash-flow curve, a materials shopping list, the setting-out,
  foundation, lintel, roof, opening, services and finishes schedules, and a trade-by-trade
  playbook for an owner who
  manages the trades without an engineer. Nothing is computed or stored until the user asks for it;
  the answers then ride in the project document as `buildPlan` and follow the project to every
  device. Four country rate cards — Nigeria, Ghana, Kenya and Côte d'Ivoire, plus a blank card for
  people with their own prices — give indicative baselines dated January 2026, and every figure in
  every card is visible and editable. Footing, lintel, column and reinforcement sizes are shown as
  rule-of-thumb values for typical low-rise houses and are labelled that way wherever they
  appear, because a structural engineer still has to size them for the actual soil and code; the
  guide says so beside every number, and the printable sheet, the CSV and the JSON all carry the
  same disclaimer. The guide is a planning aid and not a quotation: land purchase, finance and
  interest are outside it, and prices and durations vary by place and season. The optional AI
  layer writes prose and may suggest a new price range for a named rate line with a reason, but it
  never changes a quantity or invents a price, every suggestion waits for the user to accept or
  reject it, and it is off unless an operator sets `GUIDE_AI_ENABLED=true` with a key that belongs
  to this project — with the switch off the server answers `503 BUILD_GUIDE_AI_UNAVAILABLE` and no
  model is called. The guide is described in `docs/BUILD_GUIDE.md`.

- The build guide now reads for an owner-builder rather than a developer. Walls are numbered as
  `Wall 1`, `Wall 2`, and so on, and the same name is used in every table, so no internal model id
  ever reaches the user; the per-wall build-up table, which repeated the model without telling the
  reader anything they could act on, is gone; and every range is written as "low to high" in words,
  because a dash between two numbers reads like a minus sign in the printed sheet and the PDF.

- The analysis answer no longer repeats the request. `GET /analysis/{id}` carried an `options`
  block naming the engine, the purpose and the architecture mode of the request, so the client
  read back what it had asked for. The settings now stay with the client that made the request:
  the panel remembers them beside the analysis it started, and the lookup
  `GET /projects/{id}/analysis` takes the settings the client would use now and answers with the
  analysis that used exactly those settings — a different architecture, design reference or region
  gets its own analysis rather than somebody else's. The response carries the review and nothing
  else.
- A reconstruction against Gemini no longer fails with `AI_SCHEMA_REJECTED` before the model
  answers. The provider's constraint solver has a finite state space, and a generation schema
  carrying every bound and format exceeded it: the request was refused with
  `INVALID_ARGUMENT — the specified schema produces a constraint that has too many states for
serving`, so the plan was never read. The generation grammar now states the shape and the strict
  contract states the bounds — the parser still enforces every length, range, pattern and count it
  enforced before, so a value outside a bound is rejected in the same place as before. The
  normalised coordinate tuple keeps its range, because that is the one bound that tells the model
  the answer is normalised.
- The API now names the gap between the code and the database instead of failing every write with
  an unexplained `500`. A floor-plan upload against a database that has not applied
  `013_asset_object_urls.sql` was answered with a bare `INTERNAL_ERROR` and no clue why, because
  the driver error that says `column "object_url" does not exist` reaches the client as a generic
  failure. The API and the worker now compare the migration files this build carries with the
  `schema_migrations` ledger at startup and log `schema.pending_migrations` with the file names and
  the command that applies them; `GET /ready` reports the same list under `schema`, and a
  production instance answers `503` with `status: "degraded"` until the migrations are applied. An
  unexpected request failure is logged with a classified code — `SCHEMA_MISMATCH`,
  `DATABASE_UNAVAILABLE`, `DATABASE_TIMEOUT`, `CONSTRAINT_VIOLATION`, `DATA_ERROR` or `CONFLICT` —
  and with the driver's own state, never its message, so no statement or connection string reaches
  the log; the client keeps the generic `INTERNAL_ERROR` it already knows.
- Stored files are now referenced by a canonical, unsigned URL instead of a bare object key, with
  one uniform rule for every stored file — floor-plan image, PDF original, CAD original, CAD
  raster, vector manifest and export — and no CAD exception. The database holds
  `assets.object_url`; the object key is recovered from it because the key is the signing input
  and a 120-second signed URL must never be persisted. Migration `013_asset_object_urls.sql`
  backfills the transitional `local://{key}` form in SQL, so it needs no access to the storage
  configuration, and `api/scripts/backfill-object-urls.ts` rewrites those rows to the R2 endpoint
  form once the deployment's configuration is known. The `asset.purge` job payload carries the
  URL, the asset endpoints return `objectUrl` beside the signed `downloadUrl`, and no endpoint
  returns a key. No new environment variable is needed.
- DWG and DXF drawings are now read as vectors, not only rasterised. One parse produces the
  unchanged raster plus a vector manifest holding the exact geometry, which reaches the
  interpreter as authoritative evidence: the model may classify and label it but may only
  discard a vector element with a recorded reason. Every drawing convention (C1–C26) has its own
  detector, its own handler, its own recorded evidence and its own test; a sheet holding several
  plans is segmented into pages, each with its own raster and manifest. Where a drawing admits
  more than one reading, an ambiguity ledger records the alternatives, the chosen reading and the
  evidence, and a reading that contradicts the drawing becomes a recorded question rather than a
  silent result. The manifest is stored as a derived asset and in `cad_vector_indexes`
  (migration `014_cad_vector_indexes.sql`), which is deliberately separate from `source_plans` so
  the 24-hour maintenance sweep cannot take the exact geometry with it. The conventions and the
  ledger are described in `docs/CAD-VECTOR.md`.
- The 3D result reads as a building rather than as flat cardboard. The model is asked for
  plausible storey heights, a roof form that follows the footprint and typology, wall and floor
  finishes, and every inference is labelled as inferred. Roof form follows an explicit reading
  when there is one, a flat typology stays flat, an elongated single-storey plan takes a gable,
  a square or re-entrant plan takes a hip, and the ridge follows the longer axis. Ambient
  occlusion is drawn on the default WebGL path through a composer, and walls now carry a 50 mm
  jamb recess, a return at the wall ends and an 18 mm shadow gap at the base. The AO path is
  mutually exclusive with the WebGPU path and falls back to the direct render on any error, so it
  cannot stop the viewport.
- Repository-level installation, testing and production-build commands for the editor,
  API and standalone film.
- Active CI, coverage baselines, dependency auditing, secret scanning and reviewed update configuration.
- Coverage floors are now recorded per Bun release (`tools/coverage-baselines.json` keyed by
  `Bun.version`), and the measured release is published in `coverage/summary.json`. The single
  unlabeled set compared 1.4.4 numbers against 1.4.2 floors — the same files measure 25595 lines /
  2380 functions under 1.4.4 against 27001 / 2419 under 1.4.2 — so every package appeared to
  regress. The original floors stand unchanged; a new release without its own recorded set now
  stops the run instead of comparing instruments.
- Development/test setup documentation and separate disposable database configuration.
- Structured diagnostics with safe error context and optional bounded self-hosted OTLP export.
- One `api/src/logging.ts` entry point for the JSON logger, with request correlation, level
  escalation and error classification now covered end to end through the HTTP middleware.
- pino added as the JSON emitter behind that unchanged contract: one framed document per event,
  text levels, no `pid`/`hostname`, writes through the same `console.log` sink as before and the
  same credential redaction. The last `console.*` call in API runtime source is gone.
- All 28 API integration suites, the Redis suite and `bun run check:startup` executed against
  disposable loopback-only containers: 93 tests in 28 files pass, and the repository total with a
  database is 651 tests with 650 passing. That run corrected the logger sink, which had moved to
  `process.stdout.write` and left `api/tests/jobs.integration.test.ts` unable to observe
  `job.failed`; only the unit half of the suite can hide that, so it is recorded as a defect found
  by the database run rather than a passing result all along.
- Optional Sentry incident reporting (`api/src/monitoring.ts`, `@sentry/bun` + `@sentry/hono`):
  inert while `SENTRY_DSN` is empty, one policy for HTTP and worker failures, Sentry 11
  `dataCollection` switched off for cookies, headers, bodies, query strings, stack-frame locals
  and source lines, `beforeSend` re-scrubbing every exception string, `app.onError` still the only
  response contract and both entrypoints flushing before exit. `SENTRY_DSN`/`SENTRY_RELEASE` are
  documented in `api/.env.example` and validated with the other endpoint settings, which moved the
  schema checks into `api/src/config/validate.ts`.
- One Bun workspace lockfile (`bun.lock` at the repository root) for the editor, API and film
  packages, replacing the three per-package lockfiles, so a single
  `bun install --frozen-lockfile` resolves every declared dependency and its transitive closure.
  `tests/dependency-health.test.ts` now guards the lock, the shared resolutions and the Bun pin.
- DWG/DXF plan import through a bounded conversion worker, and DXF/DWG sheet export for CAD tools.
- A `bun run test` that runs the database-free suites and prints every integration suite it skipped,
  alongside explicit `test:unit` and `test:integration` commands.
- Per-package file-size guards run from `bun run typecheck`: recorded legacy files are frozen at
  their measured line counts and any other source file is capped at 200 lines.
- The largest editor modules (3D viewport, workspace shell, inspector, structure panel and proposal
  review) were divided into focused components and hooks, with viewport bounds and review state
  extracted under test. This is internal structure only; no interface, model or rendering behavior
  changed.
- Tailwind CSS declared in the client manifest and registered as a Vite plugin, so a clean clone
  installs from the committed lockfile and builds the editor stylesheet. Known consequence: the
  plugin drops the stylesheet's remote Google Fonts `@import` instead of hoisting it, so the built
  CSS no longer requests `DM Sans` or `IBM Plex Mono` even though it still names them. The evidence
  and the one-line remedy are recorded in `docs/REASSESSMENT.md`.
- Consistent formatting maintained separately from functional changes.

Earlier features remain documented in the package guides and Git history. No historical
release dates, tags or release claims have been fabricated for this changelog.

# Erect3D

An editable architectural workspace for drawing floor plans, reconstructing imported plans,
and exploring the same building model in 2D, 3D and walkthrough views.

The application includes multi-storey buildings, linked floors, roofs, stairs, furniture,
templates, project collaboration, offline editing and a reviewable Gemini design assistant.
Reconstruction produces editable proposals that require architectural review; it is not a
guarantee of survey accuracy, structural safety or a complete design from every drawing.

## Architecture

| Directory       | Responsibility                                                                             |
| --------------- | ------------------------------------------------------------------------------------------ |
| `client/`       | React/Vite editor, canonical model, geometry, Three.js/WebGPU rendering and offline cache  |
| `api/`          | Bun/Hono API, PostgreSQL persistence, sessions, collaboration, private storage and workers |
| `motion-video/` | Independent film website and optional 35-second MP4 capture/export tooling                 |

All three packages are members of one Bun workspace, so the committed `bun.lock` at the
repository root resolves every package in the graph. Shared geometry remains in the client
source tree; the root install provides it to cross-package checks and builds.

## Prerequisites

- **Bun 1.4.4**, the pinned installation and test runtime. Bun 1.4.2 miswrites workspace
  lockfiles, so older installers cannot be used with this repository.
- **Docker Compose v2** for the local backend and PostgreSQL 17, or a separately installed
  PostgreSQL 17 with disposable development/test databases.
- A browser with hardware graphics acceleration. WebGPU is preferred; the existing
  Compatibility renderer remains available. Native WebGPU tower startup is an open issue.
- MP4 export additionally requires a local browser capture setup and FFmpeg; neither is
  required to run, test or build the editor.

## Install and run

Run from the repository root:

```sh
bun install --frozen-lockfile
docker compose up -d --build
bun run dev:client
```

Open `http://localhost:5173`. The development server binds Vite's default `localhost` loopback
address, which on some Windows setups is IPv6-only, so use the host name the server printed
instead of assuming `127.0.0.1`; both loopback origins may call the API. Compose starts
PostgreSQL, migrations, API and worker. Account creation is enabled for this loopback-only
development setup. Gemini and R2 are optional: without credentials, manual editing, templates,
accounts and collaboration work, while cloud-dependent actions report that they are unavailable.

For a host-run API/worker instead, start only PostgreSQL with
`docker compose up -d postgres`, copy `api/.env.example` to `api/.env.local`, then run:

```sh
cd api
bun run migrate
cd ..
bun run dev:api
# In separate terminals:
bun run dev:worker
bun run dev:client
```

Do not run the Compose API and host API on port 4000 simultaneously. Compose's database
initialization creates separate `erect_dev` and `erect_api_test` databases on the first start
of its named volume. For an existing volume, create the missing test database explicitly;
do not delete a volume containing projects. Stop services with `docker compose down`.

## Tests and automated checks

Copy the root `.env.example` to `.env.local` for disposable local test defaults. Do not
reuse a live database. Preparation requires an explicit `TEST_DATABASE_URL` ending in
`_test` and never falls back to `DATABASE_URL`.

```sh
docker compose up -d postgres
bun run test:prepare
bun run check:startup
bun run test
bun run lint
bun run format:check
bun run typecheck
bun run coverage
bun run build
bun run audit
```

`bun run verify` runs lint, formatting, types, tests and the combined production web build.
`bun run typecheck` also runs the per-package file-size guards described in
[contributing](CONTRIBUTING.md). `bun run check:startup` boots the real API against the
disposable database and checks readiness, health and the authentication boundary; it refuses
to run without `TEST_DATABASE_URL`, so it cannot start against a live project database.
`bun run test` needs no database to be useful: without `TEST_DATABASE_URL` it runs the suites
that work offline and prints every `*.integration.test.ts` file it skipped, while
`bun run test:unit` and `bun run test:integration` ask for one half explicitly.
`bun run coverage` requires the same disposable database and enforces the recorded floors.
The backend runs directly under Bun; CI also builds its production Docker image.
Tests use synthetic drawings, injected AI providers and in-memory private storage. They
do not call Gemini or upload drawings to R2. Redis integration is enabled by setting
`TEST_REDIS_URL`; CI supplies Redis and runs that check too.

Coverage reports describe production modules imported by tests, not whole-application
coverage. Reports and baseline gates are described in [verification](docs/VERIFICATION.md).
Browser rendering, graphics quality and external-provider checks are separate evidence.

## Configuration

| Example               | Purpose                                                                      |
| --------------------- | ---------------------------------------------------------------------------- |
| `.env.example`        | Root verification's disposable test database and optional Redis URL          |
| `api/.env.example`    | API/worker database, sessions, optional R2/Gemini and observability settings |
| `client/.env.example` | Public client settings only; never place server secrets in `VITE_*`          |

The API configuration validator is the authority for accepted settings. Private Gemini
and R2 keys stay on the server. Explicit live checks are operator-invoked, separately
documented commands; normal CI requires no cloud accounts. Uploaded originals retain
their quality; storage optimization uses lossless processing/archiving.

## CAD drawings

Importing a DWG or DXF converts the drawing to an upright raster inside an isolated worker, and the
existing analysis, review and approval flow then builds the model from that raster; PNG, JPEG and PDF
imports are unchanged. ASCII DXF needs no extra binary. DWG import and DWG export are experimental
and appear in `/ready` as `dwgImport`/`dwgExport` only when an operator installs a converter that
keeps the LibreDWG argument contract (`BIN -o OUTPUT INPUT`); this repository never ships or downloads
one. `CAD_MAX_BYTES`, `CAD_CONVERT_TIMEOUT_MS` and `CAD_MAX_ENTITIES` bound the conversion, and each
conversion job runs a single attempt so a hostile drawing cannot pin a worker.

Designed floors export as ASCII DXF written in the browser, in metres (`$INSUNITS=6`) with one layer
per element, room labels and floor elevations. A DWG sheet is that same scene drawn by the server and
passed through `dxf2dwg`, so it needs a cloud project; it writes R2000 and can simplify complex
entities, so it stays labelled experimental. LibreDWG is GPLv3 and is installed by the operator, never
redistributed here; ODA File Converter can fill the same role behind the same wrapper contract.
[The CAD guide](api/docs/CAD_DRAWINGS.md) covers the limits, the job and the migration.

## Build guide & budget

The **Guide** button in the workspace view dock opens a self-build guide and budget for the building
you have drawn (also under _Analyze building_). It asks
where you are building and what the land is like, then produces a construction cost range from
shell to full build, a phase-by-phase programme, a materials shopping list, the setting-out and
reinforcement schedules, and a trade-by-trade playbook for an owner who manages the trades without
an engineer. It is opt-in: nothing is computed or saved until you ask for it, and your answers then
travel with the project.

Every price is indicative and every price is editable. Indicative country rate cards for Nigeria,
Ghana, Kenya and Côte d'Ivoire are bundled with their source notes and dates; a blank card is there
for people with their own prices. Structural sizes are shown as rule-of-thumb values and labelled
as such, because an engineer still has to size them for your soil and code. The guide is a planning
aid, not a design and not a quotation. An optional AI layer may write prose and suggest a new price
range for a named line, but it never changes a number; it stays off unless an operator enables it
deliberately. [The build guide](docs/BUILD_GUIDE.md) covers the engine, the rate cards, the limits
and the guardrails.

## Builds, film and deployment

`bun run build` builds the editor and independent film website into `client/dist`, with
the film mounted at `/motion/erect3d-film/`. The film's assets stay outside editor startup
and offline caching. Use `bun run dev:film` for independent development.

- [Film build, capture and MP4 export](motion-video/README.md)
- [Build guide and budget](docs/BUILD_GUIDE.md)
- [Detailed plan interpretation, model configuration and verification limits](api/docs/DETAILED_PLAN_INTERPRETATION.md)
- [VPS deployment, TLS, backups and operations](api/docs/VPS.md)
- [API architecture](api/docs/ARCHITECTURE.md) and [editor architecture](client/ARCHITECTURE.md)
- [Observability](docs/OBSERVABILITY.md), [contributing](CONTRIBUTING.md) and [security](SECURITY.md)
- [Changes](CHANGELOG.md) and [assessment evidence](docs/REASSESSMENT.md)

GitHub Actions verifies pull requests and pushes. Renovate configuration prepares reviewed
dependency updates, but its GitHub installation must be enabled by a repository owner.
No release, deployment, external account activation or ownership/license change is implied.

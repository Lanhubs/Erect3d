# Build guide & budget

The build guide turns the building a user has drawn into a self-build construction guide: a
trade-by-trade programme, a materials shopping list, a cost range from shell to full build, and the
model schedules a mason or carpenter can work from. It is aimed at an owner who manages the trades
themselves and has no engineer on the team.

It is a **planning aid, not a design and not a contract**. The wording is not decoration: the
disclaimer in `client/src/buildGuide/disclaimer.ts` is the single source for the wizard, the exports
and the printed sheet, and it is shown before anything is computed.

## What it is not

- It is not a structural design. Footing, lintel, column and reinforcement sizes are rule-of-thumb
  values for typical low-rise houses and are labelled as such everywhere they appear. A structural
  engineer must size and check them against the actual soil, climate and local code.
- It is not a quantity survey. Every figure is an indicative planning range, not a quotation.
- It does not include the cost of land, finance or interest.
- It does not replace local law. If the guide conflicts with a regulation or a professional's
  instruction, the regulation and the professional win.

## Opt-in

Nothing is computed or stored until the user opens the guide and presses **Create my build guide**.
The answers are then saved on the project document as `buildPlan`
(`client/src/domain/types.ts`), so they follow the project to every device the project is opened on.
The document field is optional and additive: a project without it is still a valid document.

The guide is reachable from two places, both sharing one dialog through
`client/src/features/buildGuide/BuildGuideEntry.tsx`:

- **the workspace view dock** — the **Guide** button beside Walk and Present, visible in 2D, Split
  and 3D (icon only on a phone, so the feature never disappears on a small screen); and
- **the analysis panel** — _Analyze building → Build guide & budget…_.

The wizard asks where the building is and what the land is like, because the answers change the
money:

| Answer               | What it changes                                                 |
| -------------------- | --------------------------------------------------------------- |
| Country / region     | the rate card and its currency                                  |
| The land             | excavation and foundation factors (flat, slope, rocky, unknown) |
| Access for materials | a haulage factor on every works line                            |
| Mains services       | tanks, generator, septic — or none at all                       |
| Finish quality       | basic, standard or premium tier                                 |
| Who manages the site | owner, owner-with-foreman or contractor delivery factor         |
| Season               | the programme's sequencing advice and rate notes                |
| Contingency %        | the risk allowance on the works                                 |
| Allowances           | optional professional fees, permits and other sums              |

## The engine

Everything numeric is deterministic and lives in `client/src/buildGuide/`. The same model and the
same answers always give the same numbers; there is no network call and no model in that path.

```
model ──► takeoff ──► materials ──► costs ──► budget
                     └────────────► programme ──► schedule
                     └────────────► schedules ──► setting-out tables
                                  └────────────► readiness ──► warnings
```

| Module         | What it does                                                               |
| -------------- | -------------------------------------------------------------------------- |
| `takeoff/`     | quantities from the model: areas, wall lengths, roof area, openings, rooms |
| `materials.ts` | the shopping list: bags of cement, sand, blocks, steel, tiles              |
| `costs/`       | every cost line, priced at one chokepoint, then the site and tier factors  |
| `programme.ts` | phase durations from crew norms, plus the cash-flow curve                  |
| `schedules.ts` | setting-out, trench, lintel, roof, opening, services and finishes tables   |
| `readiness.ts` | the checks and warnings shown before the guide is created                  |
| `guideText.ts` | the trade-by-trade playbook, written for an owner-manager                  |
| `export.ts`    | printable HTML, CSV and JSON, each carrying the disclaimer                 |

Wall classification is boundary-aware: a wall counts as exterior when the model says so or when
both of its endpoints sit on the level's bounding box. Thickness alone cannot tell a 200 mm
partition from a 200 mm perimeter wall, so thickness is never used to decide.

### Plain language for the reader

The guide is written for an owner-builder, not for a developer, so:

- **Walls are numbered, not named by id.** `wallLabels()` in `schedules.ts` renames every wall as
  `Wall 1`, `Wall 2`, and so on, per level (with the level name as a prefix on a multi-storey
  building). The same name is used in the setting-out, trench, lintel and opening tables, so a
  mason can read one name across every table. No internal id ever reaches the output.
- **There is no per-wall build-up table.** It repeated the model back to the user without telling
  them anything they could act on, so it was removed. What remains is the work a site actually
  measures from: setting-out coordinates, trench sizes, lintel spans, roof quantities, openings,
  services points and floor areas.
- **Ranges read "low to high" in words.** A dash between two numbers reads like a minus sign, so
  money, weeks and percentages are written as `KSh1,371,426 to KSh2,533,712`. No en dash or em
  dash appears in any user-facing guide text, including the printable HTML that becomes the PDF.
- **No developer jargon.** The tables use site language (centre line, trench, lintel, bearing,
  apron), not model or database language.

### Tiers

Every budget is priced three ways so the user can see the choice rather than be given one:
**shell** (structure, roof and openings), **standard** and **premium**. The figure the wizard shows
first is the tier the user chose.

### Rules of thumb

Sizes that only an engineer can finally settle are still shown, because the user needs to know what
to ask for — but they are always labelled, and the guide says so next to the number:

> Rule of thumb for typical low-rise houses: a structural engineer must size and check this for
> your soil and code.

## Rate cards

Four bundled country cards and one blank card for people with their own prices:

| Card          | Currency | Notes                                   |
| ------------- | -------- | --------------------------------------- |
| Nigeria       | NGN      | indicative baseline, as of January 2026 |
| Ghana         | GHS      | indicative baseline, as of January 2026 |
| Kenya         | KES      | indicative baseline, as of January 2026 |
| Côte d'Ivoire | XOF      | indicative baseline, as of January 2026 |
| Custom        | —        | blank; the user enters every rate       |

Every figure in every card is indicative and every figure is editable. The **Rates & assumptions**
tab lists all of them — materials, labour and trade day rates — and a price the user enters is
marked as theirs. Trade day rates are for briefing a crew; the budget never sums them.

The cards are baselines compiled from public construction-cost references, not quotations, and they
are dated so a stale card is visible. When a card is wrong for a place, the answer is to change the
number, not to trust the card.

### Adding a country

1. Copy `client/src/buildGuide/rates/ke.ts` to `client/src/buildGuide/rates/<xx>.ts`.
2. Fill the `materials`, `labour` and `trades` records with the same keys the composites use
   (`client/src/buildGuide/rates/composites.ts`), and set `currency`, `symbol`, `asOf` and `source`.
3. Register the card in `client/src/buildGuide/rates/index.ts` and add the code to `CountryCode` in
   `client/src/buildGuide/types.ts`.
4. Add the label to `COUNTRIES` in `client/src/domain/buildPlan.ts`.

## The optional AI layer

The numbers belong to the engine and to nobody else. The AI layer may only:

- write prose for each phase — sequencing, what to ask the trade for, what to inspect; and
- **suggest** a new price range for a named rate line, with a reason.

It may never change a quantity, invent a price or assert a date. Every suggestion is shown to the
user with its reason and is applied only when the user accepts it; the user can edit or reject it,
and the rates tab keeps their own numbers. What the AI writes is never stored in the project
document — only the user's own decisions are.

The layer is **off by default** and is enabled per deployment:

```bash
# api/.env — both a key for this project and the explicit switch
GEMINI_API_KEY=<a key that belongs to this project>
GUIDE_AI_ENABLED=true
```

With the switch off, `GET /ready` reports `buildGuideAi: false`, the client hides the AI section
entirely, and `POST /api/v1/projects/:id/build-guide/narrative` answers `503
BUILD_GUIDE_AI_UNAVAILABLE`. A key that belongs to another project can never be spent by accident.

The server recomputes the estimate from its own copy of the stored document
(`api/src/modules/build-guide/service.ts`); the client never sends numbers to the model. The reply
is validated against a strict schema before it reaches the user
(`api/src/modules/build-guide/prompt.ts`), and a reply that does not fit is discarded rather than
shown.

Accepting a suggestion goes through `client/src/buildGuide/advice.ts`, which applies it as the
user's own price and nothing else. A suggestion that names a line the card does not have is ignored,
and a reversed or negative range is tidied rather than trusted.

## Exports

- **Print / save as PDF** — a printable sheet with the disclaimer, the budget, the programme, the
  materials and the schedules.
- **CSV** — the cost lines, for a spreadsheet or a quote request.
- **JSON** — the whole estimate, for a second opinion or a comparison later.

## Tests

- `client/tests/buildGuideEstimate.test.ts` — quantities, budget, tiers and programme.
- `client/tests/buildGuideRates.test.ts` — the rate cards and the user's overrides.
- `client/tests/buildGuideExport.test.ts` — the exports carry the disclaimer.
- `client/tests/buildGuideAdvice.test.ts` — a suggestion is applied only when the user accepts it.
- `client/tests/buildGuidePlainLanguage.test.ts` — no internal wall id and no long dash in any output.
- `api/tests/build-guide-contract.test.ts` — the document contract and the patch whitelist.
- `api/tests/build-guide-ai.test.ts` — the prompt, the reply contract and the switched-off route.

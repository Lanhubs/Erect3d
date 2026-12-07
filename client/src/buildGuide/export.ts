import type { Estimate } from './types'
import { DISCLAIMER_FULL, DISCLAIMER_SHORT, DISCLAIMER_TITLE } from './disclaimer'
import { moneyRange, quantity, weeksRange } from './format'

const esc = (value: unknown) =>
  String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')

const table = (columns: string[], rows: (string | number)[][]) =>
  `<table><thead><tr>${columns.map((column) => `<th>${esc(column)}</th>`).join('')}</tr></thead><tbody>${rows
    .map((row) => `<tr>${row.map((cell) => `<td>${esc(cell)}</td>`).join('')}</tr>`)
    .join('')}</tbody></table>`

export type PrintablePlanImage = {
  floorNames: string[]
  sourceName: string
  dataUrl: string
}

export function exportHtml(
  estimate: Estimate,
  planImages: PrintablePlanImage[] = [],
  unavailableFloorNames: string[] = [],
): string {
  const symbol = estimate.card.symbol || estimate.card.currency
  const budget = estimate.budget
    .map(
      (phase) => `<h3>${esc(phase.label)}</h3>
      ${table(
        ['Item', 'Qty', 'Cost range'],
        phase.lines.map((entry) => [
          entry.label,
          quantity(entry.quantity, entry.unit),
          moneyRange(symbol, entry.cost),
        ]),
      )}
      <p class="basis">${esc(phase.lines.map((entry) => `${entry.label}: ${entry.basis}`).join(' · '))}</p>
      <p><b>Subtotal: ${moneyRange(symbol, phase.subtotal)}</b></p>`,
    )
    .join('')
  const programme = table(
    ['Phase', 'Crew', 'Duration'],
    estimate.programme.phases.map((phase) => [phase.label, phase.crew, weeksRange(phase.weeks)]),
  )
  const materials = table(
    ['Material', 'Quantity'],
    estimate.materials.map((entry) => [entry.label, quantity(entry.quantity, entry.unit)]),
  )
  const schedules = estimate.schedules
    .map(
      (entry) =>
        `<h3>${esc(entry.label)}</h3>${table(entry.columns, entry.rows)}${entry.note ? `<p class="basis">${esc(entry.note)}</p>` : ''}`,
    )
    .join('')
  const guide = estimate.guide
    .map(
      (phase) => `<h3>${esc(phase.label)}: ${esc(phase.who)}</h3><ol>${phase.tasks
        .map(
          (task) =>
            `<li>${esc(task.text)}${task.trade && task.trade !== 'you' ? ` <i>(${esc(task.trade)})</i>` : ''}</li>`,
        )
        .join('')}</ol>
      ${phase.verified?.length ? `<p class="basis"><b>Verified from the current model:</b> ${esc(phase.verified.join(' · '))}</p>` : ''}
      ${phase.assumed?.length ? `<p class="basis"><b>Assumed norms:</b> ${esc(phase.assumed.join(' · '))}</p>` : ''}
      <p><b>Check before moving on:</b> ${esc(phase.checks.join(' · '))}</p>
      ${phase.safety?.length ? `<p><b>Safety:</b> ${esc(phase.safety.join(' · '))}</p>` : ''}
      ${phase.verify ? `<p class="warning">${esc(phase.verify)}</p>` : ''}`,
    )
    .join('')
  const model = estimate.interpretedModel
  const modelRooms = model?.floors.flatMap((floor) =>
    floor.rooms.map((room) => [
      floor.name,
      room.name,
      room.category || 'Not classified',
      `${room.area.toFixed(1)} m²`,
    ]),
  )
  const interpretedBuilding = model
    ? `<h2>Interpreted building and floors</h2>
      <p><b>Building:</b> ${esc(model.buildingName)}</p>
      <p class="basis">This breakdown reflects the current model used for the estimate. Unspecified floor heights are not inferred here; room names and areas are shown as modeled.</p>
      ${model.roof ? `<p><b>Roof in current model:</b> ${esc(model.roof.shape)} · ${esc(model.roof.material)} · ${esc(model.roof.pitch)}° pitch</p>` : '<p><b>Roof in current model:</b> Not specified</p>'}
      ${table(
        [
          'Floor',
          'Elevation',
          'Floor-to-floor',
          'Rooms / area',
          'Walls',
          'Doors / windows',
          'Columns / stairs',
        ],
        model.floors.map((floor) => [
          floor.name,
          `${floor.elevation.toFixed(2)} m`,
          floor.floorToFloorHeight === undefined
            ? 'Not specified'
            : `${floor.floorToFloorHeight.toFixed(2)} m`,
          `${floor.rooms.length} / ${floor.roomArea.toFixed(1)} m²`,
          floor.walls,
          `${floor.doors} / ${floor.windows}`,
          `${floor.columns} / ${floor.stairs}`,
        ]),
      )}
      <h3>Rooms in the current model</h3>
      ${modelRooms?.length ? table(['Floor', 'Room', 'Category', 'Area'], modelRooms) : '<p class="basis">No room outlines are currently modeled.</p>'}`
    : `<h2>Interpreted building and floors</h2><p class="basis">This saved guide predates the per-floor model breakdown. Generate a new guide to include the building and floor details used for its estimate.</p>`
  const floorPlanSection = `<h2>Source floor plan images</h2>
    ${
      planImages.length
        ? planImages
            .map(
              (image) => `<figure class="floor-plan">
                <img src="${esc(image.dataUrl)}" alt="Source floor plan for ${esc(image.floorNames.join(', '))}">
                <figcaption>${esc(image.floorNames.join(' · '))} · ${esc(image.sourceName)}</figcaption>
              </figure>`,
            )
            .join('')
        : '<p class="basis">No linked floor plan image is available for this saved guide.</p>'
    }
    ${
      unavailableFloorNames.length
        ? `<p class="warning">Plan image unavailable for: ${esc(unavailableFloorNames.join(', '))}</p>`
        : ''
    }`
  const readiness = estimate.readiness
    .map((check) => `<li class="${check.status}">${esc(check.message)}</li>`)
    .join('')
  return `<!doctype html><html><head><meta charset="utf-8"><title>Build guide: ${esc(estimate.card.country)}</title>
<style>body{font:14px/1.5 Georgia,serif;max-width:860px;margin:24px auto;padding:0 16px;color:#1c1e21}
h1{font-size:22px}h2{border-bottom:1px solid #ccc;padding-bottom:4px;margin-top:28px}
table{border-collapse:collapse;width:100%;font-size:12.5px}th,td{border:1px solid #bbb;padding:4px 7px;text-align:left}
th{background:#f2f0eb}.basis,.note{color:#555;font-size:12px}.warning{color:#8a3b00;font-weight:600}
.disclaimer{background:#f6efe4;border:1px solid #d8c9a7;padding:10px 14px;border-radius:6px}
li.ok{color:#1c5e2e}li.warn{color:#8a3b00}footer{margin-top:28px}
.floor-plan{margin:18px 0;break-inside:avoid}.floor-plan img{display:block;max-width:100%;max-height:75vh;margin:auto;object-fit:contain;border:1px solid #bbb}
.floor-plan figcaption{margin-top:6px;color:#555;font-size:12px}
@media print{.floor-plan{break-inside:avoid-page}}</style></head><body>
<div class="disclaimer"><b>${esc(DISCLAIMER_TITLE)}.</b> ${esc(DISCLAIMER_FULL)}</div>
<h1>Build guide and budget for ${esc(estimate.card.country)}</h1>
<p>${esc(estimate.card.source)} Rates as of ${esc(estimate.card.asOf || 'your own prices')}.</p>
${interpretedBuilding}
${floorPlanSection}
<h2>Check your model first</h2><ul>${readiness}</ul>
<h2>Summary</h2>
${table(
  ['Measure', 'Value'],
  [
    ['Room floor area', `${estimate.summary.floorArea.toFixed(1)} m²`],
    ['Storeys', estimate.summary.storeys],
    ['Roof area', `${estimate.summary.roofArea.toFixed(1)} m²`],
    ['Building works', moneyRange(symbol, estimate.totals.works)],
    ['Fees and permits', moneyRange(symbol, estimate.totals.allowances)],
    ['Contingency', moneyRange(symbol, estimate.totals.contingency)],
    ['Total', moneyRange(symbol, estimate.totals.total)],
    ['Per m² of floor', moneyRange(symbol, estimate.totals.perM2)],
    ['Shell only (to roof)', moneyRange(symbol, estimate.totals.tiers.shell)],
    ['Standard finish total', moneyRange(symbol, estimate.totals.tiers.standard)],
    ['Premium finish total', moneyRange(symbol, estimate.totals.tiers.premium)],
    ['Build duration', weeksRange(estimate.programme.total)],
  ],
)}
<p class="note">${esc(estimate.programme.overlapsNote)}</p>
<h2>Budget by phase</h2>${budget}
<h2>Programme</h2>${programme}
<h2>Materials to buy</h2>${materials}
<h2>How to build it</h2>${guide}
<h2>Model schedules</h2>${schedules}
<footer><b>${esc(DISCLAIMER_TITLE)}.</b> ${esc(DISCLAIMER_FULL)}<br>${esc(DISCLAIMER_SHORT)}</footer>
</body></html>`
}

const csvCell = (value: unknown) => {
  const text = String(value ?? '')
  return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text
}

export function exportCsv(estimate: Estimate): string {
  const symbol = estimate.card.symbol || estimate.card.currency
  const rows: (string | number)[][] = [
    [`"${DISCLAIMER_TITLE}. ${DISCLAIMER_FULL}"`],
    [`Rates: ${estimate.card.source} As of ${estimate.card.asOf || 'your own prices'}`],
    [],
    ['Section', 'Item', 'Quantity', 'Unit', 'Cost low', 'Cost high', 'Basis'],
  ]
  for (const phase of estimate.budget)
    for (const entry of phase.lines)
      rows.push([
        phase.label,
        entry.label,
        entry.quantity,
        entry.unit,
        `${symbol}${Math.round(entry.cost.low)}`,
        `${symbol}${Math.round(entry.cost.high)}`,
        entry.basis,
      ])
  rows.push(
    [],
    [
      'TOTAL',
      '',
      '',
      '',
      Math.round(estimate.totals.total.low),
      Math.round(estimate.totals.total.high),
      'Indicative range, not a quotation',
    ],
  )
  return rows.map((row) => row.map(csvCell).join(',')).join('\n')
}

export function exportJson(estimate: Estimate): string {
  return JSON.stringify(
    {
      disclaimer: { title: DISCLAIMER_TITLE, text: DISCLAIMER_FULL, short: DISCLAIMER_SHORT },
      generatedAt: new Date().toISOString(),
      card: estimate.card,
      readiness: estimate.readiness,
      interpretedModel: estimate.interpretedModel,
      summary: estimate.summary,
      totals: estimate.totals,
      budget: estimate.budget,
      programme: estimate.programme,
      materials: estimate.materials,
      guide: estimate.guide,
      schedules: estimate.schedules,
    },
    null,
    2,
  )
}

export const summaryLine = (estimate: Estimate) => {
  const symbol = estimate.card.symbol || estimate.card.currency
  return `${estimate.summary.floorArea.toFixed(0)} m² · ${moneyRange(symbol, estimate.totals.total)} · ${weeksRange(estimate.programme.total)}`
}

import type { Building } from '../domain/types'
import type { ReadinessCheck } from './types'
import type { Takeoff } from './takeoff'

/** Data-quality warnings shown before the user spends money on these numbers. */
export function readiness(building: Building, t: Takeoff): ReadinessCheck[] {
  const checks: ReadinessCheck[] = []
  const ground = building.levels[0]
  const calibration = ground?.calibration
  if (!calibration)
    checks.push({
      id: 'calibration',
      status: 'warn',
      message:
        'This floor plan has no scale calibration. Every dimension, quantity and price inherits the drawing’s uncertainty.',
    })
  else if (calibration.method !== 'manual')
    checks.push({
      id: 'calibration',
      status: 'warn',
      message: `Scale was estimated automatically (${calibration.basis ?? 'drawing features'}). Verify one known dimension before you trust the quantities.`,
    })
  else checks.push({ id: 'calibration', status: 'ok', message: 'Plan scale was calibrated by hand.' })

  if (t.wallArea <= 0)
    checks.push({
      id: 'walls',
      status: 'warn',
      message: 'The model has no walls yet, so nothing can be priced.',
    })
  else
    checks.push({
      id: 'walls',
      status: 'ok',
      message: `${t.walls.length} walls across ${t.storeys} storey(s).`,
    })

  if (t.roofArea <= 0)
    checks.push({
      id: 'roof',
      status: 'warn',
      message: 'No roof in the model. Roof costs are missing from this estimate.',
    })
  else
    checks.push({ id: 'roof', status: 'ok', message: `${t.roofShape} roof of ${t.roofArea.toFixed(0)} m².` })

  if (t.doors + t.windows === 0)
    checks.push({
      id: 'openings',
      status: 'warn',
      message: 'No doors or windows in the model. Opening costs are estimates from the room count alone.',
    })

  if (t.bathrooms + t.kitchens === 0)
    checks.push({
      id: 'services',
      status: 'warn',
      message:
        'No room is named bathroom, toilet or kitchen. Plumbing points are a rough allowance; rename your rooms for a better estimate.',
    })
  else
    checks.push({
      id: 'services',
      status: 'ok',
      message: `${t.bathrooms} wet room(s) and ${t.kitchens} kitchen(s) drive the plumbing estimate.`,
    })

  if (t.storeys > 1)
    checks.push({
      id: 'structure',
      status: 'warn',
      message: 'Multi-storey buildings need structural design beyond the rule-of-thumb sizes in this guide.',
    })

  if (t.floorArea < 15)
    checks.push({
      id: 'size',
      status: 'warn',
      message: 'The model is very small. Per-square-metre figures become unreliable below about 15 m².',
    })
  return checks
}

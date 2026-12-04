import type { BudgetPhase } from '../types'
import { combine, lab, mat, screedTilePerM2 } from '../rates/composites'
import * as a from '../assumptions'
import { line, phase, type CostContext } from './shared'

/** Doors, windows, services and finishes — the part a client can change. */
export function fitoutPhases(ctx: CostContext): BudgetPhase[] {
  const { t, m, card, plan, site } = ctx
  const openings = phase('openings', 'Doors and windows', [
    line(
      'Doors: leaf, frame, ironmongery, hanging',
      'door',
      m.doors,
      site(
        combine([
          { rate: mat(card, 'doorLeaf'), qty: 1 },
          { rate: lab(card, 'doorInstall'), qty: 1 },
        ]),
        true,
      ),
      `${t.doors} door(s) in the model`,
      true,
    ),
    line(
      'Windows: glazed frames and fixing',
      'm²',
      m.windowArea,
      site(
        combine([
          { rate: mat(card, 'windowAluminiumM2'), qty: 1 },
          { rate: lab(card, 'windowInstallM2'), qty: 1 },
        ]),
        true,
      ),
      'aluminium frames, clear glazing',
      true,
    ),
  ])
  const services = phase('services', 'Electrical and plumbing', [
    line(
      'Electrical points wired',
      'point',
      m.electricalPoints,
      site(
        combine([
          { rate: mat(card, 'wiringPoint'), qty: 1 },
          { rate: lab(card, 'wiringLabourPoint'), qty: 1 },
        ]),
        true,
      ),
      '3 per room plus kitchen, bathroom and outside lights',
      true,
    ),
    line(
      'Plumbing points installed',
      'point',
      m.plumbingPoints,
      site(
        combine([
          { rate: mat(card, 'plumbingPoint'), qty: 1 },
          { rate: lab(card, 'plumbingLabourPoint'), qty: 1 },
        ]),
        true,
      ),
      `${t.bathrooms} wet room(s), ${t.kitchens} kitchen(s)`,
      true,
    ),
    line(
      'Septic tank and soakaway',
      'system',
      m.septic,
      site(mat(card, 'septicSystem')),
      'one system for the building',
    ),
    line(
      'Water tanks (1000 L)',
      'tank',
      m.tanks,
      site(mat(card, 'waterTank1000')),
      plan.mains === 'none' ? 'no mains water assumed' : 'storage and pressure reserve',
    ),
  ])
  const finishes = phase('finishes', 'Finishes', [
    line(
      'Floor screed and tiles',
      'm²',
      t.floorArea,
      site(screedTilePerM2(card), true),
      'room floor area from the model',
      true,
    ),
    line(
      'Paint walls and ceiling, 3 coats',
      'm²',
      m.plasterArea + t.floorArea,
      site(
        combine([
          { rate: mat(card, 'paintLitre'), qty: a.PAINT_COATS / a.PAINT_M2_PER_LITRE_PER_COAT },
          { rate: lab(card, 'paintLabourM2'), qty: 1 },
        ]),
        true,
      ),
      'emulsion paint',
      true,
    ),
    line(
      'Suspended ceiling, installed',
      'm²',
      m.ceiling,
      site(lab(card, 'ceilingM2'), true),
      'PVC or plasterboard tiles',
      true,
    ),
  ])
  return [openings, services, finishes]
}

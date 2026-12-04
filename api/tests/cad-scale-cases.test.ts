import { expect, test } from 'bun:test'
import { annotatedRatio, resolveScale } from '../src/modules/cad/scale'

const walls = Array.from({ length: 8 }, () => 200)
const doors = [900, 900, 900]

test('C1: the unit the drawing declares is exact', () => {
  const reading = resolveScale({
    header: { $INSUNITS: 4 },
    texts: [],
    wallThicknesses: [],
    openingWidths: [],
    extent: 10000,
  })
  expect(reading.units).toBe('mm')
  expect(reading.unitsOrigin).toBe('header')
  expect(reading.metresPerUnit).toBe(0.001)
  expect(reading.warnings).toEqual([])
})

test('C2: a drawing that declares no unit is measured from its own walls and openings', () => {
  const reading = resolveScale({
    header: {},
    texts: [],
    wallThicknesses: walls,
    openingWidths: doors,
    extent: 10000,
  })
  expect(reading.units).toBe('mm')
  expect(reading.unitsOrigin).toBe('inferred')
  expect(reading.metresPerUnit).toBe(0.001)
  expect(reading.warnings).toEqual([])
})

test('C2: a drawing with too few measurements is never given a scale', () => {
  const reading = resolveScale({
    header: {},
    texts: [],
    wallThicknesses: [200],
    openingWidths: [900],
    extent: 10000,
  })
  expect(reading.units).toBe('unknown')
  expect(reading.metresPerUnit).toBeNull()
  expect(reading.warnings).toContain('units-unknown')
})

test('C3: a header that disagrees with the drawing loses to the drawing', () => {
  const reading = resolveScale({
    header: { $INSUNITS: 6 },
    texts: [],
    wallThicknesses: walls,
    openingWidths: doors,
    extent: 10000,
  })
  expect(reading.units).toBe('mm')
  expect(reading.unitsOrigin).toBe('inferred')
  expect(reading.metresPerUnit).toBe(0.001)
  expect(reading.warnings).toContain('units-header-mismatch')
})

test('C25: a stated scale turns the drawing into a plot of a known sheet', () => {
  const reading = resolveScale({
    header: {},
    texts: ['SCALE 1:100'],
    wallThicknesses: [],
    openingWidths: [],
    extent: 29700,
  })
  expect(reading.unitsOrigin).toBe('annotated')
  expect(reading.annotatedScale).toBe(100)
  expect(reading.metresPerUnit).toBe(0.001)
})

test('C25: a scale written as a fraction or with a colon is read the same way', () => {
  expect(annotatedRatio(['SCALE 1:50'])).toBe(50)
  expect(annotatedRatio(['1/100'])).toBe(100)
  expect(annotatedRatio(['no scale on this sheet'])).toBeNull()
})

test('C25: an annotated scale that contradicts the drawing is reported', () => {
  const reading = resolveScale({
    header: {},
    texts: ['1:100'],
    wallThicknesses: walls,
    openingWidths: doors,
    extent: 4200,
  })
  expect(reading.warnings).toContain('annotated-scale-mismatch')
  expect(reading.unitsOrigin).toBe('inferred')
  expect(reading.metresPerUnit).toBe(0.001)
})

test('C25: a stated scale on a drawing that states nothing else reads the unit from the sheet', () => {
  const reading = resolveScale({
    header: {},
    texts: ['SCALE 1:100'],
    wallThicknesses: [],
    openingWidths: [],
    extent: 10000,
  })
  expect(reading.unitsOrigin).toBe('annotated')
  expect(reading.metresPerUnit).toBe(0.001)
})

test('C25: a stated scale that no sheet can hold leaves the scale open', () => {
  const reading = resolveScale({
    header: {},
    texts: ['1:1'],
    wallThicknesses: [],
    openingWidths: [],
    extent: 10000,
  })
  expect(reading.annotatedScale).toBe(1)
  expect(reading.metresPerUnit).toBeNull()
  expect(reading.warnings).toContain('annotated-scale-only')
})

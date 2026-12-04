import { expect, test } from 'bun:test'
import { scanDashedLines } from '../src/workers/dashedLines'

test('regular dash runs become uncertain source-line evidence without forming walls', () => {
  const width = 500,
    height = 500,
    mask = new Uint8Array(width * height)
  for (let start = 80; start < 320; start += 24)
    for (let x = start; x < start + 14; x++) mask[250 * width + x] = 1

  const lines = scanDashedLines(mask, width, height)

  expect(lines).toHaveLength(1)
  expect(lines[0]).toMatchObject({ x1: 80, y1: 250, x2: 309, y2: 250, dashCount: 10 })
})

test('irregular dash spacing is not treated as an architectural line pattern', () => {
  const width = 500,
    height = 500,
    mask = new Uint8Array(width * height)
  for (const start of [80, 104, 141, 170, 214])
    for (let x = start; x < start + 14; x++) mask[250 * width + x] = 1

  expect(scanDashedLines(mask, width, height)).toHaveLength(0)
})

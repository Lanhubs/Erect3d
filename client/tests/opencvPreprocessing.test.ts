import { expect, test } from 'bun:test'
import { preparePlan } from '../src/workers/opencv'

function opaqueImage(width: number, height: number, gray: number) {
  const pixels = new Uint8ClampedArray(width * height * 4)
  for (let index = 0; index < pixels.length; index += 4) {
    pixels[index] = pixels[index + 1] = pixels[index + 2] = gray
    pixels[index + 3] = 255
  }
  return pixels
}

function setGray(pixels: Uint8ClampedArray, width: number, x: number, y: number, gray: number) {
  const index = (y * width + x) * 4
  pixels[index] = pixels[index + 1] = pixels[index + 2] = gray
  pixels[index + 3] = 255
}

test('fine mask retains one-pixel lines across uneven illumination without flooding dark regions', async () => {
  const width = 180,
    height = 100
  const pixels = opaqueImage(width, height, 255)
  const illumination = (x: number) => Math.round(70 + (155 * x) / (width - 1))
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) setGray(pixels, width, x, y, illumination(x))
  for (let y = 15; y < 85; y++) for (const x of [45, 135]) setGray(pixels, width, x, y, illumination(x) - 90)

  const { structural, fine } = await preparePlan(pixels, width, height)

  // Global Otsu still drives the structural mask and floods this dark side.
  expect(structural[50 * width + 20]).toBe(1)
  for (const x of [45, 135]) for (let y = 15; y < 85; y++) expect(fine[y * width + x]).toBe(1)
  for (const x of [20, 90, 160]) expect(fine[50 * width + x]).toBe(0)
  expect(fine.reduce((count, value) => count + value, 0)).toBe(140)
})

test('adaptive fine and structural masks keep transparent margins white', async () => {
  const width = 96,
    height = 80,
    margin = 8
  const pixels = new Uint8ClampedArray(width * height * 4)
  for (let y = margin; y < height - margin; y++)
    for (let x = margin; x < width - margin; x++) setGray(pixels, width, x, y, 100 + x)
  for (let y = 16; y < 64; y++) setGray(pixels, width, 48, y, 20)

  const { structural, fine } = await preparePlan(pixels, width, height)

  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++)
      if (x < margin || x >= width - margin || y < margin || y >= height - margin) {
        expect(fine[y * width + x]).toBe(0)
        expect(structural[y * width + x]).toBe(0)
      }
})

test('uniform images retain Otsu results, including transparent white and tiny inputs', async () => {
  for (const gray of [0, 1, 128, 255]) {
    const { structural, fine } = await preparePlan(opaqueImage(12, 12, gray), 12, 12)
    const expected = gray === 0 ? 1 : 0
    expect(fine.every((value) => value === expected)).toBe(true)
    expect(structural.every((value) => value === expected)).toBe(true)
  }

  const transparent = await preparePlan(new Uint8ClampedArray(4), 1, 1)
  expect(Array.from(transparent.fine)).toEqual([0])
  expect(Array.from(transparent.structural)).toEqual([0])
})

test('tiny and degenerate rasters use safe bounds and binary fallback masks', async () => {
  const tiny = opaqueImage(2, 2, 255)
  setGray(tiny, 2, 0, 0, 0)
  const { fine } = await preparePlan(tiny, 2, 2)
  expect(Array.from(fine)).toEqual([1, 0, 0, 0])

  const singleColumn = opaqueImage(1, 7, 255)
  setGray(singleColumn, 1, 0, 3, 0)
  const columnResult = await preparePlan(singleColumn, 1, 7)
  expect(columnResult.fine).toHaveLength(7)
  expect(columnResult.fine[3]).toBe(1)
  expect(columnResult.fine.reduce((count, value) => count + value, 0)).toBe(1)

  const empty = await preparePlan(new Uint8ClampedArray(0), 0, 10)
  expect(empty.fine).toHaveLength(0)
  expect(empty.structural).toHaveLength(0)
})

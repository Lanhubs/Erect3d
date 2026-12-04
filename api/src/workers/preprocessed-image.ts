import sharp from 'sharp'

export async function makePreprocessedImage(
  pixels: Uint8ClampedArray,
  width: number,
  height: number,
) {
  const png = await sharp(Buffer.from(pixels.buffer, pixels.byteOffset, pixels.byteLength), {
    raw: { width, height, channels: 4 },
  })
    .png({ compressionLevel: 9 })
    .toBuffer()
  return png.length <= 5 * 1024 * 1024
    ? { bytes: new Uint8Array(png), mime: 'image/png' }
    : undefined
}

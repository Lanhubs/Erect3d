import sharp from 'sharp'
import type { Candidate } from '../contracts/analysis'
import type { SourceLabel } from '../contracts/source-text'

export async function referenceFloorPlanOverlay(
  image: Uint8Array,
  width: number,
  height: number,
  candidates: Candidate[],
  labels: SourceLabel[],
) {
  const stair = candidates.find((candidate) => candidate.kind === 'stair')
  const line = (candidate: Candidate) => {
    const [start, end] = candidate.points
    return `<line x1="${start.x * width}" y1="${start.y * height}" x2="${end.x * width}" y2="${end.y * height}"/>`
  }
  const svg = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">`,
    '<g fill="none" stroke="#20a4a8" stroke-width="2" opacity="0.7">',
    ...candidates.filter((candidate) => candidate.id.startsWith('cv_wall_')).map(line),
    '</g>',
    '<g fill="none" stroke="#d32f78" stroke-width="5">',
    ...(stair
      ? [
          `<polygon points="${stair.points.map((point) => `${point.x * width},${point.y * height}`).join(' ')}"/>`,
        ]
      : []),
    '</g>',
    '<g fill="none" stroke="#e4a11b" stroke-width="3" stroke-dasharray="9 7">',
    ...candidates.filter((candidate) => candidate.id.startsWith('cv_dash_')).map(line),
    '</g>',
    '<g fill="none" stroke="#f26b38" stroke-width="2">',
    ...labels.map(({ bounds }) => {
      const x = bounds.x * width
      const y = bounds.y * height
      return `<rect x="${x}" y="${y}" width="${bounds.width * width}" height="${bounds.height * height}"/>`
    }),
    '</g>',
    '<g font-family="sans-serif" font-size="24" font-weight="700">',
    '<text x="20" y="34" fill="#087d80">Measured linework</text>',
    '<text x="20" y="64" fill="#b51d61">Stair candidate</text>',
    '<text x="20" y="94" fill="#b47b00">Dashed-line evidence</text>',
    '<text x="20" y="124" fill="#cf4a1a">OCR labels</text>',
    '</g>',
    '</svg>',
  ].join('')
  return sharp(image)
    .composite([{ input: Buffer.from(svg) }])
    .png()
    .toBuffer()
}

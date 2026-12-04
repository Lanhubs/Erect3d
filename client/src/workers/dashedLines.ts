export type DashedLineFeature = {
  x1: number
  y1: number
  x2: number
  y2: number
  dashCount: number
}

export function scanDashedLines(mask: Uint8Array, width: number, height: number): DashedLineFeature[] {
  const found: DashedLineFeature[] = [],
    size = Math.min(width, height),
    minimumDash = Math.max(2, Math.round(size * 0.002)),
    maximumDash = Math.max(16, Math.round(size * 0.025)),
    maximumLength = size * 0.55,
    minimumLength = size * 0.08

  for (const horizontal of [true, false]) {
    const fixedCount = horizontal ? height : width,
      span = horizontal ? width : height
    for (let fixed = 0; fixed < fixedCount; fixed++) {
      const runs: { start: number; end: number }[] = [],
        consumed = new Set<number>()
      let start = -1
      for (let along = 0; along <= span; along++) {
        const ink =
          along < span && mask[horizontal ? fixed * width + along : along * width + fixed] > 0
        if (ink) {
          if (start < 0) start = along
          continue
        }
        if (start >= 0) {
          if (along - start >= minimumDash && along - start <= maximumDash)
            runs.push({ start, end: along - 1 })
          start = -1
        }
      }

      for (let first = 0; first < runs.length - 2; first++) {
        if (consumed.has(first)) continue
        const group = [runs[first]]
        const groupIndices = [first]
        for (let next = first + 1; next < runs.length; next++) {
          const previous = group[group.length - 1],
            gap = runs[next].start - previous.end - 1,
            dash = runs[next].end - runs[next].start + 1,
            priorDash = previous.end - previous.start + 1
          if (gap > maximumDash || dash > priorDash * 1.75 || dash < priorDash * 0.55) break
          if (gap < Math.max(1, minimumDash * 0.35)) continue
          group.push(runs[next])
          groupIndices.push(next)
        }
        if (group.length < 3) continue
        const x1 = horizontal ? group[0].start : fixed,
          y1 = horizontal ? fixed : group[0].start,
          x2 = horizontal ? group[group.length - 1].end : fixed,
          y2 = horizontal ? fixed : group[group.length - 1].end
        if (x2 - x1 + y2 - y1 < minimumLength || x2 - x1 + y2 - y1 > maximumLength) continue
        const gaps = group.slice(1).map((run, index) => run.start - group[index].end - 1),
          medianGap = [...gaps].sort((a, b) => a - b)[Math.floor(gaps.length / 2)]
        if (gaps.some((gap) => Math.abs(gap - medianGap) > Math.max(2, medianGap * 0.8))) continue
        if (
          found.some(
            (line) =>
              Math.abs(line.x1 - x1) <= 3 &&
              Math.abs(line.y1 - y1) <= 3 &&
              Math.abs(line.x2 - x2) <= 3 &&
              Math.abs(line.y2 - y2) <= 3,
          )
        )
          continue
        found.push({ x1, y1, x2, y2, dashCount: group.length })
        groupIndices.forEach((index) => consumed.add(index))
      }
    }
  }
  return found.sort((a, b) => b.dashCount - a.dashCount).slice(0, 200)
}

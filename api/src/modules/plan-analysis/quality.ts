import type { Candidate, Intelligence } from '../../contracts/analysis'
import type { Project } from '../../contracts/project'
import { furnitureTypes } from '../../../../client/src/furniture/types'
import { sourceCoverage } from './source-coverage'
import { openingCoverage } from './opening-coverage'
import { fixtureCoverage } from './fixture-coverage'
import { labelCoverage } from './label-coverage'
import { spaceCoverage } from './space-coverage'
import { vectorConflictIssues } from './vector-reading'
import { polygonOverlapDepth } from '../../../../client/src/furniture/validation'
import { wallLength } from '../../../../client/src/geometry/math'
export type ModelQuality = {
  status: 'ready' | 'needs-review' | 'blocked'
  issues: {
    code: string
    severity: 'warning' | 'error'
    message: string
    candidateId?: string
    sourceRegion?: { x: number; y: number; width: number; height: number }
  }[]
}
export function modelQuality(
  proposal: Intelligence,
  project?: Project,
  levelId?: string,
  manualScale = false,
  dimensions?: { width: number; height: number },
  reviewFixtures = false,
): ModelQuality {
  const issues: ModelQuality['issues'] = []
  issues.push(...labelCoverage(proposal, dimensions))
  issues.push(...vectorConflictIssues(proposal))
  const add = (code: string, message: string, candidateId?: string) =>
    issues.push({ code, severity: 'warning', message, candidateId })
  const unknown = proposal.candidates.filter((item) => item.kind === 'unknown').length
  for (const system of proposal.architecturalRequirements?.systems || [])
    if (
      system.kind === 'typical-floors' &&
      (!system.layoutEvidence?.matchesTemplate ||
        system.layoutEvidence.levelNames.length < system.parameters.count)
    )
      add(
        'REPEATED_LAYOUT_UNVERIFIED',
        'Floor labels establish storeys, not matching layouts. This repetition stays an optional proposal until the template match is established.',
      )
  if (unknown) add('UNCLASSIFIED', `${unknown} source measurements need interpretation before inclusion.`)
  for (const item of proposal.candidates) {
    if (item.kind === 'unknown') continue
    if (item.kind === 'passage' && !item.wallId)
      add(
        'OPEN_CIRCULATION',
        'This circulation route has no enclosing wall and remains open. Its source guide is retained.',
        item.id,
      )
    if (
      item.kind === 'furniture' &&
      !furnitureTypes.some((type) => type === item.furnitureType && type !== 'unknown')
    )
      add(
        'UNSUPPORTED_FIXTURE',
        'Choose a supported editable asset for this fixture; its source detection is retained.',
        item.id,
      )
    if (item.confidence < 0.5)
      add('UNCERTAIN_GEOMETRY', 'Verify this geometry against the source; confidence is low.', item.id)
    if (item.kind === 'stair' && !item.targetLevelId)
      add('STAIR_CONNECTION', 'A stair footprint is a guide until its upper floor is confirmed.', item.id)
    if (item.kind === 'stair' && item.points.length < 3)
      add(
        'INCOMPLETE_STAIR_GUIDE',
        'This stair detection has no footprint polygon. Its source evidence is retained without erecting a stair.',
        item.id,
      )
  }
  const level = project?.buildings.flatMap((item) => item.levels).find((item) => item.id === levelId)
  if (
    !manualScale &&
    level?.calibration?.method !== 'manual' &&
    proposal.understanding?.scale?.origin !== 'annotated'
  )
    add(
      'PROVISIONAL_SCALE',
      'No readable absolute dimension was established. Scale remains an estimate unless you supply a known measurement.',
    )
  if (level && !level.doors.length)
    add('NO_DOORS', 'No door was established; review entrances before accepting the house.')
  if (level && !level.windows.length)
    add('NO_WINDOWS', 'No window was established; check the source for frames and glazing.')
  if (level && !level.rooms.length)
    add(
      'NO_ROOMS',
      'The wall network has no enclosed spaces. Review joins or room polygons before accepting.',
    )
  if (level) {
    if (!level.walls.length && proposal.candidates.some((candidate) => candidate.kind === 'wall'))
      issues.push({
        code: 'NO_WALLS',
        severity: 'error',
        message: 'The compiled floor has no walls although wall candidates were selected.',
      })
    const seen = new Map<string, string>()
    for (const wall of level.walls) {
      const endpoints = [
        `${wall.start.x.toFixed(3)}:${wall.start.z.toFixed(3)}`,
        `${wall.end.x.toFixed(3)}:${wall.end.z.toFixed(3)}`,
      ].sort()
      const key = `${endpoints.join('|')}|${wall.thickness.toFixed(3)}|${wallLength(wall).toFixed(3)}`
      if (seen.has(key))
        issues.push({
          code: 'DUPLICATE_WALL',
          severity: 'error',
          candidateId: wall.id,
          message: `Wall ${wall.id} duplicates ${seen.get(key)} at the same span and thickness.`,
        })
      else seen.set(key, wall.id)
    }
    for (let i = 0; i < level.rooms.length; i++)
      for (let j = i + 1; j < level.rooms.length; j++)
        if (polygonOverlapDepth(level.rooms[i].polygon, level.rooms[j].polygon) > 0.05)
          add(
            'ROOM_OVERLAP',
            `Rooms ${level.rooms[i].id} and ${level.rooms[j].id} overlap and may produce duplicate floor finishes.`,
            level.rooms[j].id,
          )
    issues.push(...spaceCoverage(level, dimensions))
  }
  if (project && levelId)
    issues.push(...sourceCoverage(proposal, project, levelId, manualScale ? undefined : dimensions))
  if (project && levelId) issues.push(...openingCoverage(proposal, project, levelId, dimensions))
  if (project && levelId && reviewFixtures) issues.push(...fixtureCoverage(project, levelId))
  return {
    status: issues.some((issue) => issue.severity === 'error')
      ? 'blocked'
      : issues.length
        ? 'needs-review'
        : 'ready',
    issues: issues
      .toSorted((a, b) => Number(b.severity === 'error') - Number(a.severity === 'error'))
      .slice(0, 100),
  }
}
export function withQualityIssues(quality: ModelQuality, additional: ModelQuality['issues']): ModelQuality {
  const issues = [...additional, ...quality.issues]
    .toSorted((a, b) => Number(b.severity === 'error') - Number(a.severity === 'error'))
    .slice(0, 100)
  return {
    status: issues.some((issue) => issue.severity === 'error')
      ? 'blocked'
      : issues.length
        ? 'needs-review'
        : 'ready',
    issues,
  }
}

export const buildableCandidates = (candidates: Candidate[]) =>
  candidates.filter(
    (item) =>
      item.kind !== 'unknown' &&
      (item.kind !== 'stair' || item.points.length >= 3) &&
      (item.kind !== 'passage' || item.wallId) &&
      (item.kind !== 'furniture' ||
        furnitureTypes.some((type) => type === item.furnitureType && type !== 'unknown')),
  )

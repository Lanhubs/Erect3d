import type { Candidate } from '../../contracts/analysis'

/**
 * The walls the model may reference by number. A measured stroke is addressed by its index in the
 * compact measurement list; a vector wall is addressed by its own id, so the two never share a
 * reference space.
 */
export const isMeasuredWall = (candidate: Candidate) =>
  candidate.kind === 'wall' && candidate.id.startsWith('cv_')

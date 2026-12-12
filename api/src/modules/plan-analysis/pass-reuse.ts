export function isReusableAnalysisPass(pass: string, proposal: unknown) {
  if (pass.startsWith('validated-model-repair')) return false
  if (pass !== 'reconstruct-model') return true
  if (!proposal || typeof proposal !== 'object' || !('candidates' in proposal)) return false
  const { candidates } = proposal
  return (
    Array.isArray(candidates) &&
    candidates.some(
      (candidate) =>
        candidate !== null &&
        typeof candidate === 'object' &&
        'kind' in candidate &&
        candidate.kind === 'wall',
    )
  )
}

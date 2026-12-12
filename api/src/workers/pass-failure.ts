const optionalPasses = new Set(['source-architectural-interpretation', 'architecture-completion'])

export function isOptionalAnalysisPass(pass: string) {
  return pass.startsWith('native-measurement-audit') || optionalPasses.has(pass)
}

export function canRetainCompletedStructure(pass: string, signal: AbortSignal) {
  if (!isOptionalAnalysisPass(pass)) return false
  // Provider/network/schema failures and timeout aborts are recoverable for an
  // optional review. An explicit user cancellation or lost worker lease is not.
  return !signal.aborted || signal.reason?.name === 'TimeoutError'
}

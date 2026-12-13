import { convertProposal } from './convertProposal'
export { imageToWorld } from './convertProposal'

/**
 * Backward-compatible entry point for the former experimental converter.
 * Reconstruction uses one canonical implementation so preview and acceptance
 * cannot diverge through separate wall, room, and opening rules.
 */
export function convertProposalImproved(...args: Parameters<typeof convertProposal>) {
  const result = convertProposal(...args)
  return { ...result, improvements: undefined }
}

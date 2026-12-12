import type { Candidate, AnalysisJob, Intelligence } from '../contracts/analysis'
import type { PlanIntelligenceProvider } from '../modules/ai/provider'
import { enhanceProposal } from '../modules/ai/enhancement'
import { reconcile } from '../modules/ai/reconcile'
import { classifiedMeasurements } from './source-measurements'
import { alignOpeningHosts, normalizeSourceOpenings } from './opening-hosts'
import { sourceEnvelope } from './source-envelope'
import { implyMissingDoors } from './imply-doors'
import { implyRoomFurniture } from './imply-furniture'
import { auditSourceFurniture } from './furniture-audit'

const BATHROOM_RE = /\b(bath|wc|toilet|powder|restroom)\b/i

export async function buildFinalProposal({
  input,
  proposals,
  backend,
  rebuilding,
  asset,
  provider,
  model,
  measurements,
  metresPerPixel,
  auditBaseline,
  bytes,
  prepared,
}: {
  input: AnalysisJob
  proposals: Intelligence[]
  backend: boolean
  rebuilding: boolean
  asset: { metadata: { width: number; height: number } }
  provider?: PlanIntelligenceProvider
  model?: string
  measurements?: { candidates?: Candidate[] }
  metresPerPixel: number
  auditBaseline?: Intelligence
  bytes: Uint8Array
  prepared?: { bytes: Uint8Array; mime: string }
}) {
  const reconciled = reconcile(
    backend
      ? [
          ...(auditBaseline?.candidates || []),
          ...classifiedMeasurements(measurements?.candidates || [], proposals, asset.metadata),
        ]
      : input.options.purpose === 'enhance'
        ? []
        : input.deterministicCandidates,
    proposals,
    input.options.mode,
    {
      width: asset.metadata.width,
      height: asset.metadata.height,
      metresPerPixel,
    },
    rebuilding ? [] : input.context?.candidates,
  )
  let proposal = rebuilding
    ? {
        ...reconciled,
        candidates: reconciled.candidates.map(
          ({ targetId: _targetId, action: _action, confirmedFields: _confirmedFields, ...item }) => item,
        ),
      }
    : enhanceProposal(reconciled, input.context?.candidates || [])
  if (backend && rebuilding) {
    const beforeEnvelope = proposal
    proposal = alignOpeningHosts(
      await sourceEnvelope(proposal, bytes),
      asset.metadata.width,
      asset.metadata.height,
    )
    if (
      beforeEnvelope.candidates.some((item) => item.kind === 'wall') &&
      !proposal.candidates.some((item) => item.kind === 'wall')
    ) {
      proposal = {
        ...beforeEnvelope,
        warnings: [
          ...beforeEnvelope.warnings,
          'Envelope fitting was rejected because it removed every structural wall; review the footprint against the source.',
        ].slice(0, 100),
      }
    }
    // ---- Source-driven opening normalization ---------------------------------
    // The provider frequently returns door swing leaves perpendicular to (or offset from)
    // the host wall, picks the wrong parallel host, or invents openings where the
    // source only shows a window. This pass re-anchors every opening to a real
    // source gap, demotes unsupported ones to reviewable evidence, and restores
    // doors that the interpretation missed entirely.
    if (backend && rebuilding) {
      proposal = await normalizeSourceOpenings(
        proposal,
        bytes,
        asset.metadata.width,
        asset.metadata.height,
        metresPerPixel,
      )
    }

    // ---- Derive bathroom rooms from the architectural boundaries -------------
    // The provider returned bdy_bath1/bdy_bath2 as massing boundaries but no bathroom
    // rooms, so toilets ended up outside any derived room (UNASSIGNED_ENCLOSURE,
    // ROOM_NO_ACCESS). Promote each bathroom boundary to a room candidate.
    if (backend && rebuilding) {
      const bathBoundaries = proposal.candidates.filter(
        (c) =>
          c.kind === 'architectural-boundary' &&
          BATHROOM_RE.test(`${c.label || ''} ${c.roomCategory || ''} ${c.id || ''}`) &&
          c.points.length >= 3,
      )
      const existingRoomIds = new Set(proposal.candidates.filter((c) => c.kind === 'room').map((c) => c.id))
      const addedRooms: Candidate[] = []
      for (const boundary of bathBoundaries) {
        const roomId = `room_${boundary.id.replace(/^bdy_/, '')}`
        if (existingRoomIds.has(roomId)) continue
        addedRooms.push({
          id: roomId,
          kind: 'room',
          origin: 'detected',
          roomCategory: 'bathroom',
          label: boundary.label || `Bathroom ${boundary.id.slice(-1)}`,
          points: boundary.points,
          confidence: Math.min((boundary.confidence || 0.6) + 0.1, 0.9),
          needsReview: true,
          evidence: 'Bathroom boundary promoted to a room so its fixtures are contained.',
          uncertainties: [
            'Derived from the architectural boundary rather than a labelled room; verify against the source.',
          ].slice(0, 20),
        })
      }
      if (addedRooms.length) {
        proposal = {
          ...proposal,
          candidates: [...proposal.candidates, ...addedRooms],
          warnings: [
            ...(proposal.warnings || []),
            `Derived ${addedRooms.length} bathroom room${addedRooms.length === 1 ? '' : 's'} from architectural boundaries; fixtures are now contained.`,
          ].slice(0, 100),
        }
      }
    }

    // ---- Source furniture audit ----------------------------------------------
    // The reconstruction prompt tends to drop dining chairs and small fixtures.
    // Run a focused provider pass that inventories every drawn furniture item so
    // chairs, kitchen counters and bathroom fixtures survive as explicit candidates.
    if (
      backend &&
      rebuilding &&
      provider &&
      metresPerPixel &&
      ['full', 'furniture', 'fixtures'].includes(input.options.mode)
    ) {
      try {
        const audit = await auditSourceFurniture(
          provider,
          prepared?.bytes || bytes,
          prepared?.mime || 'image/jpeg',
          asset.metadata.width,
          asset.metadata.height,
          AbortSignal.timeout(90000),
          model || 'gemini-2.5-pro',
          { metresPerPixel },
        )
        if (audit.candidates.length) {
          const existing = new Set(proposal.candidates.filter((c) => c.kind === 'furniture').map((c) => c.id))
          const added = audit.candidates.filter((c) => !existing.has(c.id))
          if (added.length) {
            proposal = {
              ...proposal,
              candidates: [...proposal.candidates, ...added],
              warnings: [
                ...(proposal.warnings || []),
                `Source furniture audit restored ${added.length} depicted item${added.length === 1 ? '' : 's'} (chairs, counters, fixtures); review containment in derived rooms.`,
              ].slice(0, 100),
            }
          }
        }
      } catch (error) {
        proposal = {
          ...proposal,
          warnings: [
            ...(proposal.warnings || []),
            `Source furniture audit was unavailable (${error instanceof Error ? error.message : String(error)}); the main reconstruction's furniture is retained.`,
          ].slice(0, 100),
        }
      }
    }

    // Faithful reconstruction never invents source-absent openings or furniture.
    // Creative mode may still offer these as inferred design additions.
    if (input.options.designMode === 'creative') {
      proposal = implyMissingDoors(proposal, asset.metadata.width, asset.metadata.height, metresPerPixel)
      if (['full', 'furniture', 'fixtures'].includes(input.options.mode)) {
        proposal = implyRoomFurniture(proposal, asset.metadata.width, asset.metadata.height, metresPerPixel)
      }
    }
  }
  return proposal
}

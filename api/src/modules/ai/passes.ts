export const passInstructions: Record<string, string> = {
  'reconstruct-model':
    'Read the full drawing and native detail crops together and return one complete coherent reconstruction in the compact schema. Trace every source-visible structural perimeter and room partition, including angled/curved walls, connected hosts through door gaps, and small service rooms. Never model court paint, grid circles, callout leaders, stair treads or furniture as walls. Read each region independently: no mirrored guesses, rectangular room-block substitutes, random wings or generic house roof. Use native measurements when supported, but correct their semantic mistakes. Points are [x,y] in full-image normalized coordinates. All opening points run along their declared host wall. Reuse wall IDs consistently. Thickness is a fraction of image width, measured across the wall band. Columns need their actual small footprint, stairs remain source guides when upper levels are unknown. Room labels must be visibly readable. The footprint traces the actual architectural envelope; exclude margins and site-only areas. Scale must quote readable dimensions or explicitly identify an inferred reference. Do not guess arena height, seating tiers or hidden roof structure. Output all arrays, using [] for absent types. Keep warnings short and explicit; no narrative per element. Report what the drawing makes erectable: levelHeights for the levels shown, a roof form with its ridge direction, wallKind so exterior walls read thicker than partitions, opening gaps whose width suits the room they serve, and roomCategory wherever a room function is established. Every value the drawing does not state is an inference and must carry its origin and reason.',
  'native-measurement-audit':
    'Classify ONLY the supplied native cv_edge measurements. Return candidates=[] and one disposition per measured stroke, using its exact allowed ID and a short explicit source reason. Confirm actual structural partitions and wall returns; reject court markings, furniture outlines, dimension chains, grid axes, door leaves, stair treads and duplicate edges. Use defer for ambiguous strokes. Preserve every established referenceGeometry element; do not reject, remove or redraw it. Measurements already represented by a wall body must be rejected as duplicate edges. This is classification, not another whole-building reconstruction. Do not infer symmetrical copies or fabricate curved facade walls from grid arcs.',
  detail:
    'Study the indicated region in the original full-image coordinates, using the native crop to recover fine details. Return ALL clearly visible wall centrelines, their door/window hosts, room boundaries and stair footprints in this region, including short returns and diagonal wings. Reuse prior candidate IDs for overlapping geometry; do not replace detailed room blocks with bounding rectangles or one thick wall. Keep court lines, tier/tread repetition, furniture, annotation and exterior ramps separate from building walls. Classify measured cv_wall IDs with confirm/reject dispositions and explicit visual reasons. Do not infer mirror copies; read the actual region. Leave unreadable symbols unknown.',
  'validated-model-repair':
    'Return ONLY sparse corrections for the exact IDs named in validationIssues and any source-supported host walls those openings need. The server merges those changes into the complete model; do not repeat unchanged candidates, reconstruct the entire floor or redesign vision. Read the original pixels and native crops closely; correct actual wall endpoints and opening gaps at native-pixel precision. Return corrected/missing candidates with exact prior IDs and reject dispositions only for demonstrably false or non-building symbols. Every retained door/window/passage needs two points ALONG an actual retained wallId; fix missing source hosts, never invent a host across open space. Preserve the supplied footprint unless INVALID_FOOTPRINT or OUTSIDE_FOOTPRINT explicitly requires its correction. Exterior ramp/stair guides outside it stay guides, not walls. Keep real partitions and circulation. Use short evidence and warnings. No mesh, no generic boxes, no symmetry guesses.',
  'global-understanding':
    'Identify building type, actual house footprint, circulation, drawing conventions, courtyards and atria. Distinguish house walls from a compound boundary, parking and planted setbacks; the footprint must trace the house envelope, including concave corners. Return understanding and warnings; return no geometry candidates. If a readable dimension exists, report understanding.scale with its two exact normalized endpoints and knownMetres, origin annotated, and the quoted measurement evidence. A plot dimension can calibrate scale but does not define the house footprint. Cross-check room dimensions. Otherwise a clearly labeled inferred scale from a standard door width is permitted; never call it measured. Report the storey height the drawing notes or sections imply in understanding.levelHeights and the roof form the footprint and typology imply in understanding.roofIntent, each with its origin and reason; never invent a height, a pitch or a ridge the source contradicts.',
  structure:
    'Interpret structural walls, columns and open voids. Compare the supplied OpenCV measurements. Keep existing candidate IDs when correcting their geometry. A thick dark band is one wall; nearby parallel lines alone do not prove a band. Keep curved walls as arcs with measured endpoints and radius.',
  openings:
    'Interpret door leaves, swings, double leaves, open passages and window frames. Distinguish entrances from windows using visible evidence. Reference a candidate wallId for each hosted opening. Opening points describe the gap along the wall, never the swung leaf. Set doorStyle, hinge and swing only where supported. Never convert furniture, dimensions or thin door leaves into walls.',
  'rooms-labels':
    'Use the connected wall network to identify room boundaries. Use room names only when literally written in the source; unlabeled rooms get neutral Space N labels. Do not invent living/bedroom functions from unlabeled boxes. Exclude white margins, title blocks, courtyards and open-to-below areas from enclosed rooms. Do not guess area or perimeter; the application measures them.',
  circulation:
    'Identify stair footprints, tread rhythm, direction arrows, landings and ramps. Return stair candidates as guides with uncertain target levels stated explicitly. Do not invent level connections or place floating stairs.',
  fixtures:
    'Identify optional fixtures only, preserving the established structure. Use supported furnitureType values when possible; otherwise return unknown candidates with evidence. Do not reinterpret fixtures as walls.',
  'furniture-fixtures':
    'Identify optional furniture and fixtures. Do not reinterpret furniture outlines as walls. Keep uncertainties for ambiguous objects.',
  consistency:
    'Check the earlier proposals against the whole plan, topology, physical scale and global understanding. Return only warnings and uncertainties; candidates must be empty. Do not add, move or replace geometry in this pass.',
  'model-repair':
    'Audit all supplied AI geometry against the full source and detail crops. Correct missing or disconnected wall joins, wrong thickness, duplicated bands, hosted opening alignment, mislabeled windows/doors and room polygons. Return only changed candidates using their exact prior candidate IDs, missing candidates, and reject dispositions for false candidates. Keep continuous wall hosts across door/window gaps. Do not use currentModel targetId in a fresh rebuild. Preserve real courtyards and thin entrance symbols. No arbitrary boxes or roofs.',
  'architecture-completion':
    'Return designs only, no geometry candidates. Offer two coherent roof alternatives fitting the globally understood building type, plus optional wall finishes and glazing for currentModel entity IDs. Roofs and finishes are inferred/defaulted suggestions, never detected facts. Preserve the actual building footprint/courtyards: do not scatter sections or invent floors. Explain rationale, assumptions and uncertainties. Do not propose generic pitched-house roofing for a stadium/arena. If no reliable design is appropriate, return warnings only. The alternatives must agree with understanding.roofIntent and understanding.levelHeights when the reading established them, and a finish must suit the wallKind or roomCategory already recorded for that entity. State every pitch, overhang and material assumption in the rationale and in the uncertainties.',
}
passInstructions['validated-model-repair'] +=
  ' For ARCHITECTURE_OWNER_REQUIRED, return architecturalRequirements with a correctly dimensioned, evidenced system referencing EACH named boundaryId. A stair outline belongs to kind=stair, not an unowned architectural-boundary. Preserve existing system IDs and exact boundaries. If dimensions or connections are unavailable, explicitly correct the candidate to unknown with its source evidence; never invent a plinth or mass as a substitute. For OUTSIDE_SOURCE_REGION, reject only genuinely out-of-region geometry using its exact candidate ID; do not move it into the selected floor. Return an empty systems array only if no architecture is established.'
passInstructions['validated-model-repair'] +=
  ' For INVALID_FOOTPRINT or OUTSIDE_FOOTPRINT, inspect the entire exterior envelope and return a corrected understanding.footprint when the prior outline cuts through real interior space or crosses itself. A stair enclosure inside a foyer is not an exterior courtyard. Keep true site margins and open courtyards outside the building. For coverage issues, inspect every named room and facade, returning every clearly depicted missing entrance and window, not just one token example.'
export function analysisPasses(
  mode: string,
  complex: boolean,
  architectureCompletion = false,
  backend = false,
  direct = false,
) {
  if (backend && direct)
    return ['reconstruct-model', ...(architectureCompletion ? ['architecture-completion'] : [])]
  const passes = ['global-understanding', 'structure', 'openings']
  if (backend && complex) passes.push('detail-1', 'detail-2', 'detail-3', 'detail-4')
  if (mode !== 'structure') passes.push('rooms-labels', 'circulation')
  if (['fixtures', 'furniture', 'full'].includes(mode))
    passes.push(mode === 'fixtures' ? 'fixtures' : 'furniture-fixtures')
  if (backend) passes.push('model-repair')
  if (backend && complex)
    passes.push(
      'native-measurement-audit-1',
      'native-measurement-audit-2',
      'native-measurement-audit-3',
      'native-measurement-audit-4',
    )
  if (backend || complex || mode !== 'structure') passes.push('consistency')
  if (architectureCompletion) passes.push('architecture-completion')
  return passes
}

import { normalizeArchitecturalWire } from './architectural-wire'

const LINEAR_CATEGORIES = new Set(['wall', 'opening', 'railing', 'boundary', 'circulation', 'overhead-cover'])
const AREA_CATEGORIES = new Set(['room', 'void', 'deck', 'patio', 'balcony', 'veranda', 'stair'])
const OUTDOOR_CATEGORIES = new Set(['deck', 'patio', 'balcony', 'veranda'])
const ID_PATTERN = /^[a-zA-Z0-9][a-zA-Z0-9:_-]{0,79}$/

function clamp01(value: number) {
  return Math.min(1, Math.max(0, value))
}

function uniqueStrings(values: unknown, predicate?: (item: string) => boolean): string[] {
  if (!Array.isArray(values)) return []
  const out: string[] = []
  const seen = new Set<string>()
  for (const item of values) {
    if (typeof item !== 'string' || !item || seen.has(item)) continue
    if (predicate && !predicate(item)) continue
    seen.add(item)
    out.push(item)
  }
  return out
}

function containsBounds(parent: Record<string, any>, child: Record<string, any>) {
  const pb = parent.sourceBounds,
    cb = child.sourceBounds
  if (!pb || !cb) return false
  return (
    pb.x <= cb.x + 0.002 &&
    pb.y <= cb.y + 0.002 &&
    pb.x + pb.width >= cb.x + cb.width - 0.002 &&
    pb.y + pb.height >= cb.y + cb.height - 0.002
  )
}

type EvidenceContext = {
  sourceIds?: Set<string>
  candidateKinds?: Map<string, string>
  systems?: Map<string, { kind: string; profile?: string; boundaryId?: string }>
  inventory?: Array<Record<string, any>>
}

function expectedCandidateKinds(category: string): string[] {
  switch (category) {
    case 'wall':
      return ['wall']
    case 'opening':
      return ['door', 'window', 'passage']
    case 'room':
      return ['room']
    case 'stair':
    case 'landing':
      return ['stair']
    case 'stair-opening':
    case 'void':
      return ['void']
    case 'column':
      return ['column']
    case 'deck':
    case 'patio':
    case 'balcony':
    case 'veranda':
    case 'railing':
    case 'boundary':
      return ['architectural-boundary']
    case 'circulation':
      return ['stair', 'door', 'passage']
    case 'fixture':
      return ['furniture']
    case 'overhead-cover':
      return []
    default:
      return ['unknown']
  }
}

function sanitizeBounds(bounds: unknown, coords: unknown) {
  const b = bounds && typeof bounds === 'object' ? (bounds as Record<string, any>) : undefined
  let x = typeof b?.x === 'number' && Number.isFinite(b.x) ? clamp01(b.x) : 0
  let y = typeof b?.y === 'number' && Number.isFinite(b.y) ? clamp01(b.y) : 0
  let w = typeof b?.width === 'number' && Number.isFinite(b.width) ? Math.max(0, b.width) : 0
  let h = typeof b?.height === 'number' && Number.isFinite(b.height) ? Math.max(0, b.height) : 0
  if (w <= 0 && h <= 0 && Array.isArray(coords) && coords.length) {
    const xs = coords.map((p: any) => clamp01(Number(p?.x) || 0)),
      ys = coords.map((p: any) => clamp01(Number(p?.y) || 0))
    x = Math.min(...xs)
    y = Math.min(...ys)
    w = Math.max(0.002, Math.max(...xs) - x)
    h = Math.max(0.002, Math.max(...ys) - y)
  }
  if (w <= 0 && h <= 0) {
    w = 0.01
    h = 0.01
  }
  w = Math.min(w, 1 - x)
  h = Math.min(h, 1 - y)
  if (w <= 0 && x > 0) {
    x = Math.max(0, x - 0.002)
    w = 0.002
  }
  if (h <= 0 && y > 0) {
    y = Math.max(0, y - 0.002)
    h = 0.002
  }
  return { x, y, width: w, height: h }
}

function validPolygonCoords(coords: unknown) {
  if (!Array.isArray(coords)) return []
  const pts = coords
    .filter((p: any) => p && typeof p.x === 'number' && typeof p.y === 'number')
    .map((p: any) => ({ x: clamp01(p.x), y: clamp01(p.y) }))
    .slice(0, 64)
  const distinct = new Set(pts.map((p) => `${p.x}:${p.y}`))
  const area = Math.abs(
    pts.reduce((sum, p, i) => {
      const n = pts[(i + 1) % pts.length]
      return sum + p.x * n.y - n.x * p.y
    }, 0),
  )
  return distinct.size >= 3 && area >= 1e-8 ? pts : []
}

function normalizeFeatureGeometry(raw: unknown, evidence?: EvidenceContext, isFinalInterpretation = false) {
  if (!raw || typeof raw !== 'object') return raw
  const feature = { ...(raw as Record<string, any>) }
  if (Array.isArray(feature.sourceCoordinates)) {
    feature.sourceCoordinates = feature.sourceCoordinates
      .filter((p: any) => p && typeof p.x === 'number' && typeof p.y === 'number')
      .map((p: any) => ({ x: clamp01(p.x), y: clamp01(p.y) }))
      .slice(0, 256)
  }
  feature.sourceBounds = sanitizeBounds(feature.sourceBounds, feature.sourceCoordinates)
  const bounds = feature.sourceBounds
  const hasBounds = bounds.width > 0 || bounds.height > 0

  if (hasBounds) {
    const x1 = bounds.x,
      y1 = bounds.y,
      x2 = clamp01(bounds.x + bounds.width),
      y2 = clamp01(bounds.y + bounds.height)
    const coords = Array.isArray(feature.sourceCoordinates) ? feature.sourceCoordinates : []
    if (AREA_CATEGORIES.has(feature.category) && coords.length < 3 && x2 > x1 && y2 > y1) {
      feature.sourceCoordinates = [
        { x: x1, y: y1 },
        { x: x2, y: y1 },
        { x: x2, y: y2 },
        { x: x1, y: y2 },
      ]
    } else if (LINEAR_CATEGORIES.has(feature.category) && coords.length < 2) {
      feature.sourceCoordinates = [
        { x: x1, y: y1 },
        { x: x2, y: y2 },
      ]
    } else if (coords.length === 0) {
      feature.sourceCoordinates = [{ x: x1, y: y1 }]
    }
  }

  if (typeof feature.subtype !== 'string' || !feature.subtype.trim())
    feature.subtype = typeof feature.category === 'string' && feature.category ? feature.category : 'feature'
  if (typeof feature.evidence !== 'string' || !feature.evidence.trim())
    feature.evidence = 'Detected in source floor plan.'
  if (typeof feature.levelLabel === 'string' && !feature.levelLabel.trim()) feature.levelLabel = null
  if (
    typeof feature.associatedSpaceFeatureId === 'string' &&
    !ID_PATTERN.test(feature.associatedSpaceFeatureId)
  )
    feature.associatedSpaceFeatureId = null
  if (typeof feature.confidence === 'number') feature.confidence = clamp01(feature.confidence)
  if (typeof feature.orientationDegrees === 'number') {
    feature.orientationDegrees = Number.isFinite(feature.orientationDegrees)
      ? Math.max(-360, Math.min(360, feature.orientationDegrees))
      : null
  }
  if (feature.estimatedDimensions && typeof feature.estimatedDimensions === 'object') {
    const dims = { ...feature.estimatedDimensions }
    for (const k of ['widthMetres', 'depthMetres', 'heightMetres'] as const) {
      dims[k] =
        typeof dims[k] === 'number' && Number.isFinite(dims[k]) && dims[k] > 0 && dims[k] <= 2000
          ? dims[k]
          : null
    }
    feature.estimatedDimensions = dims
  }
  if (Array.isArray(feature.relationships)) {
    feature.relationships = feature.relationships.filter(
      (r: any) =>
        r &&
        typeof r === 'object' &&
        ID_PATTERN.test(r.featureId || '') &&
        typeof r.evidence === 'string' &&
        r.evidence.trim(),
    )
  }
  if (feature.category === 'stair') {
    const st = feature.stair && typeof feature.stair === 'object' ? { ...feature.stair } : {}
    if (!['straight', 'L', 'U', 'spiral', 'switchback', 'other', 'unknown'].includes(st.classification))
      st.classification = 'unknown'
    if (!['ascending', 'descending', 'both', 'unknown'].includes(st.direction)) st.direction = 'unknown'
    if (typeof st.treadCount !== 'number' || st.treadCount <= 0 || !Number.isInteger(st.treadCount))
      st.treadCount =
        typeof st.treadCount === 'number' && st.treadCount > 0 ? Math.round(st.treadCount) : null
    if (
      typeof st.estimatedWidthMetres !== 'number' ||
      st.estimatedWidthMetres <= 0 ||
      st.estimatedWidthMetres > 200
    )
      st.estimatedWidthMetres = null
    if (Array.isArray(st.landingPositions)) {
      st.landingPositions = st.landingPositions
        .map((l: any) => {
          const pts = validPolygonCoords(l?.sourceCoordinates)
          return pts.length >= 3
            ? { sourceCoordinates: pts, sourceBounds: sanitizeBounds(l?.sourceBounds, pts) }
            : null
        })
        .filter(Boolean)
    } else {
      st.landingPositions = []
    }
    if (st.openingBoundary) {
      const pts = validPolygonCoords(st.openingBoundary.sourceCoordinates)
      st.openingBoundary =
        pts.length >= 3
          ? { sourceCoordinates: pts, sourceBounds: sanitizeBounds(st.openingBoundary.sourceBounds, pts) }
          : null
    } else {
      st.openingBoundary = null
    }
    st.connectedLevels = Array.isArray(st.connectedLevels)
      ? st.connectedLevels.filter((c: any) => c && (c.fromLevel || c.toLevel))
      : []
    st.connectionRequirements = Array.isArray(st.connectionRequirements)
      ? st.connectionRequirements.filter((x: unknown) => typeof x === 'string' && x.trim()).slice(0, 20)
      : []
    feature.stair = st
  }
  if (feature.category === 'overhead-cover') {
    const oh = feature.overhead && typeof feature.overhead === 'object' ? { ...feature.overhead } : {}
    if (!['above', 'at', 'below', 'unknown'].includes(oh.relativeFloor)) oh.relativeFloor = 'unknown'
    if (
      typeof oh.estimatedElevationMetres !== 'number' ||
      !Number.isFinite(oh.estimatedElevationMetres) ||
      oh.estimatedElevationMetres < -20 ||
      oh.estimatedElevationMetres > 200
    ) {
      oh.estimatedElevationMetres = null
    }
    oh.supportingFeatureIds = uniqueStrings(oh.supportingFeatureIds, (s) => ID_PATTERN.test(s))
    if (typeof oh.exteriorSpaceFeatureId !== 'string' || !ID_PATTERN.test(oh.exteriorSpaceFeatureId))
      oh.exteriorSpaceFeatureId = null
    feature.overhead = oh
  }
  if (OUTDOOR_CATEGORIES.has(feature.category)) {
    const os =
      feature.outdoorSpace && typeof feature.outdoorSpace === 'object' ? { ...feature.outdoorSpace } : {}
    if (os.boundaryGeometry) {
      const pts = validPolygonCoords(os.boundaryGeometry)
      os.boundaryGeometry = pts.length >= 3 ? pts : null
    } else {
      os.boundaryGeometry = null
    }
    if (
      typeof os.floorElevationMetres !== 'number' ||
      !Number.isFinite(os.floorElevationMetres) ||
      os.floorElevationMetres < -20 ||
      os.floorElevationMetres > 200
    ) {
      os.floorElevationMetres = null
    }
    os.adjacentBuildingFeatureIds = uniqueStrings(os.adjacentBuildingFeatureIds, (s) => ID_PATTERN.test(s))
    os.columnFeatureIds = uniqueStrings(os.columnFeatureIds, (s) => ID_PATTERN.test(s))
    os.overheadProjectionFeatureIds = uniqueStrings(os.overheadProjectionFeatureIds, (s) =>
      ID_PATTERN.test(s),
    )
    const validIndications = new Set(['wall', 'railing', 'curb', 'step', 'line', 'column', 'none', 'unclear'])
    os.boundaryIndications = Array.isArray(os.boundaryIndications)
      ? os.boundaryIndications
          .filter((x: unknown) => typeof x === 'string' && validIndications.has(x))
          .slice(0, 20)
      : []
    if (typeof os.canopyAssociationFeatureId !== 'string' || !ID_PATTERN.test(os.canopyAssociationFeatureId))
      os.canopyAssociationFeatureId = null
    feature.outdoorSpace = os
  }

  feature.sourceEvidenceIds = uniqueStrings(
    feature.sourceEvidenceIds,
    (s) => ID_PATTERN.test(s) && (!evidence?.sourceIds || evidence.sourceIds.has(s)),
  )
  const allowedKinds = expectedCandidateKinds(feature.category)
  feature.representedCandidateIds = uniqueStrings(
    feature.representedCandidateIds,
    (s) =>
      ID_PATTERN.test(s) &&
      (!evidence?.candidateKinds ||
        (evidence.candidateKinds.has(s) && allowedKinds.includes(evidence.candidateKinds.get(s)!))),
  )
  feature.representedSystemIds = uniqueStrings(feature.representedSystemIds, (s) => {
    if (!ID_PATTERN.test(s)) return false
    if (!evidence?.systems) return true
    const system = evidence.systems.get(s)
    if (!system) return false
    if (!system.boundaryId && feature.category !== 'other') return false
    if (system.boundaryId && !feature.sourceEvidenceIds.includes(system.boundaryId)) return false
    if (
      feature.category === 'overhead-cover' &&
      (system.kind !== 'articulation' ||
        !['canopy', 'pergola', 'veranda'].includes(system.profile || '') ||
        !system.boundaryId)
    )
      return false
    return true
  })
  if (isFinalInterpretation && feature.modelCoverage === 'not-assessed') feature.modelCoverage = 'ambiguous'
  if (
    feature.modelCoverage === 'represented' &&
    feature.representedCandidateIds.length === 0 &&
    feature.representedSystemIds.length === 0
  ) {
    feature.modelCoverage = 'ambiguous'
  } else if (feature.modelCoverage === 'missing') {
    feature.representedCandidateIds = []
    feature.representedSystemIds = []
  }

  const notes = Array.isArray(feature.uncertaintyNotes)
    ? feature.uncertaintyNotes.filter((n: unknown) => typeof n === 'string' && n.trim().length > 0)
    : []
  const needsUncertainty =
    feature.interpretationStatus !== 'confirmed' ||
    ['missing', 'ambiguous'].includes(feature.modelCoverage) ||
    (feature.levelLabel == null && feature.associatedSpaceFeatureId == null) ||
    (OUTDOOR_CATEGORIES.has(feature.category) &&
      (!feature.outdoorSpace?.boundaryGeometry || feature.outdoorSpace?.floorElevationMetres == null)) ||
    (feature.category === 'overhead-cover' &&
      (feature.overhead?.relativeFloor === 'unknown' ||
        feature.overhead?.estimatedElevationMetres == null ||
        !feature.overhead?.supportingFeatureIds?.length))
  if (needsUncertainty && notes.length === 0)
    notes.push('Requires review: source representation or dimensions remain unverified.')
  feature.uncertaintyNotes = notes

  return feature
}

function normalizeFeatures(features: unknown, evidence?: EvidenceContext, isFinalInterpretation = false) {
  if (!Array.isArray(features)) return features
  const normalized = features.map((item) => normalizeFeatureGeometry(item, evidence, isFinalInterpretation))
  if (isFinalInterpretation && evidence?.inventory?.length) {
    const presentIds = new Set(
      normalized
        .map((item) => (item && typeof item === 'object' ? (item as any).id : undefined))
        .filter(Boolean),
    )
    for (const invItem of evidence.inventory) {
      if (!invItem || typeof invItem.id !== 'string' || presentIds.has(invItem.id)) continue
      presentIds.add(invItem.id)
      const carried = normalizeFeatureGeometry(
        {
          ...structuredClone(invItem),
          modelCoverage: 'missing',
          representedCandidateIds: [],
          representedSystemIds: [],
          uncertaintyNotes: [
            ...(Array.isArray(invItem.uncertaintyNotes) ? invItem.uncertaintyNotes : []),
            'Requires review: source feature was not matched in the final interpretation pass.',
          ],
        },
        evidence,
        true,
      )
      normalized.push(carried)
    }
  }
  const byId = new Map<string, Record<string, any>>()
  for (const item of normalized) {
    if (item && typeof item === 'object' && typeof (item as any).id === 'string')
      byId.set((item as any).id, item as Record<string, any>)
  }

  return normalized.map((item) => {
    if (!item || typeof item !== 'object') return item
    const feature = item as Record<string, any>
    if (feature.associatedSpaceFeatureId) {
      const space = byId.get(feature.associatedSpaceFeatureId)
      if (
        !space ||
        space.id === feature.id ||
        !['room', 'void', ...OUTDOOR_CATEGORIES].includes(space.category)
      )
        feature.associatedSpaceFeatureId = null
    }
    if (Array.isArray(feature.relationships)) {
      feature.relationships = feature.relationships.filter((rel: any) => {
        const target = rel && typeof rel.featureId === 'string' ? byId.get(rel.featureId) : undefined
        if (!target || target.id === feature.id) return false
        if (rel.relation === 'hosted-by') return feature.category === 'opening' && target.category === 'wall'
        if (rel.relation === 'overhead-of')
          return feature.category === 'overhead-cover' && OUTDOOR_CATEGORIES.has(target.category)
        if (rel.relation === 'contains') return containsBounds(feature, target)
        if (rel.relation === 'contained-by') return containsBounds(target, feature)
        return true
      })
    }
    if (OUTDOOR_CATEGORIES.has(feature.category) && feature.outdoorSpace) {
      const o = { ...feature.outdoorSpace }
      o.columnFeatureIds = uniqueStrings(o.columnFeatureIds, (id) => byId.get(id)?.category === 'column')
      o.adjacentBuildingFeatureIds = uniqueStrings(o.adjacentBuildingFeatureIds, (id) => {
        const cat = byId.get(id)?.category
        return id !== feature.id && Boolean(cat && ['wall', 'boundary', 'other'].includes(cat))
      })
      o.overheadProjectionFeatureIds = uniqueStrings(
        o.overheadProjectionFeatureIds,
        (id) => id !== feature.id && byId.get(id)?.category === 'overhead-cover',
      )
      if (
        o.canopyAssociationFeatureId &&
        byId.get(o.canopyAssociationFeatureId)?.category !== 'overhead-cover'
      )
        o.canopyAssociationFeatureId = null
      feature.outdoorSpace = o
    }
    if (feature.category === 'overhead-cover' && feature.overhead) {
      const ov = { ...feature.overhead }
      ov.supportingFeatureIds = uniqueStrings(
        ov.supportingFeatureIds,
        (id) => id !== feature.id && byId.has(id),
      )
      if (ov.exteriorSpaceFeatureId && !OUTDOOR_CATEGORIES.has(byId.get(ov.exteriorSpaceFeatureId)?.category))
        ov.exteriorSpaceFeatureId = null
      feature.overhead = ov
    }
    return feature
  })
}

function stripNulls(value: unknown): any {
  if (Array.isArray(value)) return value.map(stripNulls)
  if (!value || typeof value !== 'object') return value
  const out: Record<string, any> = {}
  for (const [key, item] of Object.entries(value)) {
    if (item === null || item === undefined) continue
    out[key] = stripNulls(item)
  }
  return out
}

export function normalizeQwenWire(raw: unknown, evidence?: EvidenceContext) {
  const value = normalizeArchitecturalWire(raw)
  if (!value || typeof value !== 'object') return value
  const record = value as Record<string, any>

  if (record.architecturalRequirements && typeof record.architecturalRequirements === 'object') {
    const req = { ...record.architecturalRequirements }
    if (Array.isArray(req.systems)) {
      req.systems = req.systems.map((sys: any) => {
        if (!sys || typeof sys !== 'object') return sys
        const cleaned = stripNulls(sys)
        if (cleaned.parameters && typeof cleaned.parameters === 'object') {
          for (const [k, v] of Object.entries(cleaned.parameters)) {
            if (typeof v === 'string' && v.trim() !== '' && Number.isFinite(Number(v)))
              cleaned.parameters[k] = Number(v)
            if (typeof cleaned.parameters[k] === 'number' && cleaned.parameters[k] <= 0)
              delete cleaned.parameters[k]
          }
          if (cleaned.kind === 'articulation') {
            cleaned.parameters.height ??= 2.7
            cleaned.parameters.depth ??= 1.5
            cleaned.parameters.thickness ??= 0.2
            cleaned.parameters.spacing ??= 3.0
          }
        }
        return cleaned
      })
    }
    record.architecturalRequirements = req
  }

  for (const key of [
    'conventions',
    'circulation',
    'levelHeights',
    'roof',
    'boundaries',
    'scale',
    'walls',
    'openings',
    'windows',
    'rooms',
    'columns',
    'stairs',
    'fixtures',
    'ambiguities',
  ]) {
    if (record[key] === null) delete record[key]
    else if (record[key] !== undefined) record[key] = stripNulls(record[key])
  }

  if (record.roof && typeof record.roof === 'object') {
    if (typeof record.roof.pitchDegrees === 'number') {
      if (record.roof.pitchDegrees < 5) delete record.roof.pitchDegrees
      else if (record.roof.pitchDegrees > 60) record.roof.pitchDegrees = 60
    }
  }
  if (record.scale && !(Number(record.scale.knownMetres) > 0)) delete record.scale

  const understanding = record.understanding
  if (understanding && typeof understanding === 'object') {
    if (understanding.roofIntent && typeof understanding.roofIntent.pitchDegrees === 'number') {
      if (understanding.roofIntent.pitchDegrees < 5) delete understanding.roofIntent.pitchDegrees
      else if (understanding.roofIntent.pitchDegrees > 60) understanding.roofIntent.pitchDegrees = 60
    }
    if (understanding.scale && !(Number(understanding.scale.knownMetres) > 0)) delete understanding.scale
  }

  if (Array.isArray(record.sourceFeatureInventory))
    record.sourceFeatureInventory = normalizeFeatures(record.sourceFeatureInventory, evidence, false)
  if (Array.isArray(record.architecturalFeatures))
    record.architecturalFeatures = normalizeFeatures(record.architecturalFeatures, evidence, true)

  if (Array.isArray(record.labelReadings) && Array.isArray(record.candidates)) {
    const candidateIds = new Set(
      record.candidates
        .filter((c: unknown): c is { id: string } =>
          Boolean(c && typeof c === 'object' && typeof (c as any).id === 'string'),
        )
        .map((c: { id: string }) => c.id),
    )
    const featureMap = new Map<string, string[]>()
    if (Array.isArray(record.architecturalFeatures)) {
      for (const f of record.architecturalFeatures) {
        if (
          f &&
          typeof f === 'object' &&
          typeof f.id === 'string' &&
          Array.isArray(f.representedCandidateIds)
        )
          featureMap.set(
            f.id,
            f.representedCandidateIds.filter((id: string) => candidateIds.has(id)),
          )
      }
    }
    for (const reading of record.labelReadings) {
      if (!reading || typeof reading !== 'object' || !Array.isArray(reading.candidateIds)) continue
      reading.candidateIds = reading.candidateIds.flatMap((id: unknown) => {
        if (typeof id !== 'string') return []
        if (candidateIds.has(id)) return [id]
        const mapped = featureMap.get(id)
        if (mapped?.length) return mapped
        if (id.startsWith('sf_')) {
          const suffix = id.slice(3)
          const match = [`room_${suffix}`, `bdy_${suffix}`, `stair_${suffix}`, `void_${suffix}`].find((cid) =>
            candidateIds.has(cid),
          )
          if (match) return [match]
        }
        return [id]
      })
    }
  }

  // Compact reconstruction payloads use .strict() and must not carry expanded envelope keys
  // (expandReconstruction adds coordinatesVersion, coordinateSystem, needsReview, candidates).
  if (!Array.isArray(record.candidates) && ('walls' in record || 'buildingType' in record)) {
    delete record.coordinatesVersion
    delete record.coordinateSystem
    delete record.needsReview
  }

  return record
}

export const articulationProfiles = [
  'canopy',
  'pergola',
  'fins',
  'colonnade',
  'balcony',
  'veranda',
  'cornice',
  'plinth',
  'parapet',
  'railing',
  'portal',
  'arch',
  'cladding',
] as const
// A polygon boundary is a platform for canopy/balcony/veranda and a perimeter
// run for railing. Other profiles are linear details along their two-point span.
export const articulationFootprintProfiles = new Set<string>([
  'canopy',
  'balcony',
  'veranda',
  'railing',
])
export const architecturalSurfaces = [
  'render',
  'concrete',
  'brick',
  'stone',
  'timber',
  'metal',
  'glass',
] as const
export const originLabels = {
  detected: 'Source-derived',
  inferred: 'Inferred from context',
  'design-proposal': 'Design proposal',
  'user-selected': 'User selected',
} as const

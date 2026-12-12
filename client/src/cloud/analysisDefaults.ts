/**
 * Default analysis settings for better 3D interpretation
 * 
 * Issues identified and addressed:
 * 1. Default mode is 'structure' which skips furniture detection
 * 2. Furniture detection only runs with modes: 'fixtures', 'furniture', or 'full'
 * 3. Strict wall endpoint matching causes valid walls to be skipped
 * 4. Furniture placement requires strict room containment
 */

export const DEFAULT_ANALYSIS_MODE = 'full' as const

export const IMPROVED_ANALYSIS_OPTIONS = {
  mode: 'full' as const,
  engine: 'backend' as const,
  purpose: 'rebuild' as const,
  strategy: 'detailed' as const,
  designMode: 'faithful' as const,
  complex: true,
  architectureCompletion: false,
  cloudConsent: true
}

export const ANALYSIS_MODES = {
  structure: {
    label: 'Structure Only',
    description: 'Detect walls, doors, windows only',
    includesFurniture: false
  },
  rooms: {
    label: 'Rooms',
    description: 'Detect rooms and spaces',
    includesFurniture: false
  },
  fixtures: {
    label: 'Fixtures',
    description: 'Detect bathroom/kitchen fixtures',
    includesFurniture: true
  },
  furniture: {
    label: 'Furniture',
    description: 'Detect all furniture and fixtures',
    includesFurniture: true
  },
  full: {
    label: 'Full Interpretation',
    description: 'Detect everything including furniture',
    includesFurniture: true
  }
} as const

/**
 * Recommended analysis options for realistic 3D interpretation
 * that includes furniture and detailed elements
 */
export function getRecommendedAnalysisOptions(includeFurniture = true) {
  return {
    mode: includeFurniture ? 'full' as const : 'structure' as const,
    engine: 'backend' as const,
    purpose: 'rebuild' as const,
    strategy: 'detailed' as const,
    designMode: 'faithful' as const,
    complex: true,
    architectureCompletion: false,
    cloudConsent: true
  }
}

/**
 * Check if current analysis settings will include furniture detection
 */
export function willIncludeFurniture(mode: string): boolean {
  return ['fixtures', 'furniture', 'full'].includes(mode)
}

/**
 * Get user-friendly description of what will be detected
 */
export function getDetectionDescription(mode: string): string {
  const modeInfo = ANALYSIS_MODES[mode as keyof typeof ANALYSIS_MODES] || ANALYSIS_MODES.structure
  return `${modeInfo.label}: ${modeInfo.description}`
}
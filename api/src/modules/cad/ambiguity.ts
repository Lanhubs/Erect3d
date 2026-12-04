export type VectorAmbiguity = {
  id: string
  question: string
  options: string[]
  chosen: string
  evidence: string
  confidence: number
  /** The elements the question is about, so a reader sees the ambiguity where it belongs. */
  about?: string[]
}

export type AmbiguityInput = {
  question: string
  options: string[]
  chosen: string
  evidence: string
  confidence: number
  about?: string[]
}

const maximumEntries = 100

/**
 * Where a drawing admits more than one reading, the reading that was used is recorded together
 * with the alternatives the evidence allowed, so nothing is chosen quietly.
 */
export class AmbiguityLedger {
  private readonly entries: VectorAmbiguity[] = []
  private sequence = 0
  add(input: AmbiguityInput): VectorAmbiguity {
    const entry: VectorAmbiguity = {
      id: `amb_${++this.sequence}`,
      question: input.question,
      options: input.options.slice(0, 6),
      chosen: input.chosen,
      evidence: input.evidence,
      confidence: Math.max(0, Math.min(1, input.confidence)),
      ...(input.about?.length ? { about: input.about.slice(0, 20) } : {}),
    }
    this.entries.push(entry)
    return entry
  }
  list(): VectorAmbiguity[] {
    return this.entries.slice(0, maximumEntries)
  }
  get size() {
    return this.entries.length
  }
}

/** The reading of a wall band that a drawing states as two lines rather than one. */
export function pairedBandAmbiguity(wallId: string, thickness: number): AmbiguityInput {
  const half = thickness / 2
  return {
    question: `Is this a ${thickness.toFixed(2)} wall band or two ${half.toFixed(2)} walls?`,
    options: [`one ${thickness.toFixed(2)} wall`, `two ${half.toFixed(2)} walls`],
    chosen: `one ${thickness.toFixed(2)} wall`,
    evidence: `The two strokes are ${thickness.toFixed(2)} apart and share both ends, so they are the faces of one band.`,
    confidence: 0.8,
    about: [wallId],
  }
}

/** The reading of a single stroke that carries no thickness of its own. */
export function singleStrokeAmbiguity(): AmbiguityInput {
  return {
    question: 'How thick is a wall drawn as a single line?',
    options: ['0.10 m partition', '0.20 m interior wall', '0.30 m exterior wall'],
    chosen: '0.20 m interior wall',
    evidence: 'A single stroke carries no width, so the thickness is taken from the drawing typology.',
    confidence: 0.4,
  }
}

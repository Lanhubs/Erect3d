// Read only when the source was a vector drawing, so the exact geometry is used as stated.
export const vectorInstructions = `The source is a vector drawing, so vectorGeometry holds the exact geometry the drawing stated. It is authoritative: use those walls, openings, rooms and their coordinates as drawn. Do not re-measure them from the pixels, do not thicken or merge them, and do not replace them with a coarser trace.
Each vector element carries a case code (C1-C26) naming the drawing convention it came from and the evidence that produced it. Keep that evidence when you keep the element.
vectorGeometry.ambiguities lists the questions the drawing left open, the readings it allowed and the reading that was used. Answer every one of them in the ambiguities array with your own chosen reading and a short reason, or state that the source does not settle it.
vectorGeometry.ignored lists what was left out of the model, such as title blocks, dimensions or site context. Do not reinstate it as building geometry.
An opening hosted by a vector wall names that wall's id in wallId. A vector wall is addressed by its id, never by a wallRef number; wallRefs and uncertainWallRefs refer only to the measured strokes in sourceMeasurements.
Return vectorRefs with the ids of the vector walls the reconstruction keeps.`

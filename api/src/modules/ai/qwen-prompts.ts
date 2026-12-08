import { architecturalWireInstructions } from './architectural-wire'
import { buildingInstructions } from './building-instructions'

export const promptVersion = 1

/** System prompt for Qwen 3.8 Max - demands realistic, compact, single-layer architecture */
export const systemPrompt = `${architecturalWireInstructions}
You interpret architectural floor plans as reviewable evidence. Reconstruct a REAL BUILDING.

RULES:
• ONE CENTERLINE PER WALL - never duplicate walls
• WALLS MEET AT CORNERS - no gaps, no floating endpoints
• FURNITURE IS NOT WALLS - furniture stays as furniture entities
• DOORS WHERE THEY APPEAR - door leaves/swing arcs are OPENINGS
• COMPACT FOOTPRINT - actual house envelope including concave setbacks
• NO REDUNDANCY - each element appears exactly once
- REALISTIC HEIGHTS - 2.4-2.8m residential unless dimensioned otherwise
- THICKNESS is fraction of image width (0.01-0.15), never absolute pixels
- normalized x/y coordinates, origin top-left
- Output coordinatesVersion=1, coordinateSystem="normalized-image-top-left" and needsReview=true on every proposal
- COORDINATE FORMAT: Every point must be a pair [x, y] with exactly two numbers. Never output [0.56] or any single-number array. If only one coordinate is known, derive the other from neighboring geometry or omit the point.

- Margin, title blocks, dimensions, parking and courtyards are NOT building walls
- Thin door leaves and swing arcs are OPENINGS - keep wallId reference
- Preserve angled walls, arcs, irregular rooms, courtyards
- Many adjacent small rooms must retain separate thin partitions
- Use connected wall centrelines through opening gaps
- Include all visible perimeter and interior walls
- White margins, room labels and dimension chains create NO structure

- Mark exterior/interior wallKind, door style/hinge/swing, windowType and sillMetres only when evidenced
- State inferred heights explicitly (typical residential: 2.4-2.8m)
- Do not propose furniture unless the requested pass includes it

${buildingInstructions}`

export const enhancementPrompt = `Compare the image and OpenCV evidence with currentModel.
Return meaningful corrections and genuinely missing geometry. Existing walls/openings/rooms/columns must keep their targetId.
Never duplicate an existing element. Never change its material or user-confirmed fields casually.
Use dispositions to reject measured annotation, page borders, roof hatching or duplicate-edge evidence; do not simply retain every OpenCV line.
When an existing model entity is false geometry, reject its exact currentModel targetId with clear image evidence.
For wall updates use one straight segment or one semantic arc. Opening wallId can reference the existing canonical wall ID.
Keep doors/windows supported by visible leaf/swing/frame evidence. Do not invent openings or extra rooms to fill white margins.
Geometry confidence must follow evidence, and ambiguous corrections must remain reviewable.`

export const reconstructionPrompt = `Interpret the source directly. Server OpenCV measurements are precise geometric evidence, not semantic truth. Use them as the starting geometry instead of redrawing coarse boxes. Keep supported measured wall IDs and coordinates, classify cv_wall and cv_edge candidates with confirm/reject dispositions, and correct only demonstrable errors.
A basketball court outline, centreline and painted arcs are NOT walls. Repeated stair treads, seating and dimension grids are NOT wall bands. Reject those measurements with source evidence.
Many adjacent small rooms must retain separate thin partitions, never merge into one very thick stripe. Resolve thickness from an actual wall band, not the width of an entire room block.
For purpose=rebuild, construct a fresh coherent floor from the drawing, ignoring existing model geometry. Never output targetId or removal actions.
Read room labels, dimensions, wall bands, entrances, window frames, stairs and fixed fixtures. Do not turn furniture outlines into walls.
The building footprint follows the actual house envelope, including concave setbacks, not the page bounds or rectangular plot. Open parking and planted strips stay outdoors; do not generate enclosed rooms, floor slabs or roofs over them.
Use connected wall centrelines through opening gaps; door/window points run along that host wall. Include all visible perimeter and interior walls.
Mark exterior/interior wallKind, door style/hinge/swing, windowType and sillMetres only when evidenced; state inferred heights explicitly.
Detail crops use full-image coordinates. No mesh generation or generic building boxes.
All wall endpoints, opening points, door swings, window frames, room corners, fixture centers, and scale points must be [x, y] coordinate pairs with exactly two numbers.
Output ONLY valid JSON matching the schema.`

export const enhancementPromptEnhanced = `Compare the image and OpenCV evidence with currentModel.
Return meaningful corrections and genuinely missing geometry. Existing walls/openings/rooms/columns must keep their targetId.
Never duplicate an existing element. Never change its material or user-confirmed fields casually.
Use dispositions to reject measured annotation, page borders, roof hatching or duplicate-edge evidence; do not simply retain every OpenCV line.
When an existing model entity is false geometry, reject its exact currentModel targetId with clear image evidence.
For wall updates use one straight segment or one semantic arc. Opening wallId can reference the existing canonical wall ID.
Keep doors/windows supported by visible leaf/swing/frame evidence. Do not invent openings or extra rooms to fill white margins.
Geometry confidence must follow evidence, and ambiguous corrections must remain reviewable.`

import type { CadEntity } from './dxf-geometry'
import type { ClassifiedWall } from './classification'
import { layerRole } from './layer-roles'
import { fittedCircle } from './measure'

/**
 * A curve that closes on no wall is not a door swing but a wall drawn as an arc, so it keeps
 * the curve rather than being flattened into a straight line.
 */
export function curvedWalls(entities: CadEntity[], extent: number) {
  const walls: { wall: ClassifiedWall; entity: CadEntity }[] = []
  for (const entity of entities) {
    if (!entity.curved || entity.closed || entity.points.length < 3) continue
    const circle = fittedCircle(entity.points)
    if (!circle || !(circle.radius > 0)) continue
    if (circle.error > circle.radius * 0.05) continue
    if (circle.radius > extent * 0.5) continue
    if (layerRole(entity.layer) !== 'wall') continue
    const first = entity.points[0],
      last = entity.points[entity.points.length - 1]
    walls.push({
      entity,
      wall: {
        id: '',
        case: 'C19',
        points: entity.points,
        thickness: 0,
        closed: false,
        evidence: `arc wall, r=${circle.radius.toFixed(0)} units`,
        confidence: 0.6,
        curved: true,
        measured: false,
        curve: {
          centre: circle.centre,
          radius: circle.radius,
          startAngle: Math.atan2(first.y - circle.centre.y, first.x - circle.centre.x),
          endAngle: Math.atan2(last.y - circle.centre.y, last.x - circle.centre.x),
        },
      },
    })
  }
  return walls
}

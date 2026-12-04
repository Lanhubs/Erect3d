const TILE_SHAPES = new Set(['clay-tile', 'concrete-tile', 'shingle'])

export const isTileRoof = (material: string) => TILE_SHAPES.has(material)

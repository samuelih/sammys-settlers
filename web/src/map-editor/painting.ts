import { boardSizeForMap, enumerateHexCells } from './editorGrid';
import { clearHex, placeHex, smartFillPorts } from './editorActions';
import { type CustomMap, type HexTypeName, parseCoord } from './mapSchema';
import { autoBalanceDice } from './editorEnhancements';

export type Brush = 'single' | 'wide' | 'fill';

/** Return just the contiguous patch of matching terrain, or one radius around the cursor.
 * @since 2.7.00
 */
export function brushCells(map: CustomMap, coord: number, brush: Brush): number[] {
  if (brush === 'single') return [coord];
  const { height, width } = boardSizeForMap(map);
  const grid = new Set(enumerateHexCells(height, width).map((cell) => cell.coord));
  const types = new Map(map.landHexes.map((h) => [parseCoord(h.coord), h.type.toLowerCase()]));
  const patch = new Set([coord]);
  const terrain = types.get(coord);
  for (const origin of patch) {
    for (const delta of [-2, 2, -0x201, -0x1ff, 0x1ff, 0x201]) {
      const next = origin + delta;
      if (grid.has(next) && (brush === 'wide' || types.get(next) === terrain)) patch.add(next);
    }
    if (brush === 'wide') break;
  }
  return [...patch];
}

/** Preserve island area assignments when repainting in the simple editor.
 * @since 2.7.00
 */
export function paintTerrain(map: CustomMap, coord: number, brush: Brush,
  terrain: HexTypeName | null, area?: number): CustomMap {
  return brushCells(map, coord, brush).reduce((next, cell) =>
    terrain === null ? clearHex(next, cell) : placeHex(next, cell, terrain, area), map);
}

/** Complete a hand-painted island without overwriting manually chosen ports or starting markers.
 * @since 2.7.00
 */
export function finishIsland(map: CustomMap): CustomMap {
  const land = map.landHexes.filter((h) => h.type.toLowerCase() !== 'water');
  if (!land.length) return map;
  const desert = land.find((h) => h.type.toLowerCase() === 'desert');
  const numbered = autoBalanceDice(map);
  const completed = {
    ...numbered,
    name: map.name.trim() || 'My Island',
    robberHex: map.robberHex ?? (desert ?? land[0]).coord,
  };
  return map.ports?.length ? completed : smartFillPorts(completed);
}

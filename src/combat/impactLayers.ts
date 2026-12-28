import type { DamageEvent, VfxRole } from './types';

type Cell = [number, number];
interface Layer { role: VfxRole; cells: Cell[]; events: DamageEvent[] }

// Keep secondary impacts (reflection, guards, splash) on their own tiles.
// Allocate the renderer's six sprite slots to actual hits before empty AoE tiles.
export function impactLayers(tiles: Cell[], hits: DamageEvent[], primary: VfxRole): Layer[] {
  const layers = new Map<VfxRole, Layer>();
  const occupied = new Set<string>();
  let remaining = 6;
  const add = (role: VfxRole, cell: Cell, event?: DamageEvent) => {
    const layer: Layer = layers.get(role) ?? { role, cells: [], events: [] };
    layers.set(role, layer);
    if (event) layer.events.push(event);
    if (remaining && !layer.cells.some(([x,y]) => cell[0] === x && cell[1] === y)) {
      layer.cells.push(cell);
      remaining--;
    }
    occupied.add(cell.join(','));
  };
  for (const hit of hits) {
    const role = hit.isShield || hit.isBlock ? 'shield' : hit.isHeal ? 'heal' : hit.vfxRole ?? primary;
    add(role, [hit.gx, hit.gy], hit);
  }
  for (const tile of tiles) {
    if (!remaining) break;
    if (!occupied.has(tile.join(','))) add(primary, tile);
  }
  return [...layers.values()];
}

import { cellKey } from '../core/isoMath';

/**
 * Fog of War Manager (`FowManager`):
 * Tracks per-map explored tile masks and overworld region discovery states.
 */
export class FowManager {
  private exploredByMap = new Map<string, Set<number>>();
  private revealedRegions = new Set<string>();
  enabled = true;

  getExploredTileMask(mapId: string): Set<number> {
    let set = this.exploredByMap.get(mapId);
    if (!set) {
      set = new Set<number>();
      this.exploredByMap.set(mapId, set);
    }
    return set;
  }

  revealAround(mapId: string, gx: number, gy: number, radius = 6): number {
    const mask = this.getExploredTileMask(mapId);
    const r = Math.max(1, Math.round(radius));
    const rSq = r * r;
    const cx = Math.round(gx);
    const cy = Math.round(gy);
    let newlyRevealed = 0;

    for (let da = -r; da <= r; da++) {
      for (let db = -r; db <= r; db++) {
        if (da * da + db * db > rSq) continue;
        const key = cellKey(cx + da, cy + db);
        if (!mask.has(key)) {
          mask.add(key);
          newlyRevealed++;
        }
      }
    }
    return newlyRevealed;
  }

  isTileRevealed(mapId: string, gx: number, gy: number): boolean {
    if (!this.enabled) return true;
    const mask = this.exploredByMap.get(mapId);
    if (!mask) return false;
    return mask.has(cellKey(Math.round(gx), Math.round(gy)));
  }

  revealRegion(regionId: string): void {
    this.revealedRegions.add(regionId);
  }

  isRegionTileRevealed(regionId: string): boolean {
    return this.revealedRegions.has(regionId);
  }

  getExploredCount(mapId: string): number {
    return this.exploredByMap.get(mapId)?.size ?? 0;
  }

  clear(): void {
    this.exploredByMap.clear();
    this.revealedRegions.clear();
  }

  exportState(): Record<string, string[]> {
    const out: Record<string, string[]> = {};
    for (const [mapId, set] of this.exploredByMap.entries()) {
      out[mapId] = Array.from(set).map((n) => String(n));
    }
    if (this.revealedRegions.size > 0) {
      out.__regions = Array.from(this.revealedRegions);
    }
    return out;
  }

  importState(data?: Record<string, string[]>): void {
    this.exploredByMap.clear();
    this.revealedRegions.clear();
    if (!data) return;
    for (const [mapId, list] of Object.entries(data)) {
      if (!Array.isArray(list)) continue;
      if (mapId === '__regions') {
        for (const r of list) this.revealedRegions.add(String(r));
        continue;
      }
      const set = new Set<number>();
      for (const raw of list) {
        const num = Number(raw);
        if (Number.isFinite(num)) set.add(num);
      }
      this.exploredByMap.set(mapId, set);
    }
  }
}

import type { MapData, WorldBounds } from '../types';
import { cellKey, gridToWorld, keyToCell, worldToGrid } from './isoMath';

/**
 * Bitmask reasons for a tile being blocked (used for debugging & visual overlay).
 */
export const BLOCK_NONE = 0;
export const BLOCK_TILEMAP = 1 << 0; // _Block layer
export const BLOCK_WALL = 1 << 1; // Wall / WallCorner layers
export const BLOCK_BUILDING = 1 << 2; // Building / BuildingStatic layers
export const BLOCK_OBJECT = 1 << 3; // InteractiveObject (mCanBlock = 1)

export class CollisionGrid {
  readonly ground = new Set<number>();
  readonly blocks = new Map<number, number>();
  readonly gateways = new Set<number>();
  readonly bounds: WorldBounds = {
    minA: Infinity,
    maxA: -Infinity,
    minB: Infinity,
    maxB: -Infinity,
    minX: Infinity,
    maxX: -Infinity,
    minY: Infinity,
    maxY: -Infinity,
  };

  constructor(map: MapData) {
    this.build(map);
  }

  private expandBounds(a: number, b: number): void {
    if (a < this.bounds.minA) this.bounds.minA = a;
    if (a > this.bounds.maxA) this.bounds.maxA = a;
    if (b < this.bounds.minB) this.bounds.minB = b;
    if (b > this.bounds.maxB) this.bounds.maxB = b;
  }

  private addGround(a: number, b: number): void {
    const ra = Math.round(a);
    const rb = Math.round(b);
    this.ground.add(cellKey(ra, rb));
    this.expandBounds(ra, rb);
  }

  private addBlock(a: number, b: number, reason: number): void {
    const k = cellKey(Math.round(a), Math.round(b));
    this.blocks.set(k, (this.blocks.get(k) ?? 0) | reason);
  }

  private build(map: MapData): void {
    const { layers, refs, rows, blockers, gateways, doors } = map;

    // 1. Collect explicit Unity _Block / _ShaftWay and Ground* first
    const explicitBlocks = new Set<number>();
    for (let i = 0; i < rows.length; i++) {
      const r = rows[i];
      const label = layers[r[1]][0];
      const [ga, gb] = worldToGrid(r[2], r[3]);

      if (label.startsWith('Ground')) {
        this.addGround(ga, gb);
      } else if (label === '_Block' || label === '_ShaftWay') {
        const k = cellKey(ga, gb);
        explicitBlocks.add(k);
        this.addBlock(ga, gb, BLOCK_TILEMAP);
      }
    }

    // Fallback if a tiny room map has no Ground* layer
    if (this.ground.size === 0) {
      for (let i = 0; i < rows.length; i++) {
        const [ga, gb] = worldToGrid(rows[i][2], rows[i][3]);
        this.addGround(ga, gb);
      }
    }

    // 2. Add solid Wall* and Building* footprints (prevents walking through solid walls!)
    // Skip open archway/moon-gate center slices that Unity explicitly left OUT of _Block.
    for (let i = 0; i < rows.length; i++) {
      const r = rows[i];
      const label = layers[r[1]][0];
      const spriteName = refs[r[0]]?.[1] ?? '';
      const [ga, gb] = worldToGrid(r[2], r[3]);
      const k = cellKey(ga, gb);

      if (/^Wall(\d*|Corner\d*|Thing)$/i.test(label)) {
        // Known multi-slice moon-gate / archway center tiles left open by Unity (_Block == 0)
        const isOpenArch =
          !explicitBlocks.has(k) &&
          (/(door|men|gongmen|arch)/i.test(spriteName) || /qiang57\.10_chx_R_[234]/i.test(spriteName));
        if (!isOpenArch) {
          this.addBlock(ga, gb, BLOCK_WALL);
        }
      } else if (/^Building(Static)?$/i.test(label)) {
        // Only block building footprint tiles that actually sit on Ground
        if (this.ground.has(k)) {
          this.addBlock(ga, gb, BLOCK_BUILDING);
        }
      }
    }

    // 3. InteractiveObject blockers (from MonoBehaviour)
    for (const obj of blockers) {
      for (let dx = 0; dx < obj.w; dx++) {
        for (let dy = 0; dy < obj.h; dy++) {
          if (obj.passPos?.some(p => p.x === dx && p.y === dy)) continue;
          this.addBlock(obj.x + dx, obj.y + dy, BLOCK_OBJECT);
        }
      }
    }

    // Unity stores walkable offsets within arch and gate footprints.
    for (const obj of blockers) {
      for (const p of obj.passPos ?? []) {
        const k = cellKey(obj.x+p.x, obj.y+p.y);
        if (this.ground.has(k) && !explicitBlocks.has(k) && !((this.blocks.get(k) ?? 0) & BLOCK_OBJECT)) this.blocks.delete(k);
      }
    }
    // Door coordinates were resolved against the sibling InteractiveObject at export.
    for (const door of doors) {
      for (const pt of door.passPos) {
        if (!this.ground.has(cellKey(pt.x,pt.y)) && pt.x === 0 && pt.y === 0) continue;
        if (!door.open) {
          this.addBlock(pt.x,pt.y,BLOCK_OBJECT);
          continue;
        }
        this.addGround(pt.x, pt.y);
        this.blocks.delete(cellKey(pt.x, pt.y));
      }
    }

    // 5. Gateways are ALWAYS walkable & marked for visual cue
    for (const g of gateways) {
      if (!g.enabled) continue;
      const k = cellKey(g.x, g.y);
      this.addGround(g.x, g.y);
      this.blocks.delete(k);
      this.gateways.add(k);
    }

    // Compute world bounds from tile bounds (generous top margin so tall roofs/pagodas never clip)
    if (Number.isFinite(this.bounds.minA)) {
      const { minA, maxA, minB, maxB } = this.bounds;
      const corners = [
        gridToWorld(minA, minB),
        gridToWorld(maxA, minB),
        gridToWorld(minA, maxB),
        gridToWorld(maxA, maxB),
      ];
      for (const [cx, cy] of corners) {
        this.bounds.minX = Math.min(this.bounds.minX, cx - 192);
        this.bounds.maxX = Math.max(this.bounds.maxX, cx + 192);
        this.bounds.minY = Math.min(this.bounds.minY, cy - 480);
        this.bounds.maxY = Math.max(this.bounds.maxY, cy + 160);
      }
    } else {
      this.bounds.minA = this.bounds.minB = 0;
      this.bounds.maxA = this.bounds.maxB = 10;
      this.bounds.minX = this.bounds.minY = -512;
      this.bounds.maxX = this.bounds.maxY = 512;
    }
  }

  isInsideBounds(a: number, b: number, pad = 0.5): boolean {
    return (
      a >= this.bounds.minA - pad &&
      a <= this.bounds.maxA + pad &&
      b >= this.bounds.minB - pad &&
      b <= this.bounds.maxB + pad
    );
  }

  isWalkable(a: number, b: number, ghost = false): boolean {
    if (ghost) return this.isInsideBounds(a, b, 1.5);
    const k = cellKey(a, b);
    return this.ground.has(k) && !this.blocks.has(k);
  }

  isCellWalkable(a: number, b: number, ghost = false): boolean {
    if (ghost) return this.isInsideBounds(a, b, 1.5);
    const k = cellKey(a, b);
    return this.ground.has(k) && !this.blocks.has(k);
  }

  getBlockReason(a: number, b: number): number {
    return this.blocks.get(cellKey(a, b)) ?? BLOCK_NONE;
  }

  /**
   * Returns the nearest walkable tile to (prefA, prefB) that has at least one walkable neighbor.
   */
  reachableFrom(a: number, b: number): Set<number> {
    const cells = new Set<number>();
    if (!this.isWalkable(a,b)) return cells;
    cells.add(cellKey(a,b));
    // Diagonal movement requires both orthogonal neighbors, so four directions suffice.
    for (const key of cells) {
      const [x,y] = keyToCell(key);
      for (const next of [cellKey(x+1,y),cellKey(x-1,y),cellKey(x,y+1),cellKey(x,y-1)]) {
        if (this.ground.has(next) && !this.blocks.has(next)) cells.add(next);
      }
    }
    return cells;
  }

  findNearestWalkable(prefA: number, prefB: number, allowed = this.ground): [number, number] {
    const ra = Math.round(prefA);
    const rb = Math.round(prefB);
    if (allowed.has(cellKey(ra,rb)) && this.isWalkable(ra, rb) && this.hasWalkableNeighbor(ra, rb)) {
      return [ra, rb];
    }

    let bestKey = -1;
    let bestScore = Infinity;

    for (const k of allowed) {
      if (this.blocks.has(k)) continue;
      const [a, b] = keyToCell(k);
      const distSq = (a - ra) * (a - ra) + (b - rb) * (b - rb);
      const penalty = this.hasWalkableNeighbor(a, b) ? 0 : 1e6;
      const score = distSq + penalty;
      if (score < bestScore) {
        bestScore = score;
        bestKey = k;
      }
    }

    if (bestKey !== -1) {
      return keyToCell(bestKey);
    }

    return [ra, rb];
  }

  private hasWalkableNeighbor(a: number, b: number): boolean {
    return (
      this.isWalkable(a + 1, b) ||
      this.isWalkable(a - 1, b) ||
      this.isWalkable(a, b + 1) ||
      this.isWalkable(a, b - 1)
    );
  }
}

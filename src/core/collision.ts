import type { DoorData, MapData, WorldBounds } from '../types';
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

  private readonly doorsBySaveId = new Map<number, DoorData>();
  private readonly doorBlockedOverrides = new Map<number, boolean>();
  private readonly cellWalkableOverrides = new Map<number, boolean>();
  private readonly baseGround = new Set<number>();
  private readonly baseBlocks = new Map<number, number>();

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

    // 1. Collect explicit Unity _Block / _ShaftWay, Ground*, and active vs inactive sprite cells
    const explicitBlocks = new Set<number>();
    const activeNonGround = new Set<number>();
    const inactiveNonGround = new Set<number>();
    for (let i = 0; i < rows.length; i++) {
      const r = rows[i];
      const layer = layers[r[1]];
      const label = layer[0];
      const active = Boolean(layer[1]);
      const [ga, gb] = worldToGrid(r[2], r[3]);
      const k = cellKey(ga, gb);

      if (label.startsWith('Ground')) {
        this.addGround(ga, gb);
      } else if (label === '_Block' || label === '_ShaftWay') {
        explicitBlocks.add(k);
        this.addBlock(ga, gb, BLOCK_TILEMAP);
      } else if (active) {
        activeNonGround.add(k);
      } else {
        inactiveNonGround.add(k);
      }
    }

    // Fallback if a tiny room map has no Ground* layer
    if (this.ground.size === 0) {
      for (let i = 0; i < rows.length; i++) {
        const [ga, gb] = worldToGrid(rows[i][2], rows[i][3]);
        this.addGround(ga, gb);
      }
    }

    // 2. Add solid Wall* and Building* footprints ONLY on maps that lack full _Block authoring (< 10 explicit _Block tiles).
    // Maps with full _Block authoring (cities, passes, outdoors) already place _Block on solid walls and intentionally
    // leave archways, courtyard gates, and cliff overhangs (e.g. yabi12) walkable.
    if (explicitBlocks.size < 10) {
      for (let i = 0; i < rows.length; i++) {
        const r = rows[i];
        const label = layers[r[1]][0];
        const spriteName = refs[r[0]]?.[1] ?? '';
        const [ga, gb] = worldToGrid(r[2], r[3]);
        const k = cellKey(ga, gb);

        if (/^Wall(\d*|Corner\d*|Thing)$/i.test(label)) {
          const isOpenArch =
            !explicitBlocks.has(k) &&
            (/(door|men|gongmen|arch|yabi)/i.test(spriteName) || /qiang57\.10_chx_R_[234]/i.test(spriteName));
          if (!isOpenArch) {
            this.addBlock(ga, gb, BLOCK_WALL);
          }
        } else if (/^Building(Static)?$/i.test(label)) {
          if (this.ground.has(k)) {
            this.addBlock(ga, gb, BLOCK_BUILDING);
          }
        }
      }
    }

    // 3. InteractiveObject blockers (from MonoBehaviour), skipping objects attached solely to inactive sprites
    const isInactiveOnlyObject = (x: number, y: number): boolean => {
      const k = cellKey(x, y);
      return inactiveNonGround.has(k) && !activeNonGround.has(k) && !explicitBlocks.has(k);
    };

    for (const obj of blockers) {
      if (isInactiveOnlyObject(obj.x, obj.y)) continue;
      for (let dx = 0; dx < obj.w; dx++) {
        for (let dy = 0; dy < obj.h; dy++) {
          if (obj.passPos?.some((p) => p.x === dx && p.y === dy)) continue;
          this.addBlock(obj.x + dx, obj.y + dy, BLOCK_OBJECT);
        }
      }
    }

    // Unity stores walkable offsets within arch and gate footprints.
    for (const obj of blockers) {
      if (isInactiveOnlyObject(obj.x, obj.y)) continue;
      for (const p of obj.passPos ?? []) {
        const k = cellKey(obj.x + p.x, obj.y + p.y);
        if (this.ground.has(k) && !explicitBlocks.has(k) && !((this.blocks.get(k) ?? 0) & BLOCK_OBJECT)) {
          this.blocks.delete(k);
        }
      }
    }

    // Door coordinates were resolved against the sibling InteractiveObject at export.
    for (const door of doors) {
      if (door.saveId) {
        this.doorsBySaveId.set(door.saveId, door);
      }
      for (const pt of door.passPos) {
        if (!this.ground.has(cellKey(pt.x, pt.y)) && pt.x === 0 && pt.y === 0) continue;
        if (!door.open) {
          this.addBlock(pt.x, pt.y, BLOCK_OBJECT);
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

    // Snapshot base static geometry so dynamic overrides can revert cleanly
    for (const k of this.ground) this.baseGround.add(k);
    for (const [k, v] of this.blocks.entries()) this.baseBlocks.set(k, v);

    // Compute world bounds from tile bounds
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

  /**
   * Dynamically opens/closes a map Door by saveId (for MapDoorNode) and updates live collision cells.
   */
  setDoorBlocked(doorId: number, blocked: boolean): void {
    this.doorBlockedOverrides.set(doorId, blocked);
    const door = this.doorsBySaveId.get(doorId);
    if (!door) return;
    for (const pt of door.passPos) {
      if (!this.baseGround.has(cellKey(pt.x, pt.y)) && pt.x === 0 && pt.y === 0) continue;
      this.setCellWalkable(pt.x, pt.y, !blocked);
    }
  }

  isDoorBlocked(doorId: number): boolean {
    if (this.doorBlockedOverrides.has(doorId)) {
      return Boolean(this.doorBlockedOverrides.get(doorId));
    }
    const door = this.doorsBySaveId.get(doorId);
    return door ? !door.open : false;
  }

  /**
   * Dynamically toggles walkability of a specific grid tile (MapBuildingMoveNode / MapBuildingHpNode / dynamic obstacles).
   */
  setCellWalkable(x: number, y: number, walkable: boolean): void {
    const rx = Math.round(x);
    const ry = Math.round(y);
    const k = cellKey(rx, ry);
    this.cellWalkableOverrides.set(k, walkable);
    if (walkable) {
      this.addGround(rx, ry);
      this.blocks.delete(k);
    } else {
      this.addBlock(rx, ry, BLOCK_OBJECT);
    }
  }

  resetDynamicOverrides(): void {
    this.doorBlockedOverrides.clear();
    this.cellWalkableOverrides.clear();
    this.ground.clear();
    this.blocks.clear();
    for (const k of this.baseGround) this.ground.add(k);
    for (const [k, v] of this.baseBlocks.entries()) this.blocks.set(k, v);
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
    const ov = this.cellWalkableOverrides.get(k);
    if (ov !== undefined) return ov;
    return this.ground.has(k) && !this.blocks.has(k);
  }

  isCellWalkable(a: number, b: number, ghost = false): boolean {
    return this.isWalkable(a, b, ghost);
  }

  getBlockReason(a: number, b: number): number {
    return this.blocks.get(cellKey(a, b)) ?? BLOCK_NONE;
  }

  /**
   * Returns all tiles reachable from (a, b) using 4-directional flood fill.
   */
  reachableFrom(a: number, b: number): Set<number> {
    const cells = new Set<number>();
    if (!this.isWalkable(a, b)) return cells;
    cells.add(cellKey(a, b));
    for (const key of cells) {
      const [x, y] = keyToCell(key);
      for (const next of [cellKey(x + 1, y), cellKey(x - 1, y), cellKey(x, y + 1), cellKey(x, y - 1)]) {
        const [nx, ny] = keyToCell(next);
        if (this.isWalkable(nx, ny)) cells.add(next);
      }
    }
    return cells;
  }

  findNearestWalkable(prefA: number, prefB: number, allowed = this.ground): [number, number] {
    const ra = Math.round(prefA);
    const rb = Math.round(prefB);
    if (allowed.has(cellKey(ra, rb)) && this.isWalkable(ra, rb) && this.hasWalkableNeighbor(ra, rb)) {
      return [ra, rb];
    }

    let bestKey = -1;
    let bestScore = Infinity;

    for (const k of allowed) {
      const [a, b] = keyToCell(k);
      if (!this.isWalkable(a, b)) continue;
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

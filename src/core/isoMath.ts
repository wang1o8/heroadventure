import type { ComputedSpriteMetrics, SpriteOffset, SpriteRef } from '../types';

/**
 * Tile cell size in world pixels (matches Unity Grid 1.0 x 0.5 at 64 PPU).
 */
export const TILE_W = 64;
export const TILE_H = 32;

const KEY_STRIDE = 65536;
const KEY_BIAS = 32768;

/**
 * Fast numeric key for integer grid coordinates (supports negative coords in [-32768, 32767]).
 */
export function cellKey(a: number, b: number): number {
  const ra = Math.round(a);
  const rb = Math.round(b);
  return (ra + KEY_BIAS) * KEY_STRIDE + (rb + KEY_BIAS);
}

export function keyToCell(key: number): [number, number] {
  const ra = Math.floor(key / KEY_STRIDE) - KEY_BIAS;
  const rb = key - (ra + KEY_BIAS) * KEY_STRIDE - KEY_BIAS;
  return [ra, rb];
}

/**
 * Projects isometric tile coords (a, b) to world pixel coords (x, y) at cell center.
 * Matches export.py: X = (u-v)*cell.x*0.5*64, Y = -(u+v)*cell.y*0.5*64 with tileAnchor = (0.5, 0.5).
 */
export function gridToWorld(a: number, b: number): [number, number] {
  return [(a - b) * 32, -(a + b + 1) * 16];
}

/**
 * Converts world pixel coords (x, y) back to continuous isometric grid coords (a, b).
 */
export function worldToGrid(x: number, y: number): [number, number] {
  return [x / 64 - y / 32 - 0.5, -x / 64 - y / 32 - 0.5];
}

/**
 * Computes exact local top-left & size of a trimmed Unity sprite PNG relative to its pivot.
 * Handles bottom-left Unity crop offsets [dx, dy, pngW, pngH] without clipping tall sprites.
 */
export function computeSpriteMetrics(
  ref: SpriteRef,
  offset: SpriteOffset | undefined,
  naturalWidth: number,
  naturalHeight: number,
): ComputedSpriteMetrics {
  const [, , pivotX, pivotY, ppu, rectW, rectH] = ref;
  const unit = 64 / (ppu || 64);
  const dx = offset ? offset[0] : 0;
  const dy = offset ? offset[1] : 0;

  const w = naturalWidth || (offset ? offset[2] : rectW);
  const h = naturalHeight || (offset ? offset[3] : rectH);

  // Local origin in Unity is bottom-left (0,0) -> (rectW, rectH).
  // In Y-down canvas/Pixi space relative to pivot:
  const localX = (dx - pivotX * rectW) * unit;
  const bottomY = (pivotY * rectH - dy) * unit;
  const localY = bottomY - h * unit;

  return {
    localX,
    localY,
    width: w * unit,
    height: h * unit,
  };
}

export function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(val, max));
}

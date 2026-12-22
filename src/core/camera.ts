import type { CameraBorder, WorldBounds } from '../types';
import { clamp, gridToWorld } from './isoMath';

/**
 * Mirrors Unity CameraFollowTarget + CameraFollowBorder with smooth lerp & cursor-centered zoom.
 */
export class CameraController {
  x = 0;
  y = 0;
  // WuLin.GameCamera: 64 PPU, orthographic size 2.8125, reference 640 x 360.
  private static readonly PPU = 64;
  private static readonly HEIGHT = 2 * 2.8125 * CameraController.PPU;
  get referenceZoom(): number { return this.viewportH / CameraController.HEIGHT; }
  zoom = 2;
  private overview = false;

  follow(): void {
    this.overview = false;
    this.following = true;
    this.zoom = this.referenceZoom;
  }
  following = true;

  get minZoom() { return this.referenceZoom * 0.15; }
  get maxZoom() { return this.referenceZoom * 2.5; }

  private viewportW = 1280;
  private viewportH = 720;
  private border: CameraBorder | null = null;
  private bounds: WorldBounds = {
    minA: 0,
    maxA: 10,
    minB: 0,
    maxB: 10,
    minX: -512,
    maxX: 512,
    minY: -512,
    maxY: 512,
  };

  configure(border: CameraBorder | null, bounds: WorldBounds): void {
    this.border = border;
    this.bounds = bounds;
    this.follow();
  }

  resize(width: number, height: number): void {
    const ratio = this.zoom / this.referenceZoom;
    this.viewportW = Math.max(1, width);
    this.viewportH = Math.max(1, height);
    if (this.overview) this.fitBounds();
    else this.zoom = ratio * this.referenceZoom;
  }

  snapToTarget(heroA: number, heroB: number, heroX: number, heroY: number): void {
    const [tx, ty] = this.computeClampedTarget(heroA, heroB, heroX, heroY);
    this.x = tx;
    this.y = ty;
  }

  update(dt: number, heroA: number, heroB: number, heroX: number, heroY: number): void {
    if (!this.following) return;
    const [tx, ty] = this.computeClampedTarget(heroA, heroB, heroX, heroY);
    // Smooth exponential damping
    const t = 1 - Math.exp(-dt * 9.5);
    const distance = Math.hypot(tx - this.x, ty - this.y);
    if (!distance) return;
    const maxStep = 20 * CameraController.PPU * dt;
    const maxLag = 1.5 * CameraController.PPU;
    const step = Math.max(distance - maxLag, Math.min(distance * t, maxStep));
    this.x += (tx - this.x) * step / distance;
    this.y += (ty - this.y) * step / distance;
  }

  private computeClampedTarget(
    heroA: number,
    heroB: number,
    heroX: number,
    heroY: number,
  ): [number, number] {
    let ta = heroA;
    let tb = heroB;
    const b = this.border;

    if (b?.noScrolling && b.anchorTile) {
      return gridToWorld(b.anchorTile.x, b.anchorTile.y);
    } else if (b && b.xMax > b.xMin && b.yMax > b.yMin) {
      ta = clamp(ta, b.xMin, b.xMax);
      tb = clamp(tb, b.yMin, b.yMax);
    }

    // In compact interiors, keep the rear counter and NPC labels in view.
    if (b && b.xMax > b.xMin && b.yMax > b.yMin &&
        b.xMax - b.xMin <= 5 && b.yMax - b.yMin <= 5) {
      ta = (b.xMin + b.xMax) / 2;
      tb = (b.yMin + b.yMax) / 2;
    }
    const [tx, ty] = gridToWorld(ta, tb);
    const halfW = this.viewportW / 2 / this.zoom;
    const halfH = this.viewportH / 2 / this.zoom;

    const limitAxis = (heroPos: number, target: number, extent: number, low: number, high: number): number => {
      const center = high - low <= extent * 2 ? (low + high) / 2 : clamp(target, low + extent, high - extent);
      // Reserve space for controls even when zooming near an edge.
      const margin = Math.min(extent * 0.55, 96);
      return clamp(center, heroPos - margin, heroPos + margin);
    };

    const cx = limitAxis(heroX, tx, halfW, this.bounds.minX, this.bounds.maxX);
    const cy = limitAxis(heroY - 32, ty - 32, halfH, this.bounds.minY, this.bounds.maxY);
    return [cx, cy];
  }

  zoomAt(factor: number, offsetFromCenterX = 0, offsetFromCenterY = 0): void {
    this.overview = false;
    const next = clamp(this.zoom * factor, this.minZoom, this.maxZoom);
    if (this.following) { this.zoom = next; return; }
    this.x += offsetFromCenterX * (1 / this.zoom - 1 / next);
    this.y += offsetFromCenterY * (1 / this.zoom - 1 / next);
    this.zoom = next;
  }

  panByScreenDelta(dx: number, dy: number): void {
    this.following = false;
    this.overview = false;
    this.x -= dx / this.zoom;
    this.y -= dy / this.zoom;
    this.x = clamp(this.x, this.bounds.minX, this.bounds.maxX);
    this.y = clamp(this.y, this.bounds.minY, this.bounds.maxY);
  }

  fitBounds(): void {
    this.following = false;
    this.overview = true;
    const w = Math.max(128, this.bounds.maxX - this.bounds.minX);
    const h = Math.max(128, this.bounds.maxY - this.bounds.minY);
    this.x = (this.bounds.minX + this.bounds.maxX) / 2;
    this.y = (this.bounds.minY + this.bounds.maxY) / 2;
    this.zoom = clamp(
      Math.min((this.viewportW * 0.9) / w, (this.viewportH * 0.85) / h),
      0.01,
      this.referenceZoom,
    );
  }

  screenToWorld(sx: number, sy: number): [number, number] {
    return [
      this.x + (sx - this.viewportW / 2) / this.zoom,
      this.y + (sy - this.viewportH / 2) / this.zoom,
    ];
  }

  worldToScreen(wx: number, wy: number): [number, number] {
    return [
      (wx - this.x) * this.zoom + this.viewportW / 2,
      (wy - this.y) * this.zoom + this.viewportH / 2,
    ];
  }

  getVisibleWorldRect(margin = 200): { left: number; top: number; right: number; bottom: number } {
    const halfW = this.viewportW / 2 / this.zoom;
    const halfH = this.viewportH / 2 / this.zoom;
    return {
      left: this.x - halfW - margin,
      top: this.y - halfH - margin,
      right: this.x + halfW + margin,
      bottom: this.y + halfH + margin,
    };
  }
}

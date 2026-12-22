import { Container, Graphics, Sprite } from 'pixi.js';
import type { GatewayData, GridPoint } from '../types';
import { CollisionGrid } from '../core/collision';
import { gridToWorld } from '../core/isoMath';
import { CharacterAnimator } from './animator';

export class HeroController {
  a = 0;
  b = 0;
  x = 0;
  y = 0;

  dir: 'Z' | 'B' = 'Z';
  side: 1 | -1 = 1;
  moving = false;
  running = false;
  ghost = false;

  path: GridPoint[] = [];
  nearestGateway: GatewayData | null = null;

  readonly container = new Container();
  private readonly shadow = new Graphics();
  private readonly sprite = new Sprite();
  private readonly marker = new Graphics();
  readonly animator = new CharacterAnimator('100');

  constructor() {
    this.shadow.ellipse(0, 0, 16, 6).fill({ color: 0x1a1412, alpha: 0.48 });
    this.sprite.anchor.set(0.5, 0.96);

    // Subtle golden wuxia indicator triangle above hero head
    this.marker
      .moveTo(-6, -86)
      .lineTo(6, -86)
      .lineTo(0, -76)
      .closePath()
      .fill({ color: 0xf4cf76 })
      .stroke({ color: 0x3b2313, width: 1.2 });

    this.container.addChild(this.shadow, this.sprite, this.marker);
  }

  async loadSprites(charId = '100'): Promise<void> {
    await this.animator.setCharacter(charId);
    const tex = this.animator.sample(0);
    if (tex) this.sprite.texture = tex;
  }

  async setAppearance(charId: string): Promise<void> {
    await this.animator.setCharacter(charId);
    const tex = this.animator.sample(0);
    if (tex) this.sprite.texture = tex;
  }

  place(a: number, b: number): void {
    this.a = a;
    this.b = b;
    const [wx, wy] = gridToWorld(a, b);
    this.x = wx;
    this.y = wy;
    this.container.position.set(wx, wy);
    this.container.zIndex = wy * 100 + 2;
  }

  setPath(path: GridPoint[]): void {
    this.path = path;
  }

  clearPath(): void {
    this.path = [];
  }

  update(
    dt: number,
    inputDx: number,
    inputDy: number,
    shiftPressed: boolean,
    collision: CollisionGrid,
    gateways: GatewayData[],
  ): void {
    this.running = shiftPressed;
    const speedPx = shiftPressed ? 310 : 185;
    let moved = false;

    if (inputDx !== 0 || inputDy !== 0) {
      if (this.path.length > 0) this.path = [];
      const norm = Math.hypot(inputDx, inputDy);
      const length = (dt * speedPx) / norm;
      const steps = Math.max(1, Math.ceil(length / 5));
      const da = ((inputDx / 64 - inputDy / 32) * length) / steps;
      const db = ((-inputDx / 64 - inputDy / 32) * length) / steps;

      const oldX = this.x;
      const oldY = this.y;

      for (let i = 0; i < steps; i++) {
        const na = this.a + da;
        const nb = this.b + db;
        if (
          collision.isWalkable(na, nb, this.ghost) &&
          (collision.isWalkable(na, this.b, this.ghost) && collision.isWalkable(this.a, nb, this.ghost))
        ) {
          this.place(na, nb);
        } else if (da !== 0 && collision.isWalkable(na, this.b, this.ghost)) {
          this.place(na, this.b);
        } else if (db !== 0 && collision.isWalkable(this.a, nb, this.ghost)) {
          this.place(this.a, nb);
        }
      }

      // Normalize facing for 2.5D isometric sprites (base sprite faces left; flipX when moving right).
      // Pressing UP (inputDy < 0) shows back ('B'), DOWN (inputDy > 0) shows front ('Z').
      if (inputDx !== 0) {
        this.side = inputDx > 0 ? -1 : 1;
      }
      if (inputDy !== 0) {
        this.dir = inputDy < 0 ? 'B' : 'Z';
      }
      moved = Math.hypot(this.x - oldX, this.y - oldY) > 0.05;
    } else if (this.path.length > 0) {
      let budget = dt * speedPx;
      while (budget > 0 && this.path.length > 0) {
        const next = this.path[0];
        const [tx, ty] = gridToWorld(next.a, next.b);
        const dx = tx - this.x;
        const dy = ty - this.y;
        const dist = Math.hypot(dx, dy);

        if (dist <= budget) {
          this.place(next.a, next.b);
          this.path.shift();
          budget -= dist;
        } else {
          const ratio = budget / dist;
          const na = this.a + (next.a - this.a) * ratio;
          const nb = this.b + (next.b - this.b) * ratio;
          this.place(na, nb);
          budget = 0;
        }

        // Match diagonal isometric facing consistently with WASD movement
        if (Math.abs(dx) > 0.5) this.side = dx > 0 ? -1 : 1;
        if (Math.abs(dy) > 0.5) this.dir = dy < 0 ? 'B' : 'Z';
        moved = true;
      }
    }

    this.moving = moved;
    // Apply horizontal flip cleanly via scale.x while keeping sprite anchored at feet (0.5, 0.96)
    this.sprite.scale.x = this.side;
    this.marker.y = Math.sin(performance.now() * 0.005) * 2.5;

    // Drive peaceful town AnimationClip: 'stand1' when idle (stand2 is combat stance!), 'walk' when moving
    this.animator.setState(this.dir, moved ? 'walk' : 'stand1');
    const tex = this.animator.sample(dt, moved ? (shiftPressed ? 1.85 : 1.25) : 1.0);
    if (tex) this.sprite.texture = tex;

    // Detect closest gateway within interaction radius
    let best: GatewayData | null = null;
    let bestDistSq = 2.6;
    for (const g of gateways) {
      if (!g.enabled) continue;
      const d = (this.a - g.x) ** 2 + (this.b - g.y) ** 2;
      if (d < bestDistSq) {
        bestDistSq = d;
        best = g;
      }
    }
    this.nearestGateway = best;
  }
}

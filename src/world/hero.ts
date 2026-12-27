import { Container, Graphics, Sprite } from 'pixi.js';
import type { GatewayData, GridPoint } from '../types';
import { CollisionGrid } from '../core/collision';
import { gridToWorld } from '../core/isoMath';
import { CharacterAnimator, type AnimAction } from './animator';

export class HeroController {
  a = 0;
  b = 0;
  x = 0;
  y = 0;

  dir: 'Z' | 'B' = 'Z';
  facingRight = true;
  side: 1 | -1 = 1;
  moving = false;
  running = false;
  ghost = false;
  stealth = false;
  sitting = false;
  meditating = false;

  /** Active mounted pet speed bonus percentage (e.g. +27 means 1.27x speed) */
  mountSpeedBonus = 0;
  mountedPetId: string | null = null;
  mountedPetName: string | null = null;

  path: GridPoint[] = [];
  nearestGateway: GatewayData | null = null;
  steppedGateway: GatewayData | null = null;
  private spawnGateGuard = 0;
  private insideGate = false;

  readonly container = new Container();
  private readonly shadow = new Graphics();
  private readonly sprite = new Sprite();
  private readonly marker = new Graphics();
  private readonly mount = new Sprite();
  private mountAnimator?: CharacterAnimator;
  private readonly mountBadge = new Graphics();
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

    // Subtle mount speed aura ring on ground when riding a pet mount
    this.mountBadge
      .ellipse(0, 0, 21, 8.5)
      .stroke({ color: 0x7be8b5, width: 1.6, alpha: 0.75 });
    this.mountBadge.visible = false;

    this.mount.anchor.set(0.5, 0.96);
    this.mount.visible = false;
    this.container.addChild(this.shadow, this.mountBadge, this.mount, this.sprite, this.marker);
  }

  setMountedPet(pet: { id: string; name: string; speedBonus: number } | null, spriteId?: string): void {
    this.mountAnimator = spriteId ? new CharacterAnimator(spriteId) : undefined;
    void this.mountAnimator?.preload(['stand1','walk'], ['Z','B']);
    if (pet) void this.animator.preload(['sit'], ['Z','B']);
    if (!pet) {
      this.mountedPetId = null;
      this.mountedPetName = null;
      this.mountSpeedBonus = 0;
      this.mountBadge.visible = false;
      return;
    }
    this.mountedPetId = pet.id;
    this.mountedPetName = pet.name;
    this.mountSpeedBonus = Math.max(0, pet.speedBonus);
    this.mountBadge.visible = !this.stealth && this.mountSpeedBonus > 0;
  }

  setMountSpeedBonus(speedBonusPct: number): void {
    this.mountSpeedBonus = Math.max(0, speedBonusPct);
    this.mountBadge.visible = !this.stealth && this.mountSpeedBonus > 0;
  }

  getEffectiveSpeedPx(shiftPressed: boolean): number {
    if (this.stealth) return 115;
    const base = shiftPressed ? 310 : 185;
    return base * (1 + this.mountSpeedBonus / 100);
  }

  async loadSprites(charId = '100'): Promise<void> {
    await this.animator.setCharacter(charId);
    void this.animator.preload(['sit', 'rest1', 'sitspe1', 'qianxing'], ['Z', 'B']);
    const tex = this.animator.sample(0);
    if (tex) this.sprite.texture = tex;
  }

  async setAppearance(charId: string): Promise<void> {
    await this.animator.setCharacter(charId);
    void this.animator.preload(['sit', 'rest1', 'sitspe1', 'qianxing'], ['Z', 'B']);
    const tex = this.animator.sample(0);
    if (tex) this.sprite.texture = tex;
  }

  setRestState(sitting: boolean, meditating: boolean): void {
    this.sitting = sitting;
    this.meditating = meditating;
  }

  place(a: number, b: number, protectGateSec = 0): void {
    this.a = a;
    this.b = b;
    const [wx, wy] = gridToWorld(a, b);
    this.x = wx;
    this.y = wy;
    this.container.position.set(wx, wy);
    this.container.zIndex = wy * 100 + 2;
    this.insideGate = false;
    if (protectGateSec > 0) this.spawnGateGuard = protectGateSec;
  }

  setStealth(on: boolean): void {
    this.stealth = on;
    this.sprite.alpha = on ? 0.7 : 1;
    this.sprite.tint = on ? 0x99b8ff : 0xffffff;
    this.mountBadge.visible = !on && this.mountSpeedBonus > 0;
  }

  setPath(path: GridPoint[]): void {
    this.path = path;
  }

  clearPath(): void {
    this.path = [];
  }

  setStoryFacing(dir: 'Z' | 'B', facingRight: boolean): void {
    this.dir = dir;
    this.facingRight = facingRight;
    this.side = dir === 'Z' ? (facingRight ? 1 : -1) : (facingRight ? -1 : 1);
    this.sprite.scale.x = this.side;
  }

  sampleStoryFrame(dt: number, action: AnimAction): void {
    this.mount.visible = this.mountBadge.visible = false;
    this.sprite.y = this.marker.y = 0;
    this.animator.setState(this.dir, action);
    const tex = this.animator.sample(dt, 1.15);
    if (tex) this.sprite.texture = tex;
  }

  update(
    dt: number,
    inputDx: number,
    inputDy: number,
    shiftPressed: boolean,
    collision: CollisionGrid,
    gateways: GatewayData[],
  ): void {
    this.running = shiftPressed && !this.stealth;
    const speedPx = this.getEffectiveSpeedPx(shiftPressed);
    if (this.spawnGateGuard > 0) this.spawnGateGuard = Math.max(0, this.spawnGateGuard - dt);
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

      if (inputDx !== 0) {
        this.facingRight = inputDx > 0;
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

        if (Math.abs(dx) > 0.5) this.facingRight = dx > 0;
        if (Math.abs(dy) > 0.5) this.dir = dy < 0 ? 'B' : 'Z';
        moved = true;
      }
    }

    this.moving = moved;
    this.side = this.dir === 'Z' ? (this.facingRight ? 1 : -1) : (this.facingRight ? -1 : 1);
    this.sprite.scale.x = this.side;
    this.marker.y = Math.sin(performance.now() * 0.005) * 2.5;

    const animMult = moved
      ? (shiftPressed ? 1.85 : 1.25) * (1 + Math.min(0.6, this.mountSpeedBonus / 150))
      : 1.0;
    const gait = moved ? 'walk' : 'stand1';
    this.mountAnimator?.setState(this.dir, gait);
    const frame = !this.stealth && this.mountAnimator?.sample(dt, animMult);
    this.mount.visible = !!frame;
    if (frame) {
      this.mount.texture = frame;
      this.mount.scale.x = this.side;
    }
    this.sprite.y = this.marker.y = frame ? -Math.round(this.mount.height * 0.55) : 0;
    let action: AnimAction = gait;
    if (frame) {
      action = 'sit';
    } else if (this.stealth) {
      action = moved ? 'qianxing' : 'stand1';
    } else if (this.meditating) {
      action = 'sitspe1';
    } else if (this.sitting) {
      action = 'rest1';
    }
    this.animator.setState(this.dir, action);
    const tex = this.animator.sample(dt, animMult);
    if (tex) this.sprite.texture = tex;

    let best: GatewayData | null = null;
    let bestDistSq = 2.6;
    let stepped: GatewayData | null = null;
    let steppedDistSq = 0.95;
    for (const g of gateways) {
      if (!g.enabled || g.targetMapId === '0') continue;
      const d = (this.a - g.x) ** 2 + (this.b - g.y) ** 2;
      if (d < bestDistSq) {
        bestDistSq = d;
        best = g;
      }
      if (this.spawnGateGuard <= 0 && moved && d < steppedDistSq) {
        steppedDistSq = d;
        stepped = g;
      }
    }
    this.nearestGateway = best;
    this.steppedGateway = this.insideGate ? null : stepped;
    this.insideGate = bestDistSq < 0.95;
  }
}

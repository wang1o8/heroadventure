import { Container, Graphics } from 'pixi.js';
import type { CameraController } from '../core/camera';

/* ==================== WeatherManager ==================== */

export type WeatherKind = 'none' | 'rain' | 'snow' | 'mist';

interface WeatherParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  alpha: number;
}

export class WeatherManager {
  readonly layer = new Container();
  private readonly graphics = new Graphics();
  private particles: WeatherParticle[] = [];
  weather: WeatherKind = 'none';
  intensity = 1; // 0..1

  constructor() {
    this.layer.addChild(this.graphics);
    this.layer.eventMode = 'none';
  }

  setWeather(kind: WeatherKind, intensity = 0.8): void {
    this.weather = kind;
    this.intensity = Math.max(0.1, Math.min(1, intensity));
    this.particles = [];
    this.graphics.clear();

    if (kind === 'none') return;
    const count = kind === 'rain' ? Math.round(90 * this.intensity) : kind === 'snow' ? Math.round(65 * this.intensity) : 18;
    for (let i = 0; i < count; i++) {
      this.particles.push({
        x: Math.random() * 1400,
        y: Math.random() * 860,
        vx: kind === 'rain' ? -95 : kind === 'snow' ? -18 + Math.random() * 36 : 12 + Math.random() * 14,
        vy: kind === 'rain' ? 520 + Math.random() * 180 : kind === 'snow' ? 45 + Math.random() * 40 : 0,
        size: kind === 'rain' ? 12 + Math.random() * 8 : kind === 'snow' ? 2 + Math.random() * 2.5 : 80 + Math.random() * 90,
        alpha: kind === 'mist' ? 0.08 + Math.random() * 0.07 : 0.35 + Math.random() * 0.45,
      });
    }
  }

  applyBiomeForMap(mapId: string): void {
    // Northern/Snow maps (Yên Vân / Bắc Cương) vs rainy Jiangnan/Lâm An vs clear
    if (/^(204|300|301|302)/.test(mapId)) {
      this.setWeather('snow', 0.75);
    } else if (/^(203|205|5061)/.test(mapId)) {
      this.setWeather('rain', 0.6);
    } else {
      this.setWeather('none');
    }
  }

  update(dt: number, screenW: number, screenH: number): void {
    this.graphics.clear();
    if (this.weather === 'none' || this.particles.length === 0) return;

    const w = Math.max(320, screenW);
    const h = Math.max(240, screenH);

    for (const p of this.particles) {
      p.x += p.vx * dt;
      p.y += p.vy * dt;

      if (p.y > h + 20) {
        p.y = -20;
        p.x = Math.random() * (w + 160);
      }
      if (p.x < -120) p.x = w + 40;
      if (p.x > w + 120) p.x = -40;

      if (this.weather === 'rain') {
        this.graphics
          .moveTo(p.x, p.y)
          .lineTo(p.x - 4, p.y + p.size)
          .stroke({ color: 0xa9d2f5, width: 1.2, alpha: p.alpha });
      } else if (this.weather === 'snow') {
        this.graphics
          .circle(p.x, p.y, p.size)
          .fill({ color: 0xf4f9ff, alpha: p.alpha });
      } else {
        this.graphics
          .ellipse(p.x, p.y, p.size, p.size * 0.42)
          .fill({ color: 0xdbe6de, alpha: p.alpha });
      }
    }
  }
}

/* ==================== FlockManager (Birds, Butterflies, Dragonflies, Frogs) ==================== */

export interface FlockGroupConfig {
  id: string;
  minCount: number;
  maxCount: number;
  members: Array<{ k: string; v: number[] }>;
  scareRange: number;
  staticPos: boolean;
}

export interface FlockCreature {
  id: string;
  groupId: string;
  kind: 'bird' | 'butterfly' | 'dragonfly' | 'frog' | 'crab';
  x: number;
  y: number;
  vx: number;
  vy: number;
  phase: number;
  scareRangePx: number;
  staticPos: boolean;
  scaredTimer: number;
}

let cachedFlocks: FlockGroupConfig[] | null = null;

export async function loadFlockConfigs(): Promise<FlockGroupConfig[]> {
  if (cachedFlocks) return cachedFlocks;
  const res = await fetch('./data/systems/flocks.json');
  if (!res.ok) throw new Error(`Không tải được flocks.json (${res.status})`);
  cachedFlocks = (await res.json()) as FlockGroupConfig[];
  return cachedFlocks;
}

function classifyCreature(key: string): FlockCreature['kind'] {
  const lower = key.toLowerCase();
  if (lower.includes('bird')) return 'bird';
  if (lower.includes('butterfly')) return 'butterfly';
  if (lower.includes('dragonfly')) return 'dragonfly';
  if (lower.includes('frog')) return 'frog';
  return 'crab';
}

export class FlockManager {
  readonly layer = new Container();
  private readonly graphics = new Graphics();
  private groups: FlockGroupConfig[] = [];
  creatures: FlockCreature[] = [];

  constructor(groups: FlockGroupConfig[] = []) {
    this.groups = groups;
    this.layer.addChild(this.graphics);
    this.layer.eventMode = 'none';
  }

  setGroups(groups: FlockGroupConfig[]): void {
    this.groups = groups;
  }

  spawnForMap(bounds: { minX: number; maxX: number; minY: number; maxY: number }, seedCount = 6): void {
    this.creatures = [];
    this.graphics.clear();
    if (this.groups.length === 0) return;

    const spanX = Math.max(120, bounds.maxX - bounds.minX);
    const spanY = Math.max(120, bounds.maxY - bounds.minY);

    for (let g = 0; g < seedCount; g++) {
      const cfg = this.groups[g % this.groups.length];
      const count = cfg.minCount + Math.floor(Math.random() * Math.max(1, cfg.maxCount - cfg.minCount + 1));
      const baseX = bounds.minX + Math.random() * spanX;
      const baseY = bounds.minY + Math.random() * spanY;
      const key = cfg.members[0]?.k ?? 'Bird276';
      const kind = classifyCreature(key);

      for (let i = 0; i < count; i++) {
        this.creatures.push({
          id: `${cfg.id}_${g}_${i}`,
          groupId: cfg.id,
          kind,
          x: baseX + (Math.random() - 0.5) * 48,
          y: baseY + (Math.random() - 0.5) * 32,
          vx: cfg.staticPos ? 0 : (Math.random() - 0.5) * 24,
          vy: cfg.staticPos ? 0 : (Math.random() - 0.5) * 14,
          phase: Math.random() * Math.PI * 2,
          scareRangePx: (cfg.scareRange || 2) * 48,
          staticPos: cfg.staticPos,
          scaredTimer: 0,
        });
      }
    }
  }

  scareFlocks(worldX?: number, worldY?: number, radiusPx = 180): number {
    let scared = 0;
    for (const c of this.creatures) {
      if (worldX !== undefined && worldY !== undefined) {
        const dist = Math.hypot(c.x - worldX, c.y - worldY);
        if (dist > Math.max(radiusPx, c.scareRangePx)) continue;
        const angle = Math.atan2(c.y - worldY, c.x - worldX);
        c.vx = Math.cos(angle) * 130;
        c.vy = Math.sin(angle) * 85 - 40;
      } else {
        c.vx = (Math.random() - 0.5) * 160;
        c.vy = -80 - Math.random() * 50;
      }
      c.scaredTimer = 2.4;
      scared++;
    }
    return scared;
  }

  update(dt: number, heroX: number, heroY: number, camera?: CameraController): void {
    this.graphics.clear();
    const view = camera?.getVisibleWorldRect(120);

    for (const c of this.creatures) {
      c.phase += dt * (c.kind === 'butterfly' ? 8 : c.kind === 'bird' ? 6 : 4);
      const distHero = Math.hypot(c.x - heroX, c.y - heroY);
      if (distHero < c.scareRangePx && c.scaredTimer <= 0) {
        const angle = Math.atan2(c.y - heroY, c.x - heroX);
        c.vx = Math.cos(angle) * 115;
        c.vy = Math.sin(angle) * 75 - 25;
        c.scaredTimer = 1.8;
      }

      if (c.scaredTimer > 0) {
        c.scaredTimer = Math.max(0, c.scaredTimer - dt);
        c.x += c.vx * dt;
        c.y += c.vy * dt;
        if (c.scaredTimer === 0 && c.staticPos) {
          c.vx = 0;
          c.vy = 0;
        }
      } else if (!c.staticPos) {
        c.x += (c.vx + Math.cos(c.phase * 0.5) * 8) * dt;
        c.y += (c.vy + Math.sin(c.phase * 0.7) * 5) * dt;
      }

      if (view && (c.x < view.left || c.x > view.right || c.y < view.top || c.y > view.bottom)) {
        continue;
      }

      const bob = Math.sin(c.phase) * 2.5;
      if (c.kind === 'butterfly') {
        const wing = 3 + Math.abs(Math.sin(c.phase)) * 3;
        this.graphics.ellipse(c.x - wing * 0.5, c.y + bob, wing * 0.6, 2.2).fill({ color: 0xf7d07a, alpha: 0.9 });
        this.graphics.ellipse(c.x + wing * 0.5, c.y + bob, wing * 0.6, 2.2).fill({ color: 0xf7a87a, alpha: 0.9 });
      } else if (c.kind === 'dragonfly') {
        this.graphics.rect(c.x - 4, c.y + bob, 8, 1.5).fill({ color: 0x62d9e8, alpha: 0.9 });
        this.graphics.ellipse(c.x, c.y + bob - 2, 2, 4).fill({ color: 0xdff8ff, alpha: 0.65 });
      } else if (c.kind === 'frog') {
        const hop = c.scaredTimer > 0 ? Math.abs(Math.sin(c.phase * 2)) * 8 : 0;
        this.graphics.circle(c.x, c.y - hop, 3.5).fill({ color: 0x5ca84f, alpha: 0.95 });
      } else if (c.kind === 'crab') {
        this.graphics.ellipse(c.x, c.y, 4, 2.6).fill({ color: 0xc95f3c, alpha: 0.95 });
      } else {
        // Bird silhouette
        const flap = Math.sin(c.phase * 1.4) * 3;
        this.graphics
          .moveTo(c.x - 5, c.y + bob - flap)
          .lineTo(c.x, c.y + bob)
          .lineTo(c.x + 5, c.y + bob - flap)
          .stroke({ color: 0x2c241c, width: 1.6, alpha: 0.85 });
      }
    }
  }
}

/* ==================== MeditationManager & SitManager ==================== */

export interface RecoveryTickResult {
  active: boolean;
  mode: 'sit' | 'meditate' | 'idle';
  hpRestored: number;
  mpRestored: number;
  staminaRestored: number;
  elapsedSec: number;
}

export class SitManager {
  sitting = false;
  elapsedSec = 0;

  startSit(): void {
    this.sitting = true;
    this.elapsedSec = 0;
  }

  stopSit(): void {
    this.sitting = false;
  }

  tick(dt: number, maxStamina: number, maxHp: number): RecoveryTickResult {
    if (!this.sitting) {
      return { active: false, mode: 'idle', hpRestored: 0, mpRestored: 0, staminaRestored: 0, elapsedSec: this.elapsedSec };
    }
    this.elapsedSec += dt;
    return {
      active: true,
      mode: 'sit',
      hpRestored: Math.max(1, Math.round(maxHp * 0.02 * dt * 10) / 10),
      mpRestored: 0,
      staminaRestored: Math.max(1, Math.round(maxStamina * 0.06 * dt * 10) / 10),
      elapsedSec: this.elapsedSec,
    };
  }
}

export class MeditationManager {
  meditating = false;
  elapsedSec = 0;

  startMeditation(): void {
    this.meditating = true;
    this.elapsedSec = 0;
  }

  stopMeditation(): void {
    this.meditating = false;
  }

  tick(dt: number, maxHp: number, maxMp: number, maxStamina: number, internalLevel = 1): RecoveryTickResult {
    if (!this.meditating) {
      return { active: false, mode: 'idle', hpRestored: 0, mpRestored: 0, staminaRestored: 0, elapsedSec: this.elapsedSec };
    }
    this.elapsedSec += dt;
    const mult = 1 + Math.max(0, internalLevel) * 0.12;
    return {
      active: true,
      mode: 'meditate',
      hpRestored: Math.round(maxHp * 0.05 * mult * dt),
      mpRestored: Math.round(maxMp * 0.08 * mult * dt),
      staminaRestored: Math.round(maxStamina * 0.05 * mult * dt),
      elapsedSec: this.elapsedSec,
    };
  }
}

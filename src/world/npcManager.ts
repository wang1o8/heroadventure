import { Assets, Container, Graphics, Sprite, Text, TextStyle, Texture } from 'pixi.js';
import {
  BLOCK_BUILDING,
  BLOCK_TILEMAP,
  BLOCK_WALL,
  CollisionGrid,
} from '../core/collision';
import { cellKey, gridToWorld, worldToGrid } from '../core/isoMath';
import { findPath } from '../core/pathfinding';
import { RelationStore } from '../core/relations';
import type { GridPoint, NpcDef } from '../types';
import { CharacterAnimator } from './animator';
import type { Resident } from './npcCalendar';

export const NPC_INTERACT_RADIUS = 96;

export interface Motion {
  a: number;
  b: number;
  wait: number;
  index: number;
  path: GridPoint[];
  leaving: boolean;
}
export type MotionSave = Record<string, Motion>;

export interface ViewOfSightConfig {
  rangeTiles: number;
  halfAngleCos: number; // e.g., cos(48deg) ~ 0.669
  fillRatePerSec: number;
  decayRatePerSec: number;
}

export interface NpcPerceptionState {
  npcId: string;
  uid?: number;
  name: string;
  perception: number; // 0..100
  alerted: boolean;
  inSight: boolean;
  a: number;
  b: number;
  x: number;
  y: number;
}

export interface SpawnedNpc {
  def: NpcDef;
  resident: Resident;
  motion: Motion;
  a: number;
  b: number;
  x: number;
  y: number;
  container: Container;
  sprite: Sprite;
  highlightSprite: Sprite;
  animator: CharacterAnimator;
  ring: Graphics;
  nameText: Text;
  dot: Graphics;
  talkBubble: Container;
  visionCone: Graphics;
  perceptionBar: Graphics;
  alertText: Text;
  stunRemain: number;
  poisoned: boolean;
  aggroActive: boolean;
  perception: number; // 0..100 HeadPerceptionView
  inSight: boolean;
  sightConfig: ViewOfSightConfig;
  chasePathTimer: number;
  chasePath: GridPoint[];
}

const SIGHT_OCCLUDING_MASK = BLOCK_TILEMAP | BLOCK_WALL | BLOCK_BUILDING;

export class NpcSightManager {
  /**
   * Tile-accurate DDA/Bresenham line-of-sight check against CollisionGrid walls/buildings.
   */
  hasLineOfSight(
    grid: CollisionGrid,
    a0: number,
    b0: number,
    a1: number,
    b1: number,
  ): boolean {
    const dx = a1 - a0;
    const dy = b1 - b0;
    const dist = Math.hypot(dx, dy);
    if (dist <= 0.75) return true;

    const steps = Math.max(2, Math.ceil(dist * 3));
    const startCell = cellKey(Math.round(a0), Math.round(b0));
    const endCell = cellKey(Math.round(a1), Math.round(b1));

    for (let i = 1; i < steps; i++) {
      const t = i / steps;
      const sa = Math.round(a0 + dx * t);
      const sb = Math.round(b0 + dy * t);
      const k = cellKey(sa, sb);
      if (k === startCell || k === endCell) continue;
      if ((grid.getBlockReason(sa, sb) & SIGHT_OCCLUDING_MASK) !== 0) {
        return false;
      }
    }
    return true;
  }

  /**
   * Compute NPC world-space facing unit vector from sprite scale and Z/B direction.
   */
  getFacingVectorWorld(npc: Pick<SpawnedNpc, 'sprite'> & { motion?: Motion; resident?: Resident }): [number, number] {
    const facingRight = npc.sprite.scale.x >= 0;
    // Slightly tilted down-right / down-left for isometric visual cone clarity
    return [facingRight ? 0.96 : -0.96, 0.28];
  }

  /**
   * Check whether Hero is inside NPC's unoccluded ViewOfSight cone.
   */
  isTargetInSightCone(
    npc: { a: number; b: number; x: number; y: number; sprite: Sprite; sightConfig: ViewOfSightConfig },
    targetA: number,
    targetB: number,
    targetX: number,
    targetY: number,
    grid: CollisionGrid,
    stealthActive = false,
  ): boolean {
    const tileDist = Math.hypot(targetA - npc.a, targetB - npc.b);
    const effectiveRange = stealthActive ? npc.sightConfig.rangeTiles * 0.8 : npc.sightConfig.rangeTiles;
    if (tileDist > effectiveRange) return false;
    if (tileDist <= 0.85) return this.hasLineOfSight(grid, npc.a, npc.b, targetA, targetB);

    const [fx, fy] = this.getFacingVectorWorld(npc);
    const dx = targetX - npc.x;
    const dy = targetY - npc.y;
    const len = Math.max(1, Math.hypot(dx, dy));
    const dot = (dx / len) * fx + (dy / len) * fy;
    if (dot < npc.sightConfig.halfAngleCos) return false;

    return this.hasLineOfSight(grid, npc.a, npc.b, targetA, targetB);
  }

  /**
   * Cast occluded fan rays in world space so the rendered ViewOfSight polygon stops cleanly at walls!
   */
  computeOccludedConePolygon(
    npc: { a: number; b: number; x: number; y: number; sprite: Sprite },
    grid: CollisionGrid,
    coneLenPx: number,
    halfAngleRad: number,
    rayCount = 11,
  ): Array<{ lx: number; ly: number }> {
    const [fx, fy] = this.getFacingVectorWorld(npc);
    const baseAngle = Math.atan2(fy, fx);
    const pts: Array<{ lx: number; ly: number }> = [{ lx: 0, ly: -8 }];
    const stepCount = 8;

    for (let r = 0; r < rayCount; r++) {
      const frac = rayCount === 1 ? 0 : (r / (rayCount - 1)) * 2 - 1;
      const ang = baseAngle + frac * halfAngleRad;
      const ux = Math.cos(ang);
      const uy = Math.sin(ang);

      let hitDist = coneLenPx;
      for (let s = 1; s <= stepCount; s++) {
        const d = (coneLenPx * s) / stepCount;
        const wx = npc.x + ux * d;
        const wy = npc.y + uy * d;
        const [fga, fgb] = worldToGrid(wx, wy);
        const ga = Math.round(fga);
        const gb = Math.round(fgb);
        if ((grid.getBlockReason(ga, gb) & SIGHT_OCCLUDING_MASK) !== 0) {
          hitDist = (coneLenPx * (s - 0.5)) / stepCount;
          break;
        }
      }
      pts.push({ lx: ux * hitDist, ly: -8 + uy * hitDist });
    }
    return pts;
  }

  /**
   * Pure HeadPerceptionView state step: fills 0..100 when in sight, decays when out of sight.
   */
  stepPerception(
    current: number,
    inSight: boolean,
    dt: number,
    cfg: ViewOfSightConfig,
    opts?: { stealth?: boolean; distTiles?: number },
  ): number {
    if (dt <= 0) return current;
    if (inSight) {
      const distFactor =
        opts?.distTiles !== undefined
          ? Math.max(0.55, 1.35 - opts.distTiles / Math.max(2, cfg.rangeTiles * 1.4))
          : 1;
      const stealthFactor = opts?.stealth ? 0.68 : 1.0;
      return Math.min(100, current + cfg.fillRatePerSec * distFactor * stealthFactor * dt);
    }
    return Math.max(0, current - cfg.decayRatePerSec * dt);
  }
}

const NAME_STYLE = new TextStyle({
  fontFamily: 'Segoe UI, system-ui, sans-serif',
  fontSize: 12,
  fontWeight: '600',
  fill: 0xfff3d4,
  stroke: { color: 0x1b1410, width: 3 },
});

const ALERT_STYLE = new TextStyle({
  fontFamily: 'Segoe UI, system-ui, sans-serif',
  fontSize: 16,
  fontWeight: '900',
  fill: 0xff4c42,
  stroke: { color: 0x1e0807, width: 3 },
});

const BUBBLE_DOT_STYLE = new TextStyle({
  fontFamily: 'Segoe UI, system-ui, sans-serif',
  fontSize: 12,
  fontWeight: '900',
  fill: 0x2b1509,
});

function safeTextWidth(textObj: Text): number {
  if (typeof document === 'undefined') {
    return Math.max(24, String(textObj.text || '').length * 5.2 * (textObj.scale.x || 1));
  }
  try {
    return textObj.width;
  } catch {
    return Math.max(24, String(textObj.text || '').length * 5.2 * (textObj.scale.x || 1));
  }
}

function formatNpcNameplate(def: NpcDef, hostile: boolean, stunTag: string): string {
  const title = def.title?.trim().replace(/Yến Tử Oa/g, 'Yến Tử Ổ');
  const baseName =
    title && title !== def.name.trim() ? `${title} · ${def.name}` : def.name;
  return `${hostile ? '⚔ ' : ''}${baseName}${stunTag}`;
}

export class NpcManager {
  isBound: (uid?: number) => boolean = () => false;
  readonly spawned: SpawnedNpc[] = [];
  readonly sightManager = new NpcSightManager();
  nearestNpc: SpawnedNpc | null = null;
  /** Post-battle / map-entry grace period so hostile NPCs don't insta-retrigger on spawn */
  private aggroGrace = 1.6;
  private combatHiddenNpcIds = new Set<string>();
  private bubbleTex: Texture | null = null;
  private bubbleLoading = false;

  setAggroGrace(sec: number): void {
    this.aggroGrace = Math.max(this.aggroGrace, sec);
  }

  private ensureBubbleTexture(): void {
    if (this.bubbleTex || this.bubbleLoading) return;
    this.bubbleLoading = true;
    void Assets.load('./assets/ui/dialog/Bubble.png')
      .then((tex) => {
        this.bubbleTex = tex as Texture;
        for (const n of this.spawned) {
          this.applyBubbleTexture(n);
        }
      })
      .catch(() => {
        this.bubbleLoading = false;
      });
  }

  private applyBubbleTexture(n: SpawnedNpc): void {
    if (!this.bubbleTex || n.talkBubble.destroyed) return;
    const bg = n.talkBubble.children[0];
    if (bg instanceof Sprite && !bg.destroyed) {
      bg.texture = this.bubbleTex;
      bg.scale.set(0.38);
      bg.alpha = 1;
    } else {
      if (bg) {
        n.talkBubble.removeChild(bg);
        bg.destroy();
      }
      const sp = new Sprite(this.bubbleTex);
      sp.anchor.set(0.5, 0.85);
      sp.scale.set(0.38);
      n.talkBubble.addChildAt(sp, 0);
    }
  }

  private isNpcCombatHidden(def: NpcDef): boolean {
    if (this.combatHiddenNpcIds.size === 0) return false;
    if (this.combatHiddenNpcIds.has(def.id)) return true;
    if (def.uid && this.combatHiddenNpcIds.has(String(def.uid))) return true;
    return false;
  }

  /** Hide participating NPCs while on-map combat renders them in CombatMapOverlay, and restore afterward */
  setCombatHiddenNpcs(npcIds: Set<string>): void {
    this.combatHiddenNpcIds = new Set(npcIds);
    for (const n of this.spawned) {
      const hidden = this.isNpcCombatHidden(n.def);
      n.container.visible = !hidden;
      if (hidden && this.nearestNpc === n) {
        this.nearestNpc = null;
      }
    }
  }

  clear(entityLayer: Container): void {
    for (const n of this.spawned) {
      entityLayer.removeChild(n.container);
      n.container.destroy({ children: true });
    }
    this.spawned.length = 0;
    this.nearestNpc = null;
    this.aggroGrace = 1.6;
  }

  snapshot(): MotionSave {
    return Object.fromEntries(
      this.spawned.map((n) => [
        n.resident.route.key,
        { ...n.motion, a: n.a, b: n.b, path: n.motion.path.map((p) => ({ ...p })) },
      ]),
    );
  }

  exportMotionSave(): MotionSave {
    return this.snapshot();
  }

  importMotionSave(data: MotionSave, collision?: CollisionGrid): void {
    if (!data || typeof data !== 'object') return;
    for (const n of this.spawned) {
      const saved = data[n.resident.route.key];
      if (!saved || !n.resident.route.points[saved.index]) continue;
      if (collision && !collision.isWalkable(saved.a, saved.b)) continue;
      n.motion = {
        a: Number(saved.a) || n.a,
        b: Number(saved.b) || n.b,
        wait: Number(saved.wait) || 0,
        index: Number(saved.index) || 0,
        path: Array.isArray(saved.path) ? saved.path.map((p) => ({ a: p.a, b: p.b })) : [],
        leaving: Boolean(saved.leaving),
      };
      n.a = n.motion.a;
      n.b = n.motion.b;
      [n.x, n.y] = gridToWorld(n.a, n.b);
      n.container.position.set(n.x, n.y);
      n.container.zIndex = n.y * 100 + 2;
    }
  }

  getNpcPerceptionStates(): NpcPerceptionState[] {
    return this.spawned.map((n) => ({
      npcId: n.def.id,
      uid: n.def.uid,
      name: n.def.name,
      perception: Math.round(n.perception),
      alerted: n.aggroActive || n.perception >= 100,
      inSight: n.inSight,
      a: n.a,
      b: n.b,
      x: n.x,
      y: n.y,
    }));
  }

  getPerception(npcId: string): number {
    return this.spawned.find((n) => n.def.id === npcId)?.perception ?? 0;
  }

  resetPerception(npcId?: string): void {
    for (const n of this.spawned) {
      if (!npcId || n.def.id === npcId) {
        n.perception = 0;
        n.inSight = false;
        n.aggroActive = false;
        n.alertText.visible = false;
        n.perceptionBar.visible = false;
      }
    }
  }

  sync(
    _mapId: string,
    list: Resident[],
    collision: CollisionGrid,
    entityLayer: Container,
    relations: RelationStore,
    available: Set<number>,
    resume: MotionSave = {},
  ): void {
    this.ensureBubbleTexture();
    const alive = new Set(list.map((r) => r.route.key));
    for (let i = this.spawned.length - 1; i >= 0; i--) {
      const n = this.spawned[i];
      if (!alive.has(n.resident.route.key)) {
        entityLayer.removeChild(n.container);
        n.container.destroy({ children: true });
        this.spawned.splice(i, 1);
        if (n === this.nearestNpc) this.nearestNpc = null;
      } else {
        available.delete(cellKey(n.a, n.b));
      }
    }

    for (const resident of list) {
      const { def, route } = resident;
      const existing = this.spawned.find((n) => n.resident.route.key === route.key);
      if (existing) {
        if (existing.resident.slot?.start !== resident.slot?.start) {
          const motion = existing.motion;
          motion.leaving = false;
          motion.path = [];
          motion.wait = this.dwell(resident, motion.index);
        }
        existing.resident = resident;
        existing.container.visible = !this.isNpcCombatHidden(def);
        continue;
      }

      const saved = resume[route.key];
      const restored = saved && route.points[saved.index] && collision.isWalkable(saved.a, saved.b);
      const [sa, sb] = restored
        ? [saved.a, saved.b]
        : available.size > 0
          ? collision.findNearestWalkable(def.a, def.b, available)
          : collision.findNearestWalkable(def.a, def.b);
      available.delete(cellKey(sa, sb));
      const [wx, wy] = gridToWorld(sa, sb);
      const motion: Motion = restored
        ? structuredClone(saved)
        : { a: sa, b: sb, index: 0, wait: this.dwell(resident, 0), path: [], leaving: false };

      const container = new Container();
      container.position.set(wx, wy);
      container.zIndex = wy * 100 + 2;
      container.visible = !this.isNpcCombatHidden(def);

      const ring = new Graphics();
      ring.ellipse(0, 0, 22, 10).stroke({ color: 0xf4cf76, width: 2, alpha: 0.85 });
      ring.visible = false;

      const shadow = new Graphics();
      shadow.ellipse(0, 0, 15, 6).fill({ color: 0x16110e, alpha: 0.45 });

      const animator = new CharacterAnimator(def.spriteId || '277');

      // Crisp white outline/glow silhouette behind NPC sprite (only shown when nearest in range)
      const highlightSprite = new Sprite(Texture.EMPTY);
      highlightSprite.anchor.set(0.5, 0.96);
      highlightSprite.tint = 0xffffff;
      highlightSprite.blendMode = 'add';
      highlightSprite.alpha = 0.55;
      highlightSprite.visible = false;

      const sp = new Sprite(Texture.WHITE);
      sp.anchor.set(0.5, 0.96);
      sp.width = 24;
      sp.height = 56;
      sp.alpha = 0.01;

      const hostile = relations.isHostile(def.id, def.factionId, def.initialFavor);
      const nameText = new Text({
        text: formatNpcNameplate(def, hostile, ''),
        style: NAME_STYLE,
        resolution: 4,
      });
      nameText.anchor.set(0.5, 1);
      nameText.scale.set(0.68);
      nameText.position.set(0, -76);

      const favor = relations.getFavor(def.id, def.initialFavor);
      const rank = relations.getRank(hostile ? Math.min(favor, -60) : favor);
      const dot = new Graphics();
      dot.circle(safeTextWidth(nameText) / 2 + 8, -83, 4).fill({ color: rank.color });

      // Overhead '..' speech bubble (Bubble.png) shown only when nearest in interact range
      const talkBubble = new Container();
      talkBubble.position.set(0, -96);
      talkBubble.visible = false;
      if (this.bubbleTex) {
        const bg = new Sprite(this.bubbleTex);
        bg.anchor.set(0.5, 0.85);
        bg.scale.set(0.38);
        talkBubble.addChild(bg);
      } else {
        const fallbackBg = new Graphics();
        fallbackBg
          .roundRect(-14, -24, 28, 20, 7)
          .fill({ color: 0xfffaf0, alpha: 0.95 })
          .stroke({ color: 0x5c3a1d, width: 1.5 });
        talkBubble.addChild(fallbackBg);
      }
      const bubbleDots = new Text({ text: '..', style: BUBBLE_DOT_STYLE, resolution: 3 });
      bubbleDots.anchor.set(0.5, 0.5);
      bubbleDots.position.set(0, -15);
      talkBubble.addChild(bubbleDots);

      const visionCone = new Graphics();
      visionCone.visible = false;

      const perceptionBar = new Graphics();
      perceptionBar.visible = false;

      const alertText = new Text({ text: '❗', style: ALERT_STYLE, resolution: 3 });
      alertText.anchor.set(0.5, 1);
      alertText.position.set(0, -96);
      alertText.visible = false;

      container.addChild(
        visionCone,
        ring,
        shadow,
        highlightSprite,
        sp,
        nameText,
        dot,
        talkBubble,
        perceptionBar,
        alertText,
      );
      entityLayer.addChild(container);

      const sightConfig: ViewOfSightConfig = {
        rangeTiles: def.isWildBeast ? 7.5 : def.isBandit ? 6.8 : 6.0,
        halfAngleCos: 0.42, // ~65 degree half-cone
        fillRatePerSec: def.isWildBeast ? 78 : 55,
        decayRatePerSec: 26,
      };

      const entry: SpawnedNpc = {
        def,
        resident,
        motion,
        a: sa,
        b: sb,
        x: wx,
        y: wy,
        container,
        sprite: sp,
        highlightSprite,
        animator,
        ring,
        nameText,
        dot,
        talkBubble,
        visionCone,
        perceptionBar,
        alertText,
        stunRemain: 0,
        poisoned: false,
        aggroActive: false,
        perception: 0,
        inSight: false,
        sightConfig,
        chasePathTimer: 0,
        chasePath: [],
      };
      this.spawned.push(entry);

      if (def.uid === 10084 || def.uid === 10092) void animator.preload(['sit']);
    if (route.points.length > 1 || resident.slot || hostile) void animator.preload(['walk'], ['Z', 'B']);
      if (route.points.some((p) => p.work)) void animator.preload(['work1'], ['Z', 'B']);
      void animator.preload(['stand1'], ['Z', 'B']).then(() => {
        if (sp.destroyed) return;
        const tex = animator.sample(0);
        if (tex) {
          sp.texture = tex;
          const side = sp.scale.x < 0 ? -1 : 1;
          sp.scale.set(side, 1);
          sp.alpha = 1;
          highlightSprite.texture = tex;
          highlightSprite.scale.set(side * 1.07, 1.04);
          const h = Math.max(48, tex.height);
          nameText.position.set(0, -h - 6);
          talkBubble.position.set(0, -h - 24);
          alertText.position.set(0, -h - 24);
          dot.clear();
          this.layoutLabels(relations);
        } else {
          const fb = new CharacterAnimator('277');
          void fb.preload(['stand1'], ['Z']).then(() => {
            const ft = fb.sample(0);
            if (ft && !sp.destroyed) {
              sp.texture = ft;
              sp.scale.set(1, 1);
              sp.alpha = 1;
              highlightSprite.texture = ft;
              highlightSprite.scale.set(1.07, 1.04);
              this.layoutLabels(relations);
            }
          });
        }
      });
    }
    this.refreshRelationColors(relations);
  }

  private layoutLabels(relations: RelationStore): void {
    const placed: { x: number; y: number; half: number }[] = [];
    for (const npc of [...this.spawned].sort((a, b) => b.y - a.y)) {
      const label = npc.nameText;
      if (!label || label.destroyed) continue;
      const half = safeTextWidth(label) / 2 + 8;
      let y = npc.y - Math.max(48, npc.sprite.height) - 6;
      while (placed.some((p) => Math.abs(p.x - npc.x) < p.half + half && Math.abs(p.y - y) < 18)) y -= 18;
      label.y = y - npc.y;
      npc.talkBubble.y = label.y - 18;
      npc.alertText.y = label.y - 22;
      placed.push({ x: npc.x, y, half });
    }
    this.refreshRelationColors(relations);
  }

  refreshRelationColors(relations: RelationStore): void {
    for (const n of this.spawned) {
      const hostile = relations.isHostile(n.def.id, n.def.factionId, n.def.initialFavor);
      const favor = relations.getFavor(n.def.id, n.def.initialFavor);
      const rank = relations.getRank(hostile ? Math.min(favor, -60) : favor);
      n.dot.clear();
      const nameObj = n.nameText;
      if (!nameObj || nameObj.destroyed) continue;
      const stunTag = this.isBound(n.def.uid) ? " [Bị trói]" : n.stunRemain > 0 ? ' [Điểm huyệt]' : n.poisoned ? ' [Trúng độc]' : '';
      nameObj.text = formatNpcNameplate(n.def, hostile, stunTag);
      nameObj.style = new TextStyle({
        fontFamily: 'Segoe UI, system-ui, sans-serif',
        fontSize: 12,
        fontWeight: hostile ? '700' : '600',
        fill: hostile ? 0xff6b5e : n.stunRemain > 0 ? 0x9cd1ff : 0xfff3d4,
        stroke: { color: 0x1b1410, width: 3 },
      });
      n.dot.circle(safeTextWidth(nameObj) / 2 + 5, nameObj.position.y - 5, 2.5).fill({ color: rank.color });
    }
  }

  /** Check whether Hero is outside this NPC's front vision cone (behind them!) */
  isHeroBehindNpc(n: SpawnedNpc, heroX: number, heroY: number): boolean {
    const faceDirX = n.sprite.scale.x >= 0 ? 1 : -1;
    const dx = heroX - n.x;
    const dy = heroY - n.y;
    const len = Math.max(1, Math.hypot(dx, dy));
    return (dx / len) * faceDirX <= 0.15;
  }

  stunNpc(npcId: string, sec = 22): void {
    const n = this.spawned.find((x) => x.def.id === npcId);
    if (n) {
      n.stunRemain = sec;
      n.perception = 0;
      n.inSight = false;
      n.perceptionBar.visible = false;
    }
  }

  poisonNpc(npcId: string): void {
    const n = this.spawned.find((x) => x.def.id === npcId);
    if (n) n.poisoned = true;
  }

  findAtWorldPos(wx: number, wy: number): SpawnedNpc | null {
    for (let i = this.spawned.length - 1; i >= 0; i--) {
      const n = this.spawned[i];
      if (!n.container.visible) continue;
      if (Math.abs(wx - n.x) <= 28 && wy >= n.y - 84 && wy <= n.y + 12) {
        return n;
      }
    }
    return null;
  }

  findByUid(uid: number): SpawnedNpc | null {
    if (!uid) return null;
    return this.spawned.find((n) => n.def.uid === uid) ?? null;
  }

  faceHero(npcId: string, heroX: number): void {
    const npc = this.spawned.find((n) => n.def.id === npcId);
    if (!npc) return;
    npc.sprite.scale.x = heroX >= npc.x ? 1 : -1;
    npc.highlightSprite.scale.x = npc.sprite.scale.x * 1.07;
    npc.animator.setState('Z', 'stand1');
  }

  stopTalking(): void {
    for (const n of this.spawned) {
      n.animator.setState('Z', 'stand1');
    }
  }

  private dwell(resident: Resident, i: number): number {
    const p = resident.route.points[i];
    return Math.max(0.25, p.min + Math.floor(Math.random() * (p.max - p.min + 1))) * (p.quarter ? 25 / 8 : 1);
  }

  private advance(n: SpawnedNpc, dt: number, grid: CollisionGrid, quarter: number, occupied: Set<number>): void {
    const m = n.motion;
    const { route, slot } = n.resident;
    const stops = route.points;
    const departing = !!slot && (slot.end - quarter + 96) % 96 === 1 && (slot.a !== 0 || slot.b !== 0);
    if (departing && !m.leaving) {
      m.leaving = true;
      m.path = findPath(grid, n.a, n.b, slot.a, slot.b);
    }
    if (!m.path.length && !m.leaving && stops.length > 1 && (m.wait -= dt) <= 0) {
      m.index = (m.index + 1) % stops.length;
      const goal = stops[m.index];
      m.path = findPath(grid, n.a, n.b, goal.a, goal.b);
      m.wait = this.dwell(n.resident, m.index);
    }
    const p = stops[m.index];
    const target = m.path[0];
    if (!target) {
      n.sprite.scale.x = p.dir === 0 || p.dir === 2 ? 1 : -1;
      n.animator.setState(p.dir < 2 ? 'Z' : 'B', p.work ? 'work1' : 'stand1');
      return;
    }
    const [tx, ty] = gridToWorld(target.a, target.b);
    const dx = tx - n.x;
    const dy = ty - n.y;
    const step = Math.min(1, (dt * 85) / Math.max(0.001, Math.hypot(dx, dy)));
    const a = n.a + (target.a - n.a) * step;
    const b = n.b + (target.b - n.b) * step;
    const key = cellKey(a, b);
    if (occupied.has(key) && key !== cellKey(n.a, n.b)) {
      n.animator.setState('Z', 'stand1');
      if (!m.leaving && (m.wait -= dt) < -1) m.path = [];
      return;
    }
    occupied.delete(cellKey(n.a, n.b));
    occupied.add(key);
    n.a = a;
    n.b = b;
    [n.x, n.y] = gridToWorld(a, b);
    n.container.position.set(n.x, n.y);
    n.container.zIndex = n.y * 100 + 2;
    const dir: 'Z' | 'B' = dy < 0 ? 'B' : 'Z';
    if (Math.abs(dx) > 0.05) {
      const facingRight = dx > 0;
      n.sprite.scale.x = dir === 'Z' ? (facingRight ? 1 : -1) : (facingRight ? -1 : 1);
    }
    n.animator.setState(dir, 'walk');
    if (step === 1) m.path.shift();
  }

  private renderHeadPerceptionBar(n: SpawnedNpc): void {
    if (n.perception <= 1 && !n.aggroActive) {
      n.perceptionBar.visible = false;
      return;
    }
    const nameObj = n.nameText;
    const barY = (nameObj ? nameObj.position.y : -76) - 18;
    const w = 36;
    const h = 5;
    const pct = Math.max(0, Math.min(1, n.perception / 100));
    const fillColor = pct >= 0.99 ? 0xff3b30 : pct >= 0.55 ? 0xff9f2e : 0xf4cf56;

    n.perceptionBar.clear();
    n.perceptionBar
      .rect(-w / 2, barY, w, h)
      .fill({ color: 0x16110d, alpha: 0.85 })
      .stroke({ color: 0x8f7448, width: 1 });
    if (pct > 0) {
      n.perceptionBar
        .rect(-w / 2 + 1, barY + 1, Math.max(1, (w - 2) * pct), h - 2)
        .fill({ color: fillColor });
    }
    n.perceptionBar.visible = true;
  }

  update(
    dt: number,
    heroA: number,
    heroB: number,
    grid: CollisionGrid,
    quarter: number,
    held: SpawnedNpc | null,
    opts?: {
      stealth?: boolean;
      relations?: RelationStore;
      onHostileAggro?: (npc: NpcDef) => void;
    },
  ): void {
    if (this.aggroGrace > 0) this.aggroGrace = Math.max(0, this.aggroGrace - dt);
    const occupied = new Set(this.spawned.map((n) => cellKey(n.a, n.b)));
    occupied.add(cellKey(heroA, heroB));
    let best: SpawnedNpc | null = null;
    let bestDistPx = NPC_INTERACT_RADIUS;
    const [heroX, heroY] = gridToWorld(heroA, heroB);
    const stealthOn = Boolean(opts?.stealth);
    let aggroTriggered = false;

    for (const n of this.spawned) {
      const combatHidden = this.isNpcCombatHidden(n.def);
      n.container.visible = !combatHidden;
      if (combatHidden) {
        n.ring.visible = false;
        n.highlightSprite.visible = false;
        n.talkBubble.visible = false;
        continue;
      }

      const hostile = Boolean(opts?.relations?.isHostile(n.def.id, n.def.factionId, n.def.initialFavor));
      const bound = this.isBound(n.def.uid);
      if (bound) {
        n.aggroActive = n.inSight = n.alertText.visible = n.perceptionBar.visible = false;
        n.perception = 0;
        n.animator.setState('Z', 'sit');
      } else if (n.stunRemain > 0) {
        n.stunRemain = Math.max(0, n.stunRemain - dt);
        n.aggroActive = false;
        n.inSight = false;
        n.perception = 0;
        n.alertText.visible = false;
        n.perceptionBar.visible = false;
        n.animator.setState('Z', 'hit');
        if (n.stunRemain === 0 && opts?.relations) {
          this.refreshRelationColors(opts.relations);
        }
      } else {
        const distTiles = Math.hypot(heroA - n.a, heroB - n.b);
        const d = distTiles * distTiles;
        const behindInStealth = stealthOn && this.isHeroBehindNpc(n, heroX, heroY) && d > 2.2;
        const inCone =
          !behindInStealth &&
          this.sightManager.isTargetInSightCone(n, heroA, heroB, heroX, heroY, grid, stealthOn);
        n.inSight = inCone;

        // HeadPerceptionView fills when in unoccluded sight cone (hostile OR while sneaking near neutral NPCs)
        const shouldTrackPerception = inCone && (hostile || stealthOn);
        n.perception = this.sightManager.stepPerception(n.perception, shouldTrackPerception, dt, n.sightConfig, {
          stealth: stealthOn,
          distTiles,
        });

        // Immediate spot at very close range for hostile beasts/bandits not behind stealth, OR perception hits 100%
        const immediateHostileSpot = hostile && !stealthOn && inCone && d <= 5.5;
        const alerted = n.perception >= 100 || immediateHostileSpot;
        if (immediateHostileSpot && n.perception < 100) {
          n.perception = 100;
        }

        if (dt > 0 && hostile && alerted && this.aggroGrace <= 0) {
          n.aggroActive = true;
          n.alertText.visible = true;
          if (d <= 3.6 && !aggroTriggered) {
            aggroTriggered = true;
            this.aggroGrace = 4.5;
            opts?.onHostileAggro?.(n.def);
          } else {
            const chaseSpeed = n.def.isWildBeast ? 128 : 112;
            const dxDirect = heroX - n.x;
            const dyDirect = heroY - n.y;
            const stepDirect = Math.min(1, (dt * chaseSpeed) / Math.max(0.001, Math.hypot(dxDirect, dyDirect)));
            const naDirect = n.a + (heroA - n.a) * stepDirect;
            const nbDirect = n.b + (heroB - n.b) * stepDirect;

            let moveDx = dxDirect;
            let moveDy = dyDirect;
            if (grid.isWalkable(naDirect, nbDirect)) {
              n.a = naDirect;
              n.b = nbDirect;
              n.chasePath = [];
            } else {
              n.chasePathTimer -= dt;
              if (n.chasePathTimer <= 0 || n.chasePath.length === 0) {
                n.chasePath = findPath(grid, n.a, n.b, heroA, heroB).slice(0, 12);
                n.chasePathTimer = 0.65;
              }
              const wp = n.chasePath[0];
              if (wp) {
                const [wx, wy] = gridToWorld(wp.a, wp.b);
                moveDx = wx - n.x;
                moveDy = wy - n.y;
                const st = Math.min(1, (dt * chaseSpeed) / Math.max(0.001, Math.hypot(moveDx, moveDy)));
                n.a += (wp.a - n.a) * st;
                n.b += (wp.b - n.b) * st;
                if (st >= 0.99) n.chasePath.shift();
              }
            }
            [n.x, n.y] = gridToWorld(n.a, n.b);
            n.container.position.set(n.x, n.y);
            n.container.zIndex = n.y * 100 + 2;
            const dir: 'Z' | 'B' = moveDy < 0 ? 'B' : 'Z';
            if (Math.abs(moveDx) > 0.05) {
              n.sprite.scale.x = dir === 'Z' ? (moveDx > 0 ? 1 : -1) : (moveDx > 0 ? -1 : 1);
            }
            n.animator.setState(dir, 'walk');
          }
        } else {
          n.aggroActive = false;
          n.alertText.visible = n.perception >= 100;
          if (dt > 0 && n !== held) {
            this.advance(n, dt, grid, quarter, occupied);
          }
        }

        this.renderHeadPerceptionBar(n);
      }

      // Draw wall-occluded ViewOfSight vision cone when player is in Stealth mode OR when NPC is hostile!
      if (!bound && (stealthOn || hostile) && n.stunRemain <= 0) {
        const coneLen = stealthOn ? 114 : 78;
        const halfAngleRad = stealthOn ? 0.62 : 0.48;
        const pts = this.sightManager.computeOccludedConePolygon(n, grid, coneLen, halfAngleRad, 11);
        const coneColor = n.perception >= 70 || hostile ? 0xff3b30 : n.perception > 10 ? 0xff9f2e : 0xe64538;
        n.visionCone.clear();
        if (pts.length >= 3) {
          n.visionCone.moveTo(pts[0].lx, pts[0].ly);
          for (let i = 1; i < pts.length; i++) {
            n.visionCone.lineTo(pts[i].lx, pts[i].ly);
          }
          n.visionCone
            .closePath()
            .fill({ color: coneColor, alpha: stealthOn ? 0.22 : 0.11 })
            .stroke({ color: 0xff6b5e, width: 1.1, alpha: stealthOn ? 0.55 : 0.3 });
        }
        n.visionCone.visible = true;
      } else {
        n.visionCone.visible = false;
      }

      const tex = n.animator.sample(dt, n.aggroActive ? 1.35 : 1.0);
      const side = Math.sign(n.sprite.scale.x) || 1;
      if (tex && tex !== n.sprite.texture) {
        n.sprite.texture = tex;
        n.sprite.scale.set(side, 1);
        if (n.sprite.alpha < 0.5) n.sprite.alpha = 1;
        n.highlightSprite.texture = tex;
      }
      n.highlightSprite.scale.set(side * 1.07, 1.04);

      const dPx = Math.hypot(heroX - n.x, heroY - n.y);
      if (dPx <= bestDistPx) {
        bestDistPx = dPx;
        best = n;
      }
      n.ring.visible = false;
      n.highlightSprite.visible = false;
      n.talkBubble.visible = false;
    }

    if (best) {
      best.highlightSprite.visible = best.highlightSprite.texture !== Texture.EMPTY;
      best.talkBubble.visible = true;
    }
    this.nearestNpc = best;
  }
}

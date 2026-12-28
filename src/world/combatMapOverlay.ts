import { Container, Graphics, Sprite, Text, TextStyle, Texture } from 'pixi.js';
import { CombatEngine, GRID_COLS, GRID_ROWS, ATB_MAX } from '../combat/combatEngine';
import type {
  CombatObstacle,
  CombatUnit,
  DamageEvent,
  FacingDir,
  VfxManifest,
  VfxRole,
} from '../combat/types';
import type { CameraController } from '../core/camera';
import type { CollisionGrid } from '../core/collision';
import { gridToWorld, worldToGrid } from '../core/isoMath';
import { CharacterAnimator, clipDuration, getClipMeta, type AnimAction } from './animator';
import type { IsoWorldRenderer } from './renderer';

export interface CombatGridAnchor {
  originA: number;
  originB: number;
  blockedCells: Set<string>;
}

export interface CombatOverlayCallbacks {
  onCellClick: (gx: number, gy: number) => void;
  onCellHover: (gx: number, gy: number) => void;
}

type TileKind = 'gray' | 'green' | 'light' | 'red' | 'tint' | 'yellow';

const TILE_TEXTURE_FILES: Record<TileKind, string> = {
  gray: './assets/ui/combat/tile_gray.png',
  green: './assets/ui/combat/tile_green.png',
  light: './assets/ui/combat/tile_light.png',
  red: './assets/ui/combat/tile_red.png',
  tint: './assets/ui/combat/tile_tint.png',
  yellow: './assets/ui/combat/tile_yellow.png',
};

const TILE_FALLBACK_COLORS: Record<TileKind, { fill: number; stroke: number; alpha: number }> = {
  gray: { fill: 0x3b4440, stroke: 0xbba980, alpha: 0.42 },
  green: { fill: 0x3aa86f, stroke: 0x9bf5c0, alpha: 0.62 },
  light: { fill: 0xf4e3a3, stroke: 0xffffff, alpha: 0.68 },
  red: { fill: 0xc9423a, stroke: 0xffa69e, alpha: 0.65 },
  tint: { fill: 0x6ea8c8, stroke: 0xbbe5ff, alpha: 0.52 },
  yellow: { fill: 0xe6b843, stroke: 0xfff0a6, alpha: 0.68 },
};

const FACING_ARROW: Record<FacingDir, string> = {
  E: '▸',
  W: '◂',
  N: '▴',
  S: '▾',
};

const tileTextureCache = new Map<TileKind, Texture | null>();
const tileLoadPromises = new Map<TileKind, Promise<Texture | null>>();
const vfxTextureCache = new Map<string, Promise<Texture | null>>();

function loadExternalTexture(url: string): Promise<Texture | null> {
  if (typeof Image === 'undefined') return Promise.resolve(null);
  return new Promise<Texture | null>((resolve) => {
    let settled = false;
    const finish = (tex: Texture | null) => {
      if (settled) return;
      settled = true;
      if (typeof window !== 'undefined') window.clearTimeout(timer);
      resolve(tex);
    };
    const timer = typeof window !== 'undefined' ? window.setTimeout(() => finish(null), 5000) : 0;
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => {
      try {
        const tex = Texture.from(img);
        tex.source.scaleMode = 'nearest';
        finish(tex);
      } catch {
        finish(null);
      }
    };
    img.onerror = () => finish(null);
    img.src = url;
  });
}

function getOrLoadTileTexture(kind: TileKind, onLoaded?: () => void): Texture | null {
  if (tileTextureCache.has(kind)) {
    return tileTextureCache.get(kind) ?? null;
  }
  if (!tileLoadPromises.has(kind)) {
    const p = loadExternalTexture(TILE_TEXTURE_FILES[kind]).then((tex) => {
      tileTextureCache.set(kind, tex);
      if (tex) onLoaded?.();
      return tex;
    });
    tileLoadPromises.set(kind, p);
  }
  return null;
}

function getOrLoadVfxTexture(url: string): Promise<Texture | null> {
  const existing = vfxTextureCache.get(url);
  if (existing) return existing;
  const p = loadExternalTexture(url);
  vfxTextureCache.set(url, p);
  return p;
}

function extractCharId(spritePath: string): string {
  const m = spritePath.match(/\/([ZB]?)(\d+(?:-\d+)?)(?:_|\.png)/i);
  return m?.[2] ?? '100';
}

function resolveFacingOrientation(
  charId: string,
  facing: FacingDir,
): { dir: 'Z' | 'B'; scaleX: number } {
  const hasB = getClipMeta(charId, 'B', 'stand1') !== null;
  if (hasB) {
    switch (facing) {
      case 'E':
        return { dir: 'B', scaleX: -1 };
      case 'W':
        return { dir: 'Z', scaleX: -1 };
      case 'S':
        return { dir: 'B', scaleX: 1 };
      case 'N':
        return { dir: 'Z', scaleX: 1 };
    }
  }
  return {
    dir: 'Z',
    scaleX: facing === 'E' || facing === 'N' ? 1 : -1,
  };
}

/**
 * Anchor the 7x5 isometric combat sub-grid near (heroA, heroB), searching small offsets
 * to maximize walkable cells in CollisionGrid and keep player/enemy spawns out of walls/void.
 */
export function computeCombatAnchor(
  heroA: number,
  heroB: number,
  collision: CollisionGrid,
): CombatGridAnchor {
  const hA = Math.round(heroA);
  const hB = Math.round(heroB);
  const baseOriginA = hA - 1;
  const baseOriginB = hB - 2;

  let bestA = baseOriginA;
  let bestB = baseOriginB;
  let bestScore = -Infinity;

  for (let da = -3; da <= 3; da++) {
    for (let db = -3; db <= 3; db++) {
      const candA = baseOriginA + da;
      const candB = baseOriginB + db;

      let walkableCount = 0;
      let playerZoneWalkable = 0;
      let enemyZoneWalkable = 0;

      for (let gx = 0; gx < GRID_COLS; gx++) {
        for (let gy = 0; gy < GRID_ROWS; gy++) {
          const wa = candA + gx;
          const wb = candB + gy;
          if (!collision.isWalkable(wa, wb)) continue;
          walkableCount++;
          if (gx <= 1 && gy >= 1 && gy <= 3) playerZoneWalkable++;
          if (gx >= 4 && gy >= 1 && gy <= 3) enemyZoneWalkable++;
        }
      }

      const heroGx = hA - candA;
      const heroGy = hB - candB;
      const heroInside = heroGx >= 0 && heroGx < GRID_COLS && heroGy >= 0 && heroGy < GRID_ROWS;
      const heroInLeftZone = heroGx >= 0 && heroGx <= 2 && heroGy >= 0 && heroGy < GRID_ROWS;

      const score =
        walkableCount * 10 +
        playerZoneWalkable * 5 +
        enemyZoneWalkable * 5 +
        (heroInLeftZone ? 18 : heroInside ? 8 : 0) -
        0.5 * (Math.abs(da) + Math.abs(db));

      if (score > bestScore) {
        bestScore = score;
        bestA = candA;
        bestB = candB;
      }
    }
  }

  const blockedCells = new Set<string>();
  for (let gx = 0; gx < GRID_COLS; gx++) {
    for (let gy = 0; gy < GRID_ROWS; gy++) {
      if (!collision.isWalkable(bestA + gx, bestB + gy)) {
        blockedCells.add(`${gx},${gy}`);
      }
    }
  }

  return {
    originA: bestA,
    originB: bestB,
    blockedCells,
  };
}

interface UnitVisual {
  unitId: string;
  charId: string;
  container: Container;
  shadow: Graphics;
  ring: Graphics;
  sprite: Sprite;
  hud: Container;
  hpBar: Graphics;
  nameText: Text;
  buffText: Text;
  animator: CharacterAnimator;
  loadedReady: boolean;
  playingAnim: boolean;
}

interface ObstacleVisual {
  obstacleId: string;
  container: Container;
  body: Graphics;
  hpBar: Graphics;
  label: Text;
}

interface LastSyncState {
  engine: CombatEngine;
  moveSet: Set<string>;
  targetSet: Set<string>;
  aoeSet: Set<string>;
  formationSlotSet: Set<string>;
  hoveredCell: [number, number] | null;
  selectedFormationUnitId: string | null;
}

/**
 * Renders the 7x5 isometric tactical combat battlefield directly on IsoWorldRenderer's
 * active terrain layers (floorOverlayLayer, entityLayer, overheadLayer).
 */
export class CombatMapOverlay {
  readonly tileContainer = new Container();
  readonly vfxContainer = new Container();

  private anchor: CombatGridAnchor | null = null;
  private vfxManifest: VfxManifest | null = null;
  private inCombat = false;
  private unitVisuals = new Map<string, UnitVisual>();
  private obstacleVisuals = new Map<string, ObstacleVisual>();
  private animationWaiters = new Map<number, () => void>();
  private activeTimers = new Set<number>();
  private activeRafs = new Set<number>();
  private idleRaf = 0;
  private lastTickMs = 0;
  private lastSync: LastSyncState | null = null;

  constructor(
    private readonly renderer: IsoWorldRenderer,
    private readonly callbacks: CombatOverlayCallbacks,
  ) {
    this.tileContainer.sortableChildren = true;
    this.tileContainer.zIndex = 500000;
    this.vfxContainer.sortableChildren = true;
    this.vfxContainer.zIndex = 900000;
  }

  get currentAnchor(): CombatGridAnchor | null {
    return this.anchor;
  }

  triggerCellHover(gx: number, gy: number): void {
    this.callbacks.onCellHover(gx, gy);
  }

  triggerCellClick(gx: number, gy: number): void {
    this.callbacks.onCellClick(gx, gy);
  }

  enterCombat(
    engine: CombatEngine,
    anchor: CombatGridAnchor,
    vfxManifest: VfxManifest | null,
  ): void {
    this.exitCombat();
    this.inCombat = true;
    this.anchor = {
      originA: anchor.originA,
      originB: anchor.originB,
      blockedCells: new Set(anchor.blockedCells),
    };
    this.vfxManifest = vfxManifest;

    engine.setTerrainBlockedCells(this.anchor.blockedCells);

    if (!this.renderer.floorOverlayLayer.children.includes(this.tileContainer)) {
      this.renderer.floorOverlayLayer.addChild(this.tileContainer);
    }
    if (!this.renderer.overheadLayer.children.includes(this.vfxContainer)) {
      this.renderer.overheadLayer.addChild(this.vfxContainer);
    }

    // Pre-warm combat ground tile textures
    (['gray', 'green', 'light', 'red', 'tint', 'yellow'] as TileKind[]).forEach((kind) => {
      getOrLoadTileTexture(kind, () => {
        if (this.inCombat && this.lastSync) {
          this.syncState(
            this.lastSync.engine,
            this.lastSync.moveSet,
            this.lastSync.targetSet,
            this.lastSync.aoeSet,
            this.lastSync.formationSlotSet,
            this.lastSync.hoveredCell,
            this.lastSync.selectedFormationUnitId,
          );
        }
      });
    });

    this.startIdleLoop();
  }

  syncState(
    engine: CombatEngine,
    moveSet: Set<string>,
    targetSet: Set<string>,
    aoeSet: Set<string>,
    formationSlotSet: Set<string>,
    hoveredCell: [number, number] | null,
    selectedFormationUnitId: string | null,
  ): void {
    if (!this.inCombat || !this.anchor) return;
    this.lastSync = {
      engine,
      moveSet: new Set(moveSet),
      targetSet: new Set(targetSet),
      aoeSet: new Set(aoeSet),
      formationSlotSet: new Set(formationSlotSet),
      hoveredCell: hoveredCell ? [hoveredCell[0], hoveredCell[1]] : null,
      selectedFormationUnitId,
    };

    this.renderTiles(engine, moveSet, targetSet, aoeSet, formationSlotSet, hoveredCell, selectedFormationUnitId);
    this.renderObstacles(engine);
    this.renderUnits(engine, formationSlotSet, selectedFormationUnitId);
  }

  private renderTiles(
    engine: CombatEngine,
    moveSet: Set<string>,
    targetSet: Set<string>,
    aoeSet: Set<string>,
    formationSlotSet: Set<string>,
    hoveredCell: [number, number] | null,
    selectedFormationUnitId: string | null,
  ): void {
    const anchor = this.anchor;
    if (!anchor) return;

    const old = this.tileContainer.removeChildren();
    for (const c of old) c.destroy();

    const activeUnit = engine.activeUnit;
    const isFormation = engine.phase === 'formation';

    for (let gy = 0; gy < GRID_ROWS; gy++) {
      for (let gx = 0; gx < GRID_COLS; gx++) {
        const key = `${gx},${gy}`;
        // Blocked terrain cells (walls/void from CollisionGrid) are NOT drawn on floorOverlayLayer
        if (anchor.blockedCells.has(key)) continue;

        const [wx, wy] = gridToWorld(anchor.originA + gx, anchor.originB + gy);
        const isHovered = hoveredCell !== null && hoveredCell[0] === gx && hoveredCell[1] === gy;
        const unitHere = engine.getUnitAt(gx, gy);

        let kind: TileKind = 'gray';
        if (aoeSet.has(key)) {
          kind = 'red';
        } else if (targetSet.has(key)) {
          kind = unitHere && unitHere.team === 'player' ? 'yellow' : 'red';
        } else if (formationSlotSet.has(key)) {
          kind =
            isFormation && unitHere && unitHere.id === selectedFormationUnitId
              ? 'yellow'
              : 'green';
        } else if (moveSet.has(key)) {
          kind = 'green';
        } else if (activeUnit && activeUnit.gx === gx && activeUnit.gy === gy) {
          kind = 'yellow';
        }

        const alpha = kind === 'gray' ? 0.45 : 0.78;
        this.drawTileCell(wx, wy, kind, alpha, gy * 10 + gx);
        if (moveSet.has(key) && (targetSet.has(key) || aoeSet.has(key))) {
          // Keep the attack fill and mark the reachable edge independently.
          const rim = new Graphics();
          rim.moveTo(wx - 29, wy).lineTo(wx, wy - 14).lineTo(wx + 29, wy)
            .lineTo(wx, wy + 14).closePath().stroke({ color: 0x83ff95, width: 1.8, alpha: 0.95 });
          rim.zIndex = 100;
          this.tileContainer.addChild(rim);
        }

        if (isHovered) {
          this.drawTileCell(wx, wy, 'light', 0.62, gy * 10 + gx + 100);
        } else if (activeUnit && activeUnit.gx === gx && activeUnit.gy === gy && kind !== 'yellow') {
          this.drawTileCell(wx, wy, 'tint', 0.52, gy * 10 + gx + 90);
        }
      }
    }
  }

  private drawTileCell(wx: number, wy: number, kind: TileKind, alpha: number, zIndex: number): void {
    const tex = getOrLoadTileTexture(kind);
    if (tex) {
      const sp = new Sprite(tex);
      sp.anchor.set(0.5, 0.5);
      sp.position.set(wx, wy);
      sp.width = 64;
      sp.height = 32;
      sp.alpha = alpha;
      sp.zIndex = zIndex;
      this.tileContainer.addChild(sp);
      return;
    }

    const fb = TILE_FALLBACK_COLORS[kind];
    const g = new Graphics();
    g.moveTo(wx - 30, wy)
      .lineTo(wx, wy - 15)
      .lineTo(wx + 30, wy)
      .lineTo(wx, wy + 15)
      .closePath()
      .fill({ color: fb.fill, alpha: Math.min(alpha, fb.alpha) })
      .stroke({ color: fb.stroke, width: 1.2, alpha: 0.75 });
    g.zIndex = zIndex;
    this.tileContainer.addChild(g);
  }

  private renderObstacles(engine: CombatEngine): void {
    const anchor = this.anchor;
    if (!anchor) return;

    const aliveIds = new Set<string>();
    for (const obs of engine.obstacles) {
      if (obs.destroyed || obs.hp <= 0) continue;
      if (anchor.blockedCells.has(`${obs.gx},${obs.gy}`)) continue;
      aliveIds.add(obs.id);

      let entry = this.obstacleVisuals.get(obs.id);
      if (!entry) {
        entry = this.createObstacleVisual(obs);
        this.obstacleVisuals.set(obs.id, entry);
        this.renderer.entityLayer.addChild(entry.container);
      }

      const [wx, wy] = gridToWorld(anchor.originA + obs.gx, anchor.originB + obs.gy);
      entry.container.position.set(wx, wy);
      entry.container.zIndex = wy * 100 + 1;

      const hpPct = Math.max(0, Math.min(1, obs.hp / Math.max(1, obs.maxHp)));
      entry.hpBar.clear();
      entry.hpBar.rect(-15, -34, 30, 4).fill({ color: 0x1a1510, alpha: 0.85 });
      entry.hpBar.rect(-14, -33, Math.round(28 * hpPct), 2).fill({ color: 0xe6a844 });
    }

    for (const [id, entry] of this.obstacleVisuals.entries()) {
      if (!aliveIds.has(id)) {
        entry.container.removeFromParent();
        entry.container.destroy({ children: true });
        this.obstacleVisuals.delete(id);
      }
    }
  }

  private createObstacleVisual(obs: CombatObstacle): ObstacleVisual {
    const container = new Container();
    const body = new Graphics();
    const colorMap: Record<NonNullable<CombatObstacle['kind']>, number> = {
      crate: 0x9c6e3b,
      barrel: 0x8b4e2f,
      barricade: 0x7c5a37,
      boulder: 0x787d82,
      pillar: 0x9aa0a6,
    };
    const fillColor = colorMap[obs.kind ?? 'crate'];
    if (obs.kind === 'boulder' || obs.kind === 'pillar') {
      body
        .ellipse(0, 0, 18, 8)
        .fill({ color: 0x12100e, alpha: 0.4 })
        .roundRect(-14, -28, 28, 28, obs.kind === 'boulder' ? 10 : 3)
        .fill({ color: fillColor })
        .stroke({ color: 0x2a2420, width: 1.5 });
    } else {
      body
        .ellipse(0, 0, 17, 7.5)
        .fill({ color: 0x12100e, alpha: 0.4 })
        .rect(-13, -24, 26, 22)
        .fill({ color: fillColor })
        .stroke({ color: 0x3b2614, width: 1.5 });
    }

    const hpBar = new Graphics();
    const label = new Text({
      text: obs.name,
      style: new TextStyle({
        fontFamily: 'Segoe UI, system-ui, sans-serif',
        fontSize: 10,
        fontWeight: '600',
        fill: 0xf4dfad,
        stroke: { color: 0x161210, width: 2.5 },
      }),
    });
    label.anchor.set(0.5, 1);
    label.position.set(0, -37);

    container.addChild(body, hpBar, label);
    return { obstacleId: obs.id, container, body, hpBar, label };
  }

  private renderUnits(
    engine: CombatEngine,
    _formationSlotSet: Set<string>,
    selectedFormationUnitId: string | null,
  ): void {
    const anchor = this.anchor;
    if (!anchor) return;

    const aliveIds = new Set<string>();
    const activeUnitId = engine.activeUnitId;
    const isFormation = engine.phase === 'formation';

    for (const unit of engine.units) {
      if (!unit.alive) continue;
      aliveIds.add(unit.id);

      let entry = this.unitVisuals.get(unit.id);
      if (!entry) {
        entry = this.createUnitVisual(unit);
        this.unitVisuals.set(unit.id, entry);
        this.renderer.entityLayer.addChild(entry.container);
      }

      const [wx, wy] = gridToWorld(anchor.originA + unit.gx, anchor.originB + unit.gy);
      entry.container.position.set(wx, wy);
      entry.container.zIndex = wy * 100 + 2;

      const { dir, scaleX } = resolveFacingOrientation(entry.charId, unit.facing);
      entry.sprite.scale.x = scaleX;
      if (!entry.playingAnim) {
        entry.animator.setState(dir, 'stand2');
        const tex = entry.animator.sample(0);
        if (tex) entry.sprite.texture = tex;
      }

      // Ground ring highlight
      const isActive = !isFormation && unit.id === activeUnitId;
      const isFormSelected = isFormation && unit.id === selectedFormationUnitId;
      entry.ring.clear();
      if (isActive || isFormSelected) {
        entry.ring
          .ellipse(0, 0, 21, 9)
          .stroke({ color: isFormSelected ? 0xffe066 : 0xf4cf76, width: 2.2, alpha: 0.95 });
      } else {
        entry.ring
          .ellipse(0, 0, 18, 7.5)
          .stroke({
            color: unit.team === 'player' ? 0x5be39d : 0xf06b63,
            width: 1.4,
            alpha: 0.65,
          });
      }

      // Overhead HP / Shield / ATB bars
      const spriteHeight = Math.max(54, entry.sprite.texture ? entry.sprite.height : 64);
      entry.hud.position.set(0, -spriteHeight - 6);

      const hpPct = Math.max(0, Math.min(1, unit.hp / Math.max(1, unit.maxHp)));
      const atbPct = Math.max(0, Math.min(1, unit.atb / ATB_MAX));
      const shieldPct = Math.max(0, Math.min(1, unit.shield / Math.max(1, unit.maxHp)));
      const barW = 40;

      entry.hpBar.clear();
      // HP background + fill
      entry.hpBar.rect(-barW / 2, 0, barW, 5).fill({ color: 0x161210, alpha: 0.88 });
      entry.hpBar
        .rect(-barW / 2 + 1, 1, Math.round((barW - 2) * hpPct), 3)
        .fill({ color: unit.team === 'player' ? 0x45d68a : 0xe85a50 });
      if (shieldPct > 0) {
        entry.hpBar
          .rect(-barW / 2 + 1, 1, Math.round((barW - 2) * shieldPct), 1.5)
          .fill({ color: 0x7bd3ff });
      }
      // ATB gauge underneath
      entry.hpBar.rect(-barW / 2, 6, barW, 3).fill({ color: 0x141414, alpha: 0.82 });
      entry.hpBar
        .rect(-barW / 2 + 1, 6.5, Math.round((barW - 2) * atbPct), 2)
        .fill({ color: 0xf4cf76 });

      entry.nameText.text = `${FACING_ARROW[unit.facing]} ${unit.name}`;
      entry.nameText.style.fill =
        unit.id === 'hero' ? 0xfff3c4 : unit.team === 'player' ? 0xaaf5cc : 0xffb3ad;

      if (unit.buffs.length > 0) {
        entry.buffText.text = unit.buffs
          .slice(0, 3)
          .map((b) => b.name)
          .join(' · ');
        entry.buffText.visible = true;
      } else {
        entry.buffText.visible = false;
      }
    }

    for (const [id, entry] of this.unitVisuals.entries()) {
      if (!aliveIds.has(id)) {
        entry.container.removeFromParent();
        entry.container.destroy({ children: true });
        this.unitVisuals.delete(id);
      }
    }
  }

  private createUnitVisual(unit: CombatUnit): UnitVisual {
    const charId = extractCharId(unit.sprite);
    const container = new Container();
    const shadow = new Graphics();
    shadow.ellipse(0, 0, 16, 6).fill({ color: 0x14100e, alpha: 0.5 });

    const ring = new Graphics();
    const sprite = new Sprite();
    sprite.anchor.set(0.5, 0.96);

    const hud = new Container();
    const hpBar = new Graphics();

    const nameText = new Text({
      resolution: 2,
      text: unit.name,
      style: new TextStyle({
        fontFamily: 'Segoe UI, system-ui, sans-serif',
        fontSize: 8,
        fontWeight: '700',
        fill: unit.team === 'player' ? 0xaaf5cc : 0xffb3ad,
        stroke: { color: 0x14100e, width: 1.6 },
      }),
    });
    nameText.anchor.set(0.5, 1);
    nameText.position.set(0, -3);

    const buffText = new Text({
      text: '',
      style: new TextStyle({
        fontFamily: 'Segoe UI, system-ui, sans-serif',
        fontSize: 9.5,
        fontWeight: '600',
        fill: 0xffe59e,
        stroke: { color: 0x14100e, width: 2.5 },
      }),
    });
    buffText.anchor.set(0.5, 1);
    buffText.position.set(0, -17);
    buffText.visible = false;

    hud.addChild(hpBar, nameText, buffText);
    container.addChild(shadow, ring, sprite, hud);

    const animator = new CharacterAnimator(charId);
    const visual: UnitVisual = {
      unitId: unit.id,
      charId,
      container,
      shadow,
      ring,
      sprite,
      hud,
      hpBar,
      nameText,
      buffText,
      animator,
      loadedReady: false,
      playingAnim: false,
    };

    if (typeof Image !== 'undefined') {
      void animator.preload(['stand1', 'stand2', 'attack', 'skill', 'hit', 'die'], ['Z', 'B']).then(() => {
        if (sprite.destroyed) return;
        const tex = animator.sample(0);
        if (tex) {
          sprite.texture = tex;
          visual.loadedReady = true;
          const h = Math.max(54, sprite.height);
          hud.position.set(0, -h - 6);
        } else {
          const fb = new CharacterAnimator('277');
          void fb.preload(['stand1'], ['Z']).then(() => {
            const ft = fb.sample(0);
            if (ft && !sprite.destroyed) {
              sprite.texture = ft;
              visual.loadedReady = true;
            }
          });
        }
      });
    }

    return visual;
  }

  async playUnitAnim(unitId: string, kind: 'attack' | 'skill' | 'hit' | 'die', mapped?: AnimAction): Promise<void> {
    if (!this.inCombat) return;
    const visual = this.unitVisuals.get(unitId);
    if (!visual || visual.sprite.destroyed || typeof window === 'undefined') return;

    let action: AnimAction = kind;
    if (mapped && getClipMeta(visual.charId, visual.animator.dir, mapped)) {
      await visual.animator.preload([mapped], [visual.animator.dir]);
      if (!this.inCombat || visual.sprite.destroyed || this.unitVisuals.get(unitId) !== visual) return;
      action = mapped;
    }
    const meta =
      getClipMeta(visual.charId, visual.animator.dir, action) ??
      getClipMeta(visual.charId, 'Z', action) ??
      getClipMeta(visual.charId, 'Z', 'attack');
    if (!meta || meta.f.length === 0) return;

    visual.playingAnim = true;
    const dir = visual.animator.dir;
    visual.animator.setState(dir, action);
    const first = visual.animator.sample(0);
    if (first) visual.sprite.texture = first;
    const durationMs = Math.ceil(clipDuration(meta) * 1000 / 1.8);
    const stepMs = Math.max(16, Math.floor(durationMs / Math.max(1, meta.f.length)));

    await new Promise<void>((resolve) => {
      let elapsed = 0;
      const interval = window.setInterval(() => {
        if (!this.inCombat || visual.sprite.destroyed) {
          window.clearInterval(interval);
          this.animationWaiters.delete(interval);
          this.activeTimers.delete(interval);
          visual.playingAnim = false;
          resolve();
          return;
        }
        const tex = elapsed + stepMs < durationMs ? visual.animator.sample(stepMs / 1000, 1.8) : null;
        if (tex) visual.sprite.texture = tex;
        elapsed += stepMs;
        if (elapsed >= durationMs) {
          window.clearInterval(interval);
          this.animationWaiters.delete(interval);
          this.activeTimers.delete(interval);
          visual.playingAnim = false;
          if (kind !== 'die') {
            visual.animator.setState(dir, 'stand2');
            const standTex = visual.animator.sample(0);
            if (standTex) visual.sprite.texture = standTex;
          }
          resolve();
        }
      }, stepMs);
      this.animationWaiters.set(interval, resolve);
      this.activeTimers.add(interval);
    });
  }

  async playAttackEffect(
    _attackerId: string,
    hitCells: Array<[number, number]>,
    vfxRole: VfxRole,
    dmgEvents: DamageEvent[],
  ): Promise<void> {
    if (!this.inCombat || !this.anchor) return;
    if (dmgEvents.length > 0) {
      this.showFloatingEvents(dmgEvents);
    }

    const cells = hitCells.slice(0, 6);
    if (cells.length === 0) return;

    const roleKey = vfxRole === 'wave' ? 'qi_wave' : vfxRole;
    const seqId = this.vfxManifest?.roles[roleKey] ?? this.vfxManifest?.roles['slash'];
    const seq = seqId ? this.vfxManifest?.sequences[seqId] : null;
    const frames = seq?.frames ?? [];

    if (frames.length === 0 || typeof Image === 'undefined' || typeof window === 'undefined') {
      for (const [gx, gy] of cells) {
        this.spawnFallbackBurst(gx, gy, vfxRole);
      }
      return;
    }

    const textures = await Promise.all(frames.map(getOrLoadVfxTexture));
    const valid = textures.filter((t): t is Texture => t !== null);
    if (!this.inCombat) return;

    if (valid.length === 0) {
      for (const [gx, gy] of cells) {
        this.spawnFallbackBurst(gx, gy, vfxRole);
      }
      return;
    }

    const sprites: Sprite[] = [];
    for (const [gx, gy] of cells) {
      const [wx, wy] = gridToWorld(this.anchor.originA + gx, this.anchor.originB + gy);
      const sp = new Sprite(valid[0]);
      sp.anchor.set(0.5, 0.72);
      sp.position.set(wx, wy - 10);
      sp.scale.set(0.75);
      sp.zIndex = wy * 100 + 20;
      this.vfxContainer.addChild(sp);
      sprites.push(sp);
    }

    await new Promise<void>((resolve) => {
      let frameIdx = 1;
      const timer = window.setInterval(() => {
        if (!this.inCombat || frameIdx >= valid.length) {
          window.clearInterval(timer);
          this.activeTimers.delete(timer);
          for (const sp of sprites) {
            sp.removeFromParent();
            sp.destroy();
          }
          resolve();
          return;
        }
        const tex = valid[frameIdx++];
        for (const sp of sprites) {
          if (!sp.destroyed) sp.texture = tex;
        }
      }, 42);
      this.activeTimers.add(timer);
    });
  }

  private spawnFallbackBurst(gx: number, gy: number, vfxRole: VfxRole): void {
    if (!this.anchor) return;
    const [wx, wy] = gridToWorld(this.anchor.originA + gx, this.anchor.originB + gy);
    const colorMap: Partial<Record<VfxRole, number>> = {
      fire: 0xff6b35,
      ice: 0x73d8ff,
      poison: 0x7ed957,
      thunder: 0xffe45e,
      heal: 0x5be39d,
      shield: 0x6ecbff,
      gold: 0xffd166,
      crimson: 0xe63946,
    };
    const g = new Graphics();
    g.circle(0, 0, 22).fill({ color: colorMap[vfxRole] ?? 0xffe29a, alpha: 0.72 });
    g.position.set(wx, wy - 20);
    g.zIndex = wy * 100 + 20;
    this.vfxContainer.addChild(g);

    if (typeof window === 'undefined') return;
    const timer = window.setTimeout(() => {
      this.activeTimers.delete(timer);
      g.removeFromParent();
      g.destroy();
    }, 340);
    this.activeTimers.add(timer);
  }

  showFloatingEvents(events: DamageEvent[]): void {
    if (!this.inCombat || !this.anchor) return;

    events.forEach((ev, idx) => {
      if (!this.anchor) return;
      const [wx, wy] = gridToWorld(this.anchor.originA + ev.gx, this.anchor.originB + ev.gy);

      let labelStr = '';
      let fillColor = 0xff685c;

      if (ev.isHeal) {
        fillColor = 0x6cf09f;
        labelStr = ev.text ?? `+${ev.amount} HP`;
      } else if (ev.isShield) {
        fillColor = 0x7ed0ff;
        labelStr = ev.text ?? `+${ev.amount}`;
      } else if (ev.isDodge) {
        fillColor = 0xa8dcff;
        labelStr = 'NÉ TRÁNH!';
      } else if (ev.isStun) {
        fillColor = 0xe39cff;
        labelStr = ev.text ?? 'CHOÁNG!';
      } else if (ev.isCounter) {
        fillColor = 0xffd166;
        labelStr = ev.text ?? `Phản kích -${ev.amount}`;
      } else if (ev.text) {
        fillColor = 0xff9f68;
        labelStr = ev.text;
      } else {
        if (ev.isCrit || ev.isBackstab) fillColor = 0xffdf6d;
        const prefix = ev.isBackstab ? 'Tập hậu ' : ev.isBlock ? 'Đỡ ' : '';
        labelStr = `${prefix}-${ev.amount}${ev.isCrit ? '!' : ''}`;
      }

      const txt = new Text({
        text: labelStr,
        style: new TextStyle({
          fontFamily: 'Segoe UI, system-ui, sans-serif',
          fontSize: ev.isCrit || ev.isBackstab ? 16 : 13.5,
          fontWeight: '800',
          fill: fillColor,
          stroke: { color: 0x160f0d, width: 3.5 },
        }),
      });
      txt.anchor.set(0.5, 1);
      const startY = wy - 56 - idx * 16;
      txt.position.set(wx, startY);
      txt.zIndex = wy * 100 + 50 + idx;
      this.vfxContainer.addChild(txt);

      if (typeof window === 'undefined' || typeof requestAnimationFrame === 'undefined') return;
      const started = performance.now();
      const duration = 950;
      const step = () => {
        if (!this.inCombat || txt.destroyed) return;
        const t = Math.min(1, (performance.now() - started) / duration);
        txt.position.y = startY - t * 34;
        txt.alpha = t < 0.65 ? 1 : 1 - (t - 0.65) / 0.35;
        if (t < 1) {
          const id = requestAnimationFrame(step);
          this.activeRafs.add(id);
        } else {
          txt.removeFromParent();
          txt.destroy();
        }
      };
      const id = requestAnimationFrame(step);
      this.activeRafs.add(id);
    });
  }

  /**
   * Pick combat cell [gx, gy] from screen coordinates using CameraController.
   */
  pickScreenPoint(
    clientX: number,
    clientY: number,
    camera: CameraController,
    canvasRect: DOMRect,
  ): [number, number] | null {
    if (!this.anchor) return null;
    const sx = clientX - canvasRect.left;
    const sy = clientY - canvasRect.top;
    const [wx, wy] = camera.screenToWorld(sx, sy);
    const picked = this.pickWorldPoint(wx, wy);
    return picked ? [picked.gx, picked.gy] : null;
  }

  /**
   * Pick combat cell { gx, gy } from world pixel coordinates (wx, wy).
   */
  pickWorldPoint(wx: number, wy: number): { gx: number; gy: number } | null {
    if (!this.anchor) return null;
    const [fa, fb] = worldToGrid(wx, wy);
    const gx = Math.round(fa) - this.anchor.originA;
    const gy = Math.round(fb) - this.anchor.originB;
    if (gx < 0 || gx >= GRID_COLS || gy < 0 || gy >= GRID_ROWS) return null;
    return { gx, gy };
  }

  private startIdleLoop(): void {
    if (typeof requestAnimationFrame === 'undefined') return;
    this.lastTickMs = performance.now();
    const loop = () => {
      if (!this.inCombat) return;
      const now = performance.now();
      const dt = Math.min(0.05, Math.max(0.001, (now - this.lastTickMs) / 1000));
      this.lastTickMs = now;
      for (const visual of this.unitVisuals.values()) {
        if (visual.playingAnim || visual.sprite.destroyed) continue;
        const tex = visual.animator.sample(dt, 1);
        if (tex) visual.sprite.texture = tex;
      }
      this.idleRaf = requestAnimationFrame(loop);
    };
    this.idleRaf = requestAnimationFrame(loop);
  }

  exitCombat(): void {
    this.inCombat = false;
    this.anchor = null;
    this.lastSync = null;

    if (this.idleRaf && typeof cancelAnimationFrame !== 'undefined') {
      cancelAnimationFrame(this.idleRaf);
      this.idleRaf = 0;
    }
    if (typeof cancelAnimationFrame !== 'undefined') {
      for (const id of this.activeRafs) cancelAnimationFrame(id);
    }
    this.activeRafs.clear();

    if (typeof window !== 'undefined') {
      for (const id of this.activeTimers) {
        window.clearInterval(id);
        window.clearTimeout(id);
      }
    }
    this.activeTimers.clear();
    for (const finish of this.animationWaiters.values()) finish();
    this.animationWaiters.clear();

    for (const c of this.tileContainer.removeChildren()) c.destroy();
    this.tileContainer.removeFromParent();

    for (const c of this.vfxContainer.removeChildren()) c.destroy();
    this.vfxContainer.removeFromParent();

    for (const entry of this.unitVisuals.values()) {
      entry.container.removeFromParent();
      entry.container.destroy({ children: true });
    }
    this.unitVisuals.clear();

    for (const entry of this.obstacleVisuals.values()) {
      entry.container.removeFromParent();
      entry.container.destroy({ children: true });
    }
    this.obstacleVisuals.clear();
  }

  destroy(): void {
    this.exitCombat();
    this.tileContainer.destroy({ children: true });
    this.vfxContainer.destroy({ children: true });
  }
}

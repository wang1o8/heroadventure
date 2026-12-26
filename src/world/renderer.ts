import { Application, Container, Graphics, Matrix, Sprite, Texture } from 'pixi.js';
import type { ComputedSpriteMetrics, DrawRow, GridPoint, MapData, OffsetMap } from '../types';
import {
  BLOCK_BUILDING,
  BLOCK_OBJECT,
  BLOCK_TILEMAP,
  BLOCK_WALL,
  CollisionGrid,
} from '../core/collision';
import { CameraController } from '../core/camera';
import { cellKey, computeSpriteMetrics, gridToWorld, keyToCell } from '../core/isoMath';
import { HeroController } from './hero';
import type { FlockManager, WeatherManager } from './atmosphereSystem';
import type { FowManager } from './fowManager';

const CHUNK_SIZE = 1024;
const CULL_MARGIN = 512;

interface LoadedSpriteAsset {
  img: HTMLImageElement;
  texture: Texture;
  metrics: ComputedSpriteMetrics;
}

interface WorldObjectItem {
  row: DrawRow;
  asset: LoadedSpriteAsset;
  sprite: Sprite;
  layerName: string;
  baseAlpha: number;
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  isWallOrBuilding: boolean;
}

/**
 * PixiJS 8 Isometric 2.5D Renderer:
 * - Pre-bakes all Ground tiles (sortingLayer === 1) into 1024x1024 offscreen Canvas chunk textures (ultra fast 60 FPS).
 * - Renders all Walls/Buildings/Props (sortingLayer >= 2) with exact offsets/pivot + Y-sorting against Hero.
 * - Never clips tall sprites (true transformed AABB culling with generous margin + occlusion alpha fade).
 */
export class IsoWorldRenderer {
  readonly app = new Application();
  readonly worldRoot = new Container();
  readonly skyLayer = new Container();
  readonly groundLayer = new Container();
  readonly floorOverlayLayer = new Container();
  readonly pathOverlay = new Graphics();
  readonly debugLayer = new Graphics();
  readonly gatewayLayer = new Graphics();
  readonly entityLayer = new Container();
  readonly overheadLayer = new Container();
  readonly fogLayer = new Graphics();

  private readonly imageCache = new Map<string, Promise<LoadedSpriteAsset | null>>();
  private chunkTextures: Texture[] = [];
  private worldObjects: WorldObjectItem[] = [];
  private activeDebug = false;
  private minimapCanvas: HTMLCanvasElement | null = null;
  private fowManager: FowManager | null = null;
  private activeMapId = '';
  private groundTileKeys = new Set<number>();
  private weatherManager: WeatherManager | null = null;
  private flockManager: FlockManager | null = null;
  private lastFrameMs = performance.now();

  constructor(private readonly hero: HeroController) {
    this.floorOverlayLayer.sortableChildren = true;
    this.entityLayer.sortableChildren = true;
    this.overheadLayer.sortableChildren = true;
    this.fogLayer.eventMode = 'none';
    // Exact Unity render order: Sky/Backdrop (so < 0) -> Ground (sl <= 1, 0 <= so < 100) -> Floor overlays (sl <= 1, so >= 100) -> Y-Sorted Entities/Walls (sl === 2) -> Overhead/Roofs (sl >= 3) -> Fog of War
    this.worldRoot.addChild(
      this.skyLayer,
      this.groundLayer,
      this.floorOverlayLayer,
      this.debugLayer,
      this.pathOverlay,
      this.gatewayLayer,
      this.entityLayer,
      this.overheadLayer,
      this.fogLayer,
    );
  }

  async init(container: HTMLElement): Promise<void> {
    await this.app.init({
      resizeTo: container,
      background: 0x161b19,
      antialias: false,
      resolution: Math.min(window.devicePixelRatio || 1, 2),
      autoDensity: true,
      preference: 'webgl',
    });
    container.appendChild(this.app.canvas);
    this.app.stage.addChild(this.worldRoot);
    await this.hero.loadSprites();
    this.entityLayer.addChild(this.hero.container);
  }

  setMinimapCanvas(canvas: HTMLCanvasElement | null): void {
    this.minimapCanvas = canvas;
  }

  setFowManager(fow: FowManager | null, mapId?: string): void {
    this.fowManager = fow;
    if (mapId) this.activeMapId = mapId;
    if (fow && this.activeMapId) {
      fow.revealAround(this.activeMapId, this.hero.a, this.hero.b, 6);
    }
  }

  setAtmosphere(weather: WeatherManager | null, flocks: FlockManager | null): void {
    if (this.flockManager && this.flockManager !== flocks) {
      this.overheadLayer.removeChild(this.flockManager.layer);
    }
    if (this.weatherManager && this.weatherManager !== weather) {
      this.app.stage.removeChild(this.weatherManager.layer);
    }
    this.weatherManager = weather;
    this.flockManager = flocks;
    if (flocks && !this.overheadLayer.children.includes(flocks.layer)) {
      this.overheadLayer.addChild(flocks.layer);
    }
    if (weather && !this.app.stage.children.includes(weather.layer)) {
      this.app.stage.addChild(weather.layer);
    }
  }

  setDebugCollision(enabled: boolean): void {
    this.activeDebug = enabled;
    this.debugLayer.visible = enabled;
  }

  getOverlayLayers(): {
    floorOverlayLayer: Container;
    entityLayer: Container;
    overheadLayer: Container;
  } {
    return {
      floorOverlayLayer: this.floorOverlayLayer,
      entityLayer: this.entityLayer,
      overheadLayer: this.overheadLayer,
    };
  }

  private clearScene(): void {
    // Clean up sky & ground chunks
    this.skyLayer.removeChildren();
    this.groundLayer.removeChildren();
    this.floorOverlayLayer.removeChildren();
    for (const tex of this.chunkTextures) {
      tex.destroy(true);
    }
    this.chunkTextures = [];

    // Remove world sprites (keep hero!)
    for (const item of this.worldObjects) {
      item.sprite.destroy();
    }
    this.worldObjects = [];
    this.entityLayer.removeChildren();
    this.entityLayer.addChild(this.hero.container);
    this.overheadLayer.removeChildren();

    this.debugLayer.clear();
    this.pathOverlay.clear();
    this.gatewayLayer.clear();
    this.fogLayer.clear();
    this.groundTileKeys.clear();
  }

  private loadAsset(
    pid: string,
    ref: MapData['refs'][number],
    offsets: OffsetMap,
  ): Promise<LoadedSpriteAsset | null> {
    const cached = this.imageCache.get(pid);
    if (cached) return cached;

    const promise = new Promise<LoadedSpriteAsset | null>((resolve) => {
      let settled = false;
      const done = (val: LoadedSpriteAsset | null) => {
        if (settled) return;
        settled = true;
        window.clearTimeout(timer);
        resolve(val);
      };
      // Safety timeout so no single image can ever freeze map loading
      const timer = window.setTimeout(() => done(null), 5000);
      const img = new Image();
      img.decoding = 'async';
      img.onload = () => {
        const metrics = computeSpriteMetrics(ref, offsets[pid], img.naturalWidth, img.naturalHeight);
        const texture = Texture.from(img);
        texture.source.scaleMode = 'nearest';
        done({ img, texture, metrics });
      };
      img.onerror = () => done(null);
      img.src = `./assets/img/${pid}.png`;
    });

    this.imageCache.set(pid, promise);
    return promise;
  }

  async loadMap(
    map: MapData,
    offsets: OffsetMap,
    collision: CollisionGrid,
    onProgress?: (pct: number, detail: string) => void,
  ): Promise<void> {
    this.activeMapId = map.id;
    this.clearScene();
    this.groundTileKeys = new Set(collision.ground);
    onProgress?.(10, `Đang nạp ${map.refs.length} sprite...`);

    // 1. Load all unique sprite images with high concurrency (128 parallel) & per-image timeout
    const assets: Array<LoadedSpriteAsset | null> = new Array(map.refs.length).fill(null);
    let done = 0;
    const total = map.refs.length || 1;
    const batchSize = 128;

    for (let i = 0; i < map.refs.length; i += batchSize) {
      const slice = map.refs.slice(i, i + batchSize);
      const loaded = await Promise.all(
        slice.map((ref) => this.loadAsset(ref[0], ref, offsets)),
      );
      for (let j = 0; j < loaded.length; j++) {
        assets[i + j] = loaded[j];
      }
      done += slice.length;
      onProgress?.(10 + Math.round((done / total) * 58), `Đã nạp ${done}/${total} sprite...`);
    }

    // Yield one frame so progress UI paints before chunk baking
    await new Promise<void>((r) => requestAnimationFrame(() => r()));

    // 2. Split rows cleanly by exact Unity sortingLayer & sortingOrder:
    //    - Sky/Backdrop (SKY_BOTTOM 'white' stretched backdrop or sl <= 1 with so < 0) -> skyLayer BEHIND ground
    //    - Ground tiles & floor sprites (sl <= 1 && 0 <= so < 100) -> baked into 1024x1024 ground chunks
    //    - Floor overlays (sl <= 1 && so >= 100, e.g. portal glow tiles, carpets) -> floorOverlayLayer ABOVE ground, BELOW entities
    //    - Y-sorted world objects (sl === 2) -> entityLayer
    //    - Overhead roofs & archway lintels (sl >= 3, e.g. pailou13.5, TopRoof) -> overheadLayer
    onProgress?.(68, 'Đang dựng địa hình (chunk cache)...');
    const skyRows: DrawRow[] = [];
    const groundRows: DrawRow[] = [];
    const objectRows: DrawRow[] = [];

    for (let i = 0; i < map.rows.length; i++) {
      const r = map.rows[i];
      const layer = map.layers[r[1]];
      if (!layer[1]) continue; // Skip hidden layers like _Block, _ShaftWay, inactive
      const label = layer[0];
      const ref = map.refs[r[0]];
      const isSkyBackdrop =
        ref &&
        ref[1] === 'white' &&
        (Math.abs(r[4]) > 64 || Math.abs(r[7]) > 64 || r[9] < 0);

      if (isSkyBackdrop) {
        skyRows.push(r);
      } else if (r[8] <= 1 && r[9] < 100 && (label.startsWith('Ground') || label === 'SpriteRenderer' || label === 'MiscRestored')) {
        groundRows.push(r);
      } else {
        objectRows.push(r);
      }
    }

    // Render soft atmospheric backdrop BEHIND ground (blended softly into background without harsh box corners)
    for (const r of skyRows) {
      const [, , x, y, a, , , d] = r;
      const w = Math.abs(a);
      const h = Math.abs(d);
      const g = new Graphics();
      g.rect(x - w / 2, y - h / 2, w, h).fill({ color: 0x1e282d, alpha: 0.35 });
      this.skyLayer.addChild(g);
    }

    // Bake ground into offscreen 1024x1024 chunk textures for ultra-high FPS
    groundRows.sort((a, b) => a[8] - b[8] || a[9] - b[9]);
    this.bakeGroundChunks(groundRows, assets);

    // 3. Build Y-Sorted World Objects with EXACT transformed bounds (no clipping tall roofs/trees!)
    onProgress?.(85, `Đang sắp xếp ${objectRows.length} vật thể 2.5D...`);
    for (let i = 0; i < objectRows.length; i++) {
      const r = objectRows[i];
      const asset = assets[r[0]];
      if (!asset) continue;

      const [imgIdx, layerIdx, x, y, a, b, c, d, sl, so, alpha] = r;
      void imgIdx;
      const m = asset.metrics;
      const layerName = map.layers[layerIdx][0];

      // Compute exact world-space AABB after affine matrix transform
      let minX = Infinity;
      let maxX = -Infinity;
      let minY = Infinity;
      let maxY = -Infinity;
      const xs = [m.localX, m.localX + m.width];
      const ys = [m.localY, m.localY + m.height];
      for (const lx of xs) {
        for (const ly of ys) {
          const wx = x + a * lx + c * ly;
          const wy = y + b * lx + d * ly;
          if (wx < minX) minX = wx;
          if (wx > maxX) maxX = wx;
          if (wy < minY) minY = wy;
          if (wy > maxY) maxY = wy;
        }
      }

      const sp = new Sprite(asset.texture);
      // Use exact Unity 2D affine matrix so flipped, scaled and tall sprites never shift or clip
      const sx = m.width / asset.img.naturalWidth;
      const sy = m.height / asset.img.naturalHeight;
      if (Math.abs(b) > 0.0001 || Math.abs(c) > 0.0001) {
        sp.setFromMatrix(
          new Matrix(
            a * sx,
            b * sx,
            c * sy,
            d * sy,
            x + a * m.localX + c * m.localY,
            y + b * m.localX + d * m.localY,
          ),
        );
      } else {
        sp.position.set(x + a * m.localX + c * m.localY, y + b * m.localX + d * m.localY);
        sp.scale.set(a * sx, d * sy);
      }

      sp.alpha = alpha;
      // Preserve exact Unity 3-layer hierarchy:
      // Translation is the Unity pivot. Local offsets already account for trimming.
      if (sl >= 3) {
        sp.zIndex = sl * 1e6 + so * 1000 + y * 0.1;
        this.overheadLayer.addChild(sp);
      } else if (sl <= 1) {
        sp.zIndex = so * 10000 + y * 0.1;
        this.floorOverlayLayer.addChild(sp);
      } else {
        sp.zIndex = y * 100 + so * 0.01;
        this.entityLayer.addChild(sp);
      }
      this.worldObjects.push({
        row: r,
        asset,
        sprite: sp,
        layerName,
        baseAlpha: alpha,
        minX,
        maxX,
        minY,
        maxY,
        isWallOrBuilding: !layerName.startsWith('Ground'),
      });
    }

    // 3b. Fix 2.5D tabletop / altar elevation sorting:
    // Props on 'MiscRestored' (e.g. Buddha statue foxiang2, incense burner xianglu3, candles, bowls)
    // that sit physically ON TOP of a furniture/altar/table SpriteRenderer have smaller screen Y than
    // the furniture's bottom pivot, which caused them to sort BEHIND the altar/table.
    // Boost their zIndex to rest cleanly ON TOP of the supporting furniture while still staying behind
    // any character walking in front of the furniture!
    const furnitureList = this.worldObjects.filter(
      (o) => o.row[8] === 2 && o.layerName === 'SpriteRenderer' && (o.maxY - o.minY) >= 24,
    );
    for (const item of this.worldObjects) {
      if (item.row[8] !== 2 || item.layerName !== 'MiscRestored') continue;
      const mx = item.row[2];
      const my = item.row[3];
      let supportY = -Infinity;
      for (const f of furnitureList) {
        const fy = f.row[3];
        if (
          fy > my &&
          fy - my <= 120 &&
          mx >= f.minX - 8 &&
          mx <= f.maxX + 8 &&
          my >= f.minY - 12 &&
          my <= fy + 2
        ) {
          if (fy > supportY) supportY = fy;
        }
      }
      if (supportY > -Infinity) {
        // Sit right above supporting furniture (+18) while keeping relative front-to-back order (my)
        item.sprite.zIndex = supportY * 100 + 18 + (my + 10000) * 0.001;
      }
    }

    // 4. Pre-build static Collision Debug overlay graphics
    this.buildCollisionDebug(collision);
    this.debugLayer.visible = this.activeDebug;

    // 5. Render initial minimap snapshot
    this.renderMinimapBase(collision);
    if (this.fowManager && this.activeMapId) {
      this.fowManager.revealAround(this.activeMapId, this.hero.a, this.hero.b, 7);
    }
    if (this.flockManager) {
      this.overheadLayer.addChild(this.flockManager.layer);
      this.flockManager.spawnForMap(collision.bounds);
    }
    if (this.weatherManager) {
      this.weatherManager.applyBiomeForMap(map.id);
    }
    onProgress?.(100, 'Hoàn tất!');
  }

  private bakeGroundChunks(groundRows: DrawRow[], assets: Array<LoadedSpriteAsset | null>): void {
    // Group rows by chunk (cx, cy) based on exact transformed AABB
    const chunks = new Map<string, { cx: number; cy: number; rows: DrawRow[] }>();

    for (let i = 0; i < groundRows.length; i++) {
      const r = groundRows[i];
      const asset = assets[r[0]];
      if (!asset) continue;
      const [, , x, y, a, b, c, d] = r;
      const m = asset.metrics;
      let minX = Infinity;
      let maxX = -Infinity;
      let minY = Infinity;
      let maxY = -Infinity;
      for (const lx of [m.localX, m.localX + m.width]) {
        for (const ly of [m.localY, m.localY + m.height]) {
          const wx = x + a * lx + c * ly;
          const wy = y + b * lx + d * ly;
          if (wx < minX) minX = wx;
          if (wx > maxX) maxX = wx;
          if (wy < minY) minY = wy;
          if (wy > maxY) maxY = wy;
        }
      }
      const x0 = Math.floor(minX / CHUNK_SIZE);
      const x1 = Math.floor(maxX / CHUNK_SIZE);
      const y0 = Math.floor(minY / CHUNK_SIZE);
      const y1 = Math.floor(maxY / CHUNK_SIZE);
      for (let cx = x0; cx <= x1; cx++) {
        for (let cy = y0; cy <= y1; cy++) {
          const key = `${cx},${cy}`;
          let bucket = chunks.get(key);
          if (!bucket) {
            bucket = { cx, cy, rows: [] };
            chunks.set(key, bucket);
          }
          bucket.rows.push(r);
        }
      }
    }

    // Paint each chunk onto an offscreen canvas
    for (const bucket of chunks.values()) {
      const canvas = document.createElement('canvas');
      canvas.width = CHUNK_SIZE;
      canvas.height = CHUNK_SIZE;
      const ctx = canvas.getContext('2d');
      if (!ctx) continue;
      ctx.imageSmoothingEnabled = false;

      const ox = -bucket.cx * CHUNK_SIZE;
      const oy = -bucket.cy * CHUNK_SIZE;

      for (let i = 0; i < bucket.rows.length; i++) {
        const [imgIdx, , x, y, a, b, c, d, , , alpha] = bucket.rows[i];
        const asset = assets[imgIdx];
        if (!asset) continue;
        const m = asset.metrics;
        ctx.setTransform(a, b, c, d, x + ox, y + oy);
        ctx.globalAlpha = alpha;
        ctx.drawImage(asset.img, m.localX, m.localY, m.width, m.height);
      }

      const tex = Texture.from(canvas);
      tex.source.scaleMode = 'nearest';
      const sp = new Sprite(tex);
      sp.position.set(bucket.cx * CHUNK_SIZE, bucket.cy * CHUNK_SIZE);
      this.groundLayer.addChild(sp);
      this.chunkTextures.push(tex);
    }
  }

  private buildCollisionDebug(collision: CollisionGrid): void {
    const g = this.debugLayer;
    g.clear();

    const drawDiamond = (a: number, b: number, color: number, alpha: number) => {
      const [wx, wy] = gridToWorld(a, b);
      g.moveTo(wx - 28, wy)
        .lineTo(wx, wy - 14)
        .lineTo(wx + 28, wy)
        .lineTo(wx, wy + 14)
        .closePath()
        .fill({ color, alpha });
    };

    for (const [k, reason] of collision.blocks) {
      const [a, b] = keyToCell(k);
      if (reason & BLOCK_TILEMAP) drawDiamond(a, b, 0xe05252, 0.36);
      else if (reason & BLOCK_OBJECT) drawDiamond(a, b, 0xd9822b, 0.42);
      else if (reason & BLOCK_WALL) drawDiamond(a, b, 0x9b59b6, 0.34);
      else if (reason & BLOCK_BUILDING) drawDiamond(a, b, 0x3f88c5, 0.28);
    }

    for (const k of collision.gateways) {
      const [a, b] = keyToCell(k);
      drawDiamond(a, b, 0x2ecc71, 0.45);
    }
  }

  private minimapBase: ImageData | null = null;
  private minimapTransform = { minA: 0, maxA: 1, minB: 0, maxB: 1, scale: 1, ox: 0, oy: 0 };

  private renderMinimapBase(collision: CollisionGrid): void {
    const canvas = this.minimapCanvas;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = '#241d14';
    ctx.fillRect(0, 0, w, h);

    const { minA, maxA, minB, maxB } = collision.bounds;
    const spanA = Math.max(1, maxA - minA);
    const spanB = Math.max(1, maxB - minB);
    const scale = Math.min(w - 12, (h - 12) * 2) / (spanA + spanB);
    const ox = w / 2;
    const oy = h / 2;

    this.minimapTransform = { minA, maxA, minB, maxB, scale, ox, oy };
    const midA = (minA + maxA) / 2;
    const midB = (minB + maxB) / 2;

    const toMini = (a: number, b: number): [number, number] => [
      ox + ((a - midA) - (b - midB)) * scale,
      oy - ((a - midA) + (b - midB)) * scale * 0.5,
    ];

    ctx.fillStyle = '#b09564';
    for (const k of collision.ground) {
      const [a, b] = keyToCell(k);
      const [mx, my] = toMini(a, b);
      ctx.fillRect(mx - 1, my - 1, 2, 2);
    }

    ctx.fillStyle = '#4a3b2d';
    for (const k of collision.blocks.keys()) {
      const [a, b] = keyToCell(k);
      const [mx, my] = toMini(a, b);
      ctx.fillRect(mx - 1, my - 1, 2, 2);
    }

    ctx.fillStyle = '#f2d06b';
    for (const k of collision.gateways) {
      const [a, b] = keyToCell(k);
      const [mx, my] = toMini(a, b);
      ctx.fillRect(mx - 2, my - 2, 4, 4);
    }

    this.minimapBase = ctx.getImageData(0, 0, w, h);
  }

  renderFrame(
    camera: CameraController,
    gateways: MapData['gateways'],
    activePath: GridPoint[],
  ): void {
    const sw = this.app.screen.width;
    const sh = this.app.screen.height;

    this.worldRoot.scale.set(camera.zoom);
    this.worldRoot.position.set(
      Math.round(sw / 2 - camera.x * camera.zoom),
      Math.round(sh / 2 - camera.y * camera.zoom),
    );

    const view = camera.getVisibleWorldRect(CULL_MARGIN);
    const hx = this.hero.x;
    const hy = this.hero.y;

    // Cull world sprites using exact AABB + apply smooth occlusion fade when hero is behind tall objects
    for (let i = 0; i < this.worldObjects.length; i++) {
      const item = this.worldObjects[i];
      const visible =
        item.maxX >= view.left &&
        item.minX <= view.right &&
        item.maxY >= view.top &&
        item.minY <= view.bottom;
      item.sprite.visible = visible;
      if (!visible) continue;

      if (
        item.isWallOrBuilding &&
        item.row[8] >= 2 &&
        item.row[3] > hy &&
        hx >= item.minX - 6 &&
        hx <= item.maxX + 6 &&
        hy - 48 >= item.minY &&
        hy - 12 <= item.maxY
      ) {
        item.sprite.alpha = item.baseAlpha * 0.58;
      } else {
        item.sprite.alpha = item.baseAlpha;
      }
    }

    // Draw pulsing Gateway markers
    const pulse = 0.55 + 0.35 * Math.sin(performance.now() * 0.004);
    this.gatewayLayer.clear();
    for (const gw of gateways) {
      if (!gw.enabled) continue;
      const [wx, wy] = gridToWorld(gw.x, gw.y);
      if (wx < view.left || wx > view.right || wy < view.top || wy > view.bottom) continue;
      const isValid = gw.targetMapId !== '0';
      const color = isValid ? 0xf5d27a : 0xd98064;
      this.gatewayLayer
        .moveTo(wx - 24, wy)
        .lineTo(wx, wy - 12)
        .lineTo(wx + 24, wy)
        .lineTo(wx, wy + 12)
        .closePath()
        .stroke({ color, width: 2, alpha: pulse });
    }

    // Draw active A* path ribbon
    this.pathOverlay.clear();
    if (activePath.length > 0) {
      this.pathOverlay.moveTo(hx, hy);
      for (const pt of activePath) {
        const [wx, wy] = gridToWorld(pt.a, pt.b);
        this.pathOverlay.lineTo(wx, wy);
      }
      this.pathOverlay.stroke({ color: 0xf4cf76, width: 2.5, alpha: 0.72 });

      const dest = activePath[activePath.length - 1];
      const [dx, dy] = gridToWorld(dest.a, dest.b);
      this.pathOverlay
        .circle(dx, dy, 6)
        .fill({ color: 0xf4cf76, alpha: 0.9 })
        .stroke({ color: 0x3b2313, width: 1.5 });
    }

    const now = performance.now();
    const dt = Math.min(0.05, Math.max(0.001, (now - this.lastFrameMs) / 1000));
    this.lastFrameMs = now;

    // Fog of War update & soft outer mist ONLY over actual ground tiles (zero black box/edge artifacts)
    this.fogLayer.clear();
    if (this.fowManager && this.fowManager.enabled && this.activeMapId && this.groundTileKeys.size > 0) {
      this.fowManager.revealAround(this.activeMapId, this.hero.a, this.hero.b, 7);
      const mask = this.fowManager.getExploredTileMask(this.activeMapId);
      const ha = Math.round(this.hero.a);
      const hb = Math.round(this.hero.b);
      for (let da = -14; da <= 14; da++) {
        for (let db = -14; db <= 14; db++) {
          const dist = Math.hypot(da, db);
          if (dist < 7 || dist > 14) continue;
          const a = ha + da;
          const b = hb + db;
          const ck = cellKey(a, b);
          if (!this.groundTileKeys.has(ck) || mask.has(ck)) continue;
          const [fx, fy] = gridToWorld(a, b);
          if (fx < view.left || fx > view.right || fy < view.top || fy > view.bottom) continue;
          const innerFade = Math.min(1, (dist - 7) / 2.5);
          const outerFade = Math.max(0, Math.min(1, (14 - dist) / 3.0));
          const mistAlpha = 0.24 * innerFade * outerFade;
          if (mistAlpha <= 0.01) continue;
          this.fogLayer
            .moveTo(fx - 32, fy)
            .lineTo(fx, fy - 16)
            .lineTo(fx + 32, fy)
            .lineTo(fx, fy + 16)
            .closePath()
            .fill({ color: 0x161b19, alpha: mistAlpha });
        }
      }
    }

    // Ambient Flocks & Weather overlay
    this.flockManager?.update(dt, hx, hy, camera);
    this.weatherManager?.update(dt, sw, sh);

    // Update hero dot on minimap
    if (this.minimapCanvas && this.minimapBase && !this.minimapCanvas.parentElement?.hidden) {
      const ctx = this.minimapCanvas.getContext('2d');
      if (ctx) {
        ctx.putImageData(this.minimapBase, 0, 0);
        const { minA, maxA, minB, maxB, scale, ox, oy } = this.minimapTransform;
        const midA = (minA + maxA) / 2;
        const midB = (minB + maxB) / 2;
        const mx = ox + ((this.hero.a - midA) - (this.hero.b - midB)) * scale;
        const my = oy - ((this.hero.a - midA) + (this.hero.b - midB)) * scale * 0.5;
        const rect = camera.getVisibleWorldRect(0);
        ctx.strokeStyle = 'rgba(255,238,177,0.85)';
        ctx.lineWidth = 1;
        ctx.strokeRect(ox + (rect.left / 32 - midA + midB) * scale,
          oy + (rect.top / 32 + (midA + midB + 1) / 2) * scale,
          (rect.right - rect.left) * scale / 32, (rect.bottom - rect.top) * scale / 32);
        ctx.fillStyle = '#fff5d1';
        ctx.strokeStyle = '#6b2c1a';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(mx, my, 3.8, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
    }
  }
}

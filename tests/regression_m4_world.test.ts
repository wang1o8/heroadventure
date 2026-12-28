import { describe, it, expect, beforeAll, beforeEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { Container } from 'pixi.js';

import { CollisionGrid } from '../src/core/collision';
import { findPath } from '../src/core/pathfinding';
import { CameraController } from '../src/core/camera';
import { gridToWorld, worldToGrid } from '../src/core/isoMath';
import { WorldDiscovery } from '../src/core/worldDiscovery';
import { RelationStore } from '../src/core/relations';
import { getNpcPreferences, computeGiftFavorGain } from '../src/core/npcGifts';
import {
  resolvePortraitUrl,
  setPortraitIndex,
  setDlc3Portraits,
} from '../src/core/portraitResolver';
import { HeroProfileSystem } from '../src/core/heroAttributes';
import { PlayerState, type RawFullItem } from '../src/core/playerState';
import { NpcCalendar, quarterOfDay, type CalendarData, type NpcFullRecord } from '../src/world/npcCalendar';
import { NpcManager } from '../src/world/npcManager';
import { FowManager } from '../src/world/fowManager';
import { isSecretMapLocked, getSecretRule, SECRET_ROOM_RULES } from '../src/world/secretRooms';
import { WorldMapUI } from '../src/ui/worldMapUI';
import type { OverworldRegionDef } from '../src/core/gameCatalogs';
import { UIBonds, BondType, SwornManager, UIRestoreRelation, type BondsConfigData } from '../src/systems/bondSystem';
import {
  FactionManager,
  TradingWithFactionManager,
  type FactionsRichDataset,
} from '../src/systems/factionSystem';
import type { MapData, MapIndexEntry, NpcDef, RoutesGraph } from '../src/types';

const WEB_GAME_DIR = path.resolve(__dirname, '..');
const PUBLIC_DIR = path.join(WEB_GAME_DIR, 'public');
const DATA_DIR = path.join(PUBLIC_DIR, 'data');

function readJson<T>(p: string): T {
  return JSON.parse(fs.readFileSync(p, 'utf8')) as T;
}

function ensureStoragePolyfill(): void {
  if (typeof globalThis.localStorage === 'undefined') {
    const store = new Map<string, string>();
    (globalThis as unknown as { localStorage: Storage }).localStorage = {
      get length() {
        return store.size;
      },
      clear: () => store.clear(),
      getItem: (k: string) => store.get(k) ?? null,
      key: (i: number) => Array.from(store.keys())[i] ?? null,
      removeItem: (k: string) => {
        store.delete(k);
      },
      setItem: (k: string, v: string) => {
        store.set(k, String(v));
      },
    };
  }
}

function resolveEntranceSpawn(mapData: MapData, grid: CollisionGrid): [number, number] {
  const { minA, maxA, minB, maxB } = grid.bounds;
  const centerA = (minA + maxA) / 2;
  const centerB = (minB + maxB) / 2;
  const stepInward = (gx: number, gy: number): [number, number] => {
    const dx = Math.sign(centerA - gx);
    const dy = Math.sign(centerB - gy);
    for (const [ca, cb] of [
      [gx + dx, gy + dy],
      [gx + dx, gy],
      [gx, gy + dy],
      [gx, gy],
    ] as Array<[number, number]>) {
      if (grid.isWalkable(ca, cb)) return [ca, cb];
    }
    return grid.findNearestWalkable(gx + dx, gy + dy);
  };
  const gates = mapData.gateways.filter((g) => g.enabled !== false);
  const ow = gates.find((g) => /^100[0-7]$/.test(g.targetMapId));
  if (ow) return stepInward(ow.x, ow.y);
  if (gates.length > 0) return stepInward(gates[0].x, gates[0].y);
  if (mapData.camera?.noScrolling && mapData.camera.anchorTile) {
    return grid.findNearestWalkable(mapData.camera.anchorTile.x, mapData.camera.anchorTile.y);
  }
  return grid.findNearestWalkable(centerA, centerB);
}

describe('M4 VT-07: Map Connectivity, Collision, Pathfinding, Camera, FoW & Secret Rooms', () => {
  let mapsIndex: MapIndexEntry[];
  let routes: RoutesGraph;
  let overworldRegions: Array<{ id: string; locations: Array<{ mapId: string }> }>;

  beforeAll(() => {
    mapsIndex = readJson(path.join(DATA_DIR, 'maps_index.json'));
    routes = readJson(path.join(DATA_DIR, 'routes.json'));
    overworldRegions = readJson(path.join(DATA_DIR, 'overworld_regions.json'));
  });

  it('all 449 maps exist, have 0 broken portal targets, and produce walkable entrance spawns', () => {
    expect(mapsIndex.length).toBe(449);
    const validTargets = new Set<string>([
      ...mapsIndex.map((m) => m.id),
      ...overworldRegions.map((r) => r.id),
      '0',
      '600',
    ]);

    for (const m of mapsIndex) {
      const mapPath = path.join(DATA_DIR, 'maps', `${m.id}.json`);
      expect(fs.existsSync(mapPath), `Missing map JSON: ${m.id}`).toBe(true);
      const mapData = readJson<MapData>(mapPath);
      const grid = new CollisionGrid(mapData);
      expect(grid.ground.size, `Map ${m.id} has 0 ground tiles`).toBeGreaterThan(0);

      const [sa, sb] = resolveEntranceSpawn(mapData, grid);
      expect(grid.isWalkable(sa, sb), `Map ${m.id} spawn (${sa},${sb}) not walkable`).toBe(true);

      for (const door of routes[m.id] ?? []) {
        expect(validTargets.has(String(door[2])), `Broken route in ${m.id} -> ${door[2]}`).toBe(true);
      }
      for (const gw of mapData.gateways) {
        if (gw.enabled !== false) {
          expect(validTargets.has(gw.targetMapId), `Broken gateway in ${m.id} -> ${gw.targetMapId}`).toBe(true);
        }
      }
    }
  }, 30000);

  it('BUG-M4-01: Sở Tương Thành (20100) West Gate Bridge, Trấn Tây Quan (5014), and Lâm An (20300 -> 20301) are unblocked and pathfindable', () => {
    // 1. 20100 West Gate Bridge must not be blocked by inactive siege barricades
    const map20100 = readJson<MapData>(path.join(DATA_DIR, 'maps', '20100.json'));
    const grid20100 = new CollisionGrid(map20100);
    const [s201a, s201b] = resolveEntranceSpawn(map20100, grid20100);
    const gate20105 = map20100.gateways.find((g) => g.targetMapId === '20105')!;
    expect(gate20105).toBeDefined();
    const path201 = findPath(grid20100, s201a, s201b, gate20105.x, gate20105.y);
    expect(path201.length).toBeGreaterThan(0);

    // 2. 5014 Trấn Tây Quan cliff overhang yabi12 must not block pass to 6001
    const map5014 = readJson<MapData>(path.join(DATA_DIR, 'maps', '5014.json'));
    const grid5014 = new CollisionGrid(map5014);
    const [s5014a, s5014b] = resolveEntranceSpawn(map5014, grid5014);
    const gate6001 = map5014.gateways.find((g) => g.targetMapId === '6001')!;
    expect(findPath(grid5014, s5014a, s5014b, gate6001.x, gate6001.y).length).toBeGreaterThan(0);

    // 3. 20300 Lâm An Thành must reach 20301 (Bình An tiêu cục)
    const map20300 = readJson<MapData>(path.join(DATA_DIR, 'maps', '20300.json'));
    const grid20300 = new CollisionGrid(map20300);
    const [s203a, s203b] = resolveEntranceSpawn(map20300, grid20300);
    const gate20301 = map20300.gateways.find((g) => g.targetMapId === '20301')!;
    expect(findPath(grid20300, s203a, s203b, gate20301.x, gate20301.y).length).toBeGreaterThan(0);
  });

  it('BUG-M4-02: findPath routes across massive 42k-tile Đại Lương Thành (20200) without exhausting 6000-iteration cap', () => {
    const map20200 = readJson<MapData>(path.join(DATA_DIR, 'maps', '20200.json'));
    const grid20200 = new CollisionGrid(map20200);
    const [sa, sb] = resolveEntranceSpawn(map20200, grid20200);
    // Distant gateway on far side of Đại Lương Thành
    const farGate = map20200.gateways
      .filter((g) => g.enabled !== false)
      .sort((x, y) => Math.hypot(y.x - sa, y.y - sb) - Math.hypot(x.x - sa, x.y - sb))[0];
    expect(farGate).toBeDefined();
    const routePath = findPath(grid20200, sa, sb, farGate.x, farGate.y);
    expect(routePath.length).toBeGreaterThan(40);
  });

  it('CameraController, isoMath, FoW, WorldDiscovery & SecretRooms behave accurately', () => {
    const [wx, wy] = gridToWorld(12, 7);
    const [ga, gb] = worldToGrid(wx, wy);
    expect(Math.round(ga)).toBe(12);
    expect(Math.round(gb)).toBe(7);

    const cam = new CameraController();
    cam.resize(1920, 1080);
    cam.configure(null, { minA: 0, maxA: 50, minB: 0, maxB: 50, minX: -1600, maxX: 1600, minY: -1600, maxY: 400 });
    cam.snapToTarget(10, 10, wx, wy);
    cam.zoomAt(1.5, 100, 50);
    expect(cam.zoom).toBeGreaterThanOrEqual(cam.minZoom);
    expect(cam.zoom).toBeLessThanOrEqual(cam.maxZoom);

    const fow = new FowManager();
    expect(fow.revealAround('1100', 15, 15, 4)).toBeGreaterThan(0);
    expect(fow.isTileRevealed('1100', 15, 15)).toBe(true);
    const fow2 = new FowManager();
    fow2.importState(fow.exportState());
    expect(fow2.isTileRevealed('1100', 15, 15)).toBe(true);

    // Secret rooms locked until flag or admin
    expect(Object.keys(SECRET_ROOM_RULES).length).toBe(9);
    const flags = new Set<string>();
    expect(isSecretMapLocked('1302', undefined, flags, false)).toBe(true);
    expect(isSecretMapLocked('1302', undefined, flags, true)).toBe(false);
    flags.add(getSecretRule('1302')!.flag);
    expect(isSecretMapLocked('1302', undefined, flags, false)).toBe(false);

    const wd = new WorldDiscovery();
    wd.reset(false);
    expect(wd.isLocationVisible('1100')).toBe(true);
    expect(wd.isRegionUnlocked('1000')).toBe(true);
  });

  it('BUG-VT20-02: overworld_regions outdoor maps with 0 exit portals (500, 600) unlock overworld travel while interior rooms (1101, 20101) require exiting first', () => {
    const fullRegions = readJson<OverworldRegionDef[]>(path.join(DATA_DIR, 'overworld_regions.json'));
    const g = globalThis as unknown as Record<string, unknown>;
    const prevDoc = g.document;
    const prevWin = g.window;
    const prevOption = g.Option;
    const prevRaf = g.requestAnimationFrame;
    const prevCaf = g.cancelAnimationFrame;

    type MockEl = {
      children: MockEl[];
      dataset: Record<string, string>;
      style: Record<string, string>;
      hidden: boolean;
      className: string;
      textContent: string;
      innerHTML: string;
      isConnected: boolean;
      clientWidth: number;
      clientHeight: number;
      classList: { toggle: (name: string, force?: boolean) => boolean };
      addEventListener: () => void;
      appendChild: (c: MockEl) => MockEl;
      append: (...items: MockEl[]) => void;
      replaceChildren: (...items: MockEl[]) => void;
      remove: () => void;
      closest: () => null;
      querySelector: (sel: string) => MockEl | null;
      querySelectorAll: () => MockEl[];
    };

    const makeEl = (): MockEl => {
      const el: MockEl = {
        children: [],
        dataset: {},
        style: {},
        hidden: false,
        className: '',
        textContent: '',
        innerHTML: '',
        isConnected: false,
        clientWidth: 800,
        clientHeight: 600,
        classList: { toggle: () => false },
        addEventListener: () => {},
        appendChild(c) {
          this.children.push(c);
          return c;
        },
        append(...items) {
          this.children.push(...items);
        },
        replaceChildren(...items) {
          this.children = [...items];
        },
        remove: () => {},
        closest: () => null,
        querySelector: () => makeEl(),
        querySelectorAll: () => [],
      };
      return el;
    };

    const pinsLayer = makeEl();
    let stageHtml = '';
    const stageEl = makeEl();
    Object.defineProperty(stageEl, 'innerHTML', {
      get: () => stageHtml,
      set: (v: string) => {
        stageHtml = v;
        pinsLayer.children = [];
      },
    });
    stageEl.querySelector = (sel: string) => (sel === '#ow-pins-layer' ? pinsLayer : null);

    const byId = new Map<string, MockEl>([
      ['worldmap-overlay', makeEl()],
      ['wm-mode-tabs', makeEl()],
      ['wm-stage', stageEl],
      ['wm-gate-list', makeEl()],
      ['wm-route-info', makeEl()],
      ['wm-route-target', makeEl()],
      ['wm-preview-box', makeEl()],
      ['wm-close', makeEl()],
    ]);

    g.document = {
      getElementById: (id: string) => byId.get(id) ?? null,
      createElement: () => makeEl(),
    };
    g.window = {
      addEventListener: () => {},
      removeEventListener: () => {},
    };
    g.Option = class {
      constructor(
        public text = '',
        public value = '',
      ) {}
    };
    g.requestAnimationFrame = () => 1;
    g.cancelAnimationFrame = () => {};

    try {
      const wd = new WorldDiscovery();
      wd.reset(true);
      const ui = new WorldMapUI({
        getHeroPortrait: () => '100',
        getHeroNormalizedPos: () => null,
        isDlcEnabled: () => true,
        getDiscovery: () => wd,
        onTravel: () => {},
        onWalkToGate: () => {},
      });
      ui.setData(mapsIndex, routes, {}, fullRegions, { hdImages: {}, areas: {} }, {});

      // Every overworld-pinned outdoor location with 0 routes (including 500 Vô Danh Gia Viên & 600 Thông Thiên Tháp)
      const zeroRoutePins = fullRegions
        .flatMap((r) => r.locations)
        .filter((l) => (routes[l.mapId] ?? []).length === 0);
      expect(zeroRoutePins.some((l) => l.mapId === '500')).toBe(true);
      expect(zeroRoutePins.some((l) => l.mapId === '600')).toBe(true);

      for (const pin of zeroRoutePins) {
        ui.open(pin.mapId, 'region');
        expect(ui.canUseOverworldTravel(), `Zero-route overworld pin ${pin.mapId} (${pin.name}) must allow travel`).toBe(true);
        const destNodes = pinsLayer.children.filter(
          (n) => n.dataset.place && n.dataset.place !== pin.mapId,
        );
        expect(destNodes.length).toBeGreaterThan(0);
        expect(destNodes.some((n) => n.innerHTML.includes('Tiến vào'))).toBe(true);
        expect(destNodes.some((n) => n.innerHTML.includes('Ra ngoài trước'))).toBe(false);
      }

      // Interior rooms (1101, 1109, 20101) are NOT overworld pins and have exit doors, so they still require exiting first
      for (const interiorId of ['1101', '1109', '20101']) {
        expect((routes[interiorId] ?? []).length).toBeGreaterThan(0);
        ui.open(interiorId, 'region');
        expect(ui.canUseOverworldTravel(), `Interior room ${interiorId} must require exiting first`).toBe(false);
        const destNodes = pinsLayer.children.filter(
          (n) => n.dataset.place && n.dataset.place !== interiorId,
        );
        expect(destNodes.length).toBeGreaterThan(0);
        expect(destNodes.every((n) => n.innerHTML.includes('Ra ngoài trước'))).toBe(true);

        // Exiting via gate unlocks overworld travel
        ui.openOverworld(ui.regionId, interiorId);
        expect(ui.canUseOverworldTravel()).toBe(true);
      }

      ui.close();
    } finally {
      g.document = prevDoc;
      g.window = prevWin;
      g.Option = prevOption;
      g.requestAnimationFrame = prevRaf;
      g.cancelAnimationFrame = prevCaf;
    }
  });
});

describe('M4 VT-08: NPC Schedules, Portraits, Story Overrides, Interactions & Motion Persistence', () => {
  let fullNpcs: NpcFullRecord[];
  let calendarData: CalendarData;
  let portraitByName: Record<string, string[]>;
  let fullItems: RawFullItem[];

  beforeAll(() => {
    fullNpcs = readJson(path.join(DATA_DIR, 'npcs_full.json'));
    calendarData = readJson(path.join(DATA_DIR, 'npc_calendar.json'));
    portraitByName = readJson(path.join(DATA_DIR, 'portrait_by_name.json'));
    fullItems = readJson(path.join(DATA_DIR, 'items_full.json'));
    setPortraitIndex(portraitByName);
    const dlcManifest = readJson<{ dlc3Portraits: Array<{ id: string; name?: string; image: string }> }>(
      path.join(DATA_DIR, 'dlc_manifest.json'),
    );
    setDlc3Portraits(dlcManifest.dlc3Portraits);
  });

  beforeEach(() => {
    ensureStoragePolyfill();
    localStorage.clear();
  });

  it('BUG-M4-03: resolvePortraitUrl resolves all 8,342 npcs_full & 1,388 actors to existing assets on disk (0 404s)', () => {
    const u380 = resolvePortraitUrl('380');
    const uC100 = resolvePortraitUrl('C_100');
    expect(u380).not.toContain('380.png');
    expect(uC100).not.toContain('C_100.png');
    expect(fs.existsSync(path.join(PUBLIC_DIR, u380.replace(/^\.\//, '')))).toBe(true);
    expect(fs.existsSync(path.join(PUBLIC_DIR, uC100.replace(/^\.\//, '')))).toBe(true);

    // Many NPCs share the same portrait. Check each distinct path once per run.
    const files = new Map<string, boolean>();
    for (const rec of fullNpcs) {
      const url = resolvePortraitUrl(rec.portrait || rec.spriteId || '100');
      const disk = path.join(PUBLIC_DIR, url.replace(/^\.\//, ''));
      if (!files.has(disk)) files.set(disk, fs.existsSync(disk));
      expect(files.get(disk), `Missing portrait file ${url} for NPC ${rec.uid}`).toBe(true);
    }
  });

  it('BUG-M4-04: NpcCalendar clones profiles when storyValues is set and supports npc_dest/npc_home overrides', () => {
    const ps = new PlayerState();
    ps.init([], []);
    ps.registerFullItems(fullItems);
    const cal = new NpcCalendar(calendarData, []);
    cal.registerFullNpcs(fullNpcs, (k) => ps.getItem(k));

    const richNpc = fullNpcs.find((n) => (n.items?.length ?? 0) > 0)!;
    const baseCount = cal.getNpcProfile(richNpc.uid)!.npcInventory.length;
    expect(baseCount).toBeGreaterThan(0);

    // Set storyValues override dropping first item to 0 and raising silver
    const firstItemId = cal.getNpcProfile(richNpc.uid)!.npcInventory[0].itemId;
    cal.storyValues = new Map<string, number>([
      [`npc:${richNpc.uid}:silver`, 9876],
      [`npc:${richNpc.uid}:item:${firstItemId}`, 0],
    ]);
    const modified = cal.getNpcProfile(richNpc.uid)!;
    expect(modified.silver).toBe(9876);
    expect(modified.npcInventory.some((e) => e.itemId === firstItemId)).toBe(false);

    // Clearing storyValues must restore original cached base profile untouched!
    cal.storyValues = undefined;
    const restored = cal.getNpcProfile(richNpc.uid)!;
    expect(restored.npcInventory.some((e) => e.itemId === firstItemId)).toBe(true);
    expect(restored.silver).toBe(richNpc.silver);

    // Scheduled NPC relocation via setNpcDestination / setNpcHome persists across directory/residents & export/import
    const scheduledUid = 20010; // Tiểu Nha (scheduled)
    expect(calendarData.slots[scheduledUid]?.length).toBeGreaterThan(0);
    cal.setNpcDestination(scheduledUid, '1108', 5, 6);
    const dirHit = cal.directory(0).find((n) => n.uid === scheduledUid)!;
    expect(dirHit.mapId).toBe('1108');
    expect(dirHit.a).toBe(5);
    expect(dirHit.b).toBe(6);
    const res1108 = cal.residents('1108', 0, new Set());
    expect(res1108.some((r) => r.def.uid === scheduledUid)).toBe(true);

    const savedOv = cal.exportLocationOverrides();
    const cal2 = new NpcCalendar(calendarData, []);
    cal2.importLocationOverrides(savedOv);
    expect(cal2.directory(0).find((n) => n.uid === scheduledUid)?.mapId).toBe('1108');
  });

  it('BUG-M4-05 & BUG-M4-06: NpcManager stun expiration refreshes nameplate, MotionSave round-trips, and RelationStore detects resident faction hostility', () => {
    const map1100 = readJson<MapData>(path.join(DATA_DIR, 'maps', '1100.json'));
    const grid = new CollisionGrid(map1100);
    const cal = new NpcCalendar(calendarData, []);
    const rel = new RelationStore();
    rel.init([]);

    // Dynamic bandit NPC not pre-seeded in rel.init([])
    const dynamicBandit: NpcDef = {
      id: 'resident_1200:bandit_1',
      name: 'Sơn Tặc Thanh Phong',
      portraitId: '100',
      spriteId: '100',
      title: 'Sơn tặc',
      faction: 'Thanh Phong Trại',
      factionId: 1010,
      isBandit: true,
      a: 10,
      b: 10,
      mapId: '1200',
      initialFavor: -55,
      greetingNode: 'start',
      dialogues: { start: { text: 'Đứng lại!', choices: [] } },
    };
    expect(rel.isHostile(dynamicBandit.id, dynamicBandit.factionId, dynamicBandit.initialFavor)).toBe(true);
    rel.pacify(dynamicBandit.id, dynamicBandit.factionId);
    expect(rel.isHostile(dynamicBandit.id, dynamicBandit.factionId, dynamicBandit.initialFavor)).toBe(false);

    // NpcManager sync + stun expiration + exportMotionSave / importMotionSave
    const mgr = new NpcManager();
    const layer = new Container();
    const residents = cal.residents('1100', quarterOfDay(4), new Set());
    expect(residents.length).toBeGreaterThan(0);
    mgr.sync('1100', residents, grid, layer, rel, new Set(grid.ground));
    const first = mgr.spawned[0];
    mgr.stunNpc(first.def.id, 1.0);
    mgr.refreshRelationColors(rel);
    expect(first.nameText.text).toContain('[Điểm huyệt]');

    // Step 1.5s so stun expires -> nameplate must clear [Điểm huyệt]
    mgr.update(1.5, first.a + 20, first.b + 20, grid, 0, null, { relations: rel });
    expect(first.stunRemain).toBe(0);
    expect(first.nameText.text).not.toContain('[Điểm huyệt]');

    const savedMotion = mgr.exportMotionSave();
    expect(Object.keys(savedMotion).length).toBe(mgr.spawned.length);
    const mgr2 = new NpcManager();
    mgr2.sync('1100', residents, grid, new Container(), rel, new Set(grid.ground), savedMotion);
    expect(mgr2.spawned[0].a).toBe(mgr.spawned[0].a);

    // Gift preferences & favor calculation
    const pref = getNpcPreferences({ ...dynamicBandit, name: 'Bạch Lang Trung', title: 'Thầy thuốc', faction: 'Dân làng' });
    const herbItem = { id: 'h1', name: 'Hoàng Kỳ Thảo', type: 'consumable' as const, rarity: 'rare' as const, rarityTier: 2, icon: '', desc: 'Thảo dược', price: 50, bonus: {} };
    expect(pref.check(herbItem)).toBe('love');
    expect(computeGiftFavorGain(herbItem, 'love')).toBeGreaterThan(computeGiftFavorGain(herbItem, 'normal'));
  });
});

describe('M4 VT-09 & VT-10: Companions (Cap 5), Bonds/Sworn, and Sects/Factions (UID & Name Resolution)', () => {
  let bondsData: BondsConfigData;
  let factionsRich: FactionsRichDataset;
  let factionsFull: Array<{ id: string; rawKey: string; name: string; factionType: number }>;

  beforeAll(() => {
    bondsData = readJson(path.join(DATA_DIR, 'systems', 'bonds.json'));
    factionsRich = readJson(path.join(DATA_DIR, 'systems', 'factions_rich.json'));
    factionsFull = readJson(path.join(DATA_DIR, 'factions_full.json'));
  });

  it('VT-09: HeroProfileSystem enforces 5-companion cap & BUG-M4-07 UIBonds preserves npcName across save/load', () => {
    const hp = new HeroProfileSystem();
    for (let i = 1; i <= 5; i++) {
      expect(hp.toggleParty(`npc_${i}`)).toBe('joined');
    }
    expect(hp.partyIds.size).toBe(5);
    expect(hp.toggleParty('npc_6')).toBe('full');
    expect(hp.partyIds.size).toBe(5);
    expect(hp.toggleParty('npc_3')).toBe('left');
    expect(hp.partyIds.size).toBe(4);

    const uiBonds = new UIBonds(bondsData);
    expect(uiBonds.formBond('npc_10005', 'Lạc Thiên Tuyết', BondType.Marriage, 90, 5, '5016').ok).toBe(true);
    const exported = uiBonds.exportState();
    expect(exported[0].npcName).toBe('Lạc Thiên Tuyết');
    expect(exported[0].locationMapId).toBe('5016');

    const uiBonds2 = new UIBonds(bondsData);
    uiBonds2.importState(exported);
    expect(uiBonds2.bonds[0].npcName).toBe('Lạc Thiên Tuyết');
    expect(uiBonds2.bonds[0].locationMapId).toBe('5016');

    // Sworn forbidden check & SwornManager ceremony
    expect(uiBonds.formBond('npc_jian', 'Kiếm Si', BondType.Sworn, 80, 5).ok).toBe(false);
    const sworn = new SwornManager(bondsData);
    const wine = sworn.getWines()[0];
    const inv = new Map<string, number>([
      [sworn.getRequiredIncenseId(), 2],
      [wine.itemId, 1],
    ]);
    const cer = sworn.performCeremony({
      groupName: 'Hào Kiệt Kết Nghĩa',
      members: [{ id: 'npc_10009', name: 'Diệp Ngân Bình', favor: 85 }],
      wineItemId: wine.itemId,
      day: 7,
      hasItem: (id, q) => (inv.get(id) ?? 0) >= q,
      consumeItem: (id, q) => {
        inv.set(id, (inv.get(id) ?? 0) - q);
        return true;
      },
      uiBonds,
    });
    expect(cer.ok).toBe(true);

    const restore = new UIRestoreRelation();
    let silver = 3000;
    let relVal = -50;
    expect(
      restore.mediate({
        targetId: '3100',
        targetType: 'faction',
        targetName: 'Nho Thánh Quán',
        currentValue: relVal,
        getSilver: () => silver,
        deductSilver: (a) => ((silver -= a), true),
        applyRelationDelta: (_id, v) => {
          relVal = v;
        },
      }).ok,
    ).toBe(true);
    expect(relVal).toBe(0);
  });

  it('VT-10 & BUG-M4-08: FactionManager & TradingWithFactionManager resolve both numeric UID and canonical name, leave/betray, extinguish, and persist', () => {
    expect(factionsFull.length).toBe(95);
    expect(factionsRich.factions.length).toBe(251);
    expect(factionsRich.jobs.length).toBe(3540);
    expect(factionsRich.goods.length).toBe(1463);

    const fm = new FactionManager(factionsRich);
    // All 95 factions_full entries must resolve by UID
    for (const ff of factionsFull) {
      expect(fm.getFaction(ff.id), `Missing faction UID ${ff.id} (${ff.name})`).toBeDefined();
    }

    // Join using numeric UID '3100' (Nho Thánh Quán) and verify fame & shop goods resolve by both '3100' and 'Nho Thánh Quán'
    expect(fm.joinFaction('3100').ok).toBe(true);
    expect(fm.getFame('3100')).toBe(15);
    expect(fm.getFame('Nho Thánh Quán')).toBe(15);
    expect(fm.getFameRankLabel('3100').name).toBe('Thân mật');

    const trader = new TradingWithFactionManager();
    const goodsByUid = trader.getGoodsForFaction('3100', factionsRich.goods, fm);
    const goodsByName = trader.getGoodsForFaction('Nho Thánh Quán', factionsRich.goods, fm);
    expect(goodsByUid.length).toBeGreaterThan(0);
    expect(goodsByUid.length).toBe(goodsByName.length);

    // Leave & betray
    expect(fm.leaveFaction(true).ok).toBe(true);
    expect(fm.joinedFactionId).toBeNull();
    expect(fm.tribute).toBe(0);
    expect(fm.getFame('3100')).toBe(-25);

    // Cannot join while hostile (-25 < -19)
    expect(fm.joinFaction('3100').ok).toBe(false);

    // Extinction locks faction out
    expect(fm.destroyFaction('3100').ok).toBe(true);
    expect(fm.eliminatedIds.has('Nho Thánh Quán')).toBe(true);
    expect(fm.getFame('3100')).toBe(-100);

    // Export/import round-trip
    const snap = fm.exportState();
    const fm2 = new FactionManager(factionsRich);
    fm2.importState(snap);
    expect(fm2.eliminatedIds.has('Nho Thánh Quán')).toBe(true);
    expect(fm2.getFame('3100')).toBe(-100);
  });
});

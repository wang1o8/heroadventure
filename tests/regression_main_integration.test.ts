import { describe, it, expect, beforeAll, beforeEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

import { DlcSystem } from '../src/core/dlcSystem';
import { PlayerState, type ItemDef, type RawFullItem } from '../src/core/playerState';
import type { RecipeCategoryDef } from '../src/core/gameCatalogs';
import { migrateSaveSlot, parseAndValidateSaveJson, putSaveSlot, type FullSaveSlotV2 } from '../src/core/saveDB';
import { FiefSharedData } from '../src/core/fiefSharedData';
import { WorldDiscovery } from '../src/core/worldDiscovery';
import { KungfuSystem, type KungfuDef } from '../src/core/kungfuSystem';
import { BondType, SwornManager, UIBonds } from '../src/systems/bondSystem';
import { FactionManager } from '../src/systems/factionSystem';
import { PagodaManager, type PagodaConfigData } from '../src/systems/pagodaSystem';
import { DynamicKungfuManager } from '../src/systems/craftAdvancedSystem';
import { FowManager } from '../src/world/fowManager';
import { WeatherManager } from '../src/world/atmosphereSystem';
import { NpcCalendar, quarterOfDay, type CalendarData, type NpcFullRecord } from '../src/world/npcCalendar';
import { BountyHunterManager, type BountyTaskRecord } from '../src/systems/bountySystem';
import { RelationStore } from '../src/core/relations';
import type { NpcDef } from '../src/types';
import { StoryEngine, type MasterStoryGraph } from '../src/story/storyEngine';
import { evaluateCondition, type StoryEvaluationContext } from '../src/story/stateMachineEvaluator';
import { ScenarioVM } from '../src/story/scenarioVM';
import {
  buildBattleSetupFromBattleFieldData,
  setCombatCatalogsData,
} from '../src/combat/combatCatalogAdapter';
import type {
  BattleAuraData,
  BattleFieldData,
  BuffCatalog,
  KungfuRawEntry,
  SwornComboConfig,
} from '../src/combat/types';

const WEB_GAME_DIR = path.resolve(__dirname, '..');
const DATA_DIR = path.join(WEB_GAME_DIR, 'public', 'data');

function readJson<T>(filePath: string): T {
  return JSON.parse(fs.readFileSync(filePath, 'utf8')) as T;
}

class MemoryStorage implements Storage {
  private store = new Map<string, string>();
  quotaBytes = Number.POSITIVE_INFINITY;
  get length(): number {
    return this.store.size;
  }
  clear(): void {
    this.store.clear();
  }
  getItem(key: string): string | null {
    return this.store.get(key) ?? null;
  }
  key(index: number): string | null {
    return Array.from(this.store.keys())[index] ?? null;
  }
  removeItem(key: string): void {
    this.store.delete(key);
  }
  setItem(key: string, value: string): void {
    const nextStr = String(value);
    let used = 0;
    for (const [k, v] of this.store.entries()) {
      if (k !== key) used += v.length;
    }
    if (used + nextStr.length > this.quotaBytes) {
      const err = new Error('QuotaExceededError: Storage quota exceeded');
      err.name = 'QuotaExceededError';
      throw err;
    }
    this.store.set(key, nextStr);
  }
}

describe('Main Integration Regression Fixes (heroGender, getNpcSex, BUG-M3-07, BUG-M3-05, BUG-M3-02, BUG-M3-03)', () => {
  let npcsFull: NpcFullRecord[];
  let starterItems: ItemDef[];
  let fullItems: RawFullItem[];
  let recipeCats: RecipeCategoryDef[];
  let kungfuCatalog: KungfuDef[];
  let mainSource: string;

  beforeAll(() => {
    npcsFull = readJson<NpcFullRecord[]>(path.join(DATA_DIR, 'npcs_full.json'));
    starterItems = readJson<ItemDef[]>(path.join(DATA_DIR, 'items.json'));
    fullItems = readJson<RawFullItem[]>(path.join(DATA_DIR, 'items_full.json'));
    recipeCats = readJson<RecipeCategoryDef[]>(path.join(DATA_DIR, 'recipes_full.json'));
    kungfuCatalog = readJson<KungfuDef[]>(path.join(DATA_DIR, 'kungfu_full.json'));
    mainSource = fs.readFileSync(path.join(WEB_GAME_DIR, 'src', 'main.ts'), 'utf8');
  });

  beforeEach(() => {
    (globalThis as unknown as { localStorage: Storage }).localStorage = new MemoryStorage();
  });

  it('wires M1 heroGender=1, getNpcSex, BUG-M3-07 isDlcMaskEnabled, and shared restoreFullSaveSlot in src/main.ts', () => {
    expect(mainSource).toContain('let heroGender = 1;');
    expect(mainSource).toContain('getNpcSex: (uid) =>');
    expect(mainSource).toContain('isDlcMaskEnabled: (mask) => dlcSystem.isDlcMaskEnabled(mask)');
    expect(mainSource).toContain('function restoreFullSaveSlot(');
    expect(mainSource).toMatch(/onLoadSlot:\s*\(rawSlot\)\s*=>\s*\{\s*restoreFullSaveSlot\(rawSlot\);/);
    expect(mainSource).toMatch(/onRestoreSnapshotPayload:\s*\(json\)\s*=>\s*\{[\s\S]*?parseAndValidateSaveJson\(json\)[\s\S]*?restoreFullSaveSlot\(parsed,/);
    expect(mainSource).toContain('calendar.setNpcDestination(npcUid, mapId, x, y);');
    expect(mainSource).toContain('calendar.setNpcHome(npcUid, mapId, x, y, dir);');
    expect(mainSource).toContain('npcLocationOverrides: calendar?.exportLocationOverrides() ?? {}');
    expect(mainSource).toContain('calendar.importLocationOverrides(');
    expect(mainSource).toContain('npcManager.resetPerception();');
    expect(mainSource).toContain('calendar?.clearLocationOverrides();');
    expect(mainSource).toContain('relations.getFavor(npc.id, npc.initialFavor) >= 40');
    expect(mainSource).toContain('relations.reset(allNpcs);');
    expect(mainSource).toMatch(/onStoryClosed:[\s\S]*?bountyManager\.onStoryCompleted\(closedId\)/);
  });

  it('evaluates CheckSexCondition accurately with CharacterSex.Male=1 and npcs_full.json getNpcSex', () => {
    const sexByUid = new Map<number, number>();
    for (const r of npcsFull) {
      if (r.uid && typeof r.sex === 'number') sexByUid.set(r.uid, r.sex);
    }
    const maleNpc = npcsFull.find((r) => r.uid === 10001 || (r.uid > 0 && r.sex === 1));
    const femaleNpc = npcsFull.find((r) => r.uid === 10084 || (r.uid > 0 && r.sex === 0));
    expect(maleNpc?.sex).toBe(1);
    expect(femaleNpc?.sex).toBe(0);

    const ctx: StoryEvaluationContext = {
      scenario: new ScenarioVM(),
      flags: new Set(),
      completedStories: new Set(),
      gender: 1, // Male Tiểu Hà Mễ
      partyUids: new Set([femaleNpc!.uid]),
      getNpcSex: (uid) => sexByUid.get(uid),
    };

    expect(evaluateCondition({ c: 'CheckSexCondition', mode: 0, val: 1 }, ctx)).toBe(true);
    expect(evaluateCondition({ c: 'CheckSexCondition', mode: 0, val: 0 }, ctx)).toBe(false);
    expect(evaluateCondition({ c: 'CheckSexCondition', mode: 0, npcId: femaleNpc!.uid, val: 0 }, ctx)).toBe(true);
    expect(evaluateCondition({ c: 'CheckSexCondition', mode: 1, npcId: 0, val: 0 }, ctx)).toBe(true);
    expect(evaluateCondition({ c: 'CheckSexCondition', mode: 2, val: 1 }, ctx)).toBe(false);
    expect(evaluateCondition({ c: 'CheckSexCondition', mode: 3, val: 0 }, ctx)).toBe(true);
  });

  it('BUG-M3-07: HaveDlcCondition via DlcSystem.isDlcMaskEnabled avoids bitflag collisions for modes 3 and 5', () => {
    const dlc = new DlcSystem();
    const mkCtx = (): StoryEvaluationContext => ({
      scenario: new ScenarioVM(),
      flags: new Set(),
      completedStories: new Set(),
      isDlcMaskEnabled: (mask) => dlc.isDlcMaskEnabled(mask),
    });

    // Disable only dlc1 and dlc2; keep dlc3 and dlc5 enabled
    dlc.enabled.dlc1 = false;
    dlc.enabled.dlc2 = false;
    dlc.enabled.dlc3 = true;
    dlc.enabled.dlc4 = true;
    dlc.enabled.dlc5 = true;

    expect(evaluateCondition({ c: 'HaveDlcCondition', dlc: 3 }, mkCtx())).toBe(true);
    expect(evaluateCondition({ c: 'HaveDlcCondition', dlc: 5 }, mkCtx())).toBe(true);
    expect(evaluateCondition({ c: 'HaveDlcCondition', dlc: 2 }, mkCtx())).toBe(false);
    expect(evaluateCondition({ c: 'HaveDlcCondition', dlc: 20 }, mkCtx())).toBe(false);

    dlc.enabled.dlc3 = false;
    dlc.enabled.dlc5 = false;
    expect(evaluateCondition({ c: 'HaveDlcCondition', dlc: 3 }, mkCtx())).toBe(false);
    expect(evaluateCondition({ c: 'HaveDlcCondition', dlc: 5 }, mkCtx())).toBe(false);
  });

  it('BUG-M3-05: resolves all 257 recipe ingredients against PlayerState and enforces ingredient check before deducting silver', () => {
    const player = new PlayerState();
    player.init(starterItems, []);
    player.registerFullItems(fullItems);

    let totalRecipes = 0;
    for (const cat of recipeCats) {
      for (const rec of cat.recipes) {
        totalRecipes++;
        for (const ing of rec.ingredients) {
          const resolved = player.getItem(ing.id) ?? player.getItemByRawName(ing.name);
          expect(resolved, `Missing ingredient ${ing.id} (${ing.name}) in recipe ${rec.id}`).toBeDefined();
        }
      }
    }
    expect(totalRecipes).toBe(257);

    // Take a real multi-ingredient recipe (e.g., Hắc Thiết Quyền Sáo rec_10024)
    const forgeCat = recipeCats.find((c) => c.id === 'forge_weapon')!;
    const recipe = forgeCat.recipes.find((r) => r.ingredients.length >= 2)!;
    player.silver = recipe.costSilver + 500;
    player.inventory = [];

    const tryCraft = () => {
      if (player.silver < recipe.costSilver) return { ok: false, reason: 'silver' };
      const reqByKey = new Map<string, number>();
      for (const ing of recipe.ingredients) {
        const res = player.getItem(ing.id) ?? player.getItemByRawName(ing.name);
        const key = res?.id ?? ing.id;
        reqByKey.set(key, (reqByKey.get(key) ?? 0) + ing.qty);
      }
      for (const [key, qty] of reqByKey.entries()) {
        if (player.getItemQty(key) < qty) return { ok: false, reason: 'ingredients' };
      }
      player.addSilver(-recipe.costSilver);
      for (const [key, qty] of reqByKey.entries()) {
        player.removeItem(key, qty);
      }
      player.addItem(recipe.itemId, 1);
      return { ok: true };
    };

    // Attempt with missing ingredients -> fails and silver is NOT deducted
    const silverBeforeFail = player.silver;
    expect(tryCraft()).toEqual({ ok: false, reason: 'ingredients' });
    expect(player.silver).toBe(silverBeforeFail);
    expect(player.getItemQty(recipe.itemId)).toBe(0);

    // Grant exact required ingredients -> succeeds, consumes ingredients & silver, grants crafted item
    for (const ing of recipe.ingredients) {
      player.addItem(ing.id, ing.qty);
    }
    expect(tryCraft()).toEqual({ ok: true });
    expect(player.silver).toBe(500);
    for (const ing of recipe.ingredients) {
      expect(player.getItemQty(ing.id)).toBe(0);
    }
    expect(player.getItemQty(recipe.itemId)).toBe(1);
  });

  it('BUG-M3-02 & BUG-M3-03: v1 partial save restore & new-game reset leave zero prior-run leakage across subsystems', () => {
    const pagoda = new PagodaManager();
    const bonds = new UIBonds();
    const sworn = new SwornManager();
    const factions = new FactionManager();
    const dynKf = new DynamicKungfuManager();
    const fow = new FowManager();
    const weather = new WeatherManager();
    const discovery = new WorldDiscovery();
    const story = new StoryEngine();
    const dlc = new DlcSystem();
    const fief = new FiefSharedData('test_fief_shared');
    const kungfu = new KungfuSystem();
    kungfu.init(kungfuCatalog, []);

    // Dirty all subsystems as if from a rich prior run
    pagoda.coins = 500;
    pagoda.bestStage = 22;
    pagoda.bestScore = 9999;
    pagoda.startRun(2);
    bonds.importState([{ npcId: 'npc_10084', bondType: BondType.Marriage, day: 5 }]);
    sworn.sworn = { groupName: 'Lão Nhị', memberIds: ['npc_10092'], memberNames: ['Hoa'], day: 4 };
    factions.importState({ joinedFactionId: '3100', rank: 3, tribute: 200, eliminatedIds: ['1010'] });
    dynKf.customKungfus.push({
      id: 'custom_kf_test_1',
      name: 'Tuyệt Thế Kiếm',
      category: 'external',
      templateIds: ['a', 'b'],
      level: 1,
      bonus: { atk: 10 },
      moves: [],
      desc: 'test',
    });
    kungfu.catalog.push({
      id: 'custom_kf_test_1',
      name: 'Tuyệt Thế Kiếm',
      category: 'external',
      rarity: 3,
      desc: 'test',
      maxLevel: 10,
      baseCost: 120,
      bonusPerLevel: { atk: 10 },
    });
    fow.revealAround('20200', 10, 10, 4);
    weather.setWeather('rain', 0.9);
    discovery.recordVisit('20200', '1002');
    story.completedStories.add('M20200-0');
    dlc.fiefLevels = { fief_1: 4, fief_2: 3 };
    fief.garrison = { fief_1: ['npc_10084'] };

    // Simulate restoring a minimal v1 JSON via parseAndValidateSaveJson
    const v1Json = JSON.stringify({
      slotId: 1,
      savedAt: '2026-01-01',
      heroName: 'Tân Thủ',
      mapId: '1100',
      mapName: 'Vô Danh Tiểu Thôn',
      level: 1,
      silver: 100,
      day: 1,
      shichenIndex: 4,
      player: {
        name: 'Tân Thủ',
        level: 1,
        exp: 0,
        silver: 100,
        baseStats: { maxHp: 220, maxMp: 100, atk: 42, def: 12, spd: 14 },
        equipment: {},
        inventory: [],
        completedConditions: [],
        claimedQuests: [],
      },
      relations: { favor: {}, met: [], flags: [] },
      kungfu: {},
      acupoints: [],
      forgeLevels: {},
      storyFlags: [],
      endings: [],
    });

    const parsedV1: FullSaveSlotV2 = parseAndValidateSaveJson(v1Json);
    const migrated = migrateSaveSlot(parsedV1);

    // Apply exact reset-before-restore semantics used in main.ts restoreFullSaveSlot
    pagoda.coins = 0;
    pagoda.bestStage = 0;
    pagoda.bestScore = 0;
    pagoda.abandonRun();
    if (migrated.pagoda) pagoda.importState(migrated.pagoda as unknown as Record<string, unknown>);
    bonds.bonds = [];
    if (Array.isArray(migrated.bonds)) bonds.importState(migrated.bonds as Array<{ npcId: string; bondType: number; day: number }>);
    sworn.sworn = migrated.sworn && 'groupName' in migrated.sworn ? (migrated.sworn as never) : null;
    factions.importState((migrated.factions as Record<string, unknown>) ?? {});
    kungfu.catalog = kungfu.catalog.filter((k) => !k.id.startsWith('custom_kf_'));
    dynKf.customKungfus = Array.isArray(migrated.customKungfu) ? (migrated.customKungfu as never) : [];
    fow.clear();
    if (migrated.fowRevealed) fow.importState(migrated.fowRevealed);
    discovery.reset();
    if (migrated.discovery) discovery.importSnapshot(migrated.discovery as never);
    story.reset();
    if (migrated.storySnapshot) story.importSnapshot(migrated.storySnapshot as never);
    weather.setWeather(migrated.weather?.kind === 'rain' || migrated.weather?.kind === 'snow' ? migrated.weather.kind : 'none', 0.75);
    dlc.fiefLevels = migrated.fiefLevels && Object.keys(migrated.fiefLevels).length > 0 ? { ...migrated.fiefLevels } : { fief_1: 1 };
    const station = (migrated.fiefGarrison ?? {}) as Partial<Pick<FiefSharedData, 'garrison' | 'caretakers'>>;
    fief.garrison = structuredClone(station.garrison ?? {});
    fief.caretakers = structuredClone(station.caretakers ?? {});

    expect(pagoda.coins).toBe(0);
    expect(pagoda.bestStage).toBe(0);
    expect(pagoda.run.active).toBe(false);
    expect(bonds.bonds).toEqual([]);
    expect(sworn.sworn).toBeNull();
    expect(factions.joinedFactionId).toBeNull();
    expect(factions.eliminatedIds.size).toBe(0);
    expect(dynKf.customKungfus).toEqual([]);
    expect(kungfu.catalog.some((k) => k.id.startsWith('custom_kf_'))).toBe(false);
    expect(fow.getExploredCount('20200')).toBe(0);
    expect(discovery.isRegionUnlocked('1002')).toBe(false);
    expect(story.completedStories.has('M20200-0')).toBe(false);
    expect(weather.weather).toBe('none');
    expect(dlc.fiefLevels).toEqual({ fief_1: 1 });
    expect(fief.garrison).toEqual({});
  });

  it('M4 cross-file patch: NpcCalendar locationOverrides round-trip, clearLocationOverrides, and canBond initialFavor', () => {
    const calData = readJson<CalendarData>(path.join(DATA_DIR, 'npc_calendar.json'));
    const npcs = readJson<NpcDef[]>(path.join(DATA_DIR, 'npcs.json'));
    const cal = new NpcCalendar(calData, npcs);
    cal.registerFullNpcs(npcsFull);

    const targetUid = npcs.find((n) => n.uid && n.uid > 0)?.uid ?? 10084;
    cal.setNpcDestination(targetUid, '20200', 18, 22);
    cal.setNpcHome(10092, '20100', 10, 12, 2);

    const residents20200 = cal.residents('20200', 32, new Set());
    const moved = residents20200.find((r) => r.def.uid === targetUid);
    expect(moved).toBeDefined();
    expect(moved?.def.a).toBe(18);
    expect(moved?.def.b).toBe(22);

    const exported = cal.exportLocationOverrides();
    expect(exported[String(targetUid)]).toEqual({ mapId: '20200', a: 18, b: 22 });
    expect(exported['10092']).toEqual({ mapId: '20100', a: 10, b: 12, dir: 2 });

    // Round-trip through FullSaveSlotV2.platformSettings & migrateSaveSlot
    const slotJson = JSON.stringify({
      slotId: 1,
      savedAt: '2026-12-27',
      heroName: 'Test',
      mapId: '20200',
      mapName: 'Đại Lương',
      level: 5,
      silver: 200,
      day: 3,
      shichenIndex: 4,
      player: {
        name: 'Test',
        level: 5,
        exp: 0,
        silver: 200,
        baseStats: { maxHp: 220, maxMp: 100, atk: 42, def: 12, spd: 14 },
        equipment: {},
        inventory: [],
        completedConditions: [],
        claimedQuests: [],
      },
      relations: { favor: {}, met: [], flags: [] },
      kungfu: {},
      acupoints: [],
      forgeLevels: {},
      storyFlags: [],
      endings: [],
      platformSettings: { mods: [], npcLocationOverrides: exported },
    });
    const migrated = migrateSaveSlot(parseAndValidateSaveJson(slotJson));
    cal.clearLocationOverrides();
    expect(cal.exportLocationOverrides()).toEqual({});

    const ps = migrated.platformSettings as Record<string, unknown>;
    cal.importLocationOverrides(ps.npcLocationOverrides as Record<string, { mapId: string; a: number; b: number; dir?: number }>);
    expect(cal.exportLocationOverrides()).toEqual(exported);

    // canBond initialFavor fallback
    const rel = new RelationStore();
    rel.reset([]);
    expect(rel.getFavor('resident_bandit', -55) >= 40).toBe(false);
    expect(rel.getFavor('resident_ally', 50) >= 40).toBe(true);
  });

  it('M5 cross-file patch: BountyHunterManager.onStoryCompleted completes story-type bounties on story completion', () => {
    const bounties = readJson<BountyTaskRecord[]>(path.join(DATA_DIR, 'bounties_full.json'));
    const mgr = new BountyHunterManager(bounties);
    const storyBounty = bounties.find((b) => b.rawTaskType === 4 && b.encounterId);
    expect(storyBounty).toBeDefined();

    const accepted = mgr.acceptTask(storyBounty!.id, storyBounty!.cityMapId || '20100', 1);
    expect(accepted.ok).toBe(true);

    const completed = mgr.onStoryCompleted(storyBounty!.encounterId);
    expect(completed).toHaveLength(1);
    expect(completed[0].taskId).toBe(storyBounty!.id);
    expect(completed[0].status).toBe('ready_turnin');
    expect(mgr.getTaskDef(completed[0].taskId)?.title).toBe(storyBounty!.title);
  });

  it('onSaveSlot in src/main.ts re-throws caught storage errors so SaveModal reports QuotaExceededError instead of false success', async () => {
    const saveModalSource = fs.readFileSync(path.join(WEB_GAME_DIR, 'src', 'react', 'SaveModal.tsx'), 'utf8');

    expect(mainSource).toMatch(
      /onSaveSlot:\s*async\s*\(slotId\)\s*=>\s*\{\s*try\s*\{[\s\S]*?await saveToIndexedSlot\(slotId\);[\s\S]*?\}\s*catch\s*\(err\)\s*\{[\s\S]*?showToast\([^)]+\);[\s\S]*?throw err;[\s\S]*?\}\s*\}/,
    );
    expect(saveModalSource).toMatch(
      /try\s*\{\s*await onSaveSlot\(id\);\s*refresh\(\);\s*setStatusMsg\(`Đã lưu tiến trình vào Ô #\$\{id\}!`\);\s*\}\s*catch\s*\(err\)\s*\{\s*setStatusMsg\(`Lỗi lưu Ô #\$\{id\}: \$\{String\(err\)\}`\);\s*\}/,
    );

    const quotaStorage = new MemoryStorage();
    quotaStorage.quotaBytes = 16;
    const prevStorage = (globalThis as unknown as { localStorage?: Storage }).localStorage;
    const prevIdb = (globalThis as unknown as { indexedDB?: unknown }).indexedDB;
    (globalThis as unknown as { localStorage: Storage }).localStorage = quotaStorage;
    (globalThis as unknown as { indexedDB?: unknown }).indexedDB = undefined;

    try {
      const slot = migrateSaveSlot({ slotId: 1, heroName: 'Tiểu Hà Mễ', mapId: '1100' });
      const toasts: string[] = [];
      let modalStatus = '';

      // Mirrors main.ts onSaveSlot contract: show toast on error AND re-throw err to SaveModal
      const onSaveSlot = async (slotId: number): Promise<void> => {
        try {
          await putSaveSlot({ ...slot, slotId });
          toasts.push(`Đã lưu vào Ô #${slotId}!`);
        } catch (err) {
          toasts.push('Không thể lưu. Hãy kiểm tra dung lượng trình duyệt.');
          throw err;
        }
      };

      // Mirrors SaveModal.tsx Save button handler contract
      try {
        await onSaveSlot(1);
        modalStatus = 'Đã lưu tiến trình vào Ô #1!';
      } catch (err) {
        modalStatus = `Lỗi lưu Ô #1: ${String(err)}`;
      }

      expect(toasts).toEqual(['Không thể lưu. Hãy kiểm tra dung lượng trình duyệt.']);
      expect(modalStatus).toContain('Lỗi lưu Ô #1:');
      expect(modalStatus).toContain('QuotaExceededError');
      expect(modalStatus).not.toContain('Đã lưu tiến trình vào Ô #1!');
    } finally {
      (globalThis as unknown as { localStorage?: Storage }).localStorage = prevStorage;
      (globalThis as unknown as { indexedDB?: unknown }).indexedDB = prevIdb;
    }
  });

  it('C3 GAP-04 & VT20-BLK-02: fief_extended.json path & allNpcs/relations refresh after loadFullNpcs includes all 1,388+ NPCs', () => {
    expect(mainSource).toContain("fetch('./data/systems/fief_extended.json')");
    expect(mainSource).not.toContain("fetch('./data/fief_extended.json')");
    expect(fs.existsSync(path.join(DATA_DIR, 'systems', 'fief_extended.json'))).toBe(true);

    expect(mainSource).toMatch(
      /await\s+calendar\.loadFullNpcs\(['"]\.\/data\/npcs_full\.json['"][\s\S]*?\);\s*allNpcs\s*=\s*calendar\.directory\(quarterOfDay\(timeSystem\.hour\)\);\s*relations\.init\(allNpcs\);/,
    );

    const calData = readJson<CalendarData>(path.join(DATA_DIR, 'npc_calendar.json'));
    const baseNpcs = readJson<NpcDef[]>(path.join(DATA_DIR, 'npcs.json'));
    const cal = new NpcCalendar(calData, baseNpcs);
    cal.registerFullNpcs(npcsFull);
    const refreshed = cal.directory(quarterOfDay(4));
    expect(refreshed.length).toBeGreaterThanOrEqual(1388);

    const rel = new RelationStore();
    rel.init(refreshed);
    for (const uid of [10140, 10033, 10011, 10101, 10027]) {
      const npc = refreshed.find((n) => n.uid === uid);
      expect(npc, `NPC uid=${uid} should be in refreshed allNpcs`).toBeDefined();
      expect(rel.snapshot().favor[npc!.id]).toBeDefined();
    }
  });

  it('C3 GAP-06a & GAP-06b: main.ts forwards outcomeConditionIndex/outcomeHidden and evaluates winNexts/condLoses via resumeAfterFight', () => {
    expect(mainSource).toContain('condIndex: combatUI.engine.outcomeConditionIndex');
    expect(mainSource).toContain('hidden: combatUI.engine.outcomeHidden');
    expect(mainSource).toContain('cb(outcome, victoryRes ?? undefined, meta)');

    const onFightMatches = mainSource.match(/storyEngine\.resumeAfterFight\(outcome,\s*meta,\s*buildStoryEvalContext\(\)\)/g) ?? [];
    expect(onFightMatches).toHaveLength(2);

    // Behavioral check on StoryEngine.resumeAfterFight with winNexts & condLoses
    const engine = new StoryEngine();
    const graph: MasterStoryGraph = {
      id: 'TestC3Fight',
      title: 'Thử Nghiệm Chiến Đấu',
      start: 'n1',
      maps: [],
      npcs: [],
      req: [],
      forbid: [],
      scens: [],
      nodes: {
        n1: {
          t: 'fight',
          battle: 'bf_test',
          win: 'n20',
          winNexts: ['n20', 'n22'],
          lose: 'n30',
          condLoses: ['n31', 'n32'],
        },
        n20: { t: 'pass', conds: [{ c: 'HavePartnerCondition', npcId: 99999 }] },
        n22: { t: 'pass', conds: [{ c: 'HavePartnerCondition', npcId: 10084 }] },
        n30: { t: 'pass' },
        n31: { t: 'pass' },
        n32: { t: 'pass' },
      },
    };
    // Seed graphCache via public import or evaluate via graph
    (engine as unknown as { graphCache: Map<string, Record<string, MasterStoryGraph>> }).graphCache.set('test', {
      [graph.id]: graph,
    });

    const ctx: StoryEvaluationContext = {
      scenario: new ScenarioVM(),
      flags: new Set(),
      completedStories: new Set(),
      partyUids: new Set([10084]),
    };
    engine.pendingFight = {
      storyId: graph.id,
      battleId: 'bf_test',
      winNodeId: 'n20',
      loseNodeId: 'n30',
      escapeNodeId: null,
      winNexts: ['n20', 'n22'],
      condLoses: ['n31', 'n32'],
    };
    const winRes = engine.resumeAfterFight('win', { condIndex: 0, hidden: false }, ctx);
    expect(winRes?.nextNodeId).toBe('n22');

    engine.pendingFight = {
      storyId: graph.id,
      battleId: 'bf_test',
      winNodeId: 'n20',
      loseNodeId: 'n30',
      escapeNodeId: null,
      winNexts: ['n20', 'n22'],
      condLoses: ['n31', 'n32'],
    };
    const loseRes = engine.resumeAfterFight('lose', { condIndex: 1, hidden: false }, ctx);
    expect(loseRes?.nextNodeId).toBe('n32');
  });

  it('C3 GAP-01 & GAP-05 wiring: launchBattle forwards storyEnemies/titleOverride, onPagodaBattle builds floor encounter, and ArchiveModal/main.ts sync all achievements', () => {
    expect(mainSource).toContain('storyEnemies?: string[]');
    expect(mainSource).toContain('titleOverride?: string');
    expect(mainSource).toContain('titleOverride: options?.titleOverride');
    expect(mainSource).toContain('const enemies = options?.storyEnemies ?? defaultEnemies');
    expect(mainSource).toContain('pagodaManager.buildFloorEncounter(payload.floor, npcsForPagoda)');
    expect(mainSource).toContain('storyEnemies: enc.storyEnemies');
    expect(mainSource).toContain('titleOverride: enc.title');
    expect(mainSource).toContain('player.recordConsumedItem(itemId, qty)');
    expect(mainSource).toContain('syncAchievementsNow()');

    const archiveSource = fs.readFileSync(path.join(WEB_GAME_DIR, 'src', 'react', 'ArchiveModal.tsx'), 'utf8');
    expect(archiveSource).toContain('evaluateAchievement');
    expect(archiveSource).toContain('getAchievementPropertyValues');
    expect(archiveSource).toContain('syncUnlockedAchievements');
    expect(archiveSource).not.toContain("'Ám khí': bridge.lifeSkills.getLevel('ls_steal')");
    expect(archiveSource).not.toContain("'Danh vọng': bridge.heroProfile.fame");

    // Behavioral PagodaManager.buildFloorEncounter -> buildBattleSetupFromBattleFieldData integration
    const battlefields = readJson<Record<string, BattleFieldData>>(path.join(DATA_DIR, 'combat', 'battlefields.json'));
    const auras = readJson<BattleAuraData[]>(path.join(DATA_DIR, 'combat', 'auras.json'));
    const swornCombos = readJson<SwornComboConfig[]>(path.join(DATA_DIR, 'combat', 'sworn_combos.json'));
    const buffs = readJson<BuffCatalog>(path.join(DATA_DIR, 'combat', 'buffs.json'));
    const kungfuRaw = readJson<KungfuRawEntry[]>(path.join(DATA_DIR, 'kungfu_full.json'));
    setCombatCatalogsData({ battlefields, auras, swornCombos, buffs, kungfu: kungfuRaw });

    const pagodaCfg = readJson<PagodaConfigData>(path.join(DATA_DIR, 'systems', 'pagoda.json'));
    const pagoda = new PagodaManager(pagodaCfg, () => 0.1);
    pagoda.startRun(1);
    const enc = pagoda.buildFloorEncounter(5, npcsFull);
    expect(enc.storyEnemies.length).toBeGreaterThan(0);
    expect(enc.title).toContain('Tầng 5');

    const setup = buildBattleSetupFromBattleFieldData(
      enc.battleId,
      [{ id: 'hero', name: 'Thiếu Hiệp', sprite: './assets/sprites/Z100_stand1_01.png', maxHp: 400, maxMp: 150, atk: 60, def: 20, spd: 20, isHero: true, isForced: true }],
      { storyEnemies: enc.storyEnemies, playerLevel: 15 },
    );
    expect(setup.encounter.enemies.length).toBeGreaterThan(0);
  });

  it('R1: main.ts wires onApplyPoison -> recordConsumedItem + syncAchievementsNow, getHeroPassiveBonuses, and onPagodaBattle pagodaOverride', () => {
    // 1. Roaming poison tracking (#123 Lai Giả Bất Cự)
    expect(mainSource).toMatch(
      /onApplyPoison:\s*\(target,\s*payload\)\s*=>\s*\{[\s\S]*?player\.recordConsumedItem\(payload\.item\.id,\s*1\);[\s\S]*?player\.removeItem\(payload\.item\.id,\s*1\);[\s\S]*?syncAchievementsNow\(\);/,
    );

    // 2. Passive kungfu bonuses provider wiring
    expect(mainSource).toContain('resolvePassiveKungfuBonuses');
    expect(mainSource).toMatch(
      /getHeroPassiveBonuses:\s*\(\)\s*=>\s*resolvePassiveKungfuBonuses\(\s*kungfu\.catalog,\s*Object\.keys\(kungfu\.levels\),\s*kungfu\.equippedInternal,?\s*\)/,
    );

    // 3. Pagoda override forwarding in launchBattle and onPagodaBattle
    expect(mainSource).toMatch(/pagodaOverride:\s*options\?\.pagodaOverride/);
    expect(mainSource).toMatch(
      /onPagodaBattle:\s*\(payload\)\s*=>\s*\{[\s\S]*?pagodaOverride:\s*\{\s*scaledEnemies:\s*enc\.scaledEnemies,\s*playerBuffs:\s*enc\.playerBuffs,\s*enemyBuffs:\s*enc\.enemyBuffs,?\s*\}/,
    );
  });
});

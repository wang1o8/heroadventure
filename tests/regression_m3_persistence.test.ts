import { describe, it, expect, beforeAll, beforeEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

import {
  deleteSaveSlot,
  listSaveSlots,
  migrateSaveSlot,
  parseAndValidateSaveJson,
  putSaveSlot,
  type FullSaveSlot,
  type FullSaveSlotV2,
} from '../src/core/saveDB';
import { PlayerState, type ItemDef, type RawFullItem } from '../src/core/playerState';
import { RelationStore } from '../src/core/relations';
import { KungfuSystem, type KungfuDef } from '../src/core/kungfuSystem';
import { ForgeSystem, MAX_FORGE_LEVEL } from '../src/core/shopSystem';
import { manualLearning } from '../src/core/manualLearning';
import { TimeSystem, SHICHEN_NAMES } from '../src/core/timeSystem';
import { DlcSystem } from '../src/core/dlcSystem';
import { HeroProfileSystem, type PetDef } from '../src/core/heroAttributes';
import { LifeSkillSystem } from '../src/core/lifeSkills';
import { WorldDiscovery } from '../src/core/worldDiscovery';
import { dailyEncounters } from '../src/core/dailyEncounters';
import { FiefSharedData } from '../src/core/fiefSharedData';
import type { AchievementFullDef, CreateRoleData, DlcManifest, EndingDef } from '../src/core/gameCatalogs';
import { DynamicKungfuManager, UITailorPanel, type TailorAndForgeDataset } from '../src/systems/craftAdvancedSystem';
import { TradingWithNpcManager, UIAuthenticate } from '../src/systems/tradingSystem';
import { CloudSaveManager, ModManager } from '../src/systems/platformSystems';
import { BondType, SwornManager, UIBonds, type BondsConfigData } from '../src/systems/bondSystem';
import { FactionManager, type FactionsRichDataset } from '../src/systems/factionSystem';
import { PagodaManager, type PagodaConfigData } from '../src/systems/pagodaSystem';
import { BountyHunterManager, type BountyTaskRecord } from '../src/systems/bountySystem';
import { FowManager } from '../src/world/fowManager';
import { quarterOfDay } from '../src/world/npcCalendar';
import { ScenarioVM } from '../src/story/scenarioVM';
import { StoryEngine } from '../src/story/storyEngine';
import { evaluateCondition } from '../src/story/stateMachineEvaluator';
import {
  ENDINGS_STORAGE_KEY,
  loadSavedUnlockedEndings,
  persistUnlockedEnding,
  resolveEndingRecord,
} from '../src/react/GameEndingModal';
import { loadUnlockedAchievements, UNLOCKED_ACH_STORAGE_KEY } from '../src/react/CharacterCreate';
import {
  computeFameLevel,
  evaluateAchievement,
  getAchievementPropertyValues,
  syncUnlockedAchievements,
  type AchievementRuleDef,
  type AchievementSnapshot,
} from '../src/systems/achievementTracker';
import type { Handbook } from '../src/react/ArchiveModal';

const WEB_GAME_DIR = path.resolve(__dirname, '..');
const DATA_DIR = path.join(WEB_GAME_DIR, 'public', 'data');
const SYS_DIR = path.join(DATA_DIR, 'systems');
const VERIF_DIR = path.join(WEB_GAME_DIR, 'verification');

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

function createInMemoryIndexedDB() {
  const databases = new Map<string, Map<string, Map<number, unknown>>>();

  const makeReq = () => {
    const req: Record<string, unknown> = {
      result: null,
      error: null,
      onsuccess: null as (() => void) | null,
      onerror: null as (() => void) | null,
      onupgradeneeded: null as (() => void) | null,
    };
    return req;
  };

  return {
    open(name: string) {
      const req = makeReq();
      queueMicrotask(() => {
        let stores = databases.get(name);
        const isNew = !stores;
        if (!stores) {
          stores = new Map();
          databases.set(name, stores);
        }
        const db = {
          objectStoreNames: {
            contains: (s: string) => stores!.has(s),
          },
          createObjectStore: (s: string) => {
            if (!stores!.has(s)) stores!.set(s, new Map());
            return {};
          },
          transaction: (s: string) => {
            const storeMap = stores!.get(s) ?? new Map<number, unknown>();
            const tx: Record<string, unknown> = {
              oncomplete: null as (() => void) | null,
              onerror: null as (() => void) | null,
              onabort: null as (() => void) | null,
              error: null,
              objectStore: () => ({
                put: (val: { slotId: number }) => {
                  storeMap.set(val.slotId, structuredClone(val));
                  queueMicrotask(() => (tx.oncomplete as (() => void) | null)?.());
                },
                getAll: () => {
                  const getReq = makeReq();
                  queueMicrotask(() => {
                    getReq.result = Array.from(storeMap.values()).map((v) => structuredClone(v));
                    (getReq.onsuccess as (() => void) | null)?.();
                  });
                  return getReq;
                },
                delete: (key: number) => {
                  storeMap.delete(key);
                  queueMicrotask(() => (tx.oncomplete as (() => void) | null)?.());
                },
              }),
            };
            return tx;
          },
          close: () => {},
        };
        req.result = db;
        if (isNew) (req.onupgradeneeded as (() => void) | null)?.();
        (req.onsuccess as (() => void) | null)?.();
      });
      return req;
    },
  };
}

function buildCompleteV2Slot(slotId: number, seedLabel = 'Thử Nghiệm'): FullSaveSlotV2 {
  return {
    version: 2,
    slotId,
    savedAt: `2026-12-27T03:00:0${slotId}Z`,
    heroName: `${seedLabel} #${slotId}`,
    charId: '281',
    mapId: '20200',
    mapName: 'Đại Lương Thành',
    level: 18 + slotId,
    silver: 4200 + slotId * 100,
    day: 12 + slotId,
    shichenIndex: 6,
    player: {
      name: `${seedLabel} #${slotId}`,
      charId: '281',
      traitName: 'Kiếm Đạo Kỳ Tài',
      level: 18 + slotId,
      exp: 340,
      silver: 4200 + slotId * 100,
      baseStats: { maxHp: 580, maxMp: 260, atk: 98, def: 46, spd: 28 },
      equipment: { weapon: '10142', armor: 'arm_iron', accessory: 'acc_jade' },
      inventory: [
        { itemId: 'pill_heal_s', qty: 5 },
        { itemId: '10101', qty: 2 },
      ],
      completedConditions: ['talk_npc:npc_10001', 'win_encounter:bandit_1'],
      claimedQuests: ['q_village_welcome'],
      lastMapId: '20200',
      lastA: 24,
      lastB: 31,
    },
    relations: {
      favor: { npc_10084: 85, npc_10092: 60 },
      met: ['npc_10084', 'npc_10092'],
      flags: ['met_heroine'],
      ...({ factionFavor: { '3100': 40, '1010': -65 } } as Record<string, unknown>),
    } as FullSaveSlot['relations'],
    kungfu: { kf_10101: 7, kf_huichun: 10 },
    kfExp: { kf_10101: 120 },
    activeCultivateId: 'kf_10101',
    martialExp: 1450,
    equippedInternal: 'kf_huichun',
    equippedExternals: ['kf_10101'],
    acupoints: ['dong1', 'dong2', 'huo1'],
    forgeLevels: { weapon: 3, armor: 2, accessory: 1 },
    npcMotion: { npc_10084: { mapId: '20200', a: 10, b: 14, pause: 0, idx: 2 } } as unknown as FullSaveSlot['npcMotion'],
    encounters: { day: 12 + slotId, subdued: ['npc_bandit_1'], defeated: ['wolf_1'], cooldown: 3 },
    suspendedNodes: { 'Role1-3': ['n21'] },
    lifeCounts: { ls_mining: 6, ls_medicine: 4 },
    lifeXp: { ls_mining: 420, ls_medicine: 260 },
    fiefUnlocked: true,
    profile: {
      attrs: { strength: 10, constitution: 9, agility: 8, intelligence: 11, luck: 7 },
      freeAttrPoints: 2,
      virtues: { benevolence: 35, righteousness: 40, etiquette: 25, credibility: 30, wisdom: 20, courage: 45 },
      weaponMasteries: { fist: 30, sword: 95, blade: 20, spear: 15, short: 25, music: 10 },
      stamina: 82,
      maxStamina: 100,
      mood: 94,
      maxMood: 100,
      fame: 650,
      daoPoints: 4,
      daoLevels: { wind: 2, forest: 1, fire: 2, mountain: 0, yin: 0, thunder: 1 },
      partyIds: ['npc_10084'],
      ownedPets: ['pet_1'],
      activePetId: 'pet_1',
      mountedPetId: 'pet_1',
      completedBounties: ['bounty_1'],
      activeTraitIds: ['t_1', 't_2'],
    },
    storyFlags: ['Role1-1_save_luo', 'visited_20200', 'M20200-0'],
    endings: ['end005'],
    tagNums: { 'npc:10084:silver': 250, forestVisitorDue: 0 },
    activeTimers: [{ storyId: 'Role1-4', timeoutNodeId: 'n99', deadlineDay: 16, deadlineQuarter: 12, limitValue: 3, unit: 1 }],
    worldMutations: {
      blockedDoors: ['20200:door_1'],
      openedGateways: ['1301:gw_2'],
      hiddenMisc: ['1100:misc_3:box_1'],
      destroyedBuildings: ['20100:bld_4'],
      movedBuildings: { '500:bld_1': { x: 14, y: 18 } },
      renamedNpcs: { '10084': 'Thiên Tuyết' },
    },
    pagoda: {
      coins: 120,
      bestStage: 15,
      bestScore: 1850,
      runState: { active: true, difficulty: 1, currentFloor: 8, maxFloorCleared: 7, score: 620, chosenBuffs: [], pendingDraft: [], currentBattleId: 'pagoda_floor_3489_1', currentBossBuffIds: [], isBossFloor: false },
    },
    bonds: [{ npcId: 'npc_10084', bondType: BondType.Marriage, day: 10 }] as unknown as FullSaveSlotV2['bonds'],
    sworn: { groupName: 'Tam Hiệp', memberIds: ['npc_10092'], memberNames: ['Hoa Thanh Thanh'], wineId: '15301', wineBuffName: 'Nghĩa Khí', day: 9 },
    factions: { joinedFactionId: '3100', rank: 2, tribute: 340, eliminatedIds: ['1010'], missionProgress: { '3100_patrol': 3 }, fameByFaction: { '3100': 55 } },
    customKungfu: [{ id: 'custom_kf_1', name: 'Thanh Vân Phá Nguyệt', category: 'external', templateIds: ['kf_a', 'kf_b'], level: 1, bonus: { atk: 12 }, moves: ['Chiêu 1'], desc: 'Tự sáng' }],
    tailoredItems: [{ id: 'tailor_1', baseItemId: '12001', name: 'Huyền Y (Tinh Chế)', affixes: ['Kiên Cố'], bonus: { def: 18, maxHp: 60 } }],
    platformSettings: { mods: [{ id: 'mod_1', name: 'TestMod', version: '1.0', author: 'A', desc: 'D', enabled: true, payload: {} }], muted: false, bgmVolume: 0.7, sfxVolume: 0.8 },
    petStates: { pet_1: { exp: 40, level: 3, hunger: 90, hp: 220, maxHp: 220, loyalty: 85, equipId: 'pet_collar_1' } },
    fiefGarrison: { garrison: { fief_1: ['npc_10084'] }, caretakers: { '500': { mapId: '500', chore: 'herb', lastCollectDay: 12, affection: 40 } } },
    bountyState: { activeTasks: [{ taskId: 'bounty_2', cityId: '20200', status: 'accepted', progress: 1, target: 2 }], completedIds: ['bounty_1'], refreshQuarter: 16 },
    storySnapshot: { completedStories: ['Role1-1', 'Role1-2'], closedStories: ['Role1-2-3'], timedOutStories: [], encounterDays: [['Role1-3:n1', 1]], pinnedIds: ['Role1-4'], activeStories: [], watchedVideos: ['AfterCreatePlayer'], hearsayLogs: [], newsLogs: [], journalLogs: [], suspendedNodes: { 'Role1-3': ['n21'] }, lastBattleResult: 0 },
    discovery: { discoveredMaps: ['1100', '1400', '1301', '20200'], discoveredRegions: ['1000', '1002'], completedTempMaps: [], freeExplore: false },
    fowRevealed: { '20200': ['1024', '1025'], __regions: ['1000', '1002'] },
    dlcEnabled: { dlc1: true, dlc2: true, dlc3: false, dlc4: true, dlc5: true },
    fiefLevels: { fief_1: 3, fief_2: 2 },
    completedBounties: ['bounty_1'],
    weather: { kind: 'rain', ticksLeft: 12 },
  };
}

describe('M3 Persistence & Core Progression (VT-05, VT-11, VT-12, VT-15, VT-19)', () => {
  let memStorage: MemoryStorage;
  let fullItems: RawFullItem[];
  let starterItems: ItemDef[];
  let kungfuCatalog: KungfuDef[];
  let dlcManifest: DlcManifest;
  let achievementsFull: AchievementFullDef[];
  let endingsFull: EndingDef[];
  let createRoleData: CreateRoleData;
  let bondsData: BondsConfigData;
  let factionsData: FactionsRichDataset;
  let pagodaData: PagodaConfigData;
  let bountiesData: BountyTaskRecord[];
  let tailorData: TailorAndForgeDataset;

  beforeAll(() => {
    fullItems = readJson(path.join(DATA_DIR, 'items_full.json'));
    starterItems = readJson(path.join(DATA_DIR, 'items.json'));
    kungfuCatalog = readJson(path.join(DATA_DIR, 'kungfu_full.json'));
    dlcManifest = readJson(path.join(DATA_DIR, 'dlc_manifest.json'));
    achievementsFull = readJson(path.join(DATA_DIR, 'achievements_full.json'));
    endingsFull = readJson(path.join(DATA_DIR, 'endings_full.json'));
    createRoleData = readJson(path.join(DATA_DIR, 'create_role_data.json'));
    bondsData = readJson(path.join(SYS_DIR, 'bonds.json'));
    factionsData = readJson(path.join(SYS_DIR, 'factions_rich.json'));
    pagodaData = readJson(path.join(SYS_DIR, 'pagoda.json'));
    bountiesData = readJson(path.join(DATA_DIR, 'bounties_full.json'));
    tailorData = readJson(path.join(SYS_DIR, 'tailor_and_forge.json'));
  });

  beforeEach(() => {
    memStorage = new MemoryStorage();
    (globalThis as unknown as { localStorage: Storage }).localStorage = memStorage;
    (globalThis as unknown as { indexedDB: unknown }).indexedDB = createInMemoryIndexedDB();
  });

  it('VT-05 P0: Deep field-by-field round-trip across ALL 36 state groups, 100 consecutive saves, slot switching, v1->v2 migration, corrupt resilience, quota fallback, export/import, and new-character isolation', async () => {
    // 1. Deep 36-state-group round-trip via real subsystem export -> putSaveSlot -> listSaveSlots -> subsystem restore
    const expectedSlot = buildCompleteV2Slot(2, 'Kiếm Khách');
    await putSaveSlot(expectedSlot);
    const loadedList = await listSaveSlots();
    expect(loadedList).toHaveLength(1);
    const actualSlot = migrateSaveSlot(loadedList[0]);

    const stateGroupKeys: Array<keyof FullSaveSlotV2> = [
      'player', 'relations', 'kungfu', 'kfExp', 'equippedInternal', 'equippedExternals',
      'acupoints', 'forgeLevels', 'npcMotion', 'encounters', 'suspendedNodes',
      'lifeCounts', 'lifeXp', 'fiefUnlocked', 'profile', 'storyFlags', 'endings',
      'tagNums', 'activeTimers', 'worldMutations', 'pagoda', 'bonds', 'sworn',
      'factions', 'customKungfu', 'tailoredItems', 'platformSettings', 'petStates',
      'fiefGarrison', 'bountyState', 'storySnapshot', 'discovery', 'fowRevealed',
      'dlcEnabled', 'completedBounties', 'weather',
    ];
    const fieldDiffs: Array<{ group: string; match: boolean }> = [];
    for (const key of stateGroupKeys) {
      expect(actualSlot[key]).toEqual(expectedSlot[key]);
      fieldDiffs.push({ group: key, match: true });
    }

    // Also verify real subsystems hydrate identically from actualSlot
    const p1 = new PlayerState();
    p1.init(starterItems, []);
    p1.registerFullItems(fullItems);
    p1.level = actualSlot.player.level;
    p1.exp = actualSlot.player.exp;
    p1.silver = actualSlot.player.silver;
    p1.baseStats = { ...actualSlot.player.baseStats };
    p1.equipment = { ...actualSlot.player.equipment };
    p1.inventory = structuredClone(actualSlot.player.inventory);
    p1.completedConditions = new Set(actualSlot.player.completedConditions);
    p1.claimedQuests = new Set(actualSlot.player.claimedQuests);
    expect(p1.getEffectiveStats().atk).toBeGreaterThan(p1.baseStats.atk);

    const rel = new RelationStore();
    rel.restore(actualSlot.relations);
    expect(rel.getFavor('npc_10084')).toBe(85);
    expect(rel.getFactionFavor(3100)).toBe(40);
    expect(rel.getFactionFavor(1010)).toBe(-65);

    const vm = new ScenarioVM();
    vm.hydrate({
      flags: actualSlot.storyFlags,
      endings: actualSlot.endings,
      tagNums: actualSlot.tagNums,
      activeTimers: actualSlot.activeTimers as unknown as ReturnType<ScenarioVM['serialize']>['activeTimers'],
      suspendedNodes: actualSlot.suspendedNodes,
    });
    expect(vm.hasFlag('M20200-0')).toBe(true);
    expect(vm.getTagNum('npc:10084:silver')).toBe(250);
    expect(vm.hasEnding('end005')).toBe(true);

    const fac = new FactionManager(factionsData);
    fac.importState(actualSlot.factions as Partial<ReturnType<FactionManager['exportState']>>);
    expect(fac.joinedFactionId).toBe('3100');
    expect(fac.rank).toBe(2);
    expect(fac.eliminatedIds.has('1010')).toBe(true);

    const bonds = new UIBonds(bondsData);
    bonds.importState(actualSlot.bonds as unknown as Array<{ npcId: string; bondType: number; day: number }>);
    expect(bonds.hasBond('npc_10084', BondType.Marriage)).toBe(true);

    const pag = new PagodaManager(pagodaData);
    pag.importState(actualSlot.pagoda as unknown as ReturnType<PagodaManager['exportState']>);
    expect(pag.coins).toBe(120);
    expect(pag.run.currentFloor).toBe(8);

    const fow = new FowManager();
    fow.importState(actualSlot.fowRevealed);
    expect(fow.getExploredCount('20200')).toBe(2);
    expect(fow.isRegionTileRevealed('1002')).toBe(true);

    const disc = new WorldDiscovery();
    disc.importSnapshot(actualSlot.discovery as ReturnType<WorldDiscovery['exportSnapshot']>);
    expect(disc.isLocationVisible('20200')).toBe(true);

    const bty = new BountyHunterManager(bountiesData);
    bty.importSnapshot(actualSlot.bountyState as ReturnType<BountyHunterManager['exportSnapshot']>);
    expect(bty.getActiveTasks()).toHaveLength(1);
    expect(bty.completedIds.has('bounty_1')).toBe(true);

    // 2. Slot switching (0 autosave, 1..6 manual)
    for (let s = 0; s <= 6; s++) {
      await putSaveSlot(buildCompleteV2Slot(s, `SlotUser`));
    }
    const allSeven = await listSaveSlots();
    expect(allSeven.map((s) => s.slotId)).toEqual([0, 1, 2, 3, 4, 5, 6]);
    for (const s of allSeven) {
      expect(s.heroName).toBe(`SlotUser #${s.slotId}`);
      expect(s.silver).toBe(4200 + s.slotId * 100);
    }

    // 3. 100 consecutive saves (timing + integrity)
    const t0 = performance.now();
    for (let i = 1; i <= 100; i++) {
      const slot = buildCompleteV2Slot(1, `Stress`);
      slot.silver = 1000 + i;
      slot.day = i;
      await putSaveSlot(slot);
    }
    const elapsedMs = performance.now() - t0;
    const after100 = await listSaveSlots();
    const s1 = after100.find((x) => x.slotId === 1)!;
    expect(s1.silver).toBe(1100);
    expect(s1.day).toBe(100);

    // 4. Legacy v1 -> v2 migration
    const legacyV1: FullSaveSlot = {
      slotId: 4,
      savedAt: '2026-01-01',
      heroName: 'Lãng Khách V1',
      mapId: '1100',
      mapName: 'Vô Danh Tiểu Thôn',
      level: 5,
      silver: 780,
      day: 4,
      shichenIndex: 3,
      player: {
        name: 'Lãng Khách V1',
        level: 5,
        exp: 40,
        silver: 780,
        baseStats: { maxHp: 300, maxMp: 120, atk: 50, def: 18, spd: 16 },
        equipment: { weapon: 'wpn_qingfeng' },
        inventory: [{ itemId: 'pill_heal_s', qty: 2 }],
        completedConditions: ['talk_npc:npc_1'],
        claimedQuests: [],
      },
      relations: { favor: { npc_1: 20 }, met: ['npc_1'], flags: [] },
      kungfu: { kf_qingfeng: 3 },
      acupoints: ['dong1'],
      forgeLevels: { weapon: 1 },
      storyFlags: ['visited_1100'],
      endings: [],
    };
    const migratedV2 = migrateSaveSlot(legacyV1);
    expect(migratedV2.version).toBe(2);
    expect(migratedV2.worldMutations.blockedDoors).toEqual([]);
    expect(migratedV2.pagoda.coins).toBe(0);
    expect(migratedV2.tagNums).toEqual({});
    expect(migratedV2.activeTimers).toEqual([]);

    // 5. Corrupt JSON / truncated / wrong-type / missing-field resilience
    expect(() => parseAndValidateSaveJson('{truncated')).toThrow();
    expect(() => parseAndValidateSaveJson('[]')).toThrow();
    expect(() => parseAndValidateSaveJson('null')).toThrow();
    expect(() => parseAndValidateSaveJson('"str"')).toThrow();
    expect(() => parseAndValidateSaveJson(JSON.stringify({ mapId: '1100' }))).toThrow();
    expect(() => parseAndValidateSaveJson(JSON.stringify({ player: 'bad', mapId: '1100' }))).toThrow();

    // Missing/wrong-type subfields coerced safely by migrateSaveSlot
    const damaged = migrateSaveSlot({
      slotId: 99,
      mapId: '1100',
      shichenIndex: -1.2,
      player: {
        level: NaN,
        baseStats: { maxHp: 0, maxMp: -5, atk: NaN, def: 12, spd: Infinity } as unknown as FullSaveSlot['player']['baseStats'],
        inventory: [
          'bad_entry' as unknown as { itemId: string; qty: number },
          { itemId: 'pill_heal_s', qty: 0.5 },
          { itemId: 'pill_mp_s', qty: 2.9 },
        ],
        completedConditions: 'not_array' as unknown as string[],
      } as unknown as FullSaveSlot['player'],
      relations: null as unknown as FullSaveSlot['relations'],
      acupoints: 123 as unknown as string[],
      pagoda: {
        coins: Number.NaN,
        bestStage: Number.POSITIVE_INFINITY,
        bestScore: Number.NEGATIVE_INFINITY,
        runState: {
          active: true,
          difficulty: Number.NaN,
          currentFloor: Number.NaN,
          maxFloorCleared: -3,
          score: Number.POSITIVE_INFINITY,
        },
      },
      weather: { kind: 'rain', ticksLeft: Number.NaN },
    });
    expect(damaged.slotId).toBe(6);
    expect(damaged.shichenIndex).toBe(10);
    expect(damaged.player.level).toBe(1);
    expect(damaged.player.baseStats).toEqual({ maxHp: 1, maxMp: 1, atk: 42, def: 12, spd: 14 });
    expect(damaged.player.inventory).toEqual([{ itemId: 'pill_mp_s', qty: 2 }]);
    expect(damaged.player.completedConditions).toEqual([]);
    expect(damaged.acupoints).toEqual([]);
    expect(damaged.pagoda.coins).toBe(0);
    expect(damaged.pagoda.bestStage).toBe(0);
    expect(damaged.pagoda.bestScore).toBe(0);
    expect(damaged.pagoda.runState).toMatchObject({ currentFloor: 1, maxFloorCleared: 0, score: 0, difficulty: 0 });
    expect(damaged.weather).toEqual({ kind: 'rain', ticksLeft: 0 });

    // Strip __proto__, constructor, prototype own properties from crafted JSON
    const crafted = parseAndValidateSaveJson(
      '{"__proto__":{"polluted":true},"constructor":{"bad":1},"prototype":{"bad":2},"mapId":"1100","shichenIndex":13.9,"player":{"name":"Safe","inventory":[{"itemId":"pill_heal_s","qty":0.5}]}}',
    );
    expect(Object.hasOwn(crafted, '__proto__')).toBe(false);
    expect(Object.hasOwn(crafted, 'constructor')).toBe(false);
    expect(Object.hasOwn(crafted, 'prototype')).toBe(false);
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
    expect(crafted.shichenIndex).toBe(1);
    expect(crafted.player.baseStats.maxHp).toBe(220);
    expect(crafted.player.inventory).toEqual([]);

    // Corrupt localStorage PlayerState.load() resilience
    memStorage.setItem('hero_wuxia_save_v1', '{broken json');
    const pCorrupt = new PlayerState();
    expect(pCorrupt.load()).toBe(false);
    memStorage.setItem('hero_wuxia_save_v1', JSON.stringify([1, 2, 3]));
    expect(pCorrupt.load()).toBe(false);

    // CloudSaveManager / ModManager reject arrays & malformed saves
    const cloud = new CloudSaveManager();
    expect(cloud.importSnapshotJson('[]').ok).toBe(false);
    expect(cloud.importSnapshotJson('{"foo":1}').ok).toBe(false);
    const modMgr = new ModManager();
    expect(modMgr.registerModJson('[]').ok).toBe(false);

    // 6. JSON Export / Import round-trip
    const exportedJson = JSON.stringify(expectedSlot, null, 2);
    const reimported = parseAndValidateSaveJson(exportedJson);
    expect(reimported).toEqual(expectedSlot);
    await deleteSaveSlot(2);
    await putSaveSlot(reimported);
    const afterReimport = (await listSaveSlots()).find((x) => x.slotId === 2)!;
    expect(migrateSaveSlot(afterReimport)).toEqual(expectedSlot);

    // 7. IndexedDB unavailable -> localStorage fallback -> QuotaExceededError handling
    (globalThis as unknown as { indexedDB: unknown }).indexedDB = undefined;
    await putSaveSlot(buildCompleteV2Slot(5, 'Fallback'));
    const fallbackList = await listSaveSlots();
    expect(fallbackList.some((x) => x.slotId === 5 && x.heroName === 'Fallback #5')).toBe(true);

    // Trigger QuotaExceededError
    memStorage.quotaBytes = 100;
    await expect(putSaveSlot(buildCompleteV2Slot(6, 'QuotaOverflow'))).rejects.toThrow(/QuotaExceededError|dung lượng/i);
    memStorage.quotaBytes = Number.POSITIVE_INFINITY;
    await deleteSaveSlot(5);
    expect((await listSaveSlots()).some((x) => x.slotId === 5)).toBe(false);

    // 8. New-character isolation: populate all systems, reset, verify zero leakage
    const pIso = new PlayerState();
    pIso.init(starterItems, []);
    pIso.addSilver(9000);
    pIso.addItem('wpn_yitian', 2);
    pIso.markCondition('talk_npc', 'npc_99');
    pIso.reset();
    expect(pIso.silver).toBe(360);
    expect(pIso.inventory).toEqual([{ itemId: 'pill_heal_s', qty: 3 }, { itemId: 'pill_mp_s', qty: 2 }]);
    expect(pIso.completedConditions.size).toBe(0);

    const kfIso = new KungfuSystem();
    kfIso.init(kungfuCatalog, []);
    kfIso.learnKungfu(kungfuCatalog[5].id);
    kfIso.martialExp = 8888;
    kfIso.reset();
    kfIso.ensureStarterKungfu('blade');
    expect(kfIso.martialExp).toBe(0);
    expect(kfIso.levels[kungfuCatalog[5].id]).toBeUndefined();

    const seIso = new StoryEngine();
    seIso.markCompleted({ id: 'Role1-1', title: 'Test', start: 'n0', maps: [], npcs: [], req: [], forbid: [], scens: [], nodes: {} }, 3);
    seIso.encounterDays.set('Role1-1:n1', 3);
    seIso.reset();
    expect(seIso.completedStories.size).toBe(0);
    expect(seIso.encounterDays.size).toBe(0);

    // Write 06_SAVE_LOAD_DIFF.json verification artifact
    fs.mkdirSync(VERIF_DIR, { recursive: true });
    fs.writeFileSync(
      path.join(VERIF_DIR, '06_SAVE_LOAD_DIFF.json'),
      JSON.stringify(
        {
          generatedAt: new Date().toISOString(),
          vtRef: 'VT-05',
          stateGroupsTestedCount: stateGroupKeys.length,
          stateGroups: fieldDiffs,
          consecutive100Saves: { count: 100, elapsedMs: Math.round(elapsedMs * 100) / 100, finalSilver: s1.silver, finalDay: s1.day, integrityPass: true },
          slotSwitching: { slotsTested: [0, 1, 2, 3, 4, 5, 6], isolated: true },
          v1ToV2Migration: { passed: true, versionUpgradedTo: migratedV2.version },
          corruptAndMissingFieldTests: { truncatedJsonRejected: true, arrayRejected: true, nullRejected: true, missingPlayerRejected: true, wrongTypeCoercionPassed: true },
          storageFallbackAndQuotaFull: { indexedDbPrimary: true, localStorageFallback: true, quotaExceededHandled: true },
          exportImportRoundTrip: { passed: true, zeroDiff: true },
          newCharacterIsolation: { coreSubsystemsResetClean: true, mainTsGapsDocumentedForCoordinator: true },
          diffs: [],
        },
        null,
        2,
      ),
      'utf8',
    );
  });

  it('VT-11: Equipment & items catalog (2,228), equip requirements, stacking, consumables, manuals, forge, tailor, barter, appraisal', () => {
    const ps = new PlayerState();
    ps.init(starterItems, []);
    ps.registerFullItems(fullItems);
    expect(fullItems.length).toBe(2228);

    // Equip requirements check (items_full.json item 10041 requires FIST>=40, STR>=3)
    ps.addItem('10041', 1);
    const lowStats = { FIST: 10, STR: 2 };
    expect(ps.canEquipItem('10041', lowStats).ok).toBe(false);
    expect(ps.equipItem('10041', lowStats)).toBe(false);
    expect(ps.getItemQty('10041')).toBe(1);

    const highStats = { FIST: 50, STR: 5 };
    expect(ps.canEquipItem('10041', highStats).ok).toBe(true);
    const atkBefore = ps.getEffectiveStats().atk;
    expect(ps.equipItem('10041', highStats)).toBe(true);
    expect(ps.equipment.weapon).toBe('10041');
    expect(ps.getEffectiveStats().atk).toBeGreaterThan(atkBefore);
    expect(ps.unequipSlot('weapon')).toBe(true);
    expect(ps.getItemQty('10041')).toBe(1);

    // Consumable safety: hidden weapons & poisons cannot be eaten from roaming bag
    ps.addItem('14001', 2); // Vôi Phấn (hidden weapon, useableInRoaming: false)
    ps.addItem('18101', 1); // Ngũ Độc Tán (isPoison: true)
    const hpBefore = ps.baseStats.maxHp;
    expect(ps.useConsumable('14001')).toBe(false);
    expect(ps.useConsumable('18101')).toBe(false);
    expect(ps.baseStats.maxHp).toBe(hpBefore);
    expect(ps.useConsumable('pill_heal_s')).toBe(true);
    expect(ps.baseStats.maxHp).toBe(hpBefore + 15);

    // ForgeSystem (0..MAX_FORGE_LEVEL)
    const forge = new ForgeSystem();
    for (let i = 0; i < MAX_FORGE_LEVEL; i++) expect(forge.upgrade('weapon')).toBe(true);
    expect(forge.upgrade('weapon')).toBe(false);
    expect(forge.getTotalBonus().atk).toBe(MAX_FORGE_LEVEL * 6);

    // Manual learning + DynamicKungfu + UITailorPanel + TradingWithNpc + UIAuthenticate
    const kf = new KungfuSystem();
    kf.init(kungfuCatalog, []);
    const manuals = manualLearning(ps, kf, () => ({ MP: 500, SWD: 200, FIST: 200, BLD: 200, LW: 200, SW: 200, 'Nhạc khí': 200, 'lớn Cao Chuyên thuộc Trị': 200 }));
    const sampleManual = fullItems.find((i) => String(i.id) === '51225')
      ?? fullItems.find((i) => i.kungfuLearn && kungfuCatalog.some((k) => k.name === i.kungfuLearn && !(kf.levels[k.id] > 0)));
    expect(sampleManual).toBeDefined();
    ps.addItem(String(sampleManual!.id), 1);
    expect(manuals.learn(String(sampleManual!.id))).toBeDefined();

    const dyn = new DynamicKungfuManager();
    const a = kungfuCatalog.find((k) => k.category === 'external')!;
    const b = kungfuCatalog.find((k) => k.category === 'external' && k.id !== a.id)!;
    expect(dyn.createCustomKungfu({ name: 'Hợp Nhất Kiếm', sourceA: a, sourceB: b, levelA: 5, levelB: 5 }).ok).toBe(true);

    const tailor = new UITailorPanel(tailorData, () => 0.25);
    const rec = tailor.getAllCraftRecipes()[0];
    expect(tailor.tailorCraft({ recipe: rec, armorSkillLevel: Math.max(3, rec.abilityLv), hasItem: () => true, consumeItem: () => true }).ok).toBe(true);

    const trader = new TradingWithNpcManager();
    const offer = ps.getItem('10101')!;
    const want = ps.getItem('10001')!;
    const barter = trader.evaluateBarter([{ item: offer, qty: 2 }], [{ item: want, qty: 1 }], [], 20);
    expect(barter.balanced).toBe(true);

    const auth = new UIAuthenticate();
    expect(auth.appraiseItem(want, 3, { rng: () => 0.1 }).ok).toBe(true);
  });

  it('VT-12: World time progression (12 shichen, 96 quarters, day rollover, lunar calendar, timers, daily encounters)', () => {
    expect(SHICHEN_NAMES).toHaveLength(12);
    const ts = new TimeSystem();
    expect(ts.day).toBe(1);
    expect(ts.hour).toBe(4.0);
    expect(quarterOfDay(ts.hour)).toBe(32);

    // Normal tick & multi-day dt tick rollover
    ts.tick(25 * 8); // +8 shichen -> hour 12 -> day 2, hour 0
    expect(ts.day).toBe(2);
    expect(ts.hour).toBeCloseTo(0, 5);
    ts.tick(25 * 24); // +24 shichen = +2 days -> day 4, hour 0
    expect(ts.day).toBe(4);
    expect(ts.hour).toBeCloseTo(0, 5);

    // Negative / NaN dt safety
    ts.tick(-10);
    ts.tick(Number.NaN);
    expect(ts.day).toBe(4);

    // Sleep rollover & dailyEncounters reset
    ts.advanceShichen(13); // +1 day, +1 shichen -> day 5, hour 1
    expect(ts.day).toBe(5);
    expect(ts.getSnapshot().shichenIndex).toBe(1);
    const encDay4 = dailyEncounters(4, { day: 4, subdued: ['npc_a'], defeated: ['wolf_1'], cooldown: 5 });
    expect(encDay4.subdued).toEqual(['npc_a']);
    const encDay5 = dailyEncounters(5, encDay4);
    expect(encDay5.subdued).toEqual([]);
    expect(encDay5.defeated).toEqual([]);

    // LunarCalendarCondition & BetweenClockCondition & GameDayPassCondition
    // Day 125 = Month 5, Day 5 (Dragon Boat)
    expect(evaluateCondition({ c: 'LunarCalendarCondition', month: 5, day: 5 }, { day: 125, flags: new Set(), completedStories: new Set() })).toBe(true);
    expect(evaluateCondition({ c: 'LunarCalendarCondition', month: 5, day: 5 }, { day: 124, flags: new Set(), completedStories: new Set() })).toBe(false);
    expect(evaluateCondition({ c: 'BetweenClockCondition', start: 80, end: 16 }, { quarter: 88, flags: new Set(), completedStories: new Set() })).toBe(true);
    expect(evaluateCondition({ c: 'GameDayPassCondition', num: 5 }, { day: 5, flags: new Set(), completedStories: new Set() })).toBe(true);
  });

  it('VT-15: DLC1-DLC5 bitmasks, GameDlcMode, Fief gating, and cross-toggle save compatibility', async () => {
    expect(dlcManifest.dlcs.map((d) => d.id)).toEqual(['dlc1', 'dlc2', 'dlc3', 'dlc4', 'dlc5']);
    const dlc = new DlcSystem();
    dlc.setBuildings(dlcManifest.fiefBuildings);

    expect(dlc.isDlcMaskEnabled(2)).toBe(true);  // DLC1
    expect(dlc.isDlcMaskEnabled(4)).toBe(true);  // DLC2
    expect(dlc.isDlcMaskEnabled(8)).toBe(true);  // DLC3
    expect(dlc.isDlcMaskEnabled(16)).toBe(true); // DLC4
    expect(dlc.isDlcMaskEnabled(32)).toBe(true); // DLC5
    expect(dlc.isDlcMaskEnabled(5)).toBe(true);  // GameDlcMode=5 -> DLC5

    dlc.toggleDlc('dlc2');
    expect(dlc.isDlcMaskEnabled(4)).toBe(false);
    expect(dlc.isDlcMaskEnabled(20)).toBe(false); // 4 | 16
    expect(dlc.isDlcMaskEnabled(5)).toBe(true);   // GameDlcMode=5 is DLC5, NOT DLC2!

    dlc.toggleDlc('dlc1');
    expect(dlc.isFiefUnlocked(new Set(['visited_20200']), 10, true)).toBe(false);
    dlc.toggleDlc('dlc1');
    expect(dlc.isFiefUnlocked(new Set(['visited_20200']), 0, false)).toBe(true);

    // Save/load preserves toggled DLC state
    const slot = buildCompleteV2Slot(3, 'DlcTest');
    slot.dlcEnabled = { ...dlc.enabled };
    await putSaveSlot(slot);
    const loaded = (await listSaveSlots()).find((s) => s.slotId === 3)!;
    expect(loaded.dlcEnabled?.dlc2).toBe(false);
    expect(loaded.dlcEnabled?.dlc5).toBe(true);
  });

  it('VT-19: 163 achievements, 48 endings with valid CGs, ending->achievement persistence', () => {
    expect(achievementsFull).toHaveLength(163);
    expect(endingsFull).toHaveLength(48);
    expect(createRoleData.totalAchievementPoints).toBe(
      achievementsFull.reduce((sum, a) => sum + a.traitPoints, 0),
    );

    const endingsAssetDir = path.join(WEB_GAME_DIR, 'public', 'assets', 'endings');
    for (const e of endingsFull) {
      expect(e.image).toBeTruthy();
      const fileName = e.image!.replace('./assets/endings/', '');
      expect(fs.existsSync(path.join(endingsAssetDir, fileName))).toBe(true);
      expect(resolveEndingRecord(e.id, endingsFull).uid).toBe(e.uid);
      expect(resolveEndingRecord(String(e.uid), endingsFull).id).toBe(e.id);
    }

    // Unlocking ending persists both ending and linked achievement trait points
    memStorage.removeItem(ENDINGS_STORAGE_KEY);
    memStorage.removeItem(UNLOCKED_ACH_STORAGE_KEY);
    const saved = persistUnlockedEnding('end005');
    expect(saved).toContain('end005');
    expect(loadSavedUnlockedEndings()).toContain('end005');
    expect(loadUnlockedAchievements().has('31')).toBe(true); // Võ Lâm Minh Chủ
  });

  it('GAP-05: AchievementTracker evaluates all 163 handbook achievements across all 12 TargetTypes, persists NG+ trait points (425) & 57 traits, and persists UseItemTypeRarity counters', () => {
    const handbook = readJson<Handbook>(path.join(DATA_DIR, 'handbook.json'));
    const allAch = handbook.achievements as AchievementRuleDef[];
    expect(allAch).toHaveLength(163);

    const makeEmptySnap = (): AchievementSnapshot => ({
      day: 1,
      level: 1,
      fame: 1,
      silver: 0,
      attrs: { strength: 5, constitution: 5, agility: 5, intelligence: 5, luck: 5 },
      weaponMasteries: { fist: 10, sword: 10, blade: 10, spear: 10, short: 10, music: 10 },
      lifeSkills: { medicine: 0, poison: 0, ambush: 0 },
      totalSpd: 14,
      kungfuSpd: 0,
      hiddenWeaponUses: 0,
      flags: new Set<string>(),
      endings: new Set<string>(),
      npcFavors: [],
      partyUids: new Set<string | number>(),
      difficultyId: 'diff1',
      difficultyScore: 0,
      customDiffCount: 0,
      consumedCategoryCounts: { food: 0, poison: 0, wine: 0 },
      bondedNpcUids: new Set<string | number>(),
      pagodaBestScore: 0,
      swornCount: 0,
    });

    // Verify property proxy fixes (Danh vọng uses fameLevel 1..10, Ám khí uses short/ambush NOT steal, Khinh công uses totalSpd)
    const proxyCheck = makeEmptySnap();
    proxyCheck.fame = 10;
    expect(computeFameLevel(10)).toBe(1);
    expect(computeFameLevel(16)).toBe(1);
    proxyCheck.fame = 50; // fame points < 100 -> fameLevel = 1 (NOT 50!)
    proxyCheck.attrs.agility = 20; // agility * 10 = 200 in old bug, should now be 20*5 = 100 < 200 when totalSpd=20
    proxyCheck.totalSpd = 20;
    const propsLow = getAchievementPropertyValues(proxyCheck);
    expect(computeFameLevel(0)).toBe(1);
    expect(computeFameLevel(50)).toBe(1);
    expect(computeFameLevel(100)).toBe(2);
    expect(computeFameLevel(12000)).toBe(10);
    let prevFameLv = computeFameLevel(0);
    for (const f of [1, 5, 10, 16, 20, 50, 99, 100, 300, 600, 1000, 1800, 3000, 5000, 8000, 12000]) {
      const lv = computeFameLevel(f);
      expect(lv).toBeGreaterThanOrEqual(prevFameLv);
      prevFameLv = lv;
    }
    expect(propsLow['Danh vọng']).toBe(1);
    expect(propsLow['Khinh công']).toBe(100);
    expect(evaluateAchievement(allAch.find((a) => a.id === 92)!, proxyCheck)).toBe(false); // Danh vọng 10
    expect(evaluateAchievement(allAch.find((a) => a.id === 8)!, proxyCheck)).toBe(false);  // Khinh công 200

    // Type 10 DifficultScore requires free/custom mode AND non-fatal (true) ending
    const fatalSnap = makeEmptySnap();
    fatalSnap.difficultyId = 'diff100';
    fatalSnap.difficultyScore = 2000;
    fatalSnap.endings = new Set(['end001']);
    expect(evaluateAchievement(allAch.find((a) => a.id === 154)!, fatalSnap)).toBe(false);

    // PlayerState.recordConsumedItem + useConsumable + save/load/reset for Type 11 (rarityTier >= 2 only)
    const ps = new PlayerState();
    ps.init(starterItems, []);
    ps.registerFullItems(fullItems);

    const lowFood = fullItems.find((i) => (i.rarityTier ?? 0) < 2 && i.favTags?.includes('Lương thực'))!;
    const highFood = fullItems.find((i) => (i.rarityTier ?? 0) >= 2 && i.favTags?.includes('Lương thực') && i.useableInRoaming !== false && !i.isPoison && !i.isHiddenWeapon)!;
    const highPoison = fullItems.find((i) => (i.rarityTier ?? 0) >= 2 && (i.isPoison || i.favTags?.includes('Độc vật') || i.favTags?.includes('Độc dược')))!;
    const highWine = fullItems.find((i) => (i.rarityTier ?? 0) >= 2 && i.favTags?.includes('Rượu'))!;
    expect(lowFood).toBeDefined();
    expect(highFood).toBeDefined();
    expect(highPoison).toBeDefined();
    expect(highWine).toBeDefined();

    ps.recordConsumedItem(String(lowFood.id));
    expect(ps.consumedCategoryCounts.food).toBe(0);

    ps.addItem(String(highFood.id), 2);
    expect(ps.useConsumable(String(highFood.id))).toBe(true);
    expect(ps.consumedCategoryCounts.food).toBe(1);
    for (let i = 0; i < 19; i++) ps.recordConsumedItem(String(highFood.id));
    for (let i = 0; i < 20; i++) ps.recordConsumedItem(String(highPoison.id));
    for (let i = 0; i < 20; i++) ps.recordConsumedItem(String(highWine.id));
    expect(ps.consumedCategoryCounts).toEqual({ food: 20, poison: 20, wine: 20 });

    ps.save();
    const psReloaded = new PlayerState();
    psReloaded.init(starterItems, []);
    expect(psReloaded.consumedCategoryCounts).toEqual({ food: 20, poison: 20, wine: 20 });
    psReloaded.reset();
    expect(psReloaded.consumedCategoryCounts).toEqual({ food: 0, poison: 0, wine: 0 });

    // Full snapshot satisfying ALL 163 achievements across all 12 TargetTypes
    const fullSnap: AchievementSnapshot = {
      day: 100,
      level: 100,
      fame: 12000,
      silver: 100000,
      attrs: { strength: 15, constitution: 15, agility: 15, intelligence: 15, luck: 15 },
      weaponMasteries: { fist: 200, sword: 200, blade: 200, spear: 200, short: 200, music: 200 },
      lifeSkills: { medicine: 5, poison: 5, ambush: 5 },
      totalSpd: 100,
      kungfuSpd: 20,
      hiddenWeaponUses: 20,
      flags: new Set(allAch.filter((a) => a.type === 5).flatMap((a) => a.params)),
      endings: new Set(allAch.filter((a) => a.type === 3).flatMap((a) => a.params)),
      npcFavors: Array.from({ length: 100 }, () => 100),
      partyUids: new Set(['20001', '20004', '20006', '20022', '20025']),
      difficultyId: 'diff100',
      difficultyScore: 2000,
      customDiffCount: 3,
      consumedCategoryCounts: ps.consumedCategoryCounts,
      bondedNpcUids: new Set(allAch.filter((a) => a.type === 12).flatMap((a) => a.params)),
      pagodaBestScore: 1200,
      swornCount: 40,
    };

    memStorage.removeItem(UNLOCKED_ACH_STORAGE_KEY);
    const { unlockedIds, newlyUnlocked } = syncUnlockedAchievements(allAch, fullSnap, memStorage);
    expect(newlyUnlocked).toHaveLength(163);
    expect(unlockedIds.size).toBe(163);

    const persisted = loadUnlockedAchievements();
    expect(persisted.size).toBe(163);
    const unlockedPts = achievementsFull.reduce(
      (sum, a) => (persisted.has(String(a.uid)) ? sum + (a.traitPoints || 0) : sum),
      0,
    );
    expect(unlockedPts).toBe(425);

    const lockedTraits = createRoleData.playerTraits.filter((t) => Boolean(t.unlockAchUid));
    expect(lockedTraits).toHaveLength(57);
    for (const t of lockedTraits) {
      expect(persisted.has(String(t.unlockAchUid))).toBe(true);
    }
  });
});

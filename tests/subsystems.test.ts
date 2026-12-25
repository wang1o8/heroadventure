import { describe, it, expect, beforeAll, beforeEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { Sprite } from 'pixi.js';

import { AuctionManager, type AuctionVenueConfig } from '../src/systems/auctionSystem';
import { UISicBo, UIPaiGow, type SicBoDataset } from '../src/systems/gamblingSystem';
import { SolveRiddlesManager, type RiddleEntry } from '../src/systems/riddleSystem';
import { MiningManager, type MiningDataset } from '../src/systems/miningSystem';
import { PagodaManager, type PagodaConfigData } from '../src/systems/pagodaSystem';
import { UIBonds, BondType, SwornManager, UIRestoreRelation, type BondsConfigData } from '../src/systems/bondSystem';
import { FactionManager, TradingWithFactionManager, type FactionsRichDataset } from '../src/systems/factionSystem';
import {
  TradingWithNpcManager,
  UIAuthenticate,
  CompetitionManager,
  type CompetitionConfigEntry,
} from '../src/systems/tradingSystem';
import { DynamicKungfuManager, UITailorPanel, type TailorAndForgeDataset } from '../src/systems/craftAdvancedSystem';
import {
  WeatherManager,
  FlockManager,
  SitManager,
  MeditationManager,
  type FlockGroupConfig,
} from '../src/world/atmosphereSystem';
import { FowManager } from '../src/world/fowManager';
import {
  CustomDiffManager,
  ModManager,
  TutorialManager,
  CloudSaveManager,
  type CustomDiffDataset,
  type TutorialEntry,
} from '../src/systems/platformSystems';
import { GamepadController } from '../src/core/gamepadController';
import { PlayerState, type RawFullItem } from '../src/core/playerState';
import { HeroProfileSystem, type PetDef } from '../src/core/heroAttributes';
import { FiefSharedData, type FiefExtendedConfig } from '../src/core/fiefSharedData';
import { NpcCalendar, type CalendarData, type NpcFullRecord } from '../src/world/npcCalendar';
import { NpcSightManager, type ViewOfSightConfig } from '../src/world/npcManager';
import { CollisionGrid } from '../src/core/collision';
import { computeStealSuccessRate } from '../src/react/StealModal';
import { resolvePoisonBuff, type BuffDataEntry } from '../src/react/PoisonSelectModal';
import { BountyHunterManager, MAX_BOARD_TASK_NUM, type BountyTaskRecord } from '../src/systems/bountySystem';
import type { KungfuDef } from '../src/core/kungfuSystem';
import type { MapData } from '../src/types';

const WEB_GAME_DIR = path.resolve(__dirname, '..');
const DATA_DIR = path.join(WEB_GAME_DIR, 'public', 'data');
const SYS_DIR = path.join(DATA_DIR, 'systems');

function readJson<T>(filePath: string): T {
  return JSON.parse(fs.readFileSync(filePath, 'utf8')) as T;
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

describe('R4 Minigames (Auction, SicBo/PaiGow, Riddles, Mining, Pagoda)', () => {
  let auctionsData: AuctionVenueConfig[];
  let sicboData: SicBoDataset;
  let riddlesData: RiddleEntry[];
  let miningData: MiningDataset;
  let pagodaData: PagodaConfigData;

  beforeAll(() => {
    auctionsData = readJson(path.join(SYS_DIR, 'auctions.json'));
    sicboData = readJson(path.join(SYS_DIR, 'sicbo.json'));
    riddlesData = readJson(path.join(SYS_DIR, 'riddles.json'));
    miningData = readJson(path.join(SYS_DIR, 'mining.json'));
    pagodaData = readJson(path.join(SYS_DIR, 'pagoda.json'));
  });

  it('AuctionManager: enters venue, places player bid, settles gavel, and grants won item', () => {
    // Deterministic rng=0.99 avoids AI outbid (aiWillBid checks rng < 0.55)
    const mgr = new AuctionManager(auctionsData, () => 0.99);
    let silver = 50000;
    const bag = new Map<string, number>();

    const enter = mgr.enterVenue(
      auctionsData[0].id,
      (id) => ({
        id,
        name: `Bảo Vật ${id}`,
        type: 'other',
        rarity: 'rare',
        rarityTier: 2,
        icon: '',
        desc: '',
        price: 300,
        bonus: {},
      }),
      {
        getSilver: () => silver,
        deductSilver: (amt) => {
          if (silver < amt) return false;
          silver -= amt;
          return true;
        },
      },
    );
    expect(enter.ok).toBe(true);
    const lot = mgr.getCurrentLot()!;
    expect(lot).not.toBeNull();

    const bid = mgr.placePlayerBid(lot.reservePrice + 100, 'Thiếu Hiệp', () => silver);
    expect(bid.ok).toBe(true);

    let outcome = mgr.advanceRound({
      getSilver: () => silver,
      deductSilver: (amt) => {
        if (silver < amt) return false;
        silver -= amt;
        return true;
      },
      grantItem: (id, qty = 1) => bag.set(id, (bag.get(id) ?? 0) + qty),
    });
    expect(outcome.action).toBe('gavel_tick');
    outcome = mgr.advanceRound({
      getSilver: () => silver,
      deductSilver: (amt) => {
        if (silver < amt) return false;
        silver -= amt;
        return true;
      },
      grantItem: (id, qty = 1) => bag.set(id, (bag.get(id) ?? 0) + qty),
    });
    expect(outcome.action).toBe('gavel_tick');
    outcome = mgr.advanceRound({
      getSilver: () => silver,
      deductSilver: (amt) => {
        if (silver < amt) return false;
        silver -= amt;
        return true;
      },
      grantItem: (id, qty = 1) => bag.set(id, (bag.get(id) ?? 0) + qty),
    });
    expect(outcome.action).toBe('sold');
    expect(bag.get(lot.itemId)).toBe(1);
    expect(mgr.getSession()?.wonItems.length).toBe(1);
  });

  it('UISicBo + SicBoCheatComponent + UIPaiGow resolve bets, cheat detection, and 32-tile PaiGow', () => {
    const sicbo = new UISicBo(sicboData.tables, () => 0.01); // low roll -> cheat succeeds
    expect(sicbo.tables.length).toBe(17);
    const resWin = sicbo.playRound(
      [{ kind: 'big', stake: 100 }],
      {
        forcedDice: [1, 4, 5], // sum=10 (small), nudge die 0 to 6 -> [6,4,5]=15 (big)!
        cheat: { dieIndex: 0, desiredFace: 6, stealLevel: 5, agility: 30 },
      },
    );
    expect(resWin.cheated).toBe(true);
    expect(resWin.caughtCheating).toBe(false);
    expect(resWin.sum).toBe(15);
    expect(resWin.totalPayout).toBe(200);

    // High roll triggers cheat detection
    const sicboCaught = new UISicBo(sicboData.tables, () => 0.99);
    const resCaught = sicboCaught.playRound(
      [{ kind: 'big', stake: 100 }],
      {
        forcedDice: [1, 2, 3],
        cheat: { dieIndex: 0, desiredFace: 6, stealLevel: 0, agility: 5 },
      },
    );
    expect(resCaught.caughtCheating).toBe(true);
    expect(resCaught.totalPayout).toBe(0);

    const paigow = new UIPaiGow(() => 0.42);
    expect(paigow.deckSize).toBe(32);
    const pgRes = paigow.playRound(100, true);
    expect(['win', 'lose', 'push']).toContain(pgRes.outcome);
    expect(pgRes.playerTiles.length).toBe(2);
    expect(pgRes.bankerTiles.length).toBe(2);
  });

  it('SolveRiddlesManager runs 279-riddle deck with hints, streaks, and summary rewards', () => {
    const mgr = new SolveRiddlesManager(riddlesData, () => 0.3);
    expect(mgr.getCatalog().length).toBe(279);
    const first = mgr.startSession({ count: 3 });
    expect(first).not.toBeNull();
    const eliminated = mgr.useHint();
    expect(eliminated.length).toBeGreaterThan(0);
    expect(eliminated).not.toContain(first!.answerIndex);

    for (let i = 0; i < 3; i++) {
      const cur = mgr.getCurrentRiddle()!;
      const outcome = mgr.submitAnswer(cur.answerIndex);
      expect(outcome.correct).toBe(true);
    }
    const summary = mgr.getSummary();
    expect(summary.correct).toBe(3);
    expect(summary.bestStreak).toBe(3);
    expect(summary.silverReward).toBeGreaterThan(0);
  });

  it('MiningManager handles interactive sweet-spot strikes, tool durability, and batchHarvest', () => {
    const mgr = new MiningManager(miningData, () => 0.1);
    expect(mgr.getNodes().length).toBe(96);
    expect(mgr.getBatches().length).toBe(46);

    const node = mgr.startInteractiveNode(undefined, 50);
    expect(node).not.toBeNull();

    const s1 = mgr.strike(0.5, { skillLevel: 2, staminaAvailable: 100 });
    expect(s1.quality).toBe('perfect');
    expect(s1.toolDurability).toBeLessThan(50);

    const s2 = mgr.strike(0.5, { skillLevel: 2, staminaAvailable: 100 });
    expect(s2.completed).toBe(true);
    expect(s2.yields.length).toBeGreaterThan(0);

    const batchRes = mgr.batchHarvest(miningData.batches[0].id, 3, 2);
    expect(batchRes.strikesUsed).toBe(3);
    expect(batchRes.yields.length).toBeGreaterThan(0);
  });

  it('PagodaManager manages floor progression, buff drafting, and PagodaCoin shop', () => {
    const mgr = new PagodaManager(pagodaData, () => 0.2);
    expect(mgr.getConfig().mapId).toBe('600');
    const run = mgr.startRun(1);
    expect(run.active).toBe(true);
    expect(run.currentFloor).toBe(1);

    const vic = mgr.completeFloorVictory();
    expect(vic.coinsEarned).toBeGreaterThan(0);
    expect(vic.draftOptions.length).toBeGreaterThan(0);

    const drafted = mgr.selectDraftBuff(vic.draftOptions[0].buffId);
    expect(drafted.nextFloor).toBe(2);
    expect(drafted.nextBattleId).toBeTruthy();

    mgr.coins = 500;
    const bag: string[] = [];
    const buy = mgr.buyShopGood('pg_pill_1', (id) => bag.push(id));
    expect(buy.ok).toBe(true);
    expect(bag).toContain('23001');
  });
});

describe('R4 Social, Faction, Barter, Appraisal, Competition, Craft, Atmosphere, Platform', () => {
  let bondsData: BondsConfigData;
  let factionsData: FactionsRichDataset;
  let competitionsData: CompetitionConfigEntry[];
  let tailorData: TailorAndForgeDataset;
  let flocksData: FlockGroupConfig[];
  let customDiffData: CustomDiffDataset;
  let tutorialData: TutorialEntry[];
  let newsData: Array<{ uid: number; id: string; text: string }>;

  beforeAll(() => {
    bondsData = readJson(path.join(SYS_DIR, 'bonds.json'));
    factionsData = readJson(path.join(SYS_DIR, 'factions_rich.json'));
    competitionsData = readJson(path.join(SYS_DIR, 'competitions.json'));
    tailorData = readJson(path.join(SYS_DIR, 'tailor_and_forge.json'));
    flocksData = readJson(path.join(SYS_DIR, 'flocks.json'));
    customDiffData = readJson(path.join(SYS_DIR, 'custom_diff.json'));
    tutorialData = readJson(path.join(SYS_DIR, 'tutorial.json'));
    newsData = readJson(path.join(SYS_DIR, 'news.json'));
  });

  beforeEach(() => {
    ensureStoragePolyfill();
    localStorage.clear();
  });

  it('UIBonds (4 BondTypes), SwornManager ceremony, and UIRestoreRelation mediation', () => {
    const uiBonds = new UIBonds(bondsData);
    expect(uiBonds.formBond('npc_1', 'Lạc Thiên Tuyết', BondType.Marriage, 90, 5, '5016').ok).toBe(true);
    expect(uiBonds.formBond('npc_2', 'Hoa Thanh Thanh', BondType.Sworn, 70, 5).ok).toBe(true);
    expect(uiBonds.formBond('npc_3', 'Trọng Đạt', BondType.Master, 50, 5).ok).toBe(true);
    expect(uiBonds.formBond('npc_4', 'Tiểu Đồng', BondType.Retainer, 30, 5).ok).toBe(true);
    expect(uiBonds.bonds.length).toBe(4);

    const swornMgr = new SwornManager(bondsData);
    const wine = swornMgr.getWines()[0];
    const incenseId = swornMgr.getRequiredIncenseId();
    const inv = new Map<string, number>([
      [incenseId, 5],
      [wine.itemId, 2],
    ]);
    const cer = swornMgr.performCeremony({
      groupName: 'Tam Kết Nghĩa',
      members: [{ id: 'npc_5', name: 'Diệp Ngân Bình', favor: 80 }],
      wineItemId: wine.itemId,
      day: 6,
      hasItem: (id, q) => (inv.get(id) ?? 0) >= q,
      consumeItem: (id, q) => {
        inv.set(id, (inv.get(id) ?? 0) - q);
        return true;
      },
      uiBonds,
    });
    expect(cer.ok).toBe(true);
    expect(cer.state?.groupName).toBe('Tam Kết Nghĩa');

    const restore = new UIRestoreRelation();
    let silver = 5000;
    let relVal = -40;
    const med = restore.mediate({
      targetId: '2010',
      targetType: 'faction',
      targetName: 'Đạo Huyền Tông',
      currentValue: relVal,
      eloquenceLevel: 2,
      getSilver: () => silver,
      deductSilver: (amt) => {
        silver -= amt;
        return true;
      },
      applyRelationDelta: (_id, next) => {
        relVal = next;
      },
    });
    expect(med.ok).toBe(true);
    expect(relVal).toBe(0);
  });

  it('FactionManager, TradingWithFactionManager, TradingWithNpcManager, UIAuthenticate, CompetitionManager', () => {
    const facMgr = new FactionManager(factionsData);
    const joinable = facMgr.getJoinableFactions();
    expect(joinable.length).toBeGreaterThan(0);
    const targetFac = joinable[0];

    expect(facMgr.joinFaction(targetFac.id).ok).toBe(true);
    const m0 = facMgr.getMissionsForJoinedFaction()[0];
    expect(facMgr.completeMission(m0.id).ok).toBe(true);
    expect(facMgr.tribute).toBeGreaterThanOrEqual(95);

    // Promote up to rank 2 and graduate
    facMgr.tribute = 1000;
    expect(facMgr.promoteRank().ok).toBe(true);
    expect(facMgr.promoteRank().ok).toBe(true);
    expect(facMgr.rank).toBe(2);

    const facTrader = new TradingWithFactionManager();
    const facGoods = facTrader.getGoodsForFaction(targetFac.id, factionsData.goods);
    if (facGoods.length > 0) {
      let silver = 50000;
      const bought: string[] = [];
      const buyRes = facTrader.purchaseGood(facGoods[0], facMgr, {
        resolveItemByName: () => undefined,
        getSilver: () => silver,
        deductSilver: (amt) => {
          silver -= amt;
          return true;
        },
        hasItem: () => true,
        consumeItem: () => true,
        grantItem: (id) => bought.push(id),
      });
      expect(buyRes.ok).toBe(true);
      expect(bought.length).toBe(1);
    }

    expect(facMgr.graduateFaction().ok).toBe(true);
    expect(facMgr.joinedFactionId).toBeNull();

    // NPC Barter
    const npcTrader = new TradingWithNpcManager();
    const offerItem = { id: 'o1', name: 'Danh Trà', type: 'consumable' as const, rarity: 'rare' as const, icon: '', desc: '', price: 200, bonus: {} };
    const wantItem = { id: 'w1', name: 'Cổ Kiếm', type: 'equipment' as const, rarity: 'rare' as const, icon: '', desc: '', price: 220, bonus: {} };
    const bag = new Map<string, number>([['o1', 2]]);
    const barter = npcTrader.executeBarter({
      playerOffer: [{ item: offerItem, qty: 1, favTags: ['茶'] }],
      npcRequest: [{ item: wantItem, qty: 1 }],
      npcFavTags: ['茶'],
      favor: 20,
      hasItem: (id, q) => (bag.get(id) ?? 0) >= q,
      consumeItem: (id, q) => {
        bag.set(id, (bag.get(id) ?? 0) - q);
        return true;
      },
      grantItem: (id, q) => bag.set(id, (bag.get(id) ?? 0) + q),
    });
    expect(barter.ok).toBe(true);
    expect(bag.get('w1')).toBe(1);

    // Appraisal
    const auth = new UIAuthenticate();
    const appRes = auth.appraiseItem(wantItem, 4, { rng: () => 0.1 });
    expect(appRes.ok).toBe(true);
    expect(appRes.result?.isAuthentic).toBe(true);
    expect(auth.isAppraised('w1')).toBe(true);

    // CompetitionManager
    const compMgr = new CompetitionManager(competitionsData);
    const comp = compMgr.getAuthenticCompetitions()[0] ?? competitionsData[0];
    const sess = compMgr.startTournament(comp.id)!;
    expect(sess).not.toBeNull();
    let roundSafety = 0;
    let lastRes = compMgr.resolveRoundResult(true);
    while (!lastRes.finished && roundSafety < 12) {
      lastRes = compMgr.resolveRoundResult(true);
      roundSafety++;
    }
    expect(lastRes.finished).toBe(true);
    expect(lastRes.rankAchieved).toBe(1);
  });

  it('DynamicKungfuManager fuses 2 Lv.5 kungfus & UITailorPanel crafts armor with forge affixes', () => {
    const dyn = new DynamicKungfuManager();
    const kfA: KungfuDef = {
      id: 'kf_a',
      name: 'Thanh Phong Kiếm',
      category: 'external',
      rarity: 2,
      desc: '',
      maxLevel: 10,
      baseCost: 100,
      outerType: 'Ngự kiếm',
      bonusPerLevel: { atk: 6, spd: 2 },
    };
    const kfB: KungfuDef = {
      id: 'kf_b',
      name: 'Lạc Anh Kiếm',
      category: 'external',
      rarity: 3,
      desc: '',
      maxLevel: 10,
      baseCost: 140,
      outerType: 'Ngự kiếm',
      bonusPerLevel: { atk: 8, maxMp: 10 },
    };
    const fused = dyn.createCustomKungfu({
      name: 'Thanh Phong Lạc Anh Kiếm',
      sourceA: kfA,
      sourceB: kfB,
      levelA: 6,
      levelB: 5,
      silverCost: 300,
      getSilver: () => 500,
      deductSilver: () => true,
    });
    expect(fused.ok).toBe(true);
    expect(fused.kungfuDef?.name).toBe('Thanh Phong Lạc Anh Kiếm');

    const tailor = new UITailorPanel(tailorData, () => 0.1);
    const recipes = tailor.getAllCraftRecipes();
    expect(recipes.length).toBeGreaterThan(0);
    const rec = recipes[0];
    const crafted = tailor.tailorCraft({
      recipe: rec,
      armorSkillLevel: Math.max(3, rec.abilityLv),
      hasItem: () => true,
      consumeItem: () => true,
    });
    expect(crafted.ok).toBe(true);
    expect(crafted.record?.affixes.length).toBeGreaterThan(0);
  });

  it('WeatherManager, FlockManager, FowManager, Sit/Meditation, News, CustomDiff, ModManager, Tutorial, CloudSave, Gamepad', () => {
    const weather = new WeatherManager();
    weather.applyBiomeForMap('20300');
    expect(weather.weather).toBe('rain');
    weather.applyBiomeForMap('20400');
    expect(weather.weather).toBe('snow');

    const flock = new FlockManager(flocksData);
    flock.spawnForMap({ minX: 0, maxX: 800, minY: 0, maxY: 600 }, 4);
    expect(flock.creatures.length).toBeGreaterThan(0);
    expect(flock.scareFlocks()).toBe(flock.creatures.length);

    const fow = new FowManager();
    const revealed = fow.revealAround('1100', 10, 10, 3);
    expect(revealed).toBeGreaterThan(0);
    expect(fow.isTileRevealed('1100', 10, 10)).toBe(true);
    fow.revealRegion('1000');
    expect(fow.isRegionTileRevealed('1000')).toBe(true);
    const fowSnap = fow.exportState();
    const fow2 = new FowManager();
    fow2.importState(fowSnap);
    expect(fow2.isTileRevealed('1100', 10, 10)).toBe(true);

    const sit = new SitManager();
    sit.startSit();
    expect(sit.tick(1, 100, 200).staminaRestored).toBeGreaterThan(0);
    const med = new MeditationManager();
    med.startMeditation();
    expect(med.tick(1, 200, 100, 100, 3).mpRestored).toBeGreaterThan(0);

    expect(newsData.length).toBe(60);

    const diff = new CustomDiffManager(customDiffData);
    expect(diff.getAllActiveModifiers().length).toBeGreaterThan(0);
    const unlockedMod = diff.getAllActiveModifiers().find((m) => !m.locked)!;
    expect(diff.toggleModifier(unlockedMod.id)).toBe(true);
    expect(diff.getDifficultyMultiplier()).toBeGreaterThanOrEqual(1);

    const mods = new ModManager();
    const reg = mods.registerModJson(JSON.stringify({ id: 'mod_test', name: 'Test Mod' }));
    expect(reg.ok).toBe(true);
    expect(mods.getEnabledModIds()).toContain('mod_test');
    expect(mods.toggleMod('mod_test')).toBe(false);

    const tut = new TutorialManager(tutorialData);
    expect(tut.getEntries().length).toBe(55);
    tut.markRead(tutorialData[0].id);
    expect(tut.exportReadIds()).toContain(tutorialData[0].id);

    const vault = new CloudSaveManager();
    const snap = vault.createSnapshot({
      label: 'Local Backup',
      heroName: 'Lệnh Hồ',
      level: 12,
      mapName: 'Lâm An Thành',
      payload: { silver: 999 },
    });
    const exported = vault.exportSnapshotJson(snap.id)!;
    const vault2 = new CloudSaveManager();
    expect(vault2.importSnapshotJson(exported).ok).toBe(true);

    const pad = new GamepadController();
    pad.setVirtualStick(1, 0);
    pad.setVirtualButton('interact', true);
    const padSnap = pad.poll();
    expect(padSnap.moveX).toBe(1);
    expect(padSnap.justPressed.interact).toBe(true);
  });
});

describe('R5 Scale-Up, Pets, Fief Garrison/Shared, Stealth/Poison & Bounty', () => {
  let fullItems: RawFullItem[];
  let fullNpcs: NpcFullRecord[];
  let calendarData: CalendarData;
  let petsData: PetDef[];
  let fiefExt: FiefExtendedConfig;
  let buffsData: { byName: Record<string, BuffDataEntry> };
  let bountiesData: BountyTaskRecord[];

  beforeAll(() => {
    fullItems = readJson(path.join(DATA_DIR, 'items_full.json'));
    fullNpcs = readJson(path.join(DATA_DIR, 'npcs_full.json'));
    calendarData = readJson(path.join(DATA_DIR, 'npc_calendar.json'));
    petsData = readJson(path.join(DATA_DIR, 'pets_full.json'));
    fiefExt = readJson(path.join(SYS_DIR, 'fief_extended.json'));
    buffsData = readJson(path.join(DATA_DIR, 'combat', 'buffs.json'));
    bountiesData = readJson(path.join(DATA_DIR, 'bounties_full.json'));
  });

  beforeEach(() => {
    ensureStoragePolyfill();
    localStorage.clear();
  });

  it('PlayerState loads all 2,228 items & NpcCalendar indexes all 8,342 NPCs', () => {
    const ps = new PlayerState();
    ps.init([], []);
    ps.registerFullItems(fullItems);
    expect(ps.getAllItems().length).toBe(2228);

    const cal = new NpcCalendar(calendarData, []);
    cal.registerFullNpcs(fullNpcs, (k) => ps.getItem(k));
    expect(cal.getAllNpcRecords().length).toBe(8342);
    const firstWithItems = fullNpcs.find((n) => (n.items?.length ?? 0) > 0 || (n.stealPool?.length ?? 0) > 0)!;
    const profile = cal.getNpcProfile(firstWithItems.uid);
    expect(profile).toBeDefined();
    expect(profile!.npcInventory.length).toBeGreaterThan(0);
  });

  it('HeroProfileSystem supports Pet feed, equip, heal, and mount speed bonus', () => {
    const hp = new HeroProfileSystem();
    hp.setPetCatalog(petsData);
    const pet = petsData[0];
    expect(hp.adoptPet(pet.id)).toBe(true);
    expect(hp.getMountSpeedBonus()).toBeGreaterThan(0);

    hp.damagePet(pet.id, 40);
    expect(hp.getPetState(pet.id).hp).toBeLessThan(hp.getPetState(pet.id).maxHp);

    const feedRes = hp.feedPet(pet.id, {
      id: 'food_1',
      name: pet.favFoods[0] || 'Thịt Tươi',
      rarityTier: 2,
    });
    expect(feedRes.ok).toBe(true);
    expect(feedRes.expGain).toBeGreaterThan(0);

    expect(hp.equipPetGear(pet.id, 'pet_collar_1').ok).toBe(true);
    expect(hp.getCombatBonus().atk).toBeGreaterThan(hp.attrs.strength * 2);

    const healRes = hp.healPet(pet.id, 'silver');
    expect(healRes.ok).toBe(true);
    expect(hp.getPetState(pet.id).hp).toBe(hp.getPetState(pet.id).maxHp);
  });

  it('FiefSharedData enforces 8-equip/5-kungfu cross-run persistence & garrison helpers', () => {
    const vault = new FiefSharedData();
    for (let i = 0; i < 8; i++) {
      const dep = vault.depositEquip({ itemId: `eq_${i}`, name: `Kiếm #${i}`, rarityTier: 2 }, true);
      expect(dep.ok).toBe(true);
    }
    expect(vault.depositEquip({ itemId: 'eq_8', name: 'Overflow', rarityTier: 2 }, true).ok).toBe(false);

    for (let i = 0; i < 5; i++) {
      const depKf = vault.depositKungfu(
        { kungfuId: `kf_${i}`, name: `Bí Tịch #${i}`, category: 'external', rarity: 2, level: 5 },
        true,
      );
      expect(depKf.ok).toBe(true);
    }
    expect(
      vault.depositKungfu({ kungfuId: 'kf_5', name: 'Overflow', category: 'external', rarity: 2, level: 5 }, true).ok,
    ).toBe(false);

    // Cross-run reload from localStorage
    const vaultNewRun = new FiefSharedData();
    expect(vaultNewRun.equips.length).toBe(8);
    expect(vaultNewRun.kungfus.length).toBe(5);

    const helper = fiefExt.npcHelpers.find((h) => h.npcs.length > 0)!;
    const bld = fiefExt.buildings.find((b) => b.npcHelperIds.includes(helper.uid)) ?? fiefExt.buildings[0];
    for (const npcName of helper.npcs) {
      vaultNewRun.assignMemberToBuilding(bld.id, npcName);
    }
    const evalRes = vaultNewRun.evaluateGarrisonBonuses({ [bld.id]: 3 }, fiefExt);
    expect(evalRes.totalScore).toBeGreaterThan(0);
    expect(evalRes.activeHelpers.some((h) => h.uid === helper.uid)).toBe(true);
  });

  it('Stealth ViewOfSight occlusion, HeadPerceptionView 0..100%, StealModal odds, and PoisonSelectModal BuffData', () => {
    const mapData: MapData = {
      id: 'stealth_test',
      name: 'Stealth Test',
      layers: [['Ground', 0], ['Wall', 1]],
      refs: [['g', 'Ground_0'], ['w', 'Wall_0']],
      rows: [
        [0, 0, 0, -16],
        [0, 0, 32, -32],
        [0, 0, 64, -48],
        [0, 0, 96, -64],
        [0, 0, 128, -80],
        [1, 1, 64, -48], // Wall at grid (2, 0) -> world (64, -48) occluding (0,0) -> (4,0)
      ],
      blockers: [],
      gateways: [],
      doors: [],
      boxes: [],
      gatherings: [],
      misc: [],
      spawns: [{ x: 0, y: 0 }],
    };
    const grid = new CollisionGrid(mapData);
    const sight = new NpcSightManager();
    expect(sight.hasLineOfSight(grid, 0, 0, 4, 0)).toBe(false); // wall at (2,0)

    const cfg: ViewOfSightConfig = {
      rangeTiles: 6,
      halfAngleCos: 0.65,
      fillRatePerSec: 50,
      decayRatePerSec: 30,
    };
    let p = 0;
    p = sight.stepPerception(p, true, 1.5, cfg, { stealth: false, distTiles: 2 });
    expect(p).toBeGreaterThan(50);
    p = sight.stepPerception(p, true, 2.0, cfg, { stealth: false, distTiles: 2 });
    expect(p).toBe(100);
    p = sight.stepPerception(p, false, 1.0, cfg);
    expect(p).toBe(70);

    const dummySprite = new Sprite();
    dummySprite.scale.x = 1;
    expect(typeof sight.isTargetInSightCone({ a: 0, b: 0, x: 0, y: 0, sprite: dummySprite, sightConfig: cfg }, 4, 0, 128, 64, grid)).toBe('boolean');

    const highOdds = computeStealSuccessRate({ stealSkillLevel: 5, itemRarityTier: 0, isBehind: true, isStealth: true, perception: 0 });
    const lowOdds = computeStealSuccessRate({ stealSkillLevel: 0, itemRarityTier: 4, isBehind: false, isStealth: false, perception: 100 });
    expect(highOdds).toBeGreaterThan(lowOdds);

    const poisonItem = fullItems.find((i) => i.isPoison && (i.consumeEffect?.length ?? 0) > 0);
    if (poisonItem) {
      const ps = new PlayerState();
      ps.init([], []);
      ps.registerFullItems([poisonItem]);
      const def = ps.getItem(String(poisonItem.id))!;
      const resolvedBuff = resolvePoisonBuff(def, buffsData.byName);
      expect(resolvedBuff).not.toBeNull();
    }
  });

  it('BountyHunterManager executes authentic accept -> hunt/deliver -> turn-in without -8 stamina shortcut', () => {
    const mgr = new BountyHunterManager(bountiesData);
    expect(mgr.getCatalog().length).toBe(172);

    const killTask = mgr.getCatalog().find((t) => t.taskType === 'kill' || t.taskType === 'capture' || t.taskType === 'battle')!;
    const deliverTask = mgr.getCatalog().find((t) => t.taskType === 'deliver' && t.targetItems.length > 0)
      ?? mgr.getCatalog().find((t) => t.taskType === 'deliver')!;

    expect(mgr.acceptTask(killTask.id, killTask.cityMapId, 1).ok).toBe(true);
    expect(mgr.acceptTask(deliverTask.id, deliverTask.cityMapId, 1).ok).toBe(true);

    const ps = new PlayerState();
    ps.init([], []);
    ps.registerFullItems(fullItems);
    const hp = new HeroProfileSystem();
    const staminaBefore = hp.stamina;

    // Cannot turn in before completing objective
    expect(mgr.turnInTask(killTask.id, killTask.cityMapId, ps, hp).ok).toBe(false);

    // Defeat actual target in combat (targetCount times)
    for (let i = 0; i < Math.max(1, killTask.targetCount); i++) {
      mgr.onEnemyDefeated(killTask.targetNpcId || 'boss', killTask.targetMapId || '1400', killTask.targetNpcName);
    }
    const silverBefore = ps.silver;
    const turnInKill = mgr.turnInTask(killTask.id, killTask.cityMapId, ps, hp);
    expect(turnInKill.ok).toBe(true);
    expect(ps.silver).toBe(silverBefore + killTask.rewardSilver);
    expect(hp.stamina).toBe(staminaBefore); // NO -8 stamina shortcut

    // Deliver bounty: grant required items & turn in
    if (deliverTask.targetItems.length > 0) {
      for (const req of deliverTask.targetItems) {
        ps.addItem(req.itemId, req.qty);
      }
      const turnInDeliv = mgr.turnInTask(deliverTask.id, deliverTask.cityMapId, ps, hp);
      expect(turnInDeliv.ok).toBe(true);
    }

    // Verify MAX_BOARD_TASK_NUM = 3 cap
    const extraTasks = mgr.getCatalog().filter((t) => t.id !== killTask.id && t.id !== deliverTask.id).slice(0, 4);
    mgr.reset();
    expect(mgr.acceptTask(extraTasks[0].id).ok).toBe(true);
    expect(mgr.acceptTask(extraTasks[1].id).ok).toBe(true);
    expect(mgr.acceptTask(extraTasks[2].id).ok).toBe(true);
    expect(MAX_BOARD_TASK_NUM).toBe(3);
    expect(mgr.acceptTask(extraTasks[3].id).ok).toBe(false);
  });
});

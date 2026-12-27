import { describe, it, expect, beforeAll, beforeEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

import { AuctionManager, type AuctionVenueConfig } from '../src/systems/auctionSystem';
import { BountyHunterManager, type BountyTaskRecord } from '../src/systems/bountySystem';
import { UISicBo, UIPaiGow, createPaiGowDeck, type SicBoDataset } from '../src/systems/gamblingSystem';
import { MiningManager, type MiningDataset } from '../src/systems/miningSystem';
import { PagodaManager, type PagodaConfigData } from '../src/systems/pagodaSystem';
import { SolveRiddlesManager, type RiddleEntry } from '../src/systems/riddleSystem';
import { CompetitionManager, type CompetitionConfigEntry } from '../src/systems/tradingSystem';
import { FiefSharedData, type FiefExtendedConfig } from '../src/core/fiefSharedData';
import { HeroProfileSystem, type PetDef } from '../src/core/heroAttributes';
import { LIFE_ICONS, LIFE_SKILLS, LifeSkillSystem } from '../src/core/lifeSkills';
import { PlayerState, type RawFullItem } from '../src/core/playerState';
import { AudioManager, type BgmMapConfig } from '../src/core/audio';
import { getClipMeta, setAnimationClips, type AnimationClipsMap } from '../src/world/animator';
import { WeatherManager, FlockManager, type FlockGroupConfig } from '../src/world/atmosphereSystem';

const WEB_GAME_DIR = path.resolve(__dirname, '..');
const SRC_DIR = path.join(WEB_GAME_DIR, 'src');
const PUBLIC_DIR = path.join(WEB_GAME_DIR, 'public');
const DATA_DIR = path.join(PUBLIC_DIR, 'data');
const SYS_DIR = path.join(DATA_DIR, 'systems');

function readJson<T>(filePath: string): T {
  return JSON.parse(fs.readFileSync(filePath, 'utf8')) as T;
}

function ensureBrowserGlobals(): void {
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
  if (typeof (globalThis as unknown as { window?: unknown }).window === 'undefined') {
    (globalThis as unknown as { window: unknown }).window = {
      addEventListener: () => {},
      removeEventListener: () => {},
    };
  }
}

describe('BUG-M5-01: Title Screen Modal Stacking & Responsive CSS Layering', () => {
  it('ensures .modal-backdrop stacks cleanly above .orig-mainmenu and .r-title-screen without breaking .orig-dlc-modal or cinematics', () => {
    const stylesCss = fs.readFileSync(path.join(SRC_DIR, 'styles.css'), 'utf8');
    const menusCss = fs.readFileSync(path.join(SRC_DIR, 'menus.css'), 'utf8');
    const reactCss = fs.readFileSync(path.join(SRC_DIR, 'react', 'react.css'), 'utf8');

    const getZ = (css: string, selectorRegex: RegExp): number => {
      const m = css.match(selectorRegex);
      expect(m, `Missing CSS rule matching ${selectorRegex}`).not.toBeNull();
      return Number(m![1]);
    };

    const modalBackdropZ = getZ(stylesCss, /\.modal-backdrop\s*\{[^}]*z-index:\s*(\d+)/);
    const titleScreenZ = getZ(reactCss, /\.r-title-screen,\s*\.r-create-screen,\s*\.r-intro-screen\s*\{[^}]*z-index:\s*(\d+)/);
    const origMainMenuZ = getZ(menusCss, /\.orig-mainmenu\s*\{[^}]*z-index:\s*(\d+)/);
    const origDlcModalZ = getZ(menusCss, /\.orig-dlc-modal\s*\{[^}]*z-index:\s*(\d+)/);
    const gameTabsZ = getZ(menusCss, /#game-tabs\s*\{[^}]*z-index:\s*(\d+)/);
    const vnStoryZ = getZ(menusCss, /\.vn-story-stage\s*\{[^}]*z-index:\s*(\d+)/);
    const storyEventZ = getZ(menusCss, /\.story-event-backdrop\s*\{[^}]*z-index:\s*(\d+)/);
    const videoCutsceneZ = getZ(menusCss, /\.vid-cutscene-backdrop\.fullscreen\s*\{[^}]*z-index:\s*(\d+)/);

    expect(modalBackdropZ).toBeGreaterThan(titleScreenZ);
    expect(modalBackdropZ).toBeGreaterThan(origMainMenuZ);
    expect(origDlcModalZ).toBeGreaterThan(modalBackdropZ);
    expect(gameTabsZ).toBeGreaterThan(modalBackdropZ);
    expect(vnStoryZ).toBeGreaterThan(origDlcModalZ);
    expect(storyEventZ).toBeGreaterThan(vnStoryZ);
    expect(videoCutsceneZ).toBeGreaterThan(storyEventZ);

    // Responsive 150% DPI / low-height HUD & modal rules exist
    expect(reactCss).toMatch(/@media\s*\(max-height:\s*640px\)/);
    expect(menusCss).toMatch(/\.modal-backdrop\s+\[style\*="grid-template-columns"\]/);

    // BUG-M5-07: Visual-novel nameplate spacing & responsive portrait sizing
    expect(menusCss).toMatch(/\.vn-nameplate\.left\s*\{\s*left:\s*224px;/);
    expect(menusCss).toMatch(/\.vn-nameplate\.right\s*\{\s*right:\s*224px;/);

    // BUG-M5-08: KungfuModal .orig-kf-bonus-pills flex-wrap rule & min-width: 0 on tri-layout columns
    expect(menusCss).toMatch(/\.orig-kf-bonus-pills\s*\{[^}]*flex-wrap:\s*wrap/);
    expect(menusCss).toMatch(/\.orig-tri-layout\s*>\s*\*\s*\{\s*min-width:\s*0;/);
  });
});

describe('VT-13: Living Skills & Minigames Regression Suite', () => {
  let auctionsData: AuctionVenueConfig[];
  let competitionsData: CompetitionConfigEntry[];
  let miningData: MiningDataset;
  let pagodaData: PagodaConfigData;
  let riddlesData: RiddleEntry[];
  let sicboData: SicBoDataset;
  let flocksData: FlockGroupConfig[];
  let bountiesData: BountyTaskRecord[];
  let fullItems: RawFullItem[];

  beforeAll(() => {
    auctionsData = readJson(path.join(SYS_DIR, 'auctions.json'));
    competitionsData = readJson(path.join(SYS_DIR, 'competitions.json'));
    miningData = readJson(path.join(SYS_DIR, 'mining.json'));
    pagodaData = readJson(path.join(SYS_DIR, 'pagoda.json'));
    riddlesData = readJson(path.join(SYS_DIR, 'riddles.json'));
    sicboData = readJson(path.join(SYS_DIR, 'sicbo.json'));
    flocksData = readJson(path.join(SYS_DIR, 'flocks.json'));
    bountiesData = readJson(path.join(DATA_DIR, 'bounties_full.json'));
    fullItems = readJson(path.join(DATA_DIR, 'items_full.json'));
  });

  beforeEach(() => {
    ensureBrowserGlobals();
    localStorage.clear();
  });

  it('LifeSkillSystem: covers all 25 canonical skills, icons, thresholds, and reset', () => {
    expect(LIFE_SKILLS).toHaveLength(25);
    const ls = new LifeSkillSystem();
    for (const sk of LIFE_SKILLS) {
      expect(LIFE_ICONS[sk.id]).toBeTruthy();
      expect(ls.getLevel(sk.id)).toBe(0);
      expect(ls.recordActivity(sk.id, 120).level).toBe(1);
      expect(ls.recordActivity(sk.id, 230).level).toBe(2);
      expect(ls.recordActivity(sk.id, 350).level).toBe(3);
      expect(ls.recordActivity(sk.id, 500).level).toBe(4);
      expect(ls.recordActivity(sk.id, 800).level).toBe(5);
      expect(ls.getCount(sk.id)).toBe(5);
    }
    ls.reset();
    expect(ls.getLevel('ls_mining')).toBe(0);
    expect(ls.getCount('ls_mining')).toBe(0);
  });

  it('PagodaManager (BUG-M5-03): climbs all 50 floors without soft-locking after all 23 unique buffs are drafted', () => {
    const mgr = new PagodaManager(pagodaData, () => 0.15);
    const run = mgr.startRun(2);
    expect(run.active).toBe(true);
    expect(run.currentFloor).toBe(1);

    for (let floor = 1; floor <= 50; floor++) {
      expect(mgr.run.currentFloor).toBe(floor);
      expect(mgr.run.currentBattleId).toBeTruthy();
      const vic = mgr.completeFloorVictory();
      expect(vic.coinsEarned).toBeGreaterThan(0);
      if (floor < 50) {
        expect(vic.reachedStageCap).toBe(false);
        expect(vic.draftOptions.length).toBeGreaterThan(0);
        const pick = mgr.selectDraftBuff(vic.draftOptions[0].buffId);
        expect(pick.nextFloor).toBe(floor + 1);
      } else {
        expect(vic.reachedStageCap).toBe(true);
        expect(mgr.run.active).toBe(false);
      }
    }
    expect(mgr.bestStage).toBe(50);

    // Repeated completeFloorVictory() on inactive/completed Floor-50 run awards 0 coins
    const coinsAt50 = mgr.coins;
    const scoreAt50 = mgr.run.score;
    const repeatVic = mgr.completeFloorVictory();
    expect(repeatVic.coinsEarned).toBe(0);
    expect(repeatVic.scoreEarned).toBe(0);
    expect(repeatVic.draftOptions).toEqual([]);
    expect(repeatVic.reachedStageCap).toBe(true);
    expect(mgr.coins).toBe(coinsAt50);
    expect(mgr.run.score).toBe(scoreAt50);

    // Abandoned run also awards 0 coins on completeFloorVictory()
    const mgrAbandoned = new PagodaManager(pagodaData, () => 0.15);
    mgrAbandoned.startRun(1);
    mgrAbandoned.abandonRun();
    const abandonedVic = mgrAbandoned.completeFloorVictory();
    expect(abandonedVic.coinsEarned).toBe(0);
    expect(abandonedVic.scoreEarned).toBe(0);
    expect(abandonedVic.draftOptions).toEqual([]);
    expect(mgrAbandoned.coins).toBe(0);

    // State export/import persistence
    const snap = mgr.exportState();
    const mgr2 = new PagodaManager(pagodaData);
    mgr2.importState(snap);
    expect(mgr2.coins).toBe(mgr.coins);
    expect(mgr2.bestStage).toBe(50);
  });

  it('BountyHunterManager (BUG-M5-05): normalizes all 172 bounties including 49 rawTaskType=4 story bounties and completes cleanly', () => {
    const mgr = new BountyHunterManager(bountiesData);
    expect(mgr.getCatalog()).toHaveLength(172);

    const ps = new PlayerState();
    ps.init([], []);
    ps.registerFullItems(fullItems);
    const hp = new HeroProfileSystem();

    // rawTaskType=2 (ITEM_GROUP) must normalize to 'deliver' with targetItems
    const itemGroupTask = mgr.getCatalog().find((b) => b.rawTaskType === 2)!;
    expect(itemGroupTask).toBeDefined();
    expect(itemGroupTask.taskType).toBe('deliver');
    expect(itemGroupTask.targetItems.length).toBeGreaterThan(0);

    // rawTaskType=4 (49 story/encounter bounties) must NOT be stuck as 'deliver'
    const storyBounties = mgr.getCatalog().filter((b) => b.rawTaskType === 4);
    expect(storyBounties).toHaveLength(49);
    for (const sb of storyBounties) {
      expect(sb.taskType).toBe('battle');
    }

    // Complete a rawTaskType=4 bounty via story completion
    const sb = storyBounties[0];
    expect(mgr.acceptTask(sb.id, sb.cityMapId, 1).ok).toBe(true);
    expect(mgr.turnInTask(sb.id, sb.cityMapId, ps, hp).ok).toBe(false);
    const updated = mgr.onStoryCompleted(sb.encounterId);
    expect(updated.some((u) => u.taskId === sb.id && u.status === 'ready_turnin')).toBe(true);
    const silverBefore = ps.silver;
    const turnInStory = mgr.turnInTask(sb.id, sb.cityMapId, ps, hp);
    expect(turnInStory.ok).toBe(true);
    expect(ps.silver).toBe(silverBefore + sb.rewardSilver);

    // Also completable via onEnemyDefeated with encounterId
    const sb2 = storyBounties[1];
    expect(mgr.acceptTask(sb2.id, sb2.cityMapId, 1).ok).toBe(true);
    mgr.onEnemyDefeated(sb2.encounterId, sb2.targetMapId ?? '1400');
    expect(mgr.turnInTask(sb2.id, sb2.cityMapId, ps, hp).ok).toBe(true);
  });

  it('AuctionManager (BUG-M5-06): handles empty participant pool, resets session cleanly, and MiningModal exposes all 96 nodes', () => {
    const emptyPoolVenue: AuctionVenueConfig = {
      ...auctionsData[0],
      id: 'empty_pool_test',
      participants: [],
      hiddenParticipant: '',
      ticketPrice: 0,
    };
    const mgr = new AuctionManager([emptyPoolVenue], () => 0.1);
    let silver = 10000;
    const bag = new Map<string, number>();
    const cb = {
      getSilver: () => silver,
      deductSilver: (amt: number) => {
        if (silver < amt) return false;
        silver -= amt;
        return true;
      },
      grantItem: (id: string, qty = 1) => {
        bag.set(id, (bag.get(id) ?? 0) + qty);
      },
    };
    expect(mgr.enterVenue(emptyPoolVenue.id, () => undefined, cb).ok).toBe(true);
    // With empty participant pool, advanceRound must tick gavel rather than inventing AI bids
    const r1 = mgr.advanceRound(cb);
    expect(r1.action).toBe('gavel_tick');
    mgr.resetSession();
    expect(mgr.getSession()).toBeNull();

    // Mining nodes beyond index 48 work and MiningModal no longer truncates to 48
    const miningMgr = new MiningManager(miningData, () => 0.1);
    expect(miningMgr.getNodes()).toHaveLength(96);
    const node90 = miningMgr.startInteractiveNode(miningData.nodes[90].id);
    expect(node90).not.toBeNull();
    expect(miningMgr.strike(0.5, { skillLevel: 3, staminaAvailable: 50 }).quality).toBe('perfect');

    const miningModalSrc = fs.readFileSync(path.join(SRC_DIR, 'react', 'MiningModal.tsx'), 'utf8');
    expect(miningModalSrc).not.toContain('.slice(0, 48)');
  });

  it('SolveRiddlesManager & UISicBo/UIPaiGow & CompetitionModal: excludes test_bank on fallback and preserves tournament state', () => {
    const riddleMgr = new SolveRiddlesManager(riddlesData, () => 0.25);
    const first = riddleMgr.startSession({ group: 'default', count: 5 });
    expect(first).not.toBeNull();
    expect(first!.group).not.toBe('test_bank');

    // Pai Gow deck is strictly 32 unique tiles and SicBo single-number payout matches count
    expect(createPaiGowDeck()).toHaveLength(32);
    const sicbo = new UISicBo(sicboData.tables, () => 0.5);
    const singleRes = sicbo.playRound([{ kind: 'single', value: 6, stake: 100 }], {
      forcedDice: [6, 6, 2],
    });
    expect(singleRes.totalPayout).toBe(300);

    // CompetitionManager progresses across rounds and CompetitionModal persists session across remounts
    const compMgr = new CompetitionManager(competitionsData);
    const comp = competitionsData.find((c) => c.maxRound >= 2) ?? competitionsData[0];
    const sess = compMgr.startTournament(comp.id)!;
    expect(sess.currentRound).toBe(1);
    const r1 = compMgr.resolveRoundResult(true);
    expect(r1.finished).toBe(false);
    expect(compMgr.session?.currentRound).toBe(2);

    const compModalSrc = fs.readFileSync(path.join(SRC_DIR, 'react', 'CompetitionModal.tsx'), 'utf8');
    expect(compModalSrc).toContain('sharedCompetitionManager');
    expect(compModalSrc).toContain('mgr.session.config.id !== initialCompetitionId');

    // GameShell defaults suspended SicBo outcome to 'banker' until a win occurs
    const shellSrc = fs.readFileSync(path.join(SRC_DIR, 'react', 'GameShell.tsx'), 'utf8');
    expect(shellSrc).toContain("useRef<'player' | 'banker'>('banker')");
  });

  it('FlockManager spawns and scares creatures from flocks.json', () => {
    const flock = new FlockManager(flocksData);
    flock.spawnForMap({ minX: 0, maxX: 600, minY: 0, maxY: 400 }, 5);
    expect(flock.creatures.length).toBeGreaterThan(0);
    const scared = flock.scareFlocks();
    expect(scared).toBe(flock.creatures.length);
  });
});

describe('VT-14: Homestead (Fief) & Pets Regression Suite', () => {
  let fiefExt: FiefExtendedConfig;
  let petsData: PetDef[];

  beforeAll(() => {
    fiefExt = readJson(path.join(SYS_DIR, 'fief_extended.json'));
    petsData = readJson(path.join(DATA_DIR, 'pets_full.json'));
  });

  beforeEach(() => {
    ensureBrowserGlobals();
    localStorage.clear();
  });

  it('FiefSharedData: normalizes garrison NPC names for synergy matching and FiefModal delegates vault callbacks (BUG-M5-04)', () => {
    const vault = new FiefSharedData();
    const helper = fiefExt.npcHelpers.find((h) => h.id === 'Diệp gia binh sĩ')!;
    expect(helper).toBeDefined();
    const bld = fiefExt.buildings.find((b) => b.npcHelperIds.includes(helper.uid))!;
    // Assign using lowercase/whitespace to verify normalized lookup
    vault.assignMemberToBuilding(bld.id, 'npc_diep_van');
    vault.assignMemberToBuilding(bld.id, 'npc_diep_ngan_binh');
    const res = vault.evaluateGarrisonBonuses({ [bld.id]: 2 }, fiefExt, (id) =>
      id === 'npc_diep_van' ? { name: '  diệp vân ' } : { name: 'DIỆP NGÂN BÌNH' },
    );
    expect(res.activeHelpers.some((h) => h.uid === helper.uid)).toBe(true);

    // Caretaker yield collects once per day
    const c1 = vault.collectCaretakerYield('500', 1);
    expect(c1.ok).toBe(true);
    expect(c1.silver).toBeGreaterThan(0);
    expect(vault.collectCaretakerYield('500', 1).ok).toBe(false);
    expect(vault.collectCaretakerYield('500', 2).ok).toBe(true);

    // BUG-M5-04: FiefModal must NOT call shared.depositEquip/withdrawEquip when onDepositEquip/onWithdrawEquip is provided
    const fiefModalSrc = fs.readFileSync(path.join(SRC_DIR, 'react', 'FiefModal.tsx'), 'utf8');
    const depositEquipBlock = fiefModalSrc.slice(
      fiefModalSrc.indexOf('const handleDepositEquip'),
      fiefModalSrc.indexOf('const handleWithdrawEquip'),
    );
    expect(depositEquipBlock).toContain('if (onDepositEquip)');
    expect(depositEquipBlock).toContain('} else {');

    const withdrawEquipBlock = fiefModalSrc.slice(
      fiefModalSrc.indexOf('const handleWithdrawEquip'),
      fiefModalSrc.indexOf('const handleDepositKungfu'),
    );
    expect(withdrawEquipBlock).toContain('if (onWithdrawEquip)');
    expect(withdrawEquipBlock).toContain('} else {');
  });

  it('HeroProfileSystem: supports all 19 pets, feeding favorites, loyalty, mount speed, gear, and healing', () => {
    expect(petsData).toHaveLength(19);
    const hp = new HeroProfileSystem();
    hp.setPetCatalog(petsData);

    for (const pet of petsData) {
      expect(hp.adoptPet(pet.id)).toBe(true);
    }
    expect(hp.ownedPets.size).toBe(19);

    const rooster = petsData[0];
    hp.setActivePet(rooster.id);
    hp.setMountedPet(rooster.id);
    expect(hp.getMountSpeedBonus()).toBeGreaterThanOrEqual(rooster.speedBonus);

    const favRes = hp.feedPet(rooster.id, {
      id: 'fav_bean',
      name: rooster.favFoods[0],
      rarityTier: 1,
    });
    expect(favRes.isFavorite).toBe(true);
    expect(favRes.loyaltyGain).toBeGreaterThan(10);

    hp.damagePet(rooster.id, 50);
    const healMed = hp.healPet(rooster.id, 'medicine', { id: 'med_1', name: 'Kim Sang Dược', rarityTier: 1 });
    expect(healMed.ok).toBe(true);
  });
});

describe('VT-17: Animations, VFX, Audio & Video Manifest Integrity', () => {
  it('animation_clips.json (5,493) and animator_overrides.json (339) have 0 missing sprite files', () => {
    const clips = readJson<AnimationClipsMap>(path.join(DATA_DIR, 'animation_clips.json'));
    const overrides = readJson<Record<string, unknown>>(path.join(DATA_DIR, 'animator_overrides.json'));
    expect(Object.keys(clips)).toHaveLength(5493);
    expect(Object.keys(overrides)).toHaveLength(339);

    setAnimationClips(clips);
    const spritesDir = path.join(PUBLIC_DIR, 'assets', 'sprites');
    const existingSprites = new Set(fs.readdirSync(spritesDir));
    let missingCount = 0;
    for (const meta of Object.values(clips)) {
      for (const fn of meta.f) {
        if (!existingSprites.has(fn)) missingCount++;
      }
    }
    expect(missingCount).toBe(0);

    const meta = getClipMeta('100', 'Z', 'stand1');
    expect(meta).not.toBeNull();
    expect(meta!.f.length).toBeGreaterThan(0);
  });

  it('vfx_manifest.json, bgm_map.json, audio SFX, and video_manifest.json have 0 missing asset paths', () => {
    const vfx = readJson<{
      roles: Record<string, string>;
      sequences: Record<string, { frames: string[] }>;
    }>(path.join(DATA_DIR, 'vfx_manifest.json'));
    expect(Object.keys(vfx.roles).length).toBe(15);
    for (const seqId of Object.values(vfx.roles)) {
      expect(vfx.sequences[seqId]).toBeDefined();
    }
    for (const seq of Object.values(vfx.sequences)) {
      for (const rel of seq.frames) {
        const diskPath = path.join(PUBLIC_DIR, rel.replace(/^\.\//, ''));
        expect(fs.existsSync(diskPath), `Missing VFX frame: ${rel}`).toBe(true);
      }
    }

    const bgm = readJson<BgmMapConfig>(path.join(DATA_DIR, 'bgm_map.json'));
    expect(bgm.tracks.length).toBe(14);
    for (const tr of bgm.tracks) {
      expect(fs.existsSync(path.join(PUBLIC_DIR, 'assets', 'audio', 'bgm', `${tr}.mp3`))).toBe(true);
    }
    for (const tr of Object.values(bgm.maps)) {
      expect(fs.existsSync(path.join(PUBLIC_DIR, 'assets', 'audio', 'bgm', `${tr}.mp3`))).toBe(true);
    }

    const audio = new AudioManager();
    audio.setBgmMap(bgm);
    audio.setBgmVolume(0.5);
    audio.setSfxVolume(0.75);
    expect(audio.toggleMute()).toBe(true);
    expect(audio.toggleMute()).toBe(false);

    const videoMan = readJson<{ videos: Array<{ id: string; url: string; bannerUrl?: string }> }>(
      path.join(DATA_DIR, 'video_manifest.json'),
    );
    expect(videoMan.videos).toHaveLength(12);
    for (const v of videoMan.videos) {
      expect(fs.existsSync(path.join(PUBLIC_DIR, v.url.replace(/^\.\//, '')))).toBe(true);
      if (v.bannerUrl) {
        expect(fs.existsSync(path.join(PUBLIC_DIR, v.bannerUrl.replace(/^\.\//, '')))).toBe(true);
      }
    }

    // WeatherManager biome mapping
    const wm = new WeatherManager();
    wm.applyBiomeForMap('20400');
    expect(wm.weather).toBe('snow');
    wm.applyBiomeForMap('20300');
    expect(wm.weather).toBe('rain');
    wm.applyBiomeForMap('1301');
    expect(wm.weather).toBe('none');
  });
});

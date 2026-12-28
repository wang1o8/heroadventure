import { planWorldSpawns } from './combat/worldSpawns';
import { GRID_COLS, GRID_ROWS } from './combat/combatEngine';
import { dailyEncounters, type DailyEncounters } from './core/dailyEncounters';
import { companionActions } from './story/companionActions';
import { factionActions } from './story/factionActions';
import { createStoryProperties } from './story/storyProperties';
import { createStoryScheduler } from './story/storyScheduler';
import { NpcCalendar,quarterOfDay } from './world/npcCalendar';
import type { MotionSave } from './world/npcManager';
import './styles.css';
import './roaming.css';
import './menus.css';
import './tutorial-ui.css';
import type { MapData, MapIndexEntry, NpcDef, OffsetMap, RoutesGraph } from './types';
import type { EncounterDef, SkillDef, CombatResult } from './combat/types';
import {
  getCombatCatalogsCache,
  KungfuSkillAdapter,
  loadAuxiliaryCombatCatalogs,
  loadCombatCatalogs,
  parseItemCombatAction,
  resolveAurasForKungfuLoadout,
  resolvePassiveKungfuBonuses,
} from './combat/combatCatalogAdapter';
import { AdminModeState, isAdminSecretName } from './core/adminMode';
import { AudioManager, type BgmMapConfig } from './core/audio';
import { CameraController } from './core/camera';
import { CollisionGrid } from './core/collision';
import { DlcSystem } from './core/dlcSystem';
import { FiefSharedData, type FiefExtendedConfig } from './core/fiefSharedData';
import type { GameCatalogs } from './core/gameCatalogs';
import { GamepadController, type GamepadAction } from './core/gamepadController';
import { worldToGrid, cellKey } from './core/isoMath';
import { findPath } from './core/pathfinding';
import { HeroProfileSystem } from './core/heroAttributes';
import { KungfuSystem } from './core/kungfuSystem';
import { LifeSkillSystem, type GatheringKind, type GatheringResult, type GatheringSession } from './core/lifeSkills';
import { PlayerState, type ItemDef, type QuestDef } from './core/playerState';
import { setPortraitIndex } from './core/portraitResolver';
import { RelationStore } from './core/relations';
import { migrateSaveSlot, parseAndValidateSaveJson, putSaveSlot, type FullSaveSlot, type FullSaveSlotV2 } from './core/saveDB';
import { ForgeSystem } from './core/shopSystem';
import { TimeSystem } from './core/timeSystem';
import { WorldDiscovery } from './core/worldDiscovery';
import { ScenarioVM } from './story/scenarioVM';
import {
  StoryEngine,
  type StoryEvaluationContext,
  type StoryExecutionCallbacks,
} from './story/storyEngine';
import { AuctionManager, loadAuctionConfigs } from './systems/auctionSystem';
import { BondType, SwornManager, UIBonds, loadBondsConfig } from './systems/bondSystem';
import { BountyHunterManager } from './systems/bountySystem';
import { DynamicKungfuManager } from './systems/craftAdvancedSystem';
import { FactionManager, loadFactionsDataset } from './systems/factionSystem';
import {
  PagodaManager,
  loadPagodaConfig,
  type PagodaBuffCard,
  type PagodaScaledEnemy,
} from './systems/pagodaSystem';
import { syncUnlockedAchievements, type AchievementSnapshot } from './systems/achievementTracker';
import { CloudSaveManager, ModManager, TutorialManager, loadTutorials } from './systems/platformSystems';
import type { Achievement, Handbook } from './react/ArchiveModal';
import { UNLOCKED_ACH_STORAGE_KEY } from './react/CharacterCreate';
import { persistUnlockedEnding } from './react/GameEndingModal';
import type { ModalOpenContext, ReactOverlay } from './react/GameShell';
import type { HeroStance, HudPromptTarget, HudTraitBadge } from './react/HudOverlay';
import type { PartyMemberSummary } from './react/PartySidebar';
import type { BuffDataEntry } from './react/PoisonSelectModal';
import type { StealTargetNpc } from './react/StealModal';
import { CharacterUI } from './ui/characterUI';
import { CombatUI } from './ui/combatUI';
import { DialogueUI } from './ui/dialogueUI';
import { RelationsUI } from './ui/relationsUI';
import { WorldMapUI } from './ui/worldMapUI';
import { loadCompetitions, storyTournament } from './systems/tradingSystem';
import { setAnimationClips, setCharactersManifest, type AnimationClipsMap, type CharactersManifest } from './world/animator';
import { FlockManager, MeditationManager, SitManager, WeatherManager, loadFlockConfigs } from './world/atmosphereSystem';
import { CombatMapOverlay, computeCombatAnchor } from './world/combatMapOverlay';
import { FowManager } from './world/fowManager';
import { HeroController } from './world/hero';
import { NpcManager, type SpawnedNpc } from './world/npcManager';
import { IsoWorldRenderer } from './world/renderer';
import { getSecretRule, isSecretMapLocked } from './world/secretRooms';
import { StoryDirector } from './world/storyDirector';
import { WorldInteractables, type WorldInteractable } from './world/worldInteractables';
import { mountReactShell } from './entry';
import type { IntroCue } from './react/IntroCutscene';

const $ = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;

const gameRoot = $('game-root');
const toastEl = $('toast');
const minimapCanvas = document.getElementById('minimap') as HTMLCanvasElement | null;
const minimapTitle = document.getElementById('minimap-title');
const debugLegend = document.getElementById('debug-legend');

const loadingOverlay = $('loading-overlay');
const loadingTitle = $('loading-title');
const loadingDetail = $('loading-detail');
const loadingBarFill = $('loading-bar-fill');

const hero = new HeroController();
const camera = new CameraController();
const renderer = new IsoWorldRenderer(hero);
const relations = new RelationStore();
import { manualLearning } from './core/manualLearning';
const player = new PlayerState();
const heroProfile = new HeroProfileSystem();
const lifeSkills = new LifeSkillSystem();
const kungfu = new KungfuSystem();
const forge = new ForgeSystem();
const timeSystem = new TimeSystem();
const scenario = new ScenarioVM();
const npcManager = new NpcManager();
const audio = new AudioManager();
const dlcSystem = new DlcSystem();
const worldDiscovery = new WorldDiscovery();
const adminMode = new AdminModeState();
const storyEngine = new StoryEngine();
const storyDirector = new StoryDirector(hero, npcManager, camera, () => renderer.entityLayer);
const worldInteractables = new WorldInteractables();
const weatherManager = new WeatherManager();
let flockManager = new FlockManager();
const fowManager = new FowManager();
const sitManager = new SitManager();
const meditationManager = new MeditationManager();
const gamepadController = new GamepadController();
const bountyManager = new BountyHunterManager();
const fiefSharedData = new FiefSharedData();
const factionManager = new FactionManager();
const uiBonds = new UIBonds();
const swornManager = new SwornManager();
const pagodaManager = new PagodaManager();
const auctionManager = new AuctionManager();
const dynamicKungfuManager = new DynamicKungfuManager();
const modManager = new ModManager();
const tutorialManager = new TutorialManager();
const cloudSaveManager = new CloudSaveManager();
let fiefExtended: FiefExtendedConfig | null = null;
const dynamicNewsLogs: Array<{ id: string; day: number; text: string }> = [];
const worldMutations: FullSaveSlotV2['worldMutations'] = {
  blockedDoors: [],
  openedGateways: [],
  hiddenMisc: [],
  destroyedBuildings: [],
  movedBuildings: {},
  renamedNpcs: {},
};
let pendingBattleOutcomeCb: ((
  outcome: 'win' | 'lose' | 'escape',
  result?: CombatResult,
  meta?: { condIndex?: number; hidden?: boolean },
) => void) | null = null;
let storyCompetitions: Awaited<ReturnType<typeof loadCompetitions>> = [];
let lastBattleVictoryResult: CombatResult | null = null;
let lastBattleEnemyNames: string[] = [];
let handbookAchievements: Achievement[] = [];
let activeCustomDiffScore = 0;
let lastMusicHour = -1;
let lastTickQuarter = -1;
let lastTickDay = -1;
let sitAccumSec = 0;
const playedCityVideos = new Set<string>();
let pendingInteractNode: WorldInteractable | null = null;
let activeMiningInteractable: WorldInteractable | null = null;
let hostileAggroCooldown = 0;
let activeBattleNpc: NpcDef | null = null;
let activeBattlePack: NpcDef[] = [];
const subduedToday = new Set<string>();
const defeatedEnemiesToday = new Set<string>();

function captureEncounters(): DailyEncounters {
  return dailyEncounters(timeSystem.day, { day: defeatedEnemyDay,
    subdued: [...subduedToday], defeated: [...defeatedEnemiesToday], cooldown: hostileAggroCooldown });
}

function restoreEncounters(day: number, data?: DailyEncounters) {
  const state = dailyEncounters(day, data);
  defeatedEnemyDay = day;
  subduedToday.clear();
  defeatedEnemiesToday.clear();
  for (const id of state.subdued) subduedToday.add(id);
  for (const id of state.defeated) defeatedEnemiesToday.add(id);
  hostileAggroCooldown = state.cooldown;
  activeBattleNpc = null;
  activeBattlePack = [];
  lastBattleResultCode = null;
  lastSchedule = '';
}
let defeatedEnemyDay = 1;
let killStanceActive = false;
let currentTalkingNpcUid: number | null = null;
let lastBattleResultCode: number | null = null;
const storyScheduler = createStoryScheduler({
  storyEngine, scenario, buildStoryEvalContext, buildHeadlessStoryCallbacks,
  get worldMapUI() { return worldMapUI; },
  mapIdNow: () => currentMap?.id ?? '',
  blocked: () => loadingMap || shellActive || storyDirector.isActive || combatUI.isOpen ||
    dialogueUI.isOpen || characterUI.isOpen || relationsUI.isOpen,
  startScene(graph, initialNodeId) {
    if (graph.id === 'Role1-1' && initialNodeId === 'n31') {
      meditationManager.stopMeditation();
      sitManager.stopSit();
    }
    storyEngine.markStarted(graph, timeSystem.day);
    storyDirector.begin();
    notifyReact();
    window.dispatchEvent(new CustomEvent('wuxia-play-story', { detail: { graph, initialNodeId } }));
  },
});
const { requestCourtCheck, runHeadlessGraphsForCandidates, runPendingHeadlessChecks,
  checkAndTriggerMapStories, handleExpiredStoryTimers } = storyScheduler;
let lastStoryTileKey = '';
let lastStoryNearestNpcId = '';
let heroGender = 1;
let heroCurrentHp = 220;
let heroCurrentMp = 100;
const heroActiveBuffs = new Set<string>();
let activeCustomDiffIds: string[] = [];
let savedTailoredItems: unknown[] = [];
const npcSexByUid = new Map<number, number>();
let lastHudPromptSignature = '';
const DISCOVERY_STORAGE_KEY = 'wuxia_discovery_v1';

function openReactPanel(panel: ReactOverlay, context: ModalOpenContext = {}): void {
  window.dispatchEvent(new CustomEvent('wuxia-open-panel', { detail: { panel, context } }));
}

function addDynamicNews(text: string): void {
  if (!text) return;
  dynamicNewsLogs.push({ id: `dyn_${Date.now()}_${dynamicNewsLogs.length}`, day: timeSystem.day, text });
  if (dynamicNewsLogs.length > 80) dynamicNewsLogs.shift();
}

function findNpcByUid(uid?: number): NpcDef | undefined {
  if (!uid) return undefined;
  return allNpcs.find((n) => n.uid === uid);
}

const { getFameLevel, getStoryPropertyValue, applyStoryPropertyDelta } = createStoryProperties({
  kungfu, syncDiscovery, heroProfile, lifeSkills, player, relations, findNpcByUid,
  getTotalHeroStats: () => getTotalHeroStats(),
  get calendar() { return calendar; },
  get hp() { return heroCurrentHp; },
  set hp(value) { heroCurrentHp = value; },
  get mp() { return heroCurrentMp; },
  set mp(value) { heroCurrentMp = value; },
});

function buildStoryEvalContext(): StoryEvaluationContext {
  const eff = getTotalHeroStats();
  const partyUids = new Set<number>();
  for (const pid of heroProfile.partyIds) {
    const npc = allNpcs.find((n) => n.id === pid);
    if (npc?.uid) partyUids.add(npc.uid);
  }
  const deadNpcUids = new Set<number>();
  for (const f of scenario.flags) {
    if (f.startsWith('npc_dead_')) {
      const uid = Number(f.slice('npc_dead_'.length));
      if (Number.isFinite(uid) && uid > 0) deadNpcUids.add(uid);
    }
  }
  const sightNpcUids = new Set<number>();
  const mapNpcUids = new Set<number>();
  const npcLocations = new Map<number, { mapId: string; a: number; b: number }>();
  for (const n of allNpcs) {
    if (n.uid) npcLocations.set(n.uid, { mapId: n.mapId, a: n.a, b: n.b });
  }
  for (const sp of npcManager.spawned) {
    if (sp.def.uid) {
      mapNpcUids.add(sp.def.uid);
      if (sp.inSight) sightNpcUids.add(sp.def.uid);
      npcLocations.set(sp.def.uid, { mapId: currentMap?.id ?? sp.def.mapId, a: sp.a, b: sp.b });
    }
  }
  const activePet = heroProfile.getActivePet();
  const ownedPetUids = new Set<number>();
  for (const pid of heroProfile.ownedPets) {
    const pet = catalogs.pets.find((p) => p.id === pid);
    if (pet?.uid) ownedPetUids.add(pet.uid);
  }

  return {
    scenario,
    flags: scenario.flags,
    completedStories: storyEngine.completedStories,
    closedStories: storyEngine.closedStories,
    timedOutStories: storyEngine.timedOutStories,
    currentMapId: currentMap?.id,
    currentWorldMapId: worldMapUI.isRegionOpen ? worldMapUI.regionId : currentMap ? worldMapUI.findRegionForMap(currentMap.id) : undefined,
    onWorldMap: worldMapUI.isRegionOpen,
    heroPos: { a: hero.a, b: hero.b },
    day: timeSystem.day,
    quarter: quarterOfDay(timeSystem.hour),
    gender: heroGender,
    level: player.level,
    fame: heroProfile.fame,
    fameLevel: getFameLevel(heroProfile.fame),
    silver: player.silver,
    hp: Math.min(eff.maxHp, heroCurrentHp),
    maxHp: eff.maxHp,
    mp: Math.min(eff.maxMp, heroCurrentMp),
    maxMp: eff.maxMp,
    stamina: heroProfile.stamina,
    maxStamina: heroProfile.maxStamina,
    mood: heroProfile.mood,
    maxMood: heroProfile.maxMood,
    partyUids,
    partyMaxSize: 5,
    spouseUids: new Set(uiBonds.getBondsByType(BondType.Marriage)
      .map(b => allNpcs.find(n => n.id === b.npcId)?.uid)
      .filter((uid): uid is number => uid !== undefined)),
    deadNpcUids,
    sightNpcUids,
    mapNpcUids,
    npcLocations,
    activePetUid: activePet?.uid ?? null,
    ownedPetUids,
    activeBuffs: heroActiveBuffs,
    activeTraits: new Set(heroProfile.activeTraitIds),
    joinedFaction: factionManager.joinedFactionId,
    eliminatedFactions: factionManager.eliminatedIds,
    lastBattleResult: storyEngine.lastBattleResult ?? lastBattleResultCode,
    talkingNpcUid: currentTalkingNpcUid,
    getNpcSex: (uid) => npcSexByUid.get(uid) ?? calendar?.getAllNpcRecords().find((r) => r.uid === uid)?.sex,
    isDlcMaskEnabled: (mask) => dlcSystem.isDlcMaskEnabled(mask),
    isWorldMapCityVisible: (mapId) => worldDiscovery.isLocationVisible(mapId, currentMap?.id),
    isBuildingBroken: (saveId) => worldMutations.destroyedBuildings.includes(`${currentMap?.id ?? ''}:${saveId}`),
    getNpcRelation: (npcUid) => {
      const n = findNpcByUid(npcUid);
      return n ? relations.getFavor(n.id, n.initialFavor) : 0;
    },
    getNpcAffection: (npcUid) => {
      const n = findNpcByUid(npcUid);
      return n ? Math.max(0, relations.getFavor(n.id, n.initialFavor)) : 0;
    },
    getNpcMet: (npcUid) => {
      const n = findNpcByUid(npcUid);
      return scenario.hasFlag(`met_${npcUid}`) || Boolean(n && relations.hasMet(n.id));
    },
    getNpcAtFief: (npcUid) => {
      const n = findNpcByUid(npcUid);
      const id = n?.id ?? `npc_${npcUid}`;
      return Object.values(fiefSharedData.garrison).some(
        (arr) => arr.includes(id) || arr.includes(String(npcUid)),
      );
    },
    getNpcBagItemCount: (npcUid, itemId) => {
      const prof = calendar.getNpcProfile(npcUid);
      return prof?.npcInventory.find((e) => e.itemId === itemId || e.rawName === itemId)?.qty ?? 0;
    },
    getNpcMoney: (npcUid) => calendar.getNpcProfile(npcUid)?.silver ?? 0,
    getNpcFaction: (uid) => {
      const npc = findNpcByUid(uid);
      return npc?.factionId ? String(npc.factionId) : npc?.faction;
    },
    getFactionFame: (id) => factionManager.getFame(factionManager.getFaction(id)?.id ?? id),
    getItemCount: (itemId) => player.getItemQty(itemId),
    hasEquippedItem: (itemId) => Object.values(player.equipment).includes(itemId),
    getKungfuLevel: (kfId) => kungfu.levels[kfId] ?? 0,
    getPropertyValue: (propName, npcUid) => getStoryPropertyValue(propName, npcUid),
    getPetRelation: (npcUid) => {
      const pet = catalogs.pets.find((p) => p.uid === npcUid);
      return pet ? (heroProfile.petStates[pet.id]?.loyalty ?? 0) : 0;
    },
  };
}

function buildHeadlessStoryCallbacks(): StoryExecutionCallbacks & Required<Pick<StoryExecutionCallbacks, 'onParty'>> {
  return {
    onFlag: (tag, add) => {
      if (add) scenario.setFlag(tag);
      else scenario.flags.delete(tag);
      syncDiscovery();
    },
    onTagNum: () => {
      notifyReact();
    },
    onMoney: (delta) => {
      player.addSilver(delta);
      refreshPlayerBadge();
    },
    onItem: (itemId, delta) => {
      if (delta > 0) player.addItem(itemId, delta);
      else if (delta < 0) player.removeItem(itemId, -delta);
    },
    onRecipeUnlock: (itemId) => {
      scenario.setFlag(`recipe_${itemId}`);
      notifyReact();
    },
    onRelation: (npcUid, delta, mode) => {
      const found = findNpcByUid(npcUid);
      if (found) {
        if (mode === 1) {
          const cur = relations.getFavor(found.id, found.initialFavor);
          relations.addFavor(found.id, delta - cur);
        } else {
          relations.addFavor(found.id, delta);
        }
        npcManager.refreshRelationColors(relations);
      }
    },
    ...companionActions({
      heroProfile, uiBonds, scenario, findNpcByUid, notifyReact, syncResidents, showToast,
      day: () => timeSystem.day, mapId: () => currentMap?.id,
      findPet: uid => catalogs.pets.find(p => p.uid === uid),
    }),
    onExp: (amount) => {
      player.addExp(amount);
      const mRes = kungfu.gainCombatExp(amount);
      if (mRes.daoPointGained > 0) heroProfile.daoPoints += mRes.daoPointGained;
      refreshPlayerBadge();
    },
    onKungfuExp: (amount) => {
      const mRes = kungfu.gainCombatExp(amount);
      if (mRes.daoPointGained > 0) heroProfile.daoPoints += mRes.daoPointGained;
      notifyReact();
    },
    onKungfuChange: (key, level, mode, npcUid) => {
    const kfId = kungfu.catalog.find(k => k.id === key || String(k.uid) === key || k.name === key)?.id;
    if (!kfId) return;
      if (npcUid !== 0) return;
      if (mode === 1) {
        delete kungfu.levels[kfId];
      } else {
        kungfu.learnKungfu(kfId);
        kungfu.levels[kfId] = Math.max(kungfu.levels[kfId] ?? 1, level || 1);
      }
      refreshPlayerBadge();
      notifyReact();
    },
    onBuffChange: (buffId, add, _mode, npcUid) => {
      if (npcUid === 0) {
        if (add) heroActiveBuffs.add(buffId);
        else heroActiveBuffs.delete(buffId);
      } else {
        if (add) scenario.setFlag(`buff_${npcUid}_${buffId}`);
        else scenario.removeFlag(`buff_${npcUid}_${buffId}`);
      }
      notifyReact();
    },
    onHpChange: (delta, mode, npcUid, pct, per) => {
      if (npcUid !== 0) return;
      const eff = getTotalHeroStats();
      const amt = pct && per !== undefined ? Math.round(eff.maxHp * per) : delta;
      heroCurrentHp = Math.max(1, Math.min(eff.maxHp, mode === 1 ? amt : heroCurrentHp + amt));
      notifyReact();
    },
    onEpChange: (delta, mode, npcUid, pct, per) => {
      if (npcUid !== 0) return;
      const eff = getTotalHeroStats();
      const amt = pct && per !== undefined ? Math.round(eff.maxMp * per) : delta;
      heroCurrentMp = Math.max(0, Math.min(eff.maxMp, mode === 1 ? amt : heroCurrentMp + amt));
      notifyReact();
    },
    onRepChange: (delta) => {
      heroProfile.fame = Math.max(0, heroProfile.fame + delta);
      syncDiscovery();
      notifyReact();
    },
    onProp: (propName, delta, vMode, npcUid) => {
      applyStoryPropertyDelta(propName, delta, vMode, npcUid);
      notifyReact();
    },
    onTeamProp: (propName, delta) => {
      applyStoryPropertyDelta(propName, delta, 0, 0);
      notifyReact();
    },
    onAvatarChange: (avatar, npcUid) => {
      if (npcUid === 0 && avatar) {
        player.charId = avatar;
        void hero.setAppearance(avatar);
        notifyReact();
      }
    },
    onPortraitChange: (portrait, npcUid) => {
      if (npcUid === 0 && portrait) {
        player.charId = portrait;
        notifyReact();
      }
    },
    onForceNpcDead: (npcUid) => {
      const found = findNpcByUid(npcUid);
      if (found) {
        defeatedEnemiesToday.add(found.id);
        syncResidents(true);
      }
    },
    onNpcDestination: (npcUid, mapId, x, y) => {
      calendar.setNpcDestination(npcUid, mapId, x, y);
      syncResidents(true);
    },
    onNpcHome: (npcUid, mapId, x, y, dir) => {
      calendar.setNpcHome(npcUid, mapId, x, y, dir);
      syncResidents(true);
    },
    ...factionActions({
      factionManager, scenario, relations, findNpcByUid, syncDiscovery, notifyReact, showToast,
      getCalendar: () => calendar,
      refreshRelations: () => npcManager.refreshRelationColors(relations),
      openFaction: () => openReactPanel('faction', { factionTab: 'faction' }),
    }),
    onNpcItem: (uid, id, delta) => {
      const bag = calendar.getNpcProfile(uid)?.npcInventory;
      const entry = bag?.find(e => e.itemId === id || e.rawName === id);
      scenario.setTagNum(`npc:${uid}:item:${entry?.itemId ?? id}`, Math.max(0, (entry?.qty ?? 0) + delta));
    },
    onNpcMoney: (uid, delta, _mode, type) => {
      if (type !== 0) return;
      const silver = calendar.getNpcProfile(uid)?.silver ?? 0;
      scenario.setTagNum(`npc:${uid}:silver`, Math.max(0, silver + delta));
    },
    onNpcExp: (uid, amount) => { scenario.addTagNum(`npc:${uid}:exp`, amount); },
    onMapIcon: (mapId, show) => {
      worldDiscovery.setMapIcon(mapId, show, worldMapUI.findRegionForMap(mapId));
      syncDiscovery();
    },
    onCabIcon: () => {},
    onCabCancel: () => {},
    onTimeGrow: (quarters) => {
      timeSystem.advanceShichen(quarters / 8);
      syncResidents();
      notifyReact();
    },
    onTimeLimit: () => {
      notifyReact();
    },
    onTimeLimitCancel: () => {
      notifyReact();
    },
    onStoryClose: (targetId) => {
      storyEngine.markClosed(targetId);
      notifyReact();
    },
    onStoryFail: (sid) => {
      storyEngine.markClosed(sid);
      notifyReact();
    },
    onStoryTimeout: (sid) => {
      storyEngine.markTimedOut(sid);
      notifyReact();
    },
    onHunterState: () => {},
    onShowLog: (_k, msg) => {
      if (msg) showToast(msg, 2600);
    },
    onHearsay: (_k, msg) => {
      if (msg) addDynamicNews(msg);
    },
    onNews: (_nt, _k, msg) => {
      if (msg) addDynamicNews(msg);
    },
    onFightRequest: () => {},
    onFight: (battleName, req) => {
      const bid = req?.battleId || battleName;
      launchStoryBattle(bid, req?.mode, (outcome, _res, meta) => {
        const resumed = storyEngine.resumeAfterFight(outcome, meta, buildStoryEvalContext());
        if (resumed) {
          if (resumed.nextNodeId) {
            void storyEngine.getStoryGraph(resumed.storyId).then((g) => {
              if (g) {
                storyDirector.begin();
                window.dispatchEvent(
                  new CustomEvent('wuxia-play-story', {
                    detail: { graph: g, initialNodeId: resumed.nextNodeId },
                  }),
                );
              }
            });
          } else {
            storyEngine.markCompleted(resumed.storyId, timeSystem.day);
            notifyReact();
          }
        }
      });
    },
    onTip: (storyId, title, msg) => {
      storyEngine.addJournalTip(storyId, title, msg, timeSystem.day);
    },
    onEnding: (endingId) => {
      scenario.unlockEnding(endingId);
      persistUnlockedEnding(endingId);
      syncAchievementsNow();
      window.dispatchEvent(new CustomEvent('wuxia-open-ending', { detail: { endingId } }));
    },
  };
}

function isMapLocked(mapId: string, mapName?: string): boolean {
  const name = mapName ?? mapsIndex.find((m) => m.id === mapId)?.name;
  return isSecretMapLocked(mapId, name, scenario.flags, adminMode.enabled);
}

function getVisibleGateways(map: MapData): MapData['gateways'] {
  return map.gateways.filter((g) => g.enabled !== false && !isMapLocked(g.targetMapId));
}

function syncDiscovery(): void {
  // Older custom-difficulty saves enabled every icon, including quest-only sites.
  if (!adminMode.enabled) worldDiscovery.freeExplore = false;
  worldDiscovery.syncWithStory(
    scenario.flags,
    (id) => dlcSystem.isEnabled(id),
    storyEngine.completedStories,
    heroProfile.fame,
  );
  dlcSystem.isFiefUnlocked(scenario.flags, heroProfile.fame, adminMode.enabled);
  try {
    localStorage.setItem(DISCOVERY_STORAGE_KEY, JSON.stringify(worldDiscovery.exportSnapshot()));
  } catch {
    // ignore storage quota errors
  }
}

function isCarriageDriverNpc(npc: NpcDef): boolean {
  if (npc.uid && catalogs.npcServices.carriageNpcUids.includes(npc.uid)) return true;
  const txt = `${npc.name} ${npc.title}`.toLowerCase();
  return txt.includes('xa phu') || txt.includes('xe ngựa') || txt.includes('dịch trạm');
}

function isMerchantNpc(npc: NpcDef): boolean {
  const txt = `${npc.name} ${npc.title}`.toLowerCase();
  return /thương|chủ quán|chủ điếm|tiệm|thiết tượng|thợ rèn|lang trung|dược|tạp hóa|tiền trang|cầm đồ|tửu|bán|hoa tứ nương|bao đả thính|lão bản|thợ mộc|thợ may|đầu bếp/.test(txt);
}

async function playStoryById(storyId: string): Promise<void> {
  const graph = await storyEngine.getStoryGraph(storyId);
  if (!graph) {
    showToast(`Không tìm thấy tuyến cốt truyện ${storyId}`);
    return;
  }
  const ctx = buildStoryEvalContext();
  const entry = adminMode.enabled ? undefined :
    (await storyEngine.getPendingMapStories(ctx.currentMapId ?? '', ctx)).find(e => e.graph.id === storyId);
  if (!adminMode.enabled && (!entry || storyDirector.isActive || combatUI.isOpen)) {
    showToast('Sự kiện chưa sẵn sàng. Hãy kiểm tra địa điểm, nhân vật và nhiệm vụ trước đó.');
    return;
  }
  storyEngine.markStarted(graph, timeSystem.day);
  storyDirector.begin();
  notifyReact();
  window.dispatchEvent(new CustomEvent('wuxia-play-story', { detail: entry ?? graph }));
}

function unlockAllAchievementsAdmin(): void {
  try {
    const allIds = catalogs.achievementsFull.map((a) => String(a.uid));
    if (allIds.length > 0) {
      localStorage.setItem(UNLOCKED_ACH_STORAGE_KEY, JSON.stringify(allIds));
    }
  } catch {
    // ignore
  }
}

function applyAdminUnlocks(): void {
  adminMode.setEnabled(true);
  worldDiscovery.freeExplore = true;
  dlcSystem.fiefUnlocked = true;
  player.silver = Math.max(player.silver, 99999);
  heroProfile.daoPoints = Math.max(heroProfile.daoPoints, 99);
  heroProfile.freeAttrPoints = Math.max(heroProfile.freeAttrPoints, 50);
  heroProfile.fame = Math.max(heroProfile.fame, 10);
  kungfu.martialExp = Math.max(kungfu.martialExp, 50000);
  kungfu.unlockAllAdmin();
  kungfu.unlockAllAcupointsAdmin();
  unlockAllAchievementsAdmin();
  syncDiscovery();
  refreshPlayerBadge();
  notifyReact();
}

let allItems: ItemDef[] = [];
let allEncounters: EncounterDef[] = [];
let shopCatalog: ItemDef[] = [];
let catalogs: GameCatalogs = {
  kungfu: [],
  acupoints: [],
  traits: [],
  factions: [],
  recipes: [],
  pets: [],
  bounties: [],
  endings: [],
  thumbnails: {},
  worldCities: {},
  overworldRegions: [],
  areaMinimaps: { hdImages: {}, areas: {} },
  colorMinimaps: {},
  titleBanners: {},
  dlcManifest: { dlcs: [], fiefBuildings: [], dlc3Portraits: [], difficulties: [] },
  createRoleData: { playerTraits: [], originPresets: [], difficulties: [], rarityCounts: {} },
  achievementsFull: [],
  npcServices: { carriageNpcUids: [], carriageDestinations: [] },
  videoManifest: { count: 0, videos: [] },
};
let sceneBannerTimer = 0;

let offsets: OffsetMap = {};
let mapsIndex: MapIndexEntry[] = [];
let routes: RoutesGraph = {};
let allNpcs: NpcDef[] = [];
let calendar:NpcCalendar;
let loadingMap=false;
let lastSchedule='';
let resumeMotion:MotionSave={};
let accessible=new Set<number>();

function syncResidents(force = false): void {
  if (!currentMap || !collision || !calendar) return;
  if (timeSystem.day !== defeatedEnemyDay) {
    defeatedEnemyDay = timeSystem.day;
    defeatedEnemiesToday.clear();
    subduedToday.clear();
    force = true;
  }
  const q = quarterOfDay(timeSystem.hour);
  const signature = [currentMap.id, q, defeatedEnemiesToday.size, ...heroProfile.partyIds].join('/');
  if (!force && signature === lastSchedule) return;
  lastSchedule = signature;
  allNpcs = calendar.directory(q);
  const available = new Set(accessible);
  available.delete(cellKey(hero.a, hero.b));
  npcManager.sync(
    currentMap.id,
    calendar.residents(currentMap.id, q, heroProfile.partyIds, defeatedEnemiesToday),
    collision,
    renderer.entityLayer,
    relations,
    available,
    resumeMotion,
  );
  resumeMotion = {};
  if (pendingTalkNpc && !npcManager.spawned.includes(pendingTalkNpc)) {
    pendingTalkNpc = null;
    hero.clearPath();
    showToast('Nhân vật đã đổi địa điểm theo lịch.');
  }
}

let currentMap: MapData | null = null;
let collision: CollisionGrid | null = null;
let debugCollision = false;
let toastTimer = 0;
let pendingTalkNpc: SpawnedNpc | null = null;
let shellActive = true;

const keys = new Set<string>();
let dragStart: { x: number; y: number; moved: boolean } | null = null;

function showToast(msg: string, duration = 2400): void {
  toastEl.textContent = msg;
  toastEl.hidden = false;
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => {
    toastEl.hidden = true;
  }, duration);
}

function toggleStealthMode(): void {
  const next = !hero.stealth;
  if (next) {
    meditationManager.stopMeditation();
    sitManager.stopSit();
    killStanceActive = false;
  }
  hero.setStealth(next);
  audio.playUi('click');
  notifyReact();
  showToast(
    hero.stealth
      ? '👁 Đã bật Đi lặng lẽ (Tiềm hành) — vòng ra sau lưng vùng đỏ của NPC để Móc túi / Điểm huyệt / Đột kích!'
      : 'Đã tắt chế độ Đi lặng lẽ.',
    2800,
  );
}

function toggleMeditationMode(): void {
  if (meditationManager.meditating || sitManager.sitting) {
    meditationManager.stopMeditation();
    sitManager.stopSit();
    showToast('Đã đứng dậy kết thúc Tọa Thiền / Điều Tức.', 1800);
  } else {
    hero.setStealth(false);
    killStanceActive = false;
    sitAccumSec = 0;
    const hasInternal = Boolean(kungfu.equippedInternal);
    if (hasInternal) meditationManager.startMeditation();
    else sitManager.startSit();
    audio.playUi('consume');
    showToast(
      hasInternal
        ? '🧘 Bắt đầu Tọa Thiền vận công (hồi Sinh lực, Nội lực, Thể lực · tua nhanh thời gian x5)... Di chuyển hoặc bấm [Z] để dừng.'
        : '🪑 Ngồi nghỉ điều tức hồi Thể lực & Sinh lực (tua nhanh thời gian x5)... Di chuyển hoặc bấm [Z] để dừng.',
      3000,
    );
  }
  notifyReact();
}

function getStance(): HeroStance {
  if (meditationManager.meditating || sitManager.sitting) return 'meditate';
  if (hero.stealth) return 'stealth';
  if (killStanceActive) return 'kill';
  return 'normal';
}

function setStance(stance: HeroStance): void {
  if (stance === 'normal') {
    hero.setStealth(false);
    meditationManager.stopMeditation();
    sitManager.stopSit();
    killStanceActive = false;
    audio.playUi('click');
    notifyReact();
    return;
  }
  if (stance === 'stealth') {
    meditationManager.stopMeditation();
    sitManager.stopSit();
    killStanceActive = false;
    hero.setStealth(true);
    audio.playUi('click');
    notifyReact();
    showToast('👁 Đã bật Đi lặng lẽ (Tiềm hành).', 2200);
    return;
  }
  if (stance === 'meditate') {
    if (!meditationManager.meditating && !sitManager.sitting) {
      toggleMeditationMode();
    }
    return;
  }
  if (stance === 'kill') {
    hero.setStealth(false);
    meditationManager.stopMeditation();
    sitManager.stopSit();
    killStanceActive = true;
    audio.playUi('click');
    notifyReact();
    showToast('⚔ Đã bật Sát khí — tương tác hoặc nhấn vào NPC để giao chiến trực tiếp!', 2600);
  }
}

function getActiveTraitBadges(): HudTraitBadge[] {
  const out: HudTraitBadge[] = [];
  for (const tid of heroProfile.activeTraitIds) {
    const tr = catalogs.traits.find((t) => t.id === tid || String(t.uid) === tid);
    if (tr) out.push({ id: tr.id, name: tr.name, desc: tr.desc });
    if (out.length >= 3) break;
  }
  if (out.length === 0 && player.traitName) {
    out.push({ id: 'starter_trait', name: player.traitName, desc: 'Thiên phú khởi đầu' });
  }
  return out;
}

function getHudPromptTarget(): HudPromptTarget | null {
  if (loadingMap || isModalOpen()) return null;
  if (npcManager.nearestNpc) {
    const n = npcManager.nearestNpc.def;
    const label = killStanceActive
      ? `⚔ Giao chiến · ${n.name}`
      : n.isWildBeast
        ? (hero.stealth ? `🗡 Đột kích · ${n.name}` : `⚔ Giao chiến · ${n.name}`)
        : hero.stealth
          ? `Ám hành · ${n.name}`
          : `Nói chuyện · ${n.name}`;
    return {
      kind: 'npc',
      quickAction: hero.stealth && !n.isWildBeast && !relations.isHostile(n.id) && !captive(n.uid)
        && !(currentMap?.id === '5006' && !storyEngine.completedStories.has('Role1-1'))
        && !(currentMap?.id === '1301' && !storyEngine.completedStories.has('Role1-2'))
        ? action => {
          if (hero.stealth && !loadingMap && !isModalOpen() && npcManager.nearestNpc?.def.id === n.id && !captive(n.uid)) {
            dialogueUI.quickAction(n, action);
          }
        } : undefined,
      id: n.id,
      label,
      subLabel: n.title || undefined,
      hotkey: 'E',
    };
  }
  const objPrompt = worldInteractables.getNearestPrompt();
  if (objPrompt) return objPrompt;
  const gw = hero.nearestGateway;
  if (gw && gw.targetMapId !== '0') {
    const target = gw.targetMapId;
    const label = /^100[0-7]$/.test(target)
      ? `Ra ${catalogs.overworldRegions.find((r) => r.id === target)?.name ?? `Khu vực ${target}`}`
      : `Vào ${(mapsIndex.find((m) => m.id === target)?.name ?? `Map ${target}`).replace(/\s*\(\d+\)\s*$/, '')}`;
    return {
      kind: 'gateway',
      id: target,
      label,
      hotkey: 'E',
    };
  }
  return null;
}

function buildDynamicCombatSkills(): SkillDef[] {
  return KungfuSkillAdapter.buildSkillsForLoadout(
    kungfu.equippedExternals, kungfu.equippedInternal, kungfu.levels,
  );
}

function enterMapCombatVisuals(extraNpcIds: Iterable<string> = []): void {
  hero.container.visible = false;
  const hiddenIds = new Set<string>(extraNpcIds);
  for (const n of npcManager.spawned) hiddenIds.add(n.def.id);
  for (const pid of heroProfile.partyIds) {
    hiddenIds.add(pid);
    const npc = allNpcs.find((n) => n.id === pid);
    if (npc?.uid) hiddenIds.add(String(npc.uid));
  }
  if (activeBattleNpc) {
    hiddenIds.add(activeBattleNpc.id);
    if (activeBattleNpc.uid) hiddenIds.add(String(activeBattleNpc.uid));
  }
  for (const u of combatUI.engine.units) {
    for (const sp of npcManager.spawned) {
      if (sp.def.name === u.name || `e_${sp.def.id}` === u.id) {
        hiddenIds.add(sp.def.id);
        if (sp.def.uid) hiddenIds.add(String(sp.def.uid));
      }
    }
  }
  npcManager.setCombatHiddenNpcs(hiddenIds);
}

function launchStoryBattle(bid: string, mode: string | undefined, complete: NonNullable<typeof pendingBattleOutcomeCb>): void {
  const req = storyEngine.pendingFight;
  const tournament = mode === 'competition' && req && (req.winHidden || req.loseHidden)
    ? storyTournament(storyCompetitions, bid, name => getCombatCatalogsCache().npcsByKey.has(name))
    : null;
  const session = tournament?.session;
  if (!session || !tournament) return launchBattle(bid, undefined, complete);

  function nextRound(): void {
    if (!session || !tournament || storyEngine.pendingFight !== req || !session.currentOpponent) return;
    const opponent = session.currentOpponent;
    const hidden = session.isHiddenBossRound;
    launchBattle(bid, {
      enemyNames: [opponent], storyEnemies: [opponent], battleMusic: session.config.bgm,
      titleOverride: hidden ? session.config.hiddenEnemy : bid + ' · ' + session.currentRound + '/' + session.totalRounds,
    }, (outcome, result, meta) => {
      // Escaping forfeits placement. Resolve both normal and hidden losses,
      // and pay the configuration awards only at the terminal round.
      const placement = outcome === 'escape' ? null : tournament.resolveRoundResult(outcome === 'win', {
        grantItem: (id, qty) => player.addItem(id, qty),
        grantSilver: amount => player.addSilver(amount),
        grantRep: amount => { heroProfile.fame += amount; },
        onNews: message => addDynamicNews(message),
      });
      if (placement && !placement.finished) {
        window.setTimeout(nextRound, 0);
        return;
      }
      complete(outcome, result, { ...meta, hidden });
    });
  }
  nextRound();
}

function launchBattle(
  battleId: string,
  options?: {
    ambush?: boolean;
    skipFormation?: boolean;
    enemyNames?: string[];
    battleMusic?: string;
    storyEnemies?: string[];
    titleOverride?: string;
    pagodaOverride?: {
      scaledEnemies: PagodaScaledEnemy[];
      playerBuffs: PagodaBuffCard[];
      enemyBuffs: number[];
    };
  },
  onComplete?: (
    outcome: 'win' | 'lose' | 'escape',
    result?: CombatResult,
    meta?: { condIndex?: number; hidden?: boolean },
  ) => void,
): void {
  dialogueUI.close();
  worldMapUI.close();
  relationsUI.close();
  characterUI.close();
  killStanceActive = false;
  lastBattleVictoryResult = null;
  lastBattleEnemyNames = options?.enemyNames ?? [];
  pendingBattleOutcomeCb = onComplete ?? null;
  const preHide = new Set<string>();
  const pendingReq = storyEngine.pendingFight;
  if (pendingReq?.npcUid) preHide.add(String(pendingReq.npcUid));
  if (options?.enemyNames) {
    for (const sp of npcManager.spawned) {
      if (options.enemyNames.includes(sp.def.name)) {
        preHide.add(sp.def.id);
        if (sp.def.uid) preHide.add(String(sp.def.uid));
      }
    }
  }
  enterMapCombatVisuals(preHide);
  const cache = getCombatCatalogsCache();
  const inBattlefields = Boolean(
    cache.battlefields[battleId] ||
      Object.values(cache.battlefields).find((b) => b.id === battleId || String(b.uid) === battleId),
  );
  if (inBattlefields || !allEncounters.some((e) => e.id === battleId)) {
    const courtBattle = pendingReq && storyEngine.isDirectedStory(pendingReq.storyId) ? pendingReq : null;
    const defaultEnemies = courtBattle?.npcUid ? [String(courtBattle.npcUid)] :
      courtBattle?.mode === 'instant' && courtBattle.factionId
        ? npcManager.spawned.filter(n => String(n.def.factionId) === courtBattle.factionId &&
            !heroProfile.partyIds.has(n.def.id)).slice(0, 8).map(n => String(n.def.uid ?? n.def.name)) : [];
    const enemies = options?.storyEnemies ?? defaultEnemies;
    void combatUI.openBattleField(battleId, undefined, {
      storyTitle: courtBattle ? storyEngine.getStoryTitle(courtBattle.storyId) : undefined,
      titleOverride: options?.titleOverride,
      battleMusic: options?.battleMusic,
      storyEnemies: enemies,
      duel: courtBattle?.mode === 'duel',
      noRetreat: courtBattle?.noRetreat,
      playerLevel: player.level,
      ambush: options?.ambush,
      skipFormation: courtBattle?.mode === 'duel' || options?.skipFormation,
      pagodaOverride: options?.pagodaOverride,
    }).then(() => {
      if (combatUI.isOpen) enterMapCombatVisuals(preHide);
    });
  } else {
    combatUI.open(battleId);
    if (combatUI.isOpen) enterMapCombatVisuals(preHide);
  }
}

function buildCombatPartyAllies() {
  const out: Array<{
    id: string;
    rawName?: string;
    name: string;
    sprite: string;
    maxHp: number;
    maxMp: number;
    atk: number;
    def: number;
    spd: number;
    auras?: ReturnType<typeof resolveAurasForKungfuLoadout>;
  }> = [];
  for (const id of heroProfile.partyIds) {
    const npc = allNpcs.find((n) => n.id === id);
    if (!npc) continue;
    const favor = Math.max(0, relations.getFavor(id));
    const prof = npc.uid ? calendar.getNpcProfile(npc.uid) : calendar.getNpcProfile(npc.name);
    const auras = prof?.kungfus?.length ? resolveAurasForKungfuLoadout(prof.kungfus.map((k) => k.name)) : [];
    out.push({
      id: npc.id,
      rawName: npc.name,
      name: npc.name,
      sprite: `./assets/sprites/Z${npc.spriteId || '100'}_stand1_01.png`,
      maxHp: 210 + player.level * 22 + favor * 2,
      maxMp: 90 + favor,
      atk: 34 + player.level * 5 + Math.round(favor * 0.25),
      def: 12 + player.level * 2,
      spd: 14 + Math.round(favor * 0.08),
      auras,
    });
  }
  return out;
}

function openNpcBattle(npc: NpcDef, mode: 'spar' | 'hostile' | 'ambush'): void {
  dialogueUI.close();
  worldMapUI.close();
  relationsUI.close();
  characterUI.close();
  killStanceActive = false;
  const lead = npcManager.spawned.find(n => n.def.id === npc.id);
  const distanceSq = (pos: { a:number; b:number }) => (pos.a - hero.a) ** 2 + (pos.b - hero.b) ** 2;
  const nearbyAllies = mode === 'spar' || !npc.factionId ? [] : npcManager.spawned
    .filter(n => n.def.id !== npc.id && n.def.factionId === npc.factionId &&
      !subduedToday.has(n.def.id) && !defeatedEnemiesToday.has(n.def.id) &&
      !heroProfile.partyIds.has(n.def.id) && n.stunRemain <= 0 && distanceSq(n) <= 64)
    .sort((a,b) => distanceSq(a) - distanceSq(b))
    .slice(0, 2);
  const worldSpawns = mode !== 'spar' && lead && collision
    ? planWorldSpawns(hero, [lead, ...nearbyAllies], Math.min(5, buildCombatPartyAllies().length),
        GRID_COLS, GRID_ROWS, (a,b) => collision!.isWalkable(a,b))
    : undefined;
  if (mode !== 'spar' && lead && collision && !worldSpawns) {
    npcManager.setAggroGrace(4);
    showToast('Không đủ chỗ giao đấu. Hãy di chuyển đến nơi rộng hơn.', 3200);
    return;
  }
  activeBattleNpc = npc;
  activeBattlePack = nearbyAllies.map(n => n.def);
  const participantIds = new Set<string>([npc.id]);
  if (npc.uid) participantIds.add(String(npc.uid));
  if (mode === 'hostile' || mode === 'ambush') {
    relations.addFavor(npc.id, mode === 'ambush' ? -45 : -35);
    if (npc.factionId) {
      const prevFac = relations.getFactionFavor(npc.factionId);
      const nextFac = relations.addFactionFavor(npc.factionId, -30);
      if (prevFac > -20 && nextFac <= -20) {
        showToast(`🔥 Thế lực 【${npc.faction}】 đã trở thành THÙ ĐỊCH với bạn!`, 3600);
      }
    }
    npcManager.refreshRelationColors(relations);
  }

  const isBeast = Boolean(npc.isWildBeast);
  const mult = dlcSystem.enemyMult || 1;
  const baseHp = Math.round((isBeast ? 150 : 185) + player.level * 26) * mult;
  const enemies: EncounterDef['enemies'] = [
    {
      id: `e_${npc.id}`,
      name: npc.name,
      sprite: `./assets/sprites/Z${npc.spriteId || '100'}_stand1_01.png`,
      maxHp: Math.round(baseHp),
      atk: Math.round((isBeast ? 28 : 32) + player.level * 4),
      def: Math.round((isBeast ? 8 : 11) + player.level * 2),
      spd: 12 + Math.min(12, player.level + (isBeast ? 2 : 0)),
      moveRange: isBeast ? 4 : 3,
      attackRange: 1,
      gx: worldSpawns?.enemies[0].gx ?? 5,
      gy: worldSpawns?.enemies[0].gy ?? 2,
    },
  ];

  nearbyAllies.forEach((ally, idx) => {
    participantIds.add(ally.def.id);
    if (ally.def.uid) participantIds.add(String(ally.def.uid));
    enemies.push({
      id: `e_${ally.def.id}`,
      name: ally.def.name,
      sprite: `./assets/sprites/Z${ally.def.spriteId || '100'}_stand1_01.png`,
      maxHp: Math.round(baseHp * 0.85),
      atk: Math.round(((isBeast ? 25 : 28) + player.level * 3.5)),
      def: Math.round(8 + player.level * 1.5),
      spd: 11 + Math.min(10, player.level),
      moveRange: isBeast ? 4 : 3,
      attackRange: 1,
      gx: worldSpawns?.enemies[idx + 1].gx ?? 5,
      gy: worldSpawns?.enemies[idx + 1].gy ?? (idx === 0 ? 1 : 3),
    });
  });

  const enc: EncounterDef = {
    worldSpawns,
    id: `npc_${mode}_${npc.id}`,
    name:
      mode === 'spar'
        ? `Luận bàn võ nghệ · ${npc.name}`
        : mode === 'ambush'
          ? `🗡 Đột kích · ${npc.name}`
          : isBeast
            ? `🐺 Dã thú tập kích · ${npc.name}`
            : `🔥 Giao đấu · ${npc.name}`,
    desc: `${npc.title} (${npc.faction})`,
    rewardExp: mode === 'spar' ? 75 : 115 + (enemies.length - 1) * 45,
    rewardSilver: mode === 'spar' ? 20 : (isBeast ? 45 : 95) + (enemies.length - 1) * 35,
    enemies,
  };
  enterMapCombatVisuals(participantIds);
  combatUI.openCustomEncounter(enc, mode === 'ambush');
}

function buildGatheringSession(kind: GatheringKind, node: WorldInteractable): GatheringSession {
  const skillMap: Record<GatheringKind, GatheringSession['requiredSkillId']> = {
    mine: 'ls_mining',
    chop: 'ls_logging',
    herb: 'ls_herb',
    fish: 'ls_fish',
    bug: 'ls_bug',
  };
  const fallbackMap: Record<GatheringKind, { itemId: string; name: string }> = {
    mine: { itemId: '27502', name: 'Thiết Khoáng Thạch' },
    chop: { itemId: '28002', name: 'Gỗ Tùng Khô' },
    herb: { itemId: '27003', name: 'Hoàng Kỳ Thảo' },
    fish: { itemId: '26101', name: 'Cá Chép Sông' },
    bug: { itemId: '29006', name: 'Kim Giáp Trùng' },
  };
  const matchPattern: Record<GatheringKind, RegExp> = {
    mine: /khoáng|thiết|đồng|ngọc|thạch/i,
    chop: /gỗ|mộc|tùng|trúc|củi/i,
    herb: /thảo|dược|sâm|linh chi|cam thảo/i,
    fish: /cá|tôm|cua|lươn|rùa/i,
    bug: /trùng|bướm|dế|nhện|bọ|ong/i,
  };

  const candidates = shopCatalog
    .filter((it) => (it.category === 'material' || it.type === 'consumable') && matchPattern[kind].test(it.name))
    .slice(0, 6);
  const possibleDrops =
    candidates.length > 0
      ? candidates.map((it) => ({
          itemId: it.id,
          name: it.name,
          weight: Math.max(10, 100 - (it.rarityTier ?? 0) * 18),
          rarity: it.rarityTier ?? 0,
        }))
      : [
          {
            itemId: fallbackMap[kind].itemId,
            name: node.rewardItemName || fallbackMap[kind].name,
            weight: 100,
            rarity: 1,
          },
        ];

  const mapNum = Number(currentMap?.id ?? 0);
  const tier = mapNum >= 20000 ? 2 : 1;
  return {
    kind,
    nodeId: node.id,
    nodeName: node.label,
    mapId: currentMap?.id ?? '1100',
    tier,
    requiredSkillId: skillMap[kind],
    possibleDrops,
  };
}

function handleGatheringComplete(node: WorldInteractable, result: GatheringResult): void {
  if (!adminMode.enabled && result.staminaCost > 0) {
    heroProfile.spendStamina(result.staminaCost);
  }
  timeSystem.advanceShichen(node.hoursCost || 1);
  const sk = lifeSkills.recordActivity(result.skillId, result.xpGained);
  for (const it of result.items) {
    const resolved = player.getItem(it.itemId) ?? player.getItemByRawName(it.name);
    player.addItem(resolved?.id ?? it.itemId, it.qty);
  }
  if (result.success) {
    worldInteractables.markConsumed(node);
    audio.playUi('win');
  } else {
    audio.playUi('click');
  }
  syncResidents();
  refreshPlayerBadge();
  notifyReact();
  const itemSummary = result.items.map((i) => `【${i.name}】×${i.qty}`).join(', ');
  showToast(
    `${result.success ? '✦ Thu hoạch' : '📘 Thực hành'} ${node.label}: +${result.xpGained} EXP${itemSummary ? ` · ${itemSummary}` : ''}${sk.leveledUp ? ` · ★ LÊN CẤP ${sk.level}!` : ''}`,
    3600,
  );
}

function handleWorldInteractable(node: WorldInteractable): void {
  if (node.consumed) return;
  scenario.setFlag(`clicked_${node.id}`);
  if (node.label) scenario.setFlag(`clicked_${node.label}`);
  if (node.unlockSecretFlag) scenario.setFlag(`clicked_${node.unlockSecretFlag}`);
  if (currentMap?.id === '5006' && node.kind === 'altar') {
    scenario.setFlag('clicked_Role1-1 thần Kham');
  } else if (currentMap?.id === '20100' && node.kind === 'altar') {
    scenario.setFlag('clicked_M20100-12 Anh hùng pho tượng');
  }
  if (worldInteractables.dispatchInteractHook(node, currentMap?.id)) return;
  if (node.kind === 'sleep') {
    audio.playUi('click');
    window.dispatchEvent(new CustomEvent('wuxia-open-sleep', { detail: node.label }));
    return;
  }
  if (node.kind === 'chest') {
    audio.playUi('click');
    window.dispatchEvent(new CustomEvent('wuxia-open-lockpick', { detail: node }));
    return;
  }
  if (node.kind === 'craft_station') {
    audio.playUi('click');
    window.dispatchEvent(new CustomEvent('game-panel', { detail: 'craft' }));
    showToast(`⚒ Đã mở bàn ${node.label}!`, 2000);
    return;
  }
  if (node.kind === 'bounty_board') {
    audio.playUi('click');
    openReactPanel('bounty_board', { bountyCityMapId: node.bountyCityMapId || currentMap?.id || '20100' });
    return;
  }
  if (node.kind === 'well') {
    heroProfile.stamina = Math.min(heroProfile.maxStamina, heroProfile.stamina + 14);
    heroProfile.mood = Math.min(heroProfile.maxMood, heroProfile.mood + 8);
    worldInteractables.markConsumed(node);
    audio.playUi('consume');
    refreshPlayerBadge();
    notifyReact();
    showToast('💧 Uống ngụm nước giếng mát lành: +14 Thể lực · +8 Tâm tình!', 2800);
    return;
  }
  if (node.kind === 'altar') {
    heroProfile.mood = Math.min(heroProfile.maxMood, heroProfile.mood + 10);
    heroProfile.addVirtue('etiquette', 3);
    audio.playUi('win');
    let extra = '';
    if (node.unlockSecretFlag && !scenario.flags.has(node.unlockSecretFlag)) {
      scenario.setFlag(node.unlockSecretFlag);
      syncDiscovery();
      extra = ` · ⚙ PHÁT HIỆN CƠ QUAN BÍ MẬT — ĐÃ MỞ KHÓA 【${node.unlockSecretName || 'Mật thất ẩn'}】!`;
    }
    worldInteractables.markConsumed(node);
    refreshPlayerBadge();
    notifyReact();
    showToast(`🙏 Thành tâm thắp hương bái lạy: +10 Tâm tình · +3 Lễ Tiết${extra}`, 4600);
    return;
  }
  if (node.kind === 'mechanism') {
    if (!adminMode.enabled && !heroProfile.spendStamina(node.staminaCost)) {
      showToast('Thể lực không đủ để kích hoạt cơ quan!');
      return;
    }
    const res = lifeSkills.recordActivity('ls_mechanism', 45);
    if (node.unlockSecretFlag) {
      scenario.setFlag(node.unlockSecretFlag);
      syncDiscovery();
    }
    worldInteractables.markConsumed(node);
    audio.playUi('door');
    refreshPlayerBadge();
    notifyReact();
    showToast(
      `⚙ Rầm!! Đã mở cơ quan — lối vào 【${node.unlockSecretName || 'Mật thất ẩn'}】 đã hiện ra!${res.leveledUp ? ` · Cơ quan lên cấp ${res.level}!` : ''}`,
      4200,
    );
    return;
  }
  if (node.kind === 'pickup' || node.kind === 'offering') {
    const isOffering = node.kind === 'offering';
    if (node.rewardSilver > 0) player.addSilver(node.rewardSilver);
    const pool = shopCatalog.filter((it) => it.type === 'consumable' || it.category === 'material');
    const picked = pool.length > 0 ? pool[Math.abs(node.a * 7 + node.b * 13) % pool.length] : null;
    if (picked) player.addItem(picked.id, 1);
    if (isOffering) {
      heroProfile.addVirtue('etiquette', -3);
    } else {
      lifeSkills.recordActivity('ls_explore', 25);
    }
    worldInteractables.markConsumed(node);
    audio.playUi('click');
    refreshPlayerBadge();
    notifyReact();
    showToast(
      isOffering
        ? `🍡 Đã nhặt đồ cúng 【${node.rewardItemName}】 (+${node.rewardSilver} Bạc${picked ? `, ${picked.name}` : ''}) · Lễ Tiết -3`
        : `🎒 Đã nhặt 【${node.rewardItemName}】 (+${node.rewardSilver} Bạc${picked ? `, nhận ${picked.name}` : ''})`,
      3400,
    );
    return;
  }

  // Fallback Gathering: mine, chop, herb, fish, bug
  if (!adminMode.enabled && !heroProfile.spendStamina(node.staminaCost)) {
    showToast(`Thể lực không đủ (cần ${node.staminaCost}) — hãy tìm giường ngủ nghỉ!`);
    return;
  }
  timeSystem.advanceShichen(node.hoursCost);
  const skillId = node.skillId ?? 'ls_mining';
  const res = lifeSkills.recordActivity(skillId, 55);
  const silverGain = node.rewardSilver + res.level * 6;
  player.addSilver(silverGain);
  const dropPool = shopCatalog.filter((it) => it.type === 'consumable' || it.category === 'material');
  const picked = dropPool.length > 0 ? dropPool[(res.count + node.a) % dropPool.length] : null;
  if (picked) player.addItem(picked.id, 1);

  worldInteractables.markConsumed(node);
  audio.playUi('forge');
  syncResidents();
  refreshPlayerBadge();
  notifyReact();
  showToast(
    `✦ ${node.label}: +${silverGain} Bạc${picked ? `, nhận 【${picked.name}】` : ''} · +55 EXP nghề${res.leveledUp ? ` · ★ LÊN CẤP ${res.level}!` : ''}`,
    3400,
  );
}

function walkAndInteractNode(node: WorldInteractable): void {
  if (!collision || node.consumed) return;
  const distSq = (hero.a - node.a) ** 2 + (hero.b - node.b) ** 2;
  if (distSq <= 6.5) {
    hero.clearPath();
    pendingInteractNode = null;
    handleWorldInteractable(node);
    return;
  }
  const path = findPath(collision, hero.a, hero.b, node.a, node.b, hero.ghost);
  if (path.length > 0) {
    pendingTalkNpc = null;
    pendingInteractNode = node;
    hero.setPath(path);
    if (!camera.following) camera.follow();
  } else {
    pendingInteractNode = null;
    showToast('Không thể đi tới vị trí đó', 1600);
  }
}

function computeOverworldTravelCost(fromMapId: string, toMapId: string): { hours: number; stamina: number } {
  if (adminMode.enabled || fromMapId === toMapId) return { hours: 0, stamina: 0 };
  const fromReg = worldMapUI.findRegionForMap(fromMapId);
  const toReg = worldMapUI.findRegionForMap(toMapId);
  if (fromReg !== toReg) return { hours: 4, stamina: 16 };
  return { hours: 2, stamina: 8 };
}

function enterGateway(gw: MapData['gateways'][number]): void {
  if (!gw || gw.targetMapId === '0') return;
  if (isMapLocked(gw.targetMapId)) {
    const rule = getSecretRule(gw.targetMapId);
    showToast(`🔒 ${rule?.name ?? 'Mật thất ẩn'} chưa mở khóa! ${rule?.hint ?? ''}`, 3800);
    return;
  }
  if (/^100[0-7]$/.test(gw.targetMapId) && currentMap) {
    audio.playUi('door');
    worldMapUI.openOverworld(gw.targetMapId, currentMap.id);
    return;
  }
  const targetExists = mapsIndex.some((m) => m.id === gw.targetMapId);
  if (targetExists) {
    audio.playUi('door');
    const explicit: [number, number] | undefined =
      gw.targetX !== 0 || gw.targetY !== 0 ? [gw.targetX, gw.targetY] : undefined;
    void openMap(gw.targetMapId, explicit, currentMap?.id);
  } else if (currentMap) {
    worldMapUI.openOverworld(worldMapUI.findRegionForMap(currentMap.id), currentMap.id);
    showToast(`Cổng dẫn ra Khu Vực Lớn (${gw.targetMapId}) — chọn điểm đến!`, 2600);
  }
}

const dialogueUI = new DialogueUI(relations, {
  getNpcStoryCount: (npc) => (npc.uid ? storyEngine.getNpcStoryIds(npc.uid).length : 0),
  isMerchant: (npc) => isMerchantNpc(npc),
  isCarriageDriver: (npc) => isCarriageDriverNpc(npc),
  canBarter: (npc) => !npc.id.startsWith('resident_') && !npc.isWildBeast,
  canBond: (npc) => !npc.id.startsWith('resident_') && relations.getFavor(npc.id, npc.initialFavor) >= 40,
  isFactionRep: (npc) =>
    Boolean(npc.factionId && npc.factionId > 0) ||
    /chưởng môn|bang chủ|tông chủ|môn chủ|trưởng lão|tổng quản|đại sư/i.test(`${npc.name} ${npc.title}`),
  isAuctionHost: (npc) =>
    /châu bảo|đấu giá|dạ ma|phường chủ/i.test(`${npc.name} ${npc.title}`) ||
    currentMap?.id === '20100' && /chủ/i.test(npc.title) && /lâu/i.test(npc.title),
  isGambler: (npc) => /sòng bạc|tài xỉu|bài cửu|đánh bạc|đổ phường|trang chủ/i.test(`${npc.name} ${npc.title}`),
  isRiddleHost: (npc) => /hoa đăng|đố chữ|tú tài|văn nhân|thư sinh|học sĩ/i.test(`${npc.name} ${npc.title}`),
  isCompetitionHost: (npc) => /lôi đài|tỷ võ|võ quán|chủ khảo|trọng tài/i.test(`${npc.name} ${npc.title}`),
  isStealthActive: () => hero.stealth,
  getCarriageRoutes: () =>
    catalogs.npcServices.carriageDestinations.map((r) => ({
      mapId: r.mapId,
      name: r.name,
      fare: r.fare,
      hours: r.hours,
      region: r.region,
      unlocked:
        adminMode.enabled ||
        (!r.requiresFief && r.fare <= 50) ||
        (r.requiresFief ? dlcSystem.fiefUnlocked : worldDiscovery.isLocationVisible(r.mapId, currentMap?.id)),
    })),
  onCarriageTravel: (route) => {
    if (player.silver < route.fare && !adminMode.enabled) {
      showToast(`Không đủ ${route.fare} Bạc để thuê xe ngựa tới ${route.name}!`);
      return;
    }
    if (!adminMode.enabled) player.addSilver(-route.fare);
    timeSystem.advanceShichen(route.hours);
    const ls = lifeSkills.recordActivity('ls_map', 35);
    audio.playUi('door');
    refreshPlayerBadge();
    notifyReact();
    showToast(
      `🐎 Thuê xe ngựa tới ${route.name} (-${route.fare} Bạc, ${route.hours} canh giờ)${ls.leveledUp ? ` · Thức đồ lên cấp ${ls.level}!` : ''}`,
      3000,
    );
    if (currentMap?.id === '1100' && route.mapId !== '1100' && route.mapId !== '1301' && route.mapId !== '1400') {
      scenario.setFlag('left_nameless_village');
      syncDiscovery();
    }
    void openMap(route.mapId, undefined, currentMap?.id);
  },
  onFlag: (flag) => {
    scenario.setFlag(flag);
    syncDiscovery();
    notifyReact();
  },
  onFavorChanged: (npc, delta, total) => {
    npcManager.refreshRelationColors(relations);
    const sign = delta > 0 ? `+${delta}` : `${delta}`;
    const rank = relations.getRank(total);
    showToast(`Hảo cảm ${npc.name} ${sign} (${total} · ${rank.label})`, 2600);
  },
  onAction: (npc, action) => {
    if (action === 'story') {
      const ctx: StoryEvaluationContext = {
        ...buildStoryEvalContext(),
        talkingNpcUid: npc.uid ?? currentTalkingNpcUid ?? null,
      };
      void (async () => {
        const pending = await storyEngine.getPendingNpcStories(npc.uid, ctx);
        const entry = pending[0];
        if (entry && !storyDirector.isActive) {
          storyEngine.markStarted(entry.graph, timeSystem.day);
          storyDirector.begin();
          notifyReact();
          window.dispatchEvent(
            new CustomEvent('wuxia-play-story', {
              detail: { graph: entry.graph, initialNodeId: entry.initialNodeId },
            }),
          );
        } else {
          showToast(`${npc.name} hiện không có sự kiện cốt truyện mới.`);
        }
      })();
      return;
    }
    if (action === 'trade') {
      lifeSkills.recordActivity('ls_eloquence', 15);
      window.dispatchEvent(new CustomEvent('game-panel', { detail: 'shop' }));
      return;
    }
    if (action === 'barter') {
      const prof = calendar.getNpcProfile(npc.uid ?? npc.name);
      const npcItems = (prof?.npcInventory ?? [])
        .map((e) => {
          const item = player.getItem(e.itemId) ?? player.getItemByRawName(e.name);
          return item ? { item, qty: e.qty } : null;
        })
        .filter((x): x is { item: ItemDef; qty: number } => Boolean(x));
      if (npcItems.length === 0) {
        for (const it of shopCatalog.slice(0, 6)) npcItems.push({ item: it, qty: 1 });
      }
      openReactPanel('faction', {
        factionTab: 'barter',
        barterNpc: {
          npcName: npc.name,
          favor: relations.getFavor(npc.id),
          favTags: npc.faction ? [npc.faction] : [],
          npcItems,
        },
      });
      return;
    }
    if (action === 'faction') {
      openReactPanel('faction', { factionTab: 'faction' });
      return;
    }
    if (action === 'bonds') {
      openReactPanel('bonds', { bondTab: 'bonds' });
      return;
    }
    if (action === 'auction') {
      openReactPanel('auction', { auctionMapId: currentMap?.id });
      return;
    }
    if (action === 'gamble') {
      openReactPanel('gambling', { gamblingMode: 'sicbo' });
      return;
    }
    if (action === 'riddle') {
      openReactPanel('riddle', { riddleNpcId: npc.uid });
      return;
    }
    if (action === 'competition') {
      openReactPanel('competition', {});
      return;
    }
    if (action === 'gift') {
      window.dispatchEvent(new CustomEvent('wuxia-open-gift', { detail: npc }));
      return;
    }
    if (action === 'pacify') {
      if (player.silver < 100 && !adminMode.enabled) {
        showToast('Cần 100 Bạc để bồi thường hòa giải!');
        return;
      }
      if (!adminMode.enabled) player.addSilver(-100);
      relations.pacify(npc.id, npc.factionId);
      npcManager.refreshRelationColors(relations);
      dialogueUI.close();
      refreshPlayerBadge();
      notifyReact();
      showToast(`🕊 Đã nộp 100 Bạc hòa giải với ${npc.name} (Hảo cảm trở về Sơ giao).`, 3000);
      return;
    }
    if (action === 'attack') {
      openNpcBattle(npc, 'hostile');
      return;
    }
    if (action === 'ambush') {
      const sp = npcManager.spawned.find((n) => n.def.id === npc.id);
      const behind = sp ? npcManager.isHeroBehindNpc(sp, hero.x, hero.y) : false;
      lifeSkills.recordActivity('ls_ambush', 60);
      heroProfile.addVirtue('righteousness', -4);
      openNpcBattle(npc, behind || hero.stealth ? 'ambush' : 'hostile');
      return;
    }
    if (action === 'pickpocket') {
      const sp = npcManager.spawned.find((n) => n.def.id === npc.id);
      const behind = sp ? npcManager.isHeroBehindNpc(sp, hero.x, hero.y) : false;
      const prof = calendar.getNpcProfile(npc.uid ?? npc.name);
      const stealNpc: StealTargetNpc = {
        id: npc.id,
        uid: npc.uid,
        name: npc.name,
        portraitId: npc.portraitId,
        silver: prof?.silver ?? 120,
        npcInventory: prof?.npcInventory ?? [],
      };
      window.dispatchEvent(
        new CustomEvent('wuxia-open-steal', {
          detail: {
            npc: stealNpc,
            stealSkillLevel: lifeSkills.getLevel('ls_steal'),
            isBehind: behind,
            isStealth: hero.stealth,
            perception: prof?.stats?.int ?? 5,
          },
        }),
      );
      return;
    }
    if (action === 'acupoint') {
      if (!adminMode.enabled && !heroProfile.spendStamina(6)) {
        showToast('Thể lực không đủ (cần 6) để Điểm huyệt!');
        return;
      }
      const sp = npcManager.spawned.find((n) => n.def.id === npc.id);
      const behind = sp ? npcManager.isHeroBehindNpc(sp, hero.x, hero.y) : false;
      const lv = lifeSkills.getLevel('ls_acupoint');
      const ok = adminMode.enabled || Math.random() * 100 <= Math.min(95, 45 + lv * 12 + (behind ? 25 : 0));
      const st = lifeSkills.recordActivity('ls_acupoint', 50);
      if (ok) {
        npcManager.stunNpc(npc.id, 24);
        npcManager.refreshRelationColors(relations);
        audio.playUi('click');
        notifyReact();
        showToast(`👆 Điểm huyệt ${npc.name} thành công! Bất động 24 giây${st.leveledUp ? ` · Điểm huyệt lên cấp ${st.level}!` : ''}`, 3200);
      } else {
        const nextFav = relations.addFavor(npc.id, -25);
        npcManager.refreshRelationColors(relations);
        showToast(`❗ Điểm huyệt ${npc.name} thất bại! Hảo cảm -25 (${nextFav})`, 3200);
      }
      return;
    }
    if (action === 'poison') {
      window.dispatchEvent(
        new CustomEvent('wuxia-open-poison', {
          detail: { id: npc.id, name: npc.name, portraitId: npc.portraitId },
        }),
      );
      return;
    }
    if (action === 'consult') {
      if (!heroProfile.spendStamina(10)) {
        showToast('Thể lực không đủ (cần 10) — hãy ngủ nghỉ tại giường!');
        return;
      }
      const favor = relations.getFavor(npc.id);
      if (favor >= 60) {
        const candidate = kungfu.catalog.find((k) => (kungfu.levels[k.id] ?? 0) === 0 && k.rarity <= 3);
        if (candidate && kungfu.learnKungfu(candidate.id).ok) {
          heroProfile.addVirtue('wisdom', 2);
          audio.playUi('win');
          refreshPlayerBadge();
          notifyReact();
          showToast(`📜 ${npc.name} truyền thụ bí kỹ 【${candidate.name}】 (Tầng 1)!`, 3600);
          return;
        }
      }
      const mRes = kungfu.gainCombatExp(85);
      if (mRes.daoPointGained > 0) heroProfile.daoPoints += mRes.daoPointGained;
      player.addExp(35);
      heroProfile.addVirtue('wisdom', 1);
      refreshPlayerBadge();
      notifyReact();
      showToast(
        `📜 Thỉnh giáo ${npc.name}: +85 Kinh nghiệm Thực chiến${mRes.leveledKfName ? ` · 【${mRes.leveledKfName}】 lên tầng ${mRes.newTier}!` : ''} (Hảo cảm ≥ 60 sẽ được truyền thụ bí kỹ mới!)`,
        3200,
      );
    } else if (action === 'spar') {
      openNpcBattle(npc, 'spar');
    } else if (action === 'invite') {
      void toggleStoryCompanion(npc);
    }
  },
  onClose: () => {
    currentTalkingNpcUid = null;
    npcManager.stopTalking();
    keys.clear();
  },
});

const worldMapUI = new WorldMapUI({
  getHeroPortrait: () => player.charId,
  getHeroNormalizedPos: () => {
    if (!collision) return null;
    const { minA, maxA, minB, maxB } = collision.bounds;
    const spanA = Math.max(1, maxA - minA);
    const spanB = Math.max(1, maxB - minB);
    // Isometric grid (a, b) projects diagonally onto illustrated area map
    const u = (hero.a - minA) / spanA;
    const v = (hero.b - minB) / spanB;
    const xPct = Math.max(8, Math.min(92, (0.5 + (u - v) * 0.44) * 100));
    const yPct = Math.max(10, Math.min(90, (0.14 + (u + v) * 0.38) * 100));
    return { xPct, yPct };
  },
  isDlcEnabled: (dlcId) => dlcSystem.isEnabled(dlcId),
  isMapLocked: (mapId, mapName) => isMapLocked(mapId, mapName),
  getDiscovery: () => worldDiscovery,
  onDiscover: (name) => {
    syncDiscovery();
    showToast(`Đã khám phá ${name}`, 2200);
  },
  getTravelCost: (fromId, toId) => computeOverworldTravelCost(fromId, toId),
  onOpenPagoda: () => {
    audio.playUi('door');
    openReactPanel('pagoda');
  },
  getFowSummary: (mapId) => {
    const cnt = fowManager.getExploredCount(mapId);
    return cnt > 0 ? `Đã thám hiểm ${cnt} ô` : 'Sương mù chưa mở';
  },
  onTravel: (mapId, fromMapId, cost) => {
    if (mapId === '600') {
      audio.playUi('door');
      openReactPanel('pagoda');
      return;
    }
    const c = cost ?? computeOverworldTravelCost(currentMap?.id ?? '', mapId);
    if (c.stamina > 0 && !adminMode.enabled) {
      if (!heroProfile.spendStamina(c.stamina)) {
        showToast(`Thể lực không đủ để đi bộ (cần ${c.stamina} TL) — hãy ngủ nghỉ hoặc thuê Xa Phu!`, 3400);
        return;
      }
    }
    if (c.hours > 0) {
      timeSystem.advanceShichen(c.hours);
      lifeSkills.recordActivity('ls_map', 20);
    }
    audio.playUi('door');
    if (c.stamina > 0 || c.hours > 0) {
      showToast(`🧭 Lên đường (-${c.stamina} Thể lực · +${c.hours} canh giờ)`, 2400);
    }
    const originMapId = fromMapId ?? currentMap?.id;
    if (originMapId === '1100' && mapId !== '1100' && mapId !== '1301' && mapId !== '1400') {
      scenario.setFlag('left_nameless_village');
      syncDiscovery();
    }
    void openMap(mapId, undefined, originMapId);
  },
  onWalkToGate: (a, b) => {
    if (!collision) return;
    const path = findPath(collision, hero.a, hero.b, a, b, hero.ghost);
    if (path.length > 0) {
      pendingTalkNpc = null;
      hero.setPath(path);
      if (!camera.following) camera.follow();
      showToast('Đang tìm đường tới cổng...', 1800);
    } else {
      showToast('Không có đường đi tới cổng', 1500);
    }
  },
});

const relationsUI = new RelationsUI(relations, {
  onVisitNpc: (npc) => {
    if (currentMap?.id === npc.mapId) {
      walkAndTalk(npc);
    } else {
      void openMap(npc.mapId, [npc.a, npc.b + 1]);
    }
  },
  onGiftNpc: (npc) => {
    if (player.silver < 10) {
      showToast('Không đủ 10 Bạc để tặng quà!');
      return;
    }
    player.addSilver(-10);
    const next = relations.addFavor(npc.id, 12);
    heroProfile.addVirtue('etiquette', 2);
    npcManager.refreshRelationColors(relations);
    audio.playUi('click');
    refreshPlayerBadge();
    notifyReact();
    showToast(`Tặng quà cho ${npc.name}: +12 Hảo cảm (${next}), +2 Lễ Tiết`);
  },
  onToggleParty: npc => { void toggleStoryCompanion(npc); },
  onBondNpc: (npc) => {
    openReactPanel('bonds', { bondTab: 'bonds' });
    showToast(`Mở Kết Duyên · Kết Bái (${npc.name})`, 1800);
  },
  onRestoreRelation: (npc) => {
    openReactPanel('bonds', { bondTab: 'restore' });
    showToast(`Mở Giao Diện Hòa Giải (${npc.name})`, 1800);
  },
  onOpenBondsModal: () => {
    openReactPanel('bonds', { bondTab: 'bonds' });
  },
});

function getPartySummary(): PartyMemberSummary[] {
  const stats = getTotalHeroStats();
  const list: PartyMemberSummary[] = [
    {
      id: '__hero__',
      name: player.name,
      portraitId: player.charId,
      level: player.level,
      hp: stats.maxHp,
      mp: stats.maxMp,
      isHero: true,
      subtitle: player.traitName,
    },
  ];
  for (const id of heroProfile.partyIds) {
    const npc = allNpcs.find((n) => n.id === id);
    if (!npc) continue;
    const favor = relations.getFavor(id);
    list.push({
      id: npc.id,
      name: npc.name,
      portraitId: npc.portraitId,
      level: Math.max(1, player.level),
      hp: 180 + Math.max(0, favor) * 2,
      mp: 90 + Math.max(0, favor),
      subtitle: npc.title || 'Đồng đội',
    });
  }
  return list;
}

function refreshPlayerBadge(): void {
  const eff = getTotalHeroStats();
  heroCurrentHp = Math.min(eff.maxHp, Math.max(1, heroCurrentHp));
  heroCurrentMp = Math.min(eff.maxMp, Math.max(0, heroCurrentMp));
}

const books = manualLearning(player, kungfu, () => {
  const m = heroProfile.weaponMasteries;
  return { MP: getTotalHeroStats().maxMp, FIST:m.fist, SWD:m.sword, BLD:m.blade, LW:m.spear, SW:m.short,
    'Nhạc khí':m.music, 'lớn Cao Chuyên thuộc Trị': Math.max(...Object.values(m)) };
});
const manuals = { ...books, learn(itemId: string) {
  const skill = books.learn(itemId);
  if (!skill) return;
  audio.playUi('win');
  refreshPlayerBadge();
  notifyReact();
  showToast('Đã lĩnh ngộ ' + skill.name + ' · Tầng 1');
}};
const characterUI = new CharacterUI(player, {
  appraise: itemId => openReactPanel('faction', { factionTab:'authenticate', appraisalItemId:itemId }),
  manuals,
  stats: getTotalHeroStats,
  profile: heroProfile,
  getPartySummary,
  getTraits: () => catalogs.traits,
  onPlaySfx: (kind) => audio.playUi(kind),
  onToast: (msg) => showToast(msg, 2800),
  onStatsChanged: () => {
    refreshPlayerBadge();
    notifyReact();
  },
  onManualSave: () => {
    player.save(currentMap?.id, hero.a, hero.b);
  },
  onOpenAppearance: () => {
    window.dispatchEvent(new CustomEvent('game-panel', { detail: 'appearance' }));
  },
  onOpenPets: () => {
    openReactPanel('pets');
  },
  onResetAll: () => {
    player.reset();
    scenario.reset();
    heroProfile.reset();
    lifeSkills.reset();
    kungfu.reset();
    forge.reset();
    timeSystem.day = 1;
    storyEngine.reset();
    restoreEncounters(1);
    timeSystem.hour = 4;
    void hero.setAppearance(player.charId);
    lastSchedule = '';
    syncResidents();
    relations.reset(allNpcs);
    npcManager.refreshRelationColors(relations);
    refreshPlayerBadge();
    notifyReact();
  },
});

function getTotalHeroStats() {
  const eff = player.getEffectiveStats();
  const kf = kungfu.getTotalBonus();
  const fg = forge.getTotalBonus();
  const pf = heroProfile.getCombatBonus();
  const ff = dlcSystem.getTotalFiefBonus();
  return {
    maxHp: eff.maxHp + kf.maxHp + fg.maxHp + pf.maxHp + ff.maxHp,
    maxMp: eff.maxMp + kf.maxMp + fg.maxMp + pf.maxMp + ff.maxMp,
    atk: eff.atk + kf.atk + fg.atk + pf.atk + ff.atk,
    def: eff.def + kf.def + fg.def + pf.def + ff.def,
    spd: eff.spd + kf.spd + fg.spd + pf.spd + ff.spd,
  };
}

const progressKey = 'hero_wuxia_progress_v1';
function saveProgress(): void {
  try {
    localStorage.setItem(progressKey, JSON.stringify({
      npcMotion: npcManager.snapshot(),
      encounters: captureEncounters(),
      scenarioState: scenario.serialize(),
      flags: [...scenario.flags],
      endings: [...scenario.endings],
      day: timeSystem.day,
      hour: timeSystem.hour,
      profile: {
        ...heroProfile,
        partyIds: [...heroProfile.partyIds],
        ownedPets: [...heroProfile.ownedPets],
        completedBounties: [...heroProfile.completedBounties],
      },
      lifeXp: lifeSkills.xp,
      lifeCounts: lifeSkills.counts,
      kungfu: kungfu.levels,
    kfExp: kungfu.kfExp,
      martialExp: kungfu.martialExp,
      activeCultivateId: kungfu.activeCultivateId,
      equippedInternal: kungfu.equippedInternal,
      equippedExternals: kungfu.equippedExternals,
      points: [...kungfu.unlockedAcupoints],
      forge: forge.levels,
      fiefUnlocked: dlcSystem.fiefUnlocked,
      bountyState: bountyManager.exportSnapshot(),
      storySnapshot: storyEngine.exportSnapshot(),
      npcLocationOverrides: calendar?.exportLocationOverrides(),
      difficultyId: dlcSystem.difficultyId,
      customDiffIds: [...activeCustomDiffIds],
      customDiffScore: activeCustomDiffScore,
      consumedCategoryCounts: { ...player.consumedCategoryCounts },
      hiddenWeaponUses: player.hiddenWeaponUses,
    }));
  } catch { /* Browser storage can be unavailable. */ }
}

function loadProgress(): void {
  try {
    const raw = localStorage.getItem(progressKey);
    if (!raw) return;
    const data = JSON.parse(raw);
    resumeMotion = data.npcMotion ?? {};
    calendar?.clearLocationOverrides();
    if (data.npcLocationOverrides && typeof data.npcLocationOverrides === 'object') {
      calendar?.importLocationOverrides(data.npcLocationOverrides);
    }
    scenario.hydrate(data.scenarioState ?? { flags: data.flags, endings: data.endings });
    if (typeof data.day === 'number') timeSystem.day = data.day;
    if (typeof data.hour === 'number') timeSystem.hour = data.hour;
    restoreEncounters(timeSystem.day, data.encounters);
    if (data.profile) {
      Object.assign(heroProfile, data.profile, {
        partyIds: new Set(data.profile.partyIds ?? []),
        ownedPets: new Set(data.profile.ownedPets ?? []),
        completedBounties: new Set(data.profile.completedBounties ?? []),
      });
    }
    if (typeof data.difficultyId === 'string') dlcSystem.difficultyId = data.difficultyId;
    if (Array.isArray(data.customDiffIds)) activeCustomDiffIds = data.customDiffIds.map(String);
    if (typeof data.customDiffScore === 'number' && Number.isFinite(data.customDiffScore)) {
      activeCustomDiffScore = data.customDiffScore;
    }
    if (data.consumedCategoryCounts && typeof data.consumedCategoryCounts === 'object') {
      const cc = data.consumedCategoryCounts as { food?: number; poison?: number; wine?: number };
      player.consumedCategoryCounts = {
        food: typeof cc.food === 'number' && Number.isFinite(cc.food) ? Math.max(0, Math.floor(cc.food)) : player.consumedCategoryCounts.food,
        poison: typeof cc.poison === 'number' && Number.isFinite(cc.poison) ? Math.max(0, Math.floor(cc.poison)) : player.consumedCategoryCounts.poison,
        wine: typeof cc.wine === 'number' && Number.isFinite(cc.wine) ? Math.max(0, Math.floor(cc.wine)) : player.consumedCategoryCounts.wine,
      };
    }
    if (typeof data.hiddenWeaponUses === 'number' && Number.isFinite(data.hiddenWeaponUses)) {
      player.hiddenWeaponUses = Math.max(0, Math.floor(data.hiddenWeaponUses));
    }
    if (data.lifeXp) lifeSkills.xp = data.lifeXp;
    if (data.lifeCounts) lifeSkills.counts = data.lifeCounts;
    if (data.kungfu && Object.keys(data.kungfu).length > 0) kungfu.levels = data.kungfu;
    kungfu.kfExp = data.kfExp ?? {};
    if (typeof data.martialExp === 'number') kungfu.martialExp = data.martialExp;
    if (typeof data.activeCultivateId === 'string') kungfu.activeCultivateId = data.activeCultivateId;
    if (typeof data.equippedInternal === 'string') kungfu.equippedInternal = data.equippedInternal;
    if (Array.isArray(data.equippedExternals)) kungfu.equippedExternals = data.equippedExternals;
    if (Array.isArray(data.points)) kungfu.unlockedAcupoints = new Set(data.points);
    if (data.forge) forge.levels = data.forge;
    if (typeof data.fiefUnlocked === 'boolean') dlcSystem.fiefUnlocked = data.fiefUnlocked;
    bountyManager.reset();
    if (data.bountyState) bountyManager.importSnapshot(data.bountyState);
    if (data.storySnapshot) {
      storyEngine.importSnapshot(data.storySnapshot);
    } else {
      if (Array.isArray(data.completedStories)) storyEngine.completedStories = new Set(data.completedStories);
      if (Array.isArray(data.journalLogs)) storyEngine.journalLogs = data.journalLogs;
    }
  } catch { /* Continue with the player record if the companion save is corrupt. */ }
}

function buildAchievementSnapshot(): AchievementSnapshot {
  const eff = getTotalHeroStats();
  const kfSpd = kungfu.getTotalBonus().spd;
  const partyUids = new Set<string | number>();
  for (const id of heroProfile.partyIds) {
    partyUids.add(id);
    if (id.startsWith('npc_')) partyUids.add(id.slice(4));
    const npc = allNpcs.find((n) => n.id === id);
    if (npc?.uid) partyUids.add(npc.uid);
  }
  const bondedNpcUids = new Set<string | number>();
  for (const b of uiBonds.bonds) {
    bondedNpcUids.add(b.npcId);
    if (b.npcId.startsWith('npc_')) bondedNpcUids.add(b.npcId.slice(4));
    const npc = allNpcs.find((n) => n.id === b.npcId);
    if (npc?.uid) bondedNpcUids.add(npc.uid);
  }
  const relSnap = relations.snapshot();
  const npcFavors = Object.values(relSnap.favor ?? {});
  return {
    day: timeSystem.day,
    level: player.level,
    fame: heroProfile.fame,
    silver: player.silver,
    attrs: heroProfile.attrs,
    weaponMasteries: heroProfile.weaponMasteries,
    lifeSkills: {
      medicine: lifeSkills.getLevel('ls_medicine'),
      poison: lifeSkills.getLevel('ls_poison'),
      ambush: lifeSkills.getLevel('ls_ambush'),
    },
    totalSpd: eff.spd,
    kungfuSpd: kfSpd,
    hiddenWeaponUses: player.hiddenWeaponUses,
    flags: scenario.flags,
    endings: new Set<string>(scenario.endings),
    npcFavors,
    partyUids,
    difficultyId: dlcSystem.difficultyId,
    difficultyScore: activeCustomDiffScore,
    customDiffCount: activeCustomDiffIds.length,
    consumedCategoryCounts: player.consumedCategoryCounts,
    bondedNpcUids,
    pagodaBestScore: pagodaManager.bestScore,
    swornCount: swornManager.sworn?.memberIds?.length ?? 0,
  };
}

function syncAchievementsNow(): void {
  if (!currentMap || handbookAchievements.length === 0) return;
  const { newlyUnlocked } = syncUnlockedAchievements(
    handbookAchievements,
    buildAchievementSnapshot(),
  );
  if (newlyUnlocked.length > 0 && !adminMode.enabled) {
    const names = newlyUnlocked.map((a) => a.name).filter(Boolean).slice(0, 2).join(', ');
    if (names) {
      showToast(`🏆 Đạt thành tựu mới: ${names}${newlyUnlocked.length > 2 ? ` (+${newlyUnlocked.length - 2})` : ''}!`, 3200);
    }
  }
}

function notifyReact(): void {
  if (currentMap) {
    syncAchievementsNow();
    saveProgress();
  }
  window.dispatchEvent(new CustomEvent('wuxia-state-updated'));
}

function buildFullSaveSlotV2(slotId: number): FullSaveSlotV2 {
  return {
    version: 2,
    slotId,
    savedAt: new Date().toLocaleString('vi-VN'),
    heroName: player.name,
    charId: player.charId,
    mapId: currentMap?.id ?? player.lastMapId,
    mapName: currentMap?.name ?? 'Vô Danh Tiểu Thôn',
    level: player.level,
    silver: player.silver,
    day: timeSystem.day,
    shichenIndex: timeSystem.hour,
    npcMotion: npcManager.snapshot(),
    encounters: captureEncounters(),
    suspendedNodes: scenario.getAllSuspendedNodes(),
    lifeCounts: { ...lifeSkills.counts },
    fiefUnlocked: dlcSystem.fiefUnlocked,
    player: {
      name: player.name,
      charId: player.charId,
      traitName: player.traitName,
      level: player.level,
      exp: player.exp,
      silver: player.silver,
      baseStats: player.baseStats,
      equipment: player.equipment,
      inventory: player.inventory,
      completedConditions: Array.from(player.completedConditions),
      claimedQuests: Array.from(player.claimedQuests),
      lastMapId: currentMap?.id ?? player.lastMapId,
      lastA: Math.round(hero.a),
      lastB: Math.round(hero.b),
      consumedCategoryCounts: { ...player.consumedCategoryCounts },
      hiddenWeaponUses: player.hiddenWeaponUses,
    },
    relations: relations.snapshot(),
    profile: {
      ...heroProfile,
      partyIds: [...heroProfile.partyIds],
      ownedPets: [...heroProfile.ownedPets],
      completedBounties: [...heroProfile.completedBounties],
      gender: heroGender,
      isAdmin: adminMode.enabled,
      customDiffIds: [...activeCustomDiffIds],
      customDiffScore: activeCustomDiffScore,
      consumedCategoryCounts: { ...player.consumedCategoryCounts },
      hiddenWeaponUses: player.hiddenWeaponUses,
      difficultyId: dlcSystem.difficultyId,
      difficultyName: dlcSystem.difficultyName,
      expMult: dlcSystem.expMult,
      enemyMult: dlcSystem.enemyMult,
      fiefShared: dlcSystem.fiefShared,
    },
    lifeXp: { ...lifeSkills.xp },
    kungfu: { ...kungfu.levels },
    kfExp: { ...kungfu.kfExp },
    martialExp: kungfu.martialExp,
    activeCultivateId: kungfu.activeCultivateId,
    equippedInternal: kungfu.equippedInternal,
    equippedExternals: [...kungfu.equippedExternals],
    acupoints: Array.from(kungfu.unlockedAcupoints),
    forgeLevels: { ...forge.levels },
    storyFlags: Array.from(scenario.flags),
    endings: Array.from(scenario.endings),
    tagNums: Object.fromEntries(scenario.tagNums),
    activeTimers: [...scenario.activeTimers.values()] as unknown as Array<Record<string, unknown>>,
    worldMutations: structuredClone(worldMutations),
    pagoda: pagodaManager.exportState() as unknown as FullSaveSlotV2['pagoda'],
    bonds: uiBonds.exportState() as unknown as Record<string, unknown>,
    sworn: (swornManager.sworn ? { ...swornManager.sworn } : {}) as Record<string, unknown>,
    factions: factionManager.exportState() as unknown as Record<string, unknown>,
    customKungfu: structuredClone(dynamicKungfuManager.customKungfus) as unknown as unknown[],
    tailoredItems: structuredClone(savedTailoredItems),
    platformSettings: {
      mods: modManager.mods,
      npcLocationOverrides: calendar?.exportLocationOverrides() ?? {},
    },
    petStates: structuredClone(heroProfile.petStates) as Record<string, unknown>,
    fiefGarrison: { garrison: fiefSharedData.garrison, caretakers: fiefSharedData.caretakers } as Record<string, unknown>,
    bountyState: bountyManager.exportSnapshot() as unknown as Record<string, unknown>,
    storySnapshot: storyEngine.exportSnapshot() as unknown as Record<string, unknown>,
    discovery: worldDiscovery.exportSnapshot() as unknown as Record<string, unknown>,
    fowRevealed: fowManager.exportState(),
    dlcEnabled: { ...dlcSystem.enabled },
    fiefLevels: { ...dlcSystem.fiefLevels },
    completedBounties: [...heroProfile.completedBounties],
    weather: { kind: weatherManager.weather, ticksLeft: 0 },
  };
}

function resetAllRunSubsystems(isAdmin = false): void {
  storyDirector.cleanup();
  keys.clear();
  playedCityVideos.clear();
  storyScheduler.pending = false;
  dynamicNewsLogs.length = 0;
  heroActiveBuffs.clear();
  killStanceActive = false;
  currentTalkingNpcUid = null;
  lastBattleResultCode = null;
  lastBattleVictoryResult = null;
  lastBattleEnemyNames = [];
  pendingBattleOutcomeCb = null;
  activeMiningInteractable = null;
  pendingInteractNode = null;
  pendingTalkNpc = null;
  sitManager.stopSit();
  meditationManager.stopMeditation();
  sitAccumSec = 0;
  hero.setStealth(false);
  fowManager.clear();
  weatherManager.setWeather('none', 0.8);
  worldMutations.blockedDoors = [];
  worldMutations.openedGateways = [];
  worldMutations.hiddenMisc = [];
  worldMutations.destroyedBuildings = [];
  worldMutations.movedBuildings = {};
  worldMutations.renamedNpcs = {};
  pagodaManager.coins = 0;
  pagodaManager.bestStage = 0;
  pagodaManager.bestScore = 0;
  pagodaManager.run = {
    active: false,
    difficulty: 0,
    currentFloor: 1,
    maxFloorCleared: 0,
    score: 0,
    chosenBuffs: [],
    pendingDraft: [],
    currentBattleId: null,
    currentBossBuffIds: [],
    isBossFloor: false,
  };
  pagodaManager.abandonRun();
  uiBonds.bonds = [];
  swornManager.sworn = null;
  factionManager.importState({});
  dynamicKungfuManager.customKungfus = [];
  kungfu.catalog = kungfu.catalog.filter((k) => !k.id.startsWith('custom_kf_'));
  savedTailoredItems = [];
  activeCustomDiffIds = [];
  activeCustomDiffScore = 0;
  heroGender = 1;
  adminMode.setEnabled(isAdmin);
  npcManager.resetPerception();
  calendar?.clearLocationOverrides();
}

function restoreFullSaveSlot(rawSlot: FullSaveSlot, sourceLabel?: string): void {
  const slot = migrateSaveSlot(rawSlot);
  resetAllRunSubsystems(false);
  if (calendar) allNpcs = calendar.directory(quarterOfDay(slot.shichenIndex));
  relations.reset(allNpcs);

  if (slot.player.name) player.name = slot.player.name;
  player.charId = !slot.player.charId || slot.player.charId === '126' ? '100' : slot.player.charId;
  player.traitName = slot.player.traitName ?? '';
  player.level = slot.player.level;
  player.exp = slot.player.exp;
  player.silver = slot.player.silver;
  player.baseStats = { ...slot.player.baseStats };
  player.equipment = { ...slot.player.equipment };
  player.inventory = structuredClone(slot.player.inventory);
  player.completedConditions = new Set(slot.player.completedConditions);
  player.claimedQuests = new Set(slot.player.claimedQuests);
  player.consumedCategoryCounts = { food: 0, poison: 0, wine: 0 };
  player.hiddenWeaponUses = 0;

  relations.restore(slot.relations);

  heroProfile.reset();
  let savedAdmin = false;
  if (slot.profile && typeof slot.profile === 'object') {
    const p = slot.profile as Record<string, unknown>;
    const {
      gender: savedGender,
      isAdmin: savedIsAdmin,
      customDiffIds: savedDiffIds,
      customDiffScore: savedDiffScore,
      consumedCategoryCounts: savedConsumedCounts,
      hiddenWeaponUses: savedHiddenWeaponUses,
      difficultyId: savedDiffId,
      difficultyName: savedDiffName,
      expMult: savedExpMult,
      enemyMult: savedEnemyMult,
      fiefShared: savedFiefShared,
      ...cleanProfile
    } = p;
    if (typeof savedGender === 'number' && Number.isFinite(savedGender)) heroGender = savedGender;
    savedAdmin = Boolean(savedIsAdmin);
    if (Array.isArray(savedDiffIds)) activeCustomDiffIds = savedDiffIds.map(String);
    if (typeof savedDiffScore === 'number' && Number.isFinite(savedDiffScore)) activeCustomDiffScore = savedDiffScore;
    if (savedConsumedCounts && typeof savedConsumedCounts === 'object') {
      const cc = savedConsumedCounts as { food?: number; poison?: number; wine?: number };
      player.consumedCategoryCounts = {
        food: typeof cc.food === 'number' && Number.isFinite(cc.food) ? Math.max(0, Math.floor(cc.food)) : 0,
        poison: typeof cc.poison === 'number' && Number.isFinite(cc.poison) ? Math.max(0, Math.floor(cc.poison)) : 0,
        wine: typeof cc.wine === 'number' && Number.isFinite(cc.wine) ? Math.max(0, Math.floor(cc.wine)) : 0,
      };
    }
    if (typeof savedHiddenWeaponUses === 'number' && Number.isFinite(savedHiddenWeaponUses)) {
      player.hiddenWeaponUses = Math.max(0, Math.floor(savedHiddenWeaponUses));
    }
    if (typeof savedDiffId === 'string') dlcSystem.difficultyId = savedDiffId;
    if (typeof savedDiffName === 'string') dlcSystem.difficultyName = savedDiffName;
    if (typeof savedExpMult === 'number' && Number.isFinite(savedExpMult)) dlcSystem.expMult = savedExpMult;
    if (typeof savedEnemyMult === 'number' && Number.isFinite(savedEnemyMult)) dlcSystem.enemyMult = savedEnemyMult;
    if (typeof savedFiefShared === 'boolean') dlcSystem.fiefShared = savedFiefShared;

    Object.assign(heroProfile, structuredClone(cleanProfile), {
      partyIds: new Set((p.partyIds as string[] | undefined) ?? []),
      ownedPets: new Set((p.ownedPets as string[] | undefined) ?? []),
      completedBounties: new Set((p.completedBounties as string[] | undefined) ?? []),
    });
  }
  heroProfile.setPetCatalog(catalogs.pets);
  if (slot.petStates && typeof slot.petStates === 'object') {
    Object.assign(heroProfile.petStates, structuredClone(slot.petStates));
  }
  if (Array.isArray(slot.completedBounties)) {
    for (const bid of slot.completedBounties) heroProfile.completedBounties.add(bid);
  }
  adminMode.setEnabled(savedAdmin);

  lifeSkills.reset();
  if (slot.lifeXp) lifeSkills.xp = { ...slot.lifeXp };
  if (slot.lifeCounts) lifeSkills.counts = { ...slot.lifeCounts };

  dlcSystem.fiefUnlocked = slot.fiefUnlocked ?? false;
  dlcSystem.fiefLevels =
    slot.fiefLevels && Object.keys(slot.fiefLevels).length > 0 ? { ...slot.fiefLevels } : { fief_1: 1 };
  dlcSystem.lastHarvestDay = 0;
  if (slot.dlcEnabled) Object.assign(dlcSystem.enabled, slot.dlcEnabled);

  if (Array.isArray(slot.customKungfu)) {
    dynamicKungfuManager.customKungfus = structuredClone(
      slot.customKungfu,
    ) as typeof dynamicKungfuManager.customKungfus;
    for (const rec of dynamicKungfuManager.customKungfus) {
      if (rec && typeof rec.id === 'string' && !kungfu.catalog.some((k) => k.id === rec.id)) {
        const srcA = kungfu.getKungfu(rec.templateIds?.[0] ?? '');
        const srcB = kungfu.getKungfu(rec.templateIds?.[1] ?? '');
        kungfu.catalog.push({
          id: rec.id,
          name: rec.name,
          category: rec.category ?? 'external',
          rarity: Math.min(4, Math.max(srcA?.rarity ?? 1, srcB?.rarity ?? 1) + 1),
          desc: rec.desc ?? '',
          maxLevel: 10,
          baseCost: 120,
          outerType: srcA?.outerType || srcB?.outerType || 'Tự sáng',
          bonusPerLevel: rec.bonus ?? {},
        });
      }
    }
  }
  kungfu.levels = { ...slot.kungfu };
  kungfu.kfExp = { ...slot.kfExp };
  kungfu.martialExp = slot.martialExp ?? 0;
  kungfu.activeCultivateId = slot.activeCultivateId ?? slot.equippedInternal ?? '';
  kungfu.equippedInternal = slot.equippedInternal ?? '';
  kungfu.equippedExternals = [...(slot.equippedExternals ?? [])];
  kungfu.unlockedAcupoints = new Set(slot.acupoints);
  forge.levels = { ...slot.forgeLevels };
  savedTailoredItems = Array.isArray(slot.tailoredItems) ? structuredClone(slot.tailoredItems) : [];

  scenario.hydrate({
    flags: slot.storyFlags,
    endings: slot.endings,
    tagNums: slot.tagNums,
    activeTimers: slot.activeTimers as unknown as ReturnType<typeof scenario.serialize>['activeTimers'],
    suspendedNodes: slot.suspendedNodes,
  });

  if (slot.worldMutations) Object.assign(worldMutations, structuredClone(slot.worldMutations));
  if (slot.pagoda) pagodaManager.importState(slot.pagoda as unknown as Record<string, unknown>);
  if (Array.isArray(slot.bonds)) {
    uiBonds.importState(slot.bonds as Array<{ npcId: string; bondType: number; day: number }>);
  }
  swornManager.sworn =
    slot.sworn && 'groupName' in slot.sworn
      ? (structuredClone(slot.sworn) as unknown as typeof swornManager.sworn)
      : null;

  const station = (slot.fiefGarrison ?? {}) as Partial<Pick<FiefSharedData, 'garrison' | 'caretakers'>>;
  fiefSharedData.garrison = structuredClone(station.garrison ?? {});
  fiefSharedData.caretakers = structuredClone(station.caretakers ?? {});
  factionManager.importState((slot.factions as Record<string, unknown>) ?? {});

  bountyManager.reset();
  if (slot.bountyState && 'activeTasks' in slot.bountyState) {
    bountyManager.importSnapshot(
      slot.bountyState as unknown as Parameters<typeof bountyManager.importSnapshot>[0],
    );
  }
  worldMapUI.walker.reset();
  restoreEncounters(slot.day, slot.encounters);

  storyEngine.reset();
  if (slot.storySnapshot) {
    storyEngine.importSnapshot(slot.storySnapshot as Parameters<typeof storyEngine.importSnapshot>[0]);
  }
  if (slot.fowRevealed) fowManager.importState(slot.fowRevealed);
  worldDiscovery.reset();
  if (slot.discovery) {
    worldDiscovery.importSnapshot(slot.discovery as unknown as Parameters<typeof worldDiscovery.importSnapshot>[0]);
  }

  const wKind = slot.weather?.kind;
  weatherManager.setWeather(
    wKind === 'rain' || wKind === 'snow' || wKind === 'mist' ? wKind : 'none',
    0.75,
  );

  timeSystem.day = slot.day;
  timeSystem.hour = slot.shichenIndex;
  const ps = slot.platformSettings as Record<string, unknown> | undefined;
  if (calendar && ps && typeof ps.npcLocationOverrides === 'object' && ps.npcLocationOverrides && !Array.isArray(ps.npcLocationOverrides)) {
    calendar.importLocationOverrides(
      ps.npcLocationOverrides as Record<string, { mapId: string; a: number; b: number; dir?: number }>,
    );
  }
  if (calendar) allNpcs = calendar.directory(quarterOfDay(timeSystem.hour));
  resumeMotion = slot.npcMotion ?? {};

  const restoredEff = getTotalHeroStats();
  heroCurrentHp = restoredEff.maxHp;
  heroCurrentMp = restoredEff.maxMp;

  syncDiscovery();
  refreshPlayerBadge();
  notifyReact();
  void hero
    .setAppearance(player.charId)
    .then(() => openMap(slot.mapId, [slot.player.lastA ?? 65, slot.player.lastB ?? 65]));
  showToast(
    sourceLabel ? `Đã tải từ ${sourceLabel}: ${slot.heroName}` : `Đã tải Ô #${slot.slotId}: ${slot.heroName}`,
    2800,
  );
}

async function saveToIndexedSlot(slotId: number): Promise<void> {
  player.save(currentMap?.id, hero.a, hero.b);
  await putSaveSlot(buildFullSaveSlotV2(slotId));
}

const combatUI = new CombatUI(
  audio,
  () => ({ ...getTotalHeroStats(), name: player.name, charId: player.charId }),
  (res) => {
    lastBattleVictoryResult = res;
    const levelsGained = player.addExp(res.rewardExp);
    const martialGain = Math.max(90, Math.round(res.rewardExp * 1.5));
    const mRes = kungfu.gainCombatExp(martialGain);
    if (mRes.daoPointGained > 0) {
      heroProfile.daoPoints += mRes.daoPointGained;
    }
    player.addSilver(res.rewardSilver);
    player.markCondition('win_encounter', res.encounterId);
    const wasFiefOpen = dlcSystem.fiefUnlocked;
    scenario.setFlag(`won_${res.encounterId}`);
    if (res.encounterId === 'sword_master_duel') {
      scenario.unlockEnding('chapter1_swordmaster');
    }
    // Award BattleField loots & obstacle drops
    for (const drop of res.brokenObstacleDrops ?? []) {
      // Broken obstacle silver is included in rewardSilver.
      if (drop.itemId) player.addItem(drop.itemId, 1);
    }
    for (const lootKey of res.loots ?? []) {
      const it = player.getItem(lootKey) ?? player.getItemByRawName(lootKey);
      if (it) player.addItem(it.id, 1);
    }
    // Advance BountyHunterManager kill/capture/battle objectives
    const mapIdNow = currentMap?.id ?? '1100';
    if (activeBattleNpc) {
      bountyManager.onEnemyDefeated(activeBattleNpc.uid ?? activeBattleNpc.id, mapIdNow, activeBattleNpc.name);
    }
    for (const ename of lastBattleEnemyNames) {
      bountyManager.onEnemyDefeated(ename, mapIdNow, ename);
    }
    if (res.encounterName) {
      bountyManager.onEnemyDefeated(res.encounterId, mapIdNow, res.encounterName);
    }
    // Remove defeated wild beast / hostile bandit from the map until tomorrow + drop real item loot!
    let dropTxt = '';
    if (activeBattleNpc && !res.encounterId.startsWith('npc_spar_')) {
      subduedToday.add(activeBattleNpc.id);
      for (const member of activeBattlePack) {
        subduedToday.add(member.id);
        if (member.isWildBeast || (member.isBandit && !member.uid)) defeatedEnemiesToday.add(member.id);
      }
    }
    if (activeBattleNpc && (activeBattleNpc.isWildBeast || (activeBattleNpc.isBandit && !activeBattleNpc.uid))) {
      defeatedEnemiesToday.add(activeBattleNpc.id);
      const dropPool = shopCatalog.filter((it) => it.type === 'consumable' || it.category === 'material');
      const loot = dropPool.length > 0 ? dropPool[Math.floor(Math.random() * dropPool.length)] : null;
      if (loot) {
        player.addItem(loot.id, 1);
        dropTxt = `, rơi 【${loot.name}】`;
      }
    }
    if (activeBattleNpc && (defeatedEnemiesToday.has(activeBattleNpc.id) ||
        activeBattlePack.some(n => defeatedEnemiesToday.has(n.id)))) syncResidents(true);
    activeBattleNpc = null;
    activeBattlePack = [];
    npcManager.setAggroGrace(4.0);
    syncDiscovery();
    refreshPlayerBadge();
    notifyReact();
    let msg = `Thắng ${res.encounterName}! +${res.rewardExp} EXP · +${martialGain} Thực chiến · +${res.rewardSilver} bạc${dropTxt}`;
    if (levelsGained > 0) msg += ` · LÊN CẤP ${player.level}! (+${levelsGained} Điểm Võ Đạo)`;
    if (mRes.leveledKfName) msg += ` · 【${mRes.leveledKfName}】 tầng ${mRes.newTier}!`;
    if (mRes.daoPointGained > 0) msg += ` · ★ Đại thành tầng 10 (+${mRes.daoPointGained} Điểm Võ Đạo)!`;
    if (!wasFiefOpen && dlcSystem.fiefUnlocked) msg += ' · 🏡 ĐÃ MỞ KHÓA VÔ DANH GIA VIÊN!';
    if (res.encounterId === 'sword_master_duel') msg += ' · ★ Mở khóa Kết cục Chương I!';
    showToast(msg, 4200);
  },
  (reason) => {
    keys.clear();
    hero.container.visible = true;
    npcManager.setCombatHiddenNpcs(new Set());
    lastBattleResultCode = reason === 'victory' ? 0 : reason === 'defeat' ? 1 : 3;
    if (activeBattleNpc && (reason === 'defeat' || reason === 'flee' || reason === 'manual')) subduedToday.add(activeBattleNpc.id);
    activeBattleNpc = null;
    activeBattlePack = [];
    storyEngine.lastBattleResult = lastBattleResultCode;
    hostileAggroCooldown = 6;
    npcManager.setAggroGrace(5.5);
    const cb = pendingBattleOutcomeCb;
    const victoryRes = lastBattleVictoryResult;
    pendingBattleOutcomeCb = null;
    lastBattleVictoryResult = null;
    lastBattleEnemyNames = [];

    if (reason === 'defeat') {
      heroProfile.stamina = Math.max(0, heroProfile.stamina - 15);
      heroProfile.mood = Math.max(0, heroProfile.mood - 10);
      timeSystem.advanceShichen(2);
      const safeMap = scenario.flags.has('visited_1100') ? '1100' : '1301';
      showToast('🩸 Trọng thương bại trận — bạn được đưa về nơi an toàn tĩnh dưỡng!', 4200);
      refreshPlayerBadge();
      notifyReact();
      if (!cb && currentMap && currentMap.id !== safeMap) {
        void openMap(safeMap);
      }
    } else if (reason === 'flee') {
      showToast('🏃 Đã rút lui an toàn khỏi trận chiến! (Bật Lén lút [Q] để tránh bị phát hiện)', 3200);
    }

    if (cb) {
      const outcome: 'win' | 'lose' | 'escape' =
        reason === 'victory' ? 'win' : reason === 'defeat' ? 'lose' : 'escape';
      const meta = {
        condIndex: combatUI.engine.outcomeConditionIndex,
        hidden: combatUI.engine.outcomeHidden,
      };
      cb(outcome, victoryRes ?? undefined, meta);
    }
    saveProgress();
  },
);

const combatMapOverlay = new CombatMapOverlay(renderer, {
  onCellClick: (gx, gy) => {
    void combatUI.handleMapCellClick(gx, gy);
  },
  onCellHover: (gx, gy) => {
    combatUI.handleMapHover(gx, gy);
  },
});
combatUI.setOverlay(combatMapOverlay);
combatUI.setAnchorProvider(() => {
  if (!collision) return { originA: 0, originB: 0, blockedCells: new Set<string>() };
  return computeCombatAnchor(hero.a, hero.b, collision);
});

function isNonCombatModalOpen(): boolean {
  return (
    shellActive ||
    dialogueUI.isOpen ||
    worldMapUI.isOpen ||
    relationsUI.isOpen ||
    characterUI.isOpen
  );
}

function isModalOpen(): boolean {
  return isNonCombatModalOpen() || combatUI.isOpen;
}

function setLoading(show: boolean, title = '', detail = '', pct = 0): void {
  if (show) {
    loadingOverlay.classList.remove('hidden');
    if (title) loadingTitle.textContent = title;
    if (detail) loadingDetail.textContent = detail;
    loadingBarFill.style.width = `${pct}%`;
  } else {
    loadingBarFill.style.width = '100%';
    window.setTimeout(() => loadingOverlay.classList.add('hidden'), 180);
  }
}

let invitationPending = false;
async function toggleStoryCompanion(npc: NpcDef) {
  if (invitationPending || storyDirector.isActive) return;
  invitationPending = true;
  try {
    const leaving = heroProfile.partyIds.has(npc.id);
    if (!leaving && npc.uid) {
      const origin = currentMap;
      const fromDialogue = dialogueUI.isOpen;
      const entry = await storyEngine.invitationFor(npc.uid, buildStoryEvalContext());
      if (loadingMap || currentMap !== origin || storyDirector.isActive || combatUI.isOpen ||
          (fromDialogue && currentTalkingNpcUid !== npc.uid)) return;
      if (entry) {
        if (dialogueUI.isOpen) dialogueUI.close();
        if (relationsUI.isOpen) relationsUI.close();
        storyEngine.markStarted(entry.graph, timeSystem.day);
        storyDirector.begin();
        window.dispatchEvent(new CustomEvent('wuxia-play-story', { detail: entry }));
        return;
      }
    }
    if (!leaving && relations.getFavor(npc.id) < 25) {
      showToast('Bạn và ' + npc.name + ' chưa đủ thân thiết.');
      return;
    }
    const result = heroProfile.toggleParty(npc.id);
    if (result === 'joined' && npc.uid) scenario.setFlag('joined_before_' + npc.uid);
    showToast(result === 'full' ? 'Đội đã đủ người.' :
      npc.name + (result === 'joined' ? ' đã nhập đội.' : ' đã rời đội.'));
    syncResidents();
    notifyReact();
  } finally { invitationPending = false; }
}

npcManager.isBound = uid => !storyDirector.isActive && (currentMap?.id === '1301' || currentMap?.id === '5006') && captive(uid);
function captive(uid?: number): boolean {
  if (uid !== 10084 && uid !== 10092) return false;
  const luo = uid === 10084;
  const release = luo ? 'Role1-2-3' : 'Role1-2-4';
  if (storyEngine.completedStories.has(release) || scenario.flags.has(luo
    ? 'Role1-2-3 Thích Phóng Lạc Thiên Tuyết' : 'Role1-2-4 Thích Phóng Yến Tử Ổ đệ tử')) return false;
  return scenario.flags.has(`buff_${uid}_35`) || scenario.flags.has(luo ? 'Role1-1_kidnap_luo' : 'Role1-1_kidnap_yanzi');
}

function openNpcDialogue(npc: NpcDef): void {
  const actor = npc.uid;
  const originMap = currentMap;
  if ((actor === 10084 || actor === 10092) &&
      ((originMap?.id === '5006' && !storyEngine.completedStories.has('Role1-1')) ||
       (originMap?.id === '1301' && (captive(actor) || !storyEngine.completedStories.has('Role1-2'))))) {
    void storyEngine.getPendingNpcStories(actor, {...buildStoryEvalContext(), talkingNpcUid:actor}).then(entries => {
      if (currentMap !== originMap || storyDirector.isActive || combatUI.isOpen || loadingMap || isModalOpen()) return;
      const entry = entries.find(e => originMap.id === '5006' ? e.graph.id === 'Role1-1'
        : ['Role1-2', 'Role1-3', actor === 10084 ? 'Role1-2-3' : 'Role1-2-4'].includes(e.graph.id));
      if (!entry) return showToast(captive(actor) ? 'Nàng vẫn đang bị trói.' : 'Hãy đợi diễn biến tiếp theo.');
      storyEngine.markStarted(entry.graph, timeSystem.day);
      storyDirector.begin();
      notifyReact();
      window.dispatchEvent(new CustomEvent('wuxia-play-story', {detail: entry}));
    });
    return;
  }
  if (npc.isWildBeast) {
    if (npc.uid && !killStanceActive && !hero.stealth && storyEngine.getNpcStoryIds(npc.uid).length) {
      const origin = currentMap;
      const uid = npc.uid;
      void storyEngine.getPendingNpcStories(uid, { ...buildStoryEvalContext(), talkingNpcUid: uid }).then(entries => {
        if (origin !== currentMap || loadingMap || storyDirector.isActive || isModalOpen()) return;
        const entry = entries.find(e => storyEngine.isDirectedStory(e.graph.id));
        if (!entry) { openNpcBattle(npc, 'hostile'); return; }
        storyEngine.markStarted(entry.graph, timeSystem.day);
        storyDirector.begin();
        window.dispatchEvent(new CustomEvent('wuxia-play-story', { detail: entry }));
      });
      return;
    }
    openNpcBattle(npc, hero.stealth ? 'ambush' : 'hostile');
    return;
  }
  if (killStanceActive) {
    openNpcBattle(npc, 'hostile');
    return;
  }
  currentTalkingNpcUid = npc.uid ?? null;
  player.markCondition('talk_npc', npc.id);
  scenario.setFlag(`talked_${npc.id}`);
  if (npc.uid) {
    const uid = npc.uid;
    const origin = currentMap;
    const metBefore = relations.hasMet(npc.id);
    void runHeadlessGraphsForCandidates(storyEngine.getNpcStoryIds(uid)).then(async () => {
      if (currentTalkingNpcUid !== uid || origin !== currentMap) return;
      const ctx = buildStoryEvalContext();
      const pending = await storyEngine.getPendingNpcStories(uid, { ...ctx, talkingNpcUid: uid,
        getNpcMet: id => id === uid ? metBefore : Boolean(ctx.getNpcMet?.(id)) });
      const entry = pending.find(e => storyEngine.isDirectedStory(e.graph.id));
      if (!entry || !dialogueUI.isOpen || currentTalkingNpcUid !== uid || currentMap !== origin ||
          storyDirector.isActive || combatUI.isOpen || shellActive || loadingMap) return;
      dialogueUI.close();
      storyEngine.markStarted(entry.graph, timeSystem.day);
      storyDirector.begin();
      notifyReact();
      window.dispatchEvent(new CustomEvent('wuxia-play-story', { detail: entry }));
    });
  }
  syncDiscovery();
  npcManager.faceHero(npc.id, hero.x);
  notifyReact();
  dialogueUI.open(npc);
}

function walkAndTalk(npcDef: NpcDef): void {
  const spawned = npcManager.spawned.find((n) => n.def.id === npcDef.id);
  if (!spawned || !collision) return;
  const distSq = (hero.a - spawned.a) ** 2 + (hero.b - spawned.b) ** 2;
  if (distSq <= 6.2) {
    hero.clearPath();
    pendingTalkNpc = null;
    openNpcDialogue(spawned.def);
    return;
  }
  const path = findPath(collision, hero.a, hero.b, spawned.a, spawned.b, hero.ghost);
  if (path.length > 0) {
    // Stop adjacent to NPC
    if (path.length > 1) path.pop();
    pendingTalkNpc = spawned;
    hero.setPath(path);
    if (!camera.following) camera.follow();
  } else {
    showToast("Không có đường tới " + spawned.def.name);
  }
}

function showSceneTitleBanner(mapId: string, mapName: string): void {
  const wrap = document.getElementById('scene-title-banner');
  const img = document.getElementById('scene-title-img') as HTMLImageElement | null;
  const txt = document.getElementById('scene-title-text');
  if (!wrap || !img || !txt) return;
  const bannerUrl = catalogs.titleBanners[mapId];
  if (bannerUrl) {
    img.src = bannerUrl;
    img.hidden = false;
    img.style.display = 'block';
    txt.hidden = true;
    txt.style.display = 'none';
  } else {
    img.removeAttribute('src');
    img.hidden = true;
    img.style.display = 'none';
    txt.hidden = false;
    txt.style.display = 'block';
    txt.textContent = mapName.replace(/\s*\(\d+\)\s*$/, '');
  }
  wrap.hidden = false;
  wrap.classList.remove('fade-out');
  window.clearTimeout(sceneBannerTimer);
  sceneBannerTimer = window.setTimeout(() => {
    wrap.classList.add('fade-out');
    sceneBannerTimer = window.setTimeout(() => { wrap.hidden = true; }, 450);
  }, 2100);
}

/**
 * Resolve exact entrance gateway spawn tile when transitioning between maps:
 * 1. Explicit non-(0,0) target coordinates inside map bounds -> nearest walkable cell.
 * 2. Reciprocal gateway in destination map pointing back to `fromMapId`.
 * 3. Main Overworld entrance gateway (targetMapId in 1000..1007).
 * 4. First enabled gateway (for interiors/rooms, always the front door!).
 * 5. Fallback to camera anchor / center.
 */
function resolveEntranceSpawn(
  mapData: MapData,
  grid: CollisionGrid,
  explicitSpawn?: [number, number],
  fromMapId?: string,
): [number, number] {
  const { minA, maxA, minB, maxB } = grid.bounds;
  const centerA = (minA + maxA) / 2;
  const centerB = (minB + maxB) / 2;

  const isInside = (a: number, b: number) =>
    a >= minA - 4 && a <= maxA + 4 && b >= minB - 4 && b <= maxB + 4;

  // Step 1 tile slightly inward from a boundary gate toward the walkable room interior
  const stepInward = (gx: number, gy: number): [number, number] => {
    const dx = Math.sign(centerA - gx);
    const dy = Math.sign(centerB - gy);
    const candidates: Array<[number, number]> = [
      [gx + dx, gy + dy],
      [gx + dx, gy],
      [gx, gy + dy],
      [gx, gy],
    ];
    for (const [ca, cb] of candidates) {
      if (grid.isWalkable(ca, cb)) return [ca, cb];
    }
    return grid.findNearestWalkable(gx + dx, gy + dy);
  };

  if (explicitSpawn) {
    const [ea, eb] = explicitSpawn;
    if ((ea !== 0 || eb !== 0) && isInside(ea, eb)) {
      return stepInward(ea, eb);
    }
  }

  const gates = mapData.gateways.filter((g) => g.enabled !== false);
  // Priority 1: Reciprocal gateway pointing back to fromMapId
  if (fromMapId) {
    const reciprocal = gates.find((g) => g.targetMapId === fromMapId);
    if (reciprocal) return stepInward(reciprocal.x, reciprocal.y);
  }
  // Priority 2: Main region exit gateway (1000..1007) — main village/city gate!
  const overworldGate = gates.find((g) => /^100[0-7]$/.test(g.targetMapId));
  if (overworldGate) return stepInward(overworldGate.x, overworldGate.y);

  // Priority 3: First enabled gateway (always the doorway for interiors/buildings!)
  if (gates.length > 0) return stepInward(gates[0].x, gates[0].y);

  if (mapData.camera?.noScrolling && mapData.camera.anchorTile) {
    return grid.findNearestWalkable(mapData.camera.anchorTile.x, mapData.camera.anchorTile.y);
  }
  return grid.findNearestWalkable(centerA, centerB);
}

async function openMap(mapId: string, spawnPoint?: [number, number], fromMapId?: string): Promise<void> {
  if (mapId === '600') {
    audio.playUi('door');
    openReactPanel('pagoda');
    return;
  }
  if (loadingMap) return;
  if (isMapLocked(mapId)) {
    const rule = getSecretRule(mapId);
    showToast(`🔒 ${rule?.name ?? 'Mật thất ẩn'} chưa mở khóa! ${rule?.hint ?? ''}`, 3800);
    return;
  }
  loadingMap = true;
  const prevMapId = fromMapId ?? currentMap?.id;
  const entry = mapsIndex.find((m) => m.id === mapId);
  setLoading(true, `Đang vào ${entry?.name ?? `Map ${mapId}`}`, 'Tải dữ liệu bản đồ JSON...', 5);

  try {
    const res = await fetch(`./data/maps/${mapId}.json`);
    if (!res.ok) {
      showToast(`Không tìm thấy dữ liệu map ${mapId} (HTTP ${res.status})`);
      return;
    }

    const mapData = (await res.json()) as MapData;
    const continuingScene = storyDirector.isActive;
    storyDirector.cleanup();
    if (continuingScene) storyDirector.begin();
    npcManager.clear(renderer.entityLayer);
    currentMap = mapData;
    collision = new CollisionGrid(mapData);
    if (minimapTitle) minimapTitle.textContent = mapData.name.replace(/\s*\(\d+\)\s*$/, '');
    const mmColor = document.getElementById('minimap-color-img') as HTMLImageElement | null;
    if (mmColor) {
      const cUrl = catalogs.colorMinimaps[mapId] || catalogs.areaMinimaps.hdImages[mapId];
      if (cUrl) {
        mmColor.src = cUrl;
        mmColor.hidden = false;
      } else {
        mmColor.hidden = true;
      }
    }
    hero.clearPath();
    pendingTalkNpc = null;

    await renderer.loadMap(mapData, offsets, collision, (pct, detail) => {
      setLoading(true, `Đang vào ${mapData.name}`, detail, pct);
    });
    renderer.setFowManager(fowManager, mapId);
    const regionId = worldMapUI.findRegionForMap(mapId);
    if (regionId) fowManager.revealRegion(regionId);

    const [sa, sb] = resolveEntranceSpawn(mapData, collision, spawnPoint, prevMapId);
    fowManager.revealAround(mapId, sa, sb, 7);
    hero.place(sa, sb, 1.35);
    lastStoryTileKey = `${mapId}:${Math.round(sa)},${Math.round(sb)}`;
    lastStoryNearestNpcId = '';
    accessible = collision.reachableFrom(sa, sb);
    lastSchedule = '';
    syncResidents();
    worldInteractables.populateForMap(mapData, collision, renderer.entityLayer, sa, sb);
    pendingInteractNode = null;
    activeMiningInteractable = null;
    scenario.setFlag(`visited_${mapId}`);
    worldDiscovery.recordVisit(mapId, regionId);
    syncDiscovery();
    lifeSkills.recordActivity('ls_explore', 15);
    audio.playBgmForMap(mapId, timeSystem.hour, getFameLevel(heroProfile.fame));
    player.save(mapId, sa, sb);
    notifyReact();
    void runPendingHeadlessChecks(false);

    // Play authentic city arrival MP4 cutscene (Day/Night) on first visit to major cities (20100..20500)
    let playedVideo = false;
    if (!playedCityVideos.has(mapId)) {
      const isNight = timeSystem.hour >= 9 || timeSystem.hour <= 2;
      const cityVid =
        catalogs.videoManifest.videos.find(
          (v) => v.trigger === 'city_enter' && v.mapId === mapId && v.time === (isNight ? 'night' : 'day'),
        ) ??
        catalogs.videoManifest.videos.find((v) => v.trigger === 'city_enter' && v.mapId === mapId);
      if (cityVid) {
        playedCityVideos.add(mapId);
        storyEngine.markVideoWatched(cityVid.id);
        playedVideo = true;
        window.dispatchEvent(new CustomEvent('wuxia-play-video', { detail: cityVid }));
      }
    }

    // Auto-trigger canonical & pending Unity StoryGraphs for ALL maps when conditions match
    const triggerMapStory = async () => {
      if (currentMap?.id !== mapId) return;
      await checkAndTriggerMapStories({ trigger: 'map_enter', onWorldMap: false });
    };
    if (playedVideo) {
      const onVidEnd = () => {
        window.removeEventListener('wuxia-video-ended', onVidEnd);
        window.setTimeout(() => void triggerMapStory(), 260);
      };
      window.addEventListener('wuxia-video-ended', onVidEnd);
    } else {
      window.setTimeout(() => void triggerMapStory(), 420);
    }

    camera.resize(renderer.app.screen.width, renderer.app.screen.height);
    camera.configure(mapData.camera, collision.bounds);
    const displayName = mapsIndex.find((m) => m.id === mapId)?.name ?? mapData.name;
    mapData.name = displayName;
    camera.snapToTarget(hero.a, hero.b, hero.x, hero.y);
    showSceneTitleBanner(mapId, displayName);

    // The opening owns the first frame. A clock/proximity poll can otherwise
    // occupy storyCheckInFlight when the one-shot map_enter fires.
    if (!continuingScene && (mapId === '5006' || mapId === '1301') && !playedVideo) {
      const id = mapId === '5006' ? 'Role1-1' : 'Role1-2';
      if (!storyEngine.completedStories.has(id) && !storyEngine.closedStories.has(id) &&
          !storyEngine.timedOutStories.has(id) && !storyEngine.pendingFight &&
          !storyEngine.getSuspendedNodeIds(id, scenario).length) {
        const graph = await storyEngine.getStoryGraph(id);
        const ctx = buildStoryEvalContext();
        if (graph && currentMap?.id === mapId && storyEngine.isGraphConditionMet(graph, ctx)) {
          const initialNodeId = storyEngine.resolveStoryEntryNodeId(graph, ctx);
          storyEngine.markStarted(graph, timeSystem.day);
          storyDirector.begin();
          window.dispatchEvent(new CustomEvent('wuxia-play-story', { detail: { graph, initialNodeId } }));
        }
      }
    }
  } catch (err) {
    console.error('openMap failed:', mapId, err);
    showToast(`Lỗi khi mở map ${mapId}: ${String(err)}`, 4000);
  } finally {
    loadingMap = false;
    setLoading(false);
    if (!storyDirector.isActive && !playedCityVideos.has(mapId)) requestCourtCheck();
  }
}

function toggleCollisionDebug(): void {
  debugCollision = !debugCollision;
  renderer.setDebugCollision(debugCollision);
  if (debugLegend) debugLegend.hidden = !debugCollision;
}

function toggleGhost(): void {
  hero.ghost = !hero.ghost;
  if (!hero.ghost && collision && !collision.isWalkable(hero.a, hero.b)) {
    const [sa, sb] = collision.findNearestWalkable(hero.a, hero.b);
    hero.place(sa, sb);
    showToast('Đã đưa nhân vật về ô đi được gần nhất');
  }
}

function interact(): void {
  // Prioritize nearby NPC conversation (or direct combat in Sát stance), then World Interactable, then Gateway
  if (npcManager.nearestNpc) {
    if (killStanceActive) {
      openNpcBattle(npcManager.nearestNpc.def, 'hostile');
    } else {
      openNpcDialogue(npcManager.nearestNpc.def);
    }
    return;
  }
  if (worldInteractables.nearest && !worldInteractables.nearest.consumed) {
    handleWorldInteractable(worldInteractables.nearest);
    return;
  }
  const gw = hero.nearestGateway;
  if (!gw) return;
  enterGateway(gw);
}

function bindEvents(): void {
  let wasOnRegion = '';
  const observer = new MutationObserver(() => {
    const regionOpen = worldMapUI.isRegionOpen ? worldMapUI.regionId : '';
    if (regionOpen && regionOpen !== wasOnRegion) {
      keys.clear();
      void runPendingHeadlessChecks(true).then(() => {
        if (worldMapUI.isRegionOpen && worldMapUI.regionId === regionOpen)
          return checkAndTriggerMapStories({ trigger: 'worldmap', onWorldMap: true });
      });
    }
    wasOnRegion = regionOpen;
    notifyReact();
  });
  for (const id of ['char-overlay', 'relations-overlay', 'worldmap-overlay', 'dialogue-overlay', 'combat-overlay']) {
    const el = document.getElementById(id);
    if (el) observer.observe(el, { attributes: true, attributeFilter: ['hidden', 'data-active'] });
  }

  document.getElementById('minimap-expand')?.addEventListener('click', () => {
    if (currentMap) worldMapUI.open(currentMap.id, 'area');
  });

  window.addEventListener('wuxia-story-ui-active', () => {
    if (worldMapUI.isOpen) worldMapUI.close();
  });

  window.addEventListener('resize', () => {
    camera.resize(renderer.app.screen.width, renderer.app.screen.height);
  });

  window.addEventListener('keydown', (e) => {
    if (shellActive) return;
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return;
    const k = e.key.toLowerCase();

    if (k === 'escape') {
      const mmWrap = document.getElementById('minimap-wrap');
      if (mmWrap) mmWrap.hidden = true;
      dialogueUI.close();
      worldMapUI.close();
      relationsUI.close();
      if (combatUI.isOpen) {
        const out = combatUI.engine.outcome;
        const reason =
          out === 'victory' ? 'victory' : out === 'defeat' ? 'defeat' : 'manual';
        combatUI.close(reason);
      }
      characterUI.close();
      return;
    }

    if (combatUI.isOpen) {
      if (combatUI.handleHotkey(k)) e.preventDefault();
      return;
    }

    if (k === 'i' && !dialogueUI.isOpen) {
      worldMapUI.close();
      relationsUI.close();
      characterUI.toggle();
      return;
    }

    if (k === 'm' && !dialogueUI.isOpen && currentMap) {
      relationsUI.close();
      worldMapUI.toggle(currentMap.id);
      return;
    }
    if (k === 'p' && !dialogueUI.isOpen) {
      worldMapUI.close();
      relationsUI.toggle(allNpcs);
      return;
    }

    if (isModalOpen()) return;

    if (['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright', 'shift'].includes(k)) {
      e.preventDefault();
      keys.add(k);
      pendingTalkNpc = null;
      if (!camera.following) {
        camera.follow();
      }
    }
    if (e.repeat) return;
    if (k === 'c') toggleCollisionDebug();
    if (k === 'g') toggleGhost();
    if (k === 'q') toggleStealthMode();
    if (k === 'z') toggleMeditationMode();
    if (k === 'f') {
      camera.follow();
    }
    if (k === 'r') camera.fitBounds();
    if (k === 'e') interact();
  });

  window.addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()));
  window.addEventListener('blur', () => keys.clear());

  gameRoot.addEventListener('contextmenu', (e) => {
    if (combatUI.isOpen && !isNonCombatModalOpen()) e.preventDefault();
  });
  gameRoot.addEventListener('pointerdown', (e) => {
    if (e.button === 2 && combatUI.isOpen && !isNonCombatModalOpen()) {
      e.preventDefault();
      if (dragStart) return;
      const cell = combatMapOverlay.pickScreenPoint(e.clientX, e.clientY, camera, gameRoot.getBoundingClientRect());
      if (cell) combatUI.handleMoveClick(cell[0], cell[1]);
      return;
    }
    if (e.button !== 0 || isNonCombatModalOpen()) return;
    dragStart = { x: e.clientX, y: e.clientY, moved: false };
    gameRoot.setPointerCapture(e.pointerId);
  });

  gameRoot.addEventListener('pointermove', (e) => {
    if (dragStart) {
      const dx = e.clientX - dragStart.x;
      const dy = e.clientY - dragStart.y;
      if (Math.hypot(dx, dy) > 6) dragStart.moved = true;
      if (dragStart.moved) {
        camera.panByScreenDelta(dx, dy);
        dragStart.x = e.clientX;
        dragStart.y = e.clientY;
      }
      return;
    }
    if (isNonCombatModalOpen()) return;
    const rect = gameRoot.getBoundingClientRect();
    if (combatUI.isOpen) {
      const cell = combatMapOverlay.pickScreenPoint(e.clientX, e.clientY, camera, rect);
      if (cell) combatUI.handleMapHover(cell[0], cell[1]);
      return;
    }
    if (collision) {
      const [wx, wy] = camera.screenToWorld(e.clientX - rect.left, e.clientY - rect.top);
      worldInteractables.setHoveredAtWorldPos(wx, wy);
    }
  });

  gameRoot.addEventListener('pointercancel', () => { dragStart = null; });
  gameRoot.addEventListener('pointerup', (e) => {
    if (!dragStart) return;
    const wasClick = !dragStart.moved;
    dragStart = null;
    if (!wasClick || !collision || isNonCombatModalOpen()) return;

    const rect = gameRoot.getBoundingClientRect();

    // Route map clicks directly to on-map isometric CombatUI without moving roaming hero
    if (combatUI.isOpen) {
      const cell = combatMapOverlay.pickScreenPoint(e.clientX, e.clientY, camera, rect);
      if (cell) void combatUI.handleMapCellClick(cell[0], cell[1]);
      return;
    }

    const [wx, wy] = camera.screenToWorld(e.clientX - rect.left, e.clientY - rect.top);

    // Check if player clicked on an NPC
    const clickedNpc = npcManager.findAtWorldPos(wx, wy);
    if (clickedNpc) {
      pendingInteractNode = null;
      walkAndTalk(clickedNpc.def);
      return;
    }

    // Check if player clicked on an interactive world object (Sleep bed, Mine, Chop, Herb, Fish, Bug, Chest)
    const clickedNode = worldInteractables.findAtWorldPos(wx, wy);
    if (clickedNode) {
      walkAndInteractNode(clickedNode);
      return;
    }

    pendingTalkNpc = null;
    pendingInteractNode = null;
    const [ta, tb] = worldToGrid(wx, wy);
    const path = findPath(collision, hero.a, hero.b, ta, tb, hero.ghost);
    if (path.length > 0) {
      hero.setPath(path);
      if (!camera.following) camera.follow();
    } else {
      showToast('Không tìm được đường đi tới vị trí đó', 1400);
    }
  });

  gameRoot.addEventListener(
    'wheel',
    (e) => {
      if (isNonCombatModalOpen()) return;
      e.preventDefault();
      const rect = gameRoot.getBoundingClientRect();
      const ox = e.clientX - rect.left - rect.width / 2;
      const oy = e.clientY - rect.top - rect.height / 2;
      camera.zoomAt(Math.exp(-e.deltaY * 0.0014), ox, oy);
    },
    { passive: false },
  );
}

async function bootstrap(): Promise<void> {
  try {
    setLoading(true, 'Khởi tạo PixiJS Engine...', 'Đang nạp cấu hình bản đồ, NPC & tuyến đường...', 5);
    await renderer.init(gameRoot);
    renderer.setMinimapCanvas(minimapCanvas);

    const [
      offRes, idxRes, routesRes, npcsRes, skillsRes, encRes, itemsRes, questsRes,
      i18nRes, introRes, animRes, clipsRes, portIdxRes, openingRes, calendarRes, bookRes,
      kfFullRes, acFullRes, trFullRes, facFullRes, recFullRes, petFullRes, btyFullRes, endFullRes, thumbRes, wmCityRes, bgmRes,
      owRegRes, areaMmRes, colMmRes, titleBanRes, dlcManRes, createRoleRes,
      achFullRes, npcServRes, vidManRes, animatorOverrides,
    ] = await Promise.all([
      fetch('./data/offsets.json'),
      fetch('./data/maps_index.json'),
      fetch('./data/routes.json'),
      fetch('./data/npcs.json'),
      fetch('./data/skills.json'),
      fetch('./data/encounters.json'),
      fetch('./data/items.json'),
      fetch('./data/quests.json'),
      fetch('./data/i18n/vi.json'),
      fetch('./data/intro_vi.json'),
      fetch('./data/characters_manifest.json'),
      fetch('./data/animation_clips_all.json'),
      fetch('./data/portrait_by_name.json'),
      fetch('./data/opening.json'),
      fetch('./data/npc_calendar.json'),
      fetch('./data/handbook.json'),
      fetch('./data/kungfu_full.json'),
      fetch('./data/acupoints_full.json'),
      fetch('./data/traits_full.json'),
      fetch('./data/factions_full.json'),
      fetch('./data/recipes_full.json'),
      fetch('./data/pets_full.json'),
      fetch('./data/bounties_full.json'),
      fetch('./data/endings_full.json'),
      fetch('./data/map_thumbnails.json'),
      fetch('./data/worldmap_cities.json'),
      fetch('./data/bgm_map.json'),
      fetch('./data/overworld_regions.json'),
      fetch('./data/area_minimaps.json'),
      fetch('./data/map_color_index.json'),
      fetch('./data/map_title_banners.json'),
      fetch('./data/dlc_manifest.json'),
      fetch('./data/create_role_data.json'),
      fetch('./data/achievements_full.json'),
      fetch('./data/npc_services.json'),
      fetch('./data/video_manifest.json'),
      fetch('./data/animator_overrides.json').then(r => r.ok ? r.json() : {}).catch(() => ({})),
    ]);
    await storyEngine.init();
    storyCompetitions = await loadCompetitions().catch(() => []);

    offsets = (await offRes.json()) as OffsetMap;
    mapsIndex = (await idxRes.json()) as MapIndexEntry[];
    routes = (await routesRes.json()) as RoutesGraph;
    allNpcs = (await npcsRes.json()) as NpcDef[];
    const skills = (await skillsRes.json()) as SkillDef[];
    allEncounters = (await encRes.json()) as EncounterDef[];
    allItems = (await itemsRes.json()) as ItemDef[];
    const quests = (await questsRes.json()) as QuestDef[];
    const i18nVi = (await i18nRes.json()) as Record<string, string>;
    const introCues = (await introRes.json()) as IntroCue[];
    const animManifest = (await animRes.json()) as CharactersManifest;
    const animClips = (await clipsRes.json()) as AnimationClipsMap;
    const portByName = (await portIdxRes.json()) as Record<string, string[]>;
    const bookData = (await bookRes.json()) as Handbook;
    handbookAchievements = bookData.achievements ?? [];

    catalogs = {
      kungfu: await kfFullRes.json(),
      acupoints: await acFullRes.json(),
      traits: await trFullRes.json(),
      factions: await facFullRes.json(),
      recipes: await recFullRes.json(),
      pets: await petFullRes.json(),
      bounties: await btyFullRes.json(),
      endings: await endFullRes.json(),
      thumbnails: await thumbRes.json(),
      worldCities: await wmCityRes.json(),
      overworldRegions: await owRegRes.json(),
      areaMinimaps: await areaMmRes.json(),
      colorMinimaps: await colMmRes.json(),
      titleBanners: await titleBanRes.json(),
      dlcManifest: await dlcManRes.json(),
      createRoleData: await createRoleRes.json(),
      achievementsFull: await achFullRes.json(),
      npcServices: await npcServRes.json(),
      videoManifest: await vidManRes.json(),
    };
    dlcSystem.setBuildings(catalogs.dlcManifest.fiefBuildings);
    const bgmData = (await bgmRes.json()) as BgmMapConfig;
    audio.setBgmMap(bgmData);
    audio.preload(['dianji1.wav', 'PageTurning.wav', 'guanbi1.wav', 'chuandaizhuangbei.wav', 'xiaohaoshiwu.wav', 'Forge1.wav', 'door.wav', 'Win.wav', 'Lose.wav']);

    setCharactersManifest(animManifest);
    setAnimationClips(animClips, animatorOverrides);
    setPortraitIndex(portByName);
    kungfu.init(catalogs.kungfu, catalogs.acupoints);
    heroProfile.setPetCatalog(catalogs.pets);
    const hasSave = player.hasSavedGame();

    calendar = new NpcCalendar(await calendarRes.json(), allNpcs);
    calendar.storyValues = scenario.tagNums;
    allNpcs = calendar.directory(quarterOfDay(timeSystem.hour));
    relationsUI.setCalendar(calendar, () => quarterOfDay(timeSystem.hour), () => heroProfile.partyIds);
    relations.init(allNpcs);
    player.init(allItems, quests);
    player.registerHandbookItems(bookData.items);

    await Promise.all([
      player.loadItemCatalog('./data/items_full.json'),
      loadCombatCatalogs('./data'),
      loadAuxiliaryCombatCatalogs('./data'),
      bountyManager.loadCatalog(),
      loadFlockConfigs().then((cfgs) => { flockManager = new FlockManager(cfgs); }).catch(() => {}),
      loadFactionsDataset().then((ds) => factionManager.setDataset(ds)).catch(() => {}),
      loadBondsConfig().then((cfg) => { uiBonds.setConfig(cfg); swornManager.setConfig(cfg); }).catch(() => {}),
      loadPagodaConfig().then((cfg) => pagodaManager.setConfig(cfg)).catch(() => {}),
      loadAuctionConfigs().then((venues) => auctionManager.setVenues(venues)).catch(() => {}),
      loadTutorials().then((entries) => tutorialManager.setEntries(entries)).catch(() => {}),
      fetch('./data/systems/fief_extended.json')
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => { if (d) fiefExtended = d as FiefExtendedConfig; })
        .catch(() => {}),
    ]);
    await calendar.loadFullNpcs('./data/npcs_full.json', (id) => player.getItem(id));
    allNpcs = calendar.directory(quarterOfDay(timeSystem.hour));
    relations.init(allNpcs);
    relationsUI.setCalendar(calendar, () => quarterOfDay(timeSystem.hour), () => heroProfile.partyIds);
    npcSexByUid.clear();
    for (const rec of calendar.getAllNpcRecords()) {
      if (rec.uid && typeof rec.sex === 'number') {
        npcSexByUid.set(rec.uid, rec.sex);
      }
    }
    renderer.setAtmosphere(weatherManager, flockManager);

    worldInteractables.setHooks({
      onOpenBountyBoard: (cityMapId) => {
        audio.playUi('click');
        openReactPanel('bounty_board', { bountyCityMapId: cityMapId });
      },
      onOpenGathering: (kind, node) => {
        audio.playUi('click');
        if (kind === 'mine') {
          activeMiningInteractable = node;
          openReactPanel('mining', { miningNodeId: node.id });
        } else {
          const session = buildGatheringSession(kind, node);
          window.dispatchEvent(new CustomEvent('wuxia-open-gathering', { detail: { session, node } }));
        }
      },
      onOpenLockpick: (node) => {
        audio.playUi('click');
        window.dispatchEvent(new CustomEvent('wuxia-open-lockpick', { detail: node }));
      },
      onOpenSleep: (node) => {
        audio.playUi('click');
        window.dispatchEvent(new CustomEvent('wuxia-open-sleep', { detail: node.label }));
      },
      onOpenCraft: (node) => {
        audio.playUi('click');
        window.dispatchEvent(new CustomEvent('game-panel', { detail: 'craft' }));
        showToast(`⚒ Đã mở bàn ${node.label}!`, 2000);
      },
    });

    storyDirector.setCallbacks({
      onBgm: (path, cmd, autoDefault) => {
        if (autoDefault && currentMap) audio.playBgmForMap(currentMap.id, timeSystem.hour, getFameLevel(heroProfile.fame));
        else if (path && cmd !== 0) audio.playBgmTrack(path);
      },
      onSfx: (path) => {
        if (path) audio.play(path, 0.55);
      },
      onMap: (mapId, x, y) => {
        void openMap(mapId, x || y ? [x, y] : undefined, currentMap?.id);
      },
      onOverworld: (worldMapId, areaId) => {
        worldMapUI.openOverworld(worldMapId || areaId || '1000', currentMap?.id ?? '1100');
      },
      onStealth: (on) => {
        hero.setStealth(on);
        notifyReact();
      },
      onPlayerVisible: (visible) => {
        hero.container.visible = visible;
      },
      onDoor: (doorId, open, forceLock) => {
        const blocked = !open || forceLock;
        collision?.setDoorBlocked(doorId, blocked);
        const key = `${currentMap?.id ?? ''}:${doorId}`;
        if (blocked && !worldMutations.blockedDoors.includes(key)) worldMutations.blockedDoors.push(key);
        else if (!blocked) worldMutations.blockedDoors = worldMutations.blockedDoors.filter((k) => k !== key);
      },
      onGateway: (saveId, show, x, y) => {
        if (!currentMap) return;
        const gw = currentMap.gateways.find((g) => g.saveId === saveId);
        if (gw) {
          gw.enabled = show;
          if (x !== 0 || y !== 0) {
            gw.x = x;
            gw.y = y;
          }
          const key = `${currentMap.id}:${saveId}`;
          if (show && !worldMutations.openedGateways.includes(key)) worldMutations.openedGateways.push(key);
        }
      },
      onMiscVisible: (_isBox, miscId, boxId, show) => {
        const key = `${currentMap?.id ?? ''}:${miscId}:${boxId}`;
        if (!show && !worldMutations.hiddenMisc.includes(key)) worldMutations.hiddenMisc.push(key);
        else if (show) worldMutations.hiddenMisc = worldMutations.hiddenMisc.filter((k) => k !== key);
      },
      onBuildingHp: (saveId, broken) => {
        const key = `${currentMap?.id ?? ''}:${saveId}`;
        if (broken && !worldMutations.destroyedBuildings.includes(key)) worldMutations.destroyedBuildings.push(key);
      },
      onBuildingMove: (saveId, x, y) => {
        worldMutations.movedBuildings[`${currentMap?.id ?? ''}:${saveId}`] = { x, y };
      },
      onLight: () => {
        notifyReact();
      },
      onHeadName: () => {
        notifyReact();
      },
      onRevertName: (uid, mode) => {
        if (scenario.recordNameReveal(uid, mode)) {
          const npc = findNpcByUid(uid);
          if (npc) relations.markMet(npc.id);
        }
        delete worldMutations.renamedNpcs[String(uid)];
        syncResidents(true);
      },
      onFlockScare: () => {
        flockManager.scareFlocks(hero.x, hero.y, 260);
      },
      onWeatherRain: (on, power) => {
        weatherManager.setWeather(on ? 'rain' : 'none', Math.max(0.25, Math.min(1, power || 0.75)));
      },
      onWeatherSnow: (on) => {
        weatherManager.setWeather(on ? 'snow' : 'none', 0.8);
      },
      onEndingUi: (pics, texts) => {
        const endingId = texts[0] || pics[0] || 'end001';
        scenario.unlockEnding(endingId);
        persistUnlockedEnding(endingId);
        syncAchievementsNow();
        window.dispatchEvent(new CustomEvent('wuxia-open-ending', { detail: { endingId } }));
      },
      onCameraScale: (ratio, fast) => {
        const target = camera.referenceZoom * Math.max(0.5, Math.min(2.2, ratio || 1));
        if (fast) {
          camera.zoom = target;
          storyDirector.cameraZoomTarget = null;
        } else {
          storyDirector.cameraZoomTarget = target;
        }
      },
      onSchedule: () => {
        syncResidents(true);
      },
      onJump: (_uid, mapId, x, y) => {
        if (mapId && mapId !== currentMap?.id) void openMap(mapId, [x, y], currentMap?.id);
        else {
          hero.place(x, y);
          camera.snapToTarget(hero.a, hero.b, hero.x, hero.y);
        }
      },
    });
    player.onLevelUp = (levelsGained) => {
      heroProfile.freeAttrPoints += levelsGained * 2;
      heroProfile.daoPoints += levelsGained;
    };

    // Build rich shop catalog: starter items + curated real equipment/consumables from handbook
    const extraShop: ItemDef[] = [];
    for (const h of bookData.items) {
      if (!h.image || h.price <= 0 || h.price > 1200) continue;
      if (h.category === 'equipment' || h.category === 'consumable') {
        const resolved = player.getItem(String(h.id));
        if (resolved && extraShop.length < 40) extraShop.push(resolved);
      }
    }
    shopCatalog = [...allItems, ...extraShop];

    if (hasSave) {
      loadProgress();
      try {
        const rawDisc = localStorage.getItem(DISCOVERY_STORAGE_KEY);
        if (rawDisc) worldDiscovery.importSnapshot(JSON.parse(rawDisc));
      } catch {
        // ignore
      }
      syncDiscovery();
    }
    player.onSaved = () => {
    bountyManager.syncDeliverProgress(player.inventory, id => player.getItem(id));
    saveProgress();
  };
    window.addEventListener('pagehide', () => {
      if (currentMap && player.hasSavedGame()) player.save(currentMap.id, hero.a, hero.b);
    });
    refreshPlayerBadge();
    worldMapUI.setData(
      mapsIndex,
      routes,
      catalogs.thumbnails,
      catalogs.overworldRegions,
      catalogs.areaMinimaps,
      catalogs.colorMinimaps,
    );
    combatUI.setData(skills, allEncounters);
    combatUI.setDynamicProviders(buildDynamicCombatSkills, buildCombatPartyAllies);
    combatUI.setBattleResourcesProvider({
      getBagItems: () =>
        player.inventory
          .map((entry) => {
            const it = player.getItem(entry.itemId);
            if (!it || entry.qty <= 0) return null;
            const parsed = parseItemCombatAction(it);
            if (!parsed && !it.useableInBattle && !it.isHiddenWeapon) return null;
            return {
              id: it.id,
              rawName: it.rawName,
              name: it.name,
              desc: it.desc,
              image: it.image,
              icon: it.icon,
              category: it.category,
              type: it.type,
              rarity: it.rarity,
              rarityTier: it.rarityTier,
              useableInBattle: Boolean(it.useableInBattle || parsed?.kind === 'consumable'),
              isHiddenWeapon: Boolean(it.isHiddenWeapon || parsed?.kind === 'hidden_weapon'),
              hidWepKungfu: it.hidWepKungfu,
              isPoison: it.isPoison,
              consumeEffect: it.consumeEffect,
              bonus: it.bonus,
              qty: entry.qty,
            };
          })
          .filter((x): x is NonNullable<typeof x> => Boolean(x)),
      onConsumeItem: (itemId, qty) => {
        player.recordConsumedItem(itemId, qty);
        player.removeItem(itemId, qty);
        refreshPlayerBadge();
        notifyReact();
      },
      getActivePet: () => {
        const pet = heroProfile.getActivePet();
        if (!pet) return null;
        const st = heroProfile.petStates[pet.id];
        if (st && st.hp <= 0) return null;
        const scale = st ? 1 + (st.level - 1) * 0.12 : 1;
        return {
          id: `pet_${pet.id}`,
          name: pet.name,
          sprite: `./assets/sprites/Z${pet.portraitId || '300'}_stand1_01.png`,
          maxHp: st?.maxHp ?? Math.round((85 + pet.hpBonus) * scale),
          maxMp: 40,
          atk: Math.round((22 + pet.atkBonus) * scale),
          def: Math.round(8 + (st?.level ?? 1) * 2),
          spd: 14 + Math.round(pet.speedBonus / 10),
          moveRange: 4,
          attackRange: 1,
          kind: 'pet',
        };
      },
      getSummonSpecs: () => {
        const specs: Array<{
          id: string;
          name: string;
          sprite: string;
          maxHp: number;
          maxMp?: number;
          atk: number;
          def: number;
          spd: number;
          kind?: 'pet' | 'beast' | 'clone' | 'reinforcement';
          durationTurns?: number;
        }> = [];
        for (const pid of heroProfile.ownedPets) {
          const pet = catalogs.pets.find((p) => p.id === pid);
          if (!pet) continue;
          const st = heroProfile.petStates[pid];
          if (st && st.hp <= 0) continue;
          specs.push({
            id: `pet_${pet.id}`,
            name: pet.name,
            sprite: `./assets/sprites/Z${pet.portraitId || '300'}_stand1_01.png`,
            maxHp: st?.maxHp ?? 85 + pet.hpBonus,
            maxMp: 40,
            atk: 20 + pet.atkBonus,
            def: 10,
            spd: 14 + Math.round(pet.speedBonus / 10),
            kind: 'pet',
          });
        }
        return specs;
      },
      getSwornIds: () => {
        const ids = new Set<string>(swornManager.sworn?.memberIds ?? []);
        for (const b of uiBonds.bonds) ids.add(b.npcId);
        return [...ids];
      },
      getHiddenWeaponMastery: () => heroProfile.weaponMasteries.short,
      getHeroAuras: () =>
        resolveAurasForKungfuLoadout(
          [kungfu.equippedInternal, ...kungfu.equippedExternals].filter(
            (id): id is string => Boolean(id),
          ),
        ),
      getHeroPassiveBonuses: () =>
        resolvePassiveKungfuBonuses(
          kungfu.catalog,
          Object.keys(kungfu.levels),
          kungfu.equippedInternal,
        ),
      getMeridianBonuses: () => resolvePassiveKungfuBonuses([], [], null, kungfu.unlockedAcupoints),
    });

    window.addEventListener('wuxia-screen-change', (ev) => {
      const detail = (ev as CustomEvent<{ screen: string; overlayOpen?: boolean } | string>).detail;
      if (typeof detail === 'string') {
        shellActive = detail !== 'playing';
      } else {
        shellActive = detail.screen !== 'playing' || Boolean(detail.overlayOpen);
      }
      if (shellActive) keys.clear();
      else if (storyScheduler.pending) requestCourtCheck();
      else if (currentMap?.id === '5006' && !storyEngine.completedStories.has('Role1-1') &&
          !storyEngine.pendingFight && !storyDirector.isActive && !loadingMap) {
        void checkAndTriggerMapStories({ trigger: 'map_enter' });
      }
    });

    bindEvents();
    setLoading(false);

    // Mount React flow: Title -> Character Create -> Intro (AfterCreatePlayer_vi.txt) -> Vô Danh Tiểu Thôn (1100)
    const gameTitle = i18nVi['16928714752'] || 'Đại Hiệp Lập Chí Truyện';
    mountReactShell({
      gameTitle,
      hasSave,
      introCues,
      opening: await openingRes.json(),
      calendar,
      book: bookData,
      catalogs,
      dlcSystem,
      storyEngine,
      isAdmin: () => adminMode.enabled,
      isFiefUnlocked: () => dlcSystem.isFiefUnlocked(scenario.flags, heroProfile.fame, adminMode.enabled),
      isStealth: () => hero.stealth,
      onToggleStealth: () => toggleStealthMode(),
      getNpcFavor: (npcId) => {
        const favor = relations.getFavor(npcId);
        const rank = relations.getRank(favor);
        return { favor, label: rank.label, color: rank.color };
      },
      onSleepHours: (hours) => {
        const prevDay = timeSystem.day;
        timeSystem.advanceShichen(hours);
        const dayChanged = timeSystem.day !== prevDay;
        const qNow = quarterOfDay(timeSystem.hour);
        worldInteractables.onDayChanged(timeSystem.day);
        heroProfile.stamina = Math.min(heroProfile.maxStamina, heroProfile.stamina + hours * 22);
        heroProfile.mood = Math.min(heroProfile.maxMood, heroProfile.mood + hours * 6);
        audio.playUi('consume');
        syncResidents();
        if (dayChanged) syncAchievementsNow();
        refreshPlayerBadge();
        notifyReact();
        showToast(`🛏 Ngủ ${hours} canh giờ: Thể lực ${heroProfile.stamina}/${heroProfile.maxStamina} · Tâm tình ${heroProfile.mood}/${heroProfile.maxMood}!`, 3200);
        // Repair old saves where Role1-3 is stuck in the wait hub (n4/n7/n21) with a missing activeTimer
        if (!storyEngine.isStoryEnded('Role1-3')) {
          const r13Susp = storyEngine.getSuspendedNodeIds('Role1-3', scenario);
          if (r13Susp.some((id) => id === 'n4' || id === 'n7' || id === 'n21') && !scenario.getTimer('Role1-3')) {
            if (hours >= 3) {
              storyEngine.suspendStory('Role1-3', ['n13'], scenario);
            } else {
              scenario.registerTimer('Role1-3', 'n13', Math.max(1, 24 - hours * 8), 0, timeSystem.day, qNow, false);
            }
          }
        }
        // Reset tick watermark so the next unblocked frame re-checks even if SleepModal is closing asynchronously
        lastTickQuarter = -1;
        lastTickDay = -1;
        const expiredTimers = scenario.checkExpiredTimers(timeSystem.day, qNow);
        if (expiredTimers.length > 0) {
          void handleExpiredStoryTimers(expiredTimers);
        } else {
          void runPendingHeadlessChecks(false);
          void checkAndTriggerMapStories({ trigger: 'shichen_tick', onWorldMap: false });
        }
      },
      onLockpickResult: (chest, success) => {
        if (!adminMode.enabled) heroProfile.spendStamina(chest.staminaCost);
        const mechRes = lifeSkills.recordActivity('ls_mechanism', success ? 65 : 25);
        if (!hero.stealth && (currentMap?.id === '1100' || Number(currentMap?.id ?? 0) >= 20000)) {
          // Lockpicking in public without Stealth upsets nearby residents!
          for (const n of npcManager.spawned) {
            if ((n.a - hero.a) ** 2 + (n.b - hero.b) ** 2 < 25) {
              relations.addFavor(n.def.id, -15);
            }
          }
          npcManager.refreshRelationColors(relations);
        }
        if (success) {
          const silverGain = chest.rewardSilver + (chest.lockLevel ?? 1) * 65;
          player.addSilver(silverGain);
          const gearPool = shopCatalog.filter((it) => it.type === 'equipment' || (it.rarityTier ?? 0) >= 1);
          const loot = gearPool.length > 0 ? gearPool[Math.floor(Math.random() * gearPool.length)] : null;
          if (loot) player.addItem(loot.id, 1);
          worldInteractables.markConsumed(chest);
          audio.playUi('win');
          refreshPlayerBadge();
          notifyReact();
          showToast(
            `🧰 Bẻ khóa thành công 【${chest.label}】! +${silverGain} Bạc${loot ? `, nhận 【${loot.name}】` : ''}${mechRes.leveledUp ? ` · Cơ quan lên cấp ${mechRes.level}!` : ''}`,
            3800,
          );
        } else {
          audio.playUi('lose');
          notifyReact();
        }
      },
      onGiveGiftItem: (npc, item, favorGain, affinity) => {
        if (!player.removeItem(item.id, 1)) return;
        const next = relations.addFavor(npc.id, favorGain);
        heroProfile.addVirtue('etiquette', affinity === 'love' ? 4 : 2);
        const sp = lifeSkills.recordActivity('ls_eloquence', affinity === 'love' ? 40 : 25);
        npcManager.refreshRelationColors(relations);
        audio.playUi('win');
        refreshPlayerBadge();
        notifyReact();
        const reactText =
          affinity === 'love'
            ? `"Đây chính là thứ ta yêu thích nhất! Đa tạ thiếu hiệp!"`
            : affinity === 'like'
              ? `"Món quà rất vừa ý, cảm tạ tấm lòng!"`
              : `"Đa tạ thiếu hiệp có lòng."`;
        showToast(
          `🎁 ${npc.name}: ${reactText} (+${favorGain} Hảo cảm → ${next}${sp.leveledUp ? ` · Khẩu tài Lv.${sp.level}` : ''})`,
          3600,
        );
      },
      getCurrentMapId: () => currentMap?.id ?? '1100',
      getPlayerName: () => player.name,
      getLevel: () => player.level,
      getLook: () => player.charId,
      changeLook: (id) => {
        player.charId = id;
        void hero.setAppearance(id);
        audio.playUi('equip');
        refreshPlayerBadge();
        player.save(currentMap?.id, hero.a, hero.b);
      },
      kungfu,
      forge,
      scenario,
      heroProfile,
      lifeSkills,
      getPartySummary,
      getItems: () => shopCatalog,
      getInventory: () => player.inventory,
      resolveItem: (id) => player.getItem(id),
      getQuests: () => player.getAllQuests(),
      isQuestReady: (q) => player.isQuestReady(q),
      isQuestClaimed: (id) => player.claimedQuests.has(id),
      getSilver: () => player.silver,
      isBusy: () => dialogueUI.isOpen || worldMapUI.isOpen || relationsUI.isOpen || combatUI.isOpen || characterUI.isOpen,
      getMuted: () => audio.muted,
      getBgmVolume: () => audio.bgmVolume,
      getSfxVolume: () => audio.sfxVolume,
      getTimeLabel: () => {
        const snap = timeSystem.getSnapshot();
        return {
          hour: timeSystem.hour,
          day: snap.day,
          name: snap.shichenName,
          label: `Ngày ${snap.day} · Giờ ${snap.shichenName}`,
          ambientColor: snap.ambientColor,
          ambientAlpha: snap.ambientAlpha,
        };
      },
      onStartNewGame: (profile) => {
        const isAdmin = Boolean(profile.isAdmin || isAdminSecretName(profile.name));
        resetAllRunSubsystems(isAdmin);
        activeCustomDiffIds = [...(profile.customDiffIds ?? [])];
        activeCustomDiffScore =
          typeof profile.customDiffScore === 'number'
            ? profile.customDiffScore
            : activeCustomDiffIds.length > 0
              ? Math.round(Math.max(0, (profile.customDiffMult ?? 1) - 1) * 200)
              : 0;
        storyEngine.reset();
        bountyManager.reset();
        worldMapUI.walker.reset();
        restoreEncounters(1);
        storyEngine.markVideoWatched('AfterCreatePlayer');
        timeSystem.day = 1;
        timeSystem.hour = 4;
        resumeMotion = {};
        if (calendar) allNpcs = calendar.directory(quarterOfDay(timeSystem.hour));
        player.reset();
        relations.reset(allNpcs);
        kungfu.reset(profile.weaponFocus);
        forge.reset();
        scenario.reset();
        heroProfile.reset();
        lifeSkills.reset();
        fiefSharedData.garrison = {};
        fiefSharedData.caretakers = {};
        if (!profile.fiefShared) {
          fiefSharedData.clear();
        } else {
          fiefSharedData.save();
        }
        dlcSystem.difficultyId = profile.difficultyId;
        dlcSystem.difficultyName = profile.difficultyName;
        dlcSystem.expMult = profile.expMult;
        dlcSystem.enemyMult = profile.enemyMult;
        dlcSystem.fiefShared = profile.fiefShared;
        dlcSystem.reset(isAdmin);
        heroProfile.attrs = { ...profile.attrs };
        heroProfile.weaponMasteries[profile.weaponFocus] += 25;
        for (const [wk, val] of Object.entries(profile.weaponBonuses ?? {})) {
          const key = wk as keyof typeof heroProfile.weaponMasteries;
          if (typeof val === 'number' && key in heroProfile.weaponMasteries) {
            heroProfile.weaponMasteries[key] += val;
          }
        }
        if (profile.traitIds.length > 0) {
          heroProfile.activeTraitIds = [...profile.traitIds];
        }
        worldDiscovery.reset(isAdmin);
        if (profile.difficultyId === 'diff100') {
          heroProfile.freeAttrPoints += 10;
          heroProfile.daoPoints += 5;
        }
        player.name = profile.name;
        player.charId = profile.charId;
        player.traitName = profile.traitName;
        player.silver += profile.bonusSilver;
        player.baseStats.maxHp += profile.bonus.maxHp ?? 0;
        player.baseStats.maxMp += profile.bonus.maxMp ?? 0;
        player.baseStats.atk += profile.bonus.atk ?? 0;
        player.baseStats.def += profile.bonus.def ?? 0;
        player.baseStats.spd += profile.bonus.spd ?? 0;
        const freshEff = getTotalHeroStats();
        heroCurrentHp = freshEff.maxHp;
        heroCurrentMp = freshEff.maxMp;

        if (isAdmin) applyAdminUnlocks();
        syncDiscovery();
        player.save('5006', 12, 12);
        refreshPlayerBadge();
        void hero.setAppearance(profile.charId);
        void openMap('5006');
      },
      onContinueGame: () => {
        const targetMap = mapsIndex.some((m) => m.id === player.lastMapId) ? player.lastMapId : '1100';
        void hero.setAppearance(player.charId);
        void openMap(targetMap, [player.lastA, player.lastB]);
      },
      onPerformLifeActivity: (skill) => {
        if (!heroProfile.spendStamina(skill.staminaCost)) {
          showToast('Không đủ Thể lực — hãy Nghỉ ngơi!');
          return;
        }
        const gainXp = 45 + lifeSkills.getLevel(skill.id) * 5;
        const res = lifeSkills.recordActivity(skill.id, gainXp);
        if (skill.silverReward) player.addSilver(skill.silverReward);
        audio.playUi('click');
        refreshPlayerBadge();
        notifyReact();
        showToast(
          `Thực hành 【${skill.activityLabel}】 (lần thứ ${res.count}) · +${gainXp} EXP${skill.silverReward ? `, +${skill.silverReward} Bạc` : ''}${res.leveledUp ? ` · ★ 【${skill.name}】 TĂNG LÊN CẤP ${res.level}!` : ''}`,
          2800,
        );
      },
      onRest: () => {
        heroProfile.rest();
        timeSystem.advanceShichen(2);
        audio.playUi('consume');
        syncResidents();
        notifyReact();
        showToast('Đã nghỉ ngơi 2 canh giờ: Hồi đầy Thể lực & +25 Tâm tình!');
      },
      onCultivateKungfu: (id) => {
        const res = kungfu.cultivateWithExp(id);
        if (res.ok) {
          if (res.daoPointGained > 0) heroProfile.daoPoints += res.daoPointGained;
          audio.playUi('win');
          refreshPlayerBadge();
          notifyReact();
          showToast(
            `Tu luyện thành công lên Tầng ${res.level}!${res.daoPointGained > 0 ? ` · ★ Đạt Đại Thành Tầng 10 (+${res.daoPointGained} Điểm Võ Đạo)!` : ''}`,
            3200,
          );
        } else {
          showToast('Chưa đủ Kinh nghiệm Thực chiến (hãy chiến đấu / luận bàn / làm nhiệm vụ để tích lũy)!');
        }
      },
      manuals,
  onAdminLearnKungfu: (id) => {
        if (!adminMode.enabled) return;
        if (kungfu.learnKungfu(id).ok) {
          audio.playUi('win');
          refreshPlayerBadge();
          notifyReact();
          showToast('👑 [Admin] Đã lĩnh ngộ võ công thành công!');
        }
      },
      onAdminUnlockAllKungfu: () => {
        if (!adminMode.enabled) return;
        kungfu.unlockAllAdmin();
        audio.playUi('win');
        refreshPlayerBadge();
        notifyReact();
        showToast(`👑 [Admin] Đã mở khóa toàn bộ ${kungfu.catalog.length} võ công ở Tầng 10!`);
      },
      onSetActiveCultivate: (id) => {
        if (kungfu.setActiveCultivate(id)) {
          audio.playUi('click');
          notifyReact();
          showToast('Đã đặt làm Võ công Đang tu luyện (tự nhận EXP sau mỗi trận đấu)!');
        }
      },
      onSetMainInternal: (id) => {
        if (kungfu.setMainInternal(id)) {
          audio.playUi('equip');
          refreshPlayerBadge();
          notifyReact();
          showToast('Đã chuyển Chủ Nội Công (hưởng cộng hưởng ×1.5)!');
        }
      },
      onToggleEquipExternal: (id) => {
        if (kungfu.toggleEquipExternal(id)) {
          audio.playUi('equip');
          notifyReact();
        } else {
          showToast('Tối đa trang bị 6 chiêu thức ngoại công!');
        }
      },
      onUnlockAcupointNode: (node) => {
        if (!kungfu.canUnlockNode(node)) {
          showToast('Cần đả thông huyệt vị tiền đề phía trước trước khi tiến sâu nhánh này!');
          return;
        }
        if (heroProfile.daoPoints < node.cost && !adminMode.enabled) {
          showToast(`Cần ${node.cost} Điểm Võ Đạo (hiện có ${heroProfile.daoPoints}).`);
          return;
        }
        if (kungfu.unlockAcupoint(node.id)) {
          if (!adminMode.enabled) heroProfile.daoPoints -= node.cost;
          audio.playUi('win');
          refreshPlayerBadge();
          notifyReact();
          showToast(`✦ Đả thông 【${node.name}】 thành công!`);
        }
      },
      onUnlockAllMeridiansAdmin: () => {
        if (!adminMode.enabled) return;
        kungfu.unlockAllAcupointsAdmin();
        audio.playUi('win');
        refreshPlayerBadge();
        notifyReact();
        showToast('👑 [Admin] Đã đả thông toàn bộ 84 huyệt vị Võ Đạo!');
      },
      onResetMeridians: () => {
        const refunded = kungfu.resetAcupoints();
        if (refunded > 0) {
          heroProfile.daoPoints += refunded;
          audio.playUi('click');
          refreshPlayerBadge();
          notifyReact();
          showToast(`Đã tẩy kinh mạch và hoàn trả +${refunded} Điểm Võ Đạo!`);
        }
      },
      onBuyItem: (item) => {
        if (player.silver < item.price) return;
        player.addSilver(-item.price);
        player.addItem(item.id, 1);
        const tr = lifeSkills.recordActivity('ls_commerce', 25);
        audio.playUi('click');
        refreshPlayerBadge();
        notifyReact();
        showToast(`Đã mua ${item.name}!${tr.leveledUp ? ` · Kinh thương lên cấp ${tr.level}!` : ''}`);
      },
      onSellItem: (itemId) => {
        const res = player.sellItem(itemId);
        if (res.sold) {
          const tr = lifeSkills.recordActivity('ls_commerce', 20);
          audio.playUi('click');
          refreshPlayerBadge();
          notifyReact();
          showToast(`Đã bán ${res.name} (+${res.gain} Bạc)!${tr.leveledUp ? ` · Kinh thương lên cấp ${tr.level}!` : ''}`);
        }
      },
      onForgeSlot: (slot, cost) => {
        if (player.silver < cost) return;
        if (forge.upgrade(slot)) {
          player.addSilver(-cost);
          const sm = lifeSkills.recordActivity('ls_weapon', 45);
          audio.playUi('forge');
          refreshPlayerBadge();
          notifyReact();
          showToast(`Cường hóa thành công +${forge.getLevel(slot)}!${sm.leveledUp ? ` · Đúc binh lên cấp ${sm.level}!` : ''}`);
        }
      },
      onCraftRecipe: (rec, skillId) => {
        if (player.silver < rec.costSilver) {
          showToast(`Không đủ ${rec.costSilver} Bạc để chế tạo 【${rec.name}】!`, 2600);
          return;
        }
        const requiredByKey = new Map<string, { name: string; qty: number; rawId: string }>();
        for (const ing of rec.ingredients ?? []) {
          if (!ing || ing.qty <= 0) continue;
          const resolved = player.getItem(ing.id) ?? (ing.name ? player.getItemByRawName(ing.name) : undefined);
          const key = resolved?.id ?? ing.id;
          const prev = requiredByKey.get(key);
          requiredByKey.set(key, {
            name: resolved?.name ?? ing.name ?? key,
            qty: (prev?.qty ?? 0) + ing.qty,
            rawId: ing.id,
          });
        }
        const missing: string[] = [];
        for (const [key, req] of requiredByKey.entries()) {
          const have =
            key !== req.rawId
              ? player.getItemQty(key) + player.getItemQty(req.rawId)
              : player.getItemQty(key);
          if (have < req.qty) {
            missing.push(`${req.name} (${have}/${req.qty})`);
          }
        }
        if (missing.length > 0) {
          showToast(`Thiếu nguyên liệu chế tạo 【${rec.name}】: ${missing.join(', ')}`, 3200);
          return;
        }
        player.addSilver(-rec.costSilver);
        for (const [key, req] of requiredByKey.entries()) {
          let rem = req.qty;
          const primaryQty = player.getItemQty(key);
          const takePrimary = Math.min(rem, primaryQty);
          if (takePrimary > 0) {
            player.removeItem(key, takePrimary);
            rem -= takePrimary;
          }
          if (rem > 0 && req.rawId !== key) {
            player.removeItem(req.rawId, rem);
          }
        }
        player.addItem(rec.itemId, 1);
        const res = lifeSkills.recordActivity(skillId, 65);
        audio.playUi('forge');
        refreshPlayerBadge();
        notifyReact();
        showToast(`Chế tạo thành công 【${rec.name}】! +65 EXP nghề${res.leveledUp ? ` · LÊN CẤP ${res.level}!` : ''}`);
      },
      onClaimQuest: (questId) => {
        const res = player.claimQuest(questId);
        if (res) {
          audio.playUi('win');
          let msg = `Hoàn thành nhiệm vụ! +${res.exp} EXP, +${res.silver} Bạc`;
          if (res.itemName) msg += `, nhận ${res.itemName}`;
          if (res.levelsGained > 0) msg += ` · LÊN CẤP ${player.level}!`;
          refreshPlayerBadge();
          notifyReact();
          showToast(msg, 3200);
        }
      },
      onCompleteBounty: (b) => {
        if (heroProfile.completedBounties.has(b.id)) return;
        const cityId = currentMap?.id || bountyManager.getTaskDef(b.id)?.cityMapId || '20100';
        if (!bountyManager.getActiveTasks().some((t) => t.taskId === b.id)) {
          bountyManager.acceptTask(b.id, cityId, timeSystem.day);
        }
        bountyManager.syncDeliverProgress(player.inventory, (id) => player.getItem(id));
        if (b.taskType === 'deliver') {
          const turnRes = bountyManager.turnInTask(b.id, cityId, player, heroProfile);
          if (turnRes.ok) {
            audio.playUi('win');
            refreshPlayerBadge();
            notifyReact();
            showToast(
              `Hoàn thành treo thưởng! +${turnRes.rewardSilver} Bạc · +${turnRes.rewardExp} EXP · +${turnRes.rewardFame} Danh vọng`,
              3200,
            );
            return;
          }
          openReactPanel('bounty_board', { bountyCityMapId: cityId });
          showToast(turnRes.reason || 'Hãy kiểm tra bảng Treo Thưởng Nha Môn để giao nộp vật tư!', 2800);
          return;
        }
        notifyReact();
        showToast(`Đã tiếp nhận truy nã 【${b.title}】!`, 2400);
      },
      onAdoptPet: (pet) => {
        if (player.silver < pet.cost) return;
        if (heroProfile.adoptPet(pet.id)) {
          player.addSilver(-pet.cost);
          audio.playUi('win');
          refreshPlayerBadge();
          notifyReact();
          showToast(`Thuần phục thành công 【${pet.name}】 (+${pet.speedBonus}% tốc chạy)!`);
        }
      },
      onSelectPet: (petId) => {
        heroProfile.setActivePet(petId);
        audio.playUi('equip');
        refreshPlayerBadge();
        notifyReact();
        const active = heroProfile.getActivePet();
        showToast(active ? `${active.name} đang xuất chiến & làm tọa kỵ!` : 'Đã thu hồi thú cưng.');
      },
      onUpgradeFief: (b, cost) => {
        if (player.silver < cost) return;
        if (dlcSystem.upgradeBuilding(b)) {
          player.addSilver(-cost);
          audio.playUi('forge');
          refreshPlayerBadge();
          notifyReact();
          showToast(`Đã nâng cấp 【${b.name}】 lên Lv.${dlcSystem.getBuildingLevel(b.id)}!`);
        }
      },
      onHarvestFief: () => {
        if (dlcSystem.lastHarvestDay >= timeSystem.day) return;
        dlcSystem.lastHarvestDay = timeSystem.day;
        const b = dlcSystem.getTotalFiefBonus();
        const silverGain = Math.max(50, b.dailySilver);
        player.addSilver(silverGain);
        heroProfile.rest();
        const daoGain = dlcSystem.getBuildingLevel('fief_6') > 0 ? 1 : 0;
        if (daoGain > 0) heroProfile.daoPoints += daoGain;
        audio.playUi('win');
        refreshPlayerBadge();
        notifyReact();
        showToast(`Thu hoạch Gia Viên Ngày ${timeSystem.day}: +${silverGain} Bạc, hồi đầy Thể lực${daoGain ? ', +1 Điểm Võ Đạo' : ''}!`, 3200);
      },
      onToggleDlc: (id) => {
        const next = dlcSystem.toggleDlc(id);
        audio.playUi('click');
        refreshPlayerBadge();
        notifyReact();
        showToast(`${id.toUpperCase()}: ${next ? 'Đã kích hoạt!' : 'Đã tạm tắt.'}`);
      },
      onTravel: (mapId) => {
        if (mapId === '600') {
          audio.playUi('door');
          openReactPanel('pagoda');
          return;
        }
        audio.playUi('door');
        void openMap(mapId, undefined, currentMap?.id);
      },
      onStartBattle: (encounterId) => {
        launchBattle(encounterId);
      },
      onPlayStoryGraph: (storyId) => {
        void playStoryById(storyId);
      },
      onStoryClosed: (closedId) => {
        storyDirector.cleanup();
        if (storyEngine.completedStories.has(closedId)) {
          scenario.cancelTimer(closedId);
          const completedBounties = bountyManager.onStoryCompleted(closedId);
          if (completedBounties.length > 0) {
            const title = bountyManager.getTaskDef(completedBounties[0].taskId)?.title ?? completedBounties[0].taskId;
            showToast(`📜 Nhiệm vụ treo thưởng 【${title}】 đã hoàn thành — hãy về Nha Môn nộp thưởng!`, 3400);
          }
        }
        if (storyEngine.isDirectedStory(closedId) && storyEngine.completedStories.has(closedId)
            && !scenario.hasEnding(closedId)) storyScheduler.pending = true;
        if (closedId === 'Role1-1' && storyEngine.getSuspendedNodeIds(closedId, scenario).includes('n198')) {
          window.setTimeout(() => {
            if (currentMap?.id === '5006') worldMapUI.openOverworld('1000', '5006');
          }, 0);
        }
        if (
          storyEngine.pendingFight?.storyId === closedId ||
          storyEngine.getSuspendedNodeIds(closedId, scenario).length > 0
        ) {
          notifyReact();
          return;
        }
        // Authentic seamless opening chain: after Role1-1 in Forest 5006 -> transition automatically to Phá Miếu (1301)!
        if (closedId === 'Role1-1' && (scenario.hasEnding(closedId) || scenario.flags.has('Role1-1 Hai không tướng giúp'))) {
          if (!scenario.hasEnding(closedId)) window.setTimeout(() => worldMapUI.openOverworld('1000', '5006'), 0);
          syncDiscovery();
          notifyReact();
          return;
        }
        if (closedId === 'Role1-1' && currentMap?.id === '5006') {
          if (
            !scenario.flags.has('Role1-1_temple_heal') &&
            !scenario.flags.has('Role1-1_kidnap_luo') &&
            !scenario.flags.has('Role1-1_kidnap_yanzi')
          ) {
            scenario.setFlag('Role1-1_temple_heal');
          }
          scenario.setFlag('prologue_temple_done');
          syncDiscovery();
          void openMap('1301', undefined, '5006');
          return;
        }
        // After Role1-2 / 1-2-3 / 1-2-4 in Phá Miếu (1301) -> auto-trigger Role1-3 (Đêm thứ nhất) or unlock exit!
        if ((closedId === 'Role1-2' || closedId === 'Role1-2-3' || closedId === 'Role1-2-4') && currentMap?.id === '1301') {
          syncDiscovery();
          notifyReact();
          window.setTimeout(() => {
            if (currentMap?.id === '1301') void checkAndTriggerMapStories({ trigger: 'shichen_tick' });
          }, 0);
        }
        if (closedId === 'Role1-3' && currentMap?.id === '1301') {
          worldDiscovery.setMapIcon('1100', true, '1000');
          worldDiscovery.recordVisit('1400', '1000');
          syncDiscovery();
          showToast('✦ Đêm đầu tại Phá Miếu đã qua — hãy ra cửa Miếu Hoang tiến về Mê Tung Lâm & Vô Danh Tiểu Thôn!', 4200);
        }
        syncDiscovery();
        notifyReact();
      },
      onStoryActions: {
        ...buildHeadlessStoryCallbacks(),
        playerName: player.name,
        playerPortraitId: player.charId,
        getTeamerName: (slot) => {
          const id = [...heroProfile.partyIds][slot - 1];
          return allNpcs.find(n => n.id === id)?.name;
        },
        scenario,
        evalContext: () => buildStoryEvalContext(),
        resolveItemName: (itemId) =>
          player.getItem(itemId)?.name ?? player.getItemByRawName(itemId)?.name,
        onDirectorStep: (step) => {
          storyDirector.execute(step);
        },
        onDirectorCleanup: () => {
          storyDirector.cleanup();
        },
        onFlag: (tag, add) => {
          if (add) scenario.setFlag(tag);
          else scenario.flags.delete(tag);
          syncDiscovery();
          notifyReact();
        },
        onMoney: (delta) => {
          player.addSilver(delta);
          refreshPlayerBadge();
          notifyReact();
        },
        onItem: (itemId, delta) => {
          if (delta > 0) player.addItem(itemId, delta);
          else if (delta < 0) player.removeItem(itemId, -delta);
          notifyReact();
        },
        onRelation: (npcUid, delta, mode) => {
          const found = findNpcByUid(npcUid);
          if (found) {
            if (mode === 1) {
              const cur = relations.getFavor(found.id, found.initialFavor);
              relations.addFavor(found.id, delta - cur);
            } else {
              relations.addFavor(found.id, delta);
            }
            npcManager.refreshRelationColors(relations);
          }
          notifyReact();
        },
        onExp: (amount) => {
          player.addExp(amount);
          const mRes = kungfu.gainCombatExp(amount);
          if (mRes.daoPointGained > 0) heroProfile.daoPoints += mRes.daoPointGained;
          refreshPlayerBadge();
          notifyReact();
        },
        onProp: (propName, delta, vMode, npcUid) => {
          applyStoryPropertyDelta(propName, delta, vMode, npcUid);
          notifyReact();
        },
        onMapIcon: (mapId, show) => {
          worldDiscovery.setMapIcon(mapId, show, worldMapUI.findRegionForMap(mapId));
          syncDiscovery();
        },
        onTravel: (mapId, pos) => {
          if (mapId === '600') {
            openReactPanel('pagoda');
          } else if (/^100[0-7]$/.test(mapId)) {
            worldMapUI.openOverworld(mapId, currentMap?.id ?? '1100');
          } else if (mapsIndex.some((m) => m.id === mapId)) {
            return openMap(mapId, pos, currentMap?.id);
          }
        },
        onFight: (battleName, req) => {
          const bid = req?.battleId || battleName;
          launchStoryBattle(bid, req?.mode, (outcome, _res, meta) => {
            const resumed = storyEngine.resumeAfterFight(outcome, meta, buildStoryEvalContext());
            if (resumed) {
              if (resumed.nextNodeId) {
                void storyEngine.getStoryGraph(resumed.storyId).then((g) => {
                  if (g) {
                    storyDirector.begin();
                    window.dispatchEvent(
                      new CustomEvent('wuxia-play-story', {
                        detail: { graph: g, initialNodeId: resumed.nextNodeId },
                      }),
                    );
                  }
                });
              } else {
                storyEngine.markCompleted(resumed.storyId, timeSystem.day);
                if (resumed.storyId === 'Role1-1' && currentMap?.id === '5006') {
                  if (
                    !scenario.flags.has('Role1-1_temple_heal') &&
                    !scenario.flags.has('Role1-1_kidnap_luo') &&
                    !scenario.flags.has('Role1-1_kidnap_yanzi')
                  ) {
                    scenario.setFlag('Role1-1_temple_heal');
                  }
                  scenario.setFlag('prologue_temple_done');
                  syncDiscovery();
                  void openMap('1301', undefined, '5006');
                  return;
                }
                syncDiscovery();
                notifyReact();
              }
            }
          });
        },
        onTip: (storyId, title, msg) => {
          storyEngine.addJournalTip(storyId, title, msg, timeSystem.day);
          showToast(msg, 3000);
          notifyReact();
        },
        onEnding: (endingId) => {
          scenario.unlockEnding(endingId);
          persistUnlockedEnding(endingId);
          syncAchievementsNow();
          notifyReact();
          window.dispatchEvent(new CustomEvent('wuxia-open-ending', { detail: { endingId } }));
        },
        onTutorial: (resources) => {
          if (resources && resources.length > 0) {
            openReactPanel('tutorial', { tutorialEntryId: resources[0] });
          } else {
            openReactPanel('tutorial');
          }
        },
        onVideo: (videoPath) => {
          const v = catalogs.videoManifest.videos.find(
            (x) => x.id === videoPath || x.url === videoPath,
          );
          window.dispatchEvent(
            new CustomEvent('wuxia-play-video', {
              detail: v ?? { id: videoPath, url: videoPath, title: 'Đoạn phim cốt truyện' },
            }),
          );
        },
        onAuction: (_name, onDone) => {
          openReactPanel('auction', {
            auctionMapId: currentMap?.id,
            onStoryAuctionDone: onDone,
          });
        },
        onSicBo: (_name, onDone) => {
          openReactPanel('gambling', {
            gamblingMode: 'sicbo',
            onStorySicBoDone: onDone,
          });
        },
        onSolveRiddles: (group, count, onDone) => {
          openReactPanel('riddle', {
            riddleGroup: group,
            riddleCount: count,
            onStoryRiddlesDone: onDone,
          });
        },
        onShowBonds: (uid, onDone) => {
          const npc = findNpcByUid(uid);
          if (!npc) { onDone(false); return; }
          openReactPanel('bonds', {
            bondTab: 'bonds',
            storyBondCandidate: { id: npc.id, name: npc.name, favor: relations.getFavor(npc.id) },
            onStoryBondsDone: () => onDone(uiBonds.hasBond(npc.id, BondType.Marriage)),
          });
        },
        onRestoreRelation: (onDone) => {
          openReactPanel('bonds', {
            bondTab: 'restore',
            onStoryRestoreDone: onDone,
          });
        },
      },
      onAdminAction: (action) => {
        if (!adminMode.enabled) return;
        if (action === 'all_maps') {
          worldDiscovery.freeExplore = true;
          syncDiscovery();
          showToast('👑 [Admin] Đã mở khóa toàn bộ 8 Khu Vực & 449 Bản Đồ!');
        } else if (action === 'all_kungfu') {
          kungfu.unlockAllAdmin();
          showToast(`👑 [Admin] Đã học toàn bộ ${kungfu.catalog.length} Võ Công Tầng 10!`);
        } else if (action === 'all_meridians') {
          kungfu.unlockAllAcupointsAdmin();
          showToast('👑 [Admin] Đã đả thông toàn bộ 84 Huyệt Vị Kinh Mạch!');
        } else if (action === 'unlock_fief') {
          dlcSystem.fiefUnlocked = true;
          showToast('👑 [Admin] Đã mở khóa Vô Danh Gia Viên!');
        } else if (action === 'add_silver') {
          player.addSilver(50000);
          showToast('👑 [Admin] +50.000 Bạc!');
        } else if (action === 'add_dao') {
          heroProfile.daoPoints += 30;
          showToast('👑 [Admin] +30 Điểm Võ Đạo!');
        } else if (action === 'goto_village') {
          void openMap('1100', [6, 16]);
          showToast('👑 [Admin] Đã dịch chuyển về Vô Danh Tiểu Thôn (1100)!');
        }
        refreshPlayerBadge();
        notifyReact();
      },
      onSaveSlot: async (slotId) => {
        try {
          await saveToIndexedSlot(slotId);
          audio.playUi('click');
          showToast(`Đã lưu vào Ô #${slotId}!`);
        } catch (err) {
          showToast('Không thể lưu. Hãy kiểm tra dung lượng trình duyệt.');
          throw err;
        }
      },
      onLoadSlot: (rawSlot) => {
        restoreFullSaveSlot(rawSlot);
      },
      onToggleMute: () => {
        audio.toggleMute();
      },
      onSetBgmVolume: (v) => {
        audio.setBgmVolume(v);
      },
      onSetSfxVolume: (v) => {
        audio.setSfxVolume(v);
      },
      onPlayUiSfx: (kind) => {
        audio.playUi(kind);
      },
      playerState: player,
      bountyManager,
      fiefSharedData,
      getFiefExtended: () => fiefExtended,
      getFiefSharedEnabled: () => dlcSystem.fiefShared,
      getFiefPartyCandidates: () =>
        [...heroProfile.partyIds]
          .map((id) => allNpcs.find((n) => n.id === id))
          .filter((n): n is NpcDef => Boolean(n))
          .map((n) => ({ id: n.id, rawName: n.name, name: n.name, portraitId: n.portraitId, title: n.title })),
      getLearnedKungfuCandidates: () =>
        kungfu.getLearnedList().map((k) => ({
          id: k.id,
          name: k.name,
          category: k.category,
          rarity: k.rarity,
          level: kungfu.levels[k.id] ?? 1,
          desc: k.desc,
        })),
      factionManager,
      uiBonds,
      swornManager,
      pagodaManager,
      auctionManager,
      dynamicKungfuManager,
      modManager,
      tutorialManager,
      cloudSaveManager,
      gamepadController,
      getBuffsByName: () =>
        (getCombatCatalogsCache().buffs?.byName ?? {}) as unknown as Record<string, BuffDataEntry>,
      getBondCandidates: () =>
        allNpcs
          .filter((n) => !n.id.startsWith('resident_') && !n.isWildBeast)
          .map((n) => ({ id: n.id, name: n.name, favor: relations.getFavor(n.id) }))
          .sort((a, b) => b.favor - a.favor)
          .slice(0, 60),
      getHostileTargets: () =>
        allNpcs
          .filter((n) => relations.isHostile(n.id, n.factionId, n.initialFavor))
          .slice(0, 40)
          .map((n) => ({
            id: n.id,
            type: 'npc' as const,
            name: n.name,
            relationValue: relations.getFavor(n.id),
          })),
      getNewsEntries: () => dynamicNewsLogs,
      addDynamicNews,
      isMeditating: () => meditationManager.meditating || sitManager.sitting,
      onToggleMeditate: () => toggleMeditationMode(),
      onPagodaBattle: (payload) => {
        const npcsForPagoda = calendar?.getAllNpcRecords()?.length
          ? calendar.getAllNpcRecords()
          : allNpcs;
        const enc = pagodaManager.buildFloorEncounter(payload.floor, npcsForPagoda);
        launchBattle(
          enc.battleId,
          {
            storyEnemies: enc.storyEnemies,
            titleOverride: enc.title,
            enemyNames: enc.scaledEnemies.map((e) => e.name),
            pagodaOverride: {
              scaledEnemies: enc.scaledEnemies,
              playerBuffs: enc.playerBuffs,
              enemyBuffs: enc.enemyBuffs,
            },
          },
          (outcome) => {
            const won = outcome === 'win';
            payload.onBattleComplete(won);
            syncAchievementsNow();
            notifyReact();
            openReactPanel('pagoda');
          },
        );
      },
      onCompetitionBattle: (payload) => {
        launchBattle(
          `comp_${payload.competitionId}_r${payload.round}`,
          { enemyNames: [payload.opponentName], storyEnemies: [payload.opponentName] },
          (outcome) => {
            payload.onBattleComplete(outcome === 'win');
            openReactPanel('competition', { competitionId: payload.competitionId });
          },
        );
      },
      onRegisterCustomKungfu: (def) => {
        kungfu.catalog.push(def);
        kungfu.levels[def.id] = 1;
        refreshPlayerBadge();
        notifyReact();
        showToast(`✨ Đã biên soạn bí tịch 【${def.name}】 và đưa vào danh sách võ công!`);
      },
      onApplyRelationDelta: (targetId, newValue) => {
        const cur = relations.getFavor(targetId);
        relations.addFavor(targetId, newValue - cur);
        npcManager.refreshRelationColors(relations);
        notifyReact();
      },
      onStealResult: (npc, res) => {
        if (!adminMode.enabled) heroProfile.spendStamina(5);
        lifeSkills.recordActivity('ls_steal', res.success ? 55 : 25);
        heroProfile.addVirtue('benevolence', -4);
        if (res.success) {
          if ('isSilver' in res.item && res.item.isSilver) {
            player.addSilver(res.item.amount);
            showToast(`🖐 Móc túi ${npc.name} thành công +${res.item.amount} Bạc!`);
          } else if ('itemId' in res.item) {
            const it = player.getItem(res.item.itemId) ?? player.getItemByRawName(res.item.name);
            if (it) player.addItem(it.id, 1);
            showToast(`🖐 Móc túi ${npc.name} lấy được 【${res.item.name}】!`);
          }
          audio.playUi('click');
        } else {
          const nextFav = relations.addFavor(npc.id, -30);
          npcManager.refreshRelationColors(relations);
          audio.playUi('lose');
          showToast(`❗ Móc túi ${npc.name} bị phát hiện! Hảo cảm -30 (${nextFav})`, 3200);
        }
        refreshPlayerBadge();
        notifyReact();
      },
      onApplyPoison: (target, payload) => {
        if (!adminMode.enabled) heroProfile.spendStamina(6);
        player.recordConsumedItem(payload.item.id, 1);
        player.removeItem(payload.item.id, 1);
        npcManager.poisonNpc(target.id);
        lifeSkills.recordActivity('ls_poison', 50);
        heroProfile.addVirtue('benevolence', -6);
        if (!hero.stealth) relations.addFavor(target.id, -30);
        npcManager.refreshRelationColors(relations);
        refreshPlayerBadge();
        notifyReact();
        syncAchievementsNow();
        showToast(`☠ Đã hạ độc ${target.name} bằng 【${payload.item.name}】!`, 3000);
      },
      onGamblingCheatCaught: (bankerName) => {
        heroProfile.addVirtue('righteousness', -5);
        showToast(`❗ Bị ${bankerName} bắt quả tang ăn gian! Đành rút lui...`, 3200);
      },
      onRiddleRewards: (sil, rep) => {
        if (sil > 0) player.addSilver(sil);
        if (rep > 0) heroProfile.fame += rep;
        lifeSkills.recordActivity('ls_eloquence', 35);
        refreshPlayerBadge();
        notifyReact();
        showToast(`🏮 Giải đố xuất sắc: +${sil} Bạc · +${rep} Danh vọng!`, 3000);
      },
      onMiningYield: (itemId, qty, xp) => {
        if (itemId && qty > 0) {
          const it = player.getItem(itemId) ?? player.getItemByRawName(itemId);
          if (it) player.addItem(it.id, qty);
          else player.addSilver(qty * 25);
          if (activeMiningInteractable) {
            worldInteractables.markConsumed(activeMiningInteractable);
            activeMiningInteractable = null;
          }
        }
        if (xp > 0) lifeSkills.recordActivity('ls_mining', xp);
        audio.playUi(qty > 0 ? 'forge' : 'click');
        refreshPlayerBadge();
        notifyReact();
      },
      onMiningClosed: () => {
        activeMiningInteractable = null;
      },
      onToggleMountPet: (petId) => {
        heroProfile.setMountedPet(petId);
        audio.playUi('equip');
        refreshPlayerBadge();
        notifyReact();
      },
      onFeedPet: (petId, item) => {
        const res = heroProfile.feedPet(petId, item);
        if (res.ok) {
          player.removeItem(item.id, 1);
          audio.playUi('consume');
          refreshPlayerBadge();
          notifyReact();
          showToast(
            `Cho thú cưng ăn 【${item.name}】: +${res.loyaltyGain} Trung thành · +${res.expGain} EXP${res.leveledUp ? ` · LÊN CẤP ${res.newLevel}!` : ''}`,
          );
        }
      },
      onEquipPet: (petId, itemId) => {
        const res = heroProfile.equipPetGear(petId, itemId);
        if (res.ok) {
          if (res.prevEquipId) player.addItem(res.prevEquipId, 1);
          if (itemId) player.removeItem(itemId, 1);
          audio.playUi('equip');
          refreshPlayerBadge();
          notifyReact();
        }
      },
      onHealPet: (petId, mode, item) => {
        if (mode === 'silver') {
          const st = heroProfile.petStates[petId];
          const estCost = Math.max(20, Math.round(Math.max(0, (st?.maxHp ?? 100) - (st?.hp ?? 100)) * 0.6));
          if (player.silver < estCost) {
            showToast(`Không đủ ${estCost} Bạc để trị thương thú cưng!`);
            return;
          }
          const res = heroProfile.healPet(petId, 'silver');
          if (res.ok) player.addSilver(-res.costSilver);
        } else if (item) {
          const res = heroProfile.healPet(petId, 'medicine', item);
          if (res.ok) player.removeItem(item.id, 1);
        }
        audio.playUi('consume');
        refreshPlayerBadge();
        notifyReact();
      },
      onDepositFiefEquip: (item) => {
        const res = fiefSharedData.depositEquip(
          {
            itemId: item.id,
            name: item.name,
            slot: item.slot ?? 'weapon',
            rarityTier: item.rarityTier ?? 0,
            image: item.image,
            desc: item.desc ?? '',
          },
          dlcSystem.fiefShared,
        );
        if (res.ok) {
          player.removeItem(item.id, 1);
          audio.playUi('click');
          refreshPlayerBadge();
          notifyReact();
        } else if (res.reason) {
          showToast(res.reason, 2600);
        }
      },
      onWithdrawFiefEquip: (entry) => {
        const pulled = fiefSharedData.withdrawEquip(entry.itemId);
        if (pulled) {
          player.addItem(pulled.itemId, 1);
          audio.playUi('click');
          refreshPlayerBadge();
          notifyReact();
        }
      },
      onDepositFiefKungfu: (kf) => {
        const res = fiefSharedData.depositKungfu(
          {
            kungfuId: kf.id,
            name: kf.name,
            category: kf.category,
            rarity: kf.rarity,
            level: kf.level,
            desc: kf.desc,
          },
          dlcSystem.fiefShared,
        );
        if (res.ok) {
          audio.playUi('click');
          notifyReact();
        } else if (res.reason) {
          showToast(res.reason, 2600);
        }
      },
      onWithdrawFiefKungfu: (entry) => {
        const pulled = fiefSharedData.withdrawKungfu(entry.kungfuId);
        if (pulled) {
          kungfu.learnKungfu(pulled.kungfuId);
          audio.playUi('click');
          refreshPlayerBadge();
          notifyReact();
        }
      },
      onCaretakerRewardSilver: (amount, desc) => {
        player.addSilver(amount);
        audio.playUi('win');
        refreshPlayerBadge();
        notifyReact();
        showToast(`${desc} (+${amount} Bạc)`, 2800);
      },
      onBountyAccepted: (task) => {
        saveProgress();
        showToast(`📜 Đã nhận treo thưởng 【${task.title}】!`, 2400);
      },
      onBountyTurnedIn: (task, res) => {
        if (res.ok) {
          heroProfile.completedBounties.add(task.id);
          saveProgress();
          audio.playUi('win');
          refreshPlayerBadge();
          notifyReact();
          showToast(`🏆 Nộp thưởng thành công: +${res.rewardSilver} Bạc · +${res.rewardExp} EXP · +${res.rewardFame} Danh vọng!`, 3200);
        }
      },
      onAddSilver: (delta) => {
        player.addSilver(delta);
        refreshPlayerBadge();
        notifyReact();
      },
      onDeductSilver: (amount) => {
        if (player.silver < amount) return false;
        player.addSilver(-amount);
        refreshPlayerBadge();
        notifyReact();
        return true;
      },
      onSpendStamina: (amount) => {
        if (adminMode.enabled) return true;
        const ok = heroProfile.spendStamina(amount);
        if (ok) {
          refreshPlayerBadge();
          notifyReact();
        }
        return ok;
      },
      onGrantItem: (itemId, qty = 1) => {
        const it = player.getItem(itemId) ?? player.getItemByRawName(itemId);
        player.addItem(it?.id ?? itemId, qty);
        refreshPlayerBadge();
        notifyReact();
      },
      onConsumeItem: (itemId, qty) => {
        if (!player.hasItem(itemId, qty)) return false;
        player.removeItem(itemId, qty);
        refreshPlayerBadge();
        notifyReact();
        return true;
      },
      hasItem: (itemId, qty) => player.hasItem(itemId, qty),
      resolveItemByName: (rawName) => player.getItemByRawName(rawName),
      getFullSavePayload: () => buildFullSaveSlotV2(0),
      onRestoreSnapshotPayload: (json) => {
        try {
          const parsed = parseAndValidateSaveJson(json);
          restoreFullSaveSlot(parsed, 'Cloud Vault cục bộ');
        } catch (err) {
          showToast(`Lỗi khôi phục JSON: ${String(err)}`);
        }
      },
      onGamepadAction: (action: GamepadAction) => {
        if (action === 'interact') interact();
        else if (action === 'stealth') toggleStealthMode();
        else if (action === 'map' && currentMap) worldMapUI.toggle(currentMap.id);
        else if (action === 'menu') openReactPanel('save');
        else if (action === 'cancel') {
          dialogueUI.close();
          worldMapUI.close();
          relationsUI.close();
          characterUI.close();
        }
      },
      onContinueAfterEnding: () => {
        heroProfile.stamina = Math.max(20, heroProfile.stamina);
        refreshPlayerBadge();
        notifyReact();
      },
      onReturnToTitle: () => {
        storyDirector.cleanup();
        keys.clear();
        killStanceActive = false;
        currentTalkingNpcUid = null;
        heroActiveBuffs.clear();
      },
      onToast: (msg) => showToast(msg, 2800),
      openCharacterPanel: (tab) => {
        characterUI.open(tab);
      },
      openRelationsPanel: () => {
        relationsUI.open(allNpcs);
      },
      openWorldMap: () => {
        if (currentMap) worldMapUI.open(currentMap.id);
      },
      getStance: () => getStance(),
      onStanceChange: (stance) => {
        setStance(stance);
      },
      getHudPromptTarget: () => getHudPromptTarget(),
      onInteractNearest: () => {
        interact();
      },
      getActiveTraitBadges: () => getActiveTraitBadges(),
      onCompleteGathering: (node, result) => {
        handleGatheringComplete(node, result);
      },
    });

    renderer.app.ticker.add((ticker) => {
      if (loadingMap || !currentMap || !collision) return;
      const dt = Math.min(0.05, ticker.deltaMS / 1000);

      if (!isModalOpen()) {
        const isRecovering = sitManager.sitting || meditationManager.meditating;
        timeSystem.tick(isRecovering ? dt * 5 : dt);
        if (currentMap && lastMusicHour !== timeSystem.hour) {
          if (lastMusicHour >= 0) audio.refreshMapMusic(currentMap.id, timeSystem.hour, getFameLevel(heroProfile.fame));
          lastMusicHour = timeSystem.hour;
        }
        worldInteractables.onDayChanged(timeSystem.day);
        const qNow = quarterOfDay(timeSystem.hour);
        if (qNow !== lastTickQuarter || timeSystem.day !== lastTickDay) {
          const dayChanged = timeSystem.day !== lastTickDay;
          lastTickQuarter = qNow;
          lastTickDay = timeSystem.day;
          if (dayChanged) syncAchievementsNow();
          const expiredTimers = scenario.checkExpiredTimers(timeSystem.day, qNow);
          if (expiredTimers.length > 0) {
            void handleExpiredStoryTimers(expiredTimers);
          } else {
            void runPendingHeadlessChecks(false);
            void checkAndTriggerMapStories({ trigger: 'shichen_tick', onWorldMap: false });
          }
        }
        syncResidents();
        const pad = gamepadController.poll();
        if (pad.justPressed.interact) interact();
        if (pad.justPressed.stealth) toggleStealthMode();
        if (pad.justPressed.map) worldMapUI.toggle(currentMap.id);
        const has = (a: string, b: string) => (keys.has(a) || keys.has(b) ? 1 : 0);
        const kbDx = has('d', 'arrowright') - has('a', 'arrowleft');
        const kbDy = has('s', 'arrowdown') - has('w', 'arrowup');
        const dx = Math.abs(kbDx) > 0 ? kbDx : Math.abs(pad.moveX) > 0.15 ? pad.moveX : 0;
        const dy = Math.abs(kbDy) > 0 ? kbDy : Math.abs(pad.moveY) > 0.15 ? pad.moveY : 0;

        // Cancel Sit/Meditation automatically if hero starts moving
        if (Math.abs(dx) > 0.05 || Math.abs(dy) > 0.05 || hero.path.length > 0) {
          if (sitManager.sitting || meditationManager.meditating) {
            sitManager.stopSit();
            meditationManager.stopMeditation();
            notifyReact();
          }
        } else if (sitManager.sitting || meditationManager.meditating) {
          sitAccumSec += dt;
          if (sitAccumSec >= 1.0) {
            const eff = getTotalHeroStats();
            const intLv = kungfu.equippedInternal ? Math.max(1, kungfu.levels[kungfu.equippedInternal] ?? 1) : 1;
            const rec = meditationManager.meditating
              ? meditationManager.tick(sitAccumSec, eff.maxHp, eff.maxMp, heroProfile.maxStamina, intLv)
              : sitManager.tick(sitAccumSec, heroProfile.maxStamina, eff.maxHp);
            sitAccumSec = 0;
            if (rec.active && rec.staminaRestored > 0) {
              heroProfile.stamina = Math.min(heroProfile.maxStamina, heroProfile.stamina + rec.staminaRestored);
              refreshPlayerBadge();
              notifyReact();
            }
          }
        }

        const mount = heroProfile.getMountedPet();
    if (hero.mountedPetId !== (mount?.id ?? null)) {
      hero.setMountedPet(mount ?? null, mount && (calendar.getNpcProfile(mount.uid)?.spriteId || mount.portraitId));
    }
    hero.setMountSpeedBonus(mount ? heroProfile.getMountSpeedBonus() : 0);
        hero.setRestState(sitManager.sitting, meditationManager.meditating);
        const visibleGates = getVisibleGateways(currentMap);
        hero.update(dt, dx, dy, keys.has('shift') || pad.pressed.sprint, collision, visibleGates);
        worldInteractables.update(hero.a, hero.b);

        // AUTO-ENTER GATEWAY: stepping onto a glowing blue gateway tile transitions automatically without pressing E!
        if (hero.steppedGateway) {
          const gw = hero.steppedGateway;
          hero.steppedGateway = null;
          hero.clearPath();
          enterGateway(gw);
          return;
        }

        const curTileKey = `${currentMap.id}:${Math.round(hero.a)},${Math.round(hero.b)}`;
        const curNearestNpcId = npcManager.nearestNpc?.def.id ?? '';
        if (curTileKey !== lastStoryTileKey || curNearestNpcId !== lastStoryNearestNpcId) {
          const proximityChanged = curNearestNpcId !== lastStoryNearestNpcId;
          lastStoryTileKey = curTileKey;
          lastStoryNearestNpcId = curNearestNpcId;
          if (
            Object.keys(storyEngine.suspendedNodes).length > 0 ||
            scenario.suspendedNodes.size > 0
          ) {
            void runPendingHeadlessChecks(false);
          }
          void checkAndTriggerMapStories({
            trigger: proximityChanged ? 'proximity' : 'tile_step',
            onWorldMap: false,
          });
        }


        // Auto-open dialogue when finished walking to a clicked NPC
        if (pendingTalkNpc && hero.path.length === 0) {
          const distSq = (hero.a - pendingTalkNpc.a) ** 2 + (hero.b - pendingTalkNpc.b) ** 2;
          if (distSq <= 7) {
            const target = pendingTalkNpc.def;
            pendingTalkNpc = null;
            openNpcDialogue(target);
          } else {
            pendingTalkNpc = null;
          }
        }

        // Auto-interact when finished walking to a clicked world object (bed, ore, tree, herb, chest)
        if (pendingInteractNode && hero.path.length === 0) {
          const distSq = (hero.a - pendingInteractNode.a) ** 2 + (hero.b - pendingInteractNode.b) ** 2;
          if (distSq <= 8.5) {
            const node = pendingInteractNode;
            pendingInteractNode = null;
            handleWorldInteractable(node);
          } else {
            pendingInteractNode = null;
          }
        }
      }

      if (hostileAggroCooldown > 0) hostileAggroCooldown = Math.max(0, hostileAggroCooldown - dt);

      if (storyDirector.isActive) {
        storyDirector.update(dt);
        npcManager.update(0, hero.a, hero.b, collision, quarterOfDay(timeSystem.hour), pendingTalkNpc);
        if (!storyDirector.cameraFocus) {
          camera.update(dt, hero.a, hero.b, hero.x, hero.y);
        }
      } else {
        npcManager.update(isModalOpen() ? 0 : dt, hero.a, hero.b, collision, quarterOfDay(timeSystem.hour), pendingTalkNpc, {
          stealth: hero.stealth,
          relations,
          onHostileAggro: (hostileNpc) => {
            if (subduedToday.has(hostileNpc.id) || hostileAggroCooldown > 0 || isModalOpen()) return;
            hostileAggroCooldown = 12;
            showToast(`⚔ ${hostileNpc.name} (Thù địch) phát hiện và lao tới tấn công!`, 3200);
            openNpcBattle(hostileNpc, 'hostile');
          },
        });
        camera.update(dt, hero.a, hero.b, hero.x, hero.y);
      }
      renderer.renderFrame(camera, getVisibleGateways(currentMap), hero.path);

      // Keep React HudOverlay contextual interaction badge synchronized with nearest NPC / node / gateway
      const nextPrompt = getHudPromptTarget();
      const nextSig = nextPrompt
        ? `${!!nextPrompt.quickAction}:${nextPrompt.kind}:${nextPrompt.id}:${nextPrompt.label}:${nextPrompt.subLabel ?? ''}`
        : '';
      if (nextSig !== lastHudPromptSignature) {
        lastHudPromptSignature = nextSig;
        notifyReact();
      }
    });
  } catch (err) {
    console.error(err);
    setLoading(true, 'Lỗi khởi tạo', String(err), 100);
  }
}

void bootstrap();

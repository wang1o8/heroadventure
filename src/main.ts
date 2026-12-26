import { NpcCalendar,quarterOfDay } from './world/npcCalendar';
import type { MotionSave } from './world/npcManager';
import './styles.css';
import './roaming.css';
import './menus.css';
import type { MapData, MapIndexEntry, NpcDef, OffsetMap, RoutesGraph } from './types';
import type { EncounterDef, SkillDef, CombatResult } from './combat/types';
import {
  getCombatCatalogsCache,
  KungfuSkillAdapter,
  loadAuxiliaryCombatCatalogs,
  loadCombatCatalogs,
  parseItemCombatAction,
  resolveAurasForKungfuLoadout,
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
import { migrateSaveSlot, putSaveSlot, type FullSaveSlot, type FullSaveSlotV2 } from './core/saveDB';
import { ForgeSystem } from './core/shopSystem';
import { TimeSystem } from './core/timeSystem';
import { WorldDiscovery } from './core/worldDiscovery';
import { ScenarioVM } from './story/scenarioVM';
import {
  StoryEngine,
  type MasterStoryGraph,
  type StoryEvaluationContext,
  type StoryExecutionCallbacks,
} from './story/storyEngine';
import { AuctionManager, loadAuctionConfigs } from './systems/auctionSystem';
import { SwornManager, UIBonds, loadBondsConfig } from './systems/bondSystem';
import { BountyHunterManager } from './systems/bountySystem';
import { DynamicKungfuManager } from './systems/craftAdvancedSystem';
import { FactionManager, loadFactionsDataset } from './systems/factionSystem';
import { PagodaManager, loadPagodaConfig } from './systems/pagodaSystem';
import { CloudSaveManager, ModManager, TutorialManager, loadTutorials } from './systems/platformSystems';
import type { Handbook } from './react/ArchiveModal';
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
let pendingBattleOutcomeCb: ((outcome: 'win' | 'lose' | 'escape', result?: CombatResult) => void) | null = null;
let lastBattleVictoryResult: CombatResult | null = null;
let lastBattleEnemyNames: string[] = [];
let lastTickQuarter = -1;
let lastTickDay = -1;
let sitAccumSec = 0;
const nonHeadlessStoryIds = new Set<string>();
const playedCityVideos = new Set<string>();
let pendingInteractNode: WorldInteractable | null = null;
let activeMiningInteractable: WorldInteractable | null = null;
let hostileAggroCooldown = 0;
let activeBattleNpc: NpcDef | null = null;
const subduedToday = new Set<string>();
const defeatedEnemiesToday = new Set<string>();
let defeatedEnemyDay = 1;
let killStanceActive = false;
let currentTalkingNpcUid: number | null = null;
let lastBattleResultCode: number | null = null;
let storyCheckInFlight = false;
let lastStoryTileKey = '';
let lastStoryNearestNpcId = '';
let heroGender = 0;
let heroCurrentHp = 220;
let heroCurrentMp = 100;
const heroActiveBuffs = new Set<string>();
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

function getFameLevel(pts = heroProfile.fame): number {
  if (pts <= 20) return Math.max(1, pts);
  if (pts >= 12000) return 10;
  if (pts >= 8000) return 9;
  if (pts >= 5000) return 8;
  if (pts >= 3000) return 7;
  if (pts >= 1800) return 6;
  if (pts >= 1000) return 5;
  if (pts >= 600) return 4;
  if (pts >= 300) return 3;
  if (pts >= 100) return 2;
  return 1;
}

function getStoryPropertyValue(propName: string, npcUid?: number): number {
  const p = (propName || '').trim();
  const low = p.toLowerCase();
  if (npcUid && npcUid > 0) {
    const npc = findNpcByUid(npcUid);
    if (low === 'fame_level' || low === 'thanh danh cấp bậc' || low === 'cấp danh vọng') {
      return getFameLevel(npc ? relations.getFavor(npc.id, npc.initialFavor) : 1);
    }
    if (low === 'fame' || low === 'rep') return npc ? relations.getFavor(npc.id, npc.initialFavor) : 0;
    const prof = calendar.getNpcProfile(npcUid);
    if (prof) {
      if (low === 'level' || low === 'lv' || low === 'cấp độ' || low === 'đẳng cấp') return prof.level;
      if (low === 'tý lực') return prof.stats.str;
      if (low === 'thể chất') return prof.stats.con;
      if (low === 'mẫn tiệp') return prof.stats.dex;
      if (low === 'ngộ tính' || low === 'int') return prof.stats.int;
      if (low === 'phúc duyên') return prof.stats.luk;
    }
    return 0;
  }

  const eff = getTotalHeroStats();
  if (low === 'fame_level' || low === 'thanh danh cấp bậc' || low === 'cấp danh vọng') {
    return getFameLevel(heroProfile.fame);
  }
  if (low === 'fame' || low === 'rep' || low.includes('thanh danh') || low.includes('danh vọng')) {
    return heroProfile.fame;
  }
  if (low === 'level' || low === 'lv' || low === 'cấp độ' || low === 'đẳng cấp') return player.level;
  if (low === 'kinh nghiệm') return player.exp;
  if (low === 'max_hp' || low === 'maxhp' || low === 'sinh lực tối đa') return eff.maxHp;
  if (low === 'hp' || low === 'cur_hp' || low === 'đỡ tiền hp' || low.includes('sinh lực')) {
    return Math.min(eff.maxHp, heroCurrentHp);
  }
  if (low === 'max_mp' || low === 'maxmp' || low === 'nội lực tối đa') return eff.maxMp;
  if (low === 'mp' || low === 'cur_mp' || low.includes('nội lực')) return Math.min(eff.maxMp, heroCurrentMp);
  if (low === 'max_stamina' || low === 'maxstamina') return heroProfile.maxStamina;
  if (low === 'stamina' || low === 'đội ngũ thể lực' || low.includes('thể lực')) return heroProfile.stamina;
  if (low === 'max_mood' || low === 'maxmood') return heroProfile.maxMood;
  if (low === 'mood' || low.includes('tâm tình')) return heroProfile.mood;
  if (low === 'silver' || low === 'money' || low === 'bạc') return player.silver;
  if (low === 'công kích') return eff.atk;
  if (low === 'phòng ngự') return eff.def;
  if (low === 'khinh công' || low === 'lw') return eff.spd;

  // Five attributes
  if (low === 'tý lực' || low.includes('lực tay')) return heroProfile.attrs.strength;
  if (low === 'thể chất') return heroProfile.attrs.constitution;
  if (low === 'mẫn tiệp' || low.includes('nhanh nhẹn')) return heroProfile.attrs.agility;
  if (low === 'ngộ tính' || low === 'int') return heroProfile.attrs.intelligence;
  if (low === 'phúc duyên') return heroProfile.attrs.luck;

  // Six virtues (Vietnamese & Unity BENE/RIGH/PRO/TRUST/WIS/COUR)
  if (low === 'nhân đức' || low === 'bene') return heroProfile.virtues.benevolence;
  if (low === 'nghĩa khí' || low === 'righ') return heroProfile.virtues.righteousness;
  if (low === 'lễ tiết' || low === 'pro') return heroProfile.virtues.etiquette;
  if (low === 'tín dụng' || low === 'trust') return heroProfile.virtues.credibility;
  if (low === 'trí tuệ' || low === 'wis') return heroProfile.virtues.wisdom;
  if (low === 'dũng khí' || low === 'cour') return heroProfile.virtues.courage;

  // Weapon masteries (Vietnamese & Unity FIST/SWD/BLD/SW)
  if (low === 'quyền chưởng' || low === 'fist') return heroProfile.weaponMasteries.fist;
  if (low === 'ngự kiếm' || low === 'swd') return heroProfile.weaponMasteries.sword;
  if (low === 'sái đao' || low === 'bld') return heroProfile.weaponMasteries.blade;
  if (low === 'trường binh') return heroProfile.weaponMasteries.spear;
  if (low === 'đoản binh' || low === 'sw') return heroProfile.weaponMasteries.short;
  if (low === 'âm luật' || low === 'nhạc khí') return heroProfile.weaponMasteries.music;

  // Life skills (canonical, short & all 24+ Kỹ Năng_* aliases)
  const lsAlias: Record<string, string> = {
    ls_mining: 'ls_mining',
    'kỹ năng_hái tập_lấy quặng': 'ls_mining',
    ls_logging: 'ls_logging',
    'kỹ năng_hái tập_đốn củi': 'ls_logging',
    ls_herb: 'ls_herb',
    'kỹ năng_hái tập_hái thuốc': 'ls_herb',
    ls_fish: 'ls_fish',
    'kỹ năng_hái tập_câu ngư': 'ls_fish',
    ls_bug: 'ls_bug',
    'kỹ năng_hái tập_bắt trùng': 'ls_bug',
    ls_tame: 'ls_tame',
    ls_taming: 'ls_tame',
    ls_beast_speak: 'ls_tame',
    'kỹ năng_sinh giữ_tuần thú': 'ls_tame',
    ls_map: 'ls_map',
    'kỹ năng_sinh giữ_biết đồ': 'ls_map',
    ls_explore: 'ls_explore',
    'kỹ năng_sinh giữ_thăm dò': 'ls_explore',
    ls_commerce: 'ls_commerce',
    'kỹ năng_sinh giữ_kinh thương': 'ls_commerce',
    ls_eloquence: 'ls_eloquence',
    'kỹ năng_sinh giữ_khẩu tài': 'ls_eloquence',
    ls_ambush: 'ls_ambush',
    'kỹ năng_thị đá_tập kích': 'ls_ambush',
    ls_mechanism: 'ls_mechanism',
    'kỹ năng_thị đá_cơ quan': 'ls_mechanism',
    ls_poison: 'ls_poison',
    'kỹ năng_thị đá_hạ độc': 'ls_poison',
    ls_acupoint: 'ls_acupoint',
    'kỹ năng_thị đá_điểm huyệt': 'ls_acupoint',
    ls_steal: 'ls_steal',
    'kỹ năng_thị đá_ngầm lấy': 'ls_steal',
    ls_weapon: 'ls_weapon',
    'kỹ năng_chế tạo_binh khí': 'ls_weapon',
    ls_armor: 'ls_armor',
    'kỹ năng_chế tạo_hộ giáp': 'ls_armor',
    ls_cook: 'ls_cook',
    ls_cooking: 'ls_cook',
    'kỹ năng_chế tạo_đồ ăn': 'ls_cook',
    ls_alchemy: 'ls_alchemy',
    ls_medicine: 'ls_medicine',
    'kỹ năng_chế tạo_đan dược': 'ls_medicine',
    'kỹ năng_giám định_đan dược': 'ls_medicine',
    ls_tool: 'ls_tool',
    ls_craft: 'ls_tool',
    'kỹ năng_chế tạo_trang sức': 'ls_tool',
    'kỹ năng_chế tạo_hợp thành': 'ls_tool',
    ls_antique: 'ls_antique',
    'kỹ năng_giám định_đồ cổ': 'ls_antique',
    'kỹ năng_giám định_trang sức': 'ls_antique',
    ls_accessory: 'ls_accessory',
    ls_books: 'ls_books',
    ls_book: 'ls_books',
    'kỹ năng_giám định_thư tịch': 'ls_books',
    ls_calligraphy: 'ls_calligraphy',
    ls_painting: 'ls_calligraphy',
    'kỹ năng_giám định_tranh chữ': 'ls_calligraphy',
  };
  if (lsAlias[low]) return lifeSkills.getLevel(lsAlias[low]);
  if (low === 'tox' || low === 'độc thuật') return lifeSkills.getLevel('ls_poison') * 25;
  if (low === 'y thuật') return lifeSkills.getLevel('ls_medicine') * 25;
  if (low === 'ám khí') return Math.max(heroProfile.weaponMasteries.short, lifeSkills.getLevel('ls_ambush') * 35);
  if (low === 'võ học thường thức') return kungfu.getLearnedList().length * 5;
  return 0;
}

function applyStoryPropertyDelta(propName: string, delta: number, vMode = 0, _npcUid?: number): void {
  const low = (propName || '').trim().toLowerCase();
  const applyNum = (cur: number, min: number, max: number) =>
    Math.max(min, Math.min(max, vMode === 1 ? delta : cur + delta));

  if (low === 'fame' || low === 'fame_level' || low === 'rep' || low.includes('danh vọng') || low.includes('thanh danh')) {
    heroProfile.fame = Math.max(0, vMode === 1 ? delta : heroProfile.fame + delta);
  } else if (low === 'stamina' || low === 'đội ngũ thể lực' || low.includes('thể lực')) {
    heroProfile.stamina = applyNum(heroProfile.stamina, 0, heroProfile.maxStamina);
  } else if (low === 'mood' || low.includes('tâm tình')) {
    heroProfile.mood = applyNum(heroProfile.mood, 0, heroProfile.maxMood);
  } else if (low === 'hp' || low === 'cur_hp' || low === 'đỡ tiền hp' || low.includes('sinh lực')) {
    const eff = getTotalHeroStats();
    heroCurrentHp = applyNum(heroCurrentHp, 1, eff.maxHp);
  } else if (low === 'mp' || low === 'cur_mp' || low.includes('nội lực')) {
    const eff = getTotalHeroStats();
    heroCurrentMp = applyNum(heroCurrentMp, 0, eff.maxMp);
  } else if (low === 'nhân đức' || low === 'bene') {
    heroProfile.virtues.benevolence = applyNum(heroProfile.virtues.benevolence, -100, 100);
  } else if (low === 'nghĩa khí' || low === 'righ') {
    heroProfile.virtues.righteousness = applyNum(heroProfile.virtues.righteousness, -100, 100);
  } else if (low === 'lễ tiết' || low === 'pro') {
    heroProfile.virtues.etiquette = applyNum(heroProfile.virtues.etiquette, -100, 100);
  } else if (low === 'tín dụng' || low === 'trust') {
    heroProfile.virtues.credibility = applyNum(heroProfile.virtues.credibility, -100, 100);
  } else if (low === 'trí tuệ' || low === 'wis') {
    heroProfile.virtues.wisdom = applyNum(heroProfile.virtues.wisdom, -100, 100);
  } else if (low === 'dũng khí' || low === 'cour') {
    heroProfile.virtues.courage = applyNum(heroProfile.virtues.courage, -100, 100);
  } else if (low === 'tý lực' || low.includes('lực tay')) {
    heroProfile.attrs.strength = applyNum(heroProfile.attrs.strength, 1, 99);
  } else if (low === 'thể chất') {
    heroProfile.attrs.constitution = applyNum(heroProfile.attrs.constitution, 1, 99);
  } else if (low === 'mẫn tiệp' || low === 'lw' || low.includes('nhanh nhẹn')) {
    heroProfile.attrs.agility = applyNum(heroProfile.attrs.agility, 1, 99);
  } else if (low === 'ngộ tính' || low === 'int') {
    heroProfile.attrs.intelligence = applyNum(heroProfile.attrs.intelligence, 1, 99);
  } else if (low === 'phúc duyên') {
    heroProfile.attrs.luck = applyNum(heroProfile.attrs.luck, 1, 99);
  } else if (low === 'quyền chưởng' || low === 'fist') {
    heroProfile.weaponMasteries.fist = applyNum(heroProfile.weaponMasteries.fist, 0, 999);
  } else if (low === 'ngự kiếm' || low === 'swd') {
    heroProfile.weaponMasteries.sword = applyNum(heroProfile.weaponMasteries.sword, 0, 999);
  } else if (low === 'sái đao' || low === 'bld') {
    heroProfile.weaponMasteries.blade = applyNum(heroProfile.weaponMasteries.blade, 0, 999);
  } else if (low === 'trường binh') {
    heroProfile.weaponMasteries.spear = applyNum(heroProfile.weaponMasteries.spear, 0, 999);
  } else if (low === 'đoản binh' || low === 'sw') {
    heroProfile.weaponMasteries.short = applyNum(heroProfile.weaponMasteries.short, 0, 999);
  } else if (low === 'âm luật' || low === 'nhạc khí') {
    heroProfile.weaponMasteries.music = applyNum(heroProfile.weaponMasteries.music, 0, 999);
  } else if (low === 'tox' || low === 'độc thuật') {
    if (delta > 0) lifeSkills.recordActivity('ls_poison', Math.max(10, delta));
  } else if (low === 'kinh nghiệm') {
    if (delta > 0) player.addExp(delta);
  } else if (low.includes('năng lực kinh nghiệm')) {
    if (low.includes('đồ cổ')) lifeSkills.recordActivity('ls_antique', Math.max(10, delta));
    else if (low.includes('cơ quan')) lifeSkills.recordActivity('ls_mechanism', Math.max(10, delta));
    else if (low.includes('khẩu tài')) lifeSkills.recordActivity('ls_eloquence', Math.max(10, delta));
    else if (low.includes('tập kích')) lifeSkills.recordActivity('ls_ambush', Math.max(10, delta));
    else if (low.includes('hạ độc')) lifeSkills.recordActivity('ls_poison', Math.max(10, delta));
    else if (low.includes('kinh thương')) lifeSkills.recordActivity('ls_commerce', Math.max(10, delta));
    else if (low.includes('điểm huyệt')) lifeSkills.recordActivity('ls_acupoint', Math.max(10, delta));
    else if (low.includes('tranh chữ')) lifeSkills.recordActivity('ls_calligraphy', Math.max(10, delta));
    else if (low.includes('thư tịch')) lifeSkills.recordActivity('ls_books', Math.max(10, delta));
    else if (low.includes('thăm dò')) lifeSkills.recordActivity('ls_explore', Math.max(10, delta));
    else if (low.includes('biết đồ')) lifeSkills.recordActivity('ls_map', Math.max(10, delta));
  }
  syncDiscovery();
}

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
  const mapNpcUids = new Set<number>();
  const npcLocations = new Map<number, { mapId: string; a: number; b: number }>();
  for (const n of allNpcs) {
    if (n.uid) npcLocations.set(n.uid, { mapId: n.mapId, a: n.a, b: n.b });
  }
  for (const sp of npcManager.spawned) {
    if (sp.def.uid) {
      mapNpcUids.add(sp.def.uid);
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
    currentWorldMapId: currentMap ? worldMapUI.findRegionForMap(currentMap.id) : undefined,
    onWorldMap: worldMapUI.isOpen,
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
    deadNpcUids,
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
    isDlcMaskEnabled: (mask) => {
      if ((mask & 2) && !dlcSystem.isEnabled('dlc1')) return false;
      if ((mask & 4) && !dlcSystem.isEnabled('dlc2')) return false;
      if ((mask & 8) && !dlcSystem.isEnabled('dlc3')) return false;
      if ((mask & 16) && !dlcSystem.isEnabled('dlc4')) return false;
      if ((mask & 32) && !dlcSystem.isEnabled('dlc5')) return false;
      return true;
    },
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
      return n ? relations.hasMet(n.id) : false;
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
    getFactionFame: (factionId) => factionManager.getFame(factionId),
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

function buildHeadlessStoryCallbacks(): StoryExecutionCallbacks {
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
    onAffection: (npcUid, mode) => {
      const found = findNpcByUid(npcUid);
      if (found) {
        relations.addFavor(found.id, mode === 0 ? 15 : -15);
        npcManager.refreshRelationColors(relations);
      }
    },
    onParty: (npcUid, join) => {
      const found = findNpcByUid(npcUid);
      if (found) {
        if (join) heroProfile.partyIds.add(found.id);
        else heroProfile.partyIds.delete(found.id);
        syncResidents();
      }
    },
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
    onKungfuChange: (kfId, level, mode, npcUid) => {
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
      const found = findNpcByUid(npcUid);
      if (found) {
        found.mapId = mapId;
        found.a = x;
        found.b = y;
        syncResidents(true);
      }
    },
    onNpcHome: (npcUid, mapId, x, y) => {
      const found = findNpcByUid(npcUid);
      if (found) {
        found.mapId = mapId;
        found.a = x;
        found.b = y;
        syncResidents(true);
      }
    },
    onNpcFaction: (npcUid, mode) => {
      const found = findNpcByUid(npcUid);
      if (found && mode === 1) {
        found.faction = 'Tự do';
        found.factionId = 0;
      }
    },
    onNpcItem: () => {},
    onNpcMoney: () => {},
    onNpcExp: () => {},
    onFactionChange: (faction, mode, _quitType, keepVal) => {
      const facEntry = faction
        ? factionManager.getFaction(faction)
        : factionManager.joinedFactionId
          ? factionManager.getFaction(factionManager.joinedFactionId)
          : undefined;
      const factionName = facEntry?.name || faction || factionManager.joinedFactionId || '';
      if (mode === 0) {
        if (faction) factionManager.joinFaction(faction);
        if (factionName) {
          scenario.setFlag(`Gia nhập ${factionName}`);
          scenario.removeFlag(`Rời khỏi ${factionName}`);
        }
        if (faction && faction !== factionName) {
          scenario.setFlag(`Gia nhập ${faction}`);
          scenario.removeFlag(`Rời khỏi ${faction}`);
        }
        scenario.setFlag('Gia Nhập Môn Phái');
      } else {
        if (
          !faction ||
          factionManager.joinedFactionId === faction ||
          factionManager.joinedFactionId === factionName
        ) {
          factionManager.joinedFactionId = null;
          factionManager.rank = 0;
          if (!keepVal) factionManager.tribute = 0;
        }
        if (factionName) {
          scenario.setFlag(`Rời khỏi ${factionName}`);
          scenario.removeFlag(`Gia nhập ${factionName}`);
        }
        if (faction && faction !== factionName) {
          scenario.setFlag(`Rời khỏi ${faction}`);
          scenario.removeFlag(`Gia nhập ${faction}`);
        }
        if (!factionManager.joinedFactionId) {
          scenario.removeFlag('Gia Nhập Môn Phái');
        }
      }
      syncDiscovery();
      notifyReact();
    },
    onFactionFame: (faction, delta, mode) => {
      if (mode === 1) factionManager.fameByFaction[faction] = delta;
      else factionManager.addFame(faction, delta);
      notifyReact();
    },
    onFactionFunction: (faction) => {
      openReactPanel('faction', { factionTab: 'faction' });
      showToast(`⛩ Mở giao diện môn phái: ${faction}`, 2200);
    },
    onFactionNpcProp: () => {},
    onFactionUniqueDead: (faction) => {
      factionManager.destroyFaction(faction);
      notifyReact();
    },
    onMapIcon: (mapId, show) => {
      if (show) {
        worldDiscovery.recordVisit(mapId, worldMapUI.findRegionForMap(mapId));
        syncDiscovery();
      }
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
      launchBattle(bid, undefined, (outcome) => {
        const resumed = storyEngine.resumeAfterFight(outcome);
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
      window.dispatchEvent(new CustomEvent('wuxia-open-ending', { detail: { endingId } }));
    },
  };
}

function isDevTemplateStory(storyId: string): boolean {
  return /^Test-|^100_syy_|^battle_test_/i.test(storyId);
}

function isWorldMapOnlyStory(graph: MasterStoryGraph): boolean {
  if (graph.maps.length > 0 || graph.id === 'Role1-4') return false;
  const conds = [...(graph.openConds ?? []), ...(graph.playConds ?? [])];
  const hasWorldMapCond = conds.some(
    (c) =>
      c.c === 'WorldMapAreaCondition' ||
      (c.c === 'EnterAreaCondition' && c.mapId === -1 && Boolean(c.neg)),
  );
  const hasSceneCond = conds.some(
    (c) => c.c === 'EnterAreaCondition' && (c.mapId ?? 0) > 0 && !c.neg,
  );
  return hasWorldMapCond && !hasSceneCond;
}

function hasStepOrProximityTrigger(graph: MasterStoryGraph): boolean {
  const conds = [...(graph.openConds ?? []), ...(graph.playConds ?? [])];
  return conds.some(
    (c) =>
      (c.c === 'EnterAreaCondition' && !c.totalMap && Boolean(c.area)) ||
      c.c === 'CloseToNpcCondition' ||
      c.c === 'NpcSightInCondition' ||
      c.c === 'ClickBuildingCondition',
  );
}

function hasTimeOrFollowupTrigger(graph: MasterStoryGraph): boolean {
  const conds = [...(graph.openConds ?? []), ...(graph.playConds ?? [])];
  return conds.some(
    (c) =>
      c.c === 'BetweenClockCondition' ||
      c.c === 'LunarCalendarCondition' ||
      c.c === 'GameDayPassCondition' ||
      c.c === 'HaveStoryFinishCondition',
  );
}

async function runHeadlessGraphsForCandidates(
  candidateIds: string[],
  onWorldMap = false,
): Promise<void> {
  if (!storyEngine.index || candidateIds.length === 0) return;
  const ctx: StoryEvaluationContext = {
    ...buildStoryEvalContext(),
    onWorldMap: onWorldMap || worldMapUI.isOpen,
  };
  const cb = buildHeadlessStoryCallbacks();
  for (const sid of new Set(candidateIds)) {
    if (nonHeadlessStoryIds.has(sid)) continue;
    if (
      storyEngine.completedStories.has(sid) ||
      storyEngine.closedStories.has(sid) ||
      storyEngine.timedOutStories.has(sid)
    ) {
      continue;
    }
    const g = await storyEngine.getStoryGraph(sid);
    if (!g) continue;
    if (!g.headless) {
      nonHeadlessStoryIds.add(sid);
      continue;
    }
    await storyEngine.executeHeadlessGraph(g, ctx, cb);
  }
}

async function runPendingHeadlessChecks(onWorldMap = false): Promise<void> {
  if (!storyEngine.index) return;
  const suspended = [
    ...Object.keys(storyEngine.suspendedNodes),
    ...scenario.suspendedNodes.keys(),
  ];
  const mapIds = currentMap ? storyEngine.getMapStoryIds(currentMap.id) : [];
  const candidates = [
    ...suspended,
    ...mapIds,
    ...(storyEngine.index.global ?? []),
  ];
  await runHeadlessGraphsForCandidates(candidates, onWorldMap);
}

async function checkAndTriggerMapStories(options: {
  trigger: 'map_enter' | 'tile_step' | 'proximity' | 'shichen_tick' | 'worldmap';
  onWorldMap?: boolean;
}): Promise<void> {
  const mapId = currentMap?.id ?? '';
  const onWm = Boolean(options.onWorldMap || worldMapUI.isOpen);
  if (!mapId && !onWm) return;
  if (
    loadingMap ||
    storyDirector.isActive ||
    storyCheckInFlight ||
    shellActive ||
    combatUI.isOpen ||
    dialogueUI.isOpen ||
    characterUI.isOpen ||
    relationsUI.isOpen
  ) {
    return;
  }
  if (!onWm && worldMapUI.isOpen) return;

  storyCheckInFlight = true;
  try {
    const ctx: StoryEvaluationContext = {
      ...buildStoryEvalContext(),
      onWorldMap: onWm,
    };
    const pending = await storyEngine.getPendingMapStories(mapId, ctx);
    const match = pending.find((entry) => {
      const g = entry.graph;
      if (isDevTemplateStory(g.id)) return false;
      if (!onWm && isWorldMapOnlyStory(g)) return false;
      const isSuspended = storyEngine.getSuspendedNodeIds(g.id, scenario).length > 0;
      if (options.trigger === 'tile_step' || options.trigger === 'proximity') {
        return isSuspended || hasStepOrProximityTrigger(g);
      }
      if (options.trigger === 'shichen_tick') {
        return isSuspended || hasTimeOrFollowupTrigger(g);
      }
      return true;
    });
    if (!match) return;
    if (
      loadingMap ||
      shellActive ||
      combatUI.isOpen ||
      dialogueUI.isOpen ||
      storyDirector.isActive ||
      (onWm && !worldMapUI.isRegionOpen) ||
      currentMap?.id !== mapId
    ) {
      return;
    }
    if (onWm && worldMapUI.isOpen) {
      worldMapUI.close();
    }
    storyEngine.markStarted(match.graph, timeSystem.day);
    storyDirector.begin();
    notifyReact();
    window.dispatchEvent(
      new CustomEvent('wuxia-play-story', {
        detail: { graph: match.graph, initialNodeId: match.initialNodeId },
      }),
    );
  } finally {
    storyCheckInFlight = false;
  }
}

async function handleExpiredStoryTimers(
  expiredTimers: ReturnType<ScenarioVM['checkExpiredTimers']>,
): Promise<void> {
  for (const rec of expiredTimers) {
    if (storyEngine.completedStories.has(rec.storyId) || storyEngine.closedStories.has(rec.storyId) ||
        storyEngine.timedOutStories.has(rec.storyId)) continue;
    if (rec.timeoutNodeId) {
      const g = await storyEngine.getStoryGraph(rec.storyId);
      if (g && g.nodes[rec.timeoutNodeId]) {
        storyEngine.suspendStory(rec.storyId, [rec.timeoutNodeId], scenario);
        continue;
      }
    }
    scenario.setFlag(`timeout_${rec.storyId}`);
    storyEngine.markTimedOut(rec.storyId);
  }
  await runPendingHeadlessChecks(worldMapUI.isOpen);
  await checkAndTriggerMapStories({
    trigger: 'shichen_tick',
    onWorldMap: worldMapUI.isOpen,
  });
}

function isMapLocked(mapId: string, mapName?: string): boolean {
  const name = mapName ?? mapsIndex.find((m) => m.id === mapId)?.name;
  return isSecretMapLocked(mapId, name, scenario.flags, adminMode.enabled);
}

function getVisibleGateways(map: MapData): MapData['gateways'] {
  return map.gateways.filter((g) => g.enabled !== false && !isMapLocked(g.targetMapId));
}

function syncDiscovery(): void {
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
        ? '🧘 Bắt đầu Tọa Thiền vận công (hồi Sinh lực, Nội lực, Thể lực)... Di chuyển hoặc bấm [Z] để dừng.'
        : '🪑 Ngồi nghỉ điều tức hồi Thể lực & Sinh lực... Di chuyển hoặc bấm [Z] để dừng.',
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
  const catalogSkills = KungfuSkillAdapter.buildSkillsForLoadout(
    kungfu.equippedExternals,
    kungfu.equippedInternal,
    kungfu.levels,
  );
  if (catalogSkills.length > 0) return catalogSkills;
  const out: SkillDef[] = [];
  const learnedExt = kungfu.equippedExternals
    .map((id) => kungfu.getKungfu(id))
    .filter((k): k is NonNullable<typeof k> => Boolean(k));
  const fallbackExt = kungfu.getLearnedList().filter((k) => k.category !== 'internal').slice(0, 4);
  const picks = learnedExt.length > 0 ? learnedExt : fallbackExt;

  const pickVfxAndShape = (
    name: string,
    outerType: string,
    idx: number,
    rarity: number,
  ): {
    vfx: SkillDef['vfx'];
    shape: SkillDef['shape'];
    debuff?: SkillDef['applyDebuff'];
  } => {
    const low = `${name} ${outerType}`.toLowerCase();
    if (/độc|xà|hạt|cổ/.test(low)) {
      return { vfx: 'poison', shape: 'fan', debuff: { id: 'poison', name: 'Trúng Độc', turns: 2, value: 14 + rarity * 4 } };
    }
    if (/hỏa|viêm|dương|liệt|phần/.test(low)) {
      return { vfx: 'fire', shape: 'cross', debuff: { id: 'bleed', name: 'Chảy Máu', turns: 2, value: 15 + rarity * 4 } };
    }
    if (/lôi|điện|chấn/.test(low)) {
      return { vfx: 'thunder', shape: 'cross', debuff: { id: 'stun', name: 'Choáng', turns: 1, value: 1 } };
    }
    if (/băng|hàn|tuyết|sương/.test(low)) {
      return { vfx: 'ice', shape: 'line', debuff: { id: 'internal_injury', name: 'Nội Thương', turns: 2, value: 8 } };
    }
    if (/phật|kim cang|như lai|đại bi|la hán/.test(low)) {
      return { vfx: 'gold', shape: 'diamond', debuff: { id: 'armor_break', name: 'Phá Giáp', turns: 2, value: 0.35 } };
    }
    if (/thương|trường|côn|bút/.test(low)) {
      return { vfx: 'pierce', shape: 'line', debuff: idx > 0 ? { id: 'armor_break', name: 'Phá Giáp', turns: 2, value: 0.35 } : undefined };
    }
    if (/đao|phủ/.test(low)) {
      return { vfx: idx === 0 ? 'slash' : 'heavy_slash', shape: idx === 0 ? 'single' : 'fan', debuff: idx > 0 ? { id: 'bleed', name: 'Chảy Máu', turns: 2, value: 12 + rarity * 4 } : undefined };
    }
    if (/kiếm/.test(low)) {
      return { vfx: idx === 0 ? 'slash' : idx === 1 ? 'qi_wave' : 'crimson', shape: idx === 0 ? 'single' : idx === 1 ? 'line' : 'cross', debuff: idx === 1 ? { id: 'armor_break', name: 'Phá Giáp', turns: 2, value: 0.35 } : undefined };
    }
    if (/chưởng|quyền|chỉ/.test(low)) {
      return { vfx: idx === 0 ? 'palm' : 'gold', shape: idx === 0 ? 'single' : 'fan', debuff: idx === 1 ? { id: 'stun', name: 'Điểm Huyệt', turns: 1, value: 1 } : undefined };
    }
    if (/âm|cầm|tiêu|địch|quạt/.test(low)) {
      return { vfx: 'dark', shape: 'diamond', debuff: { id: 'internal_injury', name: 'Nội Thương', turns: 2, value: 8 } };
    }
    const cycle: Array<{ vfx: SkillDef['vfx']; shape: SkillDef['shape'] }> = [
      { vfx: 'slash', shape: 'single' },
      { vfx: 'pierce', shape: 'line' },
      { vfx: 'heavy_slash', shape: 'fan' },
      { vfx: 'qi_wave', shape: 'cross' },
    ];
    return { ...cycle[idx % cycle.length], debuff: idx === 1 ? { id: 'armor_break', name: 'Phá Giáp', turns: 2, value: 0.35 } : undefined };
  };

  for (let i = 0; i < Math.min(4, picks.length); i++) {
    const kf = picks[i];
    const lv = Math.max(1, kungfu.levels[kf.id] ?? 1);
    const style = pickVfxAndShape(kf.name, kf.outerType || '', i, kf.rarity);
    const isAoe = style.shape !== 'single';
    out.push({
      id: `kf_${kf.id}`,
      name: `${kf.name} (T.${lv})`,
      type: 'attack',
      desc: kf.desc || `Chiêu thức ${kf.name} tầng ${lv}`,
      mpCost: i === 0 ? 0 : Math.min(35, 10 + kf.rarity * 6),
      cooldown: i === 0 ? 0 : Math.min(3, 1 + Math.floor(kf.rarity / 2)),
      range: kf.outerType === 'Trường binh' || kf.outerType === 'Âm luật' ? 2 : isAoe ? 2 : 1,
      aoe: style.shape === 'diamond' || style.shape === 'cross' ? 1 : 0,
      shape: style.shape,
      power: Number((1.05 + lv * 0.08 + kf.rarity * 0.16).toFixed(2)),
      critBonus: 8 + kf.rarity * 5,
      sfx: i === 0 ? 'skill101.wav' : 'skill102.wav',
      vfx: style.vfx,
      anim: i === 0 ? 'attack' : 'skill',
      applyDebuff: style.debuff,
    });
  }
  if (out.length === 0) {
    out.push(
      {
        id: 'basic_strike',
        name: 'Phá Phong Quyền',
        type: 'attack',
        desc: 'Đòn đánh cơ bản không tốn Nội lực.',
        mpCost: 0,
        cooldown: 0,
        range: 1,
        aoe: 0,
        shape: 'single',
        power: 1.05,
        critBonus: 8,
        sfx: 'skill101.wav',
        vfx: 'palm',
        anim: 'attack',
      },
      {
        id: 'basic_cleave',
        name: 'Hoành Tảo Thiên Quân',
        type: 'attack',
        desc: 'Quét ngang hình quạt 3 ô, gây Chảy Máu.',
        mpCost: 14,
        cooldown: 1,
        range: 1,
        aoe: 0,
        shape: 'fan',
        power: 1.25,
        critBonus: 12,
        sfx: 'skill102.wav',
        vfx: 'heavy_slash',
        anim: 'skill',
        applyDebuff: { id: 'bleed', name: 'Chảy Máu', turns: 2, value: 14 },
      },
    );
  }
  const mainInt = kungfu.equippedInternal ? kungfu.getKungfu(kungfu.equippedInternal) : undefined;
  const intLv = mainInt ? Math.max(1, kungfu.levels[mainInt.id] ?? 1) : 1;
  out.push({
    id: 'qi_recover',
    name: mainInt ? `${mainInt.name} · Điều Tức` : 'Điều Tức Hồi Khí',
    type: 'heal',
    desc: 'Vận nội công hồi phục Sinh lực và tạo hộ thuẫn chân khí.',
    mpCost: 12,
    cooldown: 2,
    range: 0,
    aoe: 0,
    shape: 'single',
    power: 0,
    critBonus: 0,
    sfx: 'skill103.wav',
    vfx: 'heal',
    anim: 'skill',
    healAmount: 48 + intLv * 14,
    shieldAmount: 28 + intLv * 6,
  });
  return out;
}

function enterMapCombatVisuals(extraNpcIds: Iterable<string> = []): void {
  hero.container.visible = false;
  const hiddenIds = new Set<string>(extraNpcIds);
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

function launchBattle(
  battleId: string,
  options?: { ambush?: boolean; skipFormation?: boolean; enemyNames?: string[] },
  onComplete?: (outcome: 'win' | 'lose' | 'escape', result?: CombatResult) => void,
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
    void combatUI.openBattleField(battleId, undefined, {
      playerLevel: player.level,
      ambush: options?.ambush,
      skipFormation: options?.skipFormation,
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
  activeBattleNpc = npc;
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
      gx: 5,
      gy: 2,
    },
  ];

  // Pull up to 1 nearby packmate / same-faction ally into hostile battles (authentic Hero's Adventure pack combat!)
  if (mode !== 'spar' && npc.factionId) {
    const nearbyAllies = npcManager.spawned
      .filter(
        (n) =>
          n.def.id !== npc.id &&
          n.def.factionId === npc.factionId &&
          (n.a - hero.a) ** 2 + (n.b - hero.b) ** 2 <= 64,
      )
      .slice(0, 2);
    const slots: Array<[number, number]> = [[5, 1], [5, 3]];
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
        gx: slots[idx][0],
        gy: slots[idx][1],
      });
    });
  }

  const enc: EncounterDef = {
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
  canBond: (npc) => !npc.id.startsWith('resident_') && relations.getFavor(npc.id) >= 40,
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
        if (entry) {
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
        if (candidate && kungfu.learnKungfu(candidate.id)) {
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
      const favor = relations.getFavor(npc.id);
      if (favor < 25 && !heroProfile.partyIds.has(npc.id)) {
        showToast(`Cần Hảo cảm ≥ 25 với ${npc.name} để mời nhập đội (hiện ${favor}).`);
        return;
      }
      const res = heroProfile.toggleParty(npc.id);
      if (res === 'joined') showToast(`${npc.name} đã gia nhập đội ngũ!`);
      else if (res === 'left') showToast(`${npc.name} tạm rời đội ngũ.`);
      else showToast('Đội ngũ đã đầy (tối đa 5 đồng đội).');
      syncResidents();
      notifyReact();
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
  onToggleParty: (npc) => {
    const favor = relations.getFavor(npc.id);
    if (favor < 25 && !heroProfile.partyIds.has(npc.id)) {
      showToast(`Cần Hảo cảm ≥ 25 với ${npc.name} để mời nhập đội (hiện ${favor}).`);
      return;
    }
    const res = heroProfile.toggleParty(npc.id);
    audio.playUi('click');
    if (res === 'joined') showToast(`${npc.name} đã gia nhập đội ngũ!`);
    else if (res === 'left') showToast(`${npc.name} tạm rời đội ngũ.`);
    else showToast('Đội ngũ đã đầy (tối đa 5 đồng đội).');
    syncResidents();
    notifyReact();
  },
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

const characterUI = new CharacterUI(player, {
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
      martialExp: kungfu.martialExp,
      activeCultivateId: kungfu.activeCultivateId,
      equippedInternal: kungfu.equippedInternal,
      equippedExternals: kungfu.equippedExternals,
      points: [...kungfu.unlockedAcupoints],
      forge: forge.levels,
      fiefUnlocked: dlcSystem.fiefUnlocked,
      storySnapshot: storyEngine.exportSnapshot(),
    }));
  } catch { /* Browser storage can be unavailable. */ }
}

function loadProgress(): void {
  try {
    const raw = localStorage.getItem(progressKey);
    if (!raw) return;
    const data = JSON.parse(raw);
    resumeMotion = data.npcMotion ?? {};
    scenario.flags = new Set(data.flags ?? []);
    scenario.endings = new Set(data.endings ?? []);
    if (typeof data.day === 'number') timeSystem.day = data.day;
    if (typeof data.hour === 'number') timeSystem.hour = data.hour;
    if (data.profile) {
      Object.assign(heroProfile, data.profile, {
        partyIds: new Set(data.profile.partyIds ?? []),
        ownedPets: new Set(data.profile.ownedPets ?? []),
        completedBounties: new Set(data.profile.completedBounties ?? []),
      });
    }
    if (data.lifeXp) lifeSkills.xp = data.lifeXp;
    if (data.lifeCounts) lifeSkills.counts = data.lifeCounts;
    if (data.kungfu && Object.keys(data.kungfu).length > 0) kungfu.levels = data.kungfu;
    if (typeof data.martialExp === 'number') kungfu.martialExp = data.martialExp;
    if (typeof data.activeCultivateId === 'string') kungfu.activeCultivateId = data.activeCultivateId;
    if (typeof data.equippedInternal === 'string') kungfu.equippedInternal = data.equippedInternal;
    if (Array.isArray(data.equippedExternals)) kungfu.equippedExternals = data.equippedExternals;
    if (Array.isArray(data.points)) kungfu.unlockedAcupoints = new Set(data.points);
    if (data.forge) forge.levels = data.forge;
    if (typeof data.fiefUnlocked === 'boolean') dlcSystem.fiefUnlocked = data.fiefUnlocked;
    if (data.storySnapshot) {
      storyEngine.importSnapshot(data.storySnapshot);
    } else {
      if (Array.isArray(data.completedStories)) storyEngine.completedStories = new Set(data.completedStories);
      if (Array.isArray(data.journalLogs)) storyEngine.journalLogs = data.journalLogs;
    }
  } catch { /* Continue with the player record if the companion save is corrupt. */ }
}

function notifyReact(): void {
  if (currentMap) saveProgress();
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
    },
    relations: relations.snapshot(),
    profile: {
      ...heroProfile,
      partyIds: [...heroProfile.partyIds],
      ownedPets: [...heroProfile.ownedPets],
      completedBounties: [...heroProfile.completedBounties],
    },
    lifeXp: { ...lifeSkills.xp },
    kungfu: { ...kungfu.levels },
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
    tailoredItems: [],
    platformSettings: { mods: modManager.mods },
    petStates: structuredClone(heroProfile.petStates) as Record<string, unknown>,
    fiefGarrison: { garrison: fiefSharedData.garrison, caretakers: fiefSharedData.caretakers } as Record<string, unknown>,
    bountyState: bountyManager.exportSnapshot() as unknown as Record<string, unknown>,
    storySnapshot: storyEngine.exportSnapshot() as unknown as Record<string, unknown>,
    discovery: worldDiscovery.exportSnapshot() as unknown as Record<string, unknown>,
    fowRevealed: fowManager.exportState(),
    dlcEnabled: { ...dlcSystem.enabled },
    completedBounties: [...heroProfile.completedBounties],
    weather: { kind: weatherManager.weather, ticksLeft: 0 },
  };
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
    }
    if (activeBattleNpc && (activeBattleNpc.isWildBeast || (activeBattleNpc.isBandit && !activeBattleNpc.uid))) {
      defeatedEnemiesToday.add(activeBattleNpc.id);
      const dropPool = shopCatalog.filter((it) => it.type === 'consumable' || it.category === 'material');
      const loot = dropPool.length > 0 ? dropPool[Math.floor(Math.random() * dropPool.length)] : null;
      if (loot) {
        player.addItem(loot.id, 1);
        dropTxt = `, rơi 【${loot.name}】`;
      }
      syncResidents(true);
    }
    activeBattleNpc = null;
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
    activeBattleNpc = null;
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
      cb(outcome, victoryRes ?? undefined);
    }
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

function openNpcDialogue(npc: NpcDef): void {
  if (npc.isWildBeast) {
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
    void runHeadlessGraphsForCandidates(storyEngine.getNpcStoryIds(npc.uid));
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
    storyDirector.cleanup();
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
    audio.playBgmForMap(mapId);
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
  } catch (err) {
    console.error('openMap failed:', mapId, err);
    showToast(`Lỗi khi mở map ${mapId}: ${String(err)}`, 4000);
  } finally {
    loadingMap = false;
    setLoading(false);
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
  let wasOnRegion = false;
  const observer = new MutationObserver(() => {
    const regionOpen = worldMapUI.isRegionOpen;
    if (regionOpen && !wasOnRegion) {
      void runPendingHeadlessChecks(true);
      void checkAndTriggerMapStories({ trigger: 'worldmap', onWorldMap: true });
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

  gameRoot.addEventListener('pointerdown', (e) => {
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
      achFullRes, npcServRes, vidManRes,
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
    ]);
    await storyEngine.init();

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
    setAnimationClips(animClips);
    setPortraitIndex(portByName);
    kungfu.init(catalogs.kungfu, catalogs.acupoints);
    heroProfile.setPetCatalog(catalogs.pets);
    const hasSave = player.hasSavedGame();

    calendar = new NpcCalendar(await calendarRes.json(), allNpcs);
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
      fetch('./data/fief_extended.json')
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => { if (d) fiefExtended = d as FiefExtendedConfig; })
        .catch(() => {}),
    ]);
    await calendar.loadFullNpcs('./data/npcs_full.json', (id) => player.getItem(id));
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
        if (autoDefault && currentMap) audio.playBgmForMap(currentMap.id);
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
      onRevertName: (uid) => {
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
    player.onSaved = saveProgress;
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
    });

    window.addEventListener('wuxia-screen-change', (ev) => {
      const detail = (ev as CustomEvent<{ screen: string; overlayOpen?: boolean } | string>).detail;
      if (typeof detail === 'string') {
        shellActive = detail !== 'playing';
      } else {
        shellActive = detail.screen !== 'playing' || Boolean(detail.overlayOpen);
      }
      if (shellActive) keys.clear();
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
        timeSystem.advanceShichen(hours);
        heroProfile.stamina = Math.min(heroProfile.maxStamina, heroProfile.stamina + hours * 22);
        heroProfile.mood = Math.min(heroProfile.maxMood, heroProfile.mood + hours * 6);
        audio.playUi('consume');
        syncResidents();
        refreshPlayerBadge();
        notifyReact();
        showToast(`🛏 Ngủ ${hours} canh giờ: Thể lực ${heroProfile.stamina}/${heroProfile.maxStamina} · Tâm tình ${heroProfile.mood}/${heroProfile.maxMood}!`, 3200);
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
        adminMode.setEnabled(isAdmin);
        playedCityVideos.clear();
        storyEngine.reset();
        storyEngine.markVideoWatched('AfterCreatePlayer');
        player.reset();
        relations.reset(allNpcs);
        kungfu.reset();
        kungfu.ensureStarterKungfu(profile.weaponFocus);
        forge.reset();
        scenario.reset();
        timeSystem.day = 1;
        timeSystem.hour = 4;
        resumeMotion = {};
        heroProfile.reset();
        lifeSkills.reset();
        killStanceActive = false;
        currentTalkingNpcUid = null;
        lastBattleResultCode = null;
        activeMiningInteractable = null;
        heroActiveBuffs.clear();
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
        worldDiscovery.reset(isAdmin || profile.difficultyId === 'diff100');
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

        if (isAdmin) {
          applyAdminUnlocks();
          // Admin Khoi nguyen spawns cleanly in Vô Danh Tiểu Thôn (1100) for fast full-world testing (still can run Role1-1 anytime from Ký sự!)
          storyEngine.markCompleted('Role1-1', 1);
          player.save('1100', 6, 16);
          refreshPlayerBadge();
          void hero.setAppearance(profile.charId);
          void openMap('1100', [6, 16]);
          showToast(`👑 Chào mừng Admin Khoi nguyen! Đã mở khóa toàn bộ 449 bản đồ, 614 võ công, 84 huyệt, 110 thiên phú, ${(storyEngine.index?.totalMasterStories ?? 2113).toLocaleString('vi')} sự kiện & Gia Viên!`, 5200);
        } else {
          syncDiscovery();
          // Authentic Hero's Adventure opening: Forest Ambush Map 5006 -> Role1-1 (Lạc Thiên Tuyết vs Hoa Thanh Thanh) -> Phá Miếu 1301 -> Mê Tung Lâm 1400 -> Vô Danh Tiểu Thôn 1100!
          player.save('5006', 12, 12);
          refreshPlayerBadge();
          void hero.setAppearance(profile.charId);
          void openMap('5006');
        }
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
      onAdminLearnKungfu: (id) => {
        if (!adminMode.enabled) return;
        if (kungfu.learnKungfu(id)) {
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
        if (player.silver < rec.costSilver) return;
        player.addSilver(-rec.costSilver);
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
        if (storyEngine.completedStories.has(closedId)) scenario.cancelTimer(closedId);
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
          worldDiscovery.recordVisit('1100', '1000');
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
        onParty: (npcUid, join) => {
          const found = findNpcByUid(npcUid);
          if (found) {
            if (join) heroProfile.partyIds.add(found.id);
            else heroProfile.partyIds.delete(found.id);
            syncResidents();
            notifyReact();
          }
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
          if (show) {
            worldDiscovery.recordVisit(mapId, worldMapUI.findRegionForMap(mapId));
            syncDiscovery();
          }
        },
        onTravel: (mapId, pos) => {
          if (mapId === '600') {
            openReactPanel('pagoda');
          } else if (mapsIndex.some((m) => m.id === mapId)) {
            void openMap(mapId, pos, currentMap?.id);
          }
        },
        onFight: (battleName, req) => {
          const bid = req?.battleId || battleName;
          launchBattle(bid, undefined, (outcome) => {
            const resumed = storyEngine.resumeAfterFight(outcome);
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
        onShowBonds: (_npcUid, onDone) => {
          openReactPanel('bonds', {
            bondTab: 'bonds',
            onStoryBondsDone: onDone,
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
        } catch {
          showToast('Không thể lưu. Hãy kiểm tra dung lượng trình duyệt.');
        }
      },
      onLoadSlot: (rawSlot) => {
        const slot = migrateSaveSlot(rawSlot);
        if (slot.player.name) player.name = slot.player.name;
        player.charId = !slot.player.charId || slot.player.charId === '126' ? '100' : slot.player.charId;
        player.level = slot.player.level;
        player.exp = slot.player.exp;
        player.silver = slot.player.silver;
        player.baseStats = { ...slot.player.baseStats };
        player.equipment = { ...slot.player.equipment };
        player.inventory = structuredClone(slot.player.inventory);
        player.completedConditions = new Set(slot.player.completedConditions);
        player.claimedQuests = new Set(slot.player.claimedQuests);
        relations.restore(slot.relations);
        heroProfile.reset();
        if (slot.profile) {
          const p = slot.profile as Record<string, unknown>;
          Object.assign(heroProfile, structuredClone(p), {
            partyIds: new Set((p.partyIds as string[] | undefined) ?? []),
            ownedPets: new Set((p.ownedPets as string[] | undefined) ?? []),
            completedBounties: new Set((p.completedBounties as string[] | undefined) ?? []),
          });
        }
        if (slot.lifeXp) lifeSkills.xp = { ...slot.lifeXp };
        player.traitName = slot.player.traitName ?? '';
        kungfu.levels = { ...slot.kungfu };
        if (slot.equippedInternal) kungfu.equippedInternal = slot.equippedInternal;
        if (slot.equippedExternals) kungfu.equippedExternals = [...slot.equippedExternals];
        kungfu.unlockedAcupoints = new Set(slot.acupoints);
        forge.levels = { ...slot.forgeLevels };
        scenario.flags = new Set(slot.storyFlags);
        scenario.endings = new Set(slot.endings);
        scenario.tagNums = new Map(Object.entries(slot.tagNums ?? {}));
        if (slot.worldMutations) Object.assign(worldMutations, structuredClone(slot.worldMutations));
        if (slot.pagoda) pagodaManager.importState(slot.pagoda as unknown as Record<string, unknown>);
        if (Array.isArray(slot.bonds)) uiBonds.importState(slot.bonds as Array<{ npcId: string; bondType: number; day: number }>);
        if (slot.sworn && 'groupName' in slot.sworn) swornManager.sworn = slot.sworn as unknown as typeof swornManager.sworn;
        if (slot.factions) factionManager.importState(slot.factions as Record<string, unknown>);
        if (Array.isArray(slot.customKungfu)) dynamicKungfuManager.customKungfus = slot.customKungfu as typeof dynamicKungfuManager.customKungfus;
        if (slot.petStates && typeof slot.petStates === 'object') {
          Object.assign(heroProfile.petStates, structuredClone(slot.petStates));
        }
        if (slot.bountyState && 'activeTasks' in slot.bountyState) {
          bountyManager.importSnapshot(slot.bountyState as unknown as Parameters<typeof bountyManager.importSnapshot>[0]);
        }
        if (slot.storySnapshot) {
          storyEngine.importSnapshot(slot.storySnapshot as Parameters<typeof storyEngine.importSnapshot>[0]);
        }
        if (slot.fowRevealed) fowManager.importState(slot.fowRevealed);
        if (slot.dlcEnabled) Object.assign(dlcSystem.enabled, slot.dlcEnabled);
        if (slot.discovery) worldDiscovery.importSnapshot(slot.discovery as unknown as Parameters<typeof worldDiscovery.importSnapshot>[0]);
        timeSystem.day = slot.day;
        timeSystem.hour = slot.shichenIndex;
        resumeMotion = slot.npcMotion ?? {};
        syncDiscovery();
        refreshPlayerBadge();
        notifyReact();
        void hero
          .setAppearance(player.charId)
          .then(() => openMap(slot.mapId, [slot.player.lastA ?? 65, slot.player.lastB ?? 65]));
        showToast(`Đã tải Ô #${slot.slotId}: ${slot.heroName}`);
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
        launchBattle(
          payload.battleId,
          { enemyNames: [`Thông Thiên Tháp Tầng ${payload.floor}`] },
          (outcome) => {
            const won = outcome === 'win';
            payload.onBattleComplete(won);
            openReactPanel('pagoda');
          },
        );
      },
      onCompetitionBattle: (payload) => {
        launchBattle(
          `comp_${payload.competitionId}_r${payload.round}`,
          { enemyNames: [payload.opponentName] },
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
        player.removeItem(payload.item.id, 1);
        npcManager.poisonNpc(target.id);
        lifeSkills.recordActivity('ls_poison', 50);
        heroProfile.addVirtue('benevolence', -6);
        if (!hero.stealth) relations.addFavor(target.id, -30);
        npcManager.refreshRelationColors(relations);
        refreshPlayerBadge();
        notifyReact();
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
        showToast(`📜 Đã nhận treo thưởng 【${task.title}】!`, 2400);
      },
      onBountyTurnedIn: (task, res) => {
        if (res.ok) {
          heroProfile.completedBounties.add(task.id);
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
          const parsed = migrateSaveSlot(JSON.parse(json) as FullSaveSlot);
          window.setTimeout(() => {
            if (parsed.player) {
              player.name = parsed.player.name || player.name;
              player.silver = parsed.player.silver;
              player.level = parsed.player.level;
              if (parsed.mapId) void openMap(parsed.mapId, [parsed.player.lastA ?? 12, parsed.player.lastB ?? 12]);
            }
          }, 50);
          showToast('Đã khôi phục bản lưu từ Cloud Vault cục bộ!', 2800);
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
        timeSystem.tick(dt);
        worldInteractables.onDayChanged(timeSystem.day);
        const qNow = quarterOfDay(timeSystem.hour);
        if (qNow !== lastTickQuarter || timeSystem.day !== lastTickDay) {
          lastTickQuarter = qNow;
          lastTickDay = timeSystem.day;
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

        const petBoost = 1 + (heroProfile.getActivePet()?.speedBonus ?? 0) / 100;
        const visibleGates = getVisibleGateways(currentMap);
        hero.update(dt * petBoost, dx, dy, keys.has('shift') || pad.pressed.sprint, collision, visibleGates);
        worldInteractables.update(hero.a, hero.b);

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

        // AUTO-ENTER GATEWAY: stepping onto a glowing blue gateway tile transitions automatically without pressing E!
        if (hero.steppedGateway) {
          const gw = hero.steppedGateway;
          hero.steppedGateway = null;
          hero.clearPath();
          enterGateway(gw);
          return;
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
        ? `${nextPrompt.kind}:${nextPrompt.id}:${nextPrompt.label}:${nextPrompt.subLabel ?? ''}`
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

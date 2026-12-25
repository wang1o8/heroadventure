import type { PetDef, TraitDef } from './heroAttributes';
import type { AcupointBranchDef, KungfuDef } from './kungfuSystem';

export interface FactionDef {
  id: string;
  rawKey: string;
  name: string;
  factionType: number;
}

export interface RecipeIngredient {
  id: string;
  name: string;
  qty: number;
  image: string | null;
}

export interface RecipeItemDef {
  id: string;
  itemId: string;
  name: string;
  desc: string;
  rarity: number;
  price: number;
  image: string | null;
  needLevel: number;
  costSilver: number;
  ingredients: RecipeIngredient[];
}

export interface RecipeCategoryDef {
  id: string;
  label: string;
  skillId: string;
  recipes: RecipeItemDef[];
}

export interface BountyDef {
  id: string;
  uid: number;
  rank: string;
  rarity: number;
  title: string;
  desc: string;
  taskType: 'battle' | 'deliver';
  encounterId: string;
  rewardSilver: number;
  rewardExp: number;
  rewardFame: number;
}

export interface EndingDef {
  id: string;
  uid: number;
  title: string;
  desc: string;
  image: string | null;
}

export interface WorldMapCityPin {
  mapId: string;
  sprite: string;
  x: number;
  y: number;
  w: number;
  h: number;
  xPct: number;
  yPct: number;
}

export interface OverworldLocationDef {
  mapId: string;
  name: string;
  fullName: string;
  xPct: number;
  yPct: number;
  w: number;
  h: number;
  buildingSprite: string | null;
  iconType: string;
  playable: boolean;
  dlc: string | null;
}

export interface OverworldRegionDef {
  id: string; // '1000'..'1007'
  name: string;
  desc: string;
  continentX: number;
  continentY: number;
  dlc: string | null;
  bg: string;
  locations: OverworldLocationDef[];
}

export interface AreaMinimapPin {
  key: string;
  label: string;
  targetMapId: string | null;
  x: number;
  y: number;
  xPct: number;
  yPct: number;
}

export interface AreaMinimapDef {
  root: string;
  hdImage: string | null;
  pins: AreaMinimapPin[];
}

export interface AreaMinimapsData {
  hdImages: Record<string, string>;
  areas: Record<string, AreaMinimapDef>;
}

export type DlcId = 'dlc1' | 'dlc2' | 'dlc3' | 'dlc4' | 'dlc5';

export interface DlcPackDef {
  id: DlcId;
  code: string;
  name: string;
  subtitle: string;
  desc: string;
  banners: string[];
  defaultEnabled: boolean;
  mode?: number;
  storyGroup?: string;
  eventCount?: number;
}

export interface FiefBuildingDef {
  id: string;
  rawKey: string;
  name: string;
  desc: string;
  toMapId: string;
  maxLevel: number;
  baseCost: number;
  bonusType: string;
}

export interface Dlc3PortraitDef {
  id: string;
  name: string;
  image: string;
}

export interface DifficultyDef {
  id: string;
  name: string;
  image: string;
  desc: string;
  expMult: number;
  enemyMult: number;
  bonusSilver: number;
}

export interface DlcManifest {
  dlcs: DlcPackDef[];
  fiefBuildings: FiefBuildingDef[];
  dlc3Portraits: Dlc3PortraitDef[];
  difficulties: DifficultyDef[];
}

export interface CreateRoleTraitDef {
  id: string;
  uid: number;
  name: string;
  desc: string;
  rarity: number; // 3=Kim(Gold), 2=Tử(Purple), 1=Lam(Blue), 0=Lục(Green)
  traitType: number;
  playerUse: boolean;
  genRate: number;
  cost: number;
  bonusCoin: number;
  bonuses: Record<string, number>;
  unlockedByDefault?: boolean;
  unlockAchUid?: number;
  unlockAchName?: string;
  unlockAchDesc?: string;
  unlockAchPts?: number;
}

export interface AchievementFullDef {
  uid: number;
  id: string;
  name: string;
  desc: string;
  traitUid: number;
  traitPoints: number;
  dlcTag: number;
  secret: boolean;
  params: string[];
}

export interface NpcServicesData {
  carriageNpcUids: number[];
  carriageDestinations: Array<{
    mapId: string;
    name: string;
    region: string;
    fare: number;
    hours: number;
    dlc?: string;
    requiresFief?: boolean;
  }>;
}

export interface VideoSubtitleCue {
  startMs: number;
  endMs: number;
  text: string;
}

export interface VideoCutsceneDef {
  id: string;
  url: string;
  title: string;
  trigger?: string;
  mapId?: string;
  time?: 'day' | 'night';
  bannerUrl?: string;
  cues?: VideoSubtitleCue[];
}

export interface VideoManifestData {
  count: number;
  videos: VideoCutsceneDef[];
}

export interface OriginPresetDef {
  id: string;
  uid: number;
  kungfuCn: string;
  kungfuName: string;
  weaponCn: string;
  weaponName: string;
  bonusCoin: number;
}

export interface CreateRoleData {
  playerTraits: CreateRoleTraitDef[];
  originPresets: OriginPresetDef[];
  difficulties: Array<{
    uid: number;
    id: string;
    name: string;
    info: string;
    mainProp: number;
    traitCount: number;
    traitLocks: number;
    kungfuCount: number;
  }>;
  rarityCounts: Record<string, number>;
  baseTraitPoints?: number;
  freeModeTraitPoints?: number;
  totalAchievementPoints?: number;
}

export interface GameCatalogs {
  kungfu: KungfuDef[];
  acupoints: AcupointBranchDef[];
  traits: TraitDef[];
  factions: FactionDef[];
  recipes: RecipeCategoryDef[];
  pets: PetDef[];
  bounties: BountyDef[];
  endings: EndingDef[];
  thumbnails: Record<string, string>;
  worldCities: Record<string, WorldMapCityPin[]>;
  overworldRegions: OverworldRegionDef[];
  areaMinimaps: AreaMinimapsData;
  colorMinimaps: Record<string, string>;
  titleBanners: Record<string, string>;
  dlcManifest: DlcManifest;
  createRoleData: CreateRoleData;
  achievementsFull: AchievementFullDef[];
  npcServices: NpcServicesData;
  videoManifest: VideoManifestData;
}

export type BuffId =
  | 'armor_break'
  | 'bleed'
  | 'poison'
  | 'stun'
  | 'silence'
  | 'burn'
  | 'freeze'
  | 'internal_injury'
  | 'atk_up'
  | 'def_up'
  | 'spd_up'
  | 'spd_down'
  | 'blind'
  | 'crit_up'
  | 'damage_guard'
  | 'damage_share'
  | 'splash'
  | 'counter'
  | 'reflect_immune'
  | 'reflect'
  | 'anti_crit';

export interface BuffDef {
  stackable?: boolean;
  id: BuffId;
  name: string;
  turns: number;
  value: number;
}

export interface BuffInstance extends BuffDef {
  remaining: number;
}

export type SkillShape = 'single' | 'line' | 'cross' | 'fan' | 'diamond';

export type VfxRole =
  | 'slash'
  | 'pierce'
  | 'heavy_slash'
  | 'crimson'
  | 'fire'
  | 'thunder'
  | 'ice'
  | 'qi_wave'
  | 'wave'
  | 'gold'
  | 'palm'
  | 'shield'
  | 'heal'
  | 'poison'
  | 'dark'
  | 'crit';

export interface VfxSequence {
  category: string;
  rgb: number[];
  width: number;
  height: number;
  frames: string[];
}

export interface VfxManifest {
  roles: Record<string, string>;
  sequences: Record<string, VfxSequence>;
}

export interface JuezhaoSpecial {
  kind: 'summon' | 'heal' | 'buff' | 'aura' | 'repel' | 'damage';
  summonCount?: number;
  summonName?: string;
  summonHp?: number;
  summonAtk?: number;
  summonDef?: number;
  summonSpd?: number;
  healLostPct?: number;
  healMaxPct?: number;
  healMpPct?: number;
  atbSpeedPct?: number;
  shieldHits?: number;
  auraBuff?: boolean;
  drawBackDist?: number;
  atbDelta?: number;
  petBuff?: boolean;
  duration?: number;
  specialScale?: boolean;
}

export interface SkillDef {
  id: string;
  name: string;
  type: 'attack' | 'buff' | 'heal' | 'summon';
  desc: string;
  mpCost: number;
  cooldown: number;
  range: number;
  aoe: number;
  shape?: SkillShape;
  power: number;
  critBonus: number;
  sfx: string;
  vfx: VfxRole;
  anim: 'attack' | 'skill';
  applyDebuff?: BuffDef;
  applyBuff?: BuffDef;
  shieldAmount?: number;
  healAmount?: number;
  healLostPct?: number;
  healMaxPct?: number;
  healMpPct?: number;
  auraIds?: string[];
  sourceKungfuId?: string;
  damageType?: 'physical' | 'internal' | 'mixed';
  couldDualStrike?: boolean;
  couldTriggerMegaBlow?: boolean;
  spArtsRate?: number;
  juezhaoSpecial?: JuezhaoSpecial;
  summonCount?: number;
  summonName?: string;
  summonStats?: { maxHp: number; atk: number; def: number; spd: number };
  atbDelta?: number;
  teamTarget?: boolean;
  castBuffUids?: number[];
}

export interface PassiveKungfuBonuses {
  atkFlat: number;
  defFlat: number;
  critBonus: number;
  critMultBonus: number;
  dualStrikeChance: number;
  antiCrit: number;
  damageSharePct?: number;
  splashPct?: number;
  counterBonus?: number;
  reflectImmune?: boolean;
  reflectPct: number;
  mpCostPct: number;
}

export interface CombatResourcesProvider {
  getBagItems?: () => BattleItemDef[];
  onConsumeItem?: (itemId: string, qty: number) => void;
  getActivePet?: () => SummonSpec | null;
  getSummonSpecs?: () => SummonSpec[];
  getSwornIds?: () => string[];
  getHiddenWeaponMastery?: () => number;
  getHeroAuras?: () => BattleAuraInstance[];
  getMeridianBonuses?: () => Pick<PassiveKungfuBonuses, 'damageSharePct' | 'splashPct'>;
  getHeroPassiveBonuses?: () => Partial<PassiveKungfuBonuses>;
}

export interface EnemyDef {
  id: string;
  name: string;
  rawName?: string;
  sprite: string;
  maxHp: number;
  maxMp?: number;
  atk: number;
  def: number;
  spd: number;
  moveRange: number;
  attackRange: number;
  gx: number;
  gy: number;
  auras?: BattleAuraInstance[];
  skills?: SkillDef[];
  dualStrikeChance?: number;
  critBonus?: number;
  critMultBonus?: number;
  antiCrit?: number;
  damageSharePct?: number;
  splashPct?: number;
  counterBonus?: number;
  reflectImmune?: boolean;
  reflectPct?: number;
  atkFlat?: number;
  defFlat?: number;
  mpCostPct?: number;
}

export interface CombatObstacle {
  id: string;
  name: string;
  kind?: 'crate' | 'barrel' | 'barricade' | 'boulder' | 'pillar';
  gx: number;
  gy: number;
  hp: number;
  maxHp: number;
  blocksMove: boolean;
  blocksLine: boolean;
  dropItemId?: string;
  dropSilver?: number;
  destroyed?: boolean;
}

export type LootEntry = string | { id: string; count?: number };

export interface EncounterDef {
  worldSpawns?: import('./worldSpawns').WorldSpawns;
  id: string;
  name: string;
  desc: string;
  rewardExp: number;
  rewardSilver: number;
  enemies: EnemyDef[];
  couldRetreat?: boolean;
  obstacles?: CombatObstacle[];
  victoryConds?: string[];
  loseConds?: string[];
  hiddenVictoryConds?: number[];
  hiddenLoseConds?: number[];
  loots?: string[];
  randomLoots?: LootEntry[];
  randomLootChance?: number;
  kfExpBonus?: number;
  mapId?: string;
}

export type BattleEncounterInfo = EncounterDef;

export type FacingDir = 'E' | 'W' | 'N' | 'S';
export type CombatPhase = 'formation' | 'battle' | 'ended';

export interface BattleAuraData {
  id: string;
  uid: number;
  name: string;
  range: number;
  isActive?: boolean;
  affectSelf?: boolean;
  target: number;
  faction: number;
  buffIds: string[];
}

export interface BattleAuraInstance {
  auraId: string;
  name: string;
  range: number;
  affectSelf: boolean;
  target: number;
  faction: number;
  buffIds: string[];
  sourceUnitId?: string;
  atkPct?: number;
  defPct?: number;
  spdPct?: number;
  critPct?: number;
  dodgePct?: number;
  atbPerTurn?: number;
  desc?: string;
}

export interface AuraModifiers {
  atkPct: number;
  defPct: number;
  spdPct: number;
  critPct: number;
  dodgePct: number;
  atbPerTurn: number;
}

export interface SwornComboConfig {
  id: string;
  uid: number;
  name: string;
  desc?: string;
  actorIds: string[];
  comboBuffs: string[];
}

export interface SwornComboMove {
  comboId: string;
  name: string;
  desc: string;
  actorIds: string[];
  actorNames: string[];
  power: number;
  mpCost: number;
  range: number;
  shape: SkillShape;
  aoe: number;
  vfx: VfxRole;
  comboBuffNames: string[];
}

export interface RawBuffData {
  uid: number;
  id?: string;
  name: string;
  positive: boolean;
  rarity: number;
  tickType: number;
  lifeTime: number;
  desc?: string;
  inst?: Array<{ k: string; v: number[] }>;
  cont?: Array<{ k: string; v: number[] }>;
  clearTags?: string[];
}

export interface BuffCatalog {
  total: number;
  byName: Record<string, RawBuffData>;
  uidToName: Record<string, string>;
  byUid?: Record<string, RawBuffData>;
}

export interface KungfuRawEntry {
  id: string;
  uid?: number;
  rawName?: string;
  name: string;
  desc?: string;
  category: 'external' | 'internal' | 'ultimate' | 'bond' | 'lightness' | string;
  rarity: number;
  maxLevel?: number;
  baseCost?: number;
  outerType?: string;
  bonusPerLevel?: {
    maxHp?: number;
    maxMp?: number;
    atk?: number;
    def?: number;
    spd?: number;
  };
  icon?: string | null;
  mpCost?: number;
  cooldown?: number;
  range?: number;
  aoeShape?: string;
  aoeRadius?: number;
  power?: number;
  moves?: unknown[];
  auraIds?: string[];
  reqProps?: Array<{ k: string; v: number[] }>;
  damageType?: string;
  couldDualStrike?: boolean;
  couldTriggerMegaBlow?: boolean;
  spArtsRate?: number;
  castBuffUids?: number[];
  activeInternalBuffUids?: number[];
  learntBuffUids?: number[];
  juezhaoSpecial?: JuezhaoSpecial;
  propsOffset?: Array<{ k: string; v: number[] | number }>;
}

export interface BattleItemDef {
  id: string;
  uid?: number;
  rawName?: string;
  name: string;
  desc?: string;
  image?: string;
  icon?: string;
  category?: string;
  type?: string;
  rarity?: string;
  rarityTier?: number;
  useableInBattle?: boolean;
  isHiddenWeapon?: boolean;
  hidWepKungfu?: string;
  isPoison?: boolean;
  consumeEffect?: string[];
  bonus?: {
    maxHp?: number;
    maxMp?: number;
    atk?: number;
    def?: number;
    spd?: number;
  };
  qty?: number;
}

export interface SummonSpec {
  id: string;
  name: string;
  sprite: string;
  maxHp: number;
  maxMp?: number;
  atk: number;
  def: number;
  spd: number;
  moveRange?: number;
  attackRange?: number;
  kind?: 'pet' | 'beast' | 'clone' | 'reinforcement';
  durationTurns?: number;
  skills?: SkillDef[];
  auras?: BattleAuraInstance[];
}

export interface BattleFieldData {
  id: string;
  uid: number;
  mapId: string;
  playerArea: Array<[number, number]>;
  forceMembers: string[];
  selectionMembers: string[];
  minSelect: number;
  maxMembers: number;
  allyArea: Array<[number, number]>;
  allies: string[];
  alliesControlable: boolean;
  enemyArea: Array<[number, number]>;
  enemies: string[];
  victoryConds: string[];
  loseConds: string[];
  hiddenVictoryConds?: number[];
  hiddenLoseConds?: number[];
  expBonus: number;
  kfExpBonus: number;
  couldRetreat: boolean;
  bgm: string;
  loots: string[];
  randomLoots: LootEntry[];
  randomLootChance: number;
}

export interface RosterMemberSpec {
  id: string;
  uid?: number;
  rawName?: string;
  name: string;
  sprite: string;
  maxHp: number;
  maxMp: number;
  atk: number;
  def: number;
  spd: number;
  moveRange?: number;
  attackRange?: number;
  auras?: BattleAuraInstance[];
  skills?: SkillDef[];
  traits?: string[];
  isHero?: boolean;
  isPet?: boolean;
  isForced?: boolean;
  actorKey?: string;
  dualStrikeChance?: number;
  critBonus?: number;
  critMultBonus?: number;
  antiCrit?: number;
  damageSharePct?: number;
  splashPct?: number;
  counterBonus?: number;
  reflectImmune?: boolean;
  reflectPct?: number;
  atkFlat?: number;
  defFlat?: number;
  mpCostPct?: number;
}

export interface BattleSetup {
  battleId: string;
  mapId: string;
  encounter: EncounterDef;
  couldRetreat: boolean;
  minSelect: number;
  maxMembers: number;
  forceMembers: string[];
  selectionPool: RosterMemberSpec[];
  playerFormationSlots: Array<[number, number]>;
  allies: RosterMemberSpec[];
  allyPositions: Array<[number, number]>;
  alliesControlable: boolean;
  obstacles: CombatObstacle[];
  victoryConds?: string[];
  loseConds?: string[];
  hiddenVictoryConds?: number[];
  hiddenLoseConds?: number[];
  expBonus: number;
  kfExpBonus: number;
  loots: string[];
  randomLoots: LootEntry[];
  randomLootChance: number;
  bgm?: string;
  titleOverride?: string;
  activePet?: SummonSpec | null;
  /** Optional deterministic RNG seed for reproducible battles */
  seed?: number;
  /** Optional custom PRNG function returning [0, 1); defaults to Math.random */
  rng?: () => number;
}

export interface CombatUnit {
  id: string;
  name: string;
  rawName?: string;
  charId?: string;
  team: 'player' | 'enemy';
  sprite: string;
  hp: number;
  maxHp: number;
  mp: number;
  maxMp: number;
  atk: number;
  def: number;
  spd: number;
  atb: number;
  facing: FacingDir;
  dodgeChance: number;
  blockChance: number;
  counterChance: number;
  moveRange: number;
  attackRange: number;
  shield: number;
  gx: number;
  gy: number;
  buffs: BuffInstance[];
  cooldowns: Record<string, number>;
  alive: boolean;
  isSummon?: boolean;
  summonerId?: string;
  summonDuration?: number;
  isAllyNpc?: boolean;
  controllable?: boolean;
  isPet?: boolean;
  auras?: BattleAuraInstance[];
  auraModifiers?: AuraModifiers;
  skills?: SkillDef[];
  dualStrikeChance?: number;
  critBonus?: number;
  critMultBonus?: number;
  antiCrit?: number;
  damageSharePct?: number;
  splashPct?: number;
  counterBonus?: number;
  reflectImmune?: boolean;
  reflectPct?: number;
  atkFlat?: number;
  defFlat?: number;
  hpPct?: number;
  mpCostPct?: number;
}

export interface DamageEvent {
  unitId: string;
  gx: number;
  gy: number;
  amount: number;
  isCrit: boolean;
  isHeal: boolean;
  isShield?: boolean;
  isDodge?: boolean;
  isBlock?: boolean;
  isBackstab?: boolean;
  sourceUnitId?: string;
  isFollowUp?: boolean;
  isCounter?: boolean;
  isStun?: boolean;
  isObstacleHit?: boolean;
  obstacleId?: string;
  vfxRole?: VfxRole;
  text?: string;
}

export interface CombatResult {
  status: 'victory' | 'defeat';
  encounterId: string;
  rewardExp: number;
  rewardSilver: number;
  encounterName: string;
  kfExpBonus?: number;
  loots?: string[];
  condIndex?: number;
  hidden?: boolean;
  brokenObstacleDrops?: Array<{ itemId?: string; silver?: number }>;
}

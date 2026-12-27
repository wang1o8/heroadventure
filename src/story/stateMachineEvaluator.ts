import type { ScenarioVM } from './scenarioVM';

export interface StoryCondition {
  branches?: StoryCondition[][];
  c: string;
  neg?: number;
  // Map / Area / World
  mapId?: number;
  totalMap?: boolean;
  area?: string;
  worldMapId?: number;
  tagId?: string;
  saveId?: number;
  // NPC / Partner / Pet
  npcId?: number;
  prisoner?: number;
  autoFunc?: number;
  radius?: number;
  any?: number;
  val?: number;
  mode?: number | 'predefined' | 'instant' | 'duel' | 'competition' | 'dlc_universal';
  funcType?: number;
  // Relations / Factions
  count?: number;
  noMeet?: number;
  faction?: string;
  // Player / Stats / Inventory
  prop?: string;
  cmp?: number;
  pct?: number;
  per?: number;
  itemId?: string;
  num?: number;
  type?: number;
  buffId?: string;
  traitId?: string;
  kungfuId?: string;
  lv?: number;
  // Flags / Story / Time / DLC / Battle
  tag?: string;
  storyId?: string;
  start?: number;
  end?: number;
  month?: number;
  day?: number;
  dlc?: number;
  res?: number;
}

export interface StoryChoice {
  nexts?: string[];
  l: string;
  to: string | null;
  conds?: StoryCondition[];
  ignoreCond?: number;
}

export interface StoryRandomBranch {
  w: number;
  to: string | null;
  conds?: StoryCondition[];
}

export type StoryNodeType =
  // Flow & Timing
  | 'scen'
  | 'choice'
  | 'pass'
  | 'random'
  | 'timelimit'
  | 'timelimit_cancel'
  | 'timegrow'
  | 'story_close'
  | 'story_fail'
  | 'story_timeout'
  | 'step'
  // Flags & Logs
  | 'flag'
  | 'unflag'
  | 'tagnum'
  | 'tip'
  | 'note'
  | 'hearsay'
  | 'news'
  | 'showlog'
  // Economy / Items / Props
  | 'money'
  | 'item'
  | 'item_select'
  | 'recipe_unlock'
  | 'prop'
  | 'team_prop'
  | 'hp'
  | 'ep'
  | 'exp'
  | 'kf_exp'
  | 'kungfu'
  | 'buff'
  | 'rep'
  | 'avatar'
  | 'portrait'
  // NPCs / Relations / Factions
  | 'rel'
  | 'affection'
  | 'party'
  | 'force_dead'
  | 'npc_dest'
  | 'npc_home'
  | 'npc_faction'
  | 'npc_item'
  | 'npc_money'
  | 'npc_exp'
  | 'faction'
  | 'faction_fame'
  | 'faction_func'
  | 'faction_npc_prop'
  | 'faction_unique_dead'
  | 'restore_rel'
  | 'bonds'
  // World / Map / UI / Minigames
  | 'mapicon'
  | 'cab_icon'
  | 'cab_cancel'
  | 'tutorial'
  | 'video'
  | 'auction'
  | 'sicbo'
  | 'riddles'
  | 'hunter'
  // Combat & Endings
  | 'fight'
  | 'ending';

export interface StoryNode {
  t: StoryNodeType;
  nx?: string | null;
  nexts?: string[];
  conds?: StoryCondition[];
  doResult?: number;
  // scen & choice
  k?: string;
  l?: string;
  ch?: StoryChoice[];
  rand?: StoryRandomBranch[];
  noSkip?: number;
  // random
  w?: number;
  // timelimit
  limit?: number;
  unit?: number;
  min?: number;
  max?: number;
  npcId?: number;
  note?: boolean;
  go?: string | null;
  timeout?: string | null;
  // story_close
  target?: string;
  // flag / tagnum / buff
  tag?: string;
  mode?: number | 'predefined' | 'instant' | 'duel' | 'competition' | 'dlc_universal';
  v?: number;
  pct?: boolean;
  per?: number;
  // tip / hearsay / news / showlog
  m?: string;
  newsType?: number;
  // money / item / item_select / prop / kungfu / buff / avatar / portrait
  type?: number;
  id?: string;
  items?: string[];
  msg?: string;
  sel?: number;
  uid?: number;
  vMode?: number;
  kfId?: string;
  lv?: number;
  faction?: string;
  state?: number;
  buffId?: string;
  avatar?: string;
  portrait?: string;
  // npc / faction
  join?: boolean;
  mapId?: string;
  x?: number;
  y?: number;
  dir?: number;
  jobId?: number;
  quitType?: number;
  keepVal?: boolean;
  itemId?: string;
  itemNum?: number;
  // restore_rel / bonds
  cost?: string | null;
  cancel?: string | null;
  // mapicon / cab_icon
  worldMapId?: string;
  show?: boolean;
  instant?: boolean;
  // tutorial / video / minigames / hunter
  res?: string[];
  prize?: string | null;
  path?: string;
  name?: string;
  uiOut?: string | null;
  break?: string | null;
  compereDead?: string | null;
  stealed?: string | null;
  player?: string | null;
  banker?: string | null;
  group?: string;
  count?: number;
  // fight
  b?: string;
  aggId?: number;
  noRetreat?: boolean;
  healAfter?: boolean;
  win?: string | null;
  winNexts?: string[];
  loseNexts?: string[];
  escapeNexts?: string[];
  winHiddenNexts?: string[];
  loseHiddenNexts?: string[];
  win1?: string | null;
  win2?: string | null;
  lose?: string | null;
  escape?: string | null;
  condWins?: Array<string | null>;
  condLoses?: Array<string | null>;
  selectTeamer?: number;
  winHidden?: string | null;
  loseHidden?: string | null;
}

export interface StoryFightRequest {
  battleId: string;
  mode: 'predefined' | 'instant' | 'duel' | 'competition' | 'dlc_universal';
  storyId: string;
  winNodeId: string | null;
  loseNodeId: string | null;
  escapeNodeId?: string | null;
  winNexts?: string[];
  loseNexts?: string[];
  escapeNexts?: string[];
  winHiddenNexts?: string[];
  loseHiddenNexts?: string[];
  condWins?: Array<string | null>;
  condLoses?: Array<string | null>;
  winHidden?: string | null;
  loseHidden?: string | null;
  win1?: string | null;
  win2?: string | null;
  npcUid?: number;
  factionId?: string;
  noRetreat?: boolean;
  healAfter?: boolean;
  selectTeamer?: boolean;
}

export interface StoryEvaluationContext {
  scenario?: ScenarioVM;
  flags: ReadonlySet<string>;
  completedStories: ReadonlySet<string>;
  closedStories?: ReadonlySet<string>;
  timedOutStories?: ReadonlySet<string>;
  currentMapId?: string;
  currentWorldMapId?: string;
  onWorldMap?: boolean;
  worldMapArea?: string;
  heroPos?: { a: number; b: number };
  day?: number;
  quarter?: number; // 0..95 (12 shichen * 8 ke)
  gender?: number; // 0=male, 1=female
  level?: number;
  fame?: number;
  fameLevel?: number;
  silver?: number;
  hp?: number;
  maxHp?: number;
  mp?: number;
  maxMp?: number;
  stamina?: number;
  maxStamina?: number;
  mood?: number;
  maxMood?: number;
  partyUids?: ReadonlySet<number>;
  partyMaxSize?: number;
  deadNpcUids?: ReadonlySet<number>;
  sightNpcUids?: ReadonlySet<number>;
  mapNpcUids?: ReadonlySet<number>;
  npcLocations?: ReadonlyMap<number, { mapId: string; a: number; b: number }>;
  activePetUid?: number | null;
  ownedPetUids?: ReadonlySet<number>;
  activeBuffs?: ReadonlySet<string>;
  activeTraits?: ReadonlySet<string>;
  joinedFaction?: string | null;
  eliminatedFactions?: ReadonlySet<string>;
  lastBattleResult?: number | null; // Unity BattleFinishResult: 0=Win, 1=Lose, 2=ForceOver, 3=Retreat
  talkingNpcUid?: number | null;
  npcFunction?: number;
  previousPartyUids?: ReadonlySet<number>;
  spouseUids?: ReadonlySet<number>;
  getNpcSex?: (npcUid: number) => number | undefined;
  isDlcMaskEnabled?: (mask: number) => boolean;
  isWorldMapCityVisible?: (mapId: string) => boolean;
  isBuildingBroken?: (saveId: number) => boolean;
  getNpcRelation?: (npcUid: number) => number;
  getNpcAffection?: (npcUid: number) => number;
  getNpcMet?: (npcUid: number) => boolean;
  getNpcAtFief?: (npcUid: number) => boolean;
  getNpcHasBuff?: (npcUid: number, buffId: string) => boolean;
  getNpcFaction?: (npcUid: number) => string | null | undefined;
  getNpcBagItemCount?: (npcUid: number, itemId: string) => number;
  getNpcMoney?: (npcUid: number) => number;
  getFactionFame?: (factionId: string) => number;
  getItemCount?: (itemId: string) => number;
  hasEquippedItem?: (itemId: string) => boolean;
  getKungfuLevel?: (kungfuId: string) => number;
  getPropertyValue?: (propName: string, npcUid?: number) => number;
  getPetRelation?: (npcUid: number) => number;
}

export interface StoryExecutionCallbacks {
  onFlag?: (tag: string, add: boolean) => void;
  onTamePet?: (uid: number) => void;
  onTagNum?: (tag: string, value: number, mode: number) => void;
  onMoney?: (delta: number, type?: number) => void;
  onItem?: (itemId: string, delta: number) => void;
  onRecipeUnlock?: (itemId: string) => void;
  onRelation?: (npcUid: number, delta: number, mode?: number, sel?: number) => void;
  onAffection?: (npcUid: number, mode: number) => void;
  onParty?: (npcUid: number, join: boolean, mode?: number) => void;
  onExp?: (amount: number) => void;
  onKungfuExp?: (amount: number) => void;
  onKungfuChange?: (kfId: string, level: number, mode: number, npcUid: number) => void;
  onBuffChange?: (buffId: string, add: boolean, mode: number, npcUid: number, faction?: string) => void;
  onHpChange?: (delta: number, mode: number, npcUid: number, pct?: boolean, per?: number) => void;
  onEpChange?: (delta: number, mode: number, npcUid: number, pct?: boolean, per?: number) => void;
  onRepChange?: (delta: number) => void;
  onProp?: (propName: string, delta: number, vMode?: number, npcUid?: number) => void;
  onTeamProp?: (propName: string, delta: number) => void;
  onAvatarChange?: (avatar: string, npcUid: number) => void;
  onPortraitChange?: (portrait: string, npcUid: number) => void;
  onForceNpcDead?: (npcUid: number, mode: number) => void;
  onNpcDestination?: (npcUid: number, mapId: string, x: number, y: number) => void;
  onNpcHome?: (npcUid: number, mapId: string, x: number, y: number, dir: number) => void;
  onNpcFaction?: (npcUid: number, mode: number, jobId: number) => void;
  onNpcItem?: (npcUid: number, itemId: string, delta: number, mode: number) => void;
  onNpcMoney?: (npcUid: number, delta: number, mode: number, type: number) => void;
  onNpcExp?: (npcUid: number, amount: number, mode: number) => void;
  onFactionChange?: (faction: string, mode: number, quitType: number, keepVal: boolean) => boolean | void;
  onFactionFame?: (faction: string, delta: number, mode: number) => void;
  onFactionFunction?: (faction: string) => void;
  onFactionNpcProp?: (node: StoryNode) => void;
  onFactionUniqueDead?: (faction: string) => void;
  onMapIcon?: (mapId: string, show: boolean) => void;
  onCabIcon?: (iconId: string, show: boolean, instant?: boolean) => void;
  onCabCancel?: () => void;
  onTip?: (storyId: string, title: string, msg: string) => void;
  onHearsay?: (key: string, msg: string) => void;
  onNews?: (newsType: number, key: string, msg: string) => void;
  onShowLog?: (key: string, msg: string) => void;
  onTimeGrow?: (quarters: number) => void;
  onTimeLimit?: (storyId: string, timeoutNodeId: string, limit: number, unit: number, note?: boolean) => void;
  onTimeLimitCancel?: (storyId: string) => void;
  onStoryClose?: (targetStoryId: string) => void;
  onStoryFail?: (storyId: string) => void;
  onStoryTimeout?: (storyId: string) => void;
  onHunterState?: (state: number, storyId: string) => void;
  onTutorial?: (resources: string[]) => void;
  onVideo?: (videoPath: string) => void;
  onRestoreRelation?: (onDone: (paid: boolean) => void) => void;
  onShowBonds?: (npcUid: number, onDone: (success: boolean) => void) => void;
  onAuction?: (name: string, onDone: (outcome: 'win' | 'break' | 'compereDead' | 'stealed' | 'lose' | 'uiOut') => void) => void;
  onSicBo?: (name: string, onDone: (winner: 'player' | 'banker') => void) => void;
  onSolveRiddles?: (group: string, count: number, onDone: (won: boolean) => void) => void;
  onFightRequest?: (req: StoryFightRequest) => void;
  onFight?: (battleName: string, req?: StoryFightRequest) => void;
  onEnding?: (endingId: string) => void;
}

/**
 * Exact Unity CompareType enum:
 * 0 = more (>), 1 = more_or_equal (>=), 2 = less (<), 3 = less_or_equal (<=), 4 = equal (===)
 */
export function compareValue(actual: number, cmp: number, target: number): boolean {
  switch (cmp) {
    case 0:
      return actual > target;
    case 1:
      return actual >= target;
    case 2:
      return actual < target;
    case 3:
      return actual <= target;
    case 4:
      return actual === target;
    case 5:
      return actual <= target;
    default:
      return actual >= target;
  }
}

function cmpSymbol(cmp = 1): string {
  switch (cmp) {
    case 0:
      return '>';
    case 1:
      return '≥';
    case 2:
      return '<';
    case 3:
      return '≤';
    case 4:
      return '=';
    case 5:
      return '≤';
    default:
      return '≥';
  }
}

const FACTION_ID_TO_NAME: Record<string, string> = {
  '100': 'Bầy nga',
  '110': 'Bầy gà',
  '1000': 'Vô Danh Thôn Nhỏ',
  '1010': 'Thanh Phong Trại',
  '1020': 'Mê Tung Lâm',
  '1030': 'Dã Lang Cốc',
  '1040': 'Thuận Đạt Tiêu Cục',
  '1050': 'Cô Tô Di Chỉ',
  '1070': 'Thúc Vân Trại',
  '1100': 'Bình An tiêu cục',
  '1200': 'Hổ Uy tiêu cục',
  '1300': 'Đấu Kỹ Tràng',
  '1400': 'Tạng Nhai',
  '1500': 'Sở Tương Đinh gia',
  '1600': 'Quỳnh Hoa Cốc',
  '1700': 'Mã Vương Động',
  '1800': 'Thúy Bình Sơn',
  '1900': 'Sóc Phương cổ tích',
  '2000': 'Võ Đế Lăng',
  '2100': 'Mang Sơn Huyệt',
  '2200': 'Đoạn Hồn Lâm',
  '2300': 'Trường Sinh Trủng',
  '2400': 'Trường An Khách Sạn',
  '2930': 'Lăng Tuyết Trang',
  '2950': 'Cướp biển doanh địa',
  '2960': 'Vạn Trúc Khê',
  '2970': 'Càng Man doanh địa',
  '2980': 'Kỷ phủ',
  '2990': 'Bạch Mưu Trạch',
  '3000': 'Hoàng Thành Ti',
  '3100': 'Nho Thánh Quán',
  '3200': 'Đạo Huyền Tông',
  '3300': 'Thích Pháp Tự',
  '3400': 'Cửu Lưu Môn',
  '3500': 'Diệu Âm Phường',
  '3600': 'Tỳ Phù Thành',
  '3700': 'Thánh Hỏa Tông',
  '3800': 'Tàng Kiếm Sơn Trang',
  '3900': 'Cửu Lê bộ lạc',
  '4000': 'Cửu Giang Thủy Trại',
  '4100': 'Lâm Lang Quán',
  '4200': 'Diệp Gia Quân',
  '4300': 'Sài Vương Các',
  '4400': 'Bản Thảo Môn',
  '4600': 'Vạn Thú Sơn Trang',
  '4700': 'Vạn An Tiêu Cục',
  '4800': 'Dạ Ma Phường',
  '5100': 'Lãnh Bì Bang',
  '5200': 'Thiết Phù Đồ',
  '5300': 'Bạch Vân Quán',
  '5400': 'Lục Hòa Tháp',
  '5500': 'Lưu Dân Doanh',
  '5600': 'Đại Vương Trại',
  '5700': 'Tân Cửu Lưu Môn',
  '5800': 'Yến Tử Ổ',
  '6000': 'Yến Vân thiết quân',
  '6100': 'Phong Văn Đài',
  '6200': 'Phủ tướng quân',
  '6300': 'Khang Vương Phủ',
  '6400': 'Tề Vương Phủ',
  '6500': 'Thần Bộ Môn',
  '6600': 'Mạc Kim Môn',
  '6700': 'Sa Môn Đảo',
  '6800': 'Thiên Thứu Cung',
  '6900': 'Phi Ưng Bang',
  '7000': 'Hải Giao Bang',
  '7100': 'Lang Gia Kiếm Các',
  '7200': 'Huyền Y Hội',
  '7300': 'Bảo Quốc Tự',
  '7400': 'Châu Quang Bảo Khí Lâu',
  '7500': 'Phồn Hoa Tự Cẩm Lâu',
  '7600': 'Vân Lâm Tự',
  '7700': 'Tụ Tài Phường',
  '7800': 'Trường Nhạc Quỹ Phường',
  '7900': 'Trấn Tây Quan',
  '8000': 'Nguyệt Lão Từ',
  '8100': 'Đại Lý Tự',
  '8200': 'Vô Song Tông',
  '8300': 'Thiên Đạo Bang',
  '8400': 'Bảo Quốc Hội',
  '8500': 'Phú Quý Môn',
  '8600': 'Hoa Tùng Phái',
  '8700': 'Bản Thảo Cư',
  '8800': 'Ngọc Môn Quan',
  '8900': 'Cẩm Dương Quan',
  '9000': 'Từ Gia Truân',
  '9100': 'Phá vỡ phong quân',
  '9200': 'Mai Quan Dịch',
  '9300': 'Bồng Lai Phái',
  '20000': 'Lâm An Thành',
  '21200': 'Lâm An Vân Lâm Tự',
  '30000': 'Sở Tương Thành',
  '40000': 'Đại Lương Thành',
  '50000': 'Viêm Thành',
  '80000': 'Hoàng Mộc Cảng',
};

const FACTION_NAME_TO_ID: Record<string, string> = (() => {
  const m: Record<string, string> = {};
  for (const [id, name] of Object.entries(FACTION_ID_TO_NAME)) {
    m[name.toLowerCase()] = id;
  }
  // Known story graph name variants
  m['tướng quân phủ'] = '6200';
  m['phủ tướng quân'] = '6200';
  m['yên vân thiết quân'] = '6000';
  m['yến vân thiết quân'] = '6000';
  m['cửu lê bộ lạc'] = '3900';
  return m;
})();

function isNoFactionToken(fac: string | null | undefined): boolean {
  if (!fac) return true;
  const low = fac.trim().toLowerCase();
  return !low || low === '0' || low === 'none' || low === 'none_1' || low === 'none_2' || low === 'tự do';
}

function resolveCanonicalFactionId(fac: string | null | undefined): string {
  if (isNoFactionToken(fac)) return '';
  const trimmed = fac!.trim();
  if (FACTION_ID_TO_NAME[trimmed]) return trimmed;
  return FACTION_NAME_TO_ID[trimmed.toLowerCase()] ?? trimmed.toLowerCase();
}

function formatFactionDisplayName(fac: string | null | undefined): string {
  if (isNoFactionToken(fac)) return 'không thuộc môn phái';
  const trimmed = fac!.trim();
  if (FACTION_ID_TO_NAME[trimmed]) return FACTION_ID_TO_NAME[trimmed];
  return trimmed;
}

function factionsMatch(a: string | null | undefined, b: string | null | undefined): boolean {
  const ca = resolveCanonicalFactionId(a);
  const cb = resolveCanonicalFactionId(b);
  if (!ca || !cb) return ca === cb;
  return ca === cb;
}

function hasFactionFlagMatch(flags: ReadonlySet<string>, targetFac: string): boolean {
  const canonId = resolveCanonicalFactionId(targetFac);
  const canonName = FACTION_ID_TO_NAME[canonId] ?? targetFac;
  return (
    flags.has(`faction_${targetFac}`) ||
    flags.has(`faction_${canonId}`) ||
    flags.has(`Gia nhập ${canonName}`) ||
    flags.has(`Gia nhập ${targetFac}`)
  );
}

const PROP_ALIAS_MAP: Record<string, string> = {
  bene: 'Nhân Đức',
  righ: 'Nghĩa Khí',
  pro: 'Lễ Tiết',
  trust: 'Tín Dụng',
  wis: 'Trí Tuệ',
  cour: 'Dũng Khí',
  bld: 'Sái đao',
  fist: 'Quyền chưởng',
  int: 'Ngộ Tính',
  lw: 'Khinh công',
  sw: 'Đoản binh',
  swd: 'Ngự kiếm',
  tox: 'Độc thuật',
  'nhạc khí': 'Âm luật',
  'đỡ tiền hp': 'hp',
  'đẳng cấp': 'level',
  'thanh danh cấp bậc': 'fame_level',
  'đội ngũ thể lực': 'stamina',
  'kỹ năng_hái tập_lấy quặng': 'ls_mining',
  'kỹ năng_hái tập_đốn củi': 'ls_logging',
  'kỹ năng_hái tập_hái thuốc': 'ls_herb',
  'kỹ năng_hái tập_câu ngư': 'ls_fish',
  'kỹ năng_hái tập_bắt trùng': 'ls_bug',
  'kỹ năng_sinh giữ_tuần thú': 'ls_taming',
  'kỹ năng_sinh giữ_biết đồ': 'ls_map',
  'kỹ năng_sinh giữ_thăm dò': 'ls_explore',
  'kỹ năng_sinh giữ_kinh thương': 'ls_commerce',
  'kỹ năng_sinh giữ_khẩu tài': 'ls_eloquence',
  'kỹ năng_thị đá_tập kích': 'ls_ambush',
  'kỹ năng_thị đá_cơ quan': 'ls_mechanism',
  'kỹ năng_thị đá_hạ độc': 'ls_poison',
  'kỹ năng_thị đá_điểm huyệt': 'ls_acupoint',
  'kỹ năng_thị đá_ngầm lấy': 'ls_steal',
  'kỹ năng_chế tạo_binh khí': 'ls_weapon',
  'kỹ năng_chế tạo_hộ giáp': 'ls_armor',
  'kỹ năng_chế tạo_đồ ăn': 'ls_cooking',
  'kỹ năng_chế tạo_đan dược': 'ls_medicine',
  'kỹ năng_chế tạo_trang sức': 'ls_craft',
  'kỹ năng_chế tạo_hợp thành': 'ls_craft',
  'kỹ năng_giám định_đan dược': 'ls_medicine',
  'kỹ năng_giám định_trang sức': 'ls_antique',
  'kỹ năng_giám định_đồ cổ': 'ls_antique',
  'kỹ năng_giám định_thư tịch': 'ls_book',
  'kỹ năng_giám định_tranh chữ': 'ls_painting',
};

function normalizePropKey(prop: string): string {
  const low = prop.trim().toLowerCase();
  return PROP_ALIAS_MAP[low] ?? prop.trim();
}

function checkAreaString(
  areaStr: string | undefined,
  mapId: string | undefined,
  heroPos?: { a: number; b: number },
): boolean {
  if (!areaStr) return true;
  const parts = areaStr.split(',').map((s) => s.trim()).filter(Boolean);
  if (parts.length === 0) return true;
  const reqMap = parts[0];
  if (reqMap !== '0' && (!mapId || mapId !== reqMap)) return false;
  if (parts.length < 3) return true;
  if (!heroPos) return false;
  const hx = Math.round(heroPos.a);
  const hy = Math.round(heroPos.b);
  for (let i = 1; i + 1 < parts.length; i += 2) {
    const px = Number(parts[i]);
    const py = Number(parts[i + 1]);
    if (px === hx && py === hy) return true;
  }
  return false;
}

function hasHeroBuff(ctx: StoryEvaluationContext, buffId: string): boolean {
  return Boolean(
    ctx.activeBuffs?.has(buffId) ||
      ctx.flags.has(`buff_${buffId}`) ||
      ctx.flags.has(`buff_0_${buffId}`),
  );
}

function hasNpcBuff(ctx: StoryEvaluationContext, npcUid: number, buffId: string): boolean {
  if (ctx.getNpcHasBuff?.(npcUid, buffId)) return true;
  return ctx.flags.has(`buff_${npcUid}_${buffId}`);
}

function resolvePropForActor(prop: string, ctx: StoryEvaluationContext, uid: number): number {
  const norm = normalizePropKey(prop);
  if (ctx.getPropertyValue) {
    const rawVal = ctx.getPropertyValue(prop, uid);
    if (rawVal !== 0 || norm === prop.trim()) {
      return rawVal;
    }
    const normVal = ctx.getPropertyValue(norm, uid);
    if (normVal !== 0) return normVal;
  }
  return resolveDefaultProp(norm, ctx);
}

function evalCharPropCondition(
  c: StoryCondition,
  ctx: StoryEvaluationContext,
  isCurrent: boolean,
): boolean {
  const cmp = c.cmp ?? 1;
  const evalActor = (uid: number): boolean => {
    const val = resolvePropForActor(c.prop ?? '', ctx, uid);
    if (isCurrent && c.pct && c.per !== undefined) {
      const maxVal = resolveMaxProp(normalizePropKey(c.prop ?? ''), ctx);
      const ratio = maxVal > 0 ? val / maxVal : 0;
      return compareValue(ratio, cmp, c.per);
    }
    return compareValue(val, cmp, c.val ?? 0);
  };

  const mode = Number(c.mode ?? 0);
  if (mode === 1) {
    if (c.npcId && c.npcId >= 1000) return evalActor(c.npcId);
    const party = [...(ctx.partyUids ?? [])];
    const slotUid = party[c.npcId ?? 0];
    return slotUid ? evalActor(slotUid) : false;
  }
  if (mode === 2) {
    const members = [0, ...(ctx.partyUids ?? [])];
    return members.every((u) => evalActor(u));
  }
  if (mode === 3) {
    const members = [0, ...(ctx.partyUids ?? [])];
    return members.some((u) => evalActor(u));
  }
  return evalActor(c.npcId ?? 0);
}

function evalSingleCondition(c: StoryCondition, ctx: StoryEvaluationContext): boolean | undefined {
  switch (c.c) {
    // --- Map / Area / World (6) ---
    case 'EnterAreaCondition': {
      if (c.mapId === -1) {
        return Boolean(ctx.currentMapId && !ctx.onWorldMap);
      }
      if (ctx.onWorldMap) return false;
      const reqMap = c.mapId ? String(c.mapId) : '';
      if (reqMap && reqMap !== '0') {
        if (!ctx.currentMapId || ctx.currentMapId !== reqMap) return false;
      } else if (!ctx.currentMapId) {
        return false;
      }
      if (!c.totalMap && c.area) {
        return checkAreaString(c.area, ctx.currentMapId, ctx.heroPos);
      }
      return true;
    }
    case 'WorldMapAreaCondition': {
      if (ctx.onWorldMap === false) return false;
      const reqWm = c.worldMapId ? String(c.worldMapId) : '';
      if (reqWm && reqWm !== '0') {
        if (!ctx.currentWorldMapId || ctx.currentWorldMapId !== reqWm) return false;
      }
      if (!c.totalMap && c.area) {
        return Boolean(
          ctx.worldMapArea === c.area ||
            ctx.flags.has(`area_${c.area}`) ||
            ctx.flags.has(c.area),
        );
      }
      return Boolean(ctx.currentWorldMapId || reqWm === '0');
    }
    case 'WorldMapCityVisibleCondition': {
      const mid = c.mapId ? String(c.mapId) : '';
      if (!mid) return false;
      if (ctx.isWorldMapCityVisible) return ctx.isWorldMapCityVisible(mid);
      return ctx.flags.has(`visited_${mid}`);
    }
    case 'ClickBuildingCondition': {
      if (!c.tagId) return false;
      return ctx.flags.has(`clicked_${c.tagId}`) || ctx.flags.has(c.tagId);
    }
    case 'CheckBuildingBrokenCondition': {
      return c.saveId !== undefined && ctx.isBuildingBroken ? ctx.isBuildingBroken(c.saveId) : false;
    }
    case 'CabPassIconCondition': {
      const mid = c.mapId ? String(c.mapId) : '';
      return mid ? ctx.flags.has(`cab_${mid}`) || ctx.flags.has(`visited_${mid}`) : false;
    }

    // --- NPC / Partner / Pet (13) ---
    case 'TalkToNpcCondition': {
      if (c.npcId && c.npcId > 0) {
        return ctx.talkingNpcUid === c.npcId;
      }
      if (c.prisoner) {
        return Boolean(ctx.talkingNpcUid && ctx.flags.has('talking_prisoner'));
      }
      return Boolean(ctx.talkingNpcUid);
    }
    case 'CloseToNpcCondition': {
      if (ctx.onWorldMap) return false;
      if (!c.npcId || !ctx.heroPos || !ctx.npcLocations || !ctx.currentMapId) return false;
      const loc = ctx.npcLocations.get(c.npcId);
      if (!loc || loc.mapId !== ctx.currentMapId) return false;
      const r = Math.max(1, c.radius ?? 2);
      const dist = Math.hypot(loc.a - ctx.heroPos.a, loc.b - ctx.heroPos.b);
      return dist <= r + 0.5;
    }
    case 'NpcDeadCondition': {
      if (!c.npcId) return false;
      return ctx.deadNpcUids?.has(c.npcId) ?? ctx.flags.has(`npc_dead_${c.npcId}`);
    }
    case 'NpcAtMapCondition': {
      if (ctx.onWorldMap || !c.npcId) return false;
      if (ctx.mapNpcUids) return ctx.mapNpcUids.has(c.npcId);
      const loc = ctx.npcLocations?.get(c.npcId);
      return Boolean(loc && ctx.currentMapId && loc.mapId === ctx.currentMapId);
    }
    case 'NpcSightInCondition': {
      if (ctx.onWorldMap) return false;
      if (ctx.sightNpcUids) return c.npcId ? ctx.sightNpcUids.has(c.npcId) : ctx.sightNpcUids.size > 0;
      if (!c.npcId) return Boolean(ctx.mapNpcUids && ctx.mapNpcUids.size > 0);
      if (ctx.mapNpcUids) return ctx.mapNpcUids.has(c.npcId);
      const loc = ctx.npcLocations?.get(c.npcId);
      return Boolean(loc && ctx.currentMapId && loc.mapId === ctx.currentMapId);
    }
    case 'NpcSwimCondition': {
      return c.npcId ? ctx.flags.has(`npc_swim_${c.npcId}`) : false;
    }
    case 'IsJoinedTeamCondition':
      return !!c.npcId && (!!ctx.partyUids?.has(c.npcId) || !!ctx.previousPartyUids?.has(c.npcId) ||
        ctx.flags.has('joined_before_' + c.npcId));
    case 'HavePartnerCondition': {
      if (!c.npcId) return false;
      return ctx.partyUids?.has(c.npcId) ?? false;
    }
    case 'StangerNameCondition': {
      if (!c.npcId) return false;
      const met = ctx.getNpcMet ? ctx.getNpcMet(c.npcId) : ctx.flags.has(`met_${c.npcId}`);
      return !met;
    }
    case 'CheckNpcAtFiefCondition': {
      if (!c.npcId) return false;
      return ctx.getNpcAtFief ? ctx.getNpcAtFief(c.npcId) : ctx.flags.has(`fief_npc_${c.npcId}`);
    }
    case 'PetStateCondition': {
      if (c.any) return (ctx.ownedPetUids?.size ?? 0) > 0 || Boolean(ctx.activePetUid);
      return c.npcId ? (ctx.ownedPetUids?.has(c.npcId) ?? ctx.activePetUid === c.npcId) : false;
    }
    case 'PetRelationCondition': {
      const rel = c.npcId && ctx.getPetRelation ? ctx.getPetRelation(c.npcId) : 0;
      return rel >= (c.val ?? 0);
    }
    case 'TriggerNpcFunctionCondition': {
      if (c.funcType && ctx.npcFunction !== c.funcType) return false;
      if (c.npcId && c.npcId > 0) {
        return ctx.talkingNpcUid === c.npcId;
      }
      return Boolean(ctx.talkingNpcUid);
    }

    // --- Relations / Factions (5) ---
    case 'RelationCondition': {
      const target = c.val ?? 0;
      const checkMet = (uid: number) => (ctx.getNpcMet ? ctx.getNpcMet(uid) : ctx.flags.has(`met_${uid}`));
      if (c.mode === 3) {
        return (ctx.partyUids?.size ?? 0) >= (c.count ?? 0);
      }
      if (c.mode === 2) {
        const uids = [...(ctx.partyUids ?? [])];
        if (c.noMeet) return uids.length > 0 && uids.every((u) => !checkMet(u));
        return uids.length > 0 && uids.every((u) => (ctx.getNpcRelation ? ctx.getNpcRelation(u) : 0) >= target);
      }
      let targetUid = c.npcId ?? 0;
      if (c.mode === 1 && targetUid < 1000) {
        const party = [...(ctx.partyUids ?? [])];
        targetUid = party[targetUid] ?? 0;
      }
      if (!targetUid) return false;
      if (c.noMeet) return !checkMet(targetUid);
      const rel = ctx.getNpcRelation ? ctx.getNpcRelation(targetUid) : 0;
      return rel >= target;
    }
    case 'AffectionCondition': {
      if (ctx.spouseUids) {
        if (c.mode === 3) return ctx.spouseUids.size >= (c.val ?? 1);
        if (c.mode === 1) return ctx.spouseUids.size > 0;
        return !!c.npcId && ctx.spouseUids.has(c.npcId);
      }
      const aff = c.npcId && ctx.getNpcAffection ? ctx.getNpcAffection(c.npcId) : 0;
      return aff >= Math.max(1, c.val ?? 0);
    }
    case 'HaveFactionCondition': {
      const targetFac = c.faction ?? '';
      const mode = Number(c.mode ?? 0);
      const checkHeroHasTarget = (): boolean => {
        if (isNoFactionToken(targetFac)) {
          return isNoFactionToken(ctx.joinedFaction);
        }
        return (
          factionsMatch(ctx.joinedFaction, targetFac) ||
          (ctx.joinedFaction === undefined && hasFactionFlagMatch(ctx.flags, targetFac))
        );
      };
      const checkNpcHasTarget = (uid: number): boolean => {
        const fac = ctx.getNpcFaction?.(uid);
        if (isNoFactionToken(targetFac)) return isNoFactionToken(fac);
        return factionsMatch(fac, targetFac);
      };
      if (mode === 1) {
        if (c.npcId && c.npcId >= 1000) return checkNpcHasTarget(c.npcId);
        const party = [...(ctx.partyUids ?? [])];
        const slotUid = party[c.npcId ?? 0];
        return slotUid ? checkNpcHasTarget(slotUid) : false;
      }
      if (mode === 2) {
        const party = [...(ctx.partyUids ?? [])];
        return checkHeroHasTarget() && party.every((u) => checkNpcHasTarget(u));
      }
      if (mode === 3) {
        if (checkHeroHasTarget()) return true;
        return [...(ctx.partyUids ?? [])].some((u) => checkNpcHasTarget(u));
      }
      if (c.npcId && c.npcId > 0) return checkNpcHasTarget(c.npcId);
      return checkHeroHasTarget();
    }
    case 'FactionFameCondition': {
      const fac = c.faction ?? '';
      const fame = ctx.getFactionFame
        ? ctx.getFactionFame(fac)
        : 0;
      return fame >= (c.val ?? 0);
    }
    case 'FactionElimatedCondition': {
      const fac = c.faction ?? '';
      const canonId = resolveCanonicalFactionId(fac);
      return (
        ctx.eliminatedFactions?.has(fac) ||
        ctx.eliminatedFactions?.has(canonId) ||
        ctx.eliminatedFactions?.has(FACTION_ID_TO_NAME[canonId] ?? fac) ||
        ctx.flags.has(`faction_eliminated_${FACTION_ID_TO_NAME[canonId] ?? fac}`) ||
        ctx.flags.has(`faction_eliminated_${fac}`) ||
        ctx.flags.has(`faction_eliminated_${canonId}`)
      );
    }

    // --- Player / Stats / Inventory (14) ---
    case 'CharacterPropertyCondition': {
      return evalCharPropCondition(c, ctx, false);
    }
    case 'CharacterCurPropertyCondition': {
      return evalCharPropCondition(c, ctx, true);
    }
    case 'TeamPropertyCondition': {
      const val = resolvePropForActor(c.prop ?? '', ctx, 0);
      return compareValue(val, c.cmp ?? 1, c.val ?? 0);
    }
    case 'CheckSexCondition': {
      const targetVal = c.val ?? 0;
      const mode = Number(c.mode ?? 0);
      const heroSex = ctx.gender ?? 0;
      const getActorSex = (uid: number): number | undefined =>
        uid === 0 ? heroSex : ctx.getNpcSex?.(uid);
      if (mode === 1) {
        if (c.npcId && c.npcId >= 1000) return getActorSex(c.npcId) === targetVal;
        const party = [...(ctx.partyUids ?? [])];
        const slotUid = party[c.npcId ?? 0];
        return slotUid ? getActorSex(slotUid) === targetVal : false;
      }
      if (mode === 2) {
        const members = [0, ...(ctx.partyUids ?? [])];
        return members.every((u) => getActorSex(u) === targetVal);
      }
      if (mode === 3) {
        const members = [0, ...(ctx.partyUids ?? [])];
        return members.some((u) => getActorSex(u) === targetVal);
      }
      if (c.npcId && c.npcId > 0) return getActorSex(c.npcId) === targetVal;
      return heroSex === targetVal;
    }
    case 'HaveItemInBagCondition': {
      if (!c.itemId) return false;
      const cnt = ctx.getItemCount ? ctx.getItemCount(c.itemId) : 0;
      return cnt >= (c.num ?? 1);
    }
    case 'HaveEquipCondition': {
      if (!c.itemId) return false;
      return ctx.hasEquippedItem ? ctx.hasEquippedItem(c.itemId) : false;
    }
    case 'HaveMoneyCondition': {
      return (ctx.silver ?? 0) >= (c.num ?? 0);
    }
    case 'HaveBuffCondition': {
      if (!c.buffId) return false;
      if (c.npcId && c.npcId !== 0) {
        return hasNpcBuff(ctx, c.npcId, c.buffId);
      }
      const mode = Number(c.mode ?? 0);
      if (mode === 1) {
        if (ctx.flags.has(`buff_team_${c.buffId}`)) return true;
        return [...(ctx.partyUids ?? [])].some((u) => hasNpcBuff(ctx, u, c.buffId!));
      }
      if (mode === 2) {
        if (!hasHeroBuff(ctx, c.buffId)) return false;
        return [...(ctx.partyUids ?? [])].every((u) => hasNpcBuff(ctx, u, c.buffId!));
      }
      if (mode === 3) {
        if (hasHeroBuff(ctx, c.buffId)) return true;
        return [...(ctx.partyUids ?? [])].some((u) => hasNpcBuff(ctx, u, c.buffId!));
      }
      return hasHeroBuff(ctx, c.buffId);
    }
    case 'HaveTraitCondition': {
      if (!c.traitId) return false;
      return ctx.activeTraits?.has(c.traitId) ?? ctx.flags.has(`trait_${c.traitId}`);
    }
    case 'KungfuLevelCondition': {
      if (!c.kungfuId) return false;
      const lv = ctx.getKungfuLevel ? ctx.getKungfuLevel(c.kungfuId) : 0;
      return lv >= (c.lv ?? 1);
    }
    case 'RepLevelCondition': {
      const targetLv = c.lv ?? 0;
      const actualLv =
        c.npcId && c.npcId > 0
          ? (ctx.getPropertyValue?.('fame_level', c.npcId) ?? ctx.getNpcRelation?.(c.npcId) ?? 0)
          : (ctx.fameLevel ?? resolvePropForActor('fame_level', ctx, 0));
      return c.cmp !== undefined ? compareValue(actualLv, c.cmp, targetLv) : actualLv >= targetLv;
    }
    case 'HaveArraySpaceCondition': {
      const cur = ctx.partyUids?.size ?? 0;
      const max = ctx.partyMaxSize ?? 5;
      return c.num === undefined ? cur < max : max - cur === c.num;
    }
    case 'HaveNpcBagItemCondition': {
      if (!c.npcId || !c.itemId) return false;
      const cnt = ctx.getNpcBagItemCount ? ctx.getNpcBagItemCount(c.npcId, c.itemId) : 0;
      return cnt >= (c.num ?? 1);
    }
    case 'HaveNpcMoneyCondition': {
      if (!c.npcId) return false;
      const m = ctx.getNpcMoney ? ctx.getNpcMoney(c.npcId) : 0;
      return m >= (c.num ?? 0);
    }

    // --- Flags / Story / Time / DLC / Battle (10) ---
    case 'ForestWaitElapsed': {
      const due = ctx.scenario?.getTagNum('forestVisitorDue') ?? 0;
      return due > 0 && ctx.currentMapId === '5006' && !ctx.onWorldMap &&
        (ctx.day ?? 1) * 96 + (ctx.quarter ?? 0) >= due;
    }
    case 'CheckStringCondition': {
      return c.tag ? ctx.flags.has(c.tag) : false;
    }
    case 'CheckTagNumCondition': {
      const val = c.tag ? (ctx.scenario?.getTagNum(c.tag) ?? 0) : 0;
      return compareValue(val, c.cmp ?? 4, c.val ?? 0);
    }
    case 'HaveStoryFinishCondition': {
      return c.storyId ? ctx.completedStories.has(c.storyId) : false;
    }
    case 'HaveStoryCloseAfterOpenCondition': {
      return c.storyId ? (ctx.closedStories?.has(c.storyId) ?? ctx.completedStories.has(c.storyId)) : false;
    }
    case 'HaveStoryTimeOutCondition': {
      return c.storyId ? (ctx.timedOutStories?.has(c.storyId) ?? ctx.flags.has(`timeout_${c.storyId}`)) : false;
    }
    case 'BetweenClockCondition': {
      const q = ctx.quarter ?? 32;
      const s = c.start ?? 0;
      const e = c.end ?? 96;
      if (s <= e) return q >= s && q < e;
      return q >= s || q < e;
    }
    case 'LunarCalendarCondition': {
      const day = Math.max(1, ctx.day ?? 1);
      const lunarMonth = Math.floor(((day - 1) % 360) / 30) + 1;
      const lunarDay = ((day - 1) % 30) + 1;
      if (c.month && c.month > 0 && lunarMonth !== c.month) return false;
      if (c.day && c.day > 0 && lunarDay !== c.day) return false;
      return true;
    }
    case 'GameDayPassCondition': {
      return (ctx.day ?? 1) >= (c.num ?? 1);
    }
    case 'HaveDlcCondition': {
      if (!c.dlc) return true;
      if (ctx.isDlcMaskEnabled) return ctx.isDlcMaskEnabled(c.dlc);
      return ctx.flags.has(`dlc_${c.dlc}`);
    }
    case 'CommonBattleResultCondition': {
      if (ctx.lastBattleResult === undefined || ctx.lastBattleResult === null) {
        return false;
      }
      return ctx.lastBattleResult === (c.res ?? 0);
    }
    default:
      return undefined;
  }
}

function famePointsToLevel(pts: number): number {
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

function resolveDefaultProp(prop: string, ctx: StoryEvaluationContext): number {
  if (!prop) return 0;
  const p = normalizePropKey(prop).toLowerCase();
  if (p === 'fame_level' || p === 'cấp danh vọng' || p === 'thanh danh cấp bậc') {
    return ctx.fameLevel ?? famePointsToLevel(ctx.fame ?? 1);
  }
  if (p === 'fame' || p === 'rep' || p.includes('danh vọng') || p.includes('thanh danh')) {
    return ctx.fame ?? 0;
  }
  if (p === 'level' || p === 'lv' || p === 'cấp độ' || p === 'đẳng cấp') return ctx.level ?? 1;
  if (p === 'max_hp' || p === 'maxhp') return ctx.maxHp ?? ctx.hp ?? 100;
  if (p === 'hp' || p === 'cur_hp' || p.includes('sinh lực')) return ctx.hp ?? ctx.maxHp ?? 100;
  if (p === 'max_mp' || p === 'maxmp') return ctx.maxMp ?? ctx.mp ?? 50;
  if (p === 'mp' || p === 'cur_mp' || p.includes('nội lực')) return ctx.mp ?? ctx.maxMp ?? 50;
  if (p === 'max_stamina' || p === 'maxstamina') return ctx.maxStamina ?? ctx.stamina ?? 100;
  if (p === 'stamina' || p.includes('thể lực')) return ctx.stamina ?? 100;
  if (p === 'max_mood' || p === 'maxmood') return ctx.maxMood ?? ctx.mood ?? 100;
  if (p === 'mood' || p.includes('tâm tình')) return ctx.mood ?? 100;
  if (p === 'silver' || p === 'money' || p === 'bạc') return ctx.silver ?? 0;
  return 0;
}

function resolveMaxProp(prop: string, ctx: StoryEvaluationContext): number {
  if (!prop) return 100;
  const p = normalizePropKey(prop).toLowerCase();
  if (p === 'hp' || p === 'cur_hp' || p === 'max_hp' || p === 'maxhp' || p.includes('sinh lực')) return ctx.maxHp ?? 100;
  if (p === 'mp' || p === 'cur_mp' || p === 'max_mp' || p === 'maxmp' || p.includes('nội lực')) return ctx.maxMp ?? 100;
  if (p === 'stamina' || p === 'max_stamina' || p === 'maxstamina' || p.includes('thể lực')) return ctx.maxStamina ?? 100;
  if (p === 'mood' || p === 'max_mood' || p === 'maxmood' || p.includes('tâm tình')) return ctx.maxMood ?? 100;
  return 100;
}

const PROP_LABELS: Record<string, string> = {
  fame: 'Danh vọng',
  fame_level: 'Cấp danh vọng',
  level: 'Cấp độ',
  hp: 'Sinh lực',
  max_hp: 'Sinh lực tối đa',
  mp: 'Nội lực',
  max_mp: 'Nội lực tối đa',
  stamina: 'Thể lực',
  mood: 'Tâm tình',
  ls_mining: 'Khai Khoáng',
  ls_logging: 'Đốn Gỗ',
  ls_herb: 'Hái Thuốc',
  ls_fish: 'Câu Cá',
  ls_bug: 'Bắt Côn Trùng',
  ls_weapon: 'Rèn Binh Khí',
  ls_armor: 'May Hộ Giáp',
  ls_cooking: 'Nấu Nướng',
  ls_craft: 'Chế Tác',
  ls_medicine: 'Y Thuật',
  ls_painting: 'Thư Họa',
  ls_book: 'Thư Tịch',
  ls_antique: 'Giám Định Cổ Vật',
  ls_eloquence: 'Khẩu Tài',
  ls_commerce: 'Kinh Thương',
  ls_explore: 'Thăm Dò',
  ls_map: 'Thức Đồ',
  ls_taming: 'Thuần Thú',
  ls_beast_speak: 'Ngôn Ngữ Thú',
  ls_steal: 'Đạo Thiết',
  ls_acupoint: 'Điểm Huyệt',
  ls_poison: 'Hạ Độc',
  ls_mechanism: 'Cơ Quan',
  ls_ambush: 'Tập Kích',
};

function formatPropLabel(prop?: string): string {
  if (!prop) return 'Thuộc tính';
  const norm = normalizePropKey(prop);
  const low = norm.toLowerCase();
  return PROP_LABELS[low] ?? norm;
}

export function evaluateCondition(cond: StoryCondition, ctx: StoryEvaluationContext): boolean {
  const raw = cond.c === 'AnyBranch'
    ? Boolean(cond.branches?.some(path => path.length && evaluateConditions(path, ctx)))
    : evalSingleCondition(cond, ctx);
  if (raw === undefined) return false; // Unknown predicates cannot unlock either branch.
  return cond.neg ? !raw : raw;
}

export function evaluateConditions(
  conds: StoryCondition[] | undefined,
  ctx: StoryEvaluationContext,
): boolean {
  if (!conds || conds.length === 0) return true;
  return conds.every((c) => evaluateCondition(c, ctx));
}

/**
 * Generates clean human-readable Vietnamese descriptions for every Unity condition class
 * (never exposes raw C# class names like HaveBuffCondition).
 */
export function formatConditionLockReason(c: StoryCondition): string {
  if (c.branches) return c.branches.map(path => path.map(formatConditionLockReason).join(' và ')).join(' hoặc ');
  const prefix = c.neg ? 'Không ' : '';
  switch (c.c) {
    case 'EnterAreaCondition':
      if (c.mapId === -1) return c.neg ? 'đang ở Đại Bản Đồ' : 'đang ở trong bản đồ cảnh';
      if (c.mapId && c.mapId > 0) return `${prefix}tại khu vực #${c.mapId}`;
      return `${prefix}tại vị trí chỉ định`;
    case 'WorldMapAreaCondition':
      return `${prefix}ở vùng Đại Bản Đồ ${c.worldMapId ? `#${c.worldMapId}` : ''}`.trim();
    case 'WorldMapCityVisibleCondition':
      return `${prefix}đã mở địa điểm #${c.mapId ?? '?'}`;
    case 'ClickBuildingCondition':
      return `${prefix}tương tác công trình ${c.tagId ?? ''}`.trim();
    case 'CheckBuildingBrokenCondition':
      return `${prefix}công trình #${c.saveId ?? '?'} bị phá hủy`;
    case 'CabPassIconCondition':
      return `${prefix}đã mở mốc đường #${c.mapId ?? '?'}`;
    case 'TalkToNpcCondition':
      return `${prefix}đang đối thoại với nhân vật #${c.npcId ?? '?'}`;
    case 'CloseToNpcCondition':
      return `${prefix}đứng gần nhân vật #${c.npcId ?? '?'}`;
    case 'NpcDeadCondition':
      return c.neg ? `nhân vật #${c.npcId ?? '?'} còn sống` : `nhân vật #${c.npcId ?? '?'} đã tử trận`;
    case 'NpcAtMapCondition':
      return `${prefix}nhân vật #${c.npcId ?? '?'} có mặt tại cảnh`;
    case 'NpcSightInCondition':
      return `${prefix}nhân vật #${c.npcId ?? '?'} trong tầm nhìn`;
    case 'NpcSwimCondition':
      return `${prefix}nhân vật #${c.npcId ?? '?'} đang bơi`;
    case 'HavePartnerCondition':
    case 'IsJoinedTeamCondition':
      return `${prefix}có đồng đội #${c.npcId ?? '?'}`;
    case 'StangerNameCondition':
      return c.neg ? `đã quen biết nhân vật #${c.npcId ?? '?'}` : `chưa quen biết nhân vật #${c.npcId ?? '?'}`;
    case 'CheckNpcAtFiefCondition':
      return `${prefix}nhân vật #${c.npcId ?? '?'} đang ở Gia Viên`;
    case 'PetStateCondition':
      return c.any ? `${prefix}có linh thú` : `${prefix}có linh thú #${c.npcId ?? '?'}`;
    case 'PetRelationCondition':
      return `${prefix}thân mật linh thú #${c.npcId ?? '?'} ≥ ${c.val ?? 0}`;
    case 'TriggerNpcFunctionCondition':
      return `${prefix}kích hoạt tương tác nhân vật #${c.npcId ?? '?'}`;
    case 'RelationCondition':
      if (c.mode === 3) return `${prefix}số đồng đội ≥ ${c.count ?? 0}`;
      if (c.mode === 2) return `${prefix}hảo cảm cả đội ≥ ${c.val ?? 0}`;
      return `${prefix}hảo cảm NPC #${c.npcId ?? '?'} ≥ ${c.val ?? 0}`;
    case 'AffectionCondition':
      return `${prefix}tình cảm NPC #${c.npcId ?? '?'} ≥ ${c.val ?? 0}`;
    case 'HaveFactionCondition':
      if (isNoFactionToken(c.faction)) {
        return c.neg ? 'đã gia nhập môn phái' : 'chưa gia nhập môn phái nào';
      }
      return `${prefix}thuộc môn phái ${formatFactionDisplayName(c.faction)}`;
    case 'FactionFameCondition':
      return `${prefix}danh vọng ${formatFactionDisplayName(c.faction)} ≥ ${c.val ?? 0}`;
    case 'FactionElimatedCondition':
      return `${prefix}${formatFactionDisplayName(c.faction)} đã bị tiêu diệt`;
    case 'CharacterPropertyCondition':
    case 'CharacterCurPropertyCondition':
    case 'TeamPropertyCondition':
      return `${prefix}${formatPropLabel(c.prop)} ${cmpSymbol(c.cmp ?? 1)} ${c.pct ? `${Math.round((c.per ?? 0) * 100)}%` : (c.val ?? 0)}`;
    case 'CheckSexCondition':
      return `${prefix}giới tính ${(c.val ?? 0) === 1 ? 'Nữ' : 'Nam'}`;
    case 'HaveItemInBagCondition':
      return `${prefix}có vật phẩm #${c.itemId ?? '?'} ×${c.num ?? 1}`;
    case 'HaveEquipCondition':
      return `${prefix}đang trang bị #${c.itemId ?? '?'}`;
    case 'HaveMoneyCondition':
      return `${prefix}đủ ${c.num ?? 0} Bạc`;
    case 'HaveBuffCondition':
      if (c.npcId && c.npcId !== 0) {
        return c.neg
          ? `nhân vật #${c.npcId} không có trạng thái #${c.buffId ?? '?'}`
          : `nhân vật #${c.npcId} có trạng thái #${c.buffId ?? '?'}`;
      }
      return c.neg
        ? `không mang trạng thái #${c.buffId ?? '?'}`
        : `có trạng thái #${c.buffId ?? '?'}`;
    case 'HaveTraitCondition':
      return `${prefix}có thiên phú #${c.traitId ?? '?'}`;
    case 'KungfuLevelCondition':
      return `${prefix}võ công #${c.kungfuId ?? '?'} ≥ Tầng ${c.lv ?? 1}`;
    case 'RepLevelCondition':
      return `${prefix}cấp danh vọng ≥ ${c.lv ?? 0}`;
    case 'HaveArraySpaceCondition':
      return `${prefix}còn ít nhất ${c.num ?? 1} chỗ trống trong đội`;
    case 'HaveNpcBagItemCondition':
      return `${prefix}nhân vật #${c.npcId ?? '?'} mang vật phẩm #${c.itemId ?? '?'} ×${c.num ?? 1}`;
    case 'HaveNpcMoneyCondition':
      return `${prefix}nhân vật #${c.npcId ?? '?'} có ${c.num ?? 0} Bạc`;
    case 'CheckStringCondition':
      return `${prefix}đáp ứng dấu mốc "${c.tag ?? ''}"`;
    case 'CheckTagNumCondition':
      return `${prefix}chỉ số "${c.tag ?? 'biến'}" ${cmpSymbol(c.cmp ?? 4)} ${c.val ?? 0}`;
    case 'HaveStoryFinishCondition':
      return `${prefix}hoàn thành sự kiện ${c.storyId ?? ''}`.trim();
    case 'HaveStoryCloseAfterOpenCondition':
      return `${prefix}đã khép lại sự kiện ${c.storyId ?? ''}`.trim();
    case 'HaveStoryTimeOutCondition':
      return `${prefix}quá hạn sự kiện ${c.storyId ?? ''}`.trim();
    case 'BetweenClockCondition':
      return `${prefix}trong khung giờ (${c.start ?? 0}–${c.end ?? 96} khắc)`;
    case 'LunarCalendarCondition':
      return `${prefix}ngày âm lịch ${c.day || '*'}/${c.month || '*'}`;
    case 'GameDayPassCondition':
      return `${prefix}số ngày hành tẩu ≥ ${c.num ?? 1}`;
    case 'HaveDlcCondition':
      return `${prefix}kích hoạt gói mở rộng (DLC)`;
    case 'CommonBattleResultCondition': {
      const lbl =
        (c.res ?? 0) === 0
          ? 'thắng trận'
          : c.res === 1
            ? 'thua trận'
            : c.res === 3
              ? 'rút lui'
              : 'kết thúc trận đấu';
      return `${prefix}${lbl}`;
    }
    default:
      return `${prefix}đáp ứng điều kiện cốt truyện`;
  }
}

export function describeCondition(c: StoryCondition): string {
  return formatConditionLockReason(c);
}

export function describeFailedConditions(
  conds: StoryCondition[] | undefined,
  ctx: StoryEvaluationContext,
): string[] {
  if (!conds || conds.length === 0) return [];
  const out: string[] = [];
  for (const c of conds) {
    if (!evaluateCondition(c, ctx)) {
      out.push(formatConditionLockReason(c));
    }
  }
  return out;
}

export function pickWeightedRandomBranch(
  branches: StoryRandomBranch[],
  ctx: StoryEvaluationContext,
): StoryRandomBranch | null {
  const valid = branches.filter((b) => evaluateConditions(b.conds, ctx));
  if (valid.length === 0) return null;
  const total = valid.reduce((acc, b) => acc + Math.max(1, b.w || 1), 0);
  let r = Math.random() * total;
  for (const b of valid) {
    r -= Math.max(1, b.w || 1);
    if (r <= 0) return b;
  }
  return valid[valid.length - 1];
}

export interface NodeExecStepResult {
  nextNodeId: string | null;
  notice?: string;
  suspendReason?:
    | 'fight'
    | 'ending'
    | 'unsupported'
    | 'item_select'
    | 'auction'
    | 'sicbo'
    | 'riddles'
    | 'bonds'
    | 'restore_rel'
    | 'tutorial'
    | 'video';
  fightRequest?: StoryFightRequest;
}

/**
 * Executes a non-dialogue/non-choice StoryNode action/flow node against ScenarioVM + callbacks.
 */
export function executeActionNode(
  node: StoryNode,
  storyId: string,
  storyTitle: string,
  ctx: StoryEvaluationContext,
  cb: StoryExecutionCallbacks,
): NodeExecStepResult {
  switch (node.t) {
    case 'pass': {
      if (node.conds && !evaluateConditions(node.conds, ctx)) {
        return { nextNodeId: null };
      }
      if (node.rand && node.rand.length > 0) {
        const picked = pickWeightedRandomBranch(node.rand, ctx);
        return { nextNodeId: picked?.to ?? node.nx ?? null };
      }
      return { nextNodeId: node.nx ?? null };
    }
    case 'random': {
      if (node.conds && !evaluateConditions(node.conds, ctx)) {
        return { nextNodeId: null };
      }
      return { nextNodeId: node.nx ?? null };
    }
    case 'step': {
      return { nextNodeId: node.nx ?? null };
    }
    case 'timelimit': {
      const timeoutId = node.timeout ?? '';
      ctx.scenario?.registerTimer(
        storyId,
        timeoutId,
        node.limit ?? 1,
        node.unit ?? 0,
        ctx.day ?? 1,
        ctx.quarter ?? 0,
        Boolean(node.note),
      );
      cb.onTimeLimit?.(storyId, timeoutId, node.limit ?? 1, node.unit ?? 0, node.note);
      return { nextNodeId: node.go || node.nx || null };
    }
    case 'timelimit_cancel': {
      ctx.scenario?.cancelTimer(storyId);
      cb.onTimeLimitCancel?.(storyId);
      return { nextNodeId: node.nx ?? null };
    }
    case 'timegrow': {
      const q = node.v ?? 1;
      cb.onTimeGrow?.(q);
      return { nextNodeId: node.nx ?? null };
    }
    case 'story_close': {
      cb.onStoryClose?.(node.target || storyId);
      return { nextNodeId: node.nx ?? null };
    }
    case 'story_fail': {
      cb.onStoryFail?.(storyId);
      return { nextNodeId: node.nx ?? null };
    }
    case 'story_timeout': {
      ctx.scenario?.setFlag(`timeout_${storyId}`);
      cb.onStoryTimeout?.(storyId);
      return { nextNodeId: node.nx ?? null };
    }
    case 'flag': {
      if (node.tag) {
        ctx.scenario?.setFlag(node.tag);
        cb.onFlag?.(node.tag, true);
        const pet = /^A(15\d{3})-/.exec(storyId);
        if (pet && node.tag.endsWith('Đã Hàng phục')) cb.onTamePet?.(Number(pet[1]));
      }
      return { nextNodeId: node.nx ?? null };
    }
    case 'unflag': {
      if (node.tag) {
        ctx.scenario?.removeFlag(node.tag);
        cb.onFlag?.(node.tag, false);
      }
      return { nextNodeId: node.nx ?? null };
    }
    case 'tagnum': {
      if (node.tag) {
        const mode = Number(node.mode ?? 0);
        let val = node.v ?? 0;
        if (node.pct && node.per !== undefined) {
          const cur = ctx.scenario?.getTagNum(node.tag) ?? 0;
          val = Math.floor(cur * node.per);
        }
        if (mode === 1) ctx.scenario?.setTagNum(node.tag, val);
        else ctx.scenario?.addTagNum(node.tag, val);
        cb.onTagNum?.(node.tag, val, mode);
      }
      return { nextNodeId: node.nx ?? null };
    }
    case 'tip': {
      if (node.m) {
        cb.onTip?.(storyId, storyTitle, node.m);
        return { nextNodeId: node.nx ?? null, notice: `Ký sự: ${node.m.slice(0, 56)}` };
      }
      return { nextNodeId: node.nx ?? null };
    }
    case 'note': {
      return { nextNodeId: node.nx ?? null };
    }
    case 'hearsay': {
      if (node.m) {
        cb.onHearsay?.(node.k ?? storyId, node.m);
        return { nextNodeId: node.nx ?? null, notice: `Tin đồn: ${node.m.slice(0, 50)}` };
      }
      return { nextNodeId: node.nx ?? null };
    }
    case 'news': {
      if (node.m) {
        cb.onNews?.(node.newsType ?? 0, node.k ?? storyId, node.m);
        return { nextNodeId: node.nx ?? null, notice: `Báo giang hồ: ${node.m.slice(0, 48)}` };
      }
      return { nextNodeId: node.nx ?? null };
    }
    case 'showlog': {
      if (node.m) {
        cb.onShowLog?.(node.k ?? storyId, node.m);
        return { nextNodeId: node.nx ?? null, notice: node.m.slice(0, 60) };
      }
      return { nextNodeId: node.nx ?? null };
    }
    case 'money': {
      let delta = node.v ?? 0;
      if (node.pct && node.per !== undefined) {
        delta = Math.floor((ctx.silver ?? 0) * node.per);
      }
      if (delta !== 0) {
        cb.onMoney?.(delta, node.type);
        return { nextNodeId: node.nx ?? null, notice: `${delta > 0 ? '+' : ''}${delta} Bạc` };
      }
      return { nextNodeId: node.nx ?? null };
    }
    case 'item': {
      if (node.id && node.id !== '0') {
        const v = node.v ?? 1;
        cb.onItem?.(node.id, v);
        return {
          nextNodeId: node.nx ?? null,
          notice: `${v > 0 ? 'Nhận' : 'Mất'} vật phẩm #${node.id} (×${Math.abs(v)})`,
        };
      }
      return { nextNodeId: node.nx ?? null };
    }
    case 'item_select': {
      return { nextNodeId: node.nx ?? null, suspendReason: 'item_select' };
    }
    case 'recipe_unlock': {
      if (node.id && node.id !== '0') {
        cb.onRecipeUnlock?.(node.id);
        return { nextNodeId: node.nx ?? null, notice: `Mở khóa công thức #${node.id}` };
      }
      return { nextNodeId: node.nx ?? null };
    }
    case 'prop': {
      if (node.k && node.v !== undefined) {
        cb.onProp?.(node.k, node.v, node.vMode, node.uid);
        return {
          nextNodeId: node.nx ?? null,
          notice: `${node.k} ${node.v > 0 && (node.vMode ?? 0) === 0 ? '+' : ''}${node.v}`,
        };
      }
      return { nextNodeId: node.nx ?? null };
    }
    case 'team_prop': {
      if (node.k && node.v !== undefined) {
        if (cb.onTeamProp) cb.onTeamProp(node.k, node.v);
        else cb.onProp?.(node.k, node.v, 0, 0);
        return { nextNodeId: node.nx ?? null, notice: `${node.k} ${node.v > 0 ? '+' : ''}${node.v}` };
      }
      return { nextNodeId: node.nx ?? null };
    }
    case 'hp': {
      cb.onHpChange?.(node.v ?? 0, Number(node.mode ?? 0), node.uid ?? 0, node.pct, node.per);
      return { nextNodeId: node.nx ?? null };
    }
    case 'ep': {
      cb.onEpChange?.(node.v ?? 0, Number(node.mode ?? 0), node.uid ?? 0, node.pct, node.per);
      return { nextNodeId: node.nx ?? null };
    }
    case 'exp': {
      if (node.v) {
        cb.onExp?.(node.v);
        return { nextNodeId: node.nx ?? null, notice: `+${node.v} Kinh nghiệm` };
      }
      return { nextNodeId: node.nx ?? null };
    }
    case 'kf_exp': {
      if (node.v) {
        cb.onKungfuExp?.(node.v);
        cb.onExp?.(node.v);
        return { nextNodeId: node.nx ?? null, notice: `+${node.v} Kinh nghiệm võ học` };
      }
      return { nextNodeId: node.nx ?? null };
    }
    case 'kungfu': {
      if (node.kfId) {
        cb.onKungfuChange?.(node.kfId, node.lv ?? 1, Number(node.mode ?? 0), node.uid ?? 0);
        return { nextNodeId: node.nx ?? null, notice: `Lĩnh ngộ võ học #${node.kfId} (Tầng ${node.lv ?? 1})` };
      }
      return { nextNodeId: node.nx ?? null };
    }
    case 'buff': {
      const add = (node.state ?? 0) === 0;
      const resolvedBuffId =
        node.buffId ||
        (storyId.startsWith('Role1-') && node.tag === 'Thanh Trừ Dây Gai trói thân' ? '35' : '') ||
        (!add && node.tag ? node.tag : '');
      if (resolvedBuffId) {
        cb.onBuffChange?.(resolvedBuffId, add, Number(node.mode ?? 0), node.uid ?? 0, node.faction);
      }
      return { nextNodeId: node.nx ?? null };
    }
    case 'rep': {
      if (node.v) {
        if (cb.onRepChange) cb.onRepChange(node.v);
        else cb.onProp?.('fame', node.v, 0, 0);
        return { nextNodeId: node.nx ?? null, notice: `Danh vọng ${node.v > 0 ? '+' : ''}${node.v}` };
      }
      return { nextNodeId: node.nx ?? null };
    }
    case 'avatar': {
      if (node.avatar) cb.onAvatarChange?.(node.avatar, node.uid ?? 0);
      return { nextNodeId: node.nx ?? null };
    }
    case 'portrait': {
      if (node.portrait) cb.onPortraitChange?.(node.portrait, node.uid ?? 0);
      return { nextNodeId: node.nx ?? null };
    }
    case 'rel': {
      if ((node.uid || node.sel === 1) && node.v !== undefined) {
        cb.onRelation?.(node.uid ?? 0, node.v, Number(node.mode ?? 0), node.sel);
        return { nextNodeId: node.nx ?? null, notice: `Hảo cảm ${node.v > 0 ? '+' : ''}${node.v}` };
      }
      return { nextNodeId: node.nx ?? null };
    }
    case 'affection': {
      if (node.uid) cb.onAffection?.(node.uid, Number(node.mode ?? 0));
      return { nextNodeId: node.nx ?? null };
    }
    case 'party': {
      if (node.mode === 1 && !node.uid && !node.join) {
        const slotUid = [...(ctx.partyUids ?? [])][0];
        if (slotUid) {
          cb.onParty?.(slotUid, false, 1);
          return { nextNodeId: node.nx ?? null, notice: 'Đồng đội tạm rời!' };
        }
        return { nextNodeId: node.nx ?? null };
      }
      if (node.uid) {
        if (node.join && !ctx.partyUids?.has(node.uid) &&
            (ctx.partyUids?.size ?? 0) >= (ctx.partyMaxSize ?? 5)) {
          return { nextNodeId: node.nx ?? null, notice: 'Đội đã đủ người.' };
        }
        cb.onParty?.(node.uid, Boolean(node.join), Number(node.mode ?? 0));
        return {
          nextNodeId: node.nx ?? null,
          notice: node.join ? 'Đồng đội gia nhập!' : 'Đồng đội tạm rời!',
        };
      }
      return { nextNodeId: node.nx ?? null };
    }
    case 'force_dead': {
      if (node.uid) {
        ctx.scenario?.setFlag(`npc_dead_${node.uid}`);
        cb.onForceNpcDead?.(node.uid, Number(node.mode ?? 0));
      }
      return { nextNodeId: node.nx ?? null };
    }
    case 'npc_dest': {
      if (node.uid && node.mapId) cb.onNpcDestination?.(node.uid, node.mapId, node.x ?? 0, node.y ?? 0);
      return { nextNodeId: node.nx ?? null };
    }
    case 'npc_home': {
      if (node.uid && node.mapId) cb.onNpcHome?.(node.uid, node.mapId, node.x ?? 0, node.y ?? 0, node.dir ?? 0);
      return { nextNodeId: node.nx ?? null };
    }
    case 'npc_faction': {
      if (node.uid) cb.onNpcFaction?.(node.uid, Number(node.mode ?? 0), node.jobId ?? 0);
      return { nextNodeId: node.nx ?? null };
    }
    case 'npc_item': {
      if (node.uid && node.id) cb.onNpcItem?.(node.uid, node.id, node.v ?? 1, Number(node.mode ?? 0));
      return { nextNodeId: node.nx ?? null };
    }
    case 'npc_money': {
      if (node.uid) {
        const delta = node.pct ? Math.trunc((ctx.getNpcMoney?.(node.uid) ?? 0) * (node.per ?? 0)) : node.v ?? 0;
        cb.onNpcMoney?.(node.uid, delta, Number(node.mode ?? 0), node.type ?? 0);
      }
      return { nextNodeId: node.nx ?? null };
    }
    case 'npc_exp': {
      if (node.uid && node.v) cb.onNpcExp?.(node.uid, node.v, Number(node.mode ?? 0));
      return { nextNodeId: node.nx ?? null };
    }
    case 'faction': {
      const fMode = Number(node.mode ?? 0);
      const target = node.faction || (fMode !== 0 ? ctx.joinedFaction : null);
      if (target) {
        const changed = cb.onFactionChange?.(target, fMode, node.quitType ?? 0, Boolean(node.keepVal));
        return {
          nextNodeId: node.nx ?? null,
          notice: changed === false ? undefined : fMode === 0 ? `Gia nhập 【${target}】` : `Rời khỏi 【${target}】`,
        };
      }
      return { nextNodeId: node.nx ?? null };
    }
    case 'faction_fame': {
      if (node.faction) {
        cb.onFactionFame?.(node.faction, node.v ?? 0, Number(node.mode ?? 0));
      }
      return { nextNodeId: node.nx ?? null };
    }
    case 'faction_func': {
      if (node.faction) cb.onFactionFunction?.(node.faction);
      return { nextNodeId: node.nx ?? null };
    }
    case 'faction_npc_prop': {
      cb.onFactionNpcProp?.(node);
      return { nextNodeId: node.nx ?? null };
    }
    case 'faction_unique_dead': {
      if (node.faction) {
        ctx.scenario?.setFlag(`faction_eliminated_${node.faction}`);
        cb.onFactionUniqueDead?.(node.faction);
      }
      return { nextNodeId: node.nx ?? null };
    }
    case 'restore_rel': {
      return { nextNodeId: node.cancel ?? null, suspendReason: 'restore_rel' };
    }
    case 'bonds': {
      return { nextNodeId: node.lose ?? null, suspendReason: 'bonds' };
    }
    case 'mapicon': {
      if (node.id) {
        cb.onMapIcon?.(node.id, Boolean(node.show));
        if (node.show) return { nextNodeId: node.nx ?? null, notice: `Mở địa điểm bản đồ #${node.id}` };
      }
      return { nextNodeId: node.nx ?? null };
    }
    case 'cab_icon': {
      if (node.id) {
        if (node.show) ctx.scenario?.setFlag(`cab_${node.id}`);
        else ctx.scenario?.removeFlag(`cab_${node.id}`);
        cb.onCabIcon?.(node.id, Boolean(node.show), node.instant);
      }
      return { nextNodeId: node.nx ?? null };
    }
    case 'cab_cancel': {
      cb.onCabCancel?.();
      return { nextNodeId: node.nx ?? null };
    }
    case 'tutorial': {
      if (node.res && node.res.length > 0) {
        cb.onTutorial?.(node.res);
      }
      return { nextNodeId: node.nx ?? node.prize ?? null };
    }
    case 'video': {
      if (node.path) cb.onVideo?.(node.path);
      return { nextNodeId: node.nx ?? null };
    }
    case 'auction': {
      return { nextNodeId: node.uiOut ?? node.win ?? null, suspendReason: 'auction' };
    }
    case 'sicbo': {
      return { nextNodeId: node.player ?? node.banker ?? null, suspendReason: 'sicbo' };
    }
    case 'riddles': {
      return { nextNodeId: node.win ?? node.lose ?? null, suspendReason: 'riddles' };
    }
    case 'hunter': {
      cb.onHunterState?.(node.state ?? 0, storyId);
      return { nextNodeId: node.nx ?? null };
    }
    case 'fight': {
      const req: StoryFightRequest = {
        battleId: node.b || storyId,
        mode:
          node.mode === 'instant' ||
          node.mode === 'duel' ||
          node.mode === 'competition' ||
          node.mode === 'dlc_universal'
            ? node.mode
            : 'predefined',
        storyId,
        winNodeId: node.win ?? null,
        loseNodeId: node.lose ?? null,
        escapeNodeId: node.escape ?? null,
        ...(node.winNexts?.length ? { winNexts: node.winNexts } : {}),
        ...(node.loseNexts?.length ? { loseNexts: node.loseNexts } : {}),
        ...(node.escapeNexts?.length ? { escapeNexts: node.escapeNexts } : {}),
        ...(node.winHiddenNexts?.length ? { winHiddenNexts: node.winHiddenNexts } : {}),
        ...(node.loseHiddenNexts?.length ? { loseHiddenNexts: node.loseHiddenNexts } : {}),
        ...(node.condWins ? { condWins: node.condWins } : {}),
        ...(node.condLoses ? { condLoses: node.condLoses } : {}),
        ...(node.winHidden ? { winHidden: node.winHidden } : {}),
        ...(node.loseHidden ? { loseHidden: node.loseHidden } : {}),
        ...(node.win1 ? { win1: node.win1 } : {}),
        ...(node.win2 ? { win2: node.win2 } : {}),
        npcUid: node.uid || node.aggId || undefined,
        factionId: node.faction,
        noRetreat: node.noRetreat,
        healAfter: node.healAfter,
        selectTeamer: Boolean(node.selectTeamer),
      };
      return { nextNodeId: null, suspendReason: 'fight', fightRequest: req };
    }
    case 'ending': {
      return { nextNodeId: node.nx ?? null, suspendReason: 'ending' };
    }
    default:
      console.warn('Unsupported story action', storyId, node.t);
      return { nextNodeId: null, suspendReason: 'unsupported' };
  }
}

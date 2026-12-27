export const UNLOCKED_ACH_STORAGE_KEY = 'wuxia_unlocked_achievements_v1';

export const FATAL_ENDING_IDS = new Set([
  'end001',
  'end003',
  'end008',
  'end009',
  'end010',
  'end011',
  'end012',
  'end016',
  'end017',
  'end019',
  'end020',
  'end023',
  'end024',
  'end025',
  'end032',
  'end034',
]);

export interface AchievementRuleDef {
  id: number;
  name?: string;
  tip?: string;
  secret?: boolean;
  points?: number;
  params: string[];
  type: number;
}

export interface AchievementSnapshot {
  day: number;
  level: number;
  fame: number;
  fameLevel?: number;
  silver: number;
  attrs: {
    strength: number;
    constitution: number;
    agility: number;
    intelligence: number;
    luck: number;
  };
  weaponMasteries: {
    fist: number;
    sword: number;
    blade: number;
    spear: number;
    short: number;
    music: number;
  };
  lifeSkills: {
    medicine: number;
    poison: number;
    ambush: number;
  };
  totalSpd: number;
  kungfuSpd?: number;
  hiddenWeaponUses?: number;
  flags: ReadonlySet<string>;
  endings: ReadonlySet<string>;
  npcFavors: Iterable<number>;
  partyUids: ReadonlySet<string | number>;
  difficultyId?: string;
  difficultyScore?: number;
  customDiffCount?: number;
  hasTrueEnding?: boolean;
  consumedCategoryCounts?: {
    food: number;
    poison: number;
    wine: number;
  };
  bondedNpcUids: ReadonlySet<string | number>;
  pagodaBestScore: number;
  swornCount: number;
}

export function computeFameLevel(fame: number): number {
  if (!Number.isFinite(fame) || fame <= 0) return 1;
  if (fame >= 12000) return 10;
  if (fame >= 8000) return 9;
  if (fame >= 5000) return 8;
  if (fame >= 3000) return 7;
  if (fame >= 1800) return 6;
  if (fame >= 1000) return 5;
  if (fame >= 600) return 4;
  if (fame >= 300) return 3;
  if (fame >= 100) return 2;
  return 1;
}

export function hasReachedTrueEnding(endings: ReadonlySet<string>): boolean {
  for (const e of endings) {
    const norm = String(e).trim().toLowerCase();
    if (!norm) continue;
    if (!FATAL_ENDING_IDS.has(norm)) return true;
  }
  return false;
}

export function getAchievementPropertyValues(snapshot: AchievementSnapshot): Record<string, number> {
  const fameLevel = snapshot.fameLevel ?? computeFameLevel(snapshot.fame);
  const hiddenWeaponVal = Math.max(
    snapshot.weaponMasteries.short,
    snapshot.lifeSkills.ambush * 40,
    (snapshot.hiddenWeaponUses ?? 0) * 10,
  );
  const lightnessVal = Math.max(
    snapshot.totalSpd * 2,
    snapshot.attrs.agility * 5 + (snapshot.kungfuSpd ?? 0) * 2,
  );
  return {
    'Tý Lực': snapshot.attrs.strength,
    'Thể Chất': snapshot.attrs.constitution,
    'Mẫn Tiệp': snapshot.attrs.agility,
    'Ngộ Tính': snapshot.attrs.intelligence,
    'Phúc Duyên': snapshot.attrs.luck,
    'Y thuật': snapshot.lifeSkills.medicine * 40,
    'Độc thuật': snapshot.lifeSkills.poison * 40,
    'Ám khí': hiddenWeaponVal,
    'Khinh công': lightnessVal,
    'Quyền chưởng': snapshot.weaponMasteries.fist,
    'Ngự kiếm': snapshot.weaponMasteries.sword,
    'Sái đao': snapshot.weaponMasteries.blade,
    'Trường binh': snapshot.weaponMasteries.spear,
    'Đoản binh': snapshot.weaponMasteries.short,
    'Âm luật': snapshot.weaponMasteries.music,
    'Cấp độ': snapshot.level,
    'Danh vọng': fameLevel,
  };
}

function countMaxRelationNpcs(npcFavors: Iterable<number>): number {
  let count = 0;
  for (const fav of npcFavors) {
    if (typeof fav === 'number' && fav >= 100) count++;
  }
  return count;
}

function getConsumedCategoryCount(
  counts: AchievementSnapshot['consumedCategoryCounts'],
  category: string,
): number {
  const c = counts ?? { food: 0, poison: 0, wine: 0 };
  if (category === 'Lương thực') return c.food;
  if (category === 'Độc vật' || category === 'Độc dược') return c.poison;
  if (category === 'Rượu') return c.wine;
  return 0;
}

function hasUidInSet(set: ReadonlySet<string | number>, rawUid: string): boolean {
  if (!rawUid) return false;
  if (set.has(rawUid)) return true;
  const num = Number(rawUid);
  if (Number.isFinite(num) && set.has(num)) return true;
  if (set.has(`npc_${rawUid}`)) return true;
  return false;
}

export function getAchievementProgress(
  ach: AchievementRuleDef,
  snapshot: AchievementSnapshot,
  propsCache?: Record<string, number>,
): { current: number; target: number } | undefined {
  const params = ach.params ?? [];
  switch (ach.type) {
    case 1: {
      const target = Math.max(1, Number(params[1] ?? params[0] ?? 1) || 1);
      return { current: snapshot.day, target };
    }
    case 6: {
      const props = propsCache ?? getAchievementPropertyValues(snapshot);
      const val = props[params[1]];
      if (val === undefined) return undefined;
      const target = Math.max(1, Number(params[2] ?? 1) || 1);
      return { current: val, target };
    }
    case 7: {
      const target = Math.max(1, Number(params[1] ?? params[0] ?? 1) || 1);
      return { current: snapshot.silver, target };
    }
    case 8: {
      const target = Math.max(1, Number(params[1] ?? params[0] ?? 1) || 1);
      return { current: countMaxRelationNpcs(snapshot.npcFavors), target };
    }
    case 11: {
      const target = Math.max(1, Number(params[2] ?? 20) || 20);
      return {
        current: getConsumedCategoryCount(snapshot.consumedCategoryCounts, params[1] ?? ''),
        target,
      };
    }
    case 13: {
      const target = Math.max(1, Number(params[0] ?? 1) || 1);
      return { current: snapshot.pagodaBestScore, target };
    }
    case 14: {
      const target = Math.max(1, Number(params[0] ?? 1) || 1);
      return { current: snapshot.swornCount, target };
    }
    default:
      return undefined;
  }
}

export function evaluateAchievement(
  ach: AchievementRuleDef,
  snapshot: AchievementSnapshot,
  propsCache?: Record<string, number>,
): boolean {
  const params = ach.params ?? [];
  switch (ach.type) {
    case 1: {
      const target = Number(params[1] ?? params[0] ?? 0);
      return Number.isFinite(target) && snapshot.day >= target;
    }
    case 3: {
      return params.some((p) => Boolean(p) && snapshot.endings.has(p));
    }
    case 5: {
      return params.some((p) => Boolean(p) && snapshot.flags.has(p));
    }
    case 6: {
      const props = propsCache ?? getAchievementPropertyValues(snapshot);
      const val = props[params[1]];
      const target = Number(params[2] ?? 0);
      return val !== undefined && Number.isFinite(target) && val >= target;
    }
    case 7: {
      const target = Number(params[1] ?? params[0] ?? 0);
      return Number.isFinite(target) && snapshot.silver >= target;
    }
    case 8: {
      const target = Number(params[1] ?? params[0] ?? 0);
      return Number.isFinite(target) && countMaxRelationNpcs(snapshot.npcFavors) >= target;
    }
    case 9: {
      const reqUids = params.filter(Boolean);
      if (reqUids.length === 0) return false;
      return reqUids.every((uid) => hasUidInSet(snapshot.partyUids, uid));
    }
    case 10: {
      const target = Number(params[0] ?? 0);
      const isFreeOrCustom =
        snapshot.difficultyId === 'diff100' || (snapshot.customDiffCount ?? 0) > 0;
      const trueEnd = snapshot.hasTrueEnding ?? hasReachedTrueEnding(snapshot.endings);
      return (
        isFreeOrCustom &&
        trueEnd &&
        Number.isFinite(target) &&
        (snapshot.difficultyScore ?? 0) >= target
      );
    }
    case 11: {
      const target = Number(params[2] ?? 20);
      return (
        Number.isFinite(target) &&
        getConsumedCategoryCount(snapshot.consumedCategoryCounts, params[1] ?? '') >= target
      );
    }
    case 12: {
      const reqUids = params.filter(Boolean);
      return reqUids.some((uid) => hasUidInSet(snapshot.bondedNpcUids, uid));
    }
    case 13: {
      const target = Number(params[0] ?? 0);
      return Number.isFinite(target) && snapshot.pagodaBestScore >= target;
    }
    case 14: {
      const target = Number(params[0] ?? 0);
      return Number.isFinite(target) && snapshot.swornCount >= target;
    }
    default:
      return false;
  }
}

export function loadUnlockedAchievementIds(storage?: Storage): Set<string> {
  try {
    const store = storage ?? (typeof localStorage !== 'undefined' ? localStorage : undefined);
    const raw = store?.getItem(UNLOCKED_ACH_STORAGE_KEY);
    if (!raw) return new Set();
    const arr = JSON.parse(raw);
    return new Set(Array.isArray(arr) ? arr.map(String) : []);
  } catch {
    return new Set();
  }
}

export function syncUnlockedAchievements<T extends AchievementRuleDef>(
  achievements: readonly T[],
  snapshot: AchievementSnapshot,
  storage?: Storage,
): { unlockedIds: Set<string>; newlyUnlocked: T[] } {
  const unlockedIds = loadUnlockedAchievementIds(storage);
  const propsCache = getAchievementPropertyValues(snapshot);
  const newlyUnlocked: T[] = [];

  for (const ach of achievements) {
    const key = String(ach.id);
    if (unlockedIds.has(key)) continue;
    if (evaluateAchievement(ach, snapshot, propsCache)) {
      unlockedIds.add(key);
      newlyUnlocked.push(ach);
    }
  }

  if (newlyUnlocked.length > 0) {
    try {
      const store = storage ?? (typeof localStorage !== 'undefined' ? localStorage : undefined);
      store?.setItem(UNLOCKED_ACH_STORAGE_KEY, JSON.stringify([...unlockedIds]));
    } catch {
      // ignore storage quota errors
    }
  }

  return { unlockedIds, newlyUnlocked };
}

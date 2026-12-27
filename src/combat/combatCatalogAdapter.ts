import type { KungfuDef } from '../core/kungfuSystem';
import type {
  BattleAuraData,
  BattleAuraInstance,
  BattleFieldData,
  BattleItemDef,
  BuffCatalog,
  BuffDef,
  BuffId,
  CombatObstacle,
  CombatUnit,
  EnemyDef,
  KungfuRawEntry,
  PassiveKungfuBonuses,
  RawBuffData,
  RosterMemberSpec,
  SkillDef,
  SkillShape,
  SummonSpec,
  SwornComboConfig,
  SwornComboMove,
  VfxRole,
  BattleSetup,
} from './types';

export type { PassiveKungfuBonuses } from './types';

export interface NpcCatalogLite {
  id: string;
  uid?: number;
  name: string;
  spriteId?: string;
  portraitId?: string;
  level?: number;
  stats?: {
    con?: number;
    str?: number;
    int?: number;
    dex?: number;
    luk?: number;
    hpMult?: number;
    mpMult?: number;
    atkMult?: number;
    defMult?: number;
  };
  boss?: boolean;
  bio?: string;
}

export interface CombatCatalogsCache {
  loaded: boolean;
  battlefields: Record<string, BattleFieldData>;
  auras: BattleAuraData[];
  aurasById: Map<string, BattleAuraData>;
  swornCombos: SwornComboConfig[];
  buffs: BuffCatalog;
  kungfu: KungfuRawEntry[];
  kungfuById: Map<string, KungfuRawEntry>;
  npcsByKey: Map<string, NpcCatalogLite>;
  itemsById: Map<string, BattleItemDef>;
}

const cache: CombatCatalogsCache = {
  loaded: false,
  battlefields: {},
  auras: [],
  aurasById: new Map(),
  swornCombos: [],
  buffs: { total: 0, byName: {}, uidToName: {} },
  kungfu: [],
  kungfuById: new Map(),
  npcsByKey: new Map(),
  itemsById: new Map(),
};

let loadPromise: Promise<CombatCatalogsCache> | null = null;

const PLACEHOLDER_ACTOR_NAMES = new Set(['kh\u00f4ng', 'none', '\u65e0', 'null', '']);

function isPlaceholderActor(key?: string | null): boolean {
  if (!key) return true;
  return PLACEHOLDER_ACTOR_NAMES.has(key.trim().toLowerCase());
}

function isHeroPlaceholder(key?: string | null): boolean {
  if (!key) return false;
  const norm = key.trim().toLowerCase();
  return norm === '\u00e2u d\u01b0\u01a1ng th\u1ea7n' || norm === 'hero';
}

function indexCache(): void {
  cache.aurasById = new Map(cache.auras.map((a) => [a.id, a]));
  cache.kungfuById = new Map();
  for (const k of cache.kungfu) {
    cache.kungfuById.set(k.id, k);
    if (k.rawName) cache.kungfuById.set(k.rawName, k);
    if (k.uid !== undefined) cache.kungfuById.set(String(k.uid), k);
  }
}

export function getCombatCatalogsCache(): CombatCatalogsCache {
  return cache;
}

export function setCombatCatalogsData(data: {
  battlefields?: Record<string, BattleFieldData>;
  auras?: BattleAuraData[];
  swornCombos?: SwornComboConfig[];
  buffs?: BuffCatalog;
  kungfu?: KungfuRawEntry[];
  npcs?: NpcCatalogLite[];
  items?: BattleItemDef[];
}): CombatCatalogsCache {
  if (data.battlefields) cache.battlefields = data.battlefields;
  if (data.auras) cache.auras = data.auras;
  if (data.swornCombos) cache.swornCombos = data.swornCombos;
  if (data.buffs) cache.buffs = data.buffs;
  if (data.kungfu) cache.kungfu = data.kungfu;
  if (data.npcs) {
    cache.npcsByKey.clear();
    for (const n of data.npcs) {
      if (!isPlaceholderActor(n.id)) cache.npcsByKey.set(n.id, n);
      if (n.name && !isPlaceholderActor(n.name)) cache.npcsByKey.set(n.name, n);
      if (n.uid !== undefined) cache.npcsByKey.set(String(n.uid), n);
    }
  }
  if (data.items) {
    cache.itemsById.clear();
    for (const it of data.items) {
      cache.itemsById.set(it.id, it);
      if (it.rawName) cache.itemsById.set(it.rawName, it);
    }
  }
  indexCache();
  cache.loaded = true;
  return cache;
}

export async function loadCombatCatalogs(basePath = './data'): Promise<CombatCatalogsCache> {
  if (cache.loaded) return cache;
  if (loadPromise) return loadPromise;

  loadPromise = (async () => {
    const safeJson = async <T>(url: string, fallback: T): Promise<T> => {
      try {
        const res = await fetch(url);
        if (!res.ok) return fallback;
        return (await res.json()) as T;
      } catch {
        return fallback;
      }
    };

    const [battlefields, auras, swornCombos, buffs, kungfu] = await Promise.all([
      safeJson<Record<string, BattleFieldData>>(`${basePath}/combat/battlefields.json`, {}),
      safeJson<BattleAuraData[]>(`${basePath}/combat/auras.json`, []),
      safeJson<SwornComboConfig[]>(`${basePath}/combat/sworn_combos.json`, []),
      safeJson<BuffCatalog>(`${basePath}/combat/buffs.json`, { total: 0, byName: {}, uidToName: {} }),
      safeJson<KungfuRawEntry[]>(`${basePath}/kungfu_full.json`, []),
    ]);

    setCombatCatalogsData({ battlefields, auras, swornCombos, buffs, kungfu });
    return cache;
  })();

  try {
    return await loadPromise;
  } finally {
    loadPromise = null;
  }
}

export async function loadAuxiliaryCombatCatalogs(basePath = './data'): Promise<void> {
  const safeJson = async <T>(url: string, fallback: T): Promise<T> => {
    try {
      const res = await fetch(url);
      if (!res.ok) return fallback;
      return (await res.json()) as T;
    } catch {
      return fallback;
    }
  };
  const [npcs, items] = await Promise.all([
    cache.npcsByKey.size === 0 ? safeJson<NpcCatalogLite[]>(`${basePath}/npcs_full.json`, []) : Promise.resolve([]),
    cache.itemsById.size === 0 ? safeJson<BattleItemDef[]>(`${basePath}/items_full.json`, []) : Promise.resolve([]),
  ]);
  if (npcs.length > 0 || items.length > 0) {
    setCombatCatalogsData({
      npcs: npcs.length > 0 ? npcs : undefined,
      items: items.length > 0 ? items : undefined,
    });
  }
}

function hashString(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function normalizeShape(rawShape?: string, aoeRadius = 0): SkillShape {
  const s = (rawShape || 'single').toLowerCase();
  if (s === 'line') return 'line';
  if (s === 'cross') return 'cross';
  if (s === 'cone' || s === 'fan') return 'fan';
  if (s === 'circle' || s === 'diamond') return 'diamond';
  return aoeRadius > 0 ? 'diamond' : 'single';
}

function inferVfxAndStatus(
  name: string,
  desc: string,
  outerType: string,
  category: string,
  rarity: number,
  damageType?: string,
): {
  vfx: VfxRole;
  debuff?: BuffDef;
  buff?: BuffDef;
} {
  const low = `${name} ${desc} ${outerType}`.toLowerCase();

  if (category === 'internal') {
    if (/độc|hàn|âm|huyền sát/i.test(low)) {
      return {
        vfx: 'dark',
        buff: { id: 'atk_up', name: 'Nội Kình Kích Phát', turns: 2, value: 0.18 + rarity * 0.04 },
      };
    }
    return {
      vfx: 'heal',
      buff: { id: 'def_up', name: 'Hộ Thể Chân Khí', turns: 2, value: 0.2 + rarity * 0.05 },
    };
  }

  let vfx: VfxRole = 'slash';
  let debuff: BuffDef | undefined;

  if (/thiêu|đốt|hỏa|viêm|dương|liệt|phần|nhật/i.test(low)) {
    vfx = 'fire';
    debuff = { id: 'burn', name: 'Thiêu Đốt', turns: 2, value: 12 + rarity * 5 };
  } else if (/băng|hàn|tuyết|sương|đóng băng/i.test(low)) {
    vfx = 'ice';
    debuff = { id: 'freeze', name: 'Hàn Băng', turns: 2, value: 0.35 };
  } else if (/độc|xà|hạt|cổ|triệt|chướng|ô/i.test(low)) {
    vfx = 'poison';
    debuff = { id: 'poison', name: 'Trúng Độc', turns: 2, value: 14 + rarity * 5 };
  } else if (/lôi|điện|chấn|sấm|choáng|điểm huyệt|phong huyệt/i.test(low)) {
    vfx = 'thunder';
    debuff = { id: 'stun', name: 'Choáng', turns: 1, value: 1 };
  } else if (/chảy máu|xuất huyết|huyết|đao|phủ|trảm/i.test(low)) {
    vfx = /đao|phủ/i.test(low) ? 'heavy_slash' : 'crimson';
    debuff = { id: 'bleed', name: 'Chảy Máu', turns: 2, value: 13 + rarity * 4 };
  } else if (/phật|kim cang|như lai|đại bi|la hán|thánh/i.test(low)) {
    vfx = 'gold';
    debuff = { id: 'armor_break', name: 'Phá Giáp', turns: 2, value: 0.3 + rarity * 0.05 };
  } else if (/nội thương|âm|cầm|tiêu|địch|quạt|chấn động/i.test(low) || damageType === 'internal') {
    vfx = /âm|cầm|tiêu|địch/i.test(low) ? 'dark' : 'qi_wave';
    debuff = { id: 'internal_injury', name: 'Nội Thương', turns: 2, value: 10 + rarity * 3 };
  } else if (/thương|trường|côn|bút|tiễn|âm khí|ám khí|châm/i.test(low)) {
    vfx = 'pierce';
    if (rarity >= 2) debuff = { id: 'armor_break', name: 'Phá Giáp', turns: 2, value: 0.28 };
  } else if (/chưởng|quyền|chỉ|cước|trảo/i.test(low)) {
    vfx = 'palm';
    if (/chỉ|huyệt/i.test(low)) debuff = { id: 'stun', name: 'Điểm Huyệt', turns: 1, value: 1 };
    else if (rarity >= 2) debuff = { id: 'internal_injury', name: 'Nội Thương', turns: 2, value: 9 };
  } else if (/kiếm/i.test(low)) {
    vfx = rarity >= 3 ? 'qi_wave' : 'slash';
    if (rarity >= 2) debuff = { id: 'bleed', name: 'Chảy Máu', turns: 2, value: 11 + rarity * 3 };
  }

  return { vfx, debuff };
}

/**
 * KungfuSkillAdapter: converts any of the 614 kungfu_full.json entries
 * (external, internal, ultimate, bond) into an actionable combat SkillDef.
 */
export const KungfuSkillAdapter = {
  convertKungfuToSkill(kf: KungfuRawEntry, level = 1): SkillDef {
    const lv = Math.max(1, level);
    const rarity = Math.max(0, Math.min(4, kf.rarity ?? 1));
    const category = kf.category || 'external';
    const shape = normalizeShape(kf.aoeShape, kf.aoeRadius ?? 0);
    const sp = kf.juezhaoSpecial;
    const damageType: 'physical' | 'internal' | 'mixed' =
      kf.damageType === 'internal' ? 'internal' : kf.damageType === 'mixed' ? 'mixed' : 'physical';

    const { vfx, debuff: fallbackDebuff, buff: fallbackBuff } = inferVfxAndStatus(
      kf.name || '',
      kf.desc || '',
      kf.outerType || '',
      category,
      rarity,
      kf.damageType,
    );

    const castBuffAgg = kf.castBuffUids && kf.castBuffUids.length > 0
      ? resolveBuffEffectsByUids(kf.castBuffUids)
      : undefined;

    const debuffIds = new Set<BuffId>([
      'poison', 'bleed', 'burn', 'freeze', 'internal_injury', 'stun', 'silence', 'blind', 'armor_break', 'spd_down',
    ]);
    const positiveIds = new Set<BuffId>(['damage_guard', 'damage_share', 'splash', 'atk_up', 'def_up', 'spd_up', 'crit_up', 'counter', 'reflect_immune', 'reflect', 'anti_crit']);
    const castDebuff = castBuffAgg?.appliesBuffs.find((b) => debuffIds.has(b.id));
    const castBuff = castBuffAgg?.appliesBuffs.find((b) => positiveIds.has(b.id));

    const debuff = castDebuff ?? fallbackDebuff;
    const buff = castBuff ?? fallbackBuff;

    const extraMeta = {
      couldDualStrike: Boolean(kf.couldDualStrike),
      couldTriggerMegaBlow: Boolean(kf.couldTriggerMegaBlow),
      spArtsRate: typeof kf.spArtsRate === 'number' ? kf.spArtsRate : 0,
      juezhaoSpecial: sp,
      castBuffUids: kf.castBuffUids ? [...kf.castBuffUids] : undefined,
    };

    const mpCost =
      typeof kf.mpCost === 'number' && Number.isFinite(kf.mpCost) && kf.mpCost >= 0
        ? Math.min(60, kf.mpCost)
        : category === 'ultimate'
          ? 38
          : category === 'bond'
            ? 25
            : rarity >= 2
              ? 12 + rarity * 4
              : 0;

    const rawCd = Number.isFinite(kf.cooldown) ? (kf.cooldown ?? 0) : 0;
    const cooldown =
      rawCd >= 100
        ? 4
        : rawCd > 0
          ? Math.min(5, Math.max(0, rawCd))
          : category === 'ultimate'
            ? 3
            : category === 'bond'
              ? 2
              : shape !== 'single'
                ? 1
                : 0;

    // 1. Internal kungfu
    if (category === 'internal') {
      const isShieldFocus = /hộ thể|kim chung|thiết bố|cương|giáp|phản chấn/i.test(`${kf.name} ${kf.desc ?? ''}`);
      return {
        id: kf.id,
        sourceKungfuId: kf.id,
        name: level > 1 ? `${kf.name} (T.${lv})` : kf.name,
        type: isShieldFocus ? 'buff' : 'heal',
        desc: kf.desc || `Vận chuyển ${kf.name}, điều hòa chân khí và hộ thể.`,
        mpCost: Math.max(10, Math.min(36, kf.mpCost || 12 + rarity * 4)),
        cooldown: Math.min(4, Math.max(2, kf.cooldown && kf.cooldown < 20 ? kf.cooldown : 2)),
        range: 0,
        aoe: 0,
        shape: 'single',
        power: 0,
        critBonus: 0,
        sfx: 'skill103.wav',
        vfx: isShieldFocus ? 'shield' : 'heal',
        anim: 'skill',
        healAmount: isShieldFocus ? undefined : 46 + lv * 14 + rarity * 12,
        shieldAmount: (isShieldFocus ? 42 : 20) + lv * 6 + rarity * 8 + (castBuffAgg?.shieldAmount ?? 0),
        applyBuff: buff,
        auraIds: kf.auraIds && kf.auraIds.length > 0 ? [...kf.auraIds] : undefined,
        damageType: 'internal',
        ...extraMeta,
      };
    }

    // 2. Special Juezhao Ultimates & Pet Buff (Summon / Pure Heal / Team Buff / Repel)
    if (sp?.kind === 'summon') {
      return {
        id: kf.id,
        sourceKungfuId: kf.id,
        name: level > 1 ? `${kf.name} (T.${lv})` : kf.name,
        type: 'summon',
        desc: kf.desc || `Triệu hồi ${sp.summonName || 'Viện Quân'} trợ chiến.`,
        mpCost,
        cooldown: Math.max(2, cooldown),
        range: 0,
        aoe: 0,
        shape: 'single',
        power: 0,
        critBonus: 0,
        sfx: 'skill103.wav',
        vfx: 'gold',
        anim: 'skill',
        summonCount: Math.max(1, sp.summonCount ?? 1),
        summonName: sp.summonName || kf.name,
        summonStats: {
          maxHp: Math.round((sp.summonHp ?? 300) * (1 + (lv - 1) * 0.08)),
          atk: Math.round((sp.summonAtk ?? 45) * (1 + (lv - 1) * 0.06)),
          def: Math.round((sp.summonDef ?? 20) * (1 + (lv - 1) * 0.05)),
          spd: sp.summonSpd ?? 22,
        },
        auraIds: kf.auraIds && kf.auraIds.length > 0 ? [...kf.auraIds] : undefined,
        damageType,
        ...extraMeta,
      };
    }

    if (sp?.kind === 'heal') {
      return {
        id: kf.id,
        sourceKungfuId: kf.id,
        name: level > 1 ? `${kf.name} (T.${lv})` : kf.name,
        type: 'heal',
        desc: kf.desc || `Vận tuyệt kỹ ${kf.name}, trị thương cho toàn đội.`,
        mpCost,
        cooldown: Math.max(2, cooldown),
        range: 0,
        aoe: Math.max(1, kf.aoeRadius ?? 3),
        shape: normalizeShape(kf.aoeShape, kf.aoeRadius ?? 3),
        power: 0,
        critBonus: 0,
        sfx: 'skill103.wav',
        vfx: 'heal',
        anim: 'skill',
        teamTarget: true,
        healAmount: 75 + lv * 18 + rarity * 20,
        healLostPct: sp.healLostPct ?? 0,
        healMaxPct: sp.healMaxPct ?? 0,
        healMpPct: sp.healMpPct ?? 0,
        applyBuff: castBuff,
        auraIds: kf.auraIds && kf.auraIds.length > 0 ? [...kf.auraIds] : undefined,
        damageType: 'internal',
        ...extraMeta,
      };
    }

    if (sp?.kind === 'buff' || sp?.kind === 'aura' || sp?.kind === 'repel') {
      if (sp.kind === 'repel') {
        return {
          id: kf.id,
          sourceKungfuId: kf.id,
          name: level > 1 ? `${kf.name} (T.${lv})` : kf.name,
          type: 'buff',
          desc: kf.desc || `Chấn lui kẻ địch và đẩy lùi thanh Tập Khí.`,
          mpCost,
          cooldown: Math.max(2, cooldown),
          range: Math.max(2, kf.range || 3),
          aoe: 2,
          shape: 'diamond',
          power: 0,
          critBonus: 0,
          sfx: 'skill102.wav',
          vfx: 'qi_wave',
          anim: 'skill',
          atbDelta: sp.atbDelta ?? -1000,
          applyDebuff: castDebuff ?? { id: 'spd_down', name: 'Bãi Truất Đẩy Lùi', turns: 2, value: 0.35 },
          auraIds: kf.auraIds && kf.auraIds.length > 0 ? [...kf.auraIds] : undefined,
          damageType,
          ...extraMeta,
        };
      }

      const dur = Math.max(2, sp.duration ?? 2);
      const isAtbBoost = Boolean(sp.atbSpeedPct && sp.atbSpeedPct > 0);
      const isShield = Boolean(sp.shieldHits && sp.shieldHits > 0);
      return {
        id: kf.id,
        sourceKungfuId: kf.id,
        name: level > 1 ? `${kf.name} (T.${lv})` : kf.name,
        type: 'buff',
        desc: kf.desc || `Gia trì toàn đội hiệu ứng ${kf.name}.`,
        mpCost,
        cooldown: Math.max(2, cooldown),
        range: 0,
        aoe: Math.max(1, kf.aoeRadius ?? 2),
        shape: normalizeShape(kf.aoeShape, kf.aoeRadius ?? 2),
        power: 0,
        critBonus: 0,
        sfx: 'skill103.wav',
        vfx: isShield ? 'shield' : 'gold',
        anim: 'skill',
        teamTarget: true,
        shieldAmount: (isShield ? 0 : sp.auraBuff ? 45 + lv * 8 : sp.petBuff ? 35 + lv * 6 : 0) + (castBuffAgg?.shieldAmount ?? 0),
        atbDelta: isAtbBoost ? 220 : (castBuffAgg?.atbDelta || undefined),
        applyBuff: castBuff ?? (
          isAtbBoost
            ? { id: 'spd_up', name: kf.name, turns: dur, value: sp.atbSpeedPct! }
            : isShield
              ? { id: 'damage_guard', name: kf.name, turns: dur, value: sp.shieldHits! }
              : { id: 'atk_up', name: kf.name, turns: dur, value: 0.25 }
        ),
        auraIds: kf.auraIds && kf.auraIds.length > 0 ? [...kf.auraIds] : undefined,
        damageType,
        ...extraMeta,
      };
    }

    // 3. Standard External / Ultimate / Bond Attacks (including 130331, 200010, 300017)
    const rawPower = Number.isFinite(kf.power) ? (kf.power ?? 0) : 0;
    const scaledPower =
      sp?.kind === 'damage' && sp.specialScale
        ? Number((1.65 + (lv - 1) * 0.08 + rarity * 0.08).toFixed(2))
        : rawPower > 20
          ? Number((0.88 + (rawPower / 1000) * 0.62 + (lv - 1) * 0.05 + rarity * 0.06).toFixed(2))
          : Number((1.05 + (lv - 1) * 0.07 + rarity * 0.14 + (category === 'ultimate' ? 0.35 : category === 'bond' ? 0.25 : 0)).toFixed(2));

    const effectiveShape = sp?.kind === 'damage' && sp.specialScale
      ? 'diamond'
      : kf.aoeShape === 'circle' && (kf.aoeRadius ?? 0) > 0
        ? 'diamond'
        : shape;
    const effectiveAoe = sp?.kind === 'damage' && sp.specialScale
      ? 2
      : effectiveShape === 'single'
        ? 0
        : Math.max(1, Math.min(2, kf.aoeRadius ?? 1));

    const range = sp?.kind === 'damage' && sp.specialScale
      ? 5
      : Math.max(
          1,
          Math.min(
            5,
            Number.isFinite(kf.range) && kf.range! > 0
              ? kf.range!
              : kf.outerType === 'Trường binh' || kf.outerType === 'Âm luật' || kf.outerType === 'Ám khí'
                ? 2
                : effectiveShape !== 'single'
                  ? 2
                  : 1,
          ),
        );

    return {
      id: kf.id,
      sourceKungfuId: kf.id,
      name: level > 1 ? `${kf.name} (T.${lv})` : kf.name,
      type: 'attack',
      desc: kf.desc || `Chiêu thức ${kf.name}.`,
      mpCost,
      cooldown,
      range,
      aoe: effectiveAoe,
      shape: effectiveShape,
      power: scaledPower,
      critBonus: Number((0.06 + rarity * 0.04 + (category === 'ultimate' ? 0.1 : 0)).toFixed(2)),
      sfx: category === 'ultimate' || rarity >= 2 ? 'skill102.wav' : 'skill101.wav',
      vfx,
      anim: category === 'ultimate' || effectiveShape !== 'single' ? 'skill' : 'attack',
      applyDebuff: sp?.kind === 'damage' && sp.specialScale
        ? (castDebuff ?? { id: 'armor_break', name: 'Phá Phòng', turns: 2, value: 0.35 })
        : debuff,
      applyBuff: castBuff,
      atbDelta: castBuffAgg?.atbDelta || undefined,
      auraIds: kf.auraIds && kf.auraIds.length > 0 ? [...kf.auraIds] : undefined,
      damageType,
      ...extraMeta,
    };
  },

  convertAllKungfu(list?: KungfuRawEntry[]): SkillDef[] {
    const src = list ?? cache.kungfu;
    return src.map((k) => this.convertKungfuToSkill(k, 1));
  },

  buildSkillsForLoadout(
    equippedExternalIds: string[],
    equippedInternalId?: string,
    levels: Record<string, number> = {},
  ): SkillDef[] {
    const out: SkillDef[] = [];
    const seen = new Set<string>();

    for (const id of equippedExternalIds.slice(0, 6)) {
      const kf = cache.kungfuById.get(id);
      if (!kf || seen.has(kf.id)) continue;
      seen.add(kf.id);
      const skill = this.convertKungfuToSkill(kf, Math.max(1, levels[kf.id] ?? 1));
      // Keep the catalog cost independent of equipment order.
      out.push(skill);
    }

    if (!out.some(s => s.type === 'attack' && !s.mpCost && !s.cooldown)) {
      out.push({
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
        critBonus: 0.08,
        sfx: 'skill101.wav',
        vfx: 'palm',
        anim: 'attack',
      });
    }

    if (equippedInternalId) {
      const intKf = cache.kungfuById.get(equippedInternalId);
      if (intKf) {
        out.push(this.convertKungfuToSkill(intKf, Math.max(1, levels[intKf.id] ?? 1)));
      }
    }

    if (!out.some((s) => s.type === 'heal' || s.type === 'buff')) {
      out.push({
        id: 'qi_recover',
        name: 'Điều Tức Hồi Khí',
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
        healAmount: 55,
        shieldAmount: 28,
      });
    }

    return out;
  },
};

export interface ParsedBuffEffect {
  raw?: RawBuffData;
  healHp: number;
  healHpPct: number;
  restoreMp: number;
  restoreMpPct: number;
  shieldAmount: number;
  cures: BuffId[];
  appliesBuffs: BuffDef[];
  atkPct: number;
  defPct: number;
  spdPct: number;
  critPct: number;
  dodgePct: number;
  dodgeBonus: number;
  blockBonus: number;
  counterBonus: number;
  dualStrikeChance: number;
  critMultBonus: number;
  antiCrit: number;
  reflectPct: number;
  atkFlat: number;
  defFlat: number;
  hpPct: number;
  mpCostPct: number;
  silence: boolean;
  stun: boolean;
  armorBreak: number;
  atbDelta: number;
}

function lookupRawBuff(key: string | number): RawBuffData | undefined {
  const s = String(key);
  if (cache.buffs.byUid?.[s]) return cache.buffs.byUid[s];
  if (cache.buffs.byName[s]) return cache.buffs.byName[s];
  const mappedName = cache.buffs.uidToName[s];
  if (mappedName && cache.buffs.byName[mappedName]) return cache.buffs.byName[mappedName];
  return undefined;
}

function normalizeBuffPct(val: number): number {
  if (!Number.isFinite(val)) return 0;
  if (Math.abs(val) >= 900) return Math.sign(val);
  return Math.abs(val) > 5 ? val / 100 : val;
}

function extractPercentFromDesc(desc: string, patterns: RegExp[]): number | null {
  for (const rx of patterns) {
    const m = desc.match(rx);
    if (m && m[1]) {
      const n = Number(m[1]);
      if (Number.isFinite(n)) return n;
    }
  }
  return null;
}

// BuffData.CouldDuplicate from the original Odin records.
const duplicateBuffs = new Set([36, 3897, 6625, 6626, 6627, 6628, 9135, 9681, 9745, 9746, 14042, 18520, 18524, 23801, 23802, 23803, 23804, 23805, 23806, 40201, 40202, 40203, 40204, 40205, 40206, 40207, 40208, 40209, 40210, 40211, 40301, 40351, 50081]);

export function resolveBuffEffectsByUid(uid: number | string): ParsedBuffEffect {
  return resolveBuffEffects(uid);
}

export function resolveBuffEffectsByUids(uids: Array<number | string>): ParsedBuffEffect {
  const agg: ParsedBuffEffect = {
    healHp: 0,
    healHpPct: 0,
    restoreMp: 0,
    restoreMpPct: 0,
    shieldAmount: 0,
    cures: [],
    appliesBuffs: [],
    atkPct: 0,
    defPct: 0,
    spdPct: 0,
    critPct: 0,
    dodgePct: 0,
    dodgeBonus: 0,
    blockBonus: 0,
    counterBonus: 0,
    dualStrikeChance: 0,
    critMultBonus: 0,
    antiCrit: 0,
    reflectPct: 0,
    atkFlat: 0,
    defFlat: 0,
    hpPct: 0,
    mpCostPct: 0,
    silence: false,
    stun: false,
    armorBreak: 0,
    atbDelta: 0,
  };
  for (const uid of uids) {
    const eff = resolveBuffEffects(uid);
    if (!agg.raw && eff.raw) agg.raw = eff.raw;
    agg.healHp += eff.healHp;
    agg.healHpPct += eff.healHpPct;
    agg.restoreMp += eff.restoreMp;
    agg.restoreMpPct += eff.restoreMpPct;
    agg.shieldAmount += eff.shieldAmount;
    for (const c of eff.cures) if (!agg.cures.includes(c)) agg.cures.push(c);
    for (const b of eff.appliesBuffs) agg.appliesBuffs.push(b);
    agg.atkPct += eff.atkPct;
    agg.defPct += eff.defPct;
    agg.spdPct += eff.spdPct;
    agg.critPct += eff.critPct;
    agg.dodgePct += eff.dodgePct;
    agg.dodgeBonus += eff.dodgeBonus;
    agg.blockBonus += eff.blockBonus;
    agg.counterBonus += eff.counterBonus;
    agg.dualStrikeChance += eff.dualStrikeChance;
    agg.critMultBonus += eff.critMultBonus;
    agg.antiCrit += eff.antiCrit;
    agg.reflectPct += eff.reflectPct;
    agg.atkFlat += eff.atkFlat;
    agg.defFlat += eff.defFlat;
    agg.hpPct += eff.hpPct;
    agg.mpCostPct += eff.mpCostPct;
    agg.silence = agg.silence || eff.silence;
    agg.stun = agg.stun || eff.stun;
    agg.armorBreak += eff.armorBreak;
    agg.atbDelta += eff.atbDelta;
  }
  return agg;
}

export function resolveBuffEffects(buffKey: string | number): ParsedBuffEffect {
  const raw = lookupRawBuff(buffKey);
  const out: ParsedBuffEffect = {
    raw,
    healHp: 0,
    healHpPct: 0,
    restoreMp: 0,
    restoreMpPct: 0,
    shieldAmount: 0,
    cures: [],
    appliesBuffs: [],
    atkPct: 0,
    defPct: 0,
    spdPct: 0,
    critPct: 0,
    dodgePct: 0,
    dodgeBonus: 0,
    blockBonus: 0,
    counterBonus: 0,
    dualStrikeChance: 0,
    critMultBonus: 0,
    antiCrit: 0,
    reflectPct: 0,
    atkFlat: 0,
    defFlat: 0,
    hpPct: 0,
    mpCostPct: 0,
    silence: false,
    stun: false,
    armorBreak: 0,
    atbDelta: 0,
  };
  if (!raw) return out;

  const desc = raw.desc || '';
  const nameAndDesc = `${raw.name || ''} ${desc}`;
  const sign = raw.positive === false ? -1 : 1;
  const turns = Math.max(1, raw.lifeTime || 2);

  for (const entry of raw.inst ?? []) {
    const val = entry.v?.[0] ?? 0;
    const k = entry.k;
    const kl = k.toLowerCase();
    if (k === 'D_Hp' || kl === 'hp' || kl === 'sinh lực' || kl === 'sinh luc') out.healHp += val;
    else if (k === 'D_Hp%' || kl === 'sinh lực%') out.healHpPct += Math.abs(val) > 5 ? val / 100 : val;
    else if (k === 'D_Ep' || kl === 'ep' || kl === 'mp' || kl === 'nội lực' || kl === 'noi luc') out.restoreMp += val;
    else if (k === 'D_Ep%' || k === 'D_Ep%%' || kl === 'ep%' || kl === 'mp%' || kl === 'nội lực%') out.restoreMpPct += Math.abs(val) > 5 ? val / 100 : val;
    else if (k === 'B_ATB' || kl === 'b_atb' || kl === 'b_tập khí' || kl === 'tập khí' || kl === 'atb') out.atbDelta += val;
    else if (k === 'B_NegPoison') {
      if (val < 0) out.cures.push('poison');
      else out.appliesBuffs.push({ id: 'poison', name: 'Trúng Độc', turns: 2, value: Math.max(12, Math.abs(val)) });
    } else if (k === 'B_NegBleed') {
      if (val < 0) out.cures.push('bleed');
      else out.appliesBuffs.push({ id: 'bleed', name: 'Chảy Máu', turns: 2, value: Math.max(12, Math.abs(val)) });
    } else if (k === 'B_NegInjure') {
      if (val < 0) out.cures.push('internal_injury');
      else out.appliesBuffs.push({ id: 'internal_injury', name: 'Nội Thương', turns: 2, value: Math.max(8, Math.abs(val)) });
    } else if (k === 'B_NegBlind') {
      if (val < 0) out.cures.push('blind');
      else out.appliesBuffs.push({ id: 'blind', name: 'Mù Lòa', turns: 2, value: 0.25 });
    } else if (k === 'B_NegSeal') {
      if (val < 0) out.cures.push('stun');
      else out.appliesBuffs.push({ id: 'stun', name: 'Phong Huyệt', turns: 1, value: 1 });
    } else if (kl === 'atk_flat') {
      out.atkFlat += val;
    } else if (kl === 'def_flat') {
      out.defFlat += val;
    } else if (kl === 'hp%') {
      out.hpPct += normalizeBuffPct(val);
    } else if (kl === 'shield' || kl === 'shieldamount') {
      out.shieldAmount += Math.max(0, val);
    }
  }

  for (const entry of raw.cont ?? []) {
    const val = entry.v?.[0] ?? 0;
    const k = entry.k;
    const kl = k.toLowerCase();
    const resolveSignedContPct = (v: number, fallbackPct: number): number => {
      if (v === 0) return sign * Math.abs(fallbackPct);
      if (Math.abs(v) > 5 && Math.abs(v) < 900) return sign * Math.abs(normalizeBuffPct(v));
      return normalizeBuffPct(v);
    };
    if (kl.startsWith('atk%') || kl.startsWith('talent_outer_dmg') || kl === 'extra_dmg_coef' || kl === 'skill_dmg%' || kl === 'stat_diff_dmg%' || kl.startsWith('công kích%') || kl.startsWith('cong kich%') || kl.startsWith('thiên phú ngoại công') || kl === 'hệ số sát thương thêm' || k === 'atkPct') {
      const fb = (extractPercentFromDesc(desc, [/(?:công kích|tổn thương)[^\d]*(\d+)%/i]) ?? 10) / 100;
      if (kl === 'skill_dmg%' || kl === 'stat_diff_dmg%') {
        if (val !== 0) out.atkPct += resolveSignedContPct(val, fb);
      } else {
        out.atkPct += resolveSignedContPct(val, fb);
      }
    } else if (kl.startsWith('def%') || kl.startsWith('talent_dmg_reduce') || kl === 'dmg_reduce%' || kl.startsWith('phòng ngự%') || kl.startsWith('phong ngu%') || kl === 'thiên phú giảm sát thương' || k === 'defPct') {
      const fb = (extractPercentFromDesc(desc, [/(?:phòng ngự|tổn thương giảm|giảm bớt)[^\d]*(\d+)%/i]) ?? 12) / 100;
      out.defPct += resolveSignedContPct(val, fb);
    } else if (kl.startsWith('atb_speed') || kl.startsWith('tốc độ tập khí') || kl.startsWith('tập khí') || k === 'spdPct' || k === 'atbPct') {
      const fb = (extractPercentFromDesc(desc, [/tập khí[^\d]*(\d+)%/i]) ?? 10) / 100;
      out.spdPct += resolveSignedContPct(val, fb);
    } else if (kl === 'crit' || kl === 'bạo kích' || kl === 'bạo kích%' || k === 'critPct') {
      const fb = (extractPercentFromDesc(desc, [/bạo kích(?!\s*tổn thương)[^\d]*(?:tăng|gia tăng|tăng lên|giảm bớt|\+)?\s*(\d+)%/i]) ?? 8) / 100;
      out.critPct += resolveSignedContPct(val, fb);
    } else if (kl === 'crit_dmg%') {
      const fb = (extractPercentFromDesc(desc, [/bạo kích tổn thương[^\d]*(?:tăng|gia tăng|tăng lên|\+)?\s*(\d+)%/i]) ?? 25) / 100;
      out.critMultBonus += val !== 0 ? normalizeBuffPct(val) : fb;
    } else if (kl === 'anti_crit') {
      out.antiCrit += val !== 0 ? val : (raw.positive === false ? -1 : 1);
    } else if (kl === 'key_514d_75ab_4f24_5bb3_53cd_5f39' && val > 0) {
      // 免疫伤害反弹 (BuffData 571)
      out.appliesBuffs.push({ id: 'reflect_immune', name: raw.name, turns: Math.max(1, raw.lifeTime || 1), value: 1 });
    } else if (kl === 'key_4f24_5bb3_6e85_5c04' || kl === 'key_4f24_5bb3_5206_644a' ||
               kl === 'key_83e9_63d0_91d1_8eab_514d_4f24_6b21_6570') {
      // BuffData: 伤害溅射, 伤害分摊, 菩提金身免伤次数. Do not also count the 免伤 marker.
      const id = kl.endsWith('5c04') ? 'splash' : kl.endsWith('644a') ? 'damage_share' : 'damage_guard';
      if (val > 0) out.appliesBuffs.push({ id, name: raw.name, turns: Math.max(1, raw.lifeTime || 1), value: val });
    } else if (kl === 'reflect') {
      out.reflectPct += Math.abs(val !== 0 ? normalizeBuffPct(val) : 0.1);
    } else if (kl === 'dual_strike') {
      const fb = (extractPercentFromDesc(desc, [/liên kích[^\d]*(?:tăng|gia tăng|tăng lên|\+)?\s*(\d+)%/i]) ?? 25) / 100;
      out.dualStrikeChance += val !== 0 ? Math.abs(normalizeBuffPct(val)) : fb;
    } else if (kl === 'parry') {
      out.blockBonus += resolveSignedContPct(val, 0.12);
    } else if (kl === 'counter') {
      if (val !== 0) out.counterBonus += normalizeBuffPct(val);
    } else if (kl === 'eva' || kl === 'dodge%' || kl === 'dodge' || kl === 'khinh công%' || kl === 'khinh công' || k === 'dodgePct') {
      const delta = resolveSignedContPct(val, 0.1);
      out.dodgePct += delta;
      out.dodgeBonus += delta;
    } else if (kl === 'silence') {
      out.silence = true;
      out.appliesBuffs.push({ id: 'silence', name: raw.name || 'Phong Chiêu', turns, value: 1 });
    } else if (kl === 'stun' || kl === 'paralyze') {
      out.stun = true;
      out.appliesBuffs.push({ id: 'stun', name: raw.name || 'Choáng', turns: Math.max(1, Math.min(2, turns)), value: 1 });
    } else if (kl === 'armor_break') {
      const ab = Math.max(0.25, Math.abs(val !== 0 ? normalizeBuffPct(val) : 0.35));
      out.armorBreak += ab;
      out.appliesBuffs.push({ id: 'armor_break', name: raw.name || 'Phá Giáp', turns, value: ab });
    } else if (kl === 'atk_flat') {
      out.atkFlat += val;
    } else if (kl === 'def_flat') {
      out.defFlat += val;
    } else if (kl === 'hp%') {
      out.hpPct += normalizeBuffPct(val);
    } else if (kl === 'mp_cost%') {
      out.mpCostPct += normalizeBuffPct(val);
    } else if (k === 'B_ATB' || kl === 'b_atb') {
      out.atbDelta += val;
    } else if (kl === 'trúng đích' || kl === 'hit' || k === 'hitPct') {
      if (raw.positive === false) {
        out.appliesBuffs.push({ id: 'blind', name: raw.name || 'Giảm Trúng Đích', turns, value: 0.25 });
      }
    } else if (kl === 'shield' || kl === 'shieldamount') {
      out.shieldAmount += Math.max(0, val);
    }
  }

  // Fallback description parsing when Unity Odin cont array stored [0] or omitted cont
  if (desc && out.atkPct === 0 && out.defPct === 0 && out.spdPct === 0 && out.critPct === 0) {
    const dmgTakenReduce = extractPercentFromDesc(desc, [/nhận[^\d]*tổn thương[^\d]*giảm[^\d]*(\d+)%/i]);
    const atkM = dmgTakenReduce ? null : extractPercentFromDesc(desc, [/công kích[^\d]*(?:tăng|gia tăng|tăng lên|giảm bớt)[^\d]*(\d+)%/i]);
    const defM = dmgTakenReduce ?? extractPercentFromDesc(desc, [/phòng ngự[^\d]*(?:tăng|gia tăng|tăng lên|giảm bớt)[^\d]*(\d+)%/i]);
    const spdM = extractPercentFromDesc(desc, [/tập khí[^\d]*(?:tăng|gia tăng|tăng lên|giảm bớt|giảm xuống)[^\d]*(\d+)%/i]);
    const critM = extractPercentFromDesc(desc, [/bạo kích(?!\s*tổn thương)[^\d]*(?:tăng|gia tăng|tăng lên|giảm bớt|\+)\s*(\d+)%/i]);
    if (atkM) out.atkPct += (raw.positive === false || /giảm/i.test(desc) ? -1 : 1) * (atkM / 100);
    if (defM) out.defPct += (raw.positive === false ? -1 : 1) * (defM / 100);
    if (spdM) out.spdPct += (raw.positive === false || /giảm/i.test(desc) ? -1 : 1) * (spdM / 100);
    if (critM) out.critPct += (raw.positive === false || /giảm/i.test(desc) ? -1 : 1) * (critM / 100);
  }
  if (desc) {
    if (out.critMultBonus === 0) {
      const critDmgM = extractPercentFromDesc(desc, [/bạo kích tổn thương[^\d]*(?:tăng|gia tăng|tăng lên|\+)\s*(\d+)%/i]);
      if (critDmgM) out.critMultBonus += critDmgM / 100;
    }
    if (out.mpCostPct === 0) {
      const mpRed = extractPercentFromDesc(desc, [/nội lực tiêu hao[^\d]*giảm[^\d]*(\d+)%/i]);
      const mpInc = mpRed ? null : extractPercentFromDesc(desc, [/nội lực tiêu hao[^\d]*(?:tăng|gia tăng)[^\d]*(\d+)%/i]);
      if (mpRed) out.mpCostPct -= mpRed / 100;
      else if (mpInc) out.mpCostPct += mpInc / 100;
    }
    if (out.antiCrit === 0 && /miễn dịch bạo kích/i.test(desc)) {
      out.antiCrit += 1;
    }
    if (out.reflectPct === 0) {
      const refM = extractPercentFromDesc(desc, [/(\d+)%[^\n.]*tổn thương[^\n.]*bắn ngược/i]);
      if (refM) out.reflectPct += refM / 100;
    }
    if (out.hpPct === 0) {
      const hpRed = extractPercentFromDesc(desc, [/giảm bớt\s*(\d+)%\s*sinh mệnh/i]);
      if (hpRed) out.hpPct -= hpRed / 100;
    }
  }

  // Populate shieldAmount when shield keys/tags appear
  const hasShieldTag = (raw.clearTags ?? []).some((t) => /shield|hộ|giáp|khiên/i.test(t));
  if (!out.appliesBuffs.some(b => b.id === 'damage_guard') && out.shieldAmount === 0 && (hasShieldTag || /hộ thuẫn|khiên|kim thân|hộ giáp/i.test(nameAndDesc))) {
    out.shieldAmount = 35 + Math.max(0, raw.rarity ?? 0) * 15;
  }

  if (out.atkPct > 0) {
    out.appliesBuffs.push({ id: 'atk_up', name: raw.name || 'Tăng Công', turns: Math.max(2, raw.lifeTime || 2), value: out.atkPct });
  }
  if (out.defPct > 0) {
    out.appliesBuffs.push({ id: 'def_up', name: raw.name || 'Tăng Thủ', turns: Math.max(2, raw.lifeTime || 2), value: out.defPct });
  }
  if (out.spdPct > 0) {
    out.appliesBuffs.push({ id: 'spd_up', name: raw.name || 'Tăng Tốc', turns: Math.max(2, raw.lifeTime || 2), value: out.spdPct });
  } else if (out.spdPct < 0) {
    out.appliesBuffs.push({ id: 'spd_down', name: raw.name || 'Giảm Tốc', turns: Math.max(2, raw.lifeTime || 2), value: Math.abs(out.spdPct) });
  }
  if (out.counterBonus !== 0) {
    out.appliesBuffs.push({ id: 'counter', name: raw.name, turns: Math.max(1, raw.lifeTime || 1), value: out.counterBonus });
  }
  if (out.reflectPct > 0) {
    out.appliesBuffs.push({ id: 'reflect', name: raw.name || 'Phản Chấn', turns: Math.max(1, raw.lifeTime || 2), value: out.reflectPct });
  }
  if (out.antiCrit !== 0) {
    out.appliesBuffs.push({ id: 'anti_crit', name: raw.name || 'Kháng Bạo', turns: Math.max(1, raw.lifeTime || 2), value: out.antiCrit });
  }

  if (duplicateBuffs.has(raw.uid)) {
    for (const effect of out.appliesBuffs) {
      if (['atk_up','def_up','spd_up','spd_down','crit_up'].includes(effect.id)) {
        effect.stackable = true;
        if (raw.lifeTime > 0) effect.turns = raw.lifeTime;
      }
    }
  }
  return out;
}

export function resolvePassiveKungfuBonuses(
  catalog: readonly (KungfuDef | KungfuRawEntry)[],
  learntIds: Iterable<string>,
  equippedInternalId?: string | null,
  unlocked?: ReadonlySet<string>,
): PassiveKungfuBonuses {
  const byId = new Map<string, KungfuDef | KungfuRawEntry>();
  for (const kf of catalog) {
    byId.set(kf.id, kf);
    if (kf.uid !== undefined) byId.set(String(kf.uid), kf);
  }

  const lookup = (id: string): KungfuDef | KungfuRawEntry | undefined =>
    byId.get(id) ?? (catalog.length === 0 ? cache.kungfuById.get(id) : undefined);

  const uids: number[] = [];
  const seenLearnt = new Set<string>();
  for (const id of learntIds) {
    if (!id || seenLearnt.has(id)) continue;
    seenLearnt.add(id);
    const kf = lookup(id);
    if (kf?.learntBuffUids?.length) {
      for (const u of kf.learntBuffUids) {
        if (typeof u === 'number' && Number.isFinite(u)) uids.push(u);
      }
    }
  }

  if (equippedInternalId) {
    const eq = lookup(equippedInternalId);
    if (eq?.activeInternalBuffUids?.length) {
      for (const u of eq.activeInternalBuffUids) {
        if (typeof u === 'number' && Number.isFinite(u)) uids.push(u);
      }
    }
  }

  if (unlocked?.has('gang11')) uids.push(4273);
  if (unlocked?.has('rou14')) uids.push(4307);
  const eff = resolveBuffEffectsByUids(uids);
  return {
    splashPct: eff.appliesBuffs.find(b => b.id === 'splash')?.value,
    damageSharePct: eff.appliesBuffs.find(b => b.id === 'damage_share')?.value,
    atkFlat: eff.atkFlat,
    defFlat: eff.defFlat,
    critBonus: eff.critPct,
    critMultBonus: eff.critMultBonus,
    dualStrikeChance: eff.dualStrikeChance,
    antiCrit: eff.antiCrit,
    counterBonus: eff.counterBonus,
    reflectImmune: eff.appliesBuffs.some(b => b.id === 'reflect_immune'),
    reflectPct: eff.reflectPct,
    mpCostPct: eff.mpCostPct,
  };
}

export function resolveAurasForIds(auraIds: string[]): BattleAuraInstance[] {
  const out: BattleAuraInstance[] = [];
  const seen = new Set<string>();
  for (const id of auraIds) {
    if (!id || seen.has(id)) continue;
    const raw = cache.aurasById.get(id);
    if (!raw) continue;
    seen.add(id);

    let atkPct = 0;
    let defPct = 0;
    let spdPct = 0;
    let critPct = 0;
    let dodgePct = 0;
    let atbPerTurn = 0;
    const descs: string[] = [];

    for (const bId of raw.buffIds ?? []) {
      const eff = resolveBuffEffects(bId);
      atkPct += eff.atkPct;
      defPct += eff.defPct;
      spdPct += eff.spdPct;
      critPct += eff.critPct;
      dodgePct += eff.dodgePct;
      atbPerTurn += eff.atbDelta;
      if (eff.raw?.desc) descs.push(eff.raw.desc);
    }

    // Sensible defaults if auras.json buff had empty numeric fields
    if (atkPct === 0 && defPct === 0 && spdPct === 0 && critPct === 0 && dodgePct === 0 && atbPerTurn === 0) {
      if (raw.target === 1 || raw.faction === 1) atkPct = -0.1;
      else atkPct = 0.08;
    }

    out.push({
      auraId: raw.id,
      name: raw.name || raw.id,
      range: Math.max(1, raw.range ?? 3),
      affectSelf: Boolean(raw.affectSelf),
      target: raw.target ?? 2,
      faction: raw.faction ?? 2,
      buffIds: [...(raw.buffIds ?? [])],
      atkPct,
      defPct,
      spdPct,
      critPct,
      dodgePct,
      atbPerTurn,
      desc: descs.join(' '),
    });
  }
  return out;
}

export function resolveAurasForKungfuLoadout(kungfuIds: string[]): BattleAuraInstance[] {
  const auraIds: string[] = [];
  for (const kfId of kungfuIds) {
    const kf = cache.kungfuById.get(kfId);
    if (kf?.auraIds) auraIds.push(...kf.auraIds);
  }
  return resolveAurasForIds(auraIds);
}

export interface ParsedItemCombatAction {
  kind: 'consumable' | 'hidden_weapon';
  healHp: number;
  restoreMp: number;
  shieldAmount: number;
  atbDelta: number;
  cures: BuffId[];
  grantBuffs: BuffDef[];
  debuff?: BuffDef;
  range: number;
  shape: SkillShape;
  aoe: number;
  basePower: number;
  vfx: VfxRole;
}

export function parseItemCombatAction(item: BattleItemDef): ParsedItemCombatAction {
  const isHidWep = Boolean(item.isHiddenWeapon || item.hidWepKungfu);
  const tier = Math.max(0, item.rarityTier ?? (item.rarity === 'legendary' ? 4 : item.rarity === 'epic' ? 3 : item.rarity === 'rare' ? 2 : 0));
  const txt = `${item.name} ${item.rawName ?? ''} ${item.desc ?? ''}`.toLowerCase();

  let healHp = 0;
  let restoreMp = 0;
  let shieldAmount = 0;
  let atbDelta = 0;
  const cures: BuffId[] = [];
  const grantBuffs: BuffDef[] = [];
  let debuff: BuffDef | undefined;

  for (const effKey of item.consumeEffect ?? []) {
    const parsed = resolveBuffEffects(effKey);
    healHp += parsed.healHp;
    restoreMp += parsed.restoreMp;
    shieldAmount += parsed.shieldAmount;
    atbDelta += parsed.atbDelta;
    for (const c of parsed.cures) if (!cures.includes(c)) cures.push(c);
    for (const b of parsed.appliesBuffs) {
      if (isHidWep || ['poison', 'bleed', 'stun', 'silence', 'burn', 'freeze', 'internal_injury', 'blind', 'armor_break'].includes(b.id)) {
        debuff = b;
      } else {
        grantBuffs.push(b);
      }
    }
  }

  if (isHidWep) {
    const isBomb = /lôi|hỏa|đạn|phích lịch|mãn thiên|hoa vũ|phấn|vôi/i.test(txt);
    const isAoE = isBomb || /tiêu|châm|hương/i.test(txt) && tier >= 2;
    const shape: SkillShape = isBomb ? 'diamond' : isAoE ? 'cross' : 'single';
    if (!debuff) {
      if (/độc|hương|thực cân|lân|vôi/i.test(txt)) {
        debuff = { id: 'poison', name: 'Trúng Độc', turns: 2, value: 16 + tier * 7 };
      } else if (/lôi|hỏa|đạn/i.test(txt)) {
        debuff = { id: 'burn', name: 'Thiêu Đốt', turns: 2, value: 16 + tier * 6 };
      } else if (/châm|tiễn|đinh|huyệt/i.test(txt)) {
        debuff = { id: 'stun', name: 'Choáng', turns: 1, value: 1 };
      } else {
        debuff = { id: 'bleed', name: 'Chảy Máu', turns: 2, value: 14 + tier * 6 };
      }
    }
    return {
      kind: 'hidden_weapon',
      healHp: 0,
      restoreMp: 0,
      shieldAmount: 0,
      atbDelta,
      cures: [],
      grantBuffs: [],
      debuff,
      range: tier >= 2 ? 5 : 4,
      shape,
      aoe: shape === 'single' ? 0 : 1,
      basePower: 26 + tier * 18,
      vfx: debuff.id === 'poison' ? 'poison' : debuff.id === 'burn' ? 'fire' : debuff.id === 'stun' ? 'thunder' : 'pierce',
    };
  }

  // Consumable fallback heuristics if consumeEffect wasn't found in buffs.json
  if (healHp === 0 && restoreMp === 0 && cures.length === 0 && grantBuffs.length === 0 && atbDelta === 0) {
    if (item.bonus?.maxHp) healHp += item.bonus.maxHp * 4;
    if (item.bonus?.maxMp) restoreMp += item.bonus.maxMp * 3;
    if (/giải độc|khư|bệnh|thanh tâm|linh đan/i.test(txt)) {
      cures.push('poison', 'bleed', 'internal_injury', 'burn', 'freeze');
      healHp = Math.max(healHp, 50 + tier * 35);
    } else if (/nội lực|hành khí|bồi nguyên|tụ khí|hoàn đan|tửu|rượu/i.test(txt)) {
      restoreMp = Math.max(restoreMp, 45 + tier * 30);
      if (/hoàn đan|linh chi|nhân sâm/i.test(txt)) healHp = Math.max(healHp, 70 + tier * 45);
    } else {
      healHp = Math.max(healHp, 85 + tier * 55);
    }
    if (/công|tửu|chiến|cuồng/i.test(txt)) {
      grantBuffs.push({ id: 'atk_up', name: 'Dược Lực Bùng Phát', turns: 2, value: 0.2 + tier * 0.05 });
    }
    if (/giáp|hộ/i.test(txt)) {
      shieldAmount = Math.max(shieldAmount, 30 + tier * 15);
    }
  }

  return {
    kind: 'consumable',
    healHp,
    restoreMp,
    shieldAmount,
    atbDelta,
    cures,
    grantBuffs,
    range: 1,
    shape: 'single',
    aoe: 0,
    basePower: 0,
    vfx: 'heal',
  };
}

/**
 * Deterministically generate 2-4 destructible tactical obstacles on non-occupied interior cells.
 */
export function deriveObstaclesForBattle(
  battleId: string,
  mapId: string,
  occupiedCells: Array<[number, number]>,
  mapPropHintCount = 0,
): CombatObstacle[] {
  const occupied = new Set(occupiedCells.map(([x, y]) => `${x},${y}`));
  const seed = hashString(`${battleId}::${mapId}`);
  const count = 2 + ((seed + mapPropHintCount) % 3); // 2..4 obstacles

  const templates: Array<{
    name: string;
    kind: CombatObstacle['kind'];
    hp: number;
    dropItemId?: string;
    dropSilver?: number;
  }> = [
    { name: 'Rương Gỗ Cũ', kind: 'crate', hp: 45, dropSilver: 30 },
    { name: 'Thùng Rượu', kind: 'barrel', hp: 40, dropItemId: 'pill_heal_s' },
    { name: 'Tảng Đá Lớn', kind: 'boulder', hp: 80 },
    { name: 'Cọc Gỗ Phòng Ngự', kind: 'barricade', hp: 55, dropSilver: 15 },
    { name: 'Trụ Đá Cổ', kind: 'pillar', hp: 90 },
  ];

  // Candidate interior tactical lanes (cols 2..4, rows 0..4)
  const candidates: Array<[number, number]> = [];
  for (let x = 2; x <= 4; x++) {
    for (let y = 0; y < 5; y++) {
      if (!occupied.has(`${x},${y}`)) {
        candidates.push([x, y]);
      }
    }
  }

  const obstacles: CombatObstacle[] = [];
  let cursor = seed;
  while (obstacles.length < count && candidates.length > 0) {
    cursor = (cursor * 1664525 + 1013904223) >>> 0;
    const idx = cursor % candidates.length;
    const [gx, gy] = candidates.splice(idx, 1)[0];
    // Avoid blocking entire middle column vertically if center row (y=2) already has one
    if (obstacles.some((o) => o.gx === gx && Math.abs(o.gy - gy) <= 1)) continue;
    const tpl = templates[(cursor >>> 4) % templates.length];
    obstacles.push({
      id: `obs_${battleId}_${obstacles.length}`,
      name: tpl.name,
      kind: tpl.kind,
      gx,
      gy,
      hp: tpl.hp,
      maxHp: tpl.hp,
      blocksMove: true,
      blocksLine: tpl.kind === 'boulder' || tpl.kind === 'pillar',
      dropItemId: tpl.dropItemId,
      dropSilver: tpl.dropSilver,
      destroyed: false,
    });
  }
  return obstacles;
}

function projectToGridSlots(
  coords: Array<[number, number]>,
  fallbackSlots: Array<[number, number]>,
  used: Set<string>,
  targetSide: 'left' | 'right' | 'center',
): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  if (coords.length > 0) {
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    for (const [x, y] of coords) {
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
    const spanX = Math.max(1, maxX - minX);
    const spanY = Math.max(1, maxY - minY);
    for (const [x, y] of coords) {
      const nx = (x - minX) / spanX;
      const ny = (y - minY) / spanY;
      const gx =
        targetSide === 'left'
          ? Math.round(nx * 1)
          : targetSide === 'right'
            ? 5 + Math.round(nx * 1)
            : 2 + Math.round(nx * 1);
      const gy = Math.max(0, Math.min(4, Math.round(ny * 4)));
      const key = `${gx},${gy}`;
      if (!used.has(key)) {
        used.add(key);
        out.push([gx, gy]);
      }
    }
  }
  for (const [fx, fy] of fallbackSlots) {
    const key = `${fx},${fy}`;
    if (!used.has(key) && out.length < Math.max(fallbackSlots.length, coords.length)) {
      used.add(key);
      out.push([fx, fy]);
    }
  }
  return out;
}

function buildEnemyFromName(
  enemyKey: string,
  index: number,
  gx: number,
  gy: number,
  playerLevel = 1,
): EnemyDef {
  const role = enemyKey.replace(/^M\d+(?:-\d+)+\s*/i, '');
  const npc = cache.npcsByKey.get(enemyKey) ?? cache.npcsByKey.get(role)
    ?? (/võ sư/i.test(role) ? cache.npcsByKey.get('Hộ viện võ sư') : undefined);
  const lvMatch = enemyKey.match(/(?:cấp|cap|lv\.?)\s*(\d+)|(\d+)\s*(?:cấp|cap)/i);
  const lv = npc?.level ?? (lvMatch ? Number(lvMatch[1] ?? lvMatch[2]) : Math.max(1, playerLevel));
  const isBoss = Boolean(npc?.boss) || /boss|trưởng|chủ|vương|tông sư|cốc chủ|chưởng môn/i.test(enemyKey);
  const isBeast = /xà|rắn|sói|lang|hổ|báo|hùng|gấu|lợn|dã|trùng|cổ/i.test(enemyKey);

  const hpMult = (npc?.stats?.hpMult ?? 100) / 100;
  const atkMult = (npc?.stats?.atkMult ?? 100) / 100;
  const defMult = (npc?.stats?.defMult ?? 100) / 100;
  const str = npc?.stats?.str ?? 5;
  const dex = npc?.stats?.dex ?? 5;
  const con = npc?.stats?.con ?? 5;

  const maxHp = Math.round((105 + lv * 22 + con * 12) * hpMult * (isBoss ? 1.55 : 1));
  const atk = Math.round((20 + lv * 3.2 + str * 2.1) * atkMult * (isBoss ? 1.25 : 1));
  const def = Math.round((6 + lv * 1.4 + con * 1.1) * defMult * (isBoss ? 1.2 : 1));
  const spd = Math.max(9, Math.min(28, 10 + Math.floor(lv * 0.4) + Math.floor(dex * 0.6)));
  const spriteId = npc?.spriteId || (isBeast ? '317' : '103');

  const rawDisplay = npc?.name && !/^[\u4e00-\u9fff]+$/.test(npc.name)
    ? npc.name
    : enemyKey.replace(/^R\d+-\d+/, '').replace(/^(?:Tan)?Role\d+-\d+-/, '');
  const pagodaMobMatch = rawDisplay.match(/^pagoda_mob_(\d+)$/i);
  const pagodaBossMatch = rawDisplay.match(/^pagoda_boss_(\d+)$/i);
  const displayName = pagodaMobMatch
    ? `Hộ Tháp Võ Giả #${pagodaMobMatch[1]}`
    : pagodaBossMatch
      ? `Thủ Lĩnh Thông Thiên Tháp #${pagodaBossMatch[1]}`
      : rawDisplay;

  return {
    id: `e_${index}_${enemyKey}`,
    rawName: enemyKey,
    name: displayName.replace(/vũ Mị Nữ tử/i, "Nữ tử kiều diễm").replace(/lạc phách mới võ sư/i, "Võ sư sa cơ").replace(/^(?:Tan)?(?:Role|Fame|Guide|Main|R|M)\d*(?:-\d+)+[\s_·-]+/i, '') || enemyKey,
    sprite: `./assets/sprites/Z${spriteId}_stand1_01.png`,
    maxHp,
    maxMp: 80 + lv * 6,
    atk,
    def,
    spd,
    moveRange: isBeast ? 4 : 3,
    attackRange: /cung|tiễn|nỏ|ám khí|súng/i.test(enemyKey) ? 3 : 1,
    gx,
    gy,
  };
}

export interface BuildBattleSetupOptions {
  storyEnemies?: string[];
  playerLevel?: number;
  activePet?: SummonSpec | null;
  mapPropHintCount?: number;
  extraHeroAuras?: BattleAuraInstance[];
  heroSkills?: SkillDef[];
}

export function buildBattleSetupFromBattleFieldData(
  battleId: string,
  playerRoster: RosterMemberSpec[],
  options: BuildBattleSetupOptions = {},
): BattleSetup {
  const bf = cache.battlefields[battleId]
    ?? Object.values(cache.battlefields).find((b) => b.id === battleId || String(b.uid) === battleId);

  const used = new Set<string>();
  const defaultPlayerSlots: Array<[number, number]> = [[1, 2], [0, 1], [0, 3], [1, 0], [1, 4], [0, 2]];
  const defaultAllySlots: Array<[number, number]> = [[2, 1], [2, 3], [1, 1], [1, 3]];
  const defaultEnemySlots: Array<[number, number]> = [[5, 2], [5, 1], [5, 3], [6, 1], [6, 3], [6, 2], [5, 0], [5, 4]];

  if (!bf) {
    const playerSlots = defaultPlayerSlots.slice(0, 6);
    playerSlots.forEach(([x, y]) => used.add(`${x},${y}`));
    const actors = options.storyEnemies?.filter(key => cache.npcsByKey.has(key)).slice(0, 8) ?? [];
    const enemySlots = defaultEnemySlots.slice(0, actors.length || 2);
    enemySlots.forEach(([x, y]) => used.add(`${x},${y}`));

    const fallbackEnemies = actors.length
      ? actors.map((key, i) => buildEnemyFromName(key, i, enemySlots[i][0], enemySlots[i][1], options.playerLevel))
      : [
      buildEnemyFromName('Sơn Tặc Đao Thủ', 0, enemySlots[0][0], enemySlots[0][1], options.playerLevel),
      buildEnemyFromName('Sơn Tặc Lâu La', 1, enemySlots[1][0], enemySlots[1][1], options.playerLevel),
    ];

    const obstacles: ReturnType<typeof deriveObstaclesForBattle> = [];
    return {
      battleId,
      mapId: '1100',
      encounter: {
        id: battleId,
        name: `Chiến trường · ${battleId}`,
        desc: 'Trận chiến giang hồ',
        rewardExp: 120,
        rewardSilver: 80,
        enemies: fallbackEnemies,
        couldRetreat: true,
        obstacles,
      },
      couldRetreat: true,
      minSelect: 1,
      maxMembers: Math.max(1, Math.min(6, playerRoster.length || 1)),
      forceMembers: playerRoster.filter((m) => m.isHero).map((m) => m.id),
      selectionPool: playerRoster,
      playerFormationSlots: playerSlots,
      allies: [],
      allyPositions: [],
      alliesControlable: false,
      obstacles,
      victoryConds: ['kill|enemy'],
      loseConds: ['kill|hero'],
      expBonus: 120,
      kfExpBonus: 90,
      loots: [],
      randomLoots: [],
      randomLootChance: 0,
      activePet: options.activePet ?? null,
    };
  }

  const playerFormationSlots = projectToGridSlots(bf.playerArea ?? [], defaultPlayerSlots, used, 'left');
  const allyPositions = projectToGridSlots(bf.allyArea ?? [], defaultAllySlots, used, 'center');
  const enemySlots = projectToGridSlots(bf.enemyArea ?? [], defaultEnemySlots, used, 'right');

  const forceSet = new Set(
    (bf.forceMembers ?? []).filter((fm) => !isPlaceholderActor(fm) && !isHeroPlaceholder(fm)),
  );
  const selectionPool: RosterMemberSpec[] = playerRoster.map((m) => ({
    ...m,
    isForced: Boolean(m.isForced || m.isHero || forceSet.has(m.id) || (m.rawName && forceSet.has(m.rawName)) || forceSet.has(m.name)),
    auras: m.isHero && options.extraHeroAuras ? [...(m.auras ?? []), ...options.extraHeroAuras] : m.auras,
    skills: m.isHero && options.heroSkills ? options.heroSkills : m.skills,
  }));

  // Ensure forced story members who aren't in roster yet appear cleanly
  for (const fm of bf.forceMembers ?? []) {
    if (isPlaceholderActor(fm) || isHeroPlaceholder(fm)) continue; // Hero & empty placeholders
    const exists = selectionPool.some((p) => p.id === fm || p.rawName === fm || p.name === fm);
    if (!exists) {
      const npc = cache.npcsByKey.get(fm);
      selectionPool.push({
        id: `force_${fm}`,
        rawName: fm,
        name: npc?.name || fm,
        sprite: `./assets/sprites/Z${npc?.spriteId || '277'}_stand1_01.png`,
        maxHp: 220 + (options.playerLevel ?? 1) * 20,
        maxMp: 100,
        atk: 36 + (options.playerLevel ?? 1) * 4,
        def: 12 + (options.playerLevel ?? 1) * 2,
        spd: 14,
        isForced: true,
        actorKey: fm,
      });
    }
  }

  // Also include selectionMembers if specified in BattleFieldData
  for (const sm of bf.selectionMembers ?? []) {
    if (isPlaceholderActor(sm) || isHeroPlaceholder(sm)) continue;
    const exists = selectionPool.some((p) => p.id === sm || p.rawName === sm || p.name === sm);
    if (!exists) {
      const npc = cache.npcsByKey.get(sm);
      selectionPool.push({
        id: `sel_${sm}`,
        rawName: sm,
        name: npc?.name || sm,
        sprite: `./assets/sprites/Z${npc?.spriteId || '277'}_stand1_01.png`,
        maxHp: 200 + (options.playerLevel ?? 1) * 18,
        maxMp: 95,
        atk: 32 + (options.playerLevel ?? 1) * 4,
        def: 11 + (options.playerLevel ?? 1) * 2,
        spd: 14,
        isForced: false,
        actorKey: sm,
      });
    }
  }

  const allies: RosterMemberSpec[] = (bf.allies ?? [])
    .filter((aKey) => !isPlaceholderActor(aKey) && !isHeroPlaceholder(aKey))
    .map((aKey, idx) => {
      const npc = cache.npcsByKey.get(aKey);
      return {
        id: `npc_ally_${idx}_${aKey}`,
        rawName: aKey,
        name: npc?.name || aKey,
        sprite: `./assets/sprites/Z${npc?.spriteId || '277'}_stand1_01.png`,
        maxHp: 230 + (options.playerLevel ?? 1) * 22,
        maxMp: 100,
        atk: 35 + (options.playerLevel ?? 1) * 4,
        def: 12 + (options.playerLevel ?? 1) * 2,
        spd: 14,
        actorKey: aKey,
      };
    });

  let enemies: EnemyDef[] = (bf.enemies ?? [])
    .filter((eKey) => !isPlaceholderActor(eKey) && !isHeroPlaceholder(eKey))
    .map((eKey, idx) => {
      const pos = enemySlots[idx % Math.max(1, enemySlots.length)] ?? [5, idx % 5];
      return buildEnemyFromName(eKey, idx, pos[0], pos[1], options.playerLevel);
    });

  if (enemies.length === 0) {
    const storyKeys = (options.storyEnemies ?? [])
      .filter((eKey) => !isPlaceholderActor(eKey) && !isHeroPlaceholder(eKey))
      .slice(0, 8);
    if (storyKeys.length > 0) {
      enemies = storyKeys.map((eKey, idx) => {
        const pos = enemySlots[idx % Math.max(1, enemySlots.length)] ?? [5, idx % 5];
        return buildEnemyFromName(eKey, idx, pos[0], pos[1], options.playerLevel);
      });
    } else {
      const pos = enemySlots[0] ?? [5, 2];
      enemies = [buildEnemyFromName(bf.id || 'Địch Thủ Giang Hồ', 0, pos[0], pos[1], options.playerLevel)];
    }
  }

  const obstacles: ReturnType<typeof deriveObstaclesForBattle> = [];

  const rewardExp = bf.expBonus > 0 ? bf.expBonus : Math.max(90, enemies.length * 75);
  const rewardSilver = Math.max(40, enemies.length * 45);

  return {
    battleId: bf.id,
    mapId: bf.mapId || '1100',
    encounter: {
      id: bf.id,
      name: bf.id.replace(/^Tân\s*/i, ''),
      desc: `Trận chiến tại map ${bf.mapId || 'giang hồ'}`,
      rewardExp,
      rewardSilver,
      enemies,
      couldRetreat: Boolean(bf.couldRetreat),
      obstacles,
      victoryConds: bf.victoryConds ?? [],
      loseConds: bf.loseConds ?? [],
      loots: bf.loots ?? [],
      randomLoots: bf.randomLoots ?? [],
      randomLootChance: bf.randomLootChance ?? 0,
      kfExpBonus: bf.kfExpBonus ?? 0,
      mapId: bf.mapId,
    },
    couldRetreat: Boolean(bf.couldRetreat),
    minSelect: Math.max(1, bf.minSelect ?? 1),
    maxMembers: Math.max(1, bf.maxMembers ?? 6),
    forceMembers: selectionPool.filter((m) => m.isForced).map((m) => m.id),
    selectionPool,
    playerFormationSlots,
    allies,
    allyPositions,
    alliesControlable: Boolean(bf.alliesControlable),
    obstacles,
    victoryConds: bf.victoryConds ?? [],
    loseConds: bf.loseConds ?? [],
    expBonus: rewardExp,
    kfExpBonus: bf.kfExpBonus ?? 0,
    loots: bf.loots ?? [],
    randomLoots: bf.randomLoots ?? [],
    randomLootChance: bf.randomLootChance ?? 0,
    bgm: bf.bgm || undefined,
    activePet: options.activePet ?? null,
  };
}

/**
 * Detect eligible SwornComboMove options from the 28 SwornComboConfig entries
 * or bonded/sworn party allies alive on the grid within range.
 */
export function getEligibleSwornCombos(
  units: CombatUnit[],
  swornAllyIds: string[] = [],
  maxPairDist = 4,
): SwornComboMove[] {
  const playerAlive = units.filter((u) => u.alive && u.team === 'player');
  if (playerAlive.length < 2) return [];

  const matchesActor = (u: CombatUnit, key: string): boolean => {
    if (isPlaceholderActor(key)) return false;
    return (
      u.id === key ||
      u.rawName === key ||
      u.name === key ||
      u.id === `ally_${key}` ||
      u.id === `force_${key}` ||
      u.id === `sel_${key}` ||
      u.name.includes(key) ||
      (u.rawName ? u.rawName.includes(key) : false)
    );
  };

  const out: SwornComboMove[] = [];
  const usedPairs = new Set<string>();

  for (const cfg of cache.swornCombos) {
    const validActorIds = (cfg.actorIds ?? []).filter((id) => !isPlaceholderActor(id));
    if (validActorIds.length < 2) continue;

    const matchedUnits: CombatUnit[] = [];
    const usedIds = new Set<string>();
    let allMatched = true;
    for (const actorKey of validActorIds) {
      const unit = playerAlive.find((u) => !usedIds.has(u.id) && matchesActor(u, actorKey));
      if (!unit) {
        allMatched = false;
        break;
      }
      matchedUnits.push(unit);
      usedIds.add(unit.id);
    }
    if (!allMatched) continue;

    const anchor = matchedUnits[0];
    const inRange = matchedUnits.every(
      (u) => Math.abs(anchor.gx - u.gx) + Math.abs(anchor.gy - u.gy) <= maxPairDist,
    );
    if (!inRange) continue;

    const pairKey = matchedUnits.map((u) => u.id).sort().join('|');
    usedPairs.add(pairKey);

    const comboBuffNames: string[] = [];
    let desc = cfg.desc || '';
    for (const bId of cfg.comboBuffs ?? []) {
      const b = lookupRawBuff(bId);
      if (b) {
        comboBuffNames.push(b.name || b.id || String(b.uid));
        if (!desc && b.desc) desc = b.desc;
      }
    }

    out.push({
      comboId: cfg.id,
      name: comboBuffNames[0] || cfg.name,
      desc: desc || `Chiêu thức Hợp Kích giữa ${matchedUnits.map((u) => u.name).join(', ')}!`,
      actorIds: matchedUnits.map((u) => u.id),
      actorNames: matchedUnits.map((u) => u.name),
      power: matchedUnits.length >= 4 ? 1.85 : 1.65,
      mpCost: 22,
      range: 3,
      shape: 'cross',
      aoe: 1,
      vfx: 'gold',
      comboBuffNames,
    });
  }

  // Also support sworn/bonded hero+companion pairs when swornAllyIds are in battle
  const hero = playerAlive.find((u) => u.id === 'hero');
  if (hero && swornAllyIds.length > 0) {
    for (const allyId of swornAllyIds) {
      if (isPlaceholderActor(allyId)) continue;
      const partner = playerAlive.find((u) => u.id !== hero.id && (u.id === allyId || u.id === `ally_${allyId}` || u.rawName === allyId || u.name === allyId));
      if (!partner) continue;
      const dist = Math.abs(hero.gx - partner.gx) + Math.abs(hero.gy - partner.gy);
      if (dist > maxPairDist) continue;
      const pairKey = [hero.id, partner.id].sort().join('|');
      if (usedPairs.has(pairKey)) continue;
      usedPairs.add(pairKey);

      out.push({
        comboId: `sworn_bond_${partner.id}`,
        name: `Kết Bái Hợp Kích · ${partner.name}`,
        desc: `${hero.name} và huynh đệ kết nghĩa ${partner.name} đồng tâm hợp lực tung đòn liên kích!`,
        actorIds: [hero.id, partner.id],
        actorNames: [hero.name, partner.name],
        power: 1.55,
        mpCost: 20,
        range: 3,
        shape: 'diamond',
        aoe: 1,
        vfx: 'gold',
        comboBuffNames: ['Nghĩa Khí Kết Bái'],
      });
    }
  }

  return out;
}

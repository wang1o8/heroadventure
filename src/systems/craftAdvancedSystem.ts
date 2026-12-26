import type { KungfuDef } from '../core/kungfuSystem';
import type { StatBonus } from '../core/playerState';

/* ==================== Dynamic Kungfu (DynamicKungfuManager / UIPageCreateKungfu) ==================== */

export interface CustomKungfuRecord {
  id: string;
  name: string;
  category: 'external' | 'internal' | 'ultimate';
  templateIds: [string, string];
  level: number;
  bonus: StatBonus;
  moves: string[];
  desc: string;
}

export class DynamicKungfuManager {
  customKungfus: CustomKungfuRecord[] = [];

  canFuse(a: KungfuDef, b: KungfuDef, levelA: number, levelB: number): { ok: boolean; reason?: string } {
    if (a.id === b.id) return { ok: false, reason: 'Cần chọn 2 bộ võ công khác nhau để dung hợp.' };
    if (levelA < 5 || levelB < 5) {
      return { ok: false, reason: 'Cả 2 bộ võ công gốc đều phải tu luyện đạt tầng 5 trở lên.' };
    }
    if ((a.category === 'internal' && b.category !== 'internal') || (b.category === 'internal' && a.category !== 'internal')) {
      return { ok: false, reason: 'Nội công chỉ có thể dung hợp với Nội công; Ngoại công dung hợp với Ngoại công/Tuyệt chiêu.' };
    }
    return { ok: true };
  }

  createCustomKungfu(params: {
    name: string;
    sourceA: KungfuDef;
    sourceB: KungfuDef;
    levelA: number;
    levelB: number;
    silverCost?: number;
    getSilver?: () => number;
    deductSilver?: (amt: number) => boolean;
  }): { ok: boolean; record?: CustomKungfuRecord; kungfuDef?: KungfuDef; message: string } {
    const cleanName = params.name.trim();
    if (!cleanName) return { ok: false, message: 'Vui lòng đặt tên cho bộ võ học tự sáng chế.' };

    const check = this.canFuse(params.sourceA, params.sourceB, params.levelA, params.levelB);
    if (!check.ok) return { ok: false, message: check.reason ?? 'Không thể dung hợp.' };

    const cost = params.silverCost ?? 300;
    if (params.getSilver && params.deductSilver) {
      if (params.getSilver() < cost || !params.deductSilver(cost)) {
        return { ok: false, message: `Cần ${cost} Bạc văn phòng tứ bảo để biên soạn bí tịch.` };
      }
    }

    const bonus: StatBonus = {
      atk: Math.round(((params.sourceA.bonusPerLevel.atk ?? 0) + (params.sourceB.bonusPerLevel.atk ?? 0)) * 0.75) + 2,
      def: Math.round(((params.sourceA.bonusPerLevel.def ?? 0) + (params.sourceB.bonusPerLevel.def ?? 0)) * 0.75),
      maxHp: Math.round(((params.sourceA.bonusPerLevel.maxHp ?? 0) + (params.sourceB.bonusPerLevel.maxHp ?? 0)) * 0.75),
      maxMp: Math.round(((params.sourceA.bonusPerLevel.maxMp ?? 0) + (params.sourceB.bonusPerLevel.maxMp ?? 0)) * 0.75),
      spd: Math.round(((params.sourceA.bonusPerLevel.spd ?? 0) + (params.sourceB.bonusPerLevel.spd ?? 0)) * 0.75),
    };

    const category: CustomKungfuRecord['category'] =
      params.sourceA.category === 'internal'
        ? 'internal'
        : params.sourceA.category === 'ultimate' || params.sourceB.category === 'ultimate'
          ? 'ultimate'
          : 'external';

    const id = `custom_kf_${Date.now().toString(36)}_${this.customKungfus.length + 1}`;
    const moves = [
      `${params.sourceA.name} · Khởi Thức`,
      `${params.sourceB.name} · Biến Chiêu`,
      `${cleanName} · Tuyệt Sát`,
    ];

    const record: CustomKungfuRecord = {
      id,
      name: cleanName,
      category,
      templateIds: [params.sourceA.id, params.sourceB.id],
      level: 1,
      bonus,
      moves,
      desc: `Võ học tự sáng chế dung hợp từ [${params.sourceA.name}] và [${params.sourceB.name}].`,
    };
    this.customKungfus.push(record);

    const kungfuDef: KungfuDef = {
      id,
      name: cleanName,
      category,
      rarity: Math.min(4, Math.max(params.sourceA.rarity, params.sourceB.rarity) + 1),
      desc: record.desc,
      maxLevel: 10,
      baseCost: 120,
      outerType: params.sourceA.outerType || params.sourceB.outerType || 'Tự sáng',
      bonusPerLevel: bonus,
    };

    return {
      ok: true,
      record,
      kungfuDef,
      message: `Sáng chế thành công tuyệt học [${cleanName}]!`,
    };
  }

  exportState(): CustomKungfuRecord[] {
    return this.customKungfus.map((c) => ({ ...c }));
  }

  importState(records?: CustomKungfuRecord[]): void {
    if (Array.isArray(records)) {
      this.customKungfus = records.map((r) => ({ ...r }));
    }
  }
}

/* ==================== Tailor & Forge Affixes (UITailorPanel) ==================== */

export interface TailorRecipeEntry {
  uid: number;
  id: string;
  name: string;
  ability: string;
  abilityLv: number;
  recipeItems: string[];
  materials: Array<{ k: string; v: number[] }>;
}

export interface ForgeItemMeta {
  uid: number;
  id: string;
  name: string;
  bonusExt: Array<{ k: string; v: unknown[] }>;
}

export interface ForgeEffectEntry {
  uid: number;
  id: string;
  name: string;
  desc: string;
  bonusExt: Array<{ k: string; v: unknown[] }>;
}

export interface TailorAndForgeDataset {
  recipes: Record<string, TailorRecipeEntry[]>;
  forgeItems: ForgeItemMeta[];
  forgeEffects: ForgeEffectEntry[];
}

export interface TailoredItemRecord {
  id: string;
  baseItemId: string;
  name: string;
  affixes: string[];
  bonus: Record<string, number>;
}

let cachedTailor: TailorAndForgeDataset | null = null;

export async function loadTailorAndForge(): Promise<TailorAndForgeDataset> {
  if (cachedTailor) return cachedTailor;
  const res = await fetch('./data/systems/tailor_and_forge.json');
  if (!res.ok) throw new Error(`Không tải được tailor_and_forge.json (${res.status})`);
  cachedTailor = (await res.json()) as TailorAndForgeDataset;
  return cachedTailor;
}

export class UITailorPanel {
  private dataset: TailorAndForgeDataset;
  tailoredItems: TailoredItemRecord[] = [];
  private rng: () => number;

  constructor(
    dataset: TailorAndForgeDataset = { recipes: {}, forgeItems: [], forgeEffects: [] },
    rng: () => number = Math.random,
  ) {
    this.dataset = dataset;
    this.rng = rng;
  }

  setDataset(dataset: TailorAndForgeDataset): void {
    this.dataset = dataset;
  }

  getDataset(): TailorAndForgeDataset {
    return this.dataset;
  }

  getArmorRecipes(): TailorRecipeEntry[] {
    return this.dataset.recipes['armor_craft'] ?? [];
  }

  getAllCraftRecipes(): TailorRecipeEntry[] {
    const out: TailorRecipeEntry[] = [];
    for (const list of Object.values(this.dataset.recipes)) {
      out.push(...list);
    }
    return out;
  }

  tailorCraft(params: {
    recipe: TailorRecipeEntry;
    armorSkillLevel: number;
    hasItem: (itemId: string, qty: number) => boolean;
    consumeItem: (itemId: string, qty: number) => boolean;
    grantItem?: (itemId: string, qty: number) => void;
  }): { ok: boolean; record?: TailoredItemRecord; message: string } {
    const { recipe, armorSkillLevel, hasItem, consumeItem, grantItem } = params;
    if (armorSkillLevel < recipe.abilityLv) {
      return {
        ok: false,
        message: `Cần kỹ năng Chế phòng cụ/May mặc Lv.${recipe.abilityLv} (hiện tại Lv.${armorSkillLevel}).`,
      };
    }

    for (const m of recipe.materials) {
      const need = m.v[0] ?? 1;
      if (!hasItem(m.k, need)) {
        return { ok: false, message: `Thiếu nguyên liệu #${m.k} (cần ${need}).` };
      }
    }

    for (const m of recipe.materials) {
      consumeItem(m.k, m.v[0] ?? 1);
    }

    // Roll 1..2 ItemForgeEffectData affixes based on skill level
    const affixCount = armorSkillLevel >= 3 ? 2 : 1;
    const affixes: string[] = [];
    const pool = this.dataset.forgeEffects;
    for (let i = 0; i < affixCount && pool.length > 0; i++) {
      const eff = pool[Math.floor(this.rng() * pool.length)];
      if (eff && !affixes.includes(eff.name || eff.id)) {
        affixes.push(eff.name || eff.id);
      }
    }

    const baseDef = 6 + recipe.abilityLv * 4 + armorSkillLevel * 2;
    const baseHp = 25 + recipe.abilityLv * 20 + armorSkillLevel * 12;
    const record: TailoredItemRecord = {
      id: `tailor_${recipe.uid}_${Date.now().toString(36)}`,
      baseItemId: String(recipe.uid),
      name: `${recipe.name}${affixes.length > 0 ? ' (Tinh Chế)' : ''}`,
      affixes,
      bonus: { def: baseDef, maxHp: baseHp, spd: armorSkillLevel >= 2 ? 2 : 0 },
    };

    this.tailoredItems.push(record);
    grantItem?.(String(recipe.uid), 1);

    return {
      ok: true,
      record,
      message: `May chế thành công [${record.name}]! Thuộc tính: +${baseDef} DEF, +${baseHp} HP${affixes.length ? ` (${affixes.join(', ')})` : ''}.`,
    };
  }
}

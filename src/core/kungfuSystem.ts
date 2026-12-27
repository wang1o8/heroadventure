import type { JuezhaoSpecial } from '../combat/types';
import type { WeaponMasteries } from './heroAttributes';
import type { StatBonus } from './playerState';

export interface KungfuDef {
  reqProps?: { k: string; v: number[] }[];
  id: string;
  uid?: number;
  name: string;
  category: 'external' | 'internal' | 'ultimate' | 'bond' | 'lightness';
  rarity: number; // 0=Đinh, 1=Bính, 2=Ất, 3=Giáp
  desc: string;
  maxLevel: number;
  baseCost: number;
  icon?: string | null;
  outerType?: string;
  bonusPerLevel: StatBonus;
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

export interface AcupointNodeDef {
  id: string;
  num?: number;
  name: string;
  desc: string;
  big?: boolean;
  isBig?: boolean;
  col?: number;
  row?: number;
  colCount?: number;
  parents?: string[];
  prereqId?: string | null;
  branch?: string;
  xPct?: number;
  yPct?: number;
  cost: number;
  silverCost?: number;
  bonus: StatBonus;
}

export interface AcupointBranchDef {
  id: string; // wind, forest, fire, mountain, yin, thunder (or dong..lei)
  rawKey?: string;
  zh?: string;
  short?: string; // Phong, Lâm, Hỏa, Sơn, Âm, Lôi
  name?: string;
  title?: string;
  desc: string;
  color?: string;
  nodes: AcupointNodeDef[];
}

export const FALLBACK_KUNGFU: KungfuDef[] = [
  {
    id: 'kf_qingfeng',
    name: 'Du Long Kiếm Pháp',
    category: 'external',
    rarity: 1,
    desc: 'Kiếm pháp nhập môn linh hoạt, chiêu thức lưu loát.',
    maxLevel: 10,
    baseCost: 50,
    outerType: 'Kiếm pháp',
    bonusPerLevel: { atk: 4, spd: 1 },
  },
  {
    id: 'kf_huichun',
    name: 'Bất Tri Danh Tâm Pháp',
    category: 'internal',
    rarity: 1,
    desc: 'Nội công cơ bản bồi nguyên cố bản, tăng sinh lực và nội lực.',
    maxLevel: 10,
    baseCost: 60,
    outerType: 'Nội công',
    bonusPerLevel: { maxHp: 22, maxMp: 12 },
  },
];

export const KUNGFU_TIER_LABELS = ['Sơ', 'Nhất', 'Nhị', 'Tam', 'Tứ', 'Ngũ', 'Lục', 'Thất', 'Bát', 'Cửu', 'Thập'];
export const RARITY_NAMES = ['Đinh', 'Bính', 'Ất', 'Giáp', 'Tuyệt'];

const BRANCH_COLORS: Record<string, string> = {
  wind: '#64d6a8', dong: '#64d6a8',
  forest: '#79d268', lin: '#79d268', rou: '#79d268',
  fire: '#f07855', huo: '#f07855', gang: '#f07855',
  mountain: '#d8b467', shan: '#d8b467', jing: '#d8b467',
  yin: '#b584f0', xu: '#b584f0',
  thunder: '#69b8f5', lei: '#69b8f5', shi: '#69b8f5',
};

const WEAPON_TO_OUTER: Record<keyof WeaponMasteries, string> = {
  fist: 'Quyền chưởng',
  sword: 'Kiếm pháp',
  blade: 'Đao pháp',
  spear: 'Trường binh',
  short: 'Đoản binh',
  music: 'Âm luật',
};

export class KungfuSystem {
  catalog: KungfuDef[] = [...FALLBACK_KUNGFU];
  branches: AcupointBranchDef[] = [];

  levels: Record<string, number> = {};
  /** Per-kungfu EXP accumulated toward next tier */
  kfExp: Record<string, number> = {};
  /** Shared Martial Experience (Kinh nghiệm thực chiến) earned from battles, sparring & quests */
  martialExp = 0;
  /** Currently selected kungfu being cultivated */
  activeCultivateId = '';
  equippedInternal = '';
  equippedExternals: string[] = [];
  unlockedAcupoints = new Set<string>();

  private catalogById = new Map<string, KungfuDef>();
  private nodeById = new Map<string, AcupointNodeDef>();

  init(catalog: KungfuDef[], branches: AcupointBranchDef[]): void {
    this.catalog = catalog.length > 0 ? catalog : [...FALLBACK_KUNGFU];
const BRANCH_VI_SHORT: Record<string, string> = {
  wind: 'Phong',
  forest: 'Lâm',
  fire: 'Hỏa',
  mountain: 'Sơn',
  shadow: 'Âm',
  thunder: 'Lôi',
  Phong: 'Phong',
  Jing: 'Tĩnh',
  Gang: 'Cương',
  Rou: 'Nhu',
  Xu: 'Hư',
  Shi: 'Thực',
};

    // Normalize upgraded acupoints_full.json schema cleanly
    this.branches = branches.map((br) => {
      const color = br.color || BRANCH_COLORS[br.id] || BRANCH_COLORS[br.rawKey ?? ''] || '#e2be6c';
      const rawShort = br.short || br.name || br.id;
      const short = BRANCH_VI_SHORT[br.id] || BRANCH_VI_SHORT[rawShort] || rawShort;
      const title = br.title || br.desc.split('—')[0]?.trim() || short;
      const nodes = br.nodes.map((n) => ({
        ...n,
        big: n.big ?? Boolean(n.isBig),
        isBig: n.isBig ?? Boolean(n.big),
        parents: n.parents && n.parents.length > 0 ? n.parents : (n.prereqId ? [n.prereqId] : []),
        cost: n.cost || ((n.big || n.isBig) ? 2 : 1),
        silverCost: n.silverCost ?? 0,
      }));
      return { ...br, short, title, color, nodes };
    });
    this.catalogById = new Map(this.catalog.map((k) => [k.id, k]));
    this.nodeById = new Map();
    for (const br of this.branches) {
      for (const n of br.nodes) this.nodeById.set(n.id, n);
    }
    this.ensureStarterKungfu('sword');
  }

  /**
   * Authentic starter kungfu strictly matching chosen Character Creation weapon origin:
   * 1 starter basic Internal + 1 starter basic Weapon External (no endgame manuals!).
   */
  ensureStarterKungfu(weaponFocus: keyof WeaponMasteries = 'sword'): void {
    if (Object.keys(this.levels).length === 0) {
      const valid = (k: KungfuDef) => k.name.length > 4 && !/^Công kích$/i.test(k.name);
      const wantOuter = WEAPON_TO_OUTER[weaponFocus] ?? 'Kiếm pháp';
      const weaponRegexMap: Record<keyof WeaponMasteries, RegExp> = {
        fist: /thị tỉnh quyền|quyền pháp|chưởng pháp/i,
        sword: /du long kiếm|kiếm pháp/i,
        blade: /địa đường đao|đao pháp/i,
        spear: /lôi đình thương|thương pháp|côn pháp/i,
        short: /phiến|chủy|đoản binh|bút pháp/i,
        music: /âm ba|cầm|tiêu|địch|âm luật/i,
      };
      const wRx = weaponRegexMap[weaponFocus] ?? /kiếm pháp/i;

      const starterInt =
        this.catalog.find((k) => k.category === 'internal' && k.rarity <= 1 && /thổ nạp|nội công cơ bản|tâm pháp|hồi xuân/i.test(k.name)) ??
        this.catalog.find((k) => k.category === 'internal' && k.rarity <= 1 && valid(k)) ??
        this.catalog.find((k) => k.category === 'internal' && valid(k));

      const starterExt =
        this.catalog.find((k) => k.category === 'external' && k.rarity <= 1 && wRx.test(k.name) && valid(k)) ??
        this.catalog.find((k) => k.category === 'external' && k.outerType === wantOuter && k.rarity <= 1 && valid(k)) ??
        this.catalog.find((k) => k.category === 'external' && k.rarity <= 1 && valid(k));

      const starterFist =
        weaponFocus !== 'fist'
          ? this.catalog.find((k) => k.category === 'external' && k.rarity <= 1 && /thị tỉnh quyền|quyền pháp/i.test(k.name) && valid(k))
          : undefined;

      if (starterInt) {
        this.levels[starterInt.id] = 1;
        this.equippedInternal = starterInt.id;
        this.activeCultivateId = starterInt.id;
      }
      if (starterExt) {
        this.levels[starterExt.id] = 1;
        this.equippedExternals.push(starterExt.id);
        if (!this.activeCultivateId) this.activeCultivateId = starterExt.id;
      }
      if (starterFist && starterFist.id !== starterExt?.id) {
        this.levels[starterFist.id] = 1;
        this.equippedExternals.push(starterFist.id);
      }
    } else if (!this.equippedInternal) {
      const firstInt = Object.keys(this.levels).find((id) => this.catalogById.get(id)?.category === 'internal');
      if (firstInt) this.equippedInternal = firstInt;
    }
    if (!this.activeCultivateId || (this.levels[this.activeCultivateId] ?? 0) <= 0) {
      this.activeCultivateId = this.equippedInternal || Object.keys(this.levels)[0] || '';
    }
  }

  getKungfu(id: string): KungfuDef | undefined {
    return this.catalogById.get(id);
  }

  getLearnedList(): KungfuDef[] {
    const out: KungfuDef[] = [];
    for (const id of Object.keys(this.levels)) {
      if ((this.levels[id] ?? 0) <= 0) continue;
      const k = this.catalogById.get(id);
      if (k) out.push(k);
    }
    return out;
  }

  /** Authentic EXP needed for next kungfu tier (scales by rarity & current tier 1..10) */
  getExpToNextTier(kf: KungfuDef): number {
    const cur = this.levels[kf.id] ?? 0;
    const rarMult = [1, 1.5, 2.4, 3.8, 5.5][Math.min(4, kf.rarity)] ?? 1.5;
    return Math.round((80 + cur * 65) * rarMult);
  }

  getLearnCost(kf: KungfuDef): number {
    return [80, 180, 380, 750][Math.min(3, kf.rarity)] ?? 120;
  }

  getUpgradeCost(kf: KungfuDef): number {
    return this.getExpToNextTier(kf);
  }

  /** Learn a new kungfu via Story, Secret Manual, NPC Teaching, or Admin */
  learnKungfu(id: string): { ok: boolean; already: boolean; kf?: KungfuDef } {
    const kf = this.catalogById.get(id);
    if (!kf) return { ok: false, already: false };
    if ((this.levels[id] ?? 0) > 0) return { ok: false, already: true, kf };
    this.levels[id] = 1;
    this.kfExp[id] = 0;
    if (kf.category === 'internal' && !this.equippedInternal) {
      this.equippedInternal = id;
    } else if (kf.category !== 'internal' && this.equippedExternals.length < 6) {
      this.equippedExternals.push(id);
    }
    if (!this.activeCultivateId) this.activeCultivateId = id;
    return { ok: true, already: false, kf };
  }

  /**
   * Award Martial EXP (Kinh nghiệm thực chiến) from battles, sparring, or story events.
   * Automatically trains the currently active cultivated kungfu and grants +1 Martial Dao Point on hitting Tier 10!
   */
  gainCombatExp(amount: number, intelligenceBonus = 0): { leveledKfName?: string; newTier?: number; daoPointGained: number } {
    const mult = 1 + Math.min(1, intelligenceBonus * 0.04);
    const total = Math.max(10, Math.round(amount * mult));
    this.martialExp += total;

    let daoPointGained = 0;
    let leveledKfName: string | undefined;
    let newTier: number | undefined;

    const candidateIds = [
      this.activeCultivateId,
      this.equippedInternal,
      ...this.equippedExternals,
      ...Object.keys(this.levels),
    ];
    let kf: KungfuDef | undefined;
    for (const cid of candidateIds) {
      if (!cid) continue;
      const cand = this.catalogById.get(cid);
      if (cand && (this.levels[cand.id] ?? 0) > 0 && (this.levels[cand.id] ?? 0) < cand.maxLevel) {
        kf = cand;
        break;
      }
    }
    if (kf) {
      this.kfExp[kf.id] = (this.kfExp[kf.id] ?? 0) + Math.round(total * 0.65);
      while ((this.levels[kf.id] ?? 0) < kf.maxLevel) {
        const need = this.getExpToNextTier(kf);
        if ((this.kfExp[kf.id] ?? 0) < need) break;
        this.kfExp[kf.id] -= need;
        this.levels[kf.id] = (this.levels[kf.id] ?? 1) + 1;
        leveledKfName = kf.name;
        newTier = this.levels[kf.id];
        if (newTier >= kf.maxLevel) {
          daoPointGained += 1;
          this.kfExp[kf.id] = 0;
          break;
        }
      }
    }
    return { leveledKfName, newTier, daoPointGained };
  }

  /** Spend pooled Martial EXP (Kinh nghiệm thực chiến) to cultivate a learned kungfu up 1 tier */
  cultivateWithExp(id: string): { ok: boolean; level: number; daoPointGained: number; expSpent: number } {
    const kf = this.catalogById.get(id);
    if (!kf) return { ok: false, level: 0, daoPointGained: 0, expSpent: 0 };
    const cur = this.levels[id] ?? 0;
    if (cur <= 0 || cur >= kf.maxLevel) return { ok: false, level: cur, daoPointGained: 0, expSpent: 0 };
    const need = Math.max(10, this.getExpToNextTier(kf) - (this.kfExp[id] ?? 0));
    if (this.martialExp < need) return { ok: false, level: cur, daoPointGained: 0, expSpent: 0 };
    this.martialExp -= need;
    this.kfExp[id] = 0;
    this.levels[id] = cur + 1;
    const daoPointGained = this.levels[id] >= kf.maxLevel ? 1 : 0;
    return { ok: true, level: this.levels[id], daoPointGained, expSpent: need };
  }

  learnOrUpgradeKungfu(id: string): { ok: boolean; learned: boolean; level: number } {
    const cur = this.levels[id] ?? 0;
    if (cur <= 0) {
      const r = this.learnKungfu(id);
      return { ok: r.ok, learned: r.ok, level: r.ok ? 1 : 0 };
    }
    const kf = this.catalogById.get(id);
    if (!kf || cur >= kf.maxLevel) return { ok: false, learned: false, level: cur };
    this.levels[id] = cur + 1;
    return { ok: true, learned: false, level: cur + 1 };
  }

  upgradeKungfu(id: string): boolean {
    return this.learnOrUpgradeKungfu(id).ok;
  }

  unlockAllAdmin(): void {
    for (const kf of this.catalog) {
      if ((this.levels[kf.id] ?? 0) <= 0) this.levels[kf.id] = 5;
    }
    this.martialExp = Math.max(this.martialExp, 50000);
  }

  setMainInternal(id: string): boolean {
    const kf = this.catalogById.get(id);
    if (!kf || kf.category !== 'internal' || (this.levels[id] ?? 0) <= 0) return false;
    this.equippedInternal = id;
    return true;
  }

  setActiveCultivate(id: string): boolean {
    if ((this.levels[id] ?? 0) <= 0) return false;
    this.activeCultivateId = id;
    return true;
  }

  toggleEquipExternal(id: string): boolean {
    const kf = this.catalogById.get(id);
    if (!kf || kf.category === 'internal' || (this.levels[id] ?? 0) <= 0) return false;
    const idx = this.equippedExternals.indexOf(id);
    if (idx >= 0) {
      this.equippedExternals.splice(idx, 1);
      return true;
    }
    if (this.equippedExternals.length >= 6) return false;
    this.equippedExternals.push(id);
    return true;
  }

  /**
   * STRICT Branching Prerequisite Check:
   * Cannot unlock node #N+1 or any branch node unless its prerequisite parent node is already unlocked!
   */
  canUnlockNode(node: AcupointNodeDef): boolean {
    if (this.unlockedAcupoints.has(node.id)) return false;
    if (node.prereqId) {
      return this.unlockedAcupoints.has(node.prereqId);
    }
    const parents = node.parents ?? [];
    if (parents.length === 0) return true;
    return parents.every((p) => this.unlockedAcupoints.has(p));
  }

  getNodeById(id: string): AcupointNodeDef | undefined {
    return this.nodeById.get(id);
  }

  unlockAcupoint(id: string): boolean {
    if (this.unlockedAcupoints.has(id)) return false;
    const node = this.nodeById.get(id);
    if (!node || !this.canUnlockNode(node)) return false;
    this.unlockedAcupoints.add(id);
    return true;
  }

  unlockAllAcupointsAdmin(): void {
    for (const br of this.branches) {
      for (const n of br.nodes) this.unlockedAcupoints.add(n.id);
    }
  }

  resetAcupoints(): number {
    let refunded = 0;
    for (const id of this.unlockedAcupoints) {
      refunded += this.nodeById.get(id)?.cost ?? 1;
    }
    this.unlockedAcupoints.clear();
    return refunded;
  }

  getTotalBonus(): Required<StatBonus> {
    const out: Required<StatBonus> = { maxHp: 0, maxMp: 0, atk: 0, def: 0, spd: 0 };
    for (const [id, lv] of Object.entries(this.levels)) {
      if (lv <= 0) continue;
      const kf = this.catalogById.get(id);
      if (!kf) continue;
      const mult = id === this.equippedInternal ? 1.5 : 1;
      out.maxHp += Math.round((kf.bonusPerLevel.maxHp ?? 0) * lv * mult);
      out.maxMp += Math.round((kf.bonusPerLevel.maxMp ?? 0) * lv * mult);
      out.atk += Math.round((kf.bonusPerLevel.atk ?? 0) * lv * mult);
      out.def += Math.round((kf.bonusPerLevel.def ?? 0) * lv * mult);
      out.spd += Math.round((kf.bonusPerLevel.spd ?? 0) * lv * mult);
    }
    for (const id of this.unlockedAcupoints) {
      const node = this.nodeById.get(id);
      if (!node) continue;
      out.maxHp += node.bonus.maxHp ?? 0;
      out.maxMp += node.bonus.maxMp ?? 0;
      out.atk += node.bonus.atk ?? 0;
      out.def += node.bonus.def ?? 0;
      out.spd += node.bonus.spd ?? 0;
    }
    return out;
  }

  reset(weaponFocus: keyof WeaponMasteries = 'sword'): void {
    this.levels = {};
    this.kfExp = {};
    this.martialExp = 0;
    this.activeCultivateId = '';
    this.equippedInternal = '';
    this.equippedExternals = [];
    this.unlockedAcupoints.clear();
    this.ensureStarterKungfu(weaponFocus);
  }
}

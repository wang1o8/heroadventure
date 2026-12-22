import type { StatBonus } from './playerState';

export interface KungfuDef {
  id: string;
  name: string;
  category: 'external' | 'internal' | 'ultimate' | 'lightness';
  desc: string;
  maxLevel: number;
  baseCost: number;
  bonusPerLevel: StatBonus;
}

export interface AcupointDef {
  id: string;
  name: string;
  meridian: string;
  cost: number;
  bonus: StatBonus;
}

export const KUNGFU_LIST: KungfuDef[] = [
  {
    id: 'kf_qingfeng',
    name: 'Thanh Phong Kiếm Pháp',
    category: 'external',
    desc: 'Kiếm pháp nhập môn nhẹ nhàng, linh hoạt.',
    maxLevel: 5,
    baseCost: 50,
    bonusPerLevel: { atk: 4, spd: 1 },
  },
  {
    id: 'kf_pojia',
    name: 'Phá Giáp Đao Quyết',
    category: 'external',
    desc: 'Đao kình bá đạo chuyên phá giáp đối thủ.',
    maxLevel: 5,
    baseCost: 70,
    bonusPerLevel: { atk: 6 },
  },
  {
    id: 'kf_huichun',
    name: 'Hồi Xuân Tâm Pháp',
    category: 'internal',
    desc: 'Nội công bồi nguyên, gia tăng sinh lực & nội lực.',
    maxLevel: 5,
    baseCost: 60,
    bonusPerLevel: { maxHp: 22, maxMp: 12 },
  },
  {
    id: 'kf_jinzhong',
    name: 'Kim Chung Tráo',
    category: 'internal',
    desc: 'Nội công hộ thể vững chắc như chuông vàng.',
    maxLevel: 5,
    baseCost: 75,
    bonusPerLevel: { def: 4, maxHp: 18 },
  },
  {
    id: 'kf_lingbo',
    name: 'Lăng Ba Vi Bộ',
    category: 'lightness',
    desc: 'Thân pháp khinh công xuất thần nhập hóa.',
    maxLevel: 5,
    baseCost: 65,
    bonusPerLevel: { spd: 2, def: 1 },
  },
];

export const ACUPOINT_LIST: AcupointDef[] = [
  { id: 'ac_baihui', name: 'Bách Hội Huyệt', meridian: 'Đốc Mạch', cost: 80, bonus: { maxMp: 25, atk: 3 } },
  { id: 'ac_danzhong', name: 'Đản Trung Huyệt', meridian: 'Nhâm Mạch', cost: 90, bonus: { maxHp: 45, def: 3 } },
  { id: 'ac_mingmen', name: 'Mệnh Môn Huyệt', meridian: 'Đốc Mạch', cost: 110, bonus: { atk: 7, maxHp: 25 } },
  { id: 'ac_yongquan', name: 'Dũng Tuyền Huyệt', meridian: 'Thận Kinh', cost: 100, bonus: { spd: 3, def: 3 } },
  { id: 'ac_hegu', name: 'Hợp Cốc Huyệt', meridian: 'Đại Trường', cost: 120, bonus: { atk: 9, spd: 2 } },
];

export class KungfuSystem {
  levels: Record<string, number> = {
    kf_qingfeng: 1,
    kf_huichun: 1,
  };
  unlockedAcupoints = new Set<string>();

  getTotalBonus(): Required<StatBonus> {
    const out: Required<StatBonus> = { maxHp: 0, maxMp: 0, atk: 0, def: 0, spd: 0 };
    for (const kf of KUNGFU_LIST) {
      const lv = this.levels[kf.id] ?? 0;
      if (lv <= 0) continue;
      out.maxHp += (kf.bonusPerLevel.maxHp ?? 0) * lv;
      out.maxMp += (kf.bonusPerLevel.maxMp ?? 0) * lv;
      out.atk += (kf.bonusPerLevel.atk ?? 0) * lv;
      out.def += (kf.bonusPerLevel.def ?? 0) * lv;
      out.spd += (kf.bonusPerLevel.spd ?? 0) * lv;
    }
    for (const ac of ACUPOINT_LIST) {
      if (!this.unlockedAcupoints.has(ac.id)) continue;
      out.maxHp += ac.bonus.maxHp ?? 0;
      out.maxMp += ac.bonus.maxMp ?? 0;
      out.atk += ac.bonus.atk ?? 0;
      out.def += ac.bonus.def ?? 0;
      out.spd += ac.bonus.spd ?? 0;
    }
    return out;
  }

  getUpgradeCost(kf: KungfuDef): number {
    const cur = this.levels[kf.id] ?? 0;
    return Math.round(kf.baseCost * (1 + cur * 0.65));
  }

  upgradeKungfu(id: string): boolean {
    const kf = KUNGFU_LIST.find((k) => k.id === id);
    if (!kf) return false;
    const cur = this.levels[id] ?? 0;
    if (cur >= kf.maxLevel) return false;
    this.levels[id] = cur + 1;
    return true;
  }

  unlockAcupoint(id: string): boolean {
    const ac = ACUPOINT_LIST.find((a) => a.id === id);
    if (!ac || this.unlockedAcupoints.has(id)) return false;
    this.unlockedAcupoints.add(id);
    return true;
  }

  reset(): void {
    this.levels = { kf_qingfeng: 1, kf_huichun: 1 };
    this.unlockedAcupoints.clear();
  }
}

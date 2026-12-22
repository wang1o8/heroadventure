/**
 * Authentic 25 Life Skills of Hero's Adventure (5 categories x 5 skills, Lv 0 -> 5).
 */
export interface LifeSkillDef {
  id: string;
  name: string;
  category: 'gathering' | 'crafting' | 'appraisal' | 'survival' | 'street';
  staminaCost: number;
  silverReward?: number;
}

export const LIFE_SKILL_CATEGORIES: Record<LifeSkillDef['category'], string> = {
  gathering: 'Thu thập (采集)',
  crafting: 'Chế tạo (制造)',
  appraisal: 'Giám định (鉴定)',
  survival: 'Sinh tồn (生存)',
  street: 'Thị tỉnh (市井)',
};

export const LIFE_SKILLS: LifeSkillDef[] = [
  // Gathering
  { id: 'ls_mining', name: 'Khai khoáng', category: 'gathering', staminaCost: 8, silverReward: 15 },
  { id: 'ls_logging', name: 'Đốn củi', category: 'gathering', staminaCost: 8, silverReward: 12 },
  { id: 'ls_herb', name: 'Hái thuốc', category: 'gathering', staminaCost: 8, silverReward: 16 },
  { id: 'ls_fish', name: 'Câu cá', category: 'gathering', staminaCost: 6, silverReward: 14 },
  { id: 'ls_bug', name: 'Bắt côn trùng', category: 'gathering', staminaCost: 6, silverReward: 10 },
  // Crafting
  { id: 'ls_weapon', name: 'Rèn vũ khí', category: 'crafting', staminaCost: 10, silverReward: 20 },
  { id: 'ls_armor', name: 'Chế phòng cụ', category: 'crafting', staminaCost: 10, silverReward: 18 },
  { id: 'ls_cook', name: 'Nấu ăn', category: 'crafting', staminaCost: 8, silverReward: 15 },
  { id: 'ls_alchemy', name: 'Luyện đan', category: 'crafting', staminaCost: 10, silverReward: 22 },
  { id: 'ls_tool', name: 'Chế công cụ', category: 'crafting', staminaCost: 8, silverReward: 16 },
  // Appraisal
  { id: 'ls_calligraphy', name: 'Thư họa', category: 'appraisal', staminaCost: 6 },
  { id: 'ls_books', name: 'Sách cổ', category: 'appraisal', staminaCost: 6 },
  { id: 'ls_antique', name: 'Cổ vật', category: 'appraisal', staminaCost: 6 },
  { id: 'ls_accessory', name: 'Trang sức', category: 'appraisal', staminaCost: 6 },
  { id: 'ls_medicine', name: 'Dược liệu', category: 'appraisal', staminaCost: 6 },
  // Survival
  { id: 'ls_eloquence', name: 'Khẩu tài', category: 'survival', staminaCost: 6 },
  { id: 'ls_commerce', name: 'Kinh thương', category: 'survival', staminaCost: 6, silverReward: 18 },
  { id: 'ls_explore', name: 'Khám phá', category: 'survival', staminaCost: 8 },
  { id: 'ls_map', name: 'Thức đồ', category: 'survival', staminaCost: 5 },
  { id: 'ls_tame', name: 'Thuần thú', category: 'survival', staminaCost: 8 },
  // Street
  { id: 'ls_steal', name: 'Ám thủ (Trộm)', category: 'street', staminaCost: 6, silverReward: 24 },
  { id: 'ls_acupoint', name: 'Điểm huyệt', category: 'street', staminaCost: 5 },
  { id: 'ls_poison', name: 'Hạ độc', category: 'street', staminaCost: 6 },
  { id: 'ls_mechanism', name: 'Cơ quan', category: 'street', staminaCost: 7 },
  { id: 'ls_ambush', name: 'Đột kích', category: 'street', staminaCost: 8 },
];

export class LifeSkillSystem {
  xp: Record<string, number> = {};

  getLevel(id: string): number {
    const val = this.xp[id] ?? 0;
    if (val >= 2000) return 5;
    if (val >= 1200) return 4;
    if (val >= 700) return 3;
    if (val >= 350) return 2;
    if (val >= 120) return 1;
    return 0;
  }

  getXp(id: string): number {
    return this.xp[id] ?? 0;
  }

  train(id: string, gain = 100): { leveledUp: boolean; level: number } {
    const before = this.getLevel(id);
    this.xp[id] = (this.xp[id] ?? 0) + gain;
    const after = this.getLevel(id);
    return { leveledUp: after > before, level: after };
  }

  reset(): void {
    this.xp = {};
  }
}

export const LIFE_ICONS:Record<string,string> = {'ls_mining': 'caikuang', 'ls_logging': 'famu', 'ls_herb': 'caiyao', 'ls_fish': 'cuidiao', 'ls_bug': 'zhuochong', 'ls_weapon': 'bingqi_dazao', 'ls_armor': 'hujia', 'ls_cook': 'shiwu', 'ls_alchemy': 'danyao', 'ls_tool': 'hecheng', 'ls_calligraphy': 'zihua', 'ls_books': 'shuji', 'ls_antique': 'gudong', 'ls_accessory': 'shoushi', 'ls_medicine': 'baodan', 'ls_eloquence': 'koucai', 'ls_commerce': 'jingshang', 'ls_explore': 'tansuo', 'ls_map': 'shitu', 'ls_tame': 'xunshou', 'ls_steal': 'anqu', 'ls_acupoint': 'dianxue', 'ls_poison': 'xiadu', 'ls_mechanism': 'jiguan', 'ls_ambush': 'tuxi'};

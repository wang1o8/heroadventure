/**
 * Authentic 25 Life Skills of Hero's Adventure (5 categories x 5 skills, Lv 0 -> 5).
 * Skills level up AUTOMATICALLY as the player performs matching activities repeatedly
 * (gathering, crafting, shopping, exploring, reading, appraising, stealth, etc.).
 */
export interface LifeSkillDef {
  id: string;
  name: string;
  category: 'gathering' | 'crafting' | 'appraisal' | 'survival' | 'street';
  staminaCost: number;
  silverReward?: number;
  activityLabel: string;
  activityDesc: string;
  xpPerAction: number;
}

export const LIFE_SKILL_CATEGORIES: Record<LifeSkillDef['category'], string> = {
  gathering: 'Thu thập',
  crafting: 'Chế tạo',
  appraisal: 'Giám định',
  survival: 'Sinh tồn',
  street: 'Thị tỉnh',
};

export type GatheringKind = 'mine' | 'chop' | 'herb' | 'fish' | 'bug';

export interface GatheringSession {
  kind: GatheringKind;
  nodeId: string;
  nodeName: string;
  mapId: string;
  tier: number;
  requiredSkillId: 'ls_mining' | 'ls_logging' | 'ls_herb' | 'ls_fish' | 'ls_bug';
  possibleDrops: Array<{ itemId: string; name: string; weight: number; rarity: number }>;
}

export interface GatheringResult {
  success: boolean;
  perfectHits: number;
  items: Array<{ itemId: string; name: string; qty: number }>;
  xpGained: number;
  skillId: GatheringSession['requiredSkillId'];
  staminaCost: number;
}

export const LIFE_SKILLS: LifeSkillDef[] = [
  // Gathering
  { id: 'ls_mining', name: 'Khai khoáng', category: 'gathering', staminaCost: 6, silverReward: 18, activityLabel: 'Đào mỏ khoáng thạch', activityDesc: 'Đào sắt, đồng và huyền thiết; làm nhiều lần tự tăng cấp Khai khoáng.', xpPerAction: 45 },
  { id: 'ls_logging', name: 'Đốn củi', category: 'gathering', staminaCost: 6, silverReward: 15, activityLabel: 'Chặt gỗ rừng sâu', activityDesc: 'Đốn gỗ làm nguyên liệu rèn đúc & nâng cấp Gia Viên.', xpPerAction: 45 },
  { id: 'ls_herb', name: 'Hái thuốc', category: 'gathering', staminaCost: 6, silverReward: 20, activityLabel: 'Hái thảo dược dã ngoại', activityDesc: 'Thu hái linh thảo phục vụ luyện đan & hồi phục.', xpPerAction: 45 },
  { id: 'ls_fish', name: 'Câu cá', category: 'gathering', staminaCost: 5, silverReward: 16, activityLabel: 'Thả cần câu bên sông', activityDesc: 'Câu cá tươi làm nguyên liệu nấu ăn hoặc bán lấy bạc.', xpPerAction: 40 },
  { id: 'ls_bug', name: 'Bắt côn trùng', category: 'gathering', staminaCost: 5, silverReward: 14, activityLabel: 'Bắt trùng trong bụi cỏ', activityDesc: 'Bắt sâu lạ, dế đấu & cổ trùng quý hiếm.', xpPerAction: 40 },
  // Crafting
  { id: 'ls_weapon', name: 'Rèn vũ khí', category: 'crafting', staminaCost: 8, silverReward: 22, activityLabel: 'Rèn binh khí tại lò', activityDesc: 'Tự động tăng khi chế tạo/cường hóa binh khí ở Lò Rèn hoặc Thương quán.', xpPerAction: 50 },
  { id: 'ls_armor', name: 'Chế phòng cụ', category: 'crafting', staminaCost: 8, silverReward: 20, activityLabel: 'May giáp & phòng cụ', activityDesc: 'Tự động tăng khi rèn giáp trụ, tăng phẩm chất trang bị chế tạo.', xpPerAction: 50 },
  { id: 'ls_cook', name: 'Nấu ăn', category: 'crafting', staminaCost: 6, silverReward: 16, activityLabel: 'Nấu món ngon hồi thể lực', activityDesc: 'Tự động tăng khi nấu ăn, tạo món ăn hồi Thể lực & Tâm tình cao.', xpPerAction: 45 },
  { id: 'ls_alchemy', name: 'Luyện đan', category: 'crafting', staminaCost: 8, silverReward: 25, activityLabel: 'Luyện đan dược bồi nguyên', activityDesc: 'Tự động tăng khi luyện đan dược tăng vĩnh viễn Sinh lực / Nội lực.', xpPerAction: 50 },
  { id: 'ls_tool', name: 'Chế công cụ', category: 'crafting', staminaCost: 6, silverReward: 18, activityLabel: 'Chế tác công cụ thu thập', activityDesc: 'Chế cuốc, rìu, cần câu xịn tăng sản lượng thu thập.', xpPerAction: 45 },
  // Appraisal
  { id: 'ls_calligraphy', name: 'Thư họa', category: 'appraisal', staminaCost: 5, activityLabel: 'Thưởng ngoạn & giám định thư họa', activityDesc: 'Giám định tranh chữ cổ, tăng hảo cảm văn nhân & Nho Thánh Quán.', xpPerAction: 40 },
  { id: 'ls_books', name: 'Sách cổ', category: 'appraisal', staminaCost: 5, activityLabel: 'Đọc & giám định điển tịch', activityDesc: 'Đọc sách cổ tích lũy Ngộ tính & mở manh mối võ học.', xpPerAction: 40 },
  { id: 'ls_antique', name: 'Cổ vật', category: 'appraisal', staminaCost: 5, silverReward: 20, activityLabel: 'Giám định đồ cổ chợ phiên', activityDesc: 'Phát hiện đồ cổ thật tại hiệu cầm đồ & đấu giá.', xpPerAction: 40 },
  { id: 'ls_accessory', name: 'Trang sức', category: 'appraisal', staminaCost: 5, activityLabel: 'Giám định ngọc bội & trang sức', activityDesc: 'Nhận biết ngọc bội quý tăng hảo cảm khi tặng lễ.', xpPerAction: 40 },
  { id: 'ls_medicine', name: 'Dược liệu', category: 'appraisal', staminaCost: 5, activityLabel: 'Nhận biết dược tính thảo mộc', activityDesc: 'Phân biệt dược liệu hiếm & độc thảo.', xpPerAction: 40 },
  // Survival
  { id: 'ls_eloquence', name: 'Khẩu tài', category: 'survival', staminaCost: 5, activityLabel: 'Trò chuyện & thương lượng giang hồ', activityDesc: 'Tự động tăng khi trò chuyện, tặng quà và mặc cả với NPC.', xpPerAction: 35 },
  { id: 'ls_commerce', name: 'Kinh thương', category: 'survival', staminaCost: 5, silverReward: 24, activityLabel: 'Giao thương mua bán', activityDesc: 'Tự động tăng mỗi lần mua bán tại Thương nhân, giảm giá mua hàng.', xpPerAction: 40 },
  { id: 'ls_explore', name: 'Khám phá', category: 'survival', staminaCost: 6, activityLabel: 'Thám hiểm ngõ ngách bản đồ', activityDesc: 'Tự động tăng khi đặt chân tới cảnh mới và khám phá điểm ẩn.', xpPerAction: 40 },
  { id: 'ls_map', name: 'Thức đồ', category: 'survival', staminaCost: 4, activityLabel: 'Ghi chép địa hình đại lục', activityDesc: 'Tự động tăng khi di chuyển giữa các khu vực lớn, giảm thời gian đi đường.', xpPerAction: 35 },
  { id: 'ls_tame', name: 'Thuần thú', category: 'survival', staminaCost: 6, activityLabel: 'Cho thú cưng ăn & huấn luyện', activityDesc: 'Tự động tăng khi chăm sóc thú cưng, mở khóa thú cưỡi tốc độ cao.', xpPerAction: 45 },
  // Street
  { id: 'ls_steal', name: 'Ám thủ (Trộm)', category: 'street', staminaCost: 6, silverReward: 28, activityLabel: 'Luyện khinh thủ thám nang', activityDesc: 'Tăng tỉ lệ lấy đồ thành công khi hành động bí mật (cẩn thận danh tiếng).', xpPerAction: 40 },
  { id: 'ls_acupoint', name: 'Điểm huyệt', category: 'street', staminaCost: 5, activityLabel: 'Luyện chỉ pháp điểm huyệt', activityDesc: 'Tăng thời gian định thân NPC khi điểm huyệt.', xpPerAction: 40 },
  { id: 'ls_poison', name: 'Hạ độc', category: 'street', staminaCost: 6, activityLabel: 'Điều chế độc phấn', activityDesc: 'Tăng sát thương độc trong giao đấu.', xpPerAction: 40 },
  { id: 'ls_mechanism', name: 'Cơ quan', category: 'street', staminaCost: 6, silverReward: 22, activityLabel: 'Giải mở khóa cơ quan & rương', activityDesc: 'Mở khóa rương báu & cơ quan mật thất cấp cao.', xpPerAction: 45 },
  { id: 'ls_ambush', name: 'Đột kích', category: 'street', staminaCost: 6, activityLabel: 'Luyện tập kích tiên thủ', activityDesc: 'Tự động tăng khi khai chiến thắng lợi, tăng tiên thủ đầu trận.', xpPerAction: 45 },
];

export class LifeSkillSystem {
  xp: Record<string, number> = {};
  counts: Record<string, number> = {};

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

  getCount(id: string): number {
    return this.counts[id] ?? 0;
  }

  /** Record a real gameplay activity: increments repetition counter and auto-levels the skill! */
  recordActivity(id: string, gain = 40): { leveledUp: boolean; level: number; count: number } {
    const before = this.getLevel(id);
    this.counts[id] = (this.counts[id] ?? 0) + 1;
    this.xp[id] = (this.xp[id] ?? 0) + gain;
    const after = this.getLevel(id);
    return { leveledUp: after > before, level: after, count: this.counts[id] };
  }

  train(id: string, gain = 45): { leveledUp: boolean; level: number } {
    const r = this.recordActivity(id, gain);
    return { leveledUp: r.leveledUp, level: r.level };
  }

  reset(): void {
    this.xp = {};
    this.counts = {};
  }
}

export const LIFE_ICONS: Record<string, string> = {
  ls_mining: 'caikuang', ls_logging: 'famu', ls_herb: 'caiyao', ls_fish: 'cuidiao', ls_bug: 'zhuochong',
  ls_weapon: 'bingqi_dazao', ls_armor: 'hujia', ls_cook: 'shiwu', ls_alchemy: 'danyao', ls_tool: 'hecheng',
  ls_calligraphy: 'zihua', ls_books: 'shuji', ls_antique: 'gudong', ls_accessory: 'shoushi', ls_medicine: 'baodan',
  ls_eloquence: 'koucai', ls_commerce: 'jingshang', ls_explore: 'tansuo', ls_map: 'shitu', ls_tame: 'xunshou',
  ls_steal: 'anqu', ls_acupoint: 'dianxue', ls_poison: 'xiadu', ls_mechanism: 'jiguan', ls_ambush: 'tuxi',
};

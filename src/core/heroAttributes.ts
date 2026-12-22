import { clamp } from './isoMath';

/**
 * Authentic Hero's Adventure 5 Base Attributes (Ngũ duy),
 * 6 Moral/Virtue Axes (Phẩm cách lục duy: -100..+100),
 * Stamina (Thể lực), Mood (Tâm tình), Fame (Danh vọng),
 * and 6-Path Martial Dao Tree (Võ đạo: Phong, Lâm, Hỏa, Sơn, Âm, Lôi).
 */

export interface FiveAttributes {
  strength: number;     // Tý Lực
  constitution: number; // Thể Chất
  agility: number;      // Mẫn Tiệp
  intelligence: number; // Ngộ Tính
  luck: number;         // Phúc Duyên
}

export interface SixVirtues {
  benevolence: number;   // Nhân Đức
  righteousness: number; // Nghĩa Khí
  etiquette: number;     // Lễ Tiết
  credibility: number;   // Tín Dụng
  wisdom: number;        // Trí Tuệ
  courage: number;       // Dũng Khí
}

export interface MartialDaoPath {
  id: 'wind' | 'forest' | 'fire' | 'mountain' | 'yin' | 'thunder';
  name: string;
  desc: string;
  statLabel: string;
}

export const MARTIAL_DAO_PATHS: MartialDaoPath[] = [
  { id: 'wind', name: 'Phong (风)', desc: 'Thân pháp & Tích khí nhanh.', statLabel: '+2 SPD / cấp' },
  { id: 'forest', name: 'Lâm (林)', desc: 'Hồi phục & Sinh lực bền bỉ.', statLabel: '+25 HP / cấp' },
  { id: 'fire', name: 'Hỏa (火)', desc: 'Sát thương & Bạo kích mạnh.', statLabel: '+5 ATK / cấp' },
  { id: 'mountain', name: 'Sơn (山)', desc: 'Phòng ngự & Hộ thể vững.', statLabel: '+3 DEF / cấp' },
  { id: 'yin', name: 'Âm (阴)', desc: 'Nội lực thâm hậu, độc & ám.', statLabel: '+15 MP / cấp' },
  { id: 'thunder', name: 'Lôi (雷)', desc: 'Liên kích & Phản đòn chớp nhoáng.', statLabel: '+3 ATK, +1 SPD / cấp' },
];

export const ATTRIBUTE_LABELS: Record<keyof FiveAttributes, { label: string; tip: string }> = {
  strength: { label: 'Tý Lực', tip: 'Tăng Công kích & Bạo kích (mốc 10/25 mở thiên phú)' },
  constitution: { label: 'Thể Chất', tip: 'Tăng Sinh lực & Phòng ngự (mốc 10/25 mở thiên phú)' },
  agility: { label: 'Mẫn Tiệp', tip: 'Tăng Khinh công & Tích khí đầu trận' },
  intelligence: { label: 'Ngộ Tính', tip: 'Giảm EXP võ học & tăng tốc độ kỹ năng sinh hoạt' },
  luck: { label: 'Phúc Duyên', tip: 'Tăng Bạo kích, Né tránh, Liên kích & Rơi đồ' },
};

export const VIRTUE_LABELS: Record<keyof SixVirtues, { label: string; posTrait: string; negTrait: string }> = {
  benevolence: { label: 'Nhân Đức', posTrait: 'Nhân súc vô hại', negTrait: 'Ác danh hách hách' },
  righteousness: { label: 'Nghĩa Khí', posTrait: 'Nghĩa bạc vân thiên', negTrait: 'Kiến lợi vong nghĩa' },
  etiquette: { label: 'Lễ Tiết', posTrait: 'Bân bân hữu lễ', negTrait: 'Vô lễ chi đồ' },
  credibility: { label: 'Tín Dụng', posTrait: 'Đồng tẩu vô khi', negTrait: 'Dĩ thứ sung hảo' },
  wisdom: { label: 'Trí Tuệ', posTrait: 'Thất khiếu linh lung', negTrait: 'Sỏa nhân sỏa phúc' },
  courage: { label: 'Dũng Khí', posTrait: 'Vạn phu chi dũng', negTrait: 'Hồ giả hổ uy' },
};

export class HeroProfileSystem {
  attrs: FiveAttributes = {
    strength: 6,
    constitution: 6,
    agility: 6,
    intelligence: 6,
    luck: 6,
  };
  virtues: SixVirtues = {
    benevolence: 10,
    righteousness: 10,
    etiquette: 10,
    credibility: 10,
    wisdom: 5,
    courage: 10,
  };
  stamina = 100;
  maxStamina = 100;
  mood = 90;
  maxMood = 100;
  fame = 1;
  daoPoints = 2;
  daoLevels: Record<MartialDaoPath['id'], number> = {
    wind: 0,
    forest: 0,
    fire: 0,
    mountain: 0,
    yin: 0,
    thunder: 0,
  };
  partyIds = new Set<string>();
  prologueAlly: 'luo' | 'hua' | null = null;
  innerNature: '先天' | '阳' | '阴' | '调和' = '先天';

  addVirtue(key: keyof SixVirtues, delta: number): void {
    this.virtues[key] = clamp(this.virtues[key] + delta, -100, 100);
  }

  spendStamina(cost: number): boolean {
    if (this.stamina < cost) return false;
    this.stamina = Math.max(0, this.stamina - cost);
    return true;
  }

  rest(): void {
    this.stamina = this.maxStamina;
    this.mood = Math.min(this.maxMood, this.mood + 25);
  }

  upgradeDao(pathId: MartialDaoPath['id']): boolean {
    if (this.daoPoints <= 0 || this.daoLevels[pathId] >= 5) return false;
    this.daoPoints--;
    this.daoLevels[pathId]++;
    return true;
  }

  toggleParty(npcId: string): 'joined' | 'left' | 'full' {
    if (this.partyIds.has(npcId)) {
      this.partyIds.delete(npcId);
      return 'left';
    }
    if (this.partyIds.size >= 5) return 'full';
    this.partyIds.add(npcId);
    return 'joined';
  }

  getCombatBonus() {
    return {
      maxHp: this.attrs.constitution * 6 + this.daoLevels.forest * 25,
      maxMp: this.daoLevels.yin * 15,
      atk: this.attrs.strength * 2 + this.daoLevels.fire * 5 + this.daoLevels.thunder * 3,
      def: this.attrs.constitution * 1 + this.daoLevels.mountain * 3,
      spd: Math.floor(this.attrs.agility / 2) + this.daoLevels.wind * 2 + this.daoLevels.thunder,
    };
  }

  getMoodLabel(): string {
    if (this.mood >= 80) return 'Chí đắc ý mãn';
    if (this.mood >= 60) return 'Tâm tình thư thái';
    return 'Ủ rũ (giảm chiến lực)';
  }

  getStaminaLabel(): string {
    if (this.stamina >= 70) return 'Sinh cơ bừng bừng';
    if (this.stamina >= 35) return 'Hơi mệt mỏi';
    return 'Kiệt sức';
  }

  reset(): void {
    this.attrs = { strength: 6, constitution: 6, agility: 6, intelligence: 6, luck: 6 };
    this.virtues = { benevolence: 10, righteousness: 10, etiquette: 10, credibility: 10, wisdom: 5, courage: 10 };
    this.stamina = 100;
    this.mood = 90;
    this.fame = 1;
    this.daoPoints = 2;
    this.daoLevels = { wind: 0, forest: 0, fire: 0, mountain: 0, yin: 0, thunder: 0 };
    this.partyIds.clear();
    this.prologueAlly = null;
  }
}

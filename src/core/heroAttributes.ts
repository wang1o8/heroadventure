import { clamp } from './isoMath';

/**
 * Authentic Hero's Adventure 5 Base Attributes (Ngũ duy),
 * 6 Moral/Virtue Axes (Phẩm cách lục duy: -100..+100),
 * Weapon Masteries (Binh khí tinh thông), Traits (Đặc tính),
 * Pets/Mounts (Thú cưng & Tọa kỵ), Stamina, Mood, Fame,
 * and 6-Path Martial Dao / Meridian Points.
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

export interface WeaponMasteries {
  fist: number;    // Quyền chưởng
  sword: number;   // Ngự kiếm
  blade: number;   // Sái đao
  spear: number;   // Trường binh
  short: number;   // Đoản binh
  music: number;   // Âm luật
}

export interface PetDef {
  id: string;
  uid: number;
  name: string;
  rawKey: string;
  portraitId: string;
  rarity: number;
  speedBonus: number;
  atkBonus: number;
  hpBonus: number;
  favFoods: string[];
  cost: number;
}

export interface PetRuntimeState {
  exp: number;
  level: number;
  hunger: number;  // 0..100
  hp: number;
  maxHp: number;
  loyalty: number; // 0..100
  equipId?: string;
}

export interface TraitDef {
  id: string;
  uid: number;
  name: string;
  desc: string;
  rarity: number;
  playerUse: boolean;
  traitType: number;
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

export const WEAPON_MASTERY_LABELS: Record<keyof WeaponMasteries, string> = {
  fist: 'Quyền chưởng',
  sword: 'Ngự kiếm',
  blade: 'Sái đao',
  spear: 'Trường binh',
  short: 'Đoản binh',
  music: 'Âm luật',
};

export class HeroProfileSystem {
  attrs: FiveAttributes = {
    strength: 6,
    constitution: 6,
    agility: 6,
    intelligence: 6,
    luck: 6,
  };
  freeAttrPoints = 3;
  virtues: SixVirtues = {
    benevolence: 10,
    righteousness: 10,
    etiquette: 10,
    credibility: 10,
    wisdom: 5,
    courage: 10,
  };
  weaponMasteries: WeaponMasteries = {
    fist: 30,
    sword: 35,
    blade: 20,
    spear: 15,
    short: 15,
    music: 10,
  };
  stamina = 100;
  maxStamina = 100;
  mood = 90;
  maxMood = 100;
  fame = 1;
  daoPoints = 5;
  daoLevels: Record<MartialDaoPath['id'], number> = {
    wind: 0,
    forest: 0,
    fire: 0,
    mountain: 0,
    yin: 0,
    thunder: 0,
  };
  partyIds = new Set<string>();
  ownedPets = new Set<string>();
  activePetId: string | null = null;
  mountedPetId: string | null = null;
  petStates: Record<string, PetRuntimeState> = {};
  completedBounties = new Set<string>();
  activeTraitIds: string[] = [];
  prologueAlly: 'luo' | 'hua' | null = null;
  innerNature: 'Tiên Thiên' | 'Dương' | 'Âm' | 'Điều Hòa' = 'Tiên Thiên';

  private petCatalog: PetDef[] = [];

  setPetCatalog(pets: PetDef[]): void {
    this.petCatalog = pets;
    for (const id of this.ownedPets) {
      this.ensurePetState(id);
    }
  }

  getPetCatalog(): PetDef[] {
    return this.petCatalog;
  }

  getPetDef(petId: string): PetDef | undefined {
    return this.petCatalog.find((p) => p.id === petId);
  }

  ensurePetState(petId: string): PetRuntimeState {
    if (this.petStates[petId]) return this.petStates[petId];
    const def = this.getPetDef(petId);
    const maxHp = Math.max(100, 120 + (def?.hpBonus ?? 30) * 2);
    const st: PetRuntimeState = {
      exp: 0,
      level: 1,
      hunger: 80,
      hp: maxHp,
      maxHp,
      loyalty: 60,
    };
    this.petStates[petId] = st;
    return st;
  }

  getPetState(petId: string): PetRuntimeState {
    return this.ensurePetState(petId);
  }

  getActivePet(): PetDef | undefined {
    if (!this.activePetId) return undefined;
    return this.petCatalog.find((p) => p.id === this.activePetId);
  }

  getMountedPet(): PetDef | undefined {
    if (!this.mountedPetId) return undefined;
    return this.petCatalog.find((p) => p.id === this.mountedPetId);
  }

  getMountSpeedBonus(): number {
    const pet = this.getMountedPet() ?? this.getActivePet();
    if (!pet) return 0;
    const st = this.petStates[pet.id];
    const lvBonus = st ? (st.level - 1) * 2 : 0;
    const hungerPenalty = st && st.hunger < 20 ? 0.6 : 1;
    return Math.round((pet.speedBonus + lvBonus) * hungerPenalty);
  }

  adoptPet(petId: string): boolean {
    if (this.ownedPets.has(petId)) return false;
    this.ownedPets.add(petId);
    this.ensurePetState(petId);
    if (!this.activePetId) this.activePetId = petId;
    if (!this.mountedPetId) this.mountedPetId = petId;
    return true;
  }

  setActivePet(petId: string | null): void {
    if (petId === null || this.ownedPets.has(petId)) {
      this.activePetId = petId;
      if (petId) this.ensurePetState(petId);
    }
  }

  setMountedPet(petId: string | null): boolean {
    if (petId === null) {
      this.mountedPetId = null;
      return true;
    }
    if (!this.ownedPets.has(petId)) return false;
    this.ensurePetState(petId);
    this.mountedPetId = petId;
    return true;
  }

  toggleMountPet(petId: string): boolean {
    if (!this.ownedPets.has(petId)) return false;
    if (this.mountedPetId === petId) {
      this.mountedPetId = null;
      return false;
    }
    this.ensurePetState(petId);
    this.mountedPetId = petId;
    return true;
  }

  feedPet(
    petId: string,
    item: { id: string; name: string; rawName?: string; rarityTier?: number; favTags?: string[] },
  ): {
    ok: boolean;
    isFavorite: boolean;
    hungerGain: number;
    loyaltyGain: number;
    expGain: number;
    leveledUp: boolean;
    newLevel: number;
  } {
    if (!this.ownedPets.has(petId)) {
      return { ok: false, isFavorite: false, hungerGain: 0, loyaltyGain: 0, expGain: 0, leveledUp: false, newLevel: 1 };
    }
    const def = this.getPetDef(petId);
    const st = this.ensurePetState(petId);
    const itemNameLow = item.name.toLowerCase();
    const rawLow = (item.rawName ?? '').toLowerCase();
    const isFavorite = Boolean(
      def?.favFoods?.some((f) => {
        const fl = f.toLowerCase();
        return itemNameLow.includes(fl) || fl.includes(itemNameLow) || (rawLow && rawLow.includes(fl));
      }),
    );
    const tier = Math.max(0, item.rarityTier ?? 0);
    const hungerGain = (isFavorite ? 35 : 18) + tier * 4;
    const loyaltyGain = (isFavorite ? 14 : 6) + tier * 2;
    const expGain = (isFavorite ? 45 : 20) + tier * 12;

    st.hunger = clamp(st.hunger + hungerGain, 0, 100);
    st.loyalty = clamp(st.loyalty + loyaltyGain, 0, 100);
    st.exp += expGain;
    let leveledUp = false;
    while (st.exp >= st.level * 100 && st.level < 30) {
      st.exp -= st.level * 100;
      st.level++;
      leveledUp = true;
      st.maxHp += 22 + Math.round((def?.hpBonus ?? 30) * 0.25);
      st.hp = st.maxHp;
    }

    return {
      ok: true,
      isFavorite,
      hungerGain,
      loyaltyGain,
      expGain,
      leveledUp,
      newLevel: st.level,
    };
  }

  equipPetGear(petId: string, itemId: string | undefined): { ok: boolean; prevEquipId?: string } {
    if (!this.ownedPets.has(petId)) return { ok: false };
    const st = this.ensurePetState(petId);
    const prevEquipId = st.equipId;
    st.equipId = itemId;
    return { ok: true, prevEquipId };
  }

  healPet(
    petId: string,
    mode: 'silver' | 'medicine',
    item?: { id: string; name: string; rarityTier?: number; bonus?: { maxHp?: number } },
  ): { ok: boolean; healedHp: number; costSilver: number } {
    if (!this.ownedPets.has(petId)) return { ok: false, healedHp: 0, costSilver: 0 };
    const st = this.ensurePetState(petId);
    const missing = Math.max(0, st.maxHp - st.hp);
    if (missing <= 0 && st.hunger >= 100) {
      return { ok: false, healedHp: 0, costSilver: 0 };
    }
    if (mode === 'silver') {
      const costSilver = Math.max(20, Math.round(missing * 0.6));
      st.hp = st.maxHp;
      st.loyalty = clamp(st.loyalty + 3, 0, 100);
      return { ok: true, healedHp: missing, costSilver };
    }
    const tier = Math.max(0, item?.rarityTier ?? 0);
    const amount = Math.max(60, (item?.bonus?.maxHp ?? 40) * 3 + tier * 45);
    const before = st.hp;
    st.hp = Math.min(st.maxHp, st.hp + amount);
    st.loyalty = clamp(st.loyalty + 5, 0, 100);
    return { ok: true, healedHp: st.hp - before, costSilver: 0 };
  }

  damagePet(petId: string, amount: number): void {
    if (!this.ownedPets.has(petId)) return;
    const st = this.ensurePetState(petId);
    st.hp = Math.max(0, st.hp - Math.max(0, Math.round(amount)));
  }

  allocateAttr(key: keyof FiveAttributes): boolean {
    if (this.freeAttrPoints <= 0) return false;
    this.freeAttrPoints--;
    this.attrs[key]++;
    return true;
  }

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
    for (const id of this.ownedPets) {
      const st = this.ensurePetState(id);
      st.hp = Math.min(st.maxHp, st.hp + Math.round(st.maxHp * 0.35));
    }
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
    const pet = this.getActivePet();
    const st = pet ? this.petStates[pet.id] : undefined;
    const petAlive = !st || st.hp > 0;
    const petLevelScale = st ? 1 + (st.level - 1) * 0.12 : 1;
    const equipBonusAtk = st?.equipId ? 10 : 0;
    const equipBonusHp = st?.equipId ? 35 : 0;
    return {
      maxHp:
        this.attrs.constitution * 6 +
        this.daoLevels.forest * 25 +
        (pet && petAlive ? Math.round(pet.hpBonus * petLevelScale) + equipBonusHp : 0),
      maxMp: this.daoLevels.yin * 15,
      atk:
        this.attrs.strength * 2 +
        this.daoLevels.fire * 5 +
        this.daoLevels.thunder * 3 +
        (pet && petAlive ? Math.round(pet.atkBonus * petLevelScale) + equipBonusAtk : 0),
      def: this.attrs.constitution * 1 + this.daoLevels.mountain * 3,
      spd:
        Math.floor(this.attrs.agility / 2) +
        this.daoLevels.wind * 2 +
        this.daoLevels.thunder +
        (pet && petAlive ? Math.round(pet.speedBonus / 15) : 0),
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
    this.freeAttrPoints = 3;
    this.virtues = { benevolence: 10, righteousness: 10, etiquette: 10, credibility: 10, wisdom: 5, courage: 10 };
    this.weaponMasteries = { fist: 30, sword: 35, blade: 20, spear: 15, short: 15, music: 10 };
    this.stamina = 100;
    this.mood = 90;
    this.fame = 1;
    this.daoPoints = 5;
    this.daoLevels = { wind: 0, forest: 0, fire: 0, mountain: 0, yin: 0, thunder: 0 };
    this.partyIds.clear();
    this.ownedPets.clear();
    this.activePetId = null;
    this.mountedPetId = null;
    this.petStates = {};
    this.completedBounties.clear();
    this.activeTraitIds = [];
    this.prologueAlly = null;
  }
}

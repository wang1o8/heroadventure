export type EquipSlot = 'weapon' | 'armor' | 'accessory';

export interface StatBonus {
  maxHp?: number;
  maxMp?: number;
  atk?: number;
  def?: number;
  spd?: number;
}

export interface ItemDef {
  id: string;
  name: string;
  type: 'consumable' | 'equipment';
  slot?: EquipSlot;
  rarity: 'common' | 'rare' | 'epic';
  icon: string;
  image?: string;
  desc: string;
  price: number;
  bonus: StatBonus;
}

export interface QuestDef {
  id: string;
  title: string;
  desc: string;
  condition: {
    type: 'talk_npc' | 'win_encounter';
    targetId: string;
  };
  rewardExp: number;
  rewardSilver: number;
  rewardItemId?: string;
}

export interface InventoryEntry {
  itemId: string;
  qty: number;
}

export interface SavedPlayerPayload {
  name?: string;
  charId?: string;
  traitName?: string;
  level: number;
  exp: number;
  silver: number;
  baseStats: Required<StatBonus>;
  equipment: Partial<Record<EquipSlot, string>>;
  inventory: InventoryEntry[];
  completedConditions: string[];
  claimedQuests: string[];
  lastMapId?: string;
  lastA?: number;
  lastB?: number;
}

const SAVE_KEY = 'hero_wuxia_save_v1';

export class PlayerState {
  name = 'Vô Danh Thiếu Hiệp';
  charId = '100';
  traitName = 'Kiếm Đạo Kỳ Tài';
  level = 1;
  exp = 0;
  silver = 120;
  baseStats: Required<StatBonus> = {
    maxHp: 220,
    maxMp: 100,
    atk: 42,
    def: 12,
    spd: 14,
  };
  equipment: Partial<Record<EquipSlot, string>> = {
    weapon: 'wpn_qingfeng',
    armor: 'arm_cloth',
  };
  inventory: InventoryEntry[] = [
    { itemId: 'pill_heal_s', qty: 2 },
    { itemId: 'pill_mp_s', qty: 1 },
  ];
  completedConditions = new Set<string>();
  claimedQuests = new Set<string>();
  lastMapId = '1100';
  lastA = 6;
  lastB = 16;

  private itemsById = new Map<string, ItemDef>();
  private quests: QuestDef[] = [];

  init(items: ItemDef[], quests: QuestDef[]): void {
    this.itemsById = new Map(items.map((i) => [i.id, i]));
    this.quests = quests;
    this.load();
  }

  get expToNext(): number {
    return this.level * 120;
  }

  getItem(id: string): ItemDef | undefined {
    return this.itemsById.get(id);
  }

  getAllQuests(): QuestDef[] {
    return this.quests;
  }

  getEffectiveStats(): Required<StatBonus> {
    const out: Required<StatBonus> = { ...this.baseStats };
    for (const itemId of Object.values(this.equipment)) {
      if (!itemId) continue;
      const item = this.itemsById.get(itemId);
      if (!item) continue;
      out.maxHp += item.bonus.maxHp ?? 0;
      out.maxMp += item.bonus.maxMp ?? 0;
      out.atk += item.bonus.atk ?? 0;
      out.def += item.bonus.def ?? 0;
      out.spd += item.bonus.spd ?? 0;
    }
    return out;
  }

  addExp(amount: number): number {
    this.exp += amount;
    let levelsGained = 0;
    while (this.exp >= this.expToNext) {
      this.exp -= this.expToNext;
      this.level++;
      levelsGained++;
      this.baseStats.maxHp += 25;
      this.baseStats.maxMp += 10;
      this.baseStats.atk += 5;
      this.baseStats.def += 2;
      this.baseStats.spd += 1;
    }
    this.save();
    return levelsGained;
  }

  addSilver(amount: number): void {
    this.silver = Math.max(0, this.silver + amount);
    this.save();
  }

  addItem(itemId: string, qty = 1): void {
    const existing = this.inventory.find((e) => e.itemId === itemId);
    if (existing) existing.qty += qty;
    else this.inventory.push({ itemId, qty });
    this.save();
  }

  useConsumable(itemId: string): boolean {
    const item = this.itemsById.get(itemId);
    if (!item || item.type !== 'consumable') return false;
    const entry = this.inventory.find((e) => e.itemId === itemId);
    if (!entry || entry.qty <= 0) return false;

    this.baseStats.maxHp += item.bonus.maxHp ?? 0;
    this.baseStats.maxMp += item.bonus.maxMp ?? 0;
    this.baseStats.atk += item.bonus.atk ?? 0;
    this.baseStats.def += item.bonus.def ?? 0;
    this.baseStats.spd += item.bonus.spd ?? 0;

    entry.qty--;
    if (entry.qty <= 0) {
      this.inventory = this.inventory.filter((e) => e.itemId !== itemId);
    }
    this.save();
    return true;
  }

  equipItem(itemId: string): boolean {
    const item = this.itemsById.get(itemId);
    if (!item || item.type !== 'equipment' || !item.slot) return false;
    const entry = this.inventory.find((e) => e.itemId === itemId);
    if (!entry || entry.qty <= 0) return false;

    // Remove 1 from bag
    entry.qty--;
    if (entry.qty <= 0) {
      this.inventory = this.inventory.filter((e) => e.itemId !== itemId);
    }

    // Return previous equipped item to bag
    const prev = this.equipment[item.slot];
    if (prev) this.addItem(prev, 1);

    this.equipment[item.slot] = itemId;
    this.save();
    return true;
  }

  unequipSlot(slot: EquipSlot): boolean {
    const cur = this.equipment[slot];
    if (!cur) return false;
    delete this.equipment[slot];
    this.addItem(cur, 1);
    this.save();
    return true;
  }

  markCondition(type: 'talk_npc' | 'win_encounter', targetId: string): void {
    const key = `${type}:${targetId}`;
    if (!this.completedConditions.has(key)) {
      this.completedConditions.add(key);
      this.save();
    }
  }

  isQuestReady(quest: QuestDef): boolean {
    if (this.claimedQuests.has(quest.id)) return false;
    const key = `${quest.condition.type}:${quest.condition.targetId}`;
    return this.completedConditions.has(key);
  }

  claimQuest(questId: string): { exp: number; silver: number; itemName?: string; levelsGained: number } | null {
    const q = this.quests.find((x) => x.id === questId);
    if (!q || !this.isQuestReady(q)) return null;
    this.claimedQuests.add(q.id);
    const levelsGained = this.addExp(q.rewardExp);
    this.addSilver(q.rewardSilver);
    let itemName: string | undefined;
    if (q.rewardItemId) {
      this.addItem(q.rewardItemId, 1);
      itemName = this.itemsById.get(q.rewardItemId)?.name;
    }
    this.save();
    return { exp: q.rewardExp, silver: q.rewardSilver, itemName, levelsGained };
  }

  hasSavedGame(): boolean {
    try {
      return localStorage.getItem(SAVE_KEY) !== null;
    } catch {
      return false;
    }
  }

  onSaved?: () => void;

  save(mapId?: string, a?: number, b?: number): void {
    if (mapId) this.lastMapId = mapId;
    if (a !== undefined) this.lastA = Math.round(a);
    if (b !== undefined) this.lastB = Math.round(b);
    try {
      const payload: SavedPlayerPayload = {
        name: this.name,
        charId: this.charId,
        traitName: this.traitName,
        level: this.level,
        exp: this.exp,
        silver: this.silver,
        baseStats: this.baseStats,
        equipment: this.equipment,
        inventory: this.inventory,
        completedConditions: Array.from(this.completedConditions),
        claimedQuests: Array.from(this.claimedQuests),
        lastMapId: this.lastMapId,
        lastA: this.lastA,
        lastB: this.lastB,
      };
      localStorage.setItem(SAVE_KEY, JSON.stringify(payload));
      this.onSaved?.();
    } catch {
      // Ignore storage errors
    }
  }

  load(): boolean {
    try {
      const raw = localStorage.getItem(SAVE_KEY);
      if (!raw) return false;
      const p = JSON.parse(raw) as Partial<SavedPlayerPayload>;
      if (p.name) this.name = p.name;
      if (p.charId) this.charId = p.charId === '126' ? '100' : p.charId;
      if (p.traitName) this.traitName = p.traitName;
      if (typeof p.level === 'number') this.level = p.level;
      if (typeof p.exp === 'number') this.exp = p.exp;
      if (typeof p.silver === 'number') this.silver = p.silver;
      if (p.baseStats) this.baseStats = { ...this.baseStats, ...p.baseStats };
      if (p.equipment) this.equipment = p.equipment;
      if (Array.isArray(p.inventory)) this.inventory = p.inventory;
      if (Array.isArray(p.completedConditions)) this.completedConditions = new Set(p.completedConditions);
      if (Array.isArray(p.claimedQuests)) this.claimedQuests = new Set(p.claimedQuests);
      if (p.lastMapId) this.lastMapId = p.lastMapId;
      if (typeof p.lastA === 'number') this.lastA = p.lastA;
      if (typeof p.lastB === 'number') this.lastB = p.lastB;
      return true;
    } catch {
      return false;
    }
  }

  reset(): void {
    localStorage.removeItem(SAVE_KEY);
    this.name = 'Vô Danh Thiếu Hiệp';
    this.charId = '100';
    this.traitName = 'Kiếm Đạo Kỳ Tài';
    this.level = 1;
    this.exp = 0;
    this.silver = 120;
    this.baseStats = { maxHp: 220, maxMp: 100, atk: 42, def: 12, spd: 14 };
    this.equipment = { weapon: 'wpn_qingfeng', armor: 'arm_cloth' };
    this.inventory = [
      { itemId: 'pill_heal_s', qty: 2 },
      { itemId: 'pill_mp_s', qty: 1 },
    ];
    this.completedConditions.clear();
    this.claimedQuests.clear();
    this.lastMapId = '1100';
    this.lastA = 6;
    this.lastB = 16;
  }
}

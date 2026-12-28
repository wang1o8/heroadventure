export type EquipSlot = 'weapon' | 'armor' | 'accessory';
export type PetEquipSlot = 'pet_weapon' | 'pet_armor' | 'pet_amulet';
export type BagCategory = 'all' | 'equipment' | 'consumable' | 'book' | 'material' | 'map' | 'other';
export type ItemCategory =
  | 'consumable'
  | 'hidden_weapon'
  | 'poison'
  | 'equipment'
  | 'manual'
  | 'pet_gear'
  | 'antique'
  | 'material'
  | 'quest';

export interface StatBonus {
  maxHp?: number;
  maxMp?: number;
  atk?: number;
  def?: number;
  spd?: number;
}

export interface ItemDef {
  id: string;
  uid?: number;
  rawName?: string;
  name: string;
  type: 'consumable' | 'equipment' | 'book' | 'material' | 'map' | 'other';
  category?: BagCategory;
  fullCategory?: ItemCategory;
  slot?: EquipSlot;
  petSlot?: PetEquipSlot;
  rarity: 'common' | 'rare' | 'epic' | 'legendary';
  rarityTier?: number; // 0..4 (Item_0..Item_4)
  icon: string;
  image?: string;
  desc: string;
  price: number;
  bonus: StatBonus;
  stackable?: boolean;
  unitName?: string;
  typeFlags?: number;
  useableInBattle?: boolean;
  useableInRoaming?: boolean;
  favTags?: string[];
  equipBonus?: Record<string, number> | Array<{ k: string; v: number[] | number }>;
  equipRequire?: Record<string, number> | Array<{ k: string; v: number[] | number }>;
  equipBuff?: string[];
  hidWepKungfu?: string;
  consumeEffect?: string[];
  isHiddenWeapon?: boolean;
  isPoison?: boolean;
  isPetGear?: boolean;
  kungfuLearn?: string;
}

export interface RawFullItem {
  id: string | number;
  uid?: number;
  rawName?: string;
  name: string;
  desc?: string;
  type?: string;
  category?: string;
  rarity?: string | number;
  rarityTier?: number;
  price?: number;
  icon?: string;
  image?: string | null;
  stackable?: boolean;
  unitName?: string;
  typeFlags?: number;
  useableInBattle?: boolean;
  useableInRoaming?: boolean;
  bonus?: StatBonus;
  favTags?: string[];
  slot?: string;
  equipBonus?: Record<string, number> | Array<{ k: string; v: number[] | number }>;
  equipRequire?: Record<string, number> | Array<{ k: string; v: number[] | number }>;
  equipBuff?: string[];
  hidWepKungfu?: string;
  consumeEffect?: string[];
  isHiddenWeapon?: boolean;
  isPoison?: boolean;
  kungfuLearn?: string;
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

export interface ConsumedCategoryCounts {
  food: number;
  poison: number;
  wine: number;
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
  consumedCategoryCounts?: ConsumedCategoryCounts;
  hiddenWeaponUses?: number;
}

const SAVE_KEY = 'hero_wuxia_save_v1';

const TIER_TO_RARITY: Array<ItemDef['rarity']> = ['common', 'common', 'rare', 'epic', 'legendary'];

function classifyFullCategory(raw: RawFullItem, isPetGear: boolean, bagCat: BagCategory): ItemCategory {
  if (raw.isHiddenWeapon || raw.hidWepKungfu) return 'hidden_weapon';
  if (raw.isPoison) return 'poison';
  if (isPetGear) return 'pet_gear';
  if (raw.kungfuLearn || bagCat === 'book') return 'manual';
  if (bagCat === 'equipment') return 'equipment';
  if (bagCat === 'consumable') return 'consumable';
  if (bagCat === 'material') return 'material';
  const tags = raw.favTags ?? [];
  if (tags.some((t) => /cổ vật|thư họa|bảo vật|kỳ trân|trang sức|đồ cổ/i.test(t)) || /cổ|ngọc|tranh|đỉnh|lư|bảo/i.test(raw.name)) {
    return 'antique';
  }
  if (bagCat === 'map' || /lệnh|thư|tin|bản đồ|chìa|tín vật/i.test(raw.name)) {
    return 'quest';
  }
  return 'antique';
}

export function normalizeEquipBonusToStatBonus(
  rawBonus: StatBonus | undefined,
  equipBonus: Record<string, number> | Array<{ k: string; v: number[] | number }> | undefined,
  tier: number,
  isEquip: boolean,
  isCons: boolean,
  slot: EquipSlot | undefined,
): StatBonus {
  if (rawBonus && (rawBonus.maxHp || rawBonus.maxMp || rawBonus.atk || rawBonus.def || rawBonus.spd)) {
    return { ...rawBonus };
  }
  if (Array.isArray(equipBonus) && equipBonus.length > 0) {
    const out: StatBonus = {};
    for (const entry of equipBonus) {
      if (!entry || typeof entry.k !== 'string') continue;
      const val = Array.isArray(entry.v) ? Number(entry.v[0] ?? 0) : Number(entry.v ?? 0);
      if (!Number.isFinite(val) || val === 0) continue;
      if (entry.k === 'hp' || entry.k === 'maxHp') out.maxHp = (out.maxHp ?? 0) + val;
      else if (entry.k === 'mp' || entry.k === 'maxMp') out.maxMp = (out.maxMp ?? 0) + val;
      else if (entry.k === 'atk') out.atk = (out.atk ?? 0) + val;
      else if (entry.k === 'def') out.def = (out.def ?? 0) + val;
      else if (entry.k === 'spd') out.spd = (out.spd ?? 0) + val;
    }
    if (out.maxHp || out.maxMp || out.atk || out.def || out.spd) return out;
  } else if (equipBonus && !Array.isArray(equipBonus) && Object.keys(equipBonus).length > 0) {
    const out: StatBonus = {};
    if (equipBonus['hp'] || equipBonus['maxHp']) out.maxHp = equipBonus['maxHp'] ?? equipBonus['hp'];
    if (equipBonus['mp'] || equipBonus['maxMp']) out.maxMp = equipBonus['maxMp'] ?? equipBonus['mp'];
    if (equipBonus['atk']) out.atk = equipBonus['atk'];
    if (equipBonus['def']) out.def = equipBonus['def'];
    if (equipBonus['spd']) out.spd = equipBonus['spd'];
    if (out.maxHp || out.maxMp || out.atk || out.def || out.spd) return out;
  }
  const scale = tier + 1;
  if (isEquip) {
    if (slot === 'weapon') return { atk: 4 * scale, spd: tier >= 2 ? 1 : 0 };
    if (slot === 'armor') return { def: 3 * scale, maxHp: 18 * scale };
    return { maxMp: 12 * scale, spd: scale, atk: tier };
  }
  if (isCons) {
    return { maxHp: 8 * scale, maxMp: 5 * scale };
  }
  return {};
}

export class PlayerState {
  name = 'Vô Danh Thiếu Hiệp';
  charId = '100';
  traitName = 'Kiếm Đạo Kỳ Tài';
  level = 1;
  exp = 0;
  silver = 360;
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
    { itemId: 'pill_heal_s', qty: 3 },
    { itemId: 'pill_mp_s', qty: 2 },
  ];
  completedConditions = new Set<string>();
  claimedQuests = new Set<string>();
  lastMapId = '1100';
  lastA = 6;
  lastB = 16;
  consumedCategoryCounts: ConsumedCategoryCounts = { food: 0, poison: 0, wine: 0 };
  hiddenWeaponUses = 0;

  private itemsById = new Map<string, ItemDef>();
  private itemsByRawName = new Map<string, ItemDef>();
  private quests: QuestDef[] = [];
  private catalogLoaded = false;

  onLevelUp?: (levelsGained: number) => void;
  onSaved?: () => void;

  init(items: ItemDef[], quests: QuestDef[]): void {
    for (const i of items) {
      const normalized: ItemDef = {
        ...i,
        category: i.category ?? (i.type === 'equipment' ? 'equipment' : i.type === 'consumable' ? 'consumable' : 'other'),
        rarityTier: i.rarityTier ?? (i.rarity === 'legendary' ? 4 : i.rarity === 'epic' ? 3 : i.rarity === 'rare' ? 2 : 1),
      };
      this.itemsById.set(normalized.id, normalized);
      if (normalized.rawName) this.itemsByRawName.set(normalized.rawName, normalized);
      this.itemsByRawName.set(normalized.name, normalized);
    }
    this.quests = quests;
    this.load();
  }

  async loadItemCatalog(url = './data/items_full.json'): Promise<ItemDef[]> {
    if (this.catalogLoaded && this.itemsById.size >= 2000) {
      return this.getAllItems();
    }
    try {
      const res = await fetch(url);
      if (!res.ok) return this.getAllItems();
      const rawList = (await res.json()) as RawFullItem[];
      if (Array.isArray(rawList)) {
        this.registerFullItems(rawList);
        this.catalogLoaded = true;
      }
    } catch {
      // Fallback to already registered items (e.g., offline or unit test environment)
    }
    return this.getAllItems();
  }

  registerFullItems(rawList: RawFullItem[]): void {
    for (const raw of rawList) {
      const id = String(raw.id);
      const tier = Math.max(
        0,
        Math.min(
          4,
          typeof raw.rarityTier === 'number'
            ? raw.rarityTier
            : typeof raw.rarity === 'number'
              ? raw.rarity
              : raw.rarity === 'legendary'
                ? 4
                : raw.rarity === 'epic'
                  ? 3
                  : raw.rarity === 'rare'
                    ? 2
                    : 1,
        ),
      );
      const isPetGear =
        raw.slot === 'pet_weapon' ||
        raw.slot === 'pet_armor' ||
        raw.slot === 'pet_amulet';
      const petSlot: PetEquipSlot | undefined = isPetGear ? (raw.slot as PetEquipSlot) : undefined;
      const heroSlot: EquipSlot | undefined =
        raw.slot === 'weapon' || raw.slot === 'armor' || raw.slot === 'accessory'
          ? raw.slot
          : undefined;

      const rawType = raw.type ?? 'other';
      const bagCat: BagCategory =
        raw.category === 'equipment' ||
        raw.category === 'consumable' ||
        raw.category === 'book' ||
        raw.category === 'material' ||
        raw.category === 'map' ||
        raw.category === 'other'
          ? raw.category
          : rawType === 'equipment' || rawType === 'consumable' || rawType === 'book' || rawType === 'material' || rawType === 'map'
            ? rawType
            : 'other';

      const isEquip = bagCat === 'equipment' && !isPetGear;
      const isCons = bagCat === 'consumable';
      const inferredSlot: EquipSlot | undefined =
        heroSlot ??
        (isEquip
          ? /giáp|áo|y |bào|khải|cẩm|khố/i.test(raw.name)
            ? 'armor'
            : /ngọc|hương|nhẫn|bội|phù|vòng|trâm|túi|chuỗi/i.test(raw.name)
              ? 'accessory'
              : 'weapon'
          : undefined);

      const fullCategory = classifyFullCategory(raw, isPetGear, bagCat);
      const normalizedType: ItemDef['type'] =
        bagCat === 'equipment'
          ? 'equipment'
          : bagCat === 'consumable'
            ? 'consumable'
            : bagCat === 'book'
              ? 'book'
              : bagCat === 'material'
                ? 'material'
                : bagCat === 'map'
                  ? 'map'
                  : 'other';

      const item: ItemDef = {
        id,
        uid: raw.uid,
        rawName: raw.rawName,
        name: raw.name,
        type: normalizedType,
        category: bagCat,
        fullCategory,
        slot: inferredSlot,
        petSlot,
        rarity: TIER_TO_RARITY[tier] ?? 'common',
        rarityTier: tier,
        icon: raw.icon ?? '📦',
        image: raw.image ?? undefined,
        desc: raw.desc || 'Vật phẩm giang hồ.',
        price: Math.max(5, raw.price ?? 50),
        bonus: normalizeEquipBonusToStatBonus(raw.bonus, raw.equipBonus, tier, isEquip, isCons, inferredSlot),
        stackable: raw.stackable,
        unitName: raw.unitName,
        typeFlags: raw.typeFlags,
        useableInBattle: raw.useableInBattle,
        useableInRoaming: raw.useableInRoaming,
        favTags: raw.favTags,
        equipBonus: raw.equipBonus,
        equipRequire: raw.equipRequire,
        equipBuff: raw.equipBuff,
        hidWepKungfu: raw.hidWepKungfu,
        consumeEffect: raw.consumeEffect,
        isHiddenWeapon: Boolean(raw.isHiddenWeapon || raw.hidWepKungfu),
        isPoison: Boolean(raw.isPoison),
        isPetGear,
        kungfuLearn: raw.kungfuLearn,
      };

      // Full item catalog overwrites sparse handbook stub if present, while preserving starter string IDs like wpn_qingfeng
      this.itemsById.set(id, item);
      if (raw.rawName) this.itemsByRawName.set(raw.rawName, item);
      this.itemsByRawName.set(raw.name, item);
    }
  }

  registerHandbookItems(hbItems: Array<{ id: number; name: string; image: string | null; price: number; desc: string; rarity?: number; category?: string }>): void {
    for (const h of hbItems) {
      const id = String(h.id);
      if (this.itemsById.has(id)) continue;
      const tier = Math.max(0, Math.min(4, h.rarity ?? 0));
      const cat = (h.category as BagCategory) || 'other';
      const isEquip = cat === 'equipment';
      const isCons = cat === 'consumable';
      const lower = h.name.toLowerCase();
      let slot: EquipSlot | undefined;
      if (isEquip) {
        if (/giáp|áo|y |bào|khải|cẩm|khố/.test(lower)) slot = 'armor';
        else if (/ngọc|hương|nhẫn|bội|phù|vòng|trâm|túi|chuỗi/.test(lower)) slot = 'accessory';
        else slot = 'weapon';
      }
      const scale = tier + 1;
      const bonus: StatBonus = isEquip
        ? slot === 'weapon'
          ? { atk: 4 * scale, spd: tier >= 2 ? 1 : 0 }
          : slot === 'armor'
            ? { def: 3 * scale, maxHp: 18 * scale }
            : { maxMp: 12 * scale, spd: scale, atk: tier }
        : isCons
          ? { maxHp: 8 * scale, maxMp: 5 * scale }
          : {};
      const item: ItemDef = {
        id,
        name: h.name,
        type: isEquip ? 'equipment' : isCons ? 'consumable' : (cat === 'book' || cat === 'material' || cat === 'map' ? cat : 'other'),
        category: cat,
        fullCategory: isEquip ? 'equipment' : isCons ? 'consumable' : cat === 'book' ? 'manual' : cat === 'material' ? 'material' : 'antique',
        slot,
        rarity: TIER_TO_RARITY[tier] ?? 'common',
        rarityTier: tier,
        icon: '📦',
        image: h.image ?? undefined,
        desc: h.desc || 'Vật phẩm giang hồ.',
        price: Math.max(15, h.price || 50),
        bonus,
      };
      this.itemsById.set(id, item);
      this.itemsByRawName.set(item.name, item);
    }
  }

  get expToNext(): number {
    return this.level * 120;
  }

  getItem(id: string): ItemDef | undefined {
    return this.itemsById.get(id) ?? this.itemsByRawName.get(id);
  }

  getItemByRawName(rawOrName: string): ItemDef | undefined {
    return this.itemsByRawName.get(rawOrName) ?? this.itemsById.get(rawOrName);
  }

  getAllItems(): ItemDef[] {
    return Array.from(this.itemsById.values());
  }

  getItemsByCategory(category: ItemCategory | BagCategory): ItemDef[] {
    if (category === 'all') return this.getAllItems();
    return this.getAllItems().filter(
      (it) => it.fullCategory === category || it.category === category || it.type === category,
    );
  }

  getItemsByRarity(tier: number): ItemDef[] {
    return this.getAllItems().filter((it) => (it.rarityTier ?? 0) === tier);
  }

  getItemsMatchingFavTag(favTag: string): ItemDef[] {
    if (!favTag) return [];
    const low = favTag.toLowerCase();
    return this.getAllItems().filter(
      (it) =>
        it.favTags?.some((t) => t === favTag || t.toLowerCase() === low) ||
        it.name.toLowerCase().includes(low),
    );
  }

  rollRarityLoot(options?: {
    minTier?: number;
    maxTier?: number;
    category?: ItemCategory | BagCategory;
    count?: number;
    rng?: () => number;
  }): ItemDef[] {
    const minTier = options?.minTier ?? 0;
    const maxTier = options?.maxTier ?? 4;
    const count = Math.max(1, options?.count ?? 1);
    const rng = options?.rng ?? Math.random;
    let pool = options?.category ? this.getItemsByCategory(options.category) : this.getAllItems();
    pool = pool.filter((it) => {
      const t = it.rarityTier ?? 0;
      return t >= minTier && t <= maxTier && it.price > 0;
    });
    if (pool.length === 0) pool = this.getAllItems();
    if (pool.length === 0) return [];

    // Weight lower tiers higher than legendary unless minTier forces high tier
    const tierWeights = [40, 32, 18, 8, 2];
    const out: ItemDef[] = [];
    for (let i = 0; i < count; i++) {
      let totalW = 0;
      for (const it of pool) {
        totalW += tierWeights[Math.max(0, Math.min(4, it.rarityTier ?? 0))];
      }
      let roll = rng() * totalW;
      let picked = pool[0];
      for (const it of pool) {
        roll -= tierWeights[Math.max(0, Math.min(4, it.rarityTier ?? 0))];
        if (roll <= 0) {
          picked = it;
          break;
        }
      }
      out.push(picked);
    }
    return out;
  }

  getItemQty(itemId: string): number {
    return this.inventory.find((e) => e.itemId === itemId)?.qty ?? 0;
  }

  hasItem(itemId: string, minQty = 1): boolean {
    return this.getItemQty(itemId) >= minQty;
  }

  getPoisonItems(): Array<{ item: ItemDef; qty: number }> {
    const out: Array<{ item: ItemDef; qty: number }> = [];
    for (const entry of this.inventory) {
      const item = this.getItem(entry.itemId);
      if (!item || entry.qty <= 0) continue;
      if (item.isPoison || item.fullCategory === 'poison') {
        out.push({ item, qty: entry.qty });
      }
    }
    return out;
  }

  getHiddenWeapons(): Array<{ item: ItemDef; qty: number }> {
    const out: Array<{ item: ItemDef; qty: number }> = [];
    for (const entry of this.inventory) {
      const item = this.getItem(entry.itemId);
      if (!item || entry.qty <= 0) continue;
      if (item.isHiddenWeapon || item.fullCategory === 'hidden_weapon' || Boolean(item.hidWepKungfu)) {
        out.push({ item, qty: entry.qty });
      }
    }
    return out;
  }

  getPetGearItems(): Array<{ item: ItemDef; qty: number }> {
    const out: Array<{ item: ItemDef; qty: number }> = [];
    for (const entry of this.inventory) {
      const item = this.getItem(entry.itemId);
      if (!item || entry.qty <= 0) continue;
      if (item.isPetGear || item.fullCategory === 'pet_gear' || Boolean(item.petSlot)) {
        out.push({ item, qty: entry.qty });
      }
    }
    return out;
  }

  findBagItemsByTag(tag: string): Array<{ item: ItemDef; qty: number }> {
    const low = tag.toLowerCase();
    const out: Array<{ item: ItemDef; qty: number }> = [];
    for (const entry of this.inventory) {
      const item = this.getItem(entry.itemId);
      if (!item || entry.qty <= 0) continue;
      if (
        item.favTags?.some((t) => t === tag || t.toLowerCase() === low) ||
        item.rawName === tag ||
        item.name.toLowerCase().includes(low)
      ) {
        out.push({ item, qty: entry.qty });
      }
    }
    return out;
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
    if (levelsGained > 0) this.onLevelUp?.(levelsGained);
    this.save();
    return levelsGained;
  }

  addSilver(amount: number): void {
    this.silver = Math.max(0, this.silver + amount);
    this.save();
  }

  addItem(itemId: string, qty = 1): void {
    if (qty <= 0) return;
    const resolved = this.getItem(itemId);
    const key = resolved?.id ?? itemId;
    const existing = this.inventory.find((e) => e.itemId === key);
    if (existing) existing.qty += qty;
    else this.inventory.push({ itemId: key, qty });
    this.save();
  }

  removeItem(itemId: string, qty = 1): boolean {
    if (qty <= 0) return true;
    const resolved = this.getItem(itemId);
    const entry = this.inventory.find((e) => e.itemId === itemId || (resolved && e.itemId === resolved.id));
    if (!entry || entry.qty < qty) return false;
    entry.qty -= qty;
    if (entry.qty <= 0) {
      this.inventory = this.inventory.filter((e) => e !== entry);
    }
    this.save();
    return true;
  }

  sellItem(itemId: string): { sold: boolean; gain: number; name: string } {
    const item = this.getItem(itemId);
    if (!item) return { sold: false, gain: 0, name: '' };
    if (!this.removeItem(item.id, 1)) return { sold: false, gain: 0, name: item.name };
    const gain = Math.max(5, Math.round(item.price * 0.6));
    this.addSilver(gain);
    return { sold: true, gain, name: item.name };
  }

  recordConsumedItem(itemOrId: string | ItemDef | RawFullItem, qty = 1): void {
    const count = Math.max(1, Math.floor(Number.isFinite(qty) ? qty : 1));
    const item =
      typeof itemOrId === 'string'
        ? (this.getItem(itemOrId) ?? this.getItemByRawName(itemOrId))
        : itemOrId;
    if (!item) return;

    const isHidden = Boolean(item.isHiddenWeapon || item.hidWepKungfu);
    if (isHidden) {
      this.hiddenWeaponUses += count;
    }

    const tier =
      typeof item.rarityTier === 'number'
        ? item.rarityTier
        : typeof item.rarity === 'number'
          ? item.rarity
          : item.rarity === 'legendary'
            ? 4
            : item.rarity === 'epic'
              ? 3
              : item.rarity === 'rare'
                ? 2
                : 0;
    if (tier < 2) {
      if (isHidden) this.save();
      return;
    }

    const tags = item.favTags ?? [];
    const isPoison = Boolean(item.isPoison) || tags.includes('Độc vật') || tags.includes('Độc dược');
    const isWine = tags.includes('Rượu');
    const isFood = tags.includes('Lương thực');

    if (isPoison) this.consumedCategoryCounts.poison += count;
    else if (isWine) this.consumedCategoryCounts.wine += count;
    else if (isFood) this.consumedCategoryCounts.food += count;

    if (isHidden || isPoison || isWine || isFood) {
      this.save();
    }
  }

  useConsumable(itemId: string): boolean {
    const item = this.getItem(itemId);
    if (!item || item.type !== 'consumable') return false;
    if (item.useableInRoaming === false || item.isHiddenWeapon || item.isPoison) return false;
    if (!this.removeItem(item.id, 1)) return false;

    this.recordConsumedItem(item, 1);

    this.baseStats.maxHp += item.bonus.maxHp ?? 0;
    this.baseStats.maxMp += item.bonus.maxMp ?? 0;
    this.baseStats.atk += item.bonus.atk ?? 0;
    this.baseStats.def += item.bonus.def ?? 0;
    this.baseStats.spd += item.bonus.spd ?? 0;

    this.save();
    return true;
  }

  canEquipItem(itemId: string, heroStats?: Record<string, number>): { ok: boolean; missing: string[] } {
    const item = this.getItem(itemId);
    if (!item || item.type !== 'equipment' || !item.slot || item.isPetGear) {
      return { ok: false, missing: ['Không phải trang bị hợp lệ'] };
    }
    if (!heroStats || !item.equipRequire) return { ok: true, missing: [] };
    const labels: Record<string, string> = {
      STR: 'Tý Lực',
      CON: 'Thể Chất',
      DEX: 'Mẫn Tiệp',
      INT: 'Ngộ Tính',
      LUK: 'Phúc Duyên',
      FIST: 'Quyền chưởng',
      SWD: 'Ngự kiếm',
      BLD: 'Sái đao',
      LW: 'Trường binh',
      SW: 'Đoản binh',
      'Nhạc khí': 'Âm luật',
    };
    const entries: Array<[string, number]> = Array.isArray(item.equipRequire)
      ? item.equipRequire
          .filter((r) => r && typeof r.k === 'string')
          .map((r) => [r.k, Array.isArray(r.v) ? Number(r.v[0] ?? 0) : Number(r.v ?? 0)])
      : Object.entries(item.equipRequire);
    const missing: string[] = [];
    for (const [key, reqVal] of entries) {
      if (!Number.isFinite(reqVal) || reqVal <= 0) continue;
      const actual = heroStats[key] ?? 0;
      if (actual < reqVal) {
        missing.push(`${labels[key] ?? key} ${actual} (cần ≥ ${reqVal})`);
      }
    }
    return { ok: missing.length === 0, missing };
  }

  equipItem(itemId: string, heroStats?: Record<string, number>): boolean {
    const item = this.getItem(itemId);
    if (!item || item.type !== 'equipment' || !item.slot || item.isPetGear) return false;
    if (heroStats && !this.canEquipItem(item.id, heroStats).ok) return false;
    if (!this.removeItem(item.id, 1)) return false;

    const prev = this.equipment[item.slot];
    if (prev) this.addItem(prev, 1);

    this.equipment[item.slot] = item.id;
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

  sortInventory(): void {
    this.inventory.sort((a, b) => {
      const ia = this.itemsById.get(a.itemId);
      const ib = this.itemsById.get(b.itemId);
      const ra = ia?.rarityTier ?? 0;
      const rb = ib?.rarityTier ?? 0;
      if (rb !== ra) return rb - ra;
      return (ia?.name ?? a.itemId).localeCompare(ib?.name ?? b.itemId, 'vi');
    });
    this.save();
  }

  markCondition(type: 'talk_npc' | 'win_encounter', targetId: string): void {
    const key = `${type}:${targetId}`;
    if (!this.completedConditions.has(key)) {
      this.completedConditions.add(key);
      this.save();
    }
  }

  // Persist the player's choice alongside the other condition keys in both save formats.
  isQuestAccepted(id: string): boolean {
    return this.completedConditions.has('accept_quest:' + id) && !this.claimedQuests.has(id);
  }

  acceptQuest(id: string): boolean {
    if (!this.quests.some(q => q.id === id) || this.claimedQuests.has(id) || this.isQuestAccepted(id)) return false;
    this.completedConditions.add('accept_quest:' + id);
    this.save();
    return true;
  }

  isQuestReady(quest: QuestDef): boolean {
    if (!this.isQuestAccepted(quest.id)) return false;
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
        consumedCategoryCounts: { ...this.consumedCategoryCounts },
        hiddenWeaponUses: this.hiddenWeaponUses,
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
      const parsed: unknown = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return false;
      const p = parsed as Partial<SavedPlayerPayload>;
      if (typeof p.name === 'string' && p.name) this.name = p.name;
      if (typeof p.charId === 'string' && p.charId) this.charId = p.charId === '126' ? '100' : p.charId;
      if (typeof p.traitName === 'string') this.traitName = p.traitName;
      if (typeof p.level === 'number' && Number.isFinite(p.level) && p.level >= 1) this.level = Math.floor(p.level);
      if (typeof p.exp === 'number' && Number.isFinite(p.exp) && p.exp >= 0) this.exp = p.exp;
      if (typeof p.silver === 'number' && Number.isFinite(p.silver) && p.silver >= 0) this.silver = p.silver;
      if (p.baseStats && typeof p.baseStats === 'object' && !Array.isArray(p.baseStats)) {
        const bs = p.baseStats as Partial<Required<StatBonus>>;
        this.baseStats = {
          maxHp: typeof bs.maxHp === 'number' && Number.isFinite(bs.maxHp) ? bs.maxHp : this.baseStats.maxHp,
          maxMp: typeof bs.maxMp === 'number' && Number.isFinite(bs.maxMp) ? bs.maxMp : this.baseStats.maxMp,
          atk: typeof bs.atk === 'number' && Number.isFinite(bs.atk) ? bs.atk : this.baseStats.atk,
          def: typeof bs.def === 'number' && Number.isFinite(bs.def) ? bs.def : this.baseStats.def,
          spd: typeof bs.spd === 'number' && Number.isFinite(bs.spd) ? bs.spd : this.baseStats.spd,
        };
      }
      if (p.equipment && typeof p.equipment === 'object' && !Array.isArray(p.equipment)) {
        const eq: Partial<Record<EquipSlot, string>> = {};
        if (typeof p.equipment.weapon === 'string') eq.weapon = p.equipment.weapon;
        if (typeof p.equipment.armor === 'string') eq.armor = p.equipment.armor;
        if (typeof p.equipment.accessory === 'string') eq.accessory = p.equipment.accessory;
        this.equipment = eq;
      }
      if (Array.isArray(p.inventory)) {
        this.inventory = p.inventory.filter(
          (e): e is InventoryEntry =>
            Boolean(e) && typeof e === 'object' && typeof e.itemId === 'string' && typeof e.qty === 'number' && Number.isFinite(e.qty) && e.qty > 0,
        );
      }
      if (Array.isArray(p.completedConditions)) {
        this.completedConditions = new Set(p.completedConditions.filter((x): x is string => typeof x === 'string'));
      }
      if (Array.isArray(p.claimedQuests)) {
        this.claimedQuests = new Set(p.claimedQuests.filter((x): x is string => typeof x === 'string'));
      }
      if (typeof p.lastMapId === 'string' && p.lastMapId) this.lastMapId = p.lastMapId;
      if (typeof p.lastA === 'number' && Number.isFinite(p.lastA)) this.lastA = p.lastA;
      if (typeof p.lastB === 'number' && Number.isFinite(p.lastB)) this.lastB = p.lastB;
      if (p.consumedCategoryCounts && typeof p.consumedCategoryCounts === 'object' && !Array.isArray(p.consumedCategoryCounts)) {
        const cc = p.consumedCategoryCounts as Partial<ConsumedCategoryCounts>;
        this.consumedCategoryCounts = {
          food: typeof cc.food === 'number' && Number.isFinite(cc.food) && cc.food >= 0 ? Math.floor(cc.food) : 0,
          poison: typeof cc.poison === 'number' && Number.isFinite(cc.poison) && cc.poison >= 0 ? Math.floor(cc.poison) : 0,
          wine: typeof cc.wine === 'number' && Number.isFinite(cc.wine) && cc.wine >= 0 ? Math.floor(cc.wine) : 0,
        };
      } else {
        this.consumedCategoryCounts = { food: 0, poison: 0, wine: 0 };
      }
      if (typeof p.hiddenWeaponUses === 'number' && Number.isFinite(p.hiddenWeaponUses) && p.hiddenWeaponUses >= 0) {
        this.hiddenWeaponUses = Math.floor(p.hiddenWeaponUses);
      } else {
        this.hiddenWeaponUses = 0;
      }
      return true;
    } catch {
      return false;
    }
  }

  reset(): void {
    try {
      localStorage.removeItem(SAVE_KEY);
    } catch {
      // ignore in non-browser test env
    }
    this.name = 'Vô Danh Thiếu Hiệp';
    this.charId = '100';
    this.traitName = 'Kiếm Đạo Kỳ Tài';
    this.level = 1;
    this.exp = 0;
    this.silver = 360;
    this.baseStats = { maxHp: 220, maxMp: 100, atk: 42, def: 12, spd: 14 };
    this.equipment = { weapon: 'wpn_qingfeng', armor: 'arm_cloth' };
    this.inventory = [
      { itemId: 'pill_heal_s', qty: 3 },
      { itemId: 'pill_mp_s', qty: 2 },
    ];
    this.completedConditions.clear();
    this.claimedQuests.clear();
    this.lastMapId = '1100';
    this.lastA = 6;
    this.lastB = 16;
    this.consumedCategoryCounts = { food: 0, poison: 0, wine: 0 };
    this.hiddenWeaponUses = 0;
  }
}

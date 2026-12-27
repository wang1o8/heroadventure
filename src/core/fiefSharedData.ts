export const FIEF_SHARED_STORAGE_KEY = 'hero_wuxia_fief_shared_v1';
export const MAX_SHARED_EQUIP = 8;
export const MAX_SHARED_KUNGFU = 5;
export const MAX_GARRISON_PER_BUILDING = 4;

export interface SharedEquipEntry {
  itemId: string;
  name: string;
  slot?: string;
  rarityTier: number;
  image?: string;
  desc?: string;
  storedAt: string;
}

export interface SharedKungfuEntry {
  kungfuId: string;
  name: string;
  category: string;
  rarity: number;
  level: number;
  icon?: string | null;
  desc?: string;
  storedAt: string;
}

export interface FiefCaretakerState {
  mapId: string;
  chore: 'patrol' | 'clean' | 'herb' | 'smith';
  lastCollectDay: number;
  affection: number;
}

export interface FiefSharedVaultSnapshot {
  version: 1;
  equips: SharedEquipEntry[];
  kungfus: SharedKungfuEntry[];
  garrison: Record<string, string[]>;
  caretakers: Record<string, FiefCaretakerState>;
}

export interface FiefBuildingExtended {
  id: string;
  uid: number;
  buildingType: number;
  toMapId: string;
  levelIds: number[];
  scoreProperty: string;
  scorePer: number;
  scorePrizeIds: number[];
  npcHelperIds: number[];
  buildingSaveId: number;
}

export interface FiefLevelExtended {
  uid: number;
  id: string;
  costMoney: number;
  costItems: string[];
  costNeedNpc: string;
  maxNpcCount: number;
  scorePropertyMax: number;
}

export interface FiefHelperConfig {
  uid: number;
  id: string;
  name: string;
  desc: string;
  npcs: string[];
  gainRatio: number;
  gainNum: number;
}

export interface FiefPrizeConfig {
  uid: number;
  id: string;
  name: string;
  desc: string;
  targetScore: number;
  buff: string;
  buffTarget: number;
}

export interface FiefExtendedConfig {
  buildings: FiefBuildingExtended[];
  levels: FiefLevelExtended[];
  npcHelpers: FiefHelperConfig[];
  scorePrizes: FiefPrizeConfig[];
}

export interface FiefGarrisonEvalResult {
  totalScore: number;
  buildingScores: Record<string, number>;
  activeHelpers: FiefHelperConfig[];
  unlockedPrizes: FiefPrizeConfig[];
}

export const FIEF_CARETAKER_SCENES: Array<{
  mapId: string;
  name: string;
  caretakerName: string;
  role: string;
}> = [
  { mapId: '500', name: 'Vô Danh Gia Viên · Đại Sảnh', caretakerName: 'Quản Gia Lão Trần', role: 'Tổng quản Gia Viên' },
  { mapId: '501', name: 'Trân Bảo Các', caretakerName: 'Giám Bảo Sư Tôn', role: 'Trông coi kho báu & cổ vật' },
  { mapId: '502', name: 'Thiên Công Phường', caretakerName: 'Thợ Rèn Thiết Đản', role: 'Trông coi lò rèn & binh khí' },
  { mapId: '503', name: 'Dược Thiện Phường', caretakerName: 'Dược Đồng Tiểu Lan', role: 'Trông coi luyện đan & bếp' },
  { mapId: '504', name: 'Hoa Thanh Tuyền', caretakerName: 'Thị Nữ Thanh Thủy', role: 'Trông coi suối khoáng dưỡng sinh' },
  { mapId: '505', name: 'Ngộ Đạo Bi', caretakerName: 'Thủ Bi Lão Nhân', role: 'Bảo vệ bia đá võ học' },
  { mapId: '506', name: 'Hậu Sơn Linh Địa', caretakerName: 'Mục Đồng Tiểu Hổ', role: 'Chăm sóc linh thú & thảo mộc' },
  { mapId: '507', name: 'Chính Phòng', caretakerName: 'Thị Vệ Gia Viên', role: 'Canh giữ Chính Phòng' },
  { mapId: '508', name: 'Vườn Hoa Gia Viên', caretakerName: 'Hoa Nô A Bích', role: 'Chăm hoa & tiếp khách' },
];

export const FIEF_CHORE_OPTIONS: Array<{
  id: FiefCaretakerState['chore'];
  label: string;
  yieldSilver: number;
  desc: string;
}> = [
  { id: 'clean', label: 'Quét dọn trang viên', yieldSilver: 45, desc: 'Giữ gia viên sạch đẹp, +45 Bạc/ngày' },
  { id: 'patrol', label: 'Tuần tra canh gác', yieldSilver: 55, desc: 'Phòng trộm đạo, +55 Bạc/ngày' },
  { id: 'herb', label: 'Trồng & hái dược liệu', yieldSilver: 70, desc: 'Thu hoạch thảo mộc, +70 Bạc/ngày' },
  { id: 'smith', label: 'Tinh luyện khoáng thạch', yieldSilver: 80, desc: 'Gia công khoáng liệu, +80 Bạc/ngày' },
];

export class FiefSharedData {
  equips: SharedEquipEntry[] = [];
  kungfus: SharedKungfuEntry[] = [];
  garrison: Record<string, string[]> = {};
  caretakers: Record<string, FiefCaretakerState> = {};

  constructor(private readonly storageKey = FIEF_SHARED_STORAGE_KEY) {
    this.load();
  }

  load(): void {
    try {
      const raw = localStorage.getItem(this.storageKey);
      if (!raw) return;
      const parsed = JSON.parse(raw) as Partial<FiefSharedVaultSnapshot>;
      if (Array.isArray(parsed.equips)) this.equips = parsed.equips.slice(0, MAX_SHARED_EQUIP);
      if (Array.isArray(parsed.kungfus)) this.kungfus = parsed.kungfus.slice(0, MAX_SHARED_KUNGFU);
      if (parsed.garrison && typeof parsed.garrison === 'object') {
        this.garrison = { ...parsed.garrison };
      }
      if (parsed.caretakers && typeof parsed.caretakers === 'object') {
        this.caretakers = { ...parsed.caretakers };
      }
    } catch {
      // ignore storage errors
    }
  }

  save(): void {
    try {
      const payload: FiefSharedVaultSnapshot = {
        version: 1,
        equips: this.equips.slice(0, MAX_SHARED_EQUIP),
        kungfus: this.kungfus.slice(0, MAX_SHARED_KUNGFU),
        garrison: this.garrison,
        caretakers: this.caretakers,
      };
      localStorage.setItem(this.storageKey, JSON.stringify(payload));
    } catch {
      // ignore storage quota errors
    }
  }

  clear(): void {
    this.equips = [];
    this.kungfus = [];
    this.garrison = {};
    this.caretakers = {};
    try {
      localStorage.removeItem(this.storageKey);
    } catch {
      // ignore
    }
  }

  depositEquip(
    entry: Omit<SharedEquipEntry, 'storedAt'>,
    fiefShared: boolean,
  ): { ok: boolean; reason?: string } {
    if (!fiefShared) {
      return { ok: false, reason: 'Chế độ Gia Viên dùng chung (fiefShared) đang tắt ở lượt chơi này.' };
    }
    if (this.equips.length >= MAX_SHARED_EQUIP) {
      return { ok: false, reason: `Kho trang bị dùng chung đã đầy (tối đa ${MAX_SHARED_EQUIP} món).` };
    }
    this.equips.push({
      ...entry,
      storedAt: new Date().toISOString(),
    });
    this.save();
    return { ok: true };
  }

  withdrawEquip(indexOrItemId: number | string): SharedEquipEntry | null {
    const idx =
      typeof indexOrItemId === 'number'
        ? indexOrItemId
        : this.equips.findIndex((e) => e.itemId === indexOrItemId);
    if (idx < 0 || idx >= this.equips.length) return null;
    const [removed] = this.equips.splice(idx, 1);
    this.save();
    return removed ?? null;
  }

  depositKungfu(
    entry: Omit<SharedKungfuEntry, 'storedAt'>,
    fiefShared: boolean,
  ): { ok: boolean; reason?: string } {
    if (!fiefShared) {
      return { ok: false, reason: 'Chế độ Gia Viên dùng chung (fiefShared) đang tắt ở lượt chơi này.' };
    }
    if (this.kungfus.length >= MAX_SHARED_KUNGFU) {
      return { ok: false, reason: `Tàng Kinh Các dùng chung đã đầy (tối đa ${MAX_SHARED_KUNGFU} bí tịch).` };
    }
    if (this.kungfus.some((k) => k.kungfuId === entry.kungfuId)) {
      return { ok: false, reason: `【${entry.name}】 đã có trong kho dùng chung.` };
    }
    this.kungfus.push({
      ...entry,
      storedAt: new Date().toISOString(),
    });
    this.save();
    return { ok: true };
  }

  withdrawKungfu(indexOrKungfuId: number | string): SharedKungfuEntry | null {
    const idx =
      typeof indexOrKungfuId === 'number'
        ? indexOrKungfuId
        : this.kungfus.findIndex((k) => k.kungfuId === indexOrKungfuId);
    if (idx < 0 || idx >= this.kungfus.length) return null;
    const [removed] = this.kungfus.splice(idx, 1);
    this.save();
    return removed ?? null;
  }

  getBuildingGarrison(buildingId: string): string[] {
    return this.garrison[buildingId] ?? [];
  }

  getAllGarrisonedNpcIds(): string[] {
    const out = new Set<string>();
    for (const ids of Object.values(this.garrison)) {
      for (const id of ids) out.add(id);
    }
    return Array.from(out);
  }

  assignMemberToBuilding(
    buildingId: string,
    npcId: string,
    maxSlots = MAX_GARRISON_PER_BUILDING,
  ): { ok: boolean; reason?: string } {
    for (const [bId, list] of Object.entries(this.garrison)) {
      if (bId !== buildingId && list.includes(npcId)) {
        this.garrison[bId] = list.filter((id) => id !== npcId);
      }
    }
    const cur = this.garrison[buildingId] ?? [];
    if (cur.includes(npcId)) {
      return { ok: false, reason: 'Đồng đội này đã trấn thủ tại đây.' };
    }
    if (cur.length >= maxSlots) {
      return { ok: false, reason: `Công trình chỉ chứa tối đa ${maxSlots} đồng đội trấn thủ.` };
    }
    this.garrison[buildingId] = [...cur, npcId];
    this.save();
    return { ok: true };
  }

  removeMemberFromBuilding(buildingId: string, npcId: string): boolean {
    const cur = this.garrison[buildingId];
    if (!cur || !cur.includes(npcId)) return false;
    this.garrison[buildingId] = cur.filter((id) => id !== npcId);
    this.save();
    return true;
  }

  ensureCaretaker(mapId: string): FiefCaretakerState {
    if (!this.caretakers[mapId]) {
      this.caretakers[mapId] = {
        mapId,
        chore: 'clean',
        lastCollectDay: 0,
        affection: 20,
      };
    }
    return this.caretakers[mapId];
  }

  setCaretakerChore(mapId: string, chore: FiefCaretakerState['chore']): FiefCaretakerState {
    const ct = this.ensureCaretaker(mapId);
    ct.chore = chore;
    this.save();
    return ct;
  }

  collectCaretakerYield(
    mapId: string,
    day: number,
  ): { ok: boolean; silver: number; desc: string } {
    const ct = this.ensureCaretaker(mapId);
    if (ct.lastCollectDay >= day) {
      return { ok: false, silver: 0, desc: 'Hôm nay đã thu sản vật từ quản gia cảnh này rồi.' };
    }
    ct.lastCollectDay = day;
    const choreMeta = FIEF_CHORE_OPTIONS.find((c) => c.id === ct.chore) ?? FIEF_CHORE_OPTIONS[0];
    const bonus = Math.round(ct.affection * 0.4);
    const silver = choreMeta.yieldSilver + bonus;
    this.save();
    return {
      ok: true,
      silver,
      desc: `${choreMeta.label}: +${silver} Bạc (bao gồm +${bonus} Bạc thưởng thân mật)`,
    };
  }

  talkOrGiftCaretaker(mapId: string, deltaAffection = 8): number {
    const ct = this.ensureCaretaker(mapId);
    ct.affection = Math.min(100, ct.affection + deltaAffection);
    this.save();
    return ct.affection;
  }

  evaluateGarrisonBonuses(
    buildingLevels: Record<string, number>,
    fiefExtended: FiefExtendedConfig | null | undefined,
    npcLookup?: (npcId: string) => { rawKey?: string; rawName?: string; name?: string } | undefined,
  ): FiefGarrisonEvalResult {
    const buildingScores: Record<string, number> = {};
    const activeHelpers: FiefHelperConfig[] = [];
    const seenHelperUids = new Set<number>();
    const unlockedPrizes: FiefPrizeConfig[] = [];
    const seenPrizeUids = new Set<number>();

    const allBuildings = fiefExtended?.buildings ?? [];
    const helperMap = new Map<number, FiefHelperConfig>();
    for (const h of fiefExtended?.npcHelpers ?? []) helperMap.set(h.uid, h);
    const prizeMap = new Map<number, FiefPrizeConfig>();
    for (const p of fiefExtended?.scorePrizes ?? []) prizeMap.set(p.uid, p);

    let totalScore = 0;

    // Map fief_1..fief_7 or raw Chinese IDs consistently
    const buildingIdPairs = Object.entries(buildingLevels);
    for (let idx = 0; idx < buildingIdPairs.length; idx++) {
      const [bKey, lv] = buildingIdPairs[idx];
      if (lv <= 0) continue;
      const extB =
        allBuildings.find((b) => b.id === bKey) ??
        (bKey.startsWith('fief_') ? allBuildings[Math.max(0, Number(bKey.slice(5)) - 1)] : undefined);

      const garrisonIds = this.garrison[bKey] ?? [];
      let score = lv * (extB?.scorePer ?? 25) + garrisonIds.length * 15;

      // Resolve garrisoned NPC names/rawKeys for synergy matching (exact + case/whitespace-normalized)
      const garrisonKeys = new Set<string>();
      const addKey = (val?: string) => {
        if (!val) return;
        garrisonKeys.add(val);
        garrisonKeys.add(val.trim().toLowerCase());
      };
      for (const npcId of garrisonIds) {
        addKey(npcId);
        const info = npcLookup?.(npcId);
        if (info?.rawKey) addKey(info.rawKey);
        if (info?.rawName) addKey(info.rawName);
        if (info?.name) addKey(info.name);
      }

      if (extB) {
        for (const hUid of extB.npcHelperIds) {
          const helper = helperMap.get(hUid);
          if (!helper || helper.npcs.length === 0) continue;
          const matched = helper.npcs.every(
            (reqName) => garrisonKeys.has(reqName) || garrisonKeys.has(reqName.trim().toLowerCase()),
          );
          if (matched) {
            score += helper.gainNum + Math.round((score * helper.gainRatio) / 100);
            if (!seenHelperUids.has(helper.uid)) {
              seenHelperUids.add(helper.uid);
              activeHelpers.push(helper);
            }
          }
        }
        for (const pUid of extB.scorePrizeIds) {
          const prize = prizeMap.get(pUid);
          if (prize && score >= prize.targetScore && !seenPrizeUids.has(prize.uid)) {
            seenPrizeUids.add(prize.uid);
            unlockedPrizes.push(prize);
          }
        }
      }

      buildingScores[bKey] = score;
      totalScore += score;
    }

    // Also evaluate any global scorePrizes when building levels exist without explicit mapping
    if (unlockedPrizes.length === 0 && fiefExtended?.scorePrizes) {
      for (const p of fiefExtended.scorePrizes) {
        if (totalScore >= p.targetScore && !seenPrizeUids.has(p.uid)) {
          seenPrizeUids.add(p.uid);
          unlockedPrizes.push(p);
          if (unlockedPrizes.length >= 12) break;
        }
      }
    }

    return {
      totalScore,
      buildingScores,
      activeHelpers,
      unlockedPrizes,
    };
  }
}

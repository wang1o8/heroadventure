import type { ItemDef } from '../core/playerState';

export interface FactionDataEntry {
  uid: number;
  id: string;
  name: string;
  icon: string;
  factionType: number;
  activeElimated: boolean;
  canRestoreRelation: boolean;
  admissionItemId: number;
  bountyOpen: boolean;
  bountyPermit: string;
  jobs: string[];
}

export interface FactionJobEntry {
  jobId: number;
  factionUid: number;
}

export interface FactionGoodEntry {
  id: string;
  faction: string;
  good: string;
  stock: number;
  restock: number;
  currencyType: number; // 0 = Silver, 1 = FTributePoint, 2 = ItemAsCurrency
  itemAsCurrency: number;
  overridePrice: number;
  reqRelation: string;
  isPersonal: boolean;
}

export interface FactionFameLevel {
  id: string;
  name: string;
  min: number;
  max: number;
  color: string;
}

export interface FactionsRichDataset {
  factions: FactionDataEntry[];
  jobs: FactionJobEntry[];
  goods: FactionGoodEntry[];
  fameLevels: FactionFameLevel[];
  tolerances: Array<{ id: string; change: number }>;
}

export interface FactionMission {
  id: string;
  factionId: string;
  title: string;
  desc: string;
  minRank: number;
  rewardTribute: number;
  rewardFame: number;
  rewardSilver: number;
  staminaCost: number;
}

export interface FactionPersistentState {
  joinedFactionId: string | null;
  rank: number;
  tribute: number;
  eliminatedIds: string[];
  missionProgress: Record<string, number>;
  fameByFaction?: Record<string, number>;
}

export const FACTION_RANK_TITLES = [
  'Ngoại Môn Đệ Tử',
  'Nội Môn Đệ Tử',
  'Tinh Anh Đệ Tử',
  'Hộ Pháp Đường Chủ',
  'Trưởng Lão',
  'Chưởng Môn Kế Thừa',
];

let cachedFactions: FactionsRichDataset | null = null;

export async function loadFactionsDataset(): Promise<FactionsRichDataset> {
  if (cachedFactions) return cachedFactions;
  const res = await fetch('./data/systems/factions_rich.json');
  if (!res.ok) throw new Error(`Không tải được factions_rich.json (${res.status})`);
  cachedFactions = (await res.json()) as FactionsRichDataset;
  return cachedFactions;
}

export class FactionManager {
  private dataset: FactionsRichDataset;

  joinedFactionId: string | null = null;
  rank = 0; // 0..5
  tribute = 0; // FTributePoint
  eliminatedIds = new Set<string>();
  missionProgress: Record<string, number> = {};
  fameByFaction: Record<string, number> = {};

  constructor(dataset?: FactionsRichDataset) {
    this.dataset = dataset ?? {
      factions: [],
      jobs: [],
      goods: [],
      fameLevels: [],
      tolerances: [],
    };
  }

  setDataset(dataset: FactionsRichDataset): void {
    this.dataset = dataset;
  }

  getDataset(): FactionsRichDataset {
    return this.dataset;
  }

  getJoinableFactions(): FactionDataEntry[] {
    return this.dataset.factions.filter(
      (f) => f.name && f.name !== 'Không' && f.jobs.length > 0 && f.factionType <= 2,
    );
  }

  getFaction(idOrUid: string | number): FactionDataEntry | undefined {
    const key = String(idOrUid);
    return this.dataset.factions.find((f) => f.id === key || String(f.uid) === key);
  }

  resolveFactionKey(idOrUid: string | number): string {
    const key = String(idOrUid);
    return this.getFaction(key)?.id ?? key;
  }

  getJoinedFaction(): FactionDataEntry | undefined {
    return this.joinedFactionId ? this.getFaction(this.joinedFactionId) : undefined;
  }

  getRankTitle(rank = this.rank): string {
    return FACTION_RANK_TITLES[Math.max(0, Math.min(FACTION_RANK_TITLES.length - 1, rank))];
  }

  getFame(factionId: string): number {
    const key = this.resolveFactionKey(factionId);
    return this.fameByFaction[key] ?? this.fameByFaction[factionId] ?? 0;
  }

  addFame(factionId: string, delta: number): number {
    const key = this.resolveFactionKey(factionId);
    const next = Math.max(-100, Math.min(100, this.getFame(key) + delta));
    this.fameByFaction[key] = next;
    return next;
  }

  getFameRankLabel(factionId: string): FactionFameLevel {
    const val = this.getFame(factionId);
    return (
      this.dataset.fameLevels.find((fl) => val >= fl.min && val <= fl.max) ?? {
        id: 'neutral',
        name: 'Trung lập',
        min: -5,
        max: 5,
        color: 'e8d360',
      }
    );
  }

  joinFaction(
    factionId: string,
    options?: {
      hasAdmissionItem?: (itemId: string) => boolean;
      consumeAdmissionItem?: (itemId: string) => void;
    },
  ): { ok: boolean; message: string } {
    const fac = this.getFaction(factionId);
    if (!fac) return { ok: false, message: 'Không tìm thấy môn phái.' };
    if (this.eliminatedIds.has(fac.id)) {
      return { ok: false, message: `[${fac.name}] đã bị diệt môn, không thể gia nhập.` };
    }
    if (this.joinedFactionId === fac.id) {
      return { ok: false, message: `Bạn đã là đệ tử của [${fac.name}].` };
    }
    if (this.joinedFactionId) {
      return { ok: false, message: `Cần xuất sư hoặc thoái môn khỏi phái hiện tại trước khi bái nhập [${fac.name}].` };
    }
    if (this.getFame(fac.id) < -19) {
      return { ok: false, message: `Quan hệ với [${fac.name}] đang đối địch, không thể bái nhập.` };
    }

    if (fac.admissionItemId > 0 && options?.hasAdmissionItem) {
      const reqId = String(fac.admissionItemId);
      if (options.hasAdmissionItem(reqId)) {
        options.consumeAdmissionItem?.(reqId);
      }
    }

    this.joinedFactionId = fac.id;
    this.rank = 0;
    this.addFame(fac.id, 15);
    this.tribute += 50;
    return {
      ok: true,
      message: `Chính thức gia nhập [${fac.name}] với thân phận ${this.getRankTitle(0)}! (+50 Cống hiến)`,
    };
  }

  getMissionsForJoinedFaction(): FactionMission[] {
    const fac = this.getJoinedFaction();
    if (!fac) return [];
    return [
      {
        id: `${fac.id}_patrol`,
        factionId: fac.id,
        title: `Tuần sơn hộ viện (${fac.name})`,
        desc: 'Tuần tra sơn môn, giữ gìn trật tự và tiếp đón khách vãng lai.',
        minRank: 0,
        rewardTribute: 45,
        rewardFame: 5,
        rewardSilver: 80,
        staminaCost: 8,
      },
      {
        id: `${fac.id}_errand`,
        factionId: fac.id,
        title: `Truyền thư mật tín (${fac.name})`,
        desc: 'Hộ tống mật hàm môn phái đến các phân đà an toàn.',
        minRank: 1,
        rewardTribute: 95,
        rewardFame: 10,
        rewardSilver: 160,
        staminaCost: 12,
      },
      {
        id: `${fac.id}_suppress`,
        factionId: fac.id,
        title: `Tiễu trừ ác tặc (${fac.name})`,
        desc: 'Thay mặt môn phái thanh trừng kẻ gian quấy phá địa bàn.',
        minRank: 2,
        rewardTribute: 180,
        rewardFame: 15,
        rewardSilver: 300,
        staminaCost: 16,
      },
    ];
  }

  completeMission(
    missionId: string,
    spendStamina?: (cost: number) => boolean,
    grantSilver?: (amount: number) => void,
  ): { ok: boolean; tributeEarned: number; message: string } {
    const mission = this.getMissionsForJoinedFaction().find((m) => m.id === missionId);
    if (!mission) return { ok: false, tributeEarned: 0, message: 'Nhiệm vụ môn phái không khả dụng.' };
    if (this.rank < mission.minRank) {
      return {
        ok: false,
        tributeEarned: 0,
        message: `Cần chức vị ${this.getRankTitle(mission.minRank)} để nhận nhiệm vụ này.`,
      };
    }
    if (spendStamina && !spendStamina(mission.staminaCost)) {
      return { ok: false, tributeEarned: 0, message: `Không đủ Thể lực (cần ${mission.staminaCost}).` };
    }

    this.tribute += mission.rewardTribute;
    this.addFame(mission.factionId, mission.rewardFame);
    this.missionProgress[mission.id] = (this.missionProgress[mission.id] ?? 0) + 1;
    grantSilver?.(mission.rewardSilver);

    return {
      ok: true,
      tributeEarned: mission.rewardTribute,
      message: `Hoàn thành [${mission.title}]: +${mission.rewardTribute} Cống hiến, +${mission.rewardSilver} Bạc.`,
    };
  }

  getPromotionCost(nextRank = this.rank + 1): number {
    return [0, 100, 250, 500, 900, 1500][nextRank] ?? 2000;
  }

  promoteRank(): { ok: boolean; newRank: number; message: string } {
    if (!this.joinedFactionId) return { ok: false, newRank: 0, message: 'Chưa gia nhập môn phái.' };
    if (this.rank >= FACTION_RANK_TITLES.length - 1) {
      return { ok: false, newRank: this.rank, message: 'Đã đạt chức vị cao nhất trong môn phái.' };
    }
    const cost = this.getPromotionCost(this.rank + 1);
    if (this.tribute < cost) {
      return { ok: false, newRank: this.rank, message: `Cần ${cost} Điểm Cống Hiến để thăng chức.` };
    }
    this.tribute -= cost;
    this.rank += 1;
    this.addFame(this.joinedFactionId, 10);
    return {
      ok: true,
      newRank: this.rank,
      message: `Thăng chức thành công lên [${this.getRankTitle(this.rank)}]!`,
    };
  }

  graduateFaction(): { ok: boolean; message: string } {
    const fac = this.getJoinedFaction();
    if (!fac) return { ok: false, message: 'Hiện không ở trong môn phái nào.' };
    if (this.rank < 2) {
      return { ok: false, message: 'Cần tối thiểu chức vị Tinh Anh Đệ Tử (cấp 2) mới đủ tư cách Xuất Sư.' };
    }
    this.addFame(fac.id, 20);
    this.joinedFactionId = null;
    this.rank = 0;
    return {
      ok: true,
      message: `Bạn đã bái biệt sư môn [${fac.name}] xuất sư du lịch giang hồ, giữ nguyên hảo cảm sư môn!`,
    };
  }

  leaveFaction(betray = false): { ok: boolean; message: string } {
    const fac = this.getJoinedFaction();
    if (!fac) return { ok: false, message: 'Hiện không ở trong môn phái nào.' };
    this.joinedFactionId = null;
    this.rank = 0;
    if (betray) {
      this.tribute = 0;
      this.addFame(fac.id, -40);
      return {
        ok: true,
        message: `Bạn đã bội phản rời khỏi [${fac.name}]! Danh tiếng với sư môn giảm mạnh.`,
      };
    }
    return {
      ok: true,
      message: `Bạn đã thoái môn rời khỏi [${fac.name}].`,
    };
  }

  destroyFaction(factionId: string): { ok: boolean; message: string } {
    const fac = this.getFaction(factionId);
    if (!fac) return { ok: false, message: 'Không tìm thấy thế lực.' };
    if (this.eliminatedIds.has(fac.id)) {
      return { ok: false, message: `[${fac.name}] đã bị tiêu diệt trước đó.` };
    }
    this.eliminatedIds.add(fac.id);
    this.fameByFaction[fac.id] = -100;
    if (this.joinedFactionId === fac.id) {
      this.joinedFactionId = null;
      this.rank = 0;
    }
    return {
      ok: true,
      message: `Diệt môn [${fac.name}]! Danh trấn giang hồ, thế lực này vĩnh viễn sụp đổ.`,
    };
  }

  exportState(): FactionPersistentState {
    return {
      joinedFactionId: this.joinedFactionId,
      rank: this.rank,
      tribute: this.tribute,
      eliminatedIds: Array.from(this.eliminatedIds),
      missionProgress: { ...this.missionProgress },
      fameByFaction: { ...this.fameByFaction },
    };
  }

  importState(data?: Partial<FactionPersistentState>): void {
    if (!data) return;
    this.joinedFactionId = data.joinedFactionId ?? null;
    this.rank = data.rank ?? 0;
    this.tribute = data.tribute ?? 0;
    this.eliminatedIds = new Set(data.eliminatedIds ?? []);
    this.missionProgress = { ...(data.missionProgress ?? {}) };
    this.fameByFaction = { ...(data.fameByFaction ?? {}) };
  }
}

export class TradingWithFactionManager {
  private stockLeft = new Map<string, number>();

  getGoodsForFaction(
    factionId: string,
    allGoods: FactionGoodEntry[],
    factionMgr?: FactionManager,
  ): FactionGoodEntry[] {
    const resolved = factionMgr ? factionMgr.resolveFactionKey(factionId) : factionId;
    return allGoods.filter((g) => g.faction === resolved || g.faction === factionId);
  }

  exportState(): Record<string, number> {
    return Object.fromEntries(this.stockLeft.entries());
  }

  importState(data?: Record<string, number>): void {
    this.stockLeft.clear();
    if (!data) return;
    for (const [k, v] of Object.entries(data)) {
      if (typeof v === 'number' && Number.isFinite(v)) this.stockLeft.set(k, v);
    }
  }

  getStock(good: FactionGoodEntry): number {
    return this.stockLeft.get(good.id) ?? good.stock;
  }

  getCost(good: FactionGoodEntry, resolvedItem?: ItemDef): number {
    if (good.overridePrice > 0) return good.overridePrice;
    if (good.currencyType === 1) {
      const tier = resolvedItem?.rarityTier ?? 1;
      return [30, 60, 140, 320, 650][tier] ?? 80;
    }
    return resolvedItem?.price ?? 120;
  }

  purchaseGood(
    good: FactionGoodEntry,
    factionMgr: FactionManager,
    callbacks: {
      resolveItemByName: (rawName: string) => ItemDef | undefined;
      getSilver: () => number;
      deductSilver: (amt: number) => boolean;
      hasItem: (itemId: string, qty: number) => boolean;
      consumeItem: (itemId: string, qty: number) => boolean;
      grantItem: (itemId: string, qty: number) => void;
    },
  ): { ok: boolean; message: string } {
    const curStock = this.getStock(good);
    if (curStock <= 0) return { ok: false, message: `[${good.good}] đã hết hàng trong kỳ.` };

    const item = callbacks.resolveItemByName(good.good);
    const cost = this.getCost(good, item);

    if (good.currencyType === 1) {
      if (factionMgr.tribute < cost) {
        return { ok: false, message: `Cần ${cost} Điểm Cống Hiến để đổi [${good.good}].` };
      }
      factionMgr.tribute -= cost;
    } else if (good.currencyType === 2 && good.itemAsCurrency > 0) {
      const curId = String(good.itemAsCurrency);
      if (!callbacks.hasItem(curId, cost)) {
        return { ok: false, message: `Cần vật phẩm #${curId} x${cost} để đổi [${good.good}].` };
      }
      callbacks.consumeItem(curId, cost);
    } else {
      if (callbacks.getSilver() < cost || !callbacks.deductSilver(cost)) {
        return { ok: false, message: `Không đủ ${cost} Bạc để mua [${good.good}].` };
      }
    }

    this.stockLeft.set(good.id, curStock - 1);
    const grantId = item?.id ?? good.good;
    callbacks.grantItem(grantId, 1);

    const unit =
      good.currencyType === 1
        ? 'Cống hiến'
        : good.currencyType === 2
          ? 'Vật phẩm'
          : 'Bạc';
    return { ok: true, message: `Đã đổi [${item?.name ?? good.good}] (-${cost} ${unit}).` };
  }
}

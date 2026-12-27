export enum BondType {
  Marriage = 0, // Phu Thê (Nguyệt Lão Từ 5016)
  Sworn = 1,    // Kết Bái Huynh Đệ / Tỷ Muội
  Master = 2,   // Sư Đồ
  Retainer = 3, // Chủ Tớ
}

export const BOND_TYPE_LABELS: Record<BondType, string> = {
  [BondType.Marriage]: 'Kết Duyên Phu Thê (Nguyệt Lão Từ)',
  [BondType.Sworn]: 'Kết Bái Huynh Đệ',
  [BondType.Master]: 'Bái Sư / Thu Đồ',
  [BondType.Retainer]: 'Chủ Tớ Khế Ước',
};

export interface SwornWineDef {
  rawName: string;
  itemId: string;
  name: string;
  buffId: string;
  buffName: string;
  buffDesc: string;
}

export interface BondsConfigData {
  swornIncenseId: string; // '15327'
  swornIncenseCosts: number[];
  swornWines: SwornWineDef[];
  swornForbidden: string[];
  bondPotUids: number[];
  bondDeadBuffs: {
    wife: number[];
    husband: number[];
  };
}

export interface BondRecord {
  npcId: string;
  npcName: string;
  bondType: BondType;
  day: number;
  locationMapId?: string;
}

export interface SwornState {
  groupName: string;
  memberIds: string[];
  memberNames: string[];
  wineId?: string;
  wineBuffName?: string;
  day: number;
}

export interface RestoreRelationOption {
  targetId: string;
  targetType: 'npc' | 'faction';
  targetName: string;
  currentValue: number;
  silverCost: number;
  giftItemId?: string;
  giftQty?: number;
  targetValueAfter: number;
}

let cachedBonds: BondsConfigData | null = null;

export async function loadBondsConfig(): Promise<BondsConfigData> {
  if (cachedBonds) return cachedBonds;
  const res = await fetch('./data/systems/bonds.json');
  if (!res.ok) throw new Error(`Không tải được bonds.json (${res.status})`);
  cachedBonds = (await res.json()) as BondsConfigData;
  return cachedBonds;
}

export class UIBonds {
  private config: BondsConfigData;
  bonds: BondRecord[] = [];

  constructor(config?: BondsConfigData) {
    this.config = config ?? {
      swornIncenseId: '15327',
      swornIncenseCosts: [1, 1, 1, 1, 1],
      swornWines: [],
      swornForbidden: [],
      bondPotUids: [],
      bondDeadBuffs: { wife: [], husband: [] },
    };
  }

  setConfig(config: BondsConfigData): void {
    this.config = config;
  }

  getConfig(): BondsConfigData {
    return this.config;
  }

  getBondsByType(type: BondType): BondRecord[] {
    return this.bonds.filter((b) => b.bondType === type);
  }

  hasBond(npcId: string, bondType?: BondType): boolean {
    return this.bonds.some(
      (b) => b.npcId === npcId && (bondType === undefined || b.bondType === bondType),
    );
  }

  canFormBond(
    npcId: string,
    npcName: string,
    bondType: BondType,
    favor: number,
    options?: { isInParty?: boolean; hasRingOrToken?: boolean; day?: number },
  ): { ok: boolean; reason?: string } {
    if (this.hasBond(npcId, bondType)) {
      return { ok: false, reason: `Đã thiết lập quan hệ [${BOND_TYPE_LABELS[bondType]}] với ${npcName}.` };
    }
    const minFavor =
      bondType === BondType.Marriage
        ? 80
        : bondType === BondType.Sworn
          ? 60
          : bondType === BondType.Master
            ? 40
            : 25;

    if (favor < minFavor) {
      return {
        ok: false,
        reason: `Cần hảo cảm đạt tối thiểu ${minFavor} với ${npcName} (hiện tại: ${favor}).`,
      };
    }

    if (bondType === BondType.Sworn && this.config.swornForbidden.includes(npcName)) {
      return { ok: false, reason: `${npcName} là bậc tiền bối/tông sư, không thể kết bái ngang hàng.` };
    }

    void options;
    return { ok: true };
  }

  formBond(
    npcId: string,
    npcName: string,
    bondType: BondType,
    favor: number,
    day = 1,
    locationMapId?: string,
  ): { ok: boolean; record?: BondRecord; message: string } {
    const check = this.canFormBond(npcId, npcName, bondType, favor, { day });
    if (!check.ok) return { ok: false, message: check.reason ?? 'Không đủ điều kiện kết duyên.' };

    const record: BondRecord = { npcId, npcName, bondType, day, locationMapId };
    this.bonds.push(record);

    const extra =
      bondType === BondType.Marriage
        ? 'Nguyệt Lão se duyên thành công tại Nguyệt Lão Từ! Nhận phúc duyên đồng hành.'
        : `Đã kết lập [${BOND_TYPE_LABELS[bondType]}] cùng ${npcName}!`;
    return { ok: true, record, message: extra };
  }

  dissolveBond(npcId: string, bondType: BondType): boolean {
    const before = this.bonds.length;
    this.bonds = this.bonds.filter((b) => !(b.npcId === npcId && b.bondType === bondType));
    return this.bonds.length < before;
  }

  exportState(): Array<{ npcId: string; npcName: string; bondType: number; day: number; locationMapId?: string }> {
    return this.bonds.map((b) => ({
      npcId: b.npcId,
      npcName: b.npcName,
      bondType: b.bondType,
      day: b.day,
      ...(b.locationMapId ? { locationMapId: b.locationMapId } : {}),
    }));
  }

  importState(rows?: Array<{ npcId: string; bondType: number; day: number; npcName?: string; locationMapId?: string }>): void {
    if (!rows) return;
    this.bonds = rows.map((r) => ({
      npcId: r.npcId,
      npcName: r.npcName ?? r.npcId,
      bondType: r.bondType as BondType,
      day: r.day,
      locationMapId: r.locationMapId,
    }));
  }
}

export class SwornManager {
  private config: BondsConfigData;
  sworn: SwornState | null = null;

  constructor(config?: BondsConfigData) {
    this.config = config ?? {
      swornIncenseId: '15327',
      swornIncenseCosts: [1, 1, 1, 1, 1],
      swornWines: [],
      swornForbidden: [],
      bondPotUids: [],
      bondDeadBuffs: { wife: [], husband: [] },
    };
  }

  setConfig(config: BondsConfigData): void {
    this.config = config;
  }

  getWines(): SwornWineDef[] {
    return this.config.swornWines;
  }

  getRequiredIncenseId(): string {
    return this.config.swornIncenseId || '15327';
  }

  getRequiredIncenseQty(memberCount: number): number {
    const idx = Math.max(0, Math.min(this.config.swornIncenseCosts.length - 1, memberCount - 1));
    return this.config.swornIncenseCosts[idx] ?? 1;
  }

  performCeremony(params: {
    groupName: string;
    members: Array<{ id: string; name: string; favor: number }>;
    wineItemId: string;
    day: number;
    hasItem: (itemId: string, qty: number) => boolean;
    consumeItem: (itemId: string, qty: number) => boolean;
    uiBonds?: UIBonds;
  }): { ok: boolean; state?: SwornState; message: string } {
    const { groupName, members, wineItemId, day, hasItem, consumeItem, uiBonds } = params;
    if (members.length === 0 || members.length > 4) {
      return { ok: false, message: 'Cần chọn từ 1 đến 4 đồng đội để làm lễ kết bái.' };
    }

    for (const m of members) {
      if (this.config.swornForbidden.includes(m.name)) {
        return { ok: false, message: `${m.name} thuộc danh sách không thể kết bái.` };
      }
      if (m.favor < 60) {
        return { ok: false, message: `Hảo cảm với ${m.name} cần đạt >= 60 (hiện tại ${m.favor}).` };
      }
    }

    const incenseId = this.getRequiredIncenseId();
    const incenseQty = this.getRequiredIncenseQty(members.length);
    if (!hasItem(incenseId, incenseQty)) {
      return { ok: false, message: `Thiếu Hương Nến Kết Nghĩa (#${incenseId} x${incenseQty}).` };
    }

    const wine = this.config.swornWines.find((w) => w.itemId === wineItemId);
    if (!wine) {
      return { ok: false, message: 'Vui lòng chọn một loại rượu kết nghĩa hợp lệ.' };
    }
    if (!hasItem(wine.itemId, 1)) {
      return { ok: false, message: `Trong túi không có rượu [${wine.name}].` };
    }

    if (!consumeItem(incenseId, incenseQty) || !consumeItem(wine.itemId, 1)) {
      return { ok: false, message: 'Không thể tiêu hao hương và rượu tế lễ.' };
    }

    const cleanName = groupName.trim() || 'Nghĩa Kết Kim Lan';
    this.sworn = {
      groupName: cleanName,
      memberIds: members.map((m) => m.id),
      memberNames: members.map((m) => m.name),
      wineId: wine.itemId,
      wineBuffName: wine.buffName,
      day,
    };

    if (uiBonds) {
      for (const m of members) {
        if (!uiBonds.hasBond(m.id, BondType.Sworn)) {
          uiBonds.formBond(m.id, m.name, BondType.Sworn, m.favor, day);
        }
      }
    }

    return {
      ok: true,
      state: this.sworn,
      message: `Lễ kết bái [${cleanName}] thành công! Uống [${wine.name}], toàn đội nhận hiệu ứng [${wine.buffName}].`,
    };
  }
}

export class UIRestoreRelation {
  computeMediationCost(
    targetType: 'npc' | 'faction',
    currentValue: number,
    eloquenceLevel = 0,
  ): { silverCost: number; targetValueAfter: number } {
    const deficit = Math.max(10, Math.abs(Math.min(0, currentValue)));
    const discount = Math.max(0.55, 1 - eloquenceLevel * 0.08);
    const basePerPoint = targetType === 'faction' ? 45 : 22;
    const silverCost = Math.max(120, Math.round(deficit * basePerPoint * discount));
    const targetValueAfter = targetType === 'faction' ? 0 : Math.max(0, currentValue + 35);
    return { silverCost, targetValueAfter };
  }

  mediate(params: {
    targetId: string;
    targetType: 'npc' | 'faction';
    targetName: string;
    currentValue: number;
    eloquenceLevel?: number;
    getSilver: () => number;
    deductSilver: (amount: number) => boolean;
    applyRelationDelta: (targetId: string, newValue: number) => void;
    consumeGiftItem?: () => boolean;
  }): { ok: boolean; newValue: number; silverSpent: number; message: string } {
    if (params.currentValue >= 0) {
      return {
        ok: false,
        newValue: params.currentValue,
        silverSpent: 0,
        message: `Quan hệ với ${params.targetName} hiện không bị thù địch (${params.currentValue}).`,
      };
    }

    const { silverCost, targetValueAfter } = this.computeMediationCost(
      params.targetType,
      params.currentValue,
      params.eloquenceLevel ?? 0,
    );

    if (params.getSilver() < silverCost) {
      return {
        ok: false,
        newValue: params.currentValue,
        silverSpent: 0,
        message: `Cần ${silverCost} Bạc làm lễ hòa giải với ${params.targetName}.`,
      };
    }

    if (!params.deductSilver(silverCost)) {
      return { ok: false, newValue: params.currentValue, silverSpent: 0, message: 'Không thể thanh toán bạc hòa giải.' };
    }

    params.consumeGiftItem?.();
    params.applyRelationDelta(params.targetId, targetValueAfter);

    return {
      ok: true,
      newValue: targetValueAfter,
      silverSpent: silverCost,
      message: `Hòa giải thành công với ${params.targetName} (-${silverCost} Bạc). Quan hệ khôi phục về ${targetValueAfter}.`,
    };
  }
}

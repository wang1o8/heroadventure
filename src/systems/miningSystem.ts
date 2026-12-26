export interface MiningNodeData {
  id: string;
  uid: number;
  name: string;
  skillType: string;
  skillLevel: number;
  level: number;
  maxNum: number;
  revertTime: number;
  costEnergy: number;
  costTime: number;
  costItem: number[];
  dropItems: number[]; // triplet [itemId, minQty, weight/chance, ...]
  dropSpecial: number[];
  dropBuffs: number[];
  aniType: number;
}

export interface MiningBatchData {
  id: string;
  uid: number;
  skillType: string;
  typeLevel: number;
  level: number;
  maxNum: number;
  costItem: number[];
  dropItems: number[];
  dropSpecial: number[];
  defeatItemIds: number[];
}

export interface MiningBatchExpData {
  id: string;
  exp: number;
}

export interface MiningDataset {
  nodes: MiningNodeData[];
  batches: MiningBatchData[];
  expTable: MiningBatchExpData[];
}

export interface MiningDropYield {
  itemId: string;
  qty: number;
}

export interface StrikeResult {
  quality: 'perfect' | 'good' | 'miss';
  progressDelta: number;
  progress: number;
  completed: boolean;
  staminaSpent: number;
  durabilityLost: number;
  toolDurability: number;
  yields: MiningDropYield[];
  xpGained: number;
  message: string;
}

export interface BatchHarvestResult {
  batchId: string;
  strikesUsed: number;
  staminaSpent: number;
  yields: MiningDropYield[];
  batchExpGained: number;
  lifeSkillXpGained: number;
  message: string;
}

let cachedMining: MiningDataset | null = null;

export async function loadMiningDataset(): Promise<MiningDataset> {
  if (cachedMining) return cachedMining;
  const res = await fetch('./data/systems/mining.json');
  if (!res.ok) throw new Error(`Không tải được mining.json (${res.status})`);
  cachedMining = (await res.json()) as MiningDataset;
  return cachedMining;
}

function parseDropTriplets(raw: number[], multiplier: number, rng: () => number): MiningDropYield[] {
  const counts = new Map<string, number>();
  for (let i = 0; i + 1 < raw.length; i += 3) {
    const id = raw[i];
    const qty = Math.max(1, raw[i + 1] ?? 1);
    const weight = raw[i + 2] ?? 100;
    if (!id || id <= 0) continue;
    const chance = Math.min(1, (weight / 20) * (0.75 + multiplier * 0.25));
    if (rng() <= chance || i === 0) {
      const k = String(id);
      counts.set(k, (counts.get(k) ?? 0) + Math.max(1, Math.round(qty * multiplier)));
    }
  }
  return Array.from(counts.entries()).map(([itemId, qty]) => ({ itemId, qty }));
}

export class MiningManager {
  private dataset: MiningDataset;
  private rng: () => number;

  // Interactive MiningUI session state
  activeNode: MiningNodeData | null = null;
  progress = 0; // 0..100
  remainingCharges = 0;
  toolDurability = 100;
  maxToolDurability = 100;

  constructor(
    dataset: MiningDataset = { nodes: [], batches: [], expTable: [] },
    rng: () => number = Math.random,
  ) {
    this.dataset = dataset;
    this.rng = rng;
  }

  setDataset(dataset: MiningDataset): void {
    this.dataset = dataset;
  }

  getNodes(): MiningNodeData[] {
    return this.dataset.nodes;
  }

  getBatches(): MiningBatchData[] {
    return this.dataset.batches;
  }

  startInteractiveNode(nodeOrId?: MiningNodeData | string | number, toolDurability = 100): MiningNodeData | null {
    let found: MiningNodeData | null = null;
    if (typeof nodeOrId === 'object' && nodeOrId !== null) {
      found = nodeOrId;
    } else if (nodeOrId !== undefined) {
      const key = String(nodeOrId);
      found = this.dataset.nodes.find((n) => n.id === key || String(n.uid) === key) ?? null;
    }
    if (!found) found = this.dataset.nodes[0] ?? null;
    if (!found) return null;

    this.activeNode = found;
    this.progress = 0;
    this.remainingCharges = Math.max(1, found.maxNum || 3);
    this.toolDurability = Math.max(1, toolDurability);
    this.maxToolDurability = Math.max(100, toolDurability);
    return found;
  }

  /**
   * MiningUI sweet-spot strike:
   * - cursorPos: 0..1 oscillating gauge
   * - sweetCenter: default 0.5, sweetHalfWidth: 0.10 (perfect) / 0.24 (good)
   */
  strike(
    cursorPos: number,
    options?: { skillLevel?: number; sweetCenter?: number; staminaAvailable?: number },
  ): StrikeResult {
    const node = this.activeNode;
    if (!node) {
      return {
        quality: 'miss',
        progressDelta: 0,
        progress: 0,
        completed: false,
        staminaSpent: 0,
        durabilityLost: 0,
        toolDurability: this.toolDurability,
        yields: [],
        xpGained: 0,
        message: 'Chưa chọn điểm khai thác.',
      };
    }

    if (this.remainingCharges <= 0) {
      return {
        quality: 'miss',
        progressDelta: 0,
        progress: this.progress,
        completed: false,
        staminaSpent: 0,
        durabilityLost: 0,
        toolDurability: this.toolDurability,
        yields: [],
        xpGained: 0,
        message: 'Điểm khai thác đã cạn kiệt lượt thu hoạch!',
      };
    }

    const staminaCost = Math.max(1, node.costEnergy || 3);
    if (options?.staminaAvailable !== undefined && options.staminaAvailable < staminaCost) {
      return {
        quality: 'miss',
        progressDelta: 0,
        progress: this.progress,
        completed: false,
        staminaSpent: 0,
        durabilityLost: 0,
        toolDurability: this.toolDurability,
        yields: [],
        xpGained: 0,
        message: `Thể lực không đủ (cần ${staminaCost}).`,
      };
    }

    if (this.toolDurability <= 0) {
      return {
        quality: 'miss',
        progressDelta: 0,
        progress: this.progress,
        completed: false,
        staminaSpent: 0,
        durabilityLost: 0,
        toolDurability: 0,
        yields: [],
        xpGained: 0,
        message: 'Công cụ đã hỏng, cần sửa hoặc đổi công cụ mới!',
      };
    }

    const center = options?.sweetCenter ?? 0.5;
    const skillBonus = (options?.skillLevel ?? 0) * 0.015;
    const dist = Math.abs(cursorPos - center);

    let quality: 'perfect' | 'good' | 'miss' = 'miss';
    let delta = 14;
    let durLoss = 8;

    if (dist <= 0.1 + skillBonus) {
      quality = 'perfect';
      delta = 52 + (options?.skillLevel ?? 0) * 6;
      durLoss = 2;
    } else if (dist <= 0.25 + skillBonus) {
      quality = 'good';
      delta = 34 + (options?.skillLevel ?? 0) * 4;
      durLoss = 4;
    }

    this.toolDurability = Math.max(0, this.toolDurability - durLoss);
    this.progress = Math.min(100, this.progress + delta);

    let yields: MiningDropYield[] = [];
    let completed = false;
    let xpGained = quality === 'perfect' ? 25 : quality === 'good' ? 15 : 6;

    if (this.progress >= 100) {
      completed = true;
      this.progress = 0;
      this.remainingCharges = Math.max(0, this.remainingCharges - 1);
      const mult = quality === 'perfect' ? 1.5 : 1.0;
      yields = parseDropTriplets(node.dropItems, mult, this.rng);
      if (yields.length === 0 && node.dropItems[0]) {
        yields = [{ itemId: String(node.dropItems[0]), qty: Math.max(1, node.dropItems[1] ?? 1) }];
      }
      xpGained += 30;
    }

    return {
      quality,
      progressDelta: delta,
      progress: this.progress,
      completed,
      staminaSpent: staminaCost,
      durabilityLost: durLoss,
      toolDurability: this.toolDurability,
      yields,
      xpGained,
      message: completed
        ? `Thu hoạch thành công! Nhận ${yields.map((y) => `#${y.itemId} x${y.qty}`).join(', ')}.`
        : quality === 'perfect'
          ? `Tuyệt hảo! Đánh trúng tâm mạch (+${delta}%).`
          : quality === 'good'
            ? `Khá tốt! (+${delta}%).`
            : `Lệch nhịp! Công cụ hao tổn -${durLoss} độ bền (+${delta}%).`,
    };
  }

  /**
   * MiningBatchUI: batch harvest a MiningBatchData cluster using MiningBatchExpData table.
   */
  batchHarvest(
    batchOrId: MiningBatchData | string | number,
    strikes = 3,
    skillLevel = 0,
  ): BatchHarvestResult {
    const batch =
      typeof batchOrId === 'object'
        ? batchOrId
        : this.dataset.batches.find(
            (b) => b.id === String(batchOrId) || String(b.uid) === String(batchOrId),
          ) ?? this.dataset.batches[0];

    if (!batch) {
      return {
        batchId: String(batchOrId),
        strikesUsed: 0,
        staminaSpent: 0,
        yields: [],
        batchExpGained: 0,
        lifeSkillXpGained: 0,
        message: 'Không tìm thấy cụm thu thập hàng loạt.',
      };
    }

    const count = Math.max(1, Math.min(batch.maxNum || 10, strikes));
    const mult = 1 + skillLevel * 0.15;
    const aggregated = new Map<string, number>();

    for (let s = 0; s < count; s++) {
      const drops = parseDropTriplets(batch.dropItems, mult, this.rng);
      for (const d of drops) {
        aggregated.set(d.itemId, (aggregated.get(d.itemId) ?? 0) + d.qty);
      }
    }

    // Fallback guaranteed materials from defeatItemIds if rng yielded empty
    if (aggregated.size === 0 && batch.defeatItemIds.length >= 2) {
      for (let i = 0; i + 1 < batch.defeatItemIds.length; i += 2) {
        const id = String(batch.defeatItemIds[i]);
        const qty = Math.max(1, Math.round((batch.defeatItemIds[i + 1] ?? 1) * 0.2));
        aggregated.set(id, (aggregated.get(id) ?? 0) + qty);
      }
    }

    const lvEntry = this.dataset.expTable.find((e) => e.id === `MiningLevel_${batch.level}`);
    const perStrikeExp = lvEntry?.exp ?? batch.level + 1;
    const batchExpGained = perStrikeExp * count;
    const yields = Array.from(aggregated.entries()).map(([itemId, qty]) => ({ itemId, qty }));
    const staminaSpent = count * 4;

    return {
      batchId: batch.id,
      strikesUsed: count,
      staminaSpent,
      yields,
      batchExpGained,
      lifeSkillXpGained: count * 20,
      message: `Thu hoạch hàng loạt ${count} lượt tại [${batch.id}]: thu ${yields.length} loại tài nguyên.`,
    };
  }
}

export type PagodaDifficulty = 0 | 1 | 2; // 0=Thường, 1=Khó, 2=Địa Ngục

export interface PagodaBossPotEntry {
  minFloor: number;
  bosses: string[];
}

export interface PagodaConfigData {
  mapId: string; // '600'
  name: string;
  shopNpcId: number; // 10111
  stageBattles: {
    floor5: string[];
    floor1267: string[];
    floor3489: string[];
  };
  bossPot: PagodaBossPotEntry[];
  entouragePot: string[];
  bossBuffPot: number[];
  playerBuffsSelf: number[];
  playerBuffsEnemy: number[];
  buffLoc: Record<string, string>;
  scoreConfig: {
    diff0: number;
    diff1: number;
    diff2: number;
    perFloor: number;
    stageMax: number;
    defaultScore: number;
    prizeBuffNum: number;
  };
}

export interface PagodaBuffCard {
  buffId: number;
  code: string;
  target: 'self' | 'enemy';
  title: string;
  desc: string;
}

export interface PagodaShopGoods {
  id: string;
  itemId: string;
  name: string;
  costCoins: number;
  stock: number;
  desc: string;
}

export interface PagodaRunState {
  active: boolean;
  difficulty: PagodaDifficulty;
  currentFloor: number;
  maxFloorCleared: number;
  score: number;
  chosenBuffs: PagodaBuffCard[];
  pendingDraft: PagodaBuffCard[];
  currentBattleId: string | null;
  currentBossBuffIds: number[];
  isBossFloor: boolean;
}

export interface PagodaPersistentState {
  coins: number;
  bestStage: number;
  bestScore: number;
  runState?: PagodaRunState;
}

export const DEFAULT_PAGODA_SHOP_GOODS: PagodaShopGoods[] = [
  { id: 'pg_pill_1', itemId: '23001', name: 'Đan Dược Hồi Nguyên', costCoins: 15, stock: 10, desc: 'Hồi phục sinh lực & nội lực sau giao tranh.' },
  { id: 'pg_pill_2', itemId: '23102', name: 'Đại Hoàn Đan', costCoins: 45, stock: 5, desc: 'Đại bổ nguyên khí, tăng giới hạn sinh lực.' },
  { id: 'pg_mat_1', itemId: '27503', name: 'Huyền Thiết Tinh Khoáng', costCoins: 60, stock: 5, desc: 'Khoáng thạch thượng hạng rèn thần binh.' },
  { id: 'pg_book_1', itemId: '10061', name: 'Tháp Đỉnh Tàn Quyển', costCoins: 120, stock: 2, desc: 'Bí tịch võ học thất truyền từ Thông Thiên Tháp.' },
  { id: 'pg_token_1', itemId: '15314', name: 'Thông Thiên Lệnh Bài', costCoins: 200, stock: 1, desc: 'Chứng nhận quán quân Tháp Thông Thiên.' },
];

let cachedPagoda: PagodaConfigData | null = null;

export async function loadPagodaConfig(): Promise<PagodaConfigData> {
  if (cachedPagoda) return cachedPagoda;
  const res = await fetch('./data/systems/pagoda.json');
  if (!res.ok) throw new Error(`Không tải được pagoda.json (${res.status})`);
  cachedPagoda = (await res.json()) as PagodaConfigData;
  return cachedPagoda;
}

function buffIdToCard(config: PagodaConfigData, buffId: number, target: 'self' | 'enemy'): PagodaBuffCard {
  const num = buffId % 1000; // 40301 -> 301, 40412 -> 412
  const locKey = target === 'self' ? `pagoda_self_${num}` : `pagoda_enemy_${num}`;
  const desc = config.buffLoc[locKey] ?? `Hiệu ứng Thông Thiên Tháp #${buffId}`;
  return {
    buffId,
    code: locKey,
    target,
    title: target === 'self' ? `Hộ Thể Tâm Pháp #${num}` : `Áp Chế Địch Trận #${num}`,
    desc,
  };
}

export class PagodaManager {
  private config: PagodaConfigData;
  private rng: () => number;

  coins = 0;
  bestStage = 0;
  bestScore = 0;
  shopGoods: PagodaShopGoods[] = DEFAULT_PAGODA_SHOP_GOODS.map((g) => ({ ...g }));

  run: PagodaRunState = {
    active: false,
    difficulty: 0,
    currentFloor: 1,
    maxFloorCleared: 0,
    score: 0,
    chosenBuffs: [],
    pendingDraft: [],
    currentBattleId: null,
    currentBossBuffIds: [],
    isBossFloor: false,
  };

  constructor(config?: PagodaConfigData, rng: () => number = Math.random) {
    this.config = config ?? {
      mapId: '600',
      name: 'Thông Thiên Tháp',
      shopNpcId: 10111,
      stageBattles: { floor5: ['pagoda_floor_05_1'], floor1267: ['pagoda_floor_1267_1'], floor3489: ['pagoda_floor_3489_1'] },
      bossPot: [{ minFloor: 1, bosses: ['pagoda_boss_301'] }],
      entouragePot: ['pagoda_mob_1'],
      bossBuffPot: [40101],
      playerBuffsSelf: [40301, 40302, 40303],
      playerBuffsEnemy: [40401, 40402, 40403],
      buffLoc: {},
      scoreConfig: { diff0: 5, diff1: 15, diff2: 30, perFloor: 1.1, stageMax: 50, defaultScore: -100, prizeBuffNum: 3 },
    };
    this.rng = rng;
  }

  setConfig(config: PagodaConfigData): void {
    this.config = config;
  }

  getConfig(): PagodaConfigData {
    return this.config;
  }

  startRun(difficulty: PagodaDifficulty): PagodaRunState {
    const floor = 1;
    const { battleId, bossBuffIds, isBossFloor } = this.prepareFloorEncounter(floor, difficulty);
    this.run = {
      active: true,
      difficulty,
      currentFloor: floor,
      maxFloorCleared: 0,
      score: 0,
      chosenBuffs: [],
      pendingDraft: [],
      currentBattleId: battleId,
      currentBossBuffIds: bossBuffIds,
      isBossFloor,
    };
    return this.run;
  }

  prepareFloorEncounter(
    floor: number,
    difficulty: PagodaDifficulty = this.run.difficulty,
  ): { battleId: string; bossBuffIds: number[]; isBossFloor: boolean; bossName?: string } {
    const mod10 = floor % 10;
    const isBossFloor = mod10 === 0 || mod10 === 5;
    let pool: string[];

    if (mod10 === 5 || mod10 === 0) {
      pool = this.config.stageBattles.floor5;
    } else if (mod10 === 1 || mod10 === 2 || mod10 === 6 || mod10 === 7) {
      pool = this.config.stageBattles.floor1267;
    } else {
      pool = this.config.stageBattles.floor3489;
    }

    const battleId = pool[Math.floor(this.rng() * pool.length)] ?? 'pagoda_floor_1267_1';

    let bossName: string | undefined;
    if (isBossFloor) {
      const eligible = [...this.config.bossPot]
        .filter((p) => floor >= p.minFloor)
        .sort((a, b) => b.minFloor - a.minFloor)[0];
      if (eligible && eligible.bosses.length > 0) {
        bossName = eligible.bosses[Math.floor(this.rng() * eligible.bosses.length)];
      }
    }

    const extraBuffCount = difficulty === 2 ? 2 : difficulty === 1 ? 1 : 0;
    const totalBossBuffs = (isBossFloor ? 1 : 0) + extraBuffCount;
    const bossBuffIds: number[] = [];
    for (let i = 0; i < totalBossBuffs && this.config.bossBuffPot.length > 0; i++) {
      const bId = this.config.bossBuffPot[Math.floor(this.rng() * this.config.bossBuffPot.length)];
      if (!bossBuffIds.includes(bId)) bossBuffIds.push(bId);
    }

    return { battleId, bossBuffIds, isBossFloor, bossName };
  }

  /**
   * Call when the battle for the current floor is won.
   */
  completeFloorVictory(): {
    coinsEarned: number;
    scoreEarned: number;
    draftOptions: PagodaBuffCard[];
    reachedStageCap: boolean;
  } {
    const floor = this.run.currentFloor;
    const sc = this.config.scoreConfig;
    const diffBase = this.run.difficulty === 2 ? sc.diff2 : this.run.difficulty === 1 ? sc.diff1 : sc.diff0;
    const floorScore = Math.round(diffBase + floor * sc.perFloor * 10);
    const coinsEarned = Math.max(5, Math.round((8 + floor * 2) * (1 + this.run.difficulty * 0.5)));

    this.coins += coinsEarned;
    this.run.score += floorScore;
    this.run.maxFloorCleared = Math.max(this.run.maxFloorCleared, floor);
    this.bestStage = Math.max(this.bestStage, floor);
    this.bestScore = Math.max(this.bestScore, this.run.score);

    const draftOptions = this.rollDraftBuffs(sc.prizeBuffNum || 3);
    this.run.pendingDraft = draftOptions;

    const reachedStageCap = floor >= (sc.stageMax || 50);
    if (reachedStageCap) {
      this.run.active = false;
    }

    return { coinsEarned, scoreEarned: floorScore, draftOptions, reachedStageCap };
  }

  private rollDraftBuffs(count: number): PagodaBuffCard[] {
    const already = new Set(this.run.chosenBuffs.map((b) => b.buffId));
    const candidates: PagodaBuffCard[] = [
      ...this.config.playerBuffsSelf.map((id) => buffIdToCard(this.config, id, 'self')),
      ...this.config.playerBuffsEnemy.map((id) => buffIdToCard(this.config, id, 'enemy')),
    ].filter((c) => !already.has(c.buffId));

    const out: PagodaBuffCard[] = [];
    const pool = [...candidates];
    while (pool.length > 0 && out.length < count) {
      const idx = Math.floor(this.rng() * pool.length);
      out.push(pool.splice(idx, 1)[0]);
    }
    return out;
  }

  selectDraftBuff(buffId: number): { selected: PagodaBuffCard | null; nextFloor: number; nextBattleId: string | null } {
    const picked = this.run.pendingDraft.find((b) => b.buffId === buffId) ?? this.run.pendingDraft[0] ?? null;
    if (picked) {
      this.run.chosenBuffs.push(picked);
    }
    this.run.pendingDraft = [];

    if (!this.run.active) {
      return { selected: picked, nextFloor: this.run.currentFloor, nextBattleId: null };
    }

    this.run.currentFloor += 1;
    const enc = this.prepareFloorEncounter(this.run.currentFloor, this.run.difficulty);
    this.run.currentBattleId = enc.battleId;
    this.run.currentBossBuffIds = enc.bossBuffIds;
    this.run.isBossFloor = enc.isBossFloor;

    return { selected: picked, nextFloor: this.run.currentFloor, nextBattleId: enc.battleId };
  }

  abandonRun(): void {
    this.run.active = false;
    this.run.pendingDraft = [];
  }

  buyShopGood(
    goodId: string,
    grantItem: (itemId: string, qty?: number) => void,
  ): { ok: boolean; message: string } {
    const good = this.shopGoods.find((g) => g.id === goodId);
    if (!good) return { ok: false, message: 'Không tìm thấy vật phẩm trong thương điếm Tháp.' };
    if (good.stock <= 0) return { ok: false, message: `[${good.name}] đã hết hàng.` };
    if (this.coins < good.costCoins) {
      return { ok: false, message: `Cần ${good.costCoins} Thông Thiên Tệ (hiện có ${this.coins}).` };
    }

    this.coins -= good.costCoins;
    good.stock -= 1;
    grantItem(good.itemId, 1);
    return { ok: true, message: `Đã đổi [${good.name}] với ${good.costCoins} Thông Thiên Tệ.` };
  }

  exportState(): PagodaPersistentState {
    return {
      coins: this.coins,
      bestStage: this.bestStage,
      bestScore: this.bestScore,
      runState: this.run.active ? { ...this.run } : undefined,
    };
  }

  importState(data?: Partial<PagodaPersistentState>): void {
    if (!data) return;
    if (typeof data.coins === 'number') this.coins = Math.max(0, data.coins);
    if (typeof data.bestStage === 'number') this.bestStage = Math.max(0, data.bestStage);
    if (typeof data.bestScore === 'number') this.bestScore = Math.max(0, data.bestScore);
    if (data.runState && (data.runState as PagodaRunState).active) {
      this.run = data.runState as PagodaRunState;
    }
  }
}

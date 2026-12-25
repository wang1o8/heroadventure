export interface SicBoTableConfig {
  id: string;
  uid: number;
  name: string;
  enterCost: number;
  banker: string;
  participants: string[];
}

export interface SicBoConstants {
  PaiGowCheatSpeed?: string;
  PaiGowCheatExp?: string;
  PaiGowCheatEpCost?: string;
  PaiGowCheatAddExp?: string;
}

export interface SicBoDataset {
  tables: SicBoTableConfig[];
  constants: SicBoConstants;
}

export type SicBoBetKind =
  | 'big'          // Tài (11..17, loses on triple) 1:1
  | 'small'        // Xỉu (4..10, loses on triple) 1:1
  | 'odd'          // Lẻ (loses on triple) 1:1
  | 'even'         // Chẵn (loses on triple) 1:1
  | 'any_triple'   // Bộ ba bất kỳ 1:24
  | 'specific_triple' // Bộ ba cụ thể (value 1..6) 1:150
  | 'total'        // Tổng điểm (4..17)
  | 'single';      // Số đơn (1..6) 1:1 / 1:2 / 1:3

export interface SicBoBet {
  kind: SicBoBetKind;
  value?: number;
  stake: number;
}

export interface SicBoRollResult {
  dice: [number, number, number];
  sum: number;
  isTriple: boolean;
  totalStake: number;
  totalPayout: number;
  netProfit: number;
  cheated: boolean;
  caughtCheating: boolean;
  suspicion: number;
  summary: string;
}

export interface CheatAttemptResult {
  success: boolean;
  caught: boolean;
  suspicionDelta: number;
  suspicionTotal: number;
  dice: [number, number, number];
  message: string;
}

const TOTAL_PAYOUT: Record<number, number> = {
  4: 50, 17: 50,
  5: 18, 16: 18,
  6: 14, 15: 14,
  7: 12, 14: 12,
  8: 8, 13: 8,
  9: 6, 12: 6,
  10: 6, 11: 6,
};

let cachedSicBo: SicBoDataset | null = null;

export async function loadSicBoConfig(): Promise<SicBoDataset> {
  if (cachedSicBo) return cachedSicBo;
  const res = await fetch('./data/systems/sicbo.json');
  if (!res.ok) throw new Error(`Không tải được sicbo.json (${res.status})`);
  cachedSicBo = (await res.json()) as SicBoDataset;
  return cachedSicBo;
}

export class SicBoCheatComponent {
  suspicion = 0;

  /**
   * Skill check using ls_steal (0..5), agility/dexterity, and NPC perception (default 100).
   */
  attemptDieNudge(
    dice: [number, number, number],
    dieIndex: 0 | 1 | 2,
    desiredFace: number,
    skills: { stealLevel: number; agility: number; bankerPerception?: number },
    rng: () => number = Math.random,
  ): CheatAttemptResult {
    const face = Math.max(1, Math.min(6, Math.round(desiredFace)));
    const perception = Math.max(30, skills.bankerPerception ?? 100);
    const stealScore = skills.stealLevel * 14 + skills.agility * 1.4;
    const suspicionPenalty = this.suspicion * 0.45;
    const successChance = Math.max(15, Math.min(92, 38 + stealScore - perception * 0.18 - suspicionPenalty));
    const roll = rng() * 100;

    if (roll <= successChance) {
      const nextDice: [number, number, number] = [...dice] as [number, number, number];
      nextDice[dieIndex] = face;
      const inc = Math.max(8, Math.round(24 - skills.stealLevel * 3));
      this.suspicion = Math.min(100, this.suspicion + inc);
      return {
        success: true,
        caught: false,
        suspicionDelta: inc,
        suspicionTotal: this.suspicion,
        dice: nextDice,
        message: `Ám thủ thành công! Đổi xúc xắc #${dieIndex + 1} thành ${face} điểm (Nghi ngờ: ${this.suspicion}%).`,
      };
    }

    const inc = 35;
    this.suspicion = Math.min(100, this.suspicion + inc);
    const caught = this.suspicion >= 75 || roll >= successChance + 28;
    return {
      success: false,
      caught,
      suspicionDelta: inc,
      suspicionTotal: this.suspicion,
      dice,
      message: caught
        ? 'Nhà cái phát giác bạn giở trò gian lận! Sòng bạc lập tức nổi giận vây đánh!'
        : `Trượt tay không đổi được mặt xúc xắc (Nghi ngờ tăng lên ${this.suspicion}%).`,
    };
  }

  reset(): void {
    this.suspicion = 0;
  }
}

export class UISicBo {
  tables: SicBoTableConfig[] = [];
  activeTable: SicBoTableConfig | null = null;
  readonly cheat = new SicBoCheatComponent();
  history: SicBoRollResult[] = [];
  private rng: () => number;

  constructor(tables: SicBoTableConfig[] = [], rng: () => number = Math.random) {
    this.tables = tables;
    this.activeTable = tables[0] ?? null;
    this.rng = rng;
  }

  selectTable(tableId: string): SicBoTableConfig | null {
    const found = this.tables.find((t) => t.id === tableId) ?? null;
    if (found) {
      this.activeTable = found;
      this.cheat.reset();
    }
    return found;
  }

  rollDice(): [number, number, number] {
    return [
      1 + Math.floor(this.rng() * 6),
      1 + Math.floor(this.rng() * 6),
      1 + Math.floor(this.rng() * 6),
    ];
  }

  evaluateBet(bet: SicBoBet, dice: [number, number, number]): number {
    const sum = dice[0] + dice[1] + dice[2];
    const isTriple = dice[0] === dice[1] && dice[1] === dice[2];

    switch (bet.kind) {
      case 'big':
        return !isTriple && sum >= 11 && sum <= 17 ? bet.stake * 2 : 0;
      case 'small':
        return !isTriple && sum >= 4 && sum <= 10 ? bet.stake * 2 : 0;
      case 'odd':
        return !isTriple && sum % 2 === 1 ? bet.stake * 2 : 0;
      case 'even':
        return !isTriple && sum % 2 === 0 ? bet.stake * 2 : 0;
      case 'any_triple':
        return isTriple ? bet.stake * 25 : 0;
      case 'specific_triple':
        return isTriple && dice[0] === (bet.value ?? 1) ? bet.stake * 151 : 0;
      case 'total': {
        const mult = TOTAL_PAYOUT[bet.value ?? -1] ?? 0;
        return mult > 0 && sum === bet.value ? bet.stake * (mult + 1) : 0;
      }
      case 'single': {
        const v = bet.value ?? 1;
        const matches = dice.filter((d) => d === v).length;
        return matches > 0 ? bet.stake * (matches + 1) : 0;
      }
    }
  }

  playRound(
    bets: SicBoBet[],
    options?: {
      cheat?: { dieIndex: 0 | 1 | 2; desiredFace: number; stealLevel: number; agility: number };
      forcedDice?: [number, number, number];
    },
  ): SicBoRollResult {
    const totalStake = bets.reduce((s, b) => s + Math.max(0, Math.round(b.stake)), 0);
    let dice = options?.forcedDice ?? this.rollDice();
    let cheated = false;
    let caughtCheating = false;

    if (options?.cheat) {
      const res = this.cheat.attemptDieNudge(
        dice,
        options.cheat.dieIndex,
        options.cheat.desiredFace,
        { stealLevel: options.cheat.stealLevel, agility: options.cheat.agility },
        this.rng,
      );
      dice = res.dice;
      cheated = res.success;
      caughtCheating = res.caught;
    }

    const sum = dice[0] + dice[1] + dice[2];
    const isTriple = dice[0] === dice[1] && dice[1] === dice[2];

    let totalPayout = 0;
    if (!caughtCheating) {
      for (const b of bets) {
        totalPayout += this.evaluateBet(b, dice);
      }
    }

    const result: SicBoRollResult = {
      dice,
      sum,
      isTriple,
      totalStake,
      totalPayout,
      netProfit: totalPayout - totalStake,
      cheated,
      caughtCheating,
      suspicion: this.cheat.suspicion,
      summary: caughtCheating
        ? `Gian lận bị bắt! Mất trắng ${totalStake} Bạc.`
        : `Mở bát [${dice.join(' - ')}] = ${sum} (${isTriple ? 'BỘ BA!' : sum >= 11 ? 'Tài' : 'Xỉu'}). Trả thưởng ${totalPayout} Bạc.`,
    };
    this.history.unshift(result);
    if (this.history.length > 20) this.history.length = 20;
    return result;
  }
}

/* ==================== Pai Gow (Bài Cửu — 32 Tiles) ==================== */

export interface PaiGowTile {
  id: string;
  name: string;
  top: number;
  bottom: number;
  pips: number;
  pairGroup: string;
  rankValue: number;
}

export interface PaiGowPairScore {
  label: string;
  tier: number; // higher is stronger
  points: number; // mod 10 if not special pair
}

export interface PaiGowRoundResult {
  playerTiles: [PaiGowTile, PaiGowTile];
  bankerTiles: [PaiGowTile, PaiGowTile];
  playerScore: PaiGowPairScore;
  bankerScore: PaiGowPairScore;
  outcome: 'win' | 'lose' | 'push';
  stake: number;
  payout: number;
  message: string;
}

const PAI_GOW_BASE_TILES: Array<Omit<PaiGowTile, 'id'>> = [
  // Civil pairs (11 pairs x 2 = 22)
  { name: 'Thiên (6-6)', top: 6, bottom: 6, pips: 12, pairGroup: 'Thiên', rankValue: 120 },
  { name: 'Địa (1-1)', top: 1, bottom: 1, pips: 2, pairGroup: 'Địa', rankValue: 110 },
  { name: 'Nhân (4-4)', top: 4, bottom: 4, pips: 8, pairGroup: 'Nhân', rankValue: 100 },
  { name: 'Hòa (1-3)', top: 1, bottom: 3, pips: 4, pairGroup: 'Hòa', rankValue: 90 },
  { name: 'Mai Hoa (5-5)', top: 5, bottom: 5, pips: 10, pairGroup: 'Mai', rankValue: 80 },
  { name: 'Trường Tam (3-3)', top: 3, bottom: 3, pips: 6, pairGroup: 'Trường', rankValue: 70 },
  { name: 'Bản Đắng (2-2)', top: 2, bottom: 2, pips: 4, pairGroup: 'Bản', rankValue: 60 },
  { name: 'Phủ Đầu (5-6)', top: 5, bottom: 6, pips: 11, pairGroup: 'Phủ', rankValue: 50 },
  { name: 'Hồng Đầu (4-6)', top: 4, bottom: 6, pips: 10, pairGroup: 'Hồng', rankValue: 40 },
  { name: 'Cao Cước (1-6)', top: 1, bottom: 6, pips: 7, pairGroup: 'Cao', rankValue: 30 },
  { name: 'Linh Lâm (1-5)', top: 1, bottom: 5, pips: 6, pairGroup: 'Linh', rankValue: 20 },
  // Military singles (10 tiles)
  { name: 'Cửu Hồng (4-5)', top: 4, bottom: 5, pips: 9, pairGroup: 'Cửu', rankValue: 19 },
  { name: 'Cửu Đen (3-6)', top: 3, bottom: 6, pips: 9, pairGroup: 'Cửu', rankValue: 18 },
  { name: 'Bát Bạch (2-6)', top: 2, bottom: 6, pips: 8, pairGroup: 'Bát', rankValue: 17 },
  { name: 'Bát Đen (3-5)', top: 3, bottom: 5, pips: 8, pairGroup: 'Bát', rankValue: 16 },
  { name: 'Thất Hồng (3-4)', top: 3, bottom: 4, pips: 7, pairGroup: 'Thất', rankValue: 15 },
  { name: 'Thất Đen (2-5)', top: 2, bottom: 5, pips: 7, pairGroup: 'Thất', rankValue: 14 },
  { name: 'Ngũ Hồng (1-4)', top: 1, bottom: 4, pips: 5, pairGroup: 'Ngũ', rankValue: 13 },
  { name: 'Ngũ Đen (2-3)', top: 2, bottom: 3, pips: 5, pairGroup: 'Ngũ', rankValue: 12 },
  { name: 'Đại Tạp (2-4)', top: 2, bottom: 4, pips: 6, pairGroup: 'Chí Tôn', rankValue: 11 },
  { name: 'Tam Kê (1-2)', top: 1, bottom: 2, pips: 3, pairGroup: 'Chí Tôn', rankValue: 10 },
];

export function createPaiGowDeck(): PaiGowTile[] {
  const deck: PaiGowTile[] = [];
  for (let i = 0; i < 11; i++) {
    const base = PAI_GOW_BASE_TILES[i];
    deck.push({ ...base, id: `pg_c${i}_a` });
    deck.push({ ...base, id: `pg_c${i}_b` });
  }
  for (let i = 11; i < PAI_GOW_BASE_TILES.length; i++) {
    const base = PAI_GOW_BASE_TILES[i];
    deck.push({ ...base, id: `pg_m${i}` });
  }
  return deck; // exactly 32 tiles
}

export function evaluatePaiGowPair(a: PaiGowTile, b: PaiGowTile): PaiGowPairScore {
  const hasGroup = (g1: string, g2: string) =>
    (a.pairGroup === g1 && b.pairGroup === g2) || (a.pairGroup === g2 && b.pairGroup === g1);

  if (a.pairGroup === b.pairGroup) {
    if (a.pairGroup === 'Chí Tôn') {
      return { label: 'Chí Tôn Bảo (2-4 + 1-2)', tier: 1000, points: 9 };
    }
    return { label: `Đôi ${a.pairGroup}`, tier: 500 + a.rankValue, points: (a.pips + b.pips) % 10 };
  }
  if (hasGroup('Thiên', 'Cửu')) return { label: 'Thiên Vương', tier: 420, points: 9 };
  if (hasGroup('Địa', 'Cửu')) return { label: 'Địa Vương', tier: 410, points: 9 };
  if (hasGroup('Thiên', 'Bát')) return { label: 'Thiên Giang', tier: 380, points: 8 };
  if (hasGroup('Địa', 'Bát')) return { label: 'Địa Giang', tier: 370, points: 8 };

  const points = (a.pips + b.pips) % 10;
  const highCard = Math.max(a.rankValue, b.rankValue);
  return {
    label: points === 0 ? 'Biệt Thập (0 điểm)' : `${points} Điểm`,
    tier: points * 10 + highCard * 0.01,
    points,
  };
}

export class UIPaiGow {
  readonly deckSize = 32;
  history: PaiGowRoundResult[] = [];
  private rng: () => number;

  constructor(rng: () => number = Math.random) {
    this.rng = rng;
  }

  playRound(stake: number, cheatSwapBetter = false): PaiGowRoundResult {
    const cleanStake = Math.max(10, Math.round(stake));
    const deck = createPaiGowDeck();
    for (let i = deck.length - 1; i > 0; i--) {
      const j = Math.floor(this.rng() * (i + 1));
      [deck[i], deck[j]] = [deck[j], deck[i]];
    }

    let pTiles: [PaiGowTile, PaiGowTile] = [deck[0], deck[1]];
    const bTiles: [PaiGowTile, PaiGowTile] = [deck[2], deck[3]];

    if (cheatSwapBetter) {
      const altA = evaluatePaiGowPair(deck[0], deck[4]);
      const altB = evaluatePaiGowPair(deck[1], deck[4]);
      const cur = evaluatePaiGowPair(pTiles[0], pTiles[1]);
      if (altA.tier > cur.tier && altA.tier >= altB.tier) pTiles = [deck[0], deck[4]];
      else if (altB.tier > cur.tier) pTiles = [deck[1], deck[4]];
    }

    const playerScore = evaluatePaiGowPair(pTiles[0], pTiles[1]);
    const bankerScore = evaluatePaiGowPair(bTiles[0], bTiles[1]);

    let outcome: 'win' | 'lose' | 'push' = 'lose';
    let payout = 0;
    if (playerScore.tier > bankerScore.tier) {
      outcome = 'win';
      payout = cleanStake * 2;
    } else if (Math.abs(playerScore.tier - bankerScore.tier) < 0.001) {
      // Banker wins ties on 0-point Biệt Thập in traditional Pai Gow
      if (playerScore.points === 0) {
        outcome = 'lose';
        payout = 0;
      } else {
        outcome = 'push';
        payout = cleanStake;
      }
    }

    const res: PaiGowRoundResult = {
      playerTiles: pTiles,
      bankerTiles: bTiles,
      playerScore,
      bankerScore,
      outcome,
      stake: cleanStake,
      payout,
      message:
        outcome === 'win'
          ? `Thắng Bài Cửu! Bạn đạt [${playerScore.label}] hạ [${bankerScore.label}] (+${cleanStake} Bạc).`
          : outcome === 'push'
            ? `Hòa bài [${playerScore.label}], hoàn lại ${cleanStake} Bạc.`
            : `Thua nhà cái [${bankerScore.label}] trước [${playerScore.label}].`,
    };
    this.history.unshift(res);
    if (this.history.length > 20) this.history.length = 20;
    return res;
  }
}

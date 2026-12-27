import type { ItemDef } from '../core/playerState';

/* ==================== NPC Barter (TradingWithNpcManager) ==================== */

export interface BarterItemEntry {
  item: ItemDef;
  qty: number;
  favTags?: string[];
}

export interface BarterEvaluation {
  offerValue: number;
  requestValue: number;
  matchedFavTags: string[];
  balanced: boolean;
  ratio: number;
  verdict: string;
}

export class TradingWithNpcManager {
  evaluateBarter(
    playerOffer: BarterItemEntry[],
    npcRequest: BarterItemEntry[],
    npcFavTags: string[] = [],
    favor = 0,
  ): BarterEvaluation {
    const matchedTags = new Set<string>();
    const favorMult = 1 + Math.max(-0.25, Math.min(0.35, favor / 250));

    let offerValue = 0;
    for (const entry of playerOffer) {
      const tags = entry.favTags ?? [];
      const hits = tags.filter((t) => npcFavTags.includes(t));
      hits.forEach((h) => matchedTags.add(h));
      const tagMult = hits.length > 0 ? 1.35 : 1.0;
      offerValue += Math.round(entry.item.price * entry.qty * tagMult * favorMult);
    }

    let requestValue = 0;
    for (const entry of npcRequest) {
      requestValue += Math.round(entry.item.price * entry.qty);
    }

    const balanced = offerValue > 0 && requestValue > 0 && offerValue >= requestValue;
    const ratio = requestValue > 0 ? +(offerValue / requestValue).toFixed(2) : 0;

    return {
      offerValue,
      requestValue,
      matchedFavTags: Array.from(matchedTags),
      balanced,
      ratio,
      verdict:
        requestValue === 0
          ? 'Chọn vật phẩm muốn đổi từ NPC.'
          : balanced
            ? 'Giao dịch ngang giá — NPC bằng lòng trao đổi!'
            : `Giá trị vật phẩm đưa ra chưa đủ (cần thêm ${requestValue - offerValue} lượng giá trị).`,
    };
  }

  executeBarter(params: {
    playerOffer: BarterItemEntry[];
    npcRequest: BarterItemEntry[];
    npcFavTags?: string[];
    favor?: number;
    hasItem: (itemId: string, qty: number) => boolean;
    consumeItem: (itemId: string, qty: number) => boolean;
    grantItem: (itemId: string, qty: number) => void;
    removeFromNpc?: (itemId: string, qty: number) => void;
    addToNpc?: (itemId: string, qty: number) => void;
  }): { ok: boolean; evalResult: BarterEvaluation; message: string } {
    const evalResult = this.evaluateBarter(
      params.playerOffer,
      params.npcRequest,
      params.npcFavTags,
      params.favor ?? 0,
    );
    if (!evalResult.balanced) {
      return { ok: false, evalResult, message: evalResult.verdict };
    }
    for (const o of params.playerOffer) {
      if (!params.hasItem(o.item.id, o.qty)) {
        return { ok: false, evalResult, message: `Không đủ [${o.item.name}] x${o.qty} trong túi.` };
      }
    }
    for (const o of params.playerOffer) {
      params.consumeItem(o.item.id, o.qty);
      params.addToNpc?.(o.item.id, o.qty);
    }
    for (const r of params.npcRequest) {
      params.removeFromNpc?.(r.item.id, r.qty);
      params.grantItem(r.item.id, r.qty);
    }
    return {
      ok: true,
      evalResult,
      message: `Trao đổi vật phẩm thành công! Đổi được ${params.npcRequest.map((r) => `[${r.item.name}] x${r.qty}`).join(', ')}.`,
    };
  }
}

/* ==================== Appraisal / Authenticate (UIAuthenticate) ==================== */

export interface AppraisalResult {
  itemId: string;
  originalName: string;
  isAuthentic: boolean;
  revealedTier: number;
  valueMultiplier: number;
  bonusStats: Record<string, number>;
  forgeAffix: string;
  xpEarned: number;
  summary: string;
}

export class UIAuthenticate {
  private appraisedIds = new Set<string>();

  isAppraised(itemId: string): boolean {
    return this.appraisedIds.has(itemId);
  }

  appraiseItem(
    item: ItemDef,
    antiqueLevel: number,
    options?: { costSilver?: number; getSilver?: () => number; deductSilver?: (amt: number) => boolean; rng?: () => number },
  ): { ok: boolean; result?: AppraisalResult; message: string } {
    const cost = options?.costSilver ?? 30;
    if (options?.getSilver && options.deductSilver) {
      if (options.getSilver() < cost || !options.deductSilver(cost)) {
        return { ok: false, message: `Cần ${cost} Bạc chi phí giám định.` };
      }
    }

    const rng = options?.rng ?? Math.random;
    const baseTier = item.rarityTier ?? 1;
    const authenticChance = Math.min(0.95, 0.45 + antiqueLevel * 0.1);
    const isAuthentic = rng() <= authenticChance;
    const revealedTier = isAuthentic ? Math.min(4, baseTier + (antiqueLevel >= 3 ? 1 : 0)) : Math.max(0, baseTier);
    const valueMultiplier = isAuthentic ? +(1.25 + antiqueLevel * 0.18).toFixed(2) : 0.75;

    const affixes = [
      'Cổ Vận Oanh Nhiễu (+ATK/DEF)',
      'Tinh Hoa Tụ Khí (+Nội lực)',
      'Danh Gia Chế Tác (+Giá trị)',
      'Phẩm Chất Bình Thường',
    ];
    const forgeAffix = isAuthentic ? affixes[Math.floor(rng() * 3)] : affixes[3];
    const bonusStats: Record<string, number> = isAuthentic
      ? { atk: 2 + revealedTier * 2, def: 1 + revealedTier, maxHp: 15 * (revealedTier + 1) }
      : {};

    this.appraisedIds.add(item.id);
    const xpEarned = isAuthentic ? 45 : 25;
    const summary = isAuthentic
      ? `Giám định chân phẩm! [${item.name}] đạt phẩm chất bậc ${revealedTier} (${forgeAffix}, giá trị x${valueMultiplier}).`
      : `Hàng phỏng chế [${item.name}] — vẫn tích lũy +${xpEarned} EXP Cổ Vật.`;

    return {
      ok: true,
      result: {
        itemId: item.id,
        originalName: item.name,
        isAuthentic,
        revealedTier,
        valueMultiplier,
        bonusStats,
        forgeAffix,
        xpEarned,
        summary,
      },
      message: summary,
    };
  }
}

/* ==================== Tournament Competition (CompetitionManager) ==================== */

export interface CompetitionConfigEntry {
  uid: number;
  id: string;
  name: string;
  mapId: string;
  maxRound: number;
  enemies: string[];
  hiddenEnemy: string;
  bgm: string;
  championRepExp: number;
  firstAwardItems: number[];
  firstAwardCounts: number[];
  firstAwardCoin: number;
  secondAwardItems: number[];
  secondAwardCounts: number[];
  secondAwardCoin: number;
  thirdAwardItems: number[];
  thirdAwardCounts: number[];
  thirdAwardCoin: number;
  hiddenAwardItems: number[];
  hiddenAwardCounts: number[];
  compere: string;
  isSendNews: boolean;
}

export interface CompetitionSession {
  config: CompetitionConfigEntry;
  currentRound: number;
  totalRounds: number;
  defeatedEnemies: string[];
  currentOpponent: string | null;
  isHiddenBossRound: boolean;
  finished: boolean;
  rankAchieved: 0 | 1 | 2 | 3; // 0=eliminated, 1=Champion, 2=Runner-up, 3=Third
}

let cachedCompetitions: CompetitionConfigEntry[] | null = null;

export async function loadCompetitions(): Promise<CompetitionConfigEntry[]> {
  if (cachedCompetitions) return cachedCompetitions;
  const res = await fetch('./data/systems/competitions.json');
  if (!res.ok) throw new Error(`Không tải được competitions.json (${res.status})`);
  cachedCompetitions = (await res.json()) as CompetitionConfigEntry[];
  return cachedCompetitions;
}

// CompetitionConfig.Enemies -> CharacterPoolData.UName -> Uid (Odin).
// Localized keys collide, notably five different animals translated as "Không".
const storyRosterUids: Record<number, number[]> = {
  105: [15001, 15002, 15003, 15006, 15007],
  107: [20106, 20206, 20214, 20210, 20248],
  113: [10040, 10044, 10046, 80011, 80012],
};

// Only expand a story fight when the entire configured roster is usable.
// Partial brackets must not turn missing actors into generic bandits.
export function storyTournament(configs: CompetitionConfigEntry[], id: string, known: (name: string) => boolean) {
  const cfg = configs.find(c => c.id === id);
  if (!cfg?.hiddenEnemy || !cfg.maxRound || cfg.enemies.length < cfg.maxRound) return null;
  const enemies = storyRosterUids[cfg.uid]?.map(String) ?? cfg.enemies;
  if (enemies.length < cfg.maxRound) return null;
  const roster = [...enemies.slice(0, cfg.maxRound), cfg.hiddenEnemy];
  if (!roster.every(name => !!name && name !== 'Không' && known(name))) return null;
  const manager = new CompetitionManager([{ ...cfg, enemies }]);
  manager.startTournament(id);
  return manager;
}

export class CompetitionManager {
  private configs: CompetitionConfigEntry[] = [];
  session: CompetitionSession | null = null;
  wonIds = new Set<string>();

  constructor(configs: CompetitionConfigEntry[] = []) {
    this.configs = configs;
  }

  setConfigs(configs: CompetitionConfigEntry[]): void {
    this.configs = configs;
  }

  getConfigs(): CompetitionConfigEntry[] {
    return this.configs;
  }

  getAuthenticCompetitions(): CompetitionConfigEntry[] {
    return this.configs.filter((c) => c.uid >= 105);
  }

  startTournament(idOrUid: string | number): CompetitionSession | null {
    const key = String(idOrUid);
    const cfg = this.configs.find((c) => c.id === key || String(c.uid) === key);
    if (!cfg) return null;

    const rounds = Math.max(1, Math.min(cfg.maxRound || cfg.enemies.length || 4, cfg.enemies.length || 4));
    this.session = {
      config: cfg,
      currentRound: 1,
      totalRounds: rounds,
      defeatedEnemies: [],
      currentOpponent: cfg.enemies[0] ?? 'Võ Lâm Cao Thủ',
      isHiddenBossRound: false,
      finished: false,
      rankAchieved: 0,
    };
    return this.session;
  }

  resolveRoundResult(
    won: boolean,
    callbacks?: {
      grantItem?: (itemId: string, qty: number) => void;
      grantSilver?: (amount: number) => void;
      grantRep?: (rep: number) => void;
      onNews?: (text: string) => void;
    },
  ): {
    finished: boolean;
    rankAchieved: 0 | 1 | 2 | 3;
    nextOpponent: string | null;
    rewardsGranted: Array<{ itemId: string; qty: number }>;
    silverGranted: number;
    message: string;
  } {
    if (!this.session || this.session.finished) {
      return {
        finished: true,
        rankAchieved: this.session?.rankAchieved ?? 0,
        nextOpponent: null,
        rewardsGranted: [],
        silverGranted: 0,
        message: 'Giải đấu đã kết thúc.',
      };
    }

    const s = this.session;
    const cfg = s.config;

    if (!won) {
      s.finished = true;
      if (s.currentRound >= s.totalRounds) s.rankAchieved = 2;
      else if (s.currentRound >= Math.max(2, s.totalRounds - 1)) s.rankAchieved = 3;
      else s.rankAchieved = 0;

      const { rewardsGranted, silverGranted } = this.grantPlacementAwards(s.rankAchieved, false, callbacks);
      return {
        finished: true,
        rankAchieved: s.rankAchieved,
        nextOpponent: null,
        rewardsGranted,
        silverGranted,
        message:
          s.rankAchieved === 2
            ? `Thất bại tại chung kết [${cfg.name}] — giành Á Quân!`
            : s.rankAchieved === 3
              ? `Dừng bước ở bán kết [${cfg.name}] — xếp Hạng Ba!`
              : `Bị loại ở vòng ${s.currentRound} tại [${cfg.name}].`,
      };
    }

    if (s.currentOpponent) s.defeatedEnemies.push(s.currentOpponent);

    // Check next regular round
    if (s.currentRound < s.totalRounds) {
      s.currentRound += 1;
      s.currentOpponent = cfg.enemies[s.currentRound - 1] ?? `Cao Thủ Vòng ${s.currentRound}`;
      return {
        finished: false,
        rankAchieved: 0,
        nextOpponent: s.currentOpponent,
        rewardsGranted: [],
        silverGranted: 0,
        message: `Thắng vòng ${s.currentRound - 1}! Tiến vào vòng ${s.currentRound}/${s.totalRounds} gặp [${s.currentOpponent}].`,
      };
    }

    // Check hidden enemy boss round if undefeated so far and hiddenEnemy exists
    if (!s.isHiddenBossRound && cfg.hiddenEnemy) {
      s.isHiddenBossRound = true;
      s.currentOpponent = cfg.hiddenEnemy;
      return {
        finished: false,
        rankAchieved: 0,
        nextOpponent: cfg.hiddenEnemy,
        rewardsGranted: [],
        silverGranted: 0,
        message: `Chiến thắng các vòng chính! Cao thủ ẩn danh [${cfg.hiddenEnemy}] bất ngờ đăng đài khiêu chiến!`,
      };
    }

    // Champion!
    s.finished = true;
    s.rankAchieved = 1;
    this.wonIds.add(cfg.id);
    const { rewardsGranted, silverGranted } = this.grantPlacementAwards(1, s.isHiddenBossRound, callbacks);
    callbacks?.grantRep?.(cfg.championRepExp);
    if (cfg.isSendNews) {
      callbacks?.onNews?.(`Thiếu hiệp đoạt ngôi Quán Quân tại [${cfg.name}], danh chấn thiên hạ!`);
    }
    return {
      finished: true,
      rankAchieved: 1,
      nextOpponent: null,
      rewardsGranted,
      silverGranted,
      message: `Đoạt ngôi Vô Địch [${cfg.name}]! (+${cfg.championRepExp} Danh vọng)`,
    };
  }

  private grantPlacementAwards(
    rank: 0 | 1 | 2 | 3,
    beatHidden: boolean,
    callbacks?: { grantItem?: (id: string, qty: number) => void; grantSilver?: (amt: number) => void },
  ): { rewardsGranted: Array<{ itemId: string; qty: number }>; silverGranted: number } {
    if (!this.session || rank === 0) return { rewardsGranted: [], silverGranted: 0 };
    const cfg = this.session.config;
    const rewardsGranted: Array<{ itemId: string; qty: number }> = [];
    let items: number[] = [];
    let counts: number[] = [];
    let silver = 0;

    if (rank === 1) {
      items = cfg.firstAwardItems;
      counts = cfg.firstAwardCounts;
      silver = cfg.firstAwardCoin;
    } else if (rank === 2) {
      items = cfg.secondAwardItems;
      counts = cfg.secondAwardCounts;
      silver = cfg.secondAwardCoin;
    } else if (rank === 3) {
      items = cfg.thirdAwardItems;
      counts = cfg.thirdAwardCounts;
      silver = cfg.thirdAwardCoin;
    }

    for (let i = 0; i < items.length; i++) {
      const id = String(items[i]);
      const qty = counts[i] ?? 1;
      rewardsGranted.push({ itemId: id, qty });
      callbacks?.grantItem?.(id, qty);
    }

    if (beatHidden && cfg.hiddenAwardItems.length > 0) {
      for (let i = 0; i < cfg.hiddenAwardItems.length; i++) {
        const id = String(cfg.hiddenAwardItems[i]);
        const qty = cfg.hiddenAwardCounts[i] ?? 1;
        rewardsGranted.push({ itemId: id, qty });
        callbacks?.grantItem?.(id, qty);
      }
    }

    if (silver > 0) callbacks?.grantSilver?.(silver);
    return { rewardsGranted, silverGranted: silver };
  }
}

import type { HeroProfileSystem } from '../core/heroAttributes';
import type { InventoryEntry, ItemDef, PlayerState } from '../core/playerState';



export interface BountyCityMeta {
  cityMapId: string;
  cityName: string;
  yamenName: string;
  defaultHuntMapId: string;
}

export const BOUNTY_CITIES: BountyCityMeta[] = [
  {
    cityMapId: '20100',
    cityName: 'Sở Tương Thành',
    yamenName: 'Nha Môn Sở Tương',
    defaultHuntMapId: '1400',
  },
  {
    cityMapId: '20200',
    cityName: 'Đại Lương Thành',
    yamenName: 'Nha Môn Đại Lương',
    defaultHuntMapId: '1200',
  },
  {
    cityMapId: '20300',
    cityName: 'Lâm An Thành',
    yamenName: 'Nha Môn Lâm An',
    defaultHuntMapId: '5006',
  },
];

export interface BountyTargetItemReq {
  itemId: string;
  name: string;
  qty: number;
}

export interface BountyTaskRecord {
  id: string;
  uid: number;
  rawKey: string;
  rank: string;
  rarity: number;
  title: string;
  desc: string;
  taskType: 'battle' | 'deliver' | 'kill' | 'capture';
  rawTaskType?: number;
  factionId?: number;
  cityMapId: string;
  cityName: string;
  encounterId: string;
  rewardSilver: number;
  rewardExp: number;
  rewardFame: number;
  rewardTribute?: number;
  rewardLivingExp?: number;
  rewardItems?: Array<{ itemId: string; qty: number }>;
  repeat?: number;
  limitQuarter?: number;
  targetNpcId: number;
  targetNpcName: string;
  targetMapId?: string;
  targetCount: number;
  targetItems: BountyTargetItemReq[];
  favTag: string;
  rawFavTag?: string;
}

export interface ActiveBountyTask {
  taskId: string;
  cityId: string;
  status: 'accepted' | 'ready_turnin';
  progress: number;
  target: number;
  targetMapId?: string;
  acceptedDay?: number;
}

export interface BountySaveSnapshot {
  activeTasks: ActiveBountyTask[];
  completedIds: string[];
  refreshQuarter: number;
}

export interface BountyTurnInResult {
  ok: boolean;
  reason?: string;
  rewardSilver: number;
  rewardExp: number;
  rewardFame: number;
  levelsGained: number;
  consumedItems: Array<{ name: string; qty: number }>;
  rewardedItems: Array<{ itemId: string; qty: number }>;
}

const FACTION_TO_CITY_MAP: Record<number, { cityMapId: string; cityName: string; huntMapId: string }> = {
  20000: { cityMapId: '20100', cityName: 'Sở Tương Thành', huntMapId: '1400' },
  1010: { cityMapId: '20100', cityName: 'Sở Tương Thành', huntMapId: '1200' },
  3200: { cityMapId: '20100', cityName: 'Sở Tương Thành', huntMapId: '1400' },
  7100: { cityMapId: '20100', cityName: 'Sở Tương Thành', huntMapId: '1200' },
  30000: { cityMapId: '20200', cityName: 'Đại Lương Thành', huntMapId: '1400' },
  5800: { cityMapId: '20200', cityName: 'Đại Lương Thành', huntMapId: '1200' },
  6500: { cityMapId: '20200', cityName: 'Đại Lương Thành', huntMapId: '1400' },
  40000: { cityMapId: '20300', cityName: 'Lâm An Thành', huntMapId: '5006' },
};

const WILD_BEAST_HUNT_MAPS: Record<number, string> = {
  30008: '1400', // Lợn rừng -> Mê Tung Lâm
  30009: '1400', // Rắn hổ mang -> Mê Tung Lâm
};

const FAVTAG_MATCH_KEYWORDS: Record<string, RegExp> = {
  'Lương thực': /lương thực|màn thầu|bánh|cơm|thịt|(?:^|\s)cá(?=$|\s)|cháo|(?:^|\s)mì(?=$|\s)|bột/i,
  'Thịt': /thịt|(?:^|\s)gà(?=$|\s)|(?:^|\s)lợn(?=$|\s)|(?:^|\s)bò(?=$|\s)|(?:^|\s)dê(?=$|\s)|(?:^|\s)nai(?=$|\s)|(?:^|\s)cừu(?=$|\s)/i,
  'Rượu': /rượu|tửu|nếp/i,
  'Trà': /(?:^|\s)trà(?=$|\s)|(?:^|\s)chè(?=$|\s)/i,
  'Thảo dược': /thảo dược|dược|nhân sâm|linh chi|thuốc/i,
  'Khoáng thạch': /khoáng|thiết|đồng|bạc|vàng|thạch/i,
  'Cổ vật': /cổ vật|(?:^|\s)cổ(?=$|\s)|ngọc|đỉnh|lư|bảo/i,
  'Thư họa': /tranh|thư họa|(?:^|\s)bút(?=$|\s)|mực/i,
  'Trang sức': /trang sức|ngọc|nhẫn|vòng|trâm|bội|chuỗi/i,
  'Dược liệu': /thảo dược|dược|linh chi|nhân sâm/i,
  'Món ăn': /lương thực|canh súp|đồ ngọt|thịt|rượu|(?:^|\s)trà(?=$|\s)|màn thầu|bánh|cháo|(?:^|\s)mì(?=$|\s)|canh|súp/i,
  'Hoa quả': /hoa quả|(?:^|\s)quả(?=$|\s)|táo|quả dâu|lệ chi|mộc qua|trái cây/i,
  'Binh khí': /binh khí|kiếm|đao|thương|côn|quyền sáo|chủy thủ|đoản binh|quạt|tỳ bà|tiêu/i,
  'Hộ giáp': /hộ giáp|giáp|áo|chiến bào|đạo bào|y phục|khải/i,
  'Đan dược': /đan dược|(?:^|\s)đan(?=$|\s)|(?:^|\s)hoàn(?=$|\s)|(?:^|\s)tán(?=$|\s)|thuốc/i,
  'Thủy sản': /thủy sản|hải sản|(?:^|\s)cá(?=$|\s)|(?:^|\s)tôm(?=$|\s)|(?:^|\s)cua(?=$|\s)|trai cò|hà bạng|(?:^|\s)ốc(?=$|\s)|(?:^|\s)sò(?=$|\s)|lươn|chạch/i,
  'Gỗ tốt': /gỗ tốt|(?:^|\s)gỗ(?=$|\s)|mộc|nhánh cây|tùng|bách|đàn hương/i,
  'Côn trùng': /côn trùng|ve sầu|dragonfly|(?:^|\s)bọ(?=$|\s)|giun|(?:^|\s)ong(?=$|\s)|kiến|tằm|dế/i,
  'Ám khí': /ám khí|tụ tiễn|vôi phấn|phi hoàng thạch|phi đao|phi tiêu|độc châm/i,
  'Độc vật': /độc vật|(?:^|\s)độc(?=$|\s)|rắn|rết|bọ cạp|nhện|thiên túc|cóc|thiềm thừ/i,
  'Đồ chơi': /đồ chơi|nê ngẫu|bát lãng cổ|phong xa|diều|con quay|lục lạc/i,
};

function normalizeBountyTask(raw: BountyTaskRecord): BountyTaskRecord {
  const facInfo = raw.factionId ? FACTION_TO_CITY_MAP[raw.factionId] : undefined;
  // Distribute tasks accurately across the 3 major cities (20100, 20200, 20300)
  const cityMapId =
    raw.cityMapId === '20200' || raw.cityMapId === '20300'
      ? raw.cityMapId
      : facInfo?.cityMapId ?? '20100';
  const cityMeta = BOUNTY_CITIES.find((c) => c.cityMapId === cityMapId) ?? BOUNTY_CITIES[0];

  const isItemDeliver =
    (raw.targetItems && raw.targetItems.length > 0) ||
    Boolean(raw.favTag || raw.rawFavTag) ||
    (raw.taskType === 'deliver' && raw.rawTaskType !== 4);
  const taskType: BountyTaskRecord['taskType'] =
    raw.targetNpcId > 0
      ? raw.rawKey?.includes('Truy nã') || raw.title?.includes('Bắt') || raw.title?.includes('Truy nã')
        ? 'capture'
        : 'kill'
      : isItemDeliver
        ? 'deliver'
        : 'battle';

  const targetMapId =
    raw.targetMapId ??
    (raw.targetNpcId ? WILD_BEAST_HUNT_MAPS[raw.targetNpcId] : undefined) ??
    facInfo?.huntMapId ??
    cityMeta.defaultHuntMapId;

  const targetCount =
    taskType === 'deliver' && raw.targetItems && raw.targetItems.length > 0
      ? raw.targetItems.reduce((acc, it) => acc + Math.max(1, it.qty || 1), 0)
      : Math.max(1, raw.targetCount || 1);

  return {
    ...raw,
    cityMapId,
    cityName: cityMeta.cityName,
    taskType,
    targetMapId,
    targetCount,
    targetItems: raw.targetItems ?? [],
  };
}

export class BountyHunterManager {
  private catalog: BountyTaskRecord[] = [];
  private byId = new Map<string, BountyTaskRecord>();
  activeTasks: ActiveBountyTask[] = [];
  completedIds = new Set<string>();
  refreshQuarter = 0;

  constructor(initialTasks: BountyTaskRecord[] = []) {
    if (initialTasks.length > 0) this.setCatalog(initialTasks);
  }

  async loadCatalog(url = './data/bounties_full.json'): Promise<BountyTaskRecord[]> {
    if (this.catalog.length > 0) return this.catalog;
    try {
      const res = await fetch(url);
      if (!res.ok) return [];
      const list = (await res.json()) as BountyTaskRecord[];
      if (Array.isArray(list)) {
        this.setCatalog(list);
      }
    } catch {
      // ignore fetch error in test/offline
    }
    return this.catalog;
  }

  setCatalog(tasks: BountyTaskRecord[]): void {
    this.catalog = tasks.map(normalizeBountyTask);
    this.byId.clear();
    for (const t of this.catalog) {
      this.byId.set(t.id, t);
    }
  }

  getCatalog(): BountyTaskRecord[] {
    return this.catalog;
  }

  getTaskDef(taskId: string): BountyTaskRecord | undefined {
    return this.byId.get(taskId);
  }

  getCityTasks(cityMapId: string): BountyTaskRecord[] {
    return this.catalog.filter((t) => t.cityMapId === cityMapId);
  }

  getBoardTasks(cityMapId: string, refreshSeed = 0, limit = 9): BountyTaskRecord[] {
    const pool = this.getCityTasks(cityMapId).filter(
      (t) => t.repeat !== 0 || !this.completedIds.has(t.id),
    );
    if (pool.length <= limit) return pool;
    const start = Math.abs(refreshSeed * 3) % pool.length;
    const out: BountyTaskRecord[] = [];
    for (let i = 0; i < Math.min(limit, pool.length); i++) {
      out.push(pool[(start + i) % pool.length]);
    }
    return out;
  }

  getActiveTasks(): ActiveBountyTask[] {
    return this.activeTasks;
  }

  isActive(taskId: string): boolean {
    return this.activeTasks.some((t) => t.taskId === taskId);
  }

  acceptTask(
    taskId: string,
    cityMapId?: string,
    day = 1,
  ): { ok: boolean; reason?: string; task?: ActiveBountyTask } {
    const def = this.byId.get(taskId);
    if (!def) {
      return { ok: false, reason: 'Không tìm thấy ủy thác treo thưởng này.' };
    }
    if (this.isActive(taskId)) {
      return { ok: false, reason: 'Đã nhận ủy thác này rồi.' };
    }
    if (def.repeat === 0 && this.completedIds.has(taskId)) {
      return { ok: false, reason: 'Ủy thác độc bản này đã hoàn thành.' };
    }
    const active: ActiveBountyTask = {
      taskId: def.id,
      cityId: cityMapId || def.cityMapId,
      status: 'accepted',
      progress: 0,
      target: Math.max(1, def.targetCount || 1),
      targetMapId: def.targetMapId,
      acceptedDay: day,
    };
    this.activeTasks.push(active);
    return { ok: true, task: active };
  }

  abandonTask(taskId: string): boolean {
    const before = this.activeTasks.length;
    this.activeTasks = this.activeTasks.filter((t) => t.taskId !== taskId);
    return this.activeTasks.length < before;
  }

  /**
   * Called whenever an enemy NPC or BOSS is defeated in real combat.
   * Advances matching kill/capture/battle bounties and transitions them to 'ready_turnin'.
   */
  onEnemyDefeated(
    npcIdOrUid: string | number,
    _mapId: string,
    npcName?: string,
  ): ActiveBountyTask[] {
    const updated: ActiveBountyTask[] = [];
    const uidNum =
      typeof npcIdOrUid === 'number'
        ? npcIdOrUid
        : /^\d+$/.test(npcIdOrUid)
          ? Number(npcIdOrUid)
          : npcIdOrUid.startsWith('npc_')
            ? Number(npcIdOrUid.slice(4))
            : NaN;
    const lowName = (npcName ?? '').toLowerCase();

    for (const active of this.activeTasks) {
      const def = this.byId.get(active.taskId);
      if (!def || def.taskType === 'deliver') continue;
      if (active.status === 'ready_turnin') continue;

      const uidMatch = def.targetNpcId > 0 && Number.isFinite(uidNum) && def.targetNpcId === uidNum;
      const nameMatch =
        Boolean(lowName) &&
        Boolean(def.targetNpcName) &&
        (lowName.includes(def.targetNpcName.toLowerCase()) ||
          def.targetNpcName.toLowerCase().includes(lowName));
      const storyOrIdMatch =
        typeof npcIdOrUid === 'string' &&
        Boolean(def.encounterId) &&
        def.encounterId === npcIdOrUid;
      const genericBossMatch =
        def.targetNpcId === 0 &&
        def.targetItems.length === 0 &&
        (!active.targetMapId || active.targetMapId === _mapId);

      if (uidMatch || nameMatch || storyOrIdMatch || genericBossMatch) {
        active.progress = Math.min(active.target, active.progress + 1);
        if (active.progress >= active.target) {
          active.status = 'ready_turnin';
        }
        updated.push(active);
      }
    }
    return updated;
  }

  /**
   * Called when a story graph completes (for rawTaskType === 4 ActiveStoryID bounties).
   */
  onStoryCompleted(storyId: string): ActiveBountyTask[] {
    if (!storyId) return [];
    const updated: ActiveBountyTask[] = [];
    for (const active of this.activeTasks) {
      if (active.status === 'ready_turnin') continue;
      const def = this.byId.get(active.taskId);
      if (!def || def.taskType === 'deliver') continue;
      if (def.encounterId === storyId) {
        active.progress = active.target;
        active.status = 'ready_turnin';
        updated.push(active);
      }
    }
    return updated;
  }

  private getMatchingDeliverEntries(
    def: BountyTaskRecord,
    inventory: InventoryEntry[],
    resolveItem: (id: string) => ItemDef | undefined,
  ): Array<{ entry: InventoryEntry; item: ItemDef }> {
    const matched: Array<{ entry: InventoryEntry; item: ItemDef }> = [];
    if (def.targetItems.length > 0) {
      const wantIds = new Set(def.targetItems.map((i) => String(i.itemId)));
      const wantNames = new Set(def.targetItems.map((i) => i.name.toLowerCase()));
      for (const entry of inventory) {
        const item = resolveItem(entry.itemId);
        if (!item || entry.qty <= 0) continue;
        if (wantIds.has(item.id) || wantNames.has(item.name.toLowerCase())) {
          matched.push({ entry, item });
        }
      }
      return matched;
    }

    const rawTag = def.rawFavTag || def.favTag;
    const tag = def.favTag;
    const rx = (rawTag && FAVTAG_MATCH_KEYWORDS[rawTag]) || (tag && FAVTAG_MATCH_KEYWORDS[tag]);
    for (const entry of inventory) {
      const item = resolveItem(entry.itemId);
      if (!item || entry.qty <= 0) continue;
      const hasTag =
        Boolean(rawTag && item.favTags?.includes(rawTag)) ||
        Boolean(tag && item.favTags?.some((t) => t.toLowerCase() === tag.toLowerCase())) ||
        Boolean(rx && (rx.test(item.name) || item.favTags?.some((t) => rx.test(t))));
      if (hasTag) {
        matched.push({ entry, item });
      }
    }
    return matched;
  }

  /**
   * Synchronizes bag item counts for all active 'deliver' bounties.
   */
  syncDeliverProgress(
    inventory: InventoryEntry[],
    resolveItem: (id: string) => ItemDef | undefined,
  ): void {
    for (const active of this.activeTasks) {
      const def = this.byId.get(active.taskId);
      if (!def || def.taskType !== 'deliver') continue;
      // Event-type bounties (rawTaskType === 4 with no targetItems & no favTag) complete via story/target defeat
      if (def.targetItems.length === 0 && !def.favTag && !def.rawFavTag && def.rawTaskType === 4) {
        continue;
      }
      const matches = this.getMatchingDeliverEntries(def, inventory, resolveItem);
      const totalOwned = matches.reduce((sum, m) => sum + m.entry.qty, 0);
      active.progress = Math.min(active.target, totalOwned);
      active.status = active.progress >= active.target ? 'ready_turnin' : 'accepted';
    }
  }

  canTurnIn(
    taskId: string,
    currentCityMapId: string,
    inventory?: InventoryEntry[],
    resolveItem?: (id: string) => ItemDef | undefined,
  ): { ok: boolean; reason?: string } {
    const active = this.activeTasks.find((t) => t.taskId === taskId);
    const def = this.byId.get(taskId);
    if (!active || !def) {
      return { ok: false, reason: 'Nhiệm vụ treo thưởng chưa được nhận.' };
    }
    if (inventory && resolveItem) {
      this.syncDeliverProgress(inventory, resolveItem);
    }
    if (currentCityMapId && active.cityId && currentCityMapId !== active.cityId) {
      const cityName = BOUNTY_CITIES.find((c) => c.cityMapId === active.cityId)?.yamenName ?? `Nha Môn (${active.cityId})`;
      return { ok: false, reason: `Hãy quay về ${cityName} để giao nộp nhiệm vụ này.` };
    }
    if (active.status !== 'ready_turnin' || active.progress < active.target) {
      return {
        ok: false,
        reason:
          def.taskType === 'deliver'
            ? `Chưa đủ vật phẩm giao nộp (${active.progress}/${active.target}).`
            : `Chưa tiêu diệt đủ mục tiêu (${active.progress}/${active.target}).`,
      };
    }
    return { ok: true };
  }

  turnInTask(
    taskId: string,
    currentCityMapId: string,
    player: PlayerState,
    heroProfile: HeroProfileSystem,
  ): BountyTurnInResult {
    const check = this.canTurnIn(
      taskId,
      currentCityMapId,
      player.inventory,
      (id) => player.getItem(id),
    );
    const def = this.byId.get(taskId);
    const active = this.activeTasks.find((t) => t.taskId === taskId);
    if (!check.ok || !def || !active) {
      return {
        ok: false,
        reason: check.reason,
        rewardSilver: 0,
        rewardExp: 0,
        rewardFame: 0,
        levelsGained: 0,
        consumedItems: [],
        rewardedItems: [],
      };
    }

    const consumedItems: Array<{ name: string; qty: number }> = [];
    if (def.taskType === 'deliver' && (def.targetItems.length > 0 || def.favTag || def.rawFavTag)) {
      const matches = this.getMatchingDeliverEntries(def, player.inventory, (id) => player.getItem(id));
      let remaining = active.target;
      for (const m of matches) {
        if (remaining <= 0) break;
        const take = Math.min(remaining, m.entry.qty);
        if (take > 0 && player.removeItem(m.item.id, take)) {
          remaining -= take;
          consumedItems.push({ name: m.item.name, qty: take });
        }
      }
      if (remaining > 0) {
        return {
          ok: false,
          reason: 'Vật phẩm trong túi không đủ để giao nộp.',
          rewardSilver: 0,
          rewardExp: 0,
          rewardFame: 0,
          levelsGained: 0,
          consumedItems,
          rewardedItems: [],
        };
      }
    }

    this.activeTasks = this.activeTasks.filter((t) => t.taskId !== taskId);
    this.completedIds.add(taskId);
    heroProfile.completedBounties.add(taskId);
    heroProfile.fame += def.rewardFame;
    player.addSilver(def.rewardSilver);
    const levelsGained = player.addExp(def.rewardExp);

    const rewardedItems: Array<{ itemId: string; qty: number }> = [];
    for (const rw of def.rewardItems ?? []) {
      player.addItem(rw.itemId, rw.qty);
      rewardedItems.push(rw);
    }

    return {
      ok: true,
      rewardSilver: def.rewardSilver,
      rewardExp: def.rewardExp,
      rewardFame: def.rewardFame,
      levelsGained,
      consumedItems,
      rewardedItems,
    };
  }

  getTargetSpawnsForMap(
    mapId: string,
  ): Array<{ taskId: string; npcId: number; npcName: string; remaining: number }> {
    const out: Array<{ taskId: string; npcId: number; npcName: string; remaining: number }> = [];
    for (const active of this.activeTasks) {
      if (active.status === 'ready_turnin') continue;
      const def = this.byId.get(active.taskId);
      if (!def || def.taskType === 'deliver') continue;
      if ((active.targetMapId ?? def.targetMapId) === mapId && def.targetNpcId > 0) {
        out.push({
          taskId: active.taskId,
          npcId: def.targetNpcId,
          npcName: def.targetNpcName,
          remaining: Math.max(0, active.target - active.progress),
        });
      }
    }
    return out;
  }

  exportSnapshot(): BountySaveSnapshot {
    return {
      activeTasks: this.activeTasks.map((t) => ({ ...t })),
      completedIds: Array.from(this.completedIds),
      refreshQuarter: this.refreshQuarter,
    };
  }

  importSnapshot(snap?: Partial<BountySaveSnapshot>): void {
    if (!snap) return;
    this.activeTasks = Array.isArray(snap.activeTasks) ? snap.activeTasks.map((t) => ({ ...t })) : [];
    this.completedIds = new Set(Array.isArray(snap.completedIds) ? snap.completedIds : []);
    this.refreshQuarter = typeof snap.refreshQuarter === 'number' ? snap.refreshQuarter : 0;
  }

  reset(): void {
    this.activeTasks = [];
    this.completedIds.clear();
    this.refreshQuarter = 0;
  }
}

import type { NpcDef, RelationRank } from '../types';
import { clamp } from './isoMath';

const STORAGE_KEY = 'hero_wuxia_relations_v1';

interface SavedRelationData {
  favor: Record<string, number>;
  factionFavor?: Record<string, number>;
  met: string[];
  flags: string[];
}

const RANKS: RelationRank[] = [
  { label: 'Tử địch', color: '#ff3b30', min: -100 },
  { label: 'Thù hận', color: '#e05a4f', min: -60 },
  { label: 'Thù địch', color: '#e87a5e', min: -20 },
  { label: 'Lãnh đạm', color: '#9ea8a2', min: -10 },
  { label: 'Sơ giao', color: '#d8c28a', min: 0 },
  { label: 'Thân thiện', color: '#6fc799', min: 30 },
  { label: 'Tín nhiệm', color: '#78d4e8', min: 60 },
  { label: 'Mạc nghịch', color: '#f5ce6b', min: 80 },
  { label: 'Sinh tử giao', color: '#f48fb1', min: 95 },
];

export class RelationStore {
  private favor = new Map<string, number>();
  private factionFavor = new Map<number, number>();
  private met = new Set<string>();
  private flags = new Set<string>();

  /** Factions that are inherently hostile by default (wild beasts, bandits, enemy tribes) */
  private static readonly DEFAULT_HOSTILE_FACTIONS: Record<number, number> = {
    460: -80,  // Dã thú lạc đàn
    1010: -55, // Thanh Phong Trại (Sơn tặc)
    1020: -85, // Mê Tung Lâm (Rắn hổ mang, Lợn rừng)
    1030: -85, // Dã Lang Cốc (Độc hạt, Sói hoang)
    1600: -80, // Thú dữ Sơn Lâm (Khỉ dữ, Gấu nâu)
    1700: -55, // Mã Vương Gia / Sơn tặc
    2100: -80, // Thủ lăng khôi lỗi / Thanh Xà
    2200: -85, // Mãnh Hổ / Lợn rừng
    2910: -80, // Hoang Mạc Độc Hạt / Khôi Lỗi
    2970: -55, // Tộc Càng Man (Thế lực đối địch)
  };

  init(npcs: NpcDef[]): void {
    // Seed default hostile factions first
    for (const [fid, val] of Object.entries(RelationStore.DEFAULT_HOSTILE_FACTIONS)) {
      this.factionFavor.set(Number(fid), val);
    }
    // Load persisted state if present
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<SavedRelationData>;
        if (parsed.favor) {
          for (const [k, v] of Object.entries(parsed.favor)) {
            this.favor.set(k, v);
          }
        }
        if (parsed.factionFavor) {
          for (const [k, v] of Object.entries(parsed.factionFavor)) {
            this.factionFavor.set(Number(k), v);
          }
        }
        for (const id of parsed.met ?? []) this.met.add(id);
        for (const fl of parsed.flags ?? []) this.flags.add(fl);
      }
    } catch {
      // Ignore storage errors
    }

    // Seed defaults for newly added NPCs
    for (const npc of npcs) {
      if (!this.favor.has(npc.id)) {
        this.favor.set(npc.id, npc.initialFavor);
      }
    }
  }

  snapshot(): SavedRelationData {
    return {
      favor: Object.fromEntries(this.favor),
      factionFavor: Object.fromEntries(Array.from(this.factionFavor.entries()).map(([k, v]) => [String(k), v])),
      met: [...this.met],
      flags: [...this.flags],
    };
  }

  restore(data: Partial<SavedRelationData>): void {
    this.favor = new Map(Object.entries(data?.favor ?? {}));
    this.factionFavor = new Map<number, number>();
    for (const [fid, val] of Object.entries(RelationStore.DEFAULT_HOSTILE_FACTIONS)) {
      this.factionFavor.set(Number(fid), val);
    }
    if (data?.factionFavor) {
      for (const [k, v] of Object.entries(data.factionFavor)) {
        this.factionFavor.set(Number(k), v);
      }
    }
    this.met = new Set(data?.met ?? []);
    this.flags = new Set(data?.flags ?? []);
    this.save();
  }

  private save(): void {
    try {
      const payload: SavedRelationData = {
        favor: Object.fromEntries(this.favor.entries()),
        factionFavor: Object.fromEntries(Array.from(this.factionFavor.entries()).map(([k, v]) => [String(k), v])),
        met: Array.from(this.met),
        flags: Array.from(this.flags),
      };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // Ignore quota errors
    }
  }

  getFactionFavor(factionId?: number): number {
    if (!factionId) return 0;
    return this.factionFavor.get(factionId) ?? 0;
  }

  addFactionFavor(factionId: number | undefined, delta: number): number {
    if (!factionId) return 0;
    const next = clamp(this.getFactionFavor(factionId) + delta, -100, 100);
    this.factionFavor.set(factionId, next);
    this.save();
    return next;
  }

  getFavor(npcId: string, fallback = 0): number {
    return this.favor.has(npcId) ? this.favor.get(npcId)! : fallback;
  }

  isHostile(npcId: string, factionId?: number, initialFavor?: number): boolean {
    const npcFav = this.favor.has(npcId) ? this.favor.get(npcId)! : (initialFavor ?? 0);
    if (npcFav <= -20) return true;
    if (factionId && this.getFactionFavor(factionId) <= -20) return true;
    return false;
  }

  pacify(npcId: string, factionId?: number): void {
    this.favor.set(npcId, 0);
    if (factionId && this.getFactionFavor(factionId) < 0) {
      this.factionFavor.set(factionId, 0);
    }
    this.met.add(npcId);
    this.save();
  }

  addFavor(npcId: string, delta: number): number {
    const next = clamp(this.getFavor(npcId) + delta, -100, 100);
    this.favor.set(npcId, next);
    this.met.add(npcId);
    this.save();
    return next;
  }

  markMet(npcId: string): void {
    if (!this.met.has(npcId)) {
      this.met.add(npcId);
      this.save();
    }
  }

  hasMet(npcId: string): boolean {
    return this.met.has(npcId);
  }

  setFlag(flag: string): void {
    if (!this.flags.has(flag)) {
      this.flags.add(flag);
      this.save();
    }
  }

  hasFlag(flag: string): boolean {
    return this.flags.has(flag);
  }

  getRank(favor: number): RelationRank {
    let rank = RANKS[0];
    for (const r of RANKS) {
      if (favor >= r.min) rank = r;
    }
    return rank;
  }

  reset(npcs: NpcDef[]): void {
    this.favor.clear();
    this.factionFavor.clear();
    for (const [fid, val] of Object.entries(RelationStore.DEFAULT_HOSTILE_FACTIONS)) {
      this.factionFavor.set(Number(fid), val);
    }
    this.met.clear();
    this.flags.clear();
    for (const npc of npcs) this.favor.set(npc.id, npc.initialFavor);
    this.save();
  }
}

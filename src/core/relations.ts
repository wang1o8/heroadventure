import type { NpcDef, RelationRank } from '../types';
import { clamp } from './isoMath';

const STORAGE_KEY = 'hero_wuxia_relations_v1';

interface SavedRelationData {
  favor: Record<string, number>;
  met: string[];
  flags: string[];
}

const RANKS: RelationRank[] = [
  { label: 'Thù địch', color: '#e05a4f', min: -100 },
  { label: 'Lạnh nhạt', color: '#9ea8a2', min: -20 },
  { label: 'Sơ giao', color: '#d8c28a', min: 0 },
  { label: 'Thân thiết', color: '#6fc799', min: 30 },
  { label: 'Tri kỷ', color: '#f5ce6b', min: 65 },
  { label: 'Sinh tử giao', color: '#f48fb1', min: 90 },
];

export class RelationStore {
  private favor = new Map<string, number>();
  private met = new Set<string>();
  private flags = new Set<string>();

  init(npcs: NpcDef[]): void {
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
    return { favor: Object.fromEntries(this.favor), met: [...this.met], flags: [...this.flags] };
  }

  restore(data: SavedRelationData): void {
    this.favor = new Map(Object.entries(data.favor));
    this.met = new Set(data.met);
    this.flags = new Set(data.flags);
    this.save();
  }

  private save(): void {
    try {
      const payload: SavedRelationData = {
        favor: Object.fromEntries(this.favor.entries()),
        met: Array.from(this.met),
        flags: Array.from(this.flags),
      };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // Ignore quota errors
    }
  }

  getFavor(npcId: string): number {
    return this.favor.get(npcId) ?? 0;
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
    this.met.clear();
    this.flags.clear();
    for (const npc of npcs) this.favor.set(npc.id, npc.initialFavor);
    this.save();
  }
}

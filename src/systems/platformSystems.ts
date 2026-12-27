/* ==================== Custom Difficulty (CustomDiffUI) ==================== */

export interface CustomDiffModifier {
  uid: number;
  id: string;
  group: string;
  groupTitle: string;
  name: string;
  desc: string;
  score: number;
  overrideLoc: string;
  npcBuffs: string[];
  locked: boolean;
  deprecated: boolean;
}

export interface CustomDiffDataset {
  modifiers: CustomDiffModifier[];
  groups: Record<string, CustomDiffModifier[]>;
}

let cachedCustomDiff: CustomDiffDataset | null = null;

export async function loadCustomDiff(): Promise<CustomDiffDataset> {
  if (cachedCustomDiff) return cachedCustomDiff;
  const res = await fetch('./data/systems/custom_diff.json');
  if (!res.ok) throw new Error(`Không tải được custom_diff.json (${res.status})`);
  cachedCustomDiff = (await res.json()) as CustomDiffDataset;
  return cachedCustomDiff;
}

export class CustomDiffManager {
  private dataset: CustomDiffDataset;
  selectedIds = new Set<string>();

  constructor(dataset: CustomDiffDataset = { modifiers: [], groups: {} }) {
    this.dataset = dataset;
  }

  setDataset(dataset: CustomDiffDataset): void {
    this.dataset = dataset;
  }

  getGroups(): Array<{ groupId: string; title: string; items: CustomDiffModifier[] }> {
    return Object.entries(this.dataset.groups).map(([groupId, items]) => ({
      groupId,
      title: items[0]?.groupTitle ?? groupId,
      items: items.filter((i) => !i.deprecated),
    }));
  }

  getAllActiveModifiers(): CustomDiffModifier[] {
    return this.dataset.modifiers.filter((m) => !m.deprecated);
  }

  toggleModifier(id: string): boolean {
    const mod = this.dataset.modifiers.find((m) => m.id === id);
    if (!mod || mod.locked) return false;
    if (this.selectedIds.has(id)) {
      this.selectedIds.delete(id);
      return false;
    }
    this.selectedIds.add(id);
    return true;
  }

  setSelected(ids: string[]): void {
    this.selectedIds = new Set(ids);
  }

  getTotalScore(): number {
    let score = 0;
    for (const id of this.selectedIds) {
      const m = this.dataset.modifiers.find((x) => x.id === id);
      if (m) score += m.score;
    }
    return score;
  }

  getDifficultyMultiplier(): number {
    const score = this.getTotalScore();
    return +(1 + Math.max(0, score) / 200).toFixed(2);
  }
}

/* ==================== Local Mod Manager (ModManager / UIModMain) ==================== */

export interface LocalModEntry {
  id: string;
  name: string;
  version: string;
  author: string;
  desc: string;
  enabled: boolean;
  payload: Record<string, unknown>;
}

const MODS_STORAGE_KEY = 'hero_wuxia_local_mods_v1';

export class ModManager {
  mods: LocalModEntry[] = [];

  constructor() {
    this.loadFromStorage();
  }

  loadFromStorage(): void {
    try {
      const raw = localStorage.getItem(MODS_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as LocalModEntry[];
        if (Array.isArray(parsed)) this.mods = parsed;
      }
    } catch {
      // ignore storage unavailable in SSR/tests
    }
  }

  saveToStorage(): void {
    try {
      localStorage.setItem(MODS_STORAGE_KEY, JSON.stringify(this.mods));
    } catch {
      // ignore
    }
  }

  registerModJson(jsonText: string): { ok: boolean; mod?: LocalModEntry; message: string } {
    let parsed: unknown;
    try {
      parsed = JSON.parse(jsonText);
    } catch {
      return { ok: false, message: 'JSON không hợp lệ.' };
    }
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return { ok: false, message: 'Mod JSON phải là một đối tượng.' };
    }
    const obj = parsed as Record<string, unknown>;
    const id = typeof obj.id === 'string' && obj.id.trim() ? obj.id.trim() : `mod_${Date.now().toString(36)}`;
    const name = typeof obj.name === 'string' && obj.name.trim() ? obj.name.trim() : id;

    const entry: LocalModEntry = {
      id,
      name,
      version: typeof obj.version === 'string' ? obj.version : '1.0.0',
      author: typeof obj.author === 'string' ? obj.author : 'Giang Hồ Khách',
      desc: typeof obj.desc === 'string' ? obj.desc : 'Mod mở rộng cục bộ.',
      enabled: typeof obj.enabled === 'boolean' ? obj.enabled : true,
      payload: typeof obj.payload === 'object' && obj.payload !== null ? (obj.payload as Record<string, unknown>) : {},
    };

    const existingIdx = this.mods.findIndex((m) => m.id === id);
    if (existingIdx >= 0) this.mods[existingIdx] = entry;
    else this.mods.push(entry);
    this.saveToStorage();
    return { ok: true, mod: entry, message: `Đã nạp mod cục bộ [${entry.name}].` };
  }

  toggleMod(id: string): boolean {
    const m = this.mods.find((x) => x.id === id);
    if (!m) return false;
    m.enabled = !m.enabled;
    this.saveToStorage();
    return m.enabled;
  }

  removeMod(id: string): void {
    this.mods = this.mods.filter((m) => m.id !== id);
    this.saveToStorage();
  }

  getEnabledModIds(): string[] {
    return this.mods.filter((m) => m.enabled).map((m) => m.id);
  }
}

/* ==================== Interactive Tutorial (UITutorial) ==================== */

export interface TutorialEntry {
  id: string;
  group: string;
  title: string;
  desc: string;
  image: string;
}

let cachedTutorial: TutorialEntry[] | null = null;

export async function loadTutorials(): Promise<TutorialEntry[]> {
  if (cachedTutorial) return cachedTutorial;
  const res = await fetch('./data/systems/tutorial.json');
  if (!res.ok) throw new Error(`Không tải được tutorial.json (${res.status})`);
  cachedTutorial = (await res.json()) as TutorialEntry[];
  return cachedTutorial;
}

export class TutorialManager {
  private entries: TutorialEntry[] = [];
  readIds = new Set<string>();

  constructor(entries: TutorialEntry[] = []) {
    this.entries = entries;
  }

  setEntries(entries: TutorialEntry[]): void {
    this.entries = entries;
  }

  getEntries(): TutorialEntry[] {
    return this.entries;
  }

  getGroups(): string[] {
    return Array.from(new Set(this.entries.map((e) => e.group)));
  }

  search(query: string, group?: string): TutorialEntry[] {
    const q = query.trim().toLowerCase();
    return this.entries.filter((e) => {
      if (group && group !== 'all' && e.group !== group) return false;
      if (!q) return true;
      return `${e.title} ${e.desc} ${e.group} ${e.id}`.toLowerCase().includes(q);
    });
  }

  markRead(id: string): void {
    this.readIds.add(id);
  }

  exportReadIds(): string[] {
    return Array.from(this.readIds);
  }

  importReadIds(ids?: string[]): void {
    if (Array.isArray(ids)) this.readIds = new Set(ids);
  }
}

/* ==================== Strictly Local Save Vault (CloudSaveUI) ==================== */

export interface LocalVaultSnapshot {
  id: string;
  label: string;
  savedAt: string;
  heroName: string;
  level: number;
  mapName: string;
  payloadJson: string;
}

const VAULT_STORAGE_KEY = 'hero_wuxia_local_vault_v1';

/**
 * STRICTLY LOCAL browser snapshot vault (IndexedDB / localStorage + JSON export/import).
 * ZERO external network requests or remote cloud servers.
 */
export class CloudSaveManager {
  snapshots: LocalVaultSnapshot[] = [];

  constructor() {
    this.loadAll();
  }

  loadAll(): LocalVaultSnapshot[] {
    try {
      const raw = localStorage.getItem(VAULT_STORAGE_KEY);
      if (raw) {
        const list = JSON.parse(raw) as LocalVaultSnapshot[];
        if (Array.isArray(list)) this.snapshots = list;
      }
    } catch {
      // ignore
    }
    return this.snapshots;
  }

  private persist(): void {
    try {
      localStorage.setItem(VAULT_STORAGE_KEY, JSON.stringify(this.snapshots));
    } catch {
      // ignore
    }
  }

  createSnapshot(params: {
    label: string;
    heroName: string;
    level: number;
    mapName: string;
    payload: unknown;
  }): LocalVaultSnapshot {
    const snap: LocalVaultSnapshot = {
      id: `vault_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      label: params.label.trim() || `${params.heroName} Lv.${params.level}`,
      savedAt: new Date().toISOString(),
      heroName: params.heroName,
      level: params.level,
      mapName: params.mapName,
      payloadJson: JSON.stringify(params.payload),
    };
    this.snapshots.unshift(snap);
    if (this.snapshots.length > 20) this.snapshots.length = 20;
    this.persist();
    return snap;
  }

  importSnapshotJson(jsonText: string): { ok: boolean; snapshot?: LocalVaultSnapshot; message: string } {
    try {
      const parsed = JSON.parse(jsonText) as Partial<LocalVaultSnapshot> & Record<string, unknown>;
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        return { ok: false, message: 'Dữ liệu JSON không hợp lệ.' };
      }
      if (typeof parsed.payloadJson === 'string' && parsed.heroName) {
        const snap: LocalVaultSnapshot = {
          id: `vault_${Date.now().toString(36)}`,
          label: typeof parsed.label === 'string' && parsed.label ? parsed.label : `${parsed.heroName} (Nhập)`,
          savedAt: typeof parsed.savedAt === 'string' && parsed.savedAt ? parsed.savedAt : new Date().toISOString(),
          heroName: String(parsed.heroName),
          level: Number(parsed.level ?? 1) || 1,
          mapName: String(parsed.mapName ?? 'Giang Hồ'),
          payloadJson: parsed.payloadJson,
        };
        this.snapshots.unshift(snap);
        this.persist();
        return { ok: true, snapshot: snap, message: `Đã nhập bản sao lưu [${snap.label}] vào kho lưu cục bộ.` };
      }

      if (!parsed.player || typeof parsed.player !== 'object' || Array.isArray(parsed.player) || typeof parsed.mapId !== 'string') {
        return { ok: false, message: 'JSON thiếu thông tin nhân vật hoặc bản đồ hợp lệ.' };
      }

      // Raw FullSaveSlot JSON
      const snap = this.createSnapshot({
        label: String(parsed.heroName ?? 'Bản lưu nhập tay'),
        heroName: String(parsed.heroName ?? 'Thiếu Hiệp'),
        level: Number(parsed.level ?? 1),
        mapName: String(parsed.mapName ?? 'Giang Hồ'),
        payload: parsed,
      });
      return { ok: true, snapshot: snap, message: `Đã nhập bản lưu [${snap.label}].` };
    } catch {
      return { ok: false, message: 'Không thể giải mã JSON bản sao lưu.' };
    }
  }

  deleteSnapshot(id: string): void {
    this.snapshots = this.snapshots.filter((s) => s.id !== id);
    this.persist();
  }

  exportSnapshotJson(id: string): string | null {
    const found = this.snapshots.find((s) => s.id === id);
    return found ? JSON.stringify(found, null, 2) : null;
  }
}

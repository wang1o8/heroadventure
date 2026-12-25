import type { FiefBuildingDef } from './gameCatalogs';
import type { StatBonus } from './playerState';

export type DlcId = 'dlc1' | 'dlc2' | 'dlc3' | 'dlc4' | 'dlc5';

const DLC_STORAGE_KEY = 'hero_wuxia_dlc_v1';

/**
 * Unity InstallDLC bitflags (dump.cs TypeDefIndex 11522):
 * DLC1 = 2, DLC2 = 4, DLC3 = 8, DLC4 = 16, DLC5 = 32
 */
const INSTALL_DLC_BIT_MAP: Array<[number, DlcId]> = [
  [2, 'dlc1'],
  [4, 'dlc2'],
  [8, 'dlc3'],
  [16, 'dlc4'],
  [32, 'dlc5'],
];

export class DlcSystem {
  enabled: Record<DlcId, boolean> = {
    dlc1: true,
    dlc2: true,
    dlc3: true,
    dlc4: true,
    dlc5: true,
  };
  /** Authentic progression lock: Vô Danh Gia Viên unlocks via Đại Lương / M20200-0 / Fame >= 3 (or Admin). */
  fiefUnlocked = false;
  /** DLC 1 SLG mode (SlgStoryConfig / SlgHoldNode) is permanently excluded; Vô Danh Gia Viên remains active. */
  readonly slgModeExcluded = true;
  fiefLevels: Record<string, number> = {
    fief_1: 1, // Chính Phòng at Lv.1 once unlocked
  };
  lastHarvestDay = 0;
  difficultyId = 'diff1';
  difficultyName = 'Bình Thường';
  expMult = 1.0;
  enemyMult = 1.0;
  fiefShared = true;

  private buildings: FiefBuildingDef[] = [];

  constructor() {
    this.loadPrefs();
  }

  /**
   * Maps Unity GameDlcMode integer (1..5) to web DlcId ('dlc1'..'dlc5').
   */
  static mapGameDlcMode(mode: number): DlcId | null {
    switch (mode) {
      case 1:
        return 'dlc1';
      case 2:
        return 'dlc2';
      case 3:
        return 'dlc3';
      case 4:
        return 'dlc4';
      case 5:
        return 'dlc5';
      default:
        return null;
    }
  }

  mapGameDlcMode(mode: number): DlcId | null {
    return DlcSystem.mapGameDlcMode(mode);
  }

  /**
   * Evaluates Unity HaveDlcCondition.installDLC bitmask (e.g., 4=DLC2, 16=DLC4, 20=DLC2|DLC4, 32=DLC5).
   */
  isDlcMaskEnabled(mask: number): boolean {
    if (!mask || mask <= 0) return true;
    // InstallDLC flags are strictly even powers of two (2, 4, 8, 16, 32).
    // Odd values (1, 3, 5) are GameDlcMode indices (DLC1=1, DLC3=3, DLC5=5).
    if ((mask & 1) !== 0) {
      const direct = DlcSystem.mapGameDlcMode(mask);
      return direct ? this.isEnabled(direct) : true;
    }
    let matchedBit = false;
    for (const [bit, id] of INSTALL_DLC_BIT_MAP) {
      if ((mask & bit) !== 0) {
        matchedBit = true;
        if (!this.isEnabled(id)) return false;
      }
    }
    if (matchedBit) return true;
    const direct = DlcSystem.mapGameDlcMode(mask);
    return direct ? this.isEnabled(direct) : true;
  }

  setBuildings(list: FiefBuildingDef[]): void {
    this.buildings = list;
  }

  getBuildings(): FiefBuildingDef[] {
    return this.buildings;
  }

  private loadPrefs(): void {
    try {
      const raw = localStorage.getItem(DLC_STORAGE_KEY);
      if (!raw) return;
      const p = JSON.parse(raw) as Partial<{ enabled: Record<string, boolean>; fiefLevels: Record<string, number> }>;
      if (p.enabled) {
        this.enabled = {
          dlc1: p.enabled.dlc1 ?? true,
          dlc2: p.enabled.dlc2 ?? true,
          dlc3: p.enabled.dlc3 ?? true,
          dlc4: p.enabled.dlc4 ?? true,
          dlc5: p.enabled.dlc5 ?? true,
        };
      }
      if (p.fiefLevels) this.fiefLevels = { ...this.fiefLevels, ...p.fiefLevels };
    } catch {
      // ignore
    }
  }

  savePrefs(): void {
    try {
      localStorage.setItem(
        DLC_STORAGE_KEY,
        JSON.stringify({
          enabled: this.enabled,
          fiefLevels: this.fiefLevels,
        }),
      );
    } catch {
      // ignore
    }
  }

  isEnabled(id: string | null | undefined): boolean {
    if (!id) return true;
    return this.enabled[id as DlcId] ?? true;
  }

  toggleDlc(id: DlcId): boolean {
    this.enabled[id] = !this.enabled[id];
    this.savePrefs();
    return this.enabled[id];
  }

  activeCount(): number {
    return Object.values(this.enabled).filter(Boolean).length;
  }

  /**
   * Authentic Hero's Adventure DLC1 Vô Danh Gia Viên progression check (without SLG mode):
   * Unlocks via fief deed (`fief_deed_unlocked`), visiting Đại Lương (`visited_20200`) or Gia Viên (`visited_500`),
   * completing canonical StoryGraph `M20200-0` / `Fame-3` / `Fame-4`, Danh Vọng >= 3, or Admin mode.
   */
  isFiefUnlocked(
    flags: ReadonlySet<string>,
    fame: number,
    isAdmin = false,
    completedStories?: ReadonlySet<string>,
  ): boolean {
    if (!this.enabled.dlc1) return false;
    if (isAdmin || this.fiefUnlocked) return true;
    if (
      flags.has('fief_deed_unlocked') ||
      flags.has('visited_20200') ||
      flags.has('visited_500') ||
      flags.has('M20200-0') ||
      completedStories?.has('M20200-0') ||
      completedStories?.has('Fame-3') ||
      completedStories?.has('Fame-4') ||
      fame >= 3
    ) {
      this.fiefUnlocked = true;
      return true;
    }
    return false;
  }

  getBuildingLevel(id: string): number {
    return this.fiefLevels[id] ?? 0;
  }

  getUpgradeCost(b: FiefBuildingDef): number {
    const lv = this.getBuildingLevel(b.id);
    return Math.round(b.baseCost * (1 + lv * 0.6));
  }

  upgradeBuilding(b: FiefBuildingDef): boolean {
    const cur = this.getBuildingLevel(b.id);
    if (cur >= b.maxLevel) return false;
    this.fiefLevels[b.id] = cur + 1;
    this.savePrefs();
    return true;
  }

  getTotalFiefBonus(): Required<StatBonus> & { dailySilver: number; fiefScore: number } {
    const out = { maxHp: 0, maxMp: 0, atk: 0, def: 0, spd: 0, dailySilver: 0, fiefScore: 0 };
    if (!this.enabled.dlc1 || !this.fiefUnlocked) return out;
    for (const b of this.buildings) {
      const lv = this.getBuildingLevel(b.id);
      if (lv <= 0) continue;
      out.fiefScore += lv * 100;
      if (b.bonusType === 'maxHp') {
        out.maxHp += lv * 30;
        out.maxMp += lv * 15;
      } else if (b.bonusType === 'atk') {
        out.atk += lv * 6;
        out.def += lv * 3;
      } else if (b.bonusType === 'silver') {
        out.dailySilver += lv * 80;
      } else if (b.bonusType === 'pet') {
        out.spd += lv * 2;
        out.dailySilver += lv * 35;
      } else if (b.bonusType === 'fame') {
        out.def += lv * 4;
        out.dailySilver += lv * 50;
      } else {
        out.maxHp += lv * 15;
        out.dailySilver += lv * 40;
      }
    }
    return out;
  }

  reset(isAdmin = false): void {
    this.fiefUnlocked = isAdmin;
    if (!this.fiefShared) {
      this.fiefLevels = { fief_1: 1 };
    }
    this.lastHarvestDay = 0;
  }
}

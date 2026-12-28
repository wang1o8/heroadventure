/**
 * Authentic Story & Exploration Progressive Map Discovery System.
 * - Starts clean with only initial Vô Danh Địa Khu spots (Vô Danh Tiểu Thôn, Mê Tung Lâm, Miếu hoang).
 * - Reveals new locations & regions strictly as story flags, chapters, exploration visits, and DLCs progress.
 * - Supports short-term temporary quest locations (open while quest is active, auto-hidden once completed!).
 */

export interface TempLocationRule {
  mapId: string;
  label: string;
  /** Opens once ANY of these flags is set (or 'ALWAYS_ACT1' during chapter <= 1) */
  openFlags: string[];
  /** Automatically hides/closes once ANY of these flags is set */
  closeFlags: string[];
}

export const TEMP_QUEST_LOCATIONS: TempLocationRule[] = [
  {
    mapId: '1600',
    label: 'Thập Tự Pha (Sự kiện ngắn hạn)',
    openFlags: ['R20004-2', 'M1000-5'],
    closeFlags: ['M1600-1'],
  },
  {
    mapId: '5003',
    label: 'Trà Than (Hẹn trà ngắn hạn)',
    openFlags: ['M5003-0'],
    closeFlags: [],
  },
  {
    mapId: '5001',
    label: 'Bãi Tha Ma (Truy tung ngắn hạn)',
    openFlags: ['Pick-6'],
    closeFlags: ['R10099-3'],
  },
  {
    mapId: '2140',
    label: 'Yến Tử Ổ (Đột kích ngắn hạn)',
    openFlags: ['M20200-0', 'R10099-3'],
    closeFlags: ['School-2140-A'],
  },
];

function computeFameLevel(pts: number): number {
  if (pts <= 20) return Math.max(1, pts);
  if (pts >= 12000) return 10;
  if (pts >= 8000) return 9;
  if (pts >= 5000) return 8;
  if (pts >= 3000) return 7;
  if (pts >= 1800) return 6;
  if (pts >= 1000) return 5;
  if (pts >= 600) return 4;
  if (pts >= 300) return 3;
  if (pts >= 100) return 2;
  return 1;
}

const INITIAL_MAPS = ['1100', '1400', '1301'];
const INITIAL_REGIONS = ['1000'];

// Ordinary outdoor landmarks only. Scripted sites, secret rooms and instances
// require their own mapicon action or an actual visit.
const SCOUTABLE = new Set([
  '5007','5014','2100','2170','2010','2060','1500','2080','5008','5025',
  '2030','2110','2020','2040','2090','5009','2070','2050','5033','6000','5060','5063','5066',
]);

// Old builds added the entire group on Main10099-1 or Role1-6. Preserve any
// real visit and conservatively keep pins with a matching mapicon source.
const LEGACY_GROUP: Record<string, string[]> = {
  '5007': ['M1600-3','R10049-3-2','R10049-4','R10049-3-1'],
  '5014': ['R10049-2','M1600-4','R10099-8'],
  '2100': ['PLD-1-2','PLD-1-3','PLD-1-1','R20004-2','R20005-6','R10042-2','Guide10099-11'],
  '5061': ['M5061-0'],
  '2170': ['R10099-2','R20004-2','M1100-10'],
};

export interface DiscoverySnapshot {
  version?: number;
  hiddenIcons?: string[];
  misses?: [string,number][];
  discoveredMaps: string[];
  discoveredRegions: string[];
  completedTempMaps: string[];
  freeExplore: boolean;
}

export class WorldDiscovery {
  private discoveredMaps = new Set<string>(INITIAL_MAPS);
  private discoveredRegions = new Set<string>(INITIAL_REGIONS);
  private completedTempMaps = new Set<string>();
  private activeTempLabels = new Map<string, string>();
  private hiddenIcons = new Set<string>();
  private misses = new Map<string, number>();
  private legacyGroup = false;
  freeExplore = false;

  reset(freeExplore = false): void {
    this.discoveredMaps = new Set(INITIAL_MAPS);
    this.discoveredRegions = new Set(INITIAL_REGIONS);
    this.completedTempMaps = new Set();
    this.activeTempLabels.clear();
    this.hiddenIcons.clear();
    this.misses.clear();
    this.legacyGroup = false;
    this.freeExplore = freeExplore;
  }

  recordVisit(mapId: string, regionId?: string): void {
    this.discoveredMaps.add(mapId);
    if (regionId) this.discoveredRegions.add(regionId);
  }

  setMapIcon(id: string, show: boolean, region?: string): void {
    if (show) {
      this.hiddenIcons.delete(id);
      this.completedTempMaps.delete(id);
      this.recordVisit(id, region);
    } else {
      this.hiddenIcons.add(id);
      this.activeTempLabels.delete(id);
    }
  }

  tryDiscover(id: string, region: string, roll = Math.random): boolean {
    if (!SCOUTABLE.has(id) || !this.isRegionUnlocked(region) || this.hiddenIcons.has(id)
      || this.isLocationVisible(id) || this.completedTempMaps.has(id)) return false;
    const misses = this.misses.get(id) ?? 0;
    if (misses < 2 && roll() >= 0.6) {
      this.misses.set(id, misses + 1);
      return false;
    }
    this.misses.delete(id);
    this.recordVisit(id, region);
    return true;
  }

  /**
   * Synchronize visible regions, story locations, and short-term quest spots with StoryEngine & ScenarioVM state.
   */
  syncWithStory(
    flags: ReadonlySet<string>,
    isDlcEnabled: (id: string) => boolean,
    completedStories?: ReadonlySet<string>,
    fame = 0,
  ): void {
    const hasStoryOrFlag = (key: string): boolean =>
      flags.has(key) || (completedStories?.has(key) ?? false);
    const fameLevel = computeFameLevel(fame);

    // Base starting zone always open
    for (const m of INITIAL_MAPS) this.discoveredMaps.add(m);
    this.discoveredRegions.add('1000');

    if (this.legacyGroup) {
      this.legacyGroup = false;
      if (hasStoryOrFlag('Main10099-1') || hasStoryOrFlag('Role1-6') || hasStoryOrFlag('visited_5061')) {
        for (const [id, sources] of Object.entries(LEGACY_GROUP)) {
          if (!flags.has('visited_' + id) && !sources.some(hasStoryOrFlag)) this.discoveredMaps.delete(id);
        }
      }
    }

    // Regional progression exposes the transport hub only.
    if (
      hasStoryOrFlag('Role1-6') ||
      hasStoryOrFlag('left_nameless_village') ||
      hasStoryOrFlag('visited_5007') ||
      hasStoryOrFlag('visited_5014') ||
      hasStoryOrFlag('visited_20100') ||
      hasStoryOrFlag('visited_20200') ||
      hasStoryOrFlag('Fame-2') ||
      hasStoryOrFlag('Fame-3') ||
      fameLevel >= 2
    ) {
      this.discoveredRegions.add('1001');
      this.discoveredRegions.add('1002');
      this.discoveredMaps.add('20100');
      this.discoveredMaps.add('20200');
    }

    if (hasStoryOrFlag('M20200-0') || hasStoryOrFlag('M20200-1')) {
      this.discoveredRegions.add('1002');
      this.discoveredMaps.add('20200');
    }
    if (
      hasStoryOrFlag('visited_20300') ||
      (hasStoryOrFlag('visited_20200') && fameLevel >= 5) ||
      hasStoryOrFlag('Fame-7') ||
      hasStoryOrFlag('M20200-1') ||
      fameLevel >= 7
    ) {
      this.discoveredRegions.add('1003');
      this.discoveredRegions.add('1004');
      this.discoveredMaps.add('20300');
    }

    // Chapter 3 -> Late-game: Tây Vực, Bắc Cương & Đông Hải Quần Đảo (DLC4)
    if (
      hasStoryOrFlag('visited_20400') ||
      hasStoryOrFlag('Fame-12') ||
      fameLevel >= 9 ||
      (hasStoryOrFlag('visited_20300') && fameLevel >= 8)
    ) {
      this.discoveredRegions.add('1005');
      this.discoveredRegions.add('1006');
      this.discoveredMaps.add('20400');
      if (isDlcEnabled('dlc4')) {
        this.discoveredRegions.add('1007');
        this.discoveredMaps.add('20500');
      }
    }

    // Evaluate short-term temporary quest locations (open during quest, close & hide after done!)
    this.activeTempLabels.clear();
    for (const rule of TEMP_QUEST_LOCATIONS) {
      const closed = rule.closeFlags.some((f) => hasStoryOrFlag(f));
      if (closed) {
        this.completedTempMaps.add(rule.mapId);
        this.discoveredMaps.delete(rule.mapId);
        continue;
      }
      const opened = !this.hiddenIcons.has(rule.mapId) &&
        (this.discoveredMaps.has(rule.mapId) || rule.openFlags.some(hasStoryOrFlag));
      if (opened) {
        this.completedTempMaps.delete(rule.mapId);
        this.activeTempLabels.set(rule.mapId, rule.label);
      }
    }
  }

  isRegionUnlocked(regionId: string): boolean {
    if (this.freeExplore) return true;
    return this.discoveredRegions.has(regionId);
  }

  isTempActive(mapId: string): boolean {
    return this.activeTempLabels.has(mapId);
  }

  getTempLabel(mapId: string): string | null {
    return this.activeTempLabels.get(mapId) ?? null;
  }

  isTempCompleted(mapId: string): boolean {
    return this.completedTempMaps.has(mapId);
  }

  isLocationVisible(mapId: string, currentMapId?: string): boolean {
    if (mapId === currentMapId) return true;
    if (!this.freeExplore && this.hiddenIcons.has(mapId)) return false;
    // Completed temporary quest spots stay hidden even in freeExplore unless explicitly revisited
    if (this.completedTempMaps.has(mapId) && !this.freeExplore) return false;
    if (this.activeTempLabels.has(mapId)) return true;
    if (this.freeExplore) return true;
    return this.discoveredMaps.has(mapId);
  }

  getDiscoveredCount(): number {
    return [...new Set([...this.discoveredMaps, ...this.activeTempLabels.keys()])].filter(id => this.isLocationVisible(id)).length;
  }

  exportSnapshot(): DiscoverySnapshot {
    return {
      version: 2,
      hiddenIcons: [...this.hiddenIcons],
      misses: [...this.misses],
      discoveredMaps: [...this.discoveredMaps],
      discoveredRegions: [...this.discoveredRegions],
      completedTempMaps: [...this.completedTempMaps],
      freeExplore: this.freeExplore,
    };
  }

  importSnapshot(snap?: Partial<DiscoverySnapshot>): void {
    if (!snap) return;
    this.discoveredMaps = new Set([...INITIAL_MAPS, ...(snap.discoveredMaps ?? [])]);
    this.discoveredRegions = new Set([...INITIAL_REGIONS, ...(snap.discoveredRegions ?? [])]);
    this.completedTempMaps = new Set(snap.completedTempMaps ?? []);
    this.activeTempLabels.clear();
    this.legacyGroup = !snap.version;
    this.misses = new Map(snap.misses ?? []);
    this.hiddenIcons = new Set(snap.hiddenIcons ?? []);
    this.freeExplore = Boolean(snap.freeExplore);
  }
}

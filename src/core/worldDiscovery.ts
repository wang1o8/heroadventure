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
    openFlags: ['Role1-6', 'Main10099-1', 'visited_1100'],
    closeFlags: ['M1600-1'],
  },
  {
    mapId: '5003',
    label: 'Trà Than (Hẹn trà ngắn hạn)',
    openFlags: ['Main10099-1', 'M1100-1'],
    closeFlags: ['M5003-0'],
  },
  {
    mapId: '5001',
    label: 'Bãi Tha Ma (Truy tung ngắn hạn)',
    openFlags: ['visited_20200', 'M20200-0'],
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

export interface DiscoverySnapshot {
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
  freeExplore = false;

  reset(freeExplore = false): void {
    this.discoveredMaps = new Set(INITIAL_MAPS);
    this.discoveredRegions = new Set(INITIAL_REGIONS);
    this.completedTempMaps = new Set();
    this.activeTempLabels.clear();
    this.freeExplore = freeExplore;
  }

  recordVisit(mapId: string, regionId?: string): void {
    this.discoveredMaps.add(mapId);
    if (regionId) this.discoveredRegions.add(regionId);
    // Visiting major hubs reveals their natural immediate neighbors
    if (mapId === '1100') {
      this.discoveredMaps.add('1400');
      this.discoveredMaps.add('1301');
    } else if (mapId === '20200') {
      this.discoveredRegions.add('1002');
      for (const m of ['2020', '2030', '2040', '2150', '500']) this.discoveredMaps.add(m);
    } else if (mapId === '20100') {
      this.discoveredRegions.add('1001');
      for (const m of ['1500', '2060', '2080']) this.discoveredMaps.add(m);
    } else if (mapId === '20300') {
      this.discoveredRegions.add('1003');
      for (const m of ['2010', '2070', '2050', '2090']) this.discoveredMaps.add(m);
    } else if (mapId === '20400') {
      this.discoveredRegions.add('1005');
      this.discoveredMaps.add('2230');
    } else if (mapId === '20500') {
      this.discoveredRegions.add('1007');
      for (const m of ['2320', '2322', '2328', '2330', '5065']) this.discoveredMaps.add(m);
    }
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

    // Chapter 1 progression inside Vô Danh Địa Khu & local surroundings
    if (hasStoryOrFlag('Role1-6') || hasStoryOrFlag('visited_1200') || hasStoryOrFlag('M1200-0')) {
      this.discoveredMaps.add('1200'); // Thanh Phong Trại
      this.discoveredMaps.add('2170'); // Đại Vương Trại
    }
    if (hasStoryOrFlag('Role1-6') || hasStoryOrFlag('Main10099-1') || hasStoryOrFlag('visited_5061')) {
      this.discoveredMaps.add('5061'); // Mai Hoa Thôn
      this.discoveredMaps.add('5007'); // Bến đò Vô Danh
      this.discoveredMaps.add('5014'); // Trấn Tây Quan
      this.discoveredMaps.add('2100'); // Lâm Lang Quán
    }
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
      // Story reaches Hồi II (after Phá Miếu / leaving Vô Danh Tiểu Thôn): unlock Sở Tương, Trung Châu (Đại Lương), and major sects
      this.discoveredMaps.add('2100');
      this.discoveredRegions.add('1001');
      this.discoveredRegions.add('1002');
      for (const m of ['20100', '1500', '2060', '2080', '2010', '20200', '2020', '2030', '2040']) {
        this.discoveredMaps.add(m);
      }
      if (isDlcEnabled('dlc1')) this.discoveredMaps.add('500');
      if (isDlcEnabled('dlc2')) this.discoveredMaps.add('2150');
    }

    // Chapter 2 -> 3 progression: Đại Lương Thành -> Lâm An Thành & Đông Nam / Nam Cương
    if (hasStoryOrFlag('visited_20200') || hasStoryOrFlag('M20200-0') || hasStoryOrFlag('M20200-1')) {
      this.discoveredRegions.add('1002');
      for (const m of ['20200', '2020', '2030', '2040', '5062']) this.discoveredMaps.add(m);
      if (isDlcEnabled('dlc1')) this.discoveredMaps.add('500');
      if (isDlcEnabled('dlc2')) this.discoveredMaps.add('2150');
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
      for (const m of ['20300', '2010', '2070', '2050', '2090', '2120', '2190', '600']) {
        this.discoveredMaps.add(m);
      }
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
      for (const m of ['20400', '2230', '10140', '10141', '5059']) {
        this.discoveredMaps.add(m);
      }
      if (isDlcEnabled('dlc4')) {
        this.discoveredRegions.add('1007');
        for (const m of ['20500', '2320', '2322', '2328', '2330', '5065']) {
          this.discoveredMaps.add(m);
        }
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
      const opened = rule.openFlags.some((f) => hasStoryOrFlag(f));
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
    // Completed temporary quest spots stay hidden even in freeExplore unless explicitly revisited
    if (this.completedTempMaps.has(mapId) && !this.freeExplore) return false;
    if (this.activeTempLabels.has(mapId)) return true;
    if (this.freeExplore) return true;
    return this.discoveredMaps.has(mapId);
  }

  getDiscoveredCount(): number {
    return this.discoveredMaps.size + this.activeTempLabels.size;
  }

  exportSnapshot(): DiscoverySnapshot {
    return {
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
    this.freeExplore = Boolean(snap.freeExplore);
  }
}

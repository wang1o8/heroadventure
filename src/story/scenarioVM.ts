export interface StoryTimerRecord {
  storyId: string;
  timeoutNodeId: string;
  deadlineDay: number;
  deadlineQuarter: number;
  limitValue: number;
  unit: number; // 0 = quarter (khắc), 1 = day (ngày), 2 = turn (lượt)
  note?: boolean;
}

export interface ScenarioVMSnapshot {
  flags: string[];
  tagNums: Record<string, number>;
  endings: string[];
  activeTimers: StoryTimerRecord[];
  suspendedNodes?: Record<string, string[]>;
}

/**
 * @deprecated Temporary compatibility shim for main.ts until M6 wires StoryChapters.
 */
export type StoryChapter = Record<string, unknown>;

const QUARTERS_PER_DAY = 96; // 12 shichen * 8 ke/shichen

/**
 * GameFlagStore & Story State Machine Persistence (flags, numeric tags, unlocked endings, time-limit timers).
 * Replaces the legacy 10-step mock ScenarioVM while preserving the exported class name.
 */
export class ScenarioVM {
  flags = new Set<string>();
  tagNums = new Map<string, number>();
  endings = new Set<string>();
  activeTimers = new Map<string, StoryTimerRecord>();
  suspendedNodes = new Map<string, string[]>();

  /** @deprecated Temporary no-op shim for main.ts until M6 removes legacy chapter loading. */
  setChapters(_chapters: unknown[]): void {
    // Intentional no-op: linear 6-category chapters now live in StoryEngine (story_chapters.json).
  }

  /** @deprecated Temporary no-op shim for legacy callers. */
  async load(): Promise<void> {
    // Intentional no-op.
  }

  setFlag(flag: string): void {
    if (flag) this.flags.add(flag);
  }

  // Fame-35_56 introduces Công Tôn Hối and restores the real name.
  // No calendar slot exists for this actor. Other name changes can be disguises.
  recordNameReveal(uid: number, mode: number): boolean {
    if (uid !== 10140 || mode !== 0) return false;
    this.setFlag(`met_${uid}`);
    return true;
  }

  hasFlag(flag: string): boolean {
    return Boolean(flag) && this.flags.has(flag);
  }

  removeFlag(flag: string): boolean {
    return this.flags.delete(flag);
  }

  setTagNum(tag: string, value: number): void {
    if (!tag) return;
    this.tagNums.set(tag, Math.trunc(value));
  }

  getTagNum(tag: string): number {
    if (!tag) return 0;
    return this.tagNums.get(tag) ?? 0;
  }

  addTagNum(tag: string, delta: number): number {
    if (!tag) return 0;
    const next = Math.trunc(this.getTagNum(tag) + delta);
    this.tagNums.set(tag, next);
    return next;
  }

  unlockEnding(endingId: string): void {
    if (endingId) this.endings.add(endingId);
  }

  hasEnding(endingId: string): boolean {
    return Boolean(endingId) && this.endings.has(endingId);
  }

  /**
   * Register a TimeLimitNode deadline in days + quarters (96 quarters/day).
   * unit: 0 = quarter (khắc), 1 = day (ngày), 2 = turn (treated as 4 quarters per turn).
   */
  registerTimer(
    storyId: string,
    timeoutNodeId: string,
    limit: number,
    unit: number,
    currentDay: number,
    currentQuarter: number,
    note = false,
  ): StoryTimerRecord {
    const safeLimit = Math.max(1, Math.trunc(limit || 1));
    const addQuarters =
      unit === 1 ? safeLimit * QUARTERS_PER_DAY : unit === 2 ? safeLimit * 4 : safeLimit;
    const totalQ = (Math.max(1, currentDay) - 1) * QUARTERS_PER_DAY + Math.max(0, currentQuarter) + addQuarters;
    const deadlineDay = Math.floor(totalQ / QUARTERS_PER_DAY) + 1;
    const deadlineQuarter = totalQ % QUARTERS_PER_DAY;
    const rec: StoryTimerRecord = {
      storyId,
      timeoutNodeId,
      deadlineDay,
      deadlineQuarter,
      limitValue: safeLimit,
      unit,
      note,
    };
    this.activeTimers.set(storyId, rec);
    return rec;
  }

  cancelTimer(storyId: string): boolean {
    return this.activeTimers.delete(storyId);
  }

  getTimer(storyId: string): StoryTimerRecord | undefined {
    return this.activeTimers.get(storyId);
  }

  checkExpiredTimers(day: number, quarter: number): StoryTimerRecord[] {
    const expired: StoryTimerRecord[] = [];
    const curTotal = (Math.max(1, day) - 1) * QUARTERS_PER_DAY + Math.max(0, quarter);
    for (const [sid, rec] of this.activeTimers.entries()) {
      const deadTotal = (rec.deadlineDay - 1) * QUARTERS_PER_DAY + rec.deadlineQuarter;
      if (curTotal >= deadTotal) {
        expired.push(rec);
        this.activeTimers.delete(sid);
      }
    }
    return expired;
  }

  setSuspendedNodes(storyId: string, nodeIds: string[]): void {
    if (!storyId) return;
    const clean = [...new Set(nodeIds.filter(Boolean))];
    if (clean.length === 0) {
      this.suspendedNodes.delete(storyId);
    } else {
      this.suspendedNodes.set(storyId, clean);
    }
  }

  getSuspendedNodes(storyId: string): string[] {
    return this.suspendedNodes.get(storyId) ?? [];
  }

  clearSuspendedNodes(storyId: string): boolean {
    return this.suspendedNodes.delete(storyId);
  }

  getAllSuspendedNodes(): Record<string, string[]> {
    const out: Record<string, string[]> = {};
    for (const [sid, nids] of this.suspendedNodes.entries()) {
      if (nids.length > 0) out[sid] = [...nids];
    }
    return out;
  }

  serialize(): ScenarioVMSnapshot {
    const tagNumsObj: Record<string, number> = {};
    for (const [k, v] of this.tagNums.entries()) {
      tagNumsObj[k] = v;
    }
    return {
      flags: [...this.flags],
      tagNums: tagNumsObj,
      endings: [...this.endings],
      activeTimers: [...this.activeTimers.values()],
      suspendedNodes: this.getAllSuspendedNodes(),
    };
  }

  hydrate(data?: Partial<ScenarioVMSnapshot> | null): void {
    this.reset();
    if (!data) return;
    for (const f of data.flags ?? []) {
      if (f) this.flags.add(f);
    }
    if (data.tagNums) {
      for (const [k, v] of Object.entries(data.tagNums)) {
        if (k && typeof v === 'number' && Number.isFinite(v)) {
          this.tagNums.set(k, Math.trunc(v));
        }
      }
    }
    for (const e of data.endings ?? []) {
      if (e) this.endings.add(e);
    }
    for (const t of data.activeTimers ?? []) {
      // An empty node is a valid timeout: the scheduler marks the story expired.
      if (t?.storyId && typeof t.timeoutNodeId === 'string' &&
          Number.isFinite(t.deadlineDay) && Number.isFinite(t.deadlineQuarter)) {
        this.activeTimers.set(t.storyId, { ...t });
      }
    }
    if (data.suspendedNodes) {
      for (const [sid, nids] of Object.entries(data.suspendedNodes)) {
        if (sid && Array.isArray(nids) && nids.length > 0) {
          this.setSuspendedNodes(sid, nids);
        }
      }
    }
  }

  reset(): void {
    this.flags.clear();
    this.tagNums.clear();
    this.endings.clear();
    this.activeTimers.clear();
    this.suspendedNodes.clear();
  }
}

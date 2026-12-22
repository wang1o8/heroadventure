export interface StoryChapter {
  id: string;
  chapterNum: number;
  title: string;
  mapId: string;
  summary: string;
  steps: Array<{
    id: string;
    label: string;
    doneFlag: string;
    hint: string;
    rewardSilver?: number;
    rewardItemId?: string;
    actionType?: 'travel' | 'battle';
    actionTarget?: string;
  }>;
}

/**
 * Lightweight Scenario State Machine tracking story flags, chapters & unlocked endings.
 */
export class ScenarioVM {
  flags = new Set<string>();
  endings = new Set<string>();
  chapters: StoryChapter[] = [];

  setChapters(chapters: StoryChapter[]): void {
    this.chapters = chapters;
  }

  setFlag(flag: string): void {
    this.flags.add(flag);
  }

  hasFlag(flag: string): boolean {
    if (flag === 'reunion_20200' && (this.flags.has('talked_npc_ly_su_su') || this.flags.has('talked_npc_hoa_thanh_thanh'))) return true;
    return this.flags.has(flag);
  }

  unlockEnding(endingId: string): void {
    this.endings.add(endingId);
  }

  getActiveStep(): { chapter: StoryChapter; step: StoryChapter['steps'][number] } | null {
    for (const ch of this.chapters) {
      for (const st of ch.steps) {
        if (!this.hasFlag(st.doneFlag)) {
          return { chapter: ch, step: st };
        }
      }
    }
    return null;
  }

  getProgressPercent(): number {
    let total = 0;
    let done = 0;
    for (const ch of this.chapters) {
      for (const st of ch.steps) {
        total++;
        if (this.hasFlag(st.doneFlag)) done++;
      }
    }
    return total === 0 ? 0 : Math.round((done / total) * 100);
  }

  reset(): void {
    this.flags.clear();
    this.endings.clear();
  }
}

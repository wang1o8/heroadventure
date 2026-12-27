import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { TimeSystem } from '../src/core/timeSystem';
import { quarterOfDay } from '../src/world/npcCalendar';
import { ScenarioVM } from '../src/story/scenarioVM';
import { evaluateCondition } from '../src/story/stateMachineEvaluator';
import { createStoryScheduler } from '../src/story/storyScheduler';
import type { MasterStoryGraph, StoryEvaluationContext } from '../src/story/storyEngine';

function makeBaseCtx(overrides: Partial<StoryEvaluationContext> = {}): StoryEvaluationContext {
  return {
    day: 1,
    quarter: quarterOfDay(4),
    currentMapId: '5006',
    currentWorldMapId: '',
    onWorldMap: false,
    flags: new Set<string>(),
    completedStories: new Set<string>(),
    closedStories: new Set<string>(),
    timedOutStories: new Set<string>(),
    activeStories: new Set<string>(),
    scenario: new ScenarioVM(),
    ...overrides,
  } as StoryEvaluationContext;
}

describe('Regression: Sleep & Meditation Time Progression', () => {
  it('TimeSystem.tick advances 5x faster during meditation/sit scaling', () => {
    const normal = new TimeSystem();
    const meditating = new TimeSystem();
    normal.tick(5);
    meditating.tick(5 * 5);
    expect(normal.hour).toBeCloseTo(4.2, 5);
    expect(meditating.hour).toBeCloseTo(5.0, 5);
    expect(meditating.hour - 4).toBeCloseTo((normal.hour - 4) * 5, 5);
  });

  it('ForestWaitElapsed evaluates true after advancing shichen past due time (including midnight rollover)', () => {
    const scenario = new ScenarioVM();
    const ts = new TimeSystem();
    ts.day = 1;
    ts.hour = 11.0; // quarter 88
    const startQ = quarterOfDay(ts.hour);
    const due = ts.day * 96 + startQ + 10; // crosses midnight into day 2
    scenario.setTagNum('forestVisitorDue', due);

    const beforeCtx = makeBaseCtx({ scenario, day: ts.day, quarter: startQ, currentMapId: '5006' });
    expect(evaluateCondition({ c: 'ForestWaitElapsed' }, beforeCtx)).toBe(false);

    ts.advanceShichen(2); // day 2, hour 1.0 -> quarter 8 -> 2*96+8 = 200 >= 194
    const afterCtx = makeBaseCtx({
      scenario,
      day: ts.day,
      quarter: quarterOfDay(ts.hour),
      currentMapId: '5006',
    });
    expect(evaluateCondition({ c: 'ForestWaitElapsed' }, afterCtx)).toBe(true);
    expect(evaluateCondition({ c: 'ForestWaitElapsed' }, { ...afterCtx, currentMapId: '1301' })).toBe(false);
  });

  it('BetweenClockCondition handles normal and overnight windows and GameDayPassCondition checks day rollover', () => {
    const ts = new TimeSystem();
    ts.day = 1;
    ts.hour = 4.0; // quarter 32
    expect(evaluateCondition({ c: 'BetweenClockCondition', start: 32, end: 48 }, makeBaseCtx({ day: ts.day, quarter: quarterOfDay(ts.hour) }))).toBe(true);
    expect(evaluateCondition({ c: 'BetweenClockCondition', start: 80, end: 16 }, makeBaseCtx({ day: ts.day, quarter: quarterOfDay(ts.hour) }))).toBe(false);
    expect(evaluateCondition({ c: 'GameDayPassCondition', num: 2 }, makeBaseCtx({ day: ts.day }))).toBe(false);

    ts.advanceShichen(8); // day 2, hour 0.0 -> quarter 0
    expect(ts.day).toBe(2);
    expect(evaluateCondition({ c: 'BetweenClockCondition', start: 80, end: 16 }, makeBaseCtx({ day: ts.day, quarter: quarterOfDay(ts.hour) }))).toBe(true);
    expect(evaluateCondition({ c: 'GameDayPassCondition', num: 2 }, makeBaseCtx({ day: ts.day }))).toBe(true);
  });

  it('storyScheduler shichen_tick triggers graphs gated by ForestWaitElapsed', async () => {
    const graph: MasterStoryGraph = {
      id: 'TestForestWait',
      start: 'n1',
      maps: ['5006'],
      openConds: [{ c: 'ForestWaitElapsed' }],
      nodes: { n1: { t: 'pass' } },
    } as MasterStoryGraph;

    const startScene = vi.fn();
    const scenario = new ScenarioVM();
    scenario.setTagNum('forestVisitorDue', 100);

    const storyEngine = {
      index: { global: [] },
      pendingFight: null,
      encounterDays: new Map<string, number>(),
      suspendedNodes: {},
      getPendingMapStories: vi.fn(async () => [{ graph, initialNodeId: 'n1' }]),
      getMapStoryIds: vi.fn(() => []),
      courtBackgroundIds: vi.fn(() => []),
      isDirectedStory: vi.fn(() => false),
      getSuspendedNodeIds: vi.fn(() => []),
      isStoryEnded: vi.fn(() => false),
    };

    const scheduler = createStoryScheduler({
      storyEngine: storyEngine as never,
      scenario,
      worldMapUI: { isOpen: false, isRegionOpen: false, close: () => {} },
      mapIdNow: () => '5006',
      blocked: () => false,
      buildStoryEvalContext: () => makeBaseCtx({ scenario, day: 2, quarter: 16, currentMapId: '5006' }),
      buildHeadlessStoryCallbacks: () => ({} as never),
      startScene,
    });

    await scheduler.checkAndTriggerMapStories({ trigger: 'shichen_tick', onWorldMap: false });
    expect(startScene).toHaveBeenCalledTimes(1);
    expect(startScene).toHaveBeenCalledWith(graph, 'n1');
  });

  it('main.ts wires immediate timer/story checks on sleep and fast-forwards time while meditating', () => {
    const src = fs.readFileSync(path.resolve(__dirname, '../src/main.ts'), 'utf8');
    const sleepIdx = src.indexOf('onSleepHours: (hours) =>');
    expect(sleepIdx).toBeGreaterThan(-1);
    const sleepBlock = src.slice(sleepIdx, sleepIdx + 2200);
    expect(sleepBlock).toContain('worldInteractables.onDayChanged(timeSystem.day)');
    expect(sleepBlock).toContain('lastTickQuarter = -1');
    expect(sleepBlock).toContain('scenario.checkExpiredTimers(timeSystem.day, qNow)');
    expect(sleepBlock).toContain('handleExpiredStoryTimers(expiredTimers)');
    expect(sleepBlock).toContain('runPendingHeadlessChecks(false)');
    expect(sleepBlock).toContain("checkAndTriggerMapStories({ trigger: 'shichen_tick'");

    expect(src).toMatch(/isRecovering\s*=\s*sitManager\.sitting\s*\|\|\s*meditationManager\.meditating/);
    expect(src).toMatch(/timeSystem\.tick\(isRecovering\s*\?\s*dt\s*\*\s*5\s*:\s*dt\)/);
    expect(src).toContain('hero.setRestState(sitManager.sitting, meditationManager.meditating)');
    expect(src).toContain("r13Susp.some((id) => id === 'n4' || id === 'n7' || id === 'n21') && !scenario.getTimer('Role1-3')");
  });

  it('Role1-3 at map 1301 transitions n38 -> handleExpiredStoryTimers -> n13 -> n29 (Role1-3-2_3) after sleeping 3+ shichen', async () => {
    const g07 = JSON.parse(
      fs.readFileSync(path.resolve(__dirname, '../public/data/story/graphs/g07.json'), 'utf8'),
    ) as Record<string, MasterStoryGraph>;
    const role13 = g07['Role1-3'];
    expect(role13).toBeTruthy();
    expect(role13.nodes.n38?.t).toBe('timelimit');
    expect(role13.nodes.n38?.limit).toBe(24);
    expect(role13.nodes.n38?.timeout).toBe('n13');
    expect(role13.nodes.n29?.k).toBe('Role1-3-2_3');
    expect(role13.nodes.n23?.k).toBe('Role1-3-2_2');

    const scenario = new ScenarioVM();
    const ts = new TimeSystem();
    ts.day = 1;
    ts.hour = 4.0;
    const startQ = quarterOfDay(ts.hour);
    scenario.registerTimer('Role1-3', 'n13', 24, 0, ts.day, startQ, false);
    scenario.setSuspendedNodes('Role1-3', ['n4', 'n7', 'n21']);
    scenario.setFlag('Role1-1_save_luo');

    // Before 3 shichen pass: timer has not expired yet
    ts.advanceShichen(2); // +16 quarters < 24
    expect(scenario.checkExpiredTimers(ts.day, quarterOfDay(ts.hour))).toHaveLength(0);

    // After sleeping another 2 shichen (total 4 shichen = 32 quarters >= 24): expires -> n13
    ts.advanceShichen(2);
    const expired = scenario.checkExpiredTimers(ts.day, quarterOfDay(ts.hour));
    expect(expired).toHaveLength(1);
    expect(expired[0].storyId).toBe('Role1-3');
    expect(expired[0].timeoutNodeId).toBe('n13');

    const suspendedMap: Record<string, string[]> = { 'Role1-3': ['n4', 'n7', 'n21'] };
    const startScene = vi.fn();
    const storyEngine = {
      index: { global: [] },
      pendingFight: null,
      encounterDays: new Map<string, number>(),
      suspendedNodes: suspendedMap,
      isStoryEnded: vi.fn(() => false),
      getStoryGraph: vi.fn(async (id: string) => (id === 'Role1-3' ? role13 : null)),
      suspendStory: vi.fn((sid: string, ids: string[], sc?: ScenarioVM) => {
        suspendedMap[sid] = ids;
        sc?.setSuspendedNodes(sid, ids);
      }),
      markTimedOut: vi.fn(),
      getPendingMapStories: vi.fn(async () => [{ graph: role13, initialNodeId: suspendedMap['Role1-3']?.[0] ?? 'n13' }]),
      getMapStoryIds: vi.fn(() => ['Role1-3']),
      courtBackgroundIds: vi.fn(() => []),
      isDirectedStory: vi.fn(() => true),
      getSuspendedNodeIds: vi.fn((sid: string) => suspendedMap[sid] ?? []),
    };

    const scheduler = createStoryScheduler({
      storyEngine: storyEngine as never,
      scenario,
      worldMapUI: { isOpen: false, isRegionOpen: false, close: () => {} },
      mapIdNow: () => '1301',
      blocked: () => false,
      buildStoryEvalContext: () =>
        makeBaseCtx({
          scenario,
          day: ts.day,
          quarter: quarterOfDay(ts.hour),
          currentMapId: '1301',
          flags: new Set(['Role1-1_save_luo']),
        }),
      buildHeadlessStoryCallbacks: () => ({} as never),
      startScene,
    });

    await scheduler.handleExpiredStoryTimers(expired);
    expect(suspendedMap['Role1-3']).toEqual(['n13']);
    expect(startScene).toHaveBeenCalledTimes(1);
    expect(startScene).toHaveBeenCalledWith(role13, 'n13');
    // From n13, Role1-1_save_luo selects n28 -> n29 (Role1-3-2_3)
    expect(role13.nodes.n13.nexts).toEqual(['n25', 'n28']);
    expect(role13.nodes.n28.nx).toBe('n29');
  });

  it('hero.ts and animator.ts support sit, rest1, sitspe1, and qianxing clips for character 100', () => {
    const manifest = JSON.parse(
      fs.readFileSync(path.resolve(__dirname, '../public/data/characters_manifest.json'), 'utf8'),
    ) as Record<string, Record<string, Record<string, string[]>>>;
    for (const dir of ['Z', 'B'] as const) {
      for (const clip of ['sit', 'rest1', 'sitspe1', 'qianxing']) {
        expect(manifest['100']?.[dir]?.[clip]?.length ?? 0).toBeGreaterThan(0);
      }
    }
    const heroSrc = fs.readFileSync(path.resolve(__dirname, '../src/world/hero.ts'), 'utf8');
    expect(heroSrc).toContain("this.animator.preload(['sit', 'rest1', 'sitspe1', 'qianxing'], ['Z', 'B'])");
    expect(heroSrc).toContain("action = moved ? 'qianxing' : 'stand1'");
    expect(heroSrc).toContain("action = 'sitspe1'");
    expect(heroSrc).toContain("action = 'rest1'");
  });
});

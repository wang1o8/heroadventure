import { describe, it, expect, beforeEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { Container } from 'pixi.js';
import { ScenarioVM } from '../src/story/scenarioVM';
import {
  compareValue,
  evaluateCondition,
  evaluateConditions,
  executeActionNode,
  describeFailedConditions,
  formatConditionLockReason,
  type StoryEvaluationContext,
  type StoryExecutionCallbacks,
} from '../src/story/stateMachineEvaluator';
import { StoryEngine, type MasterStoryGraph, type CompiledStoryChapters, type StoryIndex, type StoryNode } from '../src/story/storyEngine';
import { DlcSystem } from '../src/core/dlcSystem';
import { CollisionGrid } from '../src/core/collision';
import { RelationStore } from '../src/core/relations';
import { cellKey } from '../src/core/isoMath';
import { StoryDirector, mapUnityAction, resolveUnityAction } from '../src/world/storyDirector';
import { WorldInteractables, dispatchInteractHook } from '../src/world/worldInteractables';
import { NpcManager } from '../src/world/npcManager';
import { NpcCalendar } from '../src/world/npcCalendar';
import {
  computeSequentialCueSchedule,
  formatChoiceFallback,
  formatStoryText,
  liftChoicesFromTargets,
  resolveScenNextNode,
  resolveStoryStartNode,
  selectNextFromTargets,
} from '../src/react/StoryEventModal';
import type { MapData } from '../src/types';

const WEB_GAME_DIR = path.resolve(__dirname, '..');

function ensureStoragePolyfill(): void {
  if (typeof globalThis.localStorage === 'undefined') {
    const store = new Map<string, string>();
    (globalThis as unknown as { localStorage: Storage }).localStorage = {
      get length() {
        return store.size;
      },
      clear: () => store.clear(),
      getItem: (k: string) => store.get(k) ?? null,
      key: (i: number) => Array.from(store.keys())[i] ?? null,
      removeItem: (k: string) => {
        store.delete(k);
      },
      setItem: (k: string, v: string) => {
        store.set(k, String(v));
      },
    };
  }
}

describe('ScenarioVM & Legacy Cleanup', () => {
  beforeEach(() => {
    ensureStoragePolyfill();
  });

  it('tracks flags, numeric tags, endings, and time-limit timers with serialization', () => {
    const vm = new ScenarioVM();
    vm.setFlag('visited_1100');
    expect(vm.hasFlag('visited_1100')).toBe(true);
    expect(vm.removeFlag('visited_1100')).toBe(true);
    expect(vm.hasFlag('visited_1100')).toBe(false);

    vm.setTagNum('duel_wins', 2);
    expect(vm.addTagNum('duel_wins', 3)).toBe(5);
    expect(vm.getTagNum('duel_wins')).toBe(5);

    vm.unlockEnding('end005');
    expect(vm.hasEnding('end005')).toBe(true);

    // unit = 1 (day): 2 days from day 1 quarter 8 -> day 3 quarter 8
    const timer = vm.registerTimer('M20100-12', 'n_timeout', 2, 1, 1, 8, true);
    expect(timer.deadlineDay).toBe(3);
    expect(timer.deadlineQuarter).toBe(8);
    expect(vm.checkExpiredTimers(2, 90)).toEqual([]);
    const expired = vm.checkExpiredTimers(3, 8);
    expect(expired.map((t) => t.storyId)).toEqual(['M20100-12']);
    expect(vm.getTimer('M20100-12')).toBeUndefined();

    vm.setFlag('persisted_flag');
    vm.registerTimer('R10099-1', 'n9', 4, 0, 1, 0);
    const snap = vm.serialize();
    const vm2 = new ScenarioVM();
    vm2.hydrate(snap);
    expect(vm2.hasFlag('persisted_flag')).toBe(true);
    expect(vm2.getTagNum('duel_wins')).toBe(5);
    expect(vm2.hasEnding('end005')).toBe(true);
    expect(vm2.getTimer('R10099-1')?.timeoutNodeId).toBe('n9');
  });

  it('has zero runtime dependency on deleted scenarios.json in storyEngine/scenarioVM/JournalModal', () => {
    const files = [
      path.join(WEB_GAME_DIR, 'src', 'story', 'scenarioVM.ts'),
      path.join(WEB_GAME_DIR, 'src', 'story', 'storyEngine.ts'),
      path.join(WEB_GAME_DIR, 'src', 'react', 'JournalModal.tsx'),
    ];
    for (const f of files) {
      const text = fs.readFileSync(f, 'utf8');
      expect(text.includes('scenarios.json')).toBe(false);
    }
  });
});

describe('DlcSystem (DLC1-5, NO SLG, canonical Fief unlock)', () => {
  beforeEach(() => {
    ensureStoragePolyfill();
    localStorage.clear();
  });

  it('maps GameDlcMode 1..5 including DLC5 and evaluates InstallDLC bitmasks', () => {
    const dlc = new DlcSystem();
    expect(dlc.slgModeExcluded).toBe(true);
    expect(DlcSystem.mapGameDlcMode(1)).toBe('dlc1');
    expect(DlcSystem.mapGameDlcMode(5)).toBe('dlc5');
    expect(DlcSystem.mapGameDlcMode(99)).toBeNull();

    // DLC1=2, DLC2=4, DLC3=8, DLC4=16, DLC5=32
    expect(dlc.isDlcMaskEnabled(32)).toBe(true);
    expect(dlc.isDlcMaskEnabled(20)).toBe(true); // DLC2 | DLC4
    expect(dlc.toggleDlc('dlc5')).toBe(false);
    expect(dlc.isDlcMaskEnabled(32)).toBe(false);
    expect(dlc.isDlcMaskEnabled(5)).toBe(false);
  });

  it('unlocks Fief via canonical flags/stories/fame and ignores deleted mock flags', () => {
    const dlc = new DlcSystem();
    const mockFlags = new Set(['won_bandit_ambush', 'reunion_20200', 'won_sword_master_duel']);
    expect(dlc.isFiefUnlocked(mockFlags, 1, false, new Set())).toBe(false);

    expect(dlc.isFiefUnlocked(new Set(), 1, false, new Set(['M20200-0']))).toBe(true);

    dlc.reset(false);
    expect(dlc.isFiefUnlocked(new Set(['visited_500']), 1, false)).toBe(true);

    dlc.reset(false);
    expect(dlc.isFiefUnlocked(new Set(), 3, false)).toBe(true);
  });
});

describe('WuLin.StateMachine Evaluator & StoryEngine', () => {
  let vm: ScenarioVM;
  let baseCtx: StoryEvaluationContext;

  beforeEach(() => {
    ensureStoragePolyfill();
    vm = new ScenarioVM();
    baseCtx = {
      scenario: vm,
      flags: vm.flags,
      completedStories: new Set(['Role1-1']),
      closedStories: new Set(),
      timedOutStories: new Set(),
      currentMapId: '20100',
      day: 45, // Lunar month 2, day 15
      quarter: 20,
      silver: 1200,
      fame: 5,
      joinedFaction: '2010',
      eliminatedFactions: new Set(['1010']),
      lastBattleResult: 1,
      isDlcMaskEnabled: (mask) => new DlcSystem().isDlcMaskEnabled(mask),
      getKungfuLevel: (kfId) => (kfId === 'kf_51601' ? 8 : 0),
      getFactionFame: (fid) => (fid === '2010' ? 60 : 0),
    };
  });

  it('evaluates LunarCalendar, Faction, KungfuLevel, BetweenClock, TagNum, and HaveDlcCondition (incl. DLC5)', () => {
    expect(evaluateCondition({ c: 'LunarCalendarCondition', month: 2, day: 15 }, baseCtx)).toBe(true);
    expect(evaluateCondition({ c: 'LunarCalendarCondition', month: 3, day: 1 }, baseCtx)).toBe(false);
    expect(evaluateCondition({ c: 'LunarCalendarCondition', month: 3, day: 1, neg: 1 }, baseCtx)).toBe(true);

    expect(evaluateCondition({ c: 'HaveFactionCondition', faction: '2010' }, baseCtx)).toBe(true);
    expect(evaluateCondition({ c: 'FactionFameCondition', faction: '2010', val: 50 }, baseCtx)).toBe(true);
    expect(evaluateCondition({ c: 'FactionElimatedCondition', faction: '1010' }, baseCtx)).toBe(true);

    expect(evaluateCondition({ c: 'KungfuLevelCondition', kungfuId: 'kf_51601', lv: 8 }, baseCtx)).toBe(true);
    expect(evaluateCondition({ c: 'KungfuLevelCondition', kungfuId: 'kf_51601', lv: 10 }, baseCtx)).toBe(false);

    expect(evaluateCondition({ c: 'BetweenClockCondition', start: 16, end: 32 }, baseCtx)).toBe(true);
    expect(evaluateCondition({ c: 'BetweenClockCondition', start: 80, end: 24 }, baseCtx)).toBe(true); // wrap-around

    expect(evaluateCondition({ c: 'HaveDlcCondition', dlc: 32 }, baseCtx)).toBe(true);

    vm.setTagNum('clues', 3);
    expect(evaluateCondition({ c: 'CheckTagNumCondition', tag: 'clues', cmp: 3, val: 3 }, baseCtx)).toBe(true);

    const failReasons = describeFailedConditions(
      [{ c: 'KungfuLevelCondition', kungfuId: 'kf_51601', lv: 10 }],
      baseCtx,
    );
    expect(failReasons.length).toBe(1);
    expect(failReasons[0]).toContain('kf_51601');
  });

  it('executes TimeLimit, Random, Minigame suspend nodes, CustomFightNode + resumeAfterFight, and GameEndingNode', () => {
    const events: string[] = [];
    let lastFightReq = null as ReturnType<StoryEngine['resumeAfterFight']> | unknown;

    const cb: StoryExecutionCallbacks = {
      onTimeLimit: (sid, toId) => events.push(`timelimit:${sid}->${toId}`),
      onTimeLimitCancel: (sid) => events.push(`cancel:${sid}`),
      onStoryTimeout: (sid) => events.push(`timeout:${sid}`),
      onMoney: (d) => events.push(`money:${d}`),
      onNews: (_t, _k, m) => events.push(`news:${m}`),
      onFactionFame: (f, d) => events.push(`fac_fame:${f}:${d}`),
    };

    const tl = executeActionNode(
      { t: 'timelimit', limit: 3, unit: 0, timeout: 'n_to', go: 'n_go', note: true },
      'TestTimer',
      'Test',
      baseCtx,
      cb,
    );
    expect(tl.nextNodeId).toBe('n_go');
    expect(vm.getTimer('TestTimer')?.timeoutNodeId).toBe('n_to');

    const toRes = executeActionNode({ t: 'story_timeout', nx: null }, 'TestTimer', 'Test', baseCtx, cb);
    expect(toRes.nextNodeId).toBeNull();
    expect(vm.hasFlag('timeout_TestTimer')).toBe(true);

    const cancelRes = executeActionNode({ t: 'timelimit_cancel', nx: 'n_next' }, 'TestTimer', 'Test', baseCtx, cb);
    expect(cancelRes.nextNodeId).toBe('n_next');
    expect(vm.getTimer('TestTimer')).toBeUndefined();

    const randPass = executeActionNode(
      { t: 'pass', rand: [{ w: 100, to: 'branch_a' }] },
      'TestRand',
      'Test',
      baseCtx,
      cb,
    );
    expect(randPass.nextNodeId).toBe('branch_a');

    expect(executeActionNode({ t: 'auction', win: 'w1', uiOut: 'o1' }, 'S1', 'S1', baseCtx, cb).suspendReason).toBe('auction');
    expect(executeActionNode({ t: 'sicbo', player: 'p1', banker: 'b1' }, 'S1', 'S1', baseCtx, cb).suspendReason).toBe('sicbo');
    expect(executeActionNode({ t: 'riddles', win: 'rw', lose: 'rl' }, 'S1', 'S1', baseCtx, cb).suspendReason).toBe('riddles');

    const fightStep = executeActionNode(
      {
        t: 'fight',
        b: 'Battle_20100_1',
        mode: 'predefined',
        win: 'n_win',
        lose: 'n_lose',
        escape: 'n_esc',
      },
      'M20100-1',
      'Sở Tương',
      baseCtx,
      cb,
    );
    expect(fightStep.suspendReason).toBe('fight');
    expect(fightStep.fightRequest?.battleId).toBe('Battle_20100_1');

    const engine = new StoryEngine();
    engine.setPendingFight(fightStep.fightRequest!);
    lastFightReq = engine.resumeAfterFight('win');
    expect(lastFightReq).toEqual({ storyId: 'M20100-1', nextNodeId: 'n_win' });

    engine.setPendingFight(fightStep.fightRequest!);
    expect(engine.resumeAfterFight('escape')).toEqual({ storyId: 'M20100-1', nextNodeId: 'n_esc' });

    const endStep = executeActionNode({ t: 'ending', id: 'end005' }, 'MainEnd', 'End', baseCtx, cb);
    expect(endStep.suspendReason).toBe('ending');

    executeActionNode({ t: 'money', v: 250, nx: null }, 'S1', 'S1', baseCtx, cb);
    executeActionNode({ t: 'news', newsType: 1, m: 'Tin mới', nx: null }, 'S1', 'S1', baseCtx, cb);
    executeActionNode({ t: 'faction_fame', faction: '2010', v: 15, nx: null }, 'S1', 'S1', baseCtx, cb);
    expect(events).toContain('money:250');
    expect(events).toContain('news:Tin mới');
    expect(events).toContain('fac_fame:2010:15');
  });

  it('silently executes headless StoryGraphs without opening StoryEventModal and loads real M1 chapters/graphs', async () => {
    const engine = new StoryEngine();
    const index = JSON.parse(
      fs.readFileSync(path.join(WEB_GAME_DIR, 'public', 'data', 'story', 'story_index.json'), 'utf8'),
    ) as StoryIndex;
    const chapters = JSON.parse(
      fs.readFileSync(path.join(WEB_GAME_DIR, 'public', 'data', 'story', 'story_chapters.json'), 'utf8'),
    ) as CompiledStoryChapters;

    engine.index = index;
    engine.chaptersData = chapters;
    expect(engine.getCategories().length).toBe(6);
    expect(
      engine.getChaptersByCategory('dlc_routes').some((c) => c.dlcRequired === 'dlc5' && c.title.includes('Thanh Phong Di Ngân')),
    ).toBe(true);

    // Load a real compiled headless graph from M1 shard data (e.g. MCTZ001 or B1000-21)
    const meta = index.storyMeta['B1000-21'];
    expect(meta).toBeDefined();
    const shard = JSON.parse(
      fs.readFileSync(
        path.join(WEB_GAME_DIR, 'public', 'data', 'story', 'graphs', `g${String(meta[0]).padStart(2, '0')}.json`),
        'utf8',
      ),
    ) as Record<string, MasterStoryGraph>;
    const realHeadless = shard['B1000-21'];
    expect(realHeadless).toBeDefined();
    expect(realHeadless.headless).toBe(true);

    const syntheticHeadless: MasterStoryGraph = {
      id: 'Headless_Test_1',
      title: 'Silent Trigger',
      start: 'n1',
      maps: ['1100'],
      npcs: [],
      req: [],
      forbid: [],
      scens: [],
      headless: true,
      nodes: {
        n1: { t: 'flag', tag: 'silent_flag_ok', nx: 'n2' },
        n2: { t: 'tagnum', tag: 'silent_counter', v: 4, mode: 1, nx: 'n3' },
        n3: { t: 'faction_fame', faction: '2010', v: 10, nx: null },
      },
    };

    let facDelta = 0;
    const executed = await engine.executeHeadlessGraph(syntheticHeadless, baseCtx, {
      onFactionFame: (_f, d) => {
        facDelta += d;
      },
    });
    expect(executed).toBe(true);
    expect(vm.hasFlag('silent_flag_ok')).toBe(true);
    expect(vm.getTagNum('silent_counter')).toBe(4);
    expect(facDelta).toBe(10);
    expect(engine.completedStories.has('Headless_Test_1')).toBe(true);
  });
});

describe('StoryDirector Choreography & CollisionGrid Door Overrides', () => {
  it('executes MapDoorNode -> CollisionGrid.setDoorBlocked, MapGateWayVisibleNode, WeatherRain/Snow, and FlockScareNode', () => {
    const mapData: MapData = {
      id: 'test_map',
      name: 'Test Map',
      layers: [['Ground', 0]],
      refs: [['tile0', 'Ground_0']],
      rows: [
        [0, 0, 0, 0],
        [0, 0, 64, 0],
        [0, 0, 32, 16],
      ],
      blockers: [],
      gateways: [{ x: 1, y: 1, targetMapId: '1100', targetX: 0, targetY: 0, enabled: true }],
      doors: [
        {
          id: 'door_1',
          saveId: 77,
          open: false,
          x: 1,
          y: 0,
          passPos: [{ x: 1, y: 0 }],
        },
      ],
      boxes: [],
      gatherings: [],
      misc: [],
      spawns: [{ x: 0, y: 0 }],
    };

    const grid = new CollisionGrid(mapData);
    expect(grid.isDoorBlocked(77)).toBe(true);
    expect(grid.isWalkable(1, 0)).toBe(false);

    const log: string[] = [];
    const heroStub = {
      a: 0,
      b: 0,
      x: 0,
      y: 0,
      container: { visible: true },
      place: () => {},
      setStoryFacing: () => {},
      setStealth: (on: boolean) => log.push(`stealth:${on}`),
      sampleStoryFrame: () => {},
    };
    const npcStub = { findByUid: () => null };
    const camStub = {
      referenceZoom: 1,
      zoom: 1,
      x: 0,
      y: 0,
      snapToTarget: () => {},
      follow: () => {},
      update: () => {},
    };
    const layer = new Container();

    const director = new StoryDirector(
      heroStub as never,
      npcStub as never,
      camStub as never,
      () => layer,
      {
        onDoor: (doorId, open) => {
          grid.setDoorBlocked(doorId, !open);
          log.push(`door:${doorId}:${open}`);
        },
        onGateway: (saveId, show) => log.push(`gateway:${saveId}:${show}`),
        onWeatherRain: (on, power) => log.push(`rain:${on}:${power}`),
        onWeatherSnow: (on) => log.push(`snow:${on}`),
        onFlockScare: () => log.push('flock_scare'),
      },
    );

    // Open door 77 dynamically
    director.execute({ t: 'door', id: 77, on: 1 });
    expect(grid.isDoorBlocked(77)).toBe(false);
    expect(grid.isWalkable(1, 0)).toBe(true);

    // Close door 77 again
    director.execute({ t: 'door', id: 77, on: 0 });
    expect(grid.isDoorBlocked(77)).toBe(true);
    expect(grid.isWalkable(1, 0)).toBe(false);

    director.execute({ t: 'gateway', id: 12, show: 0, x: 1, y: 1 });
    director.execute({ t: 'weather_rain', on: 1, power: 0.9 });
    director.execute({ t: 'weather_snow', on: 1 });
    director.execute({ t: 'flock_scare' });
    director.execute({ t: 'stealth', on: 1 });
    director.execute({ t: 'visible', on: 0 });

    expect(log).toContain('door:77:true');
    expect(log).toContain('gateway:12:false');
    expect(log).toContain('rain:true:0.9');
    expect(log).toContain('snow:true');
    expect(log).toContain('flock_scare');
    expect(log).toContain('stealth:true');
    expect(heroStub.container.visible).toBe(false);
  });

  it('maps Down/Fall/KnockDown/DeadLast/Hello/Sit/Sleep/Stand and holds terminal poses past 1.15s', () => {
    expect(mapUnityAction('Down')).toBe('die');
    expect(mapUnityAction('Fall')).toBe('die');
    expect(mapUnityAction('KnockDown')).toBe('die');
    expect(mapUnityAction('DeadLast')).toBe('die');
    expect(mapUnityAction('Hello')).toBe('spe1');
    expect(mapUnityAction('Salute')).toBe('spe1');
    expect(mapUnityAction('Bow')).toBe('spe1');
    expect(mapUnityAction('Greet')).toBe('spe1');
    expect(mapUnityAction('Sit')).toBe('sit');
    expect(mapUnityAction('Meditation')).toBe('sit');
    expect(mapUnityAction('Sleep')).toBe('sit');
    expect(mapUnityAction('Stand')).toBe('stand1');
    expect(mapUnityAction('Idle')).toBe('stand1');
    expect(mapUnityAction('Normal')).toBe('stand1');

    expect(resolveUnityAction('DeadLast')).toEqual({ action: 'die', holdPose: true, holdLastFrame: true });
    expect(resolveUnityAction('Down').holdPose).toBe(true);
    expect(resolveUnityAction('Sit').holdPose).toBe(true);
    expect(resolveUnityAction('Sleep').holdPose).toBe(true);
    expect(resolveUnityAction('Hello').holdPose).toBe(false);

    const heroActions: string[] = [];
    const heroStub = {
      a: 0,
      b: 0,
      x: 0,
      y: 0,
      container: { visible: true },
      animator: { preload: async () => {} },
      place: () => {},
      setStoryFacing: () => {},
      setStealth: () => {},
      sampleStoryFrame: (_dt: number, action: string) => {
        heroActions.push(action);
      },
    };
    const npcStub = { findByUid: () => null };
    const camStub = {
      referenceZoom: 1,
      zoom: 1,
      x: 0,
      y: 0,
      snapToTarget: () => {},
      follow: () => {},
      update: () => {},
    };
    const layer = new Container();
    const director = new StoryDirector(heroStub as never, npcStub as never, camStub as never, () => layer);

    director.execute({ t: 'spawn', uid: 10084, n: 'Lac Thien Tuyet', sp: '115', x: 5, y: 5 });
    director.execute({ t: 'anim', uid: 10084, a: 'DeadLast' });
    director.execute({ t: 'anim', uid: 0, a: 'Meditation' });

    for (let i = 0; i < 5; i++) director.update(0.5); // 2.5s > 1.15s
    expect(heroActions[heroActions.length - 1]).toBe('sit');

    // Non-held pose (Hello -> spe1) reverts after 1.15s
    heroActions.length = 0;
    director.execute({ t: 'anim', uid: 0, a: 'Hello' });
    director.update(0.4);
    expect(heroActions[heroActions.length - 1]).toBe('spe1');
    director.update(1.0);
    expect(heroActions[heroActions.length - 1]).toBe('stand1');
  });
});

describe('StoryEventModal Timing/No-Mutation/Fallback, Normalized Keys, & Clean Map Interactables', () => {
  beforeEach(() => {
    ensureStoragePolyfill();
  });

  it('schedules sequential step.delay cues, clones random branch state without mutating node.nx, and formats fallback keys', () => {
    const schedule = computeSequentialCueSchedule([
      { t: 'spawn', uid: 10092, delay: 1.0 },
      { t: 'fx', x: 11, y: 7, delay: 0.6 },
      { t: 'anim', uid: 10092, a: 'Hello' },
    ]);
    expect(schedule.map((s) => s.atMs)).toEqual([0, 1000, 1600]);

    const scenNode: StoryNode = {
      t: 'scen',
      k: 'Test_1',
      rand: [{ w: 100, to: 'n_branch_1' }],
    };
    const ctx: StoryEvaluationContext = {
      flags: new Set(),
      completedStories: new Set(),
    };
    const nextId = resolveScenNextNode(scenNode, ctx);
    expect(nextId).toBe('n_branch_1');
    expect(scenNode.nx).toBeUndefined(); // Never mutated in place

    expect(formatChoiceFallback('Role1-1option1_6', 'Tieu Ha Me')).toBe('Lựa chọn đặc biệt');
    expect(formatChoiceFallback('Chào {PlayerName}!', 'Tieu Ha Me')).toBe('Chào Tieu Ha Me!');
  });

  it('evaluates normalized property/flag/none keys with zero CJK across M3 owned files', () => {
    const vm = new ScenarioVM();
    const ctx: StoryEvaluationContext = {
      scenario: vm,
      flags: vm.flags,
      completedStories: new Set(['Role1-1']),
      fame: 6,
      level: 12,
      hp: 80,
      maxHp: 160,
      mp: 40,
      maxMp: 80,
      stamina: 50,
      maxStamina: 100,
      mood: 75,
      maxMood: 100,
    };

    expect(evaluateCondition({ c: 'CharacterPropertyCondition', prop: 'fame', cmp: 1, val: 6 }, ctx)).toBe(true);
    expect(evaluateCondition({ c: 'CharacterPropertyCondition', prop: 'fame_level', cmp: 1, val: 6 }, ctx)).toBe(true);
    expect(evaluateCondition({ c: 'CharacterPropertyCondition', prop: 'level', cmp: 4, val: 12 }, ctx)).toBe(true);
    expect(evaluateCondition({ c: 'CharacterCurPropertyCondition', prop: 'hp', cmp: 4, pct: 1, per: 0.5 }, ctx)).toBe(true);
    expect(evaluateCondition({ c: 'CharacterCurPropertyCondition', prop: 'mp', cmp: 4, pct: 1, per: 0.5 }, ctx)).toBe(true);
    expect(evaluateCondition({ c: 'CharacterPropertyCondition', prop: 'stamina', cmp: 4, val: 50 }, ctx)).toBe(true);
    expect(evaluateCondition({ c: 'CharacterPropertyCondition', prop: 'mood', cmp: 4, val: 75 }, ctx)).toBe(true);

    const propsWritten: string[] = [];
    executeActionNode({ t: 'rep', v: 5 }, 'S1', 'S1', ctx, {
      onProp: (k) => propsWritten.push(k),
    });
    expect(propsWritten).toEqual(['fame']);

    const engine = new StoryEngine();
    engine.completedStories.add('Role1-1');
    expect(engine.getPrimaryTracker(new Set(['Role1-1_kidnap_luo'])).storyId).toBe('Role1-2-3');
    expect(engine.getPrimaryTracker(new Set(['Role1-1_kidnap_yanzi'])).storyId).toBe('Role1-2-4');
    expect(engine.getPrimaryTracker(new Set(['Role1-1_temple_heal'])).storyId).toBe('Role1-2');

    const cal = new NpcCalendar({ actors: {}, slots: {}, routes: {}, names: {} }, []);
    cal.registerFullNpcs([
      {
        id: 'test_companion',
        uid: 99999,
        name: 'Ban Dong Hanh',
        sex: 0,
        portrait: '100',
        spriteId: '100',
        level: 10,
        stats: { con: 5, str: 5, int: 5, dex: 5, luk: 5, hpMult: 100, mpMult: 100, atkMult: 100, defMult: 100 },
        silver: 100,
        sight: 'Common',
        perception: 100,
        boss: false,
        bio: '',
        teamExtend: {
          overrideRelation: 50,
          joinReq: [{ k: 'none', v: [0] }],
          joinBonus: [],
          leaveMap: '1100',
          leavePos: null,
          moralFondness: '',
          couldBackToFief: true,
        },
      },
    ]);
    expect(cal.canJoinTeam(99999, 60, new Set()).canJoin).toBe(true);

    const ownedFiles = [
      'src/world/worldInteractables.ts',
      'src/world/npcManager.ts',
      'src/world/npcCalendar.ts',
      'src/world/renderer.ts',
      'src/world/storyDirector.ts',
      'src/react/StoryEventModal.tsx',
      'src/story/scenarioVM.ts',
      'src/story/stateMachineEvaluator.ts',
      'src/story/storyEngine.ts',
      'tests/story_engine.test.ts',
    ];
    const cjkRx = /[\u4e00-\u9fff]/;
    for (const rel of ownedFiles) {
      const text = fs.readFileSync(path.join(WEB_GAME_DIR, rel), 'utf8');
      expect(cjkRx.test(text), `Unexpected CJK found in ${rel}`).toBe(false);
    }
  });

  it('removes permanent object labels/rings, uses canonical skillIds, highlights on proximity/hover, and hides combat NPCs', () => {
    const mapData: MapData = {
      id: '20100',
      name: 'So Tuong',
      layers: [['Ground', true, 1], ['MiscRestored', true, 7]],
      refs: [
        ['g0', 'Ground_0', 0.5, 0.5, 64, 64, 32],
        ['m0', 'kuangchan_01', 0.5, 0.5, 64, 32, 32],
        ['c0', 'shu1', 0.5, 0.5, 64, 32, 32],
        ['h0', 'caoyao_1', 0.5, 0.5, 64, 32, 32],
        ['f0', 'diaoyu_1', 0.5, 0.5, 64, 32, 32],
        ['b0', 'chongzi_1', 0.5, 0.5, 64, 32, 32],
        ['y0', 'xuanshang_1', 0.5, 0.5, 64, 32, 32],
        ['x0', 'baoxiang_1', 0.5, 0.5, 64, 32, 32],
      ],
      rows: [
        [0, 0, 0, -16, 1, 0, 0, 1, 1, 0, 1],
        [1, 1, 0, -16, 1, 0, 0, 1, 2, 0, 1],
        [2, 1, 128, -80, 1, 0, 0, 1, 2, 0, 1],
        [3, 1, 256, -144, 1, 0, 0, 1, 2, 0, 1],
        [4, 1, 384, -208, 1, 0, 0, 1, 2, 0, 1],
        [5, 1, 512, -272, 1, 0, 0, 1, 2, 0, 1],
        [6, 1, 640, -336, 1, 0, 0, 1, 2, 0, 1],
        [7, 1, 768, -400, 1, 0, 0, 1, 2, 0, 1],
      ],
      camera: null,
      gateways: [],
      doors: [],
      blockers: [],
    };
    const grid = new CollisionGrid(mapData);
    for (let a = -2; a <= 20; a++) {
      for (let b = -8; b <= 8; b++) {
        grid.ground.add(cellKey(a, b));
      }
    }

    const layer = new Container();
    const wi = new WorldInteractables();
    wi.populateForMap(mapData, grid, layer, 0, 0);

    const mineNode = wi.nodes.find((n) => n.kind === 'mine')!;
    const herbNode = wi.nodes.find((n) => n.kind === 'herb')!;
    const fishNode = wi.nodes.find((n) => n.kind === 'fish')!;
    const bugNode = wi.nodes.find((n) => n.kind === 'bug')!;
    const chestNode = wi.nodes.find((n) => n.kind === 'chest')!;
    const boardNode = wi.nodes.find((n) => n.kind === 'bounty_board')!;

    expect(mineNode.skillId).toBe('ls_mining');
    expect(herbNode.skillId).toBe('ls_herb');
    expect(fishNode.skillId).toBe('ls_fish');
    expect(bugNode.skillId).toBe('ls_bug');
    expect(chestNode.skillId).toBe('ls_mechanism');

    // Zero permanent rings/diamonds/labels
    for (const n of wi.nodes) {
      expect(n.highlightGfx.visible).toBe(false);
    }

    // Far away -> no nearest prompt
    wi.update(50, 50);
    expect(wi.getNearestPrompt()).toBeNull();

    // Near mine node -> highlighted & prompt exposed
    wi.update(mineNode.a, mineNode.b);
    expect(mineNode.highlightGfx.visible).toBe(true);
    expect(wi.getNearestPrompt()?.id).toBe(mineNode.id);

    // Hovering chest highlights chest even while near mine
    wi.setHoveredOrNear(mineNode.id, chestNode.id);
    expect(chestNode.highlightGfx.visible).toBe(true);
    expect(mineNode.highlightGfx.visible).toBe(true);

    // Hook dispatch routing
    const routed: string[] = [];
    wi.setHooks({
      onOpenBountyBoard: (city) => routed.push(`board:${city}`),
      onOpenGathering: (kind) => routed.push(`gather:${kind}`),
      onOpenLockpick: (node) => routed.push(`chest:${node.id}`),
    });
    expect(dispatchInteractHook(mineNode, '20100', wi)).toBe(true);
    expect(dispatchInteractHook(boardNode, '20100', wi)).toBe(true);
    expect(dispatchInteractHook(chestNode, '20100', wi)).toBe(true);
    expect(routed).toEqual(['gather:mine', 'board:20100', `chest:${chestNode.id}`]);

    // NpcManager setCombatHiddenNpcs hides & restores without duplicates
    const npcMgr = new NpcManager();
    const rel = new RelationStore();
    const npcDef = {
      id: 'npc_test_1',
      uid: 10084,
      name: 'Lac Thien Tuyet',
      title: 'Bo Khoai',
      faction: 'Than Bo Mon',
      mapId: '20100',
      a: 2,
      b: 2,
      spriteId: '115',
      portraitId: '115',
      initialFavor: 0,
      greetingNode: 'start',
      dialogues: { start: { text: 'Chao', choices: [] } },
    };
    const resident = {
      def: npcDef,
      route: { uid: 10084, key: 'r1', auto: true, points: [{ a: 2, b: 2, dir: 0, min: 1, max: 1, work: false, quarter: false }], job: 0, faction: 0, respawn: -1 },
    };
    npcMgr.sync('20100', [resident], grid, layer, rel, new Set([cellKey(2, 2)]));
    expect(npcMgr.spawned.length).toBe(1);
    expect(npcMgr.spawned[0].nameText.text).toContain('Bo Khoai · Lac Thien Tuyet');

    npcMgr.setCombatHiddenNpcs(new Set(['npc_test_1']));
    expect(npcMgr.spawned[0].container.visible).toBe(false);
    npcMgr.setCombatHiddenNpcs(new Set());
    expect(npcMgr.spawned[0].container.visible).toBe(true);
    expect(npcMgr.spawned.length).toBe(1);
  });
});

describe('Wave 2 Story Progression Gating, Unity CompareType, Multi-Branch & HoldNode Suspension', () => {
  beforeEach(() => {
    ensureStoragePolyfill();
  });

  it('implements exact Unity CompareType (0..4) and CommonBattleResultCondition (0=Win, 1=Lose, unset=false)', () => {
    expect(compareValue(10, 0, 10)).toBe(false); // 0: >
    expect(compareValue(11, 0, 10)).toBe(true);
    expect(compareValue(10, 1, 10)).toBe(true);  // 1: >=
    expect(compareValue(9, 1, 10)).toBe(false);
    expect(compareValue(9, 2, 10)).toBe(true);   // 2: <
    expect(compareValue(10, 2, 10)).toBe(false);
    expect(compareValue(10, 3, 10)).toBe(true);  // 3: <=
    expect(compareValue(11, 3, 10)).toBe(false);
    expect(compareValue(10, 4, 10)).toBe(true);  // 4: ===
    expect(compareValue(11, 4, 10)).toBe(false);

    const noBattleCtx: StoryEvaluationContext = {
      flags: new Set(),
      completedStories: new Set(),
    };
    expect(evaluateCondition({ c: 'CommonBattleResultCondition', res: 0 }, noBattleCtx)).toBe(false);
    expect(evaluateCondition({ c: 'CommonBattleResultCondition', res: 1 }, noBattleCtx)).toBe(false);

    const winCtx: StoryEvaluationContext = { ...noBattleCtx, lastBattleResult: 0 };
    expect(evaluateCondition({ c: 'CommonBattleResultCondition', res: 0 }, winCtx)).toBe(true);
    expect(evaluateCondition({ c: 'CommonBattleResultCondition', res: 1 }, winCtx)).toBe(false);

    const loseCtx: StoryEvaluationContext = { ...noBattleCtx, lastBattleResult: 1 };
    expect(evaluateCondition({ c: 'CommonBattleResultCondition', res: 1 }, loseCtx)).toBe(true);

    const engine = new StoryEngine();
    engine.setPendingFight({
      battleId: 'B_Test',
      mode: 'predefined',
      storyId: 'S_Test',
      winNodeId: 'n_w',
      loseNodeId: 'n_l',
      escapeNodeId: 'n_e',
    });
    expect(engine.resumeAfterFight('victory')).toEqual({ storyId: 'S_Test', nextNodeId: 'n_w' });
    expect(engine.lastBattleResult).toBe(0);

    engine.setPendingFight({
      battleId: 'B_Test',
      mode: 'predefined',
      storyId: 'S_Test',
      winNodeId: 'n_w',
      loseNodeId: 'n_l',
      escapeNodeId: 'n_e',
    });
    expect(engine.resumeAfterFight('defeat')).toEqual({ storyId: 'S_Test', nextNodeId: 'n_l' });
    expect(engine.lastBattleResult).toBe(1);

    engine.setPendingFight({
      battleId: 'B_Test',
      mode: 'predefined',
      storyId: 'S_Test',
      winNodeId: 'n_w',
      loseNodeId: 'n_l',
      escapeNodeId: 'n_e',
    });
    expect(engine.resumeAfterFight('flee')).toEqual({ storyId: 'S_Test', nextNodeId: 'n_e' });
    expect(engine.lastBattleResult).toBe(3);
  });

  it('strictly gates location, NPC, buff, faction, property conditions and formats Vietnamese lock tooltips', () => {
    const vm = new ScenarioVM();
    vm.setFlag('buff_10084_35');
    vm.setTagNum('tag_buddha_insight', 42);

    const npcLocs = new Map<number, { mapId: string; a: number; b: number }>([
      [10084, { mapId: '5006', a: 15, b: 14 }],
    ]);

    const sceneCtx: StoryEvaluationContext = {
      scenario: vm,
      flags: vm.flags,
      completedStories: new Set(),
      currentMapId: '5006',
      currentWorldMapId: '1000',
      onWorldMap: false,
      heroPos: { a: 15, b: 13 },
      npcLocations: npcLocs,
      mapNpcUids: new Set([10084]),
      talkingNpcUid: 10084,
      joinedFaction: '1010',
      fameLevel: 2,
      partyUids: new Set([10092]),
      getPropertyValue: (prop, uid) => {
        if (uid === 10092 && prop === 'Y thuật') return 110;
        if (uid === 0 && prop === 'BENE') return -25;
        if (uid === 0 && prop === 'ls_mining') return 4;
        return 0;
      },
    };

    // EnterAreaCondition: mapId=-1 with neg=1 passes ONLY on WorldMap
    expect(evaluateCondition({ c: 'EnterAreaCondition', neg: 1, mapId: -1, totalMap: true }, sceneCtx)).toBe(false);
    expect(
      evaluateCondition(
        { c: 'EnterAreaCondition', neg: 1, mapId: -1, totalMap: true },
        { ...sceneCtx, onWorldMap: true },
      ),
    ).toBe(true);
    expect(evaluateCondition({ c: 'EnterAreaCondition', mapId: 5006, totalMap: true }, { flags: new Set(), completedStories: new Set() })).toBe(false);

    // TalkToNpc / TriggerNpcFunction / CloseToNpc
    expect(evaluateCondition({ c: 'TalkToNpcCondition', npcId: 10084 }, sceneCtx)).toBe(true);
    expect(evaluateCondition({ c: 'TalkToNpcCondition', npcId: 10084 }, { ...sceneCtx, talkingNpcUid: null })).toBe(false);
    expect(evaluateCondition({ c: 'TriggerNpcFunctionCondition', npcId: 10084 }, { ...sceneCtx, talkingNpcUid: null })).toBe(false);
    expect(evaluateCondition({ c: 'CloseToNpcCondition', npcId: 10084, radius: 2 }, sceneCtx)).toBe(true);
    expect(evaluateCondition({ c: 'CloseToNpcCondition', npcId: 10084, radius: 2 }, { ...sceneCtx, heroPos: { a: 40, b: 40 } })).toBe(false);

    // HaveBuffCondition (npcId + mode)
    expect(evaluateCondition({ c: 'HaveBuffCondition', mode: 0, npcId: 10084, buffId: '35' }, sceneCtx)).toBe(true);
    expect(evaluateCondition({ c: 'HaveBuffCondition', mode: 0, npcId: 10092, buffId: '35' }, sceneCtx)).toBe(false);

    // HaveFactionCondition: '1010' <-> 'Thanh Phong Trại' + None_1
    expect(evaluateCondition({ c: 'HaveFactionCondition', mode: 0, faction: 'Thanh Phong Trại' }, sceneCtx)).toBe(true);
    expect(evaluateCondition({ c: 'HaveFactionCondition', mode: 0, faction: 'None_1' }, sceneCtx)).toBe(false);
    expect(evaluateCondition({ c: 'HaveFactionCondition', mode: 0, faction: 'None_1' }, { ...sceneCtx, joinedFaction: null })).toBe(true);

    // CharacterPropertyCondition mode=1 (partner), BENE, ls_*, RepLevelCondition
    expect(evaluateCondition({ c: 'CharacterPropertyCondition', mode: 1, npcId: 0, prop: 'Y thuật', cmp: 1, val: 100 }, sceneCtx)).toBe(true);
    expect(evaluateCondition({ c: 'CharacterPropertyCondition', mode: 0, npcId: 0, prop: 'BENE', cmp: 2, val: -19 }, sceneCtx)).toBe(true);
    expect(evaluateCondition({ c: 'CharacterPropertyCondition', mode: 0, npcId: 0, prop: 'ls_mining', cmp: 1, val: 3 }, sceneCtx)).toBe(true);
    expect(evaluateCondition({ c: 'RepLevelCondition', lv: 2 }, sceneCtx)).toBe(true);
    expect(evaluateCondition({ c: 'RepLevelCondition', lv: 5 }, sceneCtx)).toBe(false);

    // Human-readable lock formatter never returns raw class names
    const lockMsg = formatConditionLockReason({ c: 'HaveBuffCondition', mode: 0, npcId: 10084, buffId: '35' });
    expect(lockMsg).not.toContain('HaveBuffCondition');
    expect(lockMsg).toContain('10084');

    // Template substitution
    const txt = formatStoryText('{PlayerSurName} {PlayerGivenName} ({PlayerName}) · {TeamerName:1} · {TagNum:tag_buddha_insight}', {
      playerName: 'Lý Tiểu Long',
      teamerNames: ['Hoa Thanh Thanh'],
      scenario: vm,
    });
    expect(txt).toBe('Lý Tiểu Long (Lý Tiểu Long) · Hoa Thanh Thanh · 42');
  });

  it('enforces BOTH openConds and playConds (blocks Wish-1 at Lv.1 and Role1-1 evil choice at Nhân Đức=0)', () => {
    const engine = new StoryEngine();
    const lv1Ctx: StoryEvaluationContext = {
      flags: new Set(['Chí hướng Thiên hạ đệ nhất']),
      completedStories: new Set(['Main10099-2']),
      currentMapId: '1100',
      level: 1,
      fameLevel: 1,
      getPropertyValue: (p) => {
        if (p === 'level') return 1;
        if (p === 'Nhân Đức') return 0;
        return 0;
      },
    };

    const wishGraph: MasterStoryGraph = {
      id: 'Wish-1',
      title: 'Tiểu Hà Mễ Lập Chí',
      start: 'n5',
      maps: ['1100'],
      npcs: [],
      req: ['Chí hướng Thiên hạ đệ nhất'],
      forbid: [],
      scens: [],
      openConds: [
        { c: 'EnterAreaCondition', mapId: 1100, totalMap: true },
        { c: 'CharacterPropertyCondition', mode: 0, npcId: 0, prop: 'level', cmp: 1, val: 15 },
      ],
      playConds: [
        { c: 'EnterAreaCondition', mapId: 1100, totalMap: true },
        { c: 'HaveStoryFinishCondition', storyId: 'Main10099-2' },
      ],
      nodes: {
        n5: { t: 'scen', k: 'Wish-1_1', nx: null },
      },
    };

    // Even though playConds pass, openConds require level >= 15 so Wish-1 MUST be blocked at Lv.1
    expect(engine.isGraphConditionMet(wishGraph, lv1Ctx)).toBe(false);
    expect(
      engine.isGraphConditionMet(wishGraph, {
        ...lv1Ctx,
        level: 15,
        getPropertyValue: (p) => (p === 'level' ? 15 : 0),
      }),
    ).toBe(true);

    // Role1-1 evil kill choice (Nhân Đức < -19, cmp=2) must be locked at Nhân Đức = 0
    const role11KillCond = [{ c: 'CharacterPropertyCondition', mode: 0, npcId: 0, prop: 'Nhân Đức', cmp: 2, val: -19 }];
    expect(evaluateConditions(role11KillCond, lv1Ctx)).toBe(false);
    expect(
      evaluateConditions(role11KillCond, {
        ...lv1Ctx,
        getPropertyValue: (p) => (p === 'Nhân Đức' ? -20 : 0),
      }),
    ).toBe(true);
  });

  it('supports playEntries[], nexts[], HoldNode suspension/resume, and Role1-1 -> Role1-2 -> Role1-3 -> Role1-4 -> Role1-6 chain', async () => {
    const vm = new ScenarioVM();
    const engine = new StoryEngine();

    // Test playEntries[] + nexts[] + HoldNode suspension in executeHeadlessGraph
    const multiGraph: MasterStoryGraph = {
      id: 'Headless_Hold_Chain',
      title: 'Test Hold Chain',
      start: 'n1',
      playEntries: ['n_alt', 'n1'],
      maps: ['1301'],
      npcs: [],
      req: [],
      forbid: [],
      scens: [],
      headless: true,
      nodes: {
        n_alt: { t: 'pass', conds: [{ c: 'CheckStringCondition', tag: 'never_set' }], nx: 'n_end' },
        n1: { t: 'flag', tag: 'stage_1_done', nx: 'n_hold' },
        n_hold: { t: 'pass', nexts: ['n_wait_1400', 'n_wait_20100'] },
        n_wait_1400: { t: 'pass', conds: [{ c: 'EnterAreaCondition', mapId: 1400, totalMap: true }], nx: 'n_ok' },
        n_wait_20100: { t: 'pass', conds: [{ c: 'EnterAreaCondition', mapId: 20100, totalMap: true }], nx: 'n_ok' },
        n_ok: { t: 'flag', tag: 'stage_2_done', nx: null },
        n_end: { t: 'flag', tag: 'alt_done', nx: null },
      },
    };

    const ctx1301: StoryEvaluationContext = {
      scenario: vm,
      flags: vm.flags,
      completedStories: engine.completedStories,
      currentMapId: '1301',
    };

    await engine.executeHeadlessGraph(multiGraph, ctx1301, {
      onFlag: (tag, add) => (add ? vm.setFlag(tag) : vm.removeFlag(tag)),
    });
    expect(vm.hasFlag('stage_1_done')).toBe(true);
    expect(vm.hasFlag('stage_2_done')).toBe(false);
    expect(engine.completedStories.has('Headless_Hold_Chain')).toBe(false);
    expect(engine.suspendedNodes['Headless_Hold_Chain']).toEqual(['n_wait_1400', 'n_wait_20100']);

    // Snapshot roundtrip preserves suspendedNodes across ScenarioVM & StoryEngine
    const snap = engine.exportSnapshot();
    const vmSnap = vm.serialize();
    const engine2 = new StoryEngine();
    const vm2 = new ScenarioVM();
    engine2.importSnapshot(snap);
    vm2.hydrate(vmSnap);
    expect(engine2.suspendedNodes['Headless_Hold_Chain']).toEqual(['n_wait_1400', 'n_wait_20100']);
    expect(vm2.getSuspendedNodes('Headless_Hold_Chain')).toEqual(['n_wait_1400', 'n_wait_20100']);

    // Entering 1400 resumes HoldNode cleanly and completes
    const ctx1400: StoryEvaluationContext = {
      scenario: vm2,
      flags: vm2.flags,
      completedStories: engine2.completedStories,
      currentMapId: '1400',
    };
    const resumed = await engine2.executeHeadlessGraph(multiGraph, ctx1400, {
      onFlag: (tag, add) => (add ? vm2.setFlag(tag) : vm2.removeFlag(tag)),
    });
    expect(resumed).toBe(true);
    expect(vm2.hasFlag('stage_2_done')).toBe(true);
    expect(engine2.completedStories.has('Headless_Hold_Chain')).toBe(true);
    expect(engine2.suspendedNodes['Headless_Hold_Chain']).toBeUndefined();

    // Test Choice lifting & playEntries helper for StoryEventModal
    const modalGraph: MasterStoryGraph = {
      id: 'Modal_Nexts_Test',
      title: 'Test Nexts',
      start: 'n1',
      playEntries: ['n_locked', 'n_open'],
      maps: ['1100'],
      npcs: [],
      req: [],
      forbid: [],
      scens: [],
      nodes: {
        n_locked: { t: 'pass', conds: [{ c: 'CheckStringCondition', tag: 'missing' }], nx: 'n_c1' },
        n_open: { t: 'flag', tag: 'opened', nexts: ['n_c1', 'n_c2'] },
        n_c1: { t: 'choice', l: 'Lựa chọn 1', nx: null },
        n_c2: { t: 'choice', l: 'Lựa chọn 2', nx: null },
      },
    };
    expect(resolveStoryStartNode(modalGraph, ctx1400)).toBe('n_open');
    const lifted = liftChoicesFromTargets(['n_c1', 'n_c2'], modalGraph);
    expect(lifted.choices.map((c) => c.l)).toEqual(['Lựa chọn 1', 'Lựa chọn 2']);
    expect(selectNextFromTargets(['n_locked', 'n_open'], modalGraph, ctx1400).nextId).toBe('n_open');

    // Verify canonical Role1-1 -> Role1-2 -> Role1-3 -> Role1-4 -> Role1-6 progression gating + getPendingMapStories
    const progVm = new ScenarioVM();
    const progEngine = new StoryEngine();
    const graphs: Record<string, MasterStoryGraph> = {
      'Role1-1': {
        id: 'Role1-1',
        title: 'Role1-1',
        start: 'n1',
        maps: ['5006'],
        npcs: [],
        req: [],
        forbid: [],
        scens: [],
        openConds: [{ c: 'EnterAreaCondition', mapId: 5006, totalMap: true }],
        playConds: [{ c: 'EnterAreaCondition', mapId: 5006, totalMap: true }],
        nodes: { n1: { t: 'scen', k: 'Role1-1_1', nx: null } },
      },
      'Role1-2': {
        id: 'Role1-2',
        title: 'Role1-2',
        start: 'n1',
        maps: ['1301'],
        npcs: [],
        req: [],
        forbid: [],
        scens: [],
        openConds: [
          { c: 'EnterAreaCondition', mapId: 1301, totalMap: true },
          { c: 'HaveStoryFinishCondition', storyId: 'Role1-1' },
          { c: 'CheckStringCondition', tag: 'Role1-1_temple_heal' },
        ],
        playConds: [{ c: 'EnterAreaCondition', mapId: 1301, totalMap: true }],
        nodes: { n1: { t: 'scen', k: 'Role1-2_1', nx: null } },
      },
      'Role1-3': {
        id: 'Role1-3',
        title: 'Role1-3',
        start: 'n1',
        maps: ['1301'],
        npcs: [],
        req: [],
        forbid: [],
        scens: [],
        openConds: [
          { c: 'EnterAreaCondition', mapId: 1301, totalMap: true },
          { c: 'HaveStoryFinishCondition', storyId: 'Role1-2' },
        ],
        playConds: [{ c: 'EnterAreaCondition', mapId: 1301, totalMap: true }],
        nodes: { n1: { t: 'scen', k: 'Role1-3_1', nx: null } },
      },
      'Role1-4': {
        id: 'Role1-4',
        title: 'Role1-4',
        start: 'n1',
        maps: [],
        npcs: [],
        req: [],
        forbid: [],
        scens: [],
        openConds: [{ c: 'HaveStoryFinishCondition', storyId: 'Role1-3' }],
        playConds: [{ c: 'WorldMapAreaCondition', worldMapId: 1000, totalMap: true }],
        nodes: { n1: { t: 'scen', k: 'Role1-4_1', nx: null } },
      },
      'Role1-6': {
        id: 'Role1-6',
        title: 'Role1-6',
        start: 'n1',
        maps: ['1400'],
        npcs: [],
        req: [],
        forbid: [],
        scens: [],
        openConds: [
          { c: 'EnterAreaCondition', mapId: 1400, totalMap: true },
          { c: 'HaveStoryFinishCondition', storyId: 'Role1-4' },
        ],
        playConds: [{ c: 'EnterAreaCondition', mapId: 1400, totalMap: true }],
        nodes: { n1: { t: 'scen', k: 'Role1-6_1', nx: null } },
      },
    };
    progEngine.index = {
      totalBundles: 1,
      totalScenarioGraphs: 5,
      totalDialogueLines: 10,
      totalMasterStories: 5,
      dialogBuckets: 1,
      graphBuckets: 1,
      byMap: { '5006': ['Role1-1'], '1301': ['Role1-2', 'Role1-3'], '1400': ['Role1-6'] },
      byNpc: {},
      global: ['Role1-4'],
      storyGroups: [],
      storyMeta: {},
    };
    progEngine.getStoryGraph = async (sid) => graphs[sid] ?? null;

    // Step 1: Map 5006 triggers Role1-1 only
    let pending = await progEngine.getPendingMapStories('5006', {
      scenario: progVm,
      flags: progVm.flags,
      completedStories: progEngine.completedStories,
      currentMapId: '5006',
      currentWorldMapId: '1000',
    });
    expect(pending.map((p) => p.graph.id)).toEqual(['Role1-1']);

    // Complete Role1-1 + Role1-1_temple_heal -> Map 1301 triggers Role1-2 (NOT Role1-3 yet)
    progEngine.markCompleted('Role1-1');
    progVm.setFlag('Role1-1_temple_heal');
    pending = await progEngine.getPendingMapStories('1301', {
      scenario: progVm,
      flags: progVm.flags,
      completedStories: progEngine.completedStories,
      currentMapId: '1301',
      currentWorldMapId: '1000',
    });
    expect(pending.map((p) => p.graph.id)).toEqual(['Role1-2']);

    // Complete Role1-2 -> Map 1301 triggers Role1-3
    progEngine.markCompleted('Role1-2');
    pending = await progEngine.getPendingMapStories('1301', {
      scenario: progVm,
      flags: progVm.flags,
      completedStories: progEngine.completedStories,
      currentMapId: '1301',
      currentWorldMapId: '1000',
    });
    expect(pending.map((p) => p.graph.id)).toEqual(['Role1-3']);

    // Complete Role1-3 -> global Role1-4 triggers in region 1000; Role1-6 waits until Role1-4 finishes
    progEngine.markCompleted('Role1-3');
    pending = await progEngine.getPendingMapStories('1400', {
      scenario: progVm,
      flags: progVm.flags,
      completedStories: progEngine.completedStories,
      currentMapId: '1400',
      currentWorldMapId: '1000',
    });
    expect(pending.map((p) => p.graph.id)).toEqual(['Role1-4']);

    // Complete Role1-4 -> Map 1400 triggers Role1-6
    progEngine.markCompleted('Role1-4');
    pending = await progEngine.getPendingMapStories('1400', {
      scenario: progVm,
      flags: progVm.flags,
      completedStories: progEngine.completedStories,
      currentMapId: '1400',
      currentWorldMapId: '1000',
    });
    expect(pending.map((p) => p.graph.id)).toEqual(['Role1-6']);
  });
});

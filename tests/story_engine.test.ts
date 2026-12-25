import { describe, it, expect, beforeEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { Container } from 'pixi.js';
import { ScenarioVM } from '../src/story/scenarioVM';
import {
  evaluateCondition,
  evaluateConditions,
  executeActionNode,
  describeFailedConditions,
  type StoryEvaluationContext,
  type StoryExecutionCallbacks,
} from '../src/story/stateMachineEvaluator';
import { StoryEngine, type MasterStoryGraph, type CompiledStoryChapters, type StoryIndex } from '../src/story/storyEngine';
import { DlcSystem } from '../src/core/dlcSystem';
import { CollisionGrid } from '../src/core/collision';
import { StoryDirector } from '../src/world/storyDirector';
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
    expect(engine.getChaptersByCategory('dlc_routes').some((c) => c.id === 'DLC5清风遗痕')).toBe(true);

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
});

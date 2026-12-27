import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { ScenarioVM } from '../src/story/scenarioVM';
import {
  compareValue,
  evaluateCondition,
  evaluateConditions,
  executeActionNode,
  pickWeightedRandomBranch,
  type StoryCondition,
  type StoryEvaluationContext,
  type StoryExecutionCallbacks,
  type StoryNodeType,
} from '../src/story/stateMachineEvaluator';
import {
  StoryEngine,
  type MasterStoryGraph,
  type ScenarioData,
  type StoryIndex,
  type StoryTrackerGoal,
} from '../src/story/storyEngine';
import { createStoryScheduler } from '../src/story/storyScheduler';
import { createStoryProperties } from '../src/story/storyProperties';
import { KungfuSystem } from '../src/core/kungfuSystem';
import { HeroProfileSystem } from '../src/core/heroAttributes';
import { LifeSkillSystem } from '../src/core/lifeSkills';
import { PlayerState } from '../src/core/playerState';
import { RelationStore } from '../src/core/relations';
import { dailyEncounters } from '../src/core/dailyEncounters';
import {
  buildTurnsFromScenarioSteps,
  resolveStoryGraphEndingFallback,
  resolveStoryStartNode,
  selectNextFromTargets,
} from '../src/react/StoryEventModal';
import { resolveEndingRecord } from '../src/react/GameEndingModal';
import { StoryDirector } from '../src/world/storyDirector';
import { NpcCalendar, type CalendarData, type NpcFullRecord } from '../src/world/npcCalendar';
import type { NpcDef } from '../src/types';
import type { EndingDef } from '../src/core/gameCatalogs';
import { Container } from 'pixi.js';

const WEB_GAME_DIR = path.resolve(__dirname, '..');
const STORY_DIR = path.join(WEB_GAME_DIR, 'public', 'data', 'story');

function installPublicFetchStub(): void {
  vi.stubGlobal('fetch', async (url: string) => {
    const clean = url.replace(/^\.\//, '');
    const full = path.join(WEB_GAME_DIR, 'public', clean);
    return {
      ok: fs.existsSync(full),
      json: async () => JSON.parse(fs.readFileSync(full, 'utf8')),
    };
  });
}

async function createLoadedEngine(): Promise<StoryEngine> {
  installPublicFetchStub();
  const engine = new StoryEngine();
  await engine.init();
  return engine;
}

describe('VT-01: Story Graph Reachability, 50 Conditions, 62 Node Types & M1 Regression Fixes', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('audits all 2,113 master story graphs and 17,920 dialogs for start validity, pointers, and missing scen keys', async () => {
    const index = JSON.parse(fs.readFileSync(path.join(STORY_DIR, 'story_index.json'), 'utf8')) as StoryIndex;
    expect(index.totalMasterStories).toBe(2113);

    const dialogs: Record<string, ScenarioData> = {};
    for (let b = 0; b < index.dialogBuckets; b++) {
      const shard = JSON.parse(
        fs.readFileSync(path.join(STORY_DIR, 'dialogs', `b${String(b).padStart(2, '0')}.json`), 'utf8'),
      ) as Record<string, ScenarioData>;
      Object.assign(dialogs, shard);
    }
    const dialogsLower = new Map<string, ScenarioData>();
    for (const [k, v] of Object.entries(dialogs)) dialogsLower.set(k.toLowerCase(), v);
    expect(Object.keys(dialogs).length).toBe(17920);

    const graphs: Record<string, MasterStoryGraph> = {};
    for (let b = 0; b < index.graphBuckets; b++) {
      const shard = JSON.parse(
        fs.readFileSync(path.join(STORY_DIR, 'graphs', `g${String(b).padStart(2, '0')}.json`), 'utf8'),
      ) as Record<string, MasterStoryGraph>;
      Object.assign(graphs, shard);
    }
    expect(Object.keys(graphs).length).toBe(2113);

    const brokenStarts: string[] = [];
    const brokenPtrs: string[] = [];
    const missingScens: string[] = [];
    const ptrFields = [
      'nx', 'go', 'timeout', 'win', 'lose', 'escape', 'win1', 'win2',
      'winHidden', 'loseHidden', 'cost', 'cancel', 'uiOut', 'break',
      'compereDead', 'stealed', 'player', 'banker', 'prize',
    ] as const;
    const listFields = ['nexts', 'winNexts', 'loseNexts', 'condWins', 'condLoses'] as const;

    for (const [sid, g] of Object.entries(graphs)) {
      const startOk = Boolean(g.start && g.nodes[g.start]) || Boolean(g.playEntries?.some((e) => g.nodes[e]));
      if (!startOk) brokenStarts.push(sid);
      for (const [nid, n] of Object.entries(g.nodes)) {
        for (const pf of ptrFields) {
          const tgt = (n as unknown as Record<string, unknown>)[pf];
          if (typeof tgt === 'string' && tgt && !g.nodes[tgt]) brokenPtrs.push(`${sid}/${nid}.${pf}->${tgt}`);
        }
        for (const lf of listFields) {
          const arr = (n as unknown as Record<string, unknown>)[lf];
          if (Array.isArray(arr)) {
            for (const tgt of arr) {
              if (typeof tgt === 'string' && tgt && !g.nodes[tgt]) brokenPtrs.push(`${sid}/${nid}.${lf}->${tgt}`);
            }
          }
        }
        for (const ch of n.ch ?? []) {
          if (ch.to && !g.nodes[ch.to]) brokenPtrs.push(`${sid}/${nid}.ch->${ch.to}`);
          for (const nxt of ch.nexts ?? []) {
            if (nxt && !g.nodes[nxt]) brokenPtrs.push(`${sid}/${nid}.ch.nexts->${nxt}`);
          }
        }
        for (const rb of n.rand ?? []) {
          if (rb.to && !g.nodes[rb.to]) brokenPtrs.push(`${sid}/${nid}.rand->${rb.to}`);
        }
        if (n.t === 'scen') {
          if (!n.k || (!dialogs[n.k] && !dialogsLower.get(n.k.toLowerCase()))) {
            missingScens.push(`${sid}/${nid}:${n.k}`);
          }
        }
      }
    }

    expect(brokenStarts).toEqual([]);
    expect(brokenPtrs).toEqual([]);
    expect(missingScens).toEqual([]);
  });

  it('M1-BUG-03: converts empty-step scen nodes (R10015-2_0, M2346-3_2_2, M2348-1_4_3b, heibian-hide, M20100-1003_0, M20100-1004_0, Battle-1100_0) to pass unconditionally', async () => {
    const engine = await createLoadedEngine();
    const cases: Array<[string, string]> = [
      ['R10015-2', 'R10015-2_0'],
      ['M2346-3', 'M2346-3_2_2'],
      ['M2348-1a', 'M2348-1_4_3b'],
      ['M2341-3', 'heibian-hide'],
      ['M2341-7', 'heibian-hide'],
      ['M2341-8', 'heibian-hide'],
      ['M2341-9', 'heibian-hide'],
      ['M20200-1003', 'M20100-1003_0'],
      ['M20300-1003', 'M20100-1003_0'],
      ['M20200-1004', 'M20100-1004_0'],
      ['M20300-1004', 'M20100-1004_0'],
      ['Battle-1100', 'Battle-1100_0'],
    ];

    for (const [sid, scenKey] of cases) {
      const g = await engine.getStoryGraph(sid);
      expect(g, sid).not.toBeNull();
      const matched = Object.values(g!.nodes).filter((n) => n.k === scenKey);
      expect(matched.length, `${sid}:${scenKey}`).toBeGreaterThan(0);
      for (const n of matched) {
        expect(n.t, `${sid}:${scenKey}`).toBe('pass');
      }
    }

    // Even when chaptersData failed to load (non-partner / non-DLC fallback), conversion still holds
    installPublicFetchStub();
    const engineNoChapters = new StoryEngine();
    engineNoChapters.index = engine.index;
    for (const [sid, scenKey] of cases.slice(0, 4)) {
      const g = await engineNoChapters.getStoryGraph(sid);
      const matched = Object.values(g!.nodes).filter((n) => n.k === scenKey);
      expect(matched.every((n) => n.t === 'pass')).toBe(true);
    }

    // XS20200-2_5 aliases XS20300-2_5 in getScenario
    const xsScen = await engine.getScenario('XS20200-2_5');
    expect(xsScen?.s.length).toBeGreaterThan(0);
  });

  it('M1-BUG-01: inverts ChangePartnerNode join across ALL story categories and handles slot removal (mode=1, uid=0)', async () => {
    const engine = await createLoadedEngine();

    // main_court: R10099-13 n22 adds 10099; R10099-5 n29 & R10099-16 n16 remove 10099
    const r13 = (await engine.getStoryGraph('R10099-13'))!;
    expect(r13.nodes.n22.join).toBe(true);
    const r5 = (await engine.getStoryGraph('R10099-5'))!;
    expect(r5.nodes.n29.join).toBe(false);
    const r16 = (await engine.getStoryGraph('R10099-16'))!;
    expect(r16.nodes.n16.join).toBe(false);

    // sects_factions: Kill-2010 n25 removes 10001; R10002-1 n14 adds 10002
    const kill2010 = (await engine.getStoryGraph('Kill-2010'))!;
    expect(kill2010.nodes.n25.join).toBe(false);
    const r10002 = (await engine.getStoryGraph('R10002-1'))!;
    expect(r10002.nodes.n14.join).toBe(true);

    // uncategorized: 10001 n42 removes 10001
    const g10001 = (await engine.getStoryGraph('10001'))!;
    expect(g10001.nodes.n42.join).toBe(false);

    // regions_cities: M5052-1 n112 has mode=1, uid=0, join=false (slot removal)
    const m5052 = (await engine.getStoryGraph('M5052-1'))!;
    expect(m5052.nodes.n112.join).toBe(false);
    const party = new Set([10001, 10084]);
    const removed: Array<[number, boolean, number | undefined]> = [];
    const ctx: StoryEvaluationContext = { flags: new Set(), completedStories: new Set(), partyUids: party };
    executeActionNode(m5052.nodes.n112, m5052.id, m5052.title, ctx, {
      onParty: (uid, join, mode) => {
        removed.push([uid, join, mode]);
        if (!join) party.delete(uid);
      },
    });
    expect(removed).toEqual([[10001, false, 1]]);
    expect([...party]).toEqual([10084]);
  });

  it('M1-BUG-02: executes ChangeBuffNode state=1 as remove (add=false) including tag-only clears', async () => {
    const engine = await createLoadedEngine();
    const vm = new ScenarioVM();
    const r11 = (await engine.getStoryGraph('R10099-11-1'))!;
    const calls: Array<{ buffId: string; add: boolean; uid: number }> = [];
    const ctx: StoryEvaluationContext = {
      scenario: vm,
      flags: vm.flags,
      completedStories: engine.completedStories,
      activeBuffs: new Set(['10024470']),
    };

    const res = executeActionNode(r11.nodes.n41, r11.id, r11.title, ctx, {
      onBuffChange: (buffId, add, _mode, uid) => calls.push({ buffId, add, uid }),
    });
    expect(res.nextNodeId).toBe('n40');
    expect(calls).toEqual([{ buffId: 'Thanh Trừ Đảo Chuyển Càn Khôn Buff', add: false, uid: 0 }]);

    // Explicit buffId with state=1 outside Role1- must ALSO set add=false
    const calls2: boolean[] = [];
    executeActionNode(
      { t: 'buff', mode: 0, uid: 0, state: 1, buffId: '999', nx: null },
      'M20100-1',
      'Test',
      ctx,
      { onBuffChange: (_id, add) => calls2.push(add) },
    );
    expect(calls2).toEqual([false]);
  });

  it('M1-BUG-04: never marks story_fail, story_timeout, or self-story_close graphs as completedStories', async () => {
    const engine = new StoryEngine();
    const vm = new ScenarioVM();
    const baseCtx: StoryEvaluationContext = {
      scenario: vm,
      flags: vm.flags,
      completedStories: engine.completedStories,
      closedStories: engine.closedStories,
      timedOutStories: engine.timedOutStories,
    };

    const failGraph: MasterStoryGraph = {
      id: 'TestFailGraph',
      title: 'Fail',
      start: 'n1',
      maps: [],
      npcs: [],
      req: [],
      forbid: [],
      scens: [],
      headless: true,
      nodes: { n1: { t: 'story_fail', nx: null } },
    };
    expect(await engine.executeHeadlessGraph(failGraph, baseCtx, {})).toBe(true);
    expect(engine.failedStories.has('TestFailGraph')).toBe(true);
    expect(engine.completedStories.has('TestFailGraph')).toBe(false);

    const timeoutGraph: MasterStoryGraph = {
      id: 'TestTimeoutGraph',
      title: 'Timeout',
      start: 'n1',
      maps: [],
      npcs: [],
      req: [],
      forbid: [],
      scens: [],
      headless: true,
      nodes: { n1: { t: 'story_timeout', nx: null } },
    };
    expect(await engine.executeHeadlessGraph(timeoutGraph, baseCtx, {})).toBe(true);
    expect(engine.timedOutStories.has('TestTimeoutGraph')).toBe(true);
    expect(engine.completedStories.has('TestTimeoutGraph')).toBe(false);

    const closeGraph: MasterStoryGraph = {
      id: 'TestCloseGraph',
      title: 'Close',
      start: 'n1',
      maps: [],
      npcs: [],
      req: [],
      forbid: [],
      scens: [],
      headless: true,
      nodes: { n1: { t: 'story_close', target: 'TestCloseGraph', nx: null } },
    };
    expect(await engine.executeHeadlessGraph(closeGraph, baseCtx, {})).toBe(true);
    expect(engine.closedStories.has('TestCloseGraph')).toBe(true);
    expect(engine.completedStories.has('TestCloseGraph')).toBe(false);
  });

  it('M1-BUG-06 & M1-BUG-07: evaluates RelationCondition (noMeet/slot), CheckSexCondition (modes 0..3), and JournalModal fallback counts', () => {
    const vm = new ScenarioVM();
    const ctx: StoryEvaluationContext = {
      scenario: vm,
      flags: vm.flags,
      completedStories: new Set(),
      gender: 1,
      partyUids: new Set([10084, 10001]),
      getNpcMet: (uid) => uid === 10084,
      getNpcRelation: (uid) => (uid === 10084 ? 60 : 10),
      getNpcSex: (uid) => (uid === 10084 ? 0 : 1),
    };

    // RelationCondition noMeet & mode=1 slot
    expect(evaluateCondition({ c: 'RelationCondition', mode: 0, npcId: 10084, noMeet: 1 }, ctx)).toBe(false);
    expect(evaluateCondition({ c: 'RelationCondition', mode: 0, npcId: 10092, noMeet: 1 }, ctx)).toBe(true);
    expect(evaluateCondition({ c: 'RelationCondition', mode: 1, npcId: 0, val: 50 }, ctx)).toBe(true);
    expect(evaluateCondition({ c: 'RelationCondition', mode: 1, npcId: 1, val: 50 }, ctx)).toBe(false);

    // CheckSexCondition modes 0, 1, 2, 3
    expect(evaluateCondition({ c: 'CheckSexCondition', mode: 0, val: 1 }, ctx)).toBe(true);
    expect(evaluateCondition({ c: 'CheckSexCondition', mode: 1, npcId: 0, val: 0 }, ctx)).toBe(true);
    expect(evaluateCondition({ c: 'CheckSexCondition', mode: 2, val: 1 }, ctx)).toBe(false);
    expect(evaluateCondition({ c: 'CheckSexCondition', mode: 3, val: 0 }, ctx)).toBe(true);

    // JournalModal fallback counts match story_index.json
    const jmText = fs.readFileSync(path.join(WEB_GAME_DIR, 'src', 'react', 'JournalModal.tsx'), 'utf8');
    expect(jmText).toContain('17850');
    expect(jmText).toContain('58975');
    expect(jmText).not.toContain('17795');
    expect(jmText).not.toContain('58947');
  });

  it('evaluates ALL 50 condition types (plus neg:1 & compareValue 0..5) and executes ALL 62 StoryNodeType handlers', () => {
    const vm = new ScenarioVM();
    vm.setFlag('flag_ok');
    vm.setFlag('clicked_shrine');
    vm.setFlag('cab_1100');
    vm.setFlag('npc_swim_10084');
    vm.setFlag('talking_prisoner');
    vm.setTagNum('score', 10);
    vm.setTagNum('forestVisitorDue', 100);

    const ctx: StoryEvaluationContext = {
      scenario: vm,
      flags: vm.flags,
      completedStories: new Set(['DoneStory']),
      closedStories: new Set(['ClosedStory']),
      timedOutStories: new Set(['TimedOutStory']),
      currentMapId: '5006',
      currentWorldMapId: '1000',
      onWorldMap: false,
      worldMapArea: 'area_1',
      heroPos: { a: 5, b: 6 },
      day: 35,
      quarter: 20,
      gender: 1,
      level: 15,
      fame: 500,
      fameLevel: 3,
      silver: 1000,
      hp: 80,
      maxHp: 100,
      mp: 40,
      maxMp: 80,
      stamina: 90,
      maxStamina: 100,
      mood: 70,
      maxMood: 100,
      partyUids: new Set([10084]),
      partyMaxSize: 5,
      deadNpcUids: new Set([99999]),
      sightNpcUids: new Set([10084]),
      mapNpcUids: new Set([10084]),
      npcLocations: new Map([[10084, { mapId: '5006', a: 5, b: 7 }]]),
      activePetUid: 15001,
      ownedPetUids: new Set([15001]),
      activeBuffs: new Set(['buff_1']),
      activeTraits: new Set(['trait_1']),
      joinedFaction: '6500',
      eliminatedFactions: new Set(['1010']),
      lastBattleResult: 0,
      talkingNpcUid: 10084,
      npcFunction: 1,
      previousPartyUids: new Set([10092]),
      spouseUids: new Set([10084]),
      getNpcSex: () => 0,
      isDlcMaskEnabled: (m) => (m & 4) > 0,
      isWorldMapCityVisible: (mid) => mid === '1100',
      isBuildingBroken: (sid) => sid === 42,
      getNpcRelation: (uid) => (uid === 10084 ? 80 : 0),
      getNpcAffection: () => 80,
      getNpcMet: (uid) => uid === 10084,
      getNpcAtFief: (uid) => uid === 10084,
      getNpcHasBuff: (uid, bid) => uid === 10084 && bid === 'npc_buff',
      getNpcFaction: () => '6500',
      getNpcBagItemCount: (_uid, iid) => (iid === 'item_a' ? 2 : 0),
      getNpcMoney: () => 300,
      getFactionFame: () => 120,
      getItemCount: (iid) => (iid === 'item_a' ? 3 : 0),
      hasEquippedItem: (iid) => iid === 'equip_a',
      getKungfuLevel: (kfid) => (kfid === 'kf_1' ? 5 : 0),
      getPropertyValue: (prop) => (prop === 'Ngộ Tính' ? 12 : prop === 'hp' ? 80 : prop === 'stamina' ? 90 : 15),
      getPetRelation: () => 60,
    };

    // CompareType 0..5
    expect(compareValue(10, 0, 9)).toBe(true);
    expect(compareValue(10, 1, 10)).toBe(true);
    expect(compareValue(10, 2, 11)).toBe(true);
    expect(compareValue(10, 3, 10)).toBe(true);
    expect(compareValue(10, 4, 10)).toBe(true);
    expect(compareValue(10, 5, 10)).toBe(true);

    // All 50 condition types
    const all50: StoryCondition[] = [
      { c: 'EnterAreaCondition', mapId: 5006, totalMap: false, area: '5006,5,6' },
      { c: 'WorldMapAreaCondition', worldMapId: 1000, totalMap: true },
      { c: 'WorldMapCityVisibleCondition', mapId: 1100 },
      { c: 'ClickBuildingCondition', tagId: 'shrine' },
      { c: 'CheckBuildingBrokenCondition', saveId: 42 },
      { c: 'CabPassIconCondition', mapId: 1100 },
      { c: 'TalkToNpcCondition', npcId: 10084 },
      { c: 'CloseToNpcCondition', npcId: 10084, radius: 2 },
      { c: 'NpcDeadCondition', npcId: 99999 },
      { c: 'NpcAtMapCondition', npcId: 10084 },
      { c: 'NpcSightInCondition', npcId: 10084 },
      { c: 'NpcSwimCondition', npcId: 10084 },
      { c: 'IsJoinedTeamCondition', npcId: 10092 },
      { c: 'HavePartnerCondition', npcId: 10084 },
      { c: 'StangerNameCondition', npcId: 10092 },
      { c: 'CheckNpcAtFiefCondition', npcId: 10084 },
      { c: 'PetStateCondition', npcId: 15001 },
      { c: 'PetRelationCondition', npcId: 15001, val: 50 },
      { c: 'TriggerNpcFunctionCondition', npcId: 10084, funcType: 1 },
      { c: 'RelationCondition', mode: 0, npcId: 10084, val: 50 },
      { c: 'AffectionCondition', npcId: 10084, val: 1 },
      { c: 'HaveFactionCondition', faction: 'Thần Bộ Môn' },
      { c: 'FactionFameCondition', faction: '6500', val: 100 },
      { c: 'FactionElimatedCondition', faction: '1010' },
      { c: 'CharacterPropertyCondition', prop: 'Ngộ Tính', cmp: 1, val: 10 },
      { c: 'CharacterCurPropertyCondition', prop: 'hp', cmp: 1, pct: 1, per: 0.5 },
      { c: 'TeamPropertyCondition', prop: 'stamina', cmp: 1, val: 10 },
      { c: 'CheckSexCondition', mode: 0, val: 1 },
      { c: 'HaveItemInBagCondition', itemId: 'item_a', num: 2 },
      { c: 'HaveEquipCondition', itemId: 'equip_a' },
      { c: 'HaveMoneyCondition', num: 500 },
      { c: 'HaveBuffCondition', buffId: 'buff_1' },
      { c: 'HaveTraitCondition', traitId: 'trait_1' },
      { c: 'KungfuLevelCondition', kungfuId: 'kf_1', lv: 5 },
      { c: 'RepLevelCondition', lv: 3 },
      { c: 'HaveArraySpaceCondition', num: 4 },
      { c: 'HaveNpcBagItemCondition', npcId: 10084, itemId: 'item_a', num: 2 },
      { c: 'HaveNpcMoneyCondition', npcId: 10084, num: 200 },
      { c: 'ForestWaitElapsed' },
      { c: 'CheckStringCondition', tag: 'flag_ok' },
      { c: 'CheckTagNumCondition', tag: 'score', cmp: 4, val: 10 },
      { c: 'HaveStoryFinishCondition', storyId: 'DoneStory' },
      { c: 'HaveStoryCloseAfterOpenCondition', storyId: 'ClosedStory' },
      { c: 'HaveStoryTimeOutCondition', storyId: 'TimedOutStory' },
      { c: 'BetweenClockCondition', start: 16, end: 24 },
      { c: 'LunarCalendarCondition', month: 2, day: 5 },
      { c: 'GameDayPassCondition', num: 30 },
      { c: 'HaveDlcCondition', dlc: 4 },
      { c: 'CommonBattleResultCondition', res: 0 },
      { c: 'AnyBranch', branches: [[{ c: 'CheckStringCondition', tag: 'missing' }], [{ c: 'CheckStringCondition', tag: 'flag_ok' }]] },
    ];
    expect(all50).toHaveLength(50);

    for (const cond of all50) {
      const testCtx = cond.c === 'WorldMapAreaCondition' ? { ...ctx, onWorldMap: true } : ctx;
      expect(evaluateCondition(cond, testCtx), cond.c).toBe(true);
      expect(evaluateCondition({ ...cond, neg: 1 }, testCtx), `${cond.c} neg`).toBe(false);
    }

    // All 60 action types in executeActionNode (+ scen & choice = 62 StoryNodeType)
    const log: string[] = [];
    const cb: StoryExecutionCallbacks = {
      onFlag: (t, a) => log.push(`flag:${t}:${a}`),
      onTagNum: (t, v) => log.push(`tagnum:${t}:${v}`),
      onMoney: (d) => log.push(`money:${d}`),
      onItem: (id, d) => log.push(`item:${id}:${d}`),
      onRecipeUnlock: (id) => log.push(`recipe:${id}`),
      onRelation: (u, d) => log.push(`rel:${u}:${d}`),
      onAffection: (u, m) => log.push(`aff:${u}:${m}`),
      onParty: (u, j) => log.push(`party:${u}:${j}`),
      onExp: (a) => log.push(`exp:${a}`),
      onKungfuExp: (a) => log.push(`kf_exp:${a}`),
      onKungfuChange: (k, l) => log.push(`kf:${k}:${l}`),
      onBuffChange: (b, a) => log.push(`buff:${b}:${a}`),
      onHpChange: (d) => log.push(`hp:${d}`),
      onEpChange: (d) => log.push(`ep:${d}`),
      onRepChange: (d) => log.push(`rep:${d}`),
      onProp: (k, d) => log.push(`prop:${k}:${d}`),
      onTeamProp: (k, d) => log.push(`team_prop:${k}:${d}`),
      onAvatarChange: (a) => log.push(`avatar:${a}`),
      onPortraitChange: (p) => log.push(`portrait:${p}`),
      onForceNpcDead: (u) => log.push(`dead:${u}`),
      onNpcDestination: (u, m) => log.push(`dest:${u}:${m}`),
      onNpcHome: (u, m) => log.push(`home:${u}:${m}`),
      onNpcFaction: (u, m) => log.push(`nfac:${u}:${m}`),
      onNpcItem: (u, i) => log.push(`nitem:${u}:${i}`),
      onNpcMoney: (u, d) => log.push(`nmoney:${u}:${d}`),
      onNpcExp: (u, d) => log.push(`nexp:${u}:${d}`),
      onFactionChange: (f, m) => { log.push(`fac:${f}:${m}`); return true; },
      onFactionFame: (f, d) => log.push(`ffame:${f}:${d}`),
      onFactionFunction: (f) => log.push(`ffunc:${f}`),
      onFactionNpcProp: () => log.push('fnprop'),
      onFactionUniqueDead: (f) => log.push(`fdead:${f}`),
      onMapIcon: (m, s) => log.push(`mapicon:${m}:${s}`),
      onCabIcon: (i, s) => log.push(`cab:${i}:${s}`),
      onCabCancel: () => log.push('cab_cancel'),
      onTip: (_s, _t, m) => log.push(`tip:${m}`),
      onHearsay: (_k, m) => log.push(`hearsay:${m}`),
      onNews: (_t, _k, m) => log.push(`news:${m}`),
      onShowLog: (_k, m) => log.push(`showlog:${m}`),
      onTimeGrow: (q) => log.push(`timegrow:${q}`),
      onTimeLimit: (_s, to) => log.push(`timelimit:${to}`),
      onTimeLimitCancel: (s) => log.push(`tlcancel:${s}`),
      onStoryClose: (s) => log.push(`sclose:${s}`),
      onStoryFail: (s) => log.push(`sfail:${s}`),
      onStoryTimeout: (s) => log.push(`stimeout:${s}`),
      onHunterState: (s) => log.push(`hunter:${s}`),
      onTutorial: (r) => log.push(`tut:${r[0]}`),
      onVideo: (p) => log.push(`vid:${p}`),
    };

    const actionTypes: Array<[StoryNodeType, Record<string, unknown>]> = [
      ['pass', { nx: 'ok' }],
      ['random', { nx: 'ok' }],
      ['step', { nx: 'ok' }],
      ['timelimit', { limit: 2, unit: 0, timeout: 'n_to', go: 'ok' }],
      ['timelimit_cancel', { nx: 'ok' }],
      ['timegrow', { v: 4, nx: 'ok' }],
      ['story_close', { target: 'S_Close', nx: 'ok' }],
      ['story_fail', { nx: 'ok' }],
      ['story_timeout', { nx: 'ok' }],
      ['flag', { tag: 'new_flag', nx: 'ok' }],
      ['unflag', { tag: 'new_flag', nx: 'ok' }],
      ['tagnum', { tag: 'cnt', v: 7, mode: 1, nx: 'ok' }],
      ['tip', { m: 'Tip text', nx: 'ok' }],
      ['note', { nx: 'ok' }],
      ['hearsay', { k: 'h1', m: 'Rumor', nx: 'ok' }],
      ['news', { newsType: 1, k: 'n1', m: 'News', nx: 'ok' }],
      ['showlog', { k: 'l1', m: 'Log', nx: 'ok' }],
      ['money', { v: 500, nx: 'ok' }],
      ['item', { id: 'item_x', v: 2, nx: 'ok' }],
      ['item_select', { items: ['item_x'], nx: 'ok' }],
      ['recipe_unlock', { id: 'rec_1', nx: 'ok' }],
      ['prop', { k: 'Dũng Khí', v: 5, nx: 'ok' }],
      ['team_prop', { k: 'stamina', v: -10, nx: 'ok' }],
      ['hp', { v: 20, nx: 'ok' }],
      ['ep', { v: 15, nx: 'ok' }],
      ['exp', { v: 100, nx: 'ok' }],
      ['kf_exp', { v: 50, nx: 'ok' }],
      ['kungfu', { kfId: 'kf_x', lv: 1, nx: 'ok' }],
      ['buff', { buffId: 'b_x', state: 0, nx: 'ok' }],
      ['rep', { v: 10, nx: 'ok' }],
      ['avatar', { avatar: '101', nx: 'ok' }],
      ['portrait', { portrait: '101', nx: 'ok' }],
      ['rel', { uid: 10084, v: 5, nx: 'ok' }],
      ['affection', { uid: 10084, mode: 0, nx: 'ok' }],
      ['party', { uid: 10092, join: true, nx: 'ok' }],
      ['force_dead', { uid: 99998, nx: 'ok' }],
      ['npc_dest', { uid: 10084, mapId: '1100', x: 1, y: 2, nx: 'ok' }],
      ['npc_home', { uid: 10084, mapId: '1100', x: 3, y: 4, nx: 'ok' }],
      ['npc_faction', { uid: 10084, mode: 0, jobId: 1, nx: 'ok' }],
      ['npc_item', { uid: 10084, id: 'item_x', v: 1, nx: 'ok' }],
      ['npc_money', { uid: 10084, v: 25, nx: 'ok' }],
      ['npc_exp', { uid: 10084, v: 40, nx: 'ok' }],
      ['faction', { faction: '2040', mode: 0, nx: 'ok' }],
      ['faction_fame', { faction: '2040', v: 20, nx: 'ok' }],
      ['faction_func', { faction: '2040', nx: 'ok' }],
      ['faction_npc_prop', { jobId: 1, nx: 'ok' }],
      ['faction_unique_dead', { faction: '1010', nx: 'ok' }],
      ['restore_rel', { cost: 'c', cancel: 'x' }],
      ['bonds', { win: 'w', lose: 'l' }],
      ['mapicon', { id: '20100', show: true, nx: 'ok' }],
      ['cab_icon', { id: '1100', show: true, nx: 'ok' }],
      ['cab_cancel', { nx: 'ok' }],
      ['tutorial', { res: ['tut_1'], nx: 'ok' }],
      ['video', { path: 'v1', nx: 'ok' }],
      ['auction', { win: 'w', uiOut: 'o' }],
      ['sicbo', { player: 'p', banker: 'b' }],
      ['riddles', { win: 'w', lose: 'l' }],
      ['hunter', { state: 1, nx: 'ok' }],
      ['fight', { b: 'B1', win: 'w', lose: 'l' }],
      ['ending', { id: 'end001', nx: 'ok' }],
    ];
    expect(actionTypes).toHaveLength(60); // + 'scen' + 'choice' = 62 total StoryNodeType
    for (const [t, extra] of actionTypes) {
      const r = executeActionNode({ t, ...extra } as never, 'S_All', 'All', ctx, cb);
      expect(r.suspendReason).not.toBe('unsupported');
    }
    expect(log).toContain('money:500');
    expect(log).toContain('item:item_x:2');
    expect(log).toContain('exp:100');
    expect(log).toContain('kf_exp:50');
    expect(log).toContain('kf:kf_x:1');
    expect(log).toContain('prop:Dũng Khí:5');
    expect(log).toContain('team_prop:stamina:-10');
    expect(log).toContain('rep:10');
    expect(log).toContain('recipe:rec_1');
    expect(log).toContain('rel:10084:5');
    expect(log).toContain('aff:10084:0');
    expect(log).toContain('party:10092:true');
    expect(log).toContain('fac:2040:0');
  });
});

describe('VT-02: Event Triggers & Anti-Spam (EVT-01 through EVT-15)', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  function makeSchedulerHarness(engine: StoryEngine, scenario: ScenarioVM, initialMap = '1100') {
    const state = {
      mapId: initialMap,
      worldMapId: '1000',
      onWorldMap: false,
      day: 1,
      quarter: 20,
      heroPos: { a: 10, b: 10 },
      talkingNpcUid: null as number | null,
      npcLocations: new Map<number, { mapId: string; a: number; b: number }>(),
      triggeredScenes: [] as Array<{ id: string; node?: string | null }>,
      rewards: { money: 0, exp: 0, items: [] as string[] },
      fights: [] as string[],
    };

    const scheduler = createStoryScheduler({
      storyEngine: engine,
      scenario,
      worldMapUI: {
        get isOpen() { return false; },
        get isRegionOpen() { return state.onWorldMap; },
        close() {},
      },
      mapIdNow: () => state.mapId,
      blocked: () => false,
      buildStoryEvalContext: () => ({
        scenario,
        flags: scenario.flags,
        completedStories: engine.completedStories,
        closedStories: engine.closedStories,
        timedOutStories: engine.timedOutStories,
        currentMapId: state.mapId,
        currentWorldMapId: state.worldMapId,
        onWorldMap: state.onWorldMap,
        day: state.day,
        quarter: state.quarter,
        heroPos: state.heroPos,
        talkingNpcUid: state.talkingNpcUid,
        npcLocations: state.npcLocations,
      }),
      buildHeadlessStoryCallbacks: () => ({
        onFlag: (t, a) => (a ? scenario.setFlag(t) : scenario.removeFlag(t)),
        onMoney: (d) => { state.rewards.money += d; },
        onExp: (a) => { state.rewards.exp += a; },
        onItem: (id) => { state.rewards.items.push(id); },
        onFightRequest: (req) => { state.fights.push(req.battleId); },
      }),
      startScene(graph, initialNodeId) {
        state.triggeredScenes.push({ id: graph.id, node: initialNodeId });
        engine.markStarted(graph, state.day);
        if (!graph.repeat) engine.markCompleted(graph.id, state.day);
      },
    });
    return { state, scheduler };
  }

  it('EVT-01..EVT-15: validates one-time, daily, cooldown, conditional, time-of-day, random, timed, 20x anti-spam, and persistence', async () => {
    const engine = await createLoadedEngine();
    const vm = new ScenarioVM();
    const { state, scheduler } = makeSchedulerHarness(engine, vm, '1100');

    // EVT-01: One-time map story Main10099-1 triggers once across 20 map re-entries
    vm.setFlag('Role1-1_save_luo');
    engine.markCompleted('Role1-1');
    engine.markCompleted('Role1-2');
    engine.markCompleted('Role1-3');
    for (let i = 0; i < 20; i++) {
      await scheduler.checkAndTriggerMapStories({ trigger: 'map_enter' });
    }
    expect(state.triggeredScenes.filter((s) => s.id === 'Main10099-1')).toHaveLength(1);

    // EVT-02: One-time NPC story does not re-trigger across 20 NPC talks once completed
    const npcCtx: StoryEvaluationContext = {
      scenario: vm,
      flags: vm.flags,
      completedStories: engine.completedStories,
      talkingNpcUid: 10099,
      npcFunction: 1,
      currentMapId: '1100',
    };
    const npcStoriesBefore = await engine.getPendingNpcStories(10099, npcCtx);
    expect(npcStoriesBefore.length).toBeGreaterThan(0);
    const storyId = npcStoriesBefore[0].graph.id;
    engine.markCompleted(storyId, state.day);
    for (let i = 0; i < 20; i++) {
      const after = await engine.getPendingNpcStories(10099, npcCtx);
      expect(after.some((e) => e.graph.id === storyId)).toBe(false);
    }

    // EVT-03: Daily encounters (subdued, defeated, cooldown) persist same day and clear on day rollover
    const enc = dailyEncounters(3, { day: 3, subdued: ['npc_a'], defeated: ['npc_b'], cooldown: 5 });
    expect(enc).toEqual({ day: 3, subdued: ['npc_a'], defeated: ['npc_b'], cooldown: 5 });
    expect(dailyEncounters(4, enc)).toEqual({ day: 4, subdued: [], defeated: [], cooldown: 0 });

    // EVT-04 (M1-BUG-05 regression): Headless repeat=true story without fight runs once/day, blocks 20x same-day repeats
    const repeatHeadless: MasterStoryGraph = {
      id: 'Test_EVT04_RepeatHeadless',
      title: 'Daily Gift',
      start: 'n1',
      maps: ['1100'],
      npcs: [],
      req: [],
      forbid: [],
      scens: [],
      headless: true,
      repeat: true,
      nodes: { n1: { t: 'money', v: 100, nx: null } },
    };
    // Inject into cache by checking direct runHeadlessGraphsForCandidates with getStoryGraph spy via index
    const origGet = engine.getStoryGraph.bind(engine);
    vi.spyOn(engine, 'getStoryGraph').mockImplementation(async (sid) => {
      if (sid === 'Test_EVT04_RepeatHeadless') return repeatHeadless;
      if (sid === 'Test_EVT05_RepeatFight') {
        return {
          id: 'Test_EVT05_RepeatFight',
          title: 'Daily Ambush',
          start: 'n1',
          maps: ['1100'],
          npcs: [],
          req: [],
          forbid: [],
          scens: [],
          repeat: true,
          nodes: { n1: { t: 'fight', b: 'Ambush_1', win: null, lose: null } },
        };
      }
      if (sid === 'Test_EVT08_Clock') {
        return {
          id: 'Test_EVT08_Clock',
          title: 'Midnight',
          start: 'n1',
          maps: ['1100'],
          npcs: [],
          req: [],
          forbid: [],
          scens: [],
          openConds: [{ c: 'BetweenClockCondition', start: 88, end: 8 }],
          nodes: { n1: { t: 'scen', k: 'Role1-1_1', nx: null } },
        };
      }
      if (sid === 'Test_EVT12_Timer') {
        return {
          id: 'Test_EVT12_Timer',
          title: 'Timed',
          start: 'n1',
          maps: ['1100'],
          npcs: [],
          req: [],
          forbid: [],
          scens: [],
          headless: true,
          nodes: {
            n1: { t: 'pass', nx: null },
            n_to: { t: 'story_timeout', nx: null },
          },
        };
      }
      return origGet(sid);
    });

    for (let i = 0; i < 20; i++) {
      await scheduler.runHeadlessGraphsForCandidates(['Test_EVT04_RepeatHeadless']);
    }
    expect(state.rewards.money).toBe(100);
    state.day += 1;
    await scheduler.runHeadlessGraphsForCandidates(['Test_EVT04_RepeatHeadless']);
    expect(state.rewards.money).toBe(200);

    // EVT-05: Repeat fight encounter triggers once per day across 20 map entries
    const origGetPending = engine.getPendingMapStories.bind(engine);
    vi.spyOn(engine, 'getPendingMapStories').mockImplementation(async (mid, ctx) => {
      const g5 = await engine.getStoryGraph('Test_EVT05_RepeatFight');
      if (g5 && mid === '9990') return [{ graph: g5, initialNodeId: 'n1' }];
      return origGetPending(mid, ctx);
    });
    state.mapId = '9990';
    for (let i = 0; i < 20; i++) {
      await scheduler.checkAndTriggerMapStories({ trigger: 'map_enter' });
    }
    expect(state.triggeredScenes.filter((s) => s.id === 'Test_EVT05_RepeatFight')).toHaveLength(1);
    state.day += 1;
    await scheduler.checkAndTriggerMapStories({ trigger: 'map_enter' });
    expect(state.triggeredScenes.filter((s) => s.id === 'Test_EVT05_RepeatFight')).toHaveLength(2);
    state.mapId = '1100';

    // EVT-06: Conditional story gating (Role1-2 requires Role1-1 completed + map 1301)
    const role12 = (await origGet('Role1-2'))!;
    expect(engine.isGraphConditionMet(role12, { flags: new Set(['Role1-1_save_luo', 'Role1-1_temple_heal']), currentMapId: '1100', completedStories: engine.completedStories })).toBe(false);
    expect(engine.isGraphConditionMet(role12, { flags: new Set(['Role1-1_save_luo', 'Role1-1_temple_heal']), currentMapId: '1301', completedStories: engine.completedStories })).toBe(true);

    // EVT-07: Exit condition (School-2040-1 exits if not in Thần Bộ Môn or NPC 10083 dead)
    const sch2040 = (await origGet('School-2040-1'))!;
    expect(evaluateConditions(sch2040.exitConds, { flags: new Set(), completedStories: new Set(), joinedFaction: 'Thần Bộ Môn', deadNpcUids: new Set([10083]) })).toBe(true);

    // EVT-08: Time-of-day BetweenClockCondition (wrap-around 88..8)
    const evt08 = (await engine.getStoryGraph('Test_EVT08_Clock'))!;
    expect(engine.isGraphConditionMet(evt08, { flags: new Set(), completedStories: new Set(), quarter: 90 })).toBe(true);
    expect(engine.isGraphConditionMet(evt08, { flags: new Set(), completedStories: new Set(), quarter: 4 })).toBe(true);
    expect(engine.isGraphConditionMet(evt08, { flags: new Set(), completedStories: new Set(), quarter: 20 })).toBe(false);

    // EVT-09: LunarCalendarCondition festival Day-11 (month 5, days 5..7)
    const day11 = (await origGet('Day-11'))!;
    expect(engine.isGraphConditionMet(day11, { flags: new Set(), completedStories: new Set(), day: 124, talkingNpcUid: 20025 })).toBe(false);
    expect(engine.isGraphConditionMet(day11, { flags: new Set(), completedStories: new Set(), day: 125, talkingNpcUid: 20025 })).toBe(true);

    // EVT-10: RandomNode / pickWeightedRandomBranch filters invalid conds and picks valid branch
    const picked = pickWeightedRandomBranch(
      [
        { w: 999, to: 'bad', conds: [{ c: 'CheckStringCondition', tag: 'missing' }] },
        { w: 1, to: 'good', conds: [{ c: 'CheckStringCondition', tag: 'ok' }] },
      ],
      { flags: new Set(['ok']), completedStories: new Set() },
    );
    expect(picked?.to).toBe('good');

    // EVT-11: Mandatory opening Role1-1 isolates map 5006 when suspended
    engine.completedStories.delete('Role1-1');
    engine.suspendStory('Role1-1', ['n31'], vm);
    const pending5006 = await origGetPending('5006', { scenario: vm, flags: vm.flags, completedStories: engine.completedStories, currentMapId: '5006' });
    expect(pending5006.every((p) => p.graph.id === 'Role1-1')).toBe(true);
    engine.clearSuspended('Role1-1', vm);
    engine.markCompleted('Role1-1');

    // EVT-12: Timed story (TimeLimitNode -> checkExpiredTimers -> handleExpiredStoryTimers -> timedOutStories)
    vm.registerTimer('Test_EVT12_Timer', 'n_to', 2, 0, state.day, state.quarter, true);
    expect(vm.checkExpiredTimers(state.day, state.quarter + 1)).toEqual([]);
    const expired = vm.checkExpiredTimers(state.day, state.quarter + 2);
    expect(expired).toHaveLength(1);
    await scheduler.handleExpiredStoryTimers(expired);
    expect(engine.timedOutStories.has('Test_EVT12_Timer')).toBe(true);
    expect(engine.completedStories.has('Test_EVT12_Timer')).toBe(false);

    // EVT-13: Proximity trigger CloseToNpcCondition
    expect(evaluateCondition(
      { c: 'CloseToNpcCondition', npcId: 10084, radius: 2 },
      { flags: new Set(), completedStories: new Set(), currentMapId: '1100', heroPos: { a: 10, b: 10 }, npcLocations: new Map([[10084, { mapId: '1100', a: 11, b: 11 }]]) },
    )).toBe(true);
    expect(evaluateCondition(
      { c: 'CloseToNpcCondition', npcId: 10084, radius: 2 },
      { flags: new Set(), completedStories: new Set(), currentMapId: '1100', heroPos: { a: 10, b: 10 }, npcLocations: new Map([[10084, { mapId: '1100', a: 20, b: 20 }]]) },
    )).toBe(false);

    // EVT-14: 20x repeated NPC talk / map entry stress yields zero duplicate rewards on same day
    await scheduler.runHeadlessGraphsForCandidates(['Test_EVT04_RepeatHeadless']);
    const beforeMoney = state.rewards.money;
    for (let i = 0; i < 20; i++) {
      await scheduler.runHeadlessGraphsForCandidates(['Test_EVT04_RepeatHeadless']);
    }
    expect(state.rewards.money).toBe(beforeMoney);

    // EVT-15: Save/Load snapshot round-trip preserves locks, timers, failed/timedOut/closed/encounterDays
    engine.markFailed('EvtFailed');
    engine.markClosed('EvtClosed');
    vm.registerTimer('ActiveTimer1', 'n_to', 1, 1, 5, 0);
    const snapEngine = JSON.parse(JSON.stringify(engine.exportSnapshot()));
    const snapVm = JSON.parse(JSON.stringify(vm.serialize()));
    const engine2 = new StoryEngine();
    const vm2 = new ScenarioVM();
    engine2.importSnapshot(snapEngine);
    vm2.hydrate(snapVm);
    expect(engine2.failedStories.has('EvtFailed')).toBe(true);
    expect(engine2.closedStories.has('EvtClosed')).toBe(true);
    expect(engine2.timedOutStories.has('Test_EVT12_Timer')).toBe(true);
    expect(engine2.encounterDays.get('Test_EVT04_RepeatHeadless:n1')).toBe(state.day);
    expect(vm2.getTimer('ActiveTimer1')?.deadlineDay).toBe(6);
  });
});

describe('VT-06: Concurrent Quests (5/10/20 Active), Pinned Goals (Max 3), Mutual Exclusion & Persistence', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  function makeGoal(id: string, group = 'Giang Hồ', mapId = '1100'): StoryTrackerGoal {
    return { storyId: id, groupName: group, title: `Quest ${id}`, hint: `Hint ${id}`, mapId };
  }

  it('handles 5, 10, and 20 concurrent active stories, enforces max 3 pinnedGoals, mutual exclusion, and snapshot persistence', async () => {
    const engine = await createLoadedEngine();
    for (const count of [5, 10, 20]) {
      engine.reset();
      const goals: StoryTrackerGoal[] = [];
      for (let i = 1; i <= count; i++) {
        const sid = `Conc_${count}_${i}`;
        engine.markStarted({
          id: sid,
          title: `Nhiệm vụ ${i}`,
          start: 'n1',
          maps: ['1100'],
          npcs: [10099],
          req: [],
          forbid: [],
          scens: [],
          nodes: { n1: { t: 'pass', nx: null } },
        }, 1);
        goals.push(makeGoal(sid));
      }
      expect(engine.activeStories.size).toBe(count);

      // Default auto-tracks up to 3 non-quest goals
      expect(engine.pinnedGoals(goals)).toHaveLength(3);

      // Manual pin cap at 3
      engine.toggleGoal(goals[0].storyId, goals); // unpins goal 0 -> [1, 2]
      expect(engine.pinnedGoals(goals).map((g) => g.storyId)).toEqual([goals[1].storyId, goals[2].storyId]);
      engine.toggleGoal(goals[3].storyId, goals); // pins goal 3 -> [1, 2, 3]
      expect(engine.pinnedGoals(goals).map((g) => g.storyId)).toEqual([goals[1].storyId, goals[2].storyId, goals[3].storyId]);
      engine.toggleGoal(goals[4].storyId, goals); // 4th pin must be rejected (max 3)
      expect(engine.pinnedGoals(goals)).toHaveLength(3);
      expect(engine.pinnedGoals(goals).some((g) => g.storyId === goals[4].storyId)).toBe(false);

      // Completing a pinned goal removes it from active goals list and allows pinning another
      const remainingGoals = goals.filter((g) => g.storyId !== goals[1].storyId);
      expect(engine.pinnedGoals(remainingGoals)).toHaveLength(2);
      engine.toggleGoal(goals[4].storyId, remainingGoals);
      expect(engine.pinnedGoals(remainingGoals).map((g) => g.storyId)).toEqual([goals[2].storyId, goals[3].storyId, goals[4].storyId]);

      // Save/load round-trip preserves exact pinnedIds & all activeStories
      const snap = JSON.parse(JSON.stringify(engine.exportSnapshot()));
      const restored = new StoryEngine();
      restored.importSnapshot(snap);
      expect(restored.activeStories.size).toBe(count);
      expect(restored.pinnedGoals(remainingGoals).map((g) => g.storyId)).toEqual([goals[2].storyId, goals[3].storyId, goals[4].storyId]);

      restored.automaticGoals();
      expect(restored.pinnedGoals(remainingGoals)).toHaveLength(3);
    }

    // Mutual exclusion via story_close + HaveStoryCloseAfterOpenCondition (Role1-2-3 vs Role1-2-4)
    const g23 = (await engine.getStoryGraph('Role1-2-3'))!;
    const g24 = (await engine.getStoryGraph('Role1-2-4'))!;
    expect(g23 && g24).toBeTruthy();
    const vm = new ScenarioVM();
    executeActionNode(
      { t: 'story_close', target: 'Role1-2-4', nx: null },
      'Role1-2-3',
      'Phá Miếu',
      { scenario: vm, flags: vm.flags, completedStories: engine.completedStories },
      { onStoryClose: (tid) => engine.markClosed(tid) },
    );
    expect(engine.closedStories.has('Role1-2-4')).toBe(true);
    expect(evaluateCondition(
      { c: 'HaveStoryCloseAfterOpenCondition', storyId: 'Role1-2-4' },
      { flags: vm.flags, completedStories: engine.completedStories, closedStories: engine.closedStories },
    )).toBe(true);
    const pending1301 = await engine.getPendingMapStories('1301', {
      scenario: vm,
      flags: new Set(['Role1-1_save_yanzi', 'Role1-1_kidnap_yanzi']),
      completedStories: engine.completedStories,
      closedStories: engine.closedStories,
      currentMapId: '1301',
    });
    expect(pending1301.some((e) => e.graph.id === 'Role1-2-4')).toBe(false);
  });
});

describe('BUG-VT20-01: WorldMap Story Trigger & Silent DBZX-7 Suspension', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('keeps worldMapUI open before startScene and evaluates DBZX-7 (n4 -> n6 -> n8 -> suspend n14) with onWorldMap=true', async () => {
    const engine = await createLoadedEngine();
    const vm = new ScenarioVM();
    const wmState = {
      isOpen: true,
      isRegionOpen: true,
      regionId: '1006',
    };
    const closeSpy = vi.fn(() => {
      wmState.isOpen = false;
      wmState.isRegionOpen = false;
    });

    const buildCtx = (): StoryEvaluationContext => ({
      scenario: vm,
      flags: vm.flags,
      completedStories: engine.completedStories,
      closedStories: engine.closedStories,
      timedOutStories: engine.timedOutStories,
      currentMapId: '1100',
      currentWorldMapId: wmState.isRegionOpen ? wmState.regionId : '1000',
      onWorldMap: wmState.isRegionOpen,
      fame: 0,
      fameLevel: 0,
      day: 1,
    });

    let capturedStart: {
      id: string;
      initialNodeId: string | null | undefined;
      isOpen: boolean;
      isRegionOpen: boolean;
      ctx: StoryEvaluationContext;
    } | null = null;

    const scheduler = createStoryScheduler({
      storyEngine: engine,
      scenario: vm,
      worldMapUI: {
        get isOpen() { return wmState.isOpen; },
        get isRegionOpen() { return wmState.isRegionOpen; },
        close: closeSpy,
      },
      mapIdNow: () => '1100',
      blocked: () => false,
      buildStoryEvalContext: buildCtx,
      buildHeadlessStoryCallbacks: () => ({}),
      startScene(graph, initialNodeId) {
        capturedStart = {
          id: graph.id,
          initialNodeId,
          isOpen: wmState.isOpen,
          isRegionOpen: wmState.isRegionOpen,
          ctx: buildCtx(),
        };
      },
    });

    // DBZX-7 n6 gates on DBZX-6-2 completion alongside WorldMapAreaCondition(1006)
    engine.markCompleted('DBZX-6-2', 1);

    // Pre-complete earlier overworld global stories (e.g. EJ-000) that trigger on initial worldmap open
    // before switching region to Bac Cuong Tuyet Nguyen (1006)
    const initialPending = await engine.getPendingMapStories('1006', buildCtx());
    expect(initialPending.some((e) => e.graph.id === 'DBZX-7')).toBe(true);
    for (const entry of initialPending) {
      if (entry.graph.id !== 'DBZX-7') {
        engine.markCompleted(entry.graph.id, 1);
      }
    }

    // (a) Triggering worldmap story on region 1006 must NOT prematurely close worldMapUI
    await scheduler.checkAndTriggerMapStories({ trigger: 'worldmap', onWorldMap: true });

    expect(closeSpy).not.toHaveBeenCalled();
    expect(wmState.isOpen).toBe(true);
    expect(wmState.isRegionOpen).toBe(true);
    expect(capturedStart).not.toBeNull();
    expect(capturedStart!.id).toBe('DBZX-7');
    expect(capturedStart!.initialNodeId).toBe('n4');
    expect(capturedStart!.isOpen).toBe(true);
    expect(capturedStart!.isRegionOpen).toBe(true);
    expect(capturedStart!.ctx.onWorldMap).toBe(true);
    expect(capturedStart!.ctx.currentWorldMapId).toBe('1006');

    // (b) Evaluating DBZX-7 with onWorldMap=true, currentWorldMapId='1006' advances n4 -> n6 -> n8 and suspends at n14
    const dbzx7 = (await engine.getStoryGraph('DBZX-7'))!;
    expect(dbzx7).not.toBeNull();
    const ctx = buildCtx();
    let curId: string | null = capturedStart!.initialNodeId ?? resolveStoryStartNode(dbzx7, ctx, engine);
    const visited: string[] = [];
    let suspendedIds: string[] = [];

    for (let hops = 0; curId && hops < 16; hops++) {
      visited.push(curId);
      const node = dbzx7.nodes[curId];
      expect(node, `missing node ${curId}`).toBeDefined();

      if (node.t === 'pass') {
        if (node.conds && !evaluateConditions(node.conds, ctx)) {
          suspendedIds = [curId];
          engine.suspendStory(dbzx7.id, suspendedIds, ctx.scenario);
          break;
        }
        if (node.nexts && node.nexts.length > 0) {
          const sel = selectNextFromTargets(node.nexts, dbzx7, ctx);
          if (sel.nextId) {
            curId = sel.nextId;
            continue;
          }
          suspendedIds = sel.suspendedIds.length > 0 ? sel.suspendedIds : [curId];
          engine.suspendStory(dbzx7.id, suspendedIds, ctx.scenario);
          break;
        }
        curId = node.nx ?? null;
        continue;
      }

      const res = executeActionNode(node, dbzx7.id, dbzx7.title, ctx, {});
      expect(res.suspendReason).toBeUndefined();
      curId = res.nextNodeId;
    }

    expect(visited).toEqual(['n4', 'n6', 'n8', 'n14']);
    expect(suspendedIds).toEqual(['n14']);
    expect(engine.getSuspendedNodeIds('DBZX-7', vm)).toEqual(['n14']);
    expect(engine.completedStories.has('DBZX-7')).toBe(false);
    expect(wmState.isOpen).toBe(true);
    expect(wmState.isRegionOpen).toBe(true);
    expect(buildCtx().onWorldMap).toBe(true);
    expect(buildCtx().currentWorldMapId).toBe('1006');
  });
});

describe('Milestone C1 Regressions: VT20-BLK-01/02/03, GAP-06a, GAP-02', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('VT20-BLK-01: StoryDirector skips onEndingUi on t=end, buildTurnsFromScenarioSteps converts CGs, and ending IDs resolve accurately', async () => {
    const onEndingUi = vi.fn();
    const heroStub = {
      a: 0, b: 0, x: 0, y: 0,
      container: { visible: true },
      place: () => {},
      setStoryFacing: () => {},
      setStealth: () => {},
      sampleStoryFrame: () => {},
    };
    const camStub = {
      referenceZoom: 1, zoom: 1, x: 0, y: 0,
      snapToTarget: () => {}, follow: () => {}, update: () => {},
    };
    const director = new StoryDirector(
      heroStub as never,
      { findByUid: () => null } as never,
      camStub as never,
      () => new Container(),
      { onEndingUi },
    );
    director.execute({
      t: 'end',
      pics: ['Wedding01'],
      texts: ['Lễ thành hôn trang trọng.'],
      clear: 1,
    });
    expect(onEndingUi).not.toHaveBeenCalled();

    const engine = await createLoadedEngine();
    for (const key of ['R10088-5_10', 'DNYJJ-9_32-1', 'end005', 'end006']) {
      const scen = await engine.getScenario(key);
      expect(scen, key).not.toBeNull();
      const { turns } = buildTurnsFromScenarioSteps(scen!.s, false);
      expect(turns.length, key).toBeGreaterThan(0);
      expect(turns[0].talk.t).toBe('talk');
      expect(turns[0].talk.st).toBe(1);
      expect(turns[0].cgPic).toBeTruthy();
    }

    expect(resolveStoryGraphEndingFallback('Role1-1', 'n39')).toBe('end003');
    expect(resolveStoryGraphEndingFallback('Role1-1', 'n41')).toBe('end013');
    expect(resolveStoryGraphEndingFallback('M5052-1', 'n80')).toBe('end027');
    expect(resolveStoryGraphEndingFallback('M5052-1', 'n375')).toBe('end047');
    expect(resolveStoryGraphEndingFallback('M2351-2', 'n19')).toBe('end020');
    expect(resolveStoryGraphEndingFallback('M2351-2', 'n21')).toBe('end050');
    expect(resolveStoryGraphEndingFallback('M1000-1-4', 'n39')).toBe('end005');
    expect(resolveStoryGraphEndingFallback('M1000-1-4', 'n200')).toBe('end048');

    const catalog = JSON.parse(
      fs.readFileSync(path.join(WEB_GAME_DIR, 'public', 'data', 'endings_full.json'), 'utf8'),
    ) as EndingDef[];
    expect(resolveEndingRecord('end003', catalog).id).toBe('end003');
    expect(resolveEndingRecord('END013', catalog).id).toBe('end013');
    expect(resolveEndingRecord('end050', catalog).id).toBe('end050');
    // Raw story ID like Role1-1 must NOT accidentally collide with end001
    expect(resolveEndingRecord('Role1-1', catalog).id).toBe('end040');
    expect(resolveEndingRecord('M5052-1', catalog).id).toBe('end040');
  });

  it('VT20-BLK-02: NpcCalendar.directory() includes all actors/routes and npcs_full UIDs without polluting slots or map spawns', () => {
    const calData = JSON.parse(
      fs.readFileSync(path.join(WEB_GAME_DIR, 'public', 'data', 'npc_calendar.json'), 'utf8'),
    ) as CalendarData;
    const baseNpcs = JSON.parse(
      fs.readFileSync(path.join(WEB_GAME_DIR, 'public', 'data', 'npcs.json'), 'utf8'),
    ) as NpcDef[];
    const fullNpcs = JSON.parse(
      fs.readFileSync(path.join(WEB_GAME_DIR, 'public', 'data', 'npcs_full.json'), 'utf8'),
    ) as NpcFullRecord[];

    const initialSlotCount = Object.keys(calData.slots).length;
    const calendar = new NpcCalendar(calData, baseNpcs);
    const dirBeforeFull = calendar.directory(0);
    expect(dirBeforeFull.length).toBeGreaterThanOrEqual(1388);

    calendar.registerFullNpcs(fullNpcs);
    const dirAfterFull = calendar.directory(0);
    expect(Object.keys(calendar.data.slots).length).toBe(initialSlotCount);

    const requiredUids = [10140, 10011, 10033, 10012, 10024, 10017, 10043, 10037, 10083, 10034, 10071, 10136];
    const dirByUid = new Map(dirAfterFull.filter((n) => n.uid).map((n) => [n.uid!, n]));
    for (const uid of requiredUids) {
      expect(dirByUid.has(uid), `directory missing uid ${uid}`).toBe(true);
      expect(calendar.findNpcByUid(uid), `findNpcByUid missing uid ${uid}`).toBeDefined();
    }

    // Unscheduled NPCs must NOT be injected into map spawns (residents)
    const villageResidents = calendar.residents('1100', 0, new Set());
    expect(villageResidents.some((r) => r.def.uid === 10140)).toBe(false);
    expect(villageResidents.some((r) => r.def.uid === 10011)).toBe(false);
  });

  it('GAP-06a: executeActionNode & StoryEngine.resumeAfterFight evaluate winNexts/loseNexts/escapeNexts/hiddenNexts', async () => {
    const engine = await createLoadedEngine();
    const xsGraph = (await engine.getStoryGraph('XS20200-6'))!;
    expect(xsGraph).not.toBeNull();
    const n17 = xsGraph.nodes.n17;
    expect(n17.t).toBe('fight');
    expect(n17.winNexts).toEqual(['n20', 'n22']);

    const baseCtx: StoryEvaluationContext = {
      flags: new Set(),
      completedStories: engine.completedStories,
    };
    const fightExec = executeActionNode(n17, xsGraph.id, xsGraph.title, baseCtx, {});
    expect(fightExec.suspendReason).toBe('fight');
    expect(fightExec.fightRequest?.winNexts).toEqual(['n20', 'n22']);

    // Met NPC 34547 -> n20
    engine.setPendingFight(fightExec.fightRequest!);
    expect(
      engine.resumeAfterFight('win', undefined, { ...baseCtx, getNpcMet: (uid) => uid === 34547 }),
    ).toEqual({ storyId: 'XS20200-6', nextNodeId: 'n20' });

    // Not met NPC 34547 -> n22
    engine.setPendingFight(fightExec.fightRequest!);
    expect(
      engine.resumeAfterFight('win', undefined, { ...baseCtx, getNpcMet: () => false }),
    ).toEqual({ storyId: 'XS20200-6', nextNodeId: 'n22' });

    // Fallback when ctx omitted -> winNodeId ('n20')
    engine.setPendingFight(fightExec.fightRequest!);
    expect(engine.resumeAfterFight('win')).toEqual({ storyId: 'XS20200-6', nextNodeId: 'n20' });

    // Verify loseNexts, escapeNexts, winHiddenNexts, loseHiddenNexts on cached graph
    const customGraph: MasterStoryGraph = {
      id: 'GAP06a_Test',
      title: 'Fight Multi',
      start: 'f1',
      maps: [],
      npcs: [],
      req: [],
      forbid: [],
      scens: [],
      nodes: {
        f1: {
          t: 'fight',
          b: 'B_Multi',
          win: 'w_def',
          lose: 'l_def',
          escape: 'e_def',
          winNexts: ['w1', 'w2'],
          loseNexts: ['l1', 'l2'],
          escapeNexts: ['e1', 'e2'],
          winHiddenNexts: ['wh1', 'wh2'],
          loseHiddenNexts: ['lh1', 'lh2'],
        },
        w_def: { t: 'pass', nx: null },
        l_def: { t: 'pass', nx: null },
        e_def: { t: 'pass', nx: null },
        w1: { t: 'pass', conds: [{ c: 'CheckStringCondition', tag: 'f_w1' }], nx: null },
        w2: { t: 'pass', conds: [{ c: 'CheckStringCondition', tag: 'f_w2' }, { c: 'CommonBattleResultCondition', res: 0 }, { c: 'HaveDlcCondition', dlc: 16 }], nx: null },
        l1: { t: 'pass', conds: [{ c: 'CheckStringCondition', tag: 'f_l1' }], nx: null },
        l2: { t: 'pass', conds: [{ c: 'CheckStringCondition', tag: 'f_l2' }], nx: null },
        e1: { t: 'pass', conds: [{ c: 'CheckStringCondition', tag: 'f_e1' }], nx: null },
        e2: { t: 'pass', conds: [{ c: 'CheckStringCondition', tag: 'f_e2' }], nx: null },
        wh1: { t: 'pass', conds: [{ c: 'CheckStringCondition', tag: 'f_wh1' }], nx: null },
        wh2: { t: 'pass', conds: [{ c: 'CheckStringCondition', tag: 'f_wh2' }], nx: null },
        lh1: { t: 'pass', conds: [{ c: 'CheckStringCondition', tag: 'f_lh1' }], nx: null },
        lh2: { t: 'pass', conds: [{ c: 'CheckStringCondition', tag: 'f_lh2' }], nx: null },
      },
    };
    (engine as unknown as { graphCache: Map<number, Record<string, MasterStoryGraph>> }).graphCache.set(999, {
      GAP06a_Test: customGraph,
    });
    const customReq = executeActionNode(customGraph.nodes.f1, 'GAP06a_Test', 'T', baseCtx, {}).fightRequest!;
    engine.setPendingFight(customReq);
    expect(engine.resumeAfterFight('win', { hidden: true }, {
      ...baseCtx, lastBattleResult: 1, flags: new Set(['f_w2']), isDlcMaskEnabled: mask => mask === 16,
    })?.nextNodeId).toBe('w2');
    expect(customReq.escapeNexts).toEqual(['e1', 'e2']);
    expect(customReq.winHiddenNexts).toEqual(['wh1', 'wh2']);
    expect(customReq.loseHiddenNexts).toEqual(['lh1', 'lh2']);

    engine.setPendingFight(customReq);
    expect(engine.resumeAfterFight('lose', undefined, { ...baseCtx, flags: new Set(['f_l2']) })).toEqual({
      storyId: 'GAP06a_Test',
      nextNodeId: 'l2',
    });
    engine.setPendingFight(customReq);
    expect(engine.resumeAfterFight('escape', undefined, { ...baseCtx, flags: new Set(['f_e2']) })).toEqual({
      storyId: 'GAP06a_Test',
      nextNodeId: 'e2',
    });
    engine.setPendingFight(customReq);
    expect(engine.resumeAfterFight('win', { hidden: true }, { ...baseCtx, flags: new Set(['f_wh2']) })).toEqual({
      storyId: 'GAP06a_Test',
      nextNodeId: 'wh2',
    });
    engine.setPendingFight(customReq);
    expect(engine.resumeAfterFight('lose', { hidden: true }, { ...baseCtx, flags: new Set(['f_lh2']) })).toEqual({
      storyId: 'GAP06a_Test',
      nextNodeId: 'lh2',
    });
  });

  it('VT20-BLK-03: patches all 12 contradictory openConds/playConds in courtConditions.json with AnyBranch and zero CJK', async () => {
    const engine = await createLoadedEngine();
    const patchedIds = [
      'Role4-7', 'M1000-1', 'M1000-1-1', 'M1000-1-2', 'M1000-1-3', 'M1000-3',
      'M1000-9', 'M20100', 'M20100-13', 'M20200-17', 'M20300-2', 'M5014-1',
    ];
    for (const sid of patchedIds) {
      const g = await engine.getStoryGraph(sid);
      expect(g, sid).not.toBeNull();
      const hasAnyBranch = [...(g!.openConds ?? []), ...(g!.playConds ?? [])].some((c) => c.c === 'AnyBranch');
      expect(hasAnyBranch, `${sid} missing AnyBranch`).toBe(true);
    }

    const role47 = (await engine.getStoryGraph('Role4-7'))!;
    expect(engine.isGraphConditionMet(role47, { flags: new Set(), completedStories: new Set(), day: 104, currentMapId: '10030' })).toBe(true);
    expect(engine.isGraphConditionMet(role47, { flags: new Set(), completedStories: new Set(), day: 104, currentMapId: '10038' })).toBe(true);

    const m5014 = (await engine.getStoryGraph('M5014-1'))!;
    expect(engine.isGraphConditionMet(m5014, { flags: new Set(), completedStories: new Set(), talkingNpcUid: 33417, npcFunction: 1 })).toBe(true);
    expect(engine.isGraphConditionMet(m5014, { flags: new Set(), completedStories: new Set(), talkingNpcUid: 33418, npcFunction: 1 })).toBe(true);

    const m20100_13 = (await engine.getStoryGraph('M20100-13'))!;
    expect(engine.isGraphConditionMet(m20100_13, {
      flags: new Set(), completedStories: new Set(), talkingNpcUid: 20166, npcFunction: 1, getNpcBagItemCount: () => 0,
    })).toBe(true);
    expect(engine.isGraphConditionMet(m20100_13, {
      flags: new Set(), completedStories: new Set(), talkingNpcUid: 20166, npcFunction: 0, getNpcBagItemCount: () => 1,
    })).toBe(true);

    const m1000_1_1 = (await engine.getStoryGraph('M1000-1-1'))!;
    expect(engine.isGraphConditionMet(m1000_1_1, {
      flags: new Set(), completedStories: new Set(), onWorldMap: true, currentWorldMapId: '1001',
      level: 20, joinedFaction: null, getNpcMet: (uid) => uid === 10053,
    })).toBe(true);
    expect(engine.isGraphConditionMet(m1000_1_1, {
      flags: new Set(), completedStories: new Set(), onWorldMap: true, currentWorldMapId: '1001',
      level: 20, joinedFaction: null, getNpcMet: () => false,
    })).toBe(false);

    const courtText = fs.readFileSync(path.join(WEB_GAME_DIR, 'src', 'story', 'courtConditions.json'), 'utf8');
    expect(/[\u4e00-\u9fff]/.test(courtText)).toBe(false);
  });

  it('GAP-02: M1100-27 returns a localized Vietnamese title in StoryEngine', async () => {
    const engine = await createLoadedEngine();
    const title = engine.getStoryTitle('M1100-27');
    expect(title).not.toBe('M1100-27');
    expect(title).toBe('Thuần phục dã thú · Vô Danh Thôn');
    const graph = await engine.getStoryGraph('M1100-27');
    expect(graph?.title).toBe('Thuần phục dã thú · Vô Danh Thôn');
  });

  it('R1: getFameLevel in storyProperties.ts is strictly monotonic across 0..12000', () => {
    const heroProfile = new HeroProfileSystem();
    const props = createStoryProperties({
      kungfu: new KungfuSystem(),
      syncDiscovery: () => {},
      heroProfile,
      lifeSkills: new LifeSkillSystem(),
      player: new PlayerState(),
      relations: new RelationStore(),
      calendar: new NpcCalendar({ actors: {}, slots: {}, routes: {}, names: {} }, []),
      hp: 200,
      mp: 100,
      findNpcByUid: () => undefined,
      getTotalHeroStats: () => ({ maxHp: 200, maxMp: 100, atk: 40, def: 10, spd: 12 }),
    });

    expect(props.getFameLevel(0)).toBe(1);
    expect(props.getFameLevel(1)).toBe(1);
    expect(props.getFameLevel(10)).toBe(1);
    expect(props.getFameLevel(16)).toBe(1);
    expect(props.getFameLevel(20)).toBe(1);
    expect(props.getFameLevel(99)).toBe(1);
    expect(props.getFameLevel(100)).toBe(2);
    expect(props.getFameLevel(300)).toBe(3);
    expect(props.getFameLevel(600)).toBe(4);
    expect(props.getFameLevel(1000)).toBe(5);
    expect(props.getFameLevel(1800)).toBe(6);
    expect(props.getFameLevel(3000)).toBe(7);
    expect(props.getFameLevel(5000)).toBe(8);
    expect(props.getFameLevel(8000)).toBe(9);
    expect(props.getFameLevel(12000)).toBe(10);

    let prev = props.getFameLevel(0);
    for (const sample of [1, 5, 10, 16, 20, 50, 99, 100, 299, 300, 600, 1000, 1800, 3000, 5000, 8000, 12000, 20000]) {
      const lv = props.getFameLevel(sample);
      expect(lv).toBeGreaterThanOrEqual(prev);
      prev = lv;
    }

    // Verify runtime main.ts:294 contract: fameLevel = props.getFameLevel(pts) + getPropertyValue = props.getStoryPropertyValue
    const baseEvalCtx: StoryEvaluationContext = {
      flags: new Set(),
      completedStories: new Set(),
      getPropertyValue: (propName, uid) => props.getStoryPropertyValue(propName, uid),
    };
    heroProfile.fame = 10;
    const fame10Ctx: StoryEvaluationContext = {
      ...baseEvalCtx,
      fame: heroProfile.fame,
      fameLevel: props.getFameLevel(heroProfile.fame),
    };
    expect(evaluateCondition({ c: 'RepLevelCondition', lv: 1 }, fame10Ctx)).toBe(true);
    expect(evaluateCondition({ c: 'RepLevelCondition', lv: 2 }, fame10Ctx)).toBe(false);
    expect(evaluateCondition({ c: 'CharacterPropertyCondition', mode: 0, npcId: 0, prop: 'fame_level', cmp: 4, val: 1 }, fame10Ctx)).toBe(true);

    heroProfile.fame = 100;
    const fame100Ctx: StoryEvaluationContext = {
      ...baseEvalCtx,
      fame: heroProfile.fame,
      fameLevel: props.getFameLevel(heroProfile.fame),
    };
    expect(evaluateCondition({ c: 'RepLevelCondition', lv: 2 }, fame100Ctx)).toBe(true);
    expect(evaluateCondition({ c: 'RepLevelCondition', lv: 3 }, fame100Ctx)).toBe(false);
    expect(evaluateCondition({ c: 'CharacterPropertyCondition', mode: 0, npcId: 0, prop: 'fame_level', cmp: 4, val: 2 }, fame100Ctx)).toBe(true);
  });
});

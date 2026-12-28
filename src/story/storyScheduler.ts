import type { MasterStoryGraph, StoryEngine, StoryEvaluationContext, StoryExecutionCallbacks } from './storyEngine';
import type { ScenarioVM } from './scenarioVM';

interface StoryRuntime {
  storyEngine: StoryEngine;
  scenario: ScenarioVM;
  worldMapUI: { readonly isOpen: boolean; readonly isRegionOpen: boolean; close(): void };
  mapIdNow(): string;
  blocked(): boolean;
  buildStoryEvalContext(): StoryEvaluationContext;
  buildHeadlessStoryCallbacks(): StoryExecutionCallbacks;
  startScene(graph: MasterStoryGraph, initialNodeId?: string | null): void;
}

function isDevTemplateStory(storyId: string): boolean {
  return /^Test-|^100_syy_|^battle_test_/i.test(storyId);
}

function isWorldMapOnlyStory(graph: MasterStoryGraph): boolean {
  if (graph.maps.length > 0 || graph.id === 'Role1-4') return false;
  const conds = [...(graph.openConds ?? []), ...(graph.playConds ?? [])];
  const hasWorldMapCond = conds.some(
    (c) =>
      c.c === 'WorldMapAreaCondition' ||
      (c.c === 'EnterAreaCondition' && c.mapId === -1 && Boolean(c.neg)),
  );
  const hasSceneCond = conds.some(
    (c) => c.c === 'EnterAreaCondition' && (c.mapId ?? 0) > 0 && !c.neg,
  );
  return hasWorldMapCond && !hasSceneCond;
}

function hasStepOrProximityTrigger(graph: MasterStoryGraph): boolean {
  const conds = [...(graph.openConds ?? []), ...(graph.playConds ?? [])];
  return conds.flatMap(c => c.branches?.flat() ?? [c]).some(
    (c) =>
      (c.c === 'EnterAreaCondition' && !c.totalMap && Boolean(c.area)) ||
      c.c === 'CloseToNpcCondition' ||
      c.c === 'NpcSightInCondition' ||
      c.c === 'ClickBuildingCondition',
  );
}

function hasTimeOrFollowupTrigger(graph: MasterStoryGraph): boolean {
  const conds = [...(graph.openConds ?? []), ...(graph.playConds ?? [])];
  return conds.flatMap(c => c.branches?.flat() ?? [c]).some(
    (c) =>
      c.c === 'ForestWaitElapsed' ||
      c.c === 'BetweenClockCondition' ||
      c.c === 'LunarCalendarCondition' ||
      c.c === 'GameDayPassCondition' ||
      c.c === 'HaveStoryFinishCondition',
  );
}

export function createStoryScheduler(runtime: StoryRuntime) {
  const { storyEngine, scenario, mapIdNow, blocked, buildStoryEvalContext,
    buildHeadlessStoryCallbacks, startScene } = runtime;
  const running = new Set<string>();
  function encounterKey(g: MasterStoryGraph, node?: string|null, world = false) {
    if (!world && /^Role1-/.test(g.id)) return '';
    if (!world && !g.repeat && !Object.values(g.nodes).some(n => n.t === 'fight')) return '';
    return g.id + ':' + (node ?? g.start);
  }
  const nonHeadlessStoryIds = new Set<string>();
  let storyCheckInFlight = false;
  let pendingCourtCheck = false;
  function requestCourtCheck() {
    pendingCourtCheck = true;
    if (blocked() || storyCheckInFlight || storyEngine.pendingFight || !mapIdNow()) return;
    pendingCourtCheck = false;
    void checkAndTriggerMapStories({ trigger: 'court_followup', onWorldMap: runtime.worldMapUI.isRegionOpen });
  }
  async function runHeadlessGraphsForCandidates(
    candidateIds: string[],
    onWorldMap = false,
  ): Promise<void> {
    if (!storyEngine.index || candidateIds.length === 0) return;
    const ctx: StoryEvaluationContext = {
      ...buildStoryEvalContext(),
      onWorldMap: onWorldMap || runtime.worldMapUI.isRegionOpen,
    };
    const origin = mapIdNow();
    const cb = buildHeadlessStoryCallbacks();
    for (const sid of new Set(candidateIds)) {
      if (nonHeadlessStoryIds.has(sid)) continue;
      if (storyEngine.isStoryEnded(sid)) {
        continue;
      }
      const g = await storyEngine.getStoryGraph(sid);
      // Fetch may resolve after a gateway, another scene, or completion in a concurrent scan.
      if (origin !== mapIdNow() || (!onWorldMap && runtime.worldMapUI.isOpen)) return;
      if (storyEngine.isStoryEnded(sid)) continue;
      if (onWorldMap && (!runtime.worldMapUI.isRegionOpen ||
          buildStoryEvalContext().currentWorldMapId !== ctx.currentWorldMapId)) return;
      if (!g) continue;
      if (!g.headless) {
        nonHeadlessStoryIds.add(sid);
        continue;
      }
      if (running.has(sid) || storyEngine.pendingFight) continue;
      const canFight = Object.values(g.nodes).some(n => n.t === 'fight');
      if (canFight && blocked()) return;
      if (onWorldMap && canFight) {
        const region = ctx.currentWorldMapId ?? '';
        if (!g.maps.includes(region) && !isWorldMapOnlyStory(g)) continue;
        if ([...storyEngine.encounterDays].some(([k, day]) =>
          k.startsWith('region-entry:' + region + ':') && day === (ctx.day ?? 1))) continue;
        if (storyEngine.encounterDays.get('region-fight:' + region) === (ctx.day ?? 1)) continue;
      }
      const key = encounterKey(g, storyEngine.resolveResumableNodeId(g,ctx));
      if (key && storyEngine.encounterDays.get(key) === (ctx.day ?? 1)) continue;
      running.add(sid);
      try {
        const ran = await storyEngine.executeHeadlessGraph(g, ctx, cb);
        if (onWorldMap && storyEngine.pendingFight) {
          storyEngine.encounterDays.set('region-fight:' + (ctx.currentWorldMapId ?? ''), ctx.day ?? 1);
          return;
        }
        if (ran && key) storyEngine.encounterDays.set(key, ctx.day ?? 1);
      } finally { running.delete(sid); }
    }
  }

  async function runPendingHeadlessChecks(onWorldMap = false): Promise<void> {
    if (!storyEngine.index) return;
    const suspended = [
      ...Object.keys(storyEngine.suspendedNodes),
      ...scenario.suspendedNodes.keys(),
    ];
    const region = onWorldMap ? buildStoryEvalContext().currentWorldMapId : undefined;
    const mapIds = storyEngine.getMapStoryIds(region || mapIdNow());
    const candidates = [
      ...suspended,
      ...mapIds,
      ...(storyEngine.index.global ?? []),
      ...storyEngine.courtBackgroundIds(),
    ];
    await runHeadlessGraphsForCandidates(candidates, onWorldMap);
  }

  async function checkAndTriggerMapStories(options: {
    trigger: 'court_followup' | 'map_enter' | 'tile_step' | 'proximity' | 'shichen_tick' | 'worldmap';
    onWorldMap?: boolean;
  }): Promise<void> {
    const mapId = mapIdNow();
    const onWm = Boolean(options.onWorldMap || runtime.worldMapUI.isRegionOpen);
    // Closing a modal or ticking the local map is not another region entry.
    if (onWm && options.trigger !== 'worldmap') return;
    if (!mapId && !onWm) return;
    if (blocked() || storyCheckInFlight || storyEngine.pendingFight) return;
    if (!onWm && runtime.worldMapUI.isOpen) return;

    storyCheckInFlight = true;
    try {
      const ctx: StoryEvaluationContext = {
        ...buildStoryEvalContext(),
        onWorldMap: onWm,
      };
      const areaId = onWm ? ctx.currentWorldMapId || mapId : mapId;
      if (onWm && storyEngine.encounterDays.get('region-fight:' + areaId) === (ctx.day ?? 1)) return;
      const regionKey = 'region-entry:' + areaId + ':';
      const prior = onWm && [...storyEngine.encounterDays].find(([key, day]) =>
        key.startsWith(regionKey) && day === (ctx.day ?? 1));
      const pending = await storyEngine.getPendingMapStories(areaId, ctx);
      const match = pending.find((entry) => {
        const g = entry.graph;
        if (onWm) {
          if (prior && prior[0] !== regionKey + g.id) return false;
          const conditions = [...(g.openConds ?? []), ...(g.playConds ?? []),
            ...(g.nodes[entry.initialNodeId ?? g.start]?.conds ?? [])];
          const explicit = conditions.some(c => [c, ...(c.branches?.flat() ?? [])].some(x =>
            x.c === 'WorldMapAreaCondition' || (x.c === 'EnterAreaCondition' && x.mapId === -1 && x.neg)));
          if (!explicit && !g.maps.includes(areaId) && !g.id.startsWith('Role1-')) return false;
        }
        const key = encounterKey(g,entry.initialNodeId,onWm);
        if (key && storyEngine.encounterDays.get(key) === (ctx.day ?? 1)) return false;
        if (isDevTemplateStory(g.id) && !storyEngine.isDirectedStory(g.id)) return false;
        if (options.trigger === 'court_followup' && !storyEngine.isDirectedStory(g.id)) return false;
        if (!onWm && isWorldMapOnlyStory(g)) return false;
        const isSuspended = storyEngine.getSuspendedNodeIds(g.id, scenario).length > 0;
        if (options.trigger === 'tile_step' || options.trigger === 'proximity') {
          return isSuspended || hasStepOrProximityTrigger(g);
        }
        if (options.trigger === 'shichen_tick') {
          return isSuspended || hasTimeOrFollowupTrigger(g);
        }
        return true;
      });
      if (!match || storyEngine.isStoryEnded(match.graph.id)) return;
      if (blocked() || storyEngine.pendingFight || onWm !== runtime.worldMapUI.isRegionOpen || mapIdNow() !== mapId) return;
      if (onWm && buildStoryEvalContext().currentWorldMapId !== ctx.currentWorldMapId) return;
      const key = encounterKey(match.graph,match.initialNodeId,onWm);
      if (key) storyEngine.encounterDays.set(key,ctx.day ?? 1);
      if (onWm) storyEngine.encounterDays.set(regionKey + match.graph.id, ctx.day ?? 1);
      startScene(match.graph, match.initialNodeId);
    } finally {
      storyCheckInFlight = false;
      if (pendingCourtCheck) requestCourtCheck();
    }
  }

  async function handleExpiredStoryTimers(
    expiredTimers: ReturnType<ScenarioVM['checkExpiredTimers']>,
  ): Promise<void> {
    for (const rec of expiredTimers) {
      if (storyEngine.isStoryEnded(rec.storyId)) continue;
      if (rec.timeoutNodeId) {
        const g = await storyEngine.getStoryGraph(rec.storyId);
        if (g && g.nodes[rec.timeoutNodeId]) {
          storyEngine.suspendStory(rec.storyId, [rec.timeoutNodeId], scenario);
          continue;
        }
      }
      scenario.setFlag(`timeout_${rec.storyId}`);
      storyEngine.markTimedOut(rec.storyId);
    }
    await runPendingHeadlessChecks(runtime.worldMapUI.isRegionOpen);
    await checkAndTriggerMapStories({
      trigger: 'shichen_tick',
      onWorldMap: runtime.worldMapUI.isRegionOpen,
    });
  }

  return {
    requestCourtCheck, runHeadlessGraphsForCandidates, runPendingHeadlessChecks,
    checkAndTriggerMapStories, handleExpiredStoryTimers,
    get pending() { return pendingCourtCheck; },
    set pending(value: boolean) { pendingCourtCheck = value; },
  };
}

import { expect, it, vi } from 'vitest';
import { PlayerState, type QuestDef } from '../src/core/playerState';
import { StoryEngine, type MasterStoryGraph } from '../src/story/storyEngine';
import { ScenarioVM } from '../src/story/scenarioVM';
import { createStoryScheduler } from '../src/story/storyScheduler';

it('requires explicit quest acceptance even if the target was already met', () => {
  const q = {id:'talk',condition:{type:'talk_npc',targetId:'somebody'},rewardExp:1,rewardSilver:2} as QuestDef;
  const player = new PlayerState();
  player.init([], [q]);
  vi.spyOn(player,'save').mockImplementation(() => {});
  player.markCondition('talk_npc','somebody');
  expect(player.isQuestReady(q)).toBe(false);
  expect(player.claimQuest(q.id)).toBeNull();
  expect(player.acceptQuest('unknown')).toBe(false);
  expect(player.acceptQuest(q.id)).toBe(true);
  const loaded = new PlayerState();
  loaded.init([], [q]);
  vi.spyOn(loaded,'save').mockImplementation(() => {});
  loaded.completedConditions = new Set(player.completedConditions);
  expect(loaded.isQuestReady(q)).toBe(true);
  expect(loaded.claimQuest(q.id)).toBeTruthy();
  expect(loaded.acceptQuest(q.id)).toBe(false);
  expect(loaded.claimQuest(q.id)).toBeNull();
});

it('keeps unfinished objectives after journal history rotates and a save reloads', () => {
  const engine = new StoryEngine();
  for (let i = 0; i < 125; i++) engine.addJournalTip('goal'+i,'Title','Tip',1);
  const loaded = new StoryEngine();
  loaded.importSnapshot(engine.exportSnapshot());
  expect(loaded.isTrackedStory('goal0')).toBe(true);
  loaded.markTimedOut('goal0');
  expect(loaded.isTrackedStory('goal0')).toBe(false);
});

it('drops local ambush requests that finish loading after a gateway transfer', async () => {
  const storyEngine = new StoryEngine();
  storyEngine.index = {} as NonNullable<StoryEngine['index']>;
  let map = '1100';
  const scenario = new ScenarioVM();
  vi.spyOn(storyEngine, 'getStoryGraph').mockImplementation(async () => {
    map = '2200';
    return {id:'ambush',headless:true,nodes:{a:{t:'fight'}}} as unknown as MasterStoryGraph;
  });
  const execute = vi.spyOn(storyEngine,'executeHeadlessGraph');
  const scheduler = createStoryScheduler({
    storyEngine,scenario,worldMapUI:{isOpen:false,isRegionOpen:false,close:vi.fn()},
    mapIdNow:()=> map, blocked:()=>false, startScene:vi.fn(),
    buildStoryEvalContext:()=>({day:1,scenario} as ReturnType<Parameters<typeof createStoryScheduler>[0]['buildStoryEvalContext']>),
    buildHeadlessStoryCallbacks:()=>({} as ReturnType<Parameters<typeof createStoryScheduler>[0]['buildHeadlessStoryCallbacks']>),
  });
  await scheduler.runHeadlessGraphsForCandidates(['ambush']);
  expect(execute).not.toHaveBeenCalled();
});

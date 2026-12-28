import { expect, it, vi } from 'vitest';
import { StoryEngine, type MasterStoryGraph } from '../src/story/storyEngine';
import { createStoryScheduler } from '../src/story/storyScheduler';
import { ScenarioVM } from '../src/story/scenarioVM';

it('keeps manual pins across saves without limiting active goals', () => {
  const engine = new StoryEngine();
  const goals = ['a','b','c','d'].map(storyId => ({storyId,title:storyId,hint:'',groupName:''}));
  engine.toggleGoal('d',goals);
  expect(engine.pinnedGoals(goals)).toEqual(goals.slice(0,3));
  engine.toggleGoal('a',goals);
  engine.toggleGoal('d',goals);
  const loaded = new StoryEngine();
  loaded.importSnapshot(engine.exportSnapshot());
  expect(loaded.pinnedGoals(goals)).toEqual(goals.slice(1));
  loaded.automaticGoals();
  expect(loaded.pinnedGoals(goals)).toEqual(goals.slice(0,3));
});

it('debounces region encounters by step and game day, including after reload', async () => {
  const storyEngine = new StoryEngine();
  const scenario = new ScenarioVM();
  const graph = {id:'bandits',maps:['1000'],nodes:{a:{t:'fight'}}} as unknown as MasterStoryGraph;
  let day = 1, initialNodeId = 'a';
  const pending = vi.spyOn(storyEngine,'getPendingMapStories').mockImplementation(async () => [{graph,initialNodeId}]);
  const startScene = vi.fn();
  const scheduler = createStoryScheduler({
    storyEngine,scenario,worldMapUI:{isOpen:true,isRegionOpen:true,close:vi.fn()},
    mapIdNow:()=> '1100', blocked:()=>false, startScene,
    buildStoryEvalContext:()=>({day,currentWorldMapId:'1000',scenario} as ReturnType<Parameters<typeof createStoryScheduler>[0]['buildStoryEvalContext']>),
    buildHeadlessStoryCallbacks:()=>{throw new Error('unexpected headless execution');}
  });
  const check = () => scheduler.checkAndTriggerMapStories({trigger:'worldmap'});
  await Promise.all([check(),check()]);
  expect(pending.mock.calls[0][0]).toBe('1000');
  storyEngine.importSnapshot(storyEngine.exportSnapshot());
  await check();
  expect(startScene).toHaveBeenCalledTimes(1);
  initialNodeId = 'b';
  await check();
  expect(startScene).toHaveBeenCalledTimes(2);
  day++;
  await check();
  expect(startScene).toHaveBeenCalledTimes(3);
});

it('does not chain unrelated stories at a region exit', async () => {
  const storyEngine = new StoryEngine();
  const scenario = new ScenarioVM();
  const graph = {id:'bandits',maps:['1000'],nodes:{a:{t:'fight'}}} as unknown as MasterStoryGraph;
  const day = 1, initialNodeId = 'a';
  const pending = vi.spyOn(storyEngine,'getPendingMapStories').mockImplementation(async () => [{graph,initialNodeId}]);
  const startScene = vi.fn();
  const scheduler = createStoryScheduler({
    storyEngine,scenario,worldMapUI:{isOpen:true,isRegionOpen:true,close:vi.fn()},
    mapIdNow:()=> '1100', blocked:()=>false, startScene,
    buildStoryEvalContext:()=>({day,currentWorldMapId:'1000',scenario} as ReturnType<Parameters<typeof createStoryScheduler>[0]['buildStoryEvalContext']>),
    buildHeadlessStoryCallbacks:()=>{throw new Error('unexpected headless execution');}
  });
  const check = () => scheduler.checkAndTriggerMapStories({trigger:'worldmap'});

  pending.mockResolvedValue([
    {graph:{...graph,id:'local',maps:[]}, initialNodeId},
    {graph, initialNodeId},
    {graph:{...graph,id:'other'},initialNodeId},
  ]);
  await check();
  expect(startScene.mock.calls[0][0].id).toBe('bandits');
  await scheduler.checkAndTriggerMapStories({trigger:'court_followup'});
  storyEngine.importSnapshot(storyEngine.exportSnapshot());
  await check();
  expect(startScene).toHaveBeenCalledTimes(1);
});

it('keeps background waits out of the tracker and preserves accepted progress', () => {
  const engine = new StoryEngine();
  const graph = {id:'wait',maps:[],title:'Wait',headless:true} as unknown as MasterStoryGraph;
  engine.markStarted(graph,1);
  engine.suspendStory('wait',['n1']);
  expect(engine.isTrackedStory('wait')).toBe(false);
  engine.markStarted({...graph,headless:false},1);
  engine.importSnapshot(engine.exportSnapshot());
  expect(engine.isTrackedStory('wait')).toBe(true);
  engine.markCompleted('wait');
  expect(engine.isTrackedStory('wait')).toBe(false);
});

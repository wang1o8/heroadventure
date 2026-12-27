import { it, expect } from 'vitest';
import { dailyEncounters } from '../src/core/dailyEncounters';
import { migrateSaveSlot } from '../src/core/saveDB';
import { ScenarioVM } from '../src/story/scenarioVM';
import { StoryEngine } from '../src/story/storyEngine';
import { evaluateCondition } from '../src/story/stateMachineEvaluator';
import { KungfuSkillAdapter as skills, setCombatCatalogsData } from '../src/combat/combatCatalogAdapter';
import { readFileSync } from 'node:fs';

const state = { day: 3, defeated: ['wolf'], subdued: ['guard'], cooldown: 4 };
it('keeps both encounter lists and cooldown on same-day reload', () => {
  const slot = migrateSaveSlot(JSON.parse(JSON.stringify({ encounters: state })));
  expect(dailyEncounters(3, slot.encounters)).toEqual(state);
});
it('clears stale encounters on rollover or legacy slot change', () => {
  expect(dailyEncounters(4, state)).toEqual(dailyEncounters(4));
  expect(dailyEncounters(3, migrateSaveSlot({}).encounters).subdued).toEqual([]);
});
it('restores a timer and its branch without inheriting a different slot', () => {
  const vm = new ScenarioVM();
  vm.registerTimer('A','expired',1,1,3,2);
  vm.setSuspendedNodes('A',['wait']);
  const snap = JSON.parse(JSON.stringify(vm.serialize()));
  vm.registerTimer('B','wrong',1,1,3,2);
  vm.hydrate(snap);
  expect(vm.getAllSuspendedNodes()).toEqual({A:['wait']});
  expect(vm.checkExpiredTimers(4,1)).toHaveLength(0);
  expect(vm.checkExpiredTimers(4,2).map(t=>t.storyId)).toEqual(['A']);
  expect(vm.checkExpiredTimers(4,3)).toHaveLength(0);
});
it('restores story encounter locks per slot', () => {
  const e = new StoryEngine();
  e.encounterDays.set('A:n1',3);
  const snap = JSON.parse(JSON.stringify(e.exportSnapshot()));
  e.encounterDays.set('B:n1',3);
  e.importSnapshot(snap);
  expect([...e.encounterDays]).toEqual([['A:n1',3]]);
});
it('rejects unknown positive and negative conditions', () => {
  for(const neg of [0,1]) expect(evaluateCondition({c:'UnknownCondition',neg} as any, {} as any)).toBe(false);
});
it('suspends a long branch without marking it completed', async () => {
  const e = new StoryEngine(), scenario = new ScenarioVM();
  const nodes = Object.fromEntries(Array.from({length:130},(_,i)=>['n'+i,{t:'pass',nx:i===129?null:'n'+(i+1)}]));
  const graph = {id:'long',maps:[],req:[],forbid:[],start:'n0',nodes,headless:true,title:'long'} as any;
  const run = ()=>e.executeHeadlessGraph(graph,{scenario,day:1,flags:new Set()} as any,{} as any);
  await run();
  expect(e.completedStories.has('long')).toBe(false);
  expect(e.getSuspendedNodeIds('long',scenario)).toContain('n128');
  await run();
  expect(e.completedStories.has('long')).toBe(true);
});
it('keeps each catalog external skill identical in the first and second positions', () => {
  const catalog = JSON.parse(readFileSync('public/data/kungfu_full.json','utf8'));
  setCombatCatalogsData({kungfu:catalog});
  const external = catalog.filter((k:any)=>k.category!=='internal');
  expect(external.length).toBeGreaterThan(0);
  for(const k of external){
    const other = external.find((v:any)=>v.id!==k.id);
    const expected = skills.convertKungfuToSkill(k,1);
    for(const ids of [[k.id,other.id],[other.id,k.id]]){
      const result = skills.buildSkillsForLoadout(ids);
      expect(result.find(s=>s.id===k.id)).toEqual(expected);
      expect(result.some(s=>s.type==='attack' && !s.cooldown && !s.mpCost)).toBe(true);
    }
  }
});

it('does not replay an earlier node while a suspended branch is still locked', async () => {
  const e = new StoryEngine(), scenario = new ScenarioVM();
  const graph = {id:'gate', maps:[],req:[],forbid:[],title:'gate',start:'first',
    nodes:{first:{t:'pass'}, wait:{t:'pass',conds:[{c:'GameDayPassCondition',num:5}]}}} as any;
  e.suspendStory('gate',['wait'],scenario);
  const run = (day:number)=>e.executeHeadlessGraph(graph,{scenario,day,flags:new Set()} as any,{} as any);
  expect(await run(2)).toBe(false);
  expect(e.getSuspendedNodeIds('gate',scenario)).toEqual(['wait']);
  expect(await run(5)).toBe(true);
  expect(e.completedStories.has('gate')).toBe(true);
});

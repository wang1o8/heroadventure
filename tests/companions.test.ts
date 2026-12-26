import fs from 'node:fs';
import { afterEach, it, expect, vi } from 'vitest';
import { StoryEngine } from '../src/story/storyEngine';
import { ScenarioVM } from '../src/story/scenarioVM';
import { HeroProfileSystem } from '../src/core/heroAttributes';
import { UIBonds, BondType } from '../src/systems/bondSystem';
import { companionActions } from '../src/story/companionActions';
import { evaluateConditions, executeActionNode } from '../src/story/stateMachineEvaluator';
import { selectNextFromTargets } from '../src/react/StoryEventModal';

afterEach(() => vi.unstubAllGlobals());

async function fixture() {
  vi.stubGlobal('fetch', async (url:string) => ({
    ok:true, json:async () => JSON.parse(fs.readFileSync('public/'+url,'utf8')),
  }));
  const engine = new StoryEngine();
  await engine.init();
  const scenario = new ScenarioVM();
  const heroProfile = new HeroProfileSystem();
  const uiBonds = new UIBonds();
  const callbacks = companionActions({
    scenario, heroProfile, uiBonds, day:()=>2, mapId:()=> '5016',
    notifyReact:vi.fn(), syncResidents:vi.fn(), showToast:vi.fn(),
    findNpcByUid: uid => ({id:String(uid), name:'Đồng đội'}),
    findPet: uid => ({id:'pet_'+uid, name:'Khiếu Nguyệt'}),
  });
  const ctx = {scenario, flags:scenario.flags, completedStories:engine.completedStories,
    partyUids:new Set<number>(), deadNpcUids:new Set<number>(), getNpcRelation:()=>80};
  return {engine,callbacks,ctx,heroProfile,uiBonds};
}

it('distinguishes first contact from an explicit invitation and supports inviting again', async () => {
  const {engine,ctx,callbacks,heroProfile} = await fixture();
  const talk = {...ctx, talkingNpcUid:10001, getNpcMet:()=>false};
  const entries = await engine.getPendingNpcStories(10001,talk);
  expect(entries.some(e=>e.graph.id==='R10001-0')).toBe(true);
  expect(entries.some(e=>e.graph.id==='R10001-3')).toBe(false);
  expect(engine.isGraphConditionMet((await engine.getStoryGraph('R10001-0'))!,{...talk,getNpcMet:()=>true})).toBe(false);
  const invite = (await engine.invitationFor(10001,ctx))!;
  const g = invite.graph;
  expect(g.id).toBe('R10001-3');
  const route = (id:string) => selectNextFromTargets(g.nodes[id].nexts!,g,ctx).nextId;
  expect(route('n3')).toBe('n4');
  ctx.flags.add('UnlockInviting-10001');
  expect(route('n3')).toBe('n8');
  expect(route('n14')).toBe('n16');
  executeActionNode(g.nodes.n21,g.id,g.title,ctx,callbacks);
  expect(heroProfile.partyIds.has('10001')).toBe(true);
  callbacks.onParty(10001,false);
  ctx.flags.delete('UnlockInviting-10001');
  expect(route('n3')).toBe('n8');
  engine.suspendStory(g.id,['n25'],ctx.scenario);
  expect((await engine.invitationFor(10001,ctx))?.initialNodeId).toBe('n25');
  for (let i=1;i<=5;i++) ctx.partyUids.add(i);
  expect(route('n14')).toBe('n18');
  executeActionNode(g.nodes.n21,g.id,g.title,ctx,callbacks);
  expect(heroProfile.partyIds.size).toBe(0);
});

it('checks the shrine, companion, and actual marriage independently of favor',async()=>{
  const {engine,ctx,callbacks,uiBonds} = await fixture();
  const g = (await engine.getStoryGraph('R10005-9'))!;
  const visit = {...ctx,currentMapId:'5016',spouseUids:new Set<number>()};
  ctx.completedStories.add('M5016-1');
  expect(engine.isGraphConditionMet(g,visit)).toBe(false);
  ctx.partyUids.add(10005);
  expect(engine.isGraphConditionMet(g,visit)).toBe(true);
  const arc = (await engine.getStoryGraph('R10005-10'))!;
  expect(arc.nodes.n21.join).toBe(false);
  for(let i=0;i<2;i++) executeActionNode(arc.nodes.n32,arc.id,arc.title,ctx,callbacks);
  expect(uiBonds.getBondsByType(BondType.Marriage)).toHaveLength(1);
  visit.spouseUids.add(10005);
  expect(engine.isGraphConditionMet(g,visit)).toBe(false);
});

it('waits for sight or proximity and only adopts the wolf on a taming result', async()=>{
  const {engine,ctx,heroProfile,callbacks} = await fixture();
  const g = (await engine.getStoryGraph('A15001-1'))!;
  const visit = {...ctx,currentMapId:'1500',heroPos:{a:0,b:0},mapNpcUids:new Set([15001]),
    npcLocations:new Map([[15001,{mapId:'1500',a:15,b:15}]]),sightNpcUids:new Set<number>(),ownedPetUids:new Set<number>()};
  expect(engine.isGraphConditionMet(g,visit)).toBe(false);
  visit.sightNpcUids.add(15001);
  expect(engine.isGraphConditionMet(g,visit)).toBe(true);
  expect(heroProfile.ownedPets.size).toBe(0);
  for(const id of ['n11','n18']) executeActionNode(g.nodes[id],g.id,g.title,visit,callbacks);
  expect([...heroProfile.ownedPets]).toEqual(['pet_15001']);
  visit.ownedPetUids.add(15001);
  expect(engine.isGraphConditionMet(g,visit)).toBe(false);
  expect(evaluateConditions([{c:'PetStateCondition',npcId:15001}],visit)).toBe(true);
});

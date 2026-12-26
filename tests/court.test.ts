import { afterEach, it, expect, vi } from 'vitest';
import fs from 'node:fs';
import { StoryEngine } from '../src/story/storyEngine';
import { formatChoiceFallback } from '../src/react/StoryEventModal';

afterEach(() => vi.unstubAllGlobals());
async function initCourt() {
  vi.stubGlobal('fetch', async (url: string) => ({
    ok: true, json: async () => JSON.parse(fs.readFileSync('public/' + url, 'utf8')),
  }));
  const engine = new StoryEngine();
  await engine.init();
  return engine;
}

it.each([['main_court',159,1627],['regions_cities',420,3551],['sects_factions',331,2643],['partners_pets',462,4167],['side_dynamic',239,1335],['dlc_routes',294,3218]] as const)('loads %s scenes, titles and choices', async (category,total,count) => {
  const engine = await initCourt();
  const ids = engine.getChaptersByCategory(category).flatMap(ch => ch.stories);
  expect(new Set(ids).size).toBe(total);
  const scenes = new Set<string>();
  const errors: string[] = [];
  const bank: { group: string }[] = JSON.parse(fs.readFileSync('public/data/systems/riddles.json','utf8'));
  for (const id of ids) {
    const graph = await engine.getStoryGraph(id);
    if (!graph || !graph.nodes[graph.start] || graph.title === id || engine.getStoryTitle(id) === id) {
      errors.push(id);
      continue;
    }
    for (const [key,n] of Object.entries(graph.nodes)) {
      for (const target of [n.nx, ...(n.nexts ?? []), ...(n.ch ?? []).map(c => c.to)]) {
        if (target && !graph.nodes[target]) errors.push(id + '/' + key);
      }
      if (n.t === 'riddles' && category !== 'main_court') {
        if (bank.filter(q => q.group === n.group).length < (n.count ?? 1)) errors.push(id + '/' + key);
        for (const target of [n.win,n.lose,...(n.winNexts ?? []),...(n.loseNexts ?? [])]) {
          if (!target || !graph.nodes[target]) errors.push(id + '/riddle/' + key);
        }
      }
      for (const choice of n.ch ?? []) {
        if (!choice.l || /^(Role\d|option\d)/i.test(formatChoiceFallback(choice.l,'Vô Danh'))) errors.push(id + '/' + key);
      }
      if (n.t !== 'scen' || !n.k || scenes.has(n.k)) continue;
      scenes.add(n.k);
      const scene = await engine.getScenario(n.k);
      if (!scene?.s.length || scene.s.some(x => x.t === 'talk' && (!x.m || /^Role\d/i.test(x.m)))) errors.push(n.k);
    }
  }
  expect(errors).toEqual([]);
  expect(scenes.size).toBe(count);
}, 30000);

it('separates the Lâm An defenders and requires the attack and the fate of the prince', async () => {
  const engine = await initCourt();
  const flags = new Set(['Yến Quân Công Đánh Lâm An Thành']);
  const ctx = { flags, currentMapId: '20397', completedStories: engine.completedStories, deadNpcUids: new Set<number>() };
  const routes = await Promise.all(['Role5-15-2', 'Role5-15-3'].map(id => engine.getStoryGraph(id)));
  const eligible = () => routes.map(g => engine.isGraphConditionMet(g!, ctx));
  expect(eligible()).toEqual([false,false]);
  ctx.deadNpcUids.add(10072);
  flags.add('Xúc Phát Lâm An Đánh Bách Họ');
  expect(eligible()).toEqual([false,true]);
  flags.delete('Xúc Phát Lâm An Đánh Bách Họ');
  flags.add('Xúc Phát Lâm An Đánh quần Hiệp');
  expect(eligible()).toEqual([true,false]);
  flags.delete('Yến Quân Công Đánh Lâm An Thành');
  expect(eligible()).toEqual([false,false]);
});

it('accepts either Ye army map only with membership and the correct rank', async () => {
  const engine = await initCourt();
  const graph = (await engine.getStoryGraph('Role3-7-1'))!;
  const flags = new Set(['Bị Phong Du kích tướng quân']);
  const ctx = {flags, completedStories: engine.completedStories, joinedFaction:'Diệp Gia Quân', currentMapId:'2080'};
  expect(engine.isGraphConditionMet(graph,ctx)).toBe(true);
  ctx.currentMapId='2081';
  expect(engine.isGraphConditionMet(graph,ctx)).toBe(true);
  ctx.currentMapId='1100';
  expect(engine.isGraphConditionMet(graph,ctx)).toBe(false);
  ctx.currentMapId='2081';
  flags.clear();
  expect(engine.isGraphConditionMet(graph,ctx)).toBe(false);
});

it('keeps the rescue order mandatory both in the city and on the regional map',async () => {
  const engine = await initCourt();
  const graph = (await engine.getStoryGraph('Role2-31-1'))!;
  const flags = new Set<string>();
  const ctx = {flags,completedStories:engine.completedStories,currentMapId:'20100',onWorldMap:false,currentWorldMapId:'1001'};
  expect(engine.isGraphConditionMet(graph,ctx)).toBe(false);
  flags.add('Tiến về Cứu viện Sở Tương Thành');
  expect(engine.isGraphConditionMet(graph,ctx)).toBe(true);
  ctx.currentMapId='1100';
  expect(engine.isGraphConditionMet(graph,ctx)).toBe(false);
  ctx.onWorldMap=true;
  expect(engine.isGraphConditionMet(graph,ctx)).toBe(true);
});

it('waits for the rescued character, and rejects the wrong NPC or a captive',async () => {
  const engine = await initCourt();
  const graph = (await engine.getStoryGraph('Role1-3'))!;
  const flags = new Set(['Role1-1_save_yanzi']);
  engine.suspendStory(graph.id,['n21','n4']);
  const ctx = {flags,completedStories:engine.completedStories,talkingNpcUid:10084};
  expect(engine.resolveResumableNodeId(graph,ctx)).toBeNull();
  ctx.talkingNpcUid=10092;
  expect(engine.resolveResumableNodeId(graph,ctx)).toBe('n4');
  flags.add('Role1-1_kidnap_yanzi');
  expect(engine.resolveResumableNodeId(graph,ctx)).toBeNull();
});

import { ScenarioVM } from '../src/story/scenarioVM';
import { evaluateConditions, executeActionNode } from '../src/story/stateMachineEvaluator';

it('keeps forest exploration and the visitor deadline across midnight and reload', async () => {
  const engine = await initCourt();
  const forest = (await engine.getStoryGraph('Role1-1'))!;
  const vm = new ScenarioVM();
  const ctx = { flags: vm.flags, scenario: vm, currentMapId: '5006', day: 1, quarter: 94,
    completedStories: engine.completedStories, deadNpcUids: new Set<number>() };
  engine.beginForestWait(ctx);
  engine.suspendStory(forest.id, forest.nodes.explore.nexts!, vm);
  const loaded = new ScenarioVM();
  loaded.hydrate(vm.serialize());
  Object.assign(ctx, { day: 2, quarter: 2, scenario: loaded, flags: loaded.flags });
  engine.beginForestWait(ctx);
  const resumed = await initCourt();
  const graph = (await resumed.getStoryGraph(forest.id))!;
  expect(resumed.resolveResumableNodeId(graph,ctx)).toBeNull();
  expect(await resumed.getPendingMapStories('5006',ctx)).toEqual([]);
  for (const uid of [10084,10092]) {
    const entries = await resumed.getPendingNpcStories(uid,{...ctx,talkingNpcUid: uid});
    expect(entries.some(e => e.graph.id === forest.id)).toBe(true);
  }
  ctx.quarter++;
  expect(resumed.resolveResumableNodeId(graph,ctx)).toBe('n31');
  expect(resumed.resolveResumableNodeId(graph,{...ctx,currentMapId:'1301'})).toBeNull();
});

it('allows tying, releasing and changing sides without a rescue flag', async () => {
  const engine = await initCourt();
  const g = (await engine.getStoryGraph('Role1-1'))!;
  const flags = new Set<string>();
  const ctx = {flags, completedStories: engine.completedStories};
  const run = (id:string) => executeActionNode(g.nodes[id],g.id,g.title,ctx,{
    onBuffChange: (b,add,_,uid) => {
      const tag = 'buff_' + uid + '_' + b;
      if (add) flags.add(tag); else flags.delete(tag);
    },
  });
  const release = g.nodes.n9.ch!.find(c=>c.to==='release10084')!;
  expect(evaluateConditions(release.conds,ctx)).toBe(false);
  run('n49');
  expect(evaluateConditions(release.conds,ctx)).toBe(true);
  expect(run(release.to!).nextNodeId).toBe('n6');
  run('n97');
  expect([...flags]).toEqual(['buff_10092_35']);
});

it('conceals numeric outcomes and keeps time costs', () => {
  expect(formatChoiceFallback('Giúp họ (Thiện cảm +15)','A')).toBe('Giúp họ');
  expect(formatChoiceFallback('Bỏ đi -5','A')).toBe('Bỏ đi');
  expect(formatChoiceFallback('Đợi (1 Khắc)','A')).toBe('Đợi (1 Khắc)');
});

it('keeps unbound sparring copies out of automatic triggers', async () => {
  const engine = await initCourt();
  for (const code of [1010,2010,2040,2070,2140]) {
    const old = (await engine.getStoryGraph('Test-'+code))!;
    expect(engine.isGraphConditionMet(old,new Set<string>())).toBe(false);
    const g = (await engine.getStoryGraph(old.id+'_new'))!;
    const faction = g.openConds!.find(c=>c.c==='HaveFactionCondition')!.faction!;
    const ctx = {flags:new Set<string>(), completedStories:engine.completedStories,
      joinedFaction:faction, talkingNpcUid:g.npcs[0],stamina:9};
    expect(engine.isGraphConditionMet(g,ctx)).toBe(true);
    expect(engine.isGraphConditionMet(g,{...ctx,joinedFaction:null})).toBe(false);
    expect(engine.isGraphConditionMet(g,{...ctx,talkingNpcUid:0})).toBe(false);
    const available = () => g.nodes[g.start].ch!.filter(c=>evaluateConditions(c.conds,ctx));
    expect(available()).toHaveLength(1);
    ctx.stamina = 10;
    expect(available()).toHaveLength(code === 2010 ? 6 : 5);
    if (code === 2010) expect(available().some(c => c.l.startsWith('Một thành'))).toBe(true);
  }
});

it('requires the invitation and the correct sect entrance', async () => {
  const engine = await initCourt();
  const g = (await engine.getStoryGraph('School-2040-A'))!;
  const flags = new Set<string>();
  const ctx = {flags, completedStories:engine.completedStories,currentMapId:'2041'};
  expect(engine.isGraphConditionMet(g,ctx)).toBe(false);
  flags.add('Gia nhập Thần Bộ Môn');
  expect(engine.isGraphConditionMet(g,ctx)).toBe(true);
  expect(engine.isGraphConditionMet(g,{...ctx,currentMapId:'2140'})).toBe(false);
});

it('resolves eliminated sects by name and only runs the branch once', async () => {
  const engine = await initCourt();
  const g = (await engine.getStoryGraph('Exit_sect'))!;
  const ctx = {flags:new Set<string>(),completedStories:engine.completedStories,
    eliminatedFactions:new Set(['Thần Bộ Môn']),joinedFaction:'Thần Bộ Môn'};
  expect(evaluateConditions(g.nodes.n5.conds,ctx)).toBe(true);
  expect(evaluateConditions(g.nodes.n3.conds,ctx)).toBe(false);
  ctx.flags.add('Exit_sect_Thần Bộ Môn');
  expect(evaluateConditions(g.nodes.n5.conds,ctx)).toBe(false);
  const leave = vi.fn();
  const action = Object.values(g.nodes).find(n => n.t === 'faction' && !n.faction)!;
  executeActionNode(action,g.id,g.title,ctx,{onFactionChange:leave});
  expect(leave).toHaveBeenCalledWith('Thần Bộ Môn',1,0,false);
});

it('charges the listed sparring cost once and respects negative sect reputation', async () => {
  const engine = await initCourt();
  const g = (await engine.getStoryGraph('Test-2040_new'))!;
  const ctx = { flags:new Set<string>(), completedStories:engine.completedStories,
    getFactionFame: (id: string) => id === 'Thần Bộ Môn' ? -30 : 0 };
  const cost = Object.values(g.nodes).find(n=>n.t==='team_prop' && n.k==='stamina')!;
  let stamina = 10;
  const apply = (_key:string,delta:number) => { stamina += delta; };
  executeActionNode(cost,g.id,g.title,ctx,{onTeamProp:apply,onProp:apply});
  expect(stamina).toBe(0);
  expect(evaluateConditions([{c:'FactionFameCondition',faction:'Thần Bộ Môn',val:0}],ctx)).toBe(false);
});

import { NpcCalendar } from '../src/world/npcCalendar';

it('restores NPC silver and items from a save without duplicating the base inventory', () => {
  const vm = new ScenarioVM();
  const calendar = new NpcCalendar(JSON.parse(fs.readFileSync('public/data/npc_calendar.json','utf8')),[]);
  calendar.storyValues = vm.tagNums;
  const uid = calendar.characters.find(n => n.uid)!.uid!;
  vm.setTagNum('npc:'+uid+':silver',0);
  vm.setTagNum('npc:'+uid+':item:13044',2);
  const snapshot = vm.serialize();
  vm.hydrate(snapshot);
  for (let i=0;i<2;i++) {
    const npc = calendar.getNpcProfile(uid)!;
    expect(npc.silver).toBe(0);
    expect(npc.npcInventory.filter(e=>e.itemId==='13044').map(e=>e.qty)).toEqual([2]);
  }
  vm.setTagNum('npc:'+uid+':item:13044',0);
  expect(calendar.getNpcProfile(uid)!.npcInventory.some(e=>e.itemId==='13044')).toBe(false);
});

it('opens the festival only on days 5–7 of month 5 with the correct speaker', async () => {
  const engine = await initCourt();
  const graph = (await engine.getStoryGraph('Day-11'))!;
  const eligible = (day: number, talkingNpcUid = 20025) => engine.isGraphConditionMet(graph, {
    flags: new Set<string>(), day, talkingNpcUid, completedStories: engine.completedStories,
  });
  expect([124,125,126,127,128].map(day => eligible(day))).toEqual([false,true,true,true,false]);
  expect(eligible(125, 20026)).toBe(false);
});

it('requires the correct treasure map and dig site together', async () => {
  const engine = await initCourt();
  const graph = (await engine.getStoryGraph('Pick-1'))!;
  const eligible = (item: string, a: number, currentMapId = '1500') => engine.isGraphConditionMet(graph, {
    flags: new Set<string>(), currentMapId, heroPos: { a, b: 33 },
    getItemCount: id => Number(id === item), completedStories: engine.completedStories,
  });
  expect(eligible('17601', 18)).toBe(true);
  expect(eligible('17602', 18)).toBe(false);
  expect(eligible('17601', 10)).toBe(false);
  expect(eligible('17601', 18, '5006')).toBe(false);
});

it('checks every DLC gate and the voyage prerequisite for Penglai', async () => {
  const engine = await initCourt();
  for (const chapter of engine.getChaptersByCategory('dlc_routes')) {
    const mask = 1 << Number(chapter.title.split(' ')[1]);
    for (const id of chapter.stories) {
      const graph = (await engine.getStoryGraph(id))!;
      expect(graph.openConds?.some(c => c.c === 'HaveDlcCondition' && c.dlc === mask && !c.neg), id).toBe(true);
    }
  }
  const graph = (await engine.getStoryGraph('PLD-1'))!;
  const eligible = (enabled: boolean, currentWorldMapId = '1003') => engine.isGraphConditionMet(graph, {
    flags: new Set<string>(), onWorldMap: true, currentWorldMapId,
    completedStories: engine.completedStories, isDlcMaskEnabled: mask => enabled && mask === 16,
  });
  expect(eligible(true)).toBe(false);
  engine.completedStories.add('M5012-1');
  expect(eligible(false)).toBe(false);
  expect(eligible(true, '1000')).toBe(false);
  expect(eligible(true)).toBe(true);
});

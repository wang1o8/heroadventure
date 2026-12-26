import { afterEach, expect, it, vi } from 'vitest';
import fs from 'node:fs';
import { StoryEngine } from '../src/story/storyEngine';
import { evaluateConditions } from '../src/story/stateMachineEvaluator';
import { resolveScenNextNode } from '../src/react/StoryEventModal';

afterEach(() => vi.unstubAllGlobals());

async function load() {
  vi.stubGlobal('fetch', async (url: string) => ({
    ok: true, json: async () => JSON.parse(fs.readFileSync('public/' + url, 'utf8')),
  }));
  const engine = new StoryEngine();
  await engine.init();
  return engine;
}

it.each([['luo', 'n9', 'n14', 'n28'], ['yanzi', 'approachHua', 'n28', 'n14']])(
  'routes the %s rescue through the correct temple entry and waits for the world map',
  async (side, target, other, expected) => {
    const engine = await load();
    const ctx = { flags: new Set<string>(), currentMapId: '5006', currentWorldMapId: '1000',
      completedStories: engine.completedStories, onWorldMap: false };
    const forest = (await engine.getStoryGraph('Role1-1'))!;
    const option = forest.nodes.n6.ch!.find(c => c.to === target)!;
    expect(evaluateConditions(option.conds, ctx)).toBe(true);
    expect(forest.nodes[target].ch!.some(c => c.l.startsWith('Dìu'))).toBe(true);
    for (const c of forest.nodes.n6.ch!) expect(forest.nodes[c.to!]).toBeDefined();
    const temple = (await engine.getStoryGraph('Role1-2'))!;
    const night = (await engine.getStoryGraph('Role1-3'))!;
    const quest = (await engine.getStoryGraph('Role1-4'))!;
    ctx.currentMapId = '1301';
    ctx.flags.add('Role1-1_save_' + side);
    ctx.flags.add('Role1-1_temple_heal');
    expect(engine.isGraphConditionMet(temple, ctx)).toBe(false);
    engine.markCompleted('Role1-1');
    expect(engine.isGraphConditionMet(temple, ctx)).toBe(true);
    expect(engine.resolveStoryEntryNodeId(temple, ctx)).toBe(expected);
    expect(evaluateConditions(temple.nodes[other].conds, ctx)).toBe(false);
    expect(engine.isGraphConditionMet(night, ctx)).toBe(false);
    engine.markCompleted('Role1-2');
    expect(engine.isGraphConditionMet(night, ctx)).toBe(true);
    expect(engine.isGraphConditionMet(quest, ctx)).toBe(false);
    engine.markCompleted('Role1-3');
    expect(engine.isGraphConditionMet(quest, ctx)).toBe(false);
    ctx.onWorldMap = true;
    expect(engine.isGraphConditionMet(quest, ctx)).toBe(true);
  });

it('does not follow a cached first edge when its condition fails', async () => {
  const engine = await load();
  const forest = (await engine.getStoryGraph('Role1-1'))!;
  const ctx = { flags: new Set<string>(), completedStories: engine.completedStories };
  expect(resolveScenNextNode({ t: 'scen', nx: 'n55', nexts: ['n55', 'n57', 'n60'] }, ctx, forest)).toBe('n60');
});

it('keeps the timed night continuation out of unrelated NPC conversations', async () => {
  const engine = await load();
  const ctx = { flags: new Set(['Role1-1_save_luo']), currentMapId: '1301',
    completedStories: engine.completedStories, talkingNpcUid: 20013 };
  engine.suspendStory('Role1-3', ['n13']);
  expect((await engine.getPendingNpcStories(20013, ctx)).some(e => e.graph.id === 'Role1-3')).toBe(false);
  expect((await engine.getPendingMapStories('1301', ctx)).find(e => e.graph.id === 'Role1-3')?.initialNodeId).toBe('n13');
  engine.suspendStory('Role1-3', ['n4', 'n21']);
  ctx.talkingNpcUid = 10084;
  expect((await engine.getPendingNpcStories(10084, ctx)).find(e => e.graph.id === 'Role1-3')?.initialNodeId).toBe('n21');
});

it('plays the duel and requests for help before committing to either rescue', async () => {
  const engine = await load();
  const graph = (await engine.getStoryGraph('Role1-1'))!;
  const keys = [];
  let id = graph.start;
  for (let i = 0; i < 20 && id !== 'chooseSide'; i++) {
    const node = graph.nodes[id];
    if (node.k) keys.push(node.k);
    id = node.nx!;
  }
  expect(id).toBe('chooseSide');
  expect(keys).toEqual(['Role1-1_1', 'Role1-1_2']);
  const duel = (await engine.getScenario(keys[0]))!.s;
  for (const uid of [10084, 10092]) {
    expect(duel.some(x => x.t === 'anim' && x.uid === uid && x.a === (uid === 10084 ? 'Special1' : 'Attack1'))).toBe(true);
  }
  expect((await engine.getScenario(keys[1]))!.s.some(x => x.t === 'talk' && x.m?.includes('giúp ai'))).toBe(true);
  const choices = graph.nodes[id].ch!;
  expect(choices.slice(0,2).map(c => graph.nodes[graph.nodes[c.to!].nx!].tag))
    .toEqual(['Role1-1_save_luo','Role1-1_save_yanzi']);
  expect(choices[2].to).toBe('leaveForest');
});

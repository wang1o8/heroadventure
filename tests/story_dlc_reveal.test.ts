import { expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { ScenarioVM } from '../src/story/scenarioVM';
import { evaluateConditions } from '../src/story/stateMachineEvaluator';

it('Fame-35 identity reveal satisfies M5012-1 stranger check without bypassing DLC4', () => {
  const dialogs = JSON.parse(readFileSync('public/data/story/dialogs/b06.json', 'utf8'));
  const graphs = JSON.parse(readFileSync('public/data/story/graphs/g03.json', 'utf8'));
  const cue = dialogs['Fame-35_56'].s.find((step: { t: string }) => step.t === 'revert_name');
  const gates = graphs['M5012-1'].openConds.filter((c: { c: string }) =>
    ['StangerNameCondition', 'HaveDlcCondition'].includes(c.c));
  const scenario = new ScenarioVM();
  const ctx = { flags: scenario.flags, completedStories: new Set<string>(), isDlcMaskEnabled: (mask: number) => mask === 16 };
  expect(scenario.recordNameReveal(cue.uid, 1)).toBe(false);
  expect(evaluateConditions(gates, ctx)).toBe(false);
  expect(scenario.recordNameReveal(cue.uid, cue.m)).toBe(true);
  expect(scenario.serialize().flags).toContain('met_10140');
  expect(evaluateConditions(gates, ctx)).toBe(true);
  expect(evaluateConditions(gates, { ...ctx, isDlcMaskEnabled: () => false })).toBe(false);
});

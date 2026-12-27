import { expect, it } from 'vitest';
import { ScenarioVM } from '../src/story/scenarioVM';

it('preserves timers without a branch across midnight and reload', () => {
  const vm = new ScenarioVM();
  vm.registerTimer('expiry', '', 4, 0, 1, 94);
  const resumed = new ScenarioVM();
  resumed.hydrate(vm.serialize());
  expect(resumed.checkExpiredTimers(2, 1)).toHaveLength(0);
  expect(resumed.checkExpiredTimers(2, 2)).toMatchObject([{storyId: 'expiry'}]);
  expect(resumed.checkExpiredTimers(2, 3)).toHaveLength(0);
});

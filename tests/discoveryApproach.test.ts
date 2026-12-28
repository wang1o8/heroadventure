import { expect, it } from 'vitest';
import { WorldDiscovery } from '../src/core/worldDiscovery';

it('does not expose the region from the village intro or a hub visit', () => {
  const d = new WorldDiscovery();
  d.recordVisit('1100','1000');
  d.syncWithStory(new Set(['visited_1100','M1100-1','Main10099-1','Role1-6']), () => true);
  for (const id of ['5007','5014','1600','5003','5061','2100','2170']) expect(d.isLocationVisible(id)).toBe(false);
  d.recordVisit('20200','1002');
  expect(d.isLocationVisible('2030')).toBe(false);
});

it('keeps authored icon closures and quest gates across save and load', () => {
  const d = new WorldDiscovery();
  for (const id of ['1600','5003','5061','5011']) expect(d.tryDiscover(id,'1000',()=>0)).toBe(false);
  d.setMapIcon('5061', true, '1000');
  expect(d.isLocationVisible('5061')).toBe(true);
  d.setMapIcon('5061', false);
  d.setMapIcon('5007', false);
  const copy = new WorldDiscovery();
  copy.importSnapshot(d.exportSnapshot());
  expect(copy.isLocationVisible('5061')).toBe(false);
  expect(copy.tryDiscover('5007','1000',()=>0)).toBe(false);
});

it('permits scouting in an unlocked region and keeps failed approaches across saves', () => {
  const d = new WorldDiscovery();
  expect(d.tryDiscover('2030','1002',()=>0)).toBe(false);
  expect(d.tryDiscover('5007','1000',()=>0.9)).toBe(false);
  expect(d.tryDiscover('5007','1000',()=>0.9)).toBe(false);
  const copy = new WorldDiscovery();
  copy.importSnapshot(d.exportSnapshot());
  expect(copy.tryDiscover('5007','1000',()=>0.9)).toBe(true);
  expect(copy.tryDiscover('5007','1000',()=>0)).toBe(false);
  expect(copy.tryDiscover('5014','1000',()=>0)).toBe(true);
});

it('removes legacy village mass unlocks while retaining visits and matching story progress', () => {
  const d = new WorldDiscovery();
  d.importSnapshot({discoveredMaps:['5007','5014','2100','5061']});
  d.syncWithStory(new Set(['Main10099-1','visited_5007','R10049-2']),()=>true);
  expect(d.isLocationVisible('5007')).toBe(true);
  expect(d.isLocationVisible('5014')).toBe(true);
  expect(d.isLocationVisible('2100')).toBe(false);
  expect(d.isLocationVisible('5061')).toBe(false);
});

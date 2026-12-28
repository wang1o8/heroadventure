import { expect, it } from 'vitest';
import { CombatEngine, GRID_COLS, GRID_ROWS } from '../src/combat/combatEngine';
import { planWorldSpawns } from '../src/combat/worldSpawns';

it('keeps a scattered pack on its live map tiles, even behind and beside the hero', () => {
  const player = {a:18.1,b:30.2};
  const foes = [{a:16,b:29}, {a:20,b:32}, {a:19,b:30}];
  const layout = planWorldSpawns(player, foes, 0, GRID_COLS, GRID_ROWS, () => true)!;
  const e = new CombatEngine();
  e.start({id:'boars', name:'boars', desc:'', rewardExp:0, rewardSilver:0, worldSpawns:layout,
    enemies:foes.map((_,i) => ({id:'boar'+i, name:'boar', sprite:'', maxHp:150, atk:30,
      def:13, spd:16, gx:5, gy:i+1, moveRange:4, attackRange:1}))},
    {maxHp:220,maxMp:100,atk:42,def:12,spd:14},[],false);
  expect(e.units.map(u => [u.gx + layout.anchor.originA, u.gy + layout.anchor.originB]))
    .toEqual([[18,30],[16,29],[20,32],[19,30]]);
});

it('reserves exact positions before relocating overlapping or unreachable enemies and companions', () => {
  const player = {a:10,b:15};
  const foes = [player, {a:11,b:15}, {a:18,b:14}];
  const layout = planWorldSpawns(player, foes, 5, GRID_COLS, GRID_ROWS, a => a !== 12)!;
  const {originA,originB,blockedCells} = layout.anchor;
  const cells = [layout.hero,...layout.enemies,...layout.allies];
  expect(new Set(cells.map(c => c.gx + ',' + c.gy)).size).toBe(9);
  expect(layout.enemies[1]).toEqual({gx:11-originA,gy:15-originB});
  for (const {gx,gy} of cells) {
    expect(gx + originA).toBeLessThan(12);
    expect(blockedCells.has(gx + ',' + gy)).toBe(false);
    expect(gx >= 0 && gx < GRID_COLS && gy >= 0 && gy < GRID_ROWS).toBe(true);
  }
});

it('declines a one-cell battlefield rather than stacking units', () => {
  expect(planWorldSpawns({a:1,b:1}, [{a:2,b:2}], 0, GRID_COLS, GRID_ROWS,
    (a,b) => a === 1 && b === 1)).toBeUndefined();
});

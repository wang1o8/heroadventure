import { it, expect, vi } from 'vitest';
import { CombatEngine } from '../src/combat/combatEngine';
import { CombatUI } from '../src/ui/combatUI';

function encounter() {
  const engine = new CombatEngine();
  engine.start({ id: 'forest', name: 'Forest', desc: '', rewardExp: 0, rewardSilver: 0,
    enemies: [{ id: 'boar', name: 'Boar', sprite: '', maxHp: 300, atk: 10, def: 5,
      spd: 5, moveRange: 2, attackRange: 1, gx: 3, gy: 2 }] }, {spd: 50});
  const hero = engine.units.find(u => u.id === 'hero')!;
  engine.activeUnitId = hero.id;
  engine.selectedSkillId = 'area';
  const performSkill = vi.fn();
  const ui: CombatUI = Object.assign(Object.create(CombatUI.prototype), {
    engine, overlay: {hidden: false}, render: vi.fn(), performSkill,
    actionTab: 'skills', skills: [{ id: 'area', type: 'attack', shape: 'diamond', range: 3, aoe: 1 }],
  });
  return {engine, hero, ui, performSkill};
}

it('right click moves inside attack range and leaves the selected attack available', async () => {
  const {engine, hero, ui, performSkill} = encounter();
  const mp = hero.mp;
  expect(ui.handleMoveClick(2, 2)).toBe(true);
  expect([hero.gx,hero.gy,hero.mp,engine.hasActed,engine.selectedSkillId]).toEqual([2,2,mp,false,'area']);
  expect(ui.handleMoveClick(1, 2)).toBe(false);
  expect(performSkill).not.toHaveBeenCalled();
  await ui.handleMapCellClick(3, 2);
  expect(performSkill).toHaveBeenCalledOnce();
});
it('left click still targets an empty area and invalid move orders never cast', async () => {
  const {engine, ui, performSkill} = encounter();
  engine.setTerrainBlockedCells(new Set(['1,1']));
  expect(ui.handleMoveClick(1,1)).toBe(false);
  expect(ui.handleMoveClick(3,2)).toBe(false);
  expect(performSkill).not.toHaveBeenCalled();
  await ui.handleMapCellClick(2,2);
  expect(performSkill).toHaveBeenCalledOnce();
  expect(engine.hasMoved).toBe(false);
});

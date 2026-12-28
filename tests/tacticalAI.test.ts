import { expect, it } from 'vitest';
import { CombatEngine } from '../src/combat/combatEngine';
import { setCombatCatalogsData } from '../src/combat/combatCatalogAdapter';

function fixture(uid: number) {
  const e = new CombatEngine();
  setCombatCatalogsData({ npcs: [{ uid, id:'actor', name:'actor' }] });
  e.start({ id:'test', name:'test', desc:'', rewardExp:0, rewardSilver:0,
    enemies: [{ id:'actor', name:'actor', sprite:'', maxHp:300, atk:40, def:15, spd:40,
      gx:3, gy:2, moveRange:2, attackRange:1 }] },
    { maxHp:400, maxMp:150, atk:60, def:15, spd:25 }, [], false);
  return { e, actor:e.units.find(u=>u.id==='actor')! };
}

it('uses decoded CharacterPoolData tactics rather than giving civilians and attackers identical orders', () => {
  const passive = fixture(10095);
  expect(passive.e.runEnemyAI(passive.actor).events).toHaveLength(0);
  expect(Math.abs(passive.actor.gx - 1) + Math.abs(passive.actor.gy - 2)).toBe(4);
  const hostile = fixture(110001);
  expect(hostile.e.runEnemyAI(hostile.actor).events.length).toBeGreaterThan(0);
});

it('stops line attacks at solid props and updates movement and attacks after destruction', () => {
  const { e, actor } = fixture(110001);
  actor.moveRange = 3;
  e.obstacles = [{id:'wall',name:'wall',gx:4,gy:2,hp:20,maxHp:20,blocksMove:true,blocksLine:true}];
  const line = () => e.getAffectedCells(actor,4,2,{shape:'line',aoe:1,type:'attack'});
  expect(line()).toEqual([[4,2]]);
  expect(e.getReachableCells(actor)).not.toContainEqual([5,2]);
  e.obstacles[0].destroyed = true;
  expect(line()).toContainEqual([5,2]);
  expect(e.getReachableCells(actor)).toContainEqual([5,2]);
});

it('rejects line casts behind cover before committing resources and reopens them after destruction', () => {
  const { e, actor } = fixture(110001);
  e.obstacles = [{id:'wall',name:'wall',gx:2,gy:2,hp:20,maxHp:20,blocksMove:true,blocksLine:true}];
  const skill = { id:'arrow',name:'arrow',desc:'',shape:'line',type:'attack',aoe:1,range:3,
    mpCost:5,cooldown:2,power:1,critBonus:0,sfx:'',anim:'attack',vfx:'pierce' } as const;
  actor.mp = 50;
  actor.skills = [skill];
  actor.moveRange = 0;
  expect(e.getSkillTargetCells(actor,skill)).not.toContainEqual([1,2]);
  expect(e.getAffectedCells(actor,1,2,skill)).toEqual([]);
  expect(e.useSkill(actor,skill,1,2).events).toEqual([]);
  expect(actor.mp).toBe(50);
  expect(e.hasActed).toBe(false);
  expect(e.runEnemyAI(actor).events).toEqual([]);
  e.obstacles[0].destroyed = true;
  expect(e.getSkillTargetCells(actor,skill)).toContainEqual([1,2]);
  expect(e.runEnemyAI(actor).skill?.id).toBe('arrow');
});

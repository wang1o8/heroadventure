import { expect, it } from 'vitest';
import { CombatEngine } from '../src/combat/combatEngine';
import { resolvePassiveKungfuBonuses, setCombatCatalogsData, resolveBuffEffectsByUid } from '../src/combat/combatCatalogAdapter';
import { readFileSync } from 'node:fs';
import type { SkillDef } from '../src/combat/types';

const attack: SkillDef = { id:'hit', name:'hit', type:'attack', desc:'', mpCost:0, cooldown:0,
  range:3, aoe:0, shape:'single', power:1, critBonus:0, sfx:'', vfx:'slash', anim:'attack' };

function battle() {
  const engine = new CombatEngine({ seed:42 });
  engine.start({ id:'test', name:'test', desc:'', rewardExp:0, rewardSilver:0,
    enemies:['one','two'].map((id, i) => ({id, name:id, sprite:'', maxHp:500, atk:20,
      def:10, spd:12, moveRange:3, attackRange:2, gx:2+i, gy:2})) },
    {maxHp:500, maxMp:100, atk:100, def:15, spd:30}, [], false);
  engine.setRng(() => 0.5);
  const [hero, one, two] = engine.units;
  return { engine, hero, one, two };
}

it('uses structured meridian rates, splits one hit and splashes once outside its footprint', () => {
  setCombatCatalogsData({buffs: JSON.parse(readFileSync('public/data/combat/buffs.json','utf8'))});
  const passive = resolvePassiveKungfuBonuses([], [], null, new Set(['gang11','rou14']));
  expect(passive.splashPct).toBe(0.25);
  expect(passive.damageSharePct).toBe(0.4);
  const {engine,hero,one,two} = battle();
  hero.splashPct = passive.splashPct;
  one.damageSharePct = passive.damageSharePct;
  engine.useSkill(hero,attack,one.gx,one.gy);
  expect(two.maxHp-two.hp).toBe(25);
  expect(hero.maxHp-hero.hp).toBe(Math.round((one.maxHp-one.hp+hero.maxHp-hero.hp)*0.4));
});

it('consumes one guard before shield and allows a subsequent ranged counter', () => {
  setCombatCatalogsData({buffs: JSON.parse(readFileSync('public/data/combat/buffs.json','utf8'))});
  const {engine,hero,one,two} = battle();
  two.shield = 10;
  engine.applyBuff(two,resolveBuffEffectsByUid(130131).appliesBuffs.find(b => b.id==='damage_guard')!);
  engine.useSkill(hero,attack,two.gx,two.gy);
  expect(two.shield).toBe(10);
  expect(two.hp).toBe(two.maxHp);
  expect(two.buffs.some(b=>b.id==='damage_guard')).toBe(false);
  engine.hasActed = false;
  two.counterChance = 1;
  const result = engine.useSkill(hero,attack,two.gx,two.gy);
  expect(two.hp).toBeLessThan(two.maxHp);
  expect(result.events.find(e=>e.isCounter)?.sourceUnitId).toBe(two.id);
  expect(one.hp).toBe(one.maxHp);
});

it('keeps independent speed stacks only for CouldDuplicate buffs', () => {
  setCombatCatalogsData({buffs: JSON.parse(readFileSync('public/data/combat/buffs.json','utf8'))});
  const {engine, two} = battle();
  const buff = resolveBuffEffectsByUid(3897).appliesBuffs.find(b => b.id === 'spd_up')!;
  expect(buff.turns).toBe(1);
  engine.applyBuff(two, buff);
  const first = engine['getEffectiveUnitStats'](two).spd;
  engine.applyBuff(two, buff);
  expect(engine['getEffectiveUnitStats'](two).spd).toBeGreaterThan(first);
  expect(two.buffs).toHaveLength(2);
});

it('ticks independent poison stacks while refreshing non-stackable burns only once', () => {
  const {engine, hero} = battle();
  engine.activeUnitId = hero.id;
  for (const value of [10, 15]) {
    engine.applyBuff(hero,{id:'poison',name:'poison',turns:2,value,stackable:true});
    engine.applyBuff(hero,{id:'burn',name:'burn',turns:2,value});
  }
  expect(engine.prepareTurn().map(e=>[e.vfxRole,e.amount])).toEqual([['poison',10],['poison',15],['fire',15]]);
  expect(hero.maxHp-hero.hp).toBe(40);
});

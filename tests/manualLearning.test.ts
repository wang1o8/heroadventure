import {it,expect} from 'vitest';
import {readFileSync} from 'node:fs';
import {manualLearning} from '../src/core/manualLearning';
import {PlayerState} from '../src/core/playerState';
import {KungfuSystem} from '../src/core/kungfuSystem';

function fixture(){
  const data = (key:string) => JSON.parse(readFileSync('public/data/'+key+'_full.json','utf8'));
  const p = new PlayerState();
  p.save = () => {};
  p.registerFullItems(data('items'));
  const k = new KungfuSystem();
  k.init(data('kungfu'),[]);
  const stats:Record<string,number> = {MP:0};
  const m = manualLearning(p,k,()=>stats);
  return {p,k,stats,m,data};
}
it('resolves each manual by its taught technique, including swapped IDs',()=>{
  const {p,k,stats,m,data}=fixture();
  let count=0;
  for(const item of data('items')){
    if (!item.kungfuLearn) continue;
    p.inventory=[{itemId:item.id,qty:1}];
    const skill=m.inspect(item.id)?.skill;
    expect(skill?.name).toBe(item.kungfuLearn);
    for(const req of skill?.reqProps ?? []) stats[req.k]=req.v[0];
    k.levels={};
    expect(m.learn(item.id)?.name).toBe(item.kungfuLearn);
    expect(p.getItemQty(item.id)).toBe(0);
    count++;
  }
  expect(count).toBe(353);
});
it('checks ownership, requirements and duplicates before consuming a copy',()=>{
  const {p,k,m,stats}=fixture();
  const id='51225';
  expect(m.learn(id)).toBeUndefined();
  p.inventory=[{itemId:id,qty:2}];
  expect(m.learn(id)).toBeUndefined();
  expect(p.getItemQty(id)).toBe(2);
  stats.MP=100;
  expect(m.learn(id)?.id).toBe('kf_51225');
  expect(k.levels.kf_51225).toBe(1);
  expect(m.learn(id)).toBeUndefined();
  expect(p.getItemQty(id)).toBe(1);
});

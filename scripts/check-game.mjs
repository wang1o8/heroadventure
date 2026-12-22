import {readFileSync,existsSync} from 'node:fs'
import assert from 'node:assert/strict'
import {CollisionGrid} from '../src/core/collision'
import {findPath} from '../src/core/pathfinding'
import {cellKey} from '../src/core/isoMath'
import {CombatEngine} from '../src/combat/combatEngine'
const read=k=>JSON.parse(readFileSync('public/data/'+k+'.json','utf8'))
const npcs=read('npcs'), portraits=read('portrait_by_name'), pool=read('character_pool_map')
assert.equal(Object.keys(pool).length,8342)
for(const v of Object.values(pool)) assert(v.AvatarR.length && v.Portait)
for(const n of npcs){
 if(n.poolKey){const v=pool[n.poolKey];assert.equal(v.AvatarR[0],n.spriteId);assert.equal(v.Portait,n.portraitId)}
 assert(existsSync('public/assets/portraits_exact/'+portraits[n.portraitId][0]+'.png'))
 assert(existsSync('public/assets/sprites/Z'+n.spriteId+'_stand1_01.png'))
 for(const node of Object.values(n.dialogues))for(const c of node.choices||[])if(c.next)assert(n.dialogues[c.next],n.name+' '+c.next)
}
for(const enc of read('encounters')){
 const e=new CombatEngine();e.start(enc,{charId:'100',name:'Test'})
 for(const u of e.units)assert(existsSync('public/'+u.sprite))
}
for(const [id,x,y] of [['1100',6,16],['1101',0,5],['1105',6,0],['10030',65,65],['20200',106,100],['20300',95,95]]){
 const map=read('maps/'+id),g=new CollisionGrid(map),start=g.findNearestWalkable(x,y)
 const positions=new Set(),available=g.reachableFrom(...start);available.delete(cellKey(...start))
 for(const r of map.refs)assert(existsSync('public/assets/img/'+r[0]+'.png'))
 for(const n of npcs.filter(n=>n.mapId===id)){
  const dest=g.findNearestWalkable(n.a,n.b,available);available.delete(cellKey(...dest))
  const path=findPath(g,...start,...dest,false)
  console.log(n.name,dest.join(','),path.length,positions.has(String(dest))?'overlap':'')
  assert(path.length && !positions.has(String(dest)));positions.add(String(dest))
 }
 const reachable=g.reachableFrom(...start)
 const gates=map.gateways.filter(v=>v.enabled)
 for(const v of gates)assert(g.isWalkable(v.x,v.y))
 for(const v of gates)if(!reachable.has(cellKey(v.x,v.y)))console.log('gate',v.x,v.y,v.targetMapId,'near',g.findNearestWalkable(v.x,v.y,reachable))
 for(const mask of [1,3,5,9,11,13]){
  const trial=new CollisionGrid(map)
  for(const [key,v] of trial.blocks)if(!(v&mask))trial.blocks.delete(key)
  const area=trial.reachableFrom(...start)
  console.log('mask',mask,'disconnected',gates.filter(v=>!area.has(cellKey(v.x,v.y))).length)
 }
 console.log(id,'spawn',start,'gates',gates.length,'unreachable',gates.filter(v=>!reachable.has(cellKey(v.x,v.y))).length,'overlap',[...g.blocks.values()].filter(v=>v&(v-1)).length)
}

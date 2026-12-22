import assert from 'node:assert/strict'
import {readFileSync,existsSync} from 'node:fs'
import {NpcCalendar,slotAt,quarterOfDay} from '../src/world/npcCalendar'
const read=k=>JSON.parse(readFileSync('public/data/'+k+'.json','utf8'))
const data=read('npc_calendar'),npc=read('npcs'),cal=new NpcCalendar(data,npc)
const ids=Object.keys(data.slots).map(Number)
assert.equal(ids.length,189)
assert.equal(Object.values(data.slots).flat().length,405)
assert.equal(Object.values(data.routes).flat().length,2277)
const maps=new Set(Object.values(data.slots).flat().map(t=>t.mapId).filter(k=>Number(k)>0))
const party=new Set()
let results=0,visits=0
for(let q=0;q<96;q++){
 assert.equal(quarterOfDay(q/8),q)
 const present=new Map()
 for(const mid of maps){
  const list=cal.residents(mid,q,party)
  assert.equal(new Set(list.map(r=>r.route.key)).size,list.length)
  for(const r of list)if(r.slot){
   assert(!present.has(r.def.uid))
   present.set(r.def.uid,mid)
   visits++
  }
 }
 for(const id of ids){
  const slot=slotAt(data.slots[id],q)
  assert(slot)
  assert.equal(present.get(id),Number(slot.mapId)>0?slot.mapId:undefined)
  results++
 }
}
for(const [q,mid] of [[0,'1103'],[27,'1103'],[28,'1104'],[35,'1104'],[36,'1100'],[51,'1100'],[52,'1104'],[83,'1104'],[84,'1103'],[95,'1103']])assert.equal(slotAt(data.slots[20005],q).mapId,mid)
assert(!cal.residents('1100',36,new Set(['npc_thon_truong'])).some(r=>r.def.uid===20005))
for(const uid of ids)assert(existsSync('public/assets/sprites/Z'+data.actors[uid].spriteId+'_stand1_01.png'))
console.log('OK',results,'quarter checks,',visits,'active appearances,',maps.size,'scheduled maps')

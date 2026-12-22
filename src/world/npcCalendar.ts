import type { NpcDef } from '../types';

export interface Slot { start:number; end:number; mapId:string; a:number; b:number }
export interface Stop { a:number; b:number; dir:number; min:number; max:number; work:boolean; quarter:boolean }
export interface Route { uid:number; key:string; auto:boolean; points:Stop[]; job:number; faction:number; respawn:number }
interface Actor { name:string; spriteId:string; portraitId:string; hello:string }
export interface CalendarData {
  actors:Record<number,Actor>;
  slots:Record<number,Slot[]>;
  routes:Record<string,Route[]>;
  names:Record<string,string>;
}
export interface Resident { def:NpcDef; route:Route; slot?:Slot }
export const quarterOfDay = (hour:number) => Math.floor(hour * 8) % 96;
export function slotAt(slots:Slot[], quarter:number): Slot | undefined {
  // Keep the exclusive end at 96. A 96→0 sentinel has no duration.
  return slots.find(s => s.start <= s.end
    ? quarter >= s.start && quarter < s.end
    : quarter >= s.start || quarter < s.end);
}
export function quarterLabel(q:number): string {
  const names = ['Tý','Sửu','Dần','Mão','Thìn','Tỵ','Ngọ','Mùi','Thân','Dậu','Tuất','Hợi'];
  return names[Math.floor(q/8)%12] + (q%8 ? ' · khắc ' + (q%8+1) : '');
}
export class NpcCalendar {
  private known = new Map<number,NpcDef>();
  readonly characters:NpcDef[];
  constructor(readonly data:CalendarData, original:NpcDef[]) {
    for(const n of original) if(n.uid) this.known.set(n.uid,n);
    this.characters = [...original];
    for(const id of Object.keys(data.slots).map(Number)) {
      if(!this.known.has(id)) {
        const def=this.create(id,'npc_'+id);
        this.known.set(id,def);
        this.characters.push(def);
      }
    }
  }
  private create(uid:number,id:string):NpcDef {
    const a=this.data.actors[uid];
    return {id,uid,name:a.name,portraitId:a.portraitId,spriteId:a.spriteId,title:'Cư dân',faction:'Giang hồ',
      a:0,b:0,mapId:'-1',initialFavor:0,greetingNode:'start',
      dialogues:{start:{text:a.hello,choices:[{label:'Cáo từ',next:null}]}}};
  }
  private routeAt(uid:number,slot:Slot):Route {
    const group=this.data.routes[slot.mapId]??[];
    const r=group.find(r=>r.uid===uid && r.points.length && r.auto) ?? group.find(r=>r.uid===uid && r.points.length);
    return r ?? this.stationary(uid,slot.mapId,slot.a,slot.b);
  }
  private stationary(uid:number,mapId:string,a:number,b:number):Route {
    return {uid,key:mapId+':anchor:'+uid+':'+a+':'+b,auto:true,job:0,faction:0,respawn:-1,
      points:[{a,b,dir:1,min:0,max:0,work:false,quarter:false}]};
  }
  directory(q:number):NpcDef[] {
    return this.characters.map(n=>{
      const slots=n.uid && this.data.slots[n.uid];
      if(!slots || !n.uid) return n;
      const slot=slotAt(slots,q);
      if(!slot || Number(slot.mapId)<=0) return {...n,mapId:'-1'};
      const p=this.routeAt(n.uid,slot).points[0];
      return {...n,mapId:slot.mapId,a:p.a,b:p.b};
    });
  }
  residents(mapId:string,q:number,party:Set<string>):Resident[] {
    const result:Resident[]=[];
    const routes=this.data.routes[mapId]??[];
    const add=(n:NpcDef,r:Route,slot?:Slot)=>{
      const p=r.points[0];
      if(!p || party.has(n.id)) return;
      result.push({def:{...n,mapId,a:p.a,b:p.b},route:r,slot});
    };
    for(const n of this.characters) {
      const uid=n.uid;
      const slots=uid && this.data.slots[uid];
      if(uid && slots) {
        const slot=slotAt(slots,q);
        if(slot?.mapId===mapId) add(n,this.routeAt(uid,slot),slot);
      } else if(n.mapId===mapId) {
        const route=uid ? routes.find(r=>r.uid===uid && r.points.length && r.auto) ?? routes.find(r=>r.uid===uid && r.points.length) : undefined;
        add(n,route??this.stationary(uid??0,mapId,n.a,n.b));
      }
    }
    for(const r of routes) {
      if(!r.auto || !r.points.length || this.known.has(r.uid) || !this.data.actors[r.uid]) continue;
      add(this.create(r.uid,'resident_'+r.key),r);
    }
    return result;
  }
}

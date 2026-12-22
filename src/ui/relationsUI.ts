import type { NpcDef } from '../types';
import { getPortraitUrl } from '../core/portraitResolver';
import { RelationStore } from '../core/relations';
import {NpcCalendar, quarterLabel, slotAt} from '../world/npcCalendar';

export class RelationsUI {
  private overlay=document.getElementById('relations-overlay')!;
  private list=document.getElementById('rel-list')!;
  private search=document.getElementById('rel-search') as HTMLInputElement;
  private calendar!:NpcCalendar;
  private quarter!:()=>number;
  private party!:()=>Set<string>;
  private filter='all';
  private roster:NpcDef[]=[];
  constructor(private relations:RelationStore,private onVisitNpc:(npc:NpcDef)=>void) {
    document.getElementById('rel-close')!.onclick=()=>this.close();
    this.overlay.onclick=e=>{if(e.target===this.overlay)this.close()};
    this.search.oninput=()=>this.render();
    this.search.onkeydown=e=>{if(e.key==='Escape')this.close()};
    this.overlay.querySelectorAll<HTMLButtonElement>('[data-filter]').forEach(b=>{
      b.onclick=()=>{this.filter=b.dataset.filter!;this.render()};
    });
  }
  setCalendar(c:NpcCalendar,q:()=>number,party:()=>Set<string>) {
    this.calendar=c;this.quarter=q;this.party=party;
  }
  get isOpen(){return !this.overlay.hidden}
  open(npcs:NpcDef[]){
    this.roster=npcs;
    this.search.value='';
    this.filter='all';
    this.overlay.hidden=false;
    this.render();
  }
  close(){this.overlay.hidden=true}
  toggle(npcs:NpcDef[]){if(this.isOpen)this.close();else this.open(npcs)}
  private render(){
    const q=this.quarter(), party=this.party();
    const location=(id:string)=>Number(id)>0 ? this.calendar.data.names[id]??id : 'Vắng mặt';
    const fold=(s:string)=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/đ/g,'d');
    const term=fold(this.search.value.trim());
    const rows=this.roster.filter(n=>{
      if(this.filter==='met'&&!this.relations.hasMet(n.id))return false;
      if(this.filter==='party'&&!party.has(n.id))return false;
      if(this.filter==='calendar'&&(!n.uid||!this.calendar.data.slots[n.uid]))return false;
      return fold([n.name,n.title,n.uid,n.mapId,location(n.mapId)].join(' ')).includes(term);
    }).sort((a,b)=>Number(party.has(b.id))-Number(party.has(a.id)) ||
      Number(this.relations.hasMet(b.id))-Number(this.relations.hasMet(a.id)) ||
      this.relations.getFavor(b.id)-this.relations.getFavor(a.id));
    this.overlay.querySelectorAll<HTMLButtonElement>('[data-filter]').forEach(b=>b.classList.toggle('active',b.dataset.filter===this.filter));
    document.getElementById('rel-count')!.textContent='Giờ '+quarterLabel(q)+' · '+rows.length+' nhân vật';
    this.list.replaceChildren();
    this.list.scrollTop=0;
    if(!rows.length)this.list.textContent='Không có nhân vật phù hợp.';
    for(const n of rows) {
      const card=document.createElement('article');
      card.className='rel-card';
      card.innerHTML='<img class="rel-avatar" loading="lazy" alt=""><div class="rel-info"><div class="rel-head"><strong></strong><span class="rel-rank"></span></div><div class="rel-sub"></div><div class="favor-bar"><div class="favor-fill"></div></div><div class="rel-foot"><span></span><button class="btn btn-sm"></button></div></div>';
      card.querySelector('img')!.src=getPortraitUrl(n.portraitId);
      card.querySelector('strong')!.textContent=n.name;
      const favor=this.relations.getFavor(n.id),rank=this.relations.getRank(favor);
      card.querySelector('.rel-rank')!.textContent=rank.label+' · '+favor;
      card.querySelector('.rel-sub')!.textContent=party.has(n.id)?'Trong đội':location(n.mapId);
      const fill=card.querySelector<HTMLElement>('.favor-fill')!;
      fill.style.background=rank.color;fill.style.width=(favor+100)/2+'%';
      const visit=card.querySelector('button')!;
      visit.disabled=!party.has(n.id)&&Number(n.mapId)<=0;
      visit.textContent=party.has(n.id)?'Rời đội':visit.disabled?'Chưa có mặt':'Tìm gặp';
      visit.onclick=()=>{this.close();this.onVisitNpc(n)};
      card.querySelector('.rel-foot span')!.textContent=this.relations.hasMet(n.id)?'Đã gặp':'Chưa gặp';
      const slots=n.uid?this.calendar.data.slots[n.uid]:undefined;
      if(slots){
        const details=document.createElement('details');
        details.open=this.filter==='calendar'||!!term;
        details.innerHTML='<summary>Lịch hoạt động</summary>';
        for(const s of slots){
          const row=document.createElement('p');
          row.textContent=quarterLabel(s.start)+' – '+quarterLabel(s.end)+' · '+location(s.mapId);
          if(s===slotAt(slots,q))row.className='current-slot';
          details.append(row);
        }
        card.querySelector('.rel-info')!.append(details);
      }
      this.list.append(card);
    }
  }
}

import { useState } from 'react';
import { APPEARANCES } from './CharacterCreate';
import { getPortraitUrl } from '../core/portraitResolver';
import type { GameShellBridge } from './GameShell';

type Page='appearance'|'achievements'|'handbook';
interface Achievement {id:number; name:string; tip:string; secret:boolean; points:number; params:string[]; type:number}
interface Item {id:number; name:string; image:string|null; price:number; desc:string}
export interface Handbook {achievements:Achievement[]; items:Item[]}
const titles={appearance:'Dịch dung',achievements:'Thành tựu giang hồ',handbook:'Đồ giám'};
function fold(text:string){return text.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/đ/g,'d')}

export function ArchiveModal({page,bridge,close}:{page:Page;bridge:GameShellBridge;close:()=>void}) {
  const [query,search]=useState('');
  const [index,jump]=useState(0);
  const [section,setSection]=useState('Vật phẩm');
  const [look,setLook]=useState(bridge.getLook());
  const attr=bridge.heroProfile.attrs;
  const values:Record<string,number>={'臂力':attr.strength,'体质':attr.constitution,'敏捷':attr.agility,'悟性':attr.intelligence,'福缘':attr.luck,'等级':bridge.getLevel(),'名声级别':bridge.heroProfile.fame};
  const needle=fold(query.trim());
  const matches=(name:string,id:number|string)=>fold(name+' '+id).includes(needle);
  const cards=page==='achievements'?bridge.book.achievements.filter(a=>matches(a.secret?'Bí mật':a.name,a.id)).map(a=>{
    const value=a.type===6?values[a.params[1]]:undefined;
    const done=value!==undefined && value>=Number(a.params[2]);
    const hidden=a.secret&&!done;
    return <section key={a.id} className={'r-box'+(done?' complete':'')}>
      <h3>{hidden?'Thành tựu bí mật':a.name}</h3>
      <p>{hidden?'Chưa tiết lộ điều kiện':a.tip}</p>
      <small>{value===undefined?'Điều kiện gốc':done?'Đã đạt':value+' / '+a.params[2]} · {a.points} điểm</small>
    </section>;
  }):section==='Vật phẩm'?bridge.book.items.filter(i=>matches(i.name,i.id)).map(i=>
    <section className="r-box" key={i.id}>
      {i.image&&<img className="book-image" loading="lazy" src={i.image} alt=""/>}
      <h3>{i.name}</h3><p>{i.desc}</p><small>#{i.id} · {i.price} Bạc</small>
    </section>
  ):section==='Nhân vật'?Object.entries(bridge.calendar.data.actors).filter(([uid,a])=>matches(a.name,uid)).map(([uid,a])=>
    <section className="r-box" key={uid}><img loading="lazy" className="book-image" src={getPortraitUrl(a.portraitId)} alt=""/>
      <h3>{a.name}</h3><small>#{uid}</small><p>{bridge.calendar.data.slots[Number(uid)]?'Có lịch trong Quan hệ':''}</p>
    </section>
  ):Object.entries(bridge.calendar.data.names).filter(([id,name])=>matches(name,id)).map(([id,name])=>
    <section className="r-box" key={id}><h3>{name}</h3><small>#{id}</small></section>
  );
  const last=Math.max(0,Math.ceil(cards.length/24)-1);
  return <div className="modal-backdrop panel-book" onClick={close}>
    <div className="r-panel-card" onClick={e=>e.stopPropagation()}>
      <div className="modal-header"><h2>{titles[page]}</h2><button className="btn btn-icon" onClick={close} aria-label="Đóng">×</button></div>
      {page==='appearance'?<div className="look-grid">{APPEARANCES.map(a=>
        <div key={a.id} className="r-box">
          <img className="look-image" src={getPortraitUrl(a.portraitKey)} alt={a.label}/>
          <h3>{a.label}</h3><img src={a.sprite} alt="" className="look-sprite"/>
          <button className="btn" disabled={look===a.id} onClick={()=>{setLook(a.id);bridge.changeLook(a.id)}}>{look===a.id?'Đang dùng':'Chọn ngoại hình'}</button>
        </div>)}</div>:<>
        <div className="rel-tools">
          {page==='handbook'&&['Vật phẩm','Nhân vật','Bản đồ'].map(name=><button key={name} className={'btn '+(section===name?'active':'')} onClick={()=>{setSection(name);jump(0);search('')}}>{name}</button>)}
          <input type="search" placeholder="Tìm theo tên hoặc mã" value={query} onChange={e=>{search(e.target.value);jump(0)}} onKeyDown={e=>{if(e.key==='Escape')close()}}/>
          <span>{cards.length} mục</span>
          <button className="btn" disabled={!index} onClick={()=>jump(index-1)}>‹</button>{index+1}/{last+1}
          <button className="btn" disabled={index>=last} onClick={()=>jump(index+1)}>›</button>
        </div>
        <div className="book-grid" key={section+index+query}>{cards.slice(index*24,index*24+24)}</div>
      </>}
    </div>
  </div>;
}

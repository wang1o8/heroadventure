import { findPath } from '../core/pathfinding';
import type { Resident } from './npcCalendar';
export interface Motion { a:number; b:number; wait:number; index:number; path:GridPoint[]; leaving:boolean }
export type MotionSave = Record<string,Motion>;
import { Container, Graphics, Sprite, Text, TextStyle, Texture } from 'pixi.js';
import type { GridPoint, NpcDef } from '../types';
import { CollisionGrid } from '../core/collision';
import { cellKey, gridToWorld } from '../core/isoMath';
import { RelationStore } from '../core/relations';
import { CharacterAnimator } from './animator';

export interface SpawnedNpc {
  def: NpcDef;
  resident: Resident;
  motion: Motion;
  a: number;
  b: number;
  x: number;
  y: number;
  container: Container;
  sprite: Sprite;
  animator: CharacterAnimator;
  ring: Graphics;
  dot: Graphics;
}

const NAME_STYLE = new TextStyle({
  fontFamily: 'Segoe UI, system-ui, sans-serif',
  fontSize: 12,
  fontWeight: '600',
  fill: 0xfff3d4,
  stroke: { color: 0x1b1410, width: 3 },
});

export class NpcManager {
  readonly spawned: SpawnedNpc[] = [];
  nearestNpc: SpawnedNpc | null = null;

  clear(entityLayer: Container): void {
    for (const n of this.spawned) {
      entityLayer.removeChild(n.container);
      n.container.destroy({ children: true });
    }
    this.spawned.length = 0;
    this.nearestNpc = null;
  }

  snapshot(): MotionSave {
    return Object.fromEntries(this.spawned.map(n => [n.resident.route.key,
      {...n.motion,a:n.a,b:n.b,path:n.motion.path.map(p=>({...p}))}]));
  }

  sync(
    _mapId: string,
    list: Resident[],
    collision: CollisionGrid,
    entityLayer: Container,
    relations: RelationStore,
    available: Set<number>,
    resume: MotionSave = {},
  ): void {
    const alive = new Set(list.map(r=>r.route.key));
    for (let i=this.spawned.length-1;i>=0;i--) {
      const n=this.spawned[i];
      if (!alive.has(n.resident.route.key)) {
        n.container.destroy({children:true});
        this.spawned.splice(i,1);
        if(n===this.nearestNpc) this.nearestNpc=null;
      } else available.delete(cellKey(n.a,n.b));
    }
    for (const resident of list) {
      const {def,route}=resident;
      const existing=this.spawned.find(n=>n.resident.route.key===route.key);
      if(existing) {
        if(existing.resident.slot?.start!==resident.slot?.start) {
          const motion=existing.motion;
          motion.leaving=false;
          motion.path=[];
          motion.wait=this.dwell(resident,motion.index);
        }
        existing.resident=resident;
        continue;
      }
      if(!available.size) break;
      const saved=resume[route.key];
      const restored=saved && route.points[saved.index] && available.has(cellKey(saved.a,saved.b));
      const [sa,sb]=restored ? [saved.a,saved.b] : collision.findNearestWalkable(def.a,def.b,available);
      available.delete(cellKey(sa,sb));
      const [wx,wy]=gridToWorld(sa,sb);
      const motion:Motion=restored?structuredClone(saved):{a:sa,b:sb,index:0,wait:this.dwell(resident,0),path:[],leaving:false};
      const container = new Container();
      container.position.set(wx, wy);
      container.zIndex = wy * 100 + 2;

      const ring = new Graphics();
      ring.ellipse(0, 0, 22, 10).stroke({ color: 0xf4cf76, width: 2, alpha: 0.85 });
      ring.visible = false;

      const shadow = new Graphics();
      shadow.ellipse(0, 0, 15, 6).fill({ color: 0x16110e, alpha: 0.45 });

      const animator = new CharacterAnimator(def.spriteId);
      const sp = new Sprite(Texture.WHITE);
      sp.anchor.set(0.5, 0.96);
      sp.width = 24;
      sp.height = 56;
      sp.alpha = 0.01;

      const nameText = new Text({ text: def.name, style: NAME_STYLE, resolution: 4 });
      nameText.anchor.set(0.5, 1);
      nameText.scale.set(0.68);
      nameText.position.set(0, -76);

      const favor = relations.getFavor(def.id);
      const rank = relations.getRank(favor);
      const dot = new Graphics();
      dot.circle(nameText.width / 2 + 8, -83, 4).fill({ color: rank.color });

      container.addChild(ring, shadow, sp, nameText, dot);
      entityLayer.addChild(container);

      const entry: SpawnedNpc = {
        def,resident,motion,
        a: sa,
        b: sb,
        x: wx,
        y: wy,
        container,
        sprite: sp,
        animator,
        ring,
        dot,
      };
      this.spawned.push(entry);

      if(route.points.length>1 || resident.slot) void animator.preload(['walk']);
      if(route.points.some(p=>p.work)) void animator.preload(['work1']);
      void animator.preload(['stand1']).then(() => {
        const tex = animator.sample(0);
        if (tex && !sp.destroyed) {
          sp.texture = tex;
          sp.width = tex.width;
          sp.height = tex.height;
          sp.alpha = 1;
          nameText.position.set(0, -Math.max(48, tex.height) - 6);
          dot.clear();
          this.layoutLabels(relations);
        }
      });
    }
  }

  private layoutLabels(relations: RelationStore): void {
    const placed: { x: number; y: number; half: number }[] = [];
    for (const npc of [...this.spawned].sort((a,b) => b.y - a.y)) {
      const label = npc.container.children[3] as Text;
      const half = label.width / 2 + 8;
      let y = npc.y - Math.max(48, npc.sprite.height) - 6;
      while (placed.some(p => Math.abs(p.x-npc.x) < p.half+half && Math.abs(p.y-y) < 18)) y -= 18;
      label.y = y - npc.y;
      placed.push({ x: npc.x, y, half });
    }
    this.refreshRelationColors(relations);
  }

  refreshRelationColors(relations: RelationStore): void {
    for (const n of this.spawned) {
      const rank = relations.getRank(relations.getFavor(n.def.id));
      n.dot.clear();
      const nameObj = n.container.children[3] as Text;
      n.dot.circle(nameObj.width / 2 + 5, nameObj.position.y - 5, 2.5).fill({ color: rank.color });
    }
  }

  findAtWorldPos(wx: number, wy: number): SpawnedNpc | null {
    for (let i = this.spawned.length - 1; i >= 0; i--) {
      const n = this.spawned[i];
      if (Math.abs(wx - n.x) <= 28 && wy >= n.y - 84 && wy <= n.y + 12) {
        return n;
      }
    }
    return null;
  }

  faceHero(npcId: string, heroX: number): void {
    const npc = this.spawned.find((n) => n.def.id === npcId);
    if (!npc) return;
    // Flip horizontal to face the hero while staying in peaceful stand1 idle
    npc.sprite.scale.x = heroX > npc.x ? -1 : 1;
    npc.animator.setState('Z', 'stand1');
  }

  stopTalking(): void {
    for (const n of this.spawned) {
      n.animator.setState('Z', 'stand1');
    }
  }

  private dwell(resident:Resident,i:number):number {
    const p=resident.route.points[i];
    return Math.max(.25,p.min + Math.floor(Math.random()*(p.max-p.min+1))) * (p.quarter ? 25/8 : 1);
  }

  private advance(n:SpawnedNpc,dt:number,grid:CollisionGrid,quarter:number,occupied:Set<number>):void {
    const m=n.motion, {route,slot}=n.resident;
    const stops=route.points;
    const departing=!!slot && (slot.end-quarter+96)%96===1 && (slot.a!==0 || slot.b!==0);
    if(departing && !m.leaving) {
      m.leaving=true;
      m.path=findPath(grid,n.a,n.b,slot.a,slot.b);
    }
    if(!m.path.length && !m.leaving && stops.length>1 && (m.wait-=dt)<=0) {
      m.index=(m.index+1)%stops.length;
      const goal=stops[m.index];
      m.path=findPath(grid,n.a,n.b,goal.a,goal.b);
      m.wait=this.dwell(n.resident,m.index);
    }
    const p=stops[m.index];
    const target=m.path[0];
    if(!target) {
      n.sprite.scale.x=p.dir===1 || p.dir===2 ? 1 : -1;
      n.animator.setState(p.dir<2?'Z':'B',p.work?'work1':'stand1');
      return;
    }
    const [tx,ty]=gridToWorld(target.a,target.b);
    const dx=tx-n.x,dy=ty-n.y;
    const step=Math.min(1,dt*85/Math.max(.001,Math.hypot(dx,dy)));
    const a=n.a+(target.a-n.a)*step,b=n.b+(target.b-n.b)*step;
    const key=cellKey(a,b);
    if(occupied.has(key) && key!==cellKey(n.a,n.b)) {
      n.animator.setState('Z','stand1');
      if(!m.leaving && (m.wait-=dt)<-1) m.path=[];
      return;
    }
    occupied.delete(cellKey(n.a,n.b));
    occupied.add(key);
    n.a=a;n.b=b;
    [n.x,n.y]=gridToWorld(a,b);
    n.container.position.set(n.x,n.y);
    n.container.zIndex=n.y*100+2;
    if(dx) n.sprite.scale.x=dx>0?-1:1;
    n.animator.setState(dy<0?'B':'Z','walk');
    if(step===1) m.path.shift();
  }

  update(dt:number,heroA:number,heroB:number,grid:CollisionGrid,quarter:number,held:SpawnedNpc|null):void {
    const occupied=new Set(this.spawned.map(n=>cellKey(n.a,n.b)));
    occupied.add(cellKey(heroA,heroB));
    let best: SpawnedNpc | null = null;
    let bestDistSq = 9.5;
    const t = 0.6 + 0.35 * Math.sin(performance.now() * 0.005);

    for (const n of this.spawned) {
      if(dt>0 && n!==held) this.advance(n,dt,grid,quarter,occupied);
      const tex = n.animator.sample(dt, 1.0);
      if (tex && tex!==n.sprite.texture) {
        const side=Math.sign(n.sprite.scale.x);
        n.sprite.texture=tex;
        n.sprite.scale.set(side,1);
      }

      const d = (heroA - n.a) ** 2 + (heroB - n.b) ** 2;
      if (d < bestDistSq) {
        bestDistSq = d;
        best = n;
      }
      n.ring.visible = false;
    }

    if (best) {
      best.ring.visible = true;
      best.ring.alpha = t;
    }
    this.nearestNpc = best;
  }
}

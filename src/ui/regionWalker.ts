import { getClipMeta } from '../world/animator';

type Point = { xPct:number; yPct:number };
type Location = Point & {mapId:string};
const directionKeys = ['arrowup','arrowdown','arrowleft','arrowright','w','a','s','d','shift','e'];
const clamp = (n:number) => Math.max(0, Math.min(100,n));

// Store map percentages, not screen pixels, so resizing never moves the hero.
export class RegionWalker {
  private position?: Point;
  private approached = new Set<string>();
  private origin = '';
  private destination?: Point;
  private dispose?: () => void;

  stop() {
    this.dispose?.();
    this.dispose = undefined;
    this.destination = undefined;
  }

  reset() {
    this.stop();
    this.origin = '';
    this.position = undefined;
  }

  walkTo(point: Point) { this.destination = point; }

  mount(layer: HTMLElement, region: string, from: string, places: Location[], avatar: string,
        onNear: (id:string | undefined) => void,
        onMove?: (position: Point, approached: Set<string>) => void) {
    this.stop();
    const origin = region + ':' + from;
    if (!this.position || this.origin !== origin) {
      const start = places.find(p => p.mapId === from);
      this.position = {xPct:start?.xPct ?? 50,yPct:start?.yPct ?? 50};
      this.approached.clear();
      this.origin = origin;
    }
    const pos = this.position;
    const marker = document.createElement('div');
    marker.className = 'region-walker';
    const sprite = document.createElement('img');
    sprite.alt = 'Vị trí của bạn';
    marker.append(sprite);
    const target = document.createElement('span');
    target.className = 'region-destination';
    layer.append(marker,target);
    const held = new Set<string>();
    const events = new AbortController();
    const signal = events.signal;
    layer.addEventListener('click', e => {
      if ((e.target as HTMLElement).closest('.ow-loc')) return;
      const rect = layer.getBoundingClientRect();
      this.walkTo({xPct:clamp(100*(e.clientX-rect.left)/rect.width),yPct:clamp(100*(e.clientY-rect.top)/rect.height)});
    },{signal});
    window.addEventListener('keydown',e => {
      const key = e.key.toLowerCase();
      if (!directionKeys.includes(key) || e.altKey || e.ctrlKey || e.metaKey ||
          (e.target as Element)?.closest?.('input,select,textarea')) return;
      e.stopImmediatePropagation();
      e.preventDefault();
      if (key === 'e') {
        if (!e.repeat) layer.querySelector<HTMLButtonElement>('.nearby .ow-enter-btn')?.click();
      } else held.add(key);
    },{signal,capture:true});
    window.addEventListener('keyup',e => held.delete(e.key.toLowerCase()),{signal});
    window.addEventListener('blur',() => held.clear(),{signal});

    let last = performance.now(), frame = 0, near = '', direction:'Z'|'B' = 'Z';
    const tick = (time:number) => {
      if (!layer.isConnected) return;
      const dt = Math.min(0.06,(time-last)/1000);
      last = time;
      const w = layer.clientWidth, h = layer.clientHeight;
      if (!w || !h) { frame=requestAnimationFrame(tick); return; }
      const pressed = (a:string,b:string) => Number(held.has(a)||held.has(b));
      let dx = pressed('d','arrowright')-pressed('a','arrowleft');
      let dy = pressed('s','arrowdown')-pressed('w','arrowup');
      const step = dt * (held.has('shift') ? 0.27 : 0.15) * w;
      let distance = step;
      if (dx || dy) this.destination = undefined;
      if (this.destination) {
        const goal = this.destination;
        dx = (goal.xPct-pos.xPct)*w/100;
        dy = (goal.yPct-pos.yPct)*h/100;
        distance = Math.min(step,Math.hypot(dx,dy));
        target.style.left = goal.xPct+'%';
        target.style.top = goal.yPct+'%';
        if (Math.hypot(dx,dy)<=step) this.destination = undefined;
      }
      target.hidden = !this.destination;
      const len = Math.hypot(dx,dy);
      if (len) {
        const oldX = pos.xPct, oldY = pos.yPct;
        pos.xPct = clamp(pos.xPct + dx/len*distance*100/w);
        pos.yPct = clamp(pos.yPct + dy/len*distance*100/h);
        if (oldX !== pos.xPct || oldY !== pos.yPct) onMove?.(pos, this.approached);
        if (Math.abs(dy)>0.01) direction = dy<0?'B':'Z';
        if (Math.abs(dx)>0.01) sprite.style.transform = dx<0?'scaleX(-1)':'';
      }
      const action = len ? 'walk' : 'stand1';
      const clip = getClipMeta(avatar,direction,action) ?? getClipMeta(avatar,'Z',action);
      const file = clip?.f[Math.floor(time*(len?10:5)/1000)%clip.f.length] ?? 'Z'+avatar+'_stand1_01.png';
      if (sprite.dataset.file !== file) {
        sprite.dataset.file=file;
        sprite.src='./assets/sprites/'+file;
      }
      marker.style.left = 'clamp(18px,' + pos.xPct + '%,100% - 18px)';
      marker.style.top = 'clamp(40px,' + pos.yPct + '%,100% - 6px)';
      let best = 32, current = '';
      for (const place of places) {
        const d=Math.hypot((place.xPct-pos.xPct)*w/100,(place.yPct-pos.yPct)*h/100);
        if (d<best) { best=d; current=place.mapId; }
      }
      if (near!==current) { near=current; onNear(current || undefined); }
      frame=requestAnimationFrame(tick);
    };
    frame=requestAnimationFrame(tick);
    this.dispose=()=>{events.abort();cancelAnimationFrame(frame);marker.remove();target.remove();};
  }
}

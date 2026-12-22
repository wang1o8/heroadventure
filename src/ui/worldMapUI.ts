import type { MapIndexEntry, RoutesGraph } from '../types';

interface WorldPin {
  mapId: string;
  label: string;
  xPct: number;
  yPct: number;
}

// Vi tri cac thanh tran tren ban do the gioi Map_Combined_Preview.png
const WORLD_PINS: WorldPin[] = [
  { mapId: '20200', label: 'Đại Lương Thành', xPct: 52, yPct: 44 },
  { mapId: '1100', label: 'Vô Danh Tiểu Thôn', xPct: 37, yPct: 58 },
  { mapId: '20300', label: 'Lâm An Thành', xPct: 68, yPct: 54 },
  { mapId: '20100', label: 'Sở Tương Thành', xPct: 58, yPct: 67 },
  { mapId: '20500', label: 'Thành Trấn 20500', xPct: 42, yPct: 34 },
  { mapId: '20400', label: 'Thành Trấn 20400', xPct: 74, yPct: 38 },
  { mapId: '20220', label: 'Sân Nội 20220', xPct: 55, yPct: 34 },
  { mapId: '10010', label: 'Mật Thất Nhỏ', xPct: 28, yPct: 36 },
  { mapId: '2033', label: 'Gian Phòng 2033', xPct: 45, yPct: 26 },
  { mapId: '20510', label: 'Gian Phòng 20510', xPct: 62, yPct: 28 },
];

export interface WorldMapCallbacks {
  onTravel: (mapId: string) => void;
  onWalkToGate: (a: number, b: number) => void;
}

export class WorldMapUI {
  private readonly overlay: HTMLElement;
  private readonly pinsLayer: HTMLElement;
  private readonly gateList: HTMLElement;
  private readonly routeInfo: HTMLElement;
  private readonly targetSelect: HTMLSelectElement;

  private mapsIndex: MapIndexEntry[] = [];
  private routes: RoutesGraph = {};
  private currentMapId = '20200';

  constructor(private readonly callbacks: WorldMapCallbacks) {
    this.overlay = document.getElementById('worldmap-overlay')!;
    this.pinsLayer = document.getElementById('worldmap-pins')!;
    this.gateList = document.getElementById('wm-gate-list')!;
    this.routeInfo = document.getElementById('wm-route-info')!;
    this.targetSelect = document.getElementById('wm-route-target') as HTMLSelectElement;

    document.getElementById('wm-close')?.addEventListener('click', () => this.close());
    this.overlay.addEventListener('click', (e) => {
      if (e.target === this.overlay) this.close();
    });
    this.targetSelect.addEventListener('change', () => this.computeRoute());
  }

  get isOpen(): boolean {
    return !this.overlay.hidden;
  }

  setData(mapsIndex: MapIndexEntry[], routes: RoutesGraph): void {
    this.mapsIndex = mapsIndex;
    this.routes = routes;
    this.targetSelect.replaceChildren(
      new Option('Chọn đích trong bản đồ...', ''),
      ...mapsIndex.map((m) => new Option(m.name, m.id)),
    );
  }

  open(currentMapId: string): void {
    this.currentMapId = currentMapId;
    this.renderPins();
    this.renderCurrentGates();
    this.routeInfo.textContent = '';
    this.overlay.hidden = false;
  }

  close(): void {
    this.overlay.hidden = true;
  }

  toggle(currentMapId: string): void {
    if (this.isOpen) this.close();
    else this.open(currentMapId);
  }

  private renderPins(): void {
    this.pinsLayer.replaceChildren();
    const exported = new Set(this.mapsIndex.map((m) => m.id));

    for (const pin of WORLD_PINS) {
      if (!exported.has(pin.mapId)) continue;
      const btn = document.createElement('button');
      btn.className = 'wm-pin';
      if (pin.mapId === this.currentMapId) btn.classList.add('current');
      btn.style.left = `${pin.xPct}%`;
      btn.style.top = `${pin.yPct}%`;
      btn.innerHTML = `<span class="pin-dot"></span><span class="pin-label">${pin.label}</span>`;
      btn.title = `Dịch chuyển tới ${pin.label} (${pin.mapId})`;
      btn.addEventListener('click', () => {
        this.close();
        this.callbacks.onTravel(pin.mapId);
      });
      this.pinsLayer.appendChild(btn);
    }
  }

  private renderCurrentGates(): void {
    this.gateList.replaceChildren();
    const doors = this.routes[this.currentMapId] ?? [];
    const seen = new Set<string>();
    const exported = new Set(this.mapsIndex.map((m) => m.id));

    for (const [a, b, target] of doors) {
      if (target === '0' || seen.has(target)) continue;
      seen.add(target);
      const btn = document.createElement('button');
      btn.className = 'wm-gate-btn';
      const entry = this.mapsIndex.find((m) => m.id === target);
      const status = exported.has(target) ? '● Sẵn sàng' : '○ Chưa export';
      btn.innerHTML = `<span>→ ${entry ? entry.name : `Map ${target}`} <small>(${a}, ${b})</small></span><small>${status}</small>`;
      btn.addEventListener('click', () => {
        this.close();
        this.callbacks.onWalkToGate(a, b);
      });
      this.gateList.appendChild(btn);
    }

    if (seen.size === 0) {
      const p = document.createElement('p');
      p.className = 'wm-empty';
      p.textContent = 'Bản đồ này không có cổng chuyển cảnh trực tiếp.';
      this.gateList.appendChild(p);
    }
  }

  private computeRoute(): void {
    const target = this.targetSelect.value;
    if (!target || target === this.currentMapId) {
      this.routeInfo.textContent = '';
      return;
    }

    // BFS across all 449 maps in routes.json
    const queue: Array<[string, string[]]> = [[this.currentMapId, [this.currentMapId]]];
    const visited = new Set<string>([this.currentMapId]);
    let found: string[] | null = null;

    for (let i = 0; i < queue.length && i < 2000; i++) {
      const [cur, path] = queue[i];
      if (cur === target) {
        found = path;
        break;
      }
      for (const door of this.routes[cur] ?? []) {
        const next = door[2];
        if (next === '0' || visited.has(next)) continue;
        visited.add(next);
        queue.push([next, [...path, next]]);
      }
    }

    if (found) {
      this.routeInfo.textContent = `Tuyến cửa (${found.length - 1} chặng): ${found.join(' → ')}`;
    } else {
      this.routeInfo.textContent = 'Không tìm thấy tuyến cửa trực tiếp. Bạn có thể dịch chuyển nhanh trên bản đồ.';
    }
  }
}

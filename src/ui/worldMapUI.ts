import type {
  AreaMinimapsData,
  OverworldLocationDef,
  OverworldRegionDef,
} from '../core/gameCatalogs';
import { RegionWalker } from './regionWalker';
import { getPortraitUrl } from '../core/portraitResolver';
import type { WorldDiscovery } from '../core/worldDiscovery';
import type { MapIndexEntry, RoutesGraph } from '../types';

export interface TravelCost {
  hours: number;
  stamina: number;
}

export interface WorldMapCallbacks {
  getHeroPortrait: () => string;
  getHeroNormalizedPos: () => { xPct: number; yPct: number } | null;
  isDlcEnabled: (dlcId: string) => boolean;
  isMapLocked?: (mapId: string, mapName?: string) => boolean;
  onDiscover?: (name: string) => void;
  getDiscovery: () => WorldDiscovery;
  getTravelCost?: (fromMapId: string, toMapId: string) => TravelCost;
  onTravel: (mapId: string, fromMapId?: string, cost?: TravelCost) => void;
  onOpenPagoda?: () => void;
  getFowSummary?: (mapId: string) => string | null;
  onWalkToGate: (a: number, b: number) => void;
}

type MapMode = 'region' | 'area' | 'continent';

export class WorldMapUI {
  private readonly overlay: HTMLElement;
  private readonly modeTabsEl: HTMLElement;
  private readonly stageEl: HTMLElement;
  private readonly gateList: HTMLElement;
  private readonly routeInfo: HTMLElement;
  private readonly targetSelect: HTMLSelectElement;
  private readonly previewBox: HTMLElement | null;

  private mapsIndex: MapIndexEntry[] = [];
  private routes: RoutesGraph = {};
  private thumbnails: Record<string, string> = {};
  private colorMinimaps: Record<string, string> = {};
  private regions: OverworldRegionDef[] = [];
  private areaMinimaps: AreaMinimapsData = { hdImages: {}, areas: {} };

  private currentMapId = '1100';
  readonly walker = new RegionWalker();
  private activeRegionId = '1000';
  private selectedLocId = '1100';
  private activeAreaMapId = '1100';
  private mode: MapMode = 'region';
  private exitedViaGate = false;

  constructor(private readonly callbacks: WorldMapCallbacks) {
    this.overlay = document.getElementById('worldmap-overlay')!;
    this.modeTabsEl = document.getElementById('wm-mode-tabs')!;
    this.stageEl = document.getElementById('wm-stage')!;
    this.gateList = document.getElementById('wm-gate-list')!;
    this.routeInfo = document.getElementById('wm-route-info')!;
    this.targetSelect = document.getElementById('wm-route-target') as HTMLSelectElement;
    this.previewBox = document.getElementById('wm-preview-box');

    document.getElementById('wm-close')?.addEventListener('click', () => this.close());
    this.overlay.addEventListener('click', (e) => {
      if (e.target === this.overlay) this.close();
    });
    this.targetSelect.addEventListener('change', () => this.computeRoute());
    this.modeTabsEl.querySelectorAll<HTMLButtonElement>('button[data-mode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.mode = btn.dataset.mode as MapMode;
        this.renderAll();
      });
    });
  }

  get regionId(): string { return this.activeRegionId; }

  get isRegionOpen(): boolean {
    return this.isOpen && this.mode === 'region';
  }

  get isOpen(): boolean {
    return !this.overlay.hidden;
  }

  canUseOverworldTravel(mapId = this.currentMapId): boolean {
    const currentDoors = this.routes[mapId] ?? [];
    const isOverworldOutdoorPin = this.regions.some((r) =>
      r.locations.some((l) => l.mapId === mapId),
    );
    return (
      this.exitedViaGate ||
      /^100[0-7]$/.test(mapId) ||
      currentDoors.some((d) => /^100[0-7]$/.test(d[2])) ||
      (isOverworldOutdoorPin && currentDoors.length === 0)
    );
  }

  setData(
    mapsIndex: MapIndexEntry[],
    routes: RoutesGraph,
    thumbnails: Record<string, string>,
    regions: OverworldRegionDef[],
    areaMinimaps: AreaMinimapsData,
    colorMinimaps: Record<string, string>,
  ): void {
    this.mapsIndex = mapsIndex;
    this.routes = routes;
    this.thumbnails = thumbnails;
    this.regions = regions;
    this.areaMinimaps = areaMinimaps;
    this.colorMinimaps = colorMinimaps;

    this.targetSelect.replaceChildren(
      new Option('Chọn đích trong 449 cảnh...', ''),
      ...mapsIndex.map((m) => new Option(m.name, m.id)),
    );
  }

  findRegionForMap(mapId: string): string {
    for (const r of this.regions) {
      if (r.id === mapId || r.locations.some((l) => l.mapId === mapId)) return r.id;
    }
    // Check direct gateways of this map pointing to 1000..1007
    for (const door of this.routes[mapId] ?? []) {
      const t = door[2];
      if (this.regions.some((r) => r.id === t)) return t;
    }
    // Heuristic by prefix
    if (mapId.startsWith('11')) return '1000';
    if (mapId.startsWith('201')) return '1001';
    if (mapId.startsWith('202')) return '1002';
    if (mapId.startsWith('203')) return '1003';
    if (mapId.startsWith('204')) return '1005';
    if (mapId.startsWith('205')) return '1007';
    return '1000';
  }

  /**
   * Find the HD/colored Area Minimap owning `mapId` (either directly or as an interior room of a city/sect).
   * Returns null if `mapId` is a wilderness/road map with no dedicated area minimap.
   */
  resolveOwningAreaMapId(mapId: string): string | null {
    if (this.areaMinimaps.areas[mapId]?.hdImage) return mapId;
    // Check if mapId appears as a targetMapId pin in any HD area minimap!
    for (const [aid, area] of Object.entries(this.areaMinimaps.areas)) {
      if (area.hdImage && area.pins.some((p) => p.targetMapId === mapId)) return aid;
    }
    // Check direct gateways leading back to an HD area map
    for (const door of this.routes[mapId] ?? []) {
      const t = door[2];
      if (this.areaMinimaps.areas[t]?.hdImage) return t;
    }
    if (this.colorMinimaps[mapId]) return mapId;
    return null;
  }

  private findNearestAreaMapId(mapId: string): string {
    return this.resolveOwningAreaMapId(mapId) ?? '1100';
  }

  /**
   * Smart Auto-Open:
   * - Inside a city/village/sect (or its interior rooms) that has a Colored Area Minimap -> auto-opens `area`!
   * - On wilderness/road or after stepping out an overworld gate -> auto-opens `region` (Overworld Map)!
   */
  openSmart(currentMapId: string): void {
    const owningArea = this.resolveOwningAreaMapId(currentMapId);
    const hasHdArea = Boolean(owningArea && this.areaMinimaps.areas[owningArea]?.hdImage);
    this.open(currentMapId, hasHdArea ? 'area' : 'region');
  }

  open(currentMapId: string, initialMode: MapMode = 'region'): void {
    this.currentMapId = currentMapId;
    this.exitedViaGate = false;
    this.mode = initialMode;
    this.activeRegionId = this.findRegionForMap(currentMapId);
    const discovery = this.callbacks.getDiscovery();
    const region = this.regions.find((r) => r.id === this.activeRegionId) ?? this.regions[0];
    const visibleLocs = (region?.locations ?? []).filter(
      (l) => (!l.dlc || this.callbacks.isDlcEnabled(l.dlc)) && discovery.isLocationVisible(l.mapId, currentMapId),
    );
    this.selectedLocId = visibleLocs.some((l) => l.mapId === currentMapId)
      ? currentMapId
      : (visibleLocs[0]?.mapId ?? currentMapId);
    this.activeAreaMapId = this.findNearestAreaMapId(currentMapId);
    this.routeInfo.textContent = '';
    this.renderAll();
    this.overlay.hidden = false;
  }

  openOverworld(regionId: string, exitedMapId: string): void {
    this.currentMapId = exitedMapId;
    this.exitedViaGate = true;
    this.mode = 'region';
    this.activeRegionId = this.regions.some((r) => r.id === regionId) ? regionId : this.findRegionForMap(exitedMapId);
    const discovery = this.callbacks.getDiscovery();
    const region = this.regions.find((r) => r.id === this.activeRegionId) ?? this.regions[0];
    const visibleLocs = (region?.locations ?? []).filter(
      (l) => (!l.dlc || this.callbacks.isDlcEnabled(l.dlc)) && discovery.isLocationVisible(l.mapId, exitedMapId),
    );
    this.selectedLocId = visibleLocs.some((l) => l.mapId === exitedMapId)
      ? exitedMapId
      : (visibleLocs[0]?.mapId ?? exitedMapId);
    this.activeAreaMapId = this.findNearestAreaMapId(exitedMapId);
    this.routeInfo.textContent = '';
    this.renderAll();
    this.overlay.hidden = false;
  }

  close(): void {
    this.walker.stop();
    this.overlay.hidden = true;
  }

  toggle(currentMapId: string, mode?: MapMode): void {
    if (this.isOpen) this.close();
    else if (mode) this.open(currentMapId, mode);
    else this.openSmart(currentMapId);
  }

  private renderAll(): void {
    this.walker.stop();
    this.overlay.dataset.active = this.mode === 'region' ? this.activeRegionId : this.mode;
    this.modeTabsEl.querySelectorAll<HTMLButtonElement>('button[data-mode]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.mode === this.mode);
    });
    if (this.mode === 'region') this.renderOverworldRegion();
    else if (this.mode === 'area') this.renderColoredAreaMinimap();
    else this.renderContinent();

    this.renderCurrentGates();
    this.renderPreview(this.mode === 'area' ? this.activeAreaMapId : this.selectedLocId || this.currentMapId);
  }

  /**
   * TIER 1: Authentic Green Pixel-Art Overworld Region Map (User's Image 1!)
   * Features: 1000..1007.png background, building sprites, crimson vertical banners (titlebg.png),
   * golden diamond emblems (IconType_1..4), Hero head pin (headbg.png) & green "Tiến vào" button (btnbg.png)!
   */
  private renderOverworldRegion(): void {
    const discovery = this.callbacks.getDiscovery();
    const region = this.regions.find((r) => r.id === this.activeRegionId) ?? this.regions[0];
    if (!region) {
      this.stageEl.innerHTML = '<p class="r-muted">Không có dữ liệu khu vực lớn.</p>';
      return;
    }

    const enabledRegions = this.regions.filter((r) => !r.dlc || this.callbacks.isDlcEnabled(r.dlc));
    // Show ONLY story/exploration-discovered locations + active short-term quest locations (hides locked/completed temp spots!)
    const allRegionLocs = region.locations.filter((l) => !l.dlc || this.callbacks.isDlcEnabled(l.dlc));
    const locs = allRegionLocs.filter((l) => discovery.isLocationVisible(l.mapId, this.currentMapId));
    const selectedLoc: OverworldLocationDef | undefined =
      locs.find((l) => l.mapId === this.selectedLocId) ?? locs[0];



    this.stageEl.innerHTML = `
      <div class="ow-region-bar" id="ow-region-bar">
        ${enabledRegions
          .map((r) => {
            const unlocked = discovery.isRegionUnlocked(r.id);
            return `<button type="button" class="btn btn-sm ${r.id === region.id ? 'active' : ''} ${unlocked ? '' : 'ow-reg-locked'}" data-rid="${r.id}" ${unlocked ? '' : 'disabled title="Chưa tới giai đoạn cốt truyện hoặc chưa khám phá vùng này"'}>${unlocked ? '' : '🔒 '}${r.name}</button>`;
          })
          .join('')}
        ${
          this.resolveOwningAreaMapId(this.currentMapId)
            ? `<button type="button" class="btn btn-sm ow-smart-jump" id="ow-jump-area">Xem tiểu đồ hiện tại →</button>`
            : ''
        }
      </div>
      <div class="ow-canvas-frame">
        <img class="ow-bg-img" src="${region.bg}" alt="${region.name}" />
        <div class="ow-region-caption">
          <strong>${region.name} · Đã mở ${locs.length}/${allRegionLocs.length} địa điểm</strong>
          <span>Nhấp để đi · WASD / ↑↓←→ · Shift chạy · E tiến vào</span>
        </div>
        <div class="ow-pins-layer" id="ow-pins-layer"></div>
      </div>
    `;

    this.stageEl.querySelector('#ow-jump-area')?.addEventListener('click', () => {
      this.mode = 'area';
      this.activeAreaMapId = this.findNearestAreaMapId(this.currentMapId);
      this.renderAll();
    });

    this.stageEl.querySelectorAll<HTMLButtonElement>('#ow-region-bar button[data-rid]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (btn.disabled) return;
        this.activeRegionId = btn.dataset.rid!;
        const nextReg = this.regions.find((r) => r.id === this.activeRegionId);
        const vis = (nextReg?.locations ?? []).filter((l) => discovery.isLocationVisible(l.mapId, this.currentMapId));
        this.selectedLocId = vis[0]?.mapId ?? this.currentMapId;
        this.renderAll();
      });
    });

    const layer = this.stageEl.querySelector<HTMLElement>('#ow-pins-layer')!;
    const canUseOverworldTravel = this.canUseOverworldTravel();
    const addPin = (loc: OverworldLocationDef) => {
      const isSelected = selectedLoc?.mapId === loc.mapId;
      const isCurrent = loc.mapId === this.currentMapId;
      const tempLabel = discovery.getTempLabel(loc.mapId);
      const node = document.createElement('div');
      node.className = `ow-loc ${isSelected ? 'selected' : ''} ${isCurrent ? 'current' : ''} ${tempLabel ? 'temp-quest' : ''} ${loc.playable ? '' : 'locked'}`;
      node.style.left = `${loc.xPct}%`;
      node.style.top = `${loc.yPct}%`;

      const travelCost = !isCurrent && loc.playable
        ? (this.callbacks.getTravelCost?.(this.currentMapId, loc.mapId) ?? { hours: 1, stamina: 6 })
        : { hours: 0, stamina: 0 };
      const enterLabel = !loc.playable
        ? 'Chưa mở'
        : isCurrent
          ? 'Đang ở đây'
          : !canUseOverworldTravel
            ? 'Ra ngoài trước'
            : travelCost.stamina > 0
              ? `Tiến vào (-${travelCost.stamina} TL · ${travelCost.hours}h)`
              : `Tiến vào (${travelCost.hours}h)`;

      const iconSrc = `./assets/overworld/icons/${loc.iconType || 'IconType_1'}.png`;
      node.innerHTML = `
        <button type="button" class="ow-loc-hit" title="${tempLabel || loc.fullName}">
          ${loc.buildingSprite ? `<img class="ow-bldg" src="${loc.buildingSprite}" alt="" />` : ''}
          <img class="ow-diamond" src="${iconSrc}" alt="" />
          <span class="ow-crimson-banner">${loc.name}</span>
          ${tempLabel ? `<em class="ow-temp-badge">Nhiệm vụ</em>` : ''}
        </button>
        <div class="ow-stand-tag">
          <button type="button" class="ow-enter-btn" ${loc.playable ? '' : 'disabled'}>${enterLabel}</button>
        </div>
      `;

      node.querySelector('.ow-loc-hit')?.addEventListener('click', () => {
        this.selectedLocId = loc.mapId;
        this.renderPreview(loc.mapId);
        this.walker.walkTo(loc);
      });

      node.querySelector('.ow-enter-btn')?.addEventListener('click', (e) => {
        e.stopPropagation();
        if (!loc.playable || !node.classList.contains('nearby')) return;
        if (isCurrent) {
          this.close();
          return;
        }
        if (!canUseOverworldTravel) {
          const exitDoors = (this.routes[this.currentMapId] ?? []).filter((d) => d[2] !== '0');
          if (exitDoors.length > 0) {
            const firstExit = exitDoors[0];
            const exitName = this.mapsIndex.find((m) => m.id === firstExit[2])?.name ?? `Map ${firstExit[2]}`;
            this.routeInfo.textContent = `🚪 Đang ở trong phòng (#${this.currentMapId}). Hãy đi ra cửa tới ${exitName} (mục "Cổng tại bản đồ hiện tại") trước khi lên đường tới ${loc.name}!`;
          } else {
            this.routeInfo.textContent = `🚪 Không thể khởi hành trực tiếp từ bên trong (#${this.currentMapId}). Hãy đi ra cổng thoát bên ngoài trước!`;
          }
          return;
        }
        this.close();
        if (loc.mapId === '600') {
          if (this.callbacks.onOpenPagoda) this.callbacks.onOpenPagoda();
          else this.callbacks.onTravel('600', region.id, travelCost);
          return;
        }
        this.callbacks.onTravel(loc.mapId, this.currentMapId, travelCost);
      });

      node.dataset.place = loc.mapId;
      node.classList.toggle('west-edge',loc.xPct < 15);
      node.classList.toggle('east-edge',loc.xPct > 85);
      node.classList.toggle('south-edge',loc.yPct > 85);
      layer.appendChild(node);
    }
    locs.forEach(addPin);
    const candidates = allRegionLocs.filter(l => l.playable && !locs.includes(l)
      && !this.callbacks.isMapLocked?.(l.mapId, l.name));
    this.walker.mount(layer, region.id, this.currentMapId, locs, this.callbacks.getHeroPortrait(), id => {
      layer.querySelectorAll<HTMLElement>('.ow-loc').forEach(node => {
        node.classList.toggle('nearby',node.dataset.place===id);
        node.classList.toggle('selected',node.dataset.place===id);
      });
      if (id) {
        this.selectedLocId=id;
        this.renderPreview(id);
      }
    }, (position, approached) => {
      if (!canUseOverworldTravel || !this.isRegionOpen) return;
      for (const loc of candidates) {
        if (locs.includes(loc)) continue;
        const distance = Math.hypot(loc.xPct - position.xPct, loc.yPct - position.yPct);
        if (distance > 10) approached.delete(loc.mapId);
        if (distance > 7 || approached.has(loc.mapId)) continue;
        approached.add(loc.mapId);
        if (!discovery.tryDiscover(loc.mapId, region.id)) continue;
        locs.push(loc);
        addPin(loc);
        const caption = this.stageEl.querySelector('.ow-region-caption strong');
        if (caption) caption.textContent = `${region.name} · Đã mở ${locs.length}/${allRegionLocs.length} địa điểm`;
        this.callbacks.onDiscover?.(loc.name);
      }
    });
  }

  /**
   * TIER 2: Colored Illustrated Area Minimap with Named Location Pins (User's Image 2 in Color!)
   */
  private renderColoredAreaMinimap(): void {
    const discovery = this.callbacks.getDiscovery();
    const owningCurrent = this.resolveOwningAreaMapId(this.currentMapId);
    const areaIds = Object.keys(this.areaMinimaps.areas).filter(
      (id) =>
        (this.areaMinimaps.areas[id]?.pins?.length ?? 0) >= 2 &&
        this.areaMinimaps.hdImages[id] &&
        discovery.isLocationVisible(id, owningCurrent ?? this.currentMapId),
    );
    const activeId =
      this.areaMinimaps.areas[this.activeAreaMapId] && areaIds.includes(this.activeAreaMapId)
        ? this.activeAreaMapId
        : (owningCurrent && this.areaMinimaps.areas[owningCurrent] ? owningCurrent : (areaIds[0] ?? '1100'));

    const areaDef = this.areaMinimaps.areas[activeId];
    const hdBg = this.areaMinimaps.hdImages[activeId];
    const colorBg = this.colorMinimaps[activeId];
    const bgSrc = hdBg || colorBg || this.thumbnails[activeId] || './assets/overworld/region_1000.png';
    const entry = this.mapsIndex.find((m) => m.id === activeId);
    const isLiterallyOnAreaMap = activeId === this.currentMapId;
    const isInsideOwningRoom = !isLiterallyOnAreaMap && activeId === owningCurrent;
    const heroPos = isLiterallyOnAreaMap ? this.callbacks.getHeroNormalizedPos() : null;
    const heroPortrait = getPortraitUrl(this.callbacks.getHeroPortrait());

    // Build clickable location pins: prefer exact Unity area pins, else synthesize from gateways
    const pins = areaDef?.pins ?? [];
    const currentMapDoors = this.routes[this.currentMapId] ?? [];
    const areaDisplayName = (entry?.name ?? `Khu vực ${activeId}`).replace(/\s*\(\d+\)\s*$/, '');

    this.stageEl.innerHTML = `
      <div class="ow-region-bar" id="area-select-bar">
        <button type="button" class="btn btn-sm ow-smart-jump" id="area-jump-region">← Ra bản đồ khu vực lớn</button>
        ${areaIds
          .map((id) => {
            const nm = (this.mapsIndex.find((m) => m.id === id)?.name ?? id).replace(/\s*\(\d+\)\s*$/, '');
            return `<button type="button" class="btn btn-sm ${id === activeId ? 'active' : ''}" data-aid="${id}">${nm}</button>`;
          })
          .join('')}
      </div>
      <div class="area-map-frame">
        <img class="area-map-img ${hdBg ? 'hd-colored' : ''}" src="${bgSrc}" alt="${entry?.name ?? activeId}" />
        ${colorBg && hdBg ? `<div class="area-color-inset" title="Ảnh màu toàn cảnh thực tế"><img src="${colorBg}" alt="" /><span>Bản màu thực cảnh</span></div>` : ''}
        <div class="area-map-badge" id="area-map-badge">${entry?.name ?? `Khu vực ${activeId}`} · ${pins.length} địa điểm</div>
        <div class="area-pins-layer" id="area-pins-layer"></div>
      </div>
    `;

    this.stageEl.querySelector('#area-jump-region')?.addEventListener('click', () => {
      this.mode = 'region';
      this.activeRegionId = this.findRegionForMap(activeId);
      this.renderAll();
    });

    this.stageEl.querySelectorAll<HTMLButtonElement>('#area-select-bar button[data-aid]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.activeAreaMapId = btn.dataset.aid!;
        this.renderAll();
      });
    });

    const layer = this.stageEl.querySelector('#area-pins-layer')!;
    const badgeEl = this.stageEl.querySelector('#area-map-badge');

    // Render every named location pin on the colored area minimap (skipping locked secret rooms!)
    for (const pin of pins) {
      if (pin.targetMapId && this.callbacks.isMapLocked?.(pin.targetMapId, pin.label)) continue;
      const btn = document.createElement('button');
      btn.type = 'button';
      const isGate = /cửa|cổng|địa khu|miệng|xe ngựa/i.test(pin.label);
      const isShop = /khách sạn|tiệm|phường|hiệu|chợ|bách hóa|tửu|lầu|trai|các/i.test(pin.label);
      const kind = isGate ? 'gate' : isShop ? 'shop' : 'place';
      btn.className = `area-pin kind-${kind}`;
      btn.style.left = `${pin.xPct}%`;
      btn.style.top = `${pin.yPct}%`;
      btn.innerHTML = `<span class="area-pin-dot"></span><span class="area-pin-txt">${pin.label}</span>`;

      const directDoorOnCurrent = isLiterallyOnAreaMap && pin.targetMapId
        ? currentMapDoors.find((d) => d[2] === pin.targetMapId)
        : undefined;
      const overworldExitDoor = isLiterallyOnAreaMap && isGate
        ? currentMapDoors.find((d) => /^100[0-7]$/.test(d[2]))
        : undefined;

      btn.title = directDoorOnCurrent || overworldExitDoor
        ? `Đi bộ tới ${pin.label}`
        : `${pin.label} (Xem chỉ dẫn địa điểm)`;

      btn.addEventListener('click', () => {
        if (isLiterallyOnAreaMap) {
          if (pin.targetMapId === '600') {
            const pagodaDoor = currentMapDoors.find((d) => d[2] === '600');
            if (pagodaDoor) {
              this.close();
              this.callbacks.onWalkToGate(pagodaDoor[0], pagodaDoor[1]);
              return;
            }
          }
          if (directDoorOnCurrent) {
            this.close();
            this.callbacks.onWalkToGate(directDoorOnCurrent[0], directDoorOnCurrent[1]);
            return;
          }
          if (overworldExitDoor) {
            this.close();
            this.callbacks.onWalkToGate(overworldExitDoor[0], overworldExitDoor[1]);
            return;
          }
          // Non-door landmark (e.g. Vườn rau, Chợ, Tâm Hồ) or unconnected pin: show guidance only, NEVER teleport
          if (pin.targetMapId) this.renderPreview(pin.targetMapId);
          const msg = `📍 ${pin.label}: Địa điểm nằm trong ${areaDisplayName} — hãy di chuyển tới vị trí đánh dấu trên bản đồ.`;
          this.routeInfo.textContent = msg;
          if (badgeEl) badgeEl.textContent = msg;
          return;
        }

        // Hero is inside an interior room (1301, 1104, etc.) or viewing a remote area minimap:
        // NEVER teleport directly into buildings or across unconnected locations!
        if (pin.targetMapId) this.renderPreview(pin.targetMapId);

        let guideMsg: string;
        if (pin.targetMapId && pin.targetMapId === this.currentMapId) {
          guideMsg = `📍 Bạn đang đứng bên trong ${pin.label} (#${this.currentMapId}).`;
        } else if (isInsideOwningRoom) {
          const exitToHub = currentMapDoors.find((d) => d[2] === activeId);
          if (exitToHub && isGate) {
            this.close();
            this.callbacks.onWalkToGate(exitToHub[0], exitToHub[1]);
            return;
          }
          guideMsg = exitToHub
            ? `🚪 Bạn đang ở trong phòng (#${this.currentMapId}). Hãy đi ra cửa về ${areaDisplayName} trước khi tới ${pin.label}.`
            : `🚪 Bạn đang ở trong phòng (#${this.currentMapId}). Hãy quay lại ${areaDisplayName} qua cổng thoát trước khi tới ${pin.label}.`;
        } else {
          const curName = this.mapsIndex.find((m) => m.id === this.currentMapId)?.name ?? `#${this.currentMapId}`;
          guideMsg = `🧭 Chỉ dẫn: ${pin.label} thuộc ${areaDisplayName}. Bạn đang ở ${curName} — hãy đi ra cổng thoát để tới ${areaDisplayName} trước.`;
        }
        this.routeInfo.textContent = guideMsg;
        if (badgeEl) badgeEl.textContent = guideMsg;
      });

      layer.appendChild(btn);
    }

    // Live hero marker when inspecting current map!
    if (heroPos) {
      const marker = document.createElement('div');
      marker.className = 'area-hero-marker';
      marker.style.left = `${heroPos.xPct}%`;
      marker.style.top = `${heroPos.yPct}%`;
      marker.title = 'Vị trí hiện tại của bạn';
      marker.innerHTML = `<img src="${heroPortrait}" alt="Bạn" /><span>Bạn</span>`;
      layer.appendChild(marker);
    }
  }

  /**
   * TIER 3: Full Ink-and-Wash Continent Overview (bg_3.jpg) to jump between all 8 Regions
   */
  private renderContinent(): void {
    const discovery = this.callbacks.getDiscovery();
    const enabledRegions = this.regions.filter((r) => !r.dlc || this.callbacks.isDlcEnabled(r.dlc));
    this.stageEl.innerHTML = `
      <div class="ow-canvas-frame continent">
        <img class="ow-bg-img" src="./assets/overworld/continent.jpg" alt="Thiên Hạ Đại Lục" />
        <div class="ow-pins-layer" id="continent-pins-layer"></div>
      </div>
    `;
    const layer = this.stageEl.querySelector('#continent-pins-layer')!;
    for (const r of enabledRegions) {
      const unlocked = discovery.isRegionUnlocked(r.id);
      const visLocs = r.locations.filter(
        (l) => (!l.dlc || this.callbacks.isDlcEnabled(l.dlc)) && discovery.isLocationVisible(l.mapId, this.currentMapId),
      );
      const active = r.id === this.activeRegionId;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.disabled = !unlocked;
      btn.className = `continent-pin ${active ? 'current' : ''} ${r.dlc ? 'dlc' : ''} ${unlocked ? '' : 'locked'}`;
      btn.style.left = `${r.continentX}%`;
      btn.style.top = `${r.continentY}%`;
      btn.innerHTML = unlocked
        ? `<strong>${r.name}</strong><small>${visLocs.length}/${r.locations.length} địa điểm đã mở</small>`
        : `<strong>🔒 ${r.name}</strong><small>Chưa tới giai đoạn</small>`;
      btn.addEventListener('click', () => {
        if (!unlocked) return;
        this.activeRegionId = r.id;
        this.selectedLocId = visLocs[0]?.mapId ?? r.locations[0]?.mapId ?? this.currentMapId;
        this.mode = 'region';
        this.renderAll();
      });
      layer.appendChild(btn);
    }
  }

  private renderPreview(mapId: string): void {
    if (!this.previewBox) return;
    const entry = this.mapsIndex.find((m) => m.id === mapId);
    const colorThumb = this.colorMinimaps[mapId];
    const hdThumb = this.areaMinimaps.hdImages[mapId];
    const thumb = colorThumb || hdThumb || this.thumbnails[mapId];
    const fowNote = this.callbacks.getFowSummary?.(mapId);
    const displayName = mapId === '600' ? 'Thông Thiên Tháp' : (entry?.name ?? `Bản đồ ${mapId}`);
    this.previewBox.innerHTML = thumb
      ? `<img src="${thumb}" alt="${displayName}" class="orig-map-thumb"><strong>${displayName}</strong>${fowNote ? `<small class="r-muted">${fowNote}</small>` : ''}`
      : `<strong>${displayName}</strong><small class="r-muted">Mã cảnh #${mapId}${fowNote ? ` · ${fowNote}` : ''}</small>`;
  }

  private renderCurrentGates(): void {
    this.gateList.replaceChildren();
    const doors = this.routes[this.currentMapId] ?? [];
    const seen = new Set<string>();
    const exported = new Set(this.mapsIndex.map((m) => m.id));

    for (const [a, b, target] of doors) {
      if (target === '0' || seen.has(target)) continue;
      const entry = this.mapsIndex.find((m) => m.id === target);
      if (this.callbacks.isMapLocked?.(target, entry?.name)) continue;
      seen.add(target);
      const isOverworld = this.regions.some((r) => r.id === target);
      const btn = document.createElement('button');
      btn.className = 'wm-gate-btn';
      const reg = this.regions.find((r) => r.id === target);
      const label = reg ? `${reg.name} (Khu vực lớn)` : (entry ? entry.name : `Map ${target}`);
      const status = isOverworld ? '★ Ra ngoài' : exported.has(target) ? '● Sẵn sàng' : '○ Chưa mở';
      btn.innerHTML = `<span>→ ${label} <small>(${a}, ${b})</small></span><small>${status}</small>`;
      btn.addEventListener('mouseenter', () => this.renderPreview(target));
      btn.addEventListener('click', () => {
        this.close();
        if (target === '600') {
          if (this.callbacks.onOpenPagoda) this.callbacks.onOpenPagoda();
          else this.callbacks.onTravel('600', this.currentMapId);
          return;
        }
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
    this.renderPreview(target);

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
      const names = new Map(this.mapsIndex.map((m) => [m.id, m.name]));
      this.routeInfo.textContent = `Tuyến cửa (${found.length - 1} chặng): ${found.map((id) => names.get(id) ?? id).join(' → ')}`;
    } else {
      this.routeInfo.textContent = 'Không tìm thấy tuyến cửa trực tiếp. Bạn có thể chọn trực tiếp trên Bản đồ Khu vực lớn.';
    }
  }
}

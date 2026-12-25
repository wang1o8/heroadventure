import { Assets, Container, Graphics, Sprite, Text, TextStyle, Texture } from 'pixi.js';
import type { CollisionGrid } from '../core/collision';
import { gridToWorld, worldToGrid } from '../core/isoMath';
import type { MapData } from '../types';

export type InteractableKind =
  | 'sleep'
  | 'mine'
  | 'chop'
  | 'herb'
  | 'fish'
  | 'bug'
  | 'chest'
  | 'pickup'
  | 'offering'
  | 'altar'
  | 'mechanism'
  | 'well'
  | 'craft_station'
  | 'bounty_board';

export type GatheringKind = 'mine' | 'chop' | 'herb' | 'fish' | 'bug';

export interface WorldInteractable {
  id: string;
  kind: InteractableKind;
  label: string;
  skillId?: string;
  staminaCost: number;
  hoursCost: number;
  lockLevel?: number;
  rewardSilver: number;
  rewardItemName: string;
  unlockSecretFlag?: string;
  unlockSecretName?: string;
  /** Target city mapId for Yamen bounty_board nodes */
  bountyCityMapId?: string;
  /** Walkable tile where Hero stands to interact */
  a: number;
  b: number;
  /** Exact visual world coordinates (px) where the prop / marker renders */
  x: number;
  y: number;
  consumed: boolean;
  container: Container;
  ring: Graphics;
  propSprite?: Sprite;
  openSpriteUrl?: string;
  labelText?: Text;
  diamond?: Graphics;
}

const KIND_META: Record<
  InteractableKind,
  {
    icon: string;
    label: string;
    color: number;
    skillId?: string;
    stamina: number;
    hours: number;
    silver: number;
    drop: string;
  }
> = {
  sleep: { icon: '🛏', label: 'Giường / Nghỉ ngơi', color: 0x82c7ff, stamina: 0, hours: 0, silver: 0, drop: '' },
  mine: { icon: '⛏', label: 'Mỏ khoáng thạch', color: 0xf4c762, skillId: 'ls_mine', stamina: 6, hours: 1, silver: 22, drop: 'Thiết Khoáng Thạch' },
  chop: { icon: '🪓', label: 'Cây cổ thụ (Đốn củi)', color: 0x99d977, skillId: 'ls_wood', stamina: 6, hours: 1, silver: 18, drop: 'Gỗ Tùng Khô' },
  herb: { icon: '🌿', label: 'Thảo dược dã ngoại', color: 0x6ce3a6, skillId: 'ls_herb', stamina: 5, hours: 1, silver: 20, drop: 'Hoàng Kỳ Thảo' },
  fish: { icon: '🎣', label: 'Điểm câu cá', color: 0x6cc9f5, skillId: 'ls_fish', stamina: 6, hours: 1, silver: 24, drop: 'Cá Chép Sông' },
  bug: { icon: '🦗', label: 'Bụi cỏ (Bắt côn trùng)', color: 0xd5a9ff, skillId: 'ls_bug', stamina: 5, hours: 1, silver: 20, drop: 'Kim Giáp Trùng' },
  chest: { icon: '🧰', label: 'Rương kho báu', color: 0xffd566, skillId: 'ls_mechanism', stamina: 4, hours: 1, silver: 120, drop: 'Hành Nang Bí Bảo' },
  pickup: { icon: '🎒', label: 'Nhặt vật phẩm', color: 0xffe28a, stamina: 0, hours: 0, silver: 15, drop: 'Quả Mọng Rừng' },
  offering: { icon: '🍡', label: 'Nhặt đồ cúng bàn thờ', color: 0xffb36b, stamina: 0, hours: 0, silver: 10, drop: 'Màn Thầu Cúng' },
  altar: { icon: '🙏', label: 'Thắp hương · Bái lạy', color: 0xffd07a, stamina: 0, hours: 0, silver: 0, drop: '' },
  mechanism: { icon: '⚙', label: 'Cơ quan mật thất', color: 0xff9e54, skillId: 'ls_mechanism', stamina: 2, hours: 0, silver: 0, drop: '' },
  well: { icon: '💧', label: 'Giếng nước mát', color: 0x76d6ff, stamina: 0, hours: 0, silver: 0, drop: '' },
  craft_station: { icon: '⚒', label: 'Lò rèn / Chế tạo', color: 0xffae66, stamina: 0, hours: 0, silver: 0, drop: '' },
  bounty_board: { icon: '📜', label: 'Bảng Treo Thưởng Nha Môn', color: 0xf6c768, stamina: 0, hours: 0, silver: 0, drop: '' },
};

const TAG_STYLE = new TextStyle({
  fontFamily: 'Segoe UI, system-ui, sans-serif',
  fontSize: 11,
  fontWeight: '700',
  fill: 0xfff3cc,
  stroke: { color: 0x160f09, width: 3 },
});

interface CuratedSpec {
  kind: InteractableKind;
  label: string;
  lockLevel?: number;
  /** Exact grid coord (a, b) if absolute, or offset from spawn if relative */
  absA?: number;
  absB?: number;
  offsetA?: number;
  offsetB?: number;
  spriteUrl?: string;
  openSpriteUrl?: string;
  dropName?: string;
  silver?: number;
  unlockSecretFlag?: string;
  unlockSecretName?: string;
  bountyCityMapId?: string;
}

/** Curated authentic chests, ground pickups, altar offerings, bounty boards & secret mechanisms on iconic maps */
const CURATED_NODES: Record<string, CuratedSpec[]> = {
  '1301': [
    {
      kind: 'sleep',
      label: 'Ổ rơm · Nghỉ ngơi',
      absA: 3,
      absB: 7,
    },
    {
      kind: 'chest',
      label: 'Rương Gỗ Phá Miếu',
      lockLevel: 1,
      absA: 5,
      absB: 1,
      spriteUrl: './assets/props/chest_wood.png',
      openSpriteUrl: './assets/props/chest_wood_open.png',
      dropName: 'Hành Nang Phá Miếu',
      silver: 88,
    },
    {
      kind: 'offering',
      label: 'Nhặt lễ vật cúng',
      absA: 7,
      absB: 3,
      spriteUrl: './assets/props/prop_incense.png',
      dropName: 'Bát Vỡ & Màn Thầu Cúng',
      silver: 18,
    },
    {
      kind: 'pickup',
      label: 'Nhặt Bó củi khô',
      absA: 2,
      absB: 5,
      spriteUrl: './assets/props/pickup_wood.png',
      dropName: 'Củi Khô Phá Miếu',
      silver: 12,
    },
    {
      kind: 'pickup',
      label: 'Nhặt Túi hành trang',
      absA: 3,
      absB: 2,
      spriteUrl: './assets/props/pickup_sack.png',
      dropName: 'Túi Bạc & Thuốc Cầm Máu',
      silver: 45,
    },
  ],
  '1302': [
    {
      kind: 'chest',
      label: 'Rương Vàng Mật Thất Miếu Hoang',
      lockLevel: 2,
      offsetA: 2,
      offsetB: -2,
      spriteUrl: './assets/props/chest_gold.png',
      openSpriteUrl: './assets/props/chest_gold_open.png',
      dropName: 'Bí Tịch Cổ Phá Miếu',
      silver: 360,
    },
    {
      kind: 'pickup',
      label: 'Nhặt Túi báu mật thất',
      offsetA: -1,
      offsetB: -2,
      spriteUrl: './assets/props/pickup_sack.png',
      dropName: 'Linh Chi Khô',
      silver: 120,
    },
  ],
  '1400': [
    {
      kind: 'chest',
      label: 'Rương Sắt Mê Tung Lâm',
      lockLevel: 2,
      offsetA: 4,
      offsetB: 2,
      spriteUrl: './assets/props/chest_iron.png',
      openSpriteUrl: './assets/props/chest_iron_open.png',
      dropName: 'Thiết Hộp Bí Dược',
      silver: 165,
    },
    {
      kind: 'pickup',
      label: 'Nhặt Quả mọng rừng',
      offsetA: 2,
      offsetB: -2,
      spriteUrl: './assets/props/prop_herb.png',
      dropName: 'Quả Mọng Rừng',
      silver: 10,
    },
    {
      kind: 'pickup',
      label: 'Nhặt Quả mọng dại',
      offsetA: 7,
      offsetB: 4,
      spriteUrl: './assets/props/prop_herb.png',
      dropName: 'Quả Mọng Rừng',
      silver: 10,
    },
    {
      kind: 'pickup',
      label: 'Nhặt Hành nang thợ săn rơi',
      offsetA: 5,
      offsetB: -4,
      spriteUrl: './assets/props/pickup_sack.png',
      dropName: 'Hành Nang Thợ Săn',
      silver: 60,
    },
  ],
  '1100': [
    {
      kind: 'chest',
      label: 'Rương Cũ Vô Danh Thôn',
      lockLevel: 1,
      offsetA: 5,
      offsetB: -3,
      spriteUrl: './assets/props/chest_wood.png',
      openSpriteUrl: './assets/props/chest_wood_open.png',
      dropName: 'Hành Nang Thôn Dân',
      silver: 95,
    },
    {
      kind: 'pickup',
      label: 'Nhặt Túi dược thảo',
      offsetA: 3,
      offsetB: 2,
      spriteUrl: './assets/props/pickup_sack.png',
      dropName: 'Thảo Dược Thôn Quê',
      silver: 25,
    },
    {
      kind: 'craft_station',
      label: 'Lò Rèn Vương Đại Chùy',
      offsetA: -3,
      offsetB: 3,
      spriteUrl: './assets/props/prop_forge.png',
    },
    {
      kind: 'fish',
      label: 'Bờ Suối Câu Cá',
      offsetA: -5,
      offsetB: -3,
    },
  ],
  '1101': [
    {
      kind: 'mechanism',
      label: 'Cơ quan sau giá sách Trưởng Thôn',
      offsetA: 3,
      offsetB: 1,
      unlockSecretFlag: 'secret_1102_open',
      unlockSecretName: 'Nhà trưởng thôn · Mật thất (1102)',
    },
  ],
  '1200': [
    {
      kind: 'chest',
      label: 'Rương Chiến Lợi Phẩm Thanh Phong Trại',
      lockLevel: 2,
      offsetA: 5,
      offsetB: 2,
      spriteUrl: './assets/props/chest_iron.png',
      openSpriteUrl: './assets/props/chest_iron_open.png',
      dropName: 'Ngân Lượng Sơn Tặc',
      silver: 220,
    },
    {
      kind: 'pickup',
      label: 'Nhặt Bao lương thảo sơn tặc',
      offsetA: 3,
      offsetB: -2,
      spriteUrl: './assets/props/pickup_sack.png',
      dropName: 'Thịt Khô & Rượu Nếp',
      silver: 40,
    },
  ],
  '20100': [
    {
      kind: 'bounty_board',
      label: 'Bảng Treo Thưởng Nha Môn Sở Tương',
      offsetA: 2,
      offsetB: 2,
      bountyCityMapId: '20100',
    },
    {
      kind: 'chest',
      label: 'Rương Đồng Sở Tương',
      lockLevel: 2,
      offsetA: 4,
      offsetB: -3,
      spriteUrl: './assets/props/chest_iron.png',
      openSpriteUrl: './assets/props/chest_iron_open.png',
      silver: 180,
    },
  ],
  '20200': [
    {
      kind: 'bounty_board',
      label: 'Bảng Treo Thưởng Nha Môn Đại Lương',
      offsetA: 2,
      offsetB: 2,
      bountyCityMapId: '20200',
    },
    {
      kind: 'chest',
      label: 'Rương Bạc Đại Lương',
      lockLevel: 2,
      offsetA: 4,
      offsetB: -3,
      spriteUrl: './assets/props/chest_iron.png',
      openSpriteUrl: './assets/props/chest_iron_open.png',
      silver: 210,
    },
  ],
  '20300': [
    {
      kind: 'bounty_board',
      label: 'Bảng Treo Thưởng Nha Môn Lâm An',
      offsetA: 2,
      offsetB: 2,
      bountyCityMapId: '20300',
    },
    {
      kind: 'chest',
      label: 'Rương Vàng Lâm An',
      lockLevel: 3,
      offsetA: 4,
      offsetB: -3,
      spriteUrl: './assets/props/chest_gold.png',
      openSpriteUrl: './assets/props/chest_gold_open.png',
      silver: 320,
    },
  ],
};

export interface WorldInteractableHooks {
  onOpenBountyBoard?: (cityMapId: string, node: WorldInteractable) => void;
  onOpenGathering?: (kind: GatheringKind, node: WorldInteractable) => void;
}

export class WorldInteractables {
  readonly nodes: WorldInteractable[] = [];
  nearest: WorldInteractable | null = null;
  readonly openedChests = new Set<string>();
  readonly gatheredToday = new Set<string>();
  private lastDay = 1;
  private hooks: WorldInteractableHooks = {};

  setHooks(hooks: WorldInteractableHooks): void {
    this.hooks = { ...this.hooks, ...hooks };
  }

  isGatheringKind(kind: InteractableKind): kind is GatheringKind {
    return kind === 'mine' || kind === 'chop' || kind === 'herb' || kind === 'fish' || kind === 'bug';
  }

  isBountyBoardKind(kind: InteractableKind): boolean {
    return kind === 'bounty_board';
  }

  getBountyBoardNodes(): WorldInteractable[] {
    return this.nodes.filter((n) => n.kind === 'bounty_board');
  }

  getGatheringNodes(): WorldInteractable[] {
    return this.nodes.filter((n) => this.isGatheringKind(n.kind) && !n.consumed);
  }

  dispatchInteractHook(node: WorldInteractable, mapId?: string): boolean {
    if (node.kind === 'bounty_board' && this.hooks.onOpenBountyBoard) {
      this.hooks.onOpenBountyBoard(node.bountyCityMapId || mapId || '20100', node);
      return true;
    }
    if (this.isGatheringKind(node.kind) && this.hooks.onOpenGathering) {
      this.hooks.onOpenGathering(node.kind, node);
      return true;
    }
    return false;
  }

  clear(entityLayer: Container): void {
    for (const n of this.nodes) {
      entityLayer.removeChild(n.container);
      n.container.destroy({ children: true });
    }
    this.nodes.length = 0;
    this.nearest = null;
  }

  onDayChanged(day: number): void {
    if (day !== this.lastDay) {
      this.lastDay = day;
      this.gatheredToday.clear();
      for (const n of this.nodes) {
        if (n.kind !== 'chest' && n.kind !== 'mechanism' && n.kind !== 'bounty_board') {
          n.consumed = false;
          n.container.visible = true;
        }
      }
    }
  }

  private attachPropSprite(
    container: Container,
    url: string,
    maxW: number,
    maxH: number,
    yOffset = 2,
  ): Sprite {
    const sp = new Sprite(Texture.EMPTY);
    sp.anchor.set(0.5, 0.88);
    sp.position.set(0, yOffset);
    container.addChildAt(sp, 1);
    void Assets.load(url)
      .then((tex) => {
        if (sp.destroyed) return;
        const t = tex as Texture;
        t.source.scaleMode = 'nearest';
        sp.texture = t;
        const sc = Math.min(maxW / Math.max(1, t.width), maxH / Math.max(1, t.height), 1);
        sp.scale.set(sc);
      })
      .catch(() => {});
    return sp;
  }

  populateForMap(
    mapData: MapData,
    collision: CollisionGrid,
    entityLayer: Container,
    spawnA: number,
    spawnB: number,
  ): void {
    this.clear(entityLayer);
    const kindCounts: Record<InteractableKind, number> = {
      sleep: 0,
      mine: 0,
      chop: 0,
      herb: 0,
      fish: 0,
      bug: 0,
      chest: 0,
      pickup: 0,
      offering: 0,
      altar: 0,
      mechanism: 0,
      well: 0,
      craft_station: 0,
      bounty_board: 0,
    };
    const kindMax: Record<InteractableKind, number> = {
      sleep: 3,
      mine: 4,
      chop: 4,
      herb: 4,
      fish: 3,
      bug: 3,
      chest: 3,
      pickup: 5,
      offering: 2,
      altar: 2,
      mechanism: 2,
      well: 2,
      craft_station: 2,
      bounty_board: 2,
    };
    const placed: Array<{ x: number; y: number }> = [];

    const tryAdd = (opts: {
      kind: InteractableKind;
      visualX?: number;
      visualY?: number;
      rawA: number;
      rawB: number;
      customLabel?: string;
      lockLevel?: number;
      spriteUrl?: string;
      openSpriteUrl?: string;
      dropName?: string;
      silver?: number;
      unlockSecretFlag?: string;
      unlockSecretName?: string;
      bountyCityMapId?: string;
    }) => {
      const { kind } = opts;
      if (kindCounts[kind] >= kindMax[kind]) return;
      const [sa, sb] = collision.findNearestWalkable(Math.round(opts.rawA), Math.round(opts.rawB));
      const [standX, standY] = gridToWorld(sa, sb);
      const wx = opts.visualX ?? standX;
      const wy = opts.visualY ?? standY;

      if (placed.some((p) => (p.x - wx) ** 2 + (p.y - wy) ** 2 < 46 * 46)) return;
      placed.push({ x: wx, y: wy });
      kindCounts[kind]++;

      const id = `${mapData.id}_${kind}_${kindCounts[kind]}`;
      const isOpenedChest = kind === 'chest' && this.openedChests.has(id);
      const consumed = kind === 'chest' ? isOpenedChest : this.gatheredToday.has(id);
      const meta = KIND_META[kind];

      const container = new Container();
      container.position.set(wx, wy);
      container.zIndex = kind === 'altar' ? wy * 100 + 8500 : wy * 100 + (kind === 'offering' ? 40 : 4);
      container.visible = !consumed || isOpenedChest;

      const ring = new Graphics();
      ring
        .ellipse(0, 0, 18, 8.5)
        .fill({ color: meta.color, alpha: 0.14 })
        .stroke({ color: meta.color, width: 1.8, alpha: 0.85 });
      if (isOpenedChest) ring.visible = false;
      container.addChild(ring);

      let propSprite: Sprite | undefined;
      if (opts.spriteUrl) {
        const useUrl = isOpenedChest && opts.openSpriteUrl ? opts.openSpriteUrl : opts.spriteUrl;
        const maxW = kind === 'chest' ? 54 : kind === 'pickup' || kind === 'offering' ? 30 : 44;
        const maxH = kind === 'chest' ? 52 : kind === 'pickup' || kind === 'offering' ? 30 : 44;
        propSprite = this.attachPropSprite(container, useUrl, maxW, maxH, kind === 'chest' ? 6 : 2);
      }

      const diamondY = opts.spriteUrl ? (kind === 'chest' ? -46 : -34) : -30;
      const diamond = new Graphics();
      diamond
        .moveTo(0, diamondY - 8)
        .lineTo(6, diamondY)
        .lineTo(0, diamondY + 8)
        .lineTo(-6, diamondY)
        .closePath()
        .fill({ color: meta.color })
        .stroke({ color: 0x1b120b, width: 1.4 });
      if (isOpenedChest) diamond.visible = false;

      const lockTxt = kind === 'chest' && (opts.lockLevel ?? 0) > 0 ? ` (Khóa Lv.${opts.lockLevel})` : '';
      const labelStr = isOpenedChest
        ? `${meta.icon} ${opts.customLabel || meta.label} (Đã mở)`
        : `${meta.icon} ${opts.customLabel || meta.label}${lockTxt}`;
      const labelText = new Text({ text: labelStr, style: TAG_STYLE, resolution: 3 });
      labelText.anchor.set(0.5, 1);
      labelText.scale.set(0.75);
      labelText.position.set(0, diamondY - 11);
      if (isOpenedChest) labelText.alpha = 0.55;

      container.addChild(diamond, labelText);
      entityLayer.addChild(container);

      this.nodes.push({
        id,
        kind,
        label: opts.customLabel || meta.label,
        skillId: meta.skillId,
        staminaCost: meta.stamina,
        hoursCost: meta.hours,
        lockLevel: opts.lockLevel ?? (kind === 'chest' ? 1 : 0),
        rewardSilver: opts.silver ?? meta.silver,
        rewardItemName: opts.dropName ?? meta.drop,
        unlockSecretFlag: opts.unlockSecretFlag,
        unlockSecretName: opts.unlockSecretName,
        bountyCityMapId: opts.bountyCityMapId,
        a: sa,
        b: sb,
        x: wx,
        y: wy,
        consumed,
        container,
        ring,
        propSprite,
        openSpriteUrl: opts.openSpriteUrl,
        labelText,
        diamond,
      });
    };

    const refs = mapData.refs;
    for (const row of mapData.rows) {
      const ref = refs[row[0]];
      if (!ref) continue;
      const sn = String(ref[1] || '').toLowerCase();
      let kind: InteractableKind | null = null;
      let customLabel: string | undefined;
      let unlockSecretFlag: string | undefined;
      let unlockSecretName: string | undefined;
      let bountyCityMapId: string | undefined;

      if ((/(^|[^o])chuang\d|bed|caodui|mattress/.test(sn)) && !sn.includes('pochuang')) {
        kind = 'sleep';
        customLabel = 'Giường · Nghỉ ngơi';
      } else if (/foxiang/.test(sn)) {
        kind = 'altar';
        if (mapData.id === '1301') {
          customLabel = 'Bái Tượng Thổ Địa (Cơ quan)';
          unlockSecretFlag = 'secret_1302_open';
          unlockSecretName = 'Miếu hoang · Mật thất (1302)';
        } else {
          customLabel = 'Tượng Thần · Bái lạy';
        }
      } else if (/xianglu/.test(sn) && mapData.id !== '1301') {
        kind = 'altar';
        customLabel = 'Lư hương · Thắp hương';
      } else if (/shuijing/.test(sn)) {
        kind = 'well';
        customLabel = 'Giếng nước · Uống nước';
      } else if (/datielu|zaotai|liandanlu/.test(sn)) {
        kind = 'craft_station';
        customLabel = sn.includes('zaotai') ? 'Bếp nấu ăn' : sn.includes('liandan') ? 'Lò luyện đan' : 'Lò rèn vũ khí';
      } else if (/baoxiang|xiangzi/.test(sn)) {
        kind = 'chest';
      } else if (/kuangchan|kuang\d/.test(sn)) {
        kind = 'mine';
      } else if (/caoyao|yaocao/.test(sn)) {
        kind = 'herb';
      } else if (/chong\d|chongzi/.test(sn)) {
        kind = 'bug';
      } else if (/diaoyu|yuqun/.test(sn)) {
        kind = 'fish';
      } else if (/^shu\d|shumu/.test(sn) && (mapData.id === '1400' || mapData.id === '1100' || mapData.id === '5006')) {
        kind = 'chop';
      } else if (/xuanshang|gaoshi|bangdan/.test(sn) && (mapData.id === '20100' || mapData.id === '20200' || mapData.id === '20300')) {
        kind = 'bounty_board';
        bountyCityMapId = mapData.id;
        customLabel = 'Bảng Treo Thưởng Nha Môn';
      }

      if (!kind) continue;
      const wx = row[2];
      const wy = row[3];
      const [ga, gb] = worldToGrid(wx, wy);
      const lockLv = kind === 'chest' ? (Number(mapData.id) >= 20000 ? 2 : 1) : 0;
      tryAdd({
        kind,
        visualX: wx,
        visualY: wy,
        rawA: ga,
        rawB: gb,
        customLabel,
        lockLevel: lockLv,
        unlockSecretFlag,
        unlockSecretName,
        bountyCityMapId,
      });
    }

    const curated = CURATED_NODES[mapData.id] ?? [];
    for (const c of curated) {
      const targetA = c.absA !== undefined ? c.absA : spawnA + (c.offsetA ?? 2);
      const targetB = c.absB !== undefined ? c.absB : spawnB + (c.offsetB ?? -2);
      tryAdd({
        kind: c.kind,
        rawA: targetA,
        rawB: targetB,
        customLabel: c.label,
        lockLevel: c.lockLevel,
        spriteUrl: c.spriteUrl,
        openSpriteUrl: c.openSpriteUrl,
        dropName: c.dropName,
        silver: c.silver,
        unlockSecretFlag: c.unlockSecretFlag,
        unlockSecretName: c.unlockSecretName,
        bountyCityMapId: c.bountyCityMapId,
      });
    }
  }

  markConsumed(node: WorldInteractable): void {
    if (node.kind === 'sleep' || node.kind === 'craft_station' || node.kind === 'bounty_board') return;
    const apply = (target: WorldInteractable) => {
      target.consumed = true;
      if (target.kind === 'chest' && target.propSprite && target.openSpriteUrl) {
        target.ring.visible = false;
        if (target.diamond) target.diamond.visible = false;
        if (target.labelText) {
          target.labelText.text = `🧰 ${target.label} (Đã mở)`;
          target.labelText.alpha = 0.55;
        }
        void Assets.load(target.openSpriteUrl)
          .then((tex) => {
            if (target.propSprite && !target.propSprite.destroyed) {
              const t = tex as Texture;
              t.source.scaleMode = 'nearest';
              target.propSprite.texture = t;
            }
          })
          .catch(() => {});
      } else if (target.kind === 'altar' || target.kind === 'mechanism') {
        target.ring.visible = false;
        if (target.diamond) target.diamond.visible = false;
        if (target.labelText) target.labelText.alpha = 0.5;
      } else if (target.container) {
        target.container.visible = false;
      }
    };

    apply(node);
    const real = this.nodes.find((n) => n.id === node.id);
    if (real && real !== node) apply(real);
    if (node.kind === 'chest') this.openedChests.add(node.id);
    else this.gatheredToday.add(node.id);
    if (this.nearest?.id === node.id) this.nearest = null;
  }

  findAtWorldPos(wx: number, wy: number): WorldInteractable | null {
    for (const n of this.nodes) {
      if (n.consumed) continue;
      if (Math.abs(wx - n.x) <= 36 && wy >= n.y - 68 && wy <= n.y + 22) {
        return n;
      }
    }
    return null;
  }

  update(heroA: number, heroB: number): void {
    const pulse = 0.72 + 0.28 * Math.sin(performance.now() * 0.006);
    let best: WorldInteractable | null = null;
    let bestD = 8.5;
    for (const n of this.nodes) {
      if (n.consumed) continue;
      n.ring.alpha = pulse;
      const d = (heroA - n.a) ** 2 + (heroB - n.b) ** 2;
      if (d < bestD) {
        bestD = d;
        best = n;
      }
    }
    this.nearest = best;
  }
}

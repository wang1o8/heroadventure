import type { ItemDef } from '../core/playerState';
import type { NpcDef } from '../types';

export interface Slot { start: number; end: number; mapId: string; a: number; b: number }
export interface Stop { a: number; b: number; dir: number; min: number; max: number; work: boolean; quarter: boolean }
export interface Route { uid: number; key: string; auto: boolean; points: Stop[]; job: number; faction: number; respawn: number }
interface Actor { name: string; spriteId: string; portraitId: string; hello: string }
export interface CalendarData {
  actors: Record<number, Actor>;
  slots: Record<number, Slot[]>;
  routes: Record<string, Route[]>;
  names: Record<string, string>;
}
export interface Resident { def: NpcDef; route: Route; slot?: Slot }

export interface NpcStatBlock {
  con: number;
  str: number;
  int: number;
  dex: number;
  luk: number;
  hpMult: number;
  mpMult: number;
  atkMult: number;
  defMult: number;
}

export interface NpcKvEntry {
  k: string;
  v: number[];
}

export interface NpcTeamExtendData {
  overrideRelation: number;
  joinReq: NpcKvEntry[];
  joinBonus: NpcKvEntry[];
  leaveMap: string;
  leavePos: unknown;
  moralFondness: string;
  couldBackToFief: boolean;
}

export interface NpcPetExtendData {
  favFoods?: string[];
  mountSpeed?: number;
  petType?: number;
  [key: string]: unknown;
}

export interface NpcFullRecord {
  id: string; // Canonical raw UName key
  uid: number;
  name: string;
  sex: number;
  portrait: string;
  spriteId: string;
  level: number;
  stats: NpcStatBlock;
  silver: number;
  sight: string;
  perception: number;
  boss: boolean;
  bio: string;
  hello?: string;
  armor?: string;
  weapon?: string;
  kungfus?: NpcKvEntry[];
  traits?: string[];
  items?: NpcKvEntry[];
  stealPool?: Array<{ item?: string; k?: string; rate?: number; v?: number[] }>;
  dropItems?: NpcKvEntry[];
  mapId?: string;
  bondEligible?: boolean;
  swornForbidden?: boolean;
  petExtend?: NpcPetExtendData;
  isPet?: boolean;
  teamExtend?: NpcTeamExtendData;
}

export interface NpcInventoryEntry {
  itemId: string;
  rawName: string;
  name: string;
  qty: number;
  rarityTier: number;
  price: number;
  image?: string;
  desc?: string;
  fromStealPool?: boolean;
}

export interface NpcProfile {
  storyExp?: number;
  uid: number;
  id: string; // normalized runtime id or raw key
  rawKey: string;
  name: string;
  portraitId: string;
  spriteId: string;
  level: number;
  stats: NpcStatBlock;
  silver: number;
  sight: string;
  perception: number;
  boss: boolean;
  bio: string;
  hello: string;
  armor?: string;
  weapon?: string;
  kungfus: Array<{ name: string; level: number }>;
  traits: string[];
  npcInventory: NpcInventoryEntry[];
  teamExtend?: NpcTeamExtendData;
  petExtend?: NpcPetExtendData;
  isPet: boolean;
  bondEligible: boolean;
  swornForbidden: boolean;
  mapId?: string;
}

const WILD_BEAST_FACTIONS = new Set([460, 1020, 1030, 1600, 2100, 2200, 2910]);
const HOSTILE_BANDIT_FACTIONS = new Set([1010, 1700, 2970]);
const WILD_BEAST_RX = /(lợn rừng|sói|rắn|độc hạt|lão hổ|mãnh hổ|điếu tình hổ|gấu|tông hùng|khỉ|ác khuyển|thằn lằn|tích dịch|khôi lỗi|thanh xà|hạt)/i;
const BANDIT_RX = /(sơn tặc|lâu la|cường đạo|hải tặc|thảo khấu|mã vương|càng man|khổng nhất đao)/i;

const FACTION_LABELS: Record<number, string> = {
  460: 'Dã thú hoang',
  1000: 'Vô Danh Tiểu Thôn',
  1010: 'Thanh Phong Trại',
  1020: 'Mê Tung Lâm · Dã thú',
  1030: 'Dã Lang Cốc · Thú dữ',
  1200: 'Thần Ưng Tiêu Cục',
  1600: 'Thú dữ Sơn Lâm',
  1700: 'Mã Vương Trại',
  2100: 'Thủ Lăng Cổ Mộ',
  2200: 'Sơn Lâm Mãnh Thú',
  2910: 'Hoang Mạc Dị Thú',
  2970: 'Tộc Càng Man',
  3100: 'Nho Thánh Quán',
  3200: 'Đạo Huyền Tông',
  3300: 'Thích Pháp Tự',
  3400: 'Cửu Lưu Môn',
  3500: 'Diệu Âm Phường',
  3700: 'Lang Gia Kiếm Các',
  3900: 'Cửu Lê Bộ Lạc',
  4000: 'Thần Bộ Môn',
  4200: 'Diệp Gia Quân',
  5800: 'Yến Tử Ổ',
  6500: 'Thần Bộ Môn',
  7100: 'Lang Gia Kiếm Các',
  9000: 'Mặc Môn',
};

export const quarterOfDay = (hour: number) => Math.floor(hour * 8) % 96;
export function slotAt(slots: Slot[], quarter: number): Slot | undefined {
  return slots.find((s) =>
    s.start <= s.end
      ? quarter >= s.start && quarter < s.end
      : quarter >= s.start || quarter < s.end,
  );
}
export function quarterLabel(q: number): string {
  const names = ['Tý', 'Sửu', 'Dần', 'Mão', 'Thìn', 'Tỵ', 'Ngọ', 'Mùi', 'Thân', 'Dậu', 'Tuất', 'Hợi'];
  return names[Math.floor(q / 8) % 12] + (q % 8 ? ' · khắc ' + ((q % 8) + 1) : '');
}

export class NpcCalendar {
  private known = new Map<number, NpcDef>();
  private directoryExtras = new Map<number, NpcDef>();
  private primaryRouteByUid = new Map<number, { mapId: string; a: number; b: number; faction: number; auto: boolean }>();
  readonly characters: NpcDef[];

  private fullRecords: NpcFullRecord[] = [];
  private fullByUid = new Map<number, NpcFullRecord>();
  private fullByKey = new Map<string, NpcFullRecord>();
  private fullByName = new Map<string, NpcFullRecord>();
  private profileCache = new Map<string, NpcProfile>();
  private itemResolver?: (idOrRawName: string) => ItemDef | undefined;
  private locationOverrides = new Map<number, { mapId: string; a: number; b: number; dir?: number }>();

  constructor(readonly data: CalendarData, original: NpcDef[]) {
    for (const [mapId, routes] of Object.entries(data.routes ?? {})) {
      for (const r of routes) {
        if (!r.uid || !r.points?.length) continue;
        const prev = this.primaryRouteByUid.get(r.uid);
        if (!prev || (!prev.auto && r.auto)) {
          this.primaryRouteByUid.set(r.uid, {
            mapId,
            a: r.points[0].a,
            b: r.points[0].b,
            faction: r.faction,
            auto: Boolean(r.auto),
          });
        }
      }
    }
    for (const n of original) if (n.uid) this.known.set(n.uid, n);
    this.characters = [...original];
    for (const id of Object.keys(data.slots).map(Number)) {
      if (!this.known.has(id)) {
        const def = this.create(id, 'npc_' + id);
        this.known.set(id, def);
        this.characters.push(def);
      }
    }
    const ensureExtra = (uid: number) => {
      if (!uid || !Number.isFinite(uid) || this.known.has(uid) || this.directoryExtras.has(uid)) return;
      const routeMeta = this.primaryRouteByUid.get(uid);
      const def = this.create(uid, 'npc_' + uid, routeMeta?.faction ?? 0);
      if (routeMeta) {
        def.mapId = routeMeta.mapId;
        def.a = routeMeta.a;
        def.b = routeMeta.b;
      }
      this.directoryExtras.set(uid, def);
    };
    for (const id of Object.keys(data.actors ?? {}).map(Number)) ensureExtra(id);
    for (const uid of this.primaryRouteByUid.keys()) ensureExtra(uid);
  }

  setItemResolver(resolver: (idOrRawName: string) => ItemDef | undefined): void {
    this.itemResolver = resolver;
    this.profileCache.clear();
  }

  async loadFullNpcs(
    url = './data/npcs_full.json',
    itemResolver?: (idOrRawName: string) => ItemDef | undefined,
  ): Promise<NpcFullRecord[]> {
    if (itemResolver) this.itemResolver = itemResolver;
    if (this.fullRecords.length > 0) return this.fullRecords;
    try {
      const res = await fetch(url);
      if (!res.ok) return [];
      const records = (await res.json()) as NpcFullRecord[];
      if (Array.isArray(records)) {
        this.registerFullNpcs(records, itemResolver);
      }
    } catch {
      // ignore offline/test errors
    }
    return this.fullRecords;
  }

  registerFullNpcs(
    records: NpcFullRecord[],
    itemResolver?: (idOrRawName: string) => ItemDef | undefined,
  ): void {
    if (itemResolver) this.itemResolver = itemResolver;
    this.fullRecords = records;
    this.fullByUid.clear();
    this.fullByKey.clear();
    this.fullByName.clear();
    this.profileCache.clear();

    for (const rec of records) {
      if (rec.uid) this.fullByUid.set(rec.uid, rec);
      if (rec.id) this.fullByKey.set(rec.id, rec);
      if (rec.name && !this.fullByName.has(rec.name)) {
        this.fullByName.set(rec.name, rec);
      }
      if (rec.uid && !this.known.has(rec.uid)) {
        const existing = this.directoryExtras.get(rec.uid);
        if (!existing) {
          const routeMeta = this.primaryRouteByUid.get(rec.uid);
          const def = this.create(rec.uid, 'npc_' + rec.uid, routeMeta?.faction ?? 0);
          if (routeMeta) {
            def.mapId = routeMeta.mapId;
            def.a = routeMeta.a;
            def.b = routeMeta.b;
          } else if (rec.mapId && Number(rec.mapId) > 0) {
            def.mapId = rec.mapId;
          }
          this.directoryExtras.set(rec.uid, def);
        } else if (rec.name && existing.name.startsWith('Giang hồ nhân ')) {
          existing.name = rec.name;
          existing.portraitId = rec.portrait || rec.spriteId || existing.portraitId;
          existing.spriteId = rec.spriteId || existing.spriteId;
        }
      }
    }
  }

  getAllNpcRecords(): NpcFullRecord[] {
    return this.fullRecords;
  }

  private findRawRecord(idOrUname: string | number): NpcFullRecord | undefined {
    if (typeof idOrUname === 'number') {
      return this.fullByUid.get(idOrUname);
    }
    const str = String(idOrUname).trim();
    if (!str) return undefined;
    if (/^\d+$/.test(str)) {
      const byUid = this.fullByUid.get(Number(str));
      if (byUid) return byUid;
    }
    if (str.startsWith('npc_')) {
      const uid = Number(str.slice(4));
      if (Number.isFinite(uid)) {
        const byUid = this.fullByUid.get(uid);
        if (byUid) return byUid;
      }
    }
    const knownMatch = this.characters.find((c) => c.id === str);
    if (knownMatch?.uid) {
      const byKnown = this.fullByUid.get(knownMatch.uid);
      if (byKnown) return byKnown;
    }
    return (
      this.fullByKey.get(str) ??
      this.fullByName.get(str) ??
      (knownMatch ? this.fullByName.get(knownMatch.name) : undefined)
    );
  }

  hydrateNpcInventory(rec: NpcFullRecord): NpcInventoryEntry[] {
    const out: NpcInventoryEntry[] = [];
    const seen = new Set<string>();
    const pushItem = (rawKey: string, qty: number, fromStealPool = false) => {
      if (!rawKey || qty <= 0) return;
      const item = this.itemResolver?.(rawKey);
      const id = item?.id ?? rawKey;
      if (seen.has(id)) {
        const ex = out.find((e) => e.itemId === id);
        if (ex) ex.qty += qty;
        return;
      }
      seen.add(id);
      out.push({
        itemId: id,
        rawName: rawKey,
        name: item?.name ?? rawKey,
        qty,
        rarityTier: item?.rarityTier ?? 0,
        price: item?.price ?? 35,
        image: item?.image,
        desc: item?.desc,
        fromStealPool,
      });
    };

    for (const entry of rec.items ?? []) {
      const qty = Math.max(1, entry.v?.[0] ?? 1);
      pushItem(entry.k, qty, false);
    }
    for (const s of rec.stealPool ?? []) {
      const key = s.item ?? s.k ?? '';
      const qty = Math.max(1, s.v?.[0] ?? 1);
      if (key) pushItem(key, qty, true);
    }
    return out;
  }

  storyValues?: ReadonlyMap<string, number>;

  getNpcProfile(idOrUname: string | number): NpcProfile | undefined {
    const base = this.baseProfile(idOrUname);
    if (!base) return undefined;
    if (!this.storyValues) return base;
    const profile: NpcProfile = {
      ...base,
      npcInventory: base.npcInventory.map((e) => ({ ...e })),
    };
    const prefix = 'npc:' + profile.uid + ':';
    profile.silver = this.storyValues.get(prefix + 'silver') ?? profile.silver;
    profile.storyExp = this.storyValues.get(prefix + 'exp') ?? 0;
    const bag = prefix + 'item:';
    for (const [key, qty] of this.storyValues) {
      if (!key.startsWith(bag)) continue;
      const id = key.slice(bag.length);
      const item = this.itemResolver?.(id);
      const existing = profile.npcInventory.find((e) => e.itemId === id || e.rawName === id);
      if (existing) existing.qty = qty;
      else if (qty > 0) {
        profile.npcInventory.push({
          itemId: id,
          rawName: id,
          name: item?.name ?? id,
          qty,
          rarityTier: item?.rarityTier ?? 0,
          price: item?.price ?? 35,
          image: item?.image,
          desc: item?.desc,
        });
      }
    }
    profile.npcInventory = profile.npcInventory.filter((e) => e.qty > 0);
    return profile;
  }

  private baseProfile(idOrUname: string | number): NpcProfile | undefined {
    const rec = this.findRawRecord(idOrUname);
    if (!rec) {
      const fallbackNpc =
        typeof idOrUname === 'number'
          ? (this.known.get(idOrUname) ?? this.directoryExtras.get(idOrUname))
          : (this.characters.find((c) => c.id === idOrUname || c.name === idOrUname) ??
            [...this.directoryExtras.values()].find((c) => c.id === idOrUname || c.name === idOrUname));
      if (!fallbackNpc) return undefined;
      return {
        uid: fallbackNpc.uid ?? 0,
        id: fallbackNpc.id,
        rawKey: fallbackNpc.name,
        name: fallbackNpc.name,
        portraitId: fallbackNpc.portraitId,
        spriteId: fallbackNpc.spriteId,
        level: 10,
        stats: { con: 4, str: 4, int: 4, dex: 4, luk: 4, hpMult: 100, mpMult: 100, atkMult: 100, defMult: 100 },
        silver: 120,
        sight: 'Common',
        perception: 100,
        boss: false,
        bio: fallbackNpc.title,
        hello: fallbackNpc.dialogues[fallbackNpc.greetingNode]?.text ?? 'Xin chào thiếu hiệp.',
        kungfus: [],
        traits: [],
        npcInventory: [],
        isPet: Boolean(fallbackNpc.isWildBeast),
        bondEligible: false,
        swornForbidden: false,
        mapId: fallbackNpc.mapId,
      };
    }

    const cacheKey = `${rec.uid}:${rec.id}`;
    const cached = this.profileCache.get(cacheKey);
    if (cached) return cached;

    const knownDef = rec.uid ? (this.known.get(rec.uid) ?? this.directoryExtras.get(rec.uid)) : undefined;
    const profile: NpcProfile = {
      uid: rec.uid,
      id: knownDef?.id ?? (rec.uid ? `npc_${rec.uid}` : rec.id),
      rawKey: rec.id,
      name: rec.name,
      portraitId: rec.portrait || rec.spriteId || '100',
      spriteId: rec.spriteId || '100',
      level: rec.level ?? 1,
      stats: rec.stats,
      silver: rec.silver ?? 0,
      sight: rec.sight ?? 'Common',
      perception: rec.perception ?? 100,
      boss: Boolean(rec.boss),
      bio: rec.bio ?? '',
      hello: rec.hello || 'Xin chào thiếu hiệp.',
      armor: rec.armor,
      weapon: rec.weapon,
      kungfus: (rec.kungfus ?? []).map((k) => ({ name: k.k, level: k.v?.[0] ?? 1 })),
      traits: rec.traits ?? [],
      npcInventory: this.hydrateNpcInventory(rec),
      teamExtend: rec.teamExtend,
      petExtend: rec.petExtend,
      isPet: Boolean(rec.isPet || rec.petExtend),
      bondEligible: Boolean(rec.bondEligible),
      swornForbidden: Boolean(rec.swornForbidden),
      mapId: rec.mapId,
    };
    this.profileCache.set(cacheKey, profile);
    return profile;
  }

  getTeamMembers(): NpcProfile[] {
    const out: NpcProfile[] = [];
    for (const rec of this.fullRecords) {
      if (!rec.teamExtend) continue;
      const p = this.getNpcProfile(rec.uid || rec.id);
      if (p) out.push(p);
    }
    return out;
  }

  getPets(): NpcFullRecord[] {
    return this.fullRecords.filter((rec) => rec.isPet || rec.petExtend);
  }

  canJoinTeam(
    idOrUname: string | number,
    favor: number,
    playerFlags?: ReadonlySet<string>,
  ): {
    canJoin: boolean;
    reason?: string;
    requiredFavor: number;
    joinBonus: NpcKvEntry[];
    couldBackToFief: boolean;
  } {
    const profile = this.getNpcProfile(idOrUname);
    const ext = profile?.teamExtend;
    if (!ext) {
      const ok = favor >= 25;
      return {
        canJoin: ok,
        reason: ok ? undefined : `Cần Hảo cảm ≥ 25 (hiện ${favor})`,
        requiredFavor: 25,
        joinBonus: [],
        couldBackToFief: false,
      };
    }

    const requiredFavor = ext.overrideRelation > 0 ? ext.overrideRelation : 60;
    if (favor < requiredFavor) {
      return {
        canJoin: false,
        reason: `Cần Hảo cảm ≥ ${requiredFavor} để mời ${profile.name} nhập đội (hiện ${favor}).`,
        requiredFavor,
        joinBonus: ext.joinBonus ?? [],
        couldBackToFief: Boolean(ext.couldBackToFief),
      };
    }

    for (const req of ext.joinReq ?? []) {
      if (req.k && playerFlags && !playerFlags.has(req.k) && req.k !== 'none') {
        // Soft check: if requirement is a known story flag tag and missing, surface hint
        if (/^(Role|Main|School|M\d|DLC)/.test(req.k)) {
          return {
            canJoin: false,
            reason: `Chưa thỏa điều kiện cốt truyện (${req.k}) để chiêu mộ ${profile.name}.`,
            requiredFavor,
            joinBonus: ext.joinBonus ?? [],
            couldBackToFief: Boolean(ext.couldBackToFief),
          };
        }
      }
    }

    return {
      canJoin: true,
      requiredFavor,
      joinBonus: ext.joinBonus ?? [],
      couldBackToFief: Boolean(ext.couldBackToFief),
    };
  }

  private create(uid: number, id: string, factionId = 0): NpcDef {
    const a = this.data.actors[uid];
    const full = this.fullByUid.get(uid);
    const name = a?.name || full?.name || `Giang hồ nhân ${uid}`;
    const isWildBeast = WILD_BEAST_FACTIONS.has(factionId) || WILD_BEAST_RX.test(name);
    const isBandit = !isWildBeast && (HOSTILE_BANDIT_FACTIONS.has(factionId) || BANDIT_RX.test(name));
    const initialFavor = isWildBeast ? -85 : isBandit ? -55 : 0;
    const title = isWildBeast ? 'Dã thú hung hãn' : isBandit ? 'Sơn tặc thù địch' : full?.boss ? 'Cao thủ giang hồ' : 'Cư dân';
    const faction = FACTION_LABELS[factionId] || (isWildBeast ? 'Dã thú hoang' : isBandit ? 'Sơn tặc' : 'Giang hồ');
    const hello = isWildBeast
      ? 'Gào!! (Dã thú gầm gừ lao tới tấn công!)'
      : isBandit
        ? 'Kẻ nào dám xông vào địa bàn của bọn ta?! Nộp mạng đi!'
        : (a?.hello || full?.hello || 'Xin chào thiếu hiệp.');

    return {
      id,
      uid,
      name,
      portraitId: a?.portraitId || full?.portrait || a?.spriteId || full?.spriteId || '100',
      spriteId: a?.spriteId || full?.spriteId || '100',
      title,
      faction,
      factionId: factionId || undefined,
      isWildBeast,
      isBandit,
      a: 0,
      b: 0,
      mapId: '-1',
      initialFavor,
      greetingNode: 'start',
      dialogues: {
        start: {
          text: hello,
          choices: [{ label: 'Cáo từ', next: null }],
        },
      },
    };
  }

  private routeAt(uid: number, slot: Slot): Route {
    const group = this.data.routes[slot.mapId] ?? [];
    const r = group.find((r) => r.uid === uid && r.points.length && r.auto) ?? group.find((r) => r.uid === uid && r.points.length);
    return r ?? this.stationary(uid, slot.mapId, slot.a, slot.b);
  }

  private stationary(uid: number, mapId: string, a: number, b: number): Route {
    return {
      uid,
      key: mapId + ':anchor:' + uid + ':' + a + ':' + b,
      auto: true,
      job: 0,
      faction: 0,
      respawn: -1,
      points: [{ a, b, dir: 1, min: 0, max: 0, work: false, quarter: false }],
    };
  }

  setNpcDestination(uid: number, mapId: string, a = 0, b = 0): void {
    if (!uid || !mapId) return;
    this.locationOverrides.set(uid, { mapId, a, b });
    const knownNpc = this.known.get(uid) ?? this.directoryExtras.get(uid);
    if (knownNpc) {
      knownNpc.mapId = mapId;
      knownNpc.a = a;
      knownNpc.b = b;
    }
  }

  setNpcHome(uid: number, mapId: string, a = 0, b = 0, dir = 0): void {
    if (!uid || !mapId) return;
    this.locationOverrides.set(uid, { mapId, a, b, dir });
    const knownNpc = this.known.get(uid) ?? this.directoryExtras.get(uid);
    if (knownNpc) {
      knownNpc.mapId = mapId;
      knownNpc.a = a;
      knownNpc.b = b;
    }
  }

  clearLocationOverrides(): void {
    this.locationOverrides.clear();
  }

  exportLocationOverrides(): Record<string, { mapId: string; a: number; b: number; dir?: number }> {
    const out: Record<string, { mapId: string; a: number; b: number; dir?: number }> = {};
    for (const [uid, loc] of this.locationOverrides.entries()) {
      out[String(uid)] = { ...loc };
    }
    return out;
  }

  importLocationOverrides(
    data?: Record<string, { mapId: string; a: number; b: number; dir?: number }>,
  ): void {
    this.locationOverrides.clear();
    if (!data) return;
    for (const [k, loc] of Object.entries(data)) {
      const uid = Number(k);
      if (Number.isFinite(uid) && uid > 0 && loc?.mapId) {
        this.locationOverrides.set(uid, {
          mapId: String(loc.mapId),
          a: Number(loc.a) || 0,
          b: Number(loc.b) || 0,
          dir: loc.dir,
        });
      }
    }
  }

  findNpcByUid(uid?: number): NpcDef | undefined {
    if (!uid) return undefined;
    const base = this.known.get(uid) ?? this.directoryExtras.get(uid);
    if (!base) return undefined;
    const ov = this.locationOverrides.get(uid);
    return ov ? { ...base, mapId: ov.mapId, a: ov.a, b: ov.b } : base;
  }

  directory(q: number): NpcDef[] {
    const scheduled = this.characters.map((n) => {
      if (n.uid && this.locationOverrides.has(n.uid)) {
        const ov = this.locationOverrides.get(n.uid)!;
        return { ...n, mapId: ov.mapId, a: ov.a, b: ov.b };
      }
      const slots = n.uid && this.data.slots[n.uid];
      if (!slots || !n.uid) return n;
      const slot = slotAt(slots, q);
      if (!slot || Number(slot.mapId) <= 0) return { ...n, mapId: '-1' };
      const route = this.routeAt(n.uid, slot);
      const p = route.points[0];
      return { ...n, mapId: slot.mapId, a: p.a, b: p.b, factionId: n.factionId || route.faction || undefined };
    });
    const extras: NpcDef[] = [];
    for (const n of this.directoryExtras.values()) {
      if (n.uid && this.locationOverrides.has(n.uid)) {
        const ov = this.locationOverrides.get(n.uid)!;
        extras.push({ ...n, mapId: ov.mapId, a: ov.a, b: ov.b });
      } else {
        extras.push(n);
      }
    }
    return [...scheduled, ...extras];
  }

  residents(mapId: string, q: number, party: Set<string>, defeatedIds?: Set<string>): Resident[] {
    const result: Resident[] = [];
    const routes = this.data.routes[mapId] ?? [];
    const spawnedUids = new Set<number>();
    const spawnedKeys = new Set<string>();

    const add = (n: NpcDef, r: Route, slot?: Slot) => {
      const p = r.points[0];
      if (!p || party.has(n.id) || defeatedIds?.has(n.id) || spawnedKeys.has(r.key)) return;
      spawnedKeys.add(r.key);
      if (n.uid) spawnedUids.add(n.uid);
      const fid = n.factionId || r.faction || undefined;
      const isWildBeast = n.isWildBeast || (fid ? WILD_BEAST_FACTIONS.has(fid) : false) || WILD_BEAST_RX.test(n.name);
      const isBandit = !isWildBeast && (n.isBandit || (fid ? HOSTILE_BANDIT_FACTIONS.has(fid) : false) || BANDIT_RX.test(n.name));
      const initialFavor = n.initialFavor !== 0 ? n.initialFavor : isWildBeast ? -85 : isBandit ? -55 : 0;
      result.push({
        def: {
          ...n,
          mapId,
          a: p.a,
          b: p.b,
          factionId: fid,
          faction: (fid && FACTION_LABELS[fid]) || n.faction,
          isWildBeast,
          isBandit,
          initialFavor,
        },
        route: r,
        slot,
      });
    };

    // 1) Scheduled & anchored named characters (respecting story npc_dest / npc_home overrides first)
    for (const n of this.characters) {
      const uid = n.uid;
      const ov = uid ? this.locationOverrides.get(uid) : undefined;
      if (uid && ov) {
        if (ov.mapId === mapId) {
          add(n, this.stationary(uid, mapId, ov.a, ov.b));
        } else {
          spawnedUids.add(uid);
        }
        continue;
      }
      const slots = uid && this.data.slots[uid];
      if (uid && slots) {
        const slot = slotAt(slots, q);
        if (slot?.mapId === mapId) add(n, this.routeAt(uid, slot), slot);
      } else if (n.mapId === mapId) {
        const route = uid
          ? routes.find((r) => r.uid === uid && r.points.length && r.auto) ?? routes.find((r) => r.uid === uid && r.points.length)
          : undefined;
        add(n, route ?? this.stationary(uid ?? 0, mapId, n.a, n.b));
      }
    }
    for (const [uid, ov] of this.locationOverrides) {
      if (this.known.has(uid)) continue;
      const extra = this.directoryExtras.get(uid);
      if (!extra) continue;
      if (ov.mapId === mapId) {
        add(extra, this.stationary(uid, mapId, ov.a, ov.b));
      } else {
        spawnedUids.add(uid);
      }
    }

    // 2) Auto-spawning map routes (wild beasts, bandits, guards, villagers)
    for (const r of routes) {
      if (!r.auto || !r.points.length || !this.data.actors[r.uid]) continue;
      if (this.known.has(r.uid) && spawnedUids.has(r.uid)) continue;
      if (this.known.has(r.uid)) {
        const knownNpc = this.known.get(r.uid)!;
        const slots = this.data.slots[r.uid];
        const activeSlot = slots ? slotAt(slots, q) : undefined;
        if (activeSlot && activeSlot.mapId !== mapId && Number(activeSlot.mapId) > 0) continue;
        add(knownNpc, r);
      } else {
        add(this.create(r.uid, 'resident_' + r.key, r.faction), r);
      }
    }

    // 3) Story / Boss / Stationary non-auto routes
    for (const r of routes) {
      if (r.auto || !r.points.length || !this.data.actors[r.uid]) continue;
      if (spawnedUids.has(r.uid)) continue;
      const slots = this.data.slots[r.uid];
      const activeSlot = slots ? slotAt(slots, q) : undefined;
      if (activeSlot && activeSlot.mapId !== mapId && Number(activeSlot.mapId) > 0) continue;
      const existing = this.known.get(r.uid);
      if (existing) {
        add(existing, r);
      } else {
        add(this.create(r.uid, 'resident_' + r.key, r.faction), r);
      }
    }

    return result;
  }
}

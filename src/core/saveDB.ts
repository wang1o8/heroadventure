import type { SavedPlayerPayload } from './playerState';

export interface FullSaveSlot {
  slotId: number; // 0 = autosave, 1..6 = manual slots
  savedAt: string;
  heroName: string;
  charId?: string;
  mapId: string;
  mapName: string;
  level: number;
  silver: number;
  day: number;
  shichenIndex: number;
  player: SavedPlayerPayload;
  relations: {
    favor: Record<string, number>;
    met: string[];
    flags: string[];
  };
  kungfu: Record<string, number>;
  equippedInternal?: string;
  kfExp?: Record<string,number>;
  activeCultivateId?: string;
  martialExp?: number;
  equippedExternals?: string[];
  acupoints: string[];
  forgeLevels: Record<string, number>;
  npcMotion?: import('../world/npcManager').MotionSave;
  encounters?: import('./dailyEncounters').DailyEncounters;
  suspendedNodes?: Record<string, string[]>;
  lifeCounts?: Record<string, number>;
  fiefUnlocked?: boolean;
  lifeXp?: Record<string, number>;
  profile?: Record<string, unknown>;
  storyFlags: string[];
  endings: string[];
  version?: number;
}

export interface FullSaveSlotV2 extends FullSaveSlot {
  version: number;
  tagNums: Record<string, number>;
  activeTimers: Array<Record<string, unknown>>;
  worldMutations: {
    blockedDoors: string[];
    openedGateways: string[];
    hiddenMisc: string[];
    destroyedBuildings: string[];
    movedBuildings: Record<string, { x: number; y: number }>;
    renamedNpcs: Record<string, string>;
  };
  pagoda: {
    maxClearedFloor?: number;
    highestWave?: number;
    coin?: number;
    purchasedRewards?: string[];
    coins?: number;
    bestStage?: number;
    bestScore?: number;
    runState?: Record<string, unknown>;
  };
  bonds: Record<string, unknown> | Array<Record<string, unknown>>;
  sworn: Record<string, unknown>;
  factions: Record<string, unknown>;
  customKungfu: unknown[];
  tailoredItems: unknown[];
  platformSettings: Record<string, unknown>;
  petStates: Record<string, unknown>;
  fiefGarrison: Record<string, unknown>;
  bountyState: Record<string, unknown>;
  storySnapshot?: Record<string, unknown>;
  discovery?: Record<string, unknown>;
  fowRevealed?: Record<string, string[]>;
  dlcEnabled?: Record<string, boolean>;
  fiefLevels?: Record<string, number>;
  completedBounties?: string[];
  weather?: { kind: string; ticksLeft: number };
}

const UNSAFE_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

function isPlainObject(val: unknown): val is Record<string, unknown> {
  return typeof val === 'object' && val !== null && !Array.isArray(val);
}

function copySafeOwnProps(val: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const key of Object.keys(val)) {
    if (!UNSAFE_KEYS.has(key)) {
      out[key] = val[key];
    }
  }
  return out;
}

function finiteNumber(val: unknown, fallback = 0): number {
  return typeof val === 'number' && Number.isFinite(val) ? val : fallback;
}

function finiteNonNeg(val: unknown, fallback = 0): number {
  return typeof val === 'number' && Number.isFinite(val) ? Math.max(0, val) : fallback;
}

function sanitizePagodaRunState(rawRun: Record<string, unknown>): Record<string, unknown> {
  const safeRun = copySafeOwnProps(rawRun);
  if ('active' in safeRun) {
    safeRun.active = typeof rawRun.active === 'boolean' ? rawRun.active : false;
  }
  if ('difficulty' in safeRun) {
    const d = finiteNumber(rawRun.difficulty, 0);
    safeRun.difficulty = d === 2 ? 2 : d === 1 ? 1 : 0;
  }
  if ('currentFloor' in safeRun) {
    safeRun.currentFloor = Math.max(1, Math.floor(finiteNumber(rawRun.currentFloor, 1)));
  }
  if ('maxFloorCleared' in safeRun) {
    safeRun.maxFloorCleared = Math.max(0, Math.floor(finiteNumber(rawRun.maxFloorCleared, 0)));
  }
  if ('score' in safeRun) {
    safeRun.score = finiteNonNeg(rawRun.score, 0);
  }
  if ('currentBossBuffIds' in safeRun) {
    safeRun.currentBossBuffIds = Array.isArray(rawRun.currentBossBuffIds)
      ? rawRun.currentBossBuffIds.filter((n): n is number => typeof n === 'number' && Number.isFinite(n))
      : [];
  }
  return safeRun;
}

function toStringArray(val: unknown): string[] {
  return Array.isArray(val) ? val.filter((x): x is string => typeof x === 'string' && x.length > 0) : [];
}

function toNumberRecord(val: unknown): Record<string, number> {
  if (!isPlainObject(val)) return {};
  const out: Record<string, number> = {};
  for (const [k, v] of Object.entries(val)) {
    if (!UNSAFE_KEYS.has(k) && typeof v === 'number' && Number.isFinite(v)) out[k] = v;
  }
  return out;
}

export function migrateSaveSlot(raw: FullSaveSlot | Partial<FullSaveSlotV2>): FullSaveSlotV2 {
  const src: Partial<FullSaveSlotV2> = isPlainObject(raw) ? (raw as Partial<FullSaveSlotV2>) : {};
  const safeExtra = copySafeOwnProps(src as Record<string, unknown>);
  const rawPlayer = isPlainObject(src.player) ? (src.player as Partial<SavedPlayerPayload>) : {};
  const rawBase: Record<string, unknown> = isPlainObject(rawPlayer.baseStats) ? rawPlayer.baseStats : {};
  const rawEquip: Record<string, unknown> = isPlainObject(rawPlayer.equipment) ? rawPlayer.equipment : {};
  const rawInv: Array<{ itemId: string; qty: number }> = [];
  if (Array.isArray(rawPlayer.inventory)) {
    for (const e of rawPlayer.inventory) {
      if (
        isPlainObject(e) &&
        typeof e.itemId === 'string' &&
        e.itemId.length > 0 &&
        typeof e.qty === 'number' &&
        Number.isFinite(e.qty)
      ) {
        const qty = Math.floor(e.qty);
        if (qty > 0) rawInv.push({ itemId: e.itemId, qty });
      }
    }
  }

  const safePlayer: SavedPlayerPayload = {
    name: typeof rawPlayer.name === 'string' && rawPlayer.name ? rawPlayer.name : (typeof src.heroName === 'string' ? src.heroName : 'Vô Danh Thiếu Hiệp'),
    charId: typeof rawPlayer.charId === 'string' && rawPlayer.charId ? rawPlayer.charId : (typeof src.charId === 'string' ? src.charId : '100'),
    traitName: typeof rawPlayer.traitName === 'string' ? rawPlayer.traitName : '',
    level: typeof rawPlayer.level === 'number' && Number.isFinite(rawPlayer.level) && rawPlayer.level >= 1 ? Math.floor(rawPlayer.level) : (typeof src.level === 'number' && Number.isFinite(src.level) && src.level >= 1 ? Math.floor(src.level) : 1),
    exp: typeof rawPlayer.exp === 'number' && Number.isFinite(rawPlayer.exp) && rawPlayer.exp >= 0 ? rawPlayer.exp : 0,
    silver: typeof rawPlayer.silver === 'number' && Number.isFinite(rawPlayer.silver) && rawPlayer.silver >= 0 ? rawPlayer.silver : (typeof src.silver === 'number' && Number.isFinite(src.silver) ? Math.max(0, src.silver) : 0),
    baseStats: {
      maxHp: typeof rawBase.maxHp === 'number' && Number.isFinite(rawBase.maxHp) ? Math.max(1, rawBase.maxHp) : 220,
      maxMp: typeof rawBase.maxMp === 'number' && Number.isFinite(rawBase.maxMp) ? Math.max(1, rawBase.maxMp) : 100,
      atk: typeof rawBase.atk === 'number' && Number.isFinite(rawBase.atk) ? rawBase.atk : 42,
      def: typeof rawBase.def === 'number' && Number.isFinite(rawBase.def) ? rawBase.def : 12,
      spd: typeof rawBase.spd === 'number' && Number.isFinite(rawBase.spd) ? rawBase.spd : 14,
    },
    equipment: {
      ...(typeof rawEquip.weapon === 'string' ? { weapon: rawEquip.weapon } : {}),
      ...(typeof rawEquip.armor === 'string' ? { armor: rawEquip.armor } : {}),
      ...(typeof rawEquip.accessory === 'string' ? { accessory: rawEquip.accessory } : {}),
    },
    inventory: rawInv,
    completedConditions: toStringArray(rawPlayer.completedConditions),
    claimedQuests: toStringArray(rawPlayer.claimedQuests),
    lastMapId: typeof rawPlayer.lastMapId === 'string' ? rawPlayer.lastMapId : (typeof src.mapId === 'string' ? src.mapId : '1100'),
    lastA: typeof rawPlayer.lastA === 'number' && Number.isFinite(rawPlayer.lastA) ? rawPlayer.lastA : 12,
    lastB: typeof rawPlayer.lastB === 'number' && Number.isFinite(rawPlayer.lastB) ? rawPlayer.lastB : 12,
  };

  const rawRel: Record<string, unknown> = isPlainObject(src.relations) ? src.relations : {};
  const rawMut: Record<string, unknown> = isPlainObject(src.worldMutations) ? src.worldMutations : {};
  const rawPag: Record<string, unknown> = isPlainObject(src.pagoda) ? src.pagoda : {};

  return {
    ...(safeExtra as Partial<FullSaveSlot>),
    slotId: typeof src.slotId === 'number' && Number.isFinite(src.slotId) ? Math.max(0, Math.min(6, Math.floor(src.slotId))) : 1,
    savedAt: typeof src.savedAt === 'string' ? src.savedAt : '',
    heroName: typeof src.heroName === 'string' && src.heroName ? src.heroName : (safePlayer.name ?? 'Vô Danh Thiếu Hiệp'),
    charId: typeof src.charId === 'string' && src.charId ? src.charId : safePlayer.charId,
    mapId: typeof src.mapId === 'string' && src.mapId ? src.mapId : (safePlayer.lastMapId ?? '1100'),
    mapName: typeof src.mapName === 'string' && src.mapName ? src.mapName : 'Vô Danh Tiểu Thôn',
    level: safePlayer.level,
    silver: safePlayer.silver,
    day: typeof src.day === 'number' && Number.isFinite(src.day) && src.day >= 1 ? Math.floor(src.day) : 1,
    shichenIndex: typeof src.shichenIndex === 'number' && Number.isFinite(src.shichenIndex)
      ? Math.floor(((src.shichenIndex % 12) + 12) % 12)
      : 4,
    player: safePlayer,
    relations: {
      favor: toNumberRecord(rawRel.favor),
      ...(isPlainObject((rawRel as Record<string, unknown>).factionFavor)
        ? { factionFavor: toNumberRecord((rawRel as Record<string, unknown>).factionFavor) }
        : {}),
      met: toStringArray(rawRel.met),
      flags: toStringArray(rawRel.flags),
    } as FullSaveSlot['relations'],
    kungfu: toNumberRecord(src.kungfu),
    kfExp: toNumberRecord(src.kfExp),
    equippedInternal: typeof src.equippedInternal === 'string' ? src.equippedInternal : '',
    activeCultivateId: typeof src.activeCultivateId === 'string' ? src.activeCultivateId : '',
    martialExp: typeof src.martialExp === 'number' && Number.isFinite(src.martialExp) ? src.martialExp : 0,
    equippedExternals: toStringArray(src.equippedExternals),
    acupoints: toStringArray(src.acupoints),
    forgeLevels: toNumberRecord(src.forgeLevels),
    storyFlags: toStringArray(src.storyFlags),
    endings: toStringArray(src.endings),
    version: 2,
    tagNums: toNumberRecord(src.tagNums),
    activeTimers: Array.isArray(src.activeTimers) ? src.activeTimers.filter(isPlainObject) : [],
    worldMutations: {
      blockedDoors: toStringArray(rawMut.blockedDoors),
      openedGateways: toStringArray(rawMut.openedGateways),
      hiddenMisc: toStringArray(rawMut.hiddenMisc),
      destroyedBuildings: toStringArray(rawMut.destroyedBuildings),
      movedBuildings: isPlainObject(rawMut.movedBuildings) ? (rawMut.movedBuildings as Record<string, { x: number; y: number }>) : {},
      renamedNpcs: isPlainObject(rawMut.renamedNpcs) ? (rawMut.renamedNpcs as Record<string, string>) : {},
    },
    pagoda: typeof rawPag.coins === 'number'
      ? {
          coins: finiteNonNeg(rawPag.coins, 0),
          bestStage: Math.floor(finiteNonNeg(rawPag.bestStage, 0)),
          bestScore: finiteNonNeg(rawPag.bestScore, 0),
          ...(isPlainObject(rawPag.runState) ? { runState: sanitizePagodaRunState(rawPag.runState) } : {}),
        }
      : {
          maxClearedFloor: Math.floor(finiteNonNeg(rawPag.maxClearedFloor, 0)),
          highestWave: Math.floor(finiteNonNeg(rawPag.highestWave, 0)),
          coin: finiteNonNeg(rawPag.coin, 0),
          purchasedRewards: toStringArray(rawPag.purchasedRewards),
          coins: finiteNonNeg(rawPag.coin, 0),
          bestStage: Math.floor(finiteNonNeg(rawPag.maxClearedFloor, 0)),
          bestScore: finiteNonNeg(rawPag.bestScore, 0),
          ...(isPlainObject(rawPag.runState) ? { runState: sanitizePagodaRunState(rawPag.runState) } : {}),
        },
    bonds: Array.isArray(src.bonds) ? src.bonds : (isPlainObject(src.bonds) ? src.bonds : []),
    sworn: isPlainObject(src.sworn) ? src.sworn : {},
    factions: isPlainObject(src.factions) ? src.factions : {},
    customKungfu: Array.isArray(src.customKungfu) ? src.customKungfu : [],
    tailoredItems: Array.isArray(src.tailoredItems) ? src.tailoredItems : [],
    platformSettings: isPlainObject(src.platformSettings) ? src.platformSettings : {},
    petStates: isPlainObject(src.petStates) ? src.petStates : {},
    fiefGarrison: isPlainObject(src.fiefGarrison) ? src.fiefGarrison : {},
    bountyState: isPlainObject(src.bountyState) ? src.bountyState : {},
    storySnapshot: isPlainObject(src.storySnapshot) ? src.storySnapshot : undefined,
    discovery: isPlainObject(src.discovery) ? src.discovery : undefined,
    fowRevealed: isPlainObject(src.fowRevealed) ? (src.fowRevealed as Record<string, string[]>) : undefined,
    dlcEnabled: isPlainObject(src.dlcEnabled) ? (src.dlcEnabled as Record<string, boolean>) : undefined,
    fiefLevels: isPlainObject(src.fiefLevels) ? toNumberRecord(src.fiefLevels) : undefined,
    completedBounties: toStringArray(src.completedBounties),
    weather: isPlainObject(src.weather) && typeof src.weather.kind === 'string'
      ? { kind: src.weather.kind, ticksLeft: finiteNonNeg(src.weather.ticksLeft, 0) }
      : undefined,
  };
}

export function parseAndValidateSaveJson(jsonText: string): FullSaveSlotV2 {
  const parsed: unknown = JSON.parse(jsonText);
  if (!isPlainObject(parsed)) {
    throw new Error('Sai định dạng file lưu (không phải đối tượng JSON)');
  }
  if (!isPlainObject(parsed.player) || typeof parsed.mapId !== 'string' || !parsed.mapId.trim()) {
    throw new Error('Sai định dạng file lưu (thiếu player hoặc mapId)');
  }
  return migrateSaveSlot(parsed as Partial<FullSaveSlotV2>);
}

const DB_NAME = 'HeroWuxiaSaveDB';
const STORE_NAME = 'slots';
const DB_VERSION = 1;

function openDB(): Promise<IDBDatabase> {
  if (typeof indexedDB === 'undefined') {
    return Promise.reject(new Error('IndexedDB unavailable'));
  }
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'slotId' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function sanitizeForStorage(slot: FullSaveSlot): FullSaveSlot {
  return JSON.parse(
    JSON.stringify(slot, (_, value) => (value instanceof Set ? [...value] : value)),
  ) as FullSaveSlot;
}

function isQuotaError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const e = err as { name?: string; code?: number; message?: string };
  return (
    e.name === 'QuotaExceededError' ||
    e.name === 'NS_ERROR_DOM_QUOTA_REACHED' ||
    e.code === 22 ||
    e.code === 1014 ||
    /quota/i.test(String(e.message ?? ''))
  );
}

export async function putSaveSlot(slot: FullSaveSlot): Promise<void> {
  const cleanSlot = sanitizeForStorage(slot);
  let idbError: unknown = null;
  try {
    const db = await openDB();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(cleanSlot);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error ?? new Error('Transaction aborted'));
    });
    db.close();
    try {
      localStorage.removeItem(`wuxia_slot_${cleanSlot.slotId}`);
    } catch {
      // ignore
    }
    return;
  } catch (err) {
    idbError = err;
  }
  try {
    localStorage.setItem(`wuxia_slot_${cleanSlot.slotId}`, JSON.stringify(cleanSlot));
  } catch (lsErr) {
    if (isQuotaError(lsErr) || isQuotaError(idbError)) {
      const qErr = new Error('Không thể lưu dữ liệu vào trình duyệt (QuotaExceededError: hết dung lượng lưu trữ)');
      qErr.name = 'QuotaExceededError';
      throw qErr;
    }
    throw new Error('Không thể lưu dữ liệu vào trình duyệt');
  }
}

export async function listSaveSlots(): Promise<FullSaveSlot[]> {
  const bySlotId = new Map<number, FullSaveSlot>();
  try {
    const db = await openDB();
    const list = await new Promise<FullSaveSlot[]>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).getAll();
      req.onsuccess = () => resolve((req.result as FullSaveSlot[]) ?? []);
      req.onerror = () => reject(req.error);
    });
    db.close();
    for (const item of list) {
      if (isPlainObject(item) && typeof item.slotId === 'number') {
        bySlotId.set(item.slotId, item);
      }
    }
  } catch {
    // Fallback below will read localStorage
  }
  for (let i = 0; i <= 6; i++) {
    try {
      const raw = localStorage.getItem('wuxia_slot_' + i);
      if (!raw) continue;
      const parsed = JSON.parse(raw) as unknown;
      if (isPlainObject(parsed) && typeof parsed.slotId === 'number' && !bySlotId.has(parsed.slotId)) {
        bySlotId.set(parsed.slotId, parsed as unknown as FullSaveSlot);
      }
    } catch {
      // Skip inaccessible or corrupt slots.
    }
  }
  return Array.from(bySlotId.values()).sort((a, b) => a.slotId - b.slotId);
}

export async function deleteSaveSlot(slotId: number): Promise<void> {
  try {
    const db = await openDB();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(slotId);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // ignore IDB errors and still clean localStorage
  }
  try {
    localStorage.removeItem('wuxia_slot_' + slotId);
  } catch {
    // unavailable
  }
}

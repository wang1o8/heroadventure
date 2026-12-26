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
    maxClearedFloor: number;
    highestWave: number;
    coin: number;
    purchasedRewards: string[];
  };
  bonds: Record<string, unknown>;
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
  completedBounties?: string[];
  weather?: { kind: string; ticksLeft: number };
}

export function migrateSaveSlot(raw: FullSaveSlot | Partial<FullSaveSlotV2>): FullSaveSlotV2 {
  const src = raw as Partial<FullSaveSlotV2>;
  return {
    ...(raw as FullSaveSlot),
    version: 2,
    tagNums: src.tagNums ?? {},
    activeTimers: Array.isArray(src.activeTimers) ? src.activeTimers : [],
    worldMutations: {
      blockedDoors: src.worldMutations?.blockedDoors ?? [],
      openedGateways: src.worldMutations?.openedGateways ?? [],
      hiddenMisc: src.worldMutations?.hiddenMisc ?? [],
      destroyedBuildings: src.worldMutations?.destroyedBuildings ?? [],
      movedBuildings: src.worldMutations?.movedBuildings ?? {},
      renamedNpcs: src.worldMutations?.renamedNpcs ?? {},
    },
    pagoda: {
      maxClearedFloor: src.pagoda?.maxClearedFloor ?? 0,
      highestWave: src.pagoda?.highestWave ?? 0,
      coin: src.pagoda?.coin ?? 0,
      purchasedRewards: src.pagoda?.purchasedRewards ?? [],
    },
    bonds: src.bonds ?? {},
    sworn: src.sworn ?? {},
    factions: src.factions ?? {},
    customKungfu: Array.isArray(src.customKungfu) ? src.customKungfu : [],
    tailoredItems: Array.isArray(src.tailoredItems) ? src.tailoredItems : [],
    platformSettings: src.platformSettings ?? {},
    petStates: src.petStates ?? {},
    fiefGarrison: src.fiefGarrison ?? {},
    bountyState: src.bountyState ?? {},
    storySnapshot: src.storySnapshot,
    discovery: src.discovery,
    fowRevealed: src.fowRevealed,
    dlcEnabled: src.dlcEnabled,
    completedBounties: src.completedBounties,
    weather: src.weather,
  };
}

const DB_NAME = 'HeroWuxiaSaveDB';
const STORE_NAME = 'slots';
const DB_VERSION = 1;

function openDB(): Promise<IDBDatabase> {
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

export async function putSaveSlot(slot: FullSaveSlot): Promise<void> {
  const cleanSlot = sanitizeForStorage(slot);
  try {
    const db = await openDB();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(cleanSlot);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    try {
      localStorage.setItem(`wuxia_slot_${cleanSlot.slotId}`, JSON.stringify(cleanSlot));
    } catch {
      throw new Error('Không thể lưu dữ liệu vào trình duyệt');
    }
  }
}

export async function listSaveSlots(): Promise<FullSaveSlot[]> {
  try {
    const db = await openDB();
    const list = await new Promise<FullSaveSlot[]>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).getAll();
      req.onsuccess = () => resolve((req.result as FullSaveSlot[]) ?? []);
      req.onerror = () => reject(req.error);
    });
    db.close();
    return list.sort((a, b) => a.slotId - b.slotId);
  } catch {
    const slots: FullSaveSlot[] = [];
    for (let i = 0; i <= 6; i++) {
      try {
        const raw = localStorage.getItem('wuxia_slot_' + i);
        if (raw) slots.push(JSON.parse(raw) as FullSaveSlot);
      } catch {
        // Skip inaccessible or corrupt slots.
      }
    }
    return slots;
  }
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
    try {
      localStorage.removeItem('wuxia_slot_' + slotId);
    } catch {
      // unavailable
    }
  }
}

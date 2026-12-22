import type { SavedPlayerPayload } from './playerState';

export interface FullSaveSlot {
  slotId: number; // 0 = autosave, 1..3 = manual slots
  savedAt: string;
  heroName: string;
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
  acupoints: string[];
  forgeLevels: Record<string, number>;
  npcMotion?: import('../world/npcManager').MotionSave;
  lifeXp?: Record<string, number>;
  profile?: import('./heroAttributes').HeroProfileSystem;
  storyFlags: string[];
  endings: string[];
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

export async function putSaveSlot(slot: FullSaveSlot): Promise<void> {
  try {
    const db = await openDB();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(slot);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // Fallback to localStorage if IndexedDB blocked
    try {
      localStorage.setItem(`wuxia_slot_${slot.slotId}`, JSON.stringify(slot, (_,value) => value instanceof Set ? [...value] : value));
    } catch {
      throw new Error("Không thể lưu dữ liệu vào trình duyệt");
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
    for (let i=0; i<=3; i++) {
      try {
        const raw = localStorage.getItem('wuxia_slot_' + i);
        if (raw) slots.push(JSON.parse(raw));
      } catch { /* Skip inaccessible or corrupt slots. */ }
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
    try { localStorage.removeItem("wuxia_slot_" + slotId); } catch { /* unavailable */ }
  }
}

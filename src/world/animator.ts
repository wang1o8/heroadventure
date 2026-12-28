import { Texture } from 'pixi.js';
import kungfuAnimations from '../combat/kungfuAnimations.json';

// KungfuData.AnimClipName, joined by Uid to the displayed kungfu catalog.
export function kungfuAction(id?: string): AnimAction | undefined {
  const clip = id && (kungfuAnimations as Record<string, string>)[id];
  return clip ? `unity:${clip}` : undefined;
}

export type AnimAction =
  | `unity:${string}`
  | 'stand1'
  | 'stand2'
  | 'walk'
  | 'attack'
  | 'skill'
  | 'hit'
  | 'parry'
  | 'die'
  | 'work1'
  | 'sit'
  | 'rest1'
  | 'rest2'
  | 'rest3'
  | 'sitspe1'
  | 'sitspe2'
  | 'sitspe3'
  | 'qianxing'
  | 'spe1'
  | 'spe2'
  | 'spe3';

export type CharactersManifest = Record<string, Record<string, Record<string, string[]>>>;

export interface AnimationClipMeta {
  /** Exact Unity AnimationClip m_SampleRate (e.g. 6.0 FPS) */
  sr: number;
  /** Exact clip stop time in seconds */
  stop: number;
  /** Whether the clip loops */
  loop: boolean;
  /** Ordered sprite PNG filenames inside public/assets/sprites/ */
  f: string[];
}

export type AnimationClipsMap = Record<string, AnimationClipMeta>;

let sharedManifest: CharactersManifest | null = null;
type AnimatorOverrides = Record<string, Record<string, string>>;
let overrides: AnimatorOverrides = {};
const overrideKeys: Partial<Record<AnimAction, string>> = {
  attack: 'Attack1', skill: 'SAttack1', stand2: 'BattleIdle', stand1: 'Idle', walk: 'Walk',
  hit: 'Hit', parry: 'Parry', die: 'Dead', work1: 'Work1', sit: 'Zuo',
  rest1: 'Meditation1', rest2: 'Rest', qianxing: 'Stealth',
  sitspe1: 'SitLivinga', sitspe2: 'SitLivingb', sitspe3: 'SitLivingc',
};
let sharedClips: AnimationClipsMap | null = null;
const textureCache = new Map<string, Promise<Texture | null>>();

export function setCharactersManifest(m: CharactersManifest): void {
  sharedManifest = m;
}

export function setAnimationClips(clips: AnimationClipsMap, mappings: AnimatorOverrides = {}): void {
  overrides = mappings;
  sharedClips = clips;
}

export function getClipMeta(charId: string, dir: 'Z' | 'B', action: AnimAction): AnimationClipMeta | null {
  if (sharedClips) {
    const exact = sharedClips[`${dir}${charId}_${action}`];
    if (exact && exact.f.length > 0) return exact;
    const key = action.startsWith('unity:') ? action.slice(6) : overrideKeys[action];
    if (key) {
      const mapped = overrides[charId]?.[dir + key];
      if (mapped && sharedClips[mapped]?.f.length) return sharedClips[mapped];
    }
    if (dir === 'B' && key) {
      const front = overrides[charId]?.['Z' + key];
      if (front && sharedClips[front]?.f.length) return sharedClips[front];
    }
    const fallbackZ = sharedClips[`Z${charId}_${action}`];
    if (fallbackZ && fallbackZ.f.length > 0) return fallbackZ;
  }
  if (sharedManifest) {
    const frames = sharedManifest[charId]?.[dir]?.[action] ?? sharedManifest[charId]?.Z?.[action];
    if (frames && frames.length > 0) {
      return {
        sr: action === 'walk' ? 6 : 5,
        stop: frames.length / (action === 'walk' ? 6 : 5),
        loop:
          action === 'stand1' ||
          action === 'stand2' ||
          action === 'walk' ||
          action === 'sit' ||
          action === 'rest1' ||
          action === 'rest2' ||
          action === 'rest3' ||
          action === 'sitspe1' ||
          action === 'sitspe2' ||
          action === 'sitspe3' ||
          action === 'qianxing',
        f: frames,
      };
    }
  }
  return null;
}

/**
 * Fast, non-stalling PNG texture loader using native Image() instead of Pixi Assets.load.
 */
function loadSpriteFrame(fileName: string): Promise<Texture | null> {
  const cached = textureCache.get(fileName);
  if (cached) return cached;

  const p = new Promise<Texture | null>((resolve) => {
    let settled = false;
    const done = (tex: Texture | null) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      resolve(tex);
    };
    const timer = window.setTimeout(() => done(null), 5000);
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => {
      try {
        const tex = Texture.from(img);
        tex.source.scaleMode = 'nearest';
        done(tex);
      } catch {
        done(null);
      }
    };
    img.onerror = () => done(null);
    img.src = `./assets/sprites/${fileName}`;
  });

  textureCache.set(fileName, p);
  // A timeout during a map transition must not poison later loads of this frame.
  void p.then(tex => {
    if (!tex && textureCache.get(fileName) === p) textureCache.delete(fileName);
  });
  return p;
}

export function clipDuration(meta: AnimationClipMeta): number {
  return meta.stop > 0 ? meta.stop : meta.f.length / Math.max(1, meta.sr);
}

// Some clips hold their final sprite beyond the last sampled key.
export function frameAt(meta: AnimationClipMeta, seconds: number): number {
  const duration = clipDuration(meta);
  const t = meta.loop ? seconds % duration : Math.min(duration, seconds);
  const rate = Math.max(meta.sr, meta.f.length / duration);
  return Math.min(meta.f.length - 1, Math.floor(t * rate + 1e-7));
}

interface LoadedClip {
  meta: AnimationClipMeta;
  textures: Texture[];
}

/**
 * Authentic Unity-matched AnimationClip player (exact sampleRate, stopTime, loop & frame order).
 */
export class CharacterAnimator {
  charId: string;
  dir: 'Z' | 'B' = 'Z';
  action: AnimAction = 'stand1';
  private clips = new Map<string, LoadedClip>();
  private clock = 0;

  constructor(charId = '100') {
    this.charId = charId;
  }

  async setCharacter(charId: string): Promise<void> {
    this.charId = charId;
    this.clips.clear();
    this.clock = 0;
    await this.preload(['stand1', 'walk'], ['Z', 'B']);
  }

  async preload(actions: AnimAction[], dirs: ReadonlyArray<'Z' | 'B'> = ['Z']): Promise<void> {
    const owner = this.charId;
    const tasks: Array<Promise<void>> = [];
    for (const d of dirs) {
      for (const act of actions) {
        const key = `${d}:${act}`;
        if (this.clips.has(key)) continue;
        const alternate: Partial<Record<AnimAction, AnimAction>> = {
          spe1: 'spe2',
          spe2: 'spe1',
          sit: 'stand2',
          rest1: 'sit',
          rest2: 'sit',
          rest3: 'sit',
          sitspe1: 'sit',
          sitspe2: 'sit',
          sitspe3: 'sit',
          qianxing: 'walk',
          stand2: 'stand1',
        };
        const alt = alternate[act];
        const meta = getClipMeta(this.charId, d, act) ?? (alt && getClipMeta(this.charId, d, alt));
        if (!meta) continue;
        tasks.push(
          Promise.all(meta.f.map(loadSpriteFrame)).then((loaded) => {
            const ok = loaded.filter((t): t is Texture => t !== null);
            if (owner !== this.charId || !ok.length) return;
            // Preserve key positions even if a single frame fails to decode.
            let previous = ok[0];
            const textures = loaded.map(t => previous = t ?? previous);
            this.clips.set(key, { meta, textures });
            if (this.dir === d && this.action === act) this.clock = 0;
          }),
        );
      }
    }
    await Promise.all(tasks);
  }

  setState(dir: 'Z' | 'B', action: AnimAction): void {
    if (this.dir !== dir || this.action !== action) {
      this.dir = dir;
      this.action = action;
      if (typeof Image !== 'undefined' && !this.clips.has(`${dir}:${action}`)) {
        void this.preload([action], [dir]);
      }
      this.clock = 0;
    }
  }

  sample(dt: number, speedMultiplier = 1): Texture | null {
    const fallbackKey =
      this.action === 'sitspe1' || this.action === 'sitspe2' || this.action === 'sitspe3' ||
      this.action === 'rest1' || this.action === 'rest2' || this.action === 'rest3'
        ? `${this.dir}:sit`
        : this.action === 'qianxing'
          ? `${this.dir}:walk`
          : null;
    const loaded =
      this.clips.get(`${this.dir}:${this.action}`) ??
      (fallbackKey ? this.clips.get(fallbackKey) : undefined) ??
      this.clips.get(`${this.dir}:stand1`) ??
      this.clips.get(`${this.dir}:stand2`) ??
      this.clips.get(`Z:stand2`) ??
      this.clips.get(`Z:stand1`) ??
      this.clips.get(`Z:walk`);

    if (!loaded || loaded.textures.length === 0) return null;
    this.clock += Math.max(0, dt * speedMultiplier);
    return loaded.textures[frameAt(loaded.meta, this.clock)];
  }
}

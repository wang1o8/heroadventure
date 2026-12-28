/**
 * Full Web Audio Manager: per-map BGM (.mp3) + real UI/combat/crafting/story SFX (.wav)
 * with independent BGM/SFX volume controls and autoplay unlock.
 */
import bgmSlots from './bgmSlots.json';

const tracks = new Set(bgmSlots.tracks);
const slots: Record<string, string[][]> = bgmSlots.slots;

// TimeSlot0 and 1 are identical in the supplied BgmConfig. Slot 2 uses
// alternate ambience. Preserve the web game's night boundary.
export function mapMusic(mapId: string, hour: number, fame: number): string | undefined {
  const row = slots['Map_' + mapId];
  const choices = row?.[hour >= 9 || hour <= 2 ? 2 : 0];
  if (!choices) return;
  for (let i = 2; i < choices.length; i += 2) {
    if (choices[i+1] === '名声6级' && fame >= 6 && tracks.has(choices[i])) return choices[i];
  }
  return tracks.has(choices[0]) ? choices[0] : undefined;
}

export interface BgmMapConfig {
  tracks: string[];
  default: string | null;
  maps: Record<string, string>;
}

const PREF_KEY = 'hero_wuxia_audio_v1';

const SFX_ALIASES: Record<string, string> = {
  click: 'dianji1.wav',
  dianji: 'dianji1.wav',
  pageturn: 'PageTurning.wav',
  pageturning: 'PageTurning.wav',
  close: 'guanbi1.wav',
  guanbi: 'guanbi1.wav',
  equip: 'chuandaizhuangbei.wav',
  consume: 'xiaohaoshiwu.wav',
  forge: 'Forge1.wav',
  forge1: 'Forge1.wav',
  forge2: 'Forge2.wav',
  door: 'door.wav',
  opendoor: 'door.wav',
  win: 'Win.wav',
  battlewin: 'battleWin.wav',
  lose: 'Lose.wav',
  battlefailed: 'battleFailed.wav',
  retreat: 'Retreat_1.wav',
  whistle: 'Whistle.wav',
  switch: 'qiehuan1.wav',
  select: 'xuanzhong1.wav',
};

export class AudioManager {
  private readonly cache = new Map<string, HTMLAudioElement>();
  private bgmAudio: HTMLAudioElement | null = null;
  private currentBgmTrack: string | null = null;
  private bgmConfig: BgmMapConfig | null = null;
  private unlocked = false;

  muted = false;
  bgmVolume = 0.32;
  sfxVolume = 0.55;

  constructor() {
    this.loadPrefs();
    const unlock = () => {
      if (this.unlocked) return;
      this.unlocked = true;
      if (this.bgmAudio && !this.muted && this.bgmAudio.paused) {
        void this.bgmAudio.play().catch(() => {});
      }
    };
    window.addEventListener('pointerdown', unlock, { passive: true });
    window.addEventListener('keydown', unlock, { passive: true });
  }

  private loadPrefs(): void {
    try {
      const raw = localStorage.getItem(PREF_KEY);
      if (!raw) return;
      const p = JSON.parse(raw) as Partial<{ muted: boolean; bgmVolume: number; sfxVolume: number }>;
      if (typeof p.muted === 'boolean') this.muted = p.muted;
      if (typeof p.bgmVolume === 'number') this.bgmVolume = Math.max(0, Math.min(1, p.bgmVolume));
      if (typeof p.sfxVolume === 'number') this.sfxVolume = Math.max(0, Math.min(1, p.sfxVolume));
    } catch {
      // ignore
    }
  }

  private savePrefs(): void {
    try {
      localStorage.setItem(
        PREF_KEY,
        JSON.stringify({
          muted: this.muted,
          bgmVolume: this.bgmVolume,
          sfxVolume: this.sfxVolume,
        }),
      );
    } catch {
      // ignore
    }
  }

  setBgmMap(cfg: BgmMapConfig): void {
    this.bgmConfig = cfg;
  }

  preload(files: string[]): void {
    for (const f of files) {
      if (this.cache.has(f)) continue;
      const a = new Audio(`./assets/audio/${f}`);
      a.preload = 'auto';
      a.volume = this.sfxVolume;
      this.cache.set(f, a);
    }
  }

  play(file: string, volume?: number): void {
    if (this.muted || !file || this.sfxVolume <= 0) return;
    try {
      const base = this.cache.get(file);
      const audio = base ? (base.cloneNode() as HTMLAudioElement) : new Audio(`./assets/audio/${file}`);
      audio.volume = Math.max(0, Math.min(1, (volume ?? 1) * this.sfxVolume));
      void audio.play().catch(() => {});
    } catch {
      // ignore
    }
  }

  /**
   * Plays a SoundNode SFX by path/name (e.g. "Sound/door", "Whistle.wav", "skill101").
   */
  playSfx(sfxId: string, volume = 0.85): void {
    if (this.muted || !sfxId || this.sfxVolume <= 0) return;
    const baseName = sfxId.replace(/\\/g, '/').split('/').pop()?.trim() ?? '';
    if (!baseName) return;
    const cleanNoExt = baseName.replace(/\.(wav|mp3|ogg)$/i, '').toLowerCase().replace(/[^a-z0-9_]/g, '');
    const resolved =
      SFX_ALIASES[cleanNoExt] ??
      (/\.(wav|mp3|ogg)$/i.test(baseName) ? baseName : `${baseName}.wav`);
    this.play(resolved, volume);
  }

  playUi(kind: 'click' | 'tab' | 'close' | 'equip' | 'consume' | 'forge' | 'door' | 'win' | 'lose'): void {
    const map: Record<typeof kind, string> = {
      click: 'dianji1.wav',
      tab: 'PageTurning.wav',
      close: 'guanbi1.wav',
      equip: 'chuandaizhuangbei.wav',
      consume: 'xiaohaoshiwu.wav',
      forge: 'Forge1.wav',
      door: 'door.wav',
      win: 'Win.wav',
      lose: 'Lose.wav',
    };
    this.play(map[kind], 0.85);
  }

  playBgmForMap(mapId: string, hour = 5, fame = 0): void {
    if (!this.bgmConfig) return;
    const track = mapMusic(mapId, hour, fame) ?? this.bgmConfig.maps[mapId] ?? this.bgmConfig.default;
    if (track) this.playBgmTrack(track);
  }

  // Keep scripted music intact while the world clock advances.
  refreshMapMusic(mapId: string, hour: number, fame: number): void {
    const current = this.currentBgmTrack;
    if (!current || !slots['Map_' + mapId]?.some(row => row.includes(current))) return;
    this.playBgmForMap(mapId, hour, fame);
  }

  beginBattleMusic(track?: string): () => void {
    const previous = this.currentBgmTrack;
    const battle = track && tracks.has(track) ? track : slots.Battle_0[0][0];
    this.playBgmTrack(battle);
    return () => {
      if (this.currentBgmTrack !== battle) return;
      if (previous) this.playBgmTrack(previous);
      else {
        this.bgmAudio?.pause();
        this.bgmAudio = null;
        this.currentBgmTrack = null;
      }
    };
  }

  playBgmTrack(trackId: string): void {
    if (!trackId) return;
    const cleanTrack = trackId.replace(/\\/g, '/').split('/').pop()?.replace(/\.(mp3|wav|ogg)$/i, '') ?? trackId;
    if (!tracks.has(cleanTrack)) return;
    if (this.currentBgmTrack === cleanTrack && this.bgmAudio) {
      if (!this.muted && this.bgmAudio.paused) {
        void this.bgmAudio.play().catch(() => {});
      }
      return;
    }
    this.currentBgmTrack = cleanTrack;
    if (this.bgmAudio) {
      this.bgmAudio.pause();
      this.bgmAudio.src = '';
    }
    const a = new Audio(`./assets/audio/bgm/${cleanTrack}.mp3`);
    a.loop = true;
    a.volume = this.muted ? 0 : this.bgmVolume;
    this.bgmAudio = a;
    if (!this.muted) {
      void a.play().catch(() => {});
    }
  }

  setBgmVolume(v: number): void {
    this.bgmVolume = Math.max(0, Math.min(1, v));
    if (this.bgmAudio) {
      this.bgmAudio.volume = this.muted ? 0 : this.bgmVolume;
      if (!this.muted && this.bgmVolume > 0 && this.bgmAudio.paused) {
        void this.bgmAudio.play().catch(() => {});
      }
    }
    this.savePrefs();
  }

  setSfxVolume(v: number): void {
    this.sfxVolume = Math.max(0, Math.min(1, v));
    this.savePrefs();
  }

  toggleMute(): boolean {
    this.muted = !this.muted;
    if (this.bgmAudio) {
      this.bgmAudio.volume = this.muted ? 0 : this.bgmVolume;
      if (this.muted) this.bgmAudio.pause();
      else void this.bgmAudio.play().catch(() => {});
    }
    this.savePrefs();
    return this.muted;
  }
}

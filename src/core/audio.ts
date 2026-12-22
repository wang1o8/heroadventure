/**
 * Lightweight Web SFX Manager for real game .wav clips.
 */
export class AudioManager {
  private readonly cache = new Map<string, HTMLAudioElement>();
  muted = false;

  preload(files: string[]): void {
    for (const f of files) {
      if (this.cache.has(f)) continue;
      const a = new Audio(`./assets/audio/${f}`);
      a.preload = 'auto';
      a.volume = 0.55;
      this.cache.set(f, a);
    }
  }

  play(file: string, volume = 0.55): void {
    if (this.muted || !file) return;
    try {
      const base = this.cache.get(file);
      const audio = base ? (base.cloneNode() as HTMLAudioElement) : new Audio(`./assets/audio/${file}`);
      audio.volume = volume;
      void audio.play().catch(() => {
        // Ignore autoplay restrictions
      });
    } catch {
      // Ignore audio errors
    }
  }

  toggleMute(): boolean {
    this.muted = !this.muted;
    return this.muted;
  }
}

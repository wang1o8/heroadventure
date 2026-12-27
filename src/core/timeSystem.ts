/**
 * Traditional 12-Shichen (Canh giờ) Day/Night cycle for authentic Wuxia atmosphere.
 */
export const SHICHEN_NAMES = [
  'Tý', 'Sửu', 'Dần', 'Mão', 'Thìn', 'Tỵ',
  'Ngọ', 'Mùi', 'Thân', 'Dậu', 'Tuất', 'Hợi',
] as const;

export type TimePeriod = 'dawn' | 'day' | 'dusk' | 'night';

export interface TimeSnapshot {
  day: number;
  shichenIndex: number; // 0..11
  shichenName: string;
  period: TimePeriod;
  ambientColor: string;
  ambientAlpha: number;
}

export class TimeSystem {
  day = 1;
  /** Continuous value in [0, 12) */
  hour = 4.0; // Start at Thìn (morning in Vô Danh Tiểu Thôn)
  /** Real seconds per 1 canh giờ */
  private readonly secondsPerShichen = 25;

  tick(dt: number): void {
    if (!Number.isFinite(dt) || dt <= 0) return;
    this.hour += dt / this.secondsPerShichen;
    while (this.hour >= 12) {
      this.hour -= 12;
      this.day++;
    }
  }

  advanceShichen(count = 1): void {
    if (!Number.isFinite(count) || count <= 0) return;
    this.hour += count;
    while (this.hour >= 12) {
      this.hour -= 12;
      this.day++;
    }
  }

  getSnapshot(): TimeSnapshot {
    const idx = Math.floor(this.hour) % 12;
    let period: TimePeriod = 'day';
    let ambientColor = '#000000';
    let ambientAlpha = 0;

    if (idx === 2 || idx === 3) {
      period = 'dawn';
      ambientColor = '#f4b56a';
      ambientAlpha = 0.08;
    } else if (idx >= 4 && idx <= 7) {
      period = 'day';
      ambientColor = '#000000';
      ambientAlpha = 0;
    } else if (idx === 8 || idx === 9) {
      period = 'dusk';
      ambientColor = '#d46a3a';
      ambientAlpha = 0.14;
    } else {
      period = 'night';
      ambientColor = '#0a1428';
      ambientAlpha = 0.28;
    }

    return {
      day: this.day,
      shichenIndex: idx,
      shichenName: SHICHEN_NAMES[idx],
      period,
      ambientColor,
      ambientAlpha,
    };
  }
}

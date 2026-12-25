/**
 * Easter Egg Admin Mode:
 * Creating a character named "Khoi nguyen" (accent/case/spacing insensitive)
 * unlocks everything immediately for rapid testing (all traits, 9999 trait pts,
 * all 449 maps & 8 regions, Fief Gia Vien, all 614 kungfu, 99 Dao points,
 * 99,999 Silver, all 163 achievements, and quick-jump/story triggers).
 */

export function normalizeVietnameseName(raw: string): string {
  return raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'd')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

export function isAdminSecretName(rawName: string): boolean {
  const norm = normalizeVietnameseName(rawName);
  const compact = norm.replace(/\s+/g, '');
  return (
    norm === 'khoi nguyen' ||
    compact === 'khoinguyen'
  );
}

const ADMIN_KEY = 'wuxia_admin_mode_v1';

export class AdminModeState {
  enabled = false;

  constructor() {
    try {
      this.enabled = localStorage.getItem(ADMIN_KEY) === '1';
    } catch {
      this.enabled = false;
    }
  }

  setEnabled(val: boolean): void {
    this.enabled = val;
    try {
      localStorage.setItem(ADMIN_KEY, val ? '1' : '0');
    } catch {
      // ignore
    }
  }
}

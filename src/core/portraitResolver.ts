/**
 * Resolves character portraits cleanly by exact Unity PathID (zero _1/_2 name collisions!),
 * with DLC 3 (Họa Quyển Mỹ Nhân) expanded portrait support.
 * Backed by public/data/portrait_by_name.json, public/assets/portraits_exact/<PathID>.png,
 * and public/assets/portraits_dlc3/dlc3_<id>.png.
 */

export interface Dlc3PortraitEntry {
  id: string;
  name?: string;
  image: string;
}

const KNOWN_DLC3_FILES: Record<string, string> = {
  '105': './assets/portraits_dlc3/dlc3_105.png',
  '115-2': './assets/portraits_dlc3/dlc3_115-2.png',
  '115-2_a': './assets/portraits_dlc3/dlc3_115-2_a.png',
  '137': './assets/portraits_dlc3/dlc3_137.png',
  '165': './assets/portraits_dlc3/dlc3_165.png',
  '212-2_a': './assets/portraits_dlc3/dlc3_212-2_a.png',
  '213_b': './assets/portraits_dlc3/dlc3_213_b.png',
  '222-1': './assets/portraits_dlc3/dlc3_222-1.png',
  '233-1': './assets/portraits_dlc3/dlc3_233-1.png',
  '255-2': './assets/portraits_dlc3/dlc3_255-2.png',
  '269': './assets/portraits_dlc3/dlc3_269.png',
  '320': './assets/portraits_dlc3/dlc3_320.png',
  '334': './assets/portraits_dlc3/dlc3_334.png',
  '365_b': './assets/portraits_dlc3/dlc3_365_b.png',
  'alt1_100_m': './assets/portraits_dlc3/dlc3_alt1_100_m.png',
  'alt1_345': './assets/portraits_dlc3/dlc3_alt1_345.png',
};

let byName: Record<string, string[]> = {};
let dlc3ById: Record<string, string> = { ...KNOWN_DLC3_FILES };
let dlc3Enabled = true;

export function setPortraitIndex(map: Record<string, string[]>): void {
  byName = map;
}

export function setDlc3Portraits(entries: Dlc3PortraitEntry[]): void {
  const next: Record<string, string> = { ...KNOWN_DLC3_FILES };
  for (const e of entries) {
    if (!e?.id || !e?.image) continue;
    const rawKey = e.id.startsWith('dlc3_') ? e.id.slice(5) : e.id;
    next[e.id] = e.image;
    next[rawKey] = e.image;
  }
  dlc3ById = next;
}

export function setDlc3PortraitEnabled(enabled: boolean): void {
  dlc3Enabled = enabled;
}

export function isDlc3PortraitAvailable(portraitId: string): boolean {
  const clean = portraitId.replace(/^dlc3_/, '');
  return Boolean(dlc3ById[portraitId] || dlc3ById[clean]);
}

export function getDlc3PortraitUrl(portraitId: string): string | null {
  if (portraitId.startsWith('./assets/portraits_dlc3/')) return portraitId;
  if (dlc3ById[portraitId]) return dlc3ById[portraitId];
  const clean = portraitId.replace(/^dlc3_/, '');
  if (dlc3ById[clean]) return dlc3ById[clean];
  if (portraitId.startsWith('dlc3_')) {
    return `./assets/portraits_dlc3/${portraitId.endsWith('.png') ? portraitId : `${portraitId}.png`}`;
  }
  return null;
}

const DEFAULT_FALLBACK_PORTRAIT = './assets/portraits_exact/-9142582866511476932.png';

export function resolvePortraitUrl(
  portraitIdOrPathId: string,
  opts?: { variantIndex?: number; preferDlc3?: boolean },
): string {
  const variantIndex = opts?.variantIndex ?? 0;
  if (!portraitIdOrPathId) {
    const defaultList = byName['100'];
    if (defaultList && defaultList.length > 0) {
      return `./assets/portraits_exact/${defaultList[0]}.png`;
    }
    return DEFAULT_FALLBACK_PORTRAIT;
  }
  if (portraitIdOrPathId.startsWith('./assets/') || portraitIdOrPathId.startsWith('/assets/')) {
    return portraitIdOrPathId;
  }

  if (portraitIdOrPathId.startsWith('dlc3_')) {
    const dlc3Url = getDlc3PortraitUrl(portraitIdOrPathId);
    if (dlc3Url) return dlc3Url;
  }

  if (dlc3Enabled && opts?.preferDlc3) {
    const dlc3Url = getDlc3PortraitUrl(portraitIdOrPathId);
    if (dlc3Url) return dlc3Url;
  }

  const lookupKey = portraitIdOrPathId.startsWith('C_')
    ? portraitIdOrPathId.slice(2)
    : portraitIdOrPathId;

  const list = byName[lookupKey] ?? byName[portraitIdOrPathId];
  if (list && list.length > 0) {
    const pid = list[Math.min(variantIndex, list.length - 1)];
    return `./assets/portraits_exact/${pid}.png`;
  }
  const base = lookupKey.split('-')[0];
  const baseList = byName[base];
  if (baseList && baseList.length > 0) {
    return `./assets/portraits_exact/${baseList[0]}.png`;
  }
  if (/^-?\d{7,}$/.test(lookupKey)) {
    return `./assets/portraits_exact/${lookupKey}.png`;
  }
  const defaultList = byName['100'];
  if (defaultList && defaultList.length > 0) {
    return `./assets/portraits_exact/${defaultList[0]}.png`;
  }
  return DEFAULT_FALLBACK_PORTRAIT;
}

export function getPortraitUrl(portraitIdOrPathId: string, variantIndex = 0): string {
  return resolvePortraitUrl(portraitIdOrPathId, { variantIndex });
}

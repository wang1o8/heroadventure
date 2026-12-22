/**
 * Resolves character portraits cleanly by exact Unity PathID (zero _1/_2 name collisions!).
 * Backed by public/data/portrait_by_name.json and public/assets/portraits_exact/<PathID>.png.
 */
let byName: Record<string, string[]> = {};

export function setPortraitIndex(map: Record<string, string[]>): void {
  byName = map;
}

export function getPortraitUrl(portraitIdOrPathId: string, variantIndex = 0): string {
  const list = byName[portraitIdOrPathId];
  if (list && list.length > 0) {
    const pid = list[Math.min(variantIndex, list.length - 1)];
    return `./assets/portraits_exact/${pid}.png`;
  }
  const base = portraitIdOrPathId.split('-')[0];
  const baseList = byName[base];
  if (baseList && baseList.length > 0) {
    return `./assets/portraits_exact/${baseList[0]}.png`;
  }
  return `./assets/portraits_exact/${portraitIdOrPathId}.png`;
}

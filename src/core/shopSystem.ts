import type { EquipSlot, StatBonus } from './playerState';

export const MAX_FORGE_LEVEL = 5;

export class ForgeSystem {
  levels: Partial<Record<EquipSlot, number>> = {};

  getLevel(slot: EquipSlot): number {
    return this.levels[slot] ?? 0;
  }

  getUpgradeCost(slot: EquipSlot): number {
    const lv = this.getLevel(slot);
    return 60 + lv * 75;
  }

  upgrade(slot: EquipSlot): boolean {
    const lv = this.getLevel(slot);
    if (lv >= MAX_FORGE_LEVEL) return false;
    this.levels[slot] = lv + 1;
    return true;
  }

  getTotalBonus(): Required<StatBonus> {
    const w = this.getLevel('weapon');
    const a = this.getLevel('armor');
    const c = this.getLevel('accessory');
    return {
      maxHp: a * 20 + c * 10,
      maxMp: c * 15,
      atk: w * 6,
      def: a * 3,
      spd: c * 1 + Math.floor(w / 2),
    };
  }

  reset(): void {
    this.levels = {};
  }
}

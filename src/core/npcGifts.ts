import type { ItemDef } from './playerState';
import type { NpcDef } from '../types';

export type GiftAffinity = 'love' | 'like' | 'normal';

export interface NpcPreferenceProfile {
  tags: string[];
  check: (item: ItemDef) => GiftAffinity;
}

/**
 * Authentic Hero's Adventure NPC Gift Preference evaluator.
 * Evaluates real items from the player's Bag against NPC role, faction, and item rarity/type!
 */
export function getNpcPreferences(npc: NpcDef): NpcPreferenceProfile {
  const txt = `${npc.name} ${npc.title} ${npc.faction}`.toLowerCase();

  if (/lang trung|dược|y sư|thầy thuốc|bạch/.test(txt)) {
    return {
      tags: ['Thảo dược', 'Đan dược', 'Tiêu hao'],
      check: (it) => {
        if (/thảo|đan|thuốc|hoàn|dược|trà/i.test(it.name + ' ' + it.desc)) return 'love';
        if (it.type === 'consumable' || it.category === 'material') return 'like';
        return 'normal';
      },
    };
  }
  if (/thiết tượng|rèn|tướng|kiếm|đao|thương|sư phụ|chưởng môn|yến ca hành|lạc thiên tuyết|thần bộ/.test(txt)) {
    return {
      tags: ['Binh khí', 'Khoáng thạch', 'Bí tịch', 'Rượu'],
      check: (it) => {
        if (it.type === 'equipment' || it.category === 'book' || /rượu|tửu|kiếm|đao|khoáng|thiết/i.test(it.name)) return 'love';
        if ((it.rarityTier ?? 0) >= 2 || it.category === 'material') return 'like';
        return 'normal';
      },
    };
  }
  if (/tứ nương|tửu|khách điếm|đầu bếp|quán|nương|cô nương|thanh thanh|sư sư/.test(txt)) {
    return {
      tags: ['Trang sức', 'Rượu & Thực phẩm', 'Kỳ trân'],
      check: (it) => {
        if (it.slot === 'accessory' || /rượu|trà|bánh|thịt|cá|ngọc|trâm|hoa/i.test(it.name + ' ' + it.desc)) return 'love';
        if (it.type === 'consumable' || (it.rarityTier ?? 0) >= 2) return 'like';
        return 'normal';
      },
    };
  }
  if (/nho|thư sinh|học|sách|trưởng thôn|thôn trưởng|bao đả thính/.test(txt)) {
    return {
      tags: ['Sách cổ & Bí tịch', 'Trà', 'Đồ ăn'],
      check: (it) => {
        if (it.category === 'book' || /trà|sách|thư|bút|giấy|tửu/i.test(it.name + ' ' + it.desc)) return 'love';
        if (it.type === 'consumable') return 'like';
        return 'normal';
      },
    };
  }
  return {
    tags: ['Thực phẩm', 'Vật liệu', 'Trang bị quý'],
    check: (it) => {
      if ((it.rarityTier ?? 0) >= 2) return 'love';
      if (it.type === 'consumable' || it.category === 'material') return 'like';
      return 'normal';
    },
  };
}

export function computeGiftFavorGain(item: ItemDef, affinity: GiftAffinity): number {
  const rarityBonus = (item.rarityTier ?? 0) * 4;
  if (affinity === 'love') return 18 + rarityBonus;
  if (affinity === 'like') return 10 + Math.round(rarityBonus * 0.7);
  return 5 + Math.round(rarityBonus * 0.4);
}

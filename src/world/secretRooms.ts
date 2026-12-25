/**
 * Authentic Hero's Adventure Hidden Secret Rooms / Locked Chambers registry.
 * Secret rooms (Mật thất, Địa lao, Mật đạo, Tàng Kinh Lâu) remain completely hidden & blocked
 * until unlocked via their authentic in-world mechanism, story flag, or Admin mode ('Khoi nguyen').
 */

export interface SecretRoomRule {
  mapId: string;
  flag: string;
  name: string;
  hint: string;
}

export const SECRET_ROOM_RULES: Record<string, SecretRoomRule> = {
  '1302': {
    mapId: '1302',
    flag: 'secret_1302_open',
    name: 'Miếu hoang · Mật thất',
    hint: 'Hãy bái lạy tượng Thổ Địa / kiểm tra bàn thờ trong Phá Miếu (1301) để mở cơ quan ẩn!',
  },
  '1102': {
    mapId: '1102',
    flag: 'secret_1102_open',
    name: 'Nhà trưởng thôn · Mật thất',
    hint: 'Cần mở cơ quan ẩn bên trong Nhà trưởng thôn (1101) (Cơ quan Lv.1 hoặc chìa khóa).',
  },
  '2023': {
    mapId: '2023',
    flag: 'secret_2023_open',
    name: 'Tàng Kinh Lâu · Tầng 1',
    hint: 'Cấm địa Thích Pháp Tự — cần đạt danh vọng môn phái hoặc mở cơ quan ẩn.',
  },
  '2024': {
    mapId: '2024',
    flag: 'secret_2024_open',
    name: 'Tàng Kinh Lâu · Tầng 2',
    hint: 'Cần mở khóa Tàng Kinh Lâu tầng 1 trước.',
  },
  '2025': {
    mapId: '2025',
    flag: 'secret_2025_open',
    name: 'Tàng Kinh Lâu · Tầng 3',
    hint: 'Cần mở khóa Tàng Kinh Lâu tầng 2 trước.',
  },
  '2063': {
    mapId: '2063',
    flag: 'secret_2063_open',
    name: 'Mật thất',
    hint: 'Cửa mật thất đang khóa kín — hãy tìm cơ quan mở khóa trong khu vực này.',
  },
  '2313': {
    mapId: '2313',
    flag: 'secret_2313_open',
    name: 'Kỷ phủ mật thất',
    hint: 'Cơ quan Kỷ phủ chưa mở.',
  },
  '2345': {
    mapId: '2345',
    flag: 'secret_2345_open',
    name: 'Mật thất không cửa sổ',
    hint: 'Mật thất đang phong kín — cần cơ quan cốt truyện.',
  },
  '20120': {
    mapId: '20120',
    flag: 'secret_20120_open',
    name: 'Sở Tương Đinh gia · Mật thất',
    hint: 'Cần mở cơ quan mật thất tại Đinh gia.',
  },
};

const SECRET_NAME_RX = /(mật thất|mật đạo|địa lao|bảo khố|tàng kinh)/i;

export function getSecretRule(mapId: string, mapName?: string): SecretRoomRule | null {
  const exact = SECRET_ROOM_RULES[mapId];
  if (exact) return exact;
  if (mapName && SECRET_NAME_RX.test(mapName)) {
    return {
      mapId,
      flag: `secret_${mapId}_open`,
      name: mapName,
      hint: 'Mật thất ẩn đang khóa kín — cần kích hoạt cơ quan hoặc tiến độ cốt truyện.',
    };
  }
  return null;
}

export function isSecretMapLocked(
  mapId: string,
  mapName: string | undefined,
  flags: Set<string>,
  isAdmin: boolean,
): boolean {
  if (isAdmin) return false;
  const rule = getSecretRule(mapId, mapName);
  if (!rule) return false;
  return !flags.has(rule.flag);
}

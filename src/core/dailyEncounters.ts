export interface DailyEncounters {
  day: number;
  subdued: string[];
  defeated: string[];
  cooldown: number;
}

export function dailyEncounters(day: number, data?: Partial<DailyEncounters>): DailyEncounters {
  const valid = data?.day === day ? data : undefined;
  const ids = (xs?: string[]) => Array.isArray(xs)
    ? [...new Set(xs.filter(x => typeof x === 'string' && x.length > 0))] : [];
  const cooldown = valid?.cooldown;
  return { day, subdued: ids(valid?.subdued), defeated: ids(valid?.defeated),
    cooldown: typeof cooldown === 'number' && Number.isFinite(cooldown)
      ? Math.max(0, Math.min(12, cooldown)) : 0 };
}

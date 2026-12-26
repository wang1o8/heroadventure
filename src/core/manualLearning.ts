import type { KungfuSystem } from './kungfuSystem';
import type { PlayerState } from './playerState';

export function manualLearning(player: PlayerState, kungfu: KungfuSystem, stats: () => Record<string, number>) {
  function inspect(itemId: string) {
    const name = player.getItem(itemId)?.kungfuLearn;
    if (!name || player.getItemQty(itemId) < 1) return;
    const byId = kungfu.getKungfu('kf_' + itemId);
    const skill = byId?.name === name ? byId : kungfu.catalog.find(k => k.name === name);
    if (!skill) return;
    const known = kungfu.levels[skill.id] > 0;
    const values = stats();
    const labels: Record<string,string> = {MP:'Nội lực tối đa', FIST:'Quyền chưởng', SWD:'Kiếm', BLD:'Đao', LW:'Binh khí dài', SW:'Binh khí ngắn', 'lớn Cao Chuyên thuộc Trị':'Sở trường cao nhất'};
    const missing = (skill.reqProps ?? []).flatMap(({k,v:[min,max]}) => {
      const value = values[k];
      if (value >= min && (max < 0 || value <= max)) return [];
      return [`${labels[k] ?? k} ${value ?? '?'} (cần ${max < 0 ? '≥ ' + min : min + '–' + max})`];
    });
    return {itemId, skill, ready: !known && !missing.length, label: known ? 'Đã học' : missing.join(' · ') || 'Học ' + skill.name};
  }
  function owned() {
    return player.inventory.flatMap(({itemId}) => {
      const manual = inspect(itemId);
      return manual ? [manual] : [];
    });
  }
  function learn(itemId: string) {
    const manual = inspect(itemId);
    if (!manual?.ready || !kungfu.learnKungfu(manual.skill.id).ok) return;
    player.removeItem(itemId, 1);
    return manual.skill;
  }
  return {inspect, owned, learn};
}
export type ManualActions = Pick<ReturnType<typeof manualLearning>, 'inspect' | 'owned'> & { learn: (itemId: string) => void };

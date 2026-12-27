import type { KungfuSystem } from '../core/kungfuSystem';
import type { NpcDef } from '../types';
import type { HeroProfileSystem } from '../core/heroAttributes';
import type { LifeSkillSystem } from '../core/lifeSkills';
import type { PlayerState } from '../core/playerState';
import type { RelationStore } from '../core/relations';
import type { NpcCalendar } from '../world/npcCalendar';

interface PropertyState {
  kungfu: KungfuSystem;
  syncDiscovery(): void;
  heroProfile: HeroProfileSystem;
  lifeSkills: LifeSkillSystem;
  player: PlayerState;
  relations: RelationStore;
  readonly calendar: NpcCalendar;
  hp: number;
  mp: number;
  findNpcByUid(uid?: number): NpcDef | undefined;
  getTotalHeroStats(): { maxHp: number; maxMp: number; atk: number; def: number; spd: number };
}

export function createStoryProperties(state: PropertyState) {
  const { kungfu, syncDiscovery, heroProfile, lifeSkills, player, relations, findNpcByUid, getTotalHeroStats } = state;
  function getFameLevel(pts = heroProfile.fame): number {
    if (!Number.isFinite(pts) || pts <= 0) return 1;
    if (pts >= 12000) return 10;
    if (pts >= 8000) return 9;
    if (pts >= 5000) return 8;
    if (pts >= 3000) return 7;
    if (pts >= 1800) return 6;
    if (pts >= 1000) return 5;
    if (pts >= 600) return 4;
    if (pts >= 300) return 3;
    if (pts >= 100) return 2;
    return 1;
  }

  function getStoryPropertyValue(propName: string, npcUid?: number): number {
    const p = (propName || '').trim();
    const low = p.toLowerCase();
    if (npcUid && npcUid > 0) {
      const npc = findNpcByUid(npcUid);
      if (low === 'fame_level' || low === 'thanh danh cấp bậc' || low === 'cấp danh vọng') {
        return getFameLevel(npc ? relations.getFavor(npc.id, npc.initialFavor) : 1);
      }
      if (low === 'fame' || low === 'rep') return npc ? relations.getFavor(npc.id, npc.initialFavor) : 0;
      const prof = state.calendar.getNpcProfile(npcUid);
      if (prof) {
        if (low === 'level' || low === 'lv' || low === 'cấp độ' || low === 'đẳng cấp') return prof.level;
        if (low === 'tý lực') return prof.stats.str;
        if (low === 'thể chất') return prof.stats.con;
        if (low === 'mẫn tiệp') return prof.stats.dex;
        if (low === 'ngộ tính' || low === 'int') return prof.stats.int;
        if (low === 'phúc duyên') return prof.stats.luk;
      }
      return 0;
    }

    const eff = getTotalHeroStats();
    if (low === 'fame_level' || low === 'thanh danh cấp bậc' || low === 'cấp danh vọng') {
      return getFameLevel(heroProfile.fame);
    }
    if (low === 'fame' || low === 'rep' || low.includes('thanh danh') || low.includes('danh vọng')) {
      return heroProfile.fame;
    }
    if (low === 'level' || low === 'lv' || low === 'cấp độ' || low === 'đẳng cấp') return player.level;
    if (low === 'kinh nghiệm') return player.exp;
    if (low === 'max_hp' || low === 'maxhp' || low === 'sinh lực tối đa') return eff.maxHp;
    if (low === 'hp' || low === 'cur_hp' || low === 'đỡ tiền hp' || low.includes('sinh lực')) {
      return Math.min(eff.maxHp, state.hp);
    }
    if (low === 'max_mp' || low === 'maxmp' || low === 'nội lực tối đa') return eff.maxMp;
    if (low === 'mp' || low === 'cur_mp' || low.includes('nội lực')) return Math.min(eff.maxMp, state.mp);
    if (low === 'max_stamina' || low === 'maxstamina') return heroProfile.maxStamina;
    if (low === 'stamina' || low === 'đội ngũ thể lực' || low.includes('thể lực')) return heroProfile.stamina;
    if (low === 'max_mood' || low === 'maxmood') return heroProfile.maxMood;
    if (low === 'mood' || low.includes('tâm tình')) return heroProfile.mood;
    if (low === 'silver' || low === 'money' || low === 'bạc') return player.silver;
    if (low === 'công kích') return eff.atk;
    if (low === 'phòng ngự') return eff.def;
    if (low === 'khinh công' || low === 'lw') return eff.spd;

    // Five attributes
    if (low === 'tý lực' || low.includes('lực tay')) return heroProfile.attrs.strength;
    if (low === 'thể chất') return heroProfile.attrs.constitution;
    if (low === 'mẫn tiệp' || low.includes('nhanh nhẹn')) return heroProfile.attrs.agility;
    if (low === 'ngộ tính' || low === 'int') return heroProfile.attrs.intelligence;
    if (low === 'phúc duyên') return heroProfile.attrs.luck;

    // Six virtues (Vietnamese & Unity BENE/RIGH/PRO/TRUST/WIS/COUR)
    if (low === 'nhân đức' || low === 'bene') return heroProfile.virtues.benevolence;
    if (low === 'nghĩa khí' || low === 'righ') return heroProfile.virtues.righteousness;
    if (low === 'lễ tiết' || low === 'pro') return heroProfile.virtues.etiquette;
    if (low === 'tín dụng' || low === 'trust') return heroProfile.virtues.credibility;
    if (low === 'trí tuệ' || low === 'wis') return heroProfile.virtues.wisdom;
    if (low === 'dũng khí' || low === 'cour') return heroProfile.virtues.courage;

    // Weapon masteries (Vietnamese & Unity FIST/SWD/BLD/SW)
    if (low === 'quyền chưởng' || low === 'fist') return heroProfile.weaponMasteries.fist;
    if (low === 'ngự kiếm' || low === 'swd') return heroProfile.weaponMasteries.sword;
    if (low === 'sái đao' || low === 'bld') return heroProfile.weaponMasteries.blade;
    if (low === 'trường binh') return heroProfile.weaponMasteries.spear;
    if (low === 'đoản binh' || low === 'sw') return heroProfile.weaponMasteries.short;
    if (low === 'âm luật' || low === 'nhạc khí') return heroProfile.weaponMasteries.music;

    // Life skills (canonical, short & all 24+ Kỹ Năng_* aliases)
    const lsAlias: Record<string, string> = {
      ls_mining: 'ls_mining',
      'kỹ năng_hái tập_lấy quặng': 'ls_mining',
      ls_logging: 'ls_logging',
      'kỹ năng_hái tập_đốn củi': 'ls_logging',
      ls_herb: 'ls_herb',
      'kỹ năng_hái tập_hái thuốc': 'ls_herb',
      ls_fish: 'ls_fish',
      'kỹ năng_hái tập_câu ngư': 'ls_fish',
      ls_bug: 'ls_bug',
      'kỹ năng_hái tập_bắt trùng': 'ls_bug',
      ls_tame: 'ls_tame',
      ls_taming: 'ls_tame',
      ls_beast_speak: 'ls_tame',
      'kỹ năng_sinh giữ_tuần thú': 'ls_tame',
      ls_map: 'ls_map',
      'kỹ năng_sinh giữ_biết đồ': 'ls_map',
      ls_explore: 'ls_explore',
      'kỹ năng_sinh giữ_thăm dò': 'ls_explore',
      ls_commerce: 'ls_commerce',
      'kỹ năng_sinh giữ_kinh thương': 'ls_commerce',
      ls_eloquence: 'ls_eloquence',
      'kỹ năng_sinh giữ_khẩu tài': 'ls_eloquence',
      ls_ambush: 'ls_ambush',
      'kỹ năng_thị đá_tập kích': 'ls_ambush',
      ls_mechanism: 'ls_mechanism',
      'kỹ năng_thị đá_cơ quan': 'ls_mechanism',
      ls_poison: 'ls_poison',
      'kỹ năng_thị đá_hạ độc': 'ls_poison',
      ls_acupoint: 'ls_acupoint',
      'kỹ năng_thị đá_điểm huyệt': 'ls_acupoint',
      ls_steal: 'ls_steal',
      'kỹ năng_thị đá_ngầm lấy': 'ls_steal',
      ls_weapon: 'ls_weapon',
      'kỹ năng_chế tạo_binh khí': 'ls_weapon',
      ls_armor: 'ls_armor',
      'kỹ năng_chế tạo_hộ giáp': 'ls_armor',
      ls_cook: 'ls_cook',
      ls_cooking: 'ls_cook',
      'kỹ năng_chế tạo_đồ ăn': 'ls_cook',
      ls_alchemy: 'ls_alchemy',
      ls_medicine: 'ls_medicine',
      'kỹ năng_chế tạo_đan dược': 'ls_medicine',
      'kỹ năng_giám định_đan dược': 'ls_medicine',
      ls_tool: 'ls_tool',
      ls_craft: 'ls_tool',
      'kỹ năng_chế tạo_trang sức': 'ls_tool',
      'kỹ năng_chế tạo_hợp thành': 'ls_tool',
      ls_antique: 'ls_antique',
      'kỹ năng_giám định_đồ cổ': 'ls_antique',
      'kỹ năng_giám định_trang sức': 'ls_antique',
      ls_accessory: 'ls_accessory',
      ls_books: 'ls_books',
      ls_book: 'ls_books',
      'kỹ năng_giám định_thư tịch': 'ls_books',
      ls_calligraphy: 'ls_calligraphy',
      ls_painting: 'ls_calligraphy',
      'kỹ năng_giám định_tranh chữ': 'ls_calligraphy',
    };
    if (lsAlias[low]) return lifeSkills.getLevel(lsAlias[low]);
    if (low === 'tox' || low === 'độc thuật') return lifeSkills.getLevel('ls_poison') * 25;
    if (low === 'y thuật') return lifeSkills.getLevel('ls_medicine') * 25;
    if (low === 'ám khí') return Math.max(heroProfile.weaponMasteries.short, lifeSkills.getLevel('ls_ambush') * 35);
    if (low === 'võ học thường thức') return kungfu.getLearnedList().length * 5;
    return 0;
  }

  function applyStoryPropertyDelta(propName: string, delta: number, vMode = 0, _npcUid?: number): void {
    const low = (propName || '').trim().toLowerCase();
    const applyNum = (cur: number, min: number, max: number) =>
      Math.max(min, Math.min(max, vMode === 1 ? delta : cur + delta));

    if (low === 'fame' || low === 'fame_level' || low === 'rep' || low.includes('danh vọng') || low.includes('thanh danh')) {
      heroProfile.fame = Math.max(0, vMode === 1 ? delta : heroProfile.fame + delta);
    } else if (low === 'stamina' || low === 'đội ngũ thể lực' || low.includes('thể lực')) {
      heroProfile.stamina = applyNum(heroProfile.stamina, 0, heroProfile.maxStamina);
    } else if (low === 'mood' || low.includes('tâm tình')) {
      heroProfile.mood = applyNum(heroProfile.mood, 0, heroProfile.maxMood);
    } else if (low === 'hp' || low === 'cur_hp' || low === 'đỡ tiền hp' || low.includes('sinh lực')) {
      const eff = getTotalHeroStats();
      state.hp = applyNum(state.hp, 1, eff.maxHp);
    } else if (low === 'mp' || low === 'cur_mp' || low.includes('nội lực')) {
      const eff = getTotalHeroStats();
      state.mp = applyNum(state.mp, 0, eff.maxMp);
    } else if (low === 'nhân đức' || low === 'bene') {
      heroProfile.virtues.benevolence = applyNum(heroProfile.virtues.benevolence, -100, 100);
    } else if (low === 'nghĩa khí' || low === 'righ') {
      heroProfile.virtues.righteousness = applyNum(heroProfile.virtues.righteousness, -100, 100);
    } else if (low === 'lễ tiết' || low === 'pro') {
      heroProfile.virtues.etiquette = applyNum(heroProfile.virtues.etiquette, -100, 100);
    } else if (low === 'tín dụng' || low === 'trust') {
      heroProfile.virtues.credibility = applyNum(heroProfile.virtues.credibility, -100, 100);
    } else if (low === 'trí tuệ' || low === 'wis') {
      heroProfile.virtues.wisdom = applyNum(heroProfile.virtues.wisdom, -100, 100);
    } else if (low === 'dũng khí' || low === 'cour') {
      heroProfile.virtues.courage = applyNum(heroProfile.virtues.courage, -100, 100);
    } else if (low === 'tý lực' || low.includes('lực tay')) {
      heroProfile.attrs.strength = applyNum(heroProfile.attrs.strength, 1, 99);
    } else if (low === 'thể chất') {
      heroProfile.attrs.constitution = applyNum(heroProfile.attrs.constitution, 1, 99);
    } else if (low === 'mẫn tiệp' || low === 'lw' || low.includes('nhanh nhẹn')) {
      heroProfile.attrs.agility = applyNum(heroProfile.attrs.agility, 1, 99);
    } else if (low === 'ngộ tính' || low === 'int') {
      heroProfile.attrs.intelligence = applyNum(heroProfile.attrs.intelligence, 1, 99);
    } else if (low === 'phúc duyên') {
      heroProfile.attrs.luck = applyNum(heroProfile.attrs.luck, 1, 99);
    } else if (low === 'quyền chưởng' || low === 'fist') {
      heroProfile.weaponMasteries.fist = applyNum(heroProfile.weaponMasteries.fist, 0, 999);
    } else if (low === 'ngự kiếm' || low === 'swd') {
      heroProfile.weaponMasteries.sword = applyNum(heroProfile.weaponMasteries.sword, 0, 999);
    } else if (low === 'sái đao' || low === 'bld') {
      heroProfile.weaponMasteries.blade = applyNum(heroProfile.weaponMasteries.blade, 0, 999);
    } else if (low === 'trường binh') {
      heroProfile.weaponMasteries.spear = applyNum(heroProfile.weaponMasteries.spear, 0, 999);
    } else if (low === 'đoản binh' || low === 'sw') {
      heroProfile.weaponMasteries.short = applyNum(heroProfile.weaponMasteries.short, 0, 999);
    } else if (low === 'âm luật' || low === 'nhạc khí') {
      heroProfile.weaponMasteries.music = applyNum(heroProfile.weaponMasteries.music, 0, 999);
    } else if (low === 'tox' || low === 'độc thuật') {
      if (delta > 0) lifeSkills.recordActivity('ls_poison', Math.max(10, delta));
    } else if (low === 'kinh nghiệm') {
      if (delta > 0) player.addExp(delta);
    } else if (low.includes('năng lực kinh nghiệm')) {
      if (low.includes('đồ cổ')) lifeSkills.recordActivity('ls_antique', Math.max(10, delta));
      else if (low.includes('cơ quan')) lifeSkills.recordActivity('ls_mechanism', Math.max(10, delta));
      else if (low.includes('khẩu tài')) lifeSkills.recordActivity('ls_eloquence', Math.max(10, delta));
      else if (low.includes('tập kích')) lifeSkills.recordActivity('ls_ambush', Math.max(10, delta));
      else if (low.includes('hạ độc')) lifeSkills.recordActivity('ls_poison', Math.max(10, delta));
      else if (low.includes('kinh thương')) lifeSkills.recordActivity('ls_commerce', Math.max(10, delta));
      else if (low.includes('điểm huyệt')) lifeSkills.recordActivity('ls_acupoint', Math.max(10, delta));
      else if (low.includes('tranh chữ')) lifeSkills.recordActivity('ls_calligraphy', Math.max(10, delta));
      else if (low.includes('thư tịch')) lifeSkills.recordActivity('ls_books', Math.max(10, delta));
      else if (low.includes('thăm dò')) lifeSkills.recordActivity('ls_explore', Math.max(10, delta));
      else if (low.includes('biết đồ')) lifeSkills.recordActivity('ls_map', Math.max(10, delta));
    }
    syncDiscovery();
  }

  return { getFameLevel, getStoryPropertyValue, applyStoryPropertyDelta };
}

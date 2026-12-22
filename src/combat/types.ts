export interface BuffDef {
  id: 'armor_break' | 'bleed' | 'atk_up';
  name: string;
  turns: number;
  value: number;
}

export interface BuffInstance extends BuffDef {
  remaining: number;
}

export interface SkillDef {
  id: string;
  name: string;
  type: 'attack' | 'buff' | 'heal';
  desc: string;
  mpCost: number;
  cooldown: number;
  range: number;
  aoe: number;
  power: number;
  critBonus: number;
  sfx: string;
  vfx: 'slash' | 'crimson' | 'wave' | 'shield' | 'heal';
  anim: 'attack' | 'skill';
  applyDebuff?: BuffDef;
  applyBuff?: BuffDef;
  shieldAmount?: number;
  healAmount?: number;
}

export interface EnemyDef {
  id: string;
  name: string;
  sprite: string;
  maxHp: number;
  atk: number;
  def: number;
  spd: number;
  moveRange: number;
  attackRange: number;
  gx: number;
  gy: number;
}

export interface EncounterDef {
  id: string;
  name: string;
  desc: string;
  rewardExp: number;
  rewardSilver: number;
  enemies: EnemyDef[];
}

export interface CombatUnit {
  id: string;
  name: string;
  team: 'player' | 'enemy';
  sprite: string;
  hp: number;
  maxHp: number;
  mp: number;
  maxMp: number;
  atk: number;
  def: number;
  spd: number;
  moveRange: number;
  attackRange: number;
  shield: number;
  gx: number;
  gy: number;
  buffs: BuffInstance[];
  cooldowns: Record<string, number>;
  alive: boolean;
}

export interface DamageEvent {
  unitId: string;
  gx: number;
  gy: number;
  amount: number;
  isCrit: boolean;
  isHeal: boolean;
  isShield?: boolean;
  text?: string;
}

export interface CombatResult {
  status: 'victory' | 'defeat';
  encounterId: string;
  rewardExp: number;
  rewardSilver: number;
  encounterName: string;
}

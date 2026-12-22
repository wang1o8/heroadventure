import type { BuffDef, CombatUnit, DamageEvent, EncounterDef, SkillDef } from './types';

export const GRID_COLS = 7;
export const GRID_ROWS = 5;

export function manhattan(x1: number, y1: number, x2: number, y2: number): number {
  return Math.abs(x1 - x2) + Math.abs(y1 - y2);
}

/**
 * Pure tactical turn-based RPG combat engine (7x5 grid, buffs/debuffs, AoE, AI).
 */
export class CombatEngine {
  units: CombatUnit[] = [];
  turnOrder: string[] = [];
  turnIdx = 0;
  round = 1;
  hasMoved = false;
  hasActed = false;
  selectedSkillId = 'basic_slash';
  logs: string[] = [];
  outcome: 'ongoing' | 'victory' | 'defeat' = 'ongoing';
  encounter: EncounterDef | null = null;

  start(
    encounter: EncounterDef,
    heroStats?: { charId?: string; name?: string; maxHp?: number; maxMp?: number; atk?: number; def?: number; spd?: number },
  ): void {
    this.encounter = encounter;
    this.outcome = 'ongoing';
    this.round = 1;
    this.logs = [`⚔️ Bắt đầu trận: ${encounter.name}`];

    const hero: CombatUnit = {
      id: 'hero',
      name: heroStats?.name || 'Thiếu Hiệp',
      team: 'player',
      sprite: `./assets/sprites/Z${heroStats?.charId ?? '100'}_stand1_01.png`,
      hp: heroStats?.maxHp ?? 220,
      maxHp: heroStats?.maxHp ?? 220,
      mp: heroStats?.maxMp ?? 100,
      maxMp: heroStats?.maxMp ?? 100,
      atk: heroStats?.atk ?? 42,
      def: heroStats?.def ?? 12,
      spd: heroStats?.spd ?? 14,
      moveRange: 3,
      attackRange: 1,
      shield: 0,
      gx: 1,
      gy: 2,
      buffs: [],
      cooldowns: {},
      alive: true,
    };

    const enemies: CombatUnit[] = encounter.enemies.map((e) => ({
      id: e.id,
      name: e.name,
      team: 'enemy',
      sprite: e.sprite,
      hp: e.maxHp,
      maxHp: e.maxHp,
      mp: 50,
      maxMp: 50,
      atk: e.atk,
      def: e.def,
      spd: e.spd,
      moveRange: e.moveRange,
      attackRange: e.attackRange,
      shield: 0,
      gx: e.gx,
      gy: e.gy,
      buffs: [],
      cooldowns: {},
      alive: true,
    }));

    this.units = [hero, ...enemies];
    this.turnOrder = [...this.units].sort((a, b) => b.spd - a.spd).map((u) => u.id);
    this.turnIdx = 0;
    this.prepareTurn();
  }

  get activeUnit(): CombatUnit | null {
    const id = this.turnOrder[this.turnIdx];
    return this.units.find((u) => u.id === id && u.alive) ?? null;
  }

  getUnitAt(gx: number, gy: number): CombatUnit | undefined {
    return this.units.find((u) => u.alive && u.gx === gx && u.gy === gy);
  }

  getReachableCells(unit: CombatUnit): Array<[number, number]> {
    if (this.hasMoved) return [];
    const cells: Array<[number, number]> = [];
    for (let x = 0; x < GRID_COLS; x++) {
      for (let y = 0; y < GRID_ROWS; y++) {
        if (x === unit.gx && y === unit.gy) continue;
        if (this.getUnitAt(x, y)) continue;
        if (manhattan(unit.gx, unit.gy, x, y) <= unit.moveRange) {
          cells.push([x, y]);
        }
      }
    }
    return cells;
  }

  getSkillTargetCells(unit: CombatUnit, skill: SkillDef): Array<[number, number]> {
    if (this.hasActed) return [];
    if (skill.type === 'buff' || skill.type === 'heal') {
      return [[unit.gx, unit.gy]];
    }
    const cells: Array<[number, number]> = [];
    for (let x = 0; x < GRID_COLS; x++) {
      for (let y = 0; y < GRID_ROWS; y++) {
        const d = manhattan(unit.gx, unit.gy, x, y);
        if (d >= 1 && d <= skill.range) {
          cells.push([x, y]);
        }
      }
    }
    return cells;
  }

  getAoeCells(cx: number, cy: number, aoe: number): Array<[number, number]> {
    const cells: Array<[number, number]> = [];
    for (let x = 0; x < GRID_COLS; x++) {
      for (let y = 0; y < GRID_ROWS; y++) {
        if (manhattan(cx, cy, x, y) <= aoe) cells.push([x, y]);
      }
    }
    return cells;
  }

  moveUnit(unit: CombatUnit, gx: number, gy: number): boolean {
    if (this.hasMoved || this.outcome !== 'ongoing') return false;
    if (gx < 0 || gx >= GRID_COLS || gy < 0 || gy >= GRID_ROWS) return false;
    if (this.getUnitAt(gx, gy)) return false;
    if (manhattan(unit.gx, unit.gy, gx, gy) > unit.moveRange) return false;
    unit.gx = gx;
    unit.gy = gy;
    this.hasMoved = true;
    this.pushLog(`${unit.name} di chuyển tới (${gx + 1}, ${gy + 1}).`);
    return true;
  }

  useSkill(actor: CombatUnit, skill: SkillDef, targetX: number, targetY: number): DamageEvent[] {
    if (this.hasActed || this.outcome !== 'ongoing') return [];
    if (actor.mp < skill.mpCost) return [];
    if ((actor.cooldowns[skill.id] ?? 0) > 0) return [];

    actor.mp -= skill.mpCost;
    if (skill.cooldown > 0) actor.cooldowns[skill.id] = skill.cooldown;
    this.hasActed = true;

    const events: DamageEvent[] = [];

    if (skill.type === 'heal') {
      const heal = skill.healAmount ?? 50;
      const before = actor.hp;
      actor.hp = Math.min(actor.maxHp, actor.hp + heal);
      const gained = actor.hp - before;
      events.push({
        unitId: actor.id,
        gx: actor.gx,
        gy: actor.gy,
        amount: gained,
        isCrit: false,
        isHeal: true,
      });
      this.pushLog(`${actor.name} vận 【${skill.name}】, hồi +${gained} HP.`);
      return events;
    }

    if (skill.type === 'buff') {
      if (skill.shieldAmount) {
        actor.shield += skill.shieldAmount;
        events.push({
          unitId: actor.id,
          gx: actor.gx,
          gy: actor.gy,
          amount: skill.shieldAmount,
          isCrit: false,
          isHeal: false,
          isShield: true,
          text: `+${skill.shieldAmount} Giáp`,
        });
      }
      if (skill.applyBuff) this.applyBuff(actor, skill.applyBuff);
      this.pushLog(`${actor.name} kích hoạt 【${skill.name}】!`);
      return events;
    }

    // Attack skill (single target or AoE)
    const hitCells = this.getAoeCells(targetX, targetY, skill.aoe);
    const hitUnits = this.units.filter(
      (u) => u.alive && u.team !== actor.team && hitCells.some(([cx, cy]) => cx === u.gx && cy === u.gy),
    );

    if (hitUnits.length === 0) {
      this.pushLog(`${actor.name} tung 【${skill.name}】 nhưng đánh hụt!`);
      return events;
    }

    for (const target of hitUnits) {
      const evt = this.resolveHit(actor, target, skill.power, skill.critBonus, skill.name);
      events.push(evt);
      if (target.alive && skill.applyDebuff) {
        this.applyBuff(target, skill.applyDebuff);
        this.pushLog(`  ↳ ${target.name} trúng 【${skill.applyDebuff.name}】 (${skill.applyDebuff.turns} lượt).`);
      }
    }

    this.checkOutcome();
    return events;
  }

  private resolveHit(
    actor: CombatUnit,
    target: CombatUnit,
    power: number,
    critBonus: number,
    skillName: string,
  ): DamageEvent {
    const atkUp = actor.buffs.find((b) => b.id === 'atk_up')?.value ?? 0;
    const armorBreak = target.buffs.find((b) => b.id === 'armor_break')?.value ?? 0;

    const effAtk = actor.atk * (1 + atkUp);
    const effDef = target.def * (1 - armorBreak);
    const variance = 0.9 + Math.random() * 0.2;
    const isCrit = Math.random() < 0.14 + critBonus;

    let dmg = Math.max(8, Math.round((effAtk * power - effDef * 0.65) * variance));
    if (isCrit) dmg = Math.round(dmg * 1.5);

    let remaining = dmg;
    if (target.shield > 0) {
      const absorbed = Math.min(target.shield, remaining);
      target.shield -= absorbed;
      remaining -= absorbed;
    }

    target.hp = Math.max(0, target.hp - remaining);
    if (target.hp === 0) target.alive = false;

    this.pushLog(
      `${actor.name} dùng 【${skillName}】 trúng ${target.name} gây ${dmg} sát thương${isCrit ? ' (BẠO KÍCH!)' : ''}${!target.alive ? ' — Đã hạ gục!' : ''}`,
    );

    return {
      unitId: target.id,
      gx: target.gx,
      gy: target.gy,
      amount: dmg,
      isCrit,
      isHeal: false,
    };
  }

  private applyBuff(unit: CombatUnit, def: BuffDef): void {
    const existing = unit.buffs.find((b) => b.id === def.id);
    if (existing) {
      existing.remaining = def.turns;
      existing.value = def.value;
    } else {
      unit.buffs.push({ ...def, remaining: def.turns });
    }
  }

  prepareTurn(): DamageEvent[] {
    const events: DamageEvent[] = [];
    const u = this.activeUnit;
    if (!u) return events;

    this.hasMoved = false;
    this.hasActed = false;
    // Regenerate small MP each turn
    if (u.team === 'player') {
      u.mp = Math.min(u.maxMp, u.mp + 10);
    }

    // Cooldown ticks
    for (const key of Object.keys(u.cooldowns)) {
      if (u.cooldowns[key] > 0) u.cooldowns[key]--;
    }

    // DoT ticks (bleed)
    const bleed = u.buffs.find((b) => b.id === 'bleed');
    if (bleed) {
      const dot = Math.round(bleed.value);
      u.hp = Math.max(0, u.hp - dot);
      if (u.hp === 0) u.alive = false;
      events.push({
        unitId: u.id,
        gx: u.gx,
        gy: u.gy,
        amount: dot,
        isCrit: false,
        isHeal: false,
        text: `-${dot} Huyết`,
      });
      this.pushLog(`${u.name} chịu ${dot} sát thương 【Xuất Huyết】.`);
      this.checkOutcome();
    }

    // Decrease buff durations
    u.buffs = u.buffs
      .map((b) => ({ ...b, remaining: b.remaining - 1 }))
      .filter((b) => b.remaining >= 0);

    return events;
  }

  endTurn(): DamageEvent[] {
    if (this.outcome !== 'ongoing') return [];
    const aliveIds = this.turnOrder.filter((id) => this.units.some((u) => u.id === id && u.alive));
    if (aliveIds.length === 0) return [];

    for (let step = 1; step <= this.turnOrder.length; step++) {
      const nextIdx = (this.turnIdx + step) % this.turnOrder.length;
      if (nextIdx <= this.turnIdx) this.round++;
      const candidate = this.units.find((u) => u.id === this.turnOrder[nextIdx] && u.alive);
      if (candidate) {
        this.turnIdx = nextIdx;
        return this.prepareTurn();
      }
    }
    return [];
  }

  /**
   * Simple tactical AI for an enemy unit: move closer, then attack player if in range.
   */
  runEnemyAI(enemy: CombatUnit): { moved: boolean; events: DamageEvent[] } {
    const hero = this.units.find((u) => u.team === 'player' && u.alive);
    if (!hero) return { moved: false, events: [] };

    let moved = false;
    const dist = manhattan(enemy.gx, enemy.gy, hero.gx, hero.gy);
    if (dist > enemy.attackRange) {
      const candidates = this.getReachableCells(enemy);
      let best: [number, number] | null = null;
      let bestDist = dist;
      for (const [cx, cy] of candidates) {
        const d = manhattan(cx, cy, hero.gx, hero.gy);
        if (d < bestDist) {
          bestDist = d;
          best = [cx, cy];
        }
      }
      if (best) {
        moved = this.moveUnit(enemy, best[0], best[1]);
      }
    }

    const newDist = manhattan(enemy.gx, enemy.gy, hero.gx, hero.gy);
    const events: DamageEvent[] = [];
    if (newDist <= enemy.attackRange) {
      const basicEnemySkill: SkillDef = {
        id: 'enemy_atk',
        name: 'Công Kích',
        type: 'attack',
        desc: '',
        mpCost: 0,
        cooldown: 0,
        range: enemy.attackRange,
        aoe: 0,
        power: 1.0,
        critBonus: 0,
        sfx: 'skill101.wav',
        vfx: 'slash',
        anim: 'attack',
      };
      events.push(...this.useSkill(enemy, basicEnemySkill, hero.gx, hero.gy));
    }
    return { moved, events };
  }

  private checkOutcome(): void {
    const anyHero = this.units.some((u) => u.team === 'player' && u.alive);
    const anyEnemy = this.units.some((u) => u.team === 'enemy' && u.alive);
    if (!anyHero) this.outcome = 'defeat';
    else if (!anyEnemy) this.outcome = 'victory';
  }

  private pushLog(msg: string): void {
    this.logs.unshift(msg);
    if (this.logs.length > 24) this.logs.pop();
  }
}

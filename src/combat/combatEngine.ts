import {
  getEligibleSwornCombos,
  parseItemCombatAction,
} from './combatCatalogAdapter';
import type {
  AuraModifiers,
  BattleAuraInstance,
  BattleItemDef,
  BattleSetup,
  BuffDef,
  CombatObstacle,
  CombatPhase,
  CombatUnit,
  DamageEvent,
  EncounterDef,
  FacingDir,
  SkillDef,
  SkillShape,
  SummonSpec,
  SwornComboMove,
} from './types';

export const GRID_COLS = 7;
export const GRID_ROWS = 5;
export const ATB_MAX = 1000;

export function manhattan(x1: number, y1: number, x2: number, y2: number): number {
  return Math.abs(x1 - x2) + Math.abs(y1 - y2);
}

function dirFromDelta(dx: number, dy: number, fallback: FacingDir): FacingDir {
  if (dx === 0 && dy === 0) return fallback;
  if (Math.abs(dx) >= Math.abs(dy)) return dx > 0 ? 'E' : 'W';
  return dy > 0 ? 'S' : 'N';
}

function isBehindFacing(attackerX: number, attackerY: number, target: CombatUnit): boolean {
  const dx = attackerX - target.gx;
  const dy = attackerY - target.gy;
  if (target.facing === 'E') return dx < 0;
  if (target.facing === 'W') return dx > 0;
  if (target.facing === 'S') return dy < 0;
  return dy > 0; // 'N'
}

function emptyAuraMods(): AuraModifiers {
  return { atkPct: 0, defPct: 0, spdPct: 0, critPct: 0, dodgePct: 0, atbPerTurn: 0 };
}

/**
 * Full Hero's Adventure tactical RPG Combat Engine:
 * - 7x5 tactical grid, ATB / Tập khí timeline bar
 * - Unit Facing + Backstab / Flank bonus (+25% damage, bypasses Block & Dodge)
 * - 5 AoE shapes: Single, Line, Cross, Fan, Diamond
 * - Dodge / Block / Melee Counter-attack
 * - Status Effects: Poison, Bleed, Stun, Burn, Freeze, Internal Injury, Armor Break, Blind, Buffs
 * - Pre-Battle Formation Phase, In-Battle Consumables, Hidden Weapons, 69 Battle Auras,
 *   Summoning (Pets/Beasts/Clones), Destructible Obstacles, and Sworn Combo Moves.
 */
export class CombatEngine {
  units: CombatUnit[] = [];
  obstacles: CombatObstacle[] = [];
  brokenObstacleDrops: Array<{ itemId?: string; silver?: number }> = [];
  activeUnitId: string | null = null;
  turnOrder: string[] = [];
  round = 1;
  turnsTaken = 0;
  hasMoved = false;
  hasActed = false;
  selectedSkillId = 'basic_slash';
  logs: string[] = [];
  outcome: 'ongoing' | 'victory' | 'defeat' = 'ongoing';
  phase: CombatPhase = 'battle';
  encounter: EncounterDef | null = null;
  couldRetreat = true;

  battleSetup: BattleSetup | null = null;
  formationSlots: Array<[number, number]> = [[1, 2], [0, 1], [0, 3], [1, 0], [1, 4], [0, 2]];
  selectedRosterIds: string[] = [];
  forceMemberIds: string[] = [];
  minSelect = 1;
  maxMembers = 6;
  swornAllyIds: string[] = [];
  terrainBlockedCells = new Set<string>();
  private pendingAmbush = false;

  onConsumeItem?: (itemId: string, qty: number) => void;

  setTerrainBlockedCells(blockedCells: Set<string>): void {
    this.terrainBlockedCells = new Set(blockedCells);
    this.relocateEntitiesOutOfTerrainBlockedCells();
  }

  isTerrainBlocked(gx: number, gy: number): boolean {
    if (gx < 0 || gx >= GRID_COLS || gy < 0 || gy >= GRID_ROWS) return true;
    return this.terrainBlockedCells.has(`${gx},${gy}`);
  }

  private relocateEntitiesOutOfTerrainBlockedCells(): void {
    if (this.terrainBlockedCells.size === 0) return;

    // 1. Keep only non-terrain-blocked formation slots
    this.formationSlots = this.formationSlots.filter(([sx, sy]) => !this.isTerrainBlocked(sx, sy));
    if (this.formationSlots.length === 0) {
      const openSlots: Array<[number, number]> = [];
      for (let x = 0; x < GRID_COLS; x++) {
        for (let y = 0; y < GRID_ROWS; y++) {
          if (!this.isTerrainBlocked(x, y)) openSlots.push([x, y]);
        }
      }
      openSlots.sort((a, b) => a[0] - b[0] || Math.abs(a[1] - 2) - Math.abs(b[1] - 2));
      this.formationSlots = openSlots.slice(0, 6);
    }

    // 2. Relocate any alive unit standing on a terrain-blocked cell (or colliding with another unit)
    const occupiedUnits = new Set<string>();
    const needUnitMove: CombatUnit[] = [];
    for (const u of this.units) {
      if (!u.alive) continue;
      const key = `${u.gx},${u.gy}`;
      if (!this.isTerrainBlocked(u.gx, u.gy) && !occupiedUnits.has(key)) {
        occupiedUnits.add(key);
      } else {
        needUnitMove.push(u);
      }
    }

    for (const u of needUnitMove) {
      const candidates: Array<[number, number]> = [];
      for (let x = 0; x < GRID_COLS; x++) {
        for (let y = 0; y < GRID_ROWS; y++) {
          const key = `${x},${y}`;
          if (!this.isTerrainBlocked(x, y) && !occupiedUnits.has(key)) {
            candidates.push([x, y]);
          }
        }
      }
      candidates.sort((a, b) => {
        const obsA = this.getObstacleAt(a[0], a[1]) ? 100 : 0;
        const obsB = this.getObstacleAt(b[0], b[1]) ? 100 : 0;
        if (obsA !== obsB) return obsA - obsB;
        const distDiff = manhattan(u.gx, u.gy, a[0], a[1]) - manhattan(u.gx, u.gy, b[0], b[1]);
        if (distDiff !== 0) return distDiff;
        return u.team === 'player' ? a[0] - b[0] : b[0] - a[0];
      });
      if (candidates.length > 0) {
        u.gx = candidates[0][0];
        u.gy = candidates[0][1];
        occupiedUnits.add(`${u.gx},${u.gy}`);
      }
    }

    // 3. Relocate obstacles out of terrain-blocked cells or unit-occupied cells
    const occupiedObs = new Set<string>();
    const needObsMove: CombatObstacle[] = [];
    for (const o of this.obstacles) {
      if (o.destroyed || o.hp <= 0) continue;
      const key = `${o.gx},${o.gy}`;
      if (!this.isTerrainBlocked(o.gx, o.gy) && !occupiedUnits.has(key) && !occupiedObs.has(key)) {
        occupiedObs.add(key);
      } else {
        needObsMove.push(o);
      }
    }

    for (const o of needObsMove) {
      const candidates: Array<[number, number]> = [];
      for (let x = 0; x < GRID_COLS; x++) {
        for (let y = 0; y < GRID_ROWS; y++) {
          const key = `${x},${y}`;
          if (!this.isTerrainBlocked(x, y) && !occupiedUnits.has(key) && !occupiedObs.has(key)) {
            candidates.push([x, y]);
          }
        }
      }
      candidates.sort(
        (a, b) => manhattan(o.gx, o.gy, a[0], a[1]) - manhattan(o.gx, o.gy, b[0], b[1]),
      );
      if (candidates.length > 0) {
        o.gx = candidates[0][0];
        o.gy = candidates[0][1];
        occupiedObs.add(`${o.gx},${o.gy}`);
      } else {
        o.destroyed = true;
        o.hp = 0;
      }
    }

    this.recomputeAuras();
  }

  start(
    encounter: EncounterDef,
    heroStats?: { charId?: string; name?: string; maxHp?: number; maxMp?: number; atk?: number; def?: number; spd?: number },
    allies?: Array<{ id: string; name: string; rawName?: string; sprite: string; maxHp: number; maxMp: number; atk: number; def: number; spd: number; auras?: BattleAuraInstance[]; skills?: SkillDef[] }>,
    ambush = false,
  ): void {
    this.battleSetup = null;
    this.encounter = encounter;
    this.outcome = 'ongoing';
    this.phase = 'battle';
    this.couldRetreat = encounter.couldRetreat !== false;
    this.round = 1;
    this.turnsTaken = 0;
    this.pendingAmbush = ambush;
    this.obstacles = (encounter.obstacles ?? []).map((o) => ({ ...o, destroyed: Boolean(o.destroyed) }));
    this.brokenObstacleDrops = [];
    this.logs = [
      ambush
        ? `🗡️ Đột kích thành công: ${encounter.name} (Tập khí đầy 100% + Khí thế bạo kích!)`
        : `⚔️ Bắt đầu trận: ${encounter.name}`,
    ];

    const heroSpd = (heroStats?.spd ?? 14) + (ambush ? 12 : 0);
    const hero: CombatUnit = {
      id: 'hero',
      name: heroStats?.name || 'Thiếu Hiệp',
      charId: heroStats?.charId,
      team: 'player',
      sprite: `./assets/sprites/Z${heroStats?.charId ?? '100'}_stand1_01.png`,
      hp: heroStats?.maxHp ?? 220,
      maxHp: heroStats?.maxHp ?? 220,
      mp: heroStats?.maxMp ?? 100,
      maxMp: heroStats?.maxMp ?? 100,
      atk: heroStats?.atk ?? 42,
      def: heroStats?.def ?? 12,
      spd: heroSpd,
      atb: ambush ? ATB_MAX : Math.min(820, 420 + heroSpd * 14),
      facing: 'E',
      dodgeChance: Math.min(0.26, 0.08 + heroSpd * 0.004),
      blockChance: 0.14,
      counterChance: 0.2,
      moveRange: 3,
      attackRange: 1,
      shield: ambush ? 28 : 0,
      gx: 1,
      gy: 2,
      buffs: ambush ? [{ id: 'atk_up', name: 'Đột kích tiên cơ', turns: 2, remaining: 2, value: 0.22 }] : [],
      cooldowns: {},
      alive: true,
      auras: [],
      auraModifiers: emptyAuraMods(),
    };

    const allyPositions: Array<[number, number]> = [[0, 1], [0, 3], [1, 0], [1, 4], [0, 2]];
    const allyUnits: CombatUnit[] = (allies ?? []).slice(0, 5).map((a, idx) => ({
      id: a.id.startsWith('ally_') ? a.id : `ally_${a.id}`,
      name: a.name,
      rawName: a.rawName,
      team: 'player',
      sprite: a.sprite,
      hp: a.maxHp,
      maxHp: a.maxHp,
      mp: a.maxMp,
      maxMp: a.maxMp,
      atk: a.atk,
      def: a.def,
      spd: a.spd,
      atb: Math.min(760, 360 + a.spd * 12),
      facing: 'E',
      dodgeChance: 0.09,
      blockChance: 0.12,
      counterChance: 0.14,
      moveRange: 3,
      attackRange: 1,
      shield: 0,
      gx: allyPositions[idx][0],
      gy: allyPositions[idx][1],
      buffs: [],
      cooldowns: {},
      alive: true,
      auras: a.auras ?? [],
      auraModifiers: emptyAuraMods(),
      skills: a.skills,
    }));

    const enemies: CombatUnit[] = encounter.enemies.map((e, i) => ({
      id: e.id,
      name: e.name,
      rawName: e.rawName,
      team: 'enemy',
      sprite: e.sprite,
      hp: e.maxHp,
      maxHp: e.maxHp,
      mp: e.maxMp ?? 60,
      maxMp: e.maxMp ?? 60,
      atk: e.atk,
      def: e.def,
      spd: e.spd,
      atb: ambush ? 120 + i * 40 : Math.min(720, 320 + e.spd * 12),
      facing: 'W',
      dodgeChance: Math.min(0.18, 0.05 + e.spd * 0.003),
      blockChance: 0.1,
      counterChance: 0.12,
      moveRange: e.moveRange,
      attackRange: e.attackRange,
      shield: 0,
      gx: e.gx,
      gy: e.gy,
      buffs: [],
      cooldowns: {},
      alive: true,
      auras: e.auras ?? [],
      auraModifiers: emptyAuraMods(),
      skills: e.skills,
    }));

    this.units = [hero, ...allyUnits, ...enemies];
    this.relocateEntitiesOutOfTerrainBlockedCells();
    this.advanceToNextLivingTurn();
  }

  /**
   * Initialize battle from BattleFieldData / BattleSetup with optional pre-battle formation phase.
   */
  startBattleSetup(
    setup: BattleSetup,
    options: { ambush?: boolean; enterFormation?: boolean; swornAllyIds?: string[] } = {},
  ): void {
    this.battleSetup = setup;
    this.encounter = setup.encounter;
    this.outcome = 'ongoing';
    this.couldRetreat = setup.couldRetreat;
    this.round = 1;
    this.turnsTaken = 0;
    this.pendingAmbush = Boolean(options.ambush);
    this.swornAllyIds = options.swornAllyIds ?? [];
    this.obstacles = setup.obstacles.map((o) => ({ ...o, destroyed: Boolean(o.destroyed) }));
    this.brokenObstacleDrops = [];
    this.formationSlots = setup.playerFormationSlots.length > 0
      ? setup.playerFormationSlots
      : [[1, 2], [0, 1], [0, 3], [1, 0], [1, 4], [0, 2]];
    this.minSelect = Math.max(1, setup.minSelect);
    this.maxMembers = Math.max(1, setup.maxMembers);
    this.forceMemberIds = [...setup.forceMembers];

    // Pick initial selected roster: forced members first, then up to maxMembers
    const forced = setup.selectionPool.filter((m) => m.isForced || setup.forceMembers.includes(m.id));
    const optional = setup.selectionPool.filter((m) => !forced.includes(m));
    const initialPicks = [...forced, ...optional].slice(0, this.maxMembers);
    this.selectedRosterIds = initialPicks.map((m) => m.id);

    this.rebuildUnitsFromFormation();

    const shouldShowFormation =
      options.enterFormation !== undefined
        ? options.enterFormation
        : setup.selectionPool.length > 1 || this.formationSlots.length > 1 || Boolean(setup.activePet);

    if (shouldShowFormation) {
      this.phase = 'formation';
      this.activeUnitId = null;
      this.turnOrder = [];
      this.logs = [`🛡️ Bố trận trước chiến đấu: ${setup.encounter.name} (Tối đa ${this.maxMembers} nhân vật)`];
    } else {
      this.startBattle();
    }
  }

  private rebuildUnitsFromFormation(): void {
    const setup = this.battleSetup;
    if (!setup) return;

    const existingPositions = new Map<string, [number, number]>();
    for (const u of this.units) {
      if (u.team === 'player' && !u.isAllyNpc) existingPositions.set(u.id, [u.gx, u.gy]);
    }

    const usedSlots = new Set<string>();
    const playerUnits: CombatUnit[] = [];
    this.selectedRosterIds.forEach((memberId, idx) => {
      const spec = setup.selectionPool.find((m) => m.id === memberId);
      if (!spec) return;
      const unitId = spec.isHero ? 'hero' : spec.id.startsWith('ally_') ? spec.id : `ally_${spec.id}`;
      const kept = existingPositions.get(unitId);
      let pos: [number, number] | undefined =
        kept && !usedSlots.has(`${kept[0]},${kept[1]}`) ? kept : undefined;
      if (!pos) {
        pos = this.formationSlots.find(([x, y]) => !usedSlots.has(`${x},${y}`))
          ?? this.formationSlots[idx % this.formationSlots.length]
          ?? [0, idx % GRID_ROWS];
      }
      usedSlots.add(`${pos[0]},${pos[1]}`);
      const ambush = this.pendingAmbush;
      const spd = spec.spd + (spec.isHero && ambush ? 12 : 0);
      playerUnits.push({
        id: unitId,
        name: spec.name,
        rawName: spec.rawName ?? spec.actorKey,
        team: 'player',
        sprite: spec.sprite,
        hp: spec.maxHp,
        maxHp: spec.maxHp,
        mp: spec.maxMp,
        maxMp: spec.maxMp,
        atk: spec.atk,
        def: spec.def,
        spd,
        atb: spec.isHero && ambush ? ATB_MAX : Math.min(800, 380 + spd * 13),
        facing: 'E',
        dodgeChance: Math.min(0.26, 0.08 + spd * 0.004),
        blockChance: spec.isHero ? 0.14 : 0.12,
        counterChance: spec.isHero ? 0.2 : 0.14,
        moveRange: spec.moveRange ?? 3,
        attackRange: spec.attackRange ?? 1,
        shield: spec.isHero && ambush ? 28 : 0,
        gx: pos[0],
        gy: pos[1],
        buffs: spec.isHero && ambush ? [{ id: 'atk_up', name: 'Đột kích tiên cơ', turns: 2, remaining: 2, value: 0.22 }] : [],
        cooldowns: {},
        alive: true,
        isPet: spec.isPet,
        auras: spec.auras ?? [],
        auraModifiers: emptyAuraMods(),
        skills: spec.skills,
      });
    });

    const npcAllies: CombatUnit[] = setup.allies.map((a, idx) => {
      const pos = setup.allyPositions[idx % Math.max(1, setup.allyPositions.length)] ?? [2, idx % GRID_ROWS];
      return {
        id: a.id,
        name: a.name,
        rawName: a.rawName ?? a.actorKey,
        team: 'player',
        sprite: a.sprite,
        hp: a.maxHp,
        maxHp: a.maxHp,
        mp: a.maxMp,
        maxMp: a.maxMp,
        atk: a.atk,
        def: a.def,
        spd: a.spd,
        atb: Math.min(720, 340 + a.spd * 12),
        facing: 'E',
        dodgeChance: 0.09,
        blockChance: 0.12,
        counterChance: 0.12,
        moveRange: a.moveRange ?? 3,
        attackRange: a.attackRange ?? 1,
        shield: 0,
        gx: pos[0],
        gy: pos[1],
        buffs: [],
        cooldowns: {},
        alive: true,
        isAllyNpc: true,
        controllable: setup.alliesControlable,
        auras: a.auras ?? [],
        auraModifiers: emptyAuraMods(),
        skills: a.skills,
      };
    });

    const enemies: CombatUnit[] = setup.encounter.enemies.map((e, i) => ({
      id: e.id,
      name: e.name,
      rawName: e.rawName,
      team: 'enemy',
      sprite: e.sprite,
      hp: e.maxHp,
      maxHp: e.maxHp,
      mp: e.maxMp ?? 60,
      maxMp: e.maxMp ?? 60,
      atk: e.atk,
      def: e.def,
      spd: e.spd,
      atb: this.pendingAmbush ? 120 + i * 40 : Math.min(720, 320 + e.spd * 12),
      facing: 'W',
      dodgeChance: Math.min(0.18, 0.05 + e.spd * 0.003),
      blockChance: 0.1,
      counterChance: 0.12,
      moveRange: e.moveRange,
      attackRange: e.attackRange,
      shield: 0,
      gx: e.gx,
      gy: e.gy,
      buffs: [],
      cooldowns: {},
      alive: true,
      auras: e.auras ?? [],
      auraModifiers: emptyAuraMods(),
      skills: e.skills,
    }));

    this.units = [...playerUnits, ...npcAllies, ...enemies];
    this.relocateEntitiesOutOfTerrainBlockedCells();
    this.recomputeAuras();
  }

  toggleFormationMember(memberId: string): boolean {
    if (this.phase !== 'formation' || !this.battleSetup) return false;
    const isForced = this.forceMemberIds.includes(memberId);
    const idx = this.selectedRosterIds.indexOf(memberId);
    if (idx >= 0) {
      if (isForced || this.selectedRosterIds.length <= this.minSelect) return false;
      this.selectedRosterIds.splice(idx, 1);
      this.rebuildUnitsFromFormation();
      return true;
    }
    if (this.selectedRosterIds.length >= this.maxMembers) return false;
    const exists = this.battleSetup.selectionPool.some((m) => m.id === memberId);
    if (!exists) return false;
    this.selectedRosterIds.push(memberId);
    this.rebuildUnitsFromFormation();
    return true;
  }

  moveFormationUnit(unitId: string, gx: number, gy: number): boolean {
    if (this.phase !== 'formation') return false;
    if (this.isTerrainBlocked(gx, gy)) return false;
    const validSlot = this.formationSlots.some(([sx, sy]) => sx === gx && sy === gy);
    if (!validSlot) return false;
    const unit = this.units.find((u) => u.id === unitId && u.team === 'player' && !u.isAllyNpc);
    if (!unit) return false;

    const occupant = this.units.find((u) => u.alive && u.gx === gx && u.gy === gy);
    if (occupant) {
      if (occupant.team !== 'player' || occupant.isAllyNpc) return false;
      const oldX = unit.gx;
      const oldY = unit.gy;
      unit.gx = gx;
      unit.gy = gy;
      occupant.gx = oldX;
      occupant.gy = oldY;
    } else {
      unit.gx = gx;
      unit.gy = gy;
    }
    this.recomputeAuras();
    return true;
  }

  startBattle(): void {
    if (this.phase === 'battle' && this.activeUnitId) return;
    this.phase = 'battle';
    this.outcome = 'ongoing';
    const encName = this.encounter?.name ?? 'Chiến trường';
    this.logs = [
      this.pendingAmbush
        ? `🗡️ Đột kích thành công: ${encName} (Tập khí đầy 100% + Khí thế bạo kích!)`
        : `⚔️ Khai chiến: ${encName}!`,
    ];

    // Auto-deploy active pet companion onto nearest free cell next to hero if configured
    if (this.battleSetup?.activePet && !this.units.some((u) => u.isPet && u.alive)) {
      const hero = this.units.find((u) => u.id === 'hero' && u.alive);
      if (hero) {
        this.summonUnit(hero.id, { ...this.battleSetup.activePet, kind: 'pet' });
      }
    }

    this.advanceToNextLivingTurn();
  }

  private advanceToNextLivingTurn(): DamageEvent[] {
    const allEvents: DamageEvent[] = [];
    const maxSteps = Math.max(1, this.units.length + 2);
    for (let step = 0; step < maxSteps; step++) {
      if (this.outcome !== 'ongoing' || this.phase !== 'battle') break;
      this.recomputeAuras();
      this.advanceAtbToNextActor();
      if (!this.activeUnit) {
        this.checkOutcome();
        break;
      }
      const events = this.prepareTurn();
      allEvents.push(...events);
      if (this.outcome !== 'ongoing' || this.phase !== 'battle' || this.activeUnit) {
        break;
      }
    }
    return allEvents;
  }

  get activeUnit(): CombatUnit | null {
    if (!this.activeUnitId || this.phase !== 'battle') return null;
    return this.units.find((u) => u.id === this.activeUnitId && u.alive) ?? null;
  }

  private getEffectiveUnitStats(u: CombatUnit): { atk: number; def: number; spd: number; critBonus: number; dodgeChance: number } {
    const mod = u.auraModifiers ?? emptyAuraMods();
    const atkBuff = u.buffs.find((b) => b.id === 'atk_up')?.value ?? 0;
    const defBuff = u.buffs.find((b) => b.id === 'def_up')?.value ?? 0;
    const spdBuff = u.buffs.find((b) => b.id === 'spd_up')?.value ?? 0;
    const spdDown = u.buffs.find((b) => b.id === 'spd_down')?.value ?? 0;
    const critBuff = u.buffs.find((b) => b.id === 'crit_up')?.value ?? 0;
    const poisoned = u.buffs.some((b) => b.id === 'poison');
    const frozen = u.buffs.some((b) => b.id === 'freeze');
    const burned = u.buffs.some((b) => b.id === 'burn');
    const blind = u.buffs.some((b) => b.id === 'blind');
    const armorBreak = u.buffs.find((b) => b.id === 'armor_break')?.value ?? 0;

    const normPct = (v: number) => (v > 1 ? v / 100 : v);

    const atkMult = Math.max(0.35, 1 + normPct(atkBuff) + mod.atkPct) * (poisoned ? 0.85 : 1);
    const defMult = Math.max(0.25, 1 + normPct(defBuff) + mod.defPct - normPct(armorBreak) - (burned ? 0.15 : 0));
    const spdMult = Math.max(0.35, 1 + normPct(spdBuff) - normPct(spdDown) + mod.spdPct) * (frozen ? 0.55 : 1);

    return {
      atk: Math.max(4, Math.round(u.atk * atkMult)),
      def: Math.max(0, Math.round(u.def * defMult)),
      spd: Math.max(4, Math.round(u.spd * spdMult)),
      critBonus: normPct(critBuff) + mod.critPct - (blind ? 0.08 : 0),
      dodgeChance: Math.max(0, Math.min(Math.max(0.65, u.dodgeChance), u.dodgeChance + mod.dodgePct - (frozen ? 0.08 : 0))),
    };
  }

  /**
   * Recompute BattleAuraData proximity effects across all alive units without duplicate stacking.
   */
  recomputeAuras(): void {
    const alive = this.units.filter((u) => u.alive);
    for (const u of alive) {
      u.auraModifiers = emptyAuraMods();
    }

    const appliedPerTarget = new Map<string, Set<string>>();
    for (const u of alive) {
      appliedPerTarget.set(u.id, new Set());
    }

    for (const src of alive) {
      const auras = src.auras ?? [];
      for (const aura of auras) {
        const isNegativeAura =
          (aura.atkPct ?? 0) < 0 ||
          (aura.defPct ?? 0) < 0 ||
          (aura.spdPct ?? 0) < 0 ||
          (aura.atbPerTurn ?? 0) < 0;

        for (const dst of alive) {
          if (src.id === dst.id && !aura.affectSelf) continue;
          if (manhattan(src.gx, src.gy, dst.gx, dst.gy) > aura.range) continue;

          const sameTeam = src.team === dst.team;
          let matches = false;
          if (aura.target === 0 || aura.faction === 0) {
            matches = sameTeam;
          } else if (aura.target === 1 || aura.faction === 1) {
            matches = !sameTeam;
          } else {
            // target === 2 && faction === 2: positive helps allies, negative hinders enemies
            matches = isNegativeAura ? !sameTeam : sameTeam;
          }
          if (!matches) continue;

          const seen = appliedPerTarget.get(dst.id)!;
          if (seen.has(aura.auraId)) continue;
          seen.add(aura.auraId);

          const mod = dst.auraModifiers!;
          mod.atkPct += aura.atkPct ?? 0;
          mod.defPct += aura.defPct ?? 0;
          mod.spdPct += aura.spdPct ?? 0;
          mod.critPct += aura.critPct ?? 0;
          mod.dodgePct += aura.dodgePct ?? 0;
          mod.atbPerTurn += aura.atbPerTurn ?? 0;
        }
      }
    }
  }

  private advanceAtbToNextActor(): void {
    const alive = this.units.filter((u) => u.alive);
    if (alive.length === 0) {
      this.activeUnitId = null;
      this.turnOrder = [];
      return;
    }

    let minTicks = Infinity;
    for (const u of alive) {
      const rate = Math.max(4, this.getEffectiveUnitStats(u).spd);
      const needed = Math.max(0, (ATB_MAX - u.atb) / rate);
      if (needed < minTicks) minTicks = needed;
    }
    if (minTicks > 0 && Number.isFinite(minTicks)) {
      for (const u of alive) {
        const rate = Math.max(4, this.getEffectiveUnitStats(u).spd);
        u.atb = Math.min(ATB_MAX + 50, u.atb + rate * minTicks);
      }
    }

    alive.sort((a, b) => b.atb - a.atb || this.getEffectiveUnitStats(b).spd - this.getEffectiveUnitStats(a).spd || (a.team === 'player' ? -1 : 1));
    this.activeUnitId = alive[0].id;
    this.turnOrder = alive.map((u) => u.id);
    this.turnsTaken++;
    this.round = Math.max(1, Math.ceil(this.turnsTaken / Math.max(1, alive.length)));
  }

  getTimelinePreview(count = 7): Array<{ unit: CombatUnit; pct: number; isCurrent: boolean }> {
    const alive = this.units.filter((u) => u.alive);
    if (alive.length === 0) return [];
    const sorted = [...alive].sort(
      (a, b) =>
        (a.id === this.activeUnitId ? -1 : b.id === this.activeUnitId ? 1 : 0) ||
        b.atb - a.atb ||
        b.spd - a.spd,
    );
    return sorted.slice(0, count).map((u) => ({
      unit: u,
      pct: Math.min(100, Math.round((u.atb / ATB_MAX) * 100)),
      isCurrent: u.id === this.activeUnitId,
    }));
  }

  getUnitAt(gx: number, gy: number): CombatUnit | undefined {
    return this.units.find((u) => u.alive && u.gx === gx && u.gy === gy);
  }

  getObstacleAt(gx: number, gy: number): CombatObstacle | undefined {
    return this.obstacles.find((o) => !o.destroyed && o.hp > 0 && o.gx === gx && o.gy === gy);
  }

  isCellBlocked(gx: number, gy: number): boolean {
    if (this.isTerrainBlocked(gx, gy)) return true;
    if (this.getUnitAt(gx, gy)) return true;
    const obs = this.getObstacleAt(gx, gy);
    return Boolean(obs && obs.blocksMove);
  }

  isBackstabPreview(actor: CombatUnit, gx: number, gy: number): boolean {
    const target = this.getUnitAt(gx, gy);
    if (!target || target.team === actor.team) return false;
    return isBehindFacing(actor.gx, actor.gy, target);
  }

  getReachableCells(unit: CombatUnit): Array<[number, number]> {
    if (this.hasMoved || this.phase !== 'battle') return [];
    const cells: Array<[number, number]> = [];
    for (let x = 0; x < GRID_COLS; x++) {
      for (let y = 0; y < GRID_ROWS; y++) {
        if (x === unit.gx && y === unit.gy) continue;
        if (this.isCellBlocked(x, y)) continue;
        if (manhattan(unit.gx, unit.gy, x, y) <= unit.moveRange) {
          cells.push([x, y]);
        }
      }
    }
    return cells;
  }

  getSkillTargetCells(unit: CombatUnit, skill?: SkillDef | null): Array<[number, number]> {
    if (!skill || this.hasActed || this.phase !== 'battle') return [];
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

  getAffectedCells(
    actor: CombatUnit,
    cx: number,
    cy: number,
    skill: Pick<SkillDef, 'shape' | 'aoe' | 'type'>,
  ): Array<[number, number]> {
    const inBounds = (x: number, y: number) => x >= 0 && x < GRID_COLS && y >= 0 && y < GRID_ROWS;
    const shape: SkillShape = skill.shape ?? (skill.aoe > 0 ? 'diamond' : 'single');

    if (shape === 'single' || skill.type !== 'attack') {
      return inBounds(cx, cy) ? [[cx, cy]] : [];
    }

    if (shape === 'line') {
      const dx = Math.sign(cx - actor.gx);
      const dy = Math.sign(cy - actor.gy);
      const sx = Math.abs(cx - actor.gx) >= Math.abs(cy - actor.gy) ? (dx || 1) : 0;
      const sy = sx === 0 ? (dy || 1) : 0;
      const len = Math.max(2, skill.aoe + 2);
      const out: Array<[number, number]> = [];
      for (let i = 0; i < len; i++) {
        const tx = cx + sx * i;
        const ty = cy + sy * i;
        if (inBounds(tx, ty)) out.push([tx, ty]);
      }
      return out;
    }

    if (shape === 'cross') {
      const pts: Array<[number, number]> = [
        [cx, cy],
        [cx + 1, cy],
        [cx - 1, cy],
        [cx, cy + 1],
        [cx, cy - 1],
      ];
      return pts.filter(([x, y]) => inBounds(x, y));
    }

    if (shape === 'fan') {
      const horizontal = Math.abs(cx - actor.gx) >= Math.abs(cy - actor.gy);
      const pts: Array<[number, number]> = horizontal
        ? [[cx, cy], [cx, cy - 1], [cx, cy + 1]]
        : [[cx, cy], [cx - 1, cy], [cx + 1, cy]];
      return pts.filter(([x, y]) => inBounds(x, y));
    }

    const cells: Array<[number, number]> = [];
    const r = Math.max(1, skill.aoe);
    for (let x = 0; x < GRID_COLS; x++) {
      for (let y = 0; y < GRID_ROWS; y++) {
        if (manhattan(cx, cy, x, y) <= r) cells.push([x, y]);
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
    if (this.hasMoved || this.outcome !== 'ongoing' || this.phase !== 'battle') return false;
    if (this.isCellBlocked(gx, gy)) return false;
    if (manhattan(unit.gx, unit.gy, gx, gy) > unit.moveRange) return false;
    unit.facing = dirFromDelta(gx - unit.gx, gy - unit.gy, unit.facing);
    unit.gx = gx;
    unit.gy = gy;
    this.hasMoved = true;
    this.recomputeAuras();
    this.pushLog(`${unit.name} khinh công tới (${gx + 1}, ${gy + 1}).`);
    return true;
  }

  attemptFlee(): { ok: boolean; message: string } {
    if (!this.couldRetreat) {
      return { ok: false, message: 'Trận chiến sinh tử này không thể rút lui!' };
    }
    const hero = this.units.find((u) => u.id === 'hero' && u.alive);
    if (!hero || this.outcome !== 'ongoing' || this.phase !== 'battle') {
      return { ok: false, message: 'Không thể rút lui lúc này.' };
    }
    const maxEnemySpd = Math.max(
      1,
      ...this.units.filter((u) => u.alive && u.team === 'enemy').map((u) => this.getEffectiveUnitStats(u).spd),
    );
    const chance = this.getEffectiveUnitStats(hero).spd >= maxEnemySpd ? 0.95 : 0.78;
    if (Math.random() <= chance) {
      this.phase = 'ended';
      this.pushLog(`🏃 ${hero.name} thi triển khinh công rút lui khỏi chiến trường!`);
      return { ok: true, message: 'Rút lui thành công!' };
    }
    this.hasActed = true;
    this.pushLog(`❗ ${hero.name} định rút lui nhưng bị địch chặn đường!`);
    return { ok: false, message: 'Bị địch chặn đường, rút lui thất bại!' };
  }

  private resolveObstacleDamage(
    actor: CombatUnit,
    obs: CombatObstacle,
    rawDmg: number,
    vfxRole: SkillDef['vfx'],
  ): DamageEvent {
    const dmg = Math.max(10, Math.round(rawDmg));
    obs.hp = Math.max(0, obs.hp - dmg);
    const broke = obs.hp === 0;
    if (broke) {
      obs.destroyed = true;
      if (obs.dropItemId || obs.dropSilver) {
        this.brokenObstacleDrops.push({ itemId: obs.dropItemId, silver: obs.dropSilver });
      }
      this.pushLog(`💥 ${actor.name} phá hủy 【${obs.name}】! Ô (${obs.gx + 1}, ${obs.gy + 1}) đã thông thoáng.`);
    } else {
      this.pushLog(`🧱 ${actor.name} đánh trúng 【${obs.name}】 (-${dmg} HP, còn ${obs.hp}/${obs.maxHp}).`);
    }
    return {
      unitId: obs.id,
      obstacleId: obs.id,
      isObstacleHit: true,
      gx: obs.gx,
      gy: obs.gy,
      amount: dmg,
      isCrit: false,
      isHeal: false,
      vfxRole,
      text: broke ? `💥 VỠ 【${obs.name}】!` : `🧱 -${dmg}`,
    };
  }

  useSkill(actor: CombatUnit, skill: SkillDef, targetX: number, targetY: number): {
    events: DamageEvent[];
    hitCells: Array<[number, number]>;
  } {
    if (this.hasActed || this.outcome !== 'ongoing' || this.phase !== 'battle') return { events: [], hitCells: [] };
    if (actor.mp < skill.mpCost) return { events: [], hitCells: [] };
    if ((actor.cooldowns[skill.id] ?? 0) > 0) return { events: [], hitCells: [] };

    actor.mp -= skill.mpCost;
    if (skill.cooldown > 0) actor.cooldowns[skill.id] = skill.cooldown;
    this.hasActed = true;
    if (targetX !== actor.gx || targetY !== actor.gy) {
      actor.facing = dirFromDelta(targetX - actor.gx, targetY - actor.gy, actor.facing);
    }

    const events: DamageEvent[] = [];

    if (skill.type === 'heal') {
      const injured = actor.buffs.some((b) => b.id === 'internal_injury');
      const heal = Math.round((skill.healAmount ?? 55) * (injured ? 0.65 : 1));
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
        vfxRole: skill.vfx,
      });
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
          text: `+${skill.shieldAmount} Hộ Giáp`,
        });
      }
      if (skill.applyBuff) this.applyBuff(actor, skill.applyBuff);
      this.pushLog(`${actor.name} vận 【${skill.name}】, hồi +${gained} HP${skill.shieldAmount ? ` & +${skill.shieldAmount} Giáp` : ''}.`);
      return { events, hitCells: [[actor.gx, actor.gy]] };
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
          vfxRole: skill.vfx,
          text: `+${skill.shieldAmount} Giáp`,
        });
      }
      if (skill.applyBuff) this.applyBuff(actor, skill.applyBuff);
      this.pushLog(`${actor.name} kích hoạt 【${skill.name}】!`);
      return { events, hitCells: [[actor.gx, actor.gy]] };
    }

    const hitCells = this.getAffectedCells(actor, targetX, targetY, skill);
    const hitUnits = this.units.filter(
      (u) => u.alive && u.team !== actor.team && hitCells.some(([cx, cy]) => cx === u.gx && cy === u.gy),
    );
    const hitObstacles = this.obstacles.filter(
      (o) => !o.destroyed && o.hp > 0 && hitCells.some(([cx, cy]) => cx === o.gx && cy === o.gy),
    );

    if (hitUnits.length === 0 && hitObstacles.length === 0) {
      this.pushLog(`${actor.name} tung 【${skill.name}】 nhưng đánh vào khoảng không!`);
      return { events, hitCells };
    }

    for (const obs of hitObstacles) {
      const obsDmg = this.getEffectiveUnitStats(actor).atk * skill.power * 0.9;
      events.push(this.resolveObstacleDamage(actor, obs, obsDmg, skill.vfx));
    }

    for (const target of hitUnits) {
      const evt = this.resolveHit(actor, target, skill.power, skill.critBonus, skill.name, skill.vfx);
      events.push(evt);
      if (target.alive && !evt.isDodge && skill.applyDebuff) {
        this.applyBuff(target, skill.applyDebuff);
        this.pushLog(`  ↳ ${target.name} trúng 【${skill.applyDebuff.name}】 (${skill.applyDebuff.turns} lượt).`);
      }
      if (
        target.alive &&
        actor.alive &&
        !evt.isDodge &&
        !evt.isBackstab &&
        !target.buffs.some((b) => b.id === 'stun') &&
        manhattan(actor.gx, actor.gy, target.gx, target.gy) === 1 &&
        Math.random() < target.counterChance
      ) {
        target.facing = dirFromDelta(actor.gx - target.gx, actor.gy - target.gy, target.facing);
        const counterEvt = this.resolveCounter(target, actor);
        events.push(counterEvt);
      }
    }

    this.checkOutcome();
    return { events, hitCells };
  }

  /**
   * In-Battle Consumable Item (UseItemInBattleUI).
   */
  useBattleItem(
    actorRef: CombatUnit | string,
    item: BattleItemDef,
    targetX?: number,
    targetY?: number,
  ): { ok: boolean; events: DamageEvent[]; message: string } {
    const actor = typeof actorRef === 'string'
      ? this.units.find((u) => u.id === actorRef && u.alive)
      : actorRef;
    if (!actor || !actor.alive || this.hasActed || this.outcome !== 'ongoing' || this.phase !== 'battle') {
      return { ok: false, events: [], message: 'Không thể dùng vật phẩm lúc này.' };
    }
    if (item.useableInBattle === false) {
      return { ok: false, events: [], message: `${item.name} không thể dùng trong chiến đấu.` };
    }
    if (item.isHiddenWeapon || item.hidWepKungfu) {
      const tx = targetX ?? actor.gx;
      const ty = targetY ?? actor.gy;
      const res = this.useHiddenWeapon(actor, item, tx, ty);
      return { ok: res.ok, events: res.events, message: res.message };
    }

    const parsed = parseItemCombatAction(item);
    const cellTarget =
      targetX !== undefined && targetY !== undefined ? this.getUnitAt(targetX, targetY) : undefined;
    const target = cellTarget && cellTarget.team === actor.team ? cellTarget : actor;

    this.hasActed = true;
    this.onConsumeItem?.(item.id, 1);

    const events: DamageEvent[] = [];
    const injured = target.buffs.some((b) => b.id === 'internal_injury');

    if (parsed.healHp > 0) {
      const healAmt = Math.round(parsed.healHp * (injured ? 0.7 : 1));
      const before = target.hp;
      target.hp = Math.min(target.maxHp, target.hp + healAmt);
      const gained = target.hp - before;
      events.push({
        unitId: target.id,
        gx: target.gx,
        gy: target.gy,
        amount: gained,
        isCrit: false,
        isHeal: true,
        vfxRole: 'heal',
      });
    }

    if (parsed.restoreMp > 0) {
      const beforeMp = target.mp;
      target.mp = Math.min(target.maxMp, target.mp + parsed.restoreMp);
      const gainedMp = target.mp - beforeMp;
      events.push({
        unitId: target.id,
        gx: target.gx,
        gy: target.gy,
        amount: gainedMp,
        isCrit: false,
        isHeal: false,
        isShield: true,
        text: `+${gainedMp} Nội lực`,
      });
    }

    if (parsed.shieldAmount > 0) {
      target.shield += parsed.shieldAmount;
      events.push({
        unitId: target.id,
        gx: target.gx,
        gy: target.gy,
        amount: parsed.shieldAmount,
        isCrit: false,
        isHeal: false,
        isShield: true,
        text: `+${parsed.shieldAmount} Hộ Giáp`,
      });
    }

    if (parsed.cures.length > 0) {
      const prevLen = target.buffs.length;
      target.buffs = target.buffs.filter((b) => !parsed.cures.includes(b.id));
      if (target.buffs.length < prevLen) {
        events.push({
          unitId: target.id,
          gx: target.gx,
          gy: target.gy,
          amount: 0,
          isCrit: false,
          isHeal: true,
          text: '✨ Giải trừ trạng thái!',
        });
      }
    }

    for (const b of parsed.grantBuffs) {
      this.applyBuff(target, b);
    }

    const msg = `${actor.name} dùng 【${item.name}】 cho ${target.id === actor.id ? 'bản thân' : target.name}!`;
    this.pushLog(`🧪 ${msg}`);
    return { ok: true, events, message: msg };
  }

  /**
   * Hidden Weapon Throw (UseHidWepInBattleUI): range 3-5, agility + mastery scaling, AoE & status.
   */
  useHiddenWeapon(
    actorRef: CombatUnit | string,
    item: BattleItemDef,
    targetX: number,
    targetY: number,
    hiddenWeaponMastery = 0,
  ): { ok: boolean; events: DamageEvent[]; hitCells: Array<[number, number]>; message: string } {
    const actor = typeof actorRef === 'string'
      ? this.units.find((u) => u.id === actorRef && u.alive)
      : actorRef;
    if (!actor || !actor.alive || this.hasActed || this.outcome !== 'ongoing' || this.phase !== 'battle') {
      return { ok: false, events: [], hitCells: [], message: 'Không thể phóng ám khí lúc này.' };
    }
    if (!item.hidWepKungfu && !item.isHiddenWeapon) {
      return { ok: false, events: [], hitCells: [], message: `${item.name} không phải ám khí.` };
    }

    const action = parseItemCombatAction(item);
    const dist = manhattan(actor.gx, actor.gy, targetX, targetY);
    if (dist < 1 || dist > action.range) {
      return { ok: false, events: [], hitCells: [], message: `Mục tiêu ngoài tầm phóng (${action.range} ô).` };
    }

    this.hasActed = true;
    this.onConsumeItem?.(item.id, 1);
    actor.facing = dirFromDelta(targetX - actor.gx, targetY - actor.gy, actor.facing);

    const hitCells = this.getAffectedCells(actor, targetX, targetY, {
      type: 'attack',
      shape: action.shape,
      aoe: action.aoe,
    });
    const events: DamageEvent[] = [];

    const effActor = this.getEffectiveUnitStats(actor);
    const hidBaseDmg = action.basePower + effActor.spd * 1.45 + effActor.atk * 0.45 + hiddenWeaponMastery * 0.75;

    const hitObstacles = this.obstacles.filter(
      (o) => !o.destroyed && o.hp > 0 && hitCells.some(([cx, cy]) => cx === o.gx && cy === o.gy),
    );
    for (const obs of hitObstacles) {
      events.push(this.resolveObstacleDamage(actor, obs, hidBaseDmg * 0.7, action.vfx));
    }

    const hitUnits = this.units.filter(
      (u) => u.alive && u.team !== actor.team && hitCells.some(([cx, cy]) => cx === u.gx && cy === u.gy),
    );

    for (const target of hitUnits) {
      const isBackstab = isBehindFacing(actor.gx, actor.gy, target);
      const effTarget = this.getEffectiveUnitStats(target);
      const targetStunned = target.buffs.some((b) => b.id === 'stun');

      if (!isBackstab && !targetStunned && Math.random() < effTarget.dodgeChance * 0.7) {
        events.push({
          unitId: target.id,
          gx: target.gx,
          gy: target.gy,
          amount: 0,
          isCrit: false,
          isHeal: false,
          isDodge: true,
          text: 'NÉ TRÁNH',
        });
        this.pushLog(`🎯 ${actor.name} phóng 【${item.name}】 nhưng ${target.name} né được!`);
        continue;
      }

      const isCrit = Math.random() < 0.16 + effActor.critBonus + (isBackstab ? 0.15 : 0);
      let dmg = Math.max(12, Math.round((hidBaseDmg - effTarget.def * 0.35) * (0.93 + Math.random() * 0.14)));
      if (isBackstab) dmg = Math.round(dmg * 1.25);
      if (isCrit) dmg = Math.round(dmg * 1.45);

      let rem = dmg;
      if (target.shield > 0) {
        const ab = Math.min(target.shield, rem);
        target.shield -= ab;
        rem -= ab;
      }
      target.hp = Math.max(0, target.hp - rem);
      if (target.hp === 0) target.alive = false;

      events.push({
        unitId: target.id,
        gx: target.gx,
        gy: target.gy,
        amount: dmg,
        isCrit,
        isHeal: false,
        isBackstab,
        vfxRole: action.vfx,
        text: `🎯 -${dmg}${isCrit ? '!' : ''}`,
      });
      this.pushLog(`🎯 ${actor.name} phóng ám khí 【${item.name}】 trúng ${target.name} gây ${dmg} ST!`);

      if (target.alive && action.debuff) {
        this.applyBuff(target, action.debuff);
        this.pushLog(`  ↳ ${target.name} trúng 【${action.debuff.name}】 (${action.debuff.turns} lượt).`);
      }
    }

    this.checkOutcome();
    return {
      ok: true,
      events,
      hitCells,
      message: `${actor.name} phóng 【${item.name}】!`,
    };
  }

  /**
   * SummonHelper: spawn allied pet/beast/clone/reinforcement onto requested or nearest free tile.
   */
  summonUnit(summonerId: string, spec: SummonSpec, gx?: number, gy?: number): CombatUnit | null {
    const summoner = this.units.find((u) => u.id === summonerId && u.alive);
    if (!summoner) return null;

    let spawnCell: [number, number] | null = null;
    if (gx !== undefined && gy !== undefined && !this.isCellBlocked(gx, gy)) {
      spawnCell = [gx, gy];
    } else {
      // BFS / spiral search around summoner for nearest free cell
      const candidates: Array<[number, number]> = [];
      for (let x = 0; x < GRID_COLS; x++) {
        for (let y = 0; y < GRID_ROWS; y++) {
          if (!this.isCellBlocked(x, y)) {
            candidates.push([x, y]);
          }
        }
      }
      candidates.sort(
        (a, b) =>
          manhattan(summoner.gx, summoner.gy, a[0], a[1]) -
          manhattan(summoner.gx, summoner.gy, b[0], b[1]),
      );
      if (candidates.length > 0) spawnCell = candidates[0];
    }

    if (!spawnCell) return null;

    const uid = `summon_${spec.id}_${this.units.length}`;
    const unit: CombatUnit = {
      id: uid,
      name: spec.name,
      team: summoner.team,
      sprite: spec.sprite,
      hp: spec.maxHp,
      maxHp: spec.maxHp,
      mp: spec.maxMp ?? 60,
      maxMp: spec.maxMp ?? 60,
      atk: spec.atk,
      def: spec.def,
      spd: spec.spd,
      atb: Math.min(ATB_MAX - 80, 420 + spec.spd * 12),
      facing: summoner.facing,
      dodgeChance: 0.12,
      blockChance: 0.08,
      counterChance: 0.15,
      moveRange: spec.moveRange ?? 3,
      attackRange: spec.attackRange ?? 1,
      shield: 0,
      gx: spawnCell[0],
      gy: spawnCell[1],
      buffs: [],
      cooldowns: {},
      alive: true,
      isSummon: true,
      summonerId: summoner.id,
      summonDuration: spec.durationTurns,
      isPet: spec.kind === 'pet',
      auras: spec.auras ?? [],
      auraModifiers: emptyAuraMods(),
      skills: spec.skills,
    };

    this.units.push(unit);
    this.recomputeAuras();
    this.pushLog(`🐾 ${summoner.name} triệu hồi 【${unit.name}】 xuất trận tại (${unit.gx + 1}, ${unit.gy + 1})!`);
    return unit;
  }

  getAvailableSwornCombos(): SwornComboMove[] {
    return getEligibleSwornCombos(this.units, this.swornAllyIds);
  }

  /**
   * Execute a Sworn Combo move (Hợp Kích) between two bonded/combo allies.
   */
  useSwornCombo(
    actorId: string,
    combo: SwornComboMove,
    targetX: number,
    targetY: number,
  ): { ok: boolean; events: DamageEvent[]; hitCells: Array<[number, number]>; partnerUnitId?: string } {
    const actor = this.units.find((u) => u.id === actorId && u.alive && u.team === 'player');
    if (!actor || this.hasActed || this.outcome !== 'ongoing' || this.phase !== 'battle') {
      return { ok: false, events: [], hitCells: [] };
    }
    const partnerId = combo.actorIds[0] === actor.id ? combo.actorIds[1] : combo.actorIds[0];
    const partner = this.units.find((u) => u.id === partnerId && u.alive && u.team === 'player');
    if (!partner) return { ok: false, events: [], hitCells: [] };
    if (actor.mp < combo.mpCost) return { ok: false, events: [], hitCells: [] };

    actor.mp -= combo.mpCost;
    partner.mp = Math.max(0, partner.mp - Math.round(combo.mpCost * 0.5));
    this.hasActed = true;
    actor.facing = dirFromDelta(targetX - actor.gx, targetY - actor.gy, actor.facing);
    partner.facing = dirFromDelta(targetX - partner.gx, targetY - partner.gy, partner.facing);

    const hitCells = this.getAffectedCells(actor, targetX, targetY, {
      type: 'attack',
      shape: combo.shape,
      aoe: combo.aoe,
    });
    const events: DamageEvent[] = [];

    const effActor = this.getEffectiveUnitStats(actor);
    const effPartner = this.getEffectiveUnitStats(partner);
    const combinedAtk = effActor.atk + effPartner.atk * 0.72;

    const hitObstacles = this.obstacles.filter(
      (o) => !o.destroyed && o.hp > 0 && hitCells.some(([cx, cy]) => cx === o.gx && cy === o.gy),
    );
    for (const obs of hitObstacles) {
      events.push(this.resolveObstacleDamage(actor, obs, combinedAtk * combo.power * 0.85, combo.vfx));
    }

    const hitUnits = this.units.filter(
      (u) => u.alive && u.team !== actor.team && hitCells.some(([cx, cy]) => cx === u.gx && cy === u.gy),
    );
    for (const target of hitUnits) {
      const effTarget = this.getEffectiveUnitStats(target);
      const isBackstab = isBehindFacing(actor.gx, actor.gy, target);
      const isCrit = Math.random() < 0.25 + effActor.critBonus + effPartner.critBonus;
      let dmg = Math.max(18, Math.round((combinedAtk * combo.power - effTarget.def * 0.55) * (0.94 + Math.random() * 0.14)));
      if (isBackstab) dmg = Math.round(dmg * 1.25);
      if (isCrit) dmg = Math.round(dmg * 1.5);

      let rem = dmg;
      if (target.shield > 0) {
        const ab = Math.min(target.shield, rem);
        target.shield -= ab;
        rem -= ab;
      }
      target.hp = Math.max(0, target.hp - rem);
      if (target.hp === 0) target.alive = false;

      events.push({
        unitId: target.id,
        gx: target.gx,
        gy: target.gy,
        amount: dmg,
        isCrit,
        isHeal: false,
        isBackstab,
        vfxRole: combo.vfx,
        text: `✦ Hợp Kích -${dmg}${isCrit ? '!' : ''}`,
      });
    }

    this.applyBuff(actor, { id: 'atk_up', name: combo.comboBuffNames[0] || combo.name, turns: 2, value: 0.25 });
    this.applyBuff(partner, { id: 'crit_up', name: 'Đồng Tâm Hợp Kích', turns: 2, value: 0.18 });
    this.pushLog(`🌟 ${actor.name} & ${partner.name} hợp lực thi triển 【${combo.name}】!`);

    this.checkOutcome();
    return { ok: true, events, hitCells, partnerUnitId: partner.id };
  }

  private resolveHit(
    actor: CombatUnit,
    target: CombatUnit,
    power: number,
    critBonus: number,
    skillName: string,
    vfxRole: SkillDef['vfx'],
  ): DamageEvent {
    const isBackstab = isBehindFacing(actor.gx, actor.gy, target);
    const targetStunned = target.buffs.some((b) => b.id === 'stun');
    const effActor = this.getEffectiveUnitStats(actor);
    const effTarget = this.getEffectiveUnitStats(target);

    if (!isBackstab && !targetStunned && Math.random() < effTarget.dodgeChance) {
      this.pushLog(`${actor.name} tung 【${skillName}】 nhưng ${target.name} né tránh ngoạn mục!`);
      return {
        unitId: target.id,
        gx: target.gx,
        gy: target.gy,
        amount: 0,
        isCrit: false,
        isHeal: false,
        isDodge: true,
        text: 'NÉ TRÁNH',
      };
    }

    const blindPenalty = actor.buffs.some((b) => b.id === 'blind') ? 0.15 : 0;
    const armorBreak = target.buffs.find((b) => b.id === 'armor_break')?.value ?? 0;

    const variance = 0.92 + Math.random() * 0.16;
    const critChance = Math.max(0.02, 0.14 + (critBonus > 1 ? critBonus / 100 : critBonus) + effActor.critBonus + (isBackstab ? 0.12 : 0) - blindPenalty);
    const isCrit = Math.random() < critChance;

    const isBlock = !isBackstab && !targetStunned && armorBreak === 0 && Math.random() < target.blockChance;

    let dmg = Math.max(8, Math.round((effActor.atk * power - effTarget.def * 0.62) * variance));
    if (isBackstab) dmg = Math.round(dmg * 1.25);
    if (isCrit) dmg = Math.round(dmg * 1.48);
    if (isBlock) dmg = Math.max(5, Math.round(dmg * 0.55));

    let remaining = dmg;
    if (target.shield > 0) {
      const absorbed = Math.min(target.shield, remaining);
      target.shield -= absorbed;
      remaining -= absorbed;
    }

    target.hp = Math.max(0, target.hp - remaining);
    if (target.hp === 0) target.alive = false;

    const tags = [
      isBackstab ? 'TẬP HẬU +25%' : '',
      isCrit ? 'BẠO KÍCH' : '',
      isBlock ? 'CHỐNG ĐỠ' : '',
    ]
      .filter(Boolean)
      .join(' · ');

    this.pushLog(
      `${actor.name} dùng 【${skillName}】 trúng ${target.name} gây ${dmg} ST${tags ? ` (${tags})` : ''}${!target.alive ? ' — Đã hạ gục!' : ''}`,
    );

    return {
      unitId: target.id,
      gx: target.gx,
      gy: target.gy,
      amount: dmg,
      isCrit,
      isHeal: false,
      isBlock,
      isBackstab,
      vfxRole,
    };
  }

  private resolveCounter(defender: CombatUnit, attacker: CombatUnit): DamageEvent {
    const effDef = this.getEffectiveUnitStats(defender);
    const effAtk = this.getEffectiveUnitStats(attacker);
    const dmg = Math.max(6, Math.round((effDef.atk * 0.65 - effAtk.def * 0.45) * (0.92 + Math.random() * 0.16)));
    let remaining = dmg;
    if (attacker.shield > 0) {
      const absorbed = Math.min(attacker.shield, remaining);
      attacker.shield -= absorbed;
      remaining -= absorbed;
    }
    attacker.hp = Math.max(0, attacker.hp - remaining);
    if (attacker.hp === 0) attacker.alive = false;
    this.pushLog(`  ⚡ ${defender.name} PHẢN KÍCH ${attacker.name} gây ${dmg} sát thương!`);
    return {
      unitId: attacker.id,
      gx: attacker.gx,
      gy: attacker.gy,
      amount: dmg,
      isCrit: false,
      isHeal: false,
      isCounter: true,
      vfxRole: 'slash',
      text: `⚡ Phản kích -${dmg}`,
    };
  }

  applyBuff(unit: CombatUnit, def: BuffDef): void {
    const existing = unit.buffs.find((b) => b.id === def.id);
    if (existing) {
      existing.remaining = Math.max(existing.remaining, def.turns);
      existing.value = def.value;
    } else {
      unit.buffs.push({ ...def, remaining: def.turns });
    }
  }

  prepareTurn(): DamageEvent[] {
    const events: DamageEvent[] = [];
    if (this.phase !== 'battle') return events;
    this.recomputeAuras();

    const u = this.activeUnit;
    if (!u) return events;

    this.hasMoved = false;
    this.hasActed = false;

    const injured = u.buffs.some((b) => b.id === 'internal_injury');
    if (u.team === 'player') {
      u.mp = Math.min(u.maxMp, u.mp + (injured ? 4 : 12));
    }

    for (const key of Object.keys(u.cooldowns)) {
      if (u.cooldowns[key] > 0) u.cooldowns[key]--;
    }

    // DoT ticks: Bleed, Poison, Burn, Freeze, Internal Injury
    const bleed = u.buffs.find((b) => b.id === 'bleed');
    if (bleed && u.alive) {
      const dot = Math.max(6, Math.round(bleed.value));
      u.hp = Math.max(0, u.hp - dot);
      if (u.hp === 0) u.alive = false;
      events.push({ unitId: u.id, gx: u.gx, gy: u.gy, amount: dot, isCrit: false, isHeal: false, text: `🩸 -${dot} Chảy máu` });
      this.pushLog(`${u.name} mất ${dot} HP do 【Chảy Máu】.`);
    }

    const poison = u.buffs.find((b) => b.id === 'poison');
    if (poison && u.alive) {
      const dot = Math.max(6, Math.round(poison.value));
      u.hp = Math.max(0, u.hp - dot);
      if (u.hp === 0) u.alive = false;
      events.push({ unitId: u.id, gx: u.gx, gy: u.gy, amount: dot, isCrit: false, isHeal: false, text: `☠ -${dot} Trúng độc` });
      this.pushLog(`${u.name} mất ${dot} HP do 【Trúng Độc】.`);
    }

    const burn = u.buffs.find((b) => b.id === 'burn');
    if (burn && u.alive) {
      const dot = Math.max(8, Math.round(burn.value));
      u.hp = Math.max(0, u.hp - dot);
      if (u.hp === 0) u.alive = false;
      events.push({ unitId: u.id, gx: u.gx, gy: u.gy, amount: dot, isCrit: false, isHeal: false, vfxRole: 'fire', text: `🔥 -${dot} Thiêu đốt` });
      this.pushLog(`${u.name} mất ${dot} HP do 【Thiêu Đốt】.`);
    }

    const freeze = u.buffs.find((b) => b.id === 'freeze');
    if (freeze && u.alive) {
      const chill = 6;
      u.hp = Math.max(0, u.hp - chill);
      if (u.hp === 0) u.alive = false;
      events.push({ unitId: u.id, gx: u.gx, gy: u.gy, amount: chill, isCrit: false, isHeal: false, vfxRole: 'ice', text: `❄ -${chill} Hàn băng` });
      this.pushLog(`❄ ${u.name} bị 【Hàn Băng】 làm chậm 45% Tập Khí.`);
    }

    if (injured && u.alive) {
      u.mp = Math.max(0, u.mp - 8);
    }

    const stun = u.buffs.find((b) => b.id === 'stun');
    if (stun && u.alive) {
      this.hasMoved = true;
      this.hasActed = true;
      events.push({ unitId: u.id, gx: u.gx, gy: u.gy, amount: 0, isCrit: false, isHeal: false, isStun: true, text: '💫 CHOÁNG!' });
      this.pushLog(`💫 ${u.name} đang bị 【Choáng / Điểm Huyệt】, mất lượt hành động!`);
    }

    // Summon lifespan tick
    if (u.isSummon && u.summonDuration !== undefined) {
      u.summonDuration--;
      if (u.summonDuration <= 0 && u.alive) {
        u.alive = false;
        u.hp = 0;
        this.pushLog(`✨ Triệu hồi 【${u.name}】 hết thời gian tồn tại.`);
      }
    }

    u.buffs = u.buffs
      .map((b) => ({ ...b, remaining: b.remaining - 1 }))
      .filter((b) => b.remaining >= 0);

    this.checkOutcome();
    return events;
  }

  endTurn(): DamageEvent[] {
    if (this.outcome !== 'ongoing' || this.phase !== 'battle') return [];
    const cur = this.activeUnit;
    if (cur) {
      const auraAtb = cur.auraModifiers?.atbPerTurn ?? 0;
      cur.atb = Math.max(0, (this.hasMoved ? 0 : 200) + auraAtb);
    }
    return this.advanceToNextLivingTurn();
  }

  runEnemyAI(enemy: CombatUnit): {
    moved: boolean;
    events: DamageEvent[];
    hitCells: Array<[number, number]>;
    vfxRole: SkillDef['vfx'];
  } {
    if (this.hasActed || !enemy.alive || this.phase !== 'battle') {
      return { moved: false, events: [], hitCells: [], vfxRole: 'slash' };
    }
    const targets = this.units.filter((u) => u.team === 'player' && u.alive);
    if (targets.length === 0) return { moved: false, events: [], hitCells: [], vfxRole: 'slash' };
    targets.sort((a, b) => manhattan(enemy.gx, enemy.gy, a.gx, a.gy) - manhattan(enemy.gx, enemy.gy, b.gx, b.gy));
    const target = targets[0];

    let moved = false;
    const dist = manhattan(enemy.gx, enemy.gy, target.gx, target.gy);
    if (dist > enemy.attackRange && !this.hasMoved) {
      const candidates = this.getReachableCells(enemy);
      let best: [number, number] | null = null;
      let bestScore = -Infinity;
      for (const [cx, cy] of candidates) {
        const d = manhattan(cx, cy, target.gx, target.gy);
        const flankBonus = d <= enemy.attackRange && isBehindFacing(cx, cy, target) ? 3.5 : 0;
        const score = -d + flankBonus;
        if (score > bestScore) {
          bestScore = score;
          best = [cx, cy];
        }
      }
      if (best) {
        moved = this.moveUnit(enemy, best[0], best[1]);
      }
    }

    const newDist = manhattan(enemy.gx, enemy.gy, target.gx, target.gy);
    if (newDist <= enemy.attackRange) {
      const isPoisonBeast = /(rắn|độc|hạt|xà|cổ)/i.test(enemy.name);
      const isHeavyBeast = /(hổ|gấu|lợn|sói|khổng|lang|hùng)/i.test(enemy.name);
      const isFireEnemy = /(hỏa|viêm|thánh hỏa|đốt)/i.test(enemy.name);
      const enemySkill: SkillDef = {
        id: 'enemy_atk',
        name: isPoisonBeast ? 'Độc Nha Tập Kích' : isHeavyBeast ? 'Mãnh Thú Phác Kích' : isFireEnemy ? 'Liệt Diễm Trảm' : 'Huyết Sát Đao',
        type: 'attack',
        desc: '',
        mpCost: 0,
        cooldown: 0,
        range: enemy.attackRange,
        aoe: 0,
        shape: 'single',
        power: 1.0,
        critBonus: 0.05,
        sfx: 'skill101.wav',
        vfx: isPoisonBeast ? 'poison' : isHeavyBeast ? 'heavy_slash' : isFireEnemy ? 'fire' : 'crimson',
        anim: 'attack',
        applyDebuff: isPoisonBeast
          ? { id: 'poison', name: 'Trúng Độc', turns: 2, value: Math.round(enemy.atk * 0.25) }
          : isFireEnemy
            ? { id: 'burn', name: 'Thiêu Đốt', turns: 2, value: Math.round(enemy.atk * 0.22) }
            : isHeavyBeast && Math.random() < 0.35
              ? { id: 'bleed', name: 'Chảy Máu', turns: 2, value: Math.round(enemy.atk * 0.22) }
              : undefined,
      };
      const res = this.useSkill(enemy, enemySkill, target.gx, target.gy);
      return { moved, events: res.events, hitCells: res.hitCells, vfxRole: enemySkill.vfx };
    }
    return { moved, events: [], hitCells: [], vfxRole: 'slash' };
  }

  private checkOutcome(): void {
    const anyHero = this.units.some((u) => u.team === 'player' && u.alive);
    const anyEnemy = this.units.some((u) => u.team === 'enemy' && u.alive);
    if (!anyHero) {
      this.outcome = 'defeat';
      this.phase = 'ended';
      this.activeUnitId = null;
    } else if (!anyEnemy) {
      this.outcome = 'victory';
      this.phase = 'ended';
      this.activeUnitId = null;
    }
  }

  private pushLog(msg: string): void {
    this.logs.unshift(msg);
    if (this.logs.length > 30) this.logs.pop();
  }
}

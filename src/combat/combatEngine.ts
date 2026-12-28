import { approachDistances, chooseAttack, tacticFor, Tactic } from './tacticalAI';
import {
  getCombatCatalogsCache,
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
export const ATB_MIN = -500;
export const MIN_ACTION = -500;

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

type PassiveUnitSource = {
  dualStrikeChance?: number;
  critBonus?: number;
  critMultBonus?: number;
  antiCrit?: number;
  damageSharePct?: number;
  splashPct?: number;
  counterBonus?: number;
  reflectImmune?: boolean;
  reflectPct?: number;
  atkFlat?: number;
  defFlat?: number;
  mpCostPct?: number;
};

function extractUnitPassives(src?: PassiveUnitSource): Partial<CombatUnit> {
  if (!src) return {};
  const out: Partial<CombatUnit> = {};
  if (typeof src.dualStrikeChance === 'number' && Number.isFinite(src.dualStrikeChance)) {
    out.dualStrikeChance = Math.max(0, src.dualStrikeChance);
  }
  if (typeof src.critBonus === 'number' && Number.isFinite(src.critBonus)) {
    out.critBonus = src.critBonus;
  }
  if (typeof src.critMultBonus === 'number' && Number.isFinite(src.critMultBonus)) {
    out.critMultBonus = Math.max(0, src.critMultBonus);
  }
  if (typeof src.antiCrit === 'number' && Number.isFinite(src.antiCrit)) {
    out.antiCrit = src.antiCrit;
  }
  if (Number.isFinite(src.damageSharePct)) out.damageSharePct = src.damageSharePct;
  if (Number.isFinite(src.splashPct)) out.splashPct = src.splashPct;
  if (src.reflectImmune) out.reflectImmune = true;
  if (Number.isFinite(src.counterBonus)) out.counterBonus = src.counterBonus;
  if (typeof src.reflectPct === 'number' && Number.isFinite(src.reflectPct)) {
    out.reflectPct = Math.max(0, src.reflectPct);
  }
  if (typeof src.atkFlat === 'number' && Number.isFinite(src.atkFlat)) {
    out.atkFlat = src.atkFlat;
  }
  if (typeof src.defFlat === 'number' && Number.isFinite(src.defFlat)) {
    out.defFlat = src.defFlat;
  }
  if (typeof src.mpCostPct === 'number' && Number.isFinite(src.mpCostPct)) {
    out.mpCostPct = src.mpCostPct;
  }
  return out;
}

function finiteNum(val: number | undefined, fallback: number, min = -Infinity): number {
  if (typeof val !== 'number' || !Number.isFinite(val)) return fallback;
  return Math.max(min, val);
}

/** Deterministic Mulberry32 PRNG returning floats in [0, 1) */
export function createSeededRng(seed: number): () => number {
  let state = (Math.floor(seed) || 1) >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface CombatEngineOptions {
  seed?: number;
  rng?: () => number;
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
  outcomeConditionIndex: number | undefined = undefined;
  outcomeHidden = false;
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
  private rng: () => number;
  private configuredSeed?: number;

  onConsumeItem?: (itemId: string, qty: number) => void;

  constructor(options?: CombatEngineOptions) {
    this.rng = this.resolveRng(options);
  }

  private resolveRng(options?: CombatEngineOptions): () => number {
    if (options?.rng) {
      this.configuredSeed = options.seed;
      return options.rng;
    }
    if (typeof options?.seed === 'number' && Number.isFinite(options.seed)) {
      this.configuredSeed = options.seed;
      return createSeededRng(options.seed);
    }
    this.configuredSeed = undefined;
    return () => Math.random();
  }

  setSeed(seed: number): void {
    this.configuredSeed = seed;
    this.rng = createSeededRng(seed);
  }

  setRng(rng?: () => number): void {
    this.configuredSeed = undefined;
    this.rng = rng ?? (() => Math.random());
  }

  get activeSeed(): number | undefined {
    return this.configuredSeed;
  }

  private nextRandom(): number {
    const v = this.rng();
    return Number.isFinite(v) ? Math.min(0.999999999, Math.max(0, v)) : Math.random();
  }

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
    heroStats?: { charId?: string; name?: string; maxHp?: number; maxMp?: number; atk?: number; def?: number; spd?: number } & PassiveUnitSource,
    allies?: Array<{ id: string; name: string; rawName?: string; sprite: string; maxHp: number; maxMp: number; atk: number; def: number; spd: number; auras?: BattleAuraInstance[]; skills?: SkillDef[] } & PassiveUnitSource>,
    ambush = false,
    options?: CombatEngineOptions,
  ): void {
    if (options) {
      this.rng = this.resolveRng(options);
    } else if (this.configuredSeed !== undefined) {
      this.rng = createSeededRng(this.configuredSeed);
    }
    this.battleSetup = null;
    this.encounter = encounter;
    this.outcome = 'ongoing';
    this.outcomeConditionIndex = undefined;
    this.outcomeHidden = false;
    this.phase = 'battle';
    this.couldRetreat = encounter.couldRetreat !== false;
    this.round = 1;
    this.turnsTaken = 0;
    this.pendingAmbush = ambush;
    this.obstacles = (encounter.obstacles ?? []).map((o) => {
      const destroyed = Boolean(o.destroyed);
      const maxHp = Math.max(1, finiteNum(o.maxHp, 1));
      const hp = destroyed ? 0 : Math.max(1, finiteNum(o.hp, 1));
      return {
        ...o,
        gx: Math.trunc(finiteNum(o.gx, 0)),
        gy: Math.trunc(finiteNum(o.gy, 0)),
        hp,
        maxHp,
        destroyed,
      };
    });
    this.brokenObstacleDrops = [];
    this.logs = [
      ambush
        ? `🗡️ Đột kích thành công: ${encounter.name} (Tập khí đầy 100% + Khí thế bạo kích!)`
        : `⚔️ Bắt đầu trận: ${encounter.name}`,
    ];

    const heroMaxHp = finiteNum(heroStats?.maxHp, 220, 1);
    const heroMaxMp = finiteNum(heroStats?.maxMp, 100, 0);
    const heroAtk = finiteNum(heroStats?.atk, 42, 1);
    const heroDef = finiteNum(heroStats?.def, 12, 0);
    const heroSpd = finiteNum(heroStats?.spd, 14, 4) + (ambush ? 12 : 0);
    const hero: CombatUnit = {
      id: 'hero',
      name: heroStats?.name || 'Thiếu Hiệp',
      charId: heroStats?.charId,
      team: 'player',
      sprite: `./assets/sprites/Z${heroStats?.charId ?? '100'}_stand1_01.png`,
      hp: heroMaxHp,
      maxHp: heroMaxHp,
      mp: heroMaxMp,
      maxMp: heroMaxMp,
      atk: heroAtk,
      def: heroDef,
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
      ...extractUnitPassives(heroStats),
    };

    const allyPositions: Array<[number, number]> = [[0, 1], [0, 3], [1, 0], [1, 4], [0, 2]];
    const allyUnits: CombatUnit[] = (allies ?? []).slice(0, 5).map((a, idx) => {
      const aMaxHp = finiteNum(a.maxHp, 180, 1);
      const aMaxMp = finiteNum(a.maxMp, 80, 0);
      const aSpd = finiteNum(a.spd, 12, 4);
      return {
        id: a.id.startsWith('ally_') ? a.id : `ally_${a.id}`,
        name: a.name,
        rawName: a.rawName,
        team: 'player',
        sprite: a.sprite,
        hp: aMaxHp,
        maxHp: aMaxHp,
        mp: aMaxMp,
        maxMp: aMaxMp,
        atk: finiteNum(a.atk, 32, 1),
        def: finiteNum(a.def, 10, 0),
        spd: aSpd,
        atb: Math.min(760, 360 + aSpd * 12),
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
        ...extractUnitPassives(a),
      };
    });

    const enemies: CombatUnit[] = encounter.enemies.map((e, i) => {
      const eMaxHp = finiteNum(e.maxHp, 140, 1);
      const eMaxMp = finiteNum(e.maxMp, 60, 0);
      const eSpd = finiteNum(e.spd, 12, 4);
      return {
        id: e.id,
        name: e.name,
        rawName: e.rawName,
        team: 'enemy',
        sprite: e.sprite,
        hp: eMaxHp,
        maxHp: eMaxHp,
        mp: eMaxMp,
        maxMp: eMaxMp,
        atk: finiteNum(e.atk, 24, 1),
        def: finiteNum(e.def, 8, 0),
        spd: eSpd,
        atb: ambush ? 120 + i * 40 : Math.min(720, 320 + eSpd * 12),
        facing: 'W',
        dodgeChance: Math.min(0.18, 0.05 + eSpd * 0.003),
        blockChance: 0.1,
        counterChance: 0.12,
        moveRange: finiteNum(e.moveRange, 3, 1),
        attackRange: finiteNum(e.attackRange, 1, 1),
        shield: 0,
        gx: Math.trunc(finiteNum(e.gx, 0)),
        gy: Math.trunc(finiteNum(e.gy, 0)),
        buffs: [],
        cooldowns: {},
        alive: true,
        auras: e.auras ?? [],
        auraModifiers: emptyAuraMods(),
        skills: e.skills,
        ...extractUnitPassives(e),
      };
    });

    this.units = [hero, ...allyUnits, ...enemies];
    const layout = encounter.worldSpawns;
    if (layout) {
      this.terrainBlockedCells = new Set(layout.anchor.blockedCells);
      Object.assign(hero, layout.hero);
      allyUnits.forEach((u, i) => Object.assign(u, layout.allies[i]));
      enemies.forEach((u, i) => Object.assign(u, layout.enemies[i]));
      for (const unit of this.units) {
        const target = unit.team === 'enemy' ? hero : enemies[0];
        if (target) unit.facing = dirFromDelta(target.gx - unit.gx, target.gy - unit.gy, unit.facing);
      }
    }
    this.relocateEntitiesOutOfTerrainBlockedCells();
    this.advanceToNextLivingTurn();
  }

  /**
   * Initialize battle from BattleFieldData / BattleSetup with optional pre-battle formation phase.
   */
  startBattleSetup(
    setup: BattleSetup,
    options: { ambush?: boolean; enterFormation?: boolean; swornAllyIds?: string[]; seed?: number; rng?: () => number } = {},
  ): void {
    if (options.rng || typeof options.seed === 'number') {
      this.rng = this.resolveRng({ seed: options.seed, rng: options.rng });
    } else if (setup.rng || typeof setup.seed === 'number') {
      this.rng = this.resolveRng({ seed: setup.seed, rng: setup.rng });
    } else if (this.configuredSeed !== undefined) {
      this.rng = createSeededRng(this.configuredSeed);
    }
    this.battleSetup = setup;
    this.encounter = setup.encounter;
    this.outcome = 'ongoing';
    this.outcomeConditionIndex = undefined;
    this.outcomeHidden = false;
    this.couldRetreat = setup.couldRetreat;
    this.round = 1;
    this.turnsTaken = 0;
    this.pendingAmbush = Boolean(options.ambush);
    this.swornAllyIds = options.swornAllyIds ?? [];
    this.obstacles = setup.obstacles.map((o) => {
      const destroyed = Boolean(o.destroyed);
      const maxHp = Math.max(1, finiteNum(o.maxHp, 1));
      const hp = destroyed ? 0 : Math.max(1, finiteNum(o.hp, 1));
      return {
        ...o,
        gx: Math.trunc(finiteNum(o.gx, 0)),
        gy: Math.trunc(finiteNum(o.gy, 0)),
        hp,
        maxHp,
        destroyed,
      };
    });
    this.brokenObstacleDrops = [];
    this.formationSlots = setup.playerFormationSlots.length > 0
      ? setup.playerFormationSlots.map(([sx, sy]) => [
          Math.trunc(finiteNum(sx, 0)),
          Math.trunc(finiteNum(sy, 0)),
        ])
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
      const maxHp = finiteNum(spec.maxHp, 200, 1);
      const maxMp = finiteNum(spec.maxMp, 90, 0);
      const spd = finiteNum(spec.spd, 14, 4) + (spec.isHero && ambush ? 12 : 0);
      playerUnits.push({
        id: unitId,
        name: spec.name,
        rawName: spec.rawName ?? spec.actorKey,
        team: 'player',
        sprite: spec.sprite,
        hp: maxHp,
        maxHp,
        mp: maxMp,
        maxMp,
        atk: finiteNum(spec.atk, 34, 1),
        def: finiteNum(spec.def, 10, 0),
        spd,
        atb: spec.isHero && ambush ? ATB_MAX : Math.min(800, 380 + spd * 13),
        facing: 'E',
        dodgeChance: Math.min(0.26, 0.08 + spd * 0.004),
        blockChance: spec.isHero ? 0.14 : 0.12,
        counterChance: spec.isHero ? 0.2 : 0.14,
        moveRange: finiteNum(spec.moveRange, 3, 1),
        attackRange: finiteNum(spec.attackRange, 1, 1),
        shield: spec.isHero && ambush ? 28 : 0,
        gx: Math.trunc(finiteNum(pos[0], 0)),
        gy: Math.trunc(finiteNum(pos[1], 0)),
        buffs: spec.isHero && ambush ? [{ id: 'atk_up', name: 'Đột kích tiên cơ', turns: 2, remaining: 2, value: 0.22 }] : [],
        cooldowns: {},
        alive: true,
        isPet: spec.isPet,
        auras: spec.auras ?? [],
        auraModifiers: emptyAuraMods(),
        skills: spec.skills,
        ...extractUnitPassives(spec),
      });
    });

    const npcAllies: CombatUnit[] = setup.allies.map((a, idx) => {
      const rawPos = setup.allyPositions[idx % Math.max(1, setup.allyPositions.length)] ?? [2, idx % GRID_ROWS];
      const pos: [number, number] = [
        Math.trunc(finiteNum(rawPos[0], 0)),
        Math.trunc(finiteNum(rawPos[1], 0)),
      ];
      const aHp = finiteNum(a.maxHp, 200, 1);
      const aMp = finiteNum(a.maxMp, 90, 0);
      const aSpd = finiteNum(a.spd, 14, 4);
      return {
        id: a.id,
        name: a.name,
        rawName: a.rawName ?? a.actorKey,
        team: 'player',
        sprite: a.sprite,
        hp: aHp,
        maxHp: aHp,
        mp: aMp,
        maxMp: aMp,
        atk: finiteNum(a.atk, 32, 1),
        def: finiteNum(a.def, 10, 0),
        spd: aSpd,
        atb: Math.min(720, 340 + aSpd * 12),
        facing: 'E',
        dodgeChance: 0.09,
        blockChance: 0.12,
        counterChance: 0.12,
        moveRange: finiteNum(a.moveRange, 3, 1),
        attackRange: finiteNum(a.attackRange, 1, 1),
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
        ...extractUnitPassives(a),
      };
    });

    const enemies: CombatUnit[] = setup.encounter.enemies.map((e, i) => {
      const eHp = finiteNum(e.maxHp, 140, 1);
      const eMp = finiteNum(e.maxMp, 60, 0);
      const eSpd = finiteNum(e.spd, 12, 4);
      return {
        id: e.id,
        name: e.name,
        rawName: e.rawName,
        team: 'enemy',
        sprite: e.sprite,
        hp: eHp,
        maxHp: eHp,
        mp: eMp,
        maxMp: eMp,
        atk: finiteNum(e.atk, 24, 1),
        def: finiteNum(e.def, 8, 0),
        spd: eSpd,
        atb: this.pendingAmbush ? 120 + i * 40 : Math.min(720, 320 + eSpd * 12),
        facing: 'W',
        dodgeChance: Math.min(0.18, 0.05 + eSpd * 0.003),
        blockChance: 0.1,
        counterChance: 0.12,
        moveRange: finiteNum(e.moveRange, 3, 1),
        attackRange: finiteNum(e.attackRange, 1, 1),
        shield: 0,
        gx: Math.trunc(finiteNum(e.gx, 0)),
        gy: Math.trunc(finiteNum(e.gy, 0)),
        buffs: [],
        cooldowns: {},
        alive: true,
        auras: e.auras ?? [],
        auraModifiers: emptyAuraMods(),
        skills: e.skills,
        ...extractUnitPassives(e),
      };
    });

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
    this.outcomeConditionIndex = undefined;
    this.outcomeHidden = false;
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
    const atkBuff = u.buffs.reduce((sum, b) => b.id === 'atk_up' ? sum + b.value : sum, 0);
    const defBuff = u.buffs.reduce((sum, b) => b.id === 'def_up' ? sum + b.value : sum, 0);
    const spdBuff = u.buffs.reduce((sum, b) => b.id === 'spd_up' ? sum + b.value : sum, 0);
    const spdDown = u.buffs.reduce((sum, b) => b.id === 'spd_down' ? sum + b.value : sum, 0);
    const critBuff = u.buffs.reduce((sum, b) => b.id === 'crit_up' ? sum + b.value : sum, 0);
    const poisoned = u.buffs.some((b) => b.id === 'poison');
    const frozen = u.buffs.some((b) => b.id === 'freeze');
    const burned = u.buffs.some((b) => b.id === 'burn');
    const blind = u.buffs.some((b) => b.id === 'blind');
    const armorBreak = u.buffs.find((b) => b.id === 'armor_break')?.value ?? 0;

    const normPct = (v: number) => {
      const safe = Math.max(0, finiteNum(v, 0));
      return safe > 1 ? safe / 100 : safe;
    };

    const atkMult = Math.max(0.35, 1 + normPct(atkBuff) + mod.atkPct) * (poisoned ? 0.85 : 1);
    const defMult = Math.max(0.25, 1 + normPct(defBuff) + mod.defPct - normPct(armorBreak) - (burned ? 0.15 : 0));
    const spdMult = Math.max(0.35, 1 + normPct(spdBuff) - normPct(spdDown) + mod.spdPct) * (frozen ? 0.55 : 1);

    const rawUnitCrit = finiteNum(u.critBonus, 0);
    const unitCrit = Math.abs(rawUnitCrit) > 1 ? rawUnitCrit / 100 : rawUnitCrit;

    return {
      atk: Math.max(4, Math.round((u.atk + finiteNum(u.atkFlat, 0)) * atkMult)),
      def: Math.max(0, Math.round((u.def + finiteNum(u.defFlat, 0)) * defMult)),
      spd: Math.max(4, Math.round(u.spd * spdMult)),
      critBonus: unitCrit + normPct(critBuff) + mod.critPct - (blind ? 0.08 : 0),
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
    const queue = [[unit.gx, unit.gy, 0]];
    const seen = new Set([unit.gy * GRID_COLS + unit.gx]);
    for (const [x, y, steps] of queue) {
      if (steps + 1 > unit.moveRange) continue;
      for (const [nx, ny] of [[x-1,y], [x+1,y], [x,y-1], [x,y+1]]) {
        const key = ny * GRID_COLS + nx;
        // Lightness movement may cross fighters for backstabs, but cannot
        // land on them or cross solid scenery.
        if (seen.has(key) || this.isTerrainBlocked(nx, ny) || this.getObstacleAt(nx, ny)?.blocksMove) continue;
        seen.add(key);
        queue.push([nx, ny, steps + 1]);
        if (!this.getUnitAt(nx, ny)) cells.push([nx, ny]);
      }
    }
    return cells;
  }

  // The endpoint may be a destructible prop. Only intervening cells block the cast.
  private blockedLine(actor: CombatUnit, x: number, y: number): boolean {
    const dx = x - actor.gx, dy = y - actor.gy;
    const steps = Math.max(Math.abs(dx), Math.abs(dy));
    if (steps > Math.max(GRID_COLS, GRID_ROWS)) return true;
    for (let i = 1; i < steps; i++) {
      const gx = Math.round(actor.gx + dx * i / steps);
      const gy = Math.round(actor.gy + dy * i / steps);
      if (this.getObstacleAt(gx, gy)?.blocksLine) return true;
    }
    return false;
  }

  getSkillTargetCells(unit: CombatUnit, skill?: SkillDef | null): Array<[number, number]> {
    if (!skill || this.hasActed || this.phase !== 'battle') return [];
    if (skill.type === 'summon' || skill.type === 'heal' || (skill.type === 'buff' && (skill.atbDelta ?? 0) >= 0)) {
      return [[unit.gx, unit.gy]];
    }
    const cells: Array<[number, number]> = [];
    const range = Math.max(1, skill.range);
    for (let x = 0; x < GRID_COLS; x++) {
      for (let y = 0; y < GRID_ROWS; y++) {
        const d = manhattan(unit.gx, unit.gy, x, y);
        if (d >= 1 && d <= range && (skill.shape !== 'line' || !this.blockedLine(unit, x, y))) {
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
    skill: Pick<SkillDef, 'shape' | 'aoe' | 'type'> & { atbDelta?: number },
  ): Array<[number, number]> {
    const inBounds = (x: number, y: number) => x >= 0 && x < GRID_COLS && y >= 0 && y < GRID_ROWS;
    const shape: SkillShape = skill.shape ?? (skill.aoe > 0 ? 'diamond' : 'single');
    const isHostile = skill.type === 'attack' || (skill.type === 'buff' && (skill.atbDelta ?? 0) < 0);

    if (shape === 'single' || !isHostile) {
      return inBounds(cx, cy) ? [[cx, cy]] : [];
    }

    if (shape === 'line') {
      if (this.blockedLine(actor, cx, cy)) return [];
      const dx = Math.sign(cx - actor.gx);
      const dy = Math.sign(cy - actor.gy);
      const sx = Math.abs(cx - actor.gx) >= Math.abs(cy - actor.gy) ? (dx || 1) : 0;
      const sy = sx === 0 ? (dy || 1) : 0;
      const len = Math.max(2, skill.aoe + 2);
      const out: Array<[number, number]> = [];
      for (let i = 0; i < len; i++) {
        const tx = cx + sx * i;
        const ty = cy + sy * i;
        if (!inBounds(tx, ty)) break;
        out.push([tx, ty]);
        if (this.getObstacleAt(tx, ty)?.blocksLine) break;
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
    if (!this.getReachableCells(unit).some(([x, y]) => x === gx && y === gy)) return false;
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
    if (this.nextRandom() <= chance) {
      this.phase = 'ended';
      const loseConds = this.battleSetup?.loseConds ?? this.encounter?.loseConds ?? [];
      const hiddenLose = new Set(this.battleSetup?.hiddenLoseConds ?? this.encounter?.hiddenLoseConds ?? []);
      const fleeIdx = loseConds.findIndex((c) => c === 'flee|ally' || c === 'hidden|flee|ally');
      if (fleeIdx >= 0) {
        this.outcome = 'defeat';
        this.outcomeConditionIndex = fleeIdx;
        if (hiddenLose.has(fleeIdx) || loseConds[fleeIdx].startsWith('hidden|')) {
          this.outcomeHidden = true;
        }
        this.activeUnitId = null;
      }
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
    const safeRawDmg = Math.max(0, finiteNum(rawDmg, 0));
    const dmg = Math.max(10, Math.round(safeRawDmg));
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

  private applyAtbDelta(target: CombatUnit, delta: number): void {
    const d = finiteNum(delta, 0);
    if (d === 0) return;
    target.atb = Math.max(ATB_MIN, Math.min(ATB_MAX + 50, target.atb + d));
  }

  useSkill(actor: CombatUnit, skill: SkillDef, targetX: number, targetY: number): {
    events: DamageEvent[];
    hitCells: Array<[number, number]>;
  } {
    if (this.hasActed || this.outcome !== 'ongoing' || this.phase !== 'battle') return { events: [], hitCells: [] };
    const isBasicAttack = skill.id === 'basic_slash' || skill.id === 'basic_strike';
    const mpCost = Math.max(0, finiteNum(skill.mpCost, 0));
    const effectiveMpCost = Math.max(0, Math.round(mpCost * Math.max(0.1, 1 + finiteNum(actor.mpCostPct, 0))));
    const power = Math.max(0, finiteNum(skill.power, 0));
    const healAmount = Math.max(0, finiteNum(skill.healAmount ?? 55, 0));
    const critBonus = finiteNum(skill.critBonus, 0);
    const cooldown = Math.max(0, Math.round(finiteNum(skill.cooldown, 0)));
    const shieldAmount = skill.shieldAmount !== undefined ? Math.max(0, finiteNum(skill.shieldAmount, 0)) : undefined;

    if (
      !isBasicAttack &&
      actor.buffs.some((b) => b.id === 'silence') &&
      (mpCost > 0 || cooldown > 0 || Boolean(skill.sourceKungfuId))
    ) {
      this.pushLog(`🤐 ${actor.name} đang bị 【Phong Chiêu】, không thể thi triển 【${skill.name}】!`);
      return { events: [], hitCells: [] };
    }

    if (actor.mp < effectiveMpCost) return { events: [], hitCells: [] };
    if ((actor.cooldowns[skill.id] ?? 0) > 0) return { events: [], hitCells: [] };

    const safeTargetX = Math.trunc(finiteNum(targetX, actor.gx));
    const safeTargetY = Math.trunc(finiteNum(targetY, actor.gy));
    if (skill.shape === 'line' && (skill.type === 'attack' || (skill.type === 'buff' && (skill.atbDelta ?? 0) < 0))
        && this.blockedLine(actor, safeTargetX, safeTargetY)) {
      return { events: [], hitCells: [] };
    }
    actor.mp -= effectiveMpCost;
    if (cooldown > 0) actor.cooldowns[skill.id] = cooldown;
    this.hasActed = true;
    if (safeTargetX !== actor.gx || safeTargetY !== actor.gy) {
      actor.facing = dirFromDelta(safeTargetX - actor.gx, safeTargetY - actor.gy, actor.facing);
    }

    const events: DamageEvent[] = [];

    if (skill.type === 'summon') {
      const count = Math.max(1, Math.min(5, skill.summonCount ?? skill.juezhaoSpecial?.summonCount ?? 1));
      const baseStats = skill.summonStats ?? {
        maxHp: skill.juezhaoSpecial?.summonHp ?? 300,
        atk: skill.juezhaoSpecial?.summonAtk ?? 45,
        def: skill.juezhaoSpecial?.summonDef ?? 20,
        spd: skill.juezhaoSpecial?.summonSpd ?? 22,
      };
      const baseName = skill.summonName ?? skill.juezhaoSpecial?.summonName ?? 'Viện Quân';
      const spawnedCells: Array<[number, number]> = [];
      for (let i = 0; i < count; i++) {
        const summoned = this.summonUnit(actor.id, {
          id: `${skill.id}_${i + 1}`,
          name: count > 1 ? `${baseName} ${i + 1}` : baseName,
          sprite: actor.sprite,
          maxHp: baseStats.maxHp,
          atk: baseStats.atk,
          def: baseStats.def,
          spd: baseStats.spd,
          kind: 'reinforcement',
          durationTurns: 4,
        });
        if (summoned) {
          spawnedCells.push([summoned.gx, summoned.gy]);
          events.push({
            unitId: summoned.id,
            gx: summoned.gx,
            gy: summoned.gy,
            amount: summoned.maxHp,
            isCrit: false,
            isHeal: true,
            vfxRole: skill.vfx,
            text: `🐾 Triệu hồi ${summoned.name}`,
          });
        }
      }
      this.pushLog(`${actor.name} thi triển 【${skill.name}】, triệu hồi ${spawnedCells.length} ${baseName}!`);
      return { events, hitCells: spawnedCells.length > 0 ? spawnedCells : [[actor.gx, actor.gy]] };
    }

    if (skill.type === 'heal') {
      const targets = skill.teamTarget || skill.aoe > 0
        ? this.units.filter((u) => u.alive && u.team === actor.team)
        : [actor];
      const hitCells: Array<[number, number]> = [];
      for (const target of targets) {
        const injured = target.buffs.some((b) => b.id === 'internal_injury');
        const lostHeal = (skill.healLostPct ?? 0) * Math.max(0, target.maxHp - target.hp);
        const maxHeal = (skill.healMaxPct ?? 0) * target.maxHp;
        const computed = lostHeal + maxHeal > 0
          ? Math.max(Math.round(healAmount * 0.4), Math.round(lostHeal + maxHeal))
          : healAmount;
        const heal = Math.round(computed * (injured ? 0.65 : 1));
        const before = target.hp;
        target.hp = Math.min(target.maxHp, target.hp + heal);
        const gained = target.hp - before;
        events.push({
          unitId: target.id,
          gx: target.gx,
          gy: target.gy,
          amount: gained,
          isCrit: false,
          isHeal: true,
          vfxRole: skill.vfx,
        });
        if (skill.healMpPct && skill.healMpPct > 0) {
          const mpGain = Math.round(target.maxMp * skill.healMpPct);
          const beforeMp = target.mp;
          target.mp = Math.min(target.maxMp, target.mp + mpGain);
          if (target.mp > beforeMp) {
            events.push({
              unitId: target.id,
              gx: target.gx,
              gy: target.gy,
              amount: target.mp - beforeMp,
              isCrit: false,
              isHeal: false,
              isShield: true,
              text: `+${target.mp - beforeMp} Nội lực`,
            });
          }
        }
        if (shieldAmount) {
          target.shield += shieldAmount;
          events.push({
            unitId: target.id,
            gx: target.gx,
            gy: target.gy,
            amount: shieldAmount,
            isCrit: false,
            isHeal: false,
            isShield: true,
            text: `+${shieldAmount} Hộ Giáp`,
          });
        }
        if (skill.applyBuff) this.applyBuff(target, skill.applyBuff);
        hitCells.push([target.gx, target.gy]);
      }
      this.pushLog(`${actor.name} vận 【${skill.name}】 trị thương${targets.length > 1 ? ` toàn đội (${targets.length})` : ''}.`);
      return { events, hitCells };
    }

    if (skill.type === 'buff') {
      if ((skill.atbDelta ?? 0) < 0) {
        const hitCells = this.getAffectedCells(actor, safeTargetX, safeTargetY, {
          ...skill,
          aoe: Math.max(1, Math.trunc(finiteNum(skill.aoe, 1))),
        });
        let hitEnemies = this.units.filter(
          (u) => u.alive && u.team !== actor.team && hitCells.some(([cx, cy]) => cx === u.gx && cy === u.gy),
        );
        if (hitEnemies.length === 0 && skill.shape !== 'line') {
          const maxR = Math.max(3, skill.range);
          hitEnemies = this.units.filter(
            (u) => u.alive && u.team !== actor.team && manhattan(actor.gx, actor.gy, u.gx, u.gy) <= maxR,
          );
        }
        for (const enemy of hitEnemies) {
          this.applyAtbDelta(enemy, skill.atbDelta!);
          if (skill.applyDebuff) this.applyBuff(enemy, skill.applyDebuff);
          events.push({
            unitId: enemy.id,
            gx: enemy.gx,
            gy: enemy.gy,
            amount: Math.abs(skill.atbDelta!),
            isCrit: false,
            isHeal: false,
            vfxRole: skill.vfx,
            text: `⏪ ${skill.atbDelta!} Tập Khí`,
          });
        }
        this.pushLog(`${actor.name} kích hoạt 【${skill.name}】, đẩy lùi Tập Khí ${hitEnemies.length} địch!`);
        return { events, hitCells: hitCells.length > 0 ? hitCells : [[safeTargetX, safeTargetY]] };
      }

      const targets = skill.teamTarget
        ? this.units.filter((u) => u.alive && u.team === actor.team)
        : [actor];
      const hitCells: Array<[number, number]> = [];
      for (const target of targets) {
        if (shieldAmount) {
          target.shield += shieldAmount;
          events.push({
            unitId: target.id,
            gx: target.gx,
            gy: target.gy,
            amount: shieldAmount,
            isCrit: false,
            isHeal: false,
            isShield: true,
            vfxRole: skill.vfx,
            text: `+${shieldAmount} Giáp`,
          });
        }
        if (skill.atbDelta && skill.atbDelta > 0) {
          this.applyAtbDelta(target, skill.atbDelta);
          events.push({
            unitId: target.id,
            gx: target.gx,
            gy: target.gy,
            amount: skill.atbDelta,
            isCrit: false,
            isHeal: false,
            isShield: true,
            vfxRole: skill.vfx,
            text: `+${skill.atbDelta} Tập Khí`,
          });
        }
        if (skill.applyBuff) this.applyBuff(target, skill.applyBuff);
        hitCells.push([target.gx, target.gy]);
      }
      this.pushLog(`${actor.name} kích hoạt 【${skill.name}】${targets.length > 1 ? ` cho toàn đội` : ''}!`);
      return { events, hitCells };
    }

    const hitCells = this.getAffectedCells(actor, safeTargetX, safeTargetY, {
      ...skill,
      aoe: Math.max(0, Math.trunc(finiteNum(skill.aoe, 0))),
    });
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

    if (skill.applyBuff) {
      this.applyBuff(actor, skill.applyBuff);
    }

    for (const obs of hitObstacles) {
      const obsDmg = this.getEffectiveUnitStats(actor).atk * power * 0.9;
      events.push(this.resolveObstacleDamage(actor, obs, obsDmg, skill.vfx));
    }

    const dualChance = Math.min(
      0.95,
      (skill.couldDualStrike ? 0.35 : 0) + Math.max(0, finiteNum(actor.dualStrikeChance, 0)),
    );
    const damageType = skill.damageType ?? 'physical';

    const skillMeta = {
      couldTriggerMegaBlow: skill.couldTriggerMegaBlow,
      spArtsRate: skill.spArtsRate,
    };

    let landed = false;
    for (const target of hitUnits) {
      if (!actor.alive) break;
      const evt = this.resolveHit(actor, target, power, critBonus, skill.name, skill.vfx, damageType, events, skillMeta);
      events.push(evt);
      if (!evt.isDodge && evt.amount > 0) landed = true;
      if (target.alive && !evt.isDodge && skill.applyDebuff) {
        this.applyBuff(target, skill.applyDebuff);
        this.pushLog(`  ↳ ${target.name} trúng 【${skill.applyDebuff.name}】 (${skill.applyDebuff.turns} lượt).`);
      }
      if (target.alive && !evt.isDodge && skill.atbDelta) {
        this.applyAtbDelta(target, skill.atbDelta);
      }

      // Dual Strike follow-up at 55% power
      if (target.alive && actor.alive && !evt.isDodge && dualChance > 0 && this.nextRandom() < dualChance) {
        const followEvt = this.resolveHit(
          actor,
          target,
          power * 0.55,
          critBonus,
          `${skill.name} · Liên Kích`,
          skill.vfx,
          damageType,
          events,
          skillMeta,
        );
        if (!followEvt.isDodge) {
          followEvt.text = `⚡ Liên kích -${followEvt.amount}${followEvt.isCrit ? '!' : ''}`;
        }
        followEvt.isFollowUp = true;
        events.push(followEvt);
      }

      if (
        target.alive &&
        actor.alive &&
        !evt.isDodge &&
        !evt.isBackstab &&
        !target.buffs.some((b) => b.id === 'stun') &&
        manhattan(actor.gx, actor.gy, target.gx, target.gy) <= Math.max(1, target.attackRange) &&
        this.nextRandom() < target.counterChance + (target.counterBonus ?? 0)
          + (target.buffs.find(b => b.id === 'counter')?.value ?? 0)
      ) {
        target.facing = dirFromDelta(actor.gx - target.gx, actor.gy - target.gy, target.facing);
        const counterEvt = this.resolveCounter(target, actor);
        events.push(counterEvt);
      }
    }

    const splash = Math.max(actor.splashPct ?? 0, actor.buffs.find(b => b.id === 'splash')?.value ?? 0);
    if (actor.alive && landed && splash > 0) {
      const amount = Math.round(this.getEffectiveUnitStats(actor).atk * splash);
      for (const u of this.units) {
        if (amount > 0 && u.alive && u.team !== actor.team && !hitUnits.includes(u) &&
            hitCells.some(([x, y]) => manhattan(x, y, u.gx, u.gy) === 1)) {
          events.push(this.secondaryDamage(u, amount, 'Lan'));
        }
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

    if (parsed.atbDelta !== 0) {
      this.applyAtbDelta(target, parsed.atbDelta);
      events.push({
        unitId: target.id,
        gx: target.gx,
        gy: target.gy,
        amount: Math.abs(parsed.atbDelta),
        isCrit: false,
        isHeal: parsed.atbDelta > 0,
        text: `${parsed.atbDelta > 0 ? '+' : ''}${parsed.atbDelta} Tập khí`,
      });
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

      if (!isBackstab && !targetStunned && this.nextRandom() < effTarget.dodgeChance * 0.7) {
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

      const isCrit = this.nextRandom() < 0.16 + effActor.critBonus + (isBackstab ? 0.15 : 0);
      let dmg = Math.max(12, Math.round((hidBaseDmg - effTarget.def * 0.35) * (0.93 + this.nextRandom() * 0.14)));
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
      if (target.alive && action.atbDelta !== 0) {
        this.applyAtbDelta(target, action.atbDelta);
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
    const partners = combo.actorIds
      .filter((id) => id !== actor.id)
      .map((id) => this.units.find((u) => u.id === id && u.alive && u.team === 'player'))
      .filter((u): u is CombatUnit => Boolean(u));
    const requiredPartners = Math.max(1, combo.actorIds.length - 1);
    if (partners.length < requiredPartners) return { ok: false, events: [], hitCells: [] };
    if (actor.mp < combo.mpCost) return { ok: false, events: [], hitCells: [] };

    const partner = partners[0];
    actor.mp -= combo.mpCost;
    for (const p of partners) {
      p.mp = Math.max(0, p.mp - Math.round(combo.mpCost * 0.5));
      p.facing = dirFromDelta(targetX - p.gx, targetY - p.gy, p.facing);
    }
    this.hasActed = true;
    actor.facing = dirFromDelta(targetX - actor.gx, targetY - actor.gy, actor.facing);

    const hitCells = this.getAffectedCells(actor, targetX, targetY, {
      type: 'attack',
      shape: combo.shape,
      aoe: combo.aoe,
    });
    const events: DamageEvent[] = [];

    const effActor = this.getEffectiveUnitStats(actor);
    const partnerEffs = partners.map((p) => this.getEffectiveUnitStats(p));
    const partnerAtkSum = partnerEffs.reduce(
      (sum, ep) => sum + ep.atk * (partners.length === 1 ? 0.72 : 0.45),
      0,
    );
    const combinedAtk = effActor.atk + partnerAtkSum;

    const hitObstacles = this.obstacles.filter(
      (o) => !o.destroyed && o.hp > 0 && hitCells.some(([cx, cy]) => cx === o.gx && cy === o.gy),
    );
    for (const obs of hitObstacles) {
      events.push(this.resolveObstacleDamage(actor, obs, combinedAtk * combo.power * 0.85, combo.vfx));
    }

    const hitUnits = this.units.filter(
      (u) => u.alive && u.team !== actor.team && hitCells.some(([cx, cy]) => cx === u.gx && cy === u.gy),
    );
    const partnerCritSum = partnerEffs.reduce((s, ep) => s + ep.critBonus, 0);
    for (const target of hitUnits) {
      const effTarget = this.getEffectiveUnitStats(target);
      const isBackstab = isBehindFacing(actor.gx, actor.gy, target);
      const isCrit = this.nextRandom() < 0.25 + effActor.critBonus + partnerCritSum;
      let dmg = Math.max(18, Math.round((combinedAtk * combo.power - effTarget.def * 0.55) * (0.94 + this.nextRandom() * 0.14)));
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
    for (const p of partners) {
      this.applyBuff(p, { id: 'crit_up', name: 'Đồng Tâm Hợp Kích', turns: 2, value: 0.18 });
    }
    this.pushLog(`🌟 ${[actor.name, ...partners.map((p) => p.name)].join(' & ')} hợp lực thi triển 【${combo.name}】!`);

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
    damageType: 'physical' | 'internal' | 'mixed' = 'physical',
    extraEvents?: DamageEvent[],
    skillMeta?: { couldTriggerMegaBlow?: boolean; spArtsRate?: number },
  ): DamageEvent {
    const safePower = Math.max(0, finiteNum(power, 0));
    const safeCritBonus = finiteNum(critBonus, 0);
    const isBackstab = isBehindFacing(actor.gx, actor.gy, target);
    const targetStunned = target.buffs.some((b) => b.id === 'stun');
    const effActor = this.getEffectiveUnitStats(actor);
    const effTarget = this.getEffectiveUnitStats(target);

    if (!isBackstab && !targetStunned && this.nextRandom() < effTarget.dodgeChance) {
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

    const guard = this.consumeGuard(target);
    if (guard) return guard;
    const blindPenalty = actor.buffs.some((b) => b.id === 'blind') ? 0.15 : 0;
    const armorBreak = target.buffs.find((b) => b.id === 'armor_break')?.value ?? 0;

    const variance = 0.92 + this.nextRandom() * 0.16;
    const targetAntiCrit =
      finiteNum(target.antiCrit, 0) +
      (target.buffs.find((b) => b.id === 'anti_crit')?.value ?? 0);
    const rawSpArts = Math.max(0, finiteNum(skillMeta?.spArtsRate, 0));
    const spArtsRate = rawSpArts > 1 ? rawSpArts / 100 : rawSpArts;
    const spCritBoost =
      skillMeta?.couldTriggerMegaBlow || spArtsRate > 0
        ? Math.min(0.15, spArtsRate * 0.15)
        : 0;
    let critChance = Math.max(
      0.02,
      0.14 + (safeCritBonus > 1 ? safeCritBonus / 100 : safeCritBonus) + effActor.critBonus + spCritBoost + (isBackstab ? 0.12 : 0) - blindPenalty,
    );
    if (targetAntiCrit > 0) {
      critChance = targetAntiCrit >= 1 ? 0 : critChance * Math.max(0, 1 - targetAntiCrit);
    } else if (targetAntiCrit < 0) {
      critChance = 1;
    }
    const isCrit = critChance > 0 && this.nextRandom() < critChance;

    const isBlock = !isBackstab && !targetStunned && armorBreak === 0 && this.nextRandom() < target.blockChance;

    const defMult = damageType === 'internal' ? 0.35 : damageType === 'mixed' ? 0.48 : 0.62;
    let dmg = Math.max(8, Math.round((effActor.atk * safePower - effTarget.def * defMult) * variance));
    if (isBackstab) dmg = Math.round(dmg * 1.25);
    const isMegaBlow = Boolean(isCrit && skillMeta?.couldTriggerMegaBlow);
    const critMult = 1.48 + Math.max(0, finiteNum(actor.critMultBonus, 0)) + (isMegaBlow ? 0.20 : 0);
    if (isCrit) dmg = Math.round(dmg * critMult);
    if (isBlock) dmg = Math.max(5, Math.round(dmg * 0.55));

    let remaining = dmg;
    if (target.shield > 0) {
      const absorbed = Math.min(target.shield, remaining);
      target.shield -= absorbed;
      remaining -= absorbed;
    }

    const share = Math.max(target.damageSharePct ?? 0, target.buffs.find(b => b.id === 'damage_share')?.value ?? 0);
    if (share > 0 && remaining > 0) {
      const nearby = this.units.filter(u => u.alive && u.team !== target.team &&
        manhattan(target.gx, target.gy, u.gx, u.gy) === 1);
      if (nearby.length) {
        const transferred = Math.min(remaining, Math.round(remaining * share));
        remaining -= transferred;
        dmg -= transferred;
        nearby.forEach((u, i) => {
          const part = Math.floor(transferred / nearby.length) + Number(i < transferred % nearby.length);
          if (part > 0) {
            const event = this.secondaryDamage(u, part, 'Phân thán');
            extraEvents?.push(event);
          }
        });
      }
    }
    target.hp = Math.max(0, target.hp - remaining);
    if (target.hp === 0) target.alive = false;

    const tags = [
      isBackstab ? 'TẬP HẬU +25%' : '',
      isCrit ? 'BẠO KÍCH' : '',
      isMegaBlow ? '⚡ Trọng Kích!' : '',
      isBlock ? 'CHỐNG ĐỠ' : '',
    ]
      .filter(Boolean)
      .join(' · ');

    this.pushLog(
      `${actor.name} dùng 【${skillName}】 trúng ${target.name} gây ${dmg} ST${tags ? ` (${tags})` : ''}${!target.alive ? ' — Đã hạ gục!' : ''}`,
    );

    const reflectPct = Math.max(
      0,
      finiteNum(target.reflectPct, 0) + (target.buffs.find((b) => b.id === 'reflect')?.value ?? 0),
    );
    if (reflectPct > 0 && dmg > 0 && actor.alive &&
        !actor.reflectImmune && !actor.buffs.some(b => b.id === 'reflect_immune')) {
      const reflectDmg = Math.max(1, Math.round(dmg * Math.min(0.8, reflectPct)));
      let remRef = reflectDmg;
      if (actor.shield > 0) {
        const ab = Math.min(actor.shield, remRef);
        actor.shield -= ab;
        remRef -= ab;
      }
      actor.hp = Math.max(0, actor.hp - remRef);
      if (actor.hp === 0) actor.alive = false;
      this.pushLog(`  🪞 ${target.name} phản chấn ${actor.name} gây ${reflectDmg} ST!`);
      extraEvents?.push({
        unitId: actor.id,
        gx: actor.gx,
        gy: actor.gy,
        amount: reflectDmg,
        isCrit: false,
        isHeal: false,
        vfxRole: 'shield',
        text: `🪞 Phản chấn -${reflectDmg}`,
      });
    }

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

  private consumeGuard(unit: CombatUnit): DamageEvent | undefined {
    const guard = unit.buffs.find(b => b.id === 'damage_guard' && b.value >= 1);
    if (!guard) return;
    if (--guard.value < 1) unit.buffs = unit.buffs.filter(b => b !== guard);
    return { unitId: unit.id, gx: unit.gx, gy: unit.gy, amount: 0, isCrit: false,
      isHeal: false, isShield: true, text: guard.name, vfxRole: 'shield' };
  }

  // Secondary damage cannot recursively trigger transfers, counters or reflection.
  private secondaryDamage(unit: CombatUnit, amount: number, label: string): DamageEvent {
    const guard = this.consumeGuard(unit);
    if (guard) return guard;
    const absorbed = Math.min(unit.shield, amount);
    unit.shield -= absorbed;
    unit.hp = Math.max(0, unit.hp - (amount - absorbed));
    unit.alive = unit.hp > 0;
    return { unitId: unit.id, gx: unit.gx, gy: unit.gy, amount, isCrit: false,
      isHeal: false, vfxRole: 'slash', text: label + ' -' + amount };
  }

  private resolveCounter(defender: CombatUnit, attacker: CombatUnit): DamageEvent {
    const guard = this.consumeGuard(attacker);
    if (guard) return { ...guard, isCounter: true, sourceUnitId: defender.id };
    const effDef = this.getEffectiveUnitStats(defender);
    const effAtk = this.getEffectiveUnitStats(attacker);
    const dmg = Math.max(6, Math.round((effDef.atk * 0.65 - effAtk.def * 0.45) * (0.92 + this.nextRandom() * 0.16)));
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
      sourceUnitId: defender.id,
      isCounter: true,
      vfxRole: 'slash',
      text: `⚡ Phản kích -${dmg}`,
    };
  }

  applyBuff(unit: CombatUnit, def: BuffDef): void {
    const turns = Math.max(1, Math.round(finiteNum(def.turns, 1)));
    const value = def.id === 'anti_crit' || def.id === 'counter' ? finiteNum(def.value, 0) : Math.max(0, finiteNum(def.value, 0));
    const rem = unit.id === this.activeUnitId ? turns + 1 : turns;
    const existing = def.stackable ? undefined : unit.buffs.find(b => b.id === def.id && !b.stackable);
    if (existing) {
      existing.remaining = Math.max(1, finiteNum(existing.remaining, 1), rem);
      existing.turns = Math.max(1, finiteNum(existing.turns, 1), turns);
      existing.value = value;
    } else {
      unit.buffs.push({ ...def, turns, value, remaining: rem });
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
    for (const bleed of u.buffs.filter(b => b.id === 'bleed')) {
      if (!u.alive) break;
      const dot = Math.max(6, Math.round(Math.max(0, finiteNum(bleed.value, 0))));
      u.hp = Math.max(0, u.hp - dot);
      if (u.hp === 0) u.alive = false;
      events.push({ unitId: u.id, gx: u.gx, gy: u.gy, amount: dot, isCrit: false, vfxRole: 'crimson', isHeal: false, text: `🩸 -${dot} Chảy máu` });
      this.pushLog(`${u.name} mất ${dot} HP do 【Chảy Máu】.`);
    }

    for (const poison of u.buffs.filter(b => b.id === 'poison')) {
      if (!u.alive) break;
      const dot = Math.max(6, Math.round(Math.max(0, finiteNum(poison.value, 0))));
      u.hp = Math.max(0, u.hp - dot);
      if (u.hp === 0) u.alive = false;
      events.push({ unitId: u.id, gx: u.gx, gy: u.gy, amount: dot, isCrit: false, vfxRole: 'poison', isHeal: false, text: `☠ -${dot} Trúng độc` });
      this.pushLog(`${u.name} mất ${dot} HP do 【Trúng Độc】.`);
    }

    for (const burn of u.buffs.filter(b => b.id === 'burn')) {
      if (!u.alive) break;
      const dot = Math.max(8, Math.round(Math.max(0, finiteNum(burn.value, 0))));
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

    this.checkOutcome();
    return events;
  }

  endTurn(): DamageEvent[] {
    if (this.outcome !== 'ongoing' || this.phase !== 'battle') return [];
    const cur = this.activeUnit;
    if (cur) {
      cur.buffs = cur.buffs
        .map((b) => ({ ...b, remaining: finiteNum(b.remaining, 1) - 1 }))
        .filter((b) => b.remaining > 0);
      const auraAtb = cur.auraModifiers?.atbPerTurn ?? 0;
      cur.atb = Math.max(ATB_MIN, (this.hasMoved ? 0 : 200) + auraAtb);
    }
    return this.advanceToNextLivingTurn();
  }

  runEnemyAI(enemy: CombatUnit): {
    moved: boolean;
    events: DamageEvent[];
    hitCells: Array<[number, number]>;
    vfxRole: SkillDef['vfx'];
    skill?: SkillDef;
  } {
    if (this.hasActed || !enemy.alive || this.phase !== 'battle') {
      return { moved: false, events: [], hitCells: [], vfxRole: 'slash' };
    }
    const targets = this.units.filter(u => u.team !== enemy.team && u.alive);
    const allies = this.units.filter(u => u.team === enemy.team && u !== enemy && u.alive);
    const npc = getCombatCatalogsCache().npcsByKey.get(enemy.rawName ?? enemy.name);
    const tactic = tacticFor(enemy, npc?.uid);
    if (!targets.length || tactic === Tactic.Player) return { moved: false, events: [], hitCells: [], vfxRole: 'slash' };
    targets.sort((a, b) => manhattan(enemy.gx, enemy.gy, a.gx, a.gy) - manhattan(enemy.gx, enemy.gy, b.gx, b.gy));
    const silenced = enemy.buffs.some((b) => b.id === 'silence');
    const usableSkills = (enemy.skills ?? []).filter(
      (s) =>
        enemy.mp >= Math.round(s.mpCost * Math.max(0.1, 1 + (enemy.mpCostPct ?? 0))) &&
        (enemy.cooldowns[s.id] ?? 0) <= 0 &&
        (!silenced || (s.mpCost === 0 && s.cooldown === 0 && !s.sourceKungfuId)),
    );
    const healSkill = usableSkills.find((s) => s.type === 'heal' &&
      (enemy.hp < enemy.maxHp * 0.45 || ((s.teamTarget || s.aoe > 0) && allies.some(a => a.hp < a.maxHp * 0.45))));
    if (healSkill) {
      const res = this.useSkill(enemy, healSkill, enemy.gx, enemy.gy);
      return { moved: false, events: res.events, hitCells: res.hitCells, vfxRole: healSkill.vfx, skill: healSkill };
    }

    const positions: Array<[number, number]> = [[enemy.gx, enemy.gy], ...this.getReachableCells(enemy)];
    const attack = chooseAttack(enemy, tactic, targets, allies, positions,
      usableSkills.filter(s => s.type === 'attack'), isBehindFacing,
      ([gx,gy], t, skill) => this.getAffectedCells({ ...enemy, gx, gy }, t.gx, t.gy, skill));
    let destination = attack?.from;
    if (tactic === Tactic.Coward) {
      const safety = ([x,y]: [number, number]) => Math.min(...targets.map(t => manhattan(x,y,t.gx,t.gy)));
      const safest = positions.reduce((a,b) => safety(b) > safety(a) ? b : a);
      if (!destination || safety(safest) > safety(destination)) destination = safest;
    }
    if (!destination) {
      const fields = targets.map(t => approachDistances(t, (x,y) =>
        this.isTerrainBlocked(x,y) || !!this.getObstacleAt(x,y)?.blocksMove));
      const cost = (cell: [number, number]) => Math.min(...fields.map(f => f(cell)));
      destination = positions.reduce((a,b) => cost(b) < cost(a) ? b : a);
    }
    const moved = destination !== positions[0] && this.moveUnit(enemy, ...destination);
    if (!attack || destination !== attack.from) return { moved, events: [], hitCells: [], vfxRole: 'slash' };
    const { target, skill: chosenSkill } = attack;
    const newDist = manhattan(enemy.gx, enemy.gy, target.gx, target.gy);
    if (chosenSkill && newDist <= Math.max(1, chosenSkill.range)) {
      const res = this.useSkill(enemy, chosenSkill, target.gx, target.gy);
      return { moved, events: res.events, hitCells: res.hitCells, vfxRole: chosenSkill.vfx, skill: chosenSkill };
    }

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
            : isHeavyBeast && this.nextRandom() < 0.35
              ? { id: 'bleed', name: 'Chảy Máu', turns: 2, value: Math.round(enemy.atk * 0.22) }
              : undefined,
      };
      const res = this.useSkill(enemy, enemySkill, target.gx, target.gy);
      return { moved, events: res.events, hitCells: res.hitCells, vfxRole: enemySkill.vfx, skill: enemySkill };
    }
    return { moved, events: [], hitCells: [], vfxRole: 'slash' };
  }

  private checkOutcome(): void {
    const loseConds = this.battleSetup?.loseConds ?? this.encounter?.loseConds ?? [];
    const hiddenLose = new Set(this.battleSetup?.hiddenLoseConds ?? this.encounter?.hiddenLoseConds ?? []);
    for (let idx = 0; idx < loseConds.length; idx++) {
      const rawCond = loseConds[idx];
      if (!rawCond) continue;
      const isHiddenCond = hiddenLose.has(idx) || rawCond.startsWith('hidden|');
      const cond = rawCond.startsWith('hidden|') ? rawCond.slice('hidden|'.length) : rawCond;
      if (cond === 'kill|Viện trợ') {
        const allyNpcs = this.units.filter(
          (u) =>
            u.team === 'player' &&
            !u.isSummon &&
            (u.isAllyNpc || (!this.battleSetup && u.id !== 'hero')),
        );
        if (allyNpcs.length > 0 && allyNpcs.some((u) => !u.alive)) {
          this.outcome = 'defeat';
          this.phase = 'ended';
          this.activeUnitId = null;
          this.outcomeConditionIndex = idx;
          if (isHiddenCond) this.outcomeHidden = true;
          return;
        }
      } else if (cond.startsWith('kill|')) {
        const targetName = cond.slice('kill|'.length).trim();
        if (!targetName || targetName.toLowerCase() === 'không') continue;
        const exactWatched = this.units.filter((u) => {
          if (u.team !== 'player') return false;
          if (targetName === 'hero' || targetName === 'Âu Dương Thần') return u.id === 'hero';
          return u.name === targetName || u.rawName === targetName || u.id === targetName;
        });
        const watched =
          exactWatched.length > 0
            ? exactWatched
            : this.units.filter(
                (u) =>
                  u.team === 'player' &&
                  (u.name.includes(targetName) || (u.rawName?.includes(targetName) ?? false)),
              );
        if (watched.length > 0 && watched.some((u) => !u.alive)) {
          this.outcome = 'defeat';
          this.phase = 'ended';
          this.activeUnitId = null;
          this.outcomeConditionIndex = idx;
          if (isHiddenCond) this.outcomeHidden = true;
          return;
        }
      }
    }

    const anyHero = this.units.some((u) => u.team === 'player' && u.alive);
    if (!anyHero) {
      this.outcome = 'defeat';
      this.phase = 'ended';
      this.activeUnitId = null;
      return;
    }

    const anyEnemy = this.units.some((u) => u.team === 'enemy' && u.alive);
    const victoryConds = this.battleSetup?.victoryConds ?? this.encounter?.victoryConds ?? [];
    const hiddenVictory = new Set(this.battleSetup?.hiddenVictoryConds ?? this.encounter?.hiddenVictoryConds ?? []);
    for (let idx = 0; idx < victoryConds.length; idx++) {
      const rawCond = victoryConds[idx];
      if (!rawCond) continue;
      const isHiddenCond = hiddenVictory.has(idx) || rawCond.startsWith('hidden|');
      const cond = rawCond.startsWith('hidden|') ? rawCond.slice('hidden|'.length) : rawCond;
      if (cond === 'kill|enemy') {
        if (!anyEnemy) {
          this.outcome = 'victory';
          this.phase = 'ended';
          this.activeUnitId = null;
          this.outcomeConditionIndex = idx;
          if (isHiddenCond) this.outcomeHidden = true;
          return;
        }
      } else if (cond.startsWith('kill|')) {
        const targetName = cond.slice('kill|'.length).trim();
        if (!targetName || targetName.toLowerCase() === 'không') continue;
        const exactWatched = this.units.filter(
          (u) =>
            u.team === 'enemy' &&
            (u.name === targetName ||
              u.rawName === targetName ||
              u.id === targetName),
        );
        const watched =
          exactWatched.length > 0
            ? exactWatched
            : this.units.filter(
                (u) =>
                  u.team === 'enemy' &&
                  (u.name.includes(targetName) || (u.rawName?.includes(targetName) ?? false)),
              );
        if (watched.length > 0 && watched.every((u) => !u.alive)) {
          this.outcome = 'victory';
          this.phase = 'ended';
          this.activeUnitId = null;
          this.outcomeConditionIndex = idx;
          if (isHiddenCond) this.outcomeHidden = true;
          return;
        }
      }
    }

    if (!anyEnemy) {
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

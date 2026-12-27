import { describe, it, expect, beforeAll } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { Container } from 'pixi.js';
import { CombatEngine, GRID_COLS, GRID_ROWS, ATB_MAX, manhattan } from '../src/combat/combatEngine';
import {
  setCombatCatalogsData,
  KungfuSkillAdapter,
  resolveAurasForIds,
  buildBattleSetupFromBattleFieldData,
  getCombatCatalogsCache,
  getEligibleSwornCombos,
} from '../src/combat/combatCatalogAdapter';
import { CombatMapOverlay, computeCombatAnchor } from '../src/world/combatMapOverlay';
import { CameraController } from '../src/core/camera';
import { gridToWorld } from '../src/core/isoMath';
import { AudioManager } from '../src/core/audio';
import { CombatUI } from '../src/ui/combatUI';
import type { CollisionGrid } from '../src/core/collision';
import type { IsoWorldRenderer } from '../src/world/renderer';
import type {
  BattleAuraData,
  BattleFieldData,
  BattleItemDef,
  BuffCatalog,
  CombatObstacle,
  EncounterDef,
  KungfuRawEntry,
  RosterMemberSpec,
  SkillDef,
  SwornComboConfig,
} from '../src/combat/types';

const WEB_GAME_DIR = path.resolve(__dirname, '..');
const DATA_DIR = path.join(WEB_GAME_DIR, 'public', 'data');

describe('combatCatalogAdapter & Real M1 Combat Datasets', () => {
  let battlefields: Record<string, BattleFieldData>;
  let auras: BattleAuraData[];
  let swornCombos: SwornComboConfig[];
  let buffs: BuffCatalog;
  let kungfu: KungfuRawEntry[];

  beforeAll(() => {
    battlefields = JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'combat', 'battlefields.json'), 'utf8'));
    auras = JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'combat', 'auras.json'), 'utf8'));
    swornCombos = JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'combat', 'sworn_combos.json'), 'utf8'));
    buffs = JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'combat', 'buffs.json'), 'utf8'));
    kungfu = JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'kungfu_full.json'), 'utf8'));

    setCombatCatalogsData({ battlefields, auras, swornCombos, buffs, kungfu });
  });

  it('loads all 2,254 battlefields, 69 auras, 28 sworn combos, 4,410 buffs, and converts all 614 kungfu skills', () => {
    const cache = getCombatCatalogsCache();
    expect(Object.keys(cache.battlefields).length).toBe(2254);
    expect(cache.auras.length).toBe(69);
    expect(cache.swornCombos.length).toBe(28);
    expect(cache.buffs.total).toBe(4410);
    expect(cache.kungfu.length).toBe(614);

    const skills = KungfuSkillAdapter.convertAllKungfu();
    expect(skills.length).toBe(614);
    for (const sk of skills) {
      expect(typeof sk.id).toBe('string');
      expect(sk.id.length).toBeGreaterThan(0);
      expect(sk.name.length).toBeGreaterThan(0);
      expect(['attack', 'buff', 'heal', 'summon']).toContain(sk.type);
      expect(Number.isFinite(sk.mpCost)).toBe(true);
      expect(Number.isFinite(sk.cooldown)).toBe(true);
      expect(Number.isFinite(sk.range)).toBe(true);
    }
  });

  it('builds BattleSetup from real BattleFieldData with formation slots without synthetic obstacles', () => {
    const firstBattleId = Object.keys(battlefields)[0];
    const roster: RosterMemberSpec[] = [
      {
        id: 'hero',
        name: 'Thiếu Hiệp',
        sprite: './assets/sprites/Z100_stand1_01.png',
        maxHp: 300,
        maxMp: 120,
        atk: 55,
        def: 15,
        spd: 18,
        isHero: true,
        isForced: true,
      },
      {
        id: 'ally_10009',
        rawName: 'Diệp Ngân Bình',
        name: 'Diệp Ngân Bình',
        sprite: './assets/sprites/Z100_stand1_01.png',
        maxHp: 260,
        maxMp: 100,
        atk: 45,
        def: 14,
        spd: 16,
      },
    ];
    const setup = buildBattleSetupFromBattleFieldData(firstBattleId, roster, { playerLevel: 10 });
    expect(setup.battleId).toBe(firstBattleId);
    expect(setup.encounter.enemies.length).toBeGreaterThan(0);
    expect(setup.playerFormationSlots.length).toBeGreaterThan(0);
    expect(setup.obstacles).toEqual([]);
  });
});

describe('CombatEngine Core & Tactical Restorations (R3)', () => {
  const baseEncounter: EncounterDef = {
    id: 'test_enc',
    name: 'Diễn Võ Trường',
    desc: 'Kiểm thử chiến đấu',
    rewardExp: 100,
    rewardSilver: 50,
    couldRetreat: true,
    enemies: [
      {
        id: 'enemy_1',
        name: 'Sơn Tặc Đầu Mục',
        sprite: './assets/sprites/Z100_stand1_01.png',
        maxHp: 300,
        atk: 30,
        def: 10,
        spd: 10,
        moveRange: 3,
        attackRange: 1,
        gx: 3,
        gy: 2,
      },
    ],
  };

  it('supports 7x5 grid, ATB timeline, backstab bonus, and all 5 AoE shapes', () => {
    const engine = new CombatEngine();
    engine.start(baseEncounter, { maxHp: 400, maxMp: 150, atk: 60, def: 15, spd: 25 }, [], true);

    expect(GRID_COLS).toBe(7);
    expect(GRID_ROWS).toBe(5);
    const hero = engine.units.find((u) => u.id === 'hero')!;
    expect(hero.atb).toBe(ATB_MAX);
    expect(engine.activeUnit?.id).toBe('hero');

    const enemy = engine.units.find((u) => u.id === 'enemy_1')!;
    // Enemy faces 'W', hero at (1,2) is in front; move behind enemy to (4,2) -> backstab!
    expect(engine.moveUnit(hero, 4, 2)).toBe(true);
    expect(engine.isBackstabPreview(hero, enemy.gx, enemy.gy)).toBe(true);

    const shapes: Array<{ shape: SkillDef['shape']; aoe: number; minCells: number }> = [
      { shape: 'single', aoe: 0, minCells: 1 },
      { shape: 'line', aoe: 1, minCells: 2 },
      { shape: 'cross', aoe: 1, minCells: 5 },
      { shape: 'fan', aoe: 1, minCells: 3 },
      { shape: 'diamond', aoe: 1, minCells: 5 },
    ];
    for (const s of shapes) {
      const cells = engine.getAffectedCells(hero, 3, 2, { type: 'attack', shape: s.shape, aoe: s.aoe });
      expect(cells.length).toBeGreaterThanOrEqual(s.minCells);
    }

    const atkRes = engine.useSkill(
      hero,
      {
        id: 'slash',
        name: 'Kiếm Khí',
        type: 'attack',
        desc: '',
        mpCost: 0,
        cooldown: 0,
        range: 1,
        aoe: 0,
        shape: 'single',
        power: 1.2,
        critBonus: 0,
        sfx: '',
        vfx: 'slash',
        anim: 'attack',
      },
      enemy.gx,
      enemy.gy,
    );
    expect(atkRes.events.length).toBeGreaterThan(0);
    expect(atkRes.events[0].isBackstab).toBe(true);
  });

  it('handles Dodge/Block/Counter mechanics, 6 status DoT/CC effects, and Flee/couldRetreat', () => {
    const engine = new CombatEngine();
    engine.start(
      {
        ...baseEncounter,
        couldRetreat: false,
        enemies: [{ ...baseEncounter.enemies[0], gx: 2, gy: 2 }],
      },
      { maxHp: 500, maxMp: 150, atk: 50, def: 15, spd: 30 },
      [],
      true,
    );
    expect(engine.attemptFlee().ok).toBe(false);

    const hero = engine.units.find((u) => u.id === 'hero')!;
    const enemy = engine.units.find((u) => u.id === 'enemy_1')!;

    // Verify Dodge when enemy dodgeChance = 1 and hero is in front
    enemy.dodgeChance = 1;
    const dodgeRes = engine.useSkill(
      hero,
      {
        id: 'hit1',
        name: 'Thử Đòn',
        type: 'attack',
        desc: '',
        mpCost: 0,
        cooldown: 0,
        range: 1,
        aoe: 0,
        shape: 'single',
        power: 1,
        critBonus: 0,
        sfx: '',
        vfx: 'slash',
        anim: 'attack',
      },
      enemy.gx,
      enemy.gy,
    );
    expect(dodgeRes.events[0].isDodge).toBe(true);

    // Verify Block & Counter when enemy dodge = 0, block = 1, counter = 1
    engine.hasActed = false;
    enemy.dodgeChance = 0;
    enemy.blockChance = 1;
    enemy.counterChance = 1;
    const origRandom = Math.random;
    Math.random = () => 0.5; // passes block (<1), passes counter (<1), misses crit (0.5 >= 0.36)
    try {
      const bcRes = engine.useSkill(
        hero,
        {
          id: 'hit2',
          name: 'Thử Đỡ Phản',
          type: 'attack',
          desc: '',
          mpCost: 0,
          cooldown: 0,
          range: 1,
          aoe: 0,
          shape: 'single',
          power: 1,
          critBonus: 0,
          sfx: '',
          vfx: 'slash',
          anim: 'attack',
        },
        enemy.gx,
        enemy.gy,
      );
      expect(bcRes.events.some((e) => e.isBlock)).toBe(true);
      expect(bcRes.events.some((e) => e.isCounter)).toBe(true);
    } finally {
      Math.random = origRandom;
    }

    // Apply all 6 statuses on enemy and tick prepareTurn when enemy acts
    for (const statusId of ['poison', 'bleed', 'burn', 'freeze', 'internal_injury', 'stun'] as const) {
      engine.applyBuff(enemy, { id: statusId, name: statusId, turns: 2, value: 15 });
    }
    enemy.atb = ATB_MAX + 40;
    hero.atb = 0;
    const hpBefore = enemy.hp;
    const tickEvents = engine.endTurn();
    expect(engine.activeUnit?.id).toBe('enemy_1');
    expect(enemy.hp).toBeLessThan(hpBefore);
    expect(tickEvents.some((e) => e.isStun)).toBe(true);
    expect(engine.hasActed).toBe(true);
  });

  it('executes in-battle consumable items and hidden weapons with inventory consumption callback', () => {
    const engine = new CombatEngine();
    const consumed: Array<{ id: string; qty: number }> = [];
    engine.onConsumeItem = (id, qty) => consumed.push({ id, qty });

    engine.start(
      { ...baseEncounter, enemies: [{ ...baseEncounter.enemies[0], gx: 4, gy: 2 }] },
      { maxHp: 300, maxMp: 100, atk: 45, def: 12, spd: 25 },
      [],
      true,
    );

    const hero = engine.units.find((u) => u.id === 'hero')!;
    const enemy = engine.units.find((u) => u.id === 'enemy_1')!;
    hero.hp = 180;
    engine.applyBuff(hero, { id: 'poison', name: 'Trúng Độc', turns: 2, value: 10 });

    const healItem: BattleItemDef = {
      id: 'item_pill_1',
      name: 'Kim Sang Dược & Giải Độc Đan',
      category: 'consumable',
      useableInBattle: true,
      rarityTier: 2,
      consumeEffect: ['HP+80', 'Giải độc'],
    };
    const itemRes = engine.useBattleItem(hero, healItem);
    expect(itemRes.ok).toBe(true);
    expect(hero.hp).toBeGreaterThan(180);
    expect(hero.buffs.some((b) => b.id === 'poison')).toBe(false);
    expect(consumed).toContainEqual({ id: 'item_pill_1', qty: 1 });

    // Next turn: throw hidden weapon at range 3
    engine.hasActed = false;
    const origRandom = Math.random;
    Math.random = () => 0.99; // ensure no dodge
    try {
      const hidWeapon: BattleItemDef = {
        id: 'item_dart_1',
        name: 'Tụ Tiễn Độc Châm',
        isHiddenWeapon: true,
        hidWepKungfu: 'kf_hid_1',
        rarityTier: 3,
      };
      const enemyHpBefore = enemy.hp;
      const throwRes = engine.useHiddenWeapon(hero, hidWeapon, enemy.gx, enemy.gy, 40);
      expect(throwRes.ok).toBe(true);
      expect(enemy.hp).toBeLessThan(enemyHpBefore);
      expect(consumed).toContainEqual({ id: 'item_dart_1', qty: 1 });
    } finally {
      Math.random = origRandom;
    }
  });

  it('recomputes BattleAuraData proximity buffs without duplicate stacking', () => {
    const auraCatalog = getCombatCatalogsCache().auras;
    const sampleAuraIds = auraCatalog.slice(0, 2).map((a) => a.id);
    const resolvedAuras = resolveAurasForIds(sampleAuraIds);
    expect(resolvedAuras.length).toBeGreaterThan(0);

    const engine = new CombatEngine();
    const customAura = {
      auraId: 'test_aura_atk',
      name: 'Chiến Ý Hào Quang',
      range: 2,
      affectSelf: true,
      target: 0,
      faction: 0,
      buffIds: ['atk'],
      atkPct: 0.25,
    };

    engine.start(
      baseEncounter,
      { maxHp: 300, maxMp: 100, atk: 50, def: 12, spd: 20 },
      [
        {
          id: 'ally_1',
          name: 'Đồng Đội A',
          sprite: './assets/sprites/Z100_stand1_01.png',
          maxHp: 240,
          maxMp: 80,
          atk: 40,
          def: 10,
          spd: 15,
          auras: [customAura],
        },
        {
          id: 'ally_2',
          name: 'Đồng Đội B',
          sprite: './assets/sprites/Z100_stand1_01.png',
          maxHp: 240,
          maxMp: 80,
          atk: 40,
          def: 10,
          spd: 15,
          auras: [customAura], // duplicate same auraId!
        },
      ],
      true,
    );

    const hero = engine.units.find((u) => u.id === 'hero')!;
    const ally1 = engine.units.find((u) => u.id === 'ally_1')!;
    // Both allies are within Manhattan <= 2 of hero (hero=(1,2), ally1=(0,1), ally2=(0,3))
    expect(manhattan(hero.gx, hero.gy, ally1.gx, ally1.gy)).toBe(2);
    expect(hero.auraModifiers?.atkPct).toBeCloseTo(0.25, 4); // NOT 0.50 (no duplicate stacking)

    // Move hero far away (5,4) out of range -> aura drops cleanly
    hero.gx = 5;
    hero.gy = 4;
    engine.recomputeAuras();
    expect(hero.auraModifiers?.atkPct).toBe(0);
  });

  it('supports pre-battle formation, pet auto-deploy, SummonHelper, destructible obstacles, and SwornComboConfig', () => {
    const obstacle: CombatObstacle = {
      id: 'obs_crate_1',
      name: 'Thùng Gỗ',
      kind: 'crate',
      gx: 2,
      gy: 2,
      hp: 40,
      maxHp: 40,
      blocksMove: true,
      blocksLine: false,
      dropSilver: 35,
    };

    const roster: RosterMemberSpec[] = [
      {
        id: 'hero',
        name: 'Thiếu Hiệp',
        sprite: './assets/sprites/Z100_stand1_01.png',
        maxHp: 350,
        maxMp: 140,
        atk: 75,
        def: 14,
        spd: 26,
        isHero: true,
        isForced: true,
      },
      {
        id: 'ally_a',
        rawName: 'Diệp Ngân Bình',
        name: 'Diệp Ngân Bình',
        sprite: './assets/sprites/Z100_stand1_01.png',
        maxHp: 280,
        maxMp: 110,
        atk: 55,
        def: 12,
        spd: 20,
      },
      {
        id: 'ally_b',
        rawName: 'Khúc Vong Ưu',
        name: 'Khúc Vong Ưu',
        sprite: './assets/sprites/Z100_stand1_01.png',
        maxHp: 260,
        maxMp: 120,
        atk: 45,
        def: 12,
        spd: 18,
      },
    ];

    const engine = new CombatEngine();
    engine.startBattleSetup(
      {
        battleId: 'test_formation_bf',
        mapId: '1100',
        encounter: {
          ...baseEncounter,
          enemies: [{ ...baseEncounter.enemies[0], gx: 3, gy: 2 }],
          obstacles: [obstacle],
        },
        couldRetreat: true,
        minSelect: 1,
        maxMembers: 2,
        forceMembers: ['hero'],
        selectionPool: roster,
        playerFormationSlots: [[1, 2], [1, 1], [0, 2], [1, 3]],
        allies: [],
        allyPositions: [],
        alliesControlable: false,
        obstacles: [obstacle],
        victoryConds: [],
        loseConds: [],
        expBonus: 100,
        kfExpBonus: 50,
        loots: [],
        randomLoots: [],
        randomLootChance: 0,
        activePet: {
          id: 'pet_wolf',
          name: 'Hắc Lang',
          sprite: './assets/sprites/Z100_stand1_01.png',
          maxHp: 180,
          atk: 38,
          def: 10,
          spd: 22,
          kind: 'pet',
        },
      },
      { ambush: true, enterFormation: true, swornAllyIds: ['ally_a'] },
    );

    expect(engine.phase).toBe('formation');
    // maxMembers=2 -> hero + ally_a initially selected; toggle ally_a out, ally_b in, then back
    expect(engine.toggleFormationMember('ally_a')).toBe(true);
    expect(engine.toggleFormationMember('ally_b')).toBe(true);
    expect(engine.toggleFormationMember('ally_b')).toBe(true);
    expect(engine.toggleFormationMember('ally_a')).toBe(true);
    // Forced hero cannot be toggled off
    expect(engine.toggleFormationMember('hero')).toBe(false);

    // Move hero on formation grid
    expect(engine.moveFormationUnit('hero', 1, 2)).toBe(true);

    // Start battle -> activePet auto-deployed!
    engine.startBattle();
    expect(engine.phase).toBe('battle');
    expect(engine.units.some((u) => u.isPet && u.alive)).toBe(true);

    const hero = engine.units.find((u) => u.id === 'hero')!;
    // Obstacle at (2,2) blocks movement
    expect(engine.isCellBlocked(2, 2)).toBe(true);
    expect(engine.moveUnit(hero, 2, 2)).toBe(false);

    // SummonHelper manual summon
    const clone = engine.summonUnit('hero', {
      id: 'shadow_clone',
      name: 'Ảnh Phân Thân',
      sprite: './assets/sprites/Z100_stand1_01.png',
      maxHp: 140,
      atk: 35,
      def: 8,
      spd: 20,
      kind: 'clone',
      durationTurns: 2,
    });
    expect(clone).not.toBeNull();
    expect(clone?.isSummon).toBe(true);

    // Sworn Combo availability & execution (hits both enemy at (3,2) and obstacle at (2,2) via cross/diamond)
    const combos = engine.getAvailableSwornCombos();
    expect(combos.length).toBeGreaterThan(0);
    const combo = combos[0];
    const comboRes = engine.useSwornCombo('hero', combo, 2, 2);
    expect(comboRes.ok).toBe(true);
    expect(comboRes.events.some((e) => e.isObstacleHit)).toBe(true);
    // Obstacle HP=40 should be destroyed and tile (2,2) unblocked (unless a unit sits on it)
    const obsState = engine.obstacles.find((o) => o.id === 'obs_crate_1')!;
    expect(obsState.destroyed).toBe(true);
    expect(engine.brokenObstacleDrops.some((d) => d.silver === 35)).toBe(true);
    expect(engine.getObstacleAt(2, 2)).toBeUndefined();
  });

  it('guarantees deterministic dodge when base dodgeChance >= 1 while capping buff dodge <= 0.65', () => {
    const engine = new CombatEngine();
    engine.start(
      {
        ...baseEncounter,
        enemies: [{ ...baseEncounter.enemies[0], gx: 2, gy: 2 }],
      },
      { maxHp: 500, maxMp: 150, atk: 50, def: 15, spd: 30 },
      [],
      true,
    );
    const hero = engine.units.find((u) => u.id === 'hero')!;
    const enemy = engine.units.find((u) => u.id === 'enemy_1')!;
    enemy.dodgeChance = 1;

    const hitSkill: SkillDef = {
      id: 'det_dodge_test',
      name: 'Thử Đòn',
      type: 'attack',
      desc: '',
      mpCost: 0,
      cooldown: 0,
      range: 1,
      aoe: 0,
      shape: 'single',
      power: 1,
      critBonus: 0,
      sfx: '',
      vfx: 'slash',
      anim: 'attack',
    };

    for (let i = 0; i < 25; i++) {
      engine.hasActed = false;
      const res = engine.useSkill(hero, hitSkill, enemy.gx, enemy.gy);
      expect(res.events[0]?.isDodge).toBe(true);
    }

    // Normal base dodgeChance (< 0.65) with massive aura dodgePct remains capped at 0.65
    enemy.dodgeChance = 0.2;
    enemy.auraModifiers = { atkPct: 0, defPct: 0, spdPct: 0, critPct: 0, dodgePct: 0.9, atbPerTurn: 0 };
    const origRandom = Math.random;
    Math.random = () => 0.7; // >= 0.65 so capped dodge must miss
    try {
      engine.hasActed = false;
      const res = engine.useSkill(hero, hitSkill, enemy.gx, enemy.gy);
      expect(res.events[0]?.isDodge).toBeFalsy();
    } finally {
      Math.random = origRandom;
    }
  });

  it('respects setTerrainBlockedCells for placement, movement, summoning, obstacles, and AI', () => {
    const engine = new CombatEngine();
    // Tight room: block outer columns x=0 and x=5..6 and row y=0
    const blocked = new Set<string>();
    for (let x = 0; x < GRID_COLS; x++) blocked.add(`${x},0`);
    for (let y = 0; y < GRID_ROWS; y++) {
      blocked.add(`0,${y}`);
      blocked.add(`5,${y}`);
      blocked.add(`6,${y}`);
    }

    engine.setTerrainBlockedCells(blocked);
    engine.start(
      {
        ...baseEncounter,
        enemies: [{ ...baseEncounter.enemies[0], gx: 6, gy: 0 }],
        obstacles: [
          {
            id: 'obs_wall_spawn',
            name: 'Rương',
            kind: 'crate',
            gx: 0,
            gy: 0,
            hp: 30,
            maxHp: 30,
            blocksMove: true,
            blocksLine: false,
          },
        ],
      },
      { maxHp: 300, maxMp: 100, atk: 40, def: 10, spd: 20 },
      [],
      true,
    );

    const hero = engine.units.find((u) => u.id === 'hero')!;
    const enemy = engine.units.find((u) => u.id === 'enemy_1')!;
    const obs = engine.obstacles.find((o) => o.id === 'obs_wall_spawn')!;

    expect(blocked.has(`${hero.gx},${hero.gy}`)).toBe(false);
    expect(blocked.has(`${enemy.gx},${enemy.gy}`)).toBe(false);
    expect(blocked.has(`${obs.gx},${obs.gy}`)).toBe(false);
    expect(engine.isCellBlocked(0, 1)).toBe(true);
    expect(engine.moveUnit(hero, 0, 1)).toBe(false);

    const reachable = engine.getReachableCells(hero);
    for (const [rx, ry] of reachable) {
      expect(blocked.has(`${rx},${ry}`)).toBe(false);
    }

    const summoned = engine.summonUnit(hero.id, {
      id: 'wolf',
      name: 'Hắc Lang',
      sprite: './assets/sprites/Z100_stand1_01.png',
      maxHp: 120,
      atk: 25,
      def: 8,
      spd: 18,
    });
    expect(summoned).not.toBeNull();
    expect(blocked.has(`${summoned!.gx},${summoned!.gy}`)).toBe(false);

    // Enemy AI turn should never move onto terrain-blocked cells
    engine.endTurn();
    const active = engine.activeUnit;
    if (active && active.team === 'enemy') {
      engine.runEnemyAI(active);
      expect(blocked.has(`${active.gx},${active.gy}`)).toBe(false);
    }
  });

  it('computeCombatAnchor + CombatMapOverlay + CombatUI work safely without #cbt-grid in headless mode', async () => {
    // 1. Mock CollisionGrid for a tight room centered around (10, 10)
    const walkableSet = new Set<string>();
    for (let a = 9; a <= 13; a++) {
      for (let b = 8; b <= 12; b++) {
        walkableSet.add(`${a},${b}`);
      }
    }
    const mockCollision = {
      isWalkable: (a: number, b: number) => walkableSet.has(`${Math.round(a)},${Math.round(b)}`),
    } as unknown as CollisionGrid;

    const anchor = computeCombatAnchor(10, 10, mockCollision);
    expect(anchor.blockedCells.size).toBeGreaterThan(0);
    expect(anchor.blockedCells.size).toBeLessThan(GRID_COLS * GRID_ROWS);

    // 2. CombatMapOverlay headless lifecycle & coordinate picking
    const mockRenderer = {
      floorOverlayLayer: new Container(),
      entityLayer: new Container(),
      overheadLayer: new Container(),
    } as unknown as IsoWorldRenderer;

    const overlay = new CombatMapOverlay(mockRenderer, {
      onCellClick: () => {},
      onCellHover: () => {},
    });

    const engine = new CombatEngine();
    engine.setTerrainBlockedCells(anchor.blockedCells);
    engine.start(baseEncounter, { maxHp: 300, maxMp: 100, atk: 45, def: 12, spd: 20 }, [], true);
    overlay.enterCombat(engine, anchor, null);
    overlay.syncState(engine, new Set(['1,1']), new Set(['3,2']), new Set(), new Set(), [1, 1], null);

    // Walkable cells rendered, blocked cells omitted from floorOverlayLayer
    expect(overlay.tileContainer.children.length).toBeGreaterThan(0);
    expect(mockRenderer.entityLayer.children.length).toBeGreaterThan(0);

    const [wx, wy] = gridToWorld(anchor.originA + 2, anchor.originB + 2);
    expect(overlay.pickWorldPoint(wx, wy)).toEqual({ gx: 2, gy: 2 });

    const camera = new CameraController();
    camera.resize(1280, 720);
    const [sx, sy] = camera.worldToScreen(wx, wy);
    const picked = overlay.pickScreenPoint(sx, sy, camera, {
      left: 0,
      top: 0,
      right: 1280,
      bottom: 720,
      width: 1280,
      height: 720,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    } as DOMRect);
    expect(picked).toEqual([2, 2]);

    await overlay.playAttackEffect('hero', [[3, 2]], 'slash', [
      { unitId: 'enemy_1', gx: 3, gy: 2, amount: 42, isCrit: true, isHeal: false },
    ]);
    overlay.exitCombat();
    expect(overlay.tileContainer.children.length).toBe(0);
    overlay.destroy();

    // 3. CombatUI headless smoke test when #cbt-grid is absent from DOM
    const makeEl = (tag = 'div') => {
      const children: unknown[] = [];
      const classSet = new Set<string>();
      const listeners = new Map<string, Array<() => void>>();
      const el: Record<string, unknown> = {
        tagName: tag.toUpperCase(),
        id: '',
        className: '',
        hidden: false,
        disabled: false,
        textContent: '',
        innerHTML: '',
        title: '',
        value: '',
        style: {},
        dataset: {},
        children,
        parentElement: null,
        firstChild: null,
        classList: {
          add: (...c: string[]) => c.forEach((x) => classSet.add(x)),
          remove: (...c: string[]) => c.forEach((x) => classSet.delete(x)),
          toggle: (c: string, force?: boolean) => {
            const next = force ?? !classSet.has(c);
            if (next) classSet.add(c);
            else classSet.delete(c);
            return next;
          },
          contains: (c: string) => classSet.has(c),
        },
        addEventListener: (ev: string, fn: () => void) => {
          const list = listeners.get(ev) ?? [];
          list.push(fn);
          listeners.set(ev, list);
        },
        click: () => {
          for (const fn of listeners.get('click') ?? []) fn();
        },
        appendChild: (child: Record<string, unknown>) => {
          child.parentElement = el;
          if (child.id) byId.set(String(child.id), child);
          children.push(child);
          el.firstChild = children[0] ?? null;
          return child;
        },
        insertBefore: (child: Record<string, unknown>) => {
          child.parentElement = el;
          if (child.id) byId.set(String(child.id), child);
          children.unshift(child);
          el.firstChild = children[0] ?? null;
          return child;
        },
        replaceChildren: (...nodes: Array<Record<string, unknown>>) => {
          children.length = 0;
          nodes.forEach((n) => {
            n.parentElement = el;
            if (n.id) byId.set(String(n.id), n);
            children.push(n);
          });
          el.firstChild = children[0] ?? null;
        },
        querySelector: () => null,
        querySelectorAll: () => [],
        closest: () => null,
      };
      return el;
    };

    const byId = new Map<string, Record<string, unknown>>();
    for (const [id, tag] of [
      ['combat-overlay', 'div'],
      ['cbt-title', 'h2'],
      ['cbt-round', 'span'],
      ['cbt-turn-strip', 'div'],
      ['cbt-skills', 'div'],
      ['cbt-log', 'div'],
      ['cbt-hero-stats', 'div'],
      ['cbt-result', 'div'],
      ['cbt-result-title', 'h3'],
      ['cbt-result-sub', 'p'],
      ['cbt-end-turn', 'button'],
      ['cbt-mute', 'button'],
    ] as const) {
      const node = makeEl(tag);
      node.id = id;
      byId.set(id, node);
    }
    const footerActions = makeEl('div');
    footerActions.appendChild(byId.get('cbt-end-turn')!);
    (byId.get('combat-overlay') as Record<string, unknown>).hidden = true;

    const origDocument = globalThis.document;
    const origWindow = globalThis.window;
    const head = makeEl('head');
    (globalThis as Record<string, unknown>).document = {
      head,
      getElementById: (id: string) => byId.get(id) ?? null,
      createElement: (tag: string) => makeEl(tag),
    };
    (globalThis as Record<string, unknown>).window = {
      location: { protocol: 'about:' },
      clearInterval: () => {},
      clearTimeout: () => {},
      setInterval: () => 0,
      setTimeout: (fn: () => void) => {
        fn();
        return 0;
      },
    };

    try {
      const audio = {
        preload: () => {},
        play: () => {},
        playUi: () => {},
        toggleMute: () => false,
      } as unknown as AudioManager;

      let closedReason = '';
      const ui = new CombatUI(
        audio,
        () => ({ charId: '100', name: 'Thiếu Hiệp', maxHp: 300, maxMp: 100, atk: 50, def: 15, spd: 25 }),
        () => {},
        (reason) => {
          closedReason = reason;
        },
      );
      expect(ui.isOpen).toBe(false);
      ui.setOverlay(new CombatMapOverlay(mockRenderer, { onCellClick: () => {}, onCellHover: () => {} }));
      ui.setAnchorProvider(() => anchor);
      ui.setData(
        [
          {
            id: 'basic_slash',
            name: 'Cơ Bản Kiếm',
            type: 'attack',
            desc: '',
            mpCost: 0,
            cooldown: 0,
            range: 1,
            aoe: 0,
            shape: 'single',
            power: 1,
            critBonus: 0,
            sfx: '',
            vfx: 'slash',
            anim: 'attack',
          },
        ],
        [baseEncounter],
      );

      ui.openCustomEncounter(baseEncounter, true);
      expect(ui.isOpen).toBe(true);
      expect(ui.engine.activeUnit?.id).toBe('hero');

      const btnEndTurn = byId.get('cbt-end-turn') as { disabled: boolean };
      const btnFlee = byId.get('cbt-flee') as { disabled: boolean } | undefined;
      const skillsEl = byId.get('cbt-skills') as { children: Array<{ disabled: boolean }> };
      expect(btnEndTurn.disabled).toBe(false);
      expect(btnFlee?.disabled).toBe(false);
      expect(skillsEl.children.length).toBeGreaterThan(0);
      expect(skillsEl.children.every((b) => b.disabled === false)).toBe(true);

      // End Turn 1 -> enemy runs AI move+attack -> control returns to player on Turn 2
      expect(ui.handleHotkey(' ')).toBe(true);
      // Drain async microtasks created by handleEndTurn -> maybeRunEnemyTurn
      for (let i = 0; i < 12; i++) await Promise.resolve();

      expect(ui.engine.outcome).toBe('ongoing');
      expect(ui.engine.activeUnit?.id).toBe('hero');
      // Regression assertion: controls MUST be re-enabled when enemy turn finishes!
      expect(btnEndTurn.disabled).toBe(false);
      expect(btnFlee?.disabled).toBe(false);
      expect(skillsEl.children.every((b) => b.disabled === false)).toBe(true);
      // Player can act / end Turn 2 cleanly (not stuck behind busy=true)
      expect(ui.handleHotkey(' ')).toBe(true);
      for (let i = 0; i < 12; i++) await Promise.resolve();

      ui.handleMapHover(2, 2);
      await ui.handleMapCellClick(3, 2);
      ui.close('manual');
      expect(ui.isOpen).toBe(false);
      expect(closedReason).toBe('manual');
    } finally {
      (globalThis as Record<string, unknown>).document = origDocument;
      (globalThis as Record<string, unknown>).window = origWindow;
    }
  });
});

describe('Wave 2 Combat Reliability Regressions (Gate 2 & Challenger)', () => {
  const createHeadlessDom = (deferredTimers = false) => {
    const byId = new Map<string, Record<string, unknown>>();
    const makeEl = (tag = 'div') => {
      const children: unknown[] = [];
      const classSet = new Set<string>();
      const listeners = new Map<string, Array<() => void>>();
      const el: Record<string, unknown> = {
        tagName: tag.toUpperCase(),
        id: '',
        className: '',
        hidden: false,
        disabled: false,
        textContent: '',
        innerHTML: '',
        title: '',
        value: '',
        style: {},
        dataset: {},
        children,
        parentElement: null,
        firstChild: null,
        classList: {
          add: (...c: string[]) => c.forEach((x) => classSet.add(x)),
          remove: (...c: string[]) => c.forEach((x) => classSet.delete(x)),
          toggle: (c: string, force?: boolean) => {
            const next = force ?? !classSet.has(c);
            if (next) classSet.add(c);
            else classSet.delete(c);
            return next;
          },
          contains: (c: string) => classSet.has(c),
        },
        addEventListener: (ev: string, fn: () => void) => {
          const list = listeners.get(ev) ?? [];
          list.push(fn);
          listeners.set(ev, list);
        },
        click: () => {
          for (const fn of listeners.get('click') ?? []) fn();
        },
        appendChild: (child: Record<string, unknown>) => {
          child.parentElement = el;
          if (child.id) byId.set(String(child.id), child);
          children.push(child);
          el.firstChild = children[0] ?? null;
          return child;
        },
        insertBefore: (child: Record<string, unknown>) => {
          child.parentElement = el;
          if (child.id) byId.set(String(child.id), child);
          children.unshift(child);
          el.firstChild = children[0] ?? null;
          return child;
        },
        replaceChildren: (...nodes: Array<Record<string, unknown>>) => {
          children.length = 0;
          nodes.forEach((n) => {
            n.parentElement = el;
            if (n.id) byId.set(String(n.id), n);
            children.push(n);
          });
          el.firstChild = children[0] ?? null;
        },
        querySelector: () => null,
        querySelectorAll: () => [],
        closest: () => null,
      };
      return el;
    };

    for (const [id, tag] of [
      ['combat-overlay', 'div'],
      ['cbt-title', 'h2'],
      ['cbt-round', 'span'],
      ['cbt-turn-strip', 'div'],
      ['cbt-skills', 'div'],
      ['cbt-log', 'div'],
      ['cbt-hero-stats', 'div'],
      ['cbt-result', 'div'],
      ['cbt-result-title', 'h3'],
      ['cbt-result-sub', 'p'],
      ['cbt-end-turn', 'button'],
      ['cbt-mute', 'button'],
    ] as const) {
      const node = makeEl(tag);
      node.id = id;
      byId.set(id, node);
    }
    const headerActions = makeEl('div');
    headerActions.appendChild(byId.get('cbt-mute')!);
    const footerActions = makeEl('div');
    footerActions.appendChild(byId.get('cbt-end-turn')!);
    (byId.get('combat-overlay') as Record<string, unknown>).hidden = true;

    const timerQueue: Array<() => void> = [];
    const head = makeEl('head');

    const origDocument = globalThis.document;
    const origWindow = globalThis.window;

    (globalThis as Record<string, unknown>).document = {
      head,
      getElementById: (id: string) => byId.get(id) ?? null,
      createElement: (tag: string) => makeEl(tag),
    };
    (globalThis as Record<string, unknown>).window = {
      location: { protocol: 'about:' },
      clearInterval: () => {},
      clearTimeout: () => {},
      setInterval: () => 0,
      setTimeout: (fn: () => void) => {
        if (deferredTimers) {
          timerQueue.push(fn);
        } else {
          fn();
        }
        return timerQueue.length;
      },
    };

    const flushTimers = async (rounds = 20) => {
      for (let r = 0; r < rounds; r++) {
        const batch = timerQueue.splice(0, timerQueue.length);
        for (const fn of batch) fn();
        for (let m = 0; m < 10; m++) await Promise.resolve();
      }
    };

    const restore = () => {
      (globalThis as Record<string, unknown>).document = origDocument;
      (globalThis as Record<string, unknown>).window = origWindow;
    };

    const audio = {
      preload: () => {},
      play: () => {},
      playUi: () => {},
      toggleMute: () => false,
    } as unknown as AudioManager;

    return { byId, timerQueue, flushTimers, restore, audio };
  };

  const makeEncounter = (id: string, enemyCount = 2): EncounterDef => ({
    id,
    name: `Trận ${id}`,
    desc: 'Kiểm thử hồi quy',
    rewardExp: 100,
    rewardSilver: 50,
    couldRetreat: true,
    enemies: Array.from({ length: enemyCount }, (_, i) => ({
      id: `enemy_${i + 1}`,
      name: `Địch ${i + 1}`,
      sprite: './assets/sprites/Z100_stand1_01.png',
      maxHp: 200,
      atk: 20,
      def: 8,
      spd: 14,
      moveRange: 3,
      attackRange: 1,
      gx: 4 + (i % 2),
      gy: 1 + i,
    })),
  });

  it('(a) advances cleanly past turn-start DoT deaths and summon duration expiration without activeUnit === null lock', () => {
    const engine = new CombatEngine();
    engine.start(
      makeEncounter('dot_summon_test', 3),
      { maxHp: 400, maxMp: 120, atk: 50, def: 15, spd: 25 },
      [],
      true,
    );

    const hero = engine.units.find((u) => u.id === 'hero')!;
    const e1 = engine.units.find((u) => u.id === 'enemy_1')!;
    const e2 = engine.units.find((u) => u.id === 'enemy_2')!;
    const e3 = engine.units.find((u) => u.id === 'enemy_3')!;

    // Chained DoT deaths: e1 dies from bleed, e2 dies from poison; e3 stays alive so outcome remains 'ongoing'
    e1.hp = 5;
    e2.hp = 4;
    engine.applyBuff(e1, { id: 'bleed', name: 'Chảy Máu', turns: 2, value: 15 });
    engine.applyBuff(e2, { id: 'poison', name: 'Trúng Độc', turns: 2, value: 15 });
    e1.atb = ATB_MAX + 80;
    e2.atb = ATB_MAX + 60;
    e3.atb = 950;
    hero.atb = 0;

    const dotEvents = engine.endTurn();
    expect(e1.alive).toBe(false);
    expect(e2.alive).toBe(false);
    expect(engine.outcome).toBe('ongoing');
    expect(engine.activeUnit).not.toBeNull();
    expect(engine.activeUnit?.id).toBe('enemy_3');
    expect(dotEvents.some((ev) => ev.unitId === 'enemy_1')).toBe(true);
    expect(dotEvents.some((ev) => ev.unitId === 'enemy_2')).toBe(true);

    // Also test burn & freeze turn-start deaths + summon duration expiration
    const clone = engine.summonUnit('hero', {
      id: 'expiring_clone',
      name: 'Phân Thân Ngắn Hạn',
      sprite: './assets/sprites/Z100_stand1_01.png',
      maxHp: 120,
      atk: 30,
      def: 8,
      spd: 20,
      kind: 'clone',
      durationTurns: 1,
    })!;
    expect(clone).not.toBeNull();

    // Put clone next in ATB so it expires on turn start while hero and e3 are alive
    clone.atb = ATB_MAX + 90;
    e3.hp = 200;
    e3.atb = 150;
    hero.atb = 300;
    engine.endTurn();
    expect(clone.alive).toBe(false);
    expect(clone.hp).toBe(0);
    expect(engine.outcome).toBe('ongoing');
    expect(engine.activeUnit).not.toBeNull();
    expect(engine.activeUnit?.alive).toBe(true);
    expect(engine.activeUnit?.id).toBe('hero');

    // Freeze + burn DoT death on active enemy while another enemy is summoned/added
    const e4 = engine.summonUnit('enemy_3', {
      id: 'enemy_backup',
      name: 'Viện Binh Địch',
      sprite: './assets/sprites/Z100_stand1_01.png',
      maxHp: 150,
      atk: 20,
      def: 6,
      spd: 12,
      kind: 'beast',
    })!;
    e3.hp = 5;
    engine.applyBuff(e3, { id: 'freeze', name: 'Hàn Băng', turns: 2, value: 0.35 });
    e3.atb = ATB_MAX + 95;
    e4.atb = 950;
    hero.atb = 0;
    engine.endTurn();
    expect(e3.alive).toBe(false);
    expect(engine.outcome).toBe('ongoing');
    expect(engine.activeUnit).not.toBeNull();
    expect(engine.activeUnit?.id).toBe(e4.id);
  });

  it('(b) autoBattle and uncontrollable isAllyNpc end turn cleanly when all skills are on cooldown, OOM, or empty', async () => {
    const dom = createHeadlessDom(true);
    try {
      const ui = new CombatUI(
        dom.audio,
        () => ({ charId: '100', name: 'Thiếu Hiệp', maxHp: 300, maxMp: 100, atk: 50, def: 15, spd: 25 }),
        () => {},
        () => {},
      );
      const mockRenderer = {
        floorOverlayLayer: new Container(),
        entityLayer: new Container(),
        overheadLayer: new Container(),
      } as unknown as IsoWorldRenderer;
      ui.setOverlay(new CombatMapOverlay(mockRenderer, { onCellClick: () => {}, onCellHover: () => {} }));
      ui.setAnchorProvider(() => ({ originA: 0, originB: 0, blockedCells: new Set() }));

      const enc = makeEncounter('auto_oom_cd', 1);
      // Case 1: autoBattle with all skills either OOM or on cooldown
      const expensiveAndCdSkills: SkillDef[] = [
        {
          id: 'oom_skill',
          name: 'Hao Nội Chiêu',
          type: 'attack',
          desc: '',
          mpCost: 90,
          cooldown: 0,
          range: 2,
          aoe: 0,
          shape: 'single',
          power: 1.5,
          critBonus: 0,
          sfx: '',
          vfx: 'slash',
          anim: 'attack',
        },
        {
          id: 'cd_skill',
          name: 'Hồi Chiêu',
          type: 'attack',
          desc: '',
          mpCost: 0,
          cooldown: 3,
          range: 2,
          aoe: 0,
          shape: 'single',
          power: 1.2,
          critBonus: 0,
          sfx: '',
          vfx: 'slash',
          anim: 'attack',
        },
      ];
      ui.setData(expensiveAndCdSkills, [enc]);
      ui.openCustomEncounter(enc, true);

      const hero = ui.engine.units.find((u) => u.id === 'hero')!;
      const enemy = ui.engine.units.find((u) => u.id === 'enemy_1')!;
      hero.mp = 5; // cannot afford oom_skill (90 MP)
      hero.cooldowns['cd_skill'] = 2; // cd_skill on cooldown
      const enemyHpBefore = enemy.hp;
      const turnsBefore = ui.engine.turnsTaken;

      // Toggle autoBattle ON
      const btnAuto = dom.byId.get('cbt-auto') as { click: () => void };
      btnAuto.click();
      // Step only through hero's Turn 1 (await delay(300) + delay(220)) before cooldown expires
      await Promise.resolve();
      for (let i = 0; i < 3; i++) {
        const batch = dom.timerQueue.splice(0, dom.timerQueue.length);
        for (const fn of batch) fn();
        for (let m = 0; m < 8; m++) await Promise.resolve();
      }

      // Turn must have advanced past hero without stalling or casting OOM/cooldown skills!
      expect(ui.engine.turnsTaken).toBeGreaterThan(turnsBefore);
      expect(enemy.hp).toBe(enemyHpBefore);
      expect(ui.engine.outcome).toBe('ongoing');
      expect(ui.engine.activeUnit).not.toBeNull();

      // Drain remaining turns; once cd_skill comes off cooldown autoBattle finishes cleanly without stalling
      await dom.flushTimers(10);
      expect(ui.engine.activeUnit === null ? ui.engine.outcome !== 'ongoing' : true).toBe(true);

      // Turn off autoBattle if still active
      btnAuto.click();
      ui.close('manual');

      // Case 2: uncontrollable isAllyNpc with empty unitSkills AND empty ui.skills
      ui.setData([], [enc]);
      ui.openCustomEncounter(enc, true);
      const hero2 = ui.engine.units.find((u) => u.id === 'hero')!;
      const enemy2 = ui.engine.units.find((u) => u.id === 'enemy_1')!;
      const npcAlly = {
        ...hero2,
        id: 'npc_ally_empty',
        name: 'Đồng Hành Không Chiêu',
        isAllyNpc: true,
        controllable: false,
        skills: [],
        gx: 1,
        gy: 1,
        atb: ATB_MAX + 90,
      };
      ui.engine.units.push(npcAlly);
      hero2.atb = 0;
      enemy2.atb = 100;

      // Trigger endTurn on hero2 -> npcAlly takes turn with unitSkills.length === 0 -> advances cleanly to hero2/enemy2
      const turnsBeforeNpc = ui.engine.turnsTaken;
      expect(ui.handleHotkey(' ')).toBe(true);
      await dom.flushTimers(5);

      expect(ui.engine.turnsTaken).toBeGreaterThan(turnsBeforeNpc + 1);
      expect(ui.engine.outcome).toBe('ongoing');
      expect(ui.engine.activeUnit?.id).toBe('hero');
      const btnEndTurn = dom.byId.get('cbt-end-turn') as { disabled: boolean };
      expect(btnEndTurn.disabled).toBe(false);

      // Case 3: Guard against !activeUnit && outcome === 'ongoing' in maybeRunEnemyTurn
      hero2.alive = false;
      hero2.hp = 0;
      npcAlly.atb = ATB_MAX + 50;
      // Call private maybeRunEnemyTurn via handleEndTurn-free trigger (click autoBattle while activeUnit is null)
      btnAuto.click();
      await dom.flushTimers(5);
      expect(ui.engine.outcome).toBe('ongoing');
      expect(ui.engine.activeUnit).not.toBeNull();
      expect(ui.engine.activeUnit?.alive).toBe(true);

      ui.close('manual');
    } finally {
      dom.restore();
    }
  });

  it('(c) sessionGen aborts stale async turn loops when closing and immediately starting a new battle', async () => {
    const dom = createHeadlessDom(true);
    try {
      const ui = new CombatUI(
        dom.audio,
        () => ({ charId: '100', name: 'Thiếu Hiệp', maxHp: 500, maxMp: 100, atk: 50, def: 15, spd: 25 }),
        () => {},
        () => {},
      );
      const mockRenderer = {
        floorOverlayLayer: new Container(),
        entityLayer: new Container(),
        overheadLayer: new Container(),
      } as unknown as IsoWorldRenderer;
      ui.setOverlay(new CombatMapOverlay(mockRenderer, { onCellClick: () => {}, onCellHover: () => {} }));
      ui.setAnchorProvider(() => ({ originA: 0, originB: 0, blockedCells: new Set() }));

      const enc1 = makeEncounter('stale_battle_1', 1);
      const enc2 = makeEncounter('fresh_battle_2', 1);
      const basicSlash: SkillDef = {
        id: 'basic_slash',
        name: 'Cơ Bản Kiếm',
        type: 'attack',
        desc: '',
        mpCost: 0,
        cooldown: 0,
        range: 1,
        aoe: 0,
        shape: 'single',
        power: 1,
        critBonus: 0,
        sfx: '',
        vfx: 'slash',
        anim: 'attack',
      };
      ui.setData([basicSlash], [enc1, enc2]);

      // Start Battle 1 and end hero's turn so Battle 1's maybeRunEnemyTurn is suspended at await delay(380)
      ui.openCustomEncounter(enc1, true);
      const enemy1 = ui.engine.units.find((u) => u.id === 'enemy_1')!;
      enemy1.atb = ATB_MAX + 50;
      expect(ui.handleHotkey(' ')).toBe(true);
      await Promise.resolve();
      expect(dom.timerQueue.length).toBeGreaterThan(0);

      // Immediately close Battle 1 and open Battle 2 BEFORE Battle 1's timers fire
      ui.close('manual');
      ui.openCustomEncounter(enc2, true);
      expect(ui.engine.encounter?.id).toBe('fresh_battle_2');
      const hero2 = ui.engine.units.find((u) => u.id === 'hero')!;
      const turnsAtBattle2Start = ui.engine.turnsTaken;
      const heroHpAtBattle2Start = hero2.hp;

      // Now flush all stale timers from Battle 1
      await dom.flushTimers(10);

      // Battle 1's stale maybeRunEnemyTurn MUST NOT advance turns or attack in Battle 2!
      expect(ui.engine.encounter?.id).toBe('fresh_battle_2');
      expect(ui.engine.turnsTaken).toBe(turnsAtBattle2Start);
      expect(hero2.hp).toBe(heroHpAtBattle2Start);
      expect(ui.engine.activeUnit?.id).toBe('hero');
      const btnEndTurn = dom.byId.get('cbt-end-turn') as { disabled: boolean };
      expect(btnEndTurn.disabled).toBe(false);

      // Also verify stale performSkill timer aborted by close() + openCustomEncounter()
      const enemy2 = ui.engine.units.find((u) => u.id === 'enemy_1')!;
      hero2.gx = enemy2.gx - 1;
      hero2.gy = enemy2.gy;
      const attackPromise = ui.handleMapCellClick(enemy2.gx, enemy2.gy);
      await Promise.resolve();
      expect(dom.timerQueue.length).toBeGreaterThan(0);

      ui.close('manual');
      ui.openCustomEncounter(enc1, true);
      const turnsAtBattle3Start = ui.engine.turnsTaken;
      await dom.flushTimers(10);
      await attackPromise;

      expect(ui.engine.encounter?.id).toBe('stale_battle_1');
      expect(ui.engine.turnsTaken).toBe(turnsAtBattle3Start);
      expect(ui.engine.activeUnit?.id).toBe('hero');
      expect(btnEndTurn.disabled).toBe(false);

      ui.close('manual');
    } finally {
      dom.restore();
    }
  });

  it('(d) skips phantom Khong / none / CJK-none placeholders in buildBattleSetupFromBattleFieldData and sworn_combos', () => {
    const cache = getCombatCatalogsCache();
    const syntheticId = '__test_placeholder_bf__';
    const syntheticBf: BattleFieldData = {
      id: syntheticId,
      uid: 999999,
      mapId: '1100',
      couldRetreat: true,
      minSelect: 1,
      maxMembers: 4,
      forceMembers: ['\u00c2u D\u01b0\u01a1ng Th\u1ea7n', 'hero', 'Hero', 'Kh\u00f4ng', 'none', '\u65e0', 'Di\u1ec7p Ng\u00e2n B\u00ecnh'],
      selectionMembers: ['Kh\u00f4ng', 'none', '\u65e0'],
      allies: ['Kh\u00f4ng', 'none', '\u65e0', 'L\u00e2m Nh\u01b0\u1ee3c Kh\u00ea'],
      enemies: ['Kh\u00f4ng', 'none', '\u65e0', 'S\u01a1n T\u1eb7c \u0110\u1ea7u M\u1ee5c'],
      playerArea: [[1, 2], [0, 1]],
      allyArea: [[2, 1]],
      enemyArea: [[5, 2], [5, 1]],
      alliesControlable: false,
      victoryConds: ['kill|enemy'],
      loseConds: ['kill|hero'],
      expBonus: 120,
      kfExpBonus: 60,
      loots: [],
      randomLoots: [],
      randomLootChance: 0,
    };

    const prevBf = cache.battlefields[syntheticId];
    cache.battlefields[syntheticId] = syntheticBf;
    try {
      const roster: RosterMemberSpec[] = [
        {
          id: 'hero',
          name: 'Thiếu Hiệp',
          sprite: './assets/sprites/Z100_stand1_01.png',
          maxHp: 300,
          maxMp: 120,
          atk: 55,
          def: 15,
          spd: 18,
          isHero: true,
          isForced: true,
        },
      ];

      const setup = buildBattleSetupFromBattleFieldData(syntheticId, roster, { playerLevel: 5 });
      const badNames = new Set(['kh\u00f4ng', 'none', '\u65e0']);

      expect(setup.selectionPool.map((p) => p.rawName || p.name)).toEqual(['Thiếu Hiệp', 'Di\u1ec7p Ng\u00e2n B\u00ecnh']);
      expect(setup.allies.map((a) => a.rawName || a.name)).toEqual(['L\u00e2m Nh\u01b0\u1ee3c Kh\u00ea']);
      expect(setup.encounter.enemies.map((e) => e.rawName || e.name)).toEqual(['S\u01a1n T\u1eb7c \u0110\u1ea7u M\u1ee5c']);

      for (const p of setup.selectionPool) {
        expect(badNames.has((p.rawName ?? p.name).trim().toLowerCase())).toBe(false);
      }
      for (const a of setup.allies) {
        expect(badNames.has((a.rawName ?? a.name).trim().toLowerCase())).toBe(false);
      }
      for (const e of setup.encounter.enemies) {
        expect(badNames.has((e.rawName ?? e.name).trim().toLowerCase())).toBe(false);
      }

      // Also verify ALL 2,254 real battlefields spawn zero phantom placeholder units
      for (const bfId of Object.keys(cache.battlefields)) {
        if (bfId === syntheticId) continue;
        const realSetup = buildBattleSetupFromBattleFieldData(bfId, roster, { playerLevel: 1 });
        for (const p of realSetup.selectionPool) {
          expect(badNames.has((p.rawName ?? p.name).trim().toLowerCase())).toBe(false);
        }
        for (const a of realSetup.allies) {
          expect(badNames.has((a.rawName ?? a.name).trim().toLowerCase())).toBe(false);
        }
        for (const e of realSetup.encounter.enemies) {
          expect(badNames.has((e.rawName ?? e.name).trim().toLowerCase())).toBe(false);
        }
      }

      // Verify sworn_combos with 'Không' placeholder (e.g. ["Không", "Bào Xuân Thu"]) never match a unit containing 'Không'
      const engine = new CombatEngine();
      engine.start(
        makeEncounter('combo_placeholder', 1),
        { maxHp: 300, maxMp: 100, atk: 50, def: 15, spd: 20 },
        [
          {
            id: 'ally_bao',
            rawName: 'Bào Xuân Thu',
            name: 'Bào Xuân Thu',
            sprite: './assets/sprites/Z100_stand1_01.png',
            maxHp: 240,
            maxMp: 100,
            atk: 40,
            def: 12,
            spd: 16,
          },
          {
            id: 'ally_monk',
            rawName: 'Đại Sư Không Minh',
            name: 'Đại Sư Không Minh',
            sprite: './assets/sprites/Z100_stand1_01.png',
            maxHp: 240,
            maxMp: 100,
            atk: 40,
            def: 12,
            spd: 16,
          },
        ],
        true,
      );
      const combos = getEligibleSwornCombos(engine.units, []);
      expect(combos.some((c) => c.comboId === 'Th\u00e8m \u0103n nh\u1ecf d\u00e3i')).toBe(false);
    } finally {
      if (prevBf) cache.battlefields[syntheticId] = prevBf;
      else delete cache.battlefields[syntheticId];
    }
  });
});

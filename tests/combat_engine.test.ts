import { describe, it, expect, beforeAll } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { CombatEngine, GRID_COLS, GRID_ROWS, ATB_MAX, manhattan } from '../src/combat/combatEngine';
import {
  setCombatCatalogsData,
  KungfuSkillAdapter,
  resolveAurasForIds,
  buildBattleSetupFromBattleFieldData,
  getCombatCatalogsCache,
} from '../src/combat/combatCatalogAdapter';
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
      expect(['attack', 'buff', 'heal']).toContain(sk.type);
      expect(Number.isFinite(sk.mpCost)).toBe(true);
      expect(Number.isFinite(sk.cooldown)).toBe(true);
      expect(Number.isFinite(sk.range)).toBe(true);
    }
  });

  it('builds BattleSetup from real BattleFieldData with formation slots and derived obstacles', () => {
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
        rawName: '叶银瓶',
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
    expect(setup.obstacles.length).toBeGreaterThan(0);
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
        rawName: '叶银瓶',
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
        rawName: '曲忘忧',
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
});

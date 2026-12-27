import { describe, it, expect, beforeAll } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { Container } from 'pixi.js';
import { CombatEngine, GRID_COLS, GRID_ROWS, ATB_MIN, manhattan } from '../src/combat/combatEngine';
import {
  setCombatCatalogsData,
  KungfuSkillAdapter,
  resolveAurasForIds,
  resolveBuffEffects,
  resolveBuffEffectsByUid,
  resolveBuffEffectsByUids,
  resolvePassiveKungfuBonuses,
  buildBattleSetupFromBattleFieldData,
  getCombatCatalogsCache,
  getEligibleSwornCombos,
} from '../src/combat/combatCatalogAdapter';
import { KungfuSystem, type AcupointBranchDef, type KungfuDef } from '../src/core/kungfuSystem';
import { PagodaManager, type PagodaConfigData } from '../src/systems/pagodaSystem';
import { CombatUI } from '../src/ui/combatUI';
import { AudioManager } from '../src/core/audio';
import { CombatMapOverlay } from '../src/world/combatMapOverlay';
import type { IsoWorldRenderer } from '../src/world/renderer';
import type {
  BattleAuraData,
  BattleFieldData,
  BattleSetup,
  BuffCatalog,
  CombatUnit,
  EncounterDef,
  KungfuRawEntry,
  RosterMemberSpec,
  SkillDef,
  SwornComboConfig,
} from '../src/combat/types';

const WEB_GAME_DIR = path.resolve(__dirname, '..');
const DATA_DIR = path.join(WEB_GAME_DIR, 'public', 'data');
const EVIDENCE_PATH = path.join(WEB_GAME_DIR, 'verification', 'evidence', 'combat_120_matrix.json');

interface MatrixMatchResult {
  matchId: string;
  category: '1v1' | '1vMany' | 'team-vs-team' | 'boss' | 'ambush' | 'quest';
  seed: number;
  battlefieldId: string;
  outcome: 'ongoing' | 'victory' | 'defeat';
  turnsTaken: number;
  rounds: number;
  replayIdentical: boolean;
  hasNaNOrInf: boolean;
  heroFinalHp: number;
  survivingPlayers: number;
  survivingEnemies: number;
}

function assertAllUnitsFinite(engine: CombatEngine): boolean {
  for (const u of engine.units) {
    const nums = [u.hp, u.maxHp, u.mp, u.maxMp, u.atk, u.def, u.spd, u.atb, u.shield, u.gx, u.gy];
    if (nums.some((v) => !Number.isFinite(v))) return false;
  }
  return true;
}

/** Drive a deterministic headless CombatEngine match to completion using player tactical AI + runEnemyAI */
function playMatchToCompletion(
  engine: CombatEngine,
  fallbackSkills: SkillDef[],
  maxTurns = 200,
): { softLocked: boolean; hasNaNOrInf: boolean } {
  let hasNaNOrInf = !assertAllUnitsFinite(engine);

  while (engine.outcome === 'ongoing' && engine.turnsTaken < maxTurns) {
    const active = engine.activeUnit;
    if (!active) break;

    if (active.team === 'enemy') {
      engine.runEnemyAI(active);
    } else if (!engine.hasActed) {
      const enemies = engine.units.filter((u) => u.alive && u.team === 'enemy');
      if (enemies.length > 0) {
        enemies.sort((a, b) => manhattan(active.gx, active.gy, a.gx, a.gy) - manhattan(active.gx, active.gy, b.gx, b.gy));
        const target = enemies[0];
        const unitSkills = active.skills && active.skills.length > 0 ? active.skills : fallbackSkills;
        const healSkill = unitSkills.find(
          (s) => s.type === 'heal' && active.mp >= s.mpCost && (active.cooldowns[s.id] ?? 0) <= 0,
        );
        if (healSkill && active.hp < active.maxHp * 0.4) {
          engine.useSkill(active, healSkill, active.gx, active.gy);
        } else {
          const usable = unitSkills
            .filter((s) => s.type === 'attack' && active.mp >= s.mpCost && (active.cooldowns[s.id] ?? 0) <= 0)
            .sort((a, b) => b.power - a.power);
          const skill = usable[0] ?? {
            id: 'basic_strike',
            name: 'Cơ Bản Kích',
            type: 'attack',
            desc: '',
            mpCost: 0,
            cooldown: 0,
            range: 1,
            aoe: 0,
            shape: 'single',
            power: 1.05,
            critBonus: 0.08,
            sfx: '',
            vfx: 'slash',
            anim: 'attack',
          };
          const dist = manhattan(active.gx, active.gy, target.gx, target.gy);
          if (dist > skill.range && !engine.hasMoved) {
            const cells = engine.getReachableCells(active);
            if (cells.length > 0) {
              cells.sort((a, b) => manhattan(a[0], a[1], target.gx, target.gy) - manhattan(b[0], b[1], target.gx, target.gy));
              engine.moveUnit(active, cells[0][0], cells[0][1]);
            }
          }
          if (manhattan(active.gx, active.gy, target.gx, target.gy) <= skill.range) {
            engine.useSkill(active, skill, target.gx, target.gy);
          }
        }
      }
    }

    if (!assertAllUnitsFinite(engine)) hasNaNOrInf = true;
    if (engine.outcome !== 'ongoing') break;
    engine.endTurn();
    if (!assertAllUnitsFinite(engine)) hasNaNOrInf = true;
  }

  return {
    softLocked: engine.outcome === 'ongoing',
    hasNaNOrInf,
  };
}

describe('M2 Combat & Martial Arts Regression Suite (VT-03 & VT-04)', () => {
  let battlefields: Record<string, BattleFieldData>;
  let auras: BattleAuraData[];
  let swornCombos: SwornComboConfig[];
  let buffs: BuffCatalog;
  let kungfuRaw: KungfuRawEntry[];
  let acupointsRaw: AcupointBranchDef[];

  beforeAll(() => {
    battlefields = JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'combat', 'battlefields.json'), 'utf8'));
    auras = JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'combat', 'auras.json'), 'utf8'));
    swornCombos = JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'combat', 'sworn_combos.json'), 'utf8'));
    buffs = JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'combat', 'buffs.json'), 'utf8'));
    kungfuRaw = JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'kungfu_full.json'), 'utf8'));
    acupointsRaw = JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'acupoints_full.json'), 'utf8'));

    setCombatCatalogsData({ battlefields, auras, swornCombos, buffs, kungfu: kungfuRaw });
  });

  it('BUG-M2-01: supports deterministic seed & rng hooks with exact replay parity and Math.random default compatibility', () => {
    const encounter: EncounterDef = {
      id: 'seed_test_enc',
      name: 'Kiểm Thử Hạt Giống',
      desc: 'Replay determinism',
      rewardExp: 100,
      rewardSilver: 50,
      enemies: [
        { id: 'e1', name: 'Sơn Tặc A', sprite: './assets/sprites/Z103_stand1_01.png', maxHp: 220, atk: 28, def: 8, spd: 14, moveRange: 3, attackRange: 1, gx: 4, gy: 2 },
        { id: 'e2', name: 'Sơn Tặc B', sprite: './assets/sprites/Z103_stand1_01.png', maxHp: 200, atk: 26, def: 7, spd: 13, moveRange: 3, attackRange: 1, gx: 5, gy: 3 },
      ],
    };
    const skills = KungfuSkillAdapter.buildSkillsForLoadout(['kf_51601', 'kf_41001'], 'kf_51601');

    const runWithSeed = (seed: number) => {
      const eng = new CombatEngine({ seed });
      eng.start(encounter, { name: 'Thiếu Hiệp', maxHp: 320, maxMp: 140, atk: 48, def: 12, spd: 17 }, [], false);
      const hero = eng.units.find((u) => u.id === 'hero')!;
      hero.skills = skills;
      const res = playMatchToCompletion(eng, skills);
      return {
        res,
        outcome: eng.outcome,
        turnsTaken: eng.turnsTaken,
        logs: [...eng.logs],
        hps: eng.units.map((u) => [u.id, u.hp]),
      };
    };

    const runA = runWithSeed(20261227);
    const runB = runWithSeed(20261227);
    expect(runA).toEqual(runB);
    expect(runA.res.softLocked).toBe(false);
    expect(runA.res.hasNaNOrInf).toBe(false);

    // Custom rng hook via BattleSetup
    const roster: RosterMemberSpec[] = [
      { id: 'hero', name: 'Thiếu Hiệp', sprite: './assets/sprites/Z100_stand1_01.png', maxHp: 300, maxMp: 120, atk: 50, def: 12, spd: 18, isHero: true, isForced: true, skills },
    ];
    const firstBfId = Object.keys(battlefields)[0];
    const setup1 = buildBattleSetupFromBattleFieldData(firstBfId, roster, { playerLevel: 10, heroSkills: skills });
    setup1.seed = 424242;
    const e1 = new CombatEngine();
    e1.startBattleSetup(setup1, { enterFormation: false });
    const s1 = playMatchToCompletion(e1, skills);

    const e2 = new CombatEngine();
    e2.startBattleSetup(setup1, { enterFormation: false });
    const s2 = playMatchToCompletion(e2, skills);
    expect(s1).toEqual(s2);
    expect(e1.logs).toEqual(e2.logs);
    expect(e1.units.map((u) => u.hp)).toEqual(e2.units.map((u) => u.hp));

    // Default without seed/rng still honors Math.random() monkeypatching
    const origRandom = Math.random;
    Math.random = () => 0.999; // never crit, never dodge, never block, max variance
    try {
      const defEng = new CombatEngine();
      defEng.start(encounter, { maxHp: 300, maxMp: 100, atk: 45, def: 10, spd: 20 }, [], true);
      const hero = defEng.units.find((u) => u.id === 'hero')!;
      const enemy = defEng.units.find((u) => u.id === 'e1')!;
      hero.gx = enemy.gx - 1;
      hero.gy = enemy.gy;
      const hit = defEng.useSkill(hero, skills[0], enemy.gx, enemy.gy);
      expect(hit.events[0]?.isCrit).toBe(false);
      expect(hit.events[0]?.isDodge).toBeFalsy();
      expect(hit.events[0]?.isBlock).toBeFalsy();
    } finally {
      Math.random = origRandom;
    }
  });

  it('BUG-M2-02: zero-enemy BattleFieldData entries use storyEnemies or fallback enemy instead of instant frame-0 victory', () => {
    const cache = getCombatCatalogsCache();
    const placeholders = new Set(['không', 'none', '无', 'null', '']);
    const zeroEnemyIds = Object.keys(cache.battlefields).filter((id) => {
      const raw = cache.battlefields[id].enemies ?? [];
      return raw.filter((e) => !placeholders.has(e.trim().toLowerCase())).length === 0;
    });
    expect(zeroEnemyIds.length).toBeGreaterThanOrEqual(30);

    const roster: RosterMemberSpec[] = [
      { id: 'hero', name: 'Thiếu Hiệp', sprite: './assets/sprites/Z100_stand1_01.png', maxHp: 280, maxMp: 100, atk: 45, def: 12, spd: 16, isHero: true, isForced: true },
    ];

    // 1. With storyEnemies provided (e.g., Truy nã or pagoda)
    const setupWithStory = buildBattleSetupFromBattleFieldData('Truy nã', roster, {
      storyEnemies: ['Sơn Tặc Đầu Mục'],
      playerLevel: 8,
    });
    expect(setupWithStory.encounter.enemies.length).toBe(1);
    const engStory = new CombatEngine({ seed: 777 });
    engStory.startBattleSetup(setupWithStory, { enterFormation: false });
    expect(engStory.outcome).toBe('ongoing');

    // 2. Without storyEnemies across all zero-enemy battlefields: must spawn >= 1 valid enemy and stay ongoing
    for (const bfId of zeroEnemyIds) {
      const setup = buildBattleSetupFromBattleFieldData(bfId, roster, { playerLevel: 5 });
      expect(setup.encounter.enemies.length).toBeGreaterThan(0);
      const eng = new CombatEngine({ seed: 101 });
      eng.startBattleSetup(setup, { enterFormation: false });
      expect(eng.outcome).toBe('ongoing');
    }
  });

  it('BUG-M2-03: status durations tick exact turn counts (stun 1 turn, poison 2 ticks, ambush atk_up 2 turns)', () => {
    const enc: EncounterDef = {
      id: 'status_dur_test',
      name: 'Kiểm Thử Trạng Thái',
      desc: '',
      rewardExp: 50,
      rewardSilver: 10,
      enemies: [
        { id: 'e1', name: 'Mộc Nhân', sprite: './assets/sprites/Z103_stand1_01.png', maxHp: 500, atk: 20, def: 5, spd: 20, moveRange: 3, attackRange: 1, gx: 2, gy: 2 },
      ],
    };

    const eng = new CombatEngine({ seed: 1234 });
    eng.start(enc, { maxHp: 500, maxMp: 150, atk: 40, def: 10, spd: 20 }, [], true);
    const hero = eng.units.find((u) => u.id === 'hero')!;
    const enemy = eng.units.find((u) => u.id === 'e1')!;

    // Ambush atk_up (turns: 2) must be active on Hero Turn 1 and Hero Turn 2, then expire after Turn 2 endTurn
    expect(hero.buffs.some((b) => b.id === 'atk_up')).toBe(true);
    eng.applyBuff(enemy, { id: 'stun', name: 'Choáng', turns: 1, value: 1 });
    eng.applyBuff(enemy, { id: 'poison', name: 'Trúng Độc', turns: 2, value: 15 });

    // Hero ends Turn 1 -> Enemy Turn 1 starts (stunned + poison tick #1)
    enemy.atb = 1040;
    hero.atb = 0;
    const ev1 = eng.endTurn();
    expect(eng.activeUnit?.id).toBe('e1');
    expect(ev1.some((e) => e.isStun)).toBe(true);
    expect(ev1.some((e) => e.unitId === 'e1' && e.amount === 15)).toBe(true);
    expect(eng.hasMoved).toBe(true);
    expect(eng.hasActed).toBe(true);

    // Enemy ends Turn 1 -> Hero Turn 2 starts (hero still has ambush atk_up!)
    enemy.atb = 0;
    hero.atb = 990;
    eng.endTurn();
    expect(eng.activeUnit?.id).toBe('hero');
    expect(hero.buffs.some((b) => b.id === 'atk_up')).toBe(true);
    expect(enemy.buffs.some((b) => b.id === 'stun')).toBe(false); // 1-turn stun expired!
    expect(enemy.buffs.find((b) => b.id === 'poison')?.remaining).toBe(1);

    // Hero ends Turn 2 -> ambush atk_up expires; Enemy Turn 2 starts (NOT stunned, poison tick #2)
    enemy.atb = 990;
    hero.atb = 0;
    const ev2 = eng.endTurn();
    expect(hero.buffs.some((b) => b.id === 'atk_up')).toBe(false);
    expect(eng.activeUnit?.id).toBe('e1');
    expect(ev2.some((e) => e.isStun)).toBe(false);
    expect(eng.hasActed).toBe(false); // Enemy can act normally on Turn 2!
    expect(ev2.some((e) => e.unitId === 'e1' && e.amount === 15)).toBe(true);

    // Enemy ends Turn 2 -> poison (turns: 2) is removed and never ticks a 3rd time
    enemy.atb = 990;
    hero.atb = 0;
    eng.endTurn();
    hero.atb = 0;
    enemy.atb = 990;
    const ev3 = eng.endTurn();
    expect(ev3.some((e) => e.unitId === 'e1')).toBe(false);
  });

  it('BUG-M2-04 & VT-04: audits all 614 kungfu entries, KungfuSkillAdapter conversion, KungfuSystem multi-tier EXP & acupoints', () => {
    expect(kungfuRaw.length).toBe(614);
    const catCounts = { external: 0, internal: 0, ultimate: 0, bond: 0 };
    for (const kf of kungfuRaw) {
      if (kf.category in catCounts) catCounts[kf.category as keyof typeof catCounts]++;
      const sk1 = KungfuSkillAdapter.convertKungfuToSkill(kf, 1);
      const sk10 = KungfuSkillAdapter.convertKungfuToSkill(kf, 10);
      for (const sk of [sk1, sk10]) {
        expect(sk.id).toBe(kf.id);
        expect(sk.name.length).toBeGreaterThan(0);
        expect(Number.isFinite(sk.mpCost) && sk.mpCost >= 0).toBe(true);
        expect(Number.isFinite(sk.cooldown) && sk.cooldown >= 0).toBe(true);
        expect(Number.isFinite(sk.power) && sk.power >= 0).toBe(true);
        expect(Number.isFinite(sk.critBonus) && sk.critBonus >= 0).toBe(true);
        expect(Number.isFinite(sk.range) && sk.range >= 0).toBe(true);
        if (sk.type === 'attack') expect(sk.range).toBeGreaterThanOrEqual(1);
      }
    }
    expect(catCounts).toEqual({ external: 387, internal: 110, ultimate: 93, bond: 24 });

    // Test KungfuSystem initialization, multi-tier gainCombatExp, and acupoint branching
    const ks = new KungfuSystem();
    ks.init(kungfuRaw as unknown as KungfuDef[], acupointsRaw);
    expect(ks.catalog.length).toBe(614);
    expect(ks.branches.length).toBe(6);

    const activeId = ks.activeCultivateId;
    const kf = ks.getKungfu(activeId)!;
    expect(kf).toBeDefined();
    // Award huge EXP -> must advance multiple tiers in one call and cap at maxLevel with 0 leftover kfExp
    const gain = ks.gainCombatExp(50000, 10);
    expect(ks.levels[activeId]).toBe(kf.maxLevel);
    expect(ks.kfExp[activeId]).toBe(0);
    expect(gain.daoPointGained).toBe(1);

    // Subsequent gainCombatExp falls back to another unmaxed equipped kungfu
    const gain2 = ks.gainCombatExp(500, 0);
    expect(gain2.newTier ?? 1).toBeGreaterThanOrEqual(1);

    // Acupoint prerequisite DAG check
    const firstBranch = ks.branches[0];
    const rootNode = firstBranch.nodes[0];
    const secondNode = firstBranch.nodes[1];
    expect(ks.canUnlockNode(rootNode)).toBe(true);
    expect(ks.canUnlockNode(secondNode)).toBe(false);
    expect(ks.unlockAcupoint(secondNode.id)).toBe(false);
    expect(ks.unlockAcupoint(rootNode.id)).toBe(true);
    expect(ks.canUnlockNode(secondNode)).toBe(true);
  });

  it('BUG-M2-05 & BUG-M2-07: resolveBuffEffects handles spd_down and runEnemyAI uses enemy.skills', () => {
    // Check negative spdPct -> spd_down
    const cache = getCombatCatalogsCache();
    cache.buffs.byName['__test_slow_buff__'] = {
      uid: 999998,
      id: '__test_slow_buff__',
      name: 'Chậm Chạp',
      positive: false,
      rarity: 1,
      tickType: 0,
      lifeTime: 2,
      cont: [{ k: 'atb_speed%', v: [25] }],
    };
    const parsedSlow = resolveBuffEffects('__test_slow_buff__');
    expect(parsedSlow.spdPct).toBeCloseTo(-0.25, 4);
    expect(parsedSlow.appliesBuffs.some((b) => b.id === 'spd_down')).toBe(true);
    delete cache.buffs.byName['__test_slow_buff__'];

    // Check runEnemyAI uses enemy.skills (heal when < 45% HP, ranged attack skill otherwise)
    const enemySkill: SkillDef = {
      id: 'enemy_ranged_fire',
      name: 'Hỏa Diễm Chưởng',
      type: 'attack',
      desc: '',
      mpCost: 10,
      cooldown: 1,
      range: 3,
      aoe: 0,
      shape: 'single',
      power: 1.4,
      critBonus: 0.05,
      sfx: '',
      vfx: 'fire',
      anim: 'skill',
    };
    const enemyHeal: SkillDef = {
      id: 'enemy_heal',
      name: 'Hồi Xuân Thuật',
      type: 'heal',
      desc: '',
      mpCost: 10,
      cooldown: 2,
      range: 0,
      aoe: 0,
      shape: 'single',
      power: 0,
      critBonus: 0,
      sfx: '',
      vfx: 'heal',
      anim: 'skill',
      healAmount: 60,
    };

    const eng = new CombatEngine({ seed: 999 });
    eng.start(
      {
        id: 'ai_skill_test',
        name: 'AI Skill Test',
        desc: '',
        rewardExp: 50,
        rewardSilver: 20,
        enemies: [
          { id: 'boss_ai', name: 'Hỏa Sư', sprite: './assets/sprites/Z103_stand1_01.png', maxHp: 200, maxMp: 80, atk: 35, def: 10, spd: 25, moveRange: 2, attackRange: 1, gx: 4, gy: 2, skills: [enemySkill, enemyHeal] },
        ],
      },
      { maxHp: 300, maxMp: 100, atk: 40, def: 10, spd: 12 },
      [],
      false,
    );

    const boss = eng.units.find((u) => u.id === 'boss_ai')!;
    expect(eng.activeUnit?.id).toBe('boss_ai');
    // Distance is 3 (1,2 -> 4,2), boss attackRange is 1, but enemySkill has range 3!
    eng.setTerrainBlockedCells(new Set(['3,2']));
    expect(eng.getReachableCells(boss)).not.toContainEqual([2, 2]);
    expect(eng.moveUnit(boss, 2, 2)).toBe(false);
    boss.skills!.unshift({ ...enemySkill, id: 'blocked_melee', range: 1, power: enemySkill.power + 1 });
    const aiRes1 = eng.runEnemyAI(boss);
    expect(aiRes1.skill?.id).toBe(enemySkill.id);
    expect(aiRes1.events.length).toBeGreaterThan(0);
    expect(boss.cooldowns['enemy_ranged_fire']).toBe(1);

    // Lower boss HP < 45% -> next enemy turn uses enemy_heal
    boss.hp = 60;
    eng.hasActed = false;
    eng.hasMoved = false;
    const aiRes2 = eng.runEnemyAI(boss);
    expect(aiRes2.events.some((e) => e.isHeal)).toBe(true);
    expect(boss.hp).toBeGreaterThan(60);
  });

  it('VT-03: executes 120-match fixed-RNG-seed matrix across 6 categories and saves combat_120_matrix.json', () => {
    const allBfIds = Object.keys(battlefields);
    const allAuraIds = auras.slice(0, 12).map((a) => a.id);
    const sampleAuras = resolveAurasForIds(allAuraIds);
    const extSkills = KungfuSkillAdapter.buildSkillsForLoadout(['kf_41001', 'kf_51601', 'kf_130001'], 'kf_51601');

    const makeHero = (lv: number): RosterMemberSpec => ({
      id: 'hero',
      name: 'Thiếu Hiệp',
      sprite: './assets/sprites/Z100_stand1_01.png',
      maxHp: 260 + lv * 28,
      maxMp: 120 + lv * 10,
      atk: 42 + lv * 4,
      def: 12 + lv * 2,
      spd: 16 + Math.floor(lv * 0.5),
      isHero: true,
      isForced: true,
      auras: sampleAuras.slice(0, 2),
      skills: extSkills,
    });

    const makeAlly = (idx: number, lv: number): RosterMemberSpec => ({
      id: `ally_${idx}`,
      name: `Đồng Hành ${idx}`,
      sprite: './assets/sprites/Z102_stand1_01.png',
      maxHp: 220 + lv * 20,
      maxMp: 100,
      atk: 35 + lv * 3,
      def: 10 + lv * 1.5,
      spd: 14 + idx,
      auras: sampleAuras.slice(2, 4),
      skills: extSkills.slice(0, 2),
    });

    const results: MatrixMatchResult[] = [];

    const runScenario = (
      matchId: string,
      category: MatrixMatchResult['category'],
      seed: number,
      setupOrEnc: { setup?: BattleSetup; enc?: EncounterDef; hero?: RosterMemberSpec; allies?: RosterMemberSpec[]; ambush?: boolean },
    ) => {
      const execute = () => {
        const eng = new CombatEngine({ seed });
        if (setupOrEnc.setup) {
          eng.startBattleSetup(setupOrEnc.setup, { enterFormation: false, ambush: setupOrEnc.ambush, seed });
        } else {
          const h = setupOrEnc.hero!;
          eng.start(
            setupOrEnc.enc!,
            { name: h.name, maxHp: h.maxHp, maxMp: h.maxMp, atk: h.atk, def: h.def, spd: h.spd },
            (setupOrEnc.allies ?? []).map((a) => ({
              id: a.id,
              name: a.name,
              sprite: a.sprite,
              maxHp: a.maxHp,
              maxMp: a.maxMp,
              atk: a.atk,
              def: a.def,
              spd: a.spd,
              auras: a.auras,
              skills: a.skills,
            })),
            Boolean(setupOrEnc.ambush),
          );
          const heroUnit = eng.units.find((u) => u.id === 'hero');
          if (heroUnit) {
            heroUnit.skills = h.skills;
            heroUnit.auras = h.auras;
            eng.recomputeAuras();
          }
        }
        const sim = playMatchToCompletion(eng, extSkills, 200);
        return {
          sim,
          outcome: eng.outcome,
          turnsTaken: eng.turnsTaken,
          rounds: eng.round,
          logs: [...eng.logs],
          hps: eng.units.map((u) => [u.id, u.hp] as const),
          heroFinalHp: eng.units.find((u) => u.id === 'hero')?.hp ?? 0,
          survivingPlayers: eng.units.filter((u) => u.alive && u.team === 'player').length,
          survivingEnemies: eng.units.filter((u) => u.alive && u.team === 'enemy').length,
        };
      };

      const pass1 = execute();
      const pass2 = execute();
      const replayIdentical =
        pass1.outcome === pass2.outcome &&
        pass1.turnsTaken === pass2.turnsTaken &&
        JSON.stringify(pass1.hps) === JSON.stringify(pass2.hps) &&
        JSON.stringify(pass1.logs) === JSON.stringify(pass2.logs);

      expect(pass1.sim.softLocked).toBe(false);
      expect(pass1.sim.hasNaNOrInf).toBe(false);
      expect(['victory', 'defeat']).toContain(pass1.outcome);
      expect(replayIdentical).toBe(true);

      results.push({
        matchId,
        category,
        seed,
        battlefieldId: setupOrEnc.setup?.battleId ?? setupOrEnc.enc?.id ?? matchId,
        outcome: pass1.outcome,
        turnsTaken: pass1.turnsTaken,
        rounds: pass1.rounds,
        replayIdentical,
        hasNaNOrInf: pass1.sim.hasNaNOrInf,
        heroFinalHp: pass1.heroFinalHp,
        survivingPlayers: pass1.survivingPlayers,
        survivingEnemies: pass1.survivingEnemies,
      });
    };

    // 1. 20 x 1v1
    for (let i = 0; i < 20; i++) {
      const lv = 3 + (i % 10);
      runScenario(`1v1_${i + 1}`, '1v1', 1001 + i, {
        hero: makeHero(lv),
        enc: {
          id: `enc_1v1_${i + 1}`,
          name: `Tỷ Thí ${i + 1}`,
          desc: '',
          rewardExp: 80,
          rewardSilver: 40,
          enemies: [{
            id: `duel_${i}`,
            name: `Kiếm Khách ${i + 1}`,
            sprite: './assets/sprites/Z103_stand1_01.png',
            maxHp: 160 + lv * 20,
            atk: 26 + lv * 3,
            def: 8 + lv,
            spd: 12 + (i % 8),
            moveRange: 3,
            attackRange: 1,
            gx: 5,
            gy: i % GRID_ROWS,
          }],
        },
      });
    }

    // 2. 20 x 1vMany
    for (let i = 0; i < 20; i++) {
      const lv = 5 + (i % 8);
      const count = 2 + (i % 3); // 2..4 enemies
      runScenario(`1vMany_${i + 1}`, '1vMany', 2001 + i, {
        hero: makeHero(lv + 3),
        enc: {
          id: `enc_1vmany_${i + 1}`,
          name: `Vây Công ${i + 1}`,
          desc: '',
          rewardExp: 140,
          rewardSilver: 70,
          enemies: Array.from({ length: count }, (_, j) => ({
            id: `mob_${i}_${j}`,
            name: `Sơn Tặc ${j + 1}`,
            sprite: './assets/sprites/Z103_stand1_01.png',
            maxHp: 110 + lv * 12,
            atk: 20 + lv * 2,
            def: 6 + lv,
            spd: 11 + j,
            moveRange: 3,
            attackRange: 1,
            gx: 4 + (j % 2),
            gy: j % GRID_ROWS,
          })),
        },
      });
    }

    // 3. 20 x team-vs-team
    for (let i = 0; i < 20; i++) {
      const lv = 6 + (i % 8);
      const allies = [makeAlly(1, lv), makeAlly(2, lv), ...(i % 2 === 0 ? [makeAlly(3, lv)] : [])];
      runScenario(`team_${i + 1}`, 'team-vs-team', 3001 + i, {
        hero: makeHero(lv),
        allies,
        enc: {
          id: `enc_team_${i + 1}`,
          name: `Hỗn Chiến ${i + 1}`,
          desc: '',
          rewardExp: 200,
          rewardSilver: 100,
          enemies: Array.from({ length: 3 + (i % 2) }, (_, j) => ({
            id: `foe_${i}_${j}`,
            name: `Bang Chúng ${j + 1}`,
            sprite: './assets/sprites/Z103_stand1_01.png',
            maxHp: 150 + lv * 16,
            atk: 25 + lv * 2.5,
            def: 8 + lv,
            spd: 12 + j,
            moveRange: 3,
            attackRange: j === 0 ? 2 : 1,
            gx: 4 + (j % 3),
            gy: j % GRID_ROWS,
          })),
        },
      });
    }

    // 4. 20 x boss
    for (let i = 0; i < 20; i++) {
      const lv = 10 + (i % 10);
      const bossSkill = KungfuSkillAdapter.convertKungfuToSkill(kungfuRaw[(i * 7) % kungfuRaw.length], 5);
      runScenario(`boss_${i + 1}`, 'boss', 4001 + i, {
        hero: makeHero(lv),
        allies: [makeAlly(1, lv), makeAlly(2, lv)],
        enc: {
          id: `enc_boss_${i + 1}`,
          name: `Đại Ma Đầu ${i + 1}`,
          desc: '',
          rewardExp: 350,
          rewardSilver: 200,
          couldRetreat: false,
          enemies: [{
            id: `boss_${i}`,
            name: `Tông Sư Boss ${i + 1}`,
            sprite: './assets/sprites/Z103_stand1_01.png',
            maxHp: 460 + lv * 35,
            maxMp: 200,
            atk: 38 + lv * 3.2,
            def: 14 + lv * 1.4,
            spd: 18 + (i % 6),
            moveRange: 3,
            attackRange: 1,
            gx: 5,
            gy: 2,
            skills: bossSkill.type === 'attack' ? [bossSkill] : undefined,
          }],
        },
      });
    }

    // 5. 10 x ambush
    for (let i = 0; i < 10; i++) {
      const lv = 5 + i;
      runScenario(`ambush_${i + 1}`, 'ambush', 5001 + i, {
        hero: makeHero(lv),
        allies: [makeAlly(1, lv)],
        ambush: true,
        enc: {
          id: `enc_ambush_${i + 1}`,
          name: `Đột Kích ${i + 1}`,
          desc: '',
          rewardExp: 160,
          rewardSilver: 90,
          enemies: [
            { id: `amb_e1_${i}`, name: 'Hộ Vệ 1', sprite: './assets/sprites/Z103_stand1_01.png', maxHp: 170 + lv * 14, atk: 24 + lv * 2, def: 8 + lv, spd: 13, moveRange: 3, attackRange: 1, gx: 4, gy: 1 },
            { id: `amb_e2_${i}`, name: 'Hộ Vệ 2', sprite: './assets/sprites/Z103_stand1_01.png', maxHp: 170 + lv * 14, atk: 24 + lv * 2, def: 8 + lv, spd: 14, moveRange: 3, attackRange: 1, gx: 5, gy: 3 },
          ],
        },
      });
    }

    // 6. 30 x quest battles from real BattleFieldData
    const questBfIds = allBfIds.filter((id) => (battlefields[id].enemies?.length ?? 0) > 0).slice(0, 30);
    expect(questBfIds.length).toBe(30);
    for (let i = 0; i < 30; i++) {
      const bfId = questBfIds[i];
      const roster: RosterMemberSpec[] = [makeHero(12), makeAlly(1, 12)];
      const setup = buildBattleSetupFromBattleFieldData(bfId, roster, {
        playerLevel: 12,
        extraHeroAuras: sampleAuras.slice(0, 2),
        heroSkills: extSkills,
      });
      runScenario(`quest_${i + 1}`, 'quest', 6001 + i, { setup });
    }

    expect(results.length).toBe(120);
    expect(results.every((r) => r.replayIdentical && !r.hasNaNOrInf)).toBe(true);

    const summary = {
      totalMatches: results.length,
      byCategory: {
        '1v1': results.filter((r) => r.category === '1v1').length,
        '1vMany': results.filter((r) => r.category === '1vMany').length,
        'team-vs-team': results.filter((r) => r.category === 'team-vs-team').length,
        'boss': results.filter((r) => r.category === 'boss').length,
        'ambush': results.filter((r) => r.category === 'ambush').length,
        'quest': results.filter((r) => r.category === 'quest').length,
      },
      victories: results.filter((r) => r.outcome === 'victory').length,
      defeats: results.filter((r) => r.outcome === 'defeat').length,
      softLocks: 0,
      nanOrInfErrors: 0,
      allReplaysIdentical: true,
      matches: results,
    };

    fs.mkdirSync(path.dirname(EVIDENCE_PATH), { recursive: true });
    fs.writeFileSync(EVIDENCE_PATH, JSON.stringify(summary, null, 2), 'utf8');
  });

  it('Gate 2 Shard 1: sanitizes NaN/Infinity in useSkill (mpCost, power, healAmount), unit gx/gy, and obstacles hp/maxHp', () => {
    const badValues = [NaN, Infinity, -Infinity];

    for (const badVal of badValues) {
      // 1. start() with NaN/Infinity unit gx/gy and obstacle hp/maxHp/gx/gy
      const enc: EncounterDef = {
        id: 'boundary_nan_inf_start',
        name: 'Boundary Start Test',
        desc: '',
        rewardExp: 10,
        rewardSilver: 10,
        obstacles: [
          {
            id: 'obs_bad',
            name: 'Rương Lỗi',
            gx: badVal,
            gy: badVal,
            hp: badVal,
            maxHp: badVal,
            blocksMove: true,
            blocksLine: false,
          },
        ],
        enemies: [
          {
            id: 'enemy_bad',
            name: 'Địch Lỗi',
            sprite: './assets/sprites/Z103_stand1_01.png',
            maxHp: 200,
            atk: 20,
            def: 5,
            spd: 10,
            moveRange: 3,
            attackRange: 1,
            gx: badVal,
            gy: badVal,
          },
        ],
      };

      const eng = new CombatEngine({ seed: 42 });
      eng.start(enc, { maxHp: 300, maxMp: 120, atk: 50, def: 10, spd: 30 }, [], true);
      expect(assertAllUnitsFinite(eng)).toBe(true);
      for (const o of eng.obstacles) {
        expect(Number.isFinite(o.gx)).toBe(true);
        expect(Number.isFinite(o.gy)).toBe(true);
        expect(Number.isFinite(o.hp) && o.hp >= 1).toBe(true);
        expect(Number.isFinite(o.maxHp) && o.maxHp >= 1).toBe(true);
      }

      const hero = eng.units.find((u) => u.id === 'hero')!;
      const enemy = eng.units.find((u) => u.id === 'enemy_bad')!;
      const obs = eng.obstacles[0];

      // Position hero adjacent to enemy & obstacle to verify attack + obstacle hit
      enemy.gx = 2;
      enemy.gy = 2;
      obs.gx = 2;
      obs.gy = 2;

      // Attack skill with NaN/Infinity mpCost & power
      const badAttackSkill: SkillDef = {
        id: 'bad_atk',
        name: 'Chiêu Thức Lỗi',
        type: 'attack',
        desc: '',
        mpCost: badVal,
        cooldown: 0,
        range: 2,
        aoe: 0,
        shape: 'single',
        power: badVal,
        critBonus: badVal,
        sfx: '',
        vfx: 'slash',
        anim: 'attack',
      };

      const atkRes = eng.useSkill(hero, badAttackSkill, enemy.gx, enemy.gy);
      expect(atkRes.events.length).toBeGreaterThan(0);
      for (const ev of atkRes.events) {
        expect(Number.isFinite(ev.amount)).toBe(true);
      }
      expect(assertAllUnitsFinite(eng)).toBe(true);
      expect(Number.isFinite(obs.hp)).toBe(true);

      // Heal skill with NaN/Infinity mpCost & healAmount
      eng.hasActed = false;
      hero.hp = 150;
      const badHealSkill: SkillDef = {
        id: 'bad_heal',
        name: 'Hồi Phục Lỗi',
        type: 'heal',
        desc: '',
        mpCost: badVal,
        cooldown: 0,
        range: 0,
        aoe: 0,
        shape: 'single',
        power: badVal,
        critBonus: 0,
        sfx: '',
        vfx: 'heal',
        anim: 'skill',
        healAmount: badVal,
        shieldAmount: badVal,
      };

      const healRes = eng.useSkill(hero, badHealSkill, hero.gx, hero.gy);
      expect(healRes.events.length).toBeGreaterThan(0);
      for (const ev of healRes.events) {
        expect(Number.isFinite(ev.amount)).toBe(true);
      }
      expect(assertAllUnitsFinite(eng)).toBe(true);

      // 1b. applyDebuff / applyBuff with NaN/Infinity turns & value -> endTurn() -> prepareTurn()
      eng.hasActed = false;
      enemy.hp = 200;
      enemy.alive = true;
      const badPoisonSkill: SkillDef = {
        ...badAttackSkill,
        id: 'bad_poison',
        power: 0.5,
        mpCost: 0,
        applyDebuff: { id: 'poison', name: 'NaNPoison', turns: badVal, value: badVal },
      };
      eng.useSkill(hero, badPoisonSkill, enemy.gx, enemy.gy);
      eng.applyBuff(enemy, { id: 'bleed', name: 'NaNBleed', turns: badVal, value: badVal });
      eng.applyBuff(enemy, { id: 'burn', name: 'NaNBurn', turns: badVal, value: badVal });
      eng.applyBuff(enemy, { id: 'atk_up', name: 'NaNBuff', turns: badVal, value: badVal });

      for (const b of enemy.buffs) {
        expect(Number.isFinite(b.turns) && b.turns >= 1).toBe(true);
        expect(Number.isFinite(b.remaining) && b.remaining >= 1).toBe(true);
        expect(Number.isFinite(b.value) && b.value >= 0).toBe(true);
      }

      enemy.atb = 1040;
      hero.atb = 0;
      const dotEvents = eng.endTurn();
      expect(dotEvents.length).toBeGreaterThanOrEqual(3);
      for (const ev of dotEvents) {
        expect(Number.isFinite(ev.amount)).toBe(true);
      }
      expect(assertAllUnitsFinite(eng)).toBe(true);

      // Verify 1-turn sanitized buffs expire cleanly after enemy's turn ends
      enemy.atb = 0;
      hero.atb = 1040;
      eng.endTurn();
      expect(enemy.buffs.length).toBe(0);
      expect(assertAllUnitsFinite(eng)).toBe(true);

      // 2. startBattleSetup() with NaN/Infinity formationSlots, allyPositions, enemy gx/gy, and obstacles hp/maxHp/gx/gy
      const setup: BattleSetup = {
        battleId: 'boundary_setup',
        mapId: '1100',
        encounter: {
          ...enc,
          enemies: [{ ...enc.enemies[0], gx: badVal, gy: badVal }],
          obstacles: [{ ...enc.obstacles![0] }],
        },
        couldRetreat: true,
        minSelect: 1,
        maxMembers: 2,
        forceMembers: ['hero'],
        selectionPool: [
          {
            id: 'hero',
            name: 'Thiếu Hiệp',
            sprite: './assets/sprites/Z100_stand1_01.png',
            maxHp: 300,
            maxMp: 100,
            atk: 45,
            def: 10,
            spd: 20,
            isHero: true,
            isForced: true,
          },
        ],
        playerFormationSlots: [[badVal, badVal]],
        allies: [
          {
            id: 'npc_ally',
            name: 'Đồng Đội NPC',
            sprite: './assets/sprites/Z102_stand1_01.png',
            maxHp: 200,
            maxMp: 80,
            atk: 30,
            def: 8,
            spd: 14,
          },
        ],
        allyPositions: [[badVal, badVal]],
        alliesControlable: false,
        obstacles: [
          {
            id: 'obs_setup_bad',
            name: 'Chướng Ngại Lỗi',
            gx: badVal,
            gy: badVal,
            hp: badVal,
            maxHp: badVal,
            blocksMove: true,
            blocksLine: false,
          },
        ],
        victoryConds: [],
        loseConds: [],
        expBonus: 0,
        kfExpBonus: 0,
        loots: [],
        randomLoots: [],
        randomLootChance: 0,
      };

      const setupEng = new CombatEngine({ seed: 99 });
      setupEng.startBattleSetup(setup, { enterFormation: false });
      expect(assertAllUnitsFinite(setupEng)).toBe(true);
      for (const o of setupEng.obstacles) {
        expect(Number.isFinite(o.gx)).toBe(true);
        expect(Number.isFinite(o.gy)).toBe(true);
        expect(Number.isFinite(o.hp) && o.hp >= 1).toBe(true);
        expect(Number.isFinite(o.maxHp) && o.maxHp >= 1).toBe(true);
      }
    }
  });

  it('GAP-06b: evaluates victoryConds, loseConds (kill|Viện trợ, kill|<Name>, flee|ally), and forwards condIndex & hidden through CombatUI', async () => {
    const heroRoster: RosterMemberSpec[] = [
      {
        id: 'hero',
        name: 'Thiếu Hiệp',
        sprite: './assets/sprites/Z100_stand1_01.png',
        maxHp: 400,
        maxMp: 150,
        atk: 120,
        def: 20,
        spd: 30,
        isHero: true,
        isForced: true,
      },
    ];

    // 1. Named victoryCond: kill|Saitō Lâu Tú wins immediately even with other enemies alive
    const bfWithNamedTarget = Object.values(battlefields).find((b) =>
      (b.victoryConds ?? []).includes('kill|Saitō Lâu Tú'),
    );
    expect(bfWithNamedTarget).toBeDefined();
    const setupNamedWin = buildBattleSetupFromBattleFieldData(bfWithNamedTarget!.id, heroRoster, { playerLevel: 10 });
    expect(setupNamedWin.victoryConds).toEqual(bfWithNamedTarget!.victoryConds);
    const engWin = new CombatEngine({ seed: 11 });
    engWin.startBattleSetup(setupNamedWin, { enterFormation: false, ambush: true });
    // Ensure a second enemy exists so wipeout wouldn't trigger
    engWin.units.push({
      id: 'extra_guard',
      name: 'Hộ Vệ Khác',
      team: 'enemy',
      sprite: './assets/sprites/Z103_stand1_01.png',
      hp: 300,
      maxHp: 300,
      mp: 50,
      maxMp: 50,
      atk: 20,
      def: 10,
      spd: 10,
      atb: 100,
      facing: 'W',
      dodgeChance: 0,
      blockChance: 0,
      counterChance: 0,
      moveRange: 3,
      attackRange: 1,
      shield: 0,
      gx: 6,
      gy: 4,
      buffs: [],
      cooldowns: {},
      alive: true,
    });
    const saito = engWin.units.find((u) => u.team === 'enemy' && (u.name.includes('Saitō') || (u.rawName ?? '').includes('Saitō')))!;
    expect(saito).toBeDefined();
    const hero = engWin.units.find((u) => u.id === 'hero')!;
    hero.gx = saito.gx - 1;
    hero.gy = saito.gy;
    saito.hp = 10;
    saito.dodgeChance = 0;
    engWin.useSkill(
      hero,
      { id: 'kill_shot', name: 'Đoạt Mệnh Kiếm', type: 'attack', desc: '', mpCost: 0, cooldown: 0, range: 1, aoe: 0, shape: 'single', power: 2, critBonus: 0, sfx: '', vfx: 'slash', anim: 'attack' },
      saito.gx,
      saito.gy,
    );
    expect(engWin.outcome).toBe('victory');
    expect(engWin.outcomeConditionIndex).toBe(0);

    // 2. loseCond: kill|Viện trợ triggers defeat with outcomeConditionIndex when ally NPC dies
    const bfAid = Object.values(battlefields).find(
      (b) => (b.loseConds ?? []).includes('kill|Viện trợ') && (b.allies ?? []).some((a) => a && a !== 'Không'),
    )!;
    const setupAid = buildBattleSetupFromBattleFieldData(bfAid.id, heroRoster, { playerLevel: 10 });
    const engAid = new CombatEngine({ seed: 22 });
    engAid.startBattleSetup(setupAid, { enterFormation: false, ambush: true });
    const aidNpc = engAid.units.find((u) => u.isAllyNpc)!;
    expect(aidNpc).toBeDefined();
    aidNpc.hp = 0;
    aidNpc.alive = false;
    engAid.hasActed = false;
    const foe = engAid.units.find((u) => u.team === 'enemy')!;
    const heroAid = engAid.units.find((u) => u.id === 'hero')!;
    heroAid.gx = foe.gx - 1;
    heroAid.gy = foe.gy;
    engAid.useSkill(
      heroAid,
      { id: 'poke', name: 'Khinh Kích', type: 'attack', desc: '', mpCost: 0, cooldown: 0, range: 1, aoe: 0, shape: 'single', power: 0.2, critBonus: 0, sfx: '', vfx: 'slash', anim: 'attack' },
      foe.gx,
      foe.gy,
    );
    expect(engAid.outcome).toBe('defeat');
    expect(engAid.outcomeConditionIndex).toBe(bfAid.loseConds.indexOf('kill|Viện trợ'));

    // 3. loseCond: kill|<NamedAlly> triggers defeat with matching condIndex
    const engNamedLose = new CombatEngine({ seed: 33 });
    engNamedLose.startBattleSetup(
      {
        ...setupNamedWin,
        victoryConds: ['kill|enemy'],
        loseConds: ['kill|Hoa Tứ Nương', 'kill|hero'],
        allies: [
          { id: 'ally_hoa', rawName: 'Hoa Tứ Nương', name: 'Hoa Tứ Nương', sprite: './assets/sprites/Z102_stand1_01.png', maxHp: 100, maxMp: 50, atk: 20, def: 5, spd: 12 },
        ],
        allyPositions: [[1, 1]],
      },
      { enterFormation: false, ambush: true },
    );
    const hoa = engNamedLose.units.find((u) => u.name === 'Hoa Tứ Nương')!;
    hoa.hp = 0;
    hoa.alive = false;
    engNamedLose.endTurn();
    expect(engNamedLose.outcome).toBe('defeat');
    expect(engNamedLose.outcomeConditionIndex).toBe(0);

    // 4. loseCond: flee|ally sets outcomeConditionIndex on retreat
    const bfFleeLose = Object.values(battlefields).find((b) => (b.loseConds ?? []).includes('flee|ally'))!;
    const setupFlee = buildBattleSetupFromBattleFieldData(bfFleeLose.id, heroRoster, { playerLevel: 10 });
    setupFlee.couldRetreat = true;
    setupFlee.encounter.couldRetreat = true;
    const engFlee = new CombatEngine({ seed: 44 });
    engFlee.startBattleSetup(setupFlee, { enterFormation: false, ambush: true });
    const hFlee = engFlee.units.find((u) => u.id === 'hero')!;
    hFlee.spd = 99;
    const fleeRes = engFlee.attemptFlee();
    expect(fleeRes.ok).toBe(true);
    expect(engFlee.outcome).toBe('defeat');
    expect(engFlee.outcomeConditionIndex).toBe(bfFleeLose.loseConds.indexOf('flee|ally'));

    // 5. CombatUI forwards condIndex & hidden in onBattleEnd(outcome, meta) and supports titleOverride + randomLoots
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
        focus: () => {},
      };
      return el;
    };
    for (const [id, tag] of [
      ['combat-overlay', 'div'], ['cbt-title', 'h2'], ['cbt-round', 'span'], ['cbt-turn-strip', 'div'],
      ['cbt-skills', 'div'], ['cbt-log', 'div'], ['cbt-hero-stats', 'div'], ['cbt-result', 'div'],
      ['cbt-result-title', 'h3'], ['cbt-result-sub', 'p'], ['cbt-end-turn', 'button'], ['cbt-mute', 'button'],
    ] as const) {
      const node = makeEl(tag);
      node.id = id;
      byId.set(id, node);
    }
    makeEl('div').appendChild(byId.get('cbt-end-turn')!);
    (byId.get('combat-overlay') as Record<string, unknown>).hidden = true;
    const origDocument = globalThis.document;
    const origWindow = globalThis.window;
    const origFetch = globalThis.fetch;
    (globalThis as Record<string, unknown>).document = {
      head: makeEl('head'),
      getElementById: (id: string) => byId.get(id) ?? null,
      createElement: (tag: string) => makeEl(tag),
    };
    (globalThis as Record<string, unknown>).window = {
      location: { protocol: 'about:' },
      clearInterval: (id: number) => globalThis.clearInterval(id),
      clearTimeout: (id: number) => globalThis.clearTimeout(id),
      setInterval: (fn: () => void, ms: number) => globalThis.setInterval(fn, ms),
      setTimeout: (fn: () => void) => globalThis.setTimeout(fn, 0),
    };
    (globalThis as Record<string, unknown>).fetch = async () => ({ ok: false, json: async () => ({}) }) as Response;
    try {
      const audio = { preload: () => {}, play: () => {}, playUi: () => {}, toggleMute: () => false } as unknown as AudioManager;
      const mockRenderer = { floorOverlayLayer: new Container(), entityLayer: new Container(), overheadLayer: new Container() } as unknown as IsoWorldRenderer;
      let capturedMeta: { loots?: string[]; condIndex?: number; hidden?: boolean } | undefined;
      const ui = new CombatUI(
        audio,
        () => ({ charId: '100', name: 'Thiếu Hiệp', maxHp: 500, maxMp: 150, atk: 200, def: 20, spd: 35 }),
        () => {},
        () => {},
      );
      ui.setOverlay(new CombatMapOverlay(mockRenderer, { onCellClick: () => {}, onCellHover: () => {} }));
      ui.setAnchorProvider(() => ({ originA: 0, originB: 0, blockedCells: new Set() }));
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
            power: 1.2,
            critBonus: 0,
            sfx: '',
            vfx: 'slash',
            anim: 'attack',
          },
        ],
        [],
      );

      const bfRandLoot = Object.values(battlefields).find((b) => (b.randomLoots ?? []).length > 0)!;
      expect(bfRandLoot.randomLootChance).toBeGreaterThan(0);
      await ui.openBattleField(bfWithNamedTarget!.id, undefined, {
        ambush: true,
        skipFormation: true,
        titleOverride: 'Thông Thiên Tháp · Tầng 5',
        onBattleEnd: (_res, meta) => {
          capturedMeta = meta;
        },
      });
      expect((byId.get('cbt-title') as { textContent: string }).textContent).toBe('Thông Thiên Tháp · Tầng 5');

      const uiHero = ui.engine.units.find((u) => u.id === 'hero')!;
      const uiTarget = ui.engine.units.find((u) => u.team === 'enemy' && (u.name === 'Saitō Lâu Tú' || u.rawName === 'Saitō Lâu Tú'))!;
      uiHero.gx = uiTarget.gx - 1;
      uiHero.gy = uiTarget.gy;
      uiTarget.hp = 5;
      uiTarget.dodgeChance = 0;
      ui.engine.encounter!.randomLoots = [{ id: 'Khảm Sơn Đao', count: 1 }];
      ui.engine.encounter!.randomLootChance = 1;
      ui.engine.outcomeHidden = true;

      await ui.handleMapCellClick(uiTarget.gx, uiTarget.gy);
      expect(ui.engine.outcome).toBe('victory');
      expect(capturedMeta?.condIndex).toBe(0);
      expect(capturedMeta?.hidden).toBe(true);
      expect(capturedMeta?.loots).toContain('Khảm Sơn Đao');
      ui.close();
    } finally {
      (globalThis as Record<string, unknown>).document = origDocument;
      (globalThis as Record<string, unknown>).window = origWindow;
      (globalThis as Record<string, unknown>).fetch = origFetch;
    }
  });

  it('GAP-06c/06d/07: internal vs physical damageType, ATB_MIN=-500, resolveBuffEffectsByUid, dualStrike, reflect, antiCrit, silence, 17 special skills, 4-actor SwornCombo', () => {
    // 1. buffs.json byUid & all ASCII keys
    expect(buffs.byUid).toBeDefined();
    expect(Object.keys(buffs.byUid!).length).toBe(4410);

    const effCrit = resolveBuffEffectsByUid(1307); // crit: 0.2, crit_dmg%: 0.5, anti_crit: -1
    expect(effCrit.critPct).toBeCloseTo(0.2, 4);
    expect(effCrit.critMultBonus).toBeCloseTo(0.5, 4);
    expect(effCrit.antiCrit).toBe(-1);

    expect(resolveBuffEffectsByUid(571).appliesBuffs).toContainEqual(expect.objectContaining({ id: 'reflect_immune' }));
    expect(resolveBuffEffectsByUid(792).appliesBuffs).toContainEqual(expect.objectContaining({ id: 'counter', value: 0.15 }));
    expect(resolveBuffEffectsByUid(3581).counterBonus).toBe(0);
    const effReflect = resolveBuffEffectsByUid(703); // reflect: 0.1
    expect(effReflect.reflectPct).toBeCloseTo(0.1, 4);
    expect(effReflect.appliesBuffs.some((b) => b.id === 'reflect')).toBe(true);

    const effSilence = resolveBuffEffectsByUid(1107); // silence: 1
    expect(effSilence.silence).toBe(true);
    expect(effSilence.appliesBuffs.some((b) => b.id === 'silence')).toBe(true);

    const effStun = resolveBuffEffectsByUid(31); // stun: 1
    expect(effStun.stun).toBe(true);
    expect(effStun.appliesBuffs.some((b) => b.id === 'stun')).toBe(true);

    const effParalyze = resolveBuffEffectsByUid(1237); // paralyze: 1, anti_crit: -1
    expect(effParalyze.stun).toBe(true);
    expect(effParalyze.antiCrit).toBe(-1);

    const effAtb = resolveBuffEffectsByUid(1105); // B_ATB: -100
    expect(effAtb.atbDelta).toBe(-100);

    const effAgg = resolveBuffEffectsByUids([703, 1105, 1307]);
    expect(effAgg.reflectPct).toBeCloseTo(0.1, 4);
    expect(effAgg.atbDelta).toBe(-100);
    expect(effAgg.critMultBonus).toBeCloseTo(0.5, 4);

    // 2. All 17 non-internal missing-power skills convert cleanly (6 summon, 3 heal, 4 team buff/repel + pet buff, 3 attacks)
    const summonIds = ['kf_130051', 'kf_130061', 'kf_130281', 'kf_130351', 'kf_130371', 'kf_130751'];
    const healIds = ['kf_130111', 'kf_130531', 'kf_130541'];
    const buffIds = ['kf_130081', 'kf_130131', 'kf_130761', 'kf_130391', 'kf_1301'];
    for (const sid of summonIds) {
      const kf = kungfuRaw.find((k) => k.id === sid)!;
      const sk = KungfuSkillAdapter.convertKungfuToSkill(kf, 1);
      expect(sk.type).toBe('summon');
      expect(sk.summonCount).toBeGreaterThanOrEqual(1);
      expect(sk.summonName).toBeTruthy();
      expect(sk.summonStats?.maxHp).toBeGreaterThan(0);
    }
    for (const hid of healIds) {
      const kf = kungfuRaw.find((k) => k.id === hid)!;
      const sk = KungfuSkillAdapter.convertKungfuToSkill(kf, 1);
      expect(sk.type).toBe('heal');
      expect(sk.teamTarget).toBe(true);
    }
    for (const bid of buffIds) {
      const kf = kungfuRaw.find((k) => k.id === bid)!;
      const sk = KungfuSkillAdapter.convertKungfuToSkill(kf, 1);
      expect(sk.type).toBe('buff');
    }
    const repelSkill = KungfuSkillAdapter.convertKungfuToSkill(kungfuRaw.find((k) => k.id === 'kf_130391')!, 1);
    expect(repelSkill.atbDelta).toBe(-1000);

    // 3. Internal vs Physical damageType, Dual Strike, Reflect, AntiCrit, Silence, ATB_MIN = -500, Summon Skill
    const enc: EncounterDef = {
      id: 'mechanics_test',
      name: 'Kiểm Thử Cơ Chế',
      desc: '',
      rewardExp: 100,
      rewardSilver: 50,
      enemies: [
        { id: 'tank', name: 'Thiết Giáp Võ Sư', sprite: './assets/sprites/Z103_stand1_01.png', maxHp: 600, atk: 20, def: 120, spd: 12, moveRange: 3, attackRange: 1, gx: 2, gy: 2 },
      ],
    };
    const eng = new CombatEngine({ seed: 2026 });
    eng.start(enc, { maxHp: 500, maxMp: 300, atk: 100, def: 15, spd: 30 }, [], true);
    const hero = eng.units.find((u) => u.id === 'hero')!;
    const tank = eng.units.find((u) => u.id === 'tank')!;
    tank.dodgeChance = 0;
    tank.blockChance = 0;

    // Compare Physical vs Internal against 120 DEF
    const origRandom = Math.random;
    eng.setRng(() => 0.5); // no crit (0.5 >= critChance), fixed variance
    try {
      const physRes = eng.useSkill(
        hero,
        { id: 'phys_hit', name: 'Ngoại Công Kích', type: 'attack', desc: '', mpCost: 0, cooldown: 0, range: 1, aoe: 0, shape: 'single', power: 1.0, critBonus: 0, sfx: '', vfx: 'slash', anim: 'attack', damageType: 'physical' },
        tank.gx,
        tank.gy,
      );
      eng.hasActed = false;
      const intRes = eng.useSkill(
        hero,
        { id: 'int_hit', name: 'Nội Công Chấn', type: 'attack', desc: '', mpCost: 0, cooldown: 0, range: 1, aoe: 0, shape: 'single', power: 1.0, critBonus: 0, sfx: '', vfx: 'qi_wave', anim: 'skill', damageType: 'internal' },
        tank.gx,
        tank.gy,
      );
      expect(intRes.events[0].amount).toBeGreaterThan(physRes.events[0].amount);

      // Reflect & antiCrit (< 0 guarantees crit)
      eng.hasActed = false;
      tank.reflectPct = 0.25;
      tank.antiCrit = -1;
      const heroHpBefore = hero.hp;
      const refRes = eng.useSkill(
        hero,
        { id: 'ref_test', name: 'Phản Chấn Kích', type: 'attack', desc: '', mpCost: 0, cooldown: 0, range: 1, aoe: 0, shape: 'single', power: 1.0, critBonus: 0, sfx: '', vfx: 'slash', anim: 'attack', damageType: 'internal' },
        tank.gx,
        tank.gy,
      );
      expect(refRes.events.some((e) => e.isCrit)).toBe(true);
      expect(refRes.events.some((e) => e.unitId === 'hero' && e.amount > 0)).toBe(true);
      expect(hero.hp).toBeLessThan(heroHpBefore);

      // antiCrit > 0 suppresses crit
      eng.hasActed = false;
      tank.reflectPct = 0;
      tank.antiCrit = 1;
      const noCritRes = eng.useSkill(
        hero,
        { id: 'no_crit', name: 'Tất Bạo Kích', type: 'attack', desc: '', mpCost: 0, cooldown: 0, range: 1, aoe: 0, shape: 'single', power: 1.0, critBonus: 0.99, sfx: '', vfx: 'slash', anim: 'attack' },
        tank.gx,
        tank.gy,
      );
      expect(noCritRes.events[0].isCrit).toBe(false);

      // Dual Strike triggers follow-up hit at 55% power
      eng.hasActed = false;
      eng.setRng(() => 0.1);
      const dualRes = eng.useSkill(
        hero,
        { id: 'dual_hit', name: 'Song Kích', type: 'attack', desc: '', mpCost: 0, cooldown: 0, range: 1, aoe: 0, shape: 'single', power: 1.0, critBonus: 0, sfx: '', vfx: 'slash', anim: 'attack', couldDualStrike: true, damageType: 'internal' },
        tank.gx,
        tank.gy,
      );
      expect(dualRes.events.filter((e) => e.unitId === 'tank').length).toBe(2);

      // ATB_MIN = -500 via repel skill (130391)
      eng.hasActed = false;
      tank.atb = 100;
      const repelRes = eng.useSkill(hero, { ...repelSkill, mpCost: 0, cooldown: 0 }, tank.gx, tank.gy);
      expect(repelRes.events.length).toBeGreaterThan(0);
      expect(tank.atb).toBe(ATB_MIN);

      // Summon skill (130051) spawns 3 units
      eng.hasActed = false;
      const summonSkill = KungfuSkillAdapter.convertKungfuToSkill(kungfuRaw.find((k) => k.id === 'kf_130051')!, 1);
      const summonRes = eng.useSkill(hero, { ...summonSkill, mpCost: 0, cooldown: 0 }, hero.gx, hero.gy);
      expect(summonRes.events.length).toBe(3);
      expect(eng.units.filter((u) => u.isSummon && u.alive).length).toBe(3);

      // Silence blocks martial skills while allowing basic attack
      eng.hasActed = false;
      eng.applyBuff(hero, { id: 'silence', name: 'Phong Chiêu', turns: 2, value: 1 });
      const silencedCast = eng.useSkill(
        hero,
        { id: 'kf_41001', sourceKungfuId: 'kf_41001', name: 'Tuyệt Chiêu', type: 'attack', desc: '', mpCost: 20, cooldown: 1, range: 1, aoe: 0, shape: 'single', power: 1.5, critBonus: 0, sfx: '', vfx: 'slash', anim: 'skill' },
        tank.gx,
        tank.gy,
      );
      expect(silencedCast.events.length).toBe(0);
      expect(eng.hasActed).toBe(false);
    } finally {
      Math.random = origRandom;
    }

    // 4. SwornCombo #27 (4 actors: Tàn Kỳ, Ách Cầm, Thư Cuồng, Họa Si)
    const combo4Units: CombatUnit[] = [
      { id: 'u1', name: 'Tàn Kỳ', rawName: 'Tàn Kỳ', team: 'player', sprite: '', hp: 200, maxHp: 200, mp: 100, maxMp: 100, atk: 40, def: 10, spd: 15, atb: 900, facing: 'E', dodgeChance: 0, blockChance: 0, counterChance: 0, moveRange: 3, attackRange: 1, shield: 0, gx: 1, gy: 1, buffs: [], cooldowns: {}, alive: true },
      { id: 'u2', name: 'Ách Cầm', rawName: 'Ách Cầm', team: 'player', sprite: '', hp: 200, maxHp: 200, mp: 100, maxMp: 100, atk: 40, def: 10, spd: 15, atb: 800, facing: 'E', dodgeChance: 0, blockChance: 0, counterChance: 0, moveRange: 3, attackRange: 1, shield: 0, gx: 1, gy: 2, buffs: [], cooldowns: {}, alive: true },
      { id: 'u3', name: 'Thư Cuồng', rawName: 'Thư Cuồng', team: 'player', sprite: '', hp: 200, maxHp: 200, mp: 100, maxMp: 100, atk: 40, def: 10, spd: 15, atb: 700, facing: 'E', dodgeChance: 0, blockChance: 0, counterChance: 0, moveRange: 3, attackRange: 1, shield: 0, gx: 2, gy: 1, buffs: [], cooldowns: {}, alive: true },
      { id: 'u4', name: 'Họa Si', rawName: 'Họa Si', team: 'player', sprite: '', hp: 200, maxHp: 200, mp: 100, maxMp: 100, atk: 40, def: 10, spd: 15, atb: 600, facing: 'E', dodgeChance: 0, blockChance: 0, counterChance: 0, moveRange: 3, attackRange: 1, shield: 0, gx: 2, gy: 2, buffs: [], cooldowns: {}, alive: true },
      { id: 'foe', name: 'Địch', team: 'enemy', sprite: '', hp: 500, maxHp: 500, mp: 50, maxMp: 50, atk: 20, def: 10, spd: 10, atb: 100, facing: 'W', dodgeChance: 0, blockChance: 0, counterChance: 0, moveRange: 3, attackRange: 1, shield: 0, gx: 3, gy: 2, buffs: [], cooldowns: {}, alive: true },
    ];
    // With only 3 of 4 alive, combo #27 must NOT be eligible
    combo4Units[3].alive = false;
    expect(getEligibleSwornCombos(combo4Units).some((c) => c.comboId === 'Nho môn chi nghệ')).toBe(false);
    // With all 4 alive, combo #27 IS eligible with 4 actorIds and executes cleanly
    combo4Units[3].alive = true;
    const combos4 = getEligibleSwornCombos(combo4Units);
    const nhoMon = combos4.find((c) => c.comboId === 'Nho môn chi nghệ')!;
    expect(nhoMon).toBeDefined();
    expect(nhoMon.actorIds).toHaveLength(4);
    const c4Eng = new CombatEngine({ seed: 77 });
    c4Eng.units = combo4Units;
    c4Eng.phase = 'battle';
    c4Eng.outcome = 'ongoing';
    c4Eng.activeUnitId = 'u1';
    const c4Res = c4Eng.useSwornCombo('u1', nhoMon, 3, 2);
    expect(c4Res.ok).toBe(true);
    expect(c4Res.events.some((e) => e.unitId === 'foe' && e.amount > 0)).toBe(true);
  });

  it('GAP-01: PagodaManager.buildFloorEncounter builds localized title, scaled enemy wave + boss on 5th/10th floor, and buffs', () => {
    const pagodaData = JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'systems', 'pagoda.json'), 'utf8')) as PagodaConfigData;
    const npcsRaw = JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'npcs_full.json'), 'utf8')) as Array<{ uid: number; name: string }>;
    const mgr = new PagodaManager(pagodaData, () => 0.25);
    mgr.startRun(1);

    const f1 = mgr.buildFloorEncounter(1, npcsRaw);
    expect(f1.title).toBe('Thông Thiên Tháp · Tầng 1');
    expect(f1.isBossFloor).toBe(false);
    expect(f1.storyEnemies.length).toBeGreaterThanOrEqual(1);
    expect(f1.storyEnemies.length).toBeLessThanOrEqual(3);
    expect(f1.storyEnemies.every((e) => !e.includes('pagoda_floor_'))).toBe(true);
    expect(f1.scaledEnemies[0].name).not.toMatch(/^pagoda_floor_/);

    const f5 = mgr.buildFloorEncounter(5, npcsRaw);
    expect(f5.title).toBe('Thông Thiên Tháp · Tầng 5');
    expect(f5.isBossFloor).toBe(true);
    expect(f5.scaledEnemies.some((e) => e.isBoss)).toBe(true);
    expect(f5.enemyBuffs.length).toBeGreaterThan(0);

    const f10 = mgr.buildFloorEncounter(10, npcsRaw);
    expect(f10.title).toBe('Thông Thiên Tháp · Tầng 10');
    expect(f10.isBossFloor).toBe(true);
    expect(f10.scaledEnemies[0].hp).toBeGreaterThan(f1.scaledEnemies[0].hp);
  });

  it('R2-1: resolvePassiveKungfuBonuses resolves activeInternalBuffUids & learntBuffUids against real kungfu_full.json and buffs.byUid', () => {
    const internalCount = kungfuRaw.filter((k) => (k.activeInternalBuffUids?.length ?? 0) > 0).length;
    const learntCount = kungfuRaw.filter((k) => (k.learntBuffUids?.length ?? 0) > 0).length;
    expect(internalCount).toBe(110);
    expect(learntCount).toBe(10);

    // Real internal: kf_51434 (Nộ Triều Tâm Pháp, uid 2406: crit +10%, crit_dmg% +25%, dual_strike +5%)
    const noTrieu = resolvePassiveKungfuBonuses(kungfuRaw, ['kf_41410', 'kf_51434'], 'kf_51434');
    expect(noTrieu.critBonus).toBeCloseTo(0.1, 4);
    expect(noTrieu.critMultBonus).toBeCloseTo(0.25, 4);
    expect(noTrieu.dualStrikeChance).toBeCloseTo(0.05, 4);

    // Real internal: kf_51634 (Quai Ly Vô Tương Công, uid 2996: mp_cost% +1)
    const quaiLy = resolvePassiveKungfuBonuses(kungfuRaw, ['kf_51634'], 'kf_51634');
    expect(quaiLy.mpCostPct).toBeCloseTo(1, 4);

    // Real internal: kf_51222 (Hỗn Nguyên Kình, uid 2211: mpCostPct -0.25) & kf_51618 (Nho Thập Tam Kinh, uid 2871: antiCrit 1)
    const honNguyen = resolvePassiveKungfuBonuses(kungfuRaw, ['kf_51222'], 'kf_51222');
    expect(honNguyen.mpCostPct).toBeCloseTo(-0.25, 4);
    const nhoKinh = resolvePassiveKungfuBonuses(kungfuRaw, ['kf_51618'], 'kf_51618');
    expect(nhoKinh.antiCrit).toBe(1);

    // Learnt + internal combined with real buffs.byUid entries (703 reflect, 1307 crit+crit_dmg, plus synthetic flat buff)
    const cache = getCombatCatalogsCache();
    cache.buffs.byUid!['999001'] = {
      uid: 999001,
      name: 'Test Flat & Reflect',
      positive: true,
      rarity: 2,
      tickType: 0,
      lifeTime: 1,
      inst: [{ k: 'atk_flat', v: [18] }, { k: 'def_flat', v: [9] }],
      cont: [{ k: 'reflect', v: [0.15] }],
    };
    try {
      const mockCatalog: KungfuRawEntry[] = [
        { id: 'ext_learnt', name: 'Learnt Passive', category: 'external', rarity: 1, learntBuffUids: [999001] },
        { id: 'int_eq', name: 'Equipped Internal', category: 'internal', rarity: 2, activeInternalBuffUids: [2406, 2211] },
        { id: 'int_unequipped', name: 'Other Internal', category: 'internal', rarity: 2, activeInternalBuffUids: [2996] },
      ];
      const combined = resolvePassiveKungfuBonuses(mockCatalog, ['ext_learnt', 'int_unequipped'], 'int_eq');
      expect(combined.atkFlat).toBe(18);
      expect(combined.defFlat).toBe(9);
      expect(combined.reflectPct).toBeCloseTo(0.15, 4);
      expect(combined.critBonus).toBeCloseTo(0.1, 4);
      expect(combined.critMultBonus).toBeCloseTo(0.25, 4);
      expect(combined.dualStrikeChance).toBeCloseTo(0.05, 4);
      // Unequipped internal's activeInternalBuffUids (2996 mp_cost%: +1) must NOT be applied!
      expect(combined.mpCostPct).toBeCloseTo(-0.25, 4);
    } finally {
      delete cache.buffs.byUid!['999001'];
    }
  });

  it('R2-2: CombatEngine preserves passive unit fields and consumes couldTriggerMegaBlow, spArtsRate, critMultBonus & mpCostPct', () => {
    const megaSkill: SkillDef = {
      id: 'mega_skill',
      name: 'Như Lai Trọng Chưởng',
      type: 'attack',
      desc: '',
      mpCost: 40,
      cooldown: 0,
      range: 1,
      aoe: 0,
      shape: 'single',
      power: 1.0,
      critBonus: 0,
      sfx: '',
      vfx: 'gold',
      anim: 'skill',
      couldTriggerMegaBlow: true,
      spArtsRate: 1.0, // +0.15 crit chance boost
    };
    const normalSkill: SkillDef = {
      ...megaSkill,
      id: 'normal_skill',
      name: 'Bình Thường Chưởng',
      couldTriggerMegaBlow: false,
      spArtsRate: 0,
    };

    const enc: EncounterDef = {
      id: 'mega_test',
      name: 'Kiểm Thử Trọng Kích',
      desc: '',
      rewardExp: 50,
      rewardSilver: 20,
      enemies: [
        {
          id: 'dummy',
          name: 'Mộc Nhân',
          sprite: './assets/sprites/Z103_stand1_01.png',
          maxHp: 2000,
          atk: 10,
          def: 0,
          spd: 10,
          moveRange: 1,
          attackRange: 1,
          gx: 2,
          gy: 2,
          antiCrit: 0,
          reflectPct: 0.1,
          defFlat: 5,
        },
      ],
    };

    // Fixed RNG sequence: 0.5 -> dodge fails (0), variance = 0.5, crit roll = 0.20 (normalSkill critChance=0.14 misses, megaSkill critChance=0.29 hits!)
    const eng = new CombatEngine({ rng: () => 0.2 });
    eng.start(
      enc,
      {
        maxHp: 500,
        maxMp: 200,
        atk: 100,
        def: 10,
        spd: 30,
        atkFlat: 20,
        defFlat: 5,
        critBonus: 0,
        critMultBonus: 0.25,
        dualStrikeChance: 0,
        antiCrit: 1,
        reflectPct: 0,
        mpCostPct: -0.25,
      },
      [],
      true,
    );

    const hero = eng.units.find((u) => u.id === 'hero')!;
    const dummy = eng.units.find((u) => u.id === 'dummy')!;
    dummy.dodgeChance = 0;
    dummy.blockChance = 0;

    // Verify passive fields preserved on hero and enemy
    expect(hero.atkFlat).toBe(20);
    expect(hero.defFlat).toBe(5);
    expect(hero.critMultBonus).toBe(0.25);
    expect(hero.antiCrit).toBe(1);
    expect(hero.mpCostPct).toBe(-0.25);
    expect(dummy.reflectPct).toBe(0.1);
    expect(dummy.defFlat).toBe(5);

    // 1. Normal skill at roll 0.20 -> critChance = 0.14 (does NOT crit)
    const mpBeforeNormal = hero.mp;
    const normRes = eng.useSkill(hero, normalSkill, dummy.gx, dummy.gy);
    expect(normRes.events[0].isCrit).toBe(false);
    // mpCost 40 * (1 - 0.25) = 30
    expect(mpBeforeNormal - hero.mp).toBe(30);

    // 2. MegaBlow skill with spArtsRate=1.0 at roll 0.20 -> critChance = 0.14 + 0.15 = 0.29 (CRITS!)
    // Crit multiplier = 1.48 + 0.25 (critMultBonus) + 0.20 (MegaBlow) = 1.93
    eng.hasActed = false;
    const mpBeforeMega = hero.mp;
    const megaRes = eng.useSkill(hero, megaSkill, dummy.gx, dummy.gy);
    expect(mpBeforeMega - hero.mp).toBe(30);
    const hitEvt = megaRes.events.find((e) => e.unitId === 'dummy')!;
    expect(hitEvt.isCrit).toBe(true);
    expect(hitEvt.amount).toBeGreaterThan(normRes.events[0].amount * 1.7);
    expect(eng.logs[0].includes('⚡ Trọng Kích!') || eng.logs[1].includes('⚡ Trọng Kích!')).toBe(true);
  });

  it('R2-3: CombatEngine sets outcomeHidden = true for hiddenVictoryConds, hiddenLoseConds, and hidden| prefix conditions', () => {
    const baseSetup: BattleSetup = {
      battleId: 'hidden_cond_test',
      mapId: '1100',
      encounter: {
        id: 'hidden_cond_test',
        name: 'Ẩn Điều Kiện',
        desc: '',
        rewardExp: 50,
        rewardSilver: 10,
        couldRetreat: true,
        enemies: [
          { id: 'boss_h', name: 'Thủ Lĩnh Ẩn', sprite: './assets/sprites/Z103_stand1_01.png', maxHp: 50, atk: 10, def: 0, spd: 5, moveRange: 1, attackRange: 1, gx: 2, gy: 2 },
          { id: 'guard_h', name: 'Hộ Vệ', sprite: './assets/sprites/Z103_stand1_01.png', maxHp: 300, atk: 10, def: 0, spd: 5, moveRange: 1, attackRange: 1, gx: 5, gy: 2 },
        ],
      },
      couldRetreat: true,
      minSelect: 1,
      maxMembers: 1,
      forceMembers: ['hero'],
      selectionPool: [
        { id: 'hero', name: 'Thiếu Hiệp', sprite: './assets/sprites/Z100_stand1_01.png', maxHp: 300, maxMp: 100, atk: 120, def: 10, spd: 30, isHero: true, isForced: true },
      ],
      playerFormationSlots: [[1, 2]],
      allies: [],
      allyPositions: [],
      alliesControlable: false,
      obstacles: [],
      victoryConds: ['kill|Thủ Lĩnh Ẩn', 'kill|enemy'],
      hiddenVictoryConds: [0],
      loseConds: ['hidden|flee|ally'],
      expBonus: 50,
      kfExpBonus: 0,
      loots: [],
      randomLoots: [],
      randomLootChance: 0,
    };

    // 1. Trigger hiddenVictoryConds[0] -> outcomeHidden === true
    const e1 = new CombatEngine({ seed: 12 });
    e1.startBattleSetup(baseSetup, { enterFormation: false, ambush: true });
    const h1 = e1.units.find((u) => u.id === 'hero')!;
    const boss1 = e1.units.find((u) => u.id === 'boss_h')!;
    boss1.dodgeChance = 0;
    e1.useSkill(
      h1,
      { id: 'finisher', name: 'Tuyệt Sát', type: 'attack', desc: '', mpCost: 0, cooldown: 0, range: 1, aoe: 0, shape: 'single', power: 2, critBonus: 0, sfx: '', vfx: 'slash', anim: 'attack' },
      boss1.gx,
      boss1.gy,
    );
    expect(e1.outcome).toBe('victory');
    expect(e1.outcomeConditionIndex).toBe(0);
    expect(e1.outcomeHidden).toBe(true);

    // 2. Trigger hidden|flee|ally -> outcomeHidden === true
    const e2 = new CombatEngine({ seed: 13 });
    e2.startBattleSetup(baseSetup, { enterFormation: false, ambush: true });
    const fleeRes = e2.attemptFlee();
    expect(fleeRes.ok).toBe(true);
    expect(e2.outcome).toBe('defeat');
    expect(e2.outcomeConditionIndex).toBe(0);
    expect(e2.outcomeHidden).toBe(true);

    // 3. Trigger hidden|kill|Đồng Hành via hiddenLoseConds -> outcomeHidden === true
    const e3 = new CombatEngine({ seed: 14 });
    e3.startBattleSetup(
      {
        ...baseSetup,
        victoryConds: ['hidden|kill|Thủ Lĩnh Ẩn'],
        hiddenVictoryConds: undefined,
        loseConds: ['kill|Viện trợ'],
        hiddenLoseConds: [0],
        allies: [
          { id: 'npc_aid', name: 'Đồng Hành', sprite: './assets/sprites/Z102_stand1_01.png', maxHp: 100, maxMp: 50, atk: 10, def: 5, spd: 10 },
        ],
        allyPositions: [[1, 1]],
      },
      { enterFormation: false, ambush: true },
    );
    const aid = e3.units.find((u) => u.id === 'npc_aid')!;
    aid.hp = 0;
    aid.alive = false;
    e3.endTurn();
    expect(e3.outcome).toBe('defeat');
    expect(e3.outcomeConditionIndex).toBe(0);
    expect(e3.outcomeHidden).toBe(true);
  });

  it('R2-4: CombatUI.openBattleField applies getHeroPassiveBonuses and Pagoda pagodaOverride scaledEnemies + playerBuffs/enemyBuffs', async () => {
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
        focus: () => {},
      };
      return el;
    };
    for (const [id, tag] of [
      ['combat-overlay', 'div'], ['cbt-title', 'h2'], ['cbt-round', 'span'], ['cbt-turn-strip', 'div'],
      ['cbt-skills', 'div'], ['cbt-log', 'div'], ['cbt-hero-stats', 'div'], ['cbt-result', 'div'],
      ['cbt-result-title', 'h3'], ['cbt-result-sub', 'p'], ['cbt-end-turn', 'button'], ['cbt-mute', 'button'],
    ] as const) {
      const node = makeEl(tag);
      node.id = id;
      byId.set(id, node);
    }
    makeEl('div').appendChild(byId.get('cbt-end-turn')!);
    (byId.get('combat-overlay') as Record<string, unknown>).hidden = true;
    const origDocument = globalThis.document;
    const origWindow = globalThis.window;
    const origFetch = globalThis.fetch;
    (globalThis as Record<string, unknown>).document = {
      head: makeEl('head'),
      getElementById: (id: string) => byId.get(id) ?? null,
      createElement: (tag: string) => makeEl(tag),
    };
    (globalThis as Record<string, unknown>).window = {
      location: { protocol: 'about:' },
      clearInterval: (id: number) => globalThis.clearInterval(id),
      clearTimeout: (id: number) => globalThis.clearTimeout(id),
      setInterval: (fn: () => void, ms: number) => globalThis.setInterval(fn, ms),
      setTimeout: (fn: () => void) => globalThis.setTimeout(fn, 0),
    };
    (globalThis as Record<string, unknown>).fetch = async () => ({ ok: false, json: async () => ({}) }) as Response;
    try {
      const audio = { preload: () => {}, play: () => {}, playUi: () => {}, toggleMute: () => false } as unknown as AudioManager;
      const mockRenderer = { floorOverlayLayer: new Container(), entityLayer: new Container(), overheadLayer: new Container() } as unknown as IsoWorldRenderer;
      const ui = new CombatUI(
        audio,
        () => ({ charId: '100', name: 'Thiếu Hiệp', maxHp: 400, maxMp: 140, atk: 60, def: 15, spd: 25 }),
        () => {},
        () => {},
      );
      ui.setOverlay(new CombatMapOverlay(mockRenderer, { onCellClick: () => {}, onCellHover: () => {} }));
      ui.setAnchorProvider(() => ({ originA: 0, originB: 0, blockedCells: new Set() }));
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
            power: 1.0,
            critBonus: 0,
            sfx: '',
            vfx: 'slash',
            anim: 'attack',
          },
        ],
        [],
      );
      ui.setBattleResourcesProvider({
        getHeroPassiveBonuses: () => ({
          atkFlat: 12,
          defFlat: 6,
          critBonus: 0.1,
          critMultBonus: 0.25,
          dualStrikeChance: 0.05,
          antiCrit: 1,
          reflectPct: 0.1,
          mpCostPct: -0.25,
        }),
      });

      const pagodaData = JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'systems', 'pagoda.json'), 'utf8')) as PagodaConfigData;
      const npcsRaw = JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'npcs_full.json'), 'utf8')) as Array<{ uid: number; name: string }>;
      const mgr = new PagodaManager(pagodaData, () => 0.1);
      mgr.startRun(1);
      const floor5 = mgr.buildFloorEncounter(5, npcsRaw);

      await ui.openBattleField(floor5.battleId, undefined, {
        ambush: true,
        skipFormation: true,
        titleOverride: floor5.title,
        storyEnemies: floor5.storyEnemies,
        pagodaOverride: {
          scaledEnemies: floor5.scaledEnemies,
          playerBuffs: [
            { buffId: 40302, target: 'self', title: 'Công kích tăng lên' },
            { buffId: 40417, target: 'enemy', title: 'Tập khí chậm chạp' },
          ],
          enemyBuffs: [40103], // Bắn Ngược Tổn Thương: reflect 0.1
        },
      });

      const hero = ui.engine.units.find((u) => u.id === 'hero')!;
      expect(hero.atkFlat).toBe(12);
      expect(hero.defFlat).toBe(6);
      expect(hero.critBonus).toBeCloseTo(0.1, 4);
      expect(hero.critMultBonus).toBeCloseTo(0.25, 4);
      expect(hero.dualStrikeChance).toBeCloseTo(0.05, 4);
      expect(hero.antiCrit).toBe(1);
      expect(hero.reflectPct).toBeCloseTo(0.1, 4);
      expect(hero.mpCostPct).toBeCloseTo(-0.25, 4);
      // Player buff 40302 (atk_up +10%) applied to hero
      expect(hero.buffs.some((b) => b.id === 'atk_up')).toBe(true);

      const enemies = ui.engine.units.filter((u) => u.team === 'enemy' && u.alive);
      expect(enemies.length).toBe(floor5.scaledEnemies.length);
      for (let i = 0; i < floor5.scaledEnemies.length; i++) {
        expect(enemies[i].name).toBe(floor5.scaledEnemies[i].name);
        expect(enemies[i].maxHp).toBe(floor5.scaledEnemies[i].hp);
        expect(enemies[i].atk).toBe(floor5.scaledEnemies[i].atk);
        expect(enemies[i].def).toBe(floor5.scaledEnemies[i].def);
        expect(enemies[i].spd).toBe(floor5.scaledEnemies[i].spd);
        // Enemy received both target:'enemy' card (40417 -> spd_down) and enemyBuff 40103 (reflect)
        expect(enemies[i].buffs.some((b) => b.id === 'spd_down')).toBe(true);
        const refBuff = enemies[i].buffs.find((b) => b.id === 'reflect');
        expect(refBuff).toBeDefined();
        expect(refBuff!.value).toBeCloseTo(0.1, 4);
      }

      ui.close();
    } finally {
      (globalThis as Record<string, unknown>).document = origDocument;
      (globalThis as Record<string, unknown>).window = origWindow;
      (globalThis as Record<string, unknown>).fetch = origFetch;
    }
  });
});

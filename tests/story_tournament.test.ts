import { it, expect } from 'vitest';
import { storyTournament } from '../src/systems/tradingSystem';
import configs from '../public/data/systems/competitions.json';
import npcs from '../public/data/npcs_full.json';

const names = new Set(npcs.flatMap(n => [n.name, n.id]));
it('routes verified story brackets through five rounds and a hidden opponent', () => {
  for (const uid of [106, 108, 109]) {
    const cfg = configs.find(c => c.uid === uid)!;
    const manager = storyTournament(configs, cfg.id, name => names.has(name))!;
    for (const opponent of cfg.enemies.slice(0, cfg.maxRound)) {
      expect(manager.session?.currentOpponent).toBe(opponent);
      expect(manager.session?.isHiddenBossRound).toBe(false);
      expect(manager.resolveRoundResult(true).finished).toBe(false);
    }
    expect(manager.session?.currentOpponent).toBe(cfg.hiddenEnemy);
    expect(manager.session?.isHiddenBossRound).toBe(true);
    expect(manager.resolveRoundResult(true).finished).toBe(true);
    expect(storyTournament(configs, cfg.id, name => name !== cfg.hiddenEnemy)).toBeNull();
  }
});

it('resolves localized roster collisions by original character UID and pays placement once', () => {
  const keys = new Set(npcs.flatMap(n => [String(n.uid), n.name, n.id]));
  for (const [uid, first] of [[105, 15001], [107, 20106], [113, 10040]]) {
    const cfg = configs.find(c => c.uid === uid)!;
    const manager = storyTournament(configs, cfg.id, id => keys.has(id))!;
    expect(manager.session?.currentOpponent).toBe(String(first));
    const opponents = new Set();
    for (let i = 0; i < cfg.maxRound; i++) {
      opponents.add(manager.session?.currentOpponent);
      expect(manager.resolveRoundResult(true).finished).toBe(false);
    }
    expect(opponents.size).toBe(cfg.maxRound);
    expect(manager.session?.currentOpponent).toBe(cfg.hiddenEnemy);
    let fame = 0;
    const callbacks = { grantRep: (delta: number) => { fame += delta; } };
    expect(manager.resolveRoundResult(true, callbacks).rankAchieved).toBe(1);
    manager.resolveRoundResult(true, callbacks);
    expect(fame).toBe(cfg.championRepExp);
    expect(storyTournament(configs, cfg.id, id => id !== String(first))).toBeNull();
  }
});

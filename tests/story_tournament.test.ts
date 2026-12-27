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

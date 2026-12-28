import type { CombatUnit, SkillDef } from './types';
import tactics from './npcTactics.json';

// CharacterPoolData.BattleTactics, NpcBattleTactics (dump.cs 666669).
// Only 0 and 1 occur in this extract. Other policies below are web role
// fallbacks, not fabricated personality assignments to catalog NPCs.
export enum Tactic {
  Coward, Aggressive, Defensive, Supportive, Cautiously, Player,
  NormalAttackAssist, Advanced, CounterAttack,
}
const coward = new Set(tactics.coward);
const aggressive = new Set(tactics.aggressive);

export function tacticFor(unit: CombatUnit, uid?: number): Tactic {
  if (unit.team === 'player' && unit.controllable !== false) return Tactic.Player;
  if (uid !== undefined && coward.has(uid)) return Tactic.Coward;
  if (unit.skills?.some(s => s.type === 'heal' && (s.teamTarget || s.aoe > 0))) return Tactic.Supportive;
  if (unit.isSummon) return Tactic.NormalAttackAssist;
  if ((unit.counterBonus ?? 0) > 0) return Tactic.CounterAttack;
  if (unit.skills?.some(s => s.type === 'attack' && s.aoe > 0)) return Tactic.Advanced;
  if (unit.attackRange > 1) return Tactic.Cautiously;
  if (uid !== undefined && aggressive.has(uid)) return Tactic.Aggressive;
  if (unit.shield > 0 || unit.def > unit.atk) return Tactic.Defensive;
  return Tactic.Aggressive;
}

type Cell = [number, number];
const dist = ([x,y]: Cell, u: CombatUnit) => Math.abs(x-u.gx) + Math.abs(y-u.gy);

// Rebuild the distance field on each turn so destroying a blocking object
// immediately opens the approach. Fighters can be jumped over by lightness.
export function approachDistances(target: CombatUnit, blocked: (x:number,y:number) => boolean) {
  const queue = [[target.gx,target.gy,0]];
  const costs = new Map<string,number>();
  for (const [x,y,cost] of queue) {
    const key = x + ',' + y;
    if (costs.has(key) || blocked(x,y)) continue;
    costs.set(key,cost);
    queue.push([x-1,y,cost+1],[x+1,y,cost+1],[x,y-1,cost+1],[x,y+1,cost+1]);
  }
  return ([x,y]: Cell) => costs.get(x + ',' + y) ?? Infinity;
}

export function chooseAttack(
  actor: CombatUnit, tactic: Tactic, targets: CombatUnit[], allies: CombatUnit[],
  positions: Cell[], attacks: SkillDef[],
  behind: (x:number,y:number,target:CombatUnit) => boolean,
  affected: (from:Cell,target:CombatUnit,skill:SkillDef) => Cell[],
) {
  let best: { from: Cell; target: CombatUnit; skill?: SkillDef; score: number } | undefined;
  for (const from of positions) {
    const safeDistance = Math.min(...targets.map(t => dist(from,t)));
    const stationary = actor.gx === from[0] && actor.gy === from[1];
    for (const target of targets) {
      const range = dist(from,target);
      const options: Array<SkillDef | undefined> = attacks.filter(s => range <= Math.max(1,s.range) &&
        (s.shape !== 'line' || affected(from,target,s).length > 0));
      if (!options.length && range <= actor.attackRange) options.push(undefined);
      for (const skill of options) {
        const cells = skill && skill.shape !== 'single' ? affected(from,target,skill) : [[target.gx,target.gy]];
        const hits = targets.filter(t => cells.some(([x,y]) => t.gx===x && t.gy===y)).length;
        const flank = behind(...from,target);
        // Lexicographic priorities expressed as scores only for web AI.
        let score = (skill?.power ?? 1) + hits + (stationary ? 0.1 : 0);
        switch (tactic) {
          case Tactic.Coward: score += safeDistance * 3; break;
          case Tactic.Defensive: score += stationary ? 4 : -range; break;
          case Tactic.Supportive: score += safeDistance; break;
          case Tactic.Cautiously: score += safeDistance * 2 + (flank ? 1 : 0); break;
          case Tactic.NormalAttackAssist:
            score += allies.filter(u => dist([target.gx,target.gy],u)<=u.attackRange).length * 2;
            break;
          case Tactic.Advanced: score += 3 * hits + (flank ? 1 : 0); break;
          case Tactic.CounterAttack: score += targets.filter(t => dist(from,t) === 1).length * 2; break;
          default: score += (flank ? 3.5 : 0) + 1 - target.hp / target.maxHp;
        }
        if (!best || score > best.score) best = { from, target, skill, score };
      }
    }
  }
  return best;
}

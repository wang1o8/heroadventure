type Position = { a: number; b: number };
type Cell = { gx: number; gy: number };

export interface WorldSpawns {
  anchor: { originA: number; originB: number; blockedCells: Set<string> };
  hero: Cell;
  enemies: Cell[];
  allies: Cell[];
}

const key = ({ gx, gy }: Cell) => gx + ',' + gy;
const distance = (a: Cell, b: Cell) => (a.gx - b.gx) ** 2 + (a.gy - b.gy) ** 2;

// Every window contains the hero. Prefer preserving actual world tiles; use the
// closest free connected tile for a distant pursuer or two overlapping sprites.
export function planWorldSpawns(
  player: Position, foes: Position[], allyCount: number, cols: number, rows: number,
  walkable: (a: number, b: number) => boolean,
): WorldSpawns | undefined {
  let best: WorldSpawns | undefined;
  let bestScore = -Infinity;
  for (let x = 0; x < cols; x++) for (let y = 0; y < rows; y++) {
    const originA = Math.round(player.a) - x;
    const originB = Math.round(player.b) - y;
    const cells: Cell[] = [];
    for (let gx = 0; gx < cols; gx++) for (let gy = 0; gy < rows; gy++) {
      if (walkable(originA + gx, originB + gy)) cells.push({ gx, gy });
    }
    if (cells.length < 1 + foes.length + allyCount) continue;
    const desired = { gx:x, gy:y };
    const hero = cells.reduce((a,b) => distance(b,desired) < distance(a,desired) ? b : a);
    const free = new Map(cells.map(c => [key(c), c]));
    const connected = [hero];
    free.delete(key(hero));
    for (const {gx,gy} of connected) {
      for (const [i,j] of [[gx-1,gy],[gx+1,gy],[gx,gy-1],[gx,gy+1]]) {
        const next = free.get(i + ',' + j);
        if (!next) continue;
        connected.push(next);
        free.delete(key(next));
      }
    }
    if (connected.length < 1 + foes.length + allyCount) continue;
    const open = new Map(connected.map(c => [key(c), c]));
    const blockedCells = new Set<string>();
    for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) {
      if (!open.has(i + ',' + j)) blockedCells.add(i + ',' + j);
    }
    open.delete(key(hero));
    function nearest(to: Cell) {
      const cell = [...open.values()].reduce((a,b) => distance(b,to) < distance(a,to) ? b : a);
      open.delete(key(cell));
      return cell;
    }
    const projected = foes.map(p => ({gx:Math.round(p.a) - originA, gy:Math.round(p.b) - originB}));
    const exact = projected.map(c => open.delete(key(c)) ? c : undefined);
    const enemies = projected.map((p,i) => exact[i] ?? nearest(p));
    const allies = Array.from({length: allyCount}, () => nearest(hero));
    const displacement = enemies.reduce((sum,e,i) => sum + distance(e,projected[i]), 0);
    const score = connected.length - 1000 * distance(hero,desired) - 40 * displacement
      - distance(hero, {gx:(cols-1)/2,gy:(rows-1)/2}) / 10;
    if (score > bestScore) {
      best = {anchor:{originA,originB,blockedCells},hero,enemies,allies};
      bestScore = score;
    }
  }
  return best;
}

import type { GridPoint } from '../types';
import { CollisionGrid } from './collision';
import { cellKey } from './isoMath';

interface HeapNode {
  a: number;
  b: number;
  key: number;
  g: number;
  f: number;
}

const DIRS: ReadonlyArray<readonly [number, number, number]> = [
  [1, 0, 1],
  [-1, 0, 1],
  [0, 1, 1],
  [0, -1, 1],
  [1, 1, Math.SQRT2],
  [1, -1, Math.SQRT2],
  [-1, 1, Math.SQRT2],
  [-1, -1, Math.SQRT2],
];

class MinHeap {
  private readonly items: HeapNode[] = [];

  get size(): number {
    return this.items.length;
  }

  push(node: HeapNode): void {
    this.items.push(node);
    this.bubbleUp(this.items.length - 1);
  }

  pop(): HeapNode | undefined {
    if (this.items.length === 0) return undefined;
    const top = this.items[0];
    const last = this.items.pop()!;
    if (this.items.length > 0) {
      this.items[0] = last;
      this.bubbleDown(0);
    }
    return top;
  }

  private bubbleUp(idx: number): void {
    let i = idx;
    while (i > 0) {
      const parent = (i - 1) >> 1;
      if (this.items[i].f >= this.items[parent].f) break;
      const tmp = this.items[i];
      this.items[i] = this.items[parent];
      this.items[parent] = tmp;
      i = parent;
    }
  }

  private bubbleDown(idx: number): void {
    let i = idx;
    const n = this.items.length;
    while (true) {
      const left = i * 2 + 1;
      const right = left + 1;
      let smallest = i;
      if (left < n && this.items[left].f < this.items[smallest].f) smallest = left;
      if (right < n && this.items[right].f < this.items[smallest].f) smallest = right;
      if (smallest === i) break;
      const tmp = this.items[i];
      this.items[i] = this.items[smallest];
      this.items[smallest] = tmp;
      i = smallest;
    }
  }
}

function heuristic(a1: number, b1: number, a2: number, b2: number): number {
  const dx = Math.abs(a1 - a2);
  const dy = Math.abs(b1 - b2);
  return dx + dy + (Math.SQRT2 - 2) * Math.min(dx, dy);
}

/**
 * 8-directional A* pathfinding on the isometric tile grid with diagonal corner-cut protection.
 */
export function findPath(
  collision: CollisionGrid,
  startA: number,
  startB: number,
  goalA: number,
  goalB: number,
  ghost = false,
  maxIterations?: number,
): GridPoint[] {
  const iterBudget =
    maxIterations ?? Math.max(8000, Math.min(50000, collision.ground.size * 2));
  const sa = Math.round(startA);
  const sb = Math.round(startB);
  let ga = Math.round(goalA);
  let gb = Math.round(goalB);

  if (sa === ga && sb === gb) return [];

  if (!ghost && !collision.isCellWalkable(ga, gb)) {
    // Try snapping destination to closest walkable tile within small radius
    const snapped = findNearbyWalkable(collision, ga, gb, 4);
    if (!snapped) return [];
    [ga, gb] = snapped;
    if (sa === ga && sb === gb) return [];
  }

  const startKey = cellKey(sa, sb);
  const goalKey = cellKey(ga, gb);

  const open = new MinHeap();
  const gScore = new Map<number, number>();
  const cameFrom = new Map<number, [number, number]>();
  const closed = new Set<number>();

  gScore.set(startKey, 0);
  open.push({
    a: sa,
    b: sb,
    key: startKey,
    g: 0,
    f: heuristic(sa, sb, ga, gb),
  });

  let iter = 0;
  let found = false;

  while (open.size > 0 && iter++ < iterBudget) {
    const cur = open.pop()!;
    if (cur.key === goalKey) {
      found = true;
      break;
    }
    if (closed.has(cur.key)) continue;
    closed.add(cur.key);

    for (let i = 0; i < DIRS.length; i++) {
      const [da, db, cost] = DIRS[i];
      const na = cur.a + da;
      const nb = cur.b + db;
      const nk = cellKey(na, nb);
      if (closed.has(nk)) continue;
      if (!collision.isCellWalkable(na, nb, ghost)) continue;

      // Prevent squeezing diagonally between two blocked tiles
      if (da !== 0 && db !== 0 && !ghost) {
        if (!collision.isCellWalkable(cur.a + da, cur.b) || !collision.isCellWalkable(cur.a, cur.b + db)) {
          continue;
        }
      }

      const tentativeG = cur.g + cost;
      const prevG = gScore.get(nk);
      if (prevG === undefined || tentativeG < prevG) {
        gScore.set(nk, tentativeG);
        cameFrom.set(nk, [cur.a, cur.b]);
        open.push({
          a: na,
          b: nb,
          key: nk,
          g: tentativeG,
          f: tentativeG + heuristic(na, nb, ga, gb),
        });
      }
    }
  }

  if (!found) return [];

  const path: GridPoint[] = [];
  let ca = ga;
  let cb = gb;
  while (cellKey(ca, cb) !== startKey) {
    path.push({ a: ca, b: cb });
    const prev = cameFrom.get(cellKey(ca, cb));
    if (!prev) break;
    ca = prev[0];
    cb = prev[1];
  }
  path.reverse();
  return path;
}

function findNearbyWalkable(
  collision: CollisionGrid,
  ga: number,
  gb: number,
  radius: number,
): [number, number] | null {
  let best: [number, number] | null = null;
  let bestDist = Infinity;
  for (let da = -radius; da <= radius; da++) {
    for (let db = -radius; db <= radius; db++) {
      const na = ga + da;
      const nb = gb + db;
      if (collision.isCellWalkable(na, nb)) {
        const d = da * da + db * db;
        if (d < bestDist) {
          bestDist = d;
          best = [na, nb];
        }
      }
    }
  }
  return best;
}

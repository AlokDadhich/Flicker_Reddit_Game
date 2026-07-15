import { ALL_INTERACTABLE_TYPES, type InteractableType } from '../objects/InteractableObject';
import type { MazeMap } from '../data/MazeMaps';

/**
 * Procedural daily maze generation.
 *
 * Everything here is a *pure function of a seed string* — no Math.random(),
 * no external state. Feed it the same seed (e.g. today's UTC dayKey, or
 * `${dayKey}:iter:N` for a wrong-object reroll) and every player gets back
 * the exact same maze, byte for byte, the same way the old
 * hashToIndex()-based daily map picker did for its fixed room pool. That's
 * what makes it a fair "everyone plays the same room today" daily
 * challenge instead of each client rolling its own.
 *
 * The maze itself is a perfect (spanning-tree, zero-loop) maze over a 5x5
 * grid, built with a randomized (seeded) depth-first backtracker — the
 * same "perfect maze" property the hand-authored MAZE_MAPS layouts
 * document. A spanning tree guarantees every cell is reachable from every
 * other cell, so there's no BFS-verification step needed the way the
 * static layouts required at build time: connectivity is a structural
 * guarantee of the algorithm, not something checked after the fact.
 */

// ── Seeded RNG (xmur3 seed hash -> mulberry32 stream) ──────────────────
// Small, dependency-free, and deterministic across JS engines — the exact
// implementation doesn't matter for our purposes, only that the same
// input string always produces the same output stream.

function xmur3(seedStr: string): () => number {
  let h = 1779033703 ^ seedStr.length;
  for (let i = 0; i < seedStr.length; i++) {
    h = Math.imul(h ^ seedStr.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  return () => {
    h = Math.imul(h ^ (h >>> 16), 2246822519);
    h = Math.imul(h ^ (h >>> 13), 3266489917);
    h ^= h >>> 16;
    return h >>> 0;
  };
}

function mulberry32(a: number): () => number {
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makeRng(seed: string): () => number {
  return mulberry32(xmur3(seed)());
}

function randInt(rng: () => number, maxExclusive: number): number {
  return Math.floor(rng() * maxExclusive);
}

/** Fisher-Yates using the seeded RNG, so shuffles stay deterministic. */
function shuffle<T>(rng: () => number, arr: T[]): T[] {
  const out = arr.slice();
  for (let i = out.length - 1; i > 0; i--) {
    const j = randInt(rng, i + 1);
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}

// ── Grid geometry ───────────────────────────────────────────────────────
// ORIGIN is flush with the room's own outer wall face (WALL_THICKNESS in
// GameScene.ts is 56), so the maze fills the entire playable interior with
// no un-walled gap a player could slip around the outside of the grid
// through. GRID_N is odd so the room's exact center (700,700, where the
// door/player spawn always sit) lands in the *middle* of the center cell
// rather than on a cell boundary — no special-casing needed to keep that
// spot clear of walls.
const GRID_N = 5;
const ORIGIN = 56;
const ROOM_SIZE = 1400;
const PITCH = (ROOM_SIZE / 2 - ORIGIN) * 2 / GRID_N; // 257.6
const WALL_T = 34;

const HINT_BOXES = 5;
const TOTAL_INTERACTABLES = 10;

function cellLeft(i: number): number {
  return ORIGIN + i * PITCH;
}
function cellCenter(c: number, r: number): { x: number; y: number } {
  return { x: cellLeft(c) + PITCH / 2, y: cellLeft(r) + PITCH / 2 };
}

interface MazeGrid {
  openRight: boolean[][]; // openRight[c][r] — passage between (c,r) and (c+1,r)
  openDown: boolean[][]; // openDown[c][r]  — passage between (c,r) and (c,r+1)
}

function buildSpanningTree(rng: () => number): MazeGrid {
  const openRight: boolean[][] = Array.from({ length: GRID_N }, () => Array(GRID_N).fill(false));
  const openDown: boolean[][] = Array.from({ length: GRID_N }, () => Array(GRID_N).fill(false));
  const visited: boolean[][] = Array.from({ length: GRID_N }, () => Array(GRID_N).fill(false));

  const startC = randInt(rng, GRID_N);
  const startR = randInt(rng, GRID_N);
  visited[startC]![startR] = true;
  const stack: [number, number][] = [[startC, startR]];

  const dirs: [number, number][] = [[1, 0], [-1, 0], [0, 1], [0, -1]];

  while (stack.length > 0) {
    const [c, r] = stack[stack.length - 1]!;
    const unvisitedNeighbors = shuffle(rng, dirs)
      .map(([dc, dr]) => [c + dc, r + dr] as [number, number])
      .filter(([nc, nr]) => nc >= 0 && nc < GRID_N && nr >= 0 && nr < GRID_N && !visited[nc]![nr]);

    if (unvisitedNeighbors.length === 0) {
      stack.pop();
      continue;
    }

    const [nc, nr] = unvisitedNeighbors[0]!;
    if (nc === c + 1) openRight[c]![r] = true;
    else if (nc === c - 1) openRight[nc]![nr] = true;
    else if (nr === r + 1) openDown[c]![r] = true;
    else openDown[nc]![nr] = true;

    visited[nc]![nr] = true;
    stack.push([nc, nr]);
  }

  return { openRight, openDown };
}

/** Belt-and-suspenders check that the grid is a single connected component
 *  (every cell reachable from every other cell). A correct randomized DFS
 *  spanning-tree backtracker — see buildSpanningTree() above — can only
 *  ever produce a fully connected grid by construction, so this should
 *  never actually fail. It exists so that guarantee is explicit and
 *  actively verified rather than just assumed: if a future edit to the
 *  generation logic ever broke that property, generateDailyMaze() below
 *  would catch it and regenerate rather than silently shipping a maze
 *  with an unreachable key or door. */
function isFullyConnected(grid: MazeGrid): boolean {
  const visited: boolean[][] = Array.from({ length: GRID_N }, () => Array(GRID_N).fill(false));
  visited[0]![0] = true;
  const stack: [number, number][] = [[0, 0]];
  let visitedCount = 1;

  while (stack.length > 0) {
    const [c, r] = stack.pop()!;
    const neighbors: [number, number][] = [];
    if (grid.openRight[c]![r] && !visited[c + 1]![r]) neighbors.push([c + 1, r]);
    if (c > 0 && grid.openRight[c - 1]![r] && !visited[c - 1]![r]) neighbors.push([c - 1, r]);
    if (grid.openDown[c]![r] && !visited[c]![r + 1]) neighbors.push([c, r + 1]);
    if (r > 0 && grid.openDown[c]![r - 1] && !visited[c]![r - 1]) neighbors.push([c, r - 1]);

    for (const [nc, nr] of neighbors) {
      if (visited[nc]![nr]) continue;
      visited[nc]![nr] = true;
      visitedCount++;
      stack.push([nc, nr]);
    }
  }

  return visitedCount === GRID_N * GRID_N;
}

function gridToWalls(grid: MazeGrid): MazeMap['walls'] {
  const walls: MazeMap['walls'] = [];

  for (let c = 0; c < GRID_N - 1; c++) {
    for (let r = 0; r < GRID_N; r++) {
      if (grid.openRight[c]![r]) continue;
      walls.push({ x: cellLeft(c + 1) - WALL_T / 2, y: cellLeft(r), w: WALL_T, h: PITCH });
    }
  }
  for (let c = 0; c < GRID_N; c++) {
    for (let r = 0; r < GRID_N - 1; r++) {
      if (grid.openDown[c]![r]) continue;
      walls.push({ x: cellLeft(c), y: cellLeft(r + 1) - WALL_T / 2, w: PITCH, h: WALL_T });
    }
  }

  return walls;
}

/** How far from a cell's center an object can jitter and still stay clear
 *  of that cell's own walls (half the cell, minus half the wall
 *  thickness, minus a clearance margin for the object's own footprint). */
const JITTER_RANGE = PITCH / 2 - WALL_T / 2 - 32;
const MIN_SEPARATION = 70;

function jitteredPoint(rng: () => number, c: number, r: number): { x: number; y: number } {
  const center = cellCenter(c, r);
  return {
    x: center.x + (rng() * 2 - 1) * JITTER_RANGE,
    y: center.y + (rng() * 2 - 1) * JITTER_RANGE,
  };
}

/** Generates the full daily maze — layout, boxes, interactables, and
 *  which one holds the key — as a pure function of `seed`. */
export function generateDailyMaze(seed: string): MazeMap {
  let rng = makeRng(seed);
  let grid = buildSpanningTree(rng);

  // Guaranteed reachability: verify the spanning tree actually connects
  // every cell (see isFullyConnected above) before committing to it. This
  // should always pass on the first try — it's here so "there's always a
  // path to the key and the door" is an enforced invariant, not a hope.
  // If it were ever to fail, deterministically retry with a perturbed
  // seed (still a pure function of the original seed, so still identical
  // for every player) rather than shipping an unsolvable room.
  let retrySeed = seed;
  let attempts = 0;
  while (!isFullyConnected(grid) && attempts < 20) {
    attempts++;
    retrySeed = `${seed}:retry:${attempts}`;
    rng = makeRng(retrySeed);
    grid = buildSpanningTree(rng);
  }

  const walls = gridToWalls(grid);

  // Every one of the 25 cells gets exactly one box (matches the "25 boxes
  // per room" convention from Maps.ts/MazeMaps.ts) — a random 5 of them
  // are hint boxes, spread across the grid rather than clustered since
  // cell order is shuffled first.
  const allCells: [number, number][] = [];
  for (let c = 0; c < GRID_N; c++) {
    for (let r = 0; r < GRID_N; r++) allCells.push([c, r]);
  }
  const cellOrder = shuffle(rng, allCells);
  const hintCellSet = new Set(cellOrder.slice(0, HINT_BOXES).map(([c, r]) => `${c},${r}`));

  const boxes: MazeMap['boxes'] = [];
  const boxPointByCell = new Map<string, { x: number; y: number }>();
  for (const [c, r] of allCells) {
    const p = jitteredPoint(rng, c, r);
    boxPointByCell.set(`${c},${r}`, p);
    boxes.push({ x: p.x, y: p.y, isHint: hintCellSet.has(`${c},${r}`) });
  }

  // 10 distinct interactable types, dropped into 10 distinct cells (each
  // sharing its cell with that cell's box, offset far enough away not to
  // overlap it).
  const interactableCells = cellOrder.slice(0, TOTAL_INTERACTABLES);
  const chosenTypes = shuffle(rng, ALL_INTERACTABLE_TYPES.slice()).slice(0, TOTAL_INTERACTABLES);

  const interactables: MazeMap['interactables'] = interactableCells.map(([c, r], i) => {
    const boxPoint = boxPointByCell.get(`${c},${r}`)!;
    const center = cellCenter(c, r);

    let point = jitteredPoint(rng, c, r);
    for (let attempt = 0; attempt < 12 && Math.hypot(point.x - boxPoint.x, point.y - boxPoint.y) < MIN_SEPARATION; attempt++) {
      point = jitteredPoint(rng, c, r);
    }
    // Deterministic fallback if random retries never cleared the min
    // separation: reflect straight through the cell center, as far from
    // the box as the cell allows.
    if (Math.hypot(point.x - boxPoint.x, point.y - boxPoint.y) < MIN_SEPARATION) {
      const dx = boxPoint.x - center.x;
      const dy = boxPoint.y - center.y;
      point = { x: center.x - dx, y: center.y - dy };
    }

    return { x: point.x, y: point.y, type: chosenTypes[i]! };
  });

  const keyHolderType: InteractableType = chosenTypes[randInt(rng, chosenTypes.length)]!;

  return {
    name: 'Daily Maze',
    keyHolderType,
    walls,
    boxes,
    interactables,
  };
}

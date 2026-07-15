import type { GameMode } from '../../shared/api';

/**
 * Freestyle and Maze used to give the exact same 25 boxes / 10 objects /
 * 5 hints every single run, win or lose — no sense of "getting harder" or
 * "getting better at this" over repeated plays.
 *
 * This tracks how many times the player has escaped each mode (persisted
 * in localStorage, so it survives reloads) and derives a small difficulty
 * tier from that streak. Box/object counts stay fixed per map layout (the
 * maps themselves are hand-authored, fixed-content data files — adding
 * more objects would mean redesigning every layout), but each tier:
 *   - reduces how many of the 5 hint boxes actually carry a clue, down to
 *     a floor of 2, so later wins lean more on memory/search than on
 *     reading every hint
 *   - shrinks the player's light radius slightly, down to a floor, so the
 *     room reveals less at once
 *   - tightens a displayed "par" time goal, giving something concrete to
 *     chase beyond just "escape"
 *
 * Only applies to 'freestyle' and 'maze' — Daily Challenge stays the same
 * for everyone on a given day regardless of any one player's streak, and
 * Daily isn't in scope here.
 */

const STORAGE_PREFIX = 'daily-maze-wins:';
const MAX_TIER = 4;

const BASE_HINT_COUNT = 5;
const MIN_HINT_COUNT = 2;

const BASE_VISION_RADIUS = 210;
const MIN_VISION_RADIUS = 150;
const VISION_STEP = 15;

const BASE_PAR_MS = 45_000;
const MIN_PAR_MS = 20_000;
const PAR_STEP_MS = 4_000;

export interface DifficultySettings {
  tier: number;
  activeHintCount: number;
  visionRadius: number;
  parMs: number;
}

function loadWinCount(mode: GameMode): number {
  try {
    const raw = window.localStorage.getItem(STORAGE_PREFIX + mode);
    const n = raw ? parseInt(raw, 10) : 0;
    return Number.isFinite(n) && n > 0 ? n : 0;
  } catch {
    // Some webview sandboxes block localStorage entirely — fall back to
    // "no streak yet" rather than throwing.
    return 0;
  }
}

function saveWinCount(mode: GameMode, count: number): void {
  try {
    window.localStorage.setItem(STORAGE_PREFIX + mode, String(count));
  } catch {
    // Ignore — worst case the streak just doesn't survive a reload.
  }
}

export class DifficultyManager {
  /** Only Freestyle and Maze ramp in difficulty. */
  private static rampsFor(mode: GameMode): boolean {
    return mode === 'freestyle' || mode === 'maze';
  }

  /** Current settings for this mode, based on wins recorded so far. */
  static current(mode: GameMode): DifficultySettings {
    if (!DifficultyManager.rampsFor(mode)) {
      return { tier: 0, activeHintCount: BASE_HINT_COUNT, visionRadius: BASE_VISION_RADIUS, parMs: BASE_PAR_MS };
    }
    const tier = Math.min(loadWinCount(mode), MAX_TIER);
    return {
      tier,
      activeHintCount: Math.max(MIN_HINT_COUNT, BASE_HINT_COUNT - tier),
      visionRadius: Math.max(MIN_VISION_RADIUS, BASE_VISION_RADIUS - tier * VISION_STEP),
      parMs: Math.max(MIN_PAR_MS, BASE_PAR_MS - tier * PAR_STEP_MS),
    };
  }

  /** Call once when a run is actually escaped — bumps the streak so the
   *  *next* run in this mode is a notch harder. Losing or quitting a run
   *  never lowers the streak; only escaping raises it. */
  static recordWin(mode: GameMode): void {
    if (!DifficultyManager.rampsFor(mode)) return;
    const next = Math.min(loadWinCount(mode) + 1, MAX_TIER);
    saveWinCount(mode, next);
  }
}

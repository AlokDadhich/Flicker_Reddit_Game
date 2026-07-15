import type {
  DailyMapResponse,
  GameMode,
  LeaderboardResponse,
  ShareVictoryResponse,
  SubmitScoreResponse,
} from '../../shared/api';

/** Fetches the current top times + the caller's own best (if any). Never
 *  throws — returns null on any network/server failure so callers can treat
 *  the leaderboard as best-effort.
 *  mode defaults to 'freestyle' to match the original per-post board.
 *  dayKey only matters for mode 'daily' — omit it to get "today" as
 *  computed by the server. */
export async function fetchLeaderboard(
  mode: GameMode = 'freestyle',
  dayKey?: string
): Promise<LeaderboardResponse | null> {
  try {
    const params = new URLSearchParams({ mode });
    if (dayKey) params.set('dayKey', dayKey);
    const res = await fetch(`/api/leaderboard?${params.toString()}`);
    if (!res.ok) {
      const body = await res.text().catch(() => '');
      console.error(`Leaderboard fetch failed (${res.status}):`, body);
      return null;
    }
    return (await res.json()) as LeaderboardResponse;
  } catch (error) {
    console.error('Leaderboard fetch threw:', error);
    return null;
  }
}

/** Submits a completed run's time (in ms). The server only keeps it if it
 *  beats the player's own previous best. Never throws.
 *  For mode 'daily', pass the dayKey that was locked in at run-start (from
 *  fetchDailyMap) — not one recomputed at submit time — so a run that
 *  crosses UTC midnight still scores against the room it was actually
 *  played on. */
export async function submitScore(
  timeMs: number,
  mode: GameMode = 'freestyle',
  dayKey?: string
): Promise<SubmitScoreResponse | null> {
  try {
    const res = await fetch('/api/leaderboard/submit', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ timeMs, mode, dayKey }),
    });
    if (!res.ok) return null;
    return (await res.json()) as SubmitScoreResponse;
  } catch {
    return null;
  }
}

/** Read-only status check — does NOT mark an attempt. Use this to decide
 *  what the Daily Challenge button should say/do; use startDailyChallenge()
 *  for the actual button click. */
export async function fetchDailyMap(): Promise<DailyMapResponse | null> {
  try {
    const res = await fetch('/api/daily-map');
    if (!res.ok) return null;
    return (await res.json()) as DailyMapResponse;
  } catch {
    return null;
  }
}

export type StartDailyResult =
  | { ok: true; mapIndex: number; dayKey: string }
  | { ok: false; alreadyPlayed: boolean };

/** Marks today's attempt as used and returns the map to play. Only call
 *  this from an actual "Daily Challenge" button click — never on page
 *  load — or a mere visit to the Home screen would burn the player's one
 *  shot for the day. */
export async function startDailyChallenge(): Promise<StartDailyResult> {
  try {
    const res = await fetch('/api/daily-map/start', { method: 'POST' });
    if (res.status === 409) return { ok: false, alreadyPlayed: true };
    if (!res.ok) return { ok: false, alreadyPlayed: false };
    const data = (await res.json()) as DailyMapResponse;
    return { ok: true, mapIndex: data.mapIndex, dayKey: data.dayKey };
  } catch {
    return { ok: false, alreadyPlayed: false };
  }
}

/** Posts the player's own already-submitted best time (for this mode/day)
 *  as a comment on the post. Never throws — returns a failure result on
 *  any network/server error so the caller can show a friendly message
 *  instead of silently doing nothing. */
export async function shareVictory(mode: GameMode, dayKey?: string): Promise<ShareVictoryResponse> {
  try {
    const res = await fetch('/api/leaderboard/share', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mode, dayKey }),
    });
    const data = (await res.json().catch(() => null)) as ShareVictoryResponse | null;
    if (data) return data;
    return { type: 'shareVictory', ok: false, message: 'Failed to share your result.' };
  } catch {
    return { type: 'shareVictory', ok: false, message: 'Failed to share your result.' };
  }
}

export function formatTime(ms: number): string {
  return `${(ms / 1000).toFixed(2)}s`;
}

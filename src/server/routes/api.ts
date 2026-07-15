import { Hono } from 'hono';
import { context, redis, reddit } from '@devvit/web/server';
import type {
  DailyMapResponse,
  DecrementResponse,
  GameMode,
  IncrementResponse,
  InitResponse,
  LeaderboardEntry,
  LeaderboardResponse,
  ShareVictoryResponse,
  SubmitScoreResponse,
} from '../../shared/api';
import { FREESTYLE_MAP_COUNT } from '../../shared/constants';

type ErrorResponse = {
  status: 'error';
  message: string;
};

export const api = new Hono();

// Freestyle: one leaderboard per post (unchanged from before).
// Daily: one GLOBAL leaderboard per UTC day — deliberately NOT scoped to
// postId, so everyone racing that day's room (across any post) is on the
// same board, matching "one global daily challenge" rather than
// "one challenge per post."
// Maze: one leaderboard per post, kept separate from Freestyle's so a
// walled run never gets compared against an open-room time.
const TOP_N = 10;

function leaderboardKey(postId: string, mode: GameMode, dayKey?: string): string {
  if (mode === 'daily') return `leaderboard:daily:${dayKey ?? getUtcDayKey()}`;
  if (mode === 'maze') return `leaderboard:${postId}:maze`;
  return `leaderboard:${postId}`;
}

function getUtcDayKey(d: Date = new Date()): string {
  return d.toISOString().slice(0, 10); // YYYY-MM-DD
}

function isGameMode(value: unknown): value is GameMode {
  return value === 'freestyle' || value === 'daily' || value === 'maze';
}

// ── Daily map: PURE function of the UTC date — no server state at all ──
//
// This is deliberately stateless. A shuffle-bag stored in Redis was tried
// first but depends on that state actually persisting correctly between
// requests; if it doesn't (or two requests race the rollover in a way the
// transaction doesn't catch), the map silently drifts and stops being "the
// same for everyone," which defeats the entire point of a daily challenge.
// Hashing the date string itself has no state to get out of sync — the
// same UTC date always maps to the same index, for every player, on every
// login, forever. The trade-off is it can't guarantee "no repeat until
// all N have been used" the way a shuffle-bag could — but a correct,
// always-identical map matters far more than avoiding an occasional repeat.
function hashToIndex(input: string, mod: number): number {
  let hash = 0;
  for (let i = 0; i < input.length; i++) {
    hash = (hash * 31 + input.charCodeAt(i)) | 0;
  }
  return Math.abs(hash) % mod;
}

// Legacy — the client no longer uses this index to pick the Daily room
// (it generates its own procedural maze straight from dayKey; see
// src/client/generation/DailyMazeGenerator.ts). Kept so the response
// shape doesn't change for any client still expecting the field.
function getDailyMapIndex(dayKey: string): number {
  return hashToIndex(dayKey, FREESTYLE_MAP_COUNT);
}

// ── Daily attempts: one play per UTC day per player ──
//
// Plain get/set/expire (not Set commands, which this Redis client doesn't
// expose) — one key per player per day, expiring after 2 days so we're not
// accumulating keys forever.

function dailyAttemptKey(username: string, dayKey: string): string {
  return `daily-attempt:${dayKey}:${username}`;
}

const TWO_DAYS_SECONDS = 60 * 60 * 24 * 2;

async function hasAttemptedDaily(username: string, dayKey: string): Promise<boolean> {
  const v = await redis.get(dailyAttemptKey(username, dayKey));
  return v !== undefined;
}

async function markDailyAttempted(username: string, dayKey: string): Promise<void> {
  const key = dailyAttemptKey(username, dayKey);
  await redis.set(key, '1');
  await redis.expire(key, TWO_DAYS_SECONDS);
}

/** Ascending order (lowest time first) is exactly what we want: fastest
 *  escape ranks #1. */
async function getTopEntries(
  postId: string,
  mode: GameMode,
  dayKey: string | undefined,
  count: number
): Promise<LeaderboardEntry[]> {
  const rows = await redis.zRange(leaderboardKey(postId, mode, dayKey), 0, count - 1);
  return rows.map((row, i) => ({ username: row.member, timeMs: row.score, rank: i + 1 }));
}

api.get('/init', async (c) => {
  const { postId } = context;

  if (!postId) {
    console.error('API Init Error: postId not found in devvit context');
    return c.json<ErrorResponse>(
      {
        status: 'error',
        message: 'postId is required but missing from context',
      },
      400
    );
  }

  try {
    const [count, username] = await Promise.all([
      redis.get('count'),
      reddit.getCurrentUsername(),
    ]);

    return c.json<InitResponse>({
      type: 'init',
      postId: postId,
      count: count ? parseInt(count) : 0,
      username: username ?? 'anonymous',
    });
  } catch (error) {
    console.error(`API Init Error for post ${postId}:`, error);
    let errorMessage = 'Unknown error during initialization';
    if (error instanceof Error) {
      errorMessage = `Initialization failed: ${error.message}`;
    }
    return c.json<ErrorResponse>(
      { status: 'error', message: errorMessage },
      400
    );
  }
});

api.get('/daily-map', async (c) => {
  try {
    const dayKey = getUtcDayKey();
    const mapIndex = getDailyMapIndex(dayKey);

    let alreadyAttempted = false;
    try {
      const username = await reddit.getCurrentUsername();
      if (username) alreadyAttempted = await hasAttemptedDaily(username, dayKey);
    } catch (error) {
      console.error('API Daily Map: could not resolve username for attempt check:', error);
    }

    return c.json<DailyMapResponse>({ type: 'dailyMap', mapIndex, dayKey, alreadyAttempted });
  } catch (error) {
    console.error('API Daily Map Error:', error);
    const message = error instanceof Error ? error.message : 'Failed to load daily map';
    return c.json<ErrorResponse>({ status: 'error', message }, 400);
  }
});

// Marks today's attempt as used, then hands back the same map info. Called
// only when the player actually taps "Daily Challenge" — never on a plain
// status check — so viewing the Home screen doesn't burn their one shot.
api.post('/daily-map/start', async (c) => {
  try {
    const dayKey = getUtcDayKey();
    const mapIndex = getDailyMapIndex(dayKey);

    const username = await reddit.getCurrentUsername();
    if (!username) {
      return c.json<ErrorResponse>({ status: 'error', message: 'Could not resolve username' }, 400);
    }

    if (await hasAttemptedDaily(username, dayKey)) {
      return c.json<ErrorResponse>(
        { status: 'error', message: "You've already played today's challenge — come back tomorrow." },
        409
      );
    }

    await markDailyAttempted(username, dayKey);
    return c.json<DailyMapResponse>({ type: 'dailyMap', mapIndex, dayKey, alreadyAttempted: true });
  } catch (error) {
    console.error('API Daily Map Start Error:', error);
    const message = error instanceof Error ? error.message : 'Failed to start daily challenge';
    return c.json<ErrorResponse>({ status: 'error', message }, 400);
  }
});

api.post('/increment', async (c) => {
  const { postId } = context;
  if (!postId) {
    return c.json<ErrorResponse>(
      {
        status: 'error',
        message: 'postId is required',
      },
      400
    );
  }

  const count = await redis.incrBy('count', 1);
  return c.json<IncrementResponse>({
    count,
    postId,
    type: 'increment',
  });
});

api.post('/decrement', async (c) => {
  const { postId } = context;
  if (!postId) {
    return c.json<ErrorResponse>(
      {
        status: 'error',
        message: 'postId is required',
      },
      400
    );
  }

  const count = await redis.incrBy('count', -1);
  return c.json<DecrementResponse>({
    count,
    postId,
    type: 'decrement',
  });
});

api.get('/leaderboard', async (c) => {
  const { postId } = context;
  if (!postId) {
    return c.json<ErrorResponse>(
      { status: 'error', message: 'postId is required' },
      400
    );
  }

  const modeParam = c.req.query('mode');
  const mode: GameMode = isGameMode(modeParam) ? modeParam : 'freestyle';
  const dayKey = mode === 'daily' ? (c.req.query('dayKey') ?? getUtcDayKey()) : undefined;

  // Resolving the current username is best-effort — if it fails (e.g. no
  // logged-in user in this context) we still want the top times to load.
  let username: string | undefined;
  try {
    username = (await reddit.getCurrentUsername()) ?? undefined;
  } catch (error) {
    console.error(`API Leaderboard: could not resolve username for post ${postId}:`, error);
  }

  try {
    const key = leaderboardKey(postId, mode, dayKey);

    const [top, myScore, myRank] = await Promise.all([
      getTopEntries(postId, mode, dayKey, TOP_N),
      username ? redis.zScore(key, username) : Promise.resolve(undefined),
      username ? redis.zRank(key, username) : Promise.resolve(undefined),
    ]);

    const me: LeaderboardEntry | undefined =
      username && myScore !== undefined && myRank !== undefined
        ? { username, timeMs: myScore, rank: myRank + 1 }
        : undefined;

    return c.json<LeaderboardResponse>({ type: 'leaderboard', postId, mode, dayKey, top, me });
  } catch (error) {
    console.error(`API Leaderboard Error for post ${postId}:`, error);
    const message = error instanceof Error ? error.message : 'Failed to load leaderboard';
    return c.json<ErrorResponse>(
      { status: 'error', message },
      400
    );
  }
});

// Lets a player post their own best time for a mode as a comment on the
// post — e.g. "Share your Daily Challenge victory". The time is always
// re-read from the leaderboard itself (never taken from the request body),
// so this can't be used to post a faster time than the player actually
// submitted.
api.post('/leaderboard/share', async (c) => {
  const { postId } = context;
  if (!postId) {
    return c.json<ErrorResponse>({ status: 'error', message: 'postId is required' }, 400);
  }

  let mode: GameMode;
  let dayKey: string | undefined;
  try {
    const body = await c.req.json<{ mode?: string; dayKey?: string }>();
    mode = isGameMode(body.mode) ? body.mode : 'daily';
    dayKey = mode === 'daily' ? (body.dayKey ?? getUtcDayKey()) : undefined;
  } catch {
    return c.json<ErrorResponse>({ status: 'error', message: 'Invalid request body' }, 400);
  }

  try {
    const username = await reddit.getCurrentUsername();
    if (!username) {
      return c.json<ShareVictoryResponse>(
        { type: 'shareVictory', ok: false, message: 'Could not resolve username' },
        400
      );
    }

    const key = leaderboardKey(postId, mode, dayKey);
    const [best, rank] = await Promise.all([
      redis.zScore(key, username),
      redis.zRank(key, username),
    ]);

    if (best === undefined) {
      return c.json<ShareVictoryResponse>(
        { type: 'shareVictory', ok: false, message: "You haven't set a time for this yet." },
        400
      );
    }

    const seconds = (best / 1000).toFixed(2);
    const rankText = rank !== undefined ? ` — rank #${rank + 1}` : '';
    const modeLabel =
      mode === 'daily' ? "today's Daily Challenge" : mode === 'maze' ? 'Maze mode' : 'Freestyle mode';

    const comment = await reddit.submitComment({
      id: postId,
      text: `🏆 u/${username} escaped ${modeLabel} in **${seconds}s**${rankText}!`,
      runAs: 'USER',
    });

    return c.json<ShareVictoryResponse>({ type: 'shareVictory', ok: true, commentId: comment.id });
  } catch (error) {
    console.error(`API Share Victory Error for post ${postId}:`, error);
    const message = error instanceof Error ? error.message : 'Failed to share your result';
    return c.json<ShareVictoryResponse>({ type: 'shareVictory', ok: false, message }, 400);
  }
});

api.post('/leaderboard/submit', async (c) => {
  const { postId } = context;
  if (!postId) {
    return c.json<ErrorResponse>(
      { status: 'error', message: 'postId is required' },
      400
    );
  }

  let timeMs: number;
  let mode: GameMode;
  let dayKey: string | undefined;
  try {
    const body = await c.req.json<{ timeMs?: number; mode?: string; dayKey?: string }>();
    timeMs = Number(body.timeMs);
    mode = isGameMode(body.mode) ? body.mode : 'freestyle';
    // Trust the client's dayKey for Daily runs — it's the day the room was
    // actually locked to at run-start, which may be yesterday if the run
    // crossed the UTC midnight rollover mid-play. Falling back to "today"
    // only covers a malformed/missing value, not the normal case.
    dayKey = mode === 'daily' ? (body.dayKey ?? getUtcDayKey()) : undefined;
  } catch {
    return c.json<ErrorResponse>(
      { status: 'error', message: 'Invalid request body' },
      400
    );
  }

  // MIN_PLAUSIBLE_TIME_MS: a bare floor, not a real anti-cheat system — the
  // fastest possible legitimate escape (best-case dash timing on the
  // easiest layout) is still well over a second. This just blocks the
  // trivial case of a manipulated client posting 0/1/2ms straight to the
  // leaderboard; it does not verify the run actually happened server-side.
  const MIN_PLAUSIBLE_TIME_MS = 3000;

  if (!Number.isFinite(timeMs) || timeMs <= 0) {
    return c.json<ErrorResponse>(
      { status: 'error', message: 'timeMs must be a positive number' },
      400
    );
  }

  if (timeMs < MIN_PLAUSIBLE_TIME_MS) {
    return c.json<ErrorResponse>(
      { status: 'error', message: 'timeMs is below the minimum plausible escape time' },
      400
    );
  }

  try {
    const username = await reddit.getCurrentUsername();
    if (!username) {
      return c.json<ErrorResponse>(
        { status: 'error', message: 'Could not resolve username' },
        400
      );
    }

    const key = leaderboardKey(postId, mode, dayKey);
    const existing = await redis.zScore(key, username);
    const isNewBest = existing === undefined || timeMs < existing;

    // Only overwrite the stored time if this run beat the player's own
    // previous best — the leaderboard should reflect each player's
    // personal-best escape, not their most recent run.
    if (isNewBest) {
      await redis.zAdd(key, { member: username, score: timeMs });
    }

    const bestTime = isNewBest ? timeMs : (existing as number);
    const [top, rank] = await Promise.all([
      getTopEntries(postId, mode, dayKey, TOP_N),
      redis.zRank(key, username),
    ]);

    const me: LeaderboardEntry = {
      username,
      timeMs: bestTime,
      rank: (rank ?? 0) + 1,
    };

    return c.json<SubmitScoreResponse>({
      type: 'submitScore',
      postId,
      mode,
      dayKey,
      timeMs: bestTime,
      isNewBest,
      top,
      me,
    });
  } catch (error) {
    console.error(`API Submit Score Error for post ${postId}:`, error);
    return c.json<ErrorResponse>(
      { status: 'error', message: 'Failed to submit score' },
      400
    );
  }
});

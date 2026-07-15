export type InitResponse = {
  type: "init";
  postId: string;
  count: number;
  username: string;
};

/** Freestyle: fully random, no daily lock, no walls, no shared identity.
 *  Daily: a procedurally generated maze, seeded purely from the UTC day
 *  (see src/client/generation/DailyMazeGenerator.ts) + globally-shared
 *  leaderboard, resets at UTC midnight. Everyone racing a post sees the
 *  same maze for that day, and gets a brand new one the next day.
 *  Maze: separate small pool of hand-authored walled layouts, randomly
 *  picked per playthrough like Freestyle — not day-locked, not global. */
export type GameMode = "freestyle" | "daily" | "maze";

export type DailyMapResponse = {
  type: "dailyMap";
  /** Legacy field, kept for backwards compatibility with older clients —
   *  no longer used to pick the room. The Daily room is now a maze
   *  generated client-side straight from `dayKey`, not an index into any
   *  server-side pool. */
  mapIndex: number;
  /** UTC calendar date (YYYY-MM-DD) this map is locked to. Lock this in
   *  client-side at run start and pass it through to score submission,
   *  so a run that crosses midnight still scores against the room it was
   *  actually played on. */
  dayKey: string;
  /** Whether the current player has already used today's one attempt.
   *  From GET /api/daily-map this is a read-only status check. From
   *  POST /api/daily-map/start it's always true in the response, since
   *  that call just marked it. */
  alreadyAttempted: boolean;
};

export type IncrementResponse = {
  type: "increment";
  postId: string;
  count: number;
};

export type DecrementResponse = {
  type: "decrement";
  postId: string;
  count: number;
};

export type LeaderboardEntry = {
  username: string;
  timeMs: number;
  /** 1-based rank; 1 is the fastest escape. */
  rank: number;
};

export type LeaderboardResponse = {
  type: "leaderboard";
  postId: string;
  mode: GameMode;
  /** Present only for mode "daily" — the UTC day this board is scoped to. */
  dayKey?: string;
  top: LeaderboardEntry[];
  /** The requesting user's own best entry, if they've submitted one. */
  me?: LeaderboardEntry;
};

export type SubmitScoreResponse = {
  type: "submitScore";
  postId: string;
  mode: GameMode;
  dayKey?: string;
  timeMs: number;
  isNewBest: boolean;
  top: LeaderboardEntry[];
  me: LeaderboardEntry;
};

/** Result of posting a player's own already-submitted best time as a
 *  comment on the post. The server never trusts a client-supplied time —
 *  it re-reads the player's stored score for (postId, mode, dayKey) from
 *  the leaderboard itself, so the comment can't be spoofed with a faster
 *  time than was actually submitted. */
export type ShareVictoryResponse =
  | { type: "shareVictory"; ok: true; commentId: string }
  | { type: "shareVictory"; ok: false; message: string };

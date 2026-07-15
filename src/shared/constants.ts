/**
 * Number of layouts in the Freestyle map pool (src/client/data/Maps.ts).
 * Daily mode used to draw its room from this same pool, but now generates
 * its own procedural maze client-side (see DailyMazeGenerator.ts) instead.
 * Kept around for the legacy `mapIndex` field on /api/daily-map responses
 * — still computed server-side for backwards compatibility, just no
 * longer used to pick the actual room. If you add/remove layouts in
 * Maps.ts, update this too.
 */
export const FREESTYLE_MAP_COUNT = 20;

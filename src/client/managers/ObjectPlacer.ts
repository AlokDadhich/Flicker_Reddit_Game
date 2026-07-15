export type Point = { x: number; y: number };

interface PlacementOptions {
  roomW: number;
  roomH: number;
  wallThickness: number;
  minDistFromWalls?: number;
  minDistFromOthers?: number;
  avoid?: Point[];
  count: number;
  maxAttemptsPerPoint?: number;
}

/**
 * Rejection-sampling placer: picks random points inside the playable
 * area, retrying until they clear a minimum distance from walls,
 * from each other, and from any already-placed points passed in `avoid`.
 */
export class ObjectPlacer {
  static generate(options: PlacementOptions): Point[] {
    const {
      roomW, roomH, wallThickness,
      minDistFromWalls = 80,
      minDistFromOthers = 90,
      avoid = [],
      count,
      maxAttemptsPerPoint = 60,
    } = options;

    const placed: Point[] = [];
    const margin = wallThickness + minDistFromWalls;

    for (let i = 0; i < count; i++) {
      let point: Point | null = null;

      for (let attempt = 0; attempt < maxAttemptsPerPoint; attempt++) {
        const candidate: Point = {
          x: margin + Math.random() * (roomW - margin * 2),
          y: margin + Math.random() * (roomH - margin * 2),
        };

        const clashesWithOthers = placed.some(
          p => Phaser_distance(p, candidate) < minDistFromOthers,
        );
        const clashesWithAvoid = avoid.some(
          p => Phaser_distance(p, candidate) < minDistFromOthers,
        );

        if (!clashesWithOthers && !clashesWithAvoid) {
          point = candidate;
          break;
        }
      }

      // Fallback: accept last candidate even if a bit tight, so we
      // never infinite-loop or silently drop objects
      if (!point) {
        point = {
          x: margin + Math.random() * (roomW - margin * 2),
          y: margin + Math.random() * (roomH - margin * 2),
        };
      }

      placed.push(point);
    }

    return placed;
  }
}

function Phaser_distance(a: Point, b: Point): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}
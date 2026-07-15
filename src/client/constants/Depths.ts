export const Depths = {
  BACKGROUND: 0,
  FLOOR: 1,
  WALLS: 5,
  DOOR: 6,
  PROPS: 10,
  INTERACTABLES: 15,
  BOXES: 20,
  PICKUPS: 22,
  FOG: 24,
  PLAYER_SHADOW: 25,
  PLAYER: 30,
  PARTICLES: 40,
  UI: 100,
  UI_ALWAYS_ON_TOP: 150, // hearts + object list — must beat RetroOverlay's UI+3 (103)
  POPUP: 200,
  MODAL: 300,
} as const;
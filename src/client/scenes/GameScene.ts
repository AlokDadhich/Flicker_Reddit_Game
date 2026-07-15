import Phaser from 'phaser';
import { Player } from '../objects/Player';
import { Box } from '../objects/Box';
import { HPBar } from '../ui/HPBar';
import { Depths } from '../constants/Depths';
import { InteractableObject, INTERACTABLE_LABELS, type InteractableType } from '../objects/InteractableObject';
import { Door } from '../objects/Door';
import { KeyManager } from '../managers/KeyManager';
import { HintBoxManager } from '../managers/HintBoxManager';
import { CluePopup } from '../ui/CluePopup';
import { ClueBanner } from '../ui/ClueBanner';
import { MAPS, type GameMap } from '../data/Maps';
import { MAZE_MAPS, type MazeMap, type MazeWall } from '../data/MazeMaps';
import { generateDailyMaze } from '../generation/DailyMazeGenerator';
import { FogOfWar } from '../managers/FogOfWar';
import { RetroOverlay } from '../ui/RetroOverlay';
import { fetchLeaderboard, submitScore } from '../net/leaderboard';
import type { GameMode, LeaderboardEntry } from '../../shared/api';
import { MusicManager } from '../theme/MusicManager';
import { SfxManager } from '../theme/SfxManager';
import { DifficultyManager, type DifficultySettings } from '../managers/DifficultyManager';
import { PIXEL_FONT, RetroPalette } from '../theme/RetroTheme';

export interface GameSceneData {
  /** Defaults to 'freestyle' so any existing scene.start('GameScene') call
   *  (e.g. LeaderboardScene's "Play Again") behaves exactly as before. */
  mode?: GameMode;
  /** Required for mode 'daily' — the server-picked index into MAPS, fetched
   *  from /api/daily-map by HomeScene before starting this scene. */
  mapIndex?: number;
  /** Required for mode 'daily' — locked in at run-start and threaded
   *  through to score submission so a run crossing UTC midnight still
   *  scores against the room it was actually played on. */
  dayKey?: string;
  /** For mode 'maze' — which of the 5 MAZE_MAPS layouts the player picked
   *  in MazeSelectScene. Falls back to a random one if omitted. */
  mazeIndex?: number;
}

const MAZE_ACCENT = RetroPalette.amber;
const DEFAULT_ACCENT = RetroPalette.phosphor;

const ROOM_W = 1400;
const ROOM_H = 1400;
const WALL_THICKNESS = 56;
const TILE_SIZE = 56;
const DEFAULT_VISION_RADIUS = 210; // roughly one dash's reach, plus a little buffer to aim

const PLAYER_LIGHT_KEY = 'player-light-glow';
const PLAYER_LIGHT_TEXTURE_SIZE = 400;

// Daily Challenge is a procedurally generated maze, seeded purely from the
// UTC dayKey — see DailyMazeGenerator.ts. Every player who loads Daily on
// the same UTC date gets back the exact same maze layout, byte for byte,
// with no server round-trip needed to agree on it, and it automatically
// becomes a brand new maze the instant the UTC date rolls over (no stale
// state to expire or reset — the seed string itself just changed).
//
// A wrong-object dash re-rolls to "the next iteration" of today's puzzle
// rather than ending the run outright — iteration 0 is the maze everyone
// starts on, then 1, 2, 3, 4, looping. Each iteration is a completely
// different generated maze (new walls, new boxes, new key holder), derived
// from `${dayKey}:iter:${n}` so it's still identical for every player who
// reaches that same iteration on the same day.
const DAILY_ITERATIONS = 5;

function dailyMazeSeed(dayKey: string, iteration: number): string {
  const n = ((iteration % DAILY_ITERATIONS) + DAILY_ITERATIONS) % DAILY_ITERATIONS;
  return n === 0 ? dayKey : `${dayKey}:iter:${n}`;
}

export class GameScene extends Phaser.Scene {

  private player!: Player;
  private boxes:   Box[] = [];
  private hpBar!:  HPBar;

  private interactables: InteractableObject[] = [];
  private door!: Door;
  private keyManager!: KeyManager;
  private hintBoxManager = new HintBoxManager();

  private selectedMap!: GameMap | MazeMap;
  /** Which object actually holds the key this playthrough. For Freestyle
   *  and Daily this always matches selectedMap.keyHolderType (a new map
   *  means a new key holder too, together). For Maze it's picked
   *  independently at random from the chosen layout's own 10 interactables
   *  — the layout/walls the player picked stay fixed, but the key holder
   *  itself re-rolls every playthrough (and every wrong-object reset), so
   *  memorizing "the key is always in the X" for a given maze doesn't work. */
  private activeKeyHolderType!: InteractableType;
  private hintBoxes: Box[] = [];
  private isResetting = false;

  private mode: GameMode = 'freestyle';
  private dayKey: string | undefined;
  private mapIndex: number | undefined;
  private mazeIndex: number | undefined;
  private currentWalls: MazeWall[] = [];
  private interiorWallsGfx?: Phaser.GameObjects.Graphics;

  /** Bound once per instance so it's the same function reference across
   *  scene restarts — `this.scale` is the Game's shared ScaleManager (not
   *  scoped to this scene), so without removing the old listener first,
   *  every restart (Play Again, etc.) would stack another one instead of
   *  replacing it, leaving stale duplicate handlers firing forever. */
  private handleResize = (): void => {
    this.timerText.setPosition(this.scale.width - this.timerText.width - 20, 16);
    this.levelText?.setPosition(this.scale.width - 20, 40);
    this.repositionObjectList();
  };
  /** Which of the 3 looping Daily-mode iterations this run is currently on
   *  (0, 1, or 2 — see dailyMazeSeed above). Starts at 0 (the
   *  room everyone gets on load) and advances +1, wrapping, on every
   *  wrong-object dash. */
  private dailyIteration = 0;

  private timerText!: Phaser.GameObjects.Text;
  private muteButton!: Phaser.GameObjects.Text;
  private elapsedMs = 0;
  private gameEnded = false;

  private playerLightSprite!: Phaser.GameObjects.Image;
  private fogOfWar!: FogOfWar;
  private objectListText!: Phaser.GameObjects.Text;
  private hintsText!: Phaser.GameObjects.Text;
  private levelText!: Phaser.GameObjects.Text;
  private hintsFound: string[] = [];

  /** This run's difficulty settings — ramps up with win streak in
   *  Freestyle/Maze (see DifficultyManager); flat/default for Daily. */
  private difficulty: DifficultySettings = {
    tier: 0,
    activeHintCount: 5,
    visionRadius: DEFAULT_VISION_RADIUS,
    parMs: 45_000,
  };

  constructor() {
    super({ key: 'GameScene' });
  }

  create(data: GameSceneData = {}): void {
    CluePopup.reset();
    ClueBanner.reset();
    this.boxes = [];
    this.hintBoxes = [];
    this.interactables = [];
    this.hintBoxManager = new HintBoxManager();
    this.hintsFound = [];
    this.elapsedMs = 0;
    this.gameEnded = false;
    this.dailyIteration = 0;
    this.isResetting = false;

    this.mode = data.mode ?? 'freestyle';
    this.dayKey = data.dayKey;
    this.mapIndex = data.mapIndex;
    this.mazeIndex = data.mazeIndex;
    this.difficulty = DifficultyManager.current(this.mode);

    if (this.mode === 'daily') {
      // A brand new procedurally-generated maze, seeded purely from
      // today's UTC dayKey — same maze for every player until UTC
      // midnight, then automatically a different one tomorrow. See
      // DailyMazeGenerator.ts.
      const dailyMaze = generateDailyMaze(dailyMazeSeed(this.dayKey ?? 'unknown', 0));
      this.selectedMap = dailyMaze;
      this.currentWalls = dailyMaze.walls;
      this.activeKeyHolderType = dailyMaze.keyHolderType;
    } else if (this.mode === 'maze') {
      // A specific chosen layout from MazeSelectScene, or a random one as
      // a fallback if this scene was started directly without a pick.
      const idx = this.mazeIndex;
      const chosen: MazeMap = (idx !== undefined ? MAZE_MAPS[idx] : undefined) ?? Phaser.Utils.Array.GetRandom(MAZE_MAPS);
      this.selectedMap = chosen;
      this.currentWalls = chosen.walls;
      // Layout is fixed (you picked it), but which object holds the key
      // is re-rolled every time — see activeKeyHolderType above.
      this.activeKeyHolderType = this.pickMazeKeyHolder(chosen);
    } else {
      // Freestyle: one of 20 fixed open layouts, chosen at random — you
      // never know in advance which room or which hidden object you'll get.
      this.selectedMap = Phaser.Utils.Array.GetRandom(MAPS);
      this.currentWalls = [];
      this.activeKeyHolderType = this.selectedMap.keyHolderType;
    }

    this.cameras.main.setBackgroundColor(RetroPalette.bg);
    this.cameras.main.resetFX();

    this.createFloor();
    this.createWalls();
    if (this.currentWalls.length > 0) this.createInteriorWalls();
    this.createProps();
    this.createBoxes();
    this.createInteractables();
    this.createDoor();
    this.createPlayer();
    this.createUI();

    this.fogOfWar = new FogOfWar(this, ROOM_W, ROOM_H, this.difficulty.visionRadius);
    new RetroOverlay(this);

    // Theme music: starts the instant any map loads, and is stopped in
    // triggerGameOver()/triggerWin() the instant the run ends.
    MusicManager.start(this, this.mode);
    this.events.once('shutdown', () => {
      MusicManager.stop();
      // The fog RenderTexture holds its own GPU framebuffer separate from
      // an ordinary Graphics/Text object — leaving it for Phaser's default
      // scene-shutdown cleanup to catch was exactly what let a "frozen"
      // fog frame bleed through into MazeSelectScene/LeaderboardScene
      // after a run ended. Clearing it before destroying releases that
      // framebuffer content immediately instead of leaving stale pixels
      // for the destroy() call to clean up.
      this.fogOfWar?.clear();
      this.fogOfWar?.destroy();
    });

    // Hints are assigned from whichever object is actually holding the key
    // this playthrough — activeKeyHolderType, not the map's own default —
    // so Maze mode's re-rolled key holder gets correct hints too.
    this.keyManager = new KeyManager(this, this.interactables, this.door, this.activeKeyHolderType);
    this.hintBoxManager.assign(this.hintBoxes, this.activeKeyHolderType, this.difficulty.activeHintCount);

    this.cameras.main.setBounds(0, 0, ROOM_W, ROOM_H);
  }

  update(_time: number, delta: number): void {
    if (this.gameEnded) return;

    this.elapsedMs += delta;
    this.updateTimerText();

    // Player.ts substeps its own movement internally (fixed-size chunks,
    // capped total catch-up) — see runSubsteps() there for why that's the
    // correct fix for mobile frame-time variance, rather than clamping
    // delta here, which would just cause systematic under-movement during
    // any sustained lag instead of a single frame's worth of catch-up.
    this.player.update(_time, delta);
    this.updatePlayerLight();
    this.fogOfWar.update(this.player.x, this.player.y, ROOM_W, ROOM_H);
    this.keyManager.update(delta);

    this.checkBoxCollisions();
    this.checkInteractableCollisions();
    this.checkDoorInteraction();
    if (!this.player.locked) this.keyManager.tryCollectKey(this.player.x, this.player.y);

    // Simple text notifications only — no camera shake/flash
    if (this.keyManager.consumeKeySpawnedFlag()) {
      CluePopup.show(this, 'A key has dropped nearby.', {
        title: 'KEY DROPPED',
        accent: RetroPalette.amber,
        durationMs: 4000,
      });
    }
    if (this.keyManager.consumeKeyCollectedFlag()) {
      CluePopup.show(this, 'The exit door is now unlocked.', {
        title: 'KEY COLLECTED',
        accent: RetroPalette.phosphor,
        durationMs: 4000,
      });
      SfxManager.play('keyPickup');
      this.time.delayedCall(160, () => SfxManager.play('doorUnlock'));
    }

    this.followCamera();
    this.hpBar.update();

    if (this.hpBar.isDead) {
      this.triggerGameOver();
    }
  }

  // ── Setup helpers ─────────────────────────────────────────────────

  private createFloor(): void {
    const g = this.add.graphics().setDepth(Depths.FLOOR);
    const accent = this.currentWalls.length > 0 ? MAZE_ACCENT : DEFAULT_ACCENT;

    // Dark stone-tile checkerboard instead of flat grey — two near-black
    // tones plus a faint accent-tinted mortar line, closer to an old
    // dungeon-crawler floor than a generic office-tile pattern.
    for (let tx = 0; tx < ROOM_W; tx += TILE_SIZE) {
      for (let ty = 0; ty < ROOM_H; ty += TILE_SIZE) {
        const isAlt = ((tx / TILE_SIZE) + (ty / TILE_SIZE)) % 2 === 0;
        g.fillStyle(isAlt ? 0x0e1a13 : 0x0a140f);
        g.fillRect(tx, ty, TILE_SIZE, TILE_SIZE);

        // Corner "rivet" pixel on every tile — cheap but reads as
        // deliberate pixel-art detail rather than a flat fill.
        g.fillStyle(0x000000, 0.35);
        g.fillRect(tx + 3, ty + 3, 3, 3);

        g.fillStyle(0xffffff, 0.025);
        g.fillRect(tx, ty, TILE_SIZE, 3);
        g.fillStyle(0x000000, 0.2);
        g.fillRect(tx, ty + TILE_SIZE - 3, TILE_SIZE, 3);
      }
    }

    g.lineStyle(1, accent, 0.12);
    for (let tx = 0; tx <= ROOM_W; tx += TILE_SIZE) {
      g.lineBetween(tx, 0, tx, ROOM_H);
    }
    for (let ty = 0; ty <= ROOM_H; ty += TILE_SIZE) {
      g.lineBetween(0, ty, ROOM_W, ty);
    }

    // The center used to get a "+" accent mark here — removed now that the
    // exit door itself sits at this spot (see createDoor()), so the plus
    // sign would've just been clutter under it.

    if (this.currentWalls.length > 0) {
      // A faint amber wash over the whole floor so a walled room (Maze,
      // or Daily's generated maze) reads as visually distinct from
      // Freestyle at a glance, not just "has walls."
      g.fillStyle(MAZE_ACCENT, 0.04);
      g.fillRect(0, 0, ROOM_W, ROOM_H);
    }
  }

  private createWalls(): void {
    const g = this.add.graphics().setDepth(Depths.WALLS);
    const T = WALL_THICKNESS;
    const accent = this.currentWalls.length > 0 ? MAZE_ACCENT : DEFAULT_ACCENT;

    // Base panel — dark, hard-edged (no rounded corners: chunky pixel-art
    // reads better as flat rectangles than soft curves).
    g.fillStyle(RetroPalette.border);
    g.fillRect(0, 0, ROOM_W, T);
    g.fillRect(0, ROOM_H - T, ROOM_W, T);
    g.fillRect(0, 0, T, ROOM_H);
    g.fillRect(ROOM_W - T, 0, T, ROOM_H);

    // Rivet dots along the wall, evenly spaced — cheap detail that reads
    // as "built structure" rather than a flat painted bar.
    g.fillStyle(0x000000, 0.5);
    for (let x = T / 2; x < ROOM_W; x += TILE_SIZE) {
      g.fillRect(x - 2, T / 2 - 2, 4, 4);
      g.fillRect(x - 2, ROOM_H - T / 2 - 2, 4, 4);
    }
    for (let y = T / 2; y < ROOM_H; y += TILE_SIZE) {
      g.fillRect(T / 2 - 2, y - 2, 4, 4);
      g.fillRect(ROOM_W - T / 2 - 2, y - 2, 4, 4);
    }

    // Glowing accent trim just inside the wall face.
    g.fillStyle(accent, 0.8);
    g.fillRect(T - 6, T - 6, ROOM_W - (T - 6) * 2, 4);
    g.fillRect(T - 6, ROOM_H - T + 2, ROOM_W - (T - 6) * 2, 4);
    g.fillRect(T - 6, T - 6, 4, ROOM_H - (T - 6) * 2);
    g.fillRect(ROOM_W - T + 2, T - 6, 4, ROOM_H - (T - 6) * 2);

    g.lineStyle(2, 0x000000, 0.7);
    g.strokeRect(T, T, ROOM_W - T * 2, ROOM_H - T * 2);
  }

  /** Maze mode only. Draws + (implicitly) collides against the interior
   *  walls baked into the selected MazeMap. Player collision is wired up
   *  separately in createPlayer() via player.setWalls().
   *
   *  Drawn as global passes across every segment (shadow → dark rim →
   *  solid fill → accent glow) rather than each wall rendering its own
   *  independent rounded panel + stroke. The old per-segment approach
   *  looked fine for an isolated wall, but at every T-junction/crossing
   *  the separate rounded corners, shadows, and outlines didn't line up
   *  with the neighboring segment, leaving visible seams/gaps — the
   *  "cracks" walls were reading as broken. Rendering in flat, sharp-edged
   *  passes that share one color per layer means overlapping segments
   *  just merge (the same color drawn twice is invisible), which is
   *  exactly the technique the outer room border already uses. */
  private createInteriorWalls(): void {
    // Phaser reuses the same scene instance across restarts (it doesn't
    // create a fresh GameScene object every time you hit Play Again), so
    // this class field can be left pointing at a Graphics object that was
    // already destroyed when the previous run shut down. Guarding with
    // "only create once" here meant the walls silently failed to redraw
    // on replay — always create a fresh one instead.
    //
    // BUT: a mid-run Daily reroll (wrong-object dash -> rebuildRoom()) calls
    // this on the *same still-running* scene, not a fresh restart — nothing
    // ever destroyed the previous graphics object in that case. It was
    // silently left on screen, stacked over the new wall drawing: the old
    // maze's walls kept rendering even though the new maze's wall list had
    // already replaced them for collision purposes. That's what "some
    // walls I can pass through" actually was — ghost walls from the
    // previous layout that looked solid but the player's collision
    // (this.currentWalls, via player.setWalls()) no longer knew about,
    // while genuinely open passages in the new layout could look blocked
    // by that same leftover art. Destroying the old graphics object before
    // drawing the new one removes the ghost layer entirely, so what you
    // see always matches exactly what you collide with.
    this.interiorWallsGfx?.destroy();
    this.interiorWallsGfx = this.add.graphics().setDepth(Depths.WALLS);
    const g = this.interiorWallsGfx;
    g.clear();

    const walls = this.currentWalls;
    if (walls.length === 0) return;

    const SHADOW_OFFSET = 5;
    const RIM = 3;       // width of the dark outer rim
    const ACCENT_IN = 6; // how far the glow strip sits in from the true edge

    // Pass 1 — drop shadow, offset down-right. Sharp rects, no rounding:
    // every wall contributes the same flat translucent black, so two
    // shadows overlapping at a junction just stay flat black, never a
    // visible double-edge.
    g.fillStyle(0x000000, 0.3);
    walls.forEach(w => g.fillRect(w.x + SHADOW_OFFSET, w.y + SHADOW_OFFSET, w.w, w.h));

    // Pass 2 — dark rim, oversized by RIM on every side. Same solid color
    // for every wall, so adjacent/overlapping segments merge into one
    // continuous rim with no seam — it only ends up visible wherever
    // pass 3 doesn't cover it, i.e. the true outer silhouette of the
    // whole connected wall network.
    g.fillStyle(RetroPalette.border);
    walls.forEach(w => g.fillRect(w.x - RIM, w.y - RIM, w.w + RIM * 2, w.h + RIM * 2));

    // Pass 3 — solid base fill at true size. Covers the rim's interior,
    // leaving a clean, uniform RIM-px edge. Because it's one flat color
    // everywhere, T-junctions and crossings fill in solid with zero
    // seams or cracks, no matter how the segments overlap.
    g.fillStyle(0x201a33);
    walls.forEach(w => g.fillRect(w.x, w.y, w.w, w.h));

    // Pass 4 — glow accent trim, inset from the edge, on the wall's long
    // faces only (top/bottom for horizontal runs, left/right for
    // vertical ones). Purely decorative on top of the solid fill, so any
    // overlap between two walls' trims just reads as a slightly brighter
    // patch — never a gap.
    g.fillStyle(MAZE_ACCENT, 0.45);
    walls.forEach(w => {
      const { x, y, w: ww, h: hh } = w;
      if (ww >= hh) {
        g.fillRect(x + RIM, y + ACCENT_IN - 1, ww - RIM * 2, 2);
        g.fillRect(x + RIM, y + hh - ACCENT_IN - 1, ww - RIM * 2, 2);
      } else {
        g.fillRect(x + ACCENT_IN - 1, y + RIM, 2, hh - RIM * 2);
        g.fillRect(x + ww - ACCENT_IN - 1, y + RIM, 2, hh - RIM * 2);
      }
    });
  }

  private createProps(): void {
    const g      = this.add.graphics().setDepth(Depths.PROPS);
    const lightG = this.add.graphics().setDepth(Depths.PROPS - 1);

    const corners = [
      [140, 140], [ROOM_W - 140, 140],
      [140, ROOM_H - 140], [ROOM_W - 140, ROOM_H - 140],
    ];

    corners.forEach(([cx, cy]) => {
      [
        { r: 90, a: 0.06 },
        { r: 60, a: 0.08 },
        { r: 34, a: 0.10 },
      ].forEach(b => {
        lightG.fillStyle(0xffe9a8, b.a);
        lightG.fillCircle(cx, cy, b.r);
      });

      g.fillStyle(0x000000, 0.3);
      g.fillEllipse(cx, cy + 6, 46, 16);

      g.fillStyle(0x3a3a44);
      g.fillRect(cx - 20, cy - 20, 40, 40);
      g.lineStyle(2, 0x1c1c22, 1);
      g.strokeRect(cx - 20, cy - 20, 40, 40);

      g.fillStyle(0x4a6cf7);
      g.fillRect(cx - 20, cy - 20, 40, 6);

      g.fillStyle(0x6a6a78, 0.6);
      g.fillRect(cx - 20, cy - 14, 40, 3);
      g.fillStyle(0x000000, 0.4);
      g.fillRect(cx - 20, cy + 14, 40, 3);
    });
  }

  // The door now sits at the room's exact center (see createDoor()) — but
  // the original 20 map layouts were authored back when that spot was just
  // open floor, so some of their box/interactable positions land at or near
  // it. Rather than re-author 20 hand-placed maps, push anything that lands
  // too close to the door straight outward, radially, until it clears it.
  private static readonly DOOR_CLEARANCE = 60;

  private keepClearOfDoor(x: number, y: number): { x: number; y: number } {
    const cx = ROOM_W / 2;
    const cy = ROOM_H / 2;
    const dx = x - cx;
    const dy = y - cy;
    const dist = Math.hypot(dx, dy);

    if (dist >= GameScene.DOOR_CLEARANCE) return { x, y };

    // Dead-on-center is the one case with no direction to push along —
    // pick a fixed one rather than dividing by zero.
    if (dist < 0.001) return { x: cx + GameScene.DOOR_CLEARANCE, y: cy };

    const scale = GameScene.DOOR_CLEARANCE / dist;
    return { x: cx + dx * scale, y: cy + dy * scale };
  }

  private createBoxes(): void {
    this.selectedMap.boxes.forEach(b => {
      const { x, y } = this.keepClearOfDoor(b.x, b.y);
      const box = new Box(this, x, y);
      this.boxes.push(box);
      if (b.isHint) this.hintBoxes.push(box);
    });
  }

  private createInteractables(): void {
    this.selectedMap.interactables.forEach(o => {
      const { x, y } = this.keepClearOfDoor(o.x, o.y);
      this.interactables.push(new InteractableObject(this, x, y, o.type));
    });
  }

  private createDoor(): void {
    // Sits exactly where the player spawns — you start standing at the
    // exit, but it's locked until you find the key, so you still have to
    // leave, search the room, and make your way back here to actually
    // escape. Same center point in every mode/map (Freestyle, Daily, and
    // every Maze layout were all designed with the room center kept clear
    // of walls, precisely so this spot is always safe to stand on).
    this.door = new Door(this, ROOM_W / 2, ROOM_H / 2);
  }

  private createPlayer(): void {
    this.player = new Player(this, ROOM_W / 2, ROOM_H / 2);
    this.player.setWalls(this.currentWalls);

    this.ensurePlayerLightTexture();
    this.playerLightSprite = this.add.image(this.player.x, this.player.y, PLAYER_LIGHT_KEY)
      .setDepth(Depths.FLOOR + 1)
      .setBlendMode(Phaser.BlendModes.ADD);
  }

  /** Builds a soft radial-gradient texture once (reused every frame) so the
   *  player's light reads as a smooth glow instead of banded rings. */
  private ensurePlayerLightTexture(): void {
    if (this.textures.exists(PLAYER_LIGHT_KEY)) return;

    const size = PLAYER_LIGHT_TEXTURE_SIZE;
    const canvas = this.textures.createCanvas(PLAYER_LIGHT_KEY, size, size)!;
    const ctx = canvas.getContext();
    const r = size / 2;

    const grad = ctx.createRadialGradient(r, r, 0, r, r, r);
    grad.addColorStop(0,    'rgba(255, 242, 200, 0.35)');
    grad.addColorStop(0.4,  'rgba(255, 242, 200, 0.14)');
    grad.addColorStop(0.75, 'rgba(255, 242, 200, 0.05)');
    grad.addColorStop(1,    'rgba(255, 242, 200, 0)');

    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
    canvas.refresh();
  }

  private createUI(): void {
    this.hpBar = new HPBar(this, 5);

    // Sits flush against the right edge of the hearts pill, same row —
    // one click toggles the theme music on/off, and it starts already
    // showing whatever mute state was persisted from last time (see
    // MusicManager.isMuted()), so it never looks out of sync on load.
    this.muteButton = this.add.text(this.hpBar.width + 12, 16, MusicManager.isMuted() ? '🔇' : '🔊', {
      fontFamily: 'monospace',
      fontSize: '22px',
      color: RetroPalette.phosphorHex,
      stroke: '#000000',
      strokeThickness: 3,
    })
      .setDepth(Depths.UI_ALWAYS_ON_TOP)
      .setScrollFactor(0)
      .setInteractive({ useHandCursor: true })
      .on('pointerdown', () => this.toggleMute());

    // Persistent log of every clue collected so far this run, anchored
    // just under the hearts pill in the top-left corner. Bumped up from
    // 13px and given a stroke outline — the old size read fine on a full
    // 800x600 desktop canvas, but was near-illegible once the canvas
    // actually fills a phone screen at real device resolution.
    this.hintsText = this.add.text(16, 56, '', {
      fontFamily: 'monospace',
      fontSize: '17px',
      color: RetroPalette.amberHex,
      align: 'left',
      lineSpacing: 5,
      wordWrap: { width: 260 },
      stroke: '#000000',
      strokeThickness: 3,
      fontStyle: 'bold',
    })
      .setDepth(Depths.UI_ALWAYS_ON_TOP)
      .setScrollFactor(0);

    this.updateHintsText();

    this.timerText = this.add.text(0, 0, '0.0s', {
      fontFamily: PIXEL_FONT,
      fontSize: '20px',
      color: RetroPalette.phosphorHex,
      stroke: '#000000',
      strokeThickness: 4,
    })
      .setDepth(Depths.UI_ALWAYS_ON_TOP)
      .setScrollFactor(0);

    this.timerText.setPosition(this.scale.width - this.timerText.width - 20, 16);

    // Freestyle/Maze only — Daily has no win-streak ramp, so there's
    // nothing meaningful to show here for it.
    this.levelText = this.add.text(0, 0, this.levelLabel(), {
      fontFamily: 'monospace',
      fontSize: '13px',
      color: RetroPalette.amberHex,
      align: 'right',
      stroke: '#000000',
      strokeThickness: 3,
      fontStyle: 'bold',
    })
      .setOrigin(1, 0)
      .setDepth(Depths.UI_ALWAYS_ON_TOP)
      .setScrollFactor(0)
      .setVisible(this.mode !== 'daily');
    this.levelText.setPosition(this.scale.width - 20, 40);

    this.scale.off('resize', this.handleResize);
    this.scale.on('resize', this.handleResize);

    this.objectListText = this.add.text(0, 0, '', {
      fontFamily: 'monospace',
      fontSize: '16px',
      color: RetroPalette.phosphorHex,
      align: 'right',
      lineSpacing: 5,
      fontStyle: 'bold',
      stroke: '#000000',
      strokeThickness: 3,
    })
      .setOrigin(1, 0)
      .setDepth(Depths.UI_ALWAYS_ON_TOP)
      .setScrollFactor(0);

    this.updateObjectListText();
  }

  /** Refreshes the "objects in this room" panel to match the current map. */
  private updateObjectListText(): void {
    const names = this.selectedMap.interactables
      .map(o => INTERACTABLE_LABELS[o.type])
      .sort((a, b) => a.localeCompare(b));

    this.objectListText.setText(['OBJECTS IN ROOM', ...names].join('\n'));
    this.repositionObjectList();
  }

  /** Flips music on/off via MusicManager (which persists the choice and
   *  fades the currently playing track live) and swaps the button's icon
   *  to match. */
  private toggleMute(): void {
    const muted = MusicManager.toggleMute();
    this.muteButton.setText(muted ? '🔇' : '🔊');
  }

  private repositionObjectList(): void {
    this.objectListText.setPosition(this.scale.width - 20, 50);
  }

  /** "LEVEL n · PAR 32s" readout for the win-streak difficulty ramp
   *  (Freestyle/Maze only — see DifficultyManager). Level is the streak
   *  tier + 1 so a fresh player reads "LEVEL 1", not "LEVEL 0". */
  private levelLabel(): string {
    const parSeconds = Math.round(this.difficulty.parMs / 1000);
    return `LEVEL ${this.difficulty.tier + 1} · PAR ${parSeconds}s`;
  }

  /** Refreshes the "hints found" counter shown under the HP bar. */
  private updateHintsText(): void {
    this.hintsText.setText(['HINTS FOUND', `${this.hintsFound.length}/${this.difficulty.activeHintCount}`].join('\n'));
  }

  private updateTimerText(): void {
    const seconds = (this.elapsedMs / 1000).toFixed(1);
    this.timerText.setText(`${seconds}s`);
    this.timerText.setPosition(this.scale.width - this.timerText.width - 20, 16);
  }

  private updatePlayerLight(): void {
    this.playerLightSprite.setPosition(this.player.x, this.player.y);
  }

  // ── Box collision ─────────────────────────────────────────────────

  private checkBoxCollisions(): void {
    if (this.isResetting || this.player.locked) return;

    for (let i = this.boxes.length - 1; i >= 0; i--) {
      const box = this.boxes[i];

      if (box.destroyed) {
        this.boxes.splice(i, 1);
        continue;
      }

      const dist = Phaser.Math.Distance.Between(
        this.player.x, this.player.y,
        box.centerX, box.centerY,
      );

      if (dist > 32) continue;

      if (this.player.dashProtected) {
        const clue = this.hintBoxManager.getClue(box);
        box.shatter(this);
        this.boxes.splice(i, 1);
        SfxManager.play('boxBreak');
        if (clue) {
          ClueBanner.show(this, clue);
          this.hintsFound.push(clue);
          this.updateHintsText();
          this.time.delayedCall(120, () => SfxManager.play('clueFound'));
        }
      } else {
        if (this.player.hit()) {
          const pushAngle = Phaser.Math.Angle.Between(
            box.centerX, box.centerY,
            this.player.x, this.player.y,
          );
          this.player.x += Math.cos(pushAngle) * 32;
          this.player.y += Math.sin(pushAngle) * 32;

          this.hpBar.loseHeart();
          this.cameras.main.shake(140, 0.009);
          SfxManager.play('hit');
        }
      }
    }
  }

  // ── Interactable collision ───────────────────────────────────────

  private checkInteractableCollisions(): void {
    if (this.isResetting || this.player.locked) return;

    for (const obj of this.interactables) {
      if (obj.destroyed) continue;

      const dist = Phaser.Math.Distance.Between(
        this.player.x, this.player.y, obj.centerX, obj.centerY,
      );
      if (dist > 30) continue;

      if (this.player.dashProtected) {
        const foundKey = obj.search(this);
        if (foundKey) {
          this.keyManager.onKeyHolderSearched();
        } else if (!this.keyManager.hasKeyBeenCollected) {
          if (this.player.hit()) {
            this.hpBar.loseHeart();
            this.cameras.main.shake(140, 0.009);
            SfxManager.play('hit');
          }
          this.triggerRoomReset();
        }
        break; // room may have just been rebuilt — stop iterating this pass
      }
    }
  }

  // ── Room reset (wrong-object penalty) ────────────────────────────

  /**
   * Penalty for dashing into the wrong object: no heart lost. Instead,
   * after a short beat, the lights flicker — dimming and coming back on
   * over a couple of seconds, like a power fault, while the player can
   * keep moving. Every current box/object glitches right before the
   * swap, which happens mid-flicker. The HUD (hearts/timer/object list)
   * stays fully visible above the dimming effect throughout.
   */
  private triggerRoomReset(): void {
    if (this.isResetting) return;
    this.isResetting = true;
    SfxManager.play('wrongObject');

    CluePopup.show(this, 'Wrong object. The room is resetting.', {
      title: 'WRONG OBJECT',
      accent: 0xffb703,
      durationMs: 2000,
    });

    this.cameras.main.shake(160, 0.005);

    // A short beat before anything visibly happens — the player keeps
    // moving freely in the meantime.
    this.time.delayedCall(450, () => this.runFlickerSequence());
  }

  private runFlickerSequence(): void {
    // Sits well BELOW the HUD (hearts/timer/object list) so those stay
    // fully legible throughout the flicker — only the room itself dims.
    const dimmer = this.add.rectangle(0, 0, this.scale.width, this.scale.height, 0x000000, 0)
      .setOrigin(0, 0)
      .setScrollFactor(0)
      .setDepth(Depths.UI - 1);

    const totalPulses = 8;
    const swapOnPulse = 4;
    let pulseCount = 0;

    const doPulse = () => {
      pulseCount++;

      // Objects glitch one pulse before the actual swap, so the jitter
      // resolves right as the new layout appears.
      if (pulseCount === swapOnPulse - 1) {
        this.boxes.forEach(b => b.glitch(this));
        this.interactables.forEach(o => o.glitch(this));
      }

      const goingDark = pulseCount % 2 === 1;
      this.tweens.add({
        targets: dimmer,
        alpha: goingDark ? Phaser.Math.FloatBetween(0.6, 0.9) : Phaser.Math.FloatBetween(0, 0.12),
        duration: Phaser.Math.Between(180, 340),
        onComplete: () => {
          if (pulseCount === swapOnPulse) {
            this.rebuildRoom();
          }
          if (pulseCount < totalPulses) {
            doPulse();
          } else {
            this.tweens.add({
              targets: dimmer,
              alpha: 0,
              duration: 300,
              onComplete: () => {
                dimmer.destroy();
                this.isResetting = false;
              },
            });
          }
        },
      });
    };
    doPulse();
  }

  /** Tears down all boxes/objects and rebuilds from a newly picked map. Player position is untouched. */
  /** Picks a random interactable's type from a maze layout to be this
   *  playthrough's key holder. Every maze map has exactly 10 distinct
   *  interactable types, so this is a uniform pick among all 10 — not
   *  weighted toward whatever the data file's own keyHolderType default is. */
  private pickMazeKeyHolder(map: MazeMap): InteractableType {
    return Phaser.Utils.Array.GetRandom(map.interactables).type;
  }

  private rebuildRoom(): void {
    this.boxes.forEach(b => b.forceRemove());
    this.interactables.forEach(o => o.forceRemove());
    this.boxes = [];
    this.hintBoxes = [];
    this.interactables = [];

    this.keyManager.cancelActiveKey();
    this.door.relock();

    // The key holder changes on every reset (new map for Freestyle/Daily,
    // re-rolled key holder for Maze), so any hints collected before this
    // point pointed at an object that's no longer the actual key holder —
    // they shouldn't still count. Same reason hintBoxes gets rebuilt above.
    this.hintsFound = [];
    this.updateHintsText();

    // Freestyle draws a brand-new random map on this penalty reroll — pure
    // Math.random(), never shared, which is fine since Freestyle has no
    // "same for everyone" requirement.
    //
    // Daily loops through exactly 5 freshly generated mazes per UTC day,
    // synced globally: iteration 0 -> 1 -> 2 -> 3 -> 4 -> 0 -> ... Every player's Nth
    // wrong-object dash on the same UTC day regenerates the exact same
    // maze, since each iteration's seed is a pure function of dayKey +
    // iteration number — no Math.random() involved, and a brand new
    // layout (not just a new key holder in the old one), so walls need
    // redrawing and the player's collision data needs updating too.
    //
    // Maze stays on whichever layout the player picked in MazeSelectScene —
    // switching layouts mid-run would defeat the point of choosing one, and
    // it'd mean redrawing walls the player hasn't finished exploring yet.
    if (this.mode === 'freestyle') {
      this.selectedMap = Phaser.Utils.Array.GetRandom(MAPS);
      this.activeKeyHolderType = this.selectedMap.keyHolderType;
    } else if (this.mode === 'daily') {
      this.dailyIteration = (this.dailyIteration + 1) % DAILY_ITERATIONS;
      const dailyMaze = generateDailyMaze(dailyMazeSeed(this.dayKey ?? 'unknown', this.dailyIteration));
      this.selectedMap = dailyMaze;
      this.currentWalls = dailyMaze.walls;
      this.activeKeyHolderType = dailyMaze.keyHolderType;
      this.createInteriorWalls();
      this.player.setWalls(this.currentWalls);
    } else if (this.mode === 'maze') {
      // Same layout/walls (the player chose this one), but a freshly
      // re-rolled key holder — so a wrong-object reset doesn't just put
      // the key right back in the same spot you already ruled out.
      this.activeKeyHolderType = this.pickMazeKeyHolder(this.selectedMap as MazeMap);
    }
    this.createBoxes();
    this.createInteractables();

    this.keyManager = new KeyManager(this, this.interactables, this.door, this.activeKeyHolderType);
    this.hintBoxManager = new HintBoxManager();
    this.hintBoxManager.assign(this.hintBoxes, this.activeKeyHolderType, this.difficulty.activeHintCount);
    this.updateObjectListText();
  }

  // ── Door ──────────────────────────────────────────────────────────

  private checkDoorInteraction(): void {
    if (this.player.locked) return;

    const dist = Phaser.Math.Distance.Between(
      this.player.x, this.player.y, this.door.centerX, this.door.centerY,
    );
    if (dist > 44) return;

    if (this.door.isLocked) {
      const pushAngle = Phaser.Math.Angle.Between(
        this.door.centerX, this.door.centerY, this.player.x, this.player.y,
      );
      this.player.x += Math.cos(pushAngle) * 6;
      this.player.y += Math.sin(pushAngle) * 6;
    } else {
      this.triggerWin();
    }
  }

  // ── Camera ────────────────────────────────────────────────────────

  private followCamera(): void {
    const cam    = this.cameras.main;
    const targetX = this.player.x - this.scale.width  / 2;
    const targetY = this.player.y - this.scale.height / 2;
    cam.scrollX += (targetX - cam.scrollX) * 0.09;
    cam.scrollY += (targetY - cam.scrollY) * 0.09;
  }

  // ── End states ────────────────────────────────────────────────────

  private triggerGameOver(): void {
    if (this.gameEnded) return;
    this.gameEnded = true;
    MusicManager.stop();
    MusicManager.playLoss(this);
    this.showEndScreen('GAME OVER', 'All hearts lost', false);
  }

  private triggerWin(): void {
    if (this.gameEnded) return;
    this.gameEnded = true;
    MusicManager.stop();
    MusicManager.playVictory(this);
    const timeMs = Math.round(this.elapsedMs);
    const seconds = (timeMs / 1000).toFixed(2);

    const clearedDifficulty = this.difficulty;
    // Only Freestyle/Maze ramp — next run in this mode starts a notch
    // harder. Daily is a no-op inside recordWin() itself.
    DifficultyManager.recordWin(this.mode);
    const upcomingDifficulty = DifficultyManager.current(this.mode);

    const beatPar = this.mode !== 'daily' && timeMs <= this.difficulty.parMs;
    const subtitle = this.mode === 'daily'
      ? `Time: ${seconds}s`
      : `Time: ${seconds}s${beatPar ? ' — beat par!' : ''}`;
    this.showEndScreen('ESCAPED', subtitle, true, timeMs, clearedDifficulty, upcomingDifficulty);
  }

  /** Shows a brief title/subtitle beat. From there:
   *  - Freestyle/Maze wins get a choice — jump straight into the next
   *    level (score submitted in the background either way) or go look
   *    at the leaderboard instead.
   *  - Everything else (losses, and any Daily result) goes straight to
   *    LeaderboardScene same as before, submitting the run's time first
   *    if the player actually escaped. */
  private showEndScreen(
    title: string,
    subtitle: string,
    isWin: boolean,
    timeMs = 0,
    clearedDifficulty?: DifficultySettings,
    upcomingDifficulty?: DifficultySettings,
  ): void {
    const w = this.scale.width;
    const h = this.scale.height;

    const overlay = this.add.rectangle(0, 0, w, h, 0x000000, 0)
      .setOrigin(0, 0)
      .setScrollFactor(0)
      .setDepth(Depths.UI + 10);

    this.tweens.add({ targets: overlay, fillAlpha: 0.85, duration: 350 });

    const titleText = this.add.text(w / 2, h / 2 - 40, title, {
      fontFamily: PIXEL_FONT,
      fontSize: '28px',
      color: isWin ? RetroPalette.phosphorHex : RetroPalette.dangerHex,
    })
      .setOrigin(0.5)
      .setScrollFactor(0)
      .setDepth(Depths.UI + 11)
      .setAlpha(0);

    const subtitleText = this.add.text(w / 2, h / 2 + 8, subtitle, {
      fontFamily: 'monospace',
      fontSize: '20px',
      color: RetroPalette.whiteHex,
      fontStyle: 'bold',
    })
      .setOrigin(0.5)
      .setScrollFactor(0)
      .setDepth(Depths.UI + 11)
      .setAlpha(0);

    const statusText = this.add.text(
      w / 2, h / 2 + 46,
      isWin ? 'Saving your time…' : 'Loading leaderboard…',
      {
        fontFamily: 'monospace',
        fontSize: '13px',
        color: isWin ? RetroPalette.phosphorHex : RetroPalette.mutedHex,
      },
    )
      .setOrigin(0.5)
      .setScrollFactor(0)
      .setDepth(Depths.UI + 11)
      .setAlpha(0);

    this.tweens.add({
      targets: [titleText, subtitleText, statusText],
      alpha: 1,
      duration: 350,
      delay: 150,
    });

    // Kicked off once, immediately — whether the player ends up looking at
    // the leaderboard or jumping straight into the next level, the score
    // (if any) should already be in flight rather than waiting on a choice.
    const leaderboardResult = (async (): Promise<{ top?: LeaderboardEntry[]; me?: LeaderboardEntry }> => {
      try {
        const res = isWin
          ? await submitScore(timeMs, this.mode, this.dayKey)
          : await fetchLeaderboard(this.mode, this.dayKey);
        return res ? { top: res.top, me: res.me } : {};
      } catch {
        // Leaderboard is best-effort — LeaderboardScene handles missing data.
        return {};
      }
    })();

    const goToLeaderboard = async (): Promise<void> => {
      const { top, me } = await leaderboardResult;
      this.scene.start('LeaderboardScene', {
        top, me, isWin, mode: this.mode, mapIndex: this.mapIndex, dayKey: this.dayKey,
      });
    };

    // Only escaping a Freestyle/Maze run offers this — Daily has no level
    // ramp to continue into, and a loss has nothing to "continue" from.
    const offerNextLevel = isWin && (this.mode === 'freestyle' || this.mode === 'maze')
      && clearedDifficulty !== undefined && upcomingDifficulty !== undefined;

    const showLevelPrompt = (): void => {
      const cleared = clearedDifficulty!;
      const upcoming = upcomingDifficulty!;
      const leveledUp = upcoming.tier > cleared.tier;

      statusText.setText(`LEVEL ${cleared.tier + 1} COMPLETE`);

      const buttonY = h / 2 + 84;
      const nextLabel = leveledUp ? `NEXT: LEVEL ${upcoming.tier + 1} →` : 'PLAY ON →';

      const nextBtn = this.add.text(w / 2, buttonY, nextLabel, {
        fontFamily: 'monospace',
        fontSize: '16px',
        color: RetroPalette.phosphorHex,
        fontStyle: 'bold',
        stroke: '#000000',
        strokeThickness: 3,
      })
        .setOrigin(0.5)
        .setScrollFactor(0)
        .setDepth(Depths.UI + 11)
        .setAlpha(0)
        .setInteractive({ useHandCursor: true });

      const leaderboardBtn = this.add.text(w / 2, buttonY + 30, 'View leaderboard instead', {
        fontFamily: 'monospace',
        fontSize: '13px',
        color: RetroPalette.mutedHex,
        fontStyle: 'bold',
      })
        .setOrigin(0.5)
        .setScrollFactor(0)
        .setDepth(Depths.UI + 11)
        .setAlpha(0)
        .setInteractive({ useHandCursor: true });

      this.tweens.add({ targets: [nextBtn, leaderboardBtn], alpha: 1, duration: 250 });

      nextBtn.on('pointerover', () => nextBtn.setColor(RetroPalette.whiteHex));
      nextBtn.on('pointerout', () => nextBtn.setColor(RetroPalette.phosphorHex));
      nextBtn.on('pointerdown', () => {
        this.scene.start('GameScene', {
          mode: this.mode,
          mazeIndex: this.mode === 'maze' ? this.mazeIndex : undefined,
        });
      });

      leaderboardBtn.on('pointerover', () => leaderboardBtn.setColor(RetroPalette.whiteHex));
      leaderboardBtn.on('pointerout', () => leaderboardBtn.setColor(RetroPalette.mutedHex));
      leaderboardBtn.on('pointerdown', () => { void goToLeaderboard(); });
    };

    // A short beat so the title/time actually registers before either the
    // leaderboard or the next-level prompt takes over.
    this.time.delayedCall(1200, () => {
      if (offerNextLevel) showLevelPrompt();
      else void goToLeaderboard();
    });
  }
}
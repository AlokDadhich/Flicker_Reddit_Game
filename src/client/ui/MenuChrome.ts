import Phaser from 'phaser';
import { Depths } from '../constants/Depths';
import { RetroPalette } from '../theme/RetroTheme';

/**
 * Shared visual chrome for the non-gameplay menu scenes (Home,
 * Leaderboard, Maze Select). Before this, each scene hand-rolled its own
 * flat Rectangle panels/buttons with hard 2px borders and no CRT dressing
 * — functional, but visibly flatter than the splash screen and GameScene.
 * Routing all three menu scenes through the same helpers here keeps that
 * "one arcade cabinet" look consistent instead of a patchwork of screens.
 */

/** One corner radius for every rounded panel/button across the menu
 *  scenes, so the whole flow reads as a single consistent shape language. */
export const MENU_RADIUS = 10;

/**
 * Faint CRT scanlines for menu screens — deliberately NOT GameScene's full
 * RetroOverlay. That overlay's radial vignette is tuned to pair with
 * FogOfWar's own darkness (the two together are what makes the flashlight
 * effect read correctly in the room); layered on its own over Home,
 * Leaderboard, or Maze Select it just darkened the corners enough to fog
 * out real UI content — the "how to play" text, leaderboard rows, and
 * maze cards were all getting harder to read near the edges, which is a
 * bug, not a style choice. This keeps the scanline texture (the detail
 * that actually reads as "same cabinet as the game") without the
 * vignette's darkening.
 */
export class MenuOverlay {
  private scene: Phaser.Scene;
  private scanlines: Phaser.GameObjects.Graphics;

  constructor(scene: Phaser.Scene) {
    this.scene = scene;
    this.scanlines = scene.add.graphics().setScrollFactor(0).setDepth(Depths.UI + 3);
    this.draw();
    scene.scale.on('resize', this.onResize, this);
  }

  private draw(): void {
    const g = this.scanlines;
    const w = this.scene.scale.width;
    const h = this.scene.scale.height;
    g.clear();
    g.fillStyle(0x000000, 0.08);
    for (let y = 0; y < h; y += 3) {
      g.fillRect(0, y, w, 1);
    }
  }

  private onResize(): void {
    this.draw();
  }

  /** Callers MUST call this on scene shutdown (`this.events.once('shutdown', ...)`)
   *  or the resize listener above leaks across restarts. */
  destroy(): void {
    this.scene.scale.off('resize', this.onResize, this);
    this.scanlines.destroy();
  }
}

/** Faint phosphor grid + the lightweight scanline overlay above. Returns
 *  the MenuOverlay instance — callers MUST destroy it on scene shutdown. */
export function addMenuBackdrop(scene: Phaser.Scene, w: number, h: number): MenuOverlay {
  scene.cameras.main.setBackgroundColor(RetroPalette.bg);

  const g = scene.add.graphics().setDepth(Depths.FLOOR);
  g.fillStyle(RetroPalette.panel, 1);
  g.fillRect(0, 0, w, h);
  g.lineStyle(1, RetroPalette.phosphor, 0.05);
  for (let x = 0; x < w; x += 40) g.lineBetween(x, 0, x, h);
  for (let y = 0; y < h; y += 40) g.lineBetween(0, y, w, y);

  return new MenuOverlay(scene);
}

/** Adds a soft glow behind a title/headline Text object, matching the
 *  `text-shadow` glow on the splash screen's "FLICKER" logo. Purely
 *  additive — call after creating the text. */
export function applyGlow(text: Phaser.GameObjects.Text, color: string = RetroPalette.phosphorHex, blur = 10): void {
  text.setShadow(0, 0, color, blur, false, true);
}

export interface RoundedPanelOptions {
  fill?: number;
  fillAlpha?: number;
  stroke?: number;
  strokeAlpha?: number;
  strokeWidth?: number;
  radius?: number;
}

/** A soft-cornered panel background. Phaser's Rectangle GameObject has no
 *  rounded-corner support, so this is drawn with Graphics instead — purely
 *  decorative, not interactive. */
export function drawRoundedPanel(
  scene: Phaser.Scene,
  x: number,
  y: number,
  w: number,
  h: number,
  opts: RoundedPanelOptions = {}
): Phaser.GameObjects.Graphics {
  const {
    fill = RetroPalette.panelLight,
    fillAlpha = 0.92,
    stroke,
    strokeAlpha = 0.5,
    strokeWidth = 2,
    radius = MENU_RADIUS,
  } = opts;

  const g = scene.add.graphics().setDepth(Depths.UI);
  g.fillStyle(fill, fillAlpha);
  g.fillRoundedRect(x - w / 2, y - h / 2, w, h, radius);
  if (stroke !== undefined) {
    g.lineStyle(strokeWidth, stroke, strokeAlpha);
    g.strokeRoundedRect(x - w / 2, y - h / 2, w, h, radius);
  }
  return g;
}

export interface MenuButtonOptions {
  fill: number;
  fillAlpha?: number;
  hoverAlpha?: number;
  stroke?: number;
  strokeAlpha?: number;
  textColor?: string;
  fontFamily: string;
  fontSize: string;
  radius?: number;
}

export interface MenuButtonHandle {
  bg: Phaser.GameObjects.Graphics;
  zone: Phaser.GameObjects.Zone;
  label: Phaser.GameObjects.Text;
  /** Redraws the button in a new fill color (e.g. Daily switching to its
   *  "completed" look) without touching size/position/label. */
  setFill(color: number, alpha?: number): void;
  setLabelText(text: string): void;
}

/**
 * A rounded, hoverable, clickable menu button. The visual is a Graphics
 * rounded-rect (redrawable, since Graphics has no persistent "fill color"
 * property to just re-set); input is handled by a separate invisible Zone
 * on top, since Graphics objects don't hit-test their own rounded shape —
 * a plain rectangular hit area at these corner radii is close enough that
 * the difference is imperceptible in practice.
 */
export function createMenuButton(
  scene: Phaser.Scene,
  x: number,
  y: number,
  w: number,
  h: number,
  label: string,
  opts: MenuButtonOptions,
  onClick: () => void
): MenuButtonHandle {
  const radius = opts.radius ?? MENU_RADIUS;
  let fillColor = opts.fill;
  let fillAlpha = opts.fillAlpha ?? 1;

  const bg = scene.add.graphics().setDepth(Depths.UI);

  const redraw = () => {
    bg.clear();
    bg.fillStyle(fillColor, fillAlpha);
    bg.fillRoundedRect(x - w / 2, y - h / 2, w, h, radius);
    if (opts.stroke !== undefined) {
      bg.lineStyle(2, opts.stroke, opts.strokeAlpha ?? 0.9);
      bg.strokeRoundedRect(x - w / 2, y - h / 2, w, h, radius);
    }
  };
  redraw();

  const labelText = scene.add.text(x, y, label, {
    fontFamily: opts.fontFamily,
    fontSize: opts.fontSize,
    color: opts.textColor ?? RetroPalette.whiteHex,
  }).setOrigin(0.5).setDepth(Depths.UI + 1);

  const hoverAlpha = opts.hoverAlpha ?? 0.85;
  const zone = scene.add.zone(x, y, w, h)
    .setOrigin(0.5)
    .setInteractive({ useHandCursor: true })
    .setDepth(Depths.UI + 2);

  zone.on('pointerover', () => bg.setAlpha(hoverAlpha));
  zone.on('pointerout', () => bg.setAlpha(1));
  zone.on('pointerdown', onClick);

  return {
    bg,
    zone,
    label: labelText,
    setFill(color: number, alpha = 1) {
      fillColor = color;
      fillAlpha = alpha;
      redraw();
    },
    setLabelText(text: string) {
      labelText.setText(text);
    },
  };
}
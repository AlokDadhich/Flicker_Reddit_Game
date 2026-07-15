import Phaser from 'phaser';
import { Depths } from '../constants/Depths';
import { MAZE_MAPS } from '../data/MazeMaps';
import { PIXEL_FONT, RetroPalette } from '../theme/RetroTheme';
import { addMenuBackdrop, applyGlow, drawRoundedPanel, type MenuOverlay } from '../ui/MenuChrome';

const ACCENT = RetroPalette.amber;
const ACCENT_HEX = RetroPalette.amberHex;

export class MazeSelectScene extends Phaser.Scene {
  private resizeDebounce?: Phaser.Time.TimerEvent;
  private overlay?: MenuOverlay;

  constructor() {
    super({ key: 'MazeSelectScene' });
  }

  private handleResize = (): void => {
    this.resizeDebounce?.remove();
    this.resizeDebounce = this.time.delayedCall(150, () => this.scene.restart());
  };

  create(): void {
    const w = this.scale.width;
    const h = this.scale.height;

    this.scale.off('resize', this.handleResize);
    this.scale.on('resize', this.handleResize);

    this.overlay = addMenuBackdrop(this, w, h);
    this.events.once('shutdown', () => this.overlay?.destroy());

    const title = this.add.text(w / 2, 46, 'CHOOSE YOUR MAZE', {
      fontFamily: PIXEL_FONT,
      fontSize: '20px',
      color: RetroPalette.whiteHex,
    }).setOrigin(0.5).setDepth(Depths.UI);
    applyGlow(title, ACCENT_HEX, 10);

    this.add.text(w / 2, 82, '5 walled layouts — pick one and navigate your way to the key', {
      fontFamily: 'monospace',
      fontSize: '13px',
      color: RetroPalette.mutedHex,
      fontStyle: 'bold',
    }).setOrigin(0.5).setDepth(Depths.UI);

    // Responsive grid instead of one fixed-width row: on a wide desktop
    // canvas this still comes out as a single row (same look as before),
    // but on a narrow phone screen it wraps to 2-3 cards per row instead
    // of running off both edges.
    //
    // Previously cardH was a fixed 150px regardless of viewport height,
    // and the grid was centered on the full screen height with no regard
    // for the title/subtitle above or the "Back to Home" link below — on
    // a short mobile webview (5 cards wrapping to 3 rows at 150px each,
    // plus gaps) that easily added up to more vertical space than the
    // viewport actually had, pushing the top and/or bottom rows off
    // screen. Now cardH is derived from whatever's actually left after
    // reserving real space for the header and footer, so the grid always
    // fits between them. minCardW is also lower than before (128 instead
    // of 150) so a typical phone width (~360-430px) gets 2 columns instead
    // of 1 — halving the row count is what actually keeps 5 cards inside
    // a short viewport; a height floor alone can't do that on its own
    // without shrinking the card past legibility.
    const sideMargin = 24;
    const gap = 14;
    const minCardW = 128;
    const maxCardW = 200;
    const availW = w - sideMargin * 2;

    let cols = Math.max(1, Math.floor((availW + gap) / (minCardW + gap)));
    cols = Math.min(cols, MAZE_MAPS.length);
    const cardW = Math.min(maxCardW, Math.floor((availW - gap * (cols - 1)) / cols));

    const rowGap = 14;
    const rows = Math.ceil(MAZE_MAPS.length / cols);

    const reservedTop = 116; // below the title (46) + subtitle (82)
    const reservedBottom = 70; // above the "Back to Home" link (h - 40)
    const availH = Math.max(0, h - reservedTop - reservedBottom);
    const maxCardH = 150;
    const minCardH = 70;
    // Clamp DOWNWARD only — unlike a two-sided clamp, this never forces
    // cardH above what actually fits in availH, so the grid can't grow
    // taller than the reserved band just because minCardH says so. Below
    // minCardH the card shrinks past comfortable legibility, so text on
    // compact cards is scaled down separately instead of holding the
    // card artificially tall.
    const cardH = Math.max(minCardH, Math.min(maxCardH, Math.floor((availH - rowGap * (rows - 1)) / rows)));
    const compact = cardH < 110;

    const gridW = cardW * cols + gap * (cols - 1);
    const gridH = cardH * rows + rowGap * (rows - 1);
    const startX = w / 2 - gridW / 2 + cardW / 2;
    // Center within the reserved region (not the full screen height) so
    // the grid never creeps up into the header or down past the footer.
    const startY = reservedTop + Math.max(0, (availH - gridH) / 2) + cardH / 2;

    MAZE_MAPS.forEach((maze, i) => {
      const col = i % cols;
      const row = Math.floor(i / cols);
      const x = startX + col * (cardW + gap);
      const y = startY + row * (cardH + rowGap);
      this.buildMazeCard(x, y, cardW, cardH, i, maze.name, maze.walls.length, compact);
    });

    const backLink = this.add.text(w / 2, h - 40, '← Back to Home', {
      fontFamily: 'monospace',
      fontSize: '13px',
      color: RetroPalette.phosphorDimHex,
      fontStyle: 'bold',
    }).setOrigin(0.5).setDepth(Depths.UI).setInteractive({ useHandCursor: true });
    backLink.on('pointerover', () => backLink.setColor(RetroPalette.whiteHex));
    backLink.on('pointerout', () => backLink.setColor(RetroPalette.phosphorDimHex));
    backLink.on('pointerdown', () => this.scene.start('HomeScene'));
  }

  private buildMazeCard(
    x: number,
    y: number,
    w: number,
    h: number,
    index: number,
    name: string,
    wallCount: number,
    compact = false
  ): void {
    // Rounded panel for the visual, plus a separate invisible Zone on top
    // for input — Graphics (used for the rounded rect) doesn't hit-test
    // its own shape the way a Rectangle GameObject does.
    const bg = drawRoundedPanel(this, x, y, w, h, {
      fill: RetroPalette.panelLight,
      fillAlpha: 0.9,
      stroke: ACCENT,
      strokeAlpha: 0.55,
      strokeWidth: 2,
    });

    const labelTopPad = compact ? 18 : 26;
    const labelBottomPad = compact ? 16 : 24;

    this.add.text(x, y - h / 2 + labelTopPad, `MAZE ${index + 1}`, {
      fontFamily: PIXEL_FONT,
      fontSize: compact ? '8px' : '9px',
      color: ACCENT_HEX,
    }).setOrigin(0.5).setDepth(Depths.UI + 1);

    this.add.text(x, y - (compact ? 2 : 6), name, {
      fontFamily: 'monospace',
      fontSize: compact ? '13px' : '16px',
      color: RetroPalette.whiteHex,
      fontStyle: 'bold',
      wordWrap: { width: w - 24 },
      align: 'center',
    }).setOrigin(0.5).setDepth(Depths.UI + 1);

    this.add.text(x, y + h / 2 - labelBottomPad, `${wallCount} wall segments`, {
      fontFamily: 'monospace',
      fontSize: compact ? '10px' : '11px',
      color: RetroPalette.mutedHex,
      fontStyle: 'bold',
    }).setOrigin(0.5).setDepth(Depths.UI + 1);

    const zone = this.add.zone(x, y, w, h)
      .setOrigin(0.5)
      .setInteractive({ useHandCursor: true })
      .setDepth(Depths.UI + 2);

    zone.on('pointerover', () => bg.setAlpha(0.85));
    zone.on('pointerout', () => bg.setAlpha(1));
    zone.on('pointerdown', () => this.scene.start('GameScene', { mode: 'maze', mazeIndex: index }));
  }
}
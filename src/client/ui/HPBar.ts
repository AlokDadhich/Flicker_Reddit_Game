import Phaser from 'phaser';
import { Depths } from '../constants/Depths';
import { RetroPalette } from '../theme/RetroTheme';

// Classic 8-bit heart-icon bitmap (7 cols x 6 rows) — chunky square pixels
// instead of smooth circles/curves, to match the rest of the retro pass.
const HEART_BITMAP = [
  '.XX.XX.',
  'XXXXXXX',
  'XXXXXXX',
  '.XXXXX.',
  '..XXX..',
  '...X...',
];

export class HPBar {

  private static readonly HEART_SIZE = 20;
  private static readonly GAP = 6;
  private static readonly PAD_X = 16;

  private scene:     Phaser.Scene;
  private gfx:       Phaser.GameObjects.Graphics;
  private maxHP:     number;
  private currentHP: number;
  private flashTimer = 0;
  private isDead_    = false;
  private hitScale   = 1;
  private beatTimer  = 0;

  constructor(scene: Phaser.Scene, maxHP: number) {
    this.scene     = scene;
    this.maxHP     = maxHP;
    this.currentHP = maxHP;

    this.gfx = scene.add.graphics()
      .setDepth(Depths.UI_ALWAYS_ON_TOP)
      .setScrollFactor(0);
  }

  get isDead(): boolean { return this.isDead_; }
  get hearts(): number { return this.currentHP; }

  /** Total width of the hearts pill, including its padding — lets other
   *  HUD elements (e.g. the mute button) sit flush against it without
   *  duplicating the pill-width math from draw() below. */
  get width(): number {
    return this.maxHP * (HPBar.HEART_SIZE + HPBar.GAP) + 10 + HPBar.PAD_X - 8;
  }

  loseHeart(): void {
    if (this.isDead_ || this.currentHP <= 0) return;
    this.currentHP--;
    this.flashTimer = 300;
    this.hitScale   = 1.35; // pops on hit, eases back in update()
    this.scene.cameras.main.flash(180, 120, 0, 0, false);
    if (this.currentHP <= 0) this.isDead_ = true;
  }

  update(): void {
    if (this.flashTimer > 0) this.flashTimer -= 16;
    if (this.hitScale > 1) this.hitScale = Math.max(1, this.hitScale - 0.03);
    this.beatTimer += 16;
    this.draw();
  }

  private draw(): void {
    const g   = this.gfx;
    const px  = HPBar.PAD_X;
    const py  = 16;
    const hs  = HPBar.HEART_SIZE;
    const gap = HPBar.GAP;

    g.clear();

    // Hard-edged pill (no rounded corners, thick dark border) — reads as
    // an old arcade HUD panel rather than a smooth modern chip.
    const pillW = this.maxHP * (hs + gap) + 10;
    const pillH = hs + 16;
    g.fillStyle(0x000000, 0.7);
    g.fillRect(px - 8, py - 6, pillW, pillH);
    g.lineStyle(2, RetroPalette.phosphorDim, 0.7);
    g.strokeRect(px - 8, py - 6, pillW, pillH);

    // Low-heart heartbeat pulse — subtle, only when at 1 heart left
    const lowHp = this.currentHP === 1;
    const beat  = lowHp ? 1 + Math.sin(this.beatTimer / 180) * 0.1 : 1;

    for (let i = 0; i < this.maxHP; i++) {
      const hx     = px + i * (hs + gap);
      const hy     = py;
      const filled = i < this.currentHP;
      const pulse  = this.flashTimer > 0 && filled;
      const hitPop = (i === this.currentHP && this.hitScale > 1) ? this.hitScale : 1;
      const scale  = filled && i === this.currentHP - 1 ? beat * hitPop : hitPop;

      this.drawHeart(hx, hy, hs, filled, pulse, scale);
    }
  }

  /** Draws one heart as a grid of chunky square "pixels" (see HEART_BITMAP)
   *  instead of smooth circles/triangles — the blocky 8-bit look reads as
   *  intentional pixel art rather than a low-res curve. */
  private drawHeart(
    x: number, y: number, size: number,
    filled: boolean, pulse: boolean, scale: number,
  ): void {
    const g    = this.gfx;
    const cols = HEART_BITMAP[0]!.length;
    const rows = HEART_BITMAP.length;
    const cell = (size * scale) / cols;
    const cx   = x + size / 2;
    const cy   = y + size / 2;
    const ox   = cx - (cols * cell) / 2;
    const oy   = cy - (rows * cell) / 2;

    const color = filled ? (pulse ? RetroPalette.amber : RetroPalette.danger) : RetroPalette.border;

    g.fillStyle(color, filled ? 1 : 0.8);
    for (let row = 0; row < rows; row++) {
      const line = HEART_BITMAP[row]!;
      for (let col = 0; col < cols; col++) {
        if (line[col] !== 'X') continue;
        g.fillRect(ox + col * cell, oy + row * cell, cell + 0.5, cell + 0.5);
      }
    }
  }
}

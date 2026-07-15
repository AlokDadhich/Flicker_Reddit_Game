import Phaser from 'phaser';
import { Depths } from '../constants/Depths';
import { PIXEL_FONT, RetroPalette } from '../theme/RetroTheme';

export class Door {
  readonly centerX: number;
  readonly centerY: number;

  private locked = true;
  private gfx: Phaser.GameObjects.Graphics;
  private label: Phaser.GameObjects.Text;

  constructor(scene: Phaser.Scene, x: number, y: number) {
    this.centerX = x;
    this.centerY = y;
    this.gfx = scene.add.graphics().setDepth(Depths.FOG + 0.5);
    this.label = scene.add.text(x, y + 36, 'EXIT', {
      fontFamily: PIXEL_FONT,
      fontSize: '9px',
      color: RetroPalette.dangerHex,
      stroke: '#000000',
      strokeThickness: 3,
    }).setOrigin(0.5).setDepth(Depths.FOG + 0.6);
    this.draw();
  }

  get isLocked(): boolean { return this.locked; }

  unlock(): void {
    this.locked = false;
    this.draw();
  }

  relock(): void {
    this.locked = true;
    this.draw();
  }

  private draw(): void {
    const g = this.gfx;
    const x = this.centerX;
    const y = this.centerY;

    // Portrait door shape (taller than wide), not the old flat slot — this
    // reads as an actual door rather than a floor hatch. Sized close to the
    // boxes/props around it rather than towering over them.
    const w = 30;
    const h = 48;

    const panelColor = this.locked ? 0x5a2020 : 0x2f5a35;
    const panelInsetColor = this.locked ? 0x6e2828 : 0x3a6e42;
    const handleColor = this.locked ? 0xff5555 : 0x55ff88;

    g.clear();

    // Frame
    g.fillStyle(0x2a1f1a);
    g.fillRect(x - w / 2 - 4, y - h / 2 - 4, w + 8, h + 8);
    g.lineStyle(2, 0x000000, 0.8);
    g.strokeRect(x - w / 2 - 4, y - h / 2 - 4, w + 8, h + 8);

    // Door panel
    g.fillStyle(panelColor);
    g.fillRect(x - w / 2, y - h / 2, w, h);
    g.lineStyle(2, 0x000000, 0.7);
    g.strokeRect(x - w / 2, y - h / 2, w, h);

    // Two recessed panel insets — the classic "paneled door" look.
    const margin = 4;
    const insetW = w - margin * 2;
    const insetH = (h - margin * 3) / 2;
    g.fillStyle(panelInsetColor, 0.6);
    g.fillRect(x - insetW / 2, y - h / 2 + margin, insetW, insetH);
    g.fillRect(x - insetW / 2, y - h / 2 + margin * 2 + insetH, insetW, insetH);
    g.lineStyle(1, 0x000000, 0.5);
    g.strokeRect(x - insetW / 2, y - h / 2 + margin, insetW, insetH);
    g.strokeRect(x - insetW / 2, y - h / 2 + margin * 2 + insetH, insetW, insetH);

    // Handle — offset to one side like a real doorknob, not centered.
    g.fillStyle(0x000000, 0.4);
    g.fillCircle(x + w / 2 - 7, y + 1, 4);
    g.fillStyle(handleColor, 1);
    g.fillCircle(x + w / 2 - 7, y, 3.5);

    this.label.setColor(this.locked ? '#ff8080' : '#8dffb0');
  }
}
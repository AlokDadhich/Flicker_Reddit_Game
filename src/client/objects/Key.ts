import Phaser from 'phaser';
import { Depths } from '../constants/Depths';

export class Key {
  x: number;
  y: number;
  collected = false;

  private gfx: Phaser.GameObjects.Graphics;
  private bobTimer = 0;
  private pulseTimer = 0;

  constructor(scene: Phaser.Scene, x: number, y: number) {
    this.x = x;
    this.y = y;
    this.gfx = scene.add.graphics().setDepth(Depths.PICKUPS);
    this.draw();
  }

  update(delta: number): void {
    if (this.collected) return;
    this.bobTimer += delta;
    this.pulseTimer += delta;
    this.draw();
  }

  private draw(): void {
    const g = this.gfx;
    const bob = Math.sin(this.bobTimer / 250) * 5;
    const y = this.y + bob;
    const pulse = 1 + Math.sin(this.pulseTimer / 200) * 0.15;

    g.clear();

    // Wider, pulsing glow so it reads from further away
    g.fillStyle(0xffd54a, 0.22 * pulse);
    g.fillCircle(this.x, y, 34);
    g.fillStyle(0xffd54a, 0.14 * pulse);
    g.fillCircle(this.x, y, 22);

    // Key shape — bigger, brighter gold, thick black outline
    g.fillStyle(0xffe066, 1);
    g.fillCircle(this.x - 8, y, 8);
    g.fillRect(this.x - 2, y - 3, 20, 6);
    g.fillRect(this.x + 10, y + 3, 4, 6);
    g.fillRect(this.x + 16, y + 3, 4, 7);

    g.lineStyle(2, 0x6b4e10, 1);
    g.strokeCircle(this.x - 8, y, 8);
    g.strokeRect(this.x - 2, y - 3, 20, 6);
  }

  destroy(): void {
    this.gfx.destroy();
  }
}
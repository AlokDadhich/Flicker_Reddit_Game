import Phaser from 'phaser';
import { Depths } from '../constants/Depths';

const VIGNETTE_KEY = 'retro-vignette-gradient';

/**
 * Old-arcade-cabinet dressing: a faint green/amber phosphor tint, a dark
 * vignette pulling the corners down, and horizontal scanlines — all
 * screen-fixed (scrollFactor 0) so they sit over the whole frame
 * regardless of camera movement.
 */
export class RetroOverlay {
  private scene: Phaser.Scene;
  private tint: Phaser.GameObjects.Rectangle;
  private vignette: Phaser.GameObjects.Image;
  private scanlines: Phaser.GameObjects.Graphics;

  constructor(scene: Phaser.Scene) {
    this.scene = scene;
    this.ensureVignetteTexture();

    this.tint = scene.add.rectangle(0, 0, scene.scale.width, scene.scale.height, 0x1a3320, 0.05)
      .setOrigin(0, 0)
      .setScrollFactor(0)
      .setDepth(Depths.UI + 1);

    this.vignette = scene.add.image(0, 0, VIGNETTE_KEY)
      .setOrigin(0, 0)
      .setScrollFactor(0)
      .setDepth(Depths.UI + 2)
      .setDisplaySize(scene.scale.width, scene.scale.height);

    this.scanlines = scene.add.graphics()
      .setScrollFactor(0)
      .setDepth(Depths.UI + 3);
    this.drawScanlines();

    scene.scale.on('resize', this.onResize, this);
  }

  private ensureVignetteTexture(): void {
    if (this.scene.textures.exists(VIGNETTE_KEY)) return;

    const size = 512;
    const tex = this.scene.textures.createCanvas(VIGNETTE_KEY, size, size)!;
    const ctx = tex.getContext();
    const r = size / 2;

    const grad = ctx.createRadialGradient(r, r, r * 0.3, r, r, r);
    grad.addColorStop(0,   'rgba(0,0,0,0)');
    grad.addColorStop(0.7, 'rgba(0,0,0,0.4)');
    grad.addColorStop(1,   'rgba(0,0,0,0.88)');

    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
    tex.refresh();
  }

  private drawScanlines(): void {
    const g = this.scanlines;
    const w = this.scene.scale.width;
    const h = this.scene.scale.height;
    g.clear();
    g.fillStyle(0x000000, 0.14);
    for (let y = 0; y < h; y += 3) {
      g.fillRect(0, y, w, 1);
    }
  }

  private onResize(): void {
    const w = this.scene.scale.width;
    const h = this.scene.scale.height;
    this.tint.setSize(w, h);
    this.vignette.setDisplaySize(w, h);
    this.drawScanlines();
  }

  destroy(): void {
    this.scene.scale.off('resize', this.onResize, this);
    this.tint.destroy();
    this.vignette.destroy();
    this.scanlines.destroy();
  }
}

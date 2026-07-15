import Phaser from 'phaser';
import { Depths } from '../constants/Depths';

export class Box {

  private gfx:        Phaser.GameObjects.Graphics;
  private _destroyed  = false;

  readonly centerX: number;
  readonly centerY: number;
  readonly isHintBox: boolean;

  private static readonly SIZE = 44;

  constructor(scene: Phaser.Scene, x: number, y: number, isHintBox: boolean = false) {
    this.centerX = x;
    this.centerY = y;
    this.isHintBox = isHintBox;
    this.gfx     = scene.add.graphics().setDepth(Depths.BOXES);
    this.draw();
  }

  get destroyed(): boolean { return this._destroyed; }

  // ── Draw ─────────────────────────────────────────────────────────

  private draw(): void {
    const g = this.gfx;
    const s = Box.SIZE;
    const x = this.centerX - s / 2;
    const y = this.centerY - s / 2;

    g.clear();

    // Grounded shadow
    g.fillStyle(0x000000, 0.3);
    g.fillEllipse(this.centerX + 3, this.centerY + s / 2 + 2, s * 0.85, 11);

    // Base body
    g.fillStyle(0x8a5a30);
    g.fillRect(x, y, s, s);

    // Vertical planks — alternating shade for realism
    const plankW = s / 3;
    g.fillStyle(0x7c5029, 1);
    g.fillRect(x + plankW, y, plankW, s);

    // Fake top-down lighting: lighter band along the top edge,
    // darker band along the bottom — flat rects, no gradient
    g.fillStyle(0xa9784a, 0.55);
    g.fillRect(x, y, s, s * 0.22);
    g.fillStyle(0x000000, 0.18);
    g.fillRect(x, y + s * 0.78, s, s * 0.22);

    // Plank seams
    g.lineStyle(1, 0x5a3a1c, 0.9);
    g.lineBetween(x + plankW, y + 1, x + plankW, y + s - 1);
    g.lineBetween(x + plankW * 2, y + 1, x + plankW * 2, y + s - 1);

    // Wood grain flecks
    for (let i = 0; i < 5; i++) {
      const gx = x + 4 + Math.random() * (s - 8);
      const gy = y + 4 + Math.random() * (s - 8);
      g.lineStyle(1, 0x5a3a1c, 0.35);
      g.lineBetween(gx, gy, gx + 4 + Math.random() * 4, gy);
    }

    // Metal band with highlight/shadow edge for a beveled look
    g.fillStyle(0x2c2c2c, 1);
    g.fillRect(x, y + s / 2 - 4, s, 8);
    g.fillStyle(0x6a6a6a, 0.8);
    g.fillRect(x, y + s / 2 - 4, s, 2);       // top highlight
    g.fillStyle(0x111111, 0.8);
    g.fillRect(x, y + s / 2 + 2, s, 2);       // bottom shadow

    // Outer border
    g.lineStyle(2, 0x4a3018, 1);
    g.strokeRect(x, y, s, s);

    // Top-left highlight edge (light source cue)
    g.lineStyle(1, 0xd9b077, 0.7);
    g.lineBetween(x + 1, y + 1, x + s - 2, y + 1);
    g.lineBetween(x + 1, y + 1, x + 1, y + s - 2);

    // Bottom-right shadow edge
    g.lineStyle(1, 0x2a1a0c, 0.6);
    g.lineBetween(x + s - 1, y + 2, x + s - 1, y + s - 1);
    g.lineBetween(x + 2, y + s - 1, x + s - 1, y + s - 1);

    // Corner rivets with mini highlight for a domed look
    const rivets = [
      [x + 5,     y + 5    ],
      [x + s - 5, y + 5    ],
      [x + 5,     y + s - 5],
      [x + s - 5, y + s - 5],
    ];
    rivets.forEach(([rx, ry]) => {
      g.fillStyle(0x1a1a1a, 1);
      g.fillCircle(rx, ry, 3.2);
      g.fillStyle(0x999999, 0.9);
      g.fillCircle(rx - 0.8, ry - 0.8, 1);
      g.lineStyle(0.5, 0x777777, 0.9);
      g.strokeCircle(rx, ry, 3.2);
    });
  }

  // ── Shatter ──────────────────────────────────────────────────────

  /** Brief digital-glitch jitter — used right before the room resets. */
  glitch(scene: Phaser.Scene): void {
    if (this._destroyed) return;
    const g = this.gfx;
    const dx = Phaser.Math.Between(-5, 5);
    const dy = Phaser.Math.Between(-3, 3);
    scene.tweens.add({
      targets: g,
      x: `+=${dx}`,
      y: `+=${dy}`,
      alpha: 0.25,
      duration: 50,
      yoyo: true,
      repeat: 5,
      onComplete: () => {
        if (!this._destroyed) { g.setPosition(0, 0); g.setAlpha(1); }
      },
    });
  }

  /** Silent cleanup with no shard effect — used when the room resets. */
  forceRemove(): void {
    if (this._destroyed) return;
    this._destroyed = true;
    this.gfx.destroy();
  }

  shatter(scene: Phaser.Scene): void {
    this._destroyed = true;
    this.gfx.destroy();

    const cx = this.centerX;
    const cy = this.centerY;

    type Shard = {
      x: number; y: number;
      vx: number; vy: number;
      angle: number; spin: number;
      life: number; maxLife: number;
      w: number; h: number;
      color: number;
    };

    const COLORS  = [0x8a5a30, 0x7c5029, 0x4a3018, 0x2c2c2c, 0xd9b077];
    const COUNT   = 16;
    const shards: Shard[] = [];

    for (let i = 0; i < COUNT; i++) {
      const angle = (i / COUNT) * Math.PI * 2 + (Math.random() - 0.5) * 0.8;
      const speed = 100 + Math.random() * 220;
      shards.push({
        x:       cx + (Math.random() - 0.5) * 20,
        y:       cy + (Math.random() - 0.5) * 20,
        vx:      Math.cos(angle) * speed,
        vy:      Math.sin(angle) * speed,
        angle:   Math.random() * Math.PI * 2,
        spin:    (Math.random() - 0.5) * 18,
        life:    350 + Math.random() * 400,
        maxLife: 750,
        w:       5 + Math.random() * 12,
        h:       3 + Math.random() * 7,
        color:   COLORS[Math.floor(Math.random() * COLORS.length)],
      });
    }

    // Shard animation — manual rotation math, no flash ring
    const shardGfx = scene.add.graphics().setDepth(Depths.PARTICLES);

    const ticker = scene.time.addEvent({
      delay:    16,
      loop:     true,
      callback: () => {
        shardGfx.clear();
        const DT      = 0.016;
        let   anyAlive = false;

        shards.forEach(s => {
          s.life -= 16;
          if (s.life <= 0) return;
          anyAlive = true;

          s.x    += s.vx    * DT;
          s.y    += s.vy    * DT;
          s.vx   *= 0.87;
          s.vy   *= 0.87;
          s.vy   += 90    * DT;
          s.angle += s.spin * DT;

          const alpha = Math.pow(s.life / s.maxLife, 0.7);
          const hw    = s.w / 2;
          const hh    = s.h / 2;
          const cos   = Math.cos(s.angle);
          const sin   = Math.sin(s.angle);

          const corners = [
            [-hw, -hh], [hw, -hh], [hw, hh], [-hw, hh],
          ].map(([lx, ly]) => ({
            x: s.x + lx * cos - ly * sin,
            y: s.y + lx * sin + ly * cos,
          }));

          shardGfx.fillStyle(s.color, alpha);
          shardGfx.fillTriangle(
            corners[0].x, corners[0].y,
            corners[1].x, corners[1].y,
            corners[2].x, corners[2].y,
          );
          shardGfx.fillTriangle(
            corners[0].x, corners[0].y,
            corners[2].x, corners[2].y,
            corners[3].x, corners[3].y,
          );
        });

        if (!anyAlive) {
          ticker.remove();
          shardGfx.destroy();
        }
      },
    });
  }
}
import Phaser from 'phaser';
import { Depths } from '../constants/Depths';
import { RetroPalette } from '../theme/RetroTheme';

export const InteractableType = {
  GENERATOR: 'generator',
  MAILBOX: 'mailbox',
  BOOKSHELF: 'bookshelf',
  BARREL: 'barrel',
  LOCKER: 'locker',
  COMPUTER: 'computer',
  STATUE: 'statue',
  VENDING_MACHINE: 'vending_machine',
  CABINET: 'cabinet',
  WORKBENCH: 'workbench',
  TOOL_CHEST: 'tool_chest',
  CHAIR: 'chair',
  TABLE: 'table',
  BENCH: 'bench',
  FOUNTAIN: 'fountain',
  TREE: 'tree',
  CAR: 'car',
  SHELF: 'shelf',
  PLANT_POT: 'plant_pot',
  SERVER_RACK: 'server_rack',
} as const;

export type InteractableType = typeof InteractableType[keyof typeof InteractableType];

/** Human-readable label, mostly useful for debugging. */
export const INTERACTABLE_LABELS: Record<InteractableType, string> = {
  [InteractableType.GENERATOR]: 'Generator',
  [InteractableType.MAILBOX]: 'Mailbox',
  [InteractableType.BOOKSHELF]: 'Bookshelf',
  [InteractableType.BARREL]: 'Barrel',
  [InteractableType.LOCKER]: 'Locker',
  [InteractableType.COMPUTER]: 'Computer',
  [InteractableType.STATUE]: 'Statue',
  [InteractableType.VENDING_MACHINE]: 'Vending Machine',
  [InteractableType.CABINET]: 'Cabinet',
  [InteractableType.WORKBENCH]: 'Workbench',
  [InteractableType.TOOL_CHEST]: 'Tool Chest',
  [InteractableType.CHAIR]: 'Chair',
  [InteractableType.TABLE]: 'Table',
  [InteractableType.BENCH]: 'Bench',
  [InteractableType.FOUNTAIN]: 'Fountain',
  [InteractableType.TREE]: 'Tree',
  [InteractableType.CAR]: 'Car',
  [InteractableType.SHELF]: 'Shelf',
  [InteractableType.PLANT_POT]: 'Plant Pot',
  [InteractableType.SERVER_RACK]: 'Server Rack',
};

export const ALL_INTERACTABLE_TYPES = Object.values(InteractableType);

export class InteractableObject {

  readonly centerX: number;
  readonly centerY: number;
  readonly type: InteractableType;

  hasKey = false;
  private _destroyed = false;

  private gfx: Phaser.GameObjects.Graphics;
  private label: Phaser.GameObjects.Text;

  constructor(scene: Phaser.Scene, x: number, y: number, type: InteractableType) {
    this.centerX = x;
    this.centerY = y;
    this.type = type;
    this.gfx = scene.add.graphics().setDepth(Depths.INTERACTABLES);
    this.draw();

    // Small name label under the object. Object art can look ambiguous
    // at a glance (is that a Cabinet or a Tool Chest?) — the label keeps
    // the challenge on reading and remembering hints, not shape-guessing.
    this.label = scene.add.text(x, y + 38, INTERACTABLE_LABELS[type], {
      fontFamily: 'monospace',
      fontSize: '11px',
      color: RetroPalette.phosphorHex,
      fontStyle: 'bold',
    })
      .setOrigin(0.5, 0)
      .setAlpha(0.85)
      .setDepth(Depths.INTERACTABLES + 1);
  }

  get destroyed(): boolean { return this._destroyed; }

  // ── Draw (distinct silhouette + color family per type) ───────────

  private draw(): void {
    const g = this.gfx;
    const x = this.centerX;
    const y = this.centerY;
    g.clear();

    g.fillStyle(0x000000, 0.3);
    g.fillEllipse(x, y + 22, 40, 14);

    switch (this.type) {
      case InteractableType.MAILBOX: {
        g.fillStyle(0x2c5f3a);
        g.fillRect(x - 3, y + 4, 6, 20);
        g.fillStyle(0x357a45);
        g.fillRoundedRect(x - 12, y - 22, 24, 26, 6);
        g.lineStyle(2, 0x163d22, 1);
        g.strokeRoundedRect(x - 12, y - 22, 24, 26, 6);
        g.fillStyle(0xe0c94a);
        g.fillRect(x + 6, y - 12, 4, 3);
        break;
      }

      case InteractableType.BARREL: {
        g.fillStyle(0xb5651d);
        g.fillEllipse(x, y, 34, 40);
        g.lineStyle(2, 0x6e3a0f, 1);
        g.strokeEllipse(x, y, 34, 40);
        g.lineStyle(3, 0x3a3a3a, 1);
        g.strokeEllipse(x, y - 12, 34, 8);
        g.strokeEllipse(x, y + 12, 34, 8);
        g.fillStyle(0xd88a3f, 0.5);
        g.fillEllipse(x - 8, y, 10, 32);
        break;
      }

      case InteractableType.LOCKER: {
        g.fillStyle(0x3d4a63);
        g.fillRect(x - 16, y - 32, 32, 60);
        g.lineStyle(2, 0x1f2635, 1);
        g.strokeRect(x - 16, y - 32, 32, 60);
        g.lineBetween(x, y - 32, x, y + 28);
        g.fillStyle(0x1f2635);
        for (let i = 0; i < 3; i++) {
          g.fillRect(x - 12, y - 24 + i * 8, 8, 2);
          g.fillRect(x + 4, y - 24 + i * 8, 8, 2);
        }
        g.fillStyle(0xd0d4dc);
        g.fillCircle(x - 5, y - 2, 2.5);
        g.fillCircle(x + 5, y - 2, 2.5);
        break;
      }

      case InteractableType.GENERATOR: {
        g.fillStyle(0x4a5230);
        g.fillRect(x - 24, y - 18, 48, 36);
        g.lineStyle(2, 0x272d18, 1);
        g.strokeRect(x - 24, y - 18, 48, 36);
        g.fillStyle(0x2c2c2c);
        g.fillCircle(x - 8, y + 6, 10);
        g.fillCircle(x + 10, y + 6, 6);
        g.fillStyle(0x8fbf3f);
        g.fillCircle(x + 16, y - 10, 4);
        g.lineStyle(1, 0x4a5a20, 0.7);
        g.strokeCircle(x + 16, y - 10, 6);
        break;
      }

      case InteractableType.SHELF: {
        g.fillStyle(0x8a6a3e);
        g.fillRect(x - 26, y - 20, 52, 44);
        g.lineStyle(2, 0x51391c, 1);
        g.strokeRect(x - 26, y - 20, 52, 44);
        g.lineBetween(x - 26, y - 4, x + 26, y - 4);
        g.lineBetween(x - 26, y + 12, x + 26, y + 12);
        g.fillStyle(0xb23b3b);
        g.fillRect(x - 20, y - 30, 8, 10);
        g.fillStyle(0x3b7ab2);
        g.fillRect(x - 8, y - 26, 10, 6);
        g.fillStyle(0xd9b34a);
        g.fillRect(x + 8, y - 28, 6, 8);
        break;
      }

      case InteractableType.COMPUTER: {
        g.fillStyle(0x2a2a30);
        g.fillRect(x - 18, y - 16, 36, 26);
        g.fillStyle(0x3a4a58);
        g.fillRect(x - 14, y - 12, 28, 18);
        g.lineStyle(1, 0x1c1c22, 0.8);
        g.strokeRect(x - 14, y - 12, 28, 18);
        g.fillStyle(0x1c1c22);
        g.fillRect(x - 6, y + 10, 12, 4);
        g.fillRect(x - 16, y + 14, 32, 3);
        break;
      }

      case InteractableType.STATUE: {
        g.fillStyle(0x9a9aa2);
        g.fillCircle(x, y - 34, 10);
        g.fillTriangle(x - 16, y - 24, x + 16, y - 24, x, y + 14);
        g.fillStyle(0x7c7c86);
        g.fillRect(x - 20, y + 14, 40, 10);
        g.lineStyle(2, 0x54545c, 1);
        g.strokeRect(x - 20, y + 14, 40, 10);
        g.fillStyle(0xb8b8c0, 0.6);
        g.fillTriangle(x - 4, y - 24, x + 4, y - 24, x, y - 30);
        break;
      }

      case InteractableType.BOOKSHELF: {
        // Wide, tall wooden case with three shelves stacked with books
        g.fillStyle(0x6a4a28);
        g.fillRect(x - 28, y - 42, 56, 66);
        g.lineStyle(2, 0x40290f, 1);
        g.strokeRect(x - 28, y - 42, 56, 66);
        const shelfYs = [y - 20, y, y + 20];
        shelfYs.forEach(sy => {
          g.lineStyle(2, 0x40290f, 1);
          g.lineBetween(x - 28, sy, x + 28, sy);
        });
        const bookColors = [0xb23b3b, 0x3b7ab2, 0xd9b34a, 0x4a8f4a, 0x8a4ab2];
        shelfYs.forEach((sy, row) => {
          let bx = x - 24;
          for (let i = 0; i < 6; i++) {
            const bw = 5 + ((i + row) % 3);
            const bh = 14 + ((i * 3 + row) % 5);
            g.fillStyle(bookColors[(i + row) % bookColors.length]);
            g.fillRect(bx, sy - bh, bw, bh);
            bx += bw + 1.5;
          }
        });
        break;
      }

      case InteractableType.VENDING_MACHINE: {
        // Tall glass-front machine with a grid of product slots
        g.fillStyle(0xb03038);
        g.fillRect(x - 20, y - 40, 40, 68);
        g.lineStyle(2, 0x5a1418, 1);
        g.strokeRect(x - 20, y - 40, 40, 68);
        g.fillStyle(0x2a4a5a, 0.85);
        g.fillRect(x - 15, y - 34, 30, 40);
        g.fillStyle(0xffe066);
        for (let row = 0; row < 3; row++) {
          for (let col = 0; col < 2; col++) {
            g.fillRect(x - 12 + col * 15, y - 30 + row * 12, 10, 8);
          }
        }
        g.fillStyle(0x1c1c22);
        g.fillRect(x - 15, y + 10, 30, 14);
        g.fillStyle(0xd0d4dc);
        g.fillRect(x + 4, y + 14, 8, 5);
        break;
      }

      case InteractableType.CABINET: {
        // Squat double-door cabinet with handles
        g.fillStyle(0x5a4a3a);
        g.fillRect(x - 24, y - 24, 48, 48);
        g.lineStyle(2, 0x2e2418, 1);
        g.strokeRect(x - 24, y - 24, 48, 48);
        g.lineBetween(x, y - 24, x, y + 24);
        g.fillStyle(0xc9a35a);
        g.fillCircle(x - 6, y, 2.5);
        g.fillCircle(x + 6, y, 2.5);
        g.lineStyle(1, 0x2e2418, 0.7);
        g.strokeRect(x - 20, y - 20, 16, 40);
        g.strokeRect(x + 4, y - 20, 16, 40);
        break;
      }

      case InteractableType.WORKBENCH: {
        // Wide flat tabletop over sturdy legs, with tools resting on top
        g.fillStyle(0x6e5230);
        g.fillRect(x - 30, y - 6, 60, 10);
        g.lineStyle(2, 0x3a2a16, 1);
        g.strokeRect(x - 30, y - 6, 60, 10);
        g.fillStyle(0x3a2a16);
        g.fillRect(x - 26, y + 4, 6, 20);
        g.fillRect(x + 20, y + 4, 6, 20);
        g.fillStyle(0x8a8a90);
        g.fillRect(x - 14, y - 18, 20, 5);
        g.fillStyle(0xb5651d);
        g.fillCircle(x + 10, y - 12, 6);
        break;
      }

      case InteractableType.TOOL_CHEST: {
        // Squat red drawer chest
        g.fillStyle(0xa8332e);
        g.fillRect(x - 26, y - 22, 52, 44);
        g.lineStyle(2, 0x5a1a17, 1);
        g.strokeRect(x - 26, y - 22, 52, 44);
        for (let i = 0; i < 3; i++) {
          const dy = y - 16 + i * 14;
          g.fillStyle(0x7a221e);
          g.fillRect(x - 22, dy, 44, 10);
          g.fillStyle(0xd0d4dc);
          g.fillRect(x - 4, dy + 3, 8, 3);
        }
        break;
      }

      case InteractableType.CHAIR: {
        // Simple chair: backrest + seat + four legs
        g.fillStyle(0x7a5230);
        g.fillRect(x - 12, y - 30, 24, 8);
        g.fillRect(x - 12, y - 6, 24, 8);
        g.lineStyle(2, 0x3a2a16, 1);
        g.strokeRect(x - 12, y - 30, 24, 8);
        g.strokeRect(x - 12, y - 6, 24, 8);
        g.fillStyle(0x4a331c);
        g.fillRect(x - 11, y - 22, 4, 16);
        g.fillRect(x + 7, y - 22, 4, 16);
        g.fillRect(x - 11, y + 2, 4, 18);
        g.fillRect(x + 7, y + 2, 4, 18);
        break;
      }

      case InteractableType.TABLE: {
        // Round tabletop over a slim pedestal base
        g.fillStyle(0x8a6a3e);
        g.fillEllipse(x, y - 10, 56, 22);
        g.lineStyle(2, 0x51391c, 1);
        g.strokeEllipse(x, y - 10, 56, 22);
        g.fillStyle(0x51391c);
        g.fillRect(x - 4, y, 8, 20);
        g.fillEllipse(x, y + 20, 24, 8);
        break;
      }

      case InteractableType.BENCH: {
        // Long park-bench silhouette with slats
        g.fillStyle(0x6e5230);
        g.fillRect(x - 34, y - 4, 68, 8);
        g.lineStyle(1, 0x3a2a16, 0.8);
        for (let i = 0; i < 4; i++) {
          g.lineBetween(x - 34 + i * 18, y - 4, x - 34 + i * 18, y + 4);
        }
        g.fillStyle(0x3a2a16);
        g.fillRect(x - 30, y + 4, 5, 16);
        g.fillRect(x + 25, y + 4, 5, 16);
        break;
      }

      case InteractableType.FOUNTAIN: {
        // Round stone basin with water and a central spout
        g.fillStyle(0x8f8f98);
        g.fillEllipse(x, y, 56, 30);
        g.lineStyle(2, 0x5a5a62, 1);
        g.strokeEllipse(x, y, 56, 30);
        g.fillStyle(0x3f8fd0, 0.8);
        g.fillEllipse(x, y, 44, 22);
        g.fillStyle(0x9ac8ea, 0.7);
        g.fillEllipse(x, y - 3, 30, 12);
        g.fillStyle(0x8f8f98);
        g.fillRect(x - 4, y - 22, 8, 20);
        g.fillCircle(x, y - 22, 6);
        break;
      }

      case InteractableType.TREE: {
        // Brown trunk with a layered green canopy
        g.fillStyle(0x5a3a1c);
        g.fillRect(x - 6, y - 6, 12, 30);
        g.fillStyle(0x2f6b34);
        g.fillCircle(x, y - 34, 26);
        g.fillStyle(0x3b7f40);
        g.fillCircle(x - 14, y - 20, 16);
        g.fillCircle(x + 14, y - 20, 16);
        break;
      }

      case InteractableType.CAR: {
        // Compact car silhouette with wheels and windows
        g.fillStyle(0x2f5aa0);
        g.fillRoundedRect(x - 34, y - 14, 68, 24, 8);
        g.fillRoundedRect(x - 20, y - 26, 40, 16, 6);
        g.lineStyle(2, 0x18305a, 1);
        g.strokeRoundedRect(x - 34, y - 14, 68, 24, 8);
        g.fillStyle(0x9ad0f0, 0.85);
        g.fillRoundedRect(x - 17, y - 23, 15, 11, 3);
        g.fillRoundedRect(x + 2, y - 23, 15, 11, 3);
        g.fillStyle(0x1c1c22);
        g.fillCircle(x - 18, y + 12, 8);
        g.fillCircle(x + 18, y + 12, 8);
        g.fillStyle(0x8a8a90);
        g.fillCircle(x - 18, y + 12, 3);
        g.fillCircle(x + 18, y + 12, 3);
        break;
      }

      case InteractableType.PLANT_POT: {
        // Terracotta pot with sprouting leaves
        g.fillStyle(0xb5651d);
        g.fillRect(x - 16, y - 2, 32, 22);
        g.fillTriangle(x - 18, y - 2, x + 18, y - 2, x + 14, y + 20);
        g.fillTriangle(x - 18, y - 2, x + 18, y - 2, x - 14, y + 20);
        g.lineStyle(2, 0x6e3a0f, 1);
        g.strokeRect(x - 16, y - 2, 32, 22);
        g.fillStyle(0x2f6b34);
        g.fillEllipse(x - 6, y - 14, 16, 10);
        g.fillEllipse(x + 8, y - 18, 14, 9);
        g.fillEllipse(x, y - 24, 12, 16);
        break;
      }

      case InteractableType.SERVER_RACK: {
        // Tall dark rack with rows of blinking status lights
        g.fillStyle(0x24262e);
        g.fillRect(x - 18, y - 38, 36, 66);
        g.lineStyle(2, 0x101116, 1);
        g.strokeRect(x - 18, y - 38, 36, 66);
        for (let row = 0; row < 6; row++) {
          const ry = y - 32 + row * 10;
          g.fillStyle(0x14151a);
          g.fillRect(x - 14, ry, 28, 6);
          g.fillStyle(row % 2 === 0 ? 0x4ade80 : 0x38bdf8);
          g.fillCircle(x - 8, ry + 3, 1.6);
          g.fillStyle(0x8a8a90);
          g.fillCircle(x + 8, ry + 3, 1.2);
        }
        break;
      }
    }
  }

  // ── Search / destroy ─────────────────────────────────────────────

  /** Called when the player breaks this object. Returns whether it held the key. */
  search(scene: Phaser.Scene): boolean {
    if (this._destroyed) return false;
    this._destroyed = true;
    this.gfx.destroy();
    this.label.destroy();
    this.spawnDust(scene);
    return this.hasKey;
  }

  /** Brief digital-glitch jitter — used right before the room resets. */
  glitch(scene: Phaser.Scene): void {
    if (this._destroyed) return;
    const dx = Phaser.Math.Between(-6, 6);
    const dy = Phaser.Math.Between(-4, 4);
    scene.tweens.add({
      targets: [this.gfx, this.label],
      x: `+=${dx}`,
      y: `+=${dy}`,
      alpha: 0.2,
      duration: 50,
      yoyo: true,
      repeat: 5,
      onComplete: () => {
        if (!this._destroyed) {
          this.gfx.setPosition(0, 0).setAlpha(1);
          this.label.setPosition(this.centerX, this.centerY + 38).setAlpha(0.85);
        }
      },
    });
  }

  /** Silent cleanup with no shatter effect — used when the room resets. */
  forceRemove(): void {
    if (this._destroyed) return;
    this._destroyed = true;
    this.gfx.destroy();
    this.label.destroy();
  }

  private spawnDust(scene: Phaser.Scene): void {
    const g = scene.add.graphics().setDepth(Depths.PARTICLES);
    const cx = this.centerX;
    const cy = this.centerY;
    const puffs = Array.from({ length: 6 }, () => ({
      x: cx, y: cy,
      vx: (Math.random() - 0.5) * 60,
      vy: (Math.random() - 0.5) * 60 - 20,
      size: 4 + Math.random() * 5,
      life: 1,
    }));

    const ticker = scene.time.addEvent({
      delay: 16,
      loop: true,
      callback: () => {
        g.clear();
        let alive = false;
        puffs.forEach(p => {
          p.life -= 0.04;
          if (p.life <= 0) return;
          alive = true;
          p.x += p.vx * 0.016;
          p.y += p.vy * 0.016;
          g.fillStyle(0xaaaaaa, p.life * 0.5);
          g.fillCircle(p.x, p.y, p.size);
        });
        if (!alive) { ticker.remove(); g.destroy(); }
      },
    });
  }
}
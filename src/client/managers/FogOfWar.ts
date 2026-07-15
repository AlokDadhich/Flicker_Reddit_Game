import Phaser from 'phaser';
import { Depths } from '../constants/Depths';

const MASK_KEY = 'vision-mask-gradient';

/**
 * Classic flashlight/fog-of-war effect using a RenderTexture: a near-opaque
 * dark layer covers the whole room, and each frame a soft-edged circle is
 * "erased" out of it centered on the player, revealing only what's within
 * dash range. Everything below the fog's depth (floor, walls, boxes,
 * objects, props, the dropped key) is hidden outside that radius; the
 * player, particle effects, and the HUD render above the fog so they
 * always stay visible.
 *
 * Depth is pinned to Depths.UI - 1 rather than a separate Depths.FOG
 * constant, guaranteeing the fog can never accidentally cover the HUD
 * (hearts, timer, object list) regardless of how the enum is ordered.
 */
export class FogOfWar {
  private rt: Phaser.GameObjects.RenderTexture;
  private maskSize: number;

  constructor(scene: Phaser.Scene, roomW: number, roomH: number, visionRadius: number) {
    this.maskSize = visionRadius * 2;
    this.ensureMaskTexture(scene, this.maskSize);

    this.rt = scene.add.renderTexture(0, 0, roomW, roomH)
      .setOrigin(0, 0)
      .setDepth(Depths.UI - 1);
  }

  private ensureMaskTexture(scene: Phaser.Scene, size: number): void {
    if (scene.textures.exists(MASK_KEY)) return;

    const tex = scene.textures.createCanvas(MASK_KEY, size, size)!;
    const ctx = tex.getContext();
    const r = size / 2;

    // Steeper falloff than a soft flashlight: full brightness only close
    // in, then a hard drop so the edge of the light pool reads as a real
    // boundary rather than a gentle fade — everything past it stays
    // almost fully swallowed by the dark instead of dimly readable.
    const grad = ctx.createRadialGradient(r, r, 0, r, r, r);
    grad.addColorStop(0,    'rgba(255,255,255,1)');
    grad.addColorStop(0.4,  'rgba(255,255,255,0.92)');
    grad.addColorStop(0.62, 'rgba(255,255,255,0.35)');
    grad.addColorStop(0.8,  'rgba(255,255,255,0.06)');
    grad.addColorStop(1,    'rgba(255,255,255,0)');

    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
    tex.refresh();
  }

  update(playerX: number, playerY: number, roomW: number, roomH: number): void {
    this.rt.clear();
    // Near-black and nearly fully opaque — outside the player's light,
    // the room should barely read at all, not just look dim.
    this.rt.fill(0x000000, 0.99, 0, 0, roomW, roomH);
    this.rt.erase(MASK_KEY, playerX - this.maskSize / 2, playerY - this.maskSize / 2);
  }

  /** Wipes the render texture's framebuffer content. Called right before
   *  destroy() on scene shutdown so no stale dark frame lingers around
   *  waiting for the GameObject teardown to catch up. */
  clear(): void {
    this.rt.clear();
  }

  destroy(): void {
    this.rt.destroy();
  }
}
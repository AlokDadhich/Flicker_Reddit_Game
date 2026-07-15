import Phaser from 'phaser';
import { Depths } from '../constants/Depths';
import { PIXEL_FONT, RetroPalette } from '../theme/RetroTheme';

/**
 * Shows a toast notification. Unlike a FIFO queue (which was the bug:
 * long-dwelling toasts like "CLUE FOUND" at 5.5s meant a second or third
 * hint found in quick succession would sit silently queued for many
 * seconds — looking like hints had stopped working entirely), this
 * always shows the LATEST message immediately: any toast still on
 * screen is cut short and replaced right away. You never wait behind
 * a backlog.
 */
export class CluePopup {
  private static current: Phaser.GameObjects.GameObject[] | null = null;
  private static currentTimer: Phaser.Time.TimerEvent | null = null;

  static show(
    scene: Phaser.Scene,
    text: string,
    options?: { title?: string; accent?: number; durationMs?: number },
  ): void {
    this.clearCurrent();

    const title = options?.title ?? 'NOTICE';
    const accent = options?.accent ?? RetroPalette.amber;
    const durationMs = options?.durationMs ?? 4000;
    const w = scene.scale.width;

    // Fixed at 440px before, this ran wider than most phone screens
    // outright — on mobile it spanned edge to edge and sat right under
    // the timer/level readout in the top-right corner, so the two
    // overlapped. Clamping to the viewport (same approach ClueBanner
    // already uses) and nudging everything down a bit keeps it clear of
    // that HUD row instead.
    const panelW = Math.min(440, w - 64);
    const centerY = 108;

    const panel = scene.add.rectangle(w / 2, centerY, panelW, 76, 0x000000, 0.85)
      .setScrollFactor(0)
      .setDepth(Depths.POPUP)
      .setStrokeStyle(2, accent, 0.9)
      .setAlpha(0);

    const label = scene.add.text(w / 2, centerY - 25, title, {
      fontFamily: PIXEL_FONT,
      fontSize: '10px',
      color: Phaser.Display.Color.IntegerToColor(accent).rgba,
    }).setOrigin(0.5).setScrollFactor(0).setDepth(Depths.POPUP + 1).setAlpha(0);

    const body = scene.add.text(w / 2, centerY + 6, text, {
      fontFamily: 'monospace',
      fontSize: '15px',
      color: RetroPalette.whiteHex,
      fontStyle: 'bold',
      wordWrap: { width: panelW - 40 },
      align: 'center',
    }).setOrigin(0.5).setScrollFactor(0).setDepth(Depths.POPUP + 1).setAlpha(0);

    const group = [panel, label, body];
    this.current = group;

    scene.tweens.add({ targets: group, alpha: 1, duration: 180 });

    this.currentTimer = scene.time.delayedCall(durationMs, () => {
      scene.tweens.add({
        targets: group,
        alpha: 0,
        duration: 250,
        onComplete: () => {
          group.forEach(o => o.destroy());
          if (this.current === group) {
            this.current = null;
            this.currentTimer = null;
          }
        },
      });
    });
  }

  /** Instantly clears whatever toast is currently showing (if any). */
  private static clearCurrent(): void {
    this.currentTimer?.remove(false);
    this.currentTimer = null;
    this.current?.forEach(o => o.destroy());
    this.current = null;
  }

  /** Call on scene restart to drop any leftover toast state from a previous run. */
  static reset(): void {
    this.currentTimer?.remove(false);
    this.currentTimer = null;
    this.current = null;
  }
}

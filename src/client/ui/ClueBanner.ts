import Phaser from 'phaser';
import { Depths } from '../constants/Depths';
import { PIXEL_FONT, RetroPalette } from '../theme/RetroTheme';
import { TouchControls } from '../managers/TouchControls';

/**
 * Non-blocking, highlighted notification for clue text.
 *
 * This replaces the old ClueModal, which dimmed the whole screen, locked
 * the player, and required an explicit CLOSE tap — it stopped the game
 * cold every time a hint box broke. This version does none of that:
 * nothing darkens, the player is never locked, and the timer/room keep
 * running exactly as before. It just pulses in as a clearly-highlighted
 * banner (amber glow border, bigger type) and fades itself out.
 *
 * Anchored to the bottom of the screen, not the top, specifically so it
 * can never collide with the hearts/hints readout (top-left) or the
 * object list (top-right) — those can both grow tall depending on the
 * room, and the bottom is the one screen region neither of them reaches.
 * On touch devices it also keeps clear of the joystick/dash buttons by
 * sitting well above them.
 */
export class ClueBanner {
  private static current: Phaser.GameObjects.GameObject[] | null = null;
  private static currentTimer: Phaser.Time.TimerEvent | null = null;
  private static pulseTween: Phaser.Tweens.Tween | null = null;

  static show(scene: Phaser.Scene, text: string): void {
    this.clearCurrent();

    const w = scene.scale.width;
    const h = scene.scale.height;

    // Touch controls sit right at the bottom edge (joystick/dash button,
    // ~100-136px tall including their own bottom padding) — give this
    // extra clearance on touch devices so it never sits on top of them.
    const bottomMargin = TouchControls.get().enabled ? 172 : 40;

    const panelW = Math.min(460, w - 32);
    const panelH = 96;
    const cx = w / 2;
    const cy = h - bottomMargin - panelH / 2;

    // Soft amber glow just behind the panel — this is what pulses, giving
    // the "highlighted notification" feel without ever dimming anything
    // else on screen.
    const glow = scene.add.rectangle(cx, cy, panelW + 10, panelH + 10, RetroPalette.amber, 0.35)
      .setScrollFactor(0)
      .setDepth(Depths.POPUP)
      .setAlpha(0);

    const panel = scene.add.rectangle(cx, cy, panelW, panelH, 0x000000, 0.88)
      .setStrokeStyle(3, RetroPalette.amber, 1)
      .setScrollFactor(0)
      .setDepth(Depths.POPUP + 1)
      .setAlpha(0);

    const label = scene.add.text(cx, cy - panelH / 2 + 18, '✦ CLUE FOUND', {
      fontFamily: PIXEL_FONT,
      fontSize: '11px',
      color: RetroPalette.amberHex,
    }).setOrigin(0.5).setScrollFactor(0).setDepth(Depths.POPUP + 2).setAlpha(0);

    const body = scene.add.text(cx, cy + 14, text, {
      fontFamily: 'monospace',
      fontSize: '15px',
      color: RetroPalette.whiteHex,
      fontStyle: 'bold',
      wordWrap: { width: panelW - 40 },
      align: 'center',
      lineSpacing: 4,
    }).setOrigin(0.5).setScrollFactor(0).setDepth(Depths.POPUP + 2).setAlpha(0);

    const group = [glow, panel, label, body];
    this.current = group;

    scene.tweens.add({ targets: group, alpha: 1, duration: 200 });
    this.pulseTween = scene.tweens.add({
      targets: glow,
      alpha: 0.12,
      duration: 550,
      yoyo: true,
      repeat: -1,
    });

    const durationMs = 5000;
    this.currentTimer = scene.time.delayedCall(durationMs, () => {
      this.pulseTween?.stop();
      this.pulseTween = null;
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

  /** Instantly clears whatever banner is currently showing (if any). */
  private static clearCurrent(): void {
    this.pulseTween?.stop();
    this.pulseTween = null;
    this.currentTimer?.remove(false);
    this.currentTimer = null;
    this.current?.forEach(o => o.destroy());
    this.current = null;
  }

  /** Call on scene restart to drop any leftover banner state from a
   *  previous run — mirrors CluePopup.reset(). */
  static reset(): void {
    this.pulseTween?.stop();
    this.pulseTween = null;
    this.currentTimer?.remove(false);
    this.currentTimer = null;
    this.current = null;
  }
}

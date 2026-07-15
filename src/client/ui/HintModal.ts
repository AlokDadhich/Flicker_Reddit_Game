import Phaser from 'phaser';
import { Depths } from '../constants/Depths';
import { PIXEL_FONT, RetroPalette } from '../theme/RetroTheme';

export class HintModal {
  static show(scene: Phaser.Scene, text: string, onClose: () => void): void {
    const w = scene.scale.width;
    const h = scene.scale.height;

    const overlay = scene.add.rectangle(0, 0, w, h, 0x000000, 0)
      .setOrigin(0, 0)
      .setScrollFactor(0)
      .setDepth(Depths.POPUP);
    scene.tweens.add({ targets: overlay, fillAlpha: 0.8, duration: 250 });

    const panelW = Math.min(480, w - 60);
    const panelH = 220;

    const panel = scene.add.rectangle(w / 2, h / 2, panelW, panelH, RetroPalette.panel, 1)
      .setStrokeStyle(3, RetroPalette.amber, 1)
      .setScrollFactor(0)
      .setDepth(Depths.POPUP + 1)
      .setAlpha(0);

    const label = scene.add.text(w / 2, h / 2 - panelH / 2 + 28, 'CLUE FOUND', {
      fontFamily: PIXEL_FONT,
      fontSize: '12px',
      color: RetroPalette.amberHex,
    }).setOrigin(0.5).setScrollFactor(0).setDepth(Depths.POPUP + 2).setAlpha(0);

    const body = scene.add.text(w / 2, h / 2 - 10, text, {
      fontFamily: 'monospace',
      fontSize: '17px',
      color: RetroPalette.whiteHex,
      fontStyle: 'bold',
      wordWrap: { width: panelW - 60 },
      align: 'center',
    }).setOrigin(0.5).setScrollFactor(0).setDepth(Depths.POPUP + 2).setAlpha(0);

    const btnW = 140;
    const btnH = 44;
    const btnY = h / 2 + panelH / 2 - 40;

    const btnBg = scene.add.rectangle(w / 2, btnY, btnW, btnH, RetroPalette.amber)
      .setScrollFactor(0)
      .setDepth(Depths.POPUP + 2)
      .setAlpha(0)
      .setInteractive({ useHandCursor: true });

    const btnBorder = scene.add.rectangle(w / 2, btnY, btnW, btnH)
      .setStrokeStyle(2, RetroPalette.border, 0.9)
      .setScrollFactor(0)
      .setDepth(Depths.POPUP + 3)
      .setAlpha(0);

    const btnText = scene.add.text(w / 2, btnY, 'CLOSE', {
      fontFamily: PIXEL_FONT,
      fontSize: '10px',
      color: RetroPalette.bgHex,
    }).setOrigin(0.5).setScrollFactor(0).setDepth(Depths.POPUP + 3).setAlpha(0);

    const group = [panel, label, body, btnBg, btnBorder, btnText];
    scene.tweens.add({ targets: group, alpha: 1, duration: 250, delay: 100 });

    btnBg.on('pointerover', () => btnBg.setAlpha(0.85));
    btnBg.on('pointerout',  () => btnBg.setAlpha(1));
    btnBg.on('pointerdown', () => {
      overlay.destroy();
      panel.destroy();
      label.destroy();
      body.destroy();
      btnBg.destroy();
      btnBorder.destroy();
      btnText.destroy();
      onClose();
    });
  }
}

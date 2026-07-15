import * as Phaser from 'phaser';
import { AUTO, Game } from 'phaser';
import { HomeScene } from './scenes/HomeScene';
import { GameScene } from './scenes/GameScene';
import { LeaderboardScene } from './scenes/LeaderboardScene';
import { MazeSelectScene } from './scenes/MazeSelectScene';
import { ensurePixelFont } from './theme/RetroTheme';

//  Find out more information about the Game Config at:
//  https://docs.phaser.io/api-documentation/typedef/types-core#gameconfig
const config: Phaser.Types.Core.GameConfig = {
  type: AUTO,
  parent: 'game-container',
  backgroundColor: '#000000',
  // RESIZE mode makes the canvas actually fill the device screen at its
  // real aspect ratio (portrait phones included) instead of the old fixed
  // 800x600 landscape box, which Scale.FIT could only ever letterbox down
  // to a thin strip on a tall phone screen.
  //
  // Deliberately no autoCenter here — Phaser's own guidance is that
  // autoCenter fights with RESIZE mode (RESIZE already fills the parent,
  // so centering logic on top of it can end up stuck showing a stale size
  // pinned in a corner instead of actually filling the screen, which is
  // exactly what was happening in Devvit's embedded preview).
  scale: {
    mode: Phaser.Scale.RESIZE,
    width: window.innerWidth,
    height: window.innerHeight,
  },
  physics: {
    default: 'arcade',
    arcade: { debug: false, gravity: { x: 0, y: 0 } },
  },
  scene: [HomeScene, GameScene, LeaderboardScene, MazeSelectScene],
};

const StartGame = (parent: string) => {
  return new Game({ ...config, parent });
};

document.addEventListener('DOMContentLoaded', async () => {
  // Load the embedded retro pixel font *before* any scene renders text —
  // Phaser draws text onto a canvas with fillText, so if the font isn't
  // ready yet it silently falls back and never "swaps in" later the way
  // real DOM text would once the @font-face resolves.
  await ensurePixelFont();

  const game = StartGame('game-container');

  // Devvit's webview can resize its iframe asynchronously after this
  // script first runs (switching between inline/expanded/fullscreen
  // states in the post), and RESIZE mode's own detection doesn't always
  // catch that inside an embedded iframe. Force a re-sync on every actual
  // browser resize so the canvas keeps matching the real available space
  // instead of getting stuck at whatever size it first booted at.
  window.addEventListener('resize', () => {
    game.scale.resize(window.innerWidth, window.innerHeight);
  });

  // Belt-and-suspenders: also watch the container element itself. Some of
  // Devvit's layout/state changes (inline -> expanded -> fullscreen) can
  // resize this element via CSS/layout without ever firing a window
  // 'resize' event, which the listener above wouldn't catch on its own.
  const container = document.getElementById('game-container');
  if (container && typeof ResizeObserver !== 'undefined') {
    let lastW = 0;
    let lastH = 0;
    const ro = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (!entry) return;
      const { width, height } = entry.contentRect;
      // Guard against redundant resize() calls on sub-pixel-only changes.
      if (Math.abs(width - lastW) < 1 && Math.abs(height - lastH) < 1) return;
      lastW = width;
      lastH = height;
      game.scale.resize(width, height);
    });
    ro.observe(container);
  }
});

import Phaser from 'phaser';
import { Depths } from '../constants/Depths';
import { fetchLeaderboard, formatTime, shareVictory } from '../net/leaderboard';
import type { GameMode, LeaderboardEntry } from '../../shared/api';
import { PIXEL_FONT, RetroPalette } from '../theme/RetroTheme';
import { addMenuBackdrop, applyGlow, createMenuButton, drawRoundedPanel, type MenuOverlay } from '../ui/MenuChrome';

export interface LeaderboardSceneData {
  top?: LeaderboardEntry[];
  me?: LeaderboardEntry;
  isWin?: boolean;
  /** Defaults to 'freestyle' — matches GameScene's own default so opening
   *  this scene directly (no data) behaves as it always has. */
  mode?: GameMode;
  mapIndex?: number;
  dayKey?: string;
}

const NAME_COL = 18;
const RANK_COL = 4;

/** Per-mode identity: Daily is the one board that's actually global/shared
 *  across every player on the same room, so it gets the "special" cyan
 *  accent (same one used on the Home screen's Daily button) plus its own
 *  badge copy — Freestyle/Maze are both scoped to whichever Reddit post
 *  you're playing from, so they share the ordinary phosphor-green look. */
function modeIdentity(mode: GameMode): { label: string; accent: number; accentHex: string; badge: string } {
  if (mode === 'daily') {
    return {
      label: "TODAY'S CHALLENGE",
      accent: RetroPalette.special,
      accentHex: RetroPalette.specialHex,
      badge: '🌐 GLOBAL — same room for every player today',
    };
  }
  if (mode === 'maze') {
    return {
      label: 'MAZE MODE',
      accent: RetroPalette.phosphor,
      accentHex: RetroPalette.phosphorHex,
      badge: '📍 THIS POST — only players here',
    };
  }
  return {
    label: 'FREESTYLE',
    accent: RetroPalette.phosphor,
    accentHex: RetroPalette.phosphorHex,
    badge: '📍 THIS POST — only players here',
  };
}

export class LeaderboardScene extends Phaser.Scene {
  private resizeDebounce?: Phaser.Time.TimerEvent;
  private overlay?: MenuOverlay;

  constructor() {
    super({ key: 'LeaderboardScene' });
  }

  private handleResize = (): void => {
    this.resizeDebounce?.remove();
    // Restart with the same data it was given, so a mid-session resize
    // doesn't lose which results/mode were being shown.
    this.resizeDebounce = this.time.delayedCall(150, () => this.scene.restart(this.lastData));
  };

  private lastData: LeaderboardSceneData = {};

  create(data: LeaderboardSceneData): void {
    this.lastData = data;
    const mode: GameMode = data.mode ?? 'freestyle';
    const identity = modeIdentity(mode);
    const w = this.scale.width;
    const h = this.scale.height;

    this.scale.off('resize', this.handleResize);
    this.scale.on('resize', this.handleResize);

    this.overlay = addMenuBackdrop(this, w, h);
    this.events.once('shutdown', () => this.overlay?.destroy());

    const title = this.add.text(w / 2, 54, 'LEADERBOARD', {
      fontFamily: PIXEL_FONT,
      fontSize: '22px',
      color: RetroPalette.whiteHex,
    }).setOrigin(0.5).setDepth(Depths.UI);
    applyGlow(title, identity.accentHex, 12);

    this.add.text(w / 2, 90, `${identity.label} — fastest escapes, lowest time wins`, {
      fontFamily: 'monospace',
      fontSize: '13px',
      color: RetroPalette.mutedHex,
      fontStyle: 'bold',
    }).setOrigin(0.5).setDepth(Depths.UI);

    // Small colored badge under the subtitle — the quickest possible way
    // to tell "am I looking at a board shared with the whole community,
    // or just the players on this one post" apart at a glance, before
    // even reading a single row.
    this.add.text(w / 2, 112, identity.badge, {
      fontFamily: 'monospace',
      fontSize: '11px',
      color: identity.accentHex,
      fontStyle: 'bold',
    }).setOrigin(0.5).setDepth(Depths.UI);

    const panelW = Math.min(460, w - 32);
    const panelX = w / 2 - panelW / 2;
    const panelY = 138;
    const panelH = 300;

    drawRoundedPanel(this, w / 2, panelY + panelH / 2, panelW, panelH, {
      fill: RetroPalette.panelLight,
      fillAlpha: 0.9,
      stroke: identity.accent,
      strokeAlpha: mode === 'daily' ? 0.75 : 0.45,
      strokeWidth: mode === 'daily' ? 2 : 1,
    });

    const listText = this.add.text(panelX + 24, panelY + 20, 'Loading…', {
      fontFamily: 'monospace',
      fontSize: '14px',
      color: RetroPalette.phosphorHex,
      fontStyle: 'bold',
      lineSpacing: 10,
    }).setDepth(Depths.UI + 1);

    const render = (top: LeaderboardEntry[], me?: LeaderboardEntry) => {
      if (top.length === 0) {
        listText.setColor(RetroPalette.mutedHex);
        listText.setText('No one has escaped yet — be the first!');
        return;
      }

      const lines = top.map((e) => this.formatRow(e, me));

      if (me && !top.some((e) => e.username === me.username)) {
        lines.push('   ···');
        lines.push(this.formatRow(me, me));
      }

      listText.setColor(RetroPalette.phosphorHex);
      listText.setText(lines.join('\n'));
    };

    if (data.top) {
      render(data.top, data.me);
    } else {
      void fetchLeaderboard(mode, data.dayKey).then((res) => {
        if (!res) {
          listText.setText('Could not load the leaderboard.');
          return;
        }
        render(res.top, res.me);
      });
    }

    // Only offer this on an actual Daily Challenge win — not on Freestyle/
    // Maze (no shared identity to brag against) and not when just viewing
    // the board (no fresh result to share).
    const showShare = mode === 'daily' && data.isWin === true;
    const shareY = panelY + panelH + 28;

    if (showShare) {
      let sharing = false;
      const shareBtn = createMenuButton(
        this,
        w / 2,
        shareY,
        Math.min(300, panelW),
        44,
        '📣 SHARE VICTORY',
        {
          fill: RetroPalette.special,
          fillAlpha: 0.18,
          stroke: RetroPalette.special,
          strokeAlpha: 0.85,
          textColor: RetroPalette.specialHex,
          fontFamily: PIXEL_FONT,
          fontSize: '10px',
        },
        () => {
          if (sharing) return;
          sharing = true;
          shareBtn.setLabelText('POSTING…');
          shareBtn.setFill(RetroPalette.muted, 0.18);

          void shareVictory(mode, data.dayKey).then((res) => {
            if (res.ok) {
              shareBtn.setLabelText('✓ POSTED TO COMMENTS');
              shareBtn.setFill(RetroPalette.phosphor, 0.22);
              return;
            }
            sharing = false;
            shareBtn.setLabelText('COULD NOT SHARE — RETRY');
            shareBtn.setFill(RetroPalette.danger, 0.18);
          });
        }
      );
    }

    // When the share button is showing, make sure the button row sits
    // below it with a comfortable gap — a fixed h-64 offset would overlap
    // it on shorter screens where the two land close together.
    const btnY = showShare ? Math.max(h - 64, shareY + 62) : h - 64;

    // Side-by-side needs ~436px (2 buttons + gap); on a narrow phone
    // screen that overflows both edges, so stack them vertically instead.
    const btnW = 200;
    const btnGap = 16;
    const fitsSideBySide = w >= btnW * 2 + btnGap + 32;

    const playAgainOpts = {
      fill: identity.accent,
      fillAlpha: 0.22,
      stroke: identity.accent,
      strokeAlpha: 0.85,
      textColor: identity.accentHex,
      fontFamily: PIXEL_FONT,
      fontSize: '11px',
    };
    const homeOpts = {
      fill: RetroPalette.panelLight,
      fillAlpha: 1,
      stroke: RetroPalette.border,
      strokeAlpha: 0.9,
      textColor: RetroPalette.whiteHex,
      fontFamily: PIXEL_FONT,
      fontSize: '11px',
    };

    if (fitsSideBySide) {
      const offset = btnW / 2 + btnGap / 2;
      createMenuButton(this, w / 2 - offset, btnY, btnW, 54, 'PLAY AGAIN', playAgainOpts, () =>
        this.scene.start('GameScene', { mode, mapIndex: data.mapIndex, dayKey: data.dayKey })
      );
      createMenuButton(this, w / 2 + offset, btnY, btnW, 54, 'HOME', homeOpts, () =>
        this.scene.start('HomeScene')
      );
    } else {
      createMenuButton(this, w / 2, btnY - 38, btnW, 54, 'PLAY AGAIN', playAgainOpts, () =>
        this.scene.start('GameScene', { mode, mapIndex: data.mapIndex, dayKey: data.dayKey })
      );
      createMenuButton(this, w / 2, btnY + 38, btnW, 54, 'HOME', homeOpts, () =>
        this.scene.start('HomeScene')
      );
    }
  }

  private formatRow(e: LeaderboardEntry, me?: LeaderboardEntry): string {
    const marker = me && e.username === me.username ? '➤ ' : '   ';
    const rank = `${e.rank}.`.padEnd(RANK_COL, ' ');
    const name = e.username.length > NAME_COL
      ? `${e.username.slice(0, NAME_COL - 1)}…`
      : e.username.padEnd(NAME_COL, ' ');
    return `${marker}${rank}${name}${formatTime(e.timeMs)}`;
  }
}

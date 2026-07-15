import Phaser from 'phaser';
import { Depths } from '../constants/Depths';
import { fetchDailyMap, fetchLeaderboard, formatTime, startDailyChallenge } from '../net/leaderboard';
import { PIXEL_FONT, RetroPalette } from '../theme/RetroTheme';
import {
  addMenuBackdrop,
  applyGlow,
  createMenuButton,
  drawRoundedPanel,
  type MenuButtonHandle,
  type MenuOverlay,
} from '../ui/MenuChrome';

// Cut down from 9 lines to 3 — same bullet-text look as the original,
// just the essentials: what to do, what not to do, how to win.
const RULES = [
  'Dash into boxes (SPACE) to search them for clues',
  'Dash into Objects (SPACE) to search them for Key',
  'Dash into the WRONG Object and the room resets',
  'Find the key, reach the door, and escape',
];

export class HomeScene extends Phaser.Scene {
  private dailyBtn!: MenuButtonHandle;
  private dailyAlreadyAttempted = false;
  private dailyStarting = false;
  private resizeDebounce?: Phaser.Time.TimerEvent;
  private overlay?: MenuOverlay;

  /** "Next challenge in Xh Ym Zs" — only populated once we know today's
   *  attempt has been used (see refreshDailyStatus/onDailyClick). Always
   *  created (even when empty) so the layout below it never jumps when
   *  the countdown appears or disappears. */
  private dailyCountdownText!: Phaser.GameObjects.Text;
  private countdownTimer?: Phaser.Time.TimerEvent;

  constructor() {
    super({ key: 'HomeScene' });
  }

  /** Bound once per instance so it stays the exact same function reference
   *  across scene restarts — Phaser reuses this scene object rather than
   *  recreating it, and `this.scale` is the Game's shared ScaleManager
   *  (not scoped to this scene), so without clearing the old listener
   *  first, every restart would stack another one on top instead of
   *  replacing it. */
  private handleResize = (): void => {
    // Debounce so a smooth drag-resize doesn't trigger a restart on every
    // intermediate frame — just once, a moment after resizing settles.
    this.resizeDebounce?.remove();
    this.resizeDebounce = this.time.delayedCall(150, () => this.scene.restart());
  };

  create(): void {
    const w = this.scale.width;
    const h = this.scale.height;

    this.dailyAlreadyAttempted = false;
    this.dailyStarting = false;

    this.countdownTimer?.remove();
    this.countdownTimer = undefined;

    this.scale.off('resize', this.handleResize);
    this.scale.on('resize', this.handleResize);

    this.overlay = addMenuBackdrop(this, w, h);
    this.events.once('shutdown', () => this.overlay?.destroy());

    const title = this.add.text(w / 2, 60, 'FLICKER', {
      fontFamily: PIXEL_FONT,
      fontSize: '34px',
      color: RetroPalette.phosphorHex,
    }).setOrigin(0.5).setDepth(Depths.UI);
    applyGlow(title, RetroPalette.phosphorHex, 14);

    this.add.text(w / 2, 104, 'ESCAPE THE ROOM', {
      fontFamily: PIXEL_FONT,
      fontSize: '11px',
      color: RetroPalette.amberHex,
    }).setOrigin(0.5).setDepth(Depths.UI).setAlpha(0.95);

    const rulesPanelH = this.buildRulesPanel(w, 138);
    this.buildTodaysBest(w, 138 + rulesPanelH + 30);
    const modeBtnY = 138 + rulesPanelH + 78;
    const modeBtnExtent = this.buildModeButtons(w, modeBtnY);
    const countdownY = modeBtnY + modeBtnExtent + 26;
    this.buildDailyCountdown(w, countdownY);
    this.buildLeaderboardLink(w, countdownY + 24);

    this.refreshDailyStatus();
  }

  /** Returns the panel's actual height (which grows on narrow phone
   *  screens where the rules text wraps to more lines), so the caller can
   *  position everything below it without overlap. */
  private buildRulesPanel(w: number, panelY: number): number {
    // Cap at 560px on wide/desktop canvases (unchanged look there), but
    // shrink to fit narrow phone screens with a small side margin instead
    // of overflowing both edges of the canvas.
    const panelW = Math.min(560, w - 32);
    const panelX = w / 2 - panelW / 2;
    const padding = 24;

    this.add.text(panelX + padding, panelY + 16, 'HOW TO PLAY', {
      fontFamily: PIXEL_FONT,
      fontSize: '12px',
      color: RetroPalette.amberHex,
    }).setDepth(Depths.UI + 1);

    const body = this.add.text(panelX + padding, panelY + 44, RULES.map(r => `• ${r}`).join('\n'), {
      fontFamily: 'monospace',
      fontSize: '12px',
      color: RetroPalette.phosphorHex,
      fontStyle: 'bold',
      lineSpacing: 8,
      wordWrap: { width: panelW - padding * 2 },
    }).setDepth(Depths.UI + 1);

    const panelH = Math.max(120, 44 + body.height + 20);

    // Drawn after measuring the text, but at a lower depth — Phaser sorts
    // by depth for rendering, not creation order, so it still sits behind
    // the text either way. Softer, thinner stroke than the old hard 2px
    // border, and rounded corners so it doesn't read as a harsh box next
    // to the splash screen's much softer look.
    drawRoundedPanel(this, w / 2, panelY + panelH / 2, panelW, panelH, {
      fill: RetroPalette.panelLight,
      fillAlpha: 0.85,
      stroke: RetroPalette.phosphor,
      strokeAlpha: 0.35,
      strokeWidth: 1,
    });

    return panelH;
  }

  /** "Today's Best" always reflects the Daily leaderboard — the one board
   *  that's actually meaningful to compare against, since Freestyle/Maze
   *  runs aren't racing the same room as anyone else. Uses the "special"
   *  cyan accent (same one the Daily button and Daily leaderboard use) so
   *  it visually reads as tied to that global, shared board rather than
   *  just another line of body text. */
  private buildTodaysBest(w: number, y: number): void {
    const bestText = this.add.text(w / 2, y, "Loading today's best…", {
      fontFamily: 'monospace',
      fontSize: '14px',
      color: RetroPalette.mutedHex,
      fontStyle: 'bold',
    }).setOrigin(0.5).setDepth(Depths.UI);

    void fetchLeaderboard('daily').then((res) => {
      if (!res || res.top.length === 0) {
        bestText.setText("Today's best: nobody has escaped yet — be the first!");
        return;
      }
      const best = res.top[0]!;
      bestText.setText(`Today's best: ${best.username} — ${formatTime(best.timeMs)}`);
      bestText.setColor(RetroPalette.specialHex);
    });
  }

  /** Three entry points: Daily (primary, server-locked room + global
   *  leaderboard, one attempt per UTC day — tinted with the "special" cyan
   *  accent so it visually reads as the one shared/global mode), Freestyle
   *  (fully random, phosphor green), Maze (amber, pick one of 5 walled
   *  layouts). Returns how far below `y` the button block actually extends
   *  (differs between the side-by-side and stacked layouts), so the caller
   *  can position what comes next without overlapping it. */
  private buildModeButtons(w: number, y: number): number {
    this.dailyBtn = createMenuButton(
      this, w / 2, y, 260, 58, 'DAILY CHALLENGE',
      {
        fill: RetroPalette.special,
        fillAlpha: 0.22,
        stroke: RetroPalette.special,
        strokeAlpha: 0.8,
        textColor: RetroPalette.specialHex,
        fontFamily: PIXEL_FONT,
        fontSize: '13px',
      },
      () => this.onDailyClick()
    );

    // Side-by-side needs ~454px; on a narrow phone screen that overflows
    // both edges, so stack Freestyle/Maze vertically instead.
    const secondaryBtnW = 210;
    const gap = 12;
    const fitsSideBySide = w >= secondaryBtnW * 2 + gap + 32;

    const freestyleOpts = {
      fill: RetroPalette.panelLight,
      fillAlpha: 1,
      stroke: RetroPalette.phosphor,
      strokeAlpha: 0.45,
      textColor: RetroPalette.phosphorHex,
      fontFamily: PIXEL_FONT,
      fontSize: '10px',
    };
    const mazeOpts = {
      fill: RetroPalette.panelLight,
      fillAlpha: 1,
      stroke: RetroPalette.amber,
      strokeAlpha: 0.55,
      textColor: RetroPalette.amberHex,
      fontFamily: PIXEL_FONT,
      fontSize: '10px',
    };

    if (fitsSideBySide) {
      createMenuButton(this, w / 2 - 122, y + 60, secondaryBtnW, 48, 'FREESTYLE', freestyleOpts, () =>
        this.scene.start('GameScene', { mode: 'freestyle' })
      );
      createMenuButton(this, w / 2 + 122, y + 60, secondaryBtnW, 48, 'MAZE', mazeOpts, () =>
        this.scene.start('MazeSelectScene')
      );
      return 60 + 24; // last row's center + half its height
    } else {
      createMenuButton(this, w / 2, y + 56, secondaryBtnW, 48, 'FREESTYLE', freestyleOpts, () =>
        this.scene.start('GameScene', { mode: 'freestyle' })
      );
      createMenuButton(this, w / 2, y + 112, secondaryBtnW, 48, 'MAZE', mazeOpts, () =>
        this.scene.start('MazeSelectScene')
      );
      return 112 + 24;
    }
  }

  /** Empty until the player's used today's attempt — see startCountdown. */
  private buildDailyCountdown(w: number, y: number): void {
    this.dailyCountdownText = this.add.text(w / 2, y, '', {
      fontFamily: 'monospace',
      fontSize: '12px',
      color: RetroPalette.specialHex,
      fontStyle: 'bold',
    }).setOrigin(0.5).setDepth(Depths.UI);
  }

  /** Ticks the countdown once a second so it stays accurate without a
   *  full scene restart. Reuses a single timer across calls (removing any
   *  previous one) so re-triggering it — e.g. after the "start" request
   *  itself reports alreadyPlayed — never stacks a second ticking timer. */
  private startCountdown(): void {
    this.countdownTimer?.remove();
    this.updateCountdownText();
    this.countdownTimer = this.time.addEvent({
      delay: 1000,
      loop: true,
      callback: () => this.updateCountdownText(),
    });
  }

  private updateCountdownText(): void {
    const now = new Date();
    const nextUtcMidnight = Date.UTC(
      now.getUTCFullYear(),
      now.getUTCMonth(),
      now.getUTCDate() + 1,
      0, 0, 0
    );
    const msLeft = Math.max(0, nextUtcMidnight - now.getTime());
    const totalSec = Math.floor(msLeft / 1000);
    const h = Math.floor(totalSec / 3600);
    const m = Math.floor((totalSec % 3600) / 60);
    const s = totalSec % 60;
    this.dailyCountdownText.setText(`Next challenge in ${h}h ${m}m ${s}s`);
  }

  /** Read-only check on load — never marks an attempt, just decides what
   *  the Daily Challenge button should say. */
  private refreshDailyStatus(): void {
    void fetchDailyMap().then((res) => {
      if (!res) return;
      this.dailyAlreadyAttempted = res.alreadyAttempted;
      if (res.alreadyAttempted) {
        this.dailyBtn.setLabelText('COMPLETED TODAY ✓');
        this.dailyBtn.setFill(RetroPalette.panelLight, 1);
        this.startCountdown();
      }
    });
  }

  private onDailyClick(): void {
    if (this.dailyStarting) return;

    if (this.dailyAlreadyAttempted) {
      // Already used today's attempt — show them the board instead of
      // starting a run that couldn't count anyway.
      this.scene.start('LeaderboardScene', { mode: 'daily' });
      return;
    }

    this.dailyStarting = true;
    this.dailyBtn.setLabelText('LOADING…');

    void startDailyChallenge().then((res) => {
      this.dailyStarting = false;

      if (!res.ok) {
        if (res.alreadyPlayed) {
          this.dailyAlreadyAttempted = true;
          this.dailyBtn.setLabelText('COMPLETED TODAY ✓');
          this.dailyBtn.setFill(RetroPalette.panelLight, 1);
          this.scene.start('LeaderboardScene', { mode: 'daily' });
          return;
        }
        console.error("Daily challenge couldn't start — falling back to Freestyle.");
        this.scene.start('GameScene', { mode: 'freestyle' });
        return;
      }

      this.scene.start('GameScene', { mode: 'daily', mapIndex: res.mapIndex, dayKey: res.dayKey });
    });
  }

  private buildLeaderboardLink(w: number, y: number): void {
    const link = this.add.text(w / 2, y, "View today's full leaderboard", {
      fontFamily: 'monospace',
      fontSize: '13px',
      color: RetroPalette.phosphorDimHex,
      fontStyle: 'bold',
    }).setOrigin(0.5).setDepth(Depths.UI).setInteractive({ useHandCursor: true });

    link.on('pointerover', () => link.setColor(RetroPalette.whiteHex));
    link.on('pointerout', () => link.setColor(RetroPalette.phosphorDimHex));
    link.on('pointerdown', () => this.scene.start('LeaderboardScene', { mode: 'daily' }));
  }
}

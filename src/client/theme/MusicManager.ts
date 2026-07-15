import Phaser from 'phaser';
import type { GameMode } from '../../shared/api';
import {
  THEME_MUSIC_BASE64, THEME_MUSIC_MIME,
  AMBIENT_MUSIC_BASE64, AMBIENT_MUSIC_MIME,
  VICTORY_MUSIC_BASE64, VICTORY_MUSIC_MIME,
  LOSS_MUSIC_BASE64, LOSS_MUSIC_MIME,
} from './musicData';

const THEME_KEY = 'theme-music';
const THEME_DATA_URI = `data:${THEME_MUSIC_MIME};base64,${THEME_MUSIC_BASE64}`;

// Ambient pad loop used for Freestyle and Maze — Daily Challenge keeps the
// original synth THEME_MUSIC track.
const AMBIENT_KEY = 'ambient-music';
const AMBIENT_DATA_URI = `data:${AMBIENT_MUSIC_MIME};base64,${AMBIENT_MUSIC_BASE64}`;

/** Picks which track/key pair plays for a given mode. */
function trackFor(mode: GameMode): { key: string; dataUri: string } {
  return mode === 'daily'
    ? { key: THEME_KEY, dataUri: THEME_DATA_URI }
    : { key: AMBIENT_KEY, dataUri: AMBIENT_DATA_URI };
}
// Lowered from 0.55 — at that level the ambient hum was burying the new
// gameplay SFX (dash/box-break/hit/etc, see SfxManager.ts), which all
// have to share this mix with no ducking mechanism.
const VOLUME = 0.38;
const FADE_MS = 500;
/** Short, snappy fade when the player clicks mute/unmute mid-track — quick
 *  enough to feel like a toggle, not so instant it pops/clicks. */
const MUTE_FADE_MS = 150;

const VICTORY_KEY = 'victory-stinger';
const VICTORY_DATA_URI = `data:${VICTORY_MUSIC_MIME};base64,${VICTORY_MUSIC_BASE64}`;
const VICTORY_VOLUME = 0.7;

const LOSS_KEY = 'loss-stinger';
const LOSS_DATA_URI = `data:${LOSS_MUSIC_MIME};base64,${LOSS_MUSIC_BASE64}`;
const LOSS_VOLUME = 0.7;

/** Persisted across sessions (not just this run) so muting once means
 *  staying muted next time you open the game, not just for this playthrough. */
const MUTE_STORAGE_KEY = 'daily-maze-music-muted';

function loadMutedPreference(): boolean {
  try {
    return window.localStorage.getItem(MUTE_STORAGE_KEY) === '1';
  } catch {
    // Some webview sandboxes block localStorage entirely — fall back to
    // unmuted rather than throwing and breaking music playback outright.
    return false;
  }
}

function saveMutedPreference(muted: boolean): void {
  try {
    window.localStorage.setItem(MUTE_STORAGE_KEY, muted ? '1' : '0');
  } catch {
    // Ignore — worst case the preference just doesn't survive a reload.
  }
}

/**
 * Plays one looping music track for the life of a maze run: starts the
 * moment a map loads (GameScene.create) and stops the moment the run ends
 * (win or game-over). Daily Challenge uses the synth THEME_MUSIC track;
 * Freestyle and Maze use the ambient pad loop. A tiny bit of global state
 * is unavoidable here since the track has to survive/transition cleanly
 * across scene restarts, but only one instance is ever alive at a time.
 */
export class MusicManager {
  private static sound: Phaser.Sound.BaseSound | null = null;
  private static scene: Phaser.Scene | null = null;
  private static starting = false;
  private static muted: boolean = loadMutedPreference();

  /** Current mute state — read this to draw a mute button's initial icon. */
  static isMuted(): boolean {
    return MusicManager.muted;
  }

  /** Flips mute on/off, persists the choice, and — if a track is currently
   *  playing — fades its live volume to match immediately, rather than
   *  waiting for the next track to start. Returns the new muted state, so
   *  callers (e.g. a mute button) can update their icon/label in one line. */
  static toggleMute(): boolean {
    MusicManager.muted = !MusicManager.muted;
    saveMutedPreference(MusicManager.muted);

    const sound = MusicManager.sound;
    const scene = MusicManager.scene;
    if (sound && scene && scene.tweens !== undefined) {
      scene.tweens.add({
        targets: sound,
        volume: MusicManager.muted ? 0 : VOLUME,
        duration: MUTE_FADE_MS,
      });
    }
    return MusicManager.muted;
  }

  /** Starts the appropriate track for this mode, loading it first if needed.
   *  Safe to call every time a map/run begins — stops any previous instance
   *  first. Defaults to the Freestyle/Maze ambient track if no mode is given. */
  static start(scene: Phaser.Scene, mode: GameMode = 'freestyle'): void {
    MusicManager.stop();
    MusicManager.starting = true;

    const { key, dataUri } = trackFor(mode);

    const beginPlayback = (): void => {
      if (!MusicManager.starting) return; // stop() was called while loading
      const sound = scene.sound.add(key, { loop: true, volume: 0 });
      sound.play();
      MusicManager.sound = sound;
      MusicManager.scene = scene;
      MusicManager.starting = false;
      // Fades in to silence instead of the usual VOLUME when muted, so a
      // muted player never hears even the fade-in blip.
      scene.tweens.add({ targets: sound, volume: MusicManager.muted ? 0 : VOLUME, duration: FADE_MS });
    };

    if (scene.cache.audio.exists(key)) {
      beginPlayback();
    } else {
      scene.load.audio(key, dataUri);
      scene.load.once(Phaser.Loader.Events.COMPLETE, beginPlayback);
      scene.load.start();
    }
  }

  /** Fades out and stops the current track, if any. */
  static stop(): void {
    MusicManager.starting = false;
    const sound = MusicManager.sound;
    const scene = MusicManager.scene;
    MusicManager.sound = null;
    MusicManager.scene = null;
    if (!sound) return;

    if (!scene || scene.tweens === undefined) {
      sound.stop();
      sound.destroy();
      return;
    }
    scene.tweens.add({
      targets: sound,
      volume: 0,
      duration: FADE_MS,
      onComplete: () => sound.destroy(),
    });
  }

  /** Plays a one-shot victory stinger when the player escapes. */
  static playVictory(scene: Phaser.Scene): void {
    MusicManager.playStinger(scene, VICTORY_KEY, VICTORY_DATA_URI, VICTORY_VOLUME);
  }

  /** Plays a one-shot loss stinger when the player runs out of hearts. */
  static playLoss(scene: Phaser.Scene): void {
    MusicManager.playStinger(scene, LOSS_KEY, LOSS_DATA_URI, LOSS_VOLUME);
  }

  /** Shared one-shot (non-looping) playback helper for stingers. Guards
   *  against the placeholder empty-string case so nothing throws if either
   *  track is ever cleared back out. */
  private static playStinger(scene: Phaser.Scene, key: string, dataUri: string, volume: number): void {
    if (dataUri.endsWith('base64,')) return; // no audio data present
    const playVolume = MusicManager.muted ? 0 : volume;

    const begin = (): void => {
      const sound = scene.sound.add(key, { loop: false, volume: playVolume });
      sound.play();
    };

    if (scene.cache.audio.exists(key)) {
      begin();
    } else {
      scene.load.audio(key, dataUri);
      scene.load.once(Phaser.Loader.Events.COMPLETE, begin);
      scene.load.start();
    }
  }
}

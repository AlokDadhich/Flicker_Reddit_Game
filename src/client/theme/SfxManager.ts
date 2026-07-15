import { MusicManager } from './MusicManager';
import { DASH_SFX_BASE64, BOX_BREAK_SFX_BASE64 } from './sfxData';

/**
 * Short gameplay sound effects. Most are synthesized live via the Web
 * Audio API instead of shipped as audio files — there was previously no
 * SFX at all outside of the theme music and the two win/lose stingers.
 * Dash and box-break are real provided samples (see sfxData.ts); everything
 * else (hit, clue found, key pickup, door unlock, wrong-object buzz) is
 * still a procedural blip/thunk/chime needing zero asset loading. Swap in
 * more real recorded SFX later the same way these were added —
 * base64-encode the file into sfxData.ts, then decode + play it the way
 * playDashSample() below does.
 *
 * Reuses MusicManager's mute flag rather than adding a second mute toggle
 * — one 🔊/🔇 button controls both music and SFX.
 */
export type SfxType =
  | 'dash'
  | 'boxBreak'
  | 'hit'
  | 'clueFound'
  | 'keyPickup'
  | 'doorUnlock'
  | 'wrongObject';

/** Global loudness multiplier for every *synthesized* SFX, applied on top
 *  of each sound's own peak gain below. Bumped up from 1.0 — against the
 *  theme music's own volume (see MusicManager.VOLUME), the original
 *  effects were getting buried under the background hum. Doesn't apply
 *  to the real dash sample, which has its own gain (DASH_SAMPLE_GAIN). */
const MASTER_GAIN = 1.9;

/** Playback volume for the real dash swoosh sample. Independent of
 *  MASTER_GAIN since it's already a mixed/mastered recording, not a raw
 *  oscillator — turn this down if it ends up louder than the other cues. */
const DASH_SAMPLE_GAIN = 0.75;

/** Playback volume for the box-break crack sample. Independent of
 *  MASTER_GAIN like the dash sample — it's a pre-mixed clip, not an
 *  oscillator. The isolated 90ms transient sits a few dB below the dash
 *  sample's peak even after the gain bump applied while trimming, so this
 *  is a bit higher than DASH_SAMPLE_GAIN to read at a comparable loudness
 *  — tune down further if it ends up too sharp given boxes break often
 *  (up to ~25 times a room). */
const BOX_BREAK_SAMPLE_GAIN = 0.77;

export class SfxManager {
  private static ctx: AudioContext | null = null;
  /** Decoded once, reused for every subsequent dash — decoding is async,
   *  so this is a cached Promise rather than a plain field. */
  private static dashBufferPromise: Promise<AudioBuffer | null> | null = null;
  /** Same caching approach as the dash buffer, for the box-break sample. */
  private static boxBreakBufferPromise: Promise<AudioBuffer | null> | null = null;

  private static getContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!SfxManager.ctx) {
      const Ctor =
        window.AudioContext ??
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) return null;
      SfxManager.ctx = new Ctor();
    }
    // Browsers suspend new AudioContexts until a user gesture — every SFX
    // call happens well after the player has already clicked/pressed a
    // key to get into the game, so this resume is effectively always a
    // no-op past the very first frame, just defensive.
    if (SfxManager.ctx.state === 'suspended') {
      void SfxManager.ctx.resume();
    }
    return SfxManager.ctx;
  }

  /** Decodes a base64-embedded audio sample into an AudioBuffer. Shared by
   *  every real (non-synthesized) sample — dash, box-break, and future
   *  additions all funnel through this. */
  private static async decodeSample(ctx: AudioContext, base64: string): Promise<AudioBuffer | null> {
    try {
      const binary = atob(base64);
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
      return await ctx.decodeAudioData(bytes.buffer);
    } catch {
      return null; // falls back to the synthesized whoosh below
    }
  }

  /** Decodes the embedded dash sample once and caches the result — every
   *  dash after the first plays instantly from the cached AudioBuffer. */
  private static getDashBuffer(ctx: AudioContext): Promise<AudioBuffer | null> {
    if (!SfxManager.dashBufferPromise) {
      SfxManager.dashBufferPromise = SfxManager.decodeSample(ctx, DASH_SFX_BASE64);
    }
    return SfxManager.dashBufferPromise;
  }

  /** Decodes the embedded box-break sample once and caches the result. */
  private static getBoxBreakBuffer(ctx: AudioContext): Promise<AudioBuffer | null> {
    if (!SfxManager.boxBreakBufferPromise) {
      SfxManager.boxBreakBufferPromise = SfxManager.decodeSample(ctx, BOX_BREAK_SFX_BASE64);
    }
    return SfxManager.boxBreakBufferPromise;
  }

  /** Plays the real dash swoosh sample (see sfxData.ts). If it somehow
   *  fails to decode, the dash is just silent rather than falling back to
   *  a synthesized sound — only the provided sample should ever play. */
  private static playDashSample(ctx: AudioContext): void {
    void SfxManager.getDashBuffer(ctx).then((buffer) => {
      if (!buffer) return;
      const source = ctx.createBufferSource();
      source.buffer = buffer;
      const gain = ctx.createGain();
      gain.gain.value = DASH_SAMPLE_GAIN;
      source.connect(gain);
      gain.connect(ctx.destination);
      source.start();
    });
  }

  /** Plays the box-break crack sample (see sfxData.ts). Same silent
   *  fallback as the dash sample if decoding ever fails. */
  private static playBoxBreakSample(ctx: AudioContext): void {
    void SfxManager.getBoxBreakBuffer(ctx).then((buffer) => {
      if (!buffer) return;
      const source = ctx.createBufferSource();
      source.buffer = buffer;
      const gain = ctx.createGain();
      gain.gain.value = BOX_BREAK_SAMPLE_GAIN;
      source.connect(gain);
      gain.connect(ctx.destination);
      source.start();
    });
  }

  /** Plays a short one-shot effect. Silently does nothing if muted, or if
   *  Web Audio isn't available in this environment — a missing sound
   *  effect should never be able to break or interrupt gameplay. */
  static play(type: SfxType): void {
    if (MusicManager.isMuted()) return;
    const ctx = SfxManager.getContext();
    if (!ctx) return;

    try {
      switch (type) {
        case 'dash':
          SfxManager.playDashSample(ctx);
          break;
        case 'boxBreak':
          SfxManager.playBoxBreakSample(ctx);
          break;
        case 'hit':
          SfxManager.hurt(ctx);
          break;
        case 'clueFound':
          SfxManager.chime(ctx, [660, 990], 0.6);
          break;
        case 'keyPickup':
          SfxManager.chime(ctx, [880, 1175, 1568], 0.55, 0.035);
          break;
        case 'doorUnlock':
          SfxManager.clunk(ctx);
          break;
        case 'wrongObject':
          SfxManager.sweep(ctx, 420, 140, 0.32, 'sawtooth', 0.16);
          break;
      }
    } catch {
      // Never let an audio glitch take down the game loop over a sound cue.
    }
  }

  // ── Building blocks ──────────────────────────────────────────────

  /** A single oscillator tone with a quick attack / short exponential
   *  decay envelope — the basic "blip" building block. */
  private static tone(
    ctx: AudioContext,
    freq: number,
    duration: number,
    type: OscillatorType,
    peakGain: number,
    startAt = 0,
  ): void {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.value = freq;

    const t0 = ctx.currentTime + startAt;
    gain.gain.setValueAtTime(0, t0);
    gain.gain.linearRampToValueAtTime(peakGain * MASTER_GAIN, t0 + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(t0);
    osc.stop(t0 + duration + 0.02);
  }

  /** Frequency sweep from one pitch to another — used for the wrong-object
   *  "error buzz" (sweeping down). */
  private static sweep(
    ctx: AudioContext,
    fromFreq: number,
    toFreq: number,
    duration: number,
    type: OscillatorType,
    peakGain: number,
  ): void {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;

    const t0 = ctx.currentTime;
    osc.frequency.setValueAtTime(fromFreq, t0);
    osc.frequency.exponentialRampToValueAtTime(Math.max(toFreq, 1), t0 + duration);

    gain.gain.setValueAtTime(0, t0);
    gain.gain.linearRampToValueAtTime(peakGain * MASTER_GAIN, t0 + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(t0);
    osc.stop(t0 + duration + 0.02);
  }


  /** A punchy "ouch" — a quick noise crack for the impact transient, plus
   *  a low pitch-dropping thud underneath for weight. Used whenever the
   *  player takes damage: hitting an unbroken box without dash
   *  protection, or dashing into the wrong object. Deliberately distinct
   *  from both the box-break sample and `wrongObject` (the slower error
   *  buzz that follows a wrong-object hit into the room reset). */
  private static hurt(ctx: AudioContext): void {
    const crackDuration = 0.06;
    const bufferSize = Math.floor(ctx.sampleRate * crackDuration);
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = (Math.random() * 2 - 1) * (1 - i / bufferSize);
    }

    const noise = ctx.createBufferSource();
    noise.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.value = 700;
    const noiseGain = ctx.createGain();
    noiseGain.gain.setValueAtTime(0.45 * MASTER_GAIN, ctx.currentTime);
    noiseGain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + crackDuration);

    noise.connect(filter);
    filter.connect(noiseGain);
    noiseGain.connect(ctx.destination);
    noise.start();

    const osc = ctx.createOscillator();
    const oscGain = ctx.createGain();
    osc.type = 'sawtooth';
    const t0 = ctx.currentTime;
    osc.frequency.setValueAtTime(220, t0);
    osc.frequency.exponentialRampToValueAtTime(70, t0 + 0.18);
    oscGain.gain.setValueAtTime(0.22 * MASTER_GAIN, t0);
    oscGain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.18);
    osc.connect(oscGain);
    oscGain.connect(ctx.destination);
    osc.start(t0);
    osc.stop(t0 + 0.2);
  }

  /** Low thud + a bright short click on top — reads as a mechanical
   *  "clunk", used for the door unlocking. */
  private static clunk(ctx: AudioContext): void {
    SfxManager.tone(ctx, 110, 0.16, 'square', 0.24);
    SfxManager.tone(ctx, 1400, 0.03, 'square', 0.07, 0.02);
  }

  /** A short ascending run of clean sine tones — reads as a bell-like
   *  "ding", used for clues and key pickup. */
  private static chime(ctx: AudioContext, freqs: number[], peakGain: number, gap = 0.05): void {
    freqs.forEach((freq, i) => {
      SfxManager.tone(ctx, freq, 0.22, 'sine', peakGain * 0.5, i * gap);
    });
  }
}

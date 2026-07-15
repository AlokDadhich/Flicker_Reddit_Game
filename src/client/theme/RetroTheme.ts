import type Phaser from 'phaser';
import { PRESS_START_2P_BASE64 } from './fontData';

/**
 * Shared retro/CRT theme — old-arcade-cabinet palette + a bitmap-style
 * pixel font, used across every scene so the whole game reads as one
 * consistent "old school" cabinet instead of a patchwork of screens.
 *
 * Look reference: the phosphor-green/black terminal feel of Storyteller's
 * original award-winning prototype build, before it moved to its later
 * storybook art direction — chunky pixel type, monochrome-leaning palette,
 * hard 2px borders, no rounded corners, no gradients.
 */

/** Phaser-friendly (numeric) + CSS-friendly (string) colors, one source of truth. */
export const RetroPalette = {
  bg: 0x0b0f0c,
  bgHex: '#0b0f0c',

  panel: 0x11221a,
  panelHex: '#11221a',

  panelLight: 0x16301f,
  panelLightHex: '#16301f',

  border: 0x06120b,
  borderHex: '#06120b',

  phosphor: 0x7cffb2,
  phosphorHex: '#7cffb2',

  phosphorDim: 0x4f9c74,
  phosphorDimHex: '#4f9c74',

  amber: 0xffb454,
  amberHex: '#ffb454',

  danger: 0xff6161,
  dangerHex: '#ff6161',

  // Reserved for Daily Challenge and anything else that's global/shared
  // across the whole community rather than scoped to one player or one
  // post — a cool cyan reads as clearly distinct against the otherwise
  // green/amber-dominated palette, so "this is the special shared one" is
  // legible at a glance on both the Home screen and the Leaderboard.
  special: 0x6be0ff,
  specialHex: '#6be0ff',

  white: 0xf4fff2,
  whiteHex: '#f4fff2',

  muted: 0x5c7a68,
  mutedHex: '#5c7a68',
} as const;

/** Registered @font-face name for the embedded pixel font. */
export const PIXEL_FONT = 'RetroPixel';
/** Everyday text — kept legible at small sizes, still reads as "terminal". */
export const MONO_FONT = "'Courier New', Courier, monospace";

let fontInjected = false;
let fontReadyPromise: Promise<void> | null = null;

/**
 * Injects the pixel font as a base64 @font-face (no network request, works
 * offline inside the Devvit webview) and returns a promise that resolves
 * once the browser has actually loaded it — Phaser/canvas text measured
 * before that happens silently falls back to a system font.
 */
export function ensurePixelFont(): Promise<void> {
  if (fontReadyPromise) return fontReadyPromise;

  if (!fontInjected) {
    fontInjected = true;
    const style = document.createElement('style');
    style.textContent = `
      @font-face {
        font-family: '${PIXEL_FONT}';
        src: url(data:font/ttf;base64,${PRESS_START_2P_BASE64}) format('truetype');
        font-weight: normal;
        font-style: normal;
        font-display: block;
      }
    `;
    document.head.appendChild(style);
  }

  const fonts = (document as unknown as { fonts?: FontFaceSet }).fonts;
  fontReadyPromise = fonts
    ? fonts.load(`16px "${PIXEL_FONT}"`).then(() => undefined).catch(() => undefined)
    : Promise.resolve();

  return fontReadyPromise;
}

/** Text style for big pixel-font headlines (titles, END screens, logos). */
export function pixelTitleStyle(size: number, color = RetroPalette.whiteHex): Phaser.Types.GameObjects.Text.TextStyle {
  return {
    fontFamily: PIXEL_FONT,
    fontSize: `${size}px`,
    color,
    lineSpacing: 6,
  };
}

/** Text style for pixel-font buttons/labels/HUD numbers (short strings only). */
export function pixelLabelStyle(size: number, color = RetroPalette.phosphorHex): Phaser.Types.GameObjects.Text.TextStyle {
  return {
    fontFamily: PIXEL_FONT,
    fontSize: `${size}px`,
    color,
  };
}

/** Text style for everyday body copy (rules, clues, hints) — the pixel font
 *  reads great in short bursts but turns to soup in longer paragraphs, so
 *  body copy stays on a monospace terminal face with a phosphor tint. */
export function bodyStyle(size: number, color = RetroPalette.phosphorHex): Phaser.Types.GameObjects.Text.TextStyle {
  return {
    fontFamily: MONO_FONT,
    fontSize: `${size}px`,
    color,
    fontStyle: 'bold',
  };
}

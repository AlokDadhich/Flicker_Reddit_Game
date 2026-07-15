/**
 * TouchControls
 * -------------
 * A self-contained HTML/CSS overlay that adds a virtual joystick (bottom-left)
 * and a dash button (bottom-right) for mobile/tablet play.
 *
 * - Only builds itself on touch-capable devices (desktop mouse/keyboard play
 *   is completely unaffected).
 * - Singleton: the DOM is only ever built once, even if the Phaser scene
 *   restarts and creates a new Player.
 * - Exposes a normalized move vector (-1..1 on each axis, plus a 0..1
 *   magnitude) and a dash callback that Player.ts hooks into.
 * - Works in whatever orientation the device happens to be in (portrait or
 *   landscape) — Reddit's in-app webview doesn't allow locking/forcing
 *   orientation, so the controls just sit bottom-left/bottom-right and let
 *   Phaser's own scaling handle the rest.
 */

export interface TouchMoveVector {
  x: number;
  y: number;
  magnitude: number;
}

const DEAD_ZONE = 0.12;
// Response curve applied to joystick deflection: values below 1 give more
// speed near the center, above 1 give more precision near the center. >1
// means small nudges move slowly, so it's harder to accidentally overshoot
// into a nearby box.
const RESPONSE_CURVE = 1.6;

function detectTouchDevice(): boolean {
  if (typeof window === 'undefined') return false;
  const coarsePointer =
    typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches;
  const touchEvents = 'ontouchstart' in window;
  const touchPoints = navigator.maxTouchPoints > 0;
  return coarsePointer || touchEvents || touchPoints;
}

export class TouchControls {
  private static instance: TouchControls | null = null;

  static get(): TouchControls {
    if (!TouchControls.instance) {
      TouchControls.instance = new TouchControls();
    }
    return TouchControls.instance;
  }

  private readonly active: boolean;

  private root?: HTMLDivElement;
  private joyBase?: HTMLDivElement;
  private joyKnob?: HTMLDivElement;
  private dashBtn?: HTMLDivElement;
  private dashCooldownEl?: HTMLDivElement;
  private cooldownRafId: number | null = null;

  private joyPointerId: number | null = null;
  private joyCenter = { x: 0, y: 0 };
  private readonly joyRadius = 52;

  private moveVector: TouchMoveVector = { x: 0, y: 0, magnitude: 0 };
  private dashCallback: (() => void) | null = null;

  private constructor() {
    this.active = detectTouchDevice();
    if (this.active) this.build();
  }

  /** Whether touch controls are active on this device. */
  get enabled(): boolean {
    return this.active;
  }

  /** Latest joystick vector. x/y are each in -1..1, magnitude is 0..1. */
  getMoveVector(): TouchMoveVector {
    return this.moveVector;
  }

  /** Registers the callback fired every time the dash button is pressed. */
  onDash(cb: () => void): void {
    this.dashCallback = cb;
  }

  /** Plays a radial "cooldown sweep" over the dash button for durationMs —
   *  a dark wedge covers the button and shrinks away as the cooldown
   *  finishes, the same visual language as ability cooldowns in most
   *  mobile games. Purely visual: Player.ts already ignores dash presses
   *  during cooldown regardless of what's drawn here. No-op on desktop
   *  (touch controls were never built). */
  startDashCooldown(durationMs: number): void {
    if (!this.active || !this.dashCooldownEl) return;
    const el = this.dashCooldownEl;

    if (this.cooldownRafId !== null) cancelAnimationFrame(this.cooldownRafId);

    const start = performance.now();
    let frame = 0;
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / durationMs);

      // Skip every other frame's DOM write — a background-image repaint
      // forced 60x/sec is unnecessary cost on a mobile GPU for a slow
      // 600ms sweep, and it lands right in the same window as the dash's
      // own movement, so it's worth trimming rather than risking it add
      // to any frame-time pressure right when the player is moving fastest.
      frame++;
      if (frame % 2 === 0 || t >= 1) {
        const deg = t * 360;
        el.style.background =
          `conic-gradient(transparent 0deg, transparent ${deg}deg, rgba(10, 12, 18, 0.6) ${deg}deg, rgba(10, 12, 18, 0.6) 360deg)`;
      }

      if (t < 1) {
        this.cooldownRafId = requestAnimationFrame(tick);
      } else {
        this.cooldownRafId = null;
        el.style.background = 'transparent';
      }
    };
    this.cooldownRafId = requestAnimationFrame(tick);
  }

  // ── DOM setup ─────────────────────────────────────────────────────

  private build(): void {
    this.injectStyles();

    this.root = document.createElement('div');
    this.root.className = 'tc-root';

    this.joyBase = document.createElement('div');
    this.joyBase.className = 'tc-joy-base';
    this.joyKnob = document.createElement('div');
    this.joyKnob.className = 'tc-joy-knob';
    this.joyBase.appendChild(this.joyKnob);

    this.dashBtn = document.createElement('div');
    this.dashBtn.className = 'tc-dash-btn';
    this.dashBtn.innerHTML = `
      <span class="tc-dash-icon">⚡</span>
      <span class="tc-dash-label">DASH</span>
    `;
    this.dashCooldownEl = document.createElement('div');
    this.dashCooldownEl.className = 'tc-dash-cooldown';
    this.dashBtn.appendChild(this.dashCooldownEl);

    this.root.appendChild(this.joyBase);
    this.root.appendChild(this.dashBtn);
    document.body.appendChild(this.root);

    this.bindJoystick();
    this.bindDash();
  }

  private injectStyles(): void {
    if (document.getElementById('tc-styles')) return;

    const style = document.createElement('style');
    style.id = 'tc-styles';
    style.textContent = `
      .tc-root {
        position: fixed;
        inset: 0;
        pointer-events: none;
        z-index: 1000;
        -webkit-user-select: none;
        user-select: none;
      }
      .tc-joy-base, .tc-dash-btn {
        position: absolute;
        pointer-events: auto;
        touch-action: none;
        -webkit-touch-callout: none;
        -webkit-tap-highlight-color: transparent;
        opacity: 0.7;
      }
      .tc-joy-base {
        left: max(20px, env(safe-area-inset-left));
        bottom: max(20px, env(safe-area-inset-bottom));
        width: 100px;
        height: 100px;
        border-radius: 50%;
        background: rgba(255, 255, 255, 0.14);
        border: 2px solid rgba(255, 255, 255, 0.35);
        box-shadow: 0 0 0 1px rgba(0, 0, 0, 0.25) inset;
      }
      .tc-joy-knob {
        position: absolute;
        left: 50%;
        top: 50%;
        width: 46px;
        height: 46px;
        margin-left: -23px;
        margin-top: -23px;
        border-radius: 50%;
        background: rgba(74, 108, 247, 0.9);
        border: 2px solid rgba(255, 255, 255, 0.6);
        transition: transform 0.05s linear;
        will-change: transform;
      }
      .tc-dash-btn {
        right: max(24px, env(safe-area-inset-right));
        bottom: max(24px, env(safe-area-inset-bottom));
        width: 76px;
        height: 76px;
        border-radius: 50%;
        background: rgba(74, 108, 247, 0.32);
        border: 2px solid rgba(255, 255, 255, 0.5);
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        gap: 2px;
        color: rgba(255, 255, 255, 0.95);
        font-family: monospace;
        transition: transform 0.08s ease, background 0.08s ease, opacity 0.08s ease;
      }
      .tc-dash-icon {
        font-size: 24px;
        line-height: 1;
      }
      .tc-dash-label {
        font-size: 9px;
        font-weight: bold;
        letter-spacing: 0.08em;
        opacity: 0.85;
      }
      .tc-dash-btn.active {
        background: rgba(74, 108, 247, 0.65);
        transform: scale(0.92);
        opacity: 1;
      }
      .tc-dash-cooldown {
        position: absolute;
        inset: 0;
        border-radius: 50%;
        pointer-events: none;
        background: transparent;
      }

      /* Larger screens (tablets, and phones in landscape) get slightly
         bigger touch targets since there's more room to work with. */
      @media (min-width: 700px), (orientation: landscape) and (min-height: 350px) {
        .tc-joy-base { width: 116px; height: 116px; }
        .tc-joy-knob { width: 54px; height: 54px; margin-left: -27px; margin-top: -27px; }
        .tc-dash-btn { width: 88px; height: 88px; }
        .tc-dash-icon { font-size: 28px; }
        .tc-dash-label { font-size: 10px; }
      }

      /* Short portrait viewports (phone, controls near the bottom edge) —
         pull the controls in a little so they don't crowd the HUD. */
      @media (orientation: portrait) and (max-height: 700px) {
        .tc-joy-base { bottom: max(16px, env(safe-area-inset-bottom)); }
        .tc-dash-btn { bottom: max(16px, env(safe-area-inset-bottom)); }
      }
    `;
    document.head.appendChild(style);
  }

  private bindJoystick(): void {
    const base = this.joyBase!;
    const knob = this.joyKnob!;

    const updateFromEvent = (e: PointerEvent) => {
      const dx = e.clientX - this.joyCenter.x;
      const dy = e.clientY - this.joyCenter.y;
      const dist = Math.min(Math.sqrt(dx * dx + dy * dy), this.joyRadius);
      const angle = Math.atan2(dy, dx);
      const kx = Math.cos(angle) * dist;
      const ky = Math.sin(angle) * dist;
      knob.style.transform = `translate(${kx}px, ${ky}px)`;

      const rawMag = dist / this.joyRadius;
      if (rawMag > DEAD_ZONE) {
        // Re-map so the dead zone doesn't create a jump straight to
        // DEAD_ZONE speed, then apply the response curve for finer
        // low-speed control (easier to creep past a box without hitting it).
        const eased = (rawMag - DEAD_ZONE) / (1 - DEAD_ZONE);
        const mag = Math.pow(eased, RESPONSE_CURVE);
        this.moveVector = { x: Math.cos(angle) * mag, y: Math.sin(angle) * mag, magnitude: mag };
      } else {
        this.moveVector = { x: 0, y: 0, magnitude: 0 };
      }
    };

    const end = (e: PointerEvent) => {
      if (e.pointerId !== this.joyPointerId) return;
      this.joyPointerId = null;
      knob.style.transform = 'translate(0px, 0px)';
      this.moveVector = { x: 0, y: 0, magnitude: 0 };
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', end);
      window.removeEventListener('pointercancel', end);
    };

    // pointermove/up/cancel are bound to `window`, not `base`, once a drag
    // starts — not just as a backup to setPointerCapture, but because it
    // can't be relied on at all here: Reddit's embedded mobile webview
    // doesn't consistently honor it. Without window-level tracking, the
    // instant a thumb drags past the base's own small circle, the browser
    // stops delivering move/up events to it — the knob visually freezes or
    // the drag "hands off" to whatever's underneath, which is exactly the
    // messy/unpredictable feel this fixes. Tracking on window means the
    // drag keeps working no matter how far off the base the finger goes.
    const move = (e: PointerEvent) => {
      if (e.pointerId !== this.joyPointerId) return;
      updateFromEvent(e);
      e.preventDefault();
    };

    const start = (e: PointerEvent) => {
      if (this.joyPointerId !== null) return;
      this.joyPointerId = e.pointerId;
      const rect = base.getBoundingClientRect();
      this.joyCenter = { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
      base.setPointerCapture(e.pointerId);
      updateFromEvent(e);
      e.preventDefault();

      window.addEventListener('pointermove', move, { passive: false });
      window.addEventListener('pointerup', end);
      window.addEventListener('pointercancel', end);
    };

    base.addEventListener('pointerdown', start);
  }

  private bindDash(): void {
    const btn = this.dashBtn!;

    const trigger = (e: PointerEvent) => {
      e.preventDefault();
      btn.classList.add('active');
      this.dashCallback?.();
    };
    const release = () => btn.classList.remove('active');

    btn.addEventListener('pointerdown', trigger);
    btn.addEventListener('pointerup', release);
    btn.addEventListener('pointercancel', release);
    btn.addEventListener('pointerleave', release);
  }
}

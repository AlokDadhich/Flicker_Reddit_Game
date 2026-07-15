import Phaser from 'phaser';
import { Depths } from '../constants/Depths';
import { TouchControls } from '../managers/TouchControls';
import { SfxManager } from '../theme/SfxManager';

const MOVE_SPEED    = 300;
const DASH_SPEED    = 900;
const DASH_COOLDOWN = 600;

// Dash speed follows a smooth ease-in -> hold -> ease-out curve instead of
// snapping straight to full speed and straight back. Same total duration
// as before (240ms), split into three stages:
//   - Ease-in:  current speed ramps up smoothly to DASH_SPEED
//   - Hold:     constant DASH_SPEED, the "meat" of the dash
//   - Ease-out: DASH_SPEED ramps back down smoothly to MOVE_SPEED, so
//     control hands off straight into normal walking with no hard stop.
// isDashing itself still flips off right when this curve completes — but
// the separate "destructive contact" grace window (dashProtectionTimer,
// below) runs a bit longer than that, so grazing a box in the last few
// frames of a dash still doesn't cost a heart, without changing the speed
// curve or movement feel at all.
const DASH_EASE_IN_MS  = 50;
const DASH_HOLD_MS     = 110;
const DASH_EASE_OUT_MS = 80;
const DASH_DURATION = DASH_EASE_IN_MS + DASH_HOLD_MS + DASH_EASE_OUT_MS;
/** Extra time, past the end of the speed curve above, that box/interactable
 *  contact still counts as destructive (no heart loss). Purely a hit-
 *  detection grace window — doesn't touch movement/speed at all. */
const DASH_PROTECTION_GRACE_MS = 120;

const DASH_COLOR = 0x4a6cf7;

type SmokeParticle = {
  x: number; y: number;
  vx: number; vy: number;
  life: number; maxLife: number;
  size: number;
};

type TrailGhost = {
  x: number; y: number;
  angle: number; alpha: number;
};

export class Player {

  x: number;
  y: number;

  private scene: Phaser.Scene;
  private gfx:       Phaser.GameObjects.Graphics;
  private shadowGfx: Phaser.GameObjects.Graphics;
  private trailGfx:  Phaser.GameObjects.Graphics;
  private smokeGfx:  Phaser.GameObjects.Graphics;

  private cursors: Phaser.Types.Input.Keyboard.CursorKeys;
  private wasd: {
    up: Phaser.Input.Keyboard.Key; down: Phaser.Input.Keyboard.Key;
    left: Phaser.Input.Keyboard.Key; right: Phaser.Input.Keyboard.Key;
  };
  private spaceKey: Phaser.Input.Keyboard.Key;

  private touch: TouchControls;
  private wantsDash = false;

  private facingAngle  = 0;
  private isDashing_   = false;
  private dashTimer    = 0;
  /** Independent of dashTimer (which drives the speed curve) — runs a bit
   *  longer so destructive contact still applies for a few frames after
   *  the dash's own speed curve has finished, without touching movement. */
  private dashProtectionTimer = 0;
  private dashCooldown = 0;
  private dashAngle    = 0;

  private trail: TrailGhost[] = [];
  private smoke: SmokeParticle[] = [];

  private bobTimer = 0;
  private invincible = 0;

  // While true, the player ignores all input and stays exactly where it
  // is — used while a blocking popup (like the clue modal) is open. The
  // rest of the game (timer, environment, other objects) keeps running;
  // only the player's own control is frozen, so reading the popup means
  // physically stopping rather than the whole world pausing.
  private locked_ = false;

  /** Interior walls (Maze mode only) — empty for Freestyle/Daily, which
   *  means hitsWall() below is a no-op loop and movement is unchanged. */
  private walls: { x: number; y: number; w: number; h: number }[] = [];
  private static readonly COLLISION_RADIUS = 24;

  // Movement is integrated in small fixed-size chunks instead of one big
  // step using the raw frame delta. A hard delta clamp alone (capping the
  // step at some ceiling) causes *systematic* slowdown during sustained
  // mobile lag — every laggy frame then silently advances less than real
  // time actually passed, which reads as "slow," and once frame times
  // recover the accumulated catch-up shows up as sudden bursts, which
  // reads as "chaotic." Substepping instead processes the FULL elapsed
  // time (up to a sane catch-up ceiling, so a multi-second stall like the
  // webview losing focus doesn't spiral) in consistent small pieces, so
  // no single piece is ever big enough to look like a teleport — movement
  // covers the correct total distance either way, it's just smoother.
  private static readonly FIXED_STEP_MS = 16;
  private static readonly MAX_CATCHUP_MS = 250;

  private runSubsteps(deltaMs: number, stepFn: (dtSeconds: number) => void): void {
    let remaining = Math.min(deltaMs, Player.MAX_CATCHUP_MS);
    while (remaining > 0) {
      const step = Math.min(remaining, Player.FIXED_STEP_MS);
      stepFn(step / 1000);
      remaining -= step;
    }
  }

  constructor(scene: Phaser.Scene, x: number, y: number) {
    this.scene = scene;
    this.x = x;
    this.y = y;

    this.trailGfx  = scene.add.graphics().setDepth(Depths.PARTICLES);
    this.smokeGfx  = scene.add.graphics().setDepth(Depths.PARTICLES);
    this.shadowGfx = scene.add.graphics().setDepth(Depths.PLAYER_SHADOW);
    this.gfx       = scene.add.graphics().setDepth(Depths.PLAYER);

    this.cursors = scene.input.keyboard!.createCursorKeys();
    this.wasd = {
      up:    scene.input.keyboard!.addKey(Phaser.Input.Keyboard.KeyCodes.W),
      down:  scene.input.keyboard!.addKey(Phaser.Input.Keyboard.KeyCodes.S),
      left:  scene.input.keyboard!.addKey(Phaser.Input.Keyboard.KeyCodes.A),
      right: scene.input.keyboard!.addKey(Phaser.Input.Keyboard.KeyCodes.D),
    };
    this.spaceKey = scene.input.keyboard!.addKey(Phaser.Input.Keyboard.KeyCodes.SPACE);

    this.touch = TouchControls.get();
    this.touch.onDash(() => { this.wantsDash = true; });
  }

  get isDashing(): boolean { return this.isDashing_; }
  /** True for a short grace window past the end of the dash's own speed
   *  curve — box/interactable contact still counts as destructive (no
   *  heart loss) during this window, even though normal movement has
   *  already resumed. Use this (not isDashing) for hit-detection. */
  get dashProtected(): boolean { return this.dashProtectionTimer > 0; }
  get locked(): boolean { return this.locked_; }

  /** Freezes the player in place, ignoring all input, without touching
   *  anything else in the scene (timer, environment, etc. keep running).
   *  Used while a blocking popup is open. */
  lock(): void { this.locked_ = true; }

  /** Restores normal input handling. */
  unlock(): void { this.locked_ = false; }

  /** Called once by GameScene after construction, in Maze mode only. */
  setWalls(walls: { x: number; y: number; w: number; h: number }[]): void {
    this.walls = walls;
  }

  /** Pushes (x, y) directly out of any overlapping wall along the shortest
   *  escape vector, iterating a few passes so corners (where two walls
   *  meet) resolve cleanly instead of leaving the player wedged. This is
   *  circle-vs-AABB penetration resolution, not a reject-and-retry check —
   *  there's always a valid nearby position to settle into. */
  private pushOutOfWalls(x: number, y: number): { x: number; y: number } {
    if (this.walls.length === 0) return { x, y };
    const r = Player.COLLISION_RADIUS;
    let px = x;
    let py = y;

    for (let pass = 0; pass < 4; pass++) {
      let adjustedAny = false;
      for (const w of this.walls) {
        const closestX = Phaser.Math.Clamp(px, w.x, w.x + w.w);
        const closestY = Phaser.Math.Clamp(py, w.y, w.y + w.h);
        const dx = px - closestX;
        const dy = py - closestY;
        const distSq = dx * dx + dy * dy;
        if (distSq >= r * r) continue;

        const dist = Math.sqrt(distSq);
        if (dist > 0.001) {
          const overlap = r - dist;
          px += (dx / dist) * overlap;
          py += (dy / dist) * overlap;
        } else {
          // Center landed exactly inside the wall (rare — e.g. teleport-ish
          // dash) — push out along whichever side is closest.
          const left = px - w.x;
          const right = w.x + w.w - px;
          const top = py - w.y;
          const bottom = w.y + w.h - py;
          const min = Math.min(left, right, top, bottom);
          if (min === left) px = w.x - r;
          else if (min === right) px = w.x + w.w + r;
          else if (min === top) py = w.y - r;
          else py = w.y + w.h + r;
        }
        adjustedAny = true;
      }
      if (!adjustedAny) break;
    }

    return { x: px, y: py };
  }

  update(_time: number, delta: number): void {
    if (this.invincible > 0) this.invincible -= delta;
    if (this.dashProtectionTimer > 0) this.dashProtectionTimer -= delta;
    this.bobTimer += delta;

    if (!this.locked_) {
      // Facing/aim freezes only during the initial burst (dashTimer > 0) —
      // that's the one high-speed window where live mouse-tracking could
      // make the sprite visually flip away from the direction it's
      // actually travelling. Recovery and normal movement track live
      // input as usual.
      if (this.dashTimer <= 0) this.updateFacing();
      this.handleDash(delta);
      if (!this.isDashing_) this.handleMovement(delta);
    }

    this.updateSmoke(delta);
    this.draw();
  }

  hit(): boolean {
    if (this.invincible > 0) return false;
    this.invincible = 800;
    return true;
  }

  private updateFacing(): void {
    // On touch devices, the joystick both moves and aims the player — there's
    // no mouse pointer to aim with. While the stick is held, face the stick
    // direction; when released, keep facing whichever way we last faced.
    if (this.touch.enabled) {
      const v = this.touch.getMoveVector();
      if (v.magnitude > 0) {
        this.facingAngle = Math.atan2(v.y, v.x);
      }
      return;
    }

    const ptr = this.scene.input.activePointer;
    this.facingAngle = Phaser.Math.Angle.Between(
      this.x, this.y,
      ptr.worldX, ptr.worldY,
    );
  }

  private handleMovement(delta: number): void {
    this.runSubsteps(delta, (dt) => {
      const { vx, vy } = this.computeSteeredVelocity(MOVE_SPEED);
      this.applyVelocity(vx, vy, dt);
    });
  }

  /** Builds a velocity vector from whatever input is currently held (WASD/
   *  arrows or touch stick), steered by the live facing angle, capped at
   *  `topSpeed`. Shared by normal movement and the dash's recovery tail —
   *  both are just "the player steering themselves around," differing
   *  only in the speed cap and whether contact still destroys objects. */
  private computeSteeredVelocity(topSpeed: number): { vx: number; vy: number } {
    let forward = 0;
    let strafe  = 0;

    if (this.touch.enabled) {
      // Constant speed the instant the stick clears the dead zone — no
      // ramp-up over time. The joystick's magnitude still steers the
      // facing angle (see updateFacing), it just no longer scales speed,
      // so movement always starts and holds at full speed like keyboard.
      const v = this.touch.getMoveVector();
      if (v.magnitude > 0) forward = 1;
    } else {
      if (this.wasd.up.isDown    || this.cursors.up.isDown)    forward =  1;
      if (this.wasd.down.isDown  || this.cursors.down.isDown)  forward = -1;
      if (this.wasd.left.isDown  || this.cursors.left.isDown)  strafe  = -1;
      if (this.wasd.right.isDown || this.cursors.right.isDown) strafe  =  1;
    }

    const fwdX = Math.cos(this.facingAngle);
    const fwdY = Math.sin(this.facingAngle);
    const strafeX = Math.cos(this.facingAngle + Math.PI / 2);
    const strafeY = Math.sin(this.facingAngle + Math.PI / 2);

    let vx = fwdX * forward * topSpeed + strafeX * strafe * topSpeed;
    let vy = fwdY * forward * topSpeed + strafeY * strafe * topSpeed;

    const len = Math.sqrt(vx * vx + vy * vy);
    if (len > topSpeed) {
      vx = (vx / len) * topSpeed;
      vy = (vy / len) * topSpeed;
    }
    return { vx, vy };
  }

  private applyVelocity(vx: number, vy: number, dt: number): void {
    const toX = Phaser.Math.Clamp(this.x + vx * dt, 70, 1330);
    const toY = Phaser.Math.Clamp(this.y + vy * dt, 70, 1330);
    const resolved = this.pushOutOfWalls(toX, toY);
    this.x = resolved.x;
    this.y = resolved.y;
  }

  private handleDash(delta: number): void {
    if (this.dashCooldown > 0) this.dashCooldown -= delta;

    const dashPressed = Phaser.Input.Keyboard.JustDown(this.spaceKey) || this.wantsDash;
    this.wantsDash = false;

    if (
      dashPressed &&
      !this.isDashing_ &&
      this.dashCooldown <= 0
    ) {
      this.isDashing_   = true;
      this.dashTimer    = DASH_DURATION;
      this.dashProtectionTimer = DASH_DURATION + DASH_PROTECTION_GRACE_MS;
      this.dashCooldown = DASH_COOLDOWN;
      this.dashAngle    = this.facingAngle;
      this.trail        = [];
      this.spawnBurst(this.x, this.y, 8);
      this.touch.startDashCooldown(DASH_COOLDOWN);
      SfxManager.play('dash');
    }

    if (this.dashTimer > 0) {
      // Committed to the direction faced the instant the dash started.
      // Facing is frozen for the whole envelope too (see updateFacing's
      // guard in update()), so the sprite can't visually snap to face some
      // other way mid-flight while still traveling the old direction —
      // that mismatch was the "looks backwards" glitch.
      this.runSubsteps(delta, (dt) => {
        if (this.dashTimer <= 0) return;
        const elapsed = DASH_DURATION - this.dashTimer;
        const speed = this.dashSpeedAt(elapsed);
        this.moveAlongDashLine(speed, dt);
        this.dashTimer -= dt * 1000;
      });

      if (this.dashTimer <= 0) {
        // Speed has smoothly returned to exactly MOVE_SPEED by now — hand
        // back full normal control at that same instant. Destructive
        // contact (dashProtected) stays on a little longer, independently.
        this.isDashing_ = false;
        this.spawnBurst(this.x, this.y, 6);
      }
    }

    if (!this.isDashing_) {
      // Trail fades out quickly once the dash ends — a brief after-image,
      // not a lingering effect.
      this.trail = this.trail
        .map(t => ({ ...t, alpha: t.alpha - 0.12 }))
        .filter(t => t.alpha > 0);
    }
  }

  /** Dash speed at a given elapsed time (ms) into the dash: smooth
   *  ease-in up to DASH_SPEED, a flat hold, then a smooth ease-out back
   *  down to exactly MOVE_SPEED right as the envelope ends — control hands
   *  off straight into normal walking with no hard stop. */
  private dashSpeedAt(elapsed: number): number {
    if (elapsed < DASH_EASE_IN_MS) {
      const t = elapsed / DASH_EASE_IN_MS;
      return Phaser.Math.Linear(MOVE_SPEED, DASH_SPEED, this.smoothstep(t));
    }
    if (elapsed < DASH_EASE_IN_MS + DASH_HOLD_MS) {
      return DASH_SPEED;
    }
    const t = (elapsed - DASH_EASE_IN_MS - DASH_HOLD_MS) / DASH_EASE_OUT_MS;
    return Phaser.Math.Linear(DASH_SPEED, MOVE_SPEED, this.smoothstep(Phaser.Math.Clamp(t, 0, 1)));
  }

  /** Classic smoothstep — eases both ends of a 0..1 range (slow-fast-slow)
   *  instead of a linear ramp, for a more natural-feeling acceleration. */
  private smoothstep(t: number): number {
    return t * t * (3 - 2 * t);
  }

  /** Moves the player along the fixed dash direction at the given speed,
   *  resolving wall collisions and emitting trail/smoke. */
  private moveAlongDashLine(speed: number, dt: number): void {
    let toX = this.x + Math.cos(this.dashAngle) * speed * dt;
    let toY = this.y + Math.sin(this.dashAngle) * speed * dt;
    toX = Phaser.Math.Clamp(toX, 70, 1330);
    toY = Phaser.Math.Clamp(toY, 70, 1330);
    const resolved = this.pushOutOfWalls(toX, toY);
    this.x = resolved.x;
    this.y = resolved.y;

    this.trail.unshift({ x: this.x, y: this.y, angle: this.dashAngle, alpha: 0.9 });
    if (this.trail.length > 14) this.trail.pop();

    if (Math.random() < 0.6) this.spawnSmoke(this.x, this.y);
  }

  private spawnBurst(x: number, y: number, count: number): void {
    for (let i = 0; i < count; i++) this.spawnSmoke(x, y);
  }

  private spawnSmoke(x: number, y: number): void {
    const angle = Math.random() * Math.PI * 2;
    const speed = 15 + Math.random() * 55;
    this.smoke.push({
      x, y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      life: 280 + Math.random() * 380,
      maxLife: 660,
      size: 3 + Math.random() * 7,
    });
  }

  private updateSmoke(delta: number): void {
    const dt = delta / 1000;
    this.smoke = this.smoke
      .map(s => ({
        ...s,
        x: s.x + s.vx * dt,
        y: s.y + s.vy * dt,
        vx: s.vx * 0.91,
        vy: s.vy * 0.91,
        size: s.size * 1.022,
        life: s.life - delta,
      }))
      .filter(s => s.life > 0);
  }

  private draw(): void {
    this.drawSmoke();
    this.drawTrail();
    this.drawSelf();
  }

  private drawSmoke(): void {
    const g = this.smokeGfx;
    g.clear();
    this.smoke.forEach(s => {
      const t = s.life / s.maxLife;
      g.fillStyle(DASH_COLOR, t * 0.35);
      g.fillCircle(s.x, s.y, s.size);
    });
  }

  private drawTrail(): void {
    const g = this.trailGfx;
    g.clear();
    this.trail.forEach((t, i) => {
      const progress = i / this.trail.length;
      const alpha    = t.alpha * (1 - progress) * 0.7;
      const size     = 12 * (1 - progress * 0.5);
      if (size <= 0 || alpha <= 0) return;

      const perpA = t.angle + Math.PI / 2;
      const tipX  = t.x + Math.cos(t.angle) * size;
      const tipY  = t.y + Math.sin(t.angle) * size;
      const b1X   = t.x + Math.cos(perpA) * size * 0.6 - Math.cos(t.angle) * size * 0.5;
      const b1Y   = t.y + Math.sin(perpA) * size * 0.6 - Math.sin(t.angle) * size * 0.5;
      const b2X   = t.x - Math.cos(perpA) * size * 0.6 - Math.cos(t.angle) * size * 0.5;
      const b2Y   = t.y - Math.sin(perpA) * size * 0.6 - Math.sin(t.angle) * size * 0.5;

      g.fillStyle(DASH_COLOR, alpha);
      g.fillTriangle(tipX, tipY, b1X, b1Y, b2X, b2Y);
    });
  }

  private drawSelf(): void {
    const g     = this.gfx;
    const sg    = this.shadowGfx;
    const angle = this.facingAngle;
    const perpA = angle + Math.PI / 2;

    const bob  = this.isDashing_ ? 0 : Math.sin(this.bobTimer / 220) * 1.2;
    const size = 14;
    const py   = this.y + bob;

    g.clear();
    sg.clear();

    sg.fillStyle(0x000000, 0.28);
    sg.fillEllipse(this.x, this.y + 12, 22, 8);

    if (this.invincible > 0 && Math.floor(this.invincible / 80) % 2 === 0) return;

    const tipX = this.x + Math.cos(angle) * size;
    const tipY = py + Math.sin(angle) * size;
    const b1X  = this.x + Math.cos(perpA) * size * 0.7 - Math.cos(angle) * size * 0.55;
    const b1Y  = py + Math.sin(perpA) * size * 0.7 - Math.sin(angle) * size * 0.55;
    const b2X  = this.x - Math.cos(perpA) * size * 0.7 - Math.cos(angle) * size * 0.55;
    const b2Y  = py - Math.sin(perpA) * size * 0.7 - Math.sin(angle) * size * 0.55;

    if (this.isDashing_) {
      g.fillStyle(DASH_COLOR, 0.25);
      g.fillCircle(this.x, py, 24);
    }

    g.fillStyle(this.isDashing_ ? DASH_COLOR : 0xffffff, 1);
    g.fillTriangle(tipX, tipY, b1X, b1Y, b2X, b2Y);

    g.lineStyle(2, 0x000000, 1);
    g.strokeTriangle(tipX, tipY, b1X, b1Y, b2X, b2Y);

    if (!this.isDashing_) {
      g.fillStyle(0xffffff, 1);
      g.fillCircle(
        this.x + Math.cos(angle) * (size - 3),
        py + Math.sin(angle) * (size - 3),
        2,
      );
    }
  }
}
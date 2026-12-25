import { len } from "./math.ts";
import { slideOnDish } from "./player.ts";
import type { PlayerBody } from "./player.ts";
import { stepPulseFlow } from "./rotiferPulse.ts";
import type { ThreatHost } from "./threatGate.ts";
import { TUNING } from "./tuning.ts";

/** The rollout grid of the shared exit test. */
export const EXIT = {
  step: 1 / 60,
  min: 1.5,
  max: 2.6,
  after: 0.3,
  headings: 16,
  mags: [1, 0.8],
} as const;

/** What a stage tells the exit test: the water it adds and what can strike the swimmer. */
export interface ExitWorld {
  /** Called before each trial heading, so hazards that react to the swimmer start over. */
  start(): void;
  /** The extra current on a swimmer at (x, y), t seconds ahead. */
  pull(x: number, y: number, t: number, out: { x: number; y: number }): void;
  /** Whether a swimmer at `body`, t seconds ahead, comes within `keep` of anything that can hurt her. */
  struck(body: PlayerBody, t: number, keep: number): boolean;
  /** Slows a swimmer at `body`, t seconds ahead, the way the stage's fields cap her speed. */
  slow?(body: PlayerBody, t: number): void;
}

export interface ExitRules {
  /** Seconds the rollout covers. */
  end: number;
  /** Reaction time left: the current input is held until then. */
  reactLeft: number;
  /** A ready DASH may count as the exit. */
  dash: boolean;
  /** Clearance kept past every damage boundary, in player radii. */
  clearance: number;
  /** Within this distance of the wall an exit has to point inward. */
  rimBand: number;
  /** The inward component an exit at the wall needs. */
  inward: number;
  /**
   * Hold the stick she holds now through the reaction, not her heading at her pace. Off
   * where a stage's proofs still hold her heading.
   */
  stick?: boolean;
  /** Steer without any speed boost the swimmer has now: a timed boost may fade inside the rollout. */
  unboosted?: boolean;
}

/**
 * The input a swimmer keeps through her reaction: with `stick`, the stick she holds now, at
 * most full throw; otherwise (or for a host that does not report it) her heading at her pace.
 */
export function heldMove(host: ThreatHost, stick: boolean, out: { x: number; y: number }): void {
  const p = host.player;
  if (stick && p.moveX !== undefined && p.moveY !== undefined) {
    const m = len(p.moveX, p.moveY);
    const k = m > 1 ? 1 / m : 1;
    out.x = p.moveX * k;
    out.y = p.moveY * k;
    return;
  }
  const sp = len(p.vx, p.vy);
  const hold = Math.max(sp, host.topSpeed);
  out.x = sp > 1 ? p.vx / hold : 0;
  out.y = sp > 1 ? p.vy / hold : 0;
}

/** One step of the player's steering, through the sim's own controller when the host has it. */
export function stepBody(
  host: ThreatHost,
  body: PlayerBody,
  mx: number,
  my: number,
  dt: number,
): void {
  if (host.steer) {
    host.steer(body, mx, my, dt);
    return;
  }
  const top = host.topSpeed;
  const accel = top / TUNING.player.accelTime;
  const tx = mx * top - body.vx;
  const ty = my * top - body.vy;
  const d = len(tx, ty);
  const k = d > accel * dt ? (accel * dt) / d : 1;
  body.vx += tx * k;
  body.vy += ty * k;
}

/**
 * The shared exit test. Rolls the swimmer forward from her position, velocity, water
 * and current lunge, holds her input for the reaction time left, then tries every
 * heading at each throw (and a ready DASH when allowed), with flow, the stage's
 * extra current and the wall slide. Passes when a key heading and two adjacent
 * headings stay clear of everything the world reports, pointing inward at the rim.
 */
export function exitClear(host: ThreatHost, world: ExitWorld, rules: ExitRules): boolean {
  const p = host.player;
  const u = p.r;
  const keep = rules.clearance * u;
  const step = EXIT.step;
  const top = host.topSpeed;
  const end = rules.end;
  const reactLeft = rules.reactLeft;
  const held = { x: 0, y: 0 };
  heldMove(host, rules.stick === true, held);
  const hx = held.x;
  const hy = held.y;
  const lunge = p.lunge ?? 0;
  const n = EXIT.headings;
  const mags = EXIT.mags;
  const body: PlayerBody = { x: 0, y: 0, vx: 0, vy: 0, r: u };
  const pull = { x: 0, y: 0 };
  const flow = { x: 0, y: 0 };
  const water = { x: 0, y: 0 };
  const dashAt = Math.max(reactLeft, lunge, step);
  const dashV = top * TUNING.lunge.speedMult;
  const ok: Array<boolean> = [];
  const key: Array<boolean> = [];
  for (let j = 0; j < n; j++) {
    const dx = Math.cos((j * 2 * Math.PI) / n);
    const dy = Math.sin((j * 2 * Math.PI) / n);
    let any = false;
    for (const mag of rules.dash ? [...mags, -1] : mags) {
      const dashing = mag < 0;
      const m = dashing ? 1 : mag;
      body.x = p.x;
      body.y = p.y;
      body.vx = p.vx;
      body.vy = p.vy;
      water.x = p.flowX ?? 0;
      water.y = p.flowY ?? 0;
      world.start();
      let clear = true;
      for (let i = 1; i * step <= end + 1e-9 && clear; i++) {
        const t = i * step;
        if (t > lunge + 1e-9) {
          if (lunge > 0 && t - step <= lunge + 1e-9) {
            const s0 = len(body.vx, body.vy) || 1;
            body.vx = (body.vx / s0) * top * TUNING.lunge.exitMult;
            body.vy = (body.vy / s0) * top * TUNING.lunge.exitMult;
          }
          const held = t <= reactLeft + 1e-9;
          const burst = t - dashAt;
          if (dashing && burst > 1e-9 && burst <= TUNING.lunge.duration + 1e-9) {
            body.vx = dx * dashV;
            body.vy = dy * dashV;
          } else if (
            dashing &&
            burst > TUNING.lunge.duration &&
            burst - step <= TUNING.lunge.duration
          ) {
            body.vx = dx * top * TUNING.lunge.exitMult;
            body.vy = dy * top * TUNING.lunge.exitMult;
          } else {
            stepBody(host, body, held ? hx : dx * m, held ? hy : dy * m, step);
          }
        }
        world.pull(body.x, body.y, t, pull);
        const bursting =
          t <= lunge + 1e-9 || (dashing && t > dashAt && t - dashAt <= TUNING.lunge.duration);
        if (bursting) {
          water.x = 0;
          water.y = 0;
        } else {
          stepPulseFlow(water, pull.x, pull.y, step, top);
        }
        host.flowAt(body.x, body.y, flow);
        body.x += (body.vx + flow.x + water.x) * step;
        body.y += (body.vy + flow.y + water.y) * step;
        slideOnDish(body, host.arenaR, TUNING.player.wallFriction, step);
        world.slow?.(body, t);
        if (world.struck(body, t, keep)) {
          clear = false;
        }
      }
      if (clear) {
        any = true;
        if (m === 1 && j % (n / 8) === 0) {
          key[j] = true;
        }
      }
    }
    ok.push(any);
  }
  const d = len(p.x, p.y) || 1;
  const rim = host.arenaR - d - u < rules.rimBand;
  const inward = (j: number): boolean => {
    const a = (j * 2 * Math.PI) / n;
    return !rim || -(Math.cos(a) * p.x + Math.sin(a) * p.y) / d > rules.inward;
  };
  let keyOk = false;
  let pairOk = false;
  for (let j = 0; j < n; j++) {
    const k = (j + 1) % n;
    keyOk ||= key[j] === true && inward(j);
    pairOk ||= ok[j] && ok[k] && (inward(j) || inward(k));
  }
  return keyOk && pairOk;
}

/**
 * A planned swim instead of a straight exit: an active DASH runs out, the swimmer holds the
 * stick she holds now for the reaction time left, then steers each step toward the velocity
 * `plan` asks for (a unit-free move,
 * clamped to full stick), with flow and the wall slide. Passes when nothing the world
 * reports touches her before `end`. No DASH.
 */
export function rideClear(
  host: ThreatHost,
  world: ExitWorld,
  plan: (x: number, y: number, t: number, out: { x: number; y: number }) => void,
  rules: Pick<ExitRules, "end" | "reactLeft" | "clearance">,
): boolean {
  const p = host.player;
  const keep = rules.clearance * p.r;
  const step = EXIT.step;
  const top = host.topSpeed;
  const held = { x: 0, y: 0 };
  heldMove(host, true, held);
  const lunge = p.lunge ?? 0;
  const body: PlayerBody = { x: p.x, y: p.y, vx: p.vx, vy: p.vy, r: p.r };
  const pull = { x: 0, y: 0 };
  const flow = { x: 0, y: 0 };
  const water = { x: p.flowX ?? 0, y: p.flowY ?? 0 };
  const move = { x: 0, y: 0 };
  world.start();
  for (let i = 1; i * step <= rules.end + 1e-9; i++) {
    const t = i * step;
    if (t <= lunge + 1e-9) {
      water.x = 0;
      water.y = 0;
    } else {
      if (lunge > 0 && t - step <= lunge + 1e-9) {
        const s0 = len(body.vx, body.vy) || 1;
        body.vx = (body.vx / s0) * top * TUNING.lunge.exitMult;
        body.vy = (body.vy / s0) * top * TUNING.lunge.exitMult;
      }
      if (t <= rules.reactLeft + 1e-9) {
        stepBody(host, body, held.x, held.y, step);
      } else {
        plan(body.x, body.y, t, move);
        const m = len(move.x, move.y);
        const k = m > 1 ? 1 / m : 1;
        stepBody(host, body, move.x * k, move.y * k, step);
      }
    }
    world.pull(body.x, body.y, t, pull);
    if (t > lunge + 1e-9) {
      stepPulseFlow(water, pull.x, pull.y, step, top);
    }
    host.flowAt(body.x, body.y, flow);
    body.x += (body.vx + flow.x + water.x) * step;
    body.y += (body.vy + flow.y + water.y) * step;
    slideOnDish(body, host.arenaR, TUNING.player.wallFriction, step);
    world.slow?.(body, t);
    if (world.struck(body, t, keep)) {
      return false;
    }
  }
  return true;
}

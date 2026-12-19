import { len } from "./math.ts";
import { MUTATION_TUNING as MT } from "./mutationTuning.ts";
import type { Sim } from "./sim.ts";
import { TUNING } from "./tuning.ts";
import type { Creature, SimInput } from "./types.ts";

/** A stick direction. */
interface Stick {
  x: number;
  y: number;
}

/** The strongest push away from a red body this frame, by its weight. */
interface Flee extends Stick {
  w: number;
}

/** How long a chosen target must show progress before the pilot gives it up, in seconds. */
const PROGRESS_S = 1;
/** Progress that counts, in the player's radii. */
const PROGRESS_R = 0.25;
/** How long a given-up target stays out of the choice, in seconds. */
const BAN_S = 4;
/**
 * With nothing eaten for this long while giving up STALL_BANS targets for no progress, the pilot is circling food it
 * cannot reach: every food in sight is given up at once, so it swims somewhere else.
 */
const STALL_S = 10;
const STALL_BANS = 4;
/** How long food given up in a stall stays out of the choice, in seconds. */
const STALL_BAN_S = 15;
/** A new target must score this much better than the held one to take over. */
const SWITCH = 1.5;
/** Within this many radii of the rim, the pilot stops pressing outward. */
const RIM_R = 1.2;

/**
 * The board's pilot, stateful where botInput is not.
 *
 * Plain: botInput's flee field and lunge rule, with a target it commits to and leaves when it stops
 * closing on it, and a stick that never presses into the rim.
 *
 * Aim: the same, plus a DASH pressed only when it is aimed: at prey it can reach on a clear line, or
 * through the Bond or Wake read the body shows, toward where it is going. Meant to run with damage on.
 *
 * Hosts: with `return`, a ripe Lysogeny host it has swum clear of is weighed like a cell worth what it pays, and the
 * pilot swims back for it when it beats the best food in reach; with `ignore`, it never steers for one.
 */
export class BoardPilot {
  private targetId = 0;
  private bestD = Infinity;
  private bestAt = 0;
  private readonly banned = new Map<number, number>();
  private pressed = false;
  /** The run's eaten count when it last changed, and when. */
  private eatenSeen = -1;
  private eatenAt = 0;
  /** Targets given up for no progress since the last meal. */
  private bansSinceEat = 0;
  /** The flower it is swimming back to (keyed by when it was planted), its best distance and when that last fell. */
  private homeKey = Number.NaN;
  private homeBestD = Infinity;
  private homeBestAt = 0;
  /** A flower it gave up on for no progress, and until when. */
  private homeBan = { key: Number.NaN, until: 0 };

  constructor(
    readonly aim = false,
    readonly hosts: "return" | "ignore" = "return",
    readonly unstall = true,
  ) {}

  /** One tick's input; the target it is going for is told to the sim, for the proc log only. */
  input(sim: Sim): SimInput {
    const out = this.decide(sim);
    sim.pilotTargetId = this.targetId;
    return out;
  }

  private decide(sim: Sim): SimInput {
    const p = sim.player;
    if (sim.stats.lysis || sim.stats.parasite) {
      sim.dashPreview();
    }
    let ax = 0;
    let ay = 0;
    let dangerClose = false;
    let flee: Flee = { x: 0, y: 0, w: 0 };
    const sense = Math.max(sim.view.w, sim.view.h) * 0.75;
    const edibleR = sim.edibleRadius();
    const stalled = this.unstall && this.stalled(sim);
    let best: Creature | undefined;
    let bestScore = 0;
    let held: Creature | undefined;
    let heldScore = 0;
    for (const c of sim.creatures) {
      if (!c.alive) {
        continue;
      }
      const dx = c.x - p.x;
      const dy = c.y - p.y;
      const d = len(dx, dy);
      if (d > sense) {
        continue;
      }
      if (c.r < (sim.fedBoss(c) ? p.r : edibleR) && !c.species.hazard) {
        if (stalled) {
          this.banned.set(c.id, sim.time + STALL_BAN_S);
        }
        if ((this.banned.get(c.id) ?? -1) > sim.time) {
          continue;
        }
        const value = (c.r * c.r) / Math.pow(d + 20, 1.35);
        if (c.id === this.targetId) {
          held = c;
          heldScore = value;
        }
        if (value > bestScore) {
          bestScore = value;
          best = c;
        }
      } else {
        const gap = d - c.r - p.r;
        const alarm = c.telegraph > 0 || c.species.hazard ? 1.8 : 1;
        const avoid = (p.r * 2.2 + c.r * 0.6 + 30) * alarm;
        if (gap < avoid) {
          const w = Math.pow(1 - Math.max(0, gap) / avoid, 2) * 2.5 * alarm;
          ax -= (dx / (d || 1)) * w;
          ay -= (dy / (d || 1)) * w;
          if (w > flee.w) {
            flee = { x: -dx / (d || 1), y: -dy / (d || 1), w };
          }
          if (gap < p.r * 1.5) {
            dangerClose = true;
          }
        }
      }
    }
    let target = held && heldScore * SWITCH >= bestScore ? held : best;
    const home = this.homeFor(sim, sense, target === held ? heldScore * SWITCH : bestScore);
    if (home) {
      target = undefined;
    }
    this.track(sim, target);
    if (home) {
      ax += home.x;
      ay += home.y;
    } else if (target) {
      const dx = target.x - p.x;
      const dy = target.y - p.y;
      const d = len(dx, dy) || 1;
      ax += dx / d;
      ay += dy / d;
    } else {
      const c = len(p.x, p.y) || 1;
      ax -= (p.x / c) * 0.6;
      ay -= (p.y / c) * 0.6;
    }
    if (sim.twist?.botSteer) {
      const steer = { x: 0, y: 0 };
      sim.twist.botSteer(p, steer);
      ax += steer.x;
      ay += steer.y;
    }
    const move = this.offRim(sim, ax, ay);
    if (!this.aim) {
      const lunge = this.plainDash(sim, target, dangerClose) && sim.time % 0.5 < 0.25;
      return { moveX: move.x, moveY: move.y, lunge };
    }
    const dash = this.aimedDash(sim, target, dangerClose, flee, move);
    const press = dash !== null && !this.pressed;
    this.pressed = press;
    return press && dash
      ? { moveX: dash.x, moveY: dash.y, lunge: true }
      : { moveX: move.x, moveY: move.y, lunge: false };
  }

  /**
   * Whether the pilot has eaten nothing for STALL_S and given up STALL_BANS targets meanwhile: it is circling food it
   * cannot reach (a cluster each given up and retried in turn). Re-arms, so it fires once per stall.
   */
  private stalled(sim: Sim): boolean {
    if (sim.run.eaten !== this.eatenSeen) {
      this.eatenSeen = sim.run.eaten;
      this.eatenAt = sim.time;
      this.bansSinceEat = 0;
      return false;
    }
    if (sim.time - this.eatenAt > STALL_S && this.bansSinceEat >= STALL_BANS) {
      this.eatenAt = sim.time;
      return true;
    }
    return false;
  }

  /** The way to a ripe host, when going back for it beats the food the pilot would otherwise chase. */
  private homeFor(sim: Sim, sense: number, beat: number): Stick | null {
    const h = sim.host;
    if (this.hosts !== "return" || h.state !== "ripe" || !h.away) {
      return null;
    }
    const p = sim.player;
    const dx = h.x - p.x;
    const dy = h.y - p.y;
    const d = len(dx, dy);
    if (d > sense * 1.5) {
      this.homeKey = Number.NaN;
      return null;
    }
    if (this.homeBan.key === h.at && this.homeBan.until > sim.time) {
      return null;
    }
    const value = (h.r * h.r * MT.lysogeny.later) / Math.pow(d + 20, 1.35);
    if (value <= beat) {
      this.homeKey = Number.NaN;
      return null;
    }
    return this.homeProgress(sim, h.at, d - h.r - p.r)
      ? { x: dx / (d || 1), y: dy / (d || 1) }
      : null;
  }

  /** The no-progress rule for the way back, per flower: give a flower up for a while once the pilot stops closing on it. */
  private homeProgress(sim: Sim, key: number, d: number): boolean {
    if (key !== this.homeKey) {
      this.homeKey = key;
      this.homeBestD = d;
      this.homeBestAt = sim.time;
      return true;
    }
    if (d < this.homeBestD - PROGRESS_R * sim.player.r) {
      this.homeBestD = d;
      this.homeBestAt = sim.time;
    } else if (sim.time - this.homeBestAt > PROGRESS_S) {
      this.homeBan = { key, until: sim.time + BAN_S };
      this.homeKey = Number.NaN;
      return false;
    }
    return true;
  }

  /** Commit to the chosen target while it gets closer; give it up for a while once it stops. */
  private track(sim: Sim, target: Creature | undefined): void {
    const p = sim.player;
    if (!target) {
      this.targetId = 0;
      return;
    }
    const d = len(target.x - p.x, target.y - p.y) - target.r - p.r;
    if (target.id !== this.targetId) {
      this.targetId = target.id;
      this.bestD = d;
      this.bestAt = sim.time;
      return;
    }
    if (d < this.bestD - PROGRESS_R * p.r) {
      this.bestD = d;
      this.bestAt = sim.time;
    } else if (sim.time - this.bestAt > PROGRESS_S) {
      this.banned.set(target.id, sim.time + BAN_S);
      this.targetId = 0;
      this.bansSinceEat++;
    }
    if (this.banned.size > 64) {
      for (const [id, until] of this.banned) {
        if (until <= sim.time) {
          this.banned.delete(id);
        }
      }
    }
  }

  /** Near the rim, drop the stick's outward part: slide along it, never press into it. */
  private offRim(sim: Sim, ax: number, ay: number): Stick {
    const p = sim.player;
    const r = len(p.x, p.y);
    if (r < sim.arenaR - p.r * (1 + RIM_R) || r < 1e-6) {
      return { x: ax, y: ay };
    }
    const nx = p.x / r;
    const ny = p.y / r;
    const out = ax * nx + ay * ny;
    return out > 0 ? { x: ax - out * nx, y: ay - out * ny } : { x: ax, y: ay };
  }

  /** botInput's rule: close on the target, or the escape when something is on top of you. */
  private plainDash(sim: Sim, target: Creature | undefined, dangerClose: boolean): boolean {
    const p = sim.player;
    const near =
      target !== undefined && len(target.x - p.x, target.y - p.y) < p.r * 4 && !dangerClose;
    return near || dangerClose;
  }

  /** An aimed DASH: returns the stick to press with, or null to hold it. */
  private aimedDash(
    sim: Sim,
    target: Creature | undefined,
    dangerClose: boolean,
    flee: Flee,
    move: Stick,
  ): Stick | null {
    const p = sim.player;
    if (p.lungeCharges <= 0 || p.lungeActive > 0) {
      return null;
    }
    const reach = sim.topSpeed() * TUNING.lunge.speedMult * TUNING.lunge.duration;
    if (target) {
      const t = len(target.x - p.x, target.y - p.y) / (sim.topSpeed() * TUNING.lunge.speedMult);
      const lx = target.x + target.vx * t - p.x;
      const ly = target.y + target.vy * t - p.y;
      const d = len(lx, ly);
      if (d - target.r - p.r < reach && this.clearLine(sim, lx / d, ly / d, d, target)) {
        return { x: lx / d, y: ly / d };
      }
    }
    const shown = sim.shown;
    if (shown && (shown.kind === "pass" || shown.kind === "bond")) {
      const body = sim.creatureById(shown.id);
      if (body) {
        const bx = body.x - p.x;
        const by = body.y - p.y;
        const bd = len(bx, by) || 1;
        const m = len(move.x, move.y) || 1;
        const toward = (bx * move.x + by * move.y) / (bd * m);
        const aimX = p.aimX;
        const aimY = p.aimY;
        if (toward > 0.7 && (shown.kind === "bond" || target !== undefined)) {
          return { x: aimX, y: aimY };
        }
      }
    }
    if (dangerClose && flee.w > 0) {
      if (this.clearLine(sim, flee.x, flee.y, reach, undefined)) {
        return { x: flee.x, y: flee.y };
      }
    }
    return null;
  }

  /** No red body crosses the DASH from here along (ux, uy) for `dist`, and it stays off the rim. */
  private clearLine(
    sim: Sim,
    ux: number,
    uy: number,
    dist: number,
    skip: Creature | undefined,
  ): boolean {
    const p = sim.player;
    const ex = p.x + ux * dist;
    const ey = p.y + uy * dist;
    if (len(ex, ey) > sim.arenaR - p.r) {
      return false;
    }
    const edibleR = sim.edibleRadius();
    for (const c of sim.creatures) {
      if (!c.alive || c === skip || (c.r < edibleR && !c.species.hazard)) {
        continue;
      }
      const cx = c.x - p.x;
      const cy = c.y - p.y;
      const along = Math.max(0, Math.min(dist, cx * ux + cy * uy));
      if (len(cx - ux * along, cy - uy * along) < c.r + p.r) {
        return false;
      }
    }
    return true;
  }
}

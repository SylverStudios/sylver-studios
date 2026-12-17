import { antibodyRadius, ANTIBODY, fireAntibody } from "./antibody.ts";
import type { BehaviorContext, BehaviorFn, Steer } from "./behaviors.ts";
import {
  damping,
  flee,
  gapToPlayer,
  graceHold,
  isPrey,
  noise,
  seek,
  wallBias,
} from "./behaviors.ts";
import { approachAngle, clamp01, len } from "./math.ts";
import { paramsOf } from "./species.ts";
import type { BracketAim, Creature } from "./types.ts";
import { AB_BRACKET, bracketLife, bracketMove } from "./veinBracket.ts";
import { VEIN_TELEGRAPH } from "./veinTelegraph.ts";

const flowTmp = { x: 0, y: 0 };

/**
 * The last stretch of a tell, in seconds. A lunge or volley freezes its aim here; every
 * tell, a pursuit's alert included, re-proves its close pairs as it crosses into it.
 */
export const VEIN_LOCK = 0.4;

/**
 * The monocyte's dam: a heavy brace whose aim freezes for its last `lock` seconds, then
 * its own body moves `frac` of its radius across the lane's exit over `reach` seconds,
 * holds, and drifts `rest` seconds before the species cooldown starts.
 */
export const VEIN_DAM = {
  lock: 0.45,
  frac: 0.8,
  reach: 0.45,
  hold: 0.35,
  rest: 2,
  turn: 3,
  /** The first seconds of its rest, drawn as the retract. */
  retract: 0.3,
} as const;

/**
 * How Vein attackers aim: turn rates in rad/s, how far ahead a pursuit leads, in seconds, and
 * the last seconds of a pursuit's alert in which its body stops turning after her.
 */
export const VEIN_AIM = {
  alertTurn: 8,
  lungeTurn: 7,
  volleyTurn: 6,
  chaseLead: 0.3,
  alertSettle: 0.3,
} as const;

/** A wind-up this close to its lock (a held lock keeps it within a step of it) shows its full pose. */
const LOCK_POSE = VEIN_LOCK + 1 / 30;

/** The first seconds of a neutrophil's recovery, drawn as the recoil after its cut. */
const CUT_RECOIL = 0.3;

function angleToPlayer(c: { x: number; y: number }, px: number, py: number): number {
  return Math.atan2(py - c.y, px - c.x);
}

/** Bearing to where the player will be `eta` seconds from now, current included. */
function leadAngle(c: Creature, ctx: BehaviorContext, eta: number): number {
  const pl = ctx.player;
  const f = ctx.flowAt(pl.x, pl.y, flowTmp);
  return angleToPlayer(c, pl.x + (pl.vx + f.x) * eta, pl.y + (pl.vy + f.y) * eta);
}

export const stream: BehaviorFn = (c, ctx, dt, out) => {
  const p = c.species.params;
  noise(ctx, p.jitter ?? 20, dt, out);
  damping(c, 1.2, out);
  wallBias(c, ctx, out);
  out.cap = p.speed;
};

const AC_DRIFT = 0;
const AC_ALERT = 1;
const AC_CHASE = 2;
const AC_REST = 3;
const AC_FLEE = 4;

export const alertChase: BehaviorFn = (c, ctx, dt, out) => {
  if (graceHold(c, ctx, dt, out)) {
    return;
  }
  const p = c.species.params;
  const sense = p.sense ?? 180;
  const pl = ctx.player;
  const gap = gapToPlayer(c, ctx);
  const prey = isPrey(c, ctx);
  const noticed = pl.r >= c.r * (p.notice ?? 0);
  c.telegraph = 0;
  if (!pl.alive && c.mode !== AC_REST) {
    c.mode = AC_DRIFT;
  }
  if (prey && pl.alive) {
    if (gap < sense * 0.85) {
      c.mode = AC_FLEE;
    } else if (c.mode !== AC_FLEE || gap > sense * 1.3) {
      c.mode = c.mode === AC_REST ? AC_REST : AC_DRIFT;
    }
  } else if (c.mode === AC_FLEE) {
    c.mode = AC_DRIFT;
  }
  let cap = p.speed;
  switch (c.mode) {
    case AC_DRIFT: {
      noise(ctx, p.jitter ?? 60, dt, out);
      damping(c, 0.8, out);
      if (!prey && noticed && pl.alive && gap < sense && (ctx.admitAlert?.(c) ?? true)) {
        c.mode = AC_ALERT;
        c.timer = p.alertTime ?? 0.7;
        c.alert = c.timer;
        ctx.emit({ type: "alert", id: c.id, x: c.x, y: c.y });
      }
      break;
    }
    case AC_ALERT: {
      damping(c, 5, out);
      if (c.timer > VEIN_AIM.alertSettle) {
        c.heading = approachAngle(c.heading, angleToPlayer(c, pl.x, pl.y), VEIN_AIM.alertTurn * dt);
      }
      const was = c.timer;
      c.timer -= dt;
      if (was > VEIN_LOCK && c.timer <= VEIN_LOCK && !(ctx.lockTell?.(c) ?? true)) {
        break;
      }
      c.telegraph = Math.max(0.001, c.timer);
      c.telegraphKind = 1;
      cap = p.speed * 0.25;
      if (c.timer <= 0 && (ctx.releaseTell?.(c) ?? true)) {
        c.mode = AC_CHASE;
        c.timer = p.chaseTime ?? 2.5;
        c.telegraph = 0;
        ctx.emit({ type: "huntChase", id: c.id });
      }
      break;
    }
    case AC_CHASE: {
      seek(c, pl.x + pl.vx * VEIN_AIM.chaseLead, pl.y + pl.vy * VEIN_AIM.chaseLead, p.accel, out);
      cap = (p.chaseSpeed ?? 0.85) * ctx.playerTopSpeed;
      c.timer -= dt;
      if (c.timer <= 0 || gap > sense * 2 || !pl.alive) {
        c.mode = AC_REST;
        c.timer = p.restTime ?? 1.5;
      }
      break;
    }
    case AC_REST: {
      damping(c, 1.6, out);
      noise(ctx, (p.jitter ?? 60) * 0.3, dt, out);
      cap = p.speed * 0.5;
      c.timer -= dt;
      if (c.timer <= 0) {
        c.mode = AC_DRIFT;
      }
      break;
    }
    case AC_FLEE: {
      flee(c, pl.x, pl.y, p.accel * 0.8, out);
      noise(ctx, (p.jitter ?? 60) * 0.5, dt, out);
      cap = (p.chaseSpeed ?? 0.85) * ctx.playerTopSpeed * 0.8;
      break;
    }
  }
  wallBias(c, ctx, out);
  out.cap = cap;
};

const LG_WANDER = 0;
const LG_WINDUP = 1;
const LG_DASH = 2;
const LG_RECOVER = 3;
const LG_FLEE = 4;

export const lunger: BehaviorFn = (c, ctx, dt, out) => {
  if (graceHold(c, ctx, dt, out)) {
    return;
  }
  const p = c.species.params;
  const sense = p.sense ?? 160;
  const pl = ctx.player;
  const gap = gapToPlayer(c, ctx);
  const prey = isPrey(c, ctx);
  const windup = p.windup ?? 0.75;
  const dash = (p.dashSpeed ?? 480) * (ctx.speedMult ?? 1);
  const noticed = pl.r >= c.r * (p.notice ?? 0);
  c.timer2 -= dt;
  if (prey && pl.alive && c.mode !== LG_DASH) {
    if (gap < sense * 1.1) {
      c.mode = LG_FLEE;
      c.telegraph = 0;
    } else if (c.mode === LG_FLEE && gap > sense * 1.6) {
      c.mode = LG_WANDER;
    }
  } else if (c.mode === LG_FLEE) {
    c.mode = LG_WANDER;
  }
  let cap = p.speed;
  switch (c.mode) {
    case LG_WANDER: {
      noise(ctx, p.jitter ?? 50, dt, out);
      damping(c, 0.8, out);
      c.telegraph = 0;
      if (!prey && noticed && pl.alive && gap < sense * 2.4) {
        seek(c, pl.x, pl.y, p.accel * 0.45, out);
        c.heading = approachAngle(c.heading, angleToPlayer(c, pl.x, pl.y), 3 * dt);
      } else if (len(c.vx, c.vy) > 6) {
        c.heading = approachAngle(c.heading, Math.atan2(c.vy, c.vx), 3 * dt);
      }
      if (
        !prey &&
        noticed &&
        pl.alive &&
        gap < sense + pl.r &&
        c.timer2 <= 0 &&
        (ctx.admitAlert?.(c) ?? true)
      ) {
        c.mode = LG_WINDUP;
        c.timer = windup;
        c.alert = windup;
        c.telegraphKind = VEIN_TELEGRAPH.lunge;
        ctx.emit({ type: "enemyWindup", id: c.id, x: c.x, y: c.y, kind: "lunge" });
      }
      break;
    }
    case LG_WINDUP: {
      damping(c, 5, out);
      const was = c.timer;
      c.timer -= dt;
      const hold = was > VEIN_LOCK && c.timer <= VEIN_LOCK && (ctx.holdLock?.(c) ?? false);
      if (hold) {
        c.timer = was;
      }
      if (c.timer > VEIN_LOCK) {
        if (!hold) {
          const eta = c.timer + Math.min(p.dashTime ?? 0.4, Math.max(0, gap) / dash);
          c.heading = approachAngle(c.heading, leadAngle(c, ctx, eta), VEIN_AIM.lungeTurn * dt);
        }
      } else if (was > VEIN_LOCK && !(ctx.lockTell?.(c) ?? true)) {
        break;
      }
      c.telegraph = Math.max(0.001, c.timer);
      c.telegraphKind = VEIN_TELEGRAPH.lunge;
      cap = p.speed * 0.3;
      if (c.timer <= 0 && (ctx.releaseTell?.(c) ?? true)) {
        c.mode = LG_DASH;
        c.timer = p.dashTime ?? 0.4;
        c.telegraph = 0;
        c.vx = Math.cos(c.heading) * dash;
        c.vy = Math.sin(c.heading) * dash;
        ctx.emit({ type: "enemyLunge", id: c.id, x: c.x, y: c.y });
      }
      break;
    }
    case LG_DASH: {
      out.ax += (Math.cos(c.heading) * dash - c.vx) * 20;
      out.ay += (Math.sin(c.heading) * dash - c.vy) * 20;
      cap = dash;
      c.timer -= dt;
      if (c.timer <= 0) {
        c.mode = LG_RECOVER;
        c.timer = p.restTime ?? 0.8;
      }
      break;
    }
    case LG_RECOVER: {
      damping(c, 3, out);
      cap = p.speed * 0.4;
      c.timer -= dt;
      if (c.timer <= 0) {
        c.mode = LG_WANDER;
        c.timer2 = (p.cooldown ?? 2.2) * ctx.rng.range(0.8, 1.2);
      }
      break;
    }
    case LG_FLEE: {
      flee(c, pl.x, pl.y, p.accel * 1.2, out);
      noise(ctx, (p.jitter ?? 50) * 0.5, dt, out);
      cap = p.speed * 1.6;
      if (len(c.vx, c.vy) > 6) {
        c.heading = approachAngle(c.heading, Math.atan2(c.vy, c.vx), 5 * dt);
      }
      break;
    }
  }
  if (c.mode !== LG_DASH) {
    wallBias(c, ctx, out);
  }
  out.cap = cap;
};

const SH_IDLE = 0;
const SH_ENGAGE = 1;
const SH_CHARGE = 2;
const SH_FLEE = 3;

export function veinTelling(c: Creature): boolean {
  switch (c.species.behavior) {
    case "alertChase":
      return c.mode === AC_ALERT;
    case "lunger":
      return c.mode === LG_WINDUP;
    case "shooter":
      return c.mode === SH_CHARGE;
    case "lumber":
      return c.mode === LM_BRACE;
    default:
      return false;
  }
}

/** Where a monocyte is in its dam, for its pose: bracing (with the share of the brace spent), reaching or holding, or retracting. */
export function veinDamPose(
  c: Creature,
): { phase: "brace" | "reach" | "retract"; k: number } | undefined {
  if (c.species.behavior !== "lumber") {
    return undefined;
  }
  switch (c.mode) {
    case LM_BRACE:
      return { phase: "brace", k: clamp01(1 - c.timer / (c.species.params.windup ?? 0.95)) };
    case LM_REACH:
    case LM_HOLD:
      return { phase: "reach", k: 1 };
    case LM_REST:
      return VEIN_DAM.rest - c.timer < VEIN_DAM.retract ? { phase: "retract", k: 1 } : undefined;
    default:
      return undefined;
  }
}

/**
 * Where a lymphocyte's pursuit or a neutrophil's cut-off is, for its pose: gathering (with the
 * share of the alert spent) or bunching (with the share spent of the wind-up before its lock,
 * reaching 1 at the lock and holding there while a held lock postpones it), chasing or cutting,
 * or recoiling after the cut.
 */
export function veinPursuitPose(
  c: Creature,
): { phase: "gather" | "chase" | "bunch" | "cut" | "recoil"; k: number } | undefined {
  const p = c.species.params;
  if (c.species.behavior === "alertChase") {
    if (c.mode === AC_ALERT) {
      return { phase: "gather", k: clamp01(1 - c.timer / (p.alertTime ?? 0.7)) };
    }
    return c.mode === AC_CHASE ? { phase: "chase", k: 1 } : undefined;
  }
  if (c.species.behavior !== "lunger") {
    return undefined;
  }
  switch (c.mode) {
    case LG_WINDUP:
      return {
        phase: "bunch",
        k: clamp01(((p.windup ?? 0.75) - c.timer) / ((p.windup ?? 0.75) - LOCK_POSE)),
      };
    case LG_DASH:
      return { phase: "cut", k: 1 };
    case LG_RECOVER:
      return (p.restTime ?? 0.8) - c.timer < CUT_RECOIL ? { phase: "recoil", k: 1 } : undefined;
    default:
      return undefined;
  }
}

/** A Vein attack in progress: its kind, whether it is still telling, and the seconds left of that stage. */
export interface VeinAttackState {
  kind: "lunge" | "volley" | "chase" | "dam";
  telling: boolean;
  left: number;
}

export function veinAttack(c: Creature): VeinAttackState | undefined {
  switch (c.species.behavior) {
    case "alertChase":
      if (c.mode === AC_ALERT || c.mode === AC_CHASE) {
        return { kind: "chase", telling: c.mode === AC_ALERT, left: Math.max(0, c.timer) };
      }
      return undefined;
    case "lunger":
      if (c.mode === LG_WINDUP || c.mode === LG_DASH) {
        return { kind: "lunge", telling: c.mode === LG_WINDUP, left: Math.max(0, c.timer) };
      }
      return undefined;
    case "shooter":
      return c.mode === SH_CHARGE
        ? { kind: "volley", telling: true, left: Math.max(0, c.timer) }
        : undefined;
    case "lumber":
      if (c.mode === LM_BRACE || c.mode === LM_HOLD) {
        return { kind: "dam", telling: c.mode === LM_BRACE, left: Math.max(0, c.timer) };
      }
      return c.mode === LM_REACH
        ? { kind: "dam", telling: false, left: Math.max(0, c.timer) + VEIN_DAM.hold }
        : undefined;
    default:
      return undefined;
  }
}

/** Readies a shooter to start its tell as soon as its read allows: engaged, with no settling or cooldown left. */
export function veinPrime(c: Creature): void {
  if (c.species.behavior === "shooter" && (c.mode === SH_IDLE || c.mode === SH_ENGAGE)) {
    c.mode = SH_ENGAGE;
    c.timer2 = 0;
    c.turn = c.turn || 1;
  }
}

export function veinRecovering(c: Creature): boolean {
  return c.species.behavior === "lunger" && c.mode === LG_RECOVER;
}

export function veinCommitted(c: Creature): boolean {
  switch (c.species.behavior) {
    case "alertChase":
      return c.mode === AC_ALERT || c.mode === AC_CHASE;
    case "lunger":
      return c.mode === LG_WINDUP || c.mode === LG_DASH;
    case "shooter":
      return c.mode === SH_CHARGE;
    case "lumber":
      return c.mode === LM_BRACE || c.mode === LM_REACH || c.mode === LM_HOLD;
    default:
      return false;
  }
}

export function cancelVeinTell(c: Creature, rest: number): boolean {
  if (!veinTelling(c)) {
    return false;
  }
  switch (c.species.behavior) {
    case "alertChase":
      c.mode = AC_REST;
      c.timer = rest;
      break;
    case "lunger":
      c.mode = LG_WANDER;
      c.timer2 = rest;
      break;
    case "lumber":
      c.mode = LM_ROAM;
      c.timer = 0;
      c.timer2 = rest;
      break;
    default:
      c.mode = SH_ENGAGE;
      c.timer2 = rest;
      break;
  }
  c.telegraph = 0;
  c.telegraphKind = 0;
  c.alert = 0;
  return true;
}

export const shooter: BehaviorFn = (c, ctx, dt, out) => {
  if (graceHold(c, ctx, dt, out)) {
    return;
  }
  const p = paramsOf(c, ctx.player.r);
  const sense = p.sense ?? 400;
  const pl = ctx.player;
  const gap = gapToPlayer(c, ctx);
  const prey = isPrey(c, ctx);
  c.timer2 -= dt;
  if (prey && pl.alive) {
    if (gap < sense * 0.7) {
      c.mode = SH_FLEE;
      c.telegraph = 0;
    } else if (c.mode !== SH_FLEE || gap > sense) {
      c.mode = SH_IDLE;
    }
  } else if (c.mode === SH_FLEE) {
    c.mode = SH_IDLE;
  }
  if (!pl.alive && c.mode !== SH_FLEE) {
    c.mode = SH_IDLE;
    c.telegraph = 0;
  }
  let cap = p.speed;
  const toPlayer = angleToPlayer(c, pl.x, pl.y);
  switch (c.mode) {
    case SH_IDLE: {
      noise(ctx, p.jitter ?? 30, dt, out);
      damping(c, 0.8, out);
      if (!prey && pl.alive && gap < sense && pl.r >= c.r * (p.notice ?? 0)) {
        c.mode = SH_ENGAGE;
        c.timer2 = Math.max(c.timer2, 0.9);
        c.turn = ctx.rng.sign();
      }
      break;
    }
    case SH_ENGAGE: {
      const want = (p.keepDistance ?? 220) + pl.r * 2;
      const dx = c.x - pl.x;
      const dy = c.y - pl.y;
      const d = len(dx, dy) || 1;
      const nx = dx / d;
      const ny = dy / d;
      const pd = len(pl.x, pl.y) || 1;
      if (p.rimBand && ctx.arenaR - pd - pl.r < p.rimBand) {
        const ox = pl.x / pd;
        const oy = pl.y / pd;
        const side = dy * ox - dx * oy >= 0 ? 1 : -1;
        const a = p.rimAngle ?? 1;
        const sx = pl.x + (ox * Math.cos(a) - oy * side * Math.sin(a)) * (want + pl.r + c.r);
        const sy = pl.y + (oy * Math.cos(a) + ox * side * Math.sin(a)) * (want + pl.r + c.r);
        const tx = sx - c.x;
        const ty = sy - c.y;
        const tl = len(tx, ty) || 1;
        out.ax += (tx / tl) * p.accel;
        out.ay += (ty / tl) * p.accel;
        damping(c, 1.2, out);
      } else {
        const push = gap < want * 0.85 ? 1 : gap > want * 1.2 ? -0.8 : 0;
        out.ax += nx * p.accel * push - ny * c.turn * p.accel * 0.45;
        out.ay += ny * p.accel * push + nx * c.turn * p.accel * 0.45;
        damping(c, 0.6, out);
      }
      c.heading = approachAngle(c.heading, toPlayer, 4 * dt);
      if (gap > sense * 1.4) {
        c.mode = SH_IDLE;
      } else if (c.timer2 <= 0 && (ctx.admitAlert?.(c) ?? true)) {
        c.mode = SH_CHARGE;
        c.shotLife = p.shotLife ?? ANTIBODY.life;
        c.timer = p.windup ?? 0.8;
        c.alert = c.timer;
        c.telegraphKind = VEIN_TELEGRAPH.charge;
        ctx.emit({ type: "enemyWindup", id: c.id, x: c.x, y: c.y, kind: "charge" });
      }
      break;
    }
    case SH_CHARGE: {
      damping(c, 4, out);
      const was = c.timer;
      c.timer -= dt;
      const hold = was > VEIN_LOCK && c.timer <= VEIN_LOCK && (ctx.holdLock?.(c) ?? false);
      if (hold) {
        c.timer = was;
      }
      if (c.timer > VEIN_LOCK) {
        if (c.bracket) {
          const b = c.bracket;
          const mid = Math.atan2((b.ay + b.by) / 2 - c.y, (b.ax + b.bx) / 2 - c.x);
          c.heading = approachAngle(c.heading, mid, VEIN_AIM.volleyTurn * dt);
        } else if (!hold) {
          const flight = Math.max(0, gap) / Math.max(1, ctx.playerTopSpeed * ANTIBODY.speedFactor);
          const eta = c.timer + Math.min(c.shotLife, flight);
          c.heading = approachAngle(c.heading, leadAngle(c, ctx, eta), VEIN_AIM.volleyTurn * dt);
        }
      } else if (was > VEIN_LOCK && !(ctx.lockTell?.(c) ?? true)) {
        break;
      }
      c.telegraph = Math.max(0.001, c.timer);
      c.telegraphKind = VEIN_TELEGRAPH.charge;
      cap = p.speed * 0.3;
      const bracket = c.bracket;
      if (c.timer <= 0 && bracket) {
        if (ctx.releaseTell?.(c) ?? true) {
          c.telegraph = 0;
          layBracket(c, bracket, ctx);
          c.bracket = null;
          c.mode = SH_ENGAGE;
          c.timer2 = (p.cooldown ?? 3.4) * ctx.rng.range(0.85, 1.2);
        }
      } else if (c.timer <= 0 && (ctx.releaseTell?.(c) ?? true)) {
        c.telegraph = 0;
        const shots = p.shots ?? 1;
        const spread = p.spread ?? 0.3;
        const speed = ctx.playerTopSpeed * ANTIBODY.speedFactor;
        const r = antibodyRadius(c.r, pl.r);
        for (let i = 0; i < shots; i++) {
          const k = shots === 1 ? 0 : i / (shots - 1) - 0.5;
          const a = c.heading + k * spread;
          const mx = c.x + Math.cos(a) * (c.r + r + 2);
          const my = c.y + Math.sin(a) * (c.r + r + 2);
          const shot = fireAntibody(
            (def, sx, sy, sr) => ctx.spawn(def, sx, sy, sr),
            mx,
            my,
            a,
            speed,
            r,
            1,
            c.shotLife,
          );
          shot.parentId = c.id;
        }
        ctx.emit({ type: "antibodyFire", id: c.id, x: c.x, y: c.y, count: shots, boss: false });
        c.mode = SH_ENGAGE;
        c.timer2 = (p.cooldown ?? 3.4) * ctx.rng.range(0.85, 1.2);
        c.vx -= Math.cos(c.heading) * 60;
        c.vy -= Math.sin(c.heading) * 60;
      }
      break;
    }
    case SH_FLEE: {
      flee(c, pl.x, pl.y, p.accel * 1.3, out);
      cap = p.speed * 1.5;
      if (len(c.vx, c.vy) > 6) {
        c.heading = approachAngle(c.heading, Math.atan2(c.vy, c.vx), 4 * dt);
      }
      break;
    }
  }
  wallBias(c, ctx, out);
  out.cap = cap;
};

const LM_ROAM = 0;
const LM_BRACE = 1;
const LM_REACH = 2;
const LM_HOLD = 3;
const LM_REST = 4;

/** The monocyte's dam once it has begun; false while it roams. */
function dam(c: Creature, ctx: BehaviorContext, dt: number, out: Steer): boolean {
  const p = c.species.params;
  switch (c.mode) {
    case LM_BRACE: {
      damping(c, 3, out);
      out.cap = p.speed * 0.3;
      const was = c.timer;
      c.timer -= dt;
      if (c.timer > VEIN_DAM.lock) {
        const lead = leadAngle(c, ctx, c.timer + VEIN_DAM.reach * 0.5);
        c.heading = approachAngle(c.heading, lead, VEIN_DAM.turn * dt);
      } else if (was > VEIN_DAM.lock && !(ctx.lockTell?.(c) ?? true)) {
        return true;
      }
      c.telegraph = Math.max(0.001, c.timer);
      c.telegraphKind = VEIN_TELEGRAPH.dam;
      if (c.timer <= 0 && (ctx.releaseTell?.(c) ?? true)) {
        c.mode = LM_REACH;
        c.timer = VEIN_DAM.reach;
        c.telegraph = 0;
        ctx.emit({ type: "damReach", id: c.id, x: c.x, y: c.y });
      }
      wallBias(c, ctx, out);
      return true;
    }
    case LM_REACH: {
      const v = (VEIN_DAM.frac * c.r) / VEIN_DAM.reach;
      out.ax += (Math.cos(c.heading) * v - c.vx) * 20;
      out.ay += (Math.sin(c.heading) * v - c.vy) * 20;
      out.cap = v;
      c.timer -= dt;
      if (c.timer <= 0) {
        c.mode = LM_HOLD;
        c.timer = VEIN_DAM.hold;
      }
      return true;
    }
    case LM_HOLD: {
      out.ax -= c.vx * 12;
      out.ay -= c.vy * 12;
      out.cap = p.speed * 0.2;
      c.timer -= dt;
      if (c.timer <= 0) {
        c.mode = LM_REST;
        c.timer = VEIN_DAM.rest;
      }
      wallBias(c, ctx, out);
      return true;
    }
    case LM_REST: {
      damping(c, 1.2, out);
      noise(ctx, (p.jitter ?? 12) * 0.5, dt, out);
      out.cap = p.speed * 0.6;
      c.timer -= dt;
      if (c.timer <= 0) {
        c.mode = LM_ROAM;
        c.timer = 0;
        c.timer2 = (p.cooldown ?? 4) * ctx.rng.range(0.8, 1.2);
      }
      wallBias(c, ctx, out);
      return true;
    }
    default:
      return false;
  }
}

export const lumber: BehaviorFn = (c, ctx, dt, out) => {
  const p = c.species.params;
  const sense = p.sense ?? 260;
  const pl = ctx.player;
  const gap = gapToPlayer(c, ctx);
  const prey = isPrey(c, ctx);
  c.timer2 -= dt;
  if (dam(c, ctx, dt, out)) {
    return;
  }
  if (
    !prey &&
    pl.alive &&
    c.timer2 <= 0 &&
    pl.r >= c.r * (p.notice ?? 0) &&
    (ctx.admitAlert?.(c) ?? false)
  ) {
    c.mode = LM_BRACE;
    c.timer = p.windup ?? 0.95;
    c.alert = c.timer;
    c.telegraph = c.timer;
    c.telegraphKind = VEIN_TELEGRAPH.dam;
    ctx.emit({ type: "enemyWindup", id: c.id, x: c.x, y: c.y, kind: "dam" });
    dam(c, ctx, 0, out);
    return;
  }
  let cap = p.speed;
  c.timer -= dt;
  if (c.timer <= 0) {
    const a = ctx.rng.angle();
    const d = ctx.rng.range(ctx.arenaR * 0.3, ctx.arenaR * 0.8);
    c.tx = Math.cos(a) * d;
    c.ty = Math.sin(a) * d;
    c.timer = ctx.rng.range(8, 14);
  }
  if (prey && pl.alive && gap < sense) {
    flee(c, pl.x, pl.y, p.accel * 1.2, out);
    cap = p.speed * 1.4;
  } else if (!prey && pl.alive && gap < sense) {
    seek(c, pl.x, pl.y, p.accel * 0.7, out);
  } else {
    seek(c, c.tx, c.ty, p.accel * 0.5, out);
  }
  noise(ctx, p.jitter ?? 12, dt, out);
  damping(c, 0.4, out);
  const f = ctx.flowAt(c.x, c.y, flowTmp);
  const fl = len(f.x, f.y);
  const want = fl > 6 ? Math.atan2(-f.y, -f.x) : Math.atan2(c.vy, c.vx);
  c.heading = approachAngle(c.heading, want, 0.9 * dt);
  wallBias(c, ctx, out);
  out.cap = cap;
};

/**
 * Looses a B-cell's two bracket antibodies from its sides, each straight at its own spot, with no
 * homing: they rest there for VEIN_BRACKET.linger and then fade harmlessly.
 */
function layBracket(c: Creature, b: BracketAim, ctx: BehaviorContext): void {
  const speed = ctx.playerTopSpeed * ANTIBODY.speedFactor;
  for (const [tx, ty] of [
    [b.ax, b.ay],
    [b.bx, b.by],
  ]) {
    const a = Math.atan2(ty - c.y, tx - c.x);
    const mx = c.x + Math.cos(a) * (c.r + b.r + 2);
    const my = c.y + Math.sin(a) * (c.r + b.r + 2);
    const shot = fireAntibody(
      (def, sx, sy, sr) => ctx.spawn(def, sx, sy, sr),
      mx,
      my,
      a,
      speed,
      b.r,
      0,
      bracketLife(mx, my, tx, ty, speed),
    );
    shot.mode = AB_BRACKET;
    shot.tx = tx;
    shot.ty = ty;
    shot.timer = -1;
    shot.parentId = c.id;
  }
  ctx.emit({ type: "antibodyFire", id: c.id, x: c.x, y: c.y, count: 2, boss: false });
}

export const antibody: BehaviorFn = (c, ctx, dt, out) => {
  const p = c.species.params;
  const speed = c.timer2;
  const pl = ctx.player;
  if (c.mode === AB_BRACKET) {
    bracketMove(c, c.tx, c.ty, speed, dt);
    if (speed > 0 && c.vx === 0 && c.vy === 0) {
      c.timer2 = 0;
      c.timer = c.age;
    }
    out.ax = 0;
    out.ay = 0;
    out.cap = Math.max(speed, 0);
    if (c.wallTimer > 0) {
      c.lifetime = Math.min(c.lifetime, 0.05);
    }
    return;
  }
  if (pl.alive && c.age > ANTIBODY.straight) {
    const fade = c.lifetime < ANTIBODY.fade ? c.lifetime / ANTIBODY.fade : 1;
    c.heading = approachAngle(
      c.heading,
      angleToPlayer(c, pl.x, pl.y),
      (p.turnRate ?? 1.9) * c.turn * fade * dt,
    );
  }
  out.ax += (Math.cos(c.heading) * speed - c.vx) * 10;
  out.ay += (Math.sin(c.heading) * speed - c.vy) * 10;
  out.cap = speed;
  if (c.wallTimer > 0) {
    c.lifetime = Math.min(c.lifetime, 0.05);
  }
};

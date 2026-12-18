import { approachAngle, len, TAU } from "./math.ts";
import type { Rng } from "./rng.ts";
import type { SimEvent } from "./events.ts";
import type { Vec2 } from "./twists.ts";
import type { BehaviorId, Creature, SpeciesDef } from "./types.ts";
import { alertChase, antibody, lumber, lunger, shooter, stream } from "./veinBehaviors.ts";

export interface PlayerView {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  alive: boolean;
}

export interface GroupInfo {
  cx: number;
  cy: number;
  vx: number;
  vy: number;
  n: number;
  tx: number;
  ty: number;
  timer: number;
}

export interface BehaviorContext {
  rng: Rng;
  arenaR: number;
  time: number;
  player: PlayerView;
  edibleR: number;
  safeR: number;
  groups: Map<number, GroupInfo>;
  playerTopSpeed: number;
  speedMult?: number;
  pursuit?: HuntPursuit;
  rimFollow?: RimFollow;
  admitAlert?(c: Creature): boolean;
  /** As a tell enters its last .40 s (where an aimed tell freezes its aim); false cancels the tell. */
  lockTell?(c: Creature): boolean;
  /** Asked as an aimed tell reaches its lock: true keeps the same tell going a frame longer, its aim held still, instead of locking. */
  holdLock?(c: Creature): boolean;
  releaseTell?(c: Creature): boolean;
  emit(event: SimEvent): void;
  spawn(species: SpeciesDef, x: number, y: number, r: number): Creature;
  flowAt(x: number, y: number, out: Vec2): Vec2;
}

export interface HuntPursuit {
  speed: number;
  accel: number;
  sense: number;
  giveUp: number;
  most?: number;
  rest?: number;
  wallLane: number;
}

export interface RimFollow {
  band: number;
  reach: number;
  ahead: number;
}

export interface Steer {
  ax: number;
  ay: number;
  cap: number;
}

export type BehaviorFn = (c: Creature, ctx: BehaviorContext, dt: number, out: Steer) => void;

export function isPrey(c: Creature, ctx: Pick<BehaviorContext, "edibleR">): boolean {
  return c.r < ctx.edibleR;
}

export function gapToPlayer(c: Creature, ctx: BehaviorContext): number {
  const p = ctx.player;
  return len(c.x - p.x, c.y - p.y) - c.r - p.r;
}

export function noise(ctx: BehaviorContext, sigma: number, dt: number, out: Steer): void {
  const k = sigma / Math.sqrt(Math.max(dt, 1e-4));
  out.ax += ctx.rng.gaussian() * k;
  out.ay += ctx.rng.gaussian() * k;
}

export function seek(c: Creature, tx: number, ty: number, accel: number, out: Steer): void {
  const dx = tx - c.x;
  const dy = ty - c.y;
  const d = len(dx, dy) || 1;
  out.ax += (dx / d) * accel;
  out.ay += (dy / d) * accel;
}

export function flee(c: Creature, fx: number, fy: number, accel: number, out: Steer): void {
  seek(c, 2 * c.x - fx, 2 * c.y - fy, accel, out);
}

export const HUNTER_BEHAVIORS: ReadonlySet<BehaviorId> = new Set<BehaviorId>([
  "hunt",
  "alertChase",
  "lunger",
  "shooter",
]);

export function graceHold(c: Creature, ctx: BehaviorContext, dt: number, out: Steer): boolean {
  if (ctx.safeR <= 0 || isPrey(c, ctx)) {
    return false;
  }
  const p = c.species.params;
  c.mode = 0;
  c.telegraph = 0;
  if (len(c.x - ctx.player.x, c.y - ctx.player.y) < ctx.safeR + c.r + 40) {
    flee(c, ctx.player.x, ctx.player.y, p.accel * 1.3, out);
    out.cap = p.speed * 0.8;
  } else {
    noise(ctx, p.jitter ?? 40, dt, out);
    damping(c, 0.6, out);
    out.cap = p.speed * 0.45;
  }
  wallBias(c, ctx, out);
  return true;
}

export function damping(c: Creature, k: number, out: Steer): void {
  out.ax -= c.vx * k;
  out.ay -= c.vy * k;
}

export function wallBias(c: Creature, ctx: BehaviorContext, out: Steer): void {
  if (c.wallTimer > 0) {
    seek(c, 0, 0, c.species.params.accel * 2.5, out);
  }
  void ctx;
}

const inert: BehaviorFn = (c, ctx, dt, out) => {
  const p = c.species.params;
  noise(ctx, p.jitter ?? 10, dt, out);
  damping(c, 0.9, out);
  out.cap = p.speed;
};

/** Edible coccus and bacillus are calm; replays caught when they jittered and darted switch it off. */
export const CALM = { on: true };

/** Calm prey: a slow wander and a short startle, never a dart a swimmer cannot close on. */
export const CALM_PREY = {
  /** Startle when her edge comes within this many of her radii plus `reachPad` of its body. */
  reach: 1.5,
  reachPad: 30,
  /** Only a swimmer closing faster than this share of her top speed startles it. */
  rush: 0.5,
  /** The startle is at most this share of her top speed. */
  share: 0.4,
  time: 0.3,
  restMin: 1.6,
  restMax: 2.4,
  /** Push varies by this share either way, so the drift breathes. */
  sway: 0.25,
} as const;

function calmPrey(c: Creature, ctx: BehaviorContext, dt: number, out: Steer): void {
  const p = c.species.params;
  const turn = ctx.rng.gaussian();
  const sway = ctx.rng.gaussian();
  if (Number.isNaN(c.wander)) {
    c.wander = c.heading;
  }
  c.wander =
    c.wallTimer > 0 ? Math.atan2(-c.y, -c.x) : c.wander + turn * (p.wander ?? 0) * Math.sqrt(dt);
  const push = p.accel * (1 + CALM_PREY.sway * sway);
  out.ax += Math.cos(c.wander) * push;
  out.ay += Math.sin(c.wander) * push;
  damping(c, 0.7, out);
  wallBias(c, ctx, out);
  c.timer -= dt;
  c.timer2 -= dt;
  const startle =
    Math.min(p.startle ?? 0, ctx.playerTopSpeed * CALM_PREY.share) * (ctx.speedMult ?? 1);
  const pl = ctx.player;
  const near = CALM_PREY.reach * pl.r + CALM_PREY.reachPad;
  const away = Math.atan2(c.y - pl.y, c.x - pl.x);
  const closing = Math.cos(away) * pl.vx + Math.sin(away) * pl.vy;
  if (
    startle > 0 &&
    pl.alive &&
    c.timer <= 0 &&
    closing > CALM_PREY.rush * ctx.playerTopSpeed &&
    gapToPlayer(c, ctx) < near
  ) {
    c.wander = away;
    c.vx = Math.cos(away) * startle;
    c.vy = Math.sin(away) * startle;
    const k = (c.id * 0.618034) % 1;
    c.timer = CALM_PREY.restMin + (CALM_PREY.restMax - CALM_PREY.restMin) * k;
    c.timer2 = CALM_PREY.time;
    c.mode = 1;
  }
  if (c.timer2 <= 0) {
    c.mode = 0;
  }
  out.cap = c.mode === 1 ? Math.max(p.speed, startle) : p.speed;
}

const drift: BehaviorFn = (c, ctx, dt, out) => {
  const p = c.species.params;
  if (CALM.on && p.wander !== undefined && isPrey(c, ctx)) {
    calmPrey(c, ctx, dt, out);
    return;
  }
  c.wander = Number.NaN;
  noise(ctx, p.jitter ?? 60, dt, out);
  damping(c, 0.7, out);
  wallBias(c, ctx, out);
  out.cap = p.speed;
};

const skittish: BehaviorFn = (c, ctx, dt, out) => {
  const p = c.species.params;
  if (CALM.on && p.wander !== undefined && isPrey(c, ctx)) {
    calmPrey(c, ctx, dt, out);
    return;
  }
  drift(c, ctx, dt, out);
  c.timer -= dt;
  if (isPrey(c, ctx) && ctx.player.alive && c.timer <= 0) {
    const gap = gapToPlayer(c, ctx);
    if (gap < (p.sense ?? 100) + ctx.player.r * 1.5) {
      const dx = c.x - ctx.player.x;
      const dy = c.y - ctx.player.y;
      const d = len(dx, dy) || 1;
      const jitterAngle = ctx.rng.range(-0.6, 0.6);
      const a = Math.atan2(dy / d, dx / d) + jitterAngle;
      const burst = (p.burstSpeed ?? 220) * (ctx.speedMult ?? 1);
      c.vx = Math.cos(a) * burst;
      c.vy = Math.sin(a) * burst;
      c.timer = (p.burstCooldown ?? 1.4) * ctx.rng.range(0.8, 1.3);
      c.mode = 1;
      c.timer2 = 0.35;
      c.turn = (p.turnRate ?? 0) * ctx.rng.sign();
    }
  }
  if (c.mode === 1 && c.turn !== 0) {
    const a = c.turn * dt;
    const cs = Math.cos(a);
    const sn = Math.sin(a);
    const vx = c.vx;
    c.vx = vx * cs - c.vy * sn;
    c.vy = vx * sn + c.vy * cs;
  }
  c.timer2 -= dt;
  if (c.timer2 <= 0) {
    c.mode = 0;
  }
  out.cap = c.mode === 1 ? (p.burstSpeed ?? 220) : p.speed;
};

const school: BehaviorFn = (c, ctx, dt, out) => {
  const p = c.species.params;
  const group = ctx.groups.get(c.groupId);
  let cap = p.speed;
  if (group && group.n > 1) {
    seek(c, group.cx, group.cy, p.accel * 0.35, out);
    out.ax += (group.vx - c.vx) * 0.9;
    out.ay += (group.vy - c.vy) * 0.9;
    seek(c, group.tx, group.ty, p.accel * 0.55, out);
    const ox = c.x - group.cx;
    const oy = c.y - group.cy;
    const od = len(ox, oy);
    if (od < c.r * 1.6 && od > 0.001) {
      out.ax += (ox / od) * p.accel * 0.8;
      out.ay += (oy / od) * p.accel * 0.8;
    }
  } else {
    seek(c, c.tx, c.ty, p.accel * 0.55, out);
    if (len(c.tx - c.x, c.ty - c.y) < 40 || c.timer <= 0) {
      const a = ctx.rng.angle();
      const d = ctx.rng.range(0, ctx.arenaR * 0.75);
      c.tx = Math.cos(a) * d;
      c.ty = Math.sin(a) * d;
      c.timer = ctx.rng.range(3, 6);
    }
    c.timer -= dt;
  }
  noise(ctx, p.jitter ?? 40, dt, out);
  if (isPrey(c, ctx) && ctx.player.alive && gapToPlayer(c, ctx) < (p.sense ?? 150)) {
    flee(c, ctx.player.x, ctx.player.y, p.accel * 1.6, out);
    cap = p.speed * 1.25;
  }
  wallBias(c, ctx, out);
  out.cap = cap;
};

const patrol: BehaviorFn = (c, ctx, dt, out) => {
  const p = c.species.params;
  c.timer -= dt;
  if (c.timer <= 0) {
    c.turn = ctx.rng.range(0.45, 1) * (p.turnRate ?? 1.4) * ctx.rng.sign();
    c.timer = ctx.rng.range(1.2, 2.8);
  }
  let desired = c.heading + c.turn * dt;
  const distC = len(c.x, c.y);
  const follow = rimFollowPoint(c, ctx);
  if (follow) {
    desired = approachAngle(c.heading, Math.atan2(follow.y - c.y, follow.x - c.x), 2.4 * dt);
  } else if (distC > ctx.arenaR - c.r - 140) {
    const inward = Math.atan2(-c.y, -c.x);
    desired = approachAngle(c.heading, inward, 2.4 * dt);
  }
  let cap = p.speed;
  if (isPrey(c, ctx) && ctx.player.alive && gapToPlayer(c, ctx) < (p.sense ?? 160)) {
    const away = Math.atan2(c.y - ctx.player.y, c.x - ctx.player.x);
    desired = approachAngle(c.heading, away, 3.2 * dt);
    cap = p.speed * 1.12;
  }
  c.heading = desired;
  const tvx = Math.cos(c.heading) * cap;
  const tvy = Math.sin(c.heading) * cap;
  out.ax += (tvx - c.vx) * 3;
  out.ay += (tvy - c.vy) * 3;
  out.cap = cap;
};

const CHASE_TO = { x: 0, y: 0 };

export function chaseTarget(
  c: Creature,
  ctx: Pick<BehaviorContext, "arenaR" | "player">,
  lead: number,
  lane: number,
): Vec2 {
  const pl = ctx.player;
  CHASE_TO.x = pl.x + pl.vx * lead;
  CHASE_TO.y = pl.y + pl.vy * lead;
  const d = len(pl.x, pl.y);
  if (lane <= 0 || d <= 0 || ctx.arenaR - d - pl.r >= lane) {
    return CHASE_TO;
  }
  const nx = pl.x / d;
  const ny = pl.y / d;
  const along = (pl.vy * nx - pl.vx * ny) * lead;
  let x = pl.x - ny * along;
  let y = pl.y + nx * along;
  const lim = ctx.arenaR - c.r;
  const td = len(x, y);
  if (td > lim) {
    x *= lim / td;
    y *= lim / td;
  }
  CHASE_TO.x = x;
  CHASE_TO.y = y;
  return CHASE_TO;
}

const FOLLOW_TO = { x: 0, y: 0 };

export function rimFollowPoint(
  c: Creature,
  ctx: Pick<BehaviorContext, "arenaR" | "player" | "edibleR" | "rimFollow">,
): Vec2 | undefined {
  const f = ctx.rimFollow;
  const pl = ctx.player;
  if (!f || !pl.alive || isPrey(c, ctx)) {
    return undefined;
  }
  const d = len(pl.x, pl.y);
  if (d <= 0 || ctx.arenaR - d - pl.r > f.band || len(c.x - pl.x, c.y - pl.y) > f.reach) {
    return undefined;
  }
  const nx = pl.x / d;
  const ny = pl.y / d;
  const along = (pl.vy * nx - pl.vx * ny) * f.ahead;
  const x = pl.x - ny * along;
  const y = pl.y + nx * along;
  const k = (ctx.arenaR - c.r) / Math.max(1, len(x, y));
  FOLLOW_TO.x = x * k;
  FOLLOW_TO.y = y * k;
  return FOLLOW_TO;
}

const HUNT_WANDER = 0;
export const HUNT_ALERT = 1;
export const HUNT_CHASE = 2;
const HUNT_FLEE = 3;

const hunt: BehaviorFn = (c, ctx, dt, out) => {
  const p = c.species.params;
  const sense = p.sense ?? 280;
  const chase = ctx.pursuit;
  const reach = chase?.sense ?? sense;
  const gap = gapToPlayer(c, ctx);
  const prey = isPrey(c, ctx);
  let cap = p.speed * 0.45;
  if (!ctx.player.alive) {
    c.mode = HUNT_WANDER;
  }
  if (graceHold(c, ctx, dt, out)) {
    return;
  }
  if (prey && (c.mode === HUNT_ALERT || c.mode === HUNT_CHASE)) {
    c.telegraph = 0;
    c.telegraphKind = 0;
    c.alert = 0;
    ctx.emit({ type: "tellCancel", id: c.id, reason: "lost-target" });
  }
  if (prey) {
    if (gap < sense * 0.8) {
      c.mode = HUNT_FLEE;
    } else if (c.mode !== HUNT_FLEE || gap > sense * 1.3) {
      c.mode = HUNT_WANDER;
    }
  } else if (c.mode === HUNT_FLEE) {
    c.mode = HUNT_WANDER;
  }
  switch (c.mode) {
    case HUNT_WANDER: {
      const resting = c.timer < 0;
      c.timer = resting ? Math.min(0, c.timer + dt) : c.timer;
      noise(ctx, p.jitter ?? 40, dt, out);
      damping(c, 0.6, out);
      const follow = rimFollowPoint(c, ctx);
      if (follow) {
        seek(c, follow.x, follow.y, p.accel * 0.6, out);
        cap = p.speed;
      }
      if (!prey && !resting && ctx.player.alive && gap < reach && (ctx.admitAlert?.(c) ?? true)) {
        c.mode = HUNT_ALERT;
        c.timer = p.alertTime ?? 0.7;
        c.alert = c.timer;
        ctx.emit({ type: "alert", id: c.id, x: c.x, y: c.y });
      }
      break;
    }
    case HUNT_ALERT: {
      damping(c, 4, out);
      c.timer -= dt;
      c.telegraph = Math.max(0, c.timer);
      c.telegraphKind = 1;
      if (c.timer <= 0) {
        c.mode = HUNT_CHASE;
        c.timer = 0;
        c.timer2 = 0;
        c.telegraph = 0;
        ctx.emit({ type: "huntChase", id: c.id });
      }
      cap = p.speed * 0.2;
      break;
    }
    case HUNT_CHASE: {
      const lead = 0.35;
      const to = chaseTarget(c, ctx, lead, chase?.wallLane ?? 0);
      seek(c, to.x, to.y, chase?.accel ?? p.accel, out);
      noise(ctx, (p.jitter ?? 40) * 0.5, dt, out);
      cap = chase?.speed ?? p.speed;
      c.timer += dt;
      if (c.timer > (chase?.most ?? Number.POSITIVE_INFINITY)) {
        c.mode = HUNT_WANDER;
        c.timer = -(chase?.rest ?? 0);
      } else if (gap > reach * 1.5) {
        c.timer2 += dt;
        if (c.timer2 > (chase?.giveUp ?? p.giveUpTime ?? 2.4)) {
          c.mode = HUNT_WANDER;
        }
      } else {
        c.timer2 = 0;
      }
      break;
    }
    case HUNT_FLEE: {
      flee(c, ctx.player.x, ctx.player.y, p.accel * 1.4, out);
      noise(ctx, (p.jitter ?? 40) * 0.6, dt, out);
      cap = p.speed * 1.15;
      break;
    }
  }
  wallBias(c, ctx, out);
  out.cap = cap;
};

const vortex: BehaviorFn = (c, ctx, dt, out) => {
  const p = c.species.params;
  const prey = isPrey(c, ctx);
  c.timer -= dt;
  if (c.timer <= 0) {
    const a = ctx.rng.angle();
    const d = ctx.rng.range(0, ctx.arenaR * 0.6);
    c.tx = Math.cos(a) * d;
    c.ty = Math.sin(a) * d;
    c.timer = ctx.rng.range(5, 9);
  }
  if (prey && ctx.player.alive && gapToPlayer(c, ctx) < (p.sense ?? 240)) {
    flee(c, ctx.player.x, ctx.player.y, p.accel * 1.6, out);
    out.cap = p.speed * 1.4;
    c.vortex = Math.max(0, c.vortex - dt * 2);
  } else {
    const follow = rimFollowPoint(c, ctx);
    seek(c, follow?.x ?? c.tx, follow?.y ?? c.ty, p.accel, out);
    out.cap = p.speed;
    c.vortex = Math.min(1, c.vortex + dt * 0.8);
  }
  noise(ctx, p.jitter ?? 20, dt, out);
  wallBias(c, ctx, out);
};

const bud: BehaviorFn = (c, ctx, dt, out) => {
  const p = c.species.params;
  noise(ctx, p.jitter ?? 120, dt, out);
  damping(c, 0.5, out);
  let cap = p.speed;
  if (ctx.player.alive) {
    const gap = gapToPlayer(c, ctx);
    if (isPrey(c, ctx)) {
      if (gap < (p.sense ?? 300) * 0.4) {
        flee(c, ctx.player.x, ctx.player.y, p.accel * 0.9, out);
        cap = p.speed * 1.1;
      }
    } else if (gap < (p.sense ?? 300)) {
      seek(c, ctx.player.x, ctx.player.y, p.accel * 0.7, out);
    }
  }
  wallBias(c, ctx, out);
  out.cap = cap;
};

const burst: BehaviorFn = (c, ctx, dt, out) => {
  const p = c.species.params;
  const top = (p.burstSpeed ?? 200) * (ctx.speedMult ?? 1);
  noise(ctx, p.jitter ?? 40, dt, out);
  damping(c, 1.7, out);
  wallBias(c, ctx, out);
  c.timer -= dt;
  if (c.timer <= 0) {
    const nearWall = c.wallTimer > 0 || len(c.x, c.y) > ctx.arenaR - c.r - 80;
    const a = nearWall ? Math.atan2(-c.y, -c.x) + ctx.rng.range(-0.8, 0.8) : ctx.rng.angle();
    const kick = top * ctx.rng.range(0.75, 1.1);
    c.vx += Math.cos(a) * kick;
    c.vy += Math.sin(a) * kick;
    c.timer = (p.burstCooldown ?? 1.6) * ctx.rng.range(0.7, 1.35);
    c.mode = 1;
    c.timer2 = 0.3;
  }
  c.timer2 -= dt;
  if (c.timer2 <= 0) {
    c.mode = 0;
  }
  out.cap = top;
};

const anchor: BehaviorFn = (c, ctx, dt, out) => {
  const p = c.species.params;
  noise(ctx, p.jitter ?? 8, dt, out);
  out.ax += (c.tx - c.x) * 2.4;
  out.ay += (c.ty - c.y) * 2.4;
  damping(c, 2.6, out);
  out.cap = Math.max(p.speed, 12);
};

export const ARC_LINKED = 1;

const arclink: BehaviorFn = (c, ctx, dt, out) => {
  const p = c.species.params;
  if (p.speed <= 0) {
    out.ax += (c.tx - c.x) * 3;
    out.ay += (c.ty - c.y) * 3;
    damping(c, 4, out);
    out.cap = 60;
    return;
  }
  if (c.mode === ARC_LINKED) {
    damping(c, 6, out);
    out.cap = p.speed;
    return;
  }
  c.timer -= dt;
  if (c.timer <= 0 || len(c.tx - c.x, c.ty - c.y) < 50) {
    const a = ctx.rng.angle();
    const d = ctx.rng.range(ctx.arenaR * 0.15, ctx.arenaR * 0.82);
    c.tx = Math.cos(a) * d;
    c.ty = Math.sin(a) * d;
    c.timer = ctx.rng.range(4, 8);
  }
  let cap = p.speed;
  if (isPrey(c, ctx) && ctx.player.alive && gapToPlayer(c, ctx) < (p.sense ?? 200)) {
    flee(c, ctx.player.x, ctx.player.y, p.accel * 1.4, out);
    cap = p.speed * 1.3;
  } else {
    seek(c, c.tx, c.ty, p.accel, out);
  }
  noise(ctx, p.jitter ?? 20, dt, out);
  damping(c, 0.4, out);
  wallBias(c, ctx, out);
  out.cap = cap;
};

const spark: BehaviorFn = (c, ctx, dt, out) => {
  const p = c.species.params;
  noise(ctx, p.jitter ?? 60, dt, out);
  damping(c, 2.2, out);
  out.cap = Math.max(p.speed, 1);
};

export const SPILL_HOME_DELAY = 0.45;

const spill: BehaviorFn = (c, ctx, _dt, out) => {
  damping(c, 2.2, out);
  out.cap = 600;
  if (c.age > SPILL_HOME_DELAY && ctx.player.alive) {
    seek(c, ctx.player.x, ctx.player.y, 380 + ctx.playerTopSpeed * 2, out);
    out.cap = Math.max(150, ctx.playerTopSpeed * 0.95);
  }
};

const passive: BehaviorFn = (_c, _ctx, _dt, out) => {
  out.cap = 1e6;
};

export const BEHAVIORS: Record<BehaviorId, BehaviorFn> = {
  inert,
  drift,
  skittish,
  school,
  patrol,
  hunt,
  vortex,
  bud,
  spill,
  nodule: passive,
  colony: passive,
  apex: passive,
  burst,
  anchor,
  arclink,
  spark,
  stream,
  alertChase,
  lunger,
  shooter,
  lumber,
  antibody,
};

export function initBehaviorState(c: Creature, rng: Rng, arenaR: number): void {
  c.mode = 0;
  c.timer = rng.range(0, 1.5);
  c.timer2 = 0;
  c.turn = 0;
  c.heading = rng.angle();
  c.wander = Number.NaN;
  c.phase = rng.range(0, TAU);
  const a = rng.angle();
  const d = rng.range(0, arenaR * 0.7);
  c.tx = Math.cos(a) * d;
  c.ty = Math.sin(a) * d;
  if (c.species.behavior === "anchor" || c.species.behavior === "arclink") {
    c.tx = c.x;
    c.ty = c.y;
  }
  if (c.species.behavior === "patrol") {
    c.vx = Math.cos(c.heading) * c.species.params.speed;
    c.vy = Math.sin(c.heading) * c.species.params.speed;
  }
}

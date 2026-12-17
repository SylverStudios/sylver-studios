import { ANTIBODY, antibodyRadius } from "./antibody.ts";
import { EXIT, exitClear, heldMove, stepBody } from "./exitTest.ts";
import type { ExitWorld } from "./exitTest.ts";
import { approachAngle, clamp, len } from "./math.ts";
import { slideOnDish } from "./player.ts";
import { stepPulseFlow } from "./rotiferPulse.ts";
import type { PlayerBody } from "./player.ts";
import { paramsOf, SPECIES } from "./species.ts";
import type { ThreatHost } from "./threatGate.ts";
import type { Vec2 } from "./twists.ts";
import { TUNING } from "./tuning.ts";
import type { BracketAim, Creature } from "./types.ts";
import { AB_BRACKET, bracketLife, bracketMove, bracketSeam, VEIN_BRACKET } from "./veinBracket.ts";
import { VEIN_AIM, VEIN_DAM, VEIN_LOCK, veinAttack } from "./veinBehaviors.ts";
import type { VeinAttackState } from "./veinBehaviors.ts";

/** The Vein's inputs to the shared exit test. */
export const VEIN_EXIT = {
  /** Reaction from the newest actionable cue: keyboard and mouse, then touch. */
  react: 0.23,
  reactTouch: 0.4,
  /** Clearance past every damage boundary, in player radii. */
  clearance: 0.25,
  rimBand: 120,
  inward: 0.3,
  /** A body that is not attacking keeps its velocity this long, then holds. */
  bodyCoast: 1,
} as const;

type MoverKind = VeinAttackState["kind"] | "shot" | "body" | "bracket" | "bshot";

interface Mover {
  c: Creature;
  kind: MoverKind;
  r: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  h: number;
  /** Seconds of tell left. */
  wait: number;
  /** Seconds of action after the tell (dash or chase); for a shot, its life left; for a volley, its shots' life. */
  act: number;
  age: number;
  speed: number;
  turn: number;
  flow: number;
  fired: boolean;
  /** A bracket's spots (a bracket tell) or a bracket shot's own spot. */
  aim?: BracketAim;
  tx?: number;
  ty?: number;
}

interface Track {
  r: number;
  xy: Float64Array;
}

/** A body whose path is already settled (a boss lunge after its lock), sampled t seconds ahead. */
export interface VeinExitPath {
  /** The creature this path replaces in the test. */
  skip: number;
  r: number;
  /** Seconds until the path stops being dangerous. */
  horizon: number;
  at(t: number, out: Vec2): void;
  /** Anything else this path's owner sweeps through the water (an arm), tested at the same moment. */
  struck?(body: PlayerBody, t: number, keep: number): boolean;
}

const F: Vec2 = { x: 0, y: 0 };
const FB: Vec2 = { x: 0, y: 0 };
/** How hard a Vein body brakes through its tell: the alert's and the wind-up's damping. */
const TELL_BRAKE = 5;

export function veinReact(host: ThreatHost): number {
  return host.touch ? VEIN_EXIT.reactTouch : VEIN_EXIT.react;
}

/** The full tell of a Vein attacker, in seconds. */
export function veinTell(c: Creature): number {
  const p = c.species.params;
  return c.species.behavior === "alertChase" ? (p.alertTime ?? 0.7) : (p.windup ?? 0.75);
}

/**
 * The shared exit test with every Vein attack in it: each committed lunge aims at the
 * swimmer until its lock and then dashes, each volley aims and then looses homing
 * antibodies, each pursuit waits out its alert and chases, every live antibody flies
 * until it is spent, and every body the swimmer cannot eat drifts on. `fresh` is an
 * attacker about to start its whole tell; `path` replaces one body with a settled path.
 * No DASH counts as the exit. With `stick`, the swimmer holds the stick she holds now
 * through her reaction (the feed's and the Macrophage's proofs); without it, her heading
 * at her pace.
 */
export function veinExitClear(
  host: ThreatHost,
  reactLeft: number,
  fresh?: Creature,
  path?: VeinExitPath,
  stick = false,
): boolean {
  const { world, end } = veinWorld(host, fresh, path, path?.struck ? path.horizon + EXIT.after : 0);
  return exitClear(host, world, {
    end,
    reactLeft,
    dash: false,
    clearance: VEIN_EXIT.clearance,
    rimBand: VEIN_EXIT.rimBand,
    inward: VEIN_EXIT.inward,
    stick,
  });
}

/**
 * Whether the swimmer, holding the stick she holds now, reaches `c`'s own body (within the exit
 * test's clearance) in the next `seconds`. She moves as the exit test rolls her: a committed DASH
 * runs out first and leaves at its exit speed, then she steers on the stick, with flow, her
 * water and the wall slide. The body is followed both braking as its tell does and drifting on
 * at the velocity it has now; reaching either counts.
 */
export function veinHeldReaches(host: ThreatHost, c: Creature, seconds: number): boolean {
  const p = host.player;
  const keep = VEIN_EXIT.clearance * p.r;
  const step = EXIT.step;
  const top = host.topSpeed;
  const lunge = p.lunge ?? 0;
  const held = { x: 0, y: 0 };
  heldMove(host, true, held);
  const body: PlayerBody = { x: p.x, y: p.y, vx: p.vx, vy: p.vy, r: p.r };
  const water = { x: p.flowX ?? 0, y: p.flowY ?? 0 };
  const them = { x: c.x, y: c.y, vx: c.vx, vy: c.vy };
  const drag = Math.exp(-TELL_BRAKE * step);
  const flow = c.species.flowFactor ?? 1;
  host.flowAt(c.x, c.y, FB);
  const cvx = c.vx + FB.x;
  const cvy = c.vy + FB.y;
  for (let i = 1; i * step <= seconds + 1e-9; i++) {
    const t = i * step;
    if (t > lunge + 1e-9) {
      if (lunge > 0 && t - step <= lunge + 1e-9) {
        const s0 = len(body.vx, body.vy) || 1;
        body.vx = (body.vx / s0) * top * TUNING.lunge.exitMult;
        body.vy = (body.vy / s0) * top * TUNING.lunge.exitMult;
      }
      stepBody(host, body, held.x, held.y, step);
      stepPulseFlow(water, 0, 0, step, top);
    } else {
      water.x = 0;
      water.y = 0;
    }
    host.flowAt(body.x, body.y, F);
    body.x += (body.vx + F.x + water.x) * step;
    body.y += (body.vy + F.y + water.y) * step;
    slideOnDish(body, host.arenaR, TUNING.player.wallFriction, step);
    them.vx *= drag;
    them.vy *= drag;
    host.flowAt(them.x, them.y, FB);
    them.x += (them.vx + FB.x * flow) * step;
    them.y += (them.vy + FB.y * flow) * step;
    const touch = c.r + p.r + keep;
    if (
      len(body.x - them.x, body.y - them.y) < touch ||
      len(body.x - (c.x + cvx * t), body.y - (c.y + cvy * t)) < touch
    ) {
      return true;
    }
  }
  return false;
}

/** What a scripted swim through the Vein's exit world goes for: a trail of points, in order. */
export interface VeinRoute {
  points: ReadonlyArray<Vec2>;
  /** Centre distance at which the swimmer takes a point. */
  take: number;
  /** Seconds from now the points can first be taken, and when they are gone. */
  from: number;
  until: number;
  /** Seconds the swimmer holds her present course before she steers. */
  react: number;
  /** Seconds a route must stay clear after each point it takes, swimming on away from `away`. */
  tail: number;
  away: Vec2;
}

const ROUTE_FLOW: Vec2 = { x: 0, y: 0 };

/**
 * How many of a route's points, in order, an ordinary swimmer takes: she holds her
 * present course for the reaction time, then swims straight at each point in turn
 * with the sim's own steering, no DASH, through flow and the wall, and after the last
 * one swims on away from `route.away`. A point counts only if the swim stays clear of
 * everything in the Vein's exit world (with `path` replacing one body) until `tail`
 * seconds after it was taken.
 */
export function veinRouteTaken(
  host: ThreatHost,
  route: VeinRoute,
  path?: VeinExitPath,
  stick = false,
): number {
  const p = host.player;
  const u = p.r;
  const keep = VEIN_EXIT.clearance * u;
  const step = EXIT.step;
  const end = route.until + route.tail;
  const { world } = veinWorld(host, undefined, path, end);
  world.start();
  const held = { x: 0, y: 0 };
  heldMove(host, stick, held);
  const hx = held.x;
  const hy = held.y;
  const body: PlayerBody = { x: p.x, y: p.y, vx: p.vx, vy: p.vy, r: u };
  const taken: Array<number> = [];
  for (let i = 1; i * step <= end + 1e-9; i++) {
    const t = i * step;
    const q = t <= route.until ? route.points[taken.length] : undefined;
    let mx = hx;
    let my = hy;
    if (t > route.react) {
      if (q) {
        mx = q.x - body.x;
        my = q.y - body.y;
      } else {
        mx = body.x - route.away.x;
        my = body.y - route.away.y;
      }
      const m = len(mx, my) || 1;
      mx /= m;
      my /= m;
    }
    stepBody(host, body, mx, my, step);
    host.flowAt(body.x, body.y, ROUTE_FLOW);
    body.x += (body.vx + ROUTE_FLOW.x) * step;
    body.y += (body.vy + ROUTE_FLOW.y) * step;
    slideOnDish(body, host.arenaR, TUNING.player.wallFriction, step);
    if (world.struck(body, t, keep)) {
      return taken.filter((at) => at + route.tail <= t).length;
    }
    if (q && t >= route.from && len(q.x - body.x, q.y - body.y) < route.take) {
      taken.push(t);
    }
    const last = taken.at(-1);
    if (
      last === undefined ? t > route.until : t >= last + route.tail && !route.points[taken.length]
    ) {
      break;
    }
  }
  return taken.filter((at) => at + route.tail <= end + 1e-9).length;
}

const SEAM = { mx: 0, my: 0, dx: 0, dy: 0 };
const SEAM_FLOW: Vec2 = { x: 0, y: 0 };
const SEAM_PULL: Vec2 = { x: 0, y: 0 };

/**
 * Whether the swimmer gets through the seam of `c`'s bracket untouched: any DASH she is in runs
 * out first, she then holds the stick she holds now for a fresh `reactLeft`, then swims (no DASH) through the
 * middle of the gap and on along the lane, with flow, her water and the wall, against every live
 * hazard, the bracket's own flight and rest included. An escape outside the bracket does not count.
 */
export function veinSeamClear(host: ThreatHost, c: Creature, reactLeft: number): boolean {
  const aim = c.bracket;
  if (!aim) {
    return false;
  }
  const p = host.player;
  const u = p.r;
  const keep = VEIN_EXIT.clearance * u;
  const step = EXIT.step;
  const top = host.topSpeed;
  bracketSeam(aim, p, SEAM);
  const points = [
    { x: SEAM.mx, y: SEAM.my },
    { x: SEAM.mx + SEAM.dx * 2 * u, y: SEAM.my + SEAM.dy * 2 * u },
  ];
  const take = VEIN_BRACKET.take * u;
  const { world, end } = veinWorld(host, undefined, undefined, 4);
  world.start();
  const held = { x: 0, y: 0 };
  heldMove(host, true, held);
  const lunge = p.lunge ?? 0;
  const body: PlayerBody = { x: p.x, y: p.y, vx: p.vx, vy: p.vy, r: u };
  const water = { x: p.flowX ?? 0, y: p.flowY ?? 0 };
  let taken = 0;
  let through = Number.POSITIVE_INFINITY;
  for (let i = 1; i * step <= end + 1e-9; i++) {
    const t = i * step;
    if (t > lunge + 1e-9) {
      if (lunge > 0 && t - step <= lunge + 1e-9) {
        const s0 = len(body.vx, body.vy) || 1;
        body.vx = (body.vx / s0) * top * TUNING.lunge.exitMult;
        body.vy = (body.vy / s0) * top * TUNING.lunge.exitMult;
      }
      let mx = held.x;
      let my = held.y;
      if (t > lunge + reactLeft + 1e-9) {
        const q = points[taken];
        mx = q ? q.x - body.x : SEAM.dx;
        my = q ? q.y - body.y : SEAM.dy;
        const m = len(mx, my) || 1;
        mx /= m;
        my /= m;
      }
      stepBody(host, body, mx, my, step);
    }
    world.pull(body.x, body.y, t, SEAM_PULL);
    if (t <= lunge + 1e-9) {
      water.x = 0;
      water.y = 0;
    } else {
      stepPulseFlow(water, SEAM_PULL.x, SEAM_PULL.y, step, top);
    }
    host.flowAt(body.x, body.y, SEAM_FLOW);
    body.x += (body.vx + SEAM_FLOW.x + water.x) * step;
    body.y += (body.vy + SEAM_FLOW.y + water.y) * step;
    slideOnDish(body, host.arenaR, TUNING.player.wallFriction, step);
    world.slow?.(body, t);
    if (world.struck(body, t, keep)) {
      return false;
    }
    const q = points[taken];
    if (q && len(q.x - body.x, q.y - body.y) < take) {
      taken++;
      if (taken === points.length) {
        through = t;
      }
    }
    if (t >= through + VEIN_BRACKET.tail) {
      return true;
    }
  }
  return false;
}

/** The Vein's exit world, and the seconds its tracks cover. */
interface VeinWorld {
  world: ExitWorld;
  end: number;
}

function veinWorld(
  host: ThreatHost,
  fresh: Creature | undefined,
  path: VeinExitPath | undefined,
  atLeast: number,
): VeinWorld {
  const p = host.player;
  const u = p.r;
  const base = host.baseTop ?? host.topSpeed;
  const shotV = base * ANTIBODY.speedFactor;
  const shotR = antibodyRadius;
  const movers: Array<Mover> = [];
  const add = (c: Creature, kind: MoverKind, wait: number, act: number): Mover => {
    const m: Mover = {
      c,
      kind,
      r: c.r,
      x: c.x,
      y: c.y,
      vx: c.vx,
      vy: c.vy,
      h: c.heading,
      wait,
      act,
      age: c.age,
      speed: kind === "shot" ? c.timer2 || len(c.vx, c.vy) : 0,
      turn: kind === "shot" ? c.turn : 0,
      flow: c.species.flowFactor ?? 1,
      fired: false,
    };
    movers.push(m);
    return m;
  };
  const addAttack = (
    c: Creature,
    kind: VeinAttackState["kind"],
    telling: boolean,
    left: number,
  ): void => {
    const q = c.species.params;
    if (kind === "dam") {
      add(c, kind, telling ? left : 0, telling ? VEIN_DAM.reach + VEIN_DAM.hold : left);
    } else if (kind === "lunge") {
      add(c, kind, telling ? left : 0, telling ? (q.dashTime ?? 0.4) : left);
    } else if (kind === "volley" && c.bracket) {
      const b = c.bracket;
      const life = Math.max(
        bracketLife(c.x, c.y, b.ax, b.ay, shotV),
        bracketLife(c.x, c.y, b.bx, b.by, shotV),
      );
      add(c, "bracket", left, life - ANTIBODY.fade).aim = b;
    } else if (kind === "volley") {
      add(c, kind, left, c === fresh ? (paramsOf(c, p.r).shotLife ?? ANTIBODY.life) : c.shotLife);
    } else {
      add(c, kind, telling ? left : 0, telling ? (q.chaseTime ?? 2.5) : left);
    }
  };
  if (fresh) {
    const b = fresh.species.behavior;
    addAttack(
      fresh,
      b === "lunger" ? "lunge" : b === "shooter" ? "volley" : b === "lumber" ? "dam" : "chase",
      true,
      veinTell(fresh),
    );
  }
  for (const o of host.creatures) {
    if (
      !o.alive ||
      o === fresh ||
      o.id === path?.skip ||
      (!o.species.hazard && o.r < host.edibleR)
    ) {
      continue;
    }
    if (o.species.hazard && o.mode === AB_BRACKET) {
      const m = add(o, "bshot", 0, Math.max(0, o.lifetime - ANTIBODY.fade));
      m.tx = o.tx;
      m.ty = o.ty;
      m.speed = o.timer2;
      continue;
    }
    if (o.species.hazard) {
      add(o, "shot", 0, Math.max(0, o.lifetime));
      continue;
    }
    const a = veinAttack(o);
    if (a) {
      addAttack(o, a.kind, a.telling, a.left);
    } else {
      add(o, "body", 0, 0);
    }
  }
  let last = path ? path.horizon : 0;
  for (const m of movers) {
    last = Math.max(last, horizon(m, p, base, shotV));
  }
  const end = Math.max(clamp(last + EXIT.after, EXIT.min, EXIT.max), atLeast);
  const reach = host.topSpeed * 1.5 * end + u;
  const fixed: Array<Track> = [];
  const live: Array<Mover> = [];
  const steps = Math.floor(end / EXIT.step + 1e-9);
  for (const m of movers) {
    const q = m.c.species.params;
    host.flowAt(m.x, m.y, F);
    const drift = len(F.x, F.y) * m.flow * end;
    const pace =
      m.kind === "lunge"
        ? (q.dashSpeed ?? 480) * (host.creatureSpeed ?? 1)
        : m.kind === "volley" || m.kind === "shot" || m.kind === "bracket" || m.kind === "bshot"
          ? Math.max(shotV, m.speed)
          : m.kind === "chase"
            ? Math.max((q.chaseSpeed ?? 0.85) * base, len(m.vx, m.vy))
            : m.kind === "dam"
              ? (VEIN_DAM.frac * m.r) / VEIN_DAM.reach
              : len(m.vx, m.vy) * Math.min(1, VEIN_EXIT.bodyCoast / end);
    const far = len(m.x - p.x, m.y - p.y) - m.r - u - shotR(m.r, u) * 2;
    if (m.c !== fresh && far > reach + pace * end + drift) {
      continue;
    }
    if (
      m.kind === "body" ||
      (m.kind === "lunge" && m.wait <= VEIN_LOCK) ||
      (m.kind === "dam" && m.wait <= VEIN_DAM.lock)
    ) {
      fixed.push({ r: m.r, xy: trackOf(m, host, steps) });
    } else {
      live.push(m);
    }
  }
  if (path) {
    const xy = new Float64Array(steps * 2);
    for (let i = 0; i < steps; i++) {
      path.at((i + 1) * EXIT.step, F);
      xy[i * 2] = F.x;
      xy[i * 2 + 1] = F.y;
    }
    fixed.push({ r: path.r, xy });
  }
  const init = live.map((m) => ({ ...m }));
  const shots: Array<Mover> = [];
  const world: ExitWorld = {
    start: () => {
      shots.length = 0;
      for (let i = 0; i < live.length; i++) {
        Object.assign(live[i], init[i]);
      }
    },
    pull: (_x, _y, _t, out) => {
      out.x = 0;
      out.y = 0;
    },
    struck: (body, t, keep) => {
      if (path?.struck?.(body, t, keep)) {
        return true;
      }
      const i = Math.round(t / EXIT.step) - 1;
      for (const f of fixed) {
        const k = Math.min(i, steps - 1) * 2;
        if (len(f.xy[k] - body.x, f.xy[k + 1] - body.y) - f.r - u < keep) {
          return true;
        }
      }
      host.flowAt(body.x, body.y, FB);
      for (const m of live) {
        if (!stepLive(m, body, t, host, shots, shotV, shotR(m.r, u))) {
          continue;
        }
        if (len(m.x - body.x, m.y - body.y) - m.r - u < keep) {
          return true;
        }
      }
      for (const s of shots) {
        const on = s.kind === "bshot" ? stepBracketShot(s, host) : stepShot(s, body, host);
        if (on && len(s.x - body.x, s.y - body.y) - s.r - u < keep) {
          return true;
        }
      }
      return false;
    },
  };
  return { world, end };
}

function horizon(m: Mover, p: { x: number; y: number }, base: number, shotV: number): number {
  switch (m.kind) {
    case "lunge":
    case "chase":
    case "dam":
      return m.wait + m.act;
    case "volley":
      return m.wait + Math.min(m.act, (len(m.x - p.x, m.y - p.y) + base * EXIT.max) / shotV);
    case "shot":
    case "bshot":
      return m.act;
    case "bracket":
      return m.wait + m.act;
    default:
      return 0;
  }
}

/** A dam's velocity one step on: braced, reaching along its heading, then holding. */
function damStep(m: Mover, t: number, dt: number): void {
  if (t <= m.wait) {
    m.vx *= Math.exp(-3 * dt);
    m.vy *= Math.exp(-3 * dt);
  } else if (t <= m.wait + Math.max(0, m.act - VEIN_DAM.hold)) {
    const v = (VEIN_DAM.frac * m.r) / VEIN_DAM.reach;
    m.vx = Math.cos(m.h) * v;
    m.vy = Math.sin(m.h) * v;
  } else {
    m.vx *= Math.exp(-12 * dt);
    m.vy *= Math.exp(-12 * dt);
  }
}

/** The path of a mover that no longer answers the swimmer: a body coasting, or a lunge or dam whose aim is frozen. */
function trackOf(m: Mover, host: ThreatHost, steps: number): Float64Array {
  const xy = new Float64Array(steps * 2);
  const dt = EXIT.step;
  const q = m.c.species.params;
  const dash = (q.dashSpeed ?? 480) * (host.creatureSpeed ?? 1);
  let { x, y, vx, vy } = m;
  const d = { ...m };
  for (let i = 0; i < steps; i++) {
    const t = (i + 1) * dt;
    if (m.kind === "dam") {
      damStep(d, t, dt);
      x += d.vx * dt;
      y += d.vy * dt;
    } else if (m.kind === "lunge") {
      if (t <= m.wait) {
        vx *= Math.exp(-5 * dt);
        vy *= Math.exp(-5 * dt);
      } else if (t <= m.wait + m.act) {
        vx = Math.cos(m.h) * dash;
        vy = Math.sin(m.h) * dash;
      } else {
        vx *= Math.exp(-8 * dt);
        vy *= Math.exp(-8 * dt);
      }
      x += vx * dt;
      y += vy * dt;
    } else if (t <= VEIN_EXIT.bodyCoast) {
      x += vx * dt;
      y += vy * dt;
    }
    host.flowAt(x, y, F);
    x += F.x * m.flow * dt;
    y += F.y * m.flow * dt;
    xy[i * 2] = x;
    xy[i * 2 + 1] = y;
  }
  return xy;
}

function leadAt(m: Mover, body: PlayerBody, eta: number): number {
  return Math.atan2(body.y + (body.vy + FB.y) * eta - m.y, body.x + (body.vx + FB.x) * eta - m.x);
}

/** One step of a mover that answers the swimmer; false once it can no longer hurt her. */
function stepLive(
  m: Mover,
  body: PlayerBody,
  t: number,
  host: ThreatHost,
  shots: Array<Mover>,
  shotV: number,
  shotR: number,
): boolean {
  const dt = EXIT.step;
  const q = m.c.species.params;
  const base = host.baseTop ?? host.topSpeed;
  switch (m.kind) {
    case "lunge": {
      const dash = (q.dashSpeed ?? 480) * (host.creatureSpeed ?? 1);
      if (t <= m.wait) {
        if (m.wait - t > VEIN_LOCK) {
          const gap = Math.max(0, len(body.x - m.x, body.y - m.y) - m.r - body.r);
          const eta = m.wait - t + Math.min(q.dashTime ?? 0.4, gap / dash);
          m.h = approachAngle(m.h, leadAt(m, body, eta), VEIN_AIM.lungeTurn * dt);
        }
        m.vx *= Math.exp(-5 * dt);
        m.vy *= Math.exp(-5 * dt);
      } else if (t <= m.wait + m.act) {
        m.vx = Math.cos(m.h) * dash;
        m.vy = Math.sin(m.h) * dash;
      } else {
        m.vx *= Math.exp(-8 * dt);
        m.vy *= Math.exp(-8 * dt);
      }
      break;
    }
    case "volley": {
      if (t <= m.wait) {
        if (m.wait - t > VEIN_LOCK) {
          const flight = Math.max(0, len(body.x - m.x, body.y - m.y) - m.r - body.r) / shotV;
          const eta = m.wait - t + Math.min(m.act, flight);
          m.h = approachAngle(m.h, leadAt(m, body, eta), VEIN_AIM.volleyTurn * dt);
        }
      } else if (!m.fired) {
        m.fired = true;
        const n = q.shots ?? 1;
        const spread = q.spread ?? 0.3;
        for (let i = 0; i < n; i++) {
          const k = n === 1 ? 0 : i / (n - 1) - 0.5;
          const a = m.h + k * spread;
          const d = m.r + shotR + 2;
          shots.push({
            c: m.c,
            kind: "shot",
            r: shotR,
            x: m.x + Math.cos(a) * d,
            y: m.y + Math.sin(a) * d,
            vx: Math.cos(a) * shotV,
            vy: Math.sin(a) * shotV,
            h: a,
            wait: 0,
            act: m.act,
            age: 0,
            speed: shotV,
            turn: 1,
            flow: SPECIES.antibody.flowFactor ?? 1,
            fired: true,
          });
        }
      }
      m.vx *= Math.exp(-4 * dt);
      m.vy *= Math.exp(-4 * dt);
      break;
    }
    case "chase": {
      if (t <= m.wait) {
        m.vx *= Math.exp(-5 * dt);
        m.vy *= Math.exp(-5 * dt);
      } else if (t <= m.wait + m.act) {
        const tx = body.x + body.vx * VEIN_AIM.chaseLead - m.x;
        const ty = body.y + body.vy * VEIN_AIM.chaseLead - m.y;
        const d = len(tx, ty) || 1;
        m.vx += (tx / d) * q.accel * dt;
        m.vy += (ty / d) * q.accel * dt;
        const cap = (q.chaseSpeed ?? 0.85) * base;
        const sp = len(m.vx, m.vy);
        if (sp > cap) {
          const k = Math.max(cap / sp, Math.exp(-5 * dt));
          m.vx *= k;
          m.vy *= k;
        }
      } else {
        m.vx *= Math.exp(-1.6 * dt);
        m.vy *= Math.exp(-1.6 * dt);
      }
      break;
    }
    case "dam": {
      if (t <= m.wait && m.wait - t > VEIN_DAM.lock) {
        const lead = leadAt(m, body, m.wait - t + VEIN_DAM.reach * 0.5);
        m.h = approachAngle(m.h, lead, VEIN_DAM.turn * dt);
      }
      damStep(m, t, dt);
      break;
    }
    case "shot":
      return stepShot(m, body, host);
    case "bshot":
      return stepBracketShot(m, host);
    case "bracket": {
      if (t > m.wait && !m.fired && m.aim) {
        m.fired = true;
        const b = m.aim;
        for (const [tx, ty] of [
          [b.ax, b.ay],
          [b.bx, b.by],
        ]) {
          const a = Math.atan2(ty - m.y, tx - m.x);
          const d = m.r + b.r + 2;
          const x = m.x + Math.cos(a) * d;
          const y = m.y + Math.sin(a) * d;
          shots.push({
            c: m.c,
            kind: "bshot",
            r: b.r,
            x,
            y,
            vx: 0,
            vy: 0,
            h: a,
            wait: 0,
            act: bracketLife(x, y, tx, ty, shotV) - ANTIBODY.fade,
            age: 0,
            speed: shotV,
            turn: 0,
            flow: SPECIES.antibody.flowFactor ?? 1,
            fired: true,
            tx,
            ty,
          });
        }
      }
      m.vx *= Math.exp(-4 * dt);
      m.vy *= Math.exp(-4 * dt);
      break;
    }
    default:
      break;
  }
  m.x += m.vx * dt;
  m.y += m.vy * dt;
  host.flowAt(m.x, m.y, F);
  m.x += F.x * m.flow * dt;
  m.y += F.y * m.flow * dt;
  return true;
}

/** One step of a bracket antibody: straight to its spot, then at rest, drifting with the flow; harmless once its fade begins. */
function stepBracketShot(s: Mover, host: ThreatHost): boolean {
  if (s.act <= 0) {
    return false;
  }
  const dt = EXIT.step;
  s.act -= dt;
  bracketMove(s, s.tx ?? s.x, s.ty ?? s.y, s.speed, dt);
  if (s.vx === 0 && s.vy === 0) {
    s.speed = 0;
  }
  s.x += s.vx * dt;
  s.y += s.vy * dt;
  host.flowAt(s.x, s.y, F);
  s.x += F.x * s.flow * dt;
  s.y += F.y * s.flow * dt;
  return s.act > 0;
}

/** One step of an antibody: straight, then homing at its own turn rate, fading out at the end of its life. */
function stepShot(s: Mover, body: PlayerBody, host: ThreatHost): boolean {
  if (s.act <= 0) {
    return false;
  }
  const dt = EXIT.step;
  s.age += dt;
  s.act -= dt;
  if (s.age > ANTIBODY.straight) {
    const fade = s.act < ANTIBODY.fade ? Math.max(0, s.act) / ANTIBODY.fade : 1;
    const turn = (SPECIES.antibody.params.turnRate ?? 1.6) * s.turn * fade;
    s.h = approachAngle(s.h, Math.atan2(body.y - s.y, body.x - s.x), turn * dt);
  }
  s.vx = Math.cos(s.h) * s.speed;
  s.vy = Math.sin(s.h) * s.speed;
  s.x += s.vx * dt;
  s.y += s.vy * dt;
  host.flowAt(s.x, s.y, F);
  s.x += F.x * s.flow * dt;
  s.y += F.y * s.flow * dt;
  return s.act > 0;
}

import { ArcPhase, ARC_INSET, arcContact } from "../arcs.ts";
import type { Arc } from "../arcs.ts";
import { HUNT_CHASE } from "../behaviors.ts";
import type { Steer } from "../behaviors.ts";
import { EXIT, exitClear } from "../exitTest.ts";
import type { ExitWorld } from "../exitTest.ts";
import { ANCHOR_FIELD, anchorFieldDepth } from "../fields.ts";
import { clamp, len } from "../math.ts";
import type { PlayerBody } from "../player.ts";
import { Rng } from "../rng.ts";
import { clearOfControls, inView, underControl } from "../threatGate.ts";
import type { CoverNumbers, ThreatGate, ThreatHost } from "../threatGate.ts";
import { TUNING } from "../tuning.ts";
import type { Creature } from "../types.ts";
import { CORTEX_SPECIES } from "./species.ts";

/** The Cortex feed's aimed pressure: microglia cut-offs and link crossings, paced by band. */
export const CORTEX_AIM = {
  edges: [15, 22.5, 32.5, 47.5],
  perMin: [6.5, 34, 36, 28, 32],
  perMinTouch: [4, 9, 24, 26, 28],
  reads: [1, 2, 2, 2, 3],
  jitter: 0.2,
  retry: 0.08,
  retryTouch: 0.15,
  readReach: 0.75,
  react: 0.23,
  reactTouch: 0.4,
  clearance: 0.25,
  rimBand: 120,
  inward: 0.3,
  seenBefore: 0.3,
  readInset: 8,
  route: 0.35,
  tries: 3,
  interceptFrom: 20,
  interceptTo: 56,
  bunch: 0.75,
  lock: 0.4,
  dashPlain: 0.9,
  dash: 0.65,
  brake: 0.9,
  brakeRate: 4,
  dashSteer: 20,
  rest: 2.5,
  chaseLead: 0.35,
  pointBlank: 2.6,
  cut: 0.5,
  reach: [0.35, 1.15] as const,
  cone: (38 * Math.PI) / 180,
  mealEta: 2.2,
  mealMin: 0.18,
  stalkScreens: 1.3,
  stalkAhead: 0.9,
  stalkSide: 220,
  stalkView: 0.3,
  stalkSpeed: 0.8,
  guardGap: 90,
  crossLead: 0.1,
  crossFirst: 0.5,
  crossRail: 0.35,
  showInset: 0.1,
  crossLate: 0.45,
  crossHold: 0.8,
  lingerGap: 30,
  lingerScore: 0.3,
  crossLonger: 0.1,
  crossEnds: 0.08,
  moverBands: [2, 3] as const,
  moverScreens: 1.4,
  moverPlain: 0.35,
  moverAhead: 0.6,
  moverSide: 200,
  moverView: 0.3,
  moverLink: 360,
  moverPull: 900,
  rimRide: 2,
  rimLane: 160,
  rimTangent: 0.6,
  rimAhead: [0.4, 1.8] as const,
  rimLink: 380,
  rimSpare: 1.2,
  rimStep: 0.05,
  rimHorizon: 3,
  rimInset: 16,
  unannouncedGap: 3,
  denyFrom: 1,
  denyFromTouch: 2,
  denyAt: [0.2, 0.5, 0.8, 1] as const,
  denyReach: 0.45,
} as const;

/** Telegraph kind of a microglia bunching for a cut-off: body language only, no ring. */
export const INTERCEPT_TELL = 41;

const COVER: CoverNumbers = { reach: 2, slack: 0.5, step: 0.05 };
const HUNT_ALERT = 1;

/** The arena's side of the aim: its linked pairs, its arcs, and a way to fire one link now. */
/** How every Cortex link charges, fires and how wide it burns. */
export interface LinkTiming {
  charge: number;
  fire: number;
  width: number;
}

/**
 * What the aim may ask of a link: the feed aimed it across her route, across a rim rider's
 * lane, or, as a second choice, to close a lane beside the travel she is projected to make.
 */
export type LinkTarget = "cross" | "rim" | "deny";

export interface AimArena {
  readonly arcs: { readonly arcs: ReadonlyArray<Arc>; busy(id: number): boolean };
  aimPairs(edibleR: number, interneurons: boolean): Array<[Creature, Creature]>;
  fireAimed(a: Creature, b: Creature, target: LinkTarget, charge: number, time: number): Arc | null;
  linkTiming(): LinkTiming;
  readonly previewDone: boolean;
  aim: { luring(id: number): boolean } | null;
}

interface Intercept {
  id: number;
  meal: number;
  t0: number;
  lockAt: number;
  goAt: number;
  endAt: number;
  doneAt: number;
  dirX: number;
  dirY: number;
  x0: number;
  y0: number;
  speed: number;
  locked: boolean;
  gone: boolean;
}

interface Cut {
  meal: number;
  dirX: number;
  dirY: number;
  speed: number;
  score: number;
}

interface Crossing {
  tau: number;
  x: number;
  y: number;
}

type Plan =
  | { kind: "intercept"; c: Creature; cut: Cut; score: number }
  | {
      kind: "link";
      a: Creature;
      b: Creature;
      target: LinkTarget;
      charge: number;
      score: number;
    };

interface Segment {
  ax: number;
  ay: number;
  bx: number;
  by: number;
  width: number;
  from: number;
  to: number;
}

interface Pursuer {
  c: Creature;
  x: number;
  y: number;
  vx: number;
  vy: number;
  wait: number;
}

/** One proof step of a microglia's ordinary pursuit: it waits out its alert, then seeks her lead. */
function pursue(q: Pursuer, body: PlayerBody, t: number, haste: number): void {
  const dt = EXIT.step;
  const params = q.c.species.params;
  if (t < q.wait) {
    const k = Math.exp(-4 * dt);
    q.vx *= k;
    q.vy *= k;
  } else {
    const tx = body.x + body.vx * CORTEX_AIM.chaseLead - q.x;
    const ty = body.y + body.vy * CORTEX_AIM.chaseLead - q.y;
    const d = len(tx, ty) || 1;
    q.vx += (tx / d) * params.accel * haste * dt;
    q.vy += (ty / d) * params.accel * haste * dt;
    const sp = len(q.vx, q.vy);
    const cap = params.speed * haste;
    if (sp > cap) {
      q.vx *= cap / sp;
      q.vy *= cap / sp;
    }
  }
  q.x += q.vx * dt;
  q.y += q.vy * dt;
}

interface Mover {
  id: number;
  kind: "cross" | "rim";
  x: number;
  y: number;
}

export interface AimMetrics {
  intercepts: number;
  chases: number;
  crosses: number;
  rims: number;
  denials: number;
  cancels: number;
  refused: number;
}

export function aimBand(r: number): number {
  let n = 0;
  while (n < CORTEX_AIM.edges.length && r >= CORTEX_AIM.edges[n]) {
    n++;
  }
  return n;
}

/** The player's plain swim at her size: base top speed, no upgrades. */
export function plainSwim(r: number): number {
  const t = TUNING.player;
  return t.baseTopSpeed * Math.pow(Math.max(1, r) / TUNING.startRadius, t.topSpeedSizeExp);
}

function segDist(ax: number, ay: number, bx: number, by: number, x: number, y: number): number {
  const vx = bx - ax;
  const vy = by - ay;
  const l2 = vx * vx + vy * vy;
  const u = l2 > 0 ? clamp(((x - ax) * vx + (y - ay) * vy) / l2, 0, 1) : 0;
  return len(x - ax - vx * u, y - ay - vy * u);
}

interface Ends {
  ax: number;
  ay: number;
  bx: number;
  by: number;
}

interface Nearest {
  x: number;
  y: number;
  d: number;
}

function nearestOn(e: Ends, x: number, y: number): Nearest {
  const vx = e.bx - e.ax;
  const vy = e.by - e.ay;
  const l2 = vx * vx + vy * vy;
  const u = l2 > 0 ? clamp(((x - e.ax) * vx + (y - e.ay) * vy) / l2, 0, 1) : 0;
  const nx = e.ax + vx * u;
  const ny = e.ay + vy * u;
  return { x: nx, y: ny, d: len(x - nx, y - ny) };
}

/** The two ends of the arc a link between a and b burns along, inset into each body. */
export function linkEnds(
  a: { x: number; y: number; r: number },
  b: { x: number; y: number; r: number },
): Ends {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const d = len(dx, dy) || 1;
  return {
    ax: a.x + (dx / d) * a.r * ARC_INSET,
    ay: a.y + (dy / d) * a.r * ARC_INSET,
    bx: b.x - (dx / d) * b.r * ARC_INSET,
    by: b.y - (dy / d) * b.r * ARC_INSET,
  };
}

/** Where a straight route p + w·τ crosses the link between a and b, inset to the arc's ends. */
export function linkCrossing(
  px: number,
  py: number,
  wx: number,
  wy: number,
  a: { x: number; y: number; r: number },
  b: { x: number; y: number; r: number },
  ends: number,
): Crossing | null {
  const { ax, ay, bx, by } = linkEnds(a, b);
  const ex = bx - ax;
  const ey = by - ay;
  const den = wx * ey - wy * ex;
  if (Math.abs(den) < 1e-6) {
    return null;
  }
  const qx = ax - px;
  const qy = ay - py;
  const tau = (qx * ey - qy * ex) / den;
  const s = (wy * qx - wx * qy) / den;
  if (tau <= 0 || s < ends || s > 1 - ends) {
    return null;
  }
  return { tau, x: ax + ex * s, y: ay + ey * s };
}

/**
 * Where a rim rider, carried round the dish at her present turn rate, meets the link e
 * or the interneuron at its wall end, which she has to swing in around.
 */
export function rimCrossing(
  px: number,
  py: number,
  vx: number,
  vy: number,
  e: Ends,
  ends: number,
): Crossing | null {
  const d2 = px * px + py * py || 1;
  const w = (px * vy - py * vx) / d2;
  const ex = e.bx - e.ax;
  const ey = e.by - e.ay;
  const l2 = ex * ex + ey * ey || 1;
  let prev = (px - e.ax) * ey - (py - e.ay) * ex;
  for (let tau = CORTEX_AIM.rimStep; tau <= CORTEX_AIM.rimHorizon; tau += CORTEX_AIM.rimStep) {
    const c = Math.cos(w * tau);
    const s = Math.sin(w * tau);
    const x = px * c - py * s;
    const y = px * s + py * c;
    const side = (x - e.ax) * ey - (y - e.ay) * ex;
    if (side === 0 || Math.sign(side) !== Math.sign(prev)) {
      const u = ((x - e.ax) * ex + (y - e.ay) * ey) / l2;
      return u <= 1 - ends ? { tau, x, y } : null;
    }
    prev = side;
  }
  return null;
}

/** Whether a creature's species has had its first sight announced: ungated species always have. */
export function debuted(c: Creature, host: { debuted?: ReadonlySet<string> }): boolean {
  return (c.species.minProgress ?? 0) <= 0 || host.debuted?.has(c.species.id) !== false;
}

function isMicroglia(c: Creature): boolean {
  return c.species === CORTEX_SPECIES.microglia;
}

function isInterneuron(c: Creature): boolean {
  return c.species === CORTEX_SPECIES.interneuron;
}

/**
 * Paces and proves the Cortex feed's aimed pressure. A still-red microglia bunches,
 * locks its line for the last .40 s, and darts across the player's way to her next
 * meal; a linked pair charges across the route she is actually swimming; in the
 * middle bands an interneuron swims into link range ahead of her, and one that
 * gets ahead of a rim rider links inward across her lane. Every commit passes the
 * shared exit test with all live threats, sparks, webs and the wall.
 */
export class CortexAim {
  readonly metrics: AimMetrics = {
    intercepts: 0,
    chases: 0,
    crosses: 0,
    rims: 0,
    denials: 0,
    cancels: 0,
    refused: 0,
  };
  private arena: AimArena | null = null;
  private readonly rng: Rng;
  private readonly intercepts = new Map<number, Intercept>();
  private readonly rested = new Map<number, number>();
  private readonly chaseTry = new Map<number, number>();
  private readonly movers: Array<Mover> = [];
  private nextAt = 0;
  private planAt = 0;
  private ride = 0;
  private meal = 0;
  private guard = 0;
  private host: ThreatHost | null = null;

  constructor(rng: Rng = new Rng(1)) {
    this.rng = rng;
  }

  attach(arena: AimArena): void {
    this.arena = arena;
    arena.aim = { luring: (id) => this.intercepts.get(id)?.gone === true };
  }

  intercepting(id: number): boolean {
    return this.intercepts.has(id);
  }

  update(host: ThreatHost, gate: ThreatGate, dt: number): void {
    this.host = host;
    this.trackRide(host, dt);
    this.advance(host);
    this.pickMovers(host);
    this.pickGuard(host);
    const arena = this.arena;
    const t = host.time;
    if (!arena || !host.active || host.graceR > 0 || t < this.nextAt || t < this.planAt) {
      return;
    }
    const band = aimBand(host.player.r);
    if (this.openReads(host) >= CORTEX_AIM.reads[band]) {
      this.planAt = t + this.retry(host);
      return;
    }
    const first = [...this.interceptPlans(host, gate), ...this.linkPlans(host, arena, band)];
    if (
      this.commitFirst(host, arena, first) ||
      this.commitFirst(host, arena, this.denyPlans(host, arena, band))
    ) {
      this.nextAt = t + this.gap(band, host.touch === true);
      return;
    }
    this.planAt = t + this.retry(host);
  }

  /** Commits the best of these plans that proves its way out, if any does. */
  private commitFirst(host: ThreatHost, arena: AimArena, plans: Array<Plan>): boolean {
    const react = host.touch ? CORTEX_AIM.reactTouch : CORTEX_AIM.react;
    plans.sort((p, q) => p.score - q.score);
    for (const plan of plans.slice(0, CORTEX_AIM.tries)) {
      if (this.proves(host, plan, react)) {
        this.commit(host, arena, plan);
        return true;
      }
      this.metrics.refused++;
    }
    return false;
  }

  guide(c: Creature, host: ThreatHost, out: Steer): void {
    const ic = this.intercepts.get(c.id);
    if (ic) {
      this.drive(c, ic, host, out);
      return;
    }
    if (!host.active || c.r < host.edibleR || c.stun > 0) {
      return;
    }
    if (!debuted(c, host)) {
      this.keepClear(c, host, out);
      return;
    }
    const mover = this.movers.find((m) => m.id === c.id);
    if (mover) {
      this.station(c, mover, host, out);
    } else if (isMicroglia(c) && this.interceptBand(host) && !this.resting(c.id, host.time)) {
      this.stalk(c, host, out);
    }
  }

  /**
   * The ordinary microglia pursuit, kept from r20 on beside the cut-off: it takes a read
   * and a tempo slot like any aimed release and starts only with a proven way out.
   */
  admitChase(c: Creature, host: ThreatHost, gate: ThreatGate): boolean {
    const t = host.time;
    const p = host.player;
    if (
      !host.active ||
      host.graceR > 0 ||
      p.r < CORTEX_AIM.interceptFrom ||
      t < this.nextAt ||
      this.intercepts.has(c.id) ||
      this.resting(c.id, t) ||
      !debuted(c, host) ||
      (this.chaseTry.get(c.id) ?? Number.NEGATIVE_INFINITY) > t ||
      !this.readable(c, host) ||
      gate.age(c.id, t) < CORTEX_AIM.seenBefore ||
      this.openReads(host) >= CORTEX_AIM.reads[aimBand(p.r)] ||
      !clearOfControls(c, c.species.params.alertTime ?? CORTEX_AIM.bunch, host, COVER)
    ) {
      return false;
    }
    this.chaseTry.set(c.id, t + this.retry(host));
    if (this.interceptBand(host) && this.cut(host, c, 0, CORTEX_AIM.bunch)) {
      return false;
    }
    const react = host.touch ? CORTEX_AIM.reactTouch : CORTEX_AIM.react;
    if (!this.exit(host, react, null, null, c)) {
      this.metrics.refused++;
      return false;
    }
    this.metrics.chases++;
    this.nextAt = t + this.gap(aimBand(p.r), host.touch === true);
    return true;
  }

  forget(id: number): void {
    this.intercepts.delete(id);
    this.rested.delete(id);
    this.chaseTry.delete(id);
  }

  recue(): void {
    for (const [id, ic] of this.intercepts) {
      if (!ic.gone) {
        this.cancel(id, "interrupted");
      }
    }
  }

  /** Unresolved reads around the player: bunching or darting microglia, and charged or firing links. */
  openReads(host: ThreatHost): number {
    let n = 0;
    for (const ic of this.intercepts.values()) {
      if (host.time < ic.endAt) {
        n++;
      }
    }
    for (const c of host.creatures) {
      if (
        c.alive &&
        isMicroglia(c) &&
        c.r >= host.edibleR &&
        (c.mode === HUNT_ALERT || c.mode === HUNT_CHASE) &&
        !this.intercepts.has(c.id)
      ) {
        n++;
      }
    }
    const v = host.view;
    const reach = Math.max(v.w, v.h) * CORTEX_AIM.readReach;
    const p = host.player;
    for (const a of this.arena?.arcs.arcs ?? []) {
      if (
        a.owner !== 0 ||
        a.harmless ||
        (a.phase !== ArcPhase.Charge && a.phase !== ArcPhase.Fire)
      ) {
        continue;
      }
      if (segDist(a.ax, a.ay, a.bx, a.by, p.x, p.y) < reach) {
        n++;
      }
    }
    return n;
  }

  private readsAt(host: ThreatHost, x: number, y: number): boolean {
    return (
      inView(host.view, x, y, 0, CORTEX_AIM.readInset) && !underControl(host.view, host.zones, x, y)
    );
  }

  /** Whether a stretch of the link shows on screen, clear of the thumbs. */
  private shows(host: ThreatHost, e: Ends): boolean {
    const v = host.view;
    for (let u = 0.1; u < 0.95; u += 0.1) {
      const x = e.ax + (e.bx - e.ax) * u;
      const y = e.ay + (e.by - e.ay) * u;
      if (inView(v, x, y, 0, v.w * CORTEX_AIM.showInset) && !underControl(v, host.zones, x, y)) {
        return true;
      }
    }
    return false;
  }

  private retry(host: ThreatHost): number {
    return host.touch ? CORTEX_AIM.retryTouch : CORTEX_AIM.retry;
  }

  private gap(band: number, touch: boolean): number {
    const perMin = touch ? CORTEX_AIM.perMinTouch : CORTEX_AIM.perMin;
    return (60 / perMin[band]) * (1 + CORTEX_AIM.jitter * this.rng.range(-1, 1));
  }

  private interceptBand(host: ThreatHost): boolean {
    const r = host.player.r;
    return r >= CORTEX_AIM.interceptFrom && r < CORTEX_AIM.interceptTo;
  }

  private resting(id: number, t: number): boolean {
    return (this.rested.get(id) ?? Number.NEGATIVE_INFINITY) > t;
  }

  private route(host: ThreatHost): { wx: number; wy: number; sp: number } | null {
    const p = host.player;
    const sp = len(p.vx, p.vy);
    if (sp < host.topSpeed * CORTEX_AIM.route) {
      return null;
    }
    return { wx: p.vx, wy: p.vy, sp };
  }

  private trackRide(host: ThreatHost, dt: number): void {
    const p = host.player;
    const d = len(p.x, p.y) || 1;
    const sp = len(p.vx, p.vy);
    const tangent = Math.abs(p.x * p.vy - p.y * p.vx) / d;
    const riding =
      host.active &&
      host.arenaR - d - p.r < CORTEX_AIM.rimLane &&
      sp > host.topSpeed * CORTEX_AIM.route &&
      tangent > sp * CORTEX_AIM.rimTangent;
    this.ride = riding ? this.ride + dt : 0;
  }

  private readable(c: Creature, host: ThreatHost): boolean {
    return (
      inView(host.view, c.x, c.y, c.r, CORTEX_AIM.readInset) &&
      !underControl(host.view, host.zones, c.x, c.y, c.r)
    );
  }

  private advance(host: ThreatHost): void {
    const t = host.time;
    for (const [id, ic] of this.intercepts) {
      const c = host.byId(id);
      if (!c?.alive || !host.active) {
        if (!ic.gone) {
          this.cancel(id, host.active ? "lost-target" : "phase-end");
        } else {
          this.intercepts.delete(id);
        }
        continue;
      }
      if (!ic.gone) {
        const why =
          c.stun > 0
            ? "stunned"
            : c.r < host.edibleR || !host.player.alive
              ? "lost-target"
              : this.readable(c, host)
                ? null
                : "interrupted";
        if (why) {
          this.cancel(id, why);
          continue;
        }
        if (!ic.locked && t >= ic.lockAt) {
          ic.locked = true;
          const react = host.touch ? CORTEX_AIM.reactTouch : CORTEX_AIM.react;
          const left = Math.max(0, react - (t - ic.t0));
          if (!this.provesIntercept(host, c, ic, left)) {
            this.cancel(id, "blocked");
            continue;
          }
          host.emit({ type: "attackLock", id });
        } else if (!ic.locked) {
          const cut = this.cut(host, c, ic.meal, ic.goAt - t);
          if (cut) {
            ic.dirX = cut.dirX;
            ic.dirY = cut.dirY;
          }
        }
        if (t >= ic.goAt) {
          ic.gone = true;
          ic.x0 = c.x;
          ic.y0 = c.y;
          c.telegraph = 0;
          c.telegraphKind = 0;
          host.emit({ type: "huntChase", id });
        }
      } else if (t >= ic.doneAt) {
        this.intercepts.delete(id);
        this.rested.set(id, t + CORTEX_AIM.rest);
      }
    }
  }

  private cancel(
    id: number,
    reason: "blocked" | "lost-target" | "interrupted" | "stunned" | "phase-end",
  ): void {
    const host = this.host;
    const c = host?.byId(id);
    if (c) {
      c.telegraph = 0;
      c.telegraphKind = 0;
      c.alert = 0;
    }
    this.intercepts.delete(id);
    this.rested.set(id, (host?.time ?? 0) + CORTEX_AIM.rest);
    this.metrics.cancels++;
    host?.emit({ type: "tellCancel", id, reason });
  }

  private drive(c: Creature, ic: Intercept, host: ThreatHost, out: Steer): void {
    const t = host.time;
    if (!ic.gone) {
      out.ax = -c.vx * 5;
      out.ay = -c.vy * 5;
      out.cap = c.species.params.speed * 0.2;
      c.heading = Math.atan2(ic.dirY, ic.dirX);
      c.telegraph = Math.max(0.001, ic.goAt - t);
      c.telegraphKind = INTERCEPT_TELL;
    } else if (t < ic.endAt) {
      out.ax = (ic.dirX * ic.speed - c.vx) * CORTEX_AIM.dashSteer;
      out.ay = (ic.dirY * ic.speed - c.vy) * CORTEX_AIM.dashSteer;
      out.cap = ic.speed;
      c.heading = Math.atan2(ic.dirY, ic.dirX);
    } else {
      out.ax = -c.vx * CORTEX_AIM.brakeRate;
      out.ay = -c.vy * CORTEX_AIM.brakeRate;
      out.cap = ic.speed;
    }
  }

  private pickGuard(host: ThreatHost): void {
    this.meal = 0;
    this.guard = 0;
    const route = this.route(host);
    if (!route || !host.active || !this.interceptBand(host)) {
      return;
    }
    const meal = this.routeMeal(host, route.sp, route.wx / route.sp, route.wy / route.sp);
    if (!meal) {
      return;
    }
    const v = host.view;
    let best = Math.max(v.w, v.h) * CORTEX_AIM.stalkScreens;
    for (const c of host.creatures) {
      if (
        !c.alive ||
        !isMicroglia(c) ||
        c.r < host.edibleR ||
        this.intercepts.has(c.id) ||
        this.resting(c.id, host.time)
      ) {
        continue;
      }
      const d = len(c.x - meal.x, c.y - meal.y);
      if (d < best) {
        best = d;
        this.guard = c.id;
        this.meal = meal.id;
      }
    }
  }

  private stalk(c: Creature, host: ThreatHost, out: Steer): void {
    const p = host.player;
    const meal = c.id === this.guard ? host.byId(this.meal) : undefined;
    if (meal?.alive) {
      const mx = meal.x - p.x;
      const my = meal.y - p.y;
      const md = len(mx, my) || 1;
      const side = mx * (c.y - p.y) - my * (c.x - p.x) >= 0 ? 1 : -1;
      const off = c.r + meal.r + CORTEX_AIM.guardGap;
      const tx = meal.x - (my / md) * side * off;
      const ty = meal.y + (mx / md) * side * off;
      this.seekAt(c, tx, ty, c.species.params.speed * CORTEX_AIM.stalkSpeed, host, out);
      return;
    }
    const v = host.view;
    const screen = Math.max(v.w, v.h);
    const dx = c.x - p.x;
    const dy = c.y - p.y;
    if (len(dx, dy) > screen * CORTEX_AIM.stalkScreens) {
      return;
    }
    const sp = len(p.vx, p.vy);
    const ux = sp > 1 ? p.vx / sp : -dx / (len(dx, dy) || 1);
    const uy = sp > 1 ? p.vy / sp : -dy / (len(dx, dy) || 1);
    const side = ux * dy - uy * dx >= 0 ? 1 : -1;
    const ahead = Math.min(sp * CORTEX_AIM.stalkAhead, Math.min(v.w, v.h) * CORTEX_AIM.stalkView);
    const off = Math.min(CORTEX_AIM.stalkSide, Math.min(v.w, v.h) * CORTEX_AIM.stalkView);
    const tx = p.x + ux * ahead - uy * side * off;
    const ty = p.y + uy * ahead + ux * side * off;
    this.seekAt(c, tx, ty, c.species.params.speed * CORTEX_AIM.stalkSpeed, host, out);
  }

  /** A red hunter whose first sight is still to be announced keeps its distance from her. */
  private keepClear(c: Creature, host: ThreatHost, out: Steer): void {
    const p = host.player;
    const dx = c.x - p.x;
    const dy = c.y - p.y;
    const d = len(dx, dy) || 1;
    const room = p.r * CORTEX_AIM.unannouncedGap;
    if (c.species.params.speed <= 0 || d - c.r - p.r >= room) {
      return;
    }
    const away = d + room;
    this.seekAt(c, p.x + (dx / d) * away, p.y + (dy / d) * away, c.species.params.speed, host, out);
  }

  private seekAt(
    c: Creature,
    tx: number,
    ty: number,
    speed: number,
    host: ThreatHost,
    out: Steer,
  ): void {
    const lim = host.arenaR - c.r - 30;
    const k = Math.min(1, lim / (len(tx, ty) || 1));
    const gx = tx * k - c.x;
    const gy = ty * k - c.y;
    const d = len(gx, gy) || 1;
    const s = Math.min(speed, d * 1.5);
    out.ax = ((gx / d) * s - c.vx) * 2;
    out.ay = ((gy / d) * s - c.vy) * 2;
    out.cap = speed;
  }

  private pickMovers(host: ThreatHost): void {
    const arena = this.arena;
    const keep = this.movers.filter((m) => {
      const c = host.byId(m.id);
      return (
        c?.alive && c.r >= host.edibleR && host.active && (m.kind === "rim" ? this.ride > 0 : true)
      );
    });
    this.movers.length = 0;
    if (!arena || !host.active || host.graceR > 0) {
      return;
    }
    const p = host.player;
    const v = host.view;
    const screen = Math.max(v.w, v.h);
    const band = aimBand(p.r);
    const route = this.route(host);
    const free = (c: Creature): boolean =>
      c.alive &&
      isInterneuron(c) &&
      debuted(c, host) &&
      c.r >= host.edibleR &&
      c.stun <= 0 &&
      !arena.arcs.busy(c.id);
    let rim = keep.find((m) => m.kind === "rim");
    if (!rim && this.ride >= CORTEX_AIM.rimRide && route) {
      rim = this.pickRider(host, free, route.sp);
    }
    if (rim) {
      this.movers.push(rim);
    }
    if (this.ride > 0) {
      return;
    }
    if (band < CORTEX_AIM.moverBands[0] || band > CORTEX_AIM.moverBands[1] || !route) {
      return;
    }
    let cross = keep.find((m) => m.kind === "cross" && m.id !== rim?.id);
    if (!cross) {
      let best: Creature | undefined;
      let bestD = screen * CORTEX_AIM.moverScreens;
      for (const c of host.creatures) {
        const d = len(c.x - p.x, c.y - p.y);
        if (free(c) && c.id !== rim?.id && d < bestD) {
          bestD = d;
          best = c;
        }
      }
      if (best) {
        cross = { id: best.id, kind: "cross", x: 0, y: 0 };
      }
    }
    if (cross) {
      const c = host.byId(cross.id)!;
      const ux = route.wx / route.sp;
      const uy = route.wy / route.sp;
      const side = ux * (c.y - p.y) - uy * (c.x - p.x) >= 0 ? 1 : -1;
      const near = Math.min(v.w, v.h) * CORTEX_AIM.moverView;
      const ahead = Math.min(route.sp * CORTEX_AIM.moverAhead, near);
      const off = Math.min(CORTEX_AIM.moverSide, near);
      let sx = p.x + ux * ahead - uy * side * off;
      let sy = p.y + uy * ahead + ux * side * off;
      let anchor: Creature | undefined;
      let anchorD: number = CORTEX_AIM.moverPull;
      for (const o of host.creatures) {
        if (o.alive && o !== c && o.species.behavior === "arclink" && o.r >= host.edibleR) {
          const d = len(o.x - sx, o.y - sy);
          if (d < anchorD) {
            anchorD = d;
            anchor = o;
          }
        }
      }
      if (anchor && anchorD > CORTEX_AIM.moverLink) {
        const k = CORTEX_AIM.moverLink / anchorD;
        sx = anchor.x + (sx - anchor.x) * k;
        sy = anchor.y + (sy - anchor.y) * k;
      }
      cross.x = sx;
      cross.y = sy;
      this.movers.push(cross);
    }
  }

  /**
   * A rim rider's charge: an inward node ahead of her near enough to the wall, and the
   * free interneuron that can reach the wall beside it before she does. The link
   * between them crosses her lane and leaves every inward way open.
   */
  private pickRider(
    host: ThreatHost,
    free: (c: Creature) => boolean,
    sp: number,
  ): Mover | undefined {
    const p = host.player;
    const R = host.arenaR;
    const pa = Math.atan2(p.y, p.x);
    const turn = Math.sign(p.x * p.vy - p.y * p.vx);
    const swim = (host.baseTop ?? plainSwim(p.r)) * CORTEX_AIM.moverPlain;
    let best: Mover | undefined;
    let bestT = Number.POSITIVE_INFINITY;
    for (const n of host.creatures) {
      if (!n.alive || n.species !== CORTEX_SPECIES.neuron || n.r < host.edibleR) {
        continue;
      }
      const na = Math.atan2(n.y, n.x);
      const ahead = Math.atan2(Math.sin(na - pa), Math.cos(na - pa)) * turn;
      if (ahead < CORTEX_AIM.rimAhead[0] || ahead > CORTEX_AIM.rimAhead[1]) {
        continue;
      }
      const arrive = (ahead * R) / sp;
      for (const c of host.creatures) {
        if (!free(c)) {
          continue;
        }
        const d = R - c.r - CORTEX_AIM.rimInset;
        const sx = Math.cos(na) * d;
        const sy = Math.sin(na) * d;
        if (len(sx - n.x, sy - n.y) > CORTEX_AIM.rimLink) {
          continue;
        }
        const t = len(sx - c.x, sy - c.y) / swim;
        if (t < arrive - CORTEX_AIM.rimSpare && t < bestT) {
          bestT = t;
          best = { id: c.id, kind: "rim", x: sx, y: sy };
        }
      }
    }
    return best;
  }

  private station(c: Creature, m: Mover, host: ThreatHost, out: Steer): void {
    if (this.arena?.arcs.busy(c.id)) {
      return;
    }
    this.seekAt(
      c,
      m.x,
      m.y,
      (host.baseTop ?? plainSwim(host.player.r)) * CORTEX_AIM.moverPlain,
      host,
      out,
    );
  }

  private routeMeal(host: ThreatHost, sp: number, ux: number, uy: number): Creature | undefined {
    const p = host.player;
    const v = host.view;
    const cone = Math.cos(CORTEX_AIM.cone);
    let best: Creature | undefined;
    let bestV = 0;
    for (const c of host.creatures) {
      if (
        !c.alive ||
        c.species.hazard ||
        c.r >= host.edibleR ||
        c.r < p.r * CORTEX_AIM.mealMin ||
        c.species.behavior === "spill" ||
        !inView(v, c.x, c.y, 0)
      ) {
        continue;
      }
      const dx = c.x - p.x;
      const dy = c.y - p.y;
      const d = len(dx, dy) || 1;
      if ((dx * ux + dy * uy) / d < cone) {
        continue;
      }
      const eta = Math.max(0, d - p.r - c.r) / sp;
      const value = (c.r * c.r) / (eta + 0.35);
      if (eta <= CORTEX_AIM.mealEta && value > bestV) {
        bestV = value;
        best = c;
      }
    }
    return best;
  }

  /** The dart that crosses the player's way to her meal where she will be when it gets there. */
  private cut(host: ThreatHost, c: Creature, mealId: number, wait: number): Cut | null {
    const route = this.route(host);
    if (!route) {
      return null;
    }
    const p = host.player;
    const speed = (host.baseTop ?? plainSwim(p.r)) * CORTEX_AIM.dashPlain;
    const reach = speed * CORTEX_AIM.dash;
    let ux = route.wx / route.sp;
    let uy = route.wy / route.sp;
    const meal =
      mealId > 0
        ? host.byId(mealId)
        : mealId < 0
          ? undefined
          : this.routeMeal(host, route.sp, ux, uy);
    let far = Number.POSITIVE_INFINITY;
    if (meal) {
      if (!meal.alive || meal.r >= host.edibleR) {
        return null;
      }
      const d = len(meal.x - p.x, meal.y - p.y) || 1;
      ux = (meal.x - p.x) / d;
      uy = (meal.y - p.y) / d;
      far = Math.max(0, d - meal.r - p.r * 0.5);
    }
    const sp = Math.max(route.sp, host.topSpeed * 0.6);
    let tau = wait + CORTEX_AIM.dash * 0.5;
    let ex = 0;
    let ey = 0;
    let l = 0;
    for (let i = 0; i < 2; i++) {
      const s = Math.min(sp * tau, far);
      ex = p.x + ux * s;
      ey = p.y + uy * s;
      l = len(ex - c.x, ey - c.y);
      tau = wait + Math.min(l / speed, CORTEX_AIM.dash);
    }
    const lim = host.arenaR - c.r - 10;
    const out = len(ex, ey);
    if (out > lim) {
      ex *= lim / out;
      ey *= lim / out;
      l = len(ex - c.x, ey - c.y);
    }
    if (l < reach * CORTEX_AIM.reach[0] || l > reach * CORTEX_AIM.reach[1] + c.r) {
      return null;
    }
    const dirX = (ex - c.x) / l;
    const dirY = (ey - c.y) / l;
    if (Math.abs(dirX * uy - dirY * ux) < CORTEX_AIM.cut) {
      return null;
    }
    return {
      meal: meal ? meal.id : -1,
      dirX,
      dirY,
      speed,
      score: Math.abs(l / reach - 0.8) + (meal ? 0 : 0.3),
    };
  }

  private interceptPlans(host: ThreatHost, gate: ThreatGate): Array<Plan> {
    const out: Array<Plan> = [];
    if (!this.interceptBand(host)) {
      return out;
    }
    const p = host.player;
    const t = host.time;
    for (const c of host.creatures) {
      if (
        !c.alive ||
        !isMicroglia(c) ||
        !debuted(c, host) ||
        c.r < host.edibleR ||
        c.stun > 0 ||
        this.intercepts.has(c.id) ||
        this.resting(c.id, t) ||
        !this.readable(c, host) ||
        gate.age(c.id, t) < CORTEX_AIM.seenBefore
      ) {
        continue;
      }
      const gap = len(c.x - p.x, c.y - p.y) - c.r - p.r;
      if (gap < CORTEX_AIM.pointBlank * p.r + c.r * 0.5) {
        continue;
      }
      if (!clearOfControls(c, CORTEX_AIM.bunch, host, COVER)) {
        continue;
      }
      const cut = this.cut(host, c, 0, CORTEX_AIM.bunch);
      if (cut) {
        out.push({ kind: "intercept", c, cut, score: cut.score });
      }
    }
    return out;
  }

  private linkPlans(host: ThreatHost, arena: AimArena, band: number): Array<Plan> {
    const out: Array<Plan> = [];
    if (!arena.previewDone) {
      return out;
    }
    const route = this.route(host);
    const p = host.player;
    const v = host.view;
    const screen = Math.max(v.w, v.h);
    const inner = band >= CORTEX_AIM.moverBands[0] && band <= CORTEX_AIM.moverBands[1];
    const rim = this.movers.find((m) => m.kind === "rim")?.id ?? 0;
    const timing = arena.linkTiming();
    const budget = timing.charge;
    for (const [a, b] of arena.aimPairs(host.edibleR, inner || rim !== 0)) {
      const rider = a.id === rim || b.id === rim;
      if (!inner && !rider && (isInterneuron(a) || isInterneuron(b))) {
        continue;
      }
      const e = linkEnds(a, b);
      if (!route) {
        const under =
          segDist(e.ax, e.ay, e.bx, e.by, p.x, p.y) < timing.width + p.r + CORTEX_AIM.lingerGap;
        if (under && this.readsAt(host, p.x, p.y) && this.shows(host, e)) {
          out.push({
            kind: "link",
            a,
            b,
            target: "cross",
            charge: budget,
            score: CORTEX_AIM.lingerScore,
          });
        }
        continue;
      }
      const x = rider
        ? rimCrossing(p.x, p.y, route.wx, route.wy, e, CORTEX_AIM.crossEnds)
        : linkCrossing(p.x, p.y, route.wx, route.wy, a, b, CORTEX_AIM.crossEnds);
      if (!x) {
        continue;
      }
      const charge = clamp(x.tau - CORTEX_AIM.crossLead, budget, budget + CORTEX_AIM.crossHold);
      const late = x.tau - charge;
      if (x.tau < CORTEX_AIM.crossFirst || late > CORTEX_AIM.crossLate) {
        continue;
      }
      if (!inView(v, x.x, x.y, 0, -screen * CORTEX_AIM.crossRail) || !this.shows(host, e)) {
        continue;
      }
      out.push({
        kind: "link",
        a,
        b,
        target: rider ? "rim" : "cross",
        charge,
        score:
          Math.abs(late - CORTEX_AIM.crossLead) +
          (charge - budget) * CORTEX_AIM.crossLonger -
          (rider ? 0.5 : 0),
      });
    }
    return out;
  }

  /**
   * The second choice when no true crossing qualifies: a link that closes a lane beside the
   * travel she is projected to make over the next second, drawn where she can read its
   * nearest point, never one already on her.
   */
  private denyPlans(host: ThreatHost, arena: AimArena, band: number): Array<Plan> {
    const out: Array<Plan> = [];
    const route = this.route(host);
    if (
      !route ||
      !arena.previewDone ||
      band < (host.touch ? CORTEX_AIM.denyFromTouch : CORTEX_AIM.denyFrom)
    ) {
      return out;
    }
    const p = host.player;
    const inner = band >= CORTEX_AIM.moverBands[0] && band <= CORTEX_AIM.moverBands[1];
    const timing = arena.linkTiming();
    const reach = timing.width + p.r + CORTEX_AIM.denyReach * host.topSpeed;
    for (const [a, b] of arena.aimPairs(host.edibleR, inner)) {
      const e = linkEnds(a, b);
      const near = nearestOn(e, p.x, p.y);
      if (near.d <= timing.width + p.r || !this.readsAt(host, near.x, near.y)) {
        continue;
      }
      let best = Number.POSITIVE_INFINITY;
      for (const tau of CORTEX_AIM.denyAt) {
        const d = segDist(e.ax, e.ay, e.bx, e.by, p.x + route.wx * tau, p.y + route.wy * tau);
        best = Math.min(best, d);
      }
      if (best > reach) {
        continue;
      }
      out.push({
        kind: "link",
        a,
        b,
        target: "deny",
        charge: timing.charge,
        score: best / reach,
      });
    }
    return out;
  }

  private commit(host: ThreatHost, arena: AimArena, plan: Plan): void {
    const t = host.time;
    if (plan.kind === "link") {
      const arc = arena.fireAimed(plan.a, plan.b, plan.target, plan.charge, t);
      if (arc) {
        if (plan.target === "rim") {
          this.metrics.rims++;
          this.ride = 0;
        } else if (plan.target === "deny") {
          this.metrics.denials++;
        } else {
          this.metrics.crosses++;
        }
      }
      return;
    }
    const c = plan.c;
    const goAt = t + CORTEX_AIM.bunch;
    const endAt = goAt + CORTEX_AIM.dash;
    this.intercepts.set(c.id, {
      id: c.id,
      meal: plan.cut.meal,
      t0: t,
      lockAt: goAt - CORTEX_AIM.lock,
      goAt,
      endAt,
      doneAt: endAt + CORTEX_AIM.brake,
      dirX: plan.cut.dirX,
      dirY: plan.cut.dirY,
      x0: c.x,
      y0: c.y,
      speed: plan.cut.speed,
      locked: false,
      gone: false,
    });
    c.telegraph = CORTEX_AIM.bunch;
    c.telegraphKind = INTERCEPT_TELL;
    c.alert = CORTEX_AIM.bunch;
    this.metrics.intercepts++;
    host.emit({ type: "alert", id: c.id, x: c.x, y: c.y });
  }

  private proves(host: ThreatHost, plan: Plan, react: number): boolean {
    if (plan.kind === "intercept") {
      const t = host.time;
      const ic: Intercept = {
        id: plan.c.id,
        meal: plan.cut.meal,
        t0: t,
        lockAt: t + CORTEX_AIM.bunch - CORTEX_AIM.lock,
        goAt: t + CORTEX_AIM.bunch,
        endAt: t + CORTEX_AIM.bunch + CORTEX_AIM.dash,
        doneAt: t + CORTEX_AIM.bunch + CORTEX_AIM.dash + CORTEX_AIM.brake,
        dirX: plan.cut.dirX,
        dirY: plan.cut.dirY,
        x0: plan.c.x,
        y0: plan.c.y,
        speed: plan.cut.speed,
        locked: false,
        gone: false,
      };
      return this.provesIntercept(host, plan.c, ic, react);
    }
    const shape = this.arena!.linkTiming();
    return this.exit(host, react, null, {
      ...linkEnds(plan.a, plan.b),
      width: shape.width,
      from: plan.charge,
      to: plan.charge + shape.fire,
    });
  }

  private provesIntercept(host: ThreatHost, c: Creature, ic: Intercept, react: number): boolean {
    return this.exit(host, react, { c, ic }, null);
  }

  /** Where an intercepting microglia will be t seconds ahead. */
  private dartAt(
    c: Creature,
    ic: Intercept,
    t: number,
    now: number,
    out: { x: number; y: number },
  ): void {
    const T = now + t;
    const x0 = ic.gone ? ic.x0 : c.x;
    const y0 = ic.gone ? ic.y0 : c.y;
    if (T <= ic.goAt) {
      out.x = c.x;
      out.y = c.y;
      return;
    }
    const tau = T - ic.goAt;
    const k = CORTEX_AIM.brakeRate;
    const s =
      tau <= CORTEX_AIM.dash
        ? ic.speed * tau
        : ic.speed * CORTEX_AIM.dash +
          (ic.speed / k) * (1 - Math.exp(-k * Math.min(tau - CORTEX_AIM.dash, CORTEX_AIM.brake)));
    out.x = x0 + ic.dirX * s;
    out.y = y0 + ic.dirY * s;
  }

  private exit(
    host: ThreatHost,
    react: number,
    dart: { c: Creature; ic: Intercept } | null,
    line: Segment | null,
    chaser: Creature | null = null,
  ): boolean {
    const p = host.player;
    const u = p.r;
    const now = host.time;
    const top = host.topSpeed;
    let last = 0;
    const pursuers: Array<Pursuer> = [];
    for (const o of host.creatures) {
      const alerting = o.mode === HUNT_ALERT || o.mode === HUNT_CHASE;
      if (o === chaser || (o.alive && isMicroglia(o) && alerting && !this.intercepts.has(o.id))) {
        const wait =
          o === chaser ? CORTEX_AIM.bunch : o.mode === HUNT_ALERT ? Math.max(0, o.timer) : 0;
        pursuers.push({ c: o, x: o.x, y: o.y, vx: o.vx, vy: o.vy, wait });
        last = Math.max(last, EXIT.max);
      }
    }
    const haste = host.creatureSpeed ?? 1;
    const life = host.hazardLife ?? 1;
    const lines: Array<{
      arc: Arc | null;
      seg: Segment | null;
      from: number;
      to: number;
      width: number;
    }> = [];
    for (const a of this.arena?.arcs.arcs ?? []) {
      if (a.harmless || (a.phase !== ArcPhase.Charge && a.phase !== ArcPhase.Fire)) {
        continue;
      }
      const from = a.phase === ArcPhase.Charge ? a.charge - a.t : 0;
      const to = a.phase === ArcPhase.Charge ? from + a.fire : a.fire - a.t;
      lines.push({ arc: a, seg: null, from, to, width: a.width });
      last = Math.max(last, to);
    }
    if (line) {
      lines.push({ arc: null, seg: line, from: line.from, to: line.to, width: line.width });
      last = Math.max(last, line.to);
    }
    const darts: Array<{ c: Creature; ic: Intercept }> = [];
    for (const [id, ic] of this.intercepts) {
      const c = host.byId(id);
      if (c?.alive && id !== dart?.c.id) {
        darts.push({ c, ic });
        last = Math.max(last, ic.doneAt - now);
      }
    }
    if (dart) {
      darts.push(dart);
      last = Math.max(last, dart.ic.doneAt - now);
    }
    const end = clamp(last + EXIT.after, EXIT.min, EXIT.max);
    const bodies: Array<Creature> = [];
    const webs: Array<Creature> = [];
    for (const o of host.creatures) {
      if (!o.alive) {
        continue;
      }
      if (o.species.behavior === "anchor") {
        webs.push(o);
      }
      if (
        darts.some((q) => q.c === o) ||
        pursuers.some((q) => q.c === o) ||
        (!o.species.hazard && o.r < host.edibleR)
      ) {
        continue;
      }
      if (o.species.behavior === "spill") {
        continue;
      }
      if (len(o.x - p.x, o.y - p.y) > top * 1.5 * end + o.r + u + len(o.vx, o.vy) * end) {
        continue;
      }
      bodies.push(o);
    }
    const at = { x: 0, y: 0 };
    const world: ExitWorld = {
      start: () => {
        for (const q of pursuers) {
          q.x = q.c.x;
          q.y = q.c.y;
          q.vx = q.c.vx;
          q.vy = q.c.vy;
        }
      },
      pull: (_x, _y, _t, out) => {
        out.x = 0;
        out.y = 0;
      },
      struck: (body, t, keep) => {
        const reach = u + keep;
        for (const l of lines) {
          if (t < l.from - EXIT.step || t > l.to + EXIT.step) {
            continue;
          }
          const d = l.arc
            ? arcContact(l.arc, body.x, body.y).d
            : segDist(l.seg!.ax, l.seg!.ay, l.seg!.bx, l.seg!.by, body.x, body.y);
          if (d < l.width + reach) {
            return true;
          }
        }
        for (const q of pursuers) {
          pursue(q, body, t, haste);
          if (len(q.x - body.x, q.y - body.y) - q.c.r < reach) {
            return true;
          }
        }
        for (const q of darts) {
          this.dartAt(q.c, q.ic, t, now, at);
          if (len(at.x - body.x, at.y - body.y) - q.c.r < reach) {
            return true;
          }
        }
        for (const o of bodies) {
          if (o.species.hazard && t >= o.lifetime * life) {
            continue;
          }
          const tb = o.species.hazard ? t : Math.min(t, 1);
          if (len(o.x + o.vx * tb - body.x, o.y + o.vy * tb - body.y) - o.r < reach) {
            return true;
          }
        }
        return false;
      },
      slow: (body: PlayerBody) => {
        let slow = 0;
        for (const w of webs) {
          slow = Math.max(
            slow,
            anchorFieldDepth(w, body.x, body.y, body.r) *
              (w.species.params.fieldSlow ?? ANCHOR_FIELD.defaultSlow),
          );
        }
        if (slow <= 0) {
          return;
        }
        const cap = top * (1 - slow);
        const sp = len(body.vx, body.vy);
        if (sp > cap && sp > 0) {
          const k = Math.max(cap / sp, Math.exp(-ANCHOR_FIELD.playerRate * EXIT.step));
          body.vx *= k;
          body.vy *= k;
        }
      },
    };
    return exitClear(host, world, {
      end,
      reactLeft: react,
      dash: !host.touch && p.dash === true,
      clearance: CORTEX_AIM.clearance,
      rimBand: CORTEX_AIM.rimBand,
      inward: CORTEX_AIM.inward,
      stick: true,
    });
  }
}

import { CueClock, hiddenBudget, reactionBudget } from "./camera/reaction.ts";
import type { SimEvent } from "./events.ts";
import { HUNTER_BEHAVIORS } from "./behaviors.ts";
import type { Steer } from "./behaviors.ts";
import { DISH_PRESSURE, huntersAllowed, vortexRange } from "./dishPressure.ts";
import { approachAngle, clamp, clamp01, len, lerp, wrapAngle } from "./math.ts";
import type { Rng } from "./rng.ts";
import { SPECIES } from "./species.ts";
import type { Creature, SpeciesDef, ThreatRules, ViewRect, ViewZone } from "./types.ts";
import { AC_ALERT, AC_CHASE, LG_DASH, LG_WINDUP, SH_CHARGE } from "./veinBehaviors.ts";

export type DishAttackKind = "curl" | "fan" | "bow" | "claim" | "inhale";
export type DishAttackRole = "meal" | "exit" | "show";

const DISH_TELL = {
  curl: 31,
  fan: 32,
  bow: 33,
  claim: 1,
  inhale: 1,
} as const;

const HUNT_ALERT = 1;
const HUNT_CHASE = 2;

export const THREAT = {
  visibleBudget: 1.14,
  edgeBudget: 1.25,
  curlTell: 0.65,
  fanTell: 0.7,
  bowTell: 0.85,
  curlSpeed: [0.62, 0.95],
  bowSpeed: [0.5, 0.78],
  curlR: [3.6, 4.6, 5.8, 7.4],
  bowR: [6, 8, 10.5, 13.5],
  curlOver: 4.5,
  bowOver: 5.5,
  curlMax: 22,
  bowMax: 28,
  curlRest: 0.5,
  bowRest: 0.6,
  unroll: 0.28,
  fanSpread: (19 * Math.PI) / 180,
  fanSpeed: 0.62,
  fanLife: 2.4,
  fanNear: 6,
  fanFar: 26,
  needleR: 0.3,
  needleMin: 3,
  exitAhead: 3.2,
  crossAngle: (40 * Math.PI) / 180,
  chaseCone: (38 * Math.PI) / 180,
  chaseSpeed: 0.3,
  chaseHold: 0.25,
  steadyAngle: (28 * Math.PI) / 180,
  routeEta: 3.2,
  routeMeals: 4,
  seenBefore: 0.3,
  pointBlank: 2.6,
  graceMargin: 1.5,
  altClear: 3.5,
  gap: [3.4, 2.0],
  creatureCool: 3,
  debutGap: 5,
  overlapAt: 0.5,
  overlapApart: (100 * Math.PI) / 180,
  bowAt: 0.1,
  railScreens: 0.9,
  railOwn: 0.35,
  railHorizon: 1.25,
  heldGap: 0.5,
  bornAge: 0.1,
  openAt: 4,
  claimAhead: 3.2,
  claimLate: 0.8,
  claimHold: 1.6,
  claimFirst: 0.6,
  inhaleTell: 0.8,
  inhaleEta: 0.6,
  inhaleHold: 2.4,
  inhaleReach: 1,
  inhaleTurn: 2.6,
  inhalePad: 1.5,
  routeStep: 0.05,
  routeHorizon: 3,
  routeMargin: 0.5,
  routeAlts: 6,
  tellReach: 2,
  zoneSlack: 0.5,
  zoneStep: 0.05,
} as const;

export const DISH_THREAT_RULES: ThreatRules = {
  attacks: true,
  gate: { visible: THREAT.visibleBudget, edge: THREAT.edgeBudget },
  cover: true,
  rail: true,
  slots: DISH_PRESSURE,
};

function pursuing(c: Creature): boolean {
  switch (c.species.behavior) {
    case "hunt":
      return c.mode === HUNT_ALERT || c.mode === HUNT_CHASE;
    case "alertChase":
      return c.mode === AC_ALERT || c.mode === AC_CHASE;
    case "lunger":
      return c.mode === LG_WINDUP || c.mode === LG_DASH;
    case "shooter":
      return c.mode === SH_CHARGE;
    default:
      return false;
  }
}

const KIND_OF = new Map<string, DishAttackKind>([
  ["bacillus", "curl"],
  ["vibrio", "fan"],
  ["paramecium", "bow"],
  ["amoeba", "claim"],
  ["rotifer", "inhale"],
]);

export interface ThreatPlayer {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  alive: boolean;
}

export interface ThreatHost {
  time: number;
  view: ViewRect;
  zones: ReadonlyArray<ViewZone>;
  arenaR: number;
  player: ThreatPlayer;
  edibleR: number;
  topSpeed: number;
  reversal: number;
  progress: number;
  graceR: number;
  active: boolean;
  creatures: ReadonlyArray<Creature>;
  byId(id: number): Creature | undefined;
  spawn(def: SpeciesDef, x: number, y: number, r: number): Creature;
  emit(e: SimEvent): void;
}

interface Attack {
  id: number;
  kind: DishAttackKind;
  role: DishAttackRole;
  meal: number;
  t0: number;
  fireAt: number;
  endAt: number;
  restUntil: number;
  side: number;
  x0: number;
  y0: number;
  h0: number;
  k: number;
  v: number;
  len: number;
  aim: number;
  qx: number;
  qy: number;
  needleR: number;
  needleV: number;
  fired: boolean;
  seen: boolean;
  mx: number;
  my: number;
}

export interface DishTellView {
  kind: DishAttackKind;
  phase: "tell" | "sweep" | "rest";
  u: number;
  side: number;
  k: number;
  aim: number;
  since: number;
}

interface RailSource {
  id: number;
  x: number;
  y: number;
  kind: "mother" | "volley" | "sweep";
  heading: number;
}

interface ThreatMetrics {
  tells: Record<DishAttackKind, number>;
  fired: Record<DishAttackKind, number>;
  cancelled: number;
  heldBack: number;
  roles: Record<DishAttackRole, number>;
  firstAt: Record<DishAttackKind, number>;
}

function insideWall(x: number, y: number, lim: number): { x: number; y: number } {
  const d = len(x, y);
  return d > lim && d > 0 ? { x: (x / d) * lim, y: (y / d) * lim } : { x, y };
}

function arcPoint(
  x0: number,
  y0: number,
  h0: number,
  k: number,
  s: number,
  out: { x: number; y: number; h: number },
): { x: number; y: number; h: number } {
  if (Math.abs(k) < 1e-6) {
    out.x = x0 + Math.cos(h0) * s;
    out.y = y0 + Math.sin(h0) * s;
    out.h = h0;
    return out;
  }
  const h = h0 + k * s;
  out.x = x0 + (Math.sin(h) - Math.sin(h0)) / k;
  out.y = y0 - (Math.cos(h) - Math.cos(h0)) / k;
  out.h = h;
  return out;
}

function inView(v: ViewRect, x: number, y: number, r: number, inset = 0): boolean {
  return (
    x - r > v.x + inset &&
    x + r < v.x + v.w - inset &&
    y - r > v.y + inset &&
    y + r < v.y + v.h - inset
  );
}

function touchesView(v: ViewRect, x: number, y: number, r: number): boolean {
  return x + r > v.x && x - r < v.x + v.w && y + r > v.y && y - r < v.y + v.h;
}

function underControl(v: ViewRect, zones: ReadonlyArray<ViewZone>, x: number, y: number): boolean {
  return zones.some((z) => len(x - v.x - z.x * v.w, y - v.y - z.y * v.h) < z.r * v.w);
}

interface Meal {
  c: Creature;
  eta: number;
  value: number;
  dirX: number;
  dirY: number;
}

interface Plan {
  kind: DishAttackKind;
  role: DishAttackRole;
  meal: number;
  h0: number;
  k: number;
  v: number;
  len: number;
  aim: number;
  qx: number;
  qy: number;
  score: number;
}

const TMP = { x: 0, y: 0, h: 0 };
const BODY = { x: 0, y: 0, h: 0 };

function tellFor(kind: DishAttackKind, c: Creature): number {
  switch (kind) {
    case "curl":
      return THREAT.curlTell;
    case "fan":
      return THREAT.fanTell;
    case "bow":
      return THREAT.bowTell;
    case "claim":
      return c.species.params.alertTime ?? 0.75;
    case "inhale":
      return THREAT.inhaleTell;
  }
}

export class DishThreats {
  private readonly rng: Rng;
  private readonly attacks = new Map<number, Attack>();
  private readonly cool = new Map<number, number>();
  private readonly cue = new CueClock();
  private readonly seen = new Set<number>();
  private readonly born = new Set<number>();
  private readonly heldAt = new Map<number, number>();
  private readonly cueOwner = new Map<number, number>();
  private lastCommit = Number.NEGATIVE_INFINITY;
  private resumedAt = Number.NEGATIVE_INFINITY;
  private lastDebut = Number.NEGATIVE_INFINITY;
  private lastAlert = Number.NEGATIVE_INFINITY;
  private travelX = 0;
  private travelY = 0;
  private travelSteady = 0;
  readonly rules: ThreatRules;
  budget: number;
  hidden: number;
  readonly metrics: ThreatMetrics = {
    tells: { curl: 0, fan: 0, bow: 0, claim: 0, inhale: 0 },
    fired: { curl: 0, fan: 0, bow: 0, claim: 0, inhale: 0 },
    cancelled: 0,
    heldBack: 0,
    roles: { meal: 0, exit: 0, show: 0 },
    firstAt: { curl: -1, fan: -1, bow: -1, claim: -1, inhale: -1 },
  };

  constructor(rng: Rng, rules: ThreatRules) {
    this.rng = rng;
    this.rules = rules;
    this.budget = rules.gate?.visible ?? THREAT.visibleBudget;
    this.hidden = rules.gate?.edge ?? THREAT.edgeBudget;
  }

  tellOf(c: Creature, time: number): DishTellView | undefined {
    const a = this.attacks.get(c.id);
    if (!a) {
      return undefined;
    }
    const phase = time < a.fireAt ? "tell" : time < a.endAt ? "sweep" : "rest";
    return {
      kind: a.kind,
      phase,
      u: clamp01((time - a.t0) / (a.fireAt - a.t0)),
      side: a.side,
      k: phase === "sweep" ? a.k : 0,
      aim: a.aim,
      since: Math.max(0, time - a.fireAt),
    };
  }

  recue(time: number): void {
    this.resumedAt = time;
    this.cue.clear();
    this.heldAt.clear();
    this.born.clear();
  }

  updateBudgets(reversal: number): void {
    const gate = this.rules.gate;
    this.budget = Math.max(gate?.visible ?? THREAT.visibleBudget, reactionBudget(reversal));
    this.hidden = Math.max(gate?.edge ?? THREAT.edgeBudget, hiddenBudget(reversal));
  }

  steer(c: Creature, host: ThreatHost, dt: number): boolean {
    const a = this.attacks.get(c.id);
    if (!a || a.kind === "claim" || a.kind === "inhale") {
      return false;
    }
    const t = host.time;
    if (t < a.fireAt) {
      const k = Math.exp(-10 * dt);
      c.vx *= k;
      c.vy *= k;
      c.x = lerp(a.x0, c.x, k);
      c.y = lerp(a.y0, c.y, k);
      c.heading = approachAngle(c.heading, a.kind === "fan" ? a.aim : a.h0, 7 * dt);
      c.telegraph = Math.max(0.001, a.fireAt - t);
      c.telegraphKind = DISH_TELL[a.kind];
      return true;
    }
    c.telegraph = 0;
    if (a.kind === "fan" || t >= a.endAt) {
      const k = Math.exp(-2.5 * dt);
      c.vx *= k;
      c.vy *= k;
      c.x += c.vx * dt;
      c.y += c.vy * dt;
      return true;
    }
    const s = Math.min(a.len, (t - a.fireAt) * a.v);
    arcPoint(a.x0, a.y0, a.h0, a.k, s, TMP);
    c.x = TMP.x;
    c.y = TMP.y;
    c.heading = TMP.h;
    c.vx = Math.cos(TMP.h) * a.v;
    c.vy = Math.sin(TMP.h) * a.v;
    return true;
  }

  drive(c: Creature, host: ThreatHost, dt: number, out: Steer): boolean {
    const a = this.attacks.get(c.id);
    if (!a || (a.kind !== "claim" && a.kind !== "inhale")) {
      return false;
    }
    const t = host.time;
    const telling = t < a.fireAt;
    c.telegraph = telling ? Math.max(0.001, a.fireAt - t) : 0;
    c.telegraphKind = telling ? DISH_TELL[a.kind] : 0;
    out.ax = -c.vx * 4;
    out.ay = -c.vy * 4;
    const meal = host.byId(a.meal);
    if (a.kind === "inhale") {
      if (meal?.alive) {
        a.qx = meal.x;
        a.qy = meal.y;
      }
      a.aim = Math.atan2(a.qy - c.y, a.qx - c.x);
      c.heading = approachAngle(c.heading, a.aim, THREAT.inhaleTurn * dt);
      if (!telling) {
        c.vortex = Math.min(1, c.vortex + dt * 2);
      }
      out.cap = 4;
      return true;
    }
    const sp = c.species.params;
    if (meal?.alive) {
      a.qx += meal.x - a.mx;
      a.qy += meal.y - a.my;
      a.mx = meal.x;
      a.my = meal.y;
    }
    const dx = a.qx - c.x;
    const dy = a.qy - c.y;
    const d = len(dx, dy);
    if (telling || d < 1) {
      out.cap = telling ? sp.speed * 0.2 : sp.speed;
      return true;
    }
    const v = Math.min(sp.speed, Math.sqrt(2 * sp.accel * d));
    out.ax = ((dx / d) * v - c.vx) * 3;
    out.ay = ((dy / d) * v - c.vy) * 3;
    out.cap = sp.speed;
    return true;
  }

  update(host: ThreatHost, dt: number): void {
    this.updateCues(host);
    if (!this.rules.attacks) {
      return;
    }
    this.advance(host);
    if (host.active && host.player.alive) {
      this.trackChase(host, dt);
      this.plan(host);
    }
  }

  private advance(host: ThreatHost): void {
    const t = host.time;
    for (const [id, a] of this.attacks) {
      const c = host.byId(id);
      if (!c || !c.alive) {
        this.attacks.delete(id);
        continue;
      }
      const flipped = c.r < host.edibleR || c.stun > 0 || !host.active;
      const contest = a.kind === "claim" || a.kind === "inhale";
      if (!a.fired && (flipped || (contest && !host.byId(a.meal)?.alive))) {
        this.attacks.delete(id);
        c.telegraph = 0;
        c.telegraphKind = 0;
        this.metrics.cancelled++;
        this.cool.set(id, t + THREAT.creatureCool);
        continue;
      }
      if (!a.fired && t >= a.fireAt) {
        this.fire(c, a, host);
      }
      if (a.fired && flipped && a.kind !== "fan" && t < a.endAt) {
        a.endAt = t;
        a.restUntil = t;
      }
      if (a.fired && contest && !host.byId(a.meal)?.alive) {
        a.endAt = Math.min(a.endAt, t);
        a.restUntil = Math.min(a.restUntil, t);
      }
      if (a.fired && t >= a.restUntil) {
        this.attacks.delete(id);
        c.telegraphKind = 0;
        this.cool.set(id, t + THREAT.creatureCool);
      }
    }
  }

  private fire(c: Creature, a: Attack, host: ThreatHost): void {
    a.fired = true;
    this.metrics.fired[a.kind]++;
    c.telegraph = 0;
    if (a.kind === "fan") {
      const mouth = c.r * 0.9;
      for (const o of [-THREAT.fanSpread, 0, THREAT.fanSpread]) {
        const h = a.aim + o;
        const x = c.x + Math.cos(a.aim) * mouth;
        const y = c.y + Math.sin(a.aim) * mouth;
        const n = host.spawn(SPECIES.needle, x, y, a.needleR);
        n.heading = h;
        n.vx = Math.cos(h) * a.needleV;
        n.vy = Math.sin(h) * a.needleV;
        n.timer2 = a.needleV;
        n.turn = 0;
        n.lifetime = THREAT.fanLife;
        n.noCull = true;
        n.parentId = c.id;
        if (a.seen) {
          this.cue.start(n.id, Math.max(a.t0, this.resumedAt));
          this.seen.add(n.id);
        }
        this.cueOwner.set(n.id, c.id);
      }
      a.endAt = host.time;
      a.restUntil = host.time + 0.45;
    } else {
      a.x0 = c.x;
      a.y0 = c.y;
    }
    host.emit({ type: "dishFire", id: c.id, kind: a.kind, x: c.x, y: c.y });
  }

  private updateCues(host: ThreatHost): void {
    const v = host.view;
    const t = host.time;
    const p = host.player;
    const cx = v.x + v.w / 2;
    const cy = v.y + v.h / 2;
    const reach = Math.max(v.w, v.h) * THREAT.railScreens;
    for (const c of host.creatures) {
      if (!c.alive) {
        continue;
      }
      if (!c.species.hazard && (c.r < host.edibleR || c.species.spawnWeight <= 0)) {
        this.cue.forget(c.id);
        this.seen.delete(c.id);
        this.born.delete(c.id);
        continue;
      }
      const visible = touchesView(v, c.x, c.y, c.r);
      const covered = visible && underControl(v, host.zones, c.x, c.y);
      if (visible && !covered) {
        if (c.age <= THREAT.bornAge && !this.cueOwner.has(c.id) && !this.seen.has(c.id)) {
          this.born.add(c.id);
        }
        this.seen.add(c.id);
        this.cue.update(c.id, t, true);
      } else {
        this.born.delete(c.id);
        const flagged = !covered && this.rules.rail && this.railFlag(c, host, cx, cy, reach, p);
        this.cue.update(c.id, t, flagged);
      }
      if (c.recycled && this.warned(c, t)) {
        c.recycled = false;
      }
    }
  }

  private warned(c: Creature, t: number): boolean {
    return this.cue.age(c.id, t) >= (this.seen.has(c.id) ? this.budget : this.hidden);
  }

  private railFlag(
    c: Creature,
    host: ThreatHost,
    cx: number,
    cy: number,
    reach: number,
    p: ThreatPlayer,
  ): boolean {
    const v = host.view;
    const ex = Math.max(v.x - c.x, 0, c.x - (v.x + v.w));
    const ey = Math.max(v.y - c.y, 0, c.y - (v.y + v.h));
    const out = len(ex, ey) - c.r;
    if (out > reach) {
      return false;
    }
    if (this.attacks.has(c.id)) {
      return true;
    }
    const dx = p.x - c.x;
    const dy = p.y - c.y;
    const d = len(dx, dy) || 1;
    if (c.species.hazard) {
      const toView = (c.vx * (cx - c.x) + c.vy * (cy - c.y)) / (len(cx - c.x, cy - c.y) || 1);
      return toView > 0;
    }
    const own = (c.vx * dx + c.vy * dy) / d;
    if (own < host.topSpeed * THREAT.railOwn) {
      return false;
    }
    const closing = own - (p.vx * dx + p.vy * dy) / d;
    return closing > 0 && out < closing * THREAT.railHorizon;
  }

  railSources(host: ThreatHost): Array<RailSource> {
    if (!this.rules.rail) {
      return [];
    }
    const v = host.view;
    const cx = v.x + v.w / 2;
    const cy = v.y + v.h / 2;
    const reach = Math.max(v.w, v.h) * THREAT.railScreens;
    const out: Array<RailSource> = [];
    for (const c of host.creatures) {
      if (!c.alive || touchesView(v, c.x, c.y, c.r)) {
        continue;
      }
      if (!c.species.hazard && (c.r < host.edibleR || c.species.spawnWeight <= 0)) {
        continue;
      }
      if (!this.railFlag(c, host, cx, cy, reach, host.player)) {
        continue;
      }
      const a = this.attacks.get(c.id);
      const kind = c.species.hazard
        ? "volley"
        : a && a.kind !== "fan"
          ? "sweep"
          : a
            ? "volley"
            : "mother";
      out.push({ id: c.id, x: c.x, y: c.y, kind, heading: c.heading });
    }
    return out;
  }

  allowHit(c: Creature, host: ThreatHost): boolean {
    if (!host.active || !this.rules.gate) {
      return true;
    }
    const t = host.time;
    if (this.warned(c, t) || (!c.recycled && (this.born.has(c.id) || !this.incoming(c, host)))) {
      return true;
    }
    const last = this.heldAt.get(c.id);
    if (last === undefined || t - last > THREAT.heldGap) {
      this.metrics.heldBack++;
      host.emit({ type: "heldBack", id: c.id, x: c.x, y: c.y, species: c.species.id });
    }
    this.heldAt.set(c.id, t);
    return false;
  }

  private incoming(c: Creature, host: ThreatHost): boolean {
    if (c.species.hazard || this.attacks.has(c.id)) {
      return true;
    }
    const p = host.player;
    const d = len(p.x - c.x, p.y - c.y) || 1;
    const own = (c.vx * (p.x - c.x) + c.vy * (p.y - c.y)) / d;
    return own >= host.topSpeed * THREAT.railOwn;
  }

  forget(id: number): void {
    this.cue.forget(id);
    this.seen.delete(id);
    this.born.delete(id);
    this.heldAt.delete(id);
    this.cueOwner.delete(id);
    this.cool.delete(id);
  }

  private trackChase(host: ThreatHost, dt: number): void {
    const p = host.player;
    const sp = len(p.vx, p.vy);
    if (sp < host.topSpeed * THREAT.chaseSpeed) {
      this.travelSteady = 0;
      return;
    }
    const ux = p.vx / sp;
    const uy = p.vy / sp;
    const k = 1 - Math.exp(-dt / 0.3);
    this.travelX += (ux - this.travelX) * k;
    this.travelY += (uy - this.travelY) * k;
    const tl = len(this.travelX, this.travelY) || 1;
    const dot = (ux * this.travelX + uy * this.travelY) / tl;
    this.travelSteady = dot > Math.cos(THREAT.steadyAngle) ? this.travelSteady + dt : 0;
  }

  private edibleOnScreen(host: ThreatHost, c: Creature): boolean {
    return (
      c.alive &&
      !c.species.hazard &&
      c.r < host.edibleR &&
      c.species.behavior !== "spill" &&
      touchesView(host.view, c.x, c.y, c.r)
    );
  }

  private routeMeals(host: ThreatHost): Array<Meal> {
    const p = host.player;
    const sp = Math.max(len(p.vx, p.vy), host.topSpeed * 0.5);
    const tl = len(this.travelX, this.travelY) || 1;
    const ux = this.travelX / tl;
    const uy = this.travelY / tl;
    const cone = Math.cos(THREAT.chaseCone);
    const out: Array<Meal> = [];
    for (const c of host.creatures) {
      if (!this.edibleOnScreen(host, c) || c.r < p.r * 0.18) {
        continue;
      }
      const dx = c.x - p.x;
      const dy = c.y - p.y;
      const d = len(dx, dy) || 1;
      if ((dx * ux + dy * uy) / d < cone) {
        continue;
      }
      const eta = Math.max(0, d - p.r - c.r) / sp;
      if (eta > THREAT.routeEta) {
        continue;
      }
      out.push({ c, eta, value: (c.r * c.r) / (eta + 0.35), dirX: dx / d, dirY: dy / d });
    }
    out.sort((a, b) => b.value - a.value);
    return out;
  }

  private gap(progress: number): number {
    return lerp(THREAT.gap[0], THREAT.gap[1], clamp01(progress));
  }

  private plan(host: ThreatHost): void {
    const t = host.time;
    if (t < THREAT.openAt || t - this.lastCommit < this.gap(host.progress)) {
      return;
    }
    const active = [...this.attacks.values()].filter((a) => !a.fired || t < a.endAt);
    const cap = host.progress >= THREAT.overlapAt ? 2 : 1;
    if (active.length >= cap) {
      return;
    }
    let best: { c: Creature; plan: Plan } | undefined;
    if (this.travelSteady >= THREAT.chaseHold) {
      const meals = this.routeMeals(host).slice(0, THREAT.routeMeals);
      const p = host.player;
      for (let mi = 0; mi < meals.length; mi++) {
        const meal = meals[mi];
        const on = active.filter((a) => a.meal === meal.c.id);
        if (on.some((a) => a.kind !== "claim" || !a.fired)) {
          continue;
        }
        for (const c of host.creatures) {
          const kind = this.eligible(c, host);
          if (!kind || (on.length > 0 && kind !== "inhale")) {
            continue;
          }
          const plan = this.planFor(c, kind, meal, host);
          if (!plan) {
            continue;
          }
          plan.score += mi * 0.25;
          if (best && plan.score >= best.plan.score) {
            continue;
          }
          if (active.length > 0 && on.length === 0) {
            const b0 = Math.atan2(plan.qy - p.y, plan.qx - p.x);
            const apart = active.every(
              (a) =>
                Math.abs(wrapAngle(Math.atan2(a.qy - p.y, a.qx - p.x) - b0)) >= THREAT.overlapApart,
            );
            if (!apart) {
              continue;
            }
          }
          if (this.openRoute(c, plan, meal, host)) {
            best = { c, plan };
          }
        }
        if (best) {
          break;
        }
      }
    }
    if (best) {
      this.commit(best.c, best.plan, host);
    } else if (host.graceR > 0 && active.length === 0) {
      this.planShow(host);
    }
  }

  private planShow(host: ThreatHost): void {
    const p = host.player;
    const keep = host.graceR + THREAT.graceMargin * p.r;
    let best: { c: Creature; plan: Plan } | undefined;
    for (const c of host.creatures) {
      const kind = this.eligible(c, host);
      if (!kind) {
        continue;
      }
      let meal: Meal | undefined;
      let dBest = Number.POSITIVE_INFINITY;
      for (const o of host.creatures) {
        if (!this.edibleOnScreen(host, o) || o.r < p.r * 0.18) {
          continue;
        }
        if (len(o.x - p.x, o.y - p.y) < keep + o.r) {
          continue;
        }
        const d = len(o.x - c.x, o.y - c.y);
        if (d < dBest && d > c.r + o.r + p.r) {
          dBest = d;
          meal = { c: o, eta: 0, value: 0, dirX: (o.x - c.x) / d, dirY: (o.y - c.y) / d };
        }
      }
      if (!meal) {
        continue;
      }
      const tell = kind === "curl" ? THREAT.curlTell : THREAT.fanTell;
      meal.eta = tell + dBest / (host.topSpeed * 0.8);
      const plan =
        kind === "fan"
          ? this.planFan(c, meal, host, keep)
          : this.planFor(c, kind, meal, host, true);
      if (!plan) {
        continue;
      }
      if (!best || plan.score < best.plan.score) {
        best = { c, plan };
      }
    }
    if (best) {
      this.commit(best.c, best.plan, host);
    }
  }

  private eligible(c: Creature, host: ThreatHost): DishAttackKind | undefined {
    if (!c.alive || c.stun > 0 || this.attacks.has(c.id)) {
      return undefined;
    }
    const kind = KIND_OF.get(c.species.id);
    if (!kind) {
      return undefined;
    }
    if (c.r < host.edibleR * 1.05) {
      return undefined;
    }
    if (kind === "bow" && host.progress < THREAT.bowAt) {
      return undefined;
    }
    if ((kind === "claim" || kind === "inhale") && host.graceR > 0) {
      return undefined;
    }
    if (kind === "claim" && c.mode === HUNT_CHASE) {
      return undefined;
    }
    const t = host.time;
    if ((this.cool.get(c.id) ?? Number.NEGATIVE_INFINITY) > t) {
      return undefined;
    }
    if (this.metrics.firstAt[kind] < 0 && t - this.lastDebut < THREAT.debutGap) {
      return undefined;
    }
    if (!inView(host.view, c.x, c.y, c.r) || this.cue.age(c.id, t) < THREAT.seenBefore) {
      return undefined;
    }
    if (!this.clearOfControls(c, tellFor(kind, c), host)) {
      return undefined;
    }
    if (kind === "fan" && c.groupId !== 0) {
      for (const a of this.attacks.values()) {
        const o = host.byId(a.id);
        if (o && o.groupId === c.groupId) {
          return undefined;
        }
      }
    }
    const p = host.player;
    const gap = len(c.x - p.x, c.y - p.y) - c.r - p.r;
    if (gap < THREAT.pointBlank * p.r + c.r * 0.5) {
      return undefined;
    }
    return kind;
  }

  admitAlert(c: Creature, host: ThreatHost): boolean {
    const slots = this.rules.slots;
    if (!slots) {
      return true;
    }
    const t = host.time;
    if (t - this.lastAlert < slots.alertGap) {
      return false;
    }
    if (!inView(host.view, c.x, c.y, c.r) || this.cue.age(c.id, t) < THREAT.seenBefore) {
      return false;
    }
    const p = c.species.params;
    if (!this.clearOfControls(c, p.alertTime ?? p.windup ?? 0.75, host)) {
      return false;
    }
    let hunters = 0;
    for (const o of host.creatures) {
      if (
        o.alive &&
        HUNTER_BEHAVIORS.has(o.species.behavior) &&
        o.r >= host.edibleR &&
        (pursuing(o) || this.attacks.has(o.id))
      ) {
        hunters++;
      }
    }
    if (hunters >= huntersAllowed(slots, host.progress)) {
      return false;
    }
    this.lastAlert = t;
    return true;
  }

  private clearOfControls(c: Creature, tell: number, host: ThreatHost): boolean {
    if (host.zones.length === 0) {
      return true;
    }
    const v = host.view;
    const p = host.player;
    const sp = len(p.vx, p.vy);
    const k = sp > host.topSpeed ? host.topSpeed / sp : 1;
    const n = Math.ceil(tell / THREAT.zoneStep);
    for (let i = 0; i <= n; i++) {
      const tau = (tell * i) / n;
      const x = c.x - p.vx * k * tau;
      const y = c.y - p.vy * k * tau;
      const keep = c.r * THREAT.tellReach + THREAT.zoneSlack * host.topSpeed * tau;
      for (const z of host.zones) {
        if (len(x - v.x - z.x * v.w, y - v.y - z.y * v.h) < z.r * v.w + keep) {
          return false;
        }
      }
    }
    return true;
  }

  private planFor(
    c: Creature,
    kind: DishAttackKind,
    meal: Meal,
    host: ThreatHost,
    show = false,
  ): Plan | undefined {
    const p = host.player;
    const u = p.r;
    if (kind === "fan") {
      return this.planFan(c, meal, host);
    }
    if (kind === "claim") {
      return this.planClaim(c, meal, host);
    }
    if (kind === "inhale") {
      return this.planInhale(c, meal);
    }
    const role: DishAttackRole = show ? "show" : kind === "bow" ? "exit" : "meal";
    let qx = meal.c.x;
    let qy = meal.c.y;
    let tWant = meal.eta;
    if (role === "exit") {
      const ahead = THREAT.exitAhead * u + meal.c.r;
      qx += meal.dirX * ahead;
      qy += meal.dirY * ahead;
      tWant += ahead / Math.max(len(p.vx, p.vy), host.topSpeed * 0.5);
    }
    if (role === "show" && len(qx - p.x, qy - p.y) < host.graceR + c.r + THREAT.graceMargin * u) {
      return undefined;
    }
    const toWall = DISH_PRESSURE.wallLane > 0;
    if (toWall) {
      const q = insideWall(qx, qy, host.arenaR - c.r - 7);
      qx = q.x;
      qy = q.y;
    }
    const tell = kind === "curl" ? THREAT.curlTell : THREAT.bowTell;
    const radii = kind === "curl" ? THREAT.curlR : THREAT.bowR;
    const speeds = kind === "curl" ? THREAT.curlSpeed : THREAT.bowSpeed;
    const over = (kind === "curl" ? THREAT.curlOver : THREAT.bowOver) * u;
    const maxLen = (kind === "curl" ? THREAT.curlMax : THREAT.bowMax) * u;
    const dx = qx - c.x;
    const dy = qy - c.y;
    const D = len(dx, dy);
    if (D < c.r + u) {
      return undefined;
    }
    const theta = Math.atan2(dy, dx);
    const scale = Math.max(u, c.r * 0.8);
    let best: Plan | undefined;
    for (const rk of radii) {
      const R = rk * scale;
      if (R < D / 2 + 1) {
        continue;
      }
      const phi = Math.asin(clamp(D / (2 * R), -1, 1));
      const L = 2 * phi * R;
      const total = L + over;
      if (total > maxLen) {
        continue;
      }
      for (const side of [1, -1]) {
        const k = side / R;
        const h0 = theta - side * phi;
        const vLo = speeds[0] * host.topSpeed;
        const vHi = speeds[1] * host.topSpeed;
        const v = clamp(L / Math.max(0.15, tWant - tell), vLo, vHi);
        const tArr = tell + L / v;
        if (role !== "show" && tArr > tWant + 0.9) {
          continue;
        }
        const hq = h0 + k * L;
        const cross = Math.abs(Math.sin(hq - Math.atan2(meal.dirY, meal.dirX)));
        if (role !== "show" && cross < Math.sin(THREAT.crossAngle)) {
          continue;
        }
        const reach = toWall ? this.wallStop(c, h0, k, L, total, host) : total;
        if (!this.arcValid(c, h0, k, reach, v, tell, host)) {
          continue;
        }
        const score = Math.abs(tArr - tWant) + (1 - cross) * 0.4 + this.rng.next() * 0.05;
        if (!best || score < best.score) {
          best = { kind, role, meal: meal.c.id, h0, k, v, len: reach, aim: h0, qx, qy, score };
        }
      }
    }
    return best;
  }

  private wallStop(
    c: Creature,
    h0: number,
    k: number,
    from: number,
    total: number,
    host: ThreatHost,
  ): number {
    const limit = host.arenaR - c.r - 6;
    const step = Math.max(2, host.player.r * 0.25);
    for (let s = from; s <= total; s += step) {
      arcPoint(c.x, c.y, h0, k, s, TMP);
      if (len(TMP.x, TMP.y) > limit) {
        return Math.max(from, s - step);
      }
    }
    return total;
  }

  private arcValid(
    c: Creature,
    h0: number,
    k: number,
    total: number,
    v: number,
    tell: number,
    host: ThreatHost,
  ): boolean {
    const p = host.player;
    const limit = host.arenaR - c.r - 6;
    const n = 14;
    const near = p.r + c.r + THREAT.pointBlank * p.r * 0.5;
    const grace = host.graceR > 0 ? host.graceR + c.r + THREAT.graceMargin * p.r : 0;
    for (let i = 0; i <= n; i++) {
      const s = (total * i) / n;
      arcPoint(c.x, c.y, h0, k, s, TMP);
      if (len(TMP.x, TMP.y) > limit) {
        return false;
      }
      const tAt = tell + s / v;
      const px = p.x + p.vx * Math.min(tAt, 0.4);
      const py = p.y + p.vy * Math.min(tAt, 0.4);
      const dp = len(TMP.x - px, TMP.y - py);
      if (tAt < tell + 0.35 && dp < near) {
        return false;
      }
      if (grace > 0 && len(TMP.x - p.x, TMP.y - p.y) < grace) {
        return false;
      }
    }
    return true;
  }

  private planClaim(c: Creature, meal: Meal, host: ThreatHost): Plan | undefined {
    const p = host.player;
    const u = p.r;
    const sp = Math.max(len(p.vx, p.vy), host.topSpeed * 0.5);
    const near = meal.c.r + u + c.r;
    const far = meal.c.r + THREAT.claimAhead * u + c.r;
    const along = (c.x - meal.c.x) * meal.dirX + (c.y - meal.c.y) * meal.dirY;
    const s0 = clamp(along, near, far);
    let qx = meal.c.x + meal.dirX * s0;
    let qy = meal.c.y + meal.dirY * s0;
    if (DISH_PRESSURE.wallLane > 0) {
      const q = insideWall(qx, qy, host.arenaR - c.r - 7);
      qx = q.x;
      qy = q.y;
    }
    const D = len(qx - c.x, qy - c.y);
    const tell = tellFor("claim", c);
    const v = c.species.params.speed * 0.85;
    const tArr = tell + Math.max(0, D - c.r * 0.5) / v;
    const tWant = meal.eta + (s0 - meal.c.r - c.r) / sp;
    if (tArr > tWant + THREAT.claimLate) {
      return undefined;
    }
    const h0 = Math.atan2(qy - c.y, qx - c.x);
    if (!this.arcValid(c, h0, 0, D, v, tell, host)) {
      return undefined;
    }
    return {
      kind: "claim",
      role: "exit",
      meal: meal.c.id,
      h0,
      k: 0,
      v,
      len: D,
      aim: h0,
      qx,
      qy,
      score: Math.max(0, tArr - tWant) - THREAT.claimFirst + this.rng.next() * 0.05,
    };
  }

  private planInhale(c: Creature, meal: Meal): Plan | undefined {
    const o = meal.c;
    if (o.r >= c.r * 0.7 || meal.eta < THREAT.inhaleEta) {
      return undefined;
    }
    const aim = Math.atan2(o.y - c.y, o.x - c.x);
    const mx = c.x + Math.cos(aim) * c.r * 0.85;
    const my = c.y + Math.sin(aim) * c.r * 0.85;
    const dm = len(o.x - mx, o.y - my);
    const range = vortexRange(c);
    if (dm > range * THREAT.inhaleReach || dm < c.r * 0.6) {
      return undefined;
    }
    const px = (mx - o.x) / dm;
    const py = (my - o.y) / dm;
    const cross = Math.abs(px * meal.dirY - py * meal.dirX);
    if (cross < Math.sin(THREAT.crossAngle) || px * meal.dirX + py * meal.dirY < -0.2) {
      return undefined;
    }
    return {
      kind: "inhale",
      role: "meal",
      meal: o.id,
      h0: aim,
      k: 0,
      v: 1,
      len: 0,
      aim,
      qx: o.x,
      qy: o.y,
      score:
        Math.abs(meal.eta - THREAT.inhaleTell - 0.6) * 0.3 +
        (1 - cross) * 0.4 +
        this.rng.next() * 0.05,
    };
  }

  private bodyAt(c: Creature, plan: Plan, t: number, tell: number, u: number): number {
    if (plan.kind === "inhale") {
      BODY.x = c.x;
      BODY.y = c.y;
      return c.r + THREAT.inhalePad * u;
    }
    if (t < tell || plan.kind === "fan") {
      BODY.x = c.x;
      BODY.y = c.y;
      return c.r;
    }
    arcPoint(c.x, c.y, plan.h0, plan.k, Math.min(plan.len, (t - tell) * plan.v), BODY);
    return c.r;
  }

  private openRoute(c: Creature, plan: Plan, meal: Meal, host: ThreatHost): boolean {
    const p = host.player;
    const u = p.r;
    const reach = host.topSpeed * THREAT.routeHorizon;
    const alts: Array<{ o: Creature; d: number }> = [];
    const blockers: Array<Creature> = [];
    for (const o of host.creatures) {
      if (!o.alive || o === c || o === meal.c) {
        continue;
      }
      const d = len(o.x - p.x, o.y - p.y);
      if (this.edibleOnScreen(host, o) && o.r >= u * 0.18) {
        alts.push({ o, d });
      } else if ((o.species.hazard || o.r >= host.edibleR) && d < reach + o.r + u) {
        blockers.push(o);
      }
    }
    alts.sort((a, b) => a.d - b.d);
    const n = Math.min(alts.length, THREAT.routeAlts);
    for (let i = 0; i < n; i++) {
      if (this.routeClear(alts[i].o, c, plan, blockers, host)) {
        return true;
      }
    }
    return false;
  }

  private routeClear(
    o: Creature,
    c: Creature,
    plan: Plan,
    blockers: ReadonlyArray<Creature>,
    host: ThreatHost,
  ): boolean {
    const p = host.player;
    const u = p.r;
    const top = host.topSpeed;
    const step = THREAT.routeStep;
    const accel = ((1.9 * top) / Math.max(0.2, host.reversal)) * step;
    const margin = THREAT.routeMargin * u;
    const tell = tellFor(plan.kind, c);
    const needleR = Math.max(THREAT.needleMin, u * THREAT.needleR);
    const vn = THREAT.fanSpeed * top;
    let x = p.x;
    let y = p.y;
    let vx = p.vx;
    let vy = p.vy;
    for (let t = step; t <= THREAT.routeHorizon; t += step) {
      const ox = o.x + o.vx * t * 0.5;
      const oy = o.y + o.vy * t * 0.5;
      const d = len(ox - x, oy - y) || 1;
      let wx = ((ox - x) / d) * top - vx;
      let wy = ((oy - y) / d) * top - vy;
      const w = len(wx, wy);
      if (w > accel) {
        wx *= accel / w;
        wy *= accel / w;
      }
      vx += wx;
      vy += wy;
      x += vx * step;
      y += vy * step;
      const br = this.bodyAt(c, plan, t, tell, u);
      if (len(BODY.x - x, BODY.y - y) < u + br + margin) {
        return false;
      }
      if (plan.kind === "fan" && t >= tell) {
        const mx = c.x + Math.cos(plan.aim) * c.r * 0.9;
        const my = c.y + Math.sin(plan.aim) * c.r * 0.9;
        const s = (t - tell) * vn;
        for (const off of [-THREAT.fanSpread, 0, THREAT.fanSpread]) {
          const nx = mx + Math.cos(plan.aim + off) * s;
          const ny = my + Math.sin(plan.aim + off) * s;
          if (len(nx - x, ny - y) < u + needleR + margin) {
            return false;
          }
        }
      }
      const tb = Math.min(t, 1);
      for (const b of blockers) {
        if (len(b.x + b.vx * tb - x, b.y + b.vy * tb - y) < u + b.r + margin) {
          return false;
        }
      }
      if (len(ox - x, oy - y) < u + o.r) {
        return true;
      }
    }
    return false;
  }

  private planFan(c: Creature, meal: Meal, host: ThreatHost, keep = 0): Plan | undefined {
    const p = host.player;
    const u = p.r;
    const vn = THREAT.fanSpeed * host.topSpeed;
    const d0 = len(meal.c.x - c.x, meal.c.y - c.y);
    if (d0 < THREAT.fanNear * u * (keep > 0 ? 0.5 : 1) || d0 > THREAT.fanFar * u) {
      return undefined;
    }
    const show = keep > 0 && meal.value === 0;
    if (keep === 0 && host.graceR > 0) {
      keep = host.graceR + THREAT.graceMargin * u;
    }
    if (keep > 0) {
      const aim = Math.atan2(meal.c.y - c.y, meal.c.x - c.x);
      const mx = c.x + Math.cos(aim) * c.r;
      const my = c.y + Math.sin(aim) * c.r;
      const clear = keep + 2 * u + Math.max(THREAT.needleMin, u * THREAT.needleR);
      for (const o of [-THREAT.fanSpread, 0, THREAT.fanSpread]) {
        const dx = Math.cos(aim + o);
        const dy = Math.sin(aim + o);
        const along = (p.x - mx) * dx + (p.y - my) * dy;
        const miss =
          along <= 0 ? len(p.x - mx, p.y - my) : Math.abs((p.x - mx) * dy - (p.y - my) * dx);
        if (miss < clear) {
          return undefined;
        }
      }
    }
    if (show) {
      const aim = Math.atan2(meal.c.y - c.y, meal.c.x - c.x);
      return {
        kind: "fan",
        role: "show",
        meal: meal.c.id,
        h0: aim,
        k: 0,
        v: vn,
        len: 0,
        aim,
        qx: meal.c.x,
        qy: meal.c.y,
        score: d0 / vn,
      };
    }
    const tArr = THREAT.fanTell + Math.max(0, d0 - c.r) / vn;
    if (tArr < meal.eta - 0.3 || tArr > meal.eta + 1.2) {
      return undefined;
    }
    const lead = Math.min(tArr, meal.eta);
    const qx = meal.c.x + meal.c.vx * lead * 0.5;
    const qy = meal.c.y + meal.c.vy * lead * 0.5;
    const aim = Math.atan2(qy - c.y, qx - c.x);
    const toP = Math.atan2(p.y - c.y, p.x - c.x);
    const gapP = len(p.x - c.x, p.y - c.y) - c.r - p.r;
    if (
      Math.abs(wrapAngle(toP - aim)) < THREAT.fanSpread * 1.6 &&
      gapP < vn * (THREAT.fanTell + 0.5)
    ) {
      return undefined;
    }
    const score = Math.abs(tArr - meal.eta) + this.rng.next() * 0.05;
    return {
      kind: "fan",
      role: "meal",
      meal: meal.c.id,
      h0: aim,
      k: 0,
      v: vn,
      len: 0,
      aim,
      qx,
      qy,
      score,
    };
  }

  private commit(c: Creature, plan: Plan, host: ThreatHost): void {
    const t = host.time;
    const p = host.player;
    const tell = tellFor(plan.kind, c);
    const rest = plan.kind === "curl" ? THREAT.curlRest : plan.kind === "bow" ? THREAT.bowRest : 0;
    const sweep =
      plan.kind === "fan"
        ? 0
        : plan.kind === "claim"
          ? Math.min(plan.len / plan.v, THREAT.routeHorizon) + THREAT.claimHold
          : plan.kind === "inhale"
            ? THREAT.inhaleHold
            : plan.len / plan.v;
    const meal = host.byId(plan.meal);
    const a: Attack = {
      id: c.id,
      kind: plan.kind,
      role: plan.role,
      meal: plan.meal,
      t0: t,
      fireAt: t + tell,
      endAt: t + tell + sweep,
      restUntil: t + tell + sweep + rest,
      side: plan.kind === "fan" ? (this.rng.next() < 0.5 ? -1 : 1) : Math.sign(plan.k) || 1,
      x0: c.x,
      y0: c.y,
      h0: plan.h0,
      k: plan.k,
      v: plan.v,
      len: plan.len,
      aim: plan.aim,
      qx: plan.qx,
      qy: plan.qy,
      needleR: Math.max(THREAT.needleMin, p.r * THREAT.needleR),
      needleV: THREAT.fanSpeed * host.topSpeed,
      fired: false,
      seen: this.seen.has(c.id),
      mx: meal?.x ?? plan.qx,
      my: meal?.y ?? plan.qy,
    };
    if (plan.kind === "claim") {
      c.mode = 0;
      c.timer = 0;
    }
    this.attacks.set(c.id, a);
    this.lastCommit = t;
    if (this.metrics.firstAt[plan.kind] < 0) {
      this.metrics.firstAt[plan.kind] = Math.round(t * 100) / 100;
      this.lastDebut = t;
    }
    this.metrics.tells[plan.kind]++;
    this.metrics.roles[plan.role]++;
    c.telegraph = tell;
    c.telegraphKind = DISH_TELL[plan.kind];
    host.emit({ type: "dishTell", id: c.id, kind: plan.kind, x: c.x, y: c.y, side: a.side });
  }
}

export function reversalOf(step: (vx: number, dt: number) => number, top: number): number {
  const dt = 1 / 240;
  let vx = -top;
  let t = 0;
  while (vx < 0.9 * top && t < 5) {
    vx = step(vx, dt);
    t += dt;
  }
  return t;
}

import type { Steer } from "./behaviors.ts";
import { DISH_PRESSURE } from "./dishPressure.ts";
import { approachAngle, clamp, clamp01, len, lerp, wrapAngle } from "./math.ts";
import { slideOnDish } from "./player.ts";
import type { PlayerBody } from "./player.ts";
import type { Rng } from "./rng.ts";
import {
  coneAccel,
  playerPulseCap,
  PULSE,
  PULSE_TELL,
  pullEnvelope,
  pulseReach,
} from "./rotiferPulse.ts";
import type { PulseVec } from "./rotiferPulse.ts";
import { SPECIES } from "./species.ts";
import {
  clearOfControls,
  CommitSlots,
  inView,
  ThreatGate,
  touchesView,
  underControl,
} from "./threatGate.ts";
import type {
  CoverNumbers,
  RailKind,
  RailSource,
  Sight,
  StageThreats,
  ThreatHost,
  ThreatReader,
} from "./threatGate.ts";
import { TUNING } from "./tuning.ts";
import type { Creature } from "./types.ts";

export type { ThreatHost, ThreatPlayer } from "./threatGate.ts";

export type DishAttackKind = "curl" | "fan" | "bow" | "claim" | "inhale";
export type DishAttackRole = "meal" | "exit" | "show" | "lane";

const DISH_TELL = {
  curl: 31,
  fan: 32,
  bow: 33,
  claim: 1,
  inhale: PULSE_TELL,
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
  bornAge: -1,
  soloR: 15,
  openAt: 4,
  claimAhead: 3.2,
  claimLate: 0.8,
  claimHold: 1.6,
  claimFirst: 0.6,
  routeStep: 0.05,
  routeHorizon: 3,
  routeMargin: 0.5,
  routeAlts: 6,
  tellReach: 2,
  zoneSlack: 0.5,
  zoneStep: 0.05,
} as const;

const KIND_OF = new Map<string, DishAttackKind>([
  ["bacillus", "curl"],
  ["vibrio", "fan"],
  ["paramecium", "bow"],
  ["amoeba", "claim"],
]);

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
  lockAt: number;
  locked: boolean;
  goal: number;
}

export interface PulseState {
  aim: number;
  prey: number;
  player: number;
  live: boolean;
}

interface PulseAim {
  aim: number;
  meal: Creature | undefined;
}

export interface DishTellView {
  kind: DishAttackKind;
  phase: "tell" | "sweep" | "rest";
  u: number;
  side: number;
  k: number;
  aim: number;
  since: number;
  locked: boolean;
}

interface ThreatMetrics {
  tells: Record<DishAttackKind, number>;
  fired: Record<DishAttackKind, number>;
  cancelled: number;
  cut: number;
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
const COVER: CoverNumbers = {
  reach: THREAT.tellReach,
  slack: THREAT.zoneSlack,
  step: THREAT.zoneStep,
};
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
      return PULSE.gape;
  }
}

function cancelReason(
  c: Creature,
  host: ThreatHost,
  blocked: boolean,
  gone: boolean,
): "blocked" | "lost-target" | "interrupted" | "stunned" | "phase-end" {
  if (!host.active) {
    return "phase-end";
  }
  if (c.stun > 0) {
    return "stunned";
  }
  if (blocked) {
    return "blocked";
  }
  return gone && c.r >= host.edibleR ? "lost-target" : "interrupted";
}

function stepBody(host: ThreatHost, body: PlayerBody, mx: number, my: number, dt: number): void {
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

export class DishThreats implements StageThreats, ThreatReader {
  private readonly rng: Rng;
  private readonly attacks = new Map<number, Attack>();
  private readonly cool = new Map<number, number>();
  private readonly slots = new CommitSlots(DISH_PRESSURE);
  private lastCommit = Number.NEGATIVE_INFINITY;
  private lastDebut = Number.NEGATIVE_INFINITY;
  private travelX = 0;
  private travelY = 0;
  private travelSteady = 0;
  private readonly pulseTry = new Map<number, number>();
  private lastPulse = Number.NEGATIVE_INFINITY;
  readonly metrics: ThreatMetrics = {
    tells: { curl: 0, fan: 0, bow: 0, claim: 0, inhale: 0 },
    fired: { curl: 0, fan: 0, bow: 0, claim: 0, inhale: 0 },
    cancelled: 0,
    cut: 0,
    heldBack: 0,
    roles: { meal: 0, exit: 0, show: 0, lane: 0 },
    firstAt: { curl: -1, fan: -1, bow: -1, claim: -1, inhale: -1 },
  };

  readonly gate: ThreatGate = new ThreatGate(
    {
      visible: THREAT.visibleBudget,
      edge: THREAT.edgeBudget,
      bornAge: THREAT.bornAge,
      heldGap: THREAT.heldGap,
    },
    this.metrics,
  );

  constructor(rng: Rng) {
    this.rng = rng;
  }

  get budget(): number {
    return this.gate.budget;
  }

  get hidden(): number {
    return this.gate.hidden;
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
      locked: time >= a.lockAt,
    };
  }

  recue(time: number): void {
    this.gate.recue(time);
  }

  updateBudgets(reversal: number): void {
    this.gate.updateBudgets(reversal);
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
    if (a.kind === "inhale") {
      this.drivePulse(c, a, host, dt);
    }
    out.ax = -c.vx * 4;
    out.ay = -c.vy * 4;
    if (a.kind === "inhale") {
      out.cap = 4;
      return true;
    }
    const meal = host.byId(a.meal);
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
    this.gate.update(host, this);
    this.advance(host);
    if (host.active && host.player.alive) {
      this.trackChase(host, dt);
      this.plan(host);
      this.planPulse(host);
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
      const contest = a.kind === "claim";
      const unread = a.kind === "inhale" && t < a.endAt && !this.lipRead(c, a.aim, a.t0, host);
      const blocked =
        !unread &&
        a.kind === "inhale" &&
        !a.fired &&
        !a.locked &&
        t >= a.lockAt &&
        this.lockPulse(c, a, host);
      const gone = contest && !host.byId(a.meal)?.alive;
      if (!a.fired && (flipped || unread || blocked || gone)) {
        this.attacks.delete(id);
        c.telegraph = 0;
        c.telegraphKind = 0;
        this.metrics.cancelled++;
        this.cool.set(id, t + THREAT.creatureCool);
        host.emit({ type: "tellCancel", id, reason: cancelReason(c, host, blocked, gone) });
        continue;
      }
      if (!a.fired && t >= a.fireAt) {
        this.fire(c, a, host);
      }
      if (a.fired && ((flipped && a.kind !== "fan") || unread) && t < a.endAt) {
        a.endAt = t;
        a.restUntil = t;
        if (unread) {
          this.metrics.cut++;
        }
      }
      if (a.fired && contest && !host.byId(a.meal)?.alive) {
        a.endAt = Math.min(a.endAt, t);
        a.restUntil = Math.min(a.restUntil, t);
      }
      if (a.fired && t >= a.restUntil) {
        this.attacks.delete(id);
        c.telegraphKind = 0;
        this.cool.set(id, t + (a.kind === "inhale" ? PULSE.cool : THREAT.creatureCool));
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
        this.gate.adopt(n.id, c.id, a.seen ? a.t0 : undefined);
      }
      a.endAt = host.time;
      a.restUntil = host.time + 0.45;
    } else {
      a.x0 = c.x;
      a.y0 = c.y;
    }
    host.emit({ type: "dishFire", id: c.id, kind: a.kind, x: c.x, y: c.y });
  }

  tracked(c: Creature, host: ThreatHost): boolean {
    return c.species.hazard || (c.r >= host.edibleR && c.species.spawnWeight > 0);
  }

  sight(c: Creature, host: ThreatHost): Sight {
    const v = host.view;
    if (!touchesView(v, c.x, c.y, c.r)) {
      return "hidden";
    }
    return underControl(v, host.zones, c.x, c.y) ? "covered" : "seen";
  }

  railed(c: Creature, host: ThreatHost): boolean {
    const v = host.view;
    const p = host.player;
    const ex = Math.max(v.x - c.x, 0, c.x - (v.x + v.w));
    const ey = Math.max(v.y - c.y, 0, c.y - (v.y + v.h));
    const out = len(ex, ey) - c.r;
    if (out > Math.max(v.w, v.h) * THREAT.railScreens) {
      return false;
    }
    if (this.attacks.has(c.id)) {
      return true;
    }
    const dx = p.x - c.x;
    const dy = p.y - c.y;
    const d = len(dx, dy) || 1;
    if (c.species.hazard) {
      const cx = v.x + v.w / 2;
      const cy = v.y + v.h / 2;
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

  incoming(_c: Creature, _host: ThreatHost): boolean {
    return true;
  }

  railSources(host: ThreatHost): Array<RailSource> {
    return this.gate.railSources(host, this, (c) => this.railKind(c));
  }

  private railKind(c: Creature): RailKind {
    const a = this.attacks.get(c.id);
    return c.species.hazard ? "volley" : a && a.kind !== "fan" ? "sweep" : a ? "volley" : "mother";
  }

  allowHit(c: Creature, host: ThreatHost): boolean {
    return this.gate.allowHit(c, host, this);
  }

  forget(id: number): void {
    this.gate.forget(id);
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
    if (this.crowded(host)) {
      return;
    }
    const active = [...this.attacks.values()].filter((a) => !a.fired || t < a.endAt);
    const cap = host.progress >= THREAT.overlapAt ? 2 : 1;
    if (active.filter((a) => a.kind !== "inhale").length >= cap) {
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
          if (!kind || on.length > 0) {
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
    if (kind === "claim" && host.graceR > 0) {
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
    if (!inView(host.view, c.x, c.y, c.r) || this.gate.age(c.id, t) < THREAT.seenBefore) {
      return undefined;
    }
    if (!clearOfControls(c, tellFor(kind, c), host, COVER)) {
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
    const t = host.time;
    if (!this.slots.ready(t)) {
      return false;
    }
    if (!inView(host.view, c.x, c.y, c.r) || this.gate.age(c.id, t) < THREAT.seenBefore) {
      return false;
    }
    if (!clearOfControls(c, c.species.params.alertTime ?? 0.75, host, COVER)) {
      return false;
    }
    let hunters = 0;
    for (const o of host.creatures) {
      if (
        o.alive &&
        o.species.behavior === "hunt" &&
        o.r >= host.edibleR &&
        (o.mode === HUNT_ALERT || o.mode === HUNT_CHASE || this.attacks.has(o.id))
      ) {
        hunters++;
      }
    }
    if (!this.slots.room(hunters, host.progress) || this.crowded(host)) {
      return false;
    }
    this.slots.take(t);
    return true;
  }

  private crowded(host: ThreatHost): boolean {
    if (host.player.r > THREAT.soloR) {
      return false;
    }
    const t = host.time;
    for (const a of this.attacks.values()) {
      if (!a.fired || t < a.endAt) {
        return true;
      }
    }
    return host.creatures.some(
      (o) =>
        o.alive &&
        o.species.behavior === "hunt" &&
        o.r >= host.edibleR &&
        (o.mode === HUNT_ALERT || o.mode === HUNT_CHASE),
    );
  }

  pull(c: Creature, t: number): PulseState | undefined {
    const a = this.attacks.get(c.id);
    if (!a || a.kind !== "inhale" || t >= a.endAt) {
      return undefined;
    }
    if (!a.fired) {
      const u = clamp01((t - a.t0) / (a.fireAt - a.t0));
      return { aim: a.aim, prey: PULSE.preyGape * u * u, player: 0, live: false };
    }
    return {
      aim: a.aim,
      prey: 1,
      player: pullEnvelope(t - a.fireAt, a.endAt - t),
      live: true,
    };
  }

  holdsHeading(c: Creature): boolean {
    return this.attacks.get(c.id)?.kind === "inhale";
  }

  private lipRead(c: Creature, aim: number, since: number, host: ThreatHost): boolean {
    if (this.gate.resumed >= since) {
      return false;
    }
    const v = host.view;
    const r = c.r * PULSE.lip;
    const ax = Math.cos(aim);
    const ay = Math.sin(aim);
    const mx = c.x + ax * c.r * PULSE.mouth;
    const my = c.y + ay * c.r * PULSE.mouth;
    for (const s of [-1, 0, 1]) {
      const x = mx - ay * c.r * PULSE.lipSpan * s;
      const y = my + ax * c.r * PULSE.lipSpan * s;
      if (!inView(v, x, y, r) || underControl(v, host.zones, x, y, r)) {
        return false;
      }
    }
    return true;
  }

  private planPulse(host: ThreatHost): void {
    const t = host.time;
    if (t < THREAT.openAt || host.graceR > 0 || t - this.lastPulse < PULSE.gap) {
      return;
    }
    for (const a of this.attacks.values()) {
      if (a.kind === "inhale" && a.endAt > t + PULSE.gape) {
        return;
      }
    }
    if (this.crowded(host)) {
      return;
    }
    const seen = Math.max(THREAT.seenBefore, this.gate.budget - PULSE.gape);
    for (const c of host.creatures) {
      if (!c.alive || c.species.id !== "rotifer" || c.stun > 0 || this.attacks.has(c.id)) {
        continue;
      }
      if (c.r < host.edibleR * 1.05) {
        continue;
      }
      if (
        (this.cool.get(c.id) ?? Number.NEGATIVE_INFINITY) > t ||
        (this.pulseTry.get(c.id) ?? Number.NEGATIVE_INFINITY) > t
      ) {
        continue;
      }
      if (this.metrics.firstAt.inhale < 0 && t - this.lastDebut < THREAT.debutGap) {
        continue;
      }
      if (!inView(host.view, c.x, c.y, c.r) || this.gate.age(c.id, t) < seen) {
        continue;
      }
      if (!clearOfControls(c, PULSE.gape, host, COVER)) {
        continue;
      }
      const aim = this.pulseAim(c, host);
      if (!aim) {
        continue;
      }
      this.pulseTry.set(c.id, t + PULSE.retry);
      if (!this.lipRead(c, aim.aim, t, host) || !this.lipRead(c, c.heading, t, host)) {
        continue;
      }
      if (!this.lanesApart(c, aim.aim, host) || !this.exitOpen(c, aim.aim, host, PULSE.gape)) {
        continue;
      }
      this.commitPulse(c, aim, host);
      return;
    }
  }

  private pulseAim(c: Creature, host: ThreatHost): PulseAim | undefined {
    const p = host.player;
    const reach = pulseReach(c) * (1 - PULSE.reachFade);
    const turn = PULSE.turn * (PULSE.gape - PULSE.lock);
    const sp = len(p.vx, p.vy);
    const mouth = c.r * PULSE.mouth;
    let best: PulseAim | undefined;
    let bestValue = 0;
    if (sp >= host.topSpeed * THREAT.chaseSpeed) {
      const ux = p.vx / sp;
      const uy = p.vy / sp;
      const cone = Math.cos(THREAT.chaseCone);
      for (const o of host.creatures) {
        if (!this.edibleOnScreen(host, o) || o.r < p.r * PULSE.mealMin) {
          continue;
        }
        if (o.r >= c.r * PULSE.preyRatio) {
          continue;
        }
        const dx = o.x - p.x;
        const dy = o.y - p.y;
        const d = len(dx, dy) || 1;
        if ((dx * ux + dy * uy) / d < cone) {
          continue;
        }
        const eta = Math.max(0, d - p.r - o.r) / sp;
        if (eta > THREAT.routeEta) {
          continue;
        }
        const aim = Math.atan2(o.y - c.y, o.x - c.x);
        const dm = len(o.x - c.x, o.y - c.y) - mouth;
        if (Math.abs(wrapAngle(aim - c.heading)) > turn || dm > reach || dm < c.r * 0.6) {
          continue;
        }
        const value = (o.r * o.r) / (eta + 0.35);
        if (value > bestValue) {
          bestValue = value;
          best = { aim, meal: o };
        }
      }
    }
    if (best) {
      return best;
    }
    const dx = c.x - p.x;
    const dy = c.y - p.y;
    const d = len(dx, dy) || 1;
    const closing = (p.vx * dx + p.vy * dy) / d;
    if (closing < host.topSpeed * PULSE.approach) {
      return undefined;
    }
    const lead = Math.min(PULSE.gape, Math.max(0, d - c.r * 1.5 - p.r) / closing);
    const fx = p.x + p.vx * lead;
    const fy = p.y + p.vy * lead;
    const aim = Math.atan2(fy - c.y, fx - c.x);
    const dm = len(fx - c.x, fy - c.y) - mouth - p.r;
    if (Math.abs(wrapAngle(aim - c.heading)) > turn || dm > reach) {
      return undefined;
    }
    return { aim, meal: undefined };
  }

  private lanesApart(c: Creature, aim: number, host: ThreatHost): boolean {
    const p = host.player;
    const t = host.time;
    const qx = c.x + Math.cos(aim) * c.r * PULSE.mouth;
    const qy = c.y + Math.sin(aim) * c.r * PULSE.mouth;
    const b0 = Math.atan2(qy - p.y, qx - p.x);
    for (const a of this.attacks.values()) {
      if (a.fired && t >= a.endAt) {
        continue;
      }
      const b = Math.atan2(a.qy - p.y, a.qx - p.x);
      if (Math.abs(wrapAngle(b - b0)) < THREAT.overlapApart) {
        return false;
      }
    }
    return true;
  }

  private exitOpen(c: Creature, aim: number, host: ThreatHost, delay: number): boolean {
    const p = host.player;
    const u = p.r;
    const keep = PULSE.clearance * u;
    const mx = c.x + Math.cos(aim) * c.r * PULSE.mouth;
    const my = c.y + Math.sin(aim) * c.r * PULSE.mouth;
    const reach = pulseReach(c);
    const cap = playerPulseCap(u);
    const end = Math.max(delay + PULSE.pull, PULSE.proofMin);
    const step = PULSE.proofStep;
    const top = host.topSpeed;
    const blockers: Array<Creature> = [];
    for (const o of host.creatures) {
      if (!o.alive || o === c || (!o.species.hazard && o.r < host.edibleR)) {
        continue;
      }
      if (len(o.x - p.x, o.y - p.y) < top * end + o.r + u + len(o.vx, o.vy)) {
        blockers.push(o);
      }
    }
    const sp = len(p.vx, p.vy);
    const hold = Math.max(sp, top);
    const hx = sp > 1 ? p.vx / hold : 0;
    const hy = sp > 1 ? p.vy / hold : 0;
    const dash = p.lunge ?? 0;
    const react = Math.ceil(PULSE.react / step - 1e-9);
    const n = PULSE.headings;
    const ok: Array<boolean> = [];
    const body: PlayerBody = { x: 0, y: 0, vx: 0, vy: 0, r: u };
    const pull: PulseVec = { x: 0, y: 0 };
    for (let j = 0; j < n; j++) {
      const dx = Math.cos((j * 2 * Math.PI) / n);
      const dy = Math.sin((j * 2 * Math.PI) / n);
      body.x = p.x;
      body.y = p.y;
      body.vx = p.vx;
      body.vy = p.vy;
      let clear = true;
      for (let i = 1; i * step <= end + 1e-9 && clear; i++) {
        const t = i * step;
        if (t > dash + 1e-9) {
          if (dash > 0 && t - step <= dash + 1e-9) {
            const s = len(body.vx, body.vy) || 1;
            body.vx = (body.vx / s) * top * TUNING.lunge.exitMult;
            body.vy = (body.vy / s) * top * TUNING.lunge.exitMult;
          }
          stepBody(host, body, i <= react ? hx : dx, i <= react ? hy : dy, step);
          if (t > delay && t <= delay + PULSE.pull) {
            coneAccel(mx, my, aim, reach, body.x, body.y, cap, pull);
            body.vx += pull.x * step;
            body.vy += pull.y * step;
          }
        }
        body.x += body.vx * step;
        body.y += body.vy * step;
        slideOnDish(body, host.arenaR, TUNING.player.wallFriction, step);
        if (len(body.x - c.x, body.y - c.y) - c.r - u < keep) {
          clear = false;
          break;
        }
        const tb = Math.min(t, 1);
        for (const b of blockers) {
          if (len(b.x + b.vx * tb - body.x, b.y + b.vy * tb - body.y) - b.r - u < keep) {
            clear = false;
            break;
          }
        }
      }
      ok.push(clear);
    }
    const d = len(p.x, p.y) || 1;
    const rim = host.arenaR - d - u < PULSE.rimBand;
    for (let j = 0; j < n; j++) {
      const k = (j + 1) % n;
      if (!ok[j] || !ok[k]) {
        continue;
      }
      if (!rim) {
        return true;
      }
      for (const i of [j, k]) {
        const a = (i * 2 * Math.PI) / n;
        if (-(Math.cos(a) * p.x + Math.sin(a) * p.y) / d > PULSE.inward) {
          return true;
        }
      }
    }
    return false;
  }

  private commitPulse(c: Creature, aim: PulseAim, host: ThreatHost): void {
    const t = host.time;
    const role: DishAttackRole = aim.meal ? "meal" : "lane";
    const qx = c.x + Math.cos(aim.aim) * c.r * PULSE.mouth;
    const qy = c.y + Math.sin(aim.aim) * c.r * PULSE.mouth;
    const fireAt = t + PULSE.gape;
    const endAt = fireAt + PULSE.pull;
    this.attacks.set(c.id, {
      id: c.id,
      kind: "inhale",
      role,
      meal: aim.meal?.id ?? 0,
      t0: t,
      fireAt,
      endAt,
      restUntil: endAt + PULSE.slack,
      side: 1,
      x0: c.x,
      y0: c.y,
      h0: aim.aim,
      k: 0,
      v: 0,
      len: 0,
      aim: c.heading,
      qx,
      qy,
      needleR: 0,
      needleV: 0,
      fired: false,
      seen: this.gate.seen.has(c.id),
      mx: aim.meal?.x ?? qx,
      my: aim.meal?.y ?? qy,
      lockAt: fireAt - PULSE.lock,
      locked: false,
      goal: aim.aim,
    });
    if (this.metrics.firstAt.inhale < 0) {
      this.metrics.firstAt.inhale = Math.round(t * 100) / 100;
      this.lastDebut = t;
    }
    this.lastPulse = t;
    this.metrics.tells.inhale++;
    this.metrics.roles[role]++;
    c.telegraph = PULSE.gape;
    c.telegraphKind = PULSE_TELL;
    host.emit({
      type: "dishTell",
      id: c.id,
      kind: "inhale",
      x: c.x,
      y: c.y,
      side: 1,
      target: role,
    });
  }

  private lockPulse(c: Creature, a: Attack, host: ThreatHost): boolean {
    a.locked = true;
    const blocked = !this.exitOpen(c, a.aim, host, Math.max(0, a.fireAt - host.time));
    if (!blocked) {
      host.emit({ type: "attackLock", id: c.id });
    }
    return blocked;
  }

  private drivePulse(c: Creature, a: Attack, host: ThreatHost, dt: number): void {
    const t = host.time;
    const telling = t < a.fireAt;
    if (!a.locked && t < a.lockAt) {
      const meal = a.meal ? host.byId(a.meal) : undefined;
      if (meal?.alive) {
        a.goal = Math.atan2(meal.y - c.y, meal.x - c.x);
      } else if (!a.meal) {
        const p = host.player;
        const lead = Math.max(0, a.fireAt - t);
        a.goal = Math.atan2(p.y + p.vy * lead - c.y, p.x + p.vx * lead - c.x);
      }
      a.aim = approachAngle(a.aim, a.goal, PULSE.turn * dt);
    } else {
      c.vx = 0;
      c.vy = 0;
    }
    c.heading = a.aim;
    a.qx = c.x + Math.cos(a.aim) * c.r * PULSE.mouth;
    a.qy = c.y + Math.sin(a.aim) * c.r * PULSE.mouth;
    c.telegraph = telling ? Math.max(0.001, a.fireAt - t) : 0;
    c.telegraphKind = telling ? PULSE_TELL : 0;
    if (!telling) {
      c.vortex = 1;
    }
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

  private static bodyAt(c: Creature, plan: Plan, t: number, tell: number): number {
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
      if (DishThreats.routeClear(alts[i].o, c, plan, blockers, host)) {
        return true;
      }
    }
    return false;
  }

  static routeClear(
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
      const br = DishThreats.bodyAt(c, plan, t, tell);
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
      seen: this.gate.seen.has(c.id),
      mx: meal?.x ?? plan.qx,
      my: meal?.y ?? plan.qy,
      lockAt: t + tell,
      locked: true,
      goal: plan.aim,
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
    host.emit({
      type: "dishTell",
      id: c.id,
      kind: plan.kind,
      x: c.x,
      y: c.y,
      side: a.side,
      target: plan.role,
    });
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

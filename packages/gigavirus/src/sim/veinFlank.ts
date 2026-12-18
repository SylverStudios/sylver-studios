import type { Steer } from "./behaviors.ts";
import { DEBUT } from "./director.ts";
import { approachAngle, len, wrapAngle } from "./math.ts";
import { touchesView, underControl } from "./threatGate.ts";
import type { ThreatHost } from "./threatGate.ts";
import type { Vec2 } from "./twists.ts";
import type { Creature } from "./types.ts";
import {
  veinCommitted,
  veinFree,
  veinRecovering,
  veinSettle,
  veinTelling,
} from "./veinBehaviors.ts";
import { veinExitClear, veinReact } from "./veinExit.ts";

/** A hunter Flanker may carry: its species, the size band (0-4) of her feed it flanks in, and its legal turn rate. */
export interface FlankHunter {
  species: string;
  band: number;
  turn: number;
}

/**
 * Resistance R2, Flanker. Once per Vein, one red hunter whose species has already shown her a
 * normal warning and release this run, drifting free (its ordinary pre-alert approach), instead
 * comes to a point beside her lane on the outside of its bend, holds its broad side there (facing
 * along the lane, well off the line to her) for a continuous `hold` seconds whole in the usable
 * view, pivots in at its own turn rate, and only then may start its ordinary warning, with every
 * usual gate and clock. A wave-2 Lymphocyte first; a wave-3 Neutrophil only if no bank began in
 * wave 2. Once a bank shows, the chance is spent. It draws no random numbers.
 */
export const VEIN_FLANK = {
  hunters: [
    { species: "lymphocyte", band: 1, turn: 5 },
    { species: "neutrophil", band: 2, turn: 3 },
  ] as ReadonlyArray<FlankHunter>,
  /** Seconds of her travel over which her direction must hold steady, and how far it may swing (rad). */
  steady: 0.25,
  swing: 0.35,
  /** Her ground speed, as a share of top speed, below which no flank starts. */
  minPace: 0.45,
  /** Starting bearing from her travel direction, degrees. */
  bearing: [25, 95] as const,
  /** Farthest start, in view diagonals from her. */
  near: 0.9,
  /** The lane point: this many seconds of her travel ahead, this far off her line past both bodies (her radii). */
  ahead: 1.6,
  off: 1.4,
  /** The lane's bend (rad, current ahead against her travel) below which it counts as straight, and above which as ambiguous. */
  straight: 0.12,
  sharp: 1.2,
  /** Room the outside needs at its point, and the other side for a steerable exit (her radii). */
  room: 1,
  exit: 2,
  /** The continuous broadside, whole in the usable view. */
  hold: 0.55,
  /** Broadside: facing along the lane within `along`, and at least `broad` off the line to her (degrees). */
  along: 30,
  broad: 55,
  /** Turned in: facing within this of the line to her (degrees). */
  facing: 20,
  /** Seconds a pivot is planned to take, for the travel-time check. */
  pivotTime: 0.4,
  /** Spare seconds before she is abeam, and room kept off the screen's side edge (its radii). */
  spare: 0.6,
  edge: 0.6,
  /** A bank starts only this far (its radii) inside the usable view, so a camera breath does not end it. */
  settle: 0.35,
  /** Its swim along the lane while it holds, as a share of its ordinary top speed. */
  holdPace: 1,
  /** How far off her line it banks, as a share of its sense past both bodies. */
  senseShare: 0.75,
  /** Seconds the approach may take to reach the lane, and after its pivot for the alert to start. */
  giveUp: 3,
  alertBy: 1.5,
  /** Seconds after a class card or a draft's return before a flank may start. */
  afterCard: 3,
  afterRecue: 1.5,
  /** Her travel may swing this far (rad) from the lane before the side counts as lost. */
  lost: 1,
  /** Before its bank, the lane follows her line unless she turns back past this (rad). */
  reverse: 1.75,
  /** Her line counts as riding the current within this many degrees of it. */
  ride: 60,
} as const;

const EDGES = [15, 22.5, 32.5, 47.5];

function bandOf(r: number): number {
  let n = 0;
  while (n < EDGES.length && r >= EDGES[n]) {
    n++;
  }
  return n;
}

const DEG = Math.PI / 180;

type Phase = "go" | "hold" | "pivot" | "out";

export interface FlankMetrics {
  admitted: number;
  moved: number;
  banks: number;
  pivots: number;
  alerted: number;
  spent: number;
  refused: Record<string, number>;
}

const FLOW: Vec2 = { x: 0, y: 0 };

export class VeinFlank {
  private id = 0;
  private kind: FlankHunter | undefined;
  private side = 0;
  private lat = 0;
  private entering = false;
  private phase: Phase = "go";
  private since = 0;
  private held = 0;
  private turnedAt = 0;
  private banked = false;
  private spent = false;
  private recuedAt = Number.NEGATIVE_INFINITY;
  private step = 0;
  private clock = 0;
  private host: ThreatHost | undefined;
  private readonly lane = { x: 0, y: 0, ux: 0, uy: 0 };
  private readonly taught = new Set<string>();
  /** Her ground velocity over the last `steady` seconds: time, vx, vy. */
  private readonly trail: Array<number> = [];
  readonly metrics: FlankMetrics = {
    admitted: 0,
    moved: 0,
    banks: 0,
    pivots: 0,
    alerted: 0,
    spent: 0,
    refused: {},
  };

  get hunterId(): number {
    return this.id;
  }

  /** A species showed her a normal warning and release this run. */
  teach(species: string): void {
    this.taught.add(species);
  }

  recue(time: number): void {
    this.recuedAt = time;
  }

  forget(id: number): void {
    if (id === this.id) {
      this.id = 0;
      this.phase = "go";
    }
  }

  /** Whether this body's ordinary warning must wait: it is on its flank and has not yet banked and pivoted. */
  holds(id: number): boolean {
    return id !== 0 && id === this.id && this.phase !== "out";
  }

  /** The flank's own ordinary warning started: it now runs on its own clocks. */
  alerted(c: Creature): void {
    if (c.id === this.id && this.phase === "out") {
      this.metrics.alerted++;
      this.end(c, "alert");
    }
  }

  update(host: ThreatHost, on: boolean, busy: boolean, skip: (id: number) => boolean): void {
    if (!on) {
      return;
    }
    this.host = host;
    this.step = Math.max(0, Math.min(0.1, host.time - this.clock));
    this.clock = host.time;
    const p = host.player;
    host.flowAt(p.x, p.y, FLOW);
    this.trail.push(host.time, p.vx + FLOW.x, p.vy + FLOW.y);
    while (this.trail.length > 6 && host.time - this.trail[0] > VEIN_FLANK.steady) {
      this.trail.splice(0, 3);
    }
    if (this.id) {
      this.track(host);
      return;
    }
    if (this.spent || !host.active || !p.alive || host.graceR > 0) {
      return;
    }
    this.start(host, busy, skip);
  }

  guide(c: Creature, host: ThreatHost, out: Steer): boolean {
    if (c.id !== this.id || this.phase === "out" || veinTelling(c) || veinCommitted(c)) {
      return false;
    }
    const dt = this.step;
    const L = this.lane;
    const top = c.species.params.speed * (host.creatureSpeed ?? 1);
    const lane = Math.atan2(L.uy, L.ux);
    const p = host.player;
    const turn = this.kind?.turn ?? 5;
    if (this.phase === "go" && !this.entering) {
      const dx = L.x - c.x;
      const dy = L.y - c.y;
      const d = len(dx, dy);
      const v = Math.min(top, d * 2);
      const ux = d > 1 ? dx / d : 0;
      const uy = d > 1 ? dy / d : 0;
      out.ax = (ux * v - c.vx) * 3;
      out.ay = (uy * v - c.vy) * 3;
      out.cap = top;
      c.heading = approachAngle(c.heading, d > c.r ? Math.atan2(uy, ux) : lane, turn * dt);
    } else if (this.phase === "hold" || this.phase === "go") {
      const v = top * VEIN_FLANK.holdPace;
      out.ax = (L.ux * v - c.vx) * 3;
      out.ay = (L.uy * v - c.vy) * 3;
      out.cap = top;
      c.heading = approachAngle(c.heading, lane, turn * dt);
    } else {
      out.ax = -c.vx * 6;
      out.ay = -c.vy * 6;
      out.cap = top;
      c.heading = approachAngle(c.heading, Math.atan2(p.y - c.y, p.x - c.x), turn * dt);
    }
    return true;
  }

  /** Whether the sim should leave its facing to the flank rather than turn it to its travel. */
  steers(c: Creature): boolean {
    return c.id !== 0 && c.id === this.id && this.phase !== "out";
  }

  private refuse(why: string): void {
    this.metrics.refused[why] = (this.metrics.refused[why] ?? 0) + 1;
  }

  /** Her steady travel direction, or none while she idles or swings. */
  private travel(host: ThreatHost): Vec2 | undefined {
    const g = this.trail;
    if (g.length < 6 || host.time - g[0] < VEIN_FLANK.steady * 0.8) {
      return undefined;
    }
    const vx = g.at(-2) ?? 0;
    const vy = g.at(-1) ?? 0;
    const a0 = Math.atan2(g[2], g[1]);
    const a1 = Math.atan2(vy, vx);
    const s = len(vx, vy);
    if (s < host.topSpeed * VEIN_FLANK.minPace || Math.abs(wrapAngle(a1 - a0)) > VEIN_FLANK.swing) {
      return undefined;
    }
    return { x: vx / s, y: vy / s };
  }

  /** The lane she swims: the current where she rides it, else her own steady line. */
  private laneOf(host: ThreatHost, t: Vec2): Vec2 {
    const p = host.player;
    host.flowAt(p.x, p.y, FLOW);
    const f = len(FLOW.x, FLOW.y);
    if (f < 10 || (FLOW.x * t.x + FLOW.y * t.y) / f < Math.cos(VEIN_FLANK.ride * DEG)) {
      return t;
    }
    return { x: FLOW.x / f, y: FLOW.y / f };
  }

  /** Room for a body of radius `r` at a spot: inside the wall and clear of other red bodies. */
  private room(host: ThreatHost, x: number, y: number, r: number): number {
    let room = host.arenaR - r - len(x, y);
    for (const o of host.creatures) {
      if (!o.alive || (!o.species.hazard && o.r < host.edibleR)) {
        continue;
      }
      room = Math.min(room, len(o.x - x, o.y - y) - o.r - r);
    }
    return room;
  }

  /** Her next real meal: the best food ahead within a couple of seconds of her travel. */
  private meal(host: ThreatHost, u: Vec2): Creature | undefined {
    const p = host.player;
    const reach = host.topSpeed * 2.2;
    let best: Creature | undefined;
    let score = 0;
    for (const o of host.creatures) {
      if (!o.alive || o.species.hazard || o.r >= host.edibleR || o.species.spawnWeight <= 0) {
        continue;
      }
      const dx = o.x - p.x;
      const dy = o.y - p.y;
      const d = len(dx, dy) || 1;
      if (d > reach || (dx * u.x + dy * u.y) / d < 0.5) {
        continue;
      }
      const s = (o.r * o.r) / Math.pow(d + 20, 1.35);
      if (s > score) {
        score = s;
        best = o;
      }
    }
    return best;
  }

  /**
   * The side to bank on: the outside of the lane's bend, read from the current ahead against her
   * travel; on a straight stretch, the open side of her food line. 0 for an ambiguous bend.
   */
  private bendSide(host: ThreatHost, ahead: Vec2): number {
    host.flowAt(ahead.x, ahead.y, FLOW);
    const f = len(FLOW.x, FLOW.y);
    if (f < 10) {
      return 2;
    }
    const ax = FLOW.x;
    const ay = FLOW.y;
    const p = host.player;
    host.flowAt(p.x, p.y, FLOW);
    if (len(FLOW.x, FLOW.y) < 10) {
      return 2;
    }
    const bend = wrapAngle(Math.atan2(ay, ax) - Math.atan2(FLOW.y, FLOW.x));
    if (Math.abs(bend) < VEIN_FLANK.straight) {
      return 2;
    }
    if (Math.abs(bend) > VEIN_FLANK.sharp) {
      return 0;
    }
    return bend > 0 ? -1 : 1;
  }

  private start(host: ThreatHost, busy: boolean, skip: (id: number) => boolean): void {
    const p = host.player;
    const band = bandOf(p.r);
    const kind = VEIN_FLANK.hunters.find((h) => h.band === band);
    if (!kind || !this.taught.has(kind.species)) {
      return;
    }
    if (busy || host.time - this.recuedAt < VEIN_FLANK.afterRecue) {
      return;
    }
    if (host.time - (host.lastCard ?? Number.NEGATIVE_INFINITY) < VEIN_FLANK.afterCard) {
      return;
    }
    const t = this.travel(host);
    if (!t) {
      return;
    }
    const u = this.laneOf(host, t);
    const speed = len(p.vx, p.vy);
    const meal = this.meal(host, u);
    const reach = speed * VEIN_FLANK.ahead;
    const along = meal ? Math.max((meal.x - p.x) * u.x + (meal.y - p.y) * u.y, reach * 0.6) : reach;
    const ahead = { x: p.x + u.x * along, y: p.y + u.y * along };
    if (len(ahead.x, ahead.y) > host.arenaR - p.r * 2) {
      return;
    }
    let side = this.bendSide(host, ahead);
    if (side === 0) {
      this.refuse("ambiguous");
      return;
    }
    const off = p.r * (1 + VEIN_FLANK.off);
    const spot = (s: number): Vec2 => ({ x: ahead.x - u.y * s * off, y: ahead.y + u.x * s * off });
    if (side === 2) {
      side =
        this.room(host, spot(1).x, spot(1).y, p.r) >= this.room(host, spot(-1).x, spot(-1).y, p.r)
          ? 1
          : -1;
    }
    const q = spot(side);
    const exit = spot(-side);
    if (this.room(host, q.x, q.y, p.r) < p.r * VEIN_FLANK.room) {
      return;
    }
    if (this.room(host, exit.x, exit.y, p.r) < p.r * VEIN_FLANK.exit) {
      return;
    }
    const v = host.view;
    const diag = len(v.w, v.h);
    const lo = Math.cos(VEIN_FLANK.bearing[1] * DEG);
    const hi = Math.cos(VEIN_FLANK.bearing[0] * DEG);
    let pick: Creature | undefined;
    let pickD = Number.POSITIVE_INFINITY;
    const at: Vec2 = { x: 0, y: 0 };
    for (const c of host.creatures) {
      if (
        !c.alive ||
        c.species.id !== kind.species ||
        c.r < host.edibleR ||
        skip(c.id) ||
        c.lifetime !== Number.POSITIVE_INFINITY ||
        !veinFree(c) ||
        veinRecovering(c) ||
        host.calm?.(c) === true
      ) {
        continue;
      }
      const dx = c.x - p.x;
      const dy = c.y - p.y;
      const d = len(dx, dy);
      if (d < p.r + c.r + p.r || d > diag * VEIN_FLANK.near) {
        continue;
      }
      const cos = (dx * u.x + dy * u.y) / d;
      const across = (-dx * u.y + dy * u.x) * side;
      if (across <= 0 || cos < lo || cos > hi) {
        continue;
      }
      const ahead = dx * u.x + dy * u.y;
      const offC = p.r + c.r + p.r * VEIN_FLANK.off;
      host.flowAt(c.x, c.y, FLOW);
      const drift = (FLOW.x * u.x + FLOW.y * u.y) * (c.species.flowFactor ?? 1);
      const top = c.species.params.speed * (host.creatureSpeed ?? 1);
      const closing = speed - drift - top * VEIN_FLANK.holdPace;
      const abeam = closing > 1 ? ahead / closing : Number.POSITIVE_INFINITY;
      const go = Math.max(0, across - offC) / Math.max(1, top);
      if (ahead < p.r + c.r || go + VEIN_FLANK.hold + VEIN_FLANK.pivotTime > abeam) {
        continue;
      }
      if (d < pickD) {
        pickD = d;
        pick = c;
        at.x = p.x + u.x * ahead - u.y * side * offC;
        at.y = p.y + u.y * ahead + u.x * side * offC;
      }
    }
    let door: Vec2 | undefined;
    if (!pick) {
      const far = this.fromOffscreen(host, kind, u, side, speed, skip);
      if (far) {
        pick = far.c;
        door = far.door;
        at.x = far.at.x;
        at.y = far.at.y;
      }
    }
    if (!pick) {
      return;
    }
    if (!meal || this.reachOf(meal, at, p, pick, u) > (pick.species.params.sense ?? 190)) {
      this.refuse("noMealCost");
      return;
    }
    if (!veinExitClear(host, veinReact(host), pick, undefined, true)) {
      this.refuse("noExit");
      return;
    }
    this.entering = door !== undefined;
    if (door) {
      pick.x = door.x;
      pick.y = door.y;
      pick.vx = 0;
      pick.vy = 0;
      pick.heading = Math.atan2(u.y, u.x);
      this.metrics.moved++;
    }
    this.id = pick.id;
    this.kind = kind;
    this.side = side;
    this.phase = "go";
    this.since = host.time;
    this.held = 0;
    this.banked = false;
    this.lane.x = at.x;
    this.lane.y = at.y;
    this.lat = (-(at.x - p.x) * u.y + (at.y - p.y) * u.x) * side;
    this.lane.ux = u.x;
    this.lane.uy = u.y;
    pick.noCull = true;
    this.metrics.admitted++;
    host.emit({ type: "flank", id: pick.id, phase: "start", side, x: pick.x, y: pick.y });
  }

  /**
   * Dispatch's path for a hunter out of sight: the nearest free one of the species off screen is
   * moved, unseen, to just past the screen edge on the banking side, from where its own speed
   * brings it to the lane point before she is abeam. Never from in view, never sized.
   */
  private fromOffscreen(
    host: ThreatHost,
    kind: FlankHunter,
    u: Vec2,
    side: number,
    speed: number,
    skip: (id: number) => boolean,
  ): { c: Creature; door: Vec2; at: Vec2 } | undefined {
    const p = host.player;
    const v = host.view;
    let best: Creature | undefined;
    let bestD = Number.POSITIVE_INFINITY;
    for (const c of host.creatures) {
      if (
        !c.alive ||
        c.species.id !== kind.species ||
        c.r < host.edibleR ||
        skip(c.id) ||
        c.lifetime !== Number.POSITIVE_INFINITY ||
        !veinFree(c) ||
        host.calm?.(c) === true ||
        touchesView(v, c.x, c.y, c.r + 6)
      ) {
        continue;
      }
      const d = len(c.x - p.x, c.y - p.y);
      if (d < bestD) {
        bestD = d;
        best = c;
      }
    }
    if (!best) {
      this.refuse("noneOff");
      return undefined;
    }
    const c = best;
    const nx = -u.y * side;
    const ny = u.x * side;
    const top = c.species.params.speed * (host.creatureSpeed ?? 1);
    host.flowAt(p.x, p.y, FLOW);
    const drift = (FLOW.x * u.x + FLOW.y * u.y) * (c.species.flowFactor ?? 1);
    const closing = speed - drift - top * VEIN_FLANK.holdPace;
    if (closing <= 1) {
      this.refuse("offSlow");
      return undefined;
    }
    const offC = p.r + c.r + p.r * VEIN_FLANK.off;
    const reach = p.r + c.r + (c.species.params.sense ?? 190) * VEIN_FLANK.senseShare;
    const across = (x: number, y: number, dx: number, dy: number, top = v.y): number => {
      const tx = dx > 0 ? (v.x + v.w - x) / dx : dx < 0 ? (v.x - x) / dx : Number.POSITIVE_INFINITY;
      const ty = dy > 0 ? (v.y + v.h - y) / dy : dy < 0 ? (top - y) / dy : Number.POSITIVE_INFINITY;
      return Math.min(tx, ty);
    };
    const room = across(p.x, p.y, nx, ny) - c.r * (1 + VEIN_FLANK.edge) - DEBUT.inset;
    const lat = Math.min(reach, room);
    if (lat < offC) {
      this.refuse("noLane");
      return undefined;
    }
    const sx = p.x + nx * lat;
    const sy = p.y + ny * lat;
    const ahead = Math.max(0, across(sx, sy, u.x, u.y)) + c.r + 12;
    const door = { x: sx + u.x * ahead, y: sy + u.y * ahead };
    const bearing = Math.atan2(lat, ahead);
    if (bearing < VEIN_FLANK.bearing[0] * DEG) {
      this.refuse("noBearing");
      return undefined;
    }
    const usable = Math.max(0, across(sx, sy, u.x, u.y, v.y + v.h * DEBUT.hud)) - c.r - DEBUT.inset;
    const shown = Math.max(0, ahead - usable) / closing;
    const abeam = ahead / closing;
    if (shown + VEIN_FLANK.hold + VEIN_FLANK.pivotTime + VEIN_FLANK.spare > abeam) {
      this.refuse("noTime");
      return undefined;
    }
    if (touchesView(v, door.x, door.y, c.r + 6) || len(door.x, door.y) > host.arenaR - c.r - 6) {
      this.refuse("noDoor");
      return undefined;
    }
    return { c, door, at: door };
  }

  /** How far a meal lies from the stretch of water the hunter banks along: from its spot back to abeam of her. */
  private reachOf(meal: Vec2, at: Vec2, p: Vec2, c: Creature, u: Vec2): number {
    const ux = u.x;
    const uy = u.y;
    const back = Math.max(0, (at.x - p.x) * ux + (at.y - p.y) * uy);
    const k = Math.max(0, Math.min(back, (at.x - meal.x) * ux + (at.y - meal.y) * uy));
    return len(meal.x - (at.x - ux * k), meal.y - (at.y - uy * k)) - c.r;
  }

  /** Whole body in the usable view: inset, below the HUD band, clear of the controls. */
  private whole(host: ThreatHost, c: Creature, extra = 0): boolean {
    const v = host.view;
    const m = DEBUT.inset + extra;
    return (
      c.x - c.r > v.x + m &&
      c.x + c.r < v.x + v.w - m &&
      c.y - c.r > v.y + v.h * DEBUT.hud + extra &&
      c.y + c.r < v.y + v.h - m &&
      !underControl(v, host.zones, c.x, c.y, c.r + extra)
    );
  }

  private track(host: ThreatHost): void {
    const c = host.byId(this.id);
    const p = host.player;
    if (!c?.alive || c.r < host.edibleR || !p.alive || !host.active) {
      this.end(c, "lost");
      return;
    }
    if (this.phase === "out") {
      if (host.time - this.turnedAt > VEIN_FLANK.alertBy) {
        this.end(c, "noAlert");
      }
      return;
    }
    if (veinTelling(c) || veinCommitted(c)) {
      this.end(c, "early");
      return;
    }
    const L = this.lane;
    const t = this.travel(host);
    if (t && this.phase === "go") {
      const u = this.laneOf(host, t);
      if (Math.abs(wrapAngle(Math.atan2(u.y, u.x) - Math.atan2(L.uy, L.ux))) > VEIN_FLANK.reverse) {
        this.end(c, "turned");
        return;
      }
      const along = (L.x - p.x) * u.x + (L.y - p.y) * u.y;
      L.ux = u.x;
      L.uy = u.y;
      L.x = p.x + u.x * along - u.y * this.side * this.lat;
      L.y = p.y + u.y * along + u.x * this.side * this.lat;
      if ((-(c.x - p.x) * u.y + (c.y - p.y) * u.x) * this.side <= 0) {
        this.end(c, "turned");
        return;
      }
    } else if (
      t &&
      Math.abs(wrapAngle(Math.atan2(t.y, t.x) - Math.atan2(L.uy, L.ux))) > VEIN_FLANK.lost
    ) {
      this.end(c, "turned");
      return;
    }
    if ((c.x - p.x) * L.ux + (c.y - p.y) * L.uy < 0) {
      this.end(c, "passed");
      return;
    }
    const shown = this.whole(host, c);
    const toHer = Math.atan2(p.y - c.y, p.x - c.x);
    const off = Math.abs(wrapAngle(c.heading - toHer));
    const lane = Math.abs(wrapAngle(c.heading - Math.atan2(L.uy, L.ux)));
    if (this.phase === "go") {
      if (host.time - this.since > VEIN_FLANK.giveUp) {
        this.end(c, "late");
        return;
      }
      if (!this.entering && len(L.x - c.x, L.y - c.y) > c.r && lane > VEIN_FLANK.along * DEG) {
        return;
      }
      if (
        !this.whole(host, c, c.r * VEIN_FLANK.settle) ||
        lane > VEIN_FLANK.along * DEG ||
        off < VEIN_FLANK.broad * DEG
      ) {
        return;
      }
      this.phase = "hold";
      this.banked = true;
      this.spent = true;
      this.held = 0;
      this.metrics.banks++;
      host.emit({ type: "flank", id: c.id, phase: "bank", side: this.side, x: c.x, y: c.y });
    }
    if (!shown) {
      this.end(c, "covered");
      return;
    }
    if (this.phase === "hold") {
      if (lane > VEIN_FLANK.along * DEG || off < VEIN_FLANK.broad * DEG) {
        this.end(c, "side");
        return;
      }
      this.held += this.step;
      if (this.held >= VEIN_FLANK.hold - 1e-9) {
        this.phase = "pivot";
        host.emit({ type: "flank", id: c.id, phase: "pivot", side: this.side, x: c.x, y: c.y });
      }
      return;
    }
    if (off <= VEIN_FLANK.facing * DEG) {
      this.phase = "out";
      this.turnedAt = host.time;
      this.metrics.pivots++;
      host.emit({ type: "flank", id: c.id, phase: "turned", side: this.side, x: c.x, y: c.y });
    }
  }

  private end(c: Creature | undefined, why: string): void {
    if (c && this.host) {
      this.host.emit({ type: "flank", id: c.id, phase: why, side: this.side, x: c.x, y: c.y });
    }
    if (c) {
      c.noCull = false;
      if (why !== "alert" && this.banked) {
        this.metrics.spent++;
        veinSettle(c);
      }
    }
    if (why !== "alert") {
      this.refuse(why);
    }
    this.id = 0;
    this.phase = "go";
    this.banked = false;
  }
}

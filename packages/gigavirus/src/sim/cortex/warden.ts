import { ArcPhase, ArcShape } from "../arcs.ts";
import type { Arc } from "../arcs.ts";
import type { ApexBoss, BossDef, BossHost } from "../boss.ts";
import { CueClock, reactionBudget } from "../camera/reaction.ts";
import { anchorFieldRadius } from "../fields.ts";
import { approachAngle, clamp, len, TAU } from "../math.ts";
import { underControl } from "../threatGate.ts";
import type { TwistHost } from "../twists.ts";
import type { Creature, ViewRect, ViewZone } from "../types.ts";
import { arcBudget, cortexArenaOf } from "./arena.ts";
import type { ArcTarget, CortexArena } from "./arena.ts";
import { LANE, planRingLane } from "./ringLane.ts";
import type { LaneDisk, LaneRing, LaneSlow, RingLane } from "./ringLane.ts";
import { CORTEX_SPECIES } from "./species.ts";

export const WARDEN = {
  radius: 120,
  arriveSpeed: 270,
  arriveGap: 320,
  huntSpeedFactor: 0.86,
  huntSpeedMin: 150,
  huntSpeedMax: 430,
  huntAccel: 560,
  turnRate: 2.1,
  lead: 0.3,
  firstPattern: 4.5,
  huntTime: [6.5, 8.5] as const,
  enragedHunt: 2.2,
  pounceRange: 2.3,
  pounceCooldown: 4.2,
  pounceTelegraph: 0.75,
  ringPounceTelegraph: 0.62,
  pounceDuration: 0.5,
  pounceSpeedFactor: 2.3,
  recoverTime: 0.55,
  contactRecover: 0.9,
  recoilSpeed: 260,
  castTelegraph: 0.7,
  spokeCount: [4, 5, 6] as const,
  spokeSpin: 0.42,
  spokeCharge: 1.1,
  spokeFire: 3.6,
  spokeLength: 1300,
  ringCount: [2, 2, 3] as const,
  ringCharge: 1.0,
  ringStagger: 0.15,
  ringFire: 7,
  ringClose: [72, 80, 88] as const,
  ringBase: 3.2,
  ringBaseAdd: 80,
  ringSpacing: 3,
  ringSpacingAdd: 40,
  ringGapPlayer: 2.6,
  ringGapMin: 0.34,
  ringGapMax: 0.8,
  ringGapTurn: [1.1, 1.9] as const,
  orbitSpeed: 0.38,
  orbitGap: 60,
  arcWidth: 9,
  arcShrink: 0.11,
  zapCooldown: 1.1,
  zapStun: 0.6,
  zapKick: 220,
  shedFraction: 0.45,
  shedMax: 7,
  minionCount: [3, 5] as const,
  minionRatio: [0.24, 0.5] as const,
  minionCap: 16,
  fleeSpeedFactor: 0.6,
  tierRatios: [0.8, 0.62] as const,
  visibleBudget: 1.14,
  heldGap: 0.5,
  tellPostpone: 0.22,
  zoneSlack: 0.5,
  zoneStep: 0.05,
} as const;

function readable(v: ViewRect, zones: ReadonlyArray<ViewZone>, x: number, y: number): boolean {
  return x >= v.x && x <= v.x + v.w && y >= v.y && y <= v.y + v.h && !underControl(v, zones, x, y);
}

function haste(host: BossHost): number {
  return host.mods?.creatureSpeedMult ?? 1;
}

export const WARDEN_TELEGRAPH = { pounce: 2, spokes: 4, rings: 5 } as const;

const State = {
  Arrive: 0,
  Hunt: 1,
  PounceTelegraph: 2,
  Pounce: 3,
  Recover: 4,
  CastTelegraph: 5,
  Spokes: 6,
  Rings: 7,
  Flee: 8,
} as const;
type State = (typeof State)[keyof typeof State];

const STATE_NAMES = [
  "arrive",
  "hunt",
  "pounce-telegraph",
  "pounce",
  "recover",
  "cast-telegraph",
  "spokes",
  "rings",
  "flee",
];

export type WardenPattern = "spokes" | "rings";

const WARDENS = new WeakMap<ApexBoss, WardenBoss>();

export function wardenOf(boss: ApexBoss | null): WardenBoss | null {
  return (boss && WARDENS.get(boss)) ?? null;
}

export class WardenBoss implements ApexBoss, ArcTarget {
  readonly id: number;
  readonly baseR: number;
  readonly arena: CortexArena | null;
  private state: State = State.Arrive;
  private stateTimer = 0;
  private huntTimer: number = WARDEN.firstPattern;
  private pounceCd = 1.5;
  private heading = 0;
  private pounceX = 0;
  private pounceY = 0;
  private ringX = 0;
  private ringY = 0;
  private orbitAngle = 0;
  private orbitDir = 1;
  private spinDir = 1;
  private zapCd = 0;
  private wasEdible = false;
  private nextPattern: WardenPattern = "rings";
  pattern: WardenPattern | null = null;
  casting: WardenPattern | null = null;
  zaps = 0;
  selfZaps = 0;
  patterns = 0;
  ringFallbacks = 0;
  lane: RingLane | null = null;
  laneArcs: Array<number> = [];
  held = 0;
  cancelled = 0;
  private readonly cue = new CueClock();
  private readonly heldAt = new Map<number, number>();
  private resumedAt = Number.NEGATIVE_INFINITY;
  private budget: number = WARDEN.visibleBudget;
  private tellCue = 0;
  private tellBroken = false;
  private serial = 0;

  constructor(host: BossHost, x: number, y: number) {
    WARDENS.set(this, this);
    const c = host.spawnCreature(CORTEX_SPECIES.warden, x, y, WARDEN.radius, 0);
    c.noCull = true;
    this.id = c.id;
    this.baseR = c.r;
    this.heading = Math.atan2(host.playerY - y, host.playerX - x);
    c.heading = this.heading;
    this.arena = cortexArenaOf(host.twist);
    if (this.arena) {
      this.arena.target = this;
    }
    host.emit({ type: "bossSpawn", id: c.id, x, y });
  }

  partsLeft(): number {
    return 0;
  }

  totalParts(): number {
    return 0;
  }

  onPartEaten(): void {}

  stateName(): string {
    return STATE_NAMES[this.state] ?? "?";
  }

  tier(c: Creature): number {
    const k = c.r / this.baseR;
    return k > WARDEN.tierRatios[0] ? 0 : k > WARDEN.tierRatios[1] ? 1 : 2;
  }

  private huntSpeed(host: BossHost): number {
    return (
      clamp(
        host.playerTopSpeed * WARDEN.huntSpeedFactor,
        WARDEN.huntSpeedMin,
        WARDEN.huntSpeedMax,
      ) * haste(host)
    );
  }

  update(host: BossHost, dt: number): void {
    const c = host.creatureById(this.id);
    if (!c || !c.alive) {
      return;
    }
    this.zapCd = Math.max(0, this.zapCd - dt);
    this.budget = Math.max(WARDEN.visibleBudget, reactionBudget(host.reversal));
    const edible = c.r < host.edibleR;
    if (edible !== this.wasEdible) {
      this.wasEdible = edible;
      host.emit({ type: "bossEdible", id: c.id, edible });
      c.telegraph = 0;
      if (edible) {
        this.cancelPounce(host, c);
        this.endTell();
        this.arena?.arcs.cancelOwned(this.id, true);
        this.casting = null;
        this.state = State.Flee;
      } else if (this.state === State.Flee) {
        this.enterHunt(host, WARDEN.enragedHunt);
      }
    }
    if (this.pattern && this.arena && this.arena.arcs.countOwned(this.id) === 0) {
      this.pattern = null;
    }
    if (c.stun > 0) {
      c.vx *= Math.exp(-3 * dt);
      c.vy *= Math.exp(-3 * dt);
      c.heading = this.heading;
      this.updateCues(host, c);
      return;
    }
    this.stateTimer -= dt;
    const dx = host.playerX - c.x;
    const dy = host.playerY - c.y;
    const d = len(dx, dy) || 1;
    const gap = d - c.r - host.playerR;
    let tvx = 0;
    let tvy = 0;
    let accel: number = WARDEN.huntAccel;
    if (
      gap < 2 &&
      (this.state === State.Hunt || this.state === State.Pounce || this.state === State.Recover) &&
      this.stateTimer < WARDEN.contactRecover - 0.2
    ) {
      c.vx = (-dx / d) * WARDEN.recoilSpeed * haste(host);
      c.vy = (-dy / d) * WARDEN.recoilSpeed * haste(host);
      this.state = State.Recover;
      this.stateTimer = WARDEN.contactRecover;
      this.pounceCd = Math.max(this.pounceCd, 1.6);
    }
    switch (this.state) {
      case State.Arrive: {
        this.heading = Math.atan2(dy, dx);
        tvx = (dx / d) * WARDEN.arriveSpeed * haste(host);
        tvy = (dy / d) * WARDEN.arriveSpeed * haste(host);
        if (gap < WARDEN.arriveGap) {
          this.enterHunt(host, WARDEN.firstPattern);
        }
        break;
      }
      case State.Hunt: {
        const speed = this.huntSpeed(host);
        const want = Math.atan2(
          host.playerY + host.playerVY * WARDEN.lead - c.y,
          host.playerX + host.playerVX * WARDEN.lead - c.x,
        );
        this.heading = approachAngle(this.heading, want, WARDEN.turnRate * dt);
        tvx = Math.cos(this.heading) * speed;
        tvy = Math.sin(this.heading) * speed;
        this.huntTimer -= dt;
        this.pounceCd -= dt;
        if (!host.playerAlive) {
          break;
        }
        if (this.huntTimer <= 0 && this.arena) {
          this.startCast(c, this.nextPattern);
        } else if (this.pounceCd <= 0 && gap < c.r * WARDEN.pounceRange) {
          if (!this.startPounce(host, c, WARDEN.pounceTelegraph)) {
            this.pounceCd = WARDEN.tellPostpone;
          }
        }
        break;
      }
      case State.PounceTelegraph: {
        c.telegraph = Math.max(0.001, this.stateTimer);
        accel = 1100;
        this.heading = approachAngle(
          this.heading,
          Math.atan2(this.pounceY - c.y, this.pounceX - c.x),
          6 * dt,
        );
        const speed = this.huntSpeed(host) * WARDEN.pounceSpeedFactor;
        if (this.stateTimer <= 0 && (this.tellBroken || !this.front(host, c))) {
          this.cancelPounce(host, c);
          this.enterHunt(host, Math.max(this.huntTimer, WARDEN.tellPostpone));
          this.pounceCd = WARDEN.tellPostpone;
        } else if (this.stateTimer <= 0 && this.ready(host, gap, speed)) {
          c.telegraph = 0;
          const sx = this.pounceX - c.x;
          const sy = this.pounceY - c.y;
          const sd = len(sx, sy) || 1;
          this.heading = Math.atan2(sy, sx);
          c.vx = (sx / sd) * speed;
          c.vy = (sy / sd) * speed;
          this.state = State.Pounce;
          this.stateTimer = WARDEN.pounceDuration;
          host.emit({ type: "bossSurge", id: c.id });
        }
        break;
      }
      case State.Pounce: {
        const speed = this.huntSpeed(host) * WARDEN.pounceSpeedFactor;
        tvx = Math.cos(this.heading) * speed;
        tvy = Math.sin(this.heading) * speed;
        accel = 4000;
        if (this.stateTimer <= 0) {
          this.endTell();
          this.state = State.Recover;
          this.stateTimer = WARDEN.recoverTime;
        }
        break;
      }
      case State.Recover: {
        accel = 700;
        this.huntTimer -= dt;
        if (this.stateTimer <= 0) {
          this.pounceCd = WARDEN.pounceCooldown;
          this.state = State.Hunt;
        }
        break;
      }
      case State.CastTelegraph: {
        c.telegraph = Math.max(0, this.stateTimer);
        accel = 900;
        if (this.stateTimer <= 0) {
          c.telegraph = 0;
          c.telegraphKind = 0;
          const pattern = this.casting ?? "rings";
          this.casting = null;
          if (pattern === "spokes") {
            this.startSpokes(host, c);
          } else {
            this.startRings(host, c);
          }
        }
        break;
      }
      case State.Spokes: {
        accel = 900;
        this.heading += this.spinDir * WARDEN.spokeSpin * dt;
        if (!this.pattern) {
          this.enterHunt(host, this.rollHunt(host));
        }
        break;
      }
      case State.Rings: {
        const live = this.liveRings();
        if (live.length === 0) {
          this.enterHunt(host, this.rollHunt(host));
          this.pounceCd = 0;
          break;
        }
        let outer = 0;
        let fired = false;
        for (const ring of live) {
          outer = Math.max(outer, ring.radius);
          fired = fired || ring.phase === ArcPhase.Fire;
        }
        this.orbitAngle += this.orbitDir * WARDEN.orbitSpeed * dt;
        const orbitR = outer + c.r + WARDEN.orbitGap;
        let ox = this.ringX + Math.cos(this.orbitAngle) * orbitR;
        let oy = this.ringY + Math.sin(this.orbitAngle) * orbitR;
        const od = len(ox, oy);
        const lim = host.arenaR - c.r - 6;
        if (od > lim) {
          ox *= lim / od;
          oy *= lim / od;
        }
        const tx = ox - c.x;
        const ty = oy - c.y;
        const td = len(tx, ty);
        const speed = Math.min(this.huntSpeed(host), td * 2.6);
        tvx = td > 0 ? (tx / td) * speed : 0;
        tvy = td > 0 ? (ty / td) * speed : 0;
        accel = 700;
        this.heading = approachAngle(this.heading, Math.atan2(dy, dx), 4 * dt);
        const fromRing = len(host.playerX - this.ringX, host.playerY - this.ringY);
        if (fired && host.playerAlive && fromRing > outer + host.playerR + WARDEN.arcWidth) {
          this.startPounce(host, c, WARDEN.ringPounceTelegraph);
        }
        break;
      }
      case State.Flee: {
        const speed = host.playerTopSpeed * WARDEN.fleeSpeedFactor * haste(host);
        let ax = -dx / d;
        let ay = -dy / d;
        const toCenter = len(c.x, c.y) || 1;
        const edge = host.arenaR - c.r - 160;
        if (toCenter > edge) {
          const w = Math.min(1, (toCenter - edge) / 160);
          ax = ax * (1 - w) + (-c.x / toCenter) * w + (-dy / d) * w * 0.8;
          ay = ay * (1 - w) + (-c.y / toCenter) * w + (dx / d) * w * 0.8;
        }
        const a = Math.atan2(ay, ax) + Math.sin(host.time * 2.6) * 0.7;
        this.heading = approachAngle(this.heading, a, 6 * dt);
        tvx = Math.cos(a) * speed;
        tvy = Math.sin(a) * speed;
        accel = 600;
        break;
      }
    }
    const ddx = tvx - c.vx;
    const ddy = tvy - c.vy;
    const dl = len(ddx, ddy);
    const step = accel * dt;
    if (dl <= step) {
      c.vx = tvx;
      c.vy = tvy;
    } else {
      c.vx += (ddx / dl) * step;
      c.vy += (ddy / dl) * step;
    }
    c.heading = this.heading;
    this.updateCues(host, c);
  }

  owns(id: number): boolean {
    return id === this.id;
  }

  allowHit(c: Creature, host: BossHost): boolean {
    if (c.id !== this.id) {
      return true;
    }
    const t = host.time;
    const pouncing = this.state === State.Pounce && this.tellCue !== 0;
    const id = pouncing ? this.tellCue : c.id;
    if (this.cue.age(id, t) >= this.budget) {
      return true;
    }
    const last = this.heldAt.get(id);
    if (last === undefined || t - last > WARDEN.heldGap) {
      this.held++;
      host.emit({ type: "heldBack", id, x: c.x, y: c.y, species: "warden" });
    }
    this.heldAt.set(id, t);
    return false;
  }

  recue(time: number): void {
    this.resumedAt = time;
    this.cue.clear();
    this.heldAt.clear();
  }

  private updateCues(host: BossHost, c: Creature): void {
    const t = host.time;
    const v = host.view;
    const z = host.zones;
    const toP = Math.atan2(host.playerY - c.y, host.playerX - c.x);
    this.cue.update(c.id, t, readable(v, z, c.x + Math.cos(toP) * c.r, c.y + Math.sin(toP) * c.r));
    if (this.tellCue !== 0) {
      const ok = this.front(host, c);
      this.cue.update(this.tellCue, t, ok);
      if (!ok && this.state === State.PounceTelegraph) {
        this.tellBroken = true;
      }
    }
  }

  private front(host: BossHost, c: Creature): boolean {
    const x = c.x + Math.cos(this.heading) * c.r;
    const y = c.y + Math.sin(this.heading) * c.r;
    return readable(host.view, host.zones, x, y);
  }

  private ready(host: BossHost, gap: number, speed: number): boolean {
    const reach = Math.max(0, gap) / Math.max(1, speed);
    return this.cue.age(this.tellCue, host.time) + reach >= this.budget;
  }

  private tellOpen(host: BossHost, x: number, y: number, tell: number): boolean {
    const v = host.view;
    if (!readable(v, host.zones, x, y)) {
      return false;
    }
    if (host.zones.length === 0) {
      return true;
    }
    const top = host.playerTopSpeed;
    const sp = len(host.playerVX, host.playerVY);
    const k = sp > top ? top / sp : 1;
    const n = Math.ceil(tell / WARDEN.zoneStep);
    for (let i = 0; i <= n; i++) {
      const tau = (tell * i) / n;
      const px = x - host.playerVX * k * tau;
      const py = y - host.playerVY * k * tau;
      if (underControl(v, host.zones, px, py, WARDEN.zoneSlack * top * tau)) {
        return false;
      }
    }
    return true;
  }

  private endTell(): void {
    if (this.tellCue !== 0) {
      this.cue.forget(this.tellCue);
      this.heldAt.delete(this.tellCue);
      this.tellCue = 0;
    }
    this.tellBroken = false;
  }

  private cancelPounce(host: BossHost, c: Creature): void {
    if (this.state !== State.PounceTelegraph) {
      return;
    }
    this.endTell();
    this.cancelled++;
    c.telegraph = 0;
    c.telegraphKind = 0;
    host.emit({ type: "tellCancel", id: c.id });
  }

  private rollHunt(host: BossHost): number {
    return host.rng.range(WARDEN.huntTime[0], WARDEN.huntTime[1]);
  }

  private enterHunt(host: BossHost, time: number): void {
    const c = host.creatureById(this.id);
    if (c) {
      c.telegraph = 0;
      this.heading = Math.atan2(host.playerY - c.y, host.playerX - c.x);
    }
    this.state = State.Hunt;
    this.huntTimer = time;
  }

  private startPounce(host: BossHost, c: Creature, telegraph: number): boolean {
    const px = host.playerX + host.playerVX * 0.25;
    const py = host.playerY + host.playerVY * 0.25;
    const a = Math.atan2(py - c.y, px - c.x);
    if (!this.tellOpen(host, c.x + Math.cos(a) * c.r, c.y + Math.sin(a) * c.r, telegraph)) {
      return false;
    }
    this.state = State.PounceTelegraph;
    this.stateTimer = telegraph;
    this.pounceX = px;
    this.pounceY = py;
    this.endTell();
    this.serial++;
    this.tellCue = -3000 - this.serial;
    this.cue.start(this.tellCue, Math.max(host.time, this.resumedAt));
    c.telegraph = telegraph;
    c.telegraphKind = WARDEN_TELEGRAPH.pounce;
    host.emit({
      type: "bossTelegraph",
      id: c.id,
      kind: "surge",
      x: c.x,
      y: c.y,
      tx: this.pounceX,
      ty: this.pounceY,
    });
    return true;
  }

  private startCast(c: Creature, pattern: WardenPattern): void {
    this.state = State.CastTelegraph;
    this.stateTimer = WARDEN.castTelegraph;
    this.casting = pattern;
    c.telegraph = WARDEN.castTelegraph;
    c.telegraphKind = pattern === "spokes" ? WARDEN_TELEGRAPH.spokes : WARDEN_TELEGRAPH.rings;
    this.nextPattern = pattern === "spokes" ? "rings" : "spokes";
  }

  private startSpokes(host: BossHost, c: Creature): void {
    const arena = this.arena;
    if (!arena) {
      this.enterHunt(host, this.rollHunt(host));
      return;
    }
    const n = WARDEN.spokeCount[this.tier(c)];
    const toPlayer = Math.atan2(host.playerY - c.y, host.playerX - c.x);
    this.spinDir = this.patterns % 2 === 0 ? 1 : -1;
    for (let i = 0; i < n; i++) {
      arena.arcs.add({
        shape: ArcShape.Spoke,
        owner: this.id,
        immune: this.id,
        cx: c.x,
        cy: c.y,
        angle: toPlayer + Math.PI / n + (i / n) * TAU,
        spin: this.spinDir * WARDEN.spokeSpin,
        inner: c.r + 10,
        outer: WARDEN.spokeLength,
        charge: Math.max(WARDEN.spokeCharge, arcBudget(host)),
        fire: WARDEN.spokeFire * (host.mods?.hazardLifeMult ?? 1),
        fade: 0.3,
        width: WARDEN.arcWidth,
        shrink: 0.25,
        residue: 1,
        seed: host.rng.next() * 1000,
      });
    }
    this.releaseMinions(host, c, toPlayer + Math.PI / n, n);
    this.pattern = "spokes";
    this.patterns++;
    this.state = State.Spokes;
  }

  private startRings(host: BossHost, c: Creature): void {
    const arena = this.arena;
    if (!arena) {
      this.enterHunt(host, this.rollHunt(host));
      return;
    }
    const tier = this.tier(c);
    const pr = host.playerR;
    this.ringX = host.playerX + host.playerVX * 0.12;
    this.ringY = host.playerY + host.playerVY * 0.12;
    const plan = this.planRings(host, tier);
    if (!plan) {
      this.ringFallbacks++;
      this.nextPattern = "rings";
      this.startSpokes(host, c);
      return;
    }
    this.lane = plan.lane;
    this.laneArcs = plan.rings.map(
      (ring) =>
        arena.arcs.add({
          shape: ArcShape.Ring,
          owner: this.id,
          cx: this.ringX,
          cy: this.ringY,
          radius: ring.radius,
          closeSpeed: WARDEN.ringClose[tier],
          minRadius: Math.max(24, pr * 0.3),
          gapAngle: ring.gapAngle,
          gapHalf: ring.gapHalf,
          charge: ring.charge,
          fire: ring.fire,
          fade: 0.3,
          width: WARDEN.arcWidth,
          shrink: 0.25,
          residue: 2,
          seed: host.rng.next() * 1000,
        }).id,
    );
    this.orbitAngle = Math.atan2(c.y - this.ringY, c.x - this.ringX);
    this.orbitDir = host.rng.sign();
    this.releaseMinions(host, c, this.orbitAngle + Math.PI, 3);
    this.pattern = "rings";
    this.patterns++;
    this.state = State.Rings;
  }

  private planRings(
    host: BossHost,
    tier: number,
  ): { rings: Array<LaneRing>; lane: RingLane } | null {
    const pr = host.playerR;
    const n = WARDEN.ringCount[tier];
    const base = pr * WARDEN.ringBase + WARDEN.ringBaseAdd;
    const spacing = pr * WARDEN.ringSpacing + WARDEN.ringSpacingAdd;
    const fire = WARDEN.ringFire * (host.mods?.hazardLifeMult ?? 1);
    const blockers: Array<LaneDisk> = [];
    const slows: Array<LaneSlow> = [];
    host.forEachCreature((o) => {
      const p = o.species.params;
      if (o.species.behavior === "arclink" && p.speed <= 0 && o.r >= host.edibleR) {
        blockers.push({ x: o.x, y: o.y, r: o.r });
      } else if (o.species.behavior === "anchor") {
        slows.push({
          x: o.x,
          y: o.y,
          r: anchorFieldRadius(o) + pr * 0.5,
          k: 1 - (p.fieldSlow ?? 0.5),
        });
      }
    });
    const start = host.rng.angle();
    for (let s = 0; s < LANE.resamples; s++) {
      const offsets = this.gapOffsets(host, n);
      for (let k = 0; k < LANE.rotations; k++) {
        const g0 = start + (k / LANE.rotations) * TAU;
        const rings = offsets.map((o, i) => {
          const radius = base + spacing * i;
          return {
            radius,
            gapAngle: g0 + o,
            gapHalf: clamp(
              (pr * WARDEN.ringGapPlayer) / radius,
              WARDEN.ringGapMin,
              WARDEN.ringGapMax,
            ),
            charge: Math.max(WARDEN.ringCharge, arcBudget(host)) + WARDEN.ringStagger * i,
            fire,
          };
        });
        const lane = planRingLane({
          cx: this.ringX,
          cy: this.ringY,
          px: host.playerX,
          py: host.playerY,
          pr,
          speed: host.playerTopSpeed * LANE.speedFrac,
          reversal: host.reversal,
          arenaR: host.arenaR,
          closeSpeed: WARDEN.ringClose[tier],
          minRadius: Math.max(24, pr * 0.3),
          width: WARDEN.arcWidth,
          rings,
          blockers,
          slows,
        });
        if (lane) {
          return { rings, lane };
        }
      }
    }
    return null;
  }

  private gapOffsets(host: BossHost, n: number): Array<number> {
    const out = [0];
    let gap = 0;
    let turn = host.rng.sign();
    for (let i = 1; i < n; i++) {
      gap += turn * host.rng.range(WARDEN.ringGapTurn[0], WARDEN.ringGapTurn[1]);
      out.push(gap);
      if (host.rng.chance(0.35)) {
        turn = -turn;
      }
    }
    return out;
  }

  private liveRings(): Array<Arc> {
    const out: Array<Arc> = [];
    if (!this.arena) {
      return out;
    }
    for (const a of this.arena.arcs.arcs) {
      if (a.owner === this.id && a.shape === ArcShape.Ring && a.phase !== ArcPhase.Done) {
        if (a.phase !== ArcPhase.Fade) {
          out.push(a);
        }
      }
    }
    return out;
  }

  private releaseMinions(host: BossHost, c: Creature, around: number, slots: number): void {
    const def = CORTEX_SPECIES.wardenGlia;
    const room = WARDEN.minionCap - host.countAlive(def.id);
    const count = Math.min(host.rng.int(WARDEN.minionCount[0], WARDEN.minionCount[1]), room);
    for (let i = 0; i < count; i++) {
      const a = around + ((i % slots) / slots) * TAU + host.rng.range(-0.25, 0.25);
      const ratio = host.rng.range(WARDEN.minionRatio[0], WARDEN.minionRatio[1]);
      const r = Math.max(def.bodyDiameter * 0.3, host.playerR * ratio);
      const m = host.spawnCreature(
        def,
        c.x + Math.cos(a) * (c.r + r),
        c.y + Math.sin(a) * (c.r + r),
        r,
        0,
      );
      const speed = host.rng.range(160, 240);
      m.vx = Math.cos(a) * speed;
      m.vy = Math.sin(a) * speed;
    }
  }

  onArcHit(host: TwistHost, c: Creature, arc: Arc, x: number, y: number): void {
    if (this.zapCd > 0 || !c.alive) {
      return;
    }
    this.zapCd = WARDEN.zapCooldown;
    const prev = c.r;
    c.r *= 1 - WARDEN.arcShrink;
    this.zaps++;
    if (arc.owner === this.id) {
      this.selfZaps++;
    }
    const lost = prev * prev - c.r * c.r;
    this.shed(host, c, lost * WARDEN.shedFraction, x, y);
    c.stun = Math.max(c.stun, WARDEN.zapStun);
    const kx = c.x - x;
    const ky = c.y - y;
    const kd = len(kx, ky) || 1;
    c.vx = (kx / kd) * WARDEN.zapKick;
    c.vy = (ky / kd) * WARDEN.zapKick;
    c.telegraph = 0;
    if (
      this.state === State.Hunt ||
      this.state === State.PounceTelegraph ||
      this.state === State.Pounce ||
      this.state === State.Recover
    ) {
      this.state = State.Hunt;
      this.huntTimer = Math.min(this.huntTimer, WARDEN.enragedHunt);
    }
    host.emit({ type: "bossShrink", id: c.id, r: c.r, x, y, self: arc.owner === this.id });
  }

  private shed(host: TwistHost, c: Creature, area: number, x: number, y: number): void {
    const def = CORTEX_SPECIES.transmitter;
    const pr = host.player.r;
    const r = clamp(pr * 0.22, def.bodyDiameter / 2, 14);
    const count = clamp(Math.round(area / (r * r * 6)), 3, WARDEN.shedMax);
    const base = Math.atan2(y - c.y, x - c.x);
    for (let i = 0; i < count; i++) {
      const a = base + host.rng.range(-1.1, 1.1);
      const m = host.spawnCreature(def, x + Math.cos(a) * r, y + Math.sin(a) * r, r, 0);
      const speed = host.rng.range(90, 200);
      m.vx = Math.cos(a) * speed;
      m.vy = Math.sin(a) * speed;
      m.lifetime = 16;
    }
  }
}

export const WARDEN_BOSS: BossDef = {
  species: "warden",
  title: "THE WARDEN",
  subtitle: "microglia prime",
  radius: WARDEN.radius,
  barColor: 0x8f_7f_e8,
  labelColor: 0xb9_a8_ff,
  partColor: 0x5c_e6_ff,
  partEmptyColor: 0x2a_20_58,
  feast: true,
  create: (host, x, y) => new WardenBoss(host, x, y),
};

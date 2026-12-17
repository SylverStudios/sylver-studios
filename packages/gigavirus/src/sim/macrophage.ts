import { antibodyRadius, ANTIBODY, fireAntibody } from "./antibody.ts";
import { bossHaste } from "./boss.ts";
import type { ApexBoss, BossDef, BossHost } from "./boss.ts";
import { CueClock, hiddenBudget, reactionBudget } from "./camera/reaction.ts";
import { approachAngle, clamp, len, lerp } from "./math.ts";
import { SPECIES, bodyRadius, isApex, isBossPart } from "./species.ts";
import { underControl } from "./threatGate.ts";
import type { Vec2 } from "./twists.ts";
import type { Creature, ViewRect, ViewZone } from "./types.ts";
import { VEIN_TELEGRAPH } from "./veinTelegraph.ts";

export const MACROPHAGE = {
  radius: 200,
  arriveTime: 2.5,
  turnRate: 1.5,
  farGap: 260,
  farLead: 0.45,
  farSpeed: 1.05,
  farAccel: 640,
  nearGap: 120,
  nearSpeed: [60, 215] as const,
  nearAccel: 650,
  lungeGap: 384,
  lungeInterval: 3.2,
  lungeTelegraph: 1.2,
  lungeTelegraphEnraged: 1.2,
  lungeLock: 0.5,
  lungeSpeed: 500,
  lungeSpeedEnraged: 550,
  lungeTime: 0.62,
  lungeBack: 40,
  connectScale: 0.9,
  overextendTime: 2.4,
  overextendBrake: 0.35,
  recoverTime: 0.7,
  missRecover: 0.42,
  sacSets: [2, 3, 4] as const,
  sacFrom: [0, 7, 14] as const,
  sacFans: [
    [106, -106],
    [89, -89, 180],
    [74, -74, 146, -146],
  ] as const,
  sacRadius: 0.245,
  sacOut: 1.35,
  sacTravel: 0.62,
  sacRide: 0.6,
  sacFlow: 0.45,
  sacInert: 0.28,
  sacWall: 8,
  sacTurn: 0.21,
  sacLoss: 0.032,
  sacGain: 0.014,
  flipFloor: 0.8,
  volleyInterval: 7,
  volleyTelegraph: 0.85,
  volleyShots: 3,
  volleyShotsEnraged: 4,
  volleySpread: 1.15,
  volleyHoming: 0.42,
  recruitInterval: 8.5,
  recruitTelegraph: 0.8,
  recruitPairs: 2,
  recruitCount: 2,
  recruitRatio: [0.26, 0.34] as const,
  recruitLife: 5,
  recruitFree: 0.8,
  recoilSpeed: 65,
  fleeSpeedFactor: 0.5,
  enrageMass: 0.5,
  intervalEnraged: 0.88,
  pathStep: 1 / 60,
  pathSteps: 180,
  meterPad: 1.15,
  meterFloor: 2.2,
  visibleBudget: 1.14,
  edgeBudget: 1.25,
  heldGap: 0.5,
  tellPostpone: 0.22,
  viewInset: 0.25,
  zoneSlack: 0.5,
  zoneStep: 0.05,
} as const;

function readable(
  v: ViewRect,
  zones: ReadonlyArray<ViewZone>,
  x: number,
  y: number,
  m: number,
): boolean {
  return (
    x - m >= v.x &&
    x + m <= v.x + v.w &&
    y - m >= v.y &&
    y + m <= v.y + v.h &&
    !underControl(v, zones, x, y)
  );
}

export function biteTargets(
  creatures: ReadonlyArray<Creature>,
  boss: Creature,
  px: number,
  py: number,
  out: Array<Creature>,
): Array<Creature> {
  out.length = 0;
  for (const c of creatures) {
    if (
      c.alive &&
      c.edible &&
      c.parentId === boss.id &&
      c.species === SPECIES.lysosome &&
      len(c.x - boss.x, c.y - boss.y) >= boss.r
    ) {
      out.push(c);
    }
  }
  out.sort((a, b) => len(a.x - px, a.y - py) - len(b.x - px, b.y - py));
  return out;
}

interface Sac {
  id: number;
  a: number;
}

const enum State {
  Arrive,
  Pursue,
  LungeTelegraph,
  Lunge,
  Overextend,
  Recover,
  VolleyTelegraph,
  RecruitTelegraph,
  Flee,
}

const STATE_NAMES = [
  "arrive",
  "pursue",
  "lunge-telegraph",
  "lunge",
  "overextend",
  "recover",
  "volley-telegraph",
  "recruit-telegraph",
  "flee",
];

export class MacrophageBoss implements ApexBoss {
  readonly id: number;
  readonly kind = "macrophage";
  readonly feeds = true;
  private state = State.Arrive;
  private stateTimer: number = MACROPHAGE.arriveTime;
  private lungeTimer: number = MACROPHAGE.lungeInterval * 0.85;
  private volleyTimer: number = MACROPHAGE.volleyInterval * 0.8;
  private recruitTimer: number = MACROPHAGE.recruitInterval * 0.55;
  private connected = false;
  private readonly exposed: Array<Sac> = [];
  private setTotal = 0;
  private baseX = 0;
  private baseY = 0;
  private launchR = 0;
  private exposeAge = 0;
  private caught = 0;
  private buds = 0;
  private readonly recruits: Array<number> = [];
  private readonly budA: Array<number> = [];
  private startArea = 0;
  private entryArea = 0;
  private entryR = 1;
  private wasEdible = false;
  private enraged = false;
  private readonly flow: Vec2 = { x: 0, y: 0 };
  private readonly steer = { x: 0, y: 0, accel: 0 };
  private readonly pathX = new Float64Array(MACROPHAGE.pathSteps);
  private readonly pathY = new Float64Array(MACROPHAGE.pathSteps);
  private locked = false;
  private readonly cue = new CueClock();
  private readonly seen = new Set<number>();
  private readonly heldAt = new Map<number, number>();
  private readonly shots: Array<number> = [];
  private resumedAt = Number.NEGATIVE_INFINITY;
  private budget: number = MACROPHAGE.visibleBudget;
  private hidden: number = MACROPHAGE.edgeBudget;
  private tellCue = 0;
  private tellBroken = false;
  private serial = 0;
  lunges = 0;
  misses = 0;
  held = 0;
  cancelled = 0;
  vetoed = 0;
  refused = 0;

  constructor(host: BossHost, x: number, y: number) {
    const c = host.spawnCreature(SPECIES.macrophage, x, y, MACROPHAGE.radius, 0);
    c.noCull = true;
    c.mode = 0;
    c.heading = Math.atan2(host.playerY - y, host.playerX - x);
    this.id = c.id;
    host.emit({ type: "bossSpawn", id: c.id, x, y });
  }

  partsLeft(): number {
    return this.exposed.length;
  }

  totalParts(): number {
    return this.exposed.length > 0 ? this.setTotal : 0;
  }

  sacsCaught(): number {
    return this.caught;
  }

  setSize(): number {
    return MACROPHAGE.sacSets[this.setIndex()];
  }

  private setIndex(): number {
    let i = 0;
    while (i + 1 < MACROPHAGE.sacFrom.length && this.caught >= MACROPHAGE.sacFrom[i + 1]) {
      i++;
    }
    return i;
  }

  partGain(): number {
    return this.entryArea * MACROPHAGE.sacGain;
  }

  meterSpan(): number {
    const r0 = this.startArea > 0 ? Math.sqrt(this.startArea) : MACROPHAGE.radius;
    return Math.max(MACROPHAGE.meterFloor, (MACROPHAGE.meterPad * r0) / Math.max(1, this.entryR));
  }

  intangible(c: Creature): boolean {
    return (
      c.parentId === this.id &&
      c.species === SPECIES.lysosome &&
      this.exposeAge < MACROPHAGE.sacInert &&
      this.exposed.some((s) => s.id === c.id)
    );
  }

  stateName(): string {
    return STATE_NAMES[this.state];
  }

  isEnraged(): boolean {
    return this.enraged;
  }

  exposedCount(): number {
    return this.exposed.length;
  }

  /** Seconds left in the current state, for the pose the renderer picks. */
  stateLeft(): number {
    return this.stateTimer;
  }

  /** Where the buds swell on her skin while she calls recruits, fixed when the call starts. */
  budAngles(): ReadonlyArray<number> {
    return this.state === State.RecruitTelegraph ? this.budA : [];
  }

  private interval(base: number): number {
    return base * (this.enraged ? MACROPHAGE.intervalEnraged : 1);
  }

  update(host: BossHost, dt: number): void {
    const c = host.creatureById(this.id);
    if (!c || !c.alive) {
      return;
    }
    this.measure(c, host);
    this.budget = Math.max(MACROPHAGE.visibleBudget, reactionBudget(host.reversal));
    this.hidden = Math.max(MACROPHAGE.edgeBudget, hiddenBudget(host.reversal));
    this.trackShots(host);
    this.trackRecruits(host, c);
    this.settle(host, c);
    const dx = host.playerX - c.x;
    const dy = host.playerY - c.y;
    const d = len(dx, dy) || 1;
    const gap = d - c.r - host.playerR;
    const toPlayer = Math.atan2(dy, dx);
    let tvx = 0;
    let tvy = 0;
    let accel = 220;
    const haste = bossHaste(host);
    this.stateTimer -= dt;
    if (this.exposed.length > 0) {
      this.exposeAge += dt;
    }
    if (c.stun > 0) {
      c.vx *= Math.exp(-3 * dt);
      c.vy *= Math.exp(-3 * dt);
      this.placeSacs(host, c, dt);
      this.updateCues(host, c);
      return;
    }
    switch (this.state) {
      case State.Arrive: {
        this.approach(host, c, gap, haste);
        tvx = this.steer.x;
        tvy = this.steer.y;
        accel = this.steer.accel;
        c.heading = approachAngle(c.heading, toPlayer, 3 * dt);
        if (gap < MACROPHAGE.lungeGap || this.stateTimer <= 0) {
          this.state = State.Pursue;
        }
        break;
      }
      case State.Pursue: {
        this.approach(host, c, gap, haste);
        tvx = this.steer.x;
        tvy = this.steer.y;
        accel = this.steer.accel;
        c.heading = approachAngle(c.heading, toPlayer, MACROPHAGE.turnRate * dt);
        this.lungeTimer -= dt;
        this.volleyTimer -= dt;
        this.recruitTimer -= dt;
        if (!host.playerAlive) {
          break;
        }
        if (this.lungeTimer <= 0 && gap < MACROPHAGE.lungeGap) {
          const aim = Math.atan2(
            host.playerY + host.playerVY * 0.3 - c.y,
            host.playerX + host.playerVX * 0.3 - c.x,
          );
          const sp = (this.enraged ? MACROPHAGE.lungeSpeedEnraged : MACROPHAGE.lungeSpeed) * haste;
          if (!this.tellOpen(host, c, this.lungeTell())) {
            this.lungeTimer = MACROPHAGE.tellPostpone;
          } else if (!this.lungeExit(host, c, aim, this.lungeTell(), 0, sp, haste)) {
            this.refused++;
            this.lungeTimer = MACROPHAGE.tellPostpone;
          } else {
            this.startLunge(host, c);
          }
        } else if (this.volleyTimer <= 0) {
          if (this.tellOpen(host, c, MACROPHAGE.volleyTelegraph)) {
            this.state = State.VolleyTelegraph;
            this.stateTimer = MACROPHAGE.volleyTelegraph;
            c.telegraphKind = VEIN_TELEGRAPH.volley;
            this.beginTell(host);
            host.emit({ type: "enemyWindup", id: c.id, x: c.x, y: c.y, kind: "charge" });
          } else {
            this.volleyTimer = MACROPHAGE.tellPostpone;
          }
        } else if (
          this.recruitTimer <= 0 &&
          this.buds < MACROPHAGE.recruitPairs &&
          this.recruits.length < MACROPHAGE.recruitCount
        ) {
          this.state = State.RecruitTelegraph;
          this.stateTimer = MACROPHAGE.recruitTelegraph;
          c.telegraphKind = VEIN_TELEGRAPH.recruit;
          this.budA.length = 0;
          for (let i = this.recruits.length; i < MACROPHAGE.recruitCount; i++) {
            this.budA.push(toPlayer + host.rng.range(-1.5, 1.5));
          }
          host.emit({
            type: "bossTelegraph",
            id: c.id,
            kind: "bud",
            x: c.x,
            y: c.y,
            tx: c.x,
            ty: c.y,
          });
        }
        break;
      }
      case State.LungeTelegraph: {
        const tel = this.enraged ? MACROPHAGE.lungeTelegraphEnraged : MACROPHAGE.lungeTelegraph;
        const sp = (this.enraged ? MACROPHAGE.lungeSpeedEnraged : MACROPHAGE.lungeSpeed) * haste;
        c.telegraph = Math.max(0.001, this.stateTimer);
        if (this.stateTimer > Math.min(tel, MACROPHAGE.lungeLock)) {
          const tx = host.playerX + host.playerVX * 0.3;
          const ty = host.playerY + host.playerVY * 0.3;
          c.heading = approachAngle(c.heading, Math.atan2(ty - c.y, tx - c.x), 2.6 * dt);
        } else if (!this.locked) {
          this.locked = true;
          const wait = Math.max(0, this.stateTimer);
          if (
            this.shots.length > 0 &&
            !this.lungeExit(host, c, c.heading, wait, tel - wait, sp, haste)
          ) {
            this.vetoed++;
            this.cancelTell(host, c);
            this.state = State.Pursue;
            this.lungeTimer = MACROPHAGE.tellPostpone;
            break;
          }
        }
        tvx = -Math.cos(c.heading) * MACROPHAGE.lungeBack * haste;
        tvy = -Math.sin(c.heading) * MACROPHAGE.lungeBack * haste;
        accel = 400;
        if (this.stateTimer <= 0 && !this.frontHeld(host, c)) {
          this.cancelTell(host, c);
          this.state = State.Pursue;
          this.lungeTimer = MACROPHAGE.tellPostpone;
        } else if (this.stateTimer <= 0 && !this.ready(host, gap, sp)) {
          c.telegraph = 0.001;
        } else if (this.stateTimer <= 0) {
          c.telegraph = 0;
          this.state = State.Lunge;
          this.stateTimer = MACROPHAGE.lungeTime;
          this.connected = false;
          c.vx = Math.cos(c.heading) * sp;
          c.vy = Math.sin(c.heading) * sp;
          this.lunges++;
          host.emit({ type: "bossSurge", id: c.id });
        }
        break;
      }
      case State.Lunge: {
        const sp = (this.enraged ? MACROPHAGE.lungeSpeedEnraged : MACROPHAGE.lungeSpeed) * haste;
        tvx = Math.cos(c.heading) * sp;
        tvy = Math.sin(c.heading) * sp;
        accel = 3000;
        if (host.playerAlive && d < (c.r + host.playerR) * MACROPHAGE.connectScale) {
          this.connected = true;
        }
        this.engulf(host, c);
        if (this.stateTimer <= 0) {
          this.endTell();
          if (this.connected || !host.playerAlive) {
            this.state = State.Recover;
            this.stateTimer = MACROPHAGE.recoverTime;
            this.lungeTimer = this.interval(MACROPHAGE.lungeInterval) * host.rng.range(0.9, 1.2);
          } else {
            this.overextend(host, c);
          }
        }
        break;
      }
      case State.Overextend: {
        accel = 260;
        if (this.stateTimer <= 0) {
          this.retract(host);
          this.state = State.Recover;
          this.stateTimer = MACROPHAGE.missRecover;
          this.lungeTimer = this.interval(MACROPHAGE.lungeInterval) * host.rng.range(0.85, 1.15);
        }
        break;
      }
      case State.Recover: {
        accel = 200;
        c.heading = approachAngle(c.heading, toPlayer, MACROPHAGE.turnRate * 0.6 * dt);
        if (this.stateTimer <= 0) {
          this.state = State.Pursue;
        }
        break;
      }
      case State.VolleyTelegraph: {
        c.telegraph = Math.max(0.001, this.stateTimer);
        c.heading = approachAngle(c.heading, toPlayer, MACROPHAGE.turnRate * dt);
        accel = 300;
        const shotR = antibodyRadius(c.r, host.playerR) * 1.15;
        const shotV = host.playerBaseSpeed * ANTIBODY.speedFactor;
        if (this.stateTimer <= 0 && !this.frontHeld(host, c)) {
          this.cancelTell(host, c);
          this.state = State.Pursue;
          this.volleyTimer = MACROPHAGE.tellPostpone;
        } else if (this.stateTimer <= 0 && this.ready(host, gap - shotR * 2, shotV)) {
          c.telegraph = 0;
          this.fireVolley(host, c);
          this.volleyTimer = this.interval(MACROPHAGE.volleyInterval) * host.rng.range(0.85, 1.15);
          this.state = State.Pursue;
        }
        break;
      }
      case State.RecruitTelegraph: {
        c.telegraph = Math.max(0.001, this.stateTimer);
        accel = 300;
        if (this.stateTimer <= 0) {
          c.telegraph = 0;
          this.spawnRecruits(host, c);
          this.recruitTimer =
            this.interval(MACROPHAGE.recruitInterval) * host.rng.range(0.85, 1.15);
          this.state = State.Pursue;
        }
        break;
      }
      case State.Flee: {
        const speed = host.playerBaseSpeed * MACROPHAGE.fleeSpeedFactor * haste;
        let ax = -dx / d;
        let ay = -dy / d;
        const toCenter = len(c.x, c.y);
        if (toCenter > host.arenaR - c.r - 160) {
          const w = Math.min(1, (toCenter - (host.arenaR - c.r - 160)) / 160);
          ax = ax * (1 - w) + (-c.x / toCenter) * w + (-dy / d) * w * 0.8;
          ay = ay * (1 - w) + (-c.y / toCenter) * w + (dx / d) * w * 0.8;
        }
        const a = Math.atan2(ay, ax);
        tvx = Math.cos(a) * speed;
        tvy = Math.sin(a) * speed;
        c.heading = approachAngle(c.heading, a, 4 * dt);
        accel = 500;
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
    this.placeSacs(host, c, dt);
    this.updateCues(host, c);
  }

  private measure(c: Creature, host: BossHost): void {
    if (this.startArea > 0) {
      return;
    }
    this.startArea = c.r * c.r;
    this.entryR = Math.max(1, host.playerR);
    this.entryArea = this.entryR * this.entryR;
  }

  private settle(host: BossHost, c: Creature): boolean {
    const edible = c.r < host.playerR;
    if (edible !== this.wasEdible) {
      this.wasEdible = edible;
      host.emit({ type: "bossEdible", id: c.id, edible });
      if (edible) {
        this.retract(host);
        this.cancelTell(host, c);
        this.endTell();
        this.state = State.Flee;
        c.telegraph = 0;
        c.telegraphKind = 0;
        this.fadeShots(host);
      } else if (this.state === State.Flee) {
        this.state = State.Pursue;
      }
    }
    if (!this.enraged && !edible && c.r * c.r < this.startArea * MACROPHAGE.enrageMass) {
      this.enraged = true;
      c.mode = 1;
      host.emit({ type: "bossEnrage", id: c.id, x: c.x, y: c.y });
    }
    return edible;
  }

  private approach(host: BossHost, c: Creature, gap: number, haste: number): void {
    const out = this.steer;
    if (gap > MACROPHAGE.farGap) {
      const tx = host.playerX + host.playerVX * MACROPHAGE.farLead - c.x;
      const ty = host.playerY + host.playerVY * MACROPHAGE.farLead - c.y;
      const tl = len(tx, ty) || 1;
      const sp = host.playerBaseSpeed * MACROPHAGE.farSpeed * haste;
      const f = host.flowAt ? host.flowAt(c.x, c.y, this.flow) : null;
      const k = c.species.flowFactor ?? 1;
      out.x = (tx / tl) * sp - (f ? f.x * k : 0);
      out.y = (ty / tl) * sp - (f ? f.y * k : 0);
      out.accel = MACROPHAGE.farAccel;
      return;
    }
    const dx = host.playerX - c.x;
    const dy = host.playerY - c.y;
    const dl = len(dx, dy) || 1;
    const [lo, hi] = MACROPHAGE.nearSpeed;
    const u = clamp((gap - MACROPHAGE.nearGap) / (MACROPHAGE.farGap - MACROPHAGE.nearGap), 0, 1);
    const sp = lerp(lo, hi, u) * haste;
    out.x = (dx / dl) * sp;
    out.y = (dy / dl) * sp;
    out.accel = MACROPHAGE.nearAccel;
  }

  owns(id: number): boolean {
    return id === this.id || this.shots.includes(id);
  }

  allowHit(c: Creature, host: BossHost): boolean {
    if (!this.owns(c.id)) {
      return true;
    }
    if (c.id !== this.id) {
      return !this.disarmed(host) && this.allowId(c.id, c.x, c.y, host);
    }
    const lunging = this.state === State.Lunge && this.tellCue !== 0;
    return this.allowId(lunging ? this.tellCue : c.id, c.x, c.y, host);
  }

  recue(time: number): void {
    this.resumedAt = time;
    this.cue.clear();
    this.heldAt.clear();
  }

  private lungeTell(): number {
    return this.enraged ? MACROPHAGE.lungeTelegraphEnraged : MACROPHAGE.lungeTelegraph;
  }

  private startLunge(host: BossHost, c: Creature): void {
    this.locked = false;
    this.state = State.LungeTelegraph;
    this.stateTimer = this.lungeTell();
    c.telegraphKind = VEIN_TELEGRAPH.engulf;
    c.timer2 = this.stateTimer;
    this.beginTell(host);
    host.emit({ type: "enemyWindup", id: c.id, x: c.x, y: c.y, kind: "lunge" });
  }

  /**
   * Whether the swimmer has a way out of a lunge on `heading` released `wait` seconds from
   * now, read for `since` seconds already: her path (back-paddle to the release, the rush,
   * then the overextended brake) goes into the shared exit test with everything else that
   * can hurt. Checked before every tell starts, and again at the lock while her antibodies
   * are out, the way a Vein lock re-proves a pair.
   */
  private lungeExit(
    host: BossHost,
    c: Creature,
    heading: number,
    wait: number,
    since: number,
    sp: number,
    haste: number,
  ): boolean {
    if (!host.exitClear || !host.playerAlive) {
      return true;
    }
    const dt = MACROPHAGE.pathStep;
    const xs = this.pathX;
    const ys = this.pathY;
    const hx = Math.cos(heading);
    const hy = Math.sin(heading);
    const back = MACROPHAGE.lungeBack * haste;
    const k = c.species.flowFactor ?? 1;
    const f = this.flow;
    let x = c.x;
    let y = c.y;
    let vx = c.vx;
    let vy = c.vy;
    let braked = false;
    for (let i = 0; i < xs.length; i++) {
      const t = (i + 1) * dt;
      if (t <= wait) {
        const ddx = -hx * back - vx;
        const ddy = -hy * back - vy;
        const dl = len(ddx, ddy);
        const step = 400 * dt;
        vx += dl > step ? (ddx / dl) * step : ddx;
        vy += dl > step ? (ddy / dl) * step : ddy;
      } else if (t <= wait + MACROPHAGE.lungeTime) {
        vx = hx * sp;
        vy = hy * sp;
      } else {
        if (!braked) {
          braked = true;
          vx *= MACROPHAGE.overextendBrake;
          vy *= MACROPHAGE.overextendBrake;
        }
        const v = len(vx, vy);
        const keep = v > 0 ? Math.max(0, v - 260 * dt) / v : 0;
        vx *= keep;
        vy *= keep;
      }
      x += vx * dt;
      y += vy * dt;
      if (host.flowAt) {
        host.flowAt(x, y, f);
        x += f.x * k * dt;
        y += f.y * k * dt;
      }
      xs[i] = x;
      ys[i] = y;
    }
    return host.exitClear(
      {
        skip: c.id,
        r: c.r,
        horizon: wait + MACROPHAGE.lungeTime,
        at: (t, out) => {
          const i = clamp(Math.round(t / dt) - 1, 0, xs.length - 1);
          out.x = xs[i];
          out.y = ys[i];
        },
      },
      since,
    );
  }

  private telling(): boolean {
    return this.state === State.LungeTelegraph || this.state === State.VolleyTelegraph;
  }

  private beginTell(host: BossHost): void {
    this.endTell();
    this.serial++;
    this.tellCue = -2000 - this.serial;
    this.tellBroken = false;
    this.cue.start(this.tellCue, Math.max(host.time, this.resumedAt));
    this.seen.add(this.tellCue);
  }

  private endTell(): void {
    if (this.tellCue !== 0) {
      this.forget(this.tellCue);
      this.tellCue = 0;
    }
    this.tellBroken = false;
  }

  private cancelTell(host: BossHost, c: Creature): void {
    if (!this.telling()) {
      return;
    }
    this.endTell();
    this.cancelled++;
    c.telegraph = 0;
    c.telegraphKind = 0;
    host.emit({ type: "tellCancel", id: c.id });
  }

  private ready(host: BossHost, gap: number, speed: number): boolean {
    const reach = Math.max(0, gap) / Math.max(1, speed);
    return this.cue.age(this.tellCue, host.time) + reach >= this.budget;
  }

  private front(host: BossHost, c: Creature): boolean {
    const x = c.x + Math.cos(c.heading) * c.r;
    const y = c.y + Math.sin(c.heading) * c.r;
    return readable(host.view, host.zones, x, y, 0);
  }

  private frontHeld(host: BossHost, c: Creature): boolean {
    return !this.tellBroken && this.front(host, c);
  }

  private tellOpen(host: BossHost, c: Creature, tell: number): boolean {
    const v = host.view;
    const x = c.x + Math.cos(c.heading) * c.r;
    const y = c.y + Math.sin(c.heading) * c.r;
    if (!readable(v, host.zones, x, y, 0)) {
      return false;
    }
    if (host.zones.length === 0) {
      return true;
    }
    const top = host.playerTopSpeed;
    const sp = len(host.playerVX, host.playerVY);
    const k = sp > top ? top / sp : 1;
    const n = Math.ceil(tell / MACROPHAGE.zoneStep);
    for (let i = 0; i <= n; i++) {
      const tau = (tell * i) / n;
      const px = x - host.playerVX * k * tau;
      const py = y - host.playerVY * k * tau;
      if (underControl(v, host.zones, px, py, MACROPHAGE.zoneSlack * top * tau)) {
        return false;
      }
    }
    return true;
  }

  private updateCues(host: BossHost, c: Creature): void {
    const t = host.time;
    const v = host.view;
    const z = host.zones;
    const toP = Math.atan2(host.playerY - c.y, host.playerX - c.x);
    this.mark(c.id, t, readable(v, z, c.x + Math.cos(toP) * c.r, c.y + Math.sin(toP) * c.r, 0));
    for (const id of this.shots) {
      const n = host.creatureById(id);
      if (n && n.alive) {
        this.mark(id, t, readable(v, z, n.x, n.y, n.r * MACROPHAGE.viewInset));
      }
    }
    if (this.tellCue !== 0) {
      const ok = this.front(host, c);
      this.mark(this.tellCue, t, ok);
      if (!ok && this.telling()) {
        this.tellBroken = true;
      }
    }
  }

  private mark(id: number, t: number, ok: boolean): void {
    if (ok) {
      this.seen.add(id);
    }
    this.cue.update(id, t, ok);
  }

  private allowId(id: number, x: number, y: number, host: BossHost): boolean {
    const t = host.time;
    const need = this.seen.has(id) ? this.budget : this.hidden;
    if (this.cue.age(id, t) >= need) {
      return true;
    }
    const last = this.heldAt.get(id);
    if (last === undefined || t - last > MACROPHAGE.heldGap) {
      this.held++;
      host.emit({ type: "heldBack", id, x, y, species: "macrophage" });
    }
    this.heldAt.set(id, t);
    return false;
  }

  private forget(id: number): void {
    this.cue.forget(id);
    this.seen.delete(id);
    this.heldAt.delete(id);
  }

  private disarmed(host: BossHost): boolean {
    if (this.state === State.Flee) {
      return true;
    }
    const m = host.creatureById(this.id);
    return m !== undefined && m.alive && m.r < host.edibleR;
  }

  private trackShots(host: BossHost): void {
    let keep = 0;
    for (const id of this.shots) {
      const n = host.creatureById(id);
      if (!n || !n.alive) {
        this.forget(id);
        continue;
      }
      this.shots[keep++] = id;
    }
    this.shots.length = keep;
  }

  private fadeShots(host: BossHost): void {
    if (!host.fadeShots) {
      return;
    }
    for (const id of this.shots) {
      const n = host.creatureById(id);
      if (n && n.alive) {
        host.emit({ type: "shrink", id: n.id, x: n.x, y: n.y, amount: 1, source: "expire" });
        host.despawn(n);
      }
      this.forget(id);
    }
    this.shots.length = 0;
  }

  private engulf(host: BossHost, c: Creature): void {
    host.forEachCreature((o) => {
      if (o === c || isApex(o.species) || isBossPart(o.species) || o.species.hazard) {
        return;
      }
      if (o.r > c.r * 0.45 || o.species.id === "spill" || host.feastPrey?.(o.id)) {
        return;
      }
      if (len(o.x - c.x, o.y - c.y) < c.r * 0.95 + o.r * 0.5) {
        host.emit({ type: "bossEngulf", id: c.id, preyId: o.id, x: o.x, y: o.y });
        host.despawn(o);
      }
    });
  }

  private overextend(host: BossHost, c: Creature): void {
    this.misses++;
    this.state = State.Overextend;
    this.stateTimer = MACROPHAGE.overextendTime;
    this.exposeAge = 0;
    c.vx *= MACROPHAGE.overextendBrake;
    c.vy *= MACROPHAGE.overextendBrake;
    const set = this.setIndex();
    const n = MACROPHAGE.sacSets[set];
    const fan = MACROPHAGE.sacFans[set];
    const sacR = this.entryR * MACROPHAGE.sacRadius;
    const out = c.r + this.entryR * MACROPHAGE.sacOut;
    const lim = host.arenaR - sacR - MACROPHAGE.sacWall;
    let turn = 0;
    for (let k = 0; k <= 6; k++) {
      const t = (k % 2 === 1 ? 1 : -1) * Math.ceil(k / 2) * MACROPHAGE.sacTurn;
      const fits = fan.every((deg) => {
        const a = c.heading + (deg * Math.PI) / 180 + t;
        return len(c.x + Math.cos(a) * out, c.y + Math.sin(a) * out) <= lim;
      });
      if (fits) {
        turn = t;
        break;
      }
    }
    this.baseX = c.x;
    this.baseY = c.y;
    this.launchR = c.r;
    this.setTotal = n;
    for (const deg of fan) {
      const a = c.heading + (deg * Math.PI) / 180 + turn;
      const l = host.spawnCreature(
        SPECIES.lysosome,
        c.x + Math.cos(a) * c.r,
        c.y + Math.sin(a) * c.r,
        sacR,
        0,
      );
      l.noCull = true;
      l.parentId = c.id;
      l.heading = a;
      this.exposed.push({ id: l.id, a });
    }
    host.emit({ type: "bossOverextend", id: c.id, x: c.x, y: c.y, exposed: n });
  }

  private retract(host: BossHost): void {
    if (this.exposed.length === 0) {
      return;
    }
    for (const s of this.exposed) {
      const l = host.creatureById(s.id);
      if (l?.alive) {
        host.despawn(l);
      }
    }
    this.exposed.length = 0;
    host.emit({ type: "bossRetract", id: this.id });
  }

  private placeSacs(host: BossHost, c: Creature, dt: number): void {
    if (this.exposed.length === 0) {
      return;
    }
    if (this.exposeAge < MACROPHAGE.sacRide) {
      const f = host.flowAt ? host.flowAt(this.baseX, this.baseY, this.flow) : null;
      this.baseX += (c.vx + (f ? f.x * MACROPHAGE.sacFlow : 0)) * dt;
      this.baseY += (c.vy + (f ? f.y * MACROPHAGE.sacFlow : 0)) * dt;
    }
    const u = Math.min(1, this.exposeAge / MACROPHAGE.sacTravel);
    const ease = 1 - (1 - u) * (1 - u) * (1 - u);
    let keep = 0;
    for (const s of this.exposed) {
      const l = host.creatureById(s.id);
      if (!l?.alive) {
        continue;
      }
      const ux = Math.cos(s.a);
      const uy = Math.sin(s.a);
      const lim = host.arenaR - l.r - MACROPHAGE.sacWall;
      let dist = this.launchR + ease * this.entryR * MACROPHAGE.sacOut;
      const b = this.baseX * ux + this.baseY * uy;
      const room = b * b - (this.baseX * this.baseX + this.baseY * this.baseY - lim * lim);
      if (room >= 0) {
        dist = Math.min(dist, Math.max(this.launchR, -b + Math.sqrt(room)));
      }
      l.x = this.baseX + ux * dist;
      l.y = this.baseY + uy * dist;
      l.vx = 0;
      l.vy = 0;
      this.exposed[keep++] = s;
    }
    this.exposed.length = keep;
  }

  onPartEaten(host: BossHost, part: Creature): void {
    const idx = this.exposed.findIndex((s) => s.id === part.id);
    if (idx < 0) {
      return;
    }
    this.exposed.splice(idx, 1);
    const c = host.creatureById(this.id);
    if (!c || !c.alive) {
      return;
    }
    this.measure(c, host);
    this.caught++;
    const area = c.r * c.r - MACROPHAGE.sacLoss * this.startArea;
    const floor = Math.min(c.r * c.r, (host.playerR * MACROPHAGE.flipFloor) ** 2);
    c.r = Math.sqrt(Math.max(area, floor));
    const dx = c.x - host.playerX;
    const dy = c.y - host.playerY;
    const d = len(dx, dy) || 1;
    c.vx = (dx / d) * MACROPHAGE.recoilSpeed * bossHaste(host);
    c.vy = (dy / d) * MACROPHAGE.recoilSpeed * bossHaste(host);
    host.emit({ type: "bossShrink", id: c.id, r: c.r, x: c.x, y: c.y });
    this.settle(host, c);
  }

  private fireVolley(host: BossHost, c: Creature): void {
    const shots = this.enraged ? MACROPHAGE.volleyShotsEnraged : MACROPHAGE.volleyShots;
    const r = antibodyRadius(c.r, host.playerR) * 1.15;
    const speed = host.playerBaseSpeed * ANTIBODY.speedFactor;
    const t = host.time;
    const age = this.cue.age(this.tellCue, t);
    const since = age > 0 ? t - age : -1;
    this.endTell();
    for (let i = 0; i < shots; i++) {
      const k = i / (shots - 1) - 0.5;
      const a = c.heading + k * MACROPHAGE.volleySpread;
      const x = c.x + Math.cos(a) * (c.r + r + 4);
      const y = c.y + Math.sin(a) * (c.r + r + 4);
      const n = fireAntibody(
        (def, sx, sy, sr) => host.spawnCreature(def, sx, sy, sr, 0),
        x,
        y,
        a,
        speed,
        r,
        MACROPHAGE.volleyHoming,
        ANTIBODY.life + 0.6,
      );
      this.shots.push(n.id);
      if (since >= 0 && readable(host.view, host.zones, n.x, n.y, n.r * MACROPHAGE.viewInset)) {
        this.cue.start(n.id, since);
        this.seen.add(n.id);
      }
    }
    host.emit({ type: "antibodyFire", id: c.id, x: c.x, y: c.y, count: shots, boss: true });
  }

  private spawnRecruits(host: BossHost, c: Creature): void {
    const def = SPECIES.recruit;
    const count = Math.min(this.budA.length, MACROPHAGE.recruitCount - this.recruits.length);
    if (count <= 0) {
      return;
    }
    this.buds++;
    for (let i = 0; i < count; i++) {
      const a = this.budA[i];
      const ratio = host.rng.range(MACROPHAGE.recruitRatio[0], MACROPHAGE.recruitRatio[1]);
      const r = Math.max(bodyRadius(def) * 0.8, host.playerR * ratio);
      const x = c.x + Math.cos(a) * (c.r + r * 0.6);
      const y = c.y + Math.sin(a) * (c.r + r * 0.6);
      const b = host.spawnCreature(def, x, y, r, 0);
      b.vx = c.vx + Math.cos(a) * 170;
      b.vy = c.vy + Math.sin(a) * 170;
      b.heading = a;
      b.lifetime = MACROPHAGE.recruitLife;
      this.recruits.push(b.id);
    }
    host.emit({ type: "bossBud", id: c.id, count, x: c.x, y: c.y });
  }

  private trackRecruits(host: BossHost, c: Creature): void {
    let keep = 0;
    for (const id of this.recruits) {
      const b = host.creatureById(id);
      if (!b || !b.alive) {
        continue;
      }
      if (b.age >= MACROPHAGE.recruitFree && len(b.x - c.x, b.y - c.y) < c.r + b.r * 0.5) {
        host.emit({ type: "bossEngulf", id: c.id, preyId: b.id, x: b.x, y: b.y });
        host.despawn(b);
        continue;
      }
      this.recruits[keep++] = id;
    }
    this.recruits.length = keep;
  }
}

function isMacrophage(boss: ApexBoss): boss is MacrophageBoss {
  return boss.kind === "macrophage";
}

export function macrophageOf(boss: ApexBoss | null | undefined): MacrophageBoss | null {
  return boss && isMacrophage(boss) ? boss : null;
}

export const MACROPHAGE_BOSS: BossDef = {
  species: "macrophage",
  title: "MACROPHAGE",
  subtitle: "the big eater",
  radius: MACROPHAGE.radius,
  barColor: 0xd8_5a_3a,
  labelColor: 0xff_c8_8a,
  partColor: 0xff_a8_3a,
  partEmptyColor: 0x40_18_10,
  feast: true,
  create: (host, x, y) => new MacrophageBoss(host, x, y),
};

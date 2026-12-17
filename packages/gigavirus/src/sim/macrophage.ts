import { antibodyRadius, ANTIBODY, fireAntibody } from "./antibody.ts";
import { bossHaste } from "./boss.ts";
import type { ApexBoss, BossDef, BossHost } from "./boss.ts";
import { CueClock, hiddenBudget, reactionBudget } from "./camera/reaction.ts";
import { approachAngle, len, TAU } from "./math.ts";
import { SPECIES, bodyRadius, isApex, isBossPart } from "./species.ts";
import { underControl } from "./threatGate.ts";
import type { Creature, ViewRect, ViewZone } from "./types.ts";
import { VEIN_TELEGRAPH } from "./veinTelegraph.ts";

export const MACROPHAGE = {
  radius: 120,
  arriveSpeed: 190,
  pursueSpeed: 58,
  turnRate: 1.5,
  lungeRange: 2.6,
  lungeInterval: 3.2,
  lungeTelegraph: 0.95,
  lungeTelegraphEnraged: 0.72,
  lungeAimLock: 0.3,
  lungeSpeed: 500,
  lungeSpeedEnraged: 580,
  lungeTime: 0.62,
  lungeBack: 40,
  connectScale: 0.9,
  overextendTime: 2.4,
  overextendShed: 0.07,
  lysosomeCount: 5,
  lysosomeRadius: 14,
  lysosomeMassLoss: 0.2,
  lysosomeEmerge: 0.28,
  recoverTime: 0.7,
  volleyInterval: 7,
  volleyTelegraph: 0.85,
  volleyShots: 4,
  volleyShotsEnraged: 6,
  volleySpread: 1.15,
  volleyHoming: 0.6,
  recruitInterval: 8.5,
  recruitTelegraph: 0.8,
  recruitCount: [3, 5] as const,
  recruitRatio: [0.24, 0.5] as const,
  recoilSpeed: 210,
  fleeSpeedFactor: 0.56,
  enrageMass: 0.34,
  intervalEnraged: 0.75,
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
  private state = State.Arrive;
  private stateTimer = 0;
  private lungeTimer: number = MACROPHAGE.lungeInterval * 0.85;
  private volleyTimer: number = MACROPHAGE.volleyInterval * 0.8;
  private recruitTimer: number = MACROPHAGE.recruitInterval * 0.55;
  private connected = false;
  private lysosomesLeft: number = MACROPHAGE.lysosomeCount;
  private readonly exposed: Array<number> = [];
  private exposeAge = 0;
  private spin = 0;
  private wasEdible = false;
  private enraged = false;
  private readonly startMass: number;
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

  constructor(host: BossHost, x: number, y: number) {
    const c = host.spawnCreature(SPECIES.macrophage, x, y, MACROPHAGE.radius, 0);
    c.noCull = true;
    c.mode = 0;
    c.heading = Math.atan2(host.playerY - y, host.playerX - x);
    this.id = c.id;
    this.startMass = c.r * c.r;
    host.emit({ type: "bossSpawn", id: c.id, x, y });
  }

  partsLeft(): number {
    return this.lysosomesLeft;
  }

  totalParts(): number {
    return MACROPHAGE.lysosomeCount;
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

  private interval(base: number): number {
    return base * (this.enraged ? MACROPHAGE.intervalEnraged : 1);
  }

  update(host: BossHost, dt: number): void {
    const c = host.creatureById(this.id);
    if (!c || !c.alive) {
      return;
    }
    this.budget = Math.max(MACROPHAGE.visibleBudget, reactionBudget(host.reversal));
    this.hidden = Math.max(MACROPHAGE.edgeBudget, hiddenBudget(host.reversal));
    this.trackShots(host);
    const edible = c.r < host.edibleR;
    if (edible !== this.wasEdible) {
      this.wasEdible = edible;
      host.emit({ type: "bossEdible", id: c.id, edible });
      if (edible) {
        this.retract(host);
        this.cancelTell(host, c);
        this.endTell();
        this.state = State.Flee;
        c.telegraph = 0;
        this.fadeShots(host);
      } else if (this.state === State.Flee) {
        this.state = State.Pursue;
      }
    }
    if (!this.enraged && c.r * c.r < this.startMass * MACROPHAGE.enrageMass && !edible) {
      this.enraged = true;
      c.mode = 1;
      host.emit({ type: "bossEnrage", id: c.id, x: c.x, y: c.y });
    }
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
    this.spin += dt * 0.6;
    if (c.stun > 0) {
      c.vx *= Math.exp(-3 * dt);
      c.vy *= Math.exp(-3 * dt);
      this.placeLysosomes(host, c);
      this.updateCues(host, c);
      return;
    }
    switch (this.state) {
      case State.Arrive: {
        tvx = (dx / d) * MACROPHAGE.arriveSpeed * haste;
        tvy = (dy / d) * MACROPHAGE.arriveSpeed * haste;
        c.heading = approachAngle(c.heading, toPlayer, 3 * dt);
        if (gap < 240) {
          this.state = State.Pursue;
        }
        break;
      }
      case State.Pursue: {
        tvx = (dx / d) * MACROPHAGE.pursueSpeed * haste;
        tvy = (dy / d) * MACROPHAGE.pursueSpeed * haste;
        accel = 90;
        c.heading = approachAngle(c.heading, toPlayer, MACROPHAGE.turnRate * dt);
        this.lungeTimer -= dt;
        this.volleyTimer -= dt;
        this.recruitTimer -= dt;
        if (!host.playerAlive) {
          break;
        }
        if (this.lungeTimer <= 0 && gap < c.r * MACROPHAGE.lungeRange) {
          if (this.tellOpen(host, c, this.lungeTell())) {
            this.startLunge(host, c);
          } else {
            this.lungeTimer = MACROPHAGE.tellPostpone;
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
        } else if (this.recruitTimer <= 0) {
          this.state = State.RecruitTelegraph;
          this.stateTimer = MACROPHAGE.recruitTelegraph;
          c.telegraphKind = VEIN_TELEGRAPH.recruit;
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
        c.telegraph = Math.max(0.001, this.stateTimer);
        if (this.stateTimer > tel * MACROPHAGE.lungeAimLock) {
          const tx = host.playerX + host.playerVX * 0.3;
          const ty = host.playerY + host.playerVY * 0.3;
          c.heading = approachAngle(c.heading, Math.atan2(ty - c.y, tx - c.x), 2.6 * dt);
        }
        tvx = -Math.cos(c.heading) * MACROPHAGE.lungeBack * haste;
        tvy = -Math.sin(c.heading) * MACROPHAGE.lungeBack * haste;
        accel = 400;
        const sp = (this.enraged ? MACROPHAGE.lungeSpeedEnraged : MACROPHAGE.lungeSpeed) * haste;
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
        this.exposeAge += dt;
        if (this.stateTimer <= 0) {
          this.retract(host);
          this.state = State.Recover;
          this.stateTimer = MACROPHAGE.recoverTime * 0.6;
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
        const speed = host.playerTopSpeed * MACROPHAGE.fleeSpeedFactor * haste;
        let ax = -dx / d;
        let ay = -dy / d;
        const toCenter = len(c.x, c.y);
        if (toCenter > host.arenaR - c.r - 160) {
          const w = Math.min(1, (toCenter - (host.arenaR - c.r - 160)) / 160);
          ax = ax * (1 - w) + (-c.x / toCenter) * w + (-dy / d) * w * 0.8;
          ay = ay * (1 - w) + (-c.y / toCenter) * w + (dx / d) * w * 0.8;
        }
        const juke = Math.sin(host.time * 2.1) * 0.6;
        const a = Math.atan2(ay, ax) + juke;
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
    this.placeLysosomes(host, c);
    this.updateCues(host, c);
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
    this.state = State.LungeTelegraph;
    this.stateTimer = this.lungeTell();
    c.telegraphKind = VEIN_TELEGRAPH.engulf;
    c.timer2 = this.stateTimer;
    this.beginTell(host);
    host.emit({ type: "enemyWindup", id: c.id, x: c.x, y: c.y, kind: "lunge" });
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
    const mass = c.r * c.r;
    const lost = mass * MACROPHAGE.overextendShed;
    c.r = Math.sqrt(mass - lost);
    host.shed(c, lost, 7);
    c.vx *= 0.35;
    c.vy *= 0.35;
    const n = this.lysosomesLeft;
    const base = c.heading + Math.PI;
    for (let i = 0; i < n; i++) {
      const l = host.spawnCreature(
        SPECIES.lysosome,
        c.x,
        c.y,
        MACROPHAGE.lysosomeRadius * host.rng.range(0.95, 1.06),
        0,
      );
      l.noCull = true;
      l.parentId = c.id;
      l.slot = i;
      l.phase = base + ((i + 0.5) / n) * TAU;
      this.exposed.push(l.id);
    }
    host.emit({ type: "bossOverextend", id: c.id, x: c.x, y: c.y, exposed: n });
    host.emit({ type: "bossShrink", id: c.id, r: c.r, x: c.x, y: c.y });
  }

  private retract(host: BossHost): void {
    if (this.exposed.length === 0) {
      return;
    }
    for (const id of this.exposed) {
      const l = host.creatureById(id);
      if (l?.alive) {
        host.despawn(l);
      }
    }
    this.exposed.length = 0;
    host.emit({ type: "bossRetract", id: this.id });
  }

  private placeLysosomes(host: BossHost, c: Creature): void {
    if (this.exposed.length === 0) {
      return;
    }
    const emerge = Math.min(1, this.exposeAge / MACROPHAGE.lysosomeEmerge);
    for (const id of this.exposed) {
      const l = host.creatureById(id);
      if (!l?.alive) {
        continue;
      }
      const a = l.phase + this.spin * 0.4 + Math.sin(host.time * 2 + l.slot) * 0.04;
      const ringR = c.r * (0.62 + 0.38 * emerge) + l.r * 0.55 * emerge;
      l.x = c.x + Math.cos(a) * ringR;
      l.y = c.y + Math.sin(a) * ringR;
      l.vx = c.vx;
      l.vy = c.vy;
      l.heading = a;
    }
  }

  onPartEaten(host: BossHost, part: Creature): void {
    const idx = this.exposed.indexOf(part.id);
    if (idx >= 0) {
      this.exposed.splice(idx, 1);
    }
    this.lysosomesLeft = Math.max(0, this.lysosomesLeft - 1);
    const c = host.creatureById(this.id);
    if (!c || !c.alive) {
      return;
    }
    c.r *= Math.sqrt(1 - MACROPHAGE.lysosomeMassLoss);
    const dx = c.x - host.playerX;
    const dy = c.y - host.playerY;
    const d = len(dx, dy) || 1;
    c.vx = (dx / d) * MACROPHAGE.recoilSpeed * bossHaste(host);
    c.vy = (dy / d) * MACROPHAGE.recoilSpeed * bossHaste(host);
    c.telegraph = 0;
    host.emit({ type: "bossShrink", id: c.id, r: c.r, x: c.x, y: c.y });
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
    const alive = host.countAlive(def.id);
    const count = Math.min(
      host.rng.int(MACROPHAGE.recruitCount[0], MACROPHAGE.recruitCount[1]),
      Math.max(0, 20 - alive),
    );
    if (count <= 0) {
      return;
    }
    const toPlayer = Math.atan2(host.playerY - c.y, host.playerX - c.x);
    for (let i = 0; i < count; i++) {
      const a = toPlayer + host.rng.range(-1.5, 1.5);
      const ratio = host.rng.range(MACROPHAGE.recruitRatio[0], MACROPHAGE.recruitRatio[1]);
      const r = Math.max(bodyRadius(def) * 0.8, host.playerR * ratio);
      const x = c.x + Math.cos(a) * (c.r + r * 0.6);
      const y = c.y + Math.sin(a) * (c.r + r * 0.6);
      const b = host.spawnCreature(def, x, y, r, 0);
      b.vx = c.vx + Math.cos(a) * 170;
      b.vy = c.vy + Math.sin(a) * 170;
      b.heading = a;
    }
    host.emit({ type: "bossBud", id: c.id, count, x: c.x, y: c.y });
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

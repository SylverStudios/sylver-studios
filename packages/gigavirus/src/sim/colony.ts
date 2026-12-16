import { bossHaste } from "./boss.ts";
import type { ApexBoss, BossDef, BossHost } from "./boss.ts";
import { clamp, len } from "./math.ts";
import { SPECIES, bodyRadius, isBossPart } from "./species.ts";
import type { Vec2 } from "./twists.ts";
import type { Creature } from "./types.ts";

export type { BossHost } from "./boss.ts";

export const COLONY = {
  radius: 120,
  seedSets: [3, 4, 5] as const,
  seedLoss: 0.05,
  seedGain: 0.02,
  seedRatio: 0.3,
  seedFlight: 0.55,
  seedStagger: 0.12,
  seedLife: 6.5,
  firstGap: [0.55, 0.85] as const,
  seedGap: [0.5, 0.75] as const,
  seedTurn: 0.6,
  setPause: 1.3,
  firstSet: 1.2,
  phaseCuts: [1 / 3, 2 / 3] as const,
  pursueSpeed: 48,
  arriveSpeed: 170,
  budInterval: 5.2,
  budTelegraph: 0.9,
  budCount: [4, 6] as const,
  budRatio: [0.22, 0.5] as const,
  bloomBuds: 6,
  daughterRatio: 0.5,
  surgeInterval: [6.4, 5.4, 4.6] as const,
  surgeTelegraph: 0.85,
  surgeDuration: 0.6,
  surgeSpeed: 300,
  surgeRange: 3.2,
  fleeSpeedFactor: 0.56,
  fleeAccel: 520,
  fleeLook: 0.45,
  scatterKick: 220,
  finalReach: 0.75,
} as const;

const enum ColonyState {
  Arrive,
  Pursue,
  BudTelegraph,
  SurgeTelegraph,
  Surge,
  Flee,
}

interface Seed {
  id: number;
  ox: number;
  oy: number;
  x: number;
  y: number;
  t: number;
  flight: number;
  life: number;
}

function ease(u: number): number {
  const k = 1 - clamp(u, 0, 1);
  return 1 - k * k * k;
}

export class ColonyBoss implements ApexBoss {
  readonly id: number;
  readonly feeds = true;
  private state = ColonyState.Arrive;
  private stateTimer = 0;
  private budTimer: number = COLONY.budInterval * 0.6;
  private surgeTimer: number = COLONY.surgeInterval[0] * 0.7;
  private surgeX = 0;
  private surgeY = 0;
  private wasEdible = false;
  private seeds: Array<Seed> = [];
  private setTimer: number = COLONY.firstSet;
  private side = 1;
  private mass0 = 0;
  private gap0 = 1;
  private entryArea = 1;
  private swim = 1;
  private seedR = 1;
  private caught = 0;
  private phaseIdx = 0;
  private closing = false;
  defeated = false;

  constructor(host: BossHost, x: number, y: number) {
    const c = host.spawnCreature(SPECIES.colony, x, y, COLONY.radius, 0);
    c.noCull = true;
    this.id = c.id;
    this.entryArea = host.playerR * host.playerR;
    this.swim = Math.max(1, host.playerSwimSpeed);
    this.seedR = Math.max(bodyRadius(SPECIES.nodule) * 0.8, host.playerR * COLONY.seedRatio);
    host.emit({ type: "bossSpawn", id: c.id, x, y });
  }

  get body(): number {
    return this.id;
  }

  partsLeft(): number {
    return 0;
  }

  totalParts(): number {
    return 0;
  }

  seedsCaught(): number {
    return this.caught;
  }

  phase(): number {
    return this.phaseIdx;
  }

  partGain(): number {
    return this.entryArea * COLONY.seedGain;
  }

  onPartEaten(host: BossHost, part: Creature): void {
    this.seeds = this.seeds.filter((s) => s.id !== part.id);
    const c = host.creatureById(this.id);
    if (!c || !c.alive) {
      return;
    }
    this.measure(c, host);
    this.caught++;
    const mass = Math.max(1, this.mass0 * (1 - COLONY.seedLoss * this.caught));
    c.r = Math.sqrt(mass);
    host.emit({ type: "bossShrink", id: c.id, r: c.r, x: c.x, y: c.y });
    this.settle(host, c);
  }

  update(host: BossHost, dt: number): void {
    const c = host.creatureById(this.id);
    if (!c || !c.alive) {
      return;
    }
    this.measure(c, host);
    this.settle(host, c);
    this.stepSeeds(host, c, dt);
    const dx = host.playerX - c.x;
    const dy = host.playerY - c.y;
    const d = len(dx, dy) || 1;
    const gap = d - c.r - host.playerR;
    let tvx = 0;
    let tvy = 0;
    let accel = 220;
    const haste = bossHaste(host);
    this.stateTimer -= dt;
    if (c.stun > 0) {
      c.vx *= Math.exp(-3 * dt);
      c.vy *= Math.exp(-3 * dt);
      return;
    }
    switch (this.state) {
      case ColonyState.Arrive: {
        tvx = (dx / d) * COLONY.arriveSpeed * haste;
        tvy = (dy / d) * COLONY.arriveSpeed * haste;
        if (gap < 220) {
          this.state = ColonyState.Pursue;
        }
        break;
      }
      case ColonyState.Pursue: {
        tvx = (dx / d) * COLONY.pursueSpeed * haste;
        tvy = (dy / d) * COLONY.pursueSpeed * haste;
        accel = 90;
        this.budTimer -= dt;
        this.surgeTimer -= dt;
        if (!host.playerAlive) {
          break;
        }
        if (this.surgeTimer <= 0 && gap < c.r * COLONY.surgeRange) {
          this.state = ColonyState.SurgeTelegraph;
          this.stateTimer = COLONY.surgeTelegraph;
          this.surgeX = host.playerX + host.playerVX * 0.2;
          this.surgeY = host.playerY + host.playerVY * 0.2;
          c.telegraphKind = 2;
          host.emit({
            type: "bossTelegraph",
            id: c.id,
            kind: "surge",
            x: c.x,
            y: c.y,
            tx: this.surgeX,
            ty: this.surgeY,
          });
        } else if (this.budTimer <= 0) {
          this.state = ColonyState.BudTelegraph;
          this.stateTimer = COLONY.budTelegraph;
          c.telegraphKind = 3;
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
      case ColonyState.BudTelegraph: {
        c.telegraph = Math.max(0, this.stateTimer);
        if (this.stateTimer <= 0) {
          c.telegraph = 0;
          this.spawnBuds(host, c, host.rng.int(COLONY.budCount[0], COLONY.budCount[1]));
          this.budTimer = COLONY.budInterval * host.rng.range(0.85, 1.15);
          this.state = ColonyState.Pursue;
        }
        break;
      }
      case ColonyState.SurgeTelegraph: {
        c.telegraph = Math.max(0, this.stateTimer);
        accel = 400;
        if (this.stateTimer <= 0) {
          c.telegraph = 0;
          this.state = ColonyState.Surge;
          this.stateTimer = COLONY.surgeDuration;
          const sx = this.surgeX - c.x;
          const sy = this.surgeY - c.y;
          const sd = len(sx, sy) || 1;
          c.vx = (sx / sd) * COLONY.surgeSpeed * haste;
          c.vy = (sy / sd) * COLONY.surgeSpeed * haste;
          host.emit({ type: "bossSurge", id: c.id });
        }
        break;
      }
      case ColonyState.Surge: {
        const sp = len(c.vx, c.vy) || 1;
        tvx = (c.vx / sp) * COLONY.surgeSpeed * haste;
        tvy = (c.vy / sp) * COLONY.surgeSpeed * haste;
        accel = 2000;
        if (this.stateTimer <= 0) {
          this.state = ColonyState.Pursue;
          this.surgeTimer = COLONY.surgeInterval[this.phaseIdx] * host.rng.range(0.85, 1.2);
        }
        break;
      }
      case ColonyState.Flee: {
        const speed = host.playerSwimSpeed * COLONY.fleeSpeedFactor;
        const away = this.fleeDir(host, c, -dx / d, -dy / d, speed);
        tvx = away.x * speed;
        tvy = away.y * speed;
        accel = COLONY.fleeAccel;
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
  }

  private settle(host: BossHost, c: Creature): void {
    const edible = c.r < host.playerR;
    if (edible !== this.wasEdible) {
      this.wasEdible = edible;
      host.emit({ type: "bossEdible", id: c.id, edible });
      if (edible) {
        this.state = ColonyState.Flee;
        c.telegraph = 0;
        c.telegraphKind = 0;
        this.scatter(host);
      } else if (this.state === ColonyState.Flee) {
        this.state = ColonyState.Pursue;
      }
    }
    if (!edible) {
      this.checkPhase(host, c);
    }
  }

  private scatter(host: BossHost): void {
    host.forEachCreature((b) => {
      const escort = b.species.id === SPECIES.bud.id;
      if (
        !b.alive ||
        b.id === this.id ||
        b.species.hazard ||
        isBossPart(b.species) ||
        (!escort && b.r < host.edibleR)
      ) {
        return;
      }
      const ax = b.x - host.playerX;
      const ay = b.y - host.playerY;
      const d = len(ax, ay) || 1;
      b.vx += (ax / d) * COLONY.scatterKick;
      b.vy += (ay / d) * COLONY.scatterKick;
      b.telegraph = 0;
    });
  }

  private measure(c: Creature, host: BossHost): void {
    if (this.mass0 > 0) {
      return;
    }
    this.mass0 = c.r * c.r;
    this.gap0 = Math.max(1, c.r - host.playerR);
  }

  private fleeDir(host: BossHost, c: Creature, ax: number, ay: number, speed: number): Vec2 {
    const toC = len(c.x, c.y);
    const room = host.arenaR - c.r - toC;
    const look = Math.max(24, speed * COLONY.fleeLook);
    if (toC < 1 || room > look) {
      return { x: ax, y: ay };
    }
    const nx = c.x / toC;
    const ny = c.y / toC;
    const out = ax * nx + ay * ny;
    if (out <= 0) {
      return { x: ax, y: ay };
    }
    const w = clamp(1 - room / look, 0, 1);
    let tx = ax - nx * out * w;
    let ty = ay - ny * out * w;
    if (len(ax - nx * out, ay - ny * out) < 0.2) {
      const side = (host.playerX - c.x) * -ny + (host.playerY - c.y) * nx;
      const s = Math.abs(side) > 1 ? -Math.sign(side) : this.side;
      tx += -ny * s * w;
      ty += nx * s * w;
    }
    const tl = len(tx, ty) || 1;
    return { x: tx / tl, y: ty / tl };
  }

  private checkPhase(host: BossHost, c: Creature): void {
    const closed = clamp(1 - (c.r - host.playerR) / this.gap0, 0, 1);
    let next = 0;
    for (const cut of COLONY.phaseCuts) {
      if (closed >= cut) {
        next++;
      }
    }
    if (next <= this.phaseIdx) {
      return;
    }
    this.phaseIdx = next;
    if (next === 1) {
      this.spawnDaughters(host, c);
      host.emit({ type: "bossSplit", id: c.id, x: c.x, y: c.y });
    } else {
      this.spawnBuds(host, c, COLONY.bloomBuds);
      host.emit({ type: "bossBloom", id: c.id, x: c.x, y: c.y });
    }
    this.surgeTimer = Math.min(this.surgeTimer, COLONY.surgeInterval[next]);
  }

  private stepSeeds(host: BossHost, c: Creature, dt: number): void {
    let keep = 0;
    for (const s of this.seeds) {
      const n = host.creatureById(s.id);
      if (!n || !n.alive) {
        continue;
      }
      s.t += dt;
      const u = s.t / s.flight;
      if (u < 1) {
        const k = ease(u);
        n.x = s.ox + (s.x - s.ox) * k;
        n.y = s.oy + (s.y - s.oy) * k;
      } else {
        n.x = s.x;
        n.y = s.y + Math.sin(host.time * 2.1 + s.id) * n.r * 0.06;
        if (s.t - s.flight > s.life) {
          host.emit({ type: "bossReabsorb", id: n.id, x: n.x, y: n.y });
          host.despawn(n);
          continue;
        }
      }
      n.vx = 0;
      n.vy = 0;
      this.seeds[keep++] = s;
    }
    this.seeds.length = keep;
    if (
      this.seeds.length > 0 ||
      this.state === ColonyState.Flee ||
      this.state === ColonyState.Arrive
    ) {
      return;
    }
    this.setTimer -= dt;
    if (this.setTimer > 0 || !host.playerAlive) {
      return;
    }
    this.throwSet(host, c, COLONY.seedSets[this.phaseIdx]);
    this.setTimer = COLONY.setPause;
  }

  private catchesToFlip(host: BossHost): number {
    const g = this.partGain();
    const pa = host.playerR * host.playerR;
    for (let n = 1; n < 40; n++) {
      const mother = this.mass0 * (1 - COLONY.seedLoss * (this.caught + n));
      if (mother < pa + n * g) {
        return n;
      }
    }
    return 40;
  }

  private landOk(
    host: BossHost,
    c: Creature,
    x: number,
    y: number,
    chosen: ReadonlyArray<Seed>,
    gap: number,
  ): boolean {
    const sr = this.seedR;
    if (len(x, y) > host.arenaR - sr - host.playerR) {
      return false;
    }
    const md = len(x - c.x, y - c.y);
    if (md < c.r + sr + host.playerR * 1.5 + 40) {
      return false;
    }
    if (this.closing && md > c.r + host.playerR + COLONY.finalReach * this.swim) {
      return false;
    }
    for (const s of chosen) {
      if (len(x - s.x, y - s.y) < gap * 0.6) {
        return false;
      }
    }
    return true;
  }

  private throwSet(host: BossHost, c: Creature, count: number): void {
    const rng = host.rng;
    this.side = -this.side;
    const ux = host.playerX - c.x;
    const uy = host.playerY - c.y;
    this.closing = this.catchesToFlip(host) <= count + 1;
    const toward = Math.atan2(uy, ux);
    let heading = toward + this.side * (Math.PI / 2 - 0.35);
    let cx = host.playerX;
    let cy = host.playerY;
    const near = c.r + host.playerR + COLONY.finalReach * this.swim * 0.3;
    if (this.closing && len(ux, uy) > near) {
      cx = c.x + Math.cos(toward) * near;
      cy = c.y + Math.sin(toward) * near;
      heading = toward + this.side * (Math.PI / 2);
    }
    const chosen: Array<Seed> = [];
    for (let i = 0; i < count; i++) {
      const span = i === 0 ? COLONY.firstGap : COLONY.seedGap;
      const gap = rng.range(span[0], span[1]) * this.swim;
      let px = 0;
      let py = 0;
      let found = false;
      let bestD = -1;
      for (const k of [0, 1, -1, 2, -2, 3, -3, 4, -4, 5, -5]) {
        const a = heading + k * 0.4 * this.side;
        const x = cx + Math.cos(a) * gap;
        const y = cy + Math.sin(a) * gap;
        if (this.landOk(host, c, x, y, chosen, gap)) {
          px = x;
          py = y;
          heading = a;
          found = true;
          break;
        }
        const md = len(x - c.x, y - c.y);
        const score = this.closing ? 1e6 - Math.abs(md - c.r - host.playerR * 2) : md;
        if (len(x, y) <= host.arenaR - this.seedR - host.playerR && score > bestD) {
          bestD = score;
          px = x;
          py = y;
        }
      }
      if (!found && bestD < 0) {
        break;
      }
      const toward = Math.atan2(py - c.y, px - c.x);
      const ox = c.x + Math.cos(toward) * (c.r + this.seedR * 0.6);
      const oy = c.y + Math.sin(toward) * (c.r + this.seedR * 0.6);
      const n = host.spawnCreature(SPECIES.nodule, ox, oy, this.seedR * rng.range(0.95, 1.08), 0);
      n.noCull = true;
      n.parentId = c.id;
      n.slot = i;
      const seed: Seed = {
        id: n.id,
        ox,
        oy,
        x: px,
        y: py,
        t: -i * COLONY.seedStagger,
        flight: COLONY.seedFlight,
        life: COLONY.seedLife,
      };
      chosen.push(seed);
      cx = px;
      cy = py;
      heading += rng.range(-COLONY.seedTurn, COLONY.seedTurn);
    }
    for (const s of chosen) {
      const n = host.creatureById(s.id);
      if (n && s.t < 0) {
        n.x = s.ox;
        n.y = s.oy;
      }
    }
    this.seeds.push(...chosen);
    host.emit({ type: "bossSeeds", id: c.id, count: chosen.length, x: c.x, y: c.y });
  }

  private spawnDaughters(host: BossHost, c: Creature): void {
    const bud = SPECIES.bud;
    const r = Math.max(bodyRadius(bud) * 0.8, Math.sqrt(this.entryArea) * COLONY.daughterRatio);
    const toPlayer = Math.atan2(host.playerY - c.y, host.playerX - c.x);
    for (const side of [-1, 1]) {
      const a = toPlayer + Math.PI + side * 1.1;
      const b = host.spawnCreature(
        bud,
        c.x + Math.cos(a) * (c.r + r),
        c.y + Math.sin(a) * (c.r + r),
        r,
        0,
      );
      b.vx = Math.cos(a) * 240;
      b.vy = Math.sin(a) * 240;
    }
  }

  private spawnBuds(host: BossHost, c: Creature, want: number): void {
    const bud = SPECIES.bud;
    const alive = host.countAlive(bud.id);
    const count = Math.min(want, Math.max(0, 22 - alive));
    if (count <= 0) {
      return;
    }
    const toPlayer = Math.atan2(host.playerY - c.y, host.playerX - c.x);
    for (let i = 0; i < count; i++) {
      const a = toPlayer + host.rng.range(-1.4, 1.4);
      const ratio = host.rng.range(COLONY.budRatio[0], COLONY.budRatio[1]);
      const r = Math.max(bodyRadius(bud) * 0.8, host.playerR * ratio);
      const x = c.x + Math.cos(a) * (c.r + r * 0.6);
      const y = c.y + Math.sin(a) * (c.r + r * 0.6);
      const b = host.spawnCreature(bud, x, y, r, 0);
      b.vx = c.vx + Math.cos(a) * 160;
      b.vy = c.vy + Math.sin(a) * 160;
      b.noCull = false;
    }
    host.emit({ type: "bossBud", id: c.id, count, x: c.x, y: c.y });
  }

  isSurging(): boolean {
    return this.state === ColonyState.Surge;
  }

  stateName(): string {
    return ["arrive", "pursue", "bud-telegraph", "surge-telegraph", "surge", "flee"][this.state];
  }
}

export const COLONY_BOSS: BossDef = {
  species: "colony",
  title: "THE COLONY",
  subtitle: "mother biofilm",
  radius: COLONY.radius,
  barColor: 0xb6_d6_3c,
  labelColor: 0xd3_ef_6a,
  partColor: 0xf3_f5_6a,
  partEmptyColor: 0x3a_44_20,
  cue: "CATCH SEEDS",
  devourCue: "TOUCH TO DEVOUR",
  create: (host, x, y) => new ColonyBoss(host, x, y),
};

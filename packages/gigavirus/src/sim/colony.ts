import { bossHaste } from "./boss.ts";
import type { ApexBoss, BossDef, BossHost } from "./boss.ts";
import { approachAngle, len, TAU } from "./math.ts";
import { SPECIES, bodyRadius } from "./species.ts";
import type { Creature } from "./types.ts";

export type { BossHost } from "./boss.ts";

export const COLONY = {
  radius: 120,
  noduleCount: 6,
  noduleRadius: 13,
  noduleOrbitSpeed: 0.32,
  noduleMassLoss: 0.2,
  leadPair: 2,
  leadOffset: 1.6,
  restOffset: 0.35,
  splitDaughterMass: 0.12,
  splitMotherKeep: 0.76,
  pursueSpeed: 48,
  arriveSpeed: 170,
  budInterval: 5.2,
  budTelegraph: 0.9,
  budCount: [4, 6] as const,
  budRatio: [0.22, 0.5] as const,
  surgeInterval: 6.4,
  surgeTelegraph: 0.85,
  surgeDuration: 0.6,
  surgeSpeed: 300,
  surgeRange: 3.2,
  recoilSpeed: 190,
  fleeSpeedFactor: 0.56,
} as const;

const enum ColonyState {
  Arrive,
  Pursue,
  BudTelegraph,
  SurgeTelegraph,
  Surge,
  Recoil,
  Flee,
}

export class ColonyBoss implements ApexBoss {
  readonly id: number;
  private state = ColonyState.Arrive;
  private stateTimer = 0;
  private budTimer: number = COLONY.budInterval * 0.6;
  private surgeTimer: number = COLONY.surgeInterval * 0.7;
  private surgeX = 0;
  private surgeY = 0;
  private rotation = 0;
  private readonly noduleIds: Array<number> = [];
  private split = false;
  private wasEdible = false;
  defeated = false;

  constructor(host: BossHost, x: number, y: number) {
    const def = SPECIES.colony;
    const c = host.spawnCreature(def, x, y, COLONY.radius, 0);
    c.noCull = true;
    this.id = c.id;
    const nodule = SPECIES.nodule;
    for (let i = 0; i < COLONY.noduleCount; i++) {
      const n = host.spawnCreature(
        nodule,
        x,
        y,
        COLONY.noduleRadius * host.rng.range(0.95, 1.08),
        0,
      );
      n.noCull = true;
      n.parentId = c.id;
      n.slot = i;
      this.noduleIds.push(n.id);
    }
    this.placeNodules(host, c, 0);
    host.emit({ type: "bossSpawn", id: c.id, x, y });
  }

  get body(): number {
    return this.id;
  }

  partsLeft(host: BossHost): number {
    return this.noduleCount(host);
  }

  totalParts(): number {
    return COLONY.noduleCount;
  }

  onPartEaten(host: BossHost, _part: Creature): void {
    this.onNoduleEaten(host);
  }

  noduleCount(host: BossHost): number {
    let n = 0;
    for (const id of this.noduleIds) {
      if (host.creatureById(id)?.alive) {
        n++;
      }
    }
    return n;
  }

  update(host: BossHost, dt: number): void {
    const c = host.creatureById(this.id);
    if (!c || !c.alive) {
      return;
    }
    const edible = c.r < host.edibleR;
    if (edible !== this.wasEdible) {
      this.wasEdible = edible;
      host.emit({ type: "bossEdible", id: c.id, edible });
      if (edible) {
        this.state = ColonyState.Flee;
        c.telegraph = 0;
      } else if (this.state === ColonyState.Flee) {
        this.state = ColonyState.Pursue;
      }
    }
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
      this.placeNodules(host, c, dt);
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
          this.spawnBuds(host, c);
          this.budTimer = COLONY.budInterval * host.rng.range(0.85, 1.15);
          this.state = ColonyState.Pursue;
        }
        break;
      }
      case ColonyState.SurgeTelegraph: {
        c.telegraph = Math.max(0, this.stateTimer);
        tvx = 0;
        tvy = 0;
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
          this.surgeTimer = COLONY.surgeInterval * host.rng.range(0.85, 1.2);
        }
        break;
      }
      case ColonyState.Recoil: {
        accel = 260;
        if (this.stateTimer <= 0) {
          this.state = ColonyState.Pursue;
        }
        break;
      }
      case ColonyState.Flee: {
        const speed = host.playerTopSpeed * COLONY.fleeSpeedFactor * haste;
        let ax = -dx / d;
        let ay = -dy / d;
        const toCenter = len(c.x, c.y);
        if (toCenter > host.arenaR - c.r - 160) {
          const w = Math.min(1, (toCenter - (host.arenaR - c.r - 160)) / 160);
          ax = ax * (1 - w) + (-c.x / toCenter) * w + (-dy / d) * w * 0.8;
          ay = ay * (1 - w) + (-c.y / toCenter) * w + (dx / d) * w * 0.8;
        }
        const juke = Math.sin(host.time * 2.3) * 0.6;
        const a = Math.atan2(ay, ax) + juke;
        tvx = Math.cos(a) * speed;
        tvy = Math.sin(a) * speed;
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
    this.placeNodules(host, c, dt);
  }

  private placeNodules(host: BossHost, c: Creature, dt: number): void {
    this.rotation += COLONY.noduleOrbitSpeed * dt;
    for (const id of this.noduleIds) {
      const n = host.creatureById(id);
      if (!n || !n.alive) {
        continue;
      }
      const a =
        this.rotation +
        (n.slot / COLONY.noduleCount) * TAU +
        Math.sin(host.time * 1.3 + n.slot) * 0.05;
      const ringR = c.r + n.r * (n.slot < COLONY.leadPair ? COLONY.leadOffset : COLONY.restOffset);
      n.x = c.x + Math.cos(a) * ringR;
      n.y = c.y + Math.sin(a) * ringR;
      n.vx = c.vx;
      n.vy = c.vy;
      n.heading = approachAngle(n.heading, a, 10);
    }
  }

  private spawnBuds(host: BossHost, c: Creature): void {
    const bud = SPECIES.bud;
    const alive = host.countAlive(bud.id);
    const count = Math.min(
      host.rng.int(COLONY.budCount[0], COLONY.budCount[1]),
      Math.max(0, 22 - alive),
    );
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

  onNoduleEaten(host: BossHost): void {
    const c = host.creatureById(this.id);
    if (!c || !c.alive) {
      return;
    }
    c.r *= Math.sqrt(1 - COLONY.noduleMassLoss);
    const dx = c.x - host.playerX;
    const dy = c.y - host.playerY;
    const d = len(dx, dy) || 1;
    c.vx = (dx / d) * COLONY.recoilSpeed * bossHaste(host);
    c.vy = (dy / d) * COLONY.recoilSpeed * bossHaste(host);
    c.telegraph = 0;
    if (this.state !== ColonyState.Flee) {
      this.state = ColonyState.Recoil;
      this.stateTimer = 0.7;
    }
    host.emit({ type: "bossShrink", id: c.id, r: c.r, x: c.x, y: c.y });
    if (!this.split && this.noduleCount(host) === 0) {
      this.doSplit(host, c);
    }
  }

  private doSplit(host: BossHost, c: Creature): void {
    this.split = true;
    const daughterR = c.r * Math.sqrt(COLONY.splitDaughterMass);
    c.r *= Math.sqrt(COLONY.splitMotherKeep);
    const bud = SPECIES.bud;
    const toPlayer = Math.atan2(host.playerY - c.y, host.playerX - c.x);
    for (const side of [-1, 1]) {
      const a = toPlayer + Math.PI + side * 1.1;
      const x = c.x + Math.cos(a) * (c.r + daughterR);
      const y = c.y + Math.sin(a) * (c.r + daughterR);
      const b = host.spawnCreature(bud, x, y, daughterR, 0);
      b.vx = Math.cos(a) * 240;
      b.vy = Math.sin(a) * 240;
    }
    host.emit({ type: "bossSplit", id: c.id, x: c.x, y: c.y });
    host.emit({ type: "bossShrink", id: c.id, r: c.r, x: c.x, y: c.y });
  }

  isSurging(): boolean {
    return this.state === ColonyState.Surge;
  }

  stateName(): string {
    return ["arrive", "pursue", "bud-telegraph", "surge-telegraph", "surge", "recoil", "flee"][
      this.state
    ];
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
  create: (host, x, y) => new ColonyBoss(host, x, y),
};

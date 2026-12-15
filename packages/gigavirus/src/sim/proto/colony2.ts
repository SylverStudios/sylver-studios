import type { ApexBoss, BossHost } from "../boss.ts";
import { clamp01, len, lerp, smoothstep, TAU, wrapAngle } from "../math.ts";
import type { PlayerState } from "../sim.ts";
import type { Creature, SpeciesDef } from "../types.ts";

export type ProtoKitId = "fresh" | "evolved";

export interface ProtoKit {
  id: ProtoKitId;
  label: string;
  bite: number;
  capsid: number;
  lungeCharges: number;
  dormancy: boolean;
}

export const FRESH_KIT: ProtoKit = {
  id: "fresh",
  label: "Fresh virus",
  bite: 0.04,
  capsid: 3,
  lungeCharges: 1,
  dormancy: false,
};

export const EVOLVED_KIT: ProtoKit = {
  id: "evolved",
  label: "Evolved virus",
  bite: 0.09,
  capsid: 5,
  lungeCharges: 2,
  dormancy: true,
};

export function protoKit(id: string | null | undefined): ProtoKit {
  return id === "evolved" ? EVOLVED_KIT : FRESH_KIT;
}

export interface ProtoConfig {
  kit: ProtoKitId;
  bite: number;
}

export function protoConfig(kit: string | null | undefined, bite?: number): ProtoConfig {
  const k = protoKit(kit);
  const b = bite !== undefined && Number.isFinite(bite) && bite > 0 ? bite : k.bite;
  return { kit: k.id, bite: Math.min(0.5, Math.max(0.01, b)) };
}

export const PROTO_BUILD: ReadonlyArray<string> = ["flagella", "cilia", "twitch"];

export interface C2PhaseDef {
  until: number;
  arenaR: number;
  span: number;
  wander: number;
}

export const C2_PHASES: ReadonlyArray<C2PhaseDef> = [
  { until: 0.66, arenaR: 420, span: 800, wander: 50 },
  { until: 0.33, arenaR: 560, span: 1020, wander: 120 },
  { until: 0, arenaR: 720, span: 1320, wander: 190 },
];

export function c2Phase(i: number): C2PhaseDef {
  return C2_PHASES[Math.max(0, Math.min(C2_PHASES.length - 1, i))];
}

export const C2 = {
  startArena: 990,
  playerStartY: 300,
  burstTime: 0.9,
  motherR: 150,
  endFrac: 0.78,
  drift: 26,
  driftAccel: 40,
  noduleCount: 6,
  noduleR: 15,
  noduleSpin: 0.22,
  ripeScale: 1.55,
  ripeOut: 1.15,
  restOut: 0.3,
  ripeTime: 3,
  coreFrac: 0.45,
  foodReturn: 0.2,
  preyReturn: 0.12,
  expireReturn: 0.02,
  maxPlayerR: 1.6,
  foodR: 10,
  foodCount: [6, 9] as const,
  biteKnock: 1.4,
  biteInvuln: 0.6,
  arriveTime: 2.6,
  introTime: 1.5,
  beatTime: 1.7,
  telegraph: [0.8, 0.75, 0.62] as const,
  restTime: [0.45, 0.3, 0.2] as const,
  ripeCount: [1, 2, 2] as const,
  ring: { count: 40, gapSlots: 4, speed: 210, sporeR: 9 },
  volley: {
    count: 5,
    spread: 0.26,
    speed: 175,
    drag: 0.6,
    minSpeed: 28,
    size: [1.08, 1.3] as const,
    wither: 0.45,
    life: 7.5,
  },
  spiral: { duration: 5, interval: 0.13, spin: 0.72, speed: 190 },
  sweep: { half: 0.36, telegraph: 0.95, second: 0.6, linger: 0.18 },
  swarm: { count: 4, r: 9 },
  bloom: { orbit: 95, spin: 0.85, count: 24, gapSlots: 4, speed: 170, interval: 1.25, satR: 0.42 },
  fleeFactor: 0.55,
  maxSpores: 170,
} as const;

export const C2_FOOD = "c2bud";

function protoSpecies(
  def: Omit<SpeciesDef, "hazard" | "aware" | "faces" | "wobble"> & Partial<SpeciesDef>,
): SpeciesDef {
  return { hazard: false, aware: false, faces: false, wobble: 0.04, ...def };
}

export const C2_SPECIES = {
  mother: protoSpecies({
    id: "c2mother",
    name: "The Colony",
    artKey: "boss.colony",
    sizeClass: "Apex",
    bodyDiameter: 240,
    canvas: 256,
    behavior: "colony",
    params: { speed: 30, accel: 60 },
    aware: true,
    spawnWeight: 0,
    maxAlive: 1,
    colors: [0x9c_cf_3e, 0x5d_8f_2a, 0xe9_f7_74, 0x3b_6b_26],
    wobble: 0.03,
    shrinkResist: 0,
    scripted: true,
  }),
  nodule: protoSpecies({
    id: "c2nodule",
    name: "Nodule",
    artKey: "boss.colony.nodule",
    sizeClass: "Part",
    bodyDiameter: 24,
    canvas: 32,
    behavior: "nodule",
    params: { speed: 0, accel: 0 },
    faces: true,
    spawnWeight: 0,
    maxAlive: 6,
    colors: [0xf3_f5_6a, 0xb9_d6_3c, 0xff_ff_c4],
    wobble: 0.06,
    shrinkResist: 0,
    scripted: true,
  }),
  satellite: protoSpecies({
    id: "c2satellite",
    name: "Bloom Daughter",
    artKey: "boss.colony",
    sizeClass: "Part",
    bodyDiameter: 240,
    canvas: 256,
    behavior: "nodule",
    params: { speed: 0, accel: 0 },
    spawnWeight: 0,
    maxAlive: 2,
    colors: [0x9c_cf_3e, 0x5d_8f_2a, 0xe9_f7_74],
    wobble: 0.05,
    shrinkResist: 0,
    scripted: true,
  }),
  spore: protoSpecies({
    id: "c2spore",
    name: "Spore",
    artKey: "mob.cortex.spark",
    sizeClass: "Hazard",
    bodyDiameter: 12,
    canvas: 16,
    behavior: "projectile",
    params: { speed: 0, accel: 0 },
    hazard: true,
    spawnWeight: 0,
    maxAlive: 200,
    colors: [0xf5_f0_4a, 0xff_ff_c0, 0xc8_e0_2a],
    wobble: 0.06,
  }),
  daughter: protoSpecies({
    id: "c2daughter",
    name: "Daughter Cell",
    artKey: "mob.dish.coccus",
    sizeClass: "L",
    bodyDiameter: 16,
    canvas: 24,
    behavior: "projectile",
    params: { speed: 0, accel: 0 },
    spawnWeight: 0,
    maxAlive: 30,
    colors: [0xc6_e8_5a, 0x86_b8_3a, 0xf0_ff_b0],
    wobble: 0.05,
  }),
  food: protoSpecies({
    id: C2_FOOD,
    name: "Colony Bud",
    artKey: "mob.dish.mote",
    sizeClass: "XS",
    bodyDiameter: 10,
    canvas: 16,
    behavior: "inert",
    params: { speed: 14, accel: 14, jitter: 18 },
    spawnWeight: 0,
    maxAlive: 120,
    colors: [0xf3_f5_6a, 0xd3_ef_6a, 0xff_ff_c4],
    wobble: 0.04,
  }),
  swarmer: protoSpecies({
    id: "c2swarmer",
    name: "Swarmer",
    artKey: "mob.dish.coccus",
    sizeClass: "S",
    bodyDiameter: 16,
    canvas: 24,
    behavior: "bud",
    params: { speed: 80, accel: 160, jitter: 200, sense: 400 },
    aware: true,
    spawnWeight: 0,
    maxAlive: 24,
    colors: [0xc6_e8_5a, 0x86_b8_3a, 0xf0_ff_b0],
  }),
};

export type C2State = "arrive" | "intro" | "telegraph" | "cast" | "window" | "beat" | "finished";

export type C2Pattern = "none" | "ring" | "volley" | "spiral" | "sweep";

export const PATTERN_NAMES: ReadonlyMap<C2Pattern, string> = new Map<C2Pattern, string>([
  ["ring", "SPORE RING"],
  ["volley", "BUD VOLLEY"],
  ["spiral", "SPIRAL"],
  ["sweep", "ROOT SWEEP"],
]);

export const PHASE_NAMES: ReadonlyArray<string> = ["THE COLONY", "IT HARDENS", "BLOOM"];

export interface C2Framing {
  x: number;
  y: number;
  arenaR: number;
  span: number;
}

export interface C2Wedge {
  angle: number;
  half: number;
  t: number;
  dur: number;
  slammed: boolean;
  linger: number;
}

export interface Colony2Host extends BossHost {
  player: PlayerState;
  coreR: number;
  biteFrac: number;
  hurt(c: Creature): boolean;
}

const POOLS: ReadonlyArray<ReadonlyArray<C2Pattern>> = [
  ["ring", "volley"],
  ["ring", "volley", "spiral", "sweep"],
  ["ring", "volley", "spiral", "sweep"],
];

export class Colony2Boss implements ApexBoss {
  readonly id: number;
  readonly centerX: number;
  readonly centerY: number;
  state: C2State = "arrive";
  pattern: C2Pattern = "none";
  phase = 0;
  mass = 1;
  stateT = 0;
  stateDur: number = C2.arriveTime;
  memR: number = C2.startArena;
  private memFrom: number = C2.startArena;
  private memTo: number = C2.startArena;
  private memT = 1;
  ringGaps: Array<number> = [];
  ringGapHalf = 0;
  aim: Array<number> = [];
  spiralAngle = 0;
  spiralDir = 1;
  readonly wedges: Array<C2Wedge> = [];
  readonly noduleIds: Array<number> = [];
  readonly satelliteIds: Array<number> = [];
  satAngle = 0;
  bites = 0;
  defeated = false;
  readonly named = new Set<C2Pattern>();
  private rotation = 0;
  private emitAcc = 0;
  private bloomAcc = 0;
  private bloomSide = 0;
  private ringBase = 0;
  private bag: Array<C2Pattern> = [];
  private last: C2Pattern = "none";
  private readonly spores: Array<number> = [];
  private readonly daughters: Array<number> = [];
  private readonly startPlayerR: number;
  private wave2 = false;

  constructor(host: BossHost, x: number, y: number, playerR: number) {
    this.centerX = x;
    this.centerY = y;
    this.startPlayerR = playerR;
    const c = host.spawnCreature(C2_SPECIES.mother, x, y, C2.motherR * 0.55, 0);
    c.noCull = true;
    this.id = c.id;
    for (let i = 0; i < C2.noduleCount; i++) {
      const n = host.spawnCreature(C2_SPECIES.nodule, x, y, C2.noduleR, 0);
      n.noCull = true;
      n.parentId = c.id;
      n.slot = i;
      n.mode = 0;
      n.timer2 = 0;
      this.noduleIds.push(n.id);
    }
    this.placeNodules(host, c, 0);
    host.emit({ type: "bossSpawn", id: c.id, x, y });
  }

  partsLeft(): number {
    return this.defeated ? 0 : 3 - this.phase;
  }

  totalParts(): number {
    return 3;
  }

  onPartEaten(): void {}

  update(): void {}

  stateName(): string {
    return this.state;
  }

  contestRatio(): number {
    return 0.9 + 1.3 * this.mass;
  }

  targetRadius(playerR: number): number {
    const end = Math.min(C2.endFrac * this.startPlayerR, playerR * 0.82);
    return Math.sqrt(end * end + (C2.motherR * C2.motherR - end * end) * clamp01(this.mass));
  }

  telegraphLeft(): number {
    return this.state === "telegraph" ? Math.max(0, this.stateDur - this.stateT) : 0;
  }

  ripeNodules(host: BossHost): Array<Creature> {
    const out: Array<Creature> = [];
    for (const id of this.noduleIds) {
      const n = host.creatureById(id);
      if (n?.alive && n.mode === 1) {
        out.push(n);
      }
    }
    return out;
  }

  coreExposed(): boolean {
    return this.phase >= 2 && this.state === "window";
  }

  step(h: Colony2Host, dt: number): void {
    const c = h.creatureById(this.id);
    if (!c || !c.alive) {
      return;
    }
    this.stateT += dt;
    this.rotation += C2.noduleSpin * dt * (this.phase >= 2 ? 1.5 : 1);
    if (this.state === "arrive") {
      const k = clamp01(this.stateT / C2.arriveTime);
      const sealR = c2Phase(0).arenaR;
      this.memR = lerp(C2.startArena, sealR, smoothstep(k));
      this.absorb(h, c, dt, k);
      c.r = C2.motherR * (0.55 + 0.45 * smoothstep(k));
      if (this.stateT >= C2.arriveTime) {
        this.absorb(h, c, dt, 99);
        this.memR = sealR;
        this.memFrom = sealR;
        this.memTo = sealR;
        this.enter("intro", C2.introTime);
        h.emit({ type: "protoSeal", x: this.centerX, y: this.centerY, r: sealR });
      }
    } else if (this.memT < 1) {
      this.memT = Math.min(1, this.memT + dt / C2.burstTime);
      this.memR = lerp(this.memFrom, this.memTo, 1 - Math.pow(1 - this.memT, 3));
    }
    if (this.state !== "arrive" && this.state !== "finished") {
      const target = this.targetRadius(h.playerR);
      c.r += (target - c.r) * (1 - Math.exp(-7 * dt));
    }
    this.move(h, c, dt);
    this.placeNodules(h, c, dt);
    this.placeSatellites(h, c, dt);
    this.stepProjectiles(h, dt);
    this.stepWedges(h, c, dt);
    if (h.playerAlive) {
      this.contact(h, c);
    }
    switch (this.state) {
      case "intro": {
        if (this.stateT >= this.stateDur) {
          this.nextAttack(h, c);
        }
        break;
      }
      case "telegraph": {
        c.telegraph = Math.max(0, this.stateDur - this.stateT);
        if (this.pattern === "spiral") {
          this.spiralAngle += C2.spiral.spin * this.spiralDir * dt * 0.4;
        }
        if (this.stateT >= this.stateDur) {
          c.telegraph = 0;
          this.cast(h, c);
        }
        break;
      }
      case "cast": {
        if (this.pattern === "spiral") {
          this.stepSpiral(h, c, dt);
        } else if (this.pattern === "sweep" && !this.wave2 && this.stateT >= 0.05) {
          this.wave2 = true;
          this.addWedges(h, c, Math.PI / 3, C2.sweep.second);
        }
        if (this.stateT >= this.stateDur) {
          this.openWindow(h);
        }
        break;
      }
      case "window": {
        this.stepRipe(h, dt);
        if (this.stateT >= this.stateDur) {
          this.unripeAll(h);
          this.nextAttack(h, c);
        }
        break;
      }
      case "beat": {
        if (this.stateT >= this.stateDur) {
          this.nextAttack(h, c);
        }
        break;
      }
      case "finished": {
        const target = Math.min(C2.endFrac * this.startPlayerR, h.playerR * 0.8);
        c.r += (target - c.r) * (1 - Math.exp(-5 * dt));
        if (!c.edible && c.r < h.edibleR) {
          c.edible = true;
          c.telegraph = 0;
          h.emit({ type: "bossEdible", id: c.id, edible: true });
        }
        break;
      }
      case "arrive": {
        break;
      }
    }
    if (this.phase >= 2 && this.state !== "beat" && this.state !== "finished") {
      this.stepBloom(h, dt);
    }
  }

  private enter(state: C2State, dur: number): void {
    this.state = state;
    this.stateT = 0;
    this.stateDur = dur;
  }

  private absorb(h: Colony2Host, c: Creature, dt: number, k: number): void {
    h.forEachCreature((o) => {
      if (o.id === this.id || o.parentId === this.id || o.species.scripted) {
        return;
      }
      const dx = c.x - o.x;
      const dy = c.y - o.y;
      const d = len(dx, dy) || 1;
      if (d < c.r * 0.8 || k > 1) {
        h.emit({ type: "protoAbsorb", x: o.x, y: o.y, r: o.r, id: o.id });
        h.despawn(o);
        return;
      }
      const speed = 120 + 900 * k * k;
      o.x += (dx / d) * Math.min(d, speed * dt);
      o.y += (dy / d) * Math.min(d, speed * dt);
      o.vx *= 0.9;
      o.vy *= 0.9;
    });
  }

  private move(h: Colony2Host, c: Creature, dt: number): void {
    let tvx = 0;
    let tvy = 0;
    let accel: number = C2.driftAccel;
    if (this.state === "finished") {
      const dx = h.playerX - c.x;
      const dy = h.playerY - c.y;
      const d = len(dx, dy) || 1;
      const speed = h.playerTopSpeed * C2.fleeFactor;
      let ax = -dx / d;
      let ay = -dy / d;
      const ox = c.x - this.centerX;
      const oy = c.y - this.centerY;
      const od = len(ox, oy) || 1;
      const room = this.memR - c.r - 90;
      if (od > room) {
        const w = Math.min(1, (od - room) / 90);
        ax = ax * (1 - w) + (-ox / od) * w + (-dy / d) * w * 0.8;
        ay = ay * (1 - w) + (-oy / od) * w + (dx / d) * w * 0.8;
      }
      const a = Math.atan2(ay, ax) + Math.sin(h.time * 2.3) * 0.6;
      tvx = Math.cos(a) * speed;
      tvy = Math.sin(a) * speed;
      accel = 500;
    } else if (this.state !== "arrive") {
      const wander = c2Phase(this.phase).wander;
      const tx = this.centerX + Math.cos(h.time * 0.11) * wander;
      const ty = this.centerY + Math.sin(h.time * 0.15) * wander * 0.8;
      const dx = tx - c.x;
      const dy = ty - c.y;
      const d = len(dx, dy);
      const slow = this.state === "cast" || this.state === "telegraph" ? 0.5 : 1;
      const speed = Math.min(C2.drift * slow, d * 0.5);
      if (d > 1) {
        tvx = (dx / d) * speed;
        tvy = (dy / d) * speed;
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

  private placeNodules(host: BossHost, c: Creature, dt: number): void {
    for (const id of this.noduleIds) {
      const n = host.creatureById(id);
      if (!n || !n.alive) {
        continue;
      }
      const want = n.mode === 1 ? 1 : 0;
      n.timer2 += (want - n.timer2) * (1 - Math.exp(-9 * dt));
      const k = n.timer2;
      n.r = C2.noduleR * (1 + (C2.ripeScale - 1) * k);
      const a =
        this.rotation + (n.slot / C2.noduleCount) * TAU + Math.sin(host.time * 1.3 + n.slot) * 0.05;
      const ringR = c.r + n.r * lerp(C2.restOut, C2.ripeOut, k);
      n.x = c.x + Math.cos(a) * ringR;
      n.y = c.y + Math.sin(a) * ringR;
      n.vx = c.vx;
      n.vy = c.vy;
      n.heading = a;
    }
  }

  private placeSatellites(host: BossHost, c: Creature, dt: number): void {
    this.satAngle += C2.bloom.spin * dt;
    for (const [i, id] of this.satelliteIds.entries()) {
      const s = host.creatureById(id);
      if (!s || !s.alive) {
        continue;
      }
      const target = C2.motherR * C2.bloom.satR;
      s.r += (target - s.r) * (1 - Math.exp(-4 * dt));
      const a = this.satAngle + i * Math.PI;
      const orbit = c.r + C2.bloom.orbit;
      s.x = c.x + Math.cos(a) * orbit;
      s.y = c.y + Math.sin(a) * orbit;
      s.vx = c.vx;
      s.vy = c.vy;
    }
  }

  private nextAttack(h: Colony2Host, c: Creature): void {
    if (this.bag.length === 0) {
      const pool = [...(POOLS[this.phase] ?? POOLS[0])];
      for (let i = pool.length - 1; i > 0; i--) {
        const j = h.rng.int(0, i);
        const t = pool[i];
        pool[i] = pool[j];
        pool[j] = t;
      }
      if (pool[0] === this.last && pool.length > 1) {
        const t = pool[0];
        pool[0] = pool[1];
        pool[1] = t;
      }
      this.bag = pool;
    }
    const next = this.bag.shift() ?? "ring";
    this.pattern = next;
    this.last = next;
    const tele = C2.telegraph[this.phase] ?? 0.8;
    this.enter("telegraph", next === "sweep" ? C2.sweep.telegraph : tele);
    c.telegraphKind = 3;
    const toPlayer = Math.atan2(h.playerY - c.y, h.playerX - c.x);
    switch (next) {
      case "ring": {
        const gaps = this.phase === 0 ? 2 : 3;
        if (this.phase === 0) {
          this.ringBase = toPlayer + h.rng.range(-0.8, 0.8);
        } else {
          this.ringBase += h.rng.range(0.45, 1.0) * h.rng.sign();
        }
        this.ringGaps = [];
        for (let i = 0; i < gaps; i++) {
          this.ringGaps.push(wrapAngle(this.ringBase + (i / gaps) * TAU));
        }
        this.ringGapHalf = (C2.ring.gapSlots / 2) * (TAU / C2.ring.count);
        break;
      }
      case "volley": {
        const lead = 0.35;
        const tx = h.playerX + h.playerVX * lead;
        const ty = h.playerY + h.playerVY * lead;
        const base = Math.atan2(ty - c.y, tx - c.x);
        const half = (C2.volley.count - 1) / 2;
        this.aim = [];
        for (let i = 0; i < C2.volley.count; i++) {
          this.aim.push(base + (i - half) * C2.volley.spread);
        }
        break;
      }
      case "spiral": {
        this.spiralDir = -this.spiralDir;
        this.spiralAngle = toPlayer + Math.PI / 2;
        break;
      }
      case "sweep": {
        this.wave2 = false;
        this.addWedges(h, c, 0, C2.sweep.telegraph);
        break;
      }
      case "none": {
        break;
      }
    }
    h.emit({ type: "protoTelegraph", pattern: next, x: c.x, y: c.y });
  }

  private addWedges(h: Colony2Host, c: Creature, offset: number, dur: number): void {
    const toPlayer = Math.atan2(h.playerY - c.y, h.playerX - c.x);
    const base = this.wedges.length > 0 ? this.wedges[0].angle : toPlayer;
    for (let i = 0; i < 3; i++) {
      this.wedges.push({
        angle: wrapAngle(base + offset + (i / 3) * TAU),
        half: C2.sweep.half,
        t: 0,
        dur,
        slammed: false,
        linger: C2.sweep.linger,
      });
    }
  }

  private cast(h: Colony2Host, c: Creature): void {
    if (!this.named.has(this.pattern)) {
      this.named.add(this.pattern);
      h.emit({ type: "protoName", pattern: this.pattern });
    }
    h.emit({ type: "protoCast", pattern: this.pattern, x: c.x, y: c.y });
    switch (this.pattern) {
      case "ring": {
        this.spawnRing(
          h,
          c.x,
          c.y,
          c.r + 6,
          C2.ring.count,
          this.ringGaps,
          C2.ring.gapSlots,
          C2.ring.speed,
        );
        this.enter("cast", 0.35);
        break;
      }
      case "volley": {
        for (const a of this.aim) {
          const r = h.playerR * h.rng.range(C2.volley.size[0], C2.volley.size[1]);
          const x = c.x + Math.cos(a) * (c.r + r * 0.7);
          const y = c.y + Math.sin(a) * (c.r + r * 0.7);
          const d = h.spawnCreature(C2_SPECIES.daughter, x, y, r, 0);
          d.noCull = true;
          d.vx = c.vx + Math.cos(a) * C2.volley.speed;
          d.vy = c.vy + Math.sin(a) * C2.volley.speed;
          d.timer = C2.volley.life;
          this.daughters.push(d.id);
        }
        if (this.phase >= 1) {
          this.spawnSwarm(h, c);
        }
        this.enter("cast", 0.35);
        break;
      }
      case "spiral": {
        this.emitAcc = 0;
        this.enter("cast", C2.spiral.duration);
        break;
      }
      case "sweep": {
        this.enter("cast", C2.sweep.second + C2.sweep.linger + 0.1);
        break;
      }
      case "none": {
        this.enter("cast", 0.1);
        break;
      }
    }
  }

  spawnRing(
    h: Colony2Host,
    x: number,
    y: number,
    from: number,
    count: number,
    gaps: ReadonlyArray<number>,
    gapSlots: number,
    speed: number,
  ): void {
    const step = TAU / count;
    const gapHalf = (gapSlots / 2) * step;
    for (let i = 0; i < count; i++) {
      const a = i * step + (gaps[0] ?? 0) + step / 2;
      let inGap = false;
      for (const g of gaps) {
        if (Math.abs(wrapAngle(a - g)) < gapHalf) {
          inGap = true;
          break;
        }
      }
      if (inGap) {
        continue;
      }
      this.spawnSpore(
        h,
        x + Math.cos(a) * from,
        y + Math.sin(a) * from,
        Math.cos(a) * speed,
        Math.sin(a) * speed,
      );
    }
  }

  private spawnSpore(h: Colony2Host, x: number, y: number, vx: number, vy: number): void {
    if (this.spores.length >= C2.maxSpores) {
      return;
    }
    const s = h.spawnCreature(C2_SPECIES.spore, x, y, C2.ring.sporeR, 0);
    s.noCull = true;
    s.vx = vx;
    s.vy = vy;
    s.heading = Math.atan2(vy, vx);
    this.spores.push(s.id);
  }

  private stepSpiral(h: Colony2Host, c: Creature, dt: number): void {
    this.spiralAngle += C2.spiral.spin * this.spiralDir * dt;
    this.emitAcc += dt;
    while (this.emitAcc >= C2.spiral.interval) {
      this.emitAcc -= C2.spiral.interval;
      for (let k = 0; k < 2; k++) {
        const a = this.spiralAngle + k * Math.PI;
        this.spawnSpore(
          h,
          c.x + Math.cos(a) * (c.r + 6),
          c.y + Math.sin(a) * (c.r + 6),
          Math.cos(a) * C2.spiral.speed,
          Math.sin(a) * C2.spiral.speed,
        );
      }
    }
  }

  private stepBloom(h: Colony2Host, dt: number): void {
    if (this.satelliteIds.length === 0) {
      return;
    }
    this.bloomAcc += dt;
    if (this.bloomAcc < C2.bloom.interval) {
      return;
    }
    this.bloomAcc = 0;
    const id = this.satelliteIds[this.bloomSide % this.satelliteIds.length];
    this.bloomSide++;
    const s = h.creatureById(id);
    if (!s || !s.alive) {
      return;
    }
    const base = Math.atan2(h.playerY - s.y, h.playerX - s.x) + h.rng.range(-0.5, 0.5);
    this.spawnRing(
      h,
      s.x,
      s.y,
      s.r + 4,
      C2.bloom.count,
      [base, base + Math.PI],
      C2.bloom.gapSlots,
      C2.bloom.speed,
    );
    h.emit({ type: "protoCast", pattern: "bloom", x: s.x, y: s.y });
  }

  private spawnSwarm(h: Colony2Host, c: Creature): void {
    for (let i = 0; i < C2.swarm.count; i++) {
      const a = h.rng.angle();
      const s = h.spawnCreature(
        C2_SPECIES.swarmer,
        c.x + Math.cos(a) * (c.r + 12),
        c.y + Math.sin(a) * (c.r + 12),
        C2.swarm.r,
        0,
      );
      s.vx = Math.cos(a) * 160;
      s.vy = Math.sin(a) * 160;
      s.lifetime = 14;
    }
  }

  private stepWedges(h: Colony2Host, c: Creature, dt: number): void {
    for (let i = this.wedges.length - 1; i >= 0; i--) {
      const w = this.wedges[i];
      w.t += dt;
      if (!w.slammed && w.t >= w.dur) {
        w.slammed = true;
        h.emit({
          type: "protoSlam",
          x: c.x,
          y: c.y,
          angle: w.angle,
          half: w.half,
          from: c.r,
          reach: this.sweepReach(c),
        });
      }
      if (w.slammed) {
        if (h.playerAlive && this.inWedge(h, c, w)) {
          h.hurt(c);
        }
        if (w.t >= w.dur + w.linger) {
          this.wedges.splice(i, 1);
        }
      }
    }
  }

  inWedge(h: Colony2Host, c: Creature, w: C2Wedge): boolean {
    const dx = h.playerX - c.x;
    const dy = h.playerY - c.y;
    const d = len(dx, dy);
    if (d + h.coreR < c.r || d - h.coreR > this.sweepReach(c)) {
      return false;
    }
    const spread = w.half + Math.asin(Math.min(1, h.coreR / Math.max(d, h.coreR)));
    return Math.abs(wrapAngle(Math.atan2(dy, dx) - w.angle)) < spread;
  }

  private stepProjectiles(h: Colony2Host, dt: number): void {
    const limit = this.memR + 30;
    for (let i = this.spores.length - 1; i >= 0; i--) {
      const s = h.creatureById(this.spores[i]);
      if (!s || !s.alive) {
        this.spores.splice(i, 1);
        continue;
      }
      if (len(s.x - this.centerX, s.y - this.centerY) > limit) {
        h.despawn(s);
        this.spores.splice(i, 1);
      }
    }
    for (let i = this.daughters.length - 1; i >= 0; i--) {
      const d = h.creatureById(this.daughters[i]);
      if (!d || !d.alive) {
        this.daughters.splice(i, 1);
        continue;
      }
      const sp = len(d.vx, d.vy);
      if (sp > C2.volley.minSpeed) {
        const k = Math.max(C2.volley.minSpeed / sp, Math.exp(-C2.volley.drag * dt));
        d.vx *= k;
        d.vy *= k;
      }
      const ox = d.x - this.centerX;
      const oy = d.y - this.centerY;
      const od = len(ox, oy) || 1;
      if (od > this.memR - d.r) {
        d.x = this.centerX + (ox / od) * (this.memR - d.r);
        d.y = this.centerY + (oy / od) * (this.memR - d.r);
        const radial = (d.vx * ox + d.vy * oy) / od;
        if (radial > 0) {
          d.vx -= (ox / od) * radial * 1.6;
          d.vy -= (oy / od) * radial * 1.6;
        }
      }
      d.timer -= dt;
      d.r = d.spawnR * (1 - C2.volley.wither * smoothstep(clamp01(1 - d.timer / C2.volley.life)));
      if (d.timer <= 0) {
        this.burstFood(h, d.x, d.y, d.r * d.r * C2.expireReturn, 3, 0, 1, 90);
        h.emit({ type: "shrink", id: d.id, x: d.x, y: d.y, amount: 1, source: "expire" });
        h.despawn(d);
        this.daughters.splice(i, 1);
      }
    }
  }

  private contact(h: Colony2Host, c: Creature): void {
    const p = h.player;
    const coreR = h.coreR;
    if (this.state !== "finished") {
      for (const id of this.noduleIds) {
        const n = h.creatureById(id);
        if (!n || !n.alive) {
          continue;
        }
        const d = len(n.x - p.x, n.y - p.y);
        if (n.mode === 1) {
          if (p.lungeActive > 0 && d < p.r + n.r) {
            this.bite(h, c, n);
            return;
          }
        } else if (d < coreR + n.r) {
          h.hurt(n);
        }
      }
      if (this.coreExposed() && p.lungeActive > 0 && len(c.x - p.x, c.y - p.y) < p.r + c.r) {
        this.bite(h, c, null);
        return;
      }
      for (const id of this.satelliteIds) {
        const s = h.creatureById(id);
        if (s?.alive && len(s.x - p.x, s.y - p.y) < coreR + s.r) {
          h.hurt(s);
        }
      }
      if (len(c.x - p.x, c.y - p.y) < coreR + c.r) {
        h.hurt(c);
      }
    }
  }

  private openWindow(h: Colony2Host): void {
    const count = C2.ripeCount[this.phase] ?? 1;
    const alive = this.noduleIds
      .map((id) => h.creatureById(id))
      .filter((n): n is Creature => n !== undefined && n.alive);
    const picked = new Set<number>();
    while (picked.size < Math.min(count, alive.length)) {
      picked.add(h.rng.int(0, alive.length - 1));
    }
    for (const i of picked) {
      const n = alive[i];
      n.mode = 1;
      n.timer = C2.ripeTime;
    }
    this.enter("window", C2.ripeTime + (C2.restTime[this.phase] ?? 0.3));
    h.emit({ type: "protoRipe", count: picked.size, exposed: this.coreExposed() });
  }

  private stepRipe(h: Colony2Host, dt: number): void {
    let left = 0;
    for (const id of this.noduleIds) {
      const n = h.creatureById(id);
      if (!n || !n.alive || n.mode !== 1) {
        continue;
      }
      n.timer -= dt;
      if (n.timer <= 0) {
        n.mode = 0;
      } else {
        left++;
      }
    }
    if (left === 0 && !this.coreExposed() && this.stateT < this.stateDur - 0.5) {
      this.stateT = this.stateDur - 0.5;
    }
  }

  private unripeAll(h: BossHost): void {
    for (const id of this.noduleIds) {
      const n = h.creatureById(id);
      if (n?.alive) {
        n.mode = 0;
      }
    }
  }

  private bite(h: Colony2Host, c: Creature, n: Creature | null): void {
    const p = h.player;
    const prev = this.mass;
    this.mass = Math.max(0, this.mass - h.biteFrac);
    this.bites++;
    const fx = n ? n.x : p.x + ((c.x - p.x) / Math.max(1, len(c.x - p.x, c.y - p.y))) * p.r;
    const fy = n ? n.y : p.y + ((c.y - p.y) / Math.max(1, len(c.x - p.x, c.y - p.y))) * p.r;
    if (n) {
      n.mode = 0;
      n.timer = 0;
    }
    const ax = p.x - c.x;
    const ay = p.y - c.y;
    const ad = len(ax, ay) || 1;
    const stripped = h.biteFrac * C2.motherR * C2.motherR;
    this.burstFood(
      h,
      fx,
      fy,
      stripped * C2.foodReturn,
      h.rng.int(C2.foodCount[0], C2.foodCount[1]),
      ax / ad,
      ay / ad,
      260,
    );
    const knock = h.playerTopSpeed * C2.biteKnock;
    p.vx = (ax / ad) * knock;
    p.vy = (ay / ad) * knock;
    p.lungeActive = 0;
    p.invuln = Math.max(p.invuln, C2.biteInvuln);
    h.emit({
      type: "protoBite",
      x: fx,
      y: fy,
      mass: this.mass,
      bites: this.bites,
      core: n === null,
    });
    const r = this.targetRadius(h.playerR);
    h.emit({ type: "bossShrink", id: c.id, r, x: c.x, y: c.y });
    if (this.mass <= 0) {
      this.finish(h, c);
      return;
    }
    const nextPhase = this.phaseFor(this.mass);
    if (nextPhase > this.phase && this.phaseFor(prev) < nextPhase) {
      this.beat(h, c, nextPhase);
    }
  }

  sweepReach(c: Creature): number {
    return this.memR + len(c.x - this.centerX, c.y - this.centerY) + 20;
  }

  framing(): C2Framing {
    const def = c2Phase(this.phase);
    const prev = c2Phase(Math.max(0, this.phase - 1));
    const k = this.memT < 1 ? 1 - Math.pow(1 - this.memT, 3) : 1;
    return {
      x: this.centerX,
      y: this.centerY,
      arenaR: this.memR,
      span: lerp(prev.span, def.span, k),
    };
  }

  private phaseFor(mass: number): number {
    for (const [i, def] of C2_PHASES.entries()) {
      if (mass > def.until) {
        return i;
      }
    }
    return C2_PHASES.length - 1;
  }

  private beat(h: Colony2Host, c: Creature, phase: number): void {
    this.phase = phase;
    this.bag = [];
    this.pattern = "none";
    this.wedges.length = 0;
    this.unripeAll(h);
    c.telegraph = 0;
    this.clearProjectiles(h);
    if (phase >= 2 && this.satelliteIds.length === 0) {
      const toPlayer = Math.atan2(h.playerY - c.y, h.playerX - c.x);
      for (const side of [-1, 1]) {
        const a = toPlayer + side * (Math.PI / 2);
        const s = h.spawnCreature(
          C2_SPECIES.satellite,
          c.x + Math.cos(a) * (c.r + C2.bloom.orbit),
          c.y + Math.sin(a) * (c.r + C2.bloom.orbit),
          8,
          0,
        );
        s.noCull = true;
        s.parentId = c.id;
        this.satelliteIds.push(s.id);
      }
      this.satAngle = toPlayer + Math.PI / 2;
      this.bloomAcc = -C2.beatTime;
      h.emit({ type: "bossSplit", id: c.id, x: c.x, y: c.y });
    }
    this.memFrom = this.memR;
    this.memTo = c2Phase(phase).arenaR;
    this.memT = 0;
    this.enter("beat", C2.beatTime);
    h.emit({
      type: "protoPhase",
      phase,
      name: PHASE_NAMES[phase] ?? "",
      x: c.x,
      y: c.y,
      r: this.memR,
    });
  }

  private clearProjectiles(h: Colony2Host): void {
    for (const id of this.spores) {
      const s = h.creatureById(id);
      if (s?.alive) {
        h.emit({ type: "shrink", id: s.id, x: s.x, y: s.y, amount: 1, source: "expire" });
        h.despawn(s);
      }
    }
    this.spores.length = 0;
    for (const id of this.daughters) {
      const d = h.creatureById(id);
      if (d?.alive) {
        this.burstFood(h, d.x, d.y, d.r * d.r * C2.expireReturn, 3, 0, 1, 90);
        h.emit({ type: "shrink", id: d.id, x: d.x, y: d.y, amount: 1, source: "expire" });
        h.despawn(d);
      }
    }
    this.daughters.length = 0;
  }

  private finish(h: Colony2Host, c: Creature): void {
    this.defeated = true;
    this.pattern = "none";
    this.wedges.length = 0;
    c.telegraph = 0;
    this.clearProjectiles(h);
    for (const id of [...this.noduleIds, ...this.satelliteIds]) {
      const n = h.creatureById(id);
      if (n?.alive) {
        h.emit({ type: "shrink", id: n.id, x: n.x, y: n.y, amount: 1, source: "expire" });
        h.despawn(n);
      }
    }
    this.satelliteIds.length = 0;
    this.enter("finished", 0);
    h.emit({ type: "protoPhase", phase: 3, name: "", x: c.x, y: c.y, r: this.memR });
  }

  private burstFood(
    h: Colony2Host,
    x: number,
    y: number,
    payload: number,
    count: number,
    dirX: number,
    dirY: number,
    speed: number,
  ): void {
    const each = payload / Math.max(1, count);
    const base = Math.atan2(dirY, dirX);
    const aimed = dirX !== 0 || dirY !== 0;
    for (let i = 0; i < count; i++) {
      const a = aimed ? base + h.rng.range(-1.1, 1.1) : h.rng.angle();
      const f = h.spawnCreature(C2_SPECIES.food, x, y, C2.foodR * h.rng.range(0.85, 1.15), 0);
      const v = speed * h.rng.range(0.55, 1.1);
      f.vx = Math.cos(a) * v;
      f.vy = Math.sin(a) * v;
      f.shedAcc = each;
      f.lifetime = 16;
      f.mode = 1;
    }
  }

  confine(p: PlayerState): boolean {
    const ox = p.x - this.centerX;
    const oy = p.y - this.centerY;
    const od = len(ox, oy);
    const lim = this.memR - p.r;
    if (od <= lim || od <= 0) {
      return false;
    }
    p.x = this.centerX + (ox / od) * lim;
    p.y = this.centerY + (oy / od) * lim;
    const radial = (p.vx * ox + p.vy * oy) / od;
    if (radial > 0) {
      p.vx -= (ox / od) * radial;
      p.vy -= (oy / od) * radial;
    }
    return true;
  }
}

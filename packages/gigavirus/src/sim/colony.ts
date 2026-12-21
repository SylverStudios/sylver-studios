import { bossHaste } from "./boss.ts";
import type { ApexBoss, BossDef, BossHost } from "./boss.ts";
import { CueClock, reactionBudget } from "./camera/reaction.ts";
import { clamp, clamp01, len, wrapAngle } from "./math.ts";
import { SPECIES, bodyRadius } from "./species.ts";
import { TUNING } from "./tuning.ts";
import type { Vec2 } from "./twists.ts";
import type { Creature, ViewRect, ViewZone } from "./types.ts";

export type { BossHost } from "./boss.ts";

const DEG = Math.PI / 180;

/**
 * The Colony: one biofilm of many cells that keeps her size. She fights with two attacks, one at a
 * time, each a warning (a glow rippling through her toward the part about to act), a danger, then
 * loose cells that drift, swim home and rejoin her. Every bite comes off an attack the swimmer
 * dodged; she regrows whatever is eaten, so nothing the swimmer does shrinks her.
 */
export const COLONY = {
  radius: 210,
  /** Loose cell radius as a share of the swimmer's entry radius, floored at the nodule body. */
  cellRatio: 0.3,
  /** Swimmer growth per loose cell eaten, as a share of her spawn area (before biomass and frenzy). */
  cellGain: 0.013,
  /** Seconds a loose cell drifts on its throw before it turns for home. */
  cellDrift: 0.8,
  /** Drag on a drifting cell, per second. */
  cellDrag: 3.2,
  /** Home swim speed as a share of the entry swimmer's plain top speed. */
  cellHome: 0.55,
  cellHomeAccel: 700,
  /** Seconds between one attack's danger ending and the next warning. */
  gap: [0.2, 0.4] as const,
  /** First warning after she settles in. */
  firstAttack: 0.6,
  streamerWarn: 0.9,
  /** Rope growth speed, world units per second. */
  streamerSpeed: 1800,
  /** Rope reach: past the aim point by this many entry plain swims, within [min, max] world units. */
  streamerPast: 0.5,
  streamerReach: [520, 1150] as const,
  /** Rope half-width as a share of the entry swimmer's radius. */
  streamerWidth: 0.45,
  streamerHold: 0.35,
  /** Harmless, visibly cold rope before it pulls back into her. */
  streamerCool: 0.3,
  /** Seconds the cold rope takes to pull back into her, leaving its stragglers where they were. */
  streamerRetract: 0.15,
  /** Edible stragglers the rope leaves along its line as it pulls back. */
  streamerStragglers: 4,
  /** Spacing of the beads drawn along the rope, in cell diameters. */
  streamerSpacing: 1.25,
  /** Throw speed of stragglers across the line, world units per second. */
  streamerScatter: 90,
  /** Burst triggers on a swimmer whose skin is this close to hers, as a share of her radius. */
  burstNear: 1,
  burstWarn: 1.2,
  /** Pop radius from the patch on her skin, as a share of her radius. */
  burstRadius: 0.9,
  burstPop: 0.2,
  /** A Burst's warning stretches until a swimmer who starts reacting this late can steer clear of the full ring. */
  burstReact: 0.4,
  burstSpinUp: 0.23,
  burstTurn: 0.7,
  burstMargin: 8,
  burstWarnMax: 1.9,
  /** Points tried on the ring and the dish wall when looking for the swimmer's nearest way out. */
  burstRoutes: 180,
  burstBrake: 900,
  burstCool: 0.15,
  burstCells: 5,
  burstSpread: 75 * DEG,
  burstThrow: 420,
  /** Seconds before the patch is whole and she can Burst again, anywhere on her. */
  burstCooldown: 5,
  /** Patch half-angle on her rim. */
  burstPatch: 32 * DEG,
  pursueSpeed: 48,
  standOff: 520,
  arriveSpeed: 170,
  arriveMax: 5,
  fleeSpeedFactor: 0.5,
  fleeAccel: 520,
  fleeLook: 0.45,
  scatterKick: 220,
  visibleBudget: 1.14,
  heldGap: 0.5,
  viewEntry: 720,
  viewFight: 1250,
  viewHunt: 875,
  viewRate: 1.2,
  viewExp: 0.75,
  /** The fight camera widens so the swimmer's diameter stays within this share of its short side. */
  viewPlayer: 0.27,
  meterFloor: 2.2,
  meterPad: 1.08,
} as const;

export type ColonyAttackKind = "streamer" | "burst";
export type ColonyAttackPhase = "warn" | "live" | "cool";

const enum ColonyState {
  Arrive,
  Fight,
  Flee,
}

interface Attack {
  kind: ColonyAttackKind;
  phase: ColonyAttackPhase;
  /** When the current phase began. */
  at: number;
  t0: number;
  aim: number;
  /** Streamer line start (her skin) and full end, both fixed at the warning. */
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  reach: number;
  /** Burst patch centre on her skin, as an offset from hers when the warning began. */
  ox: number;
  oy: number;
  hit: boolean;
  /** Whether a cold Streamer has left its stragglers and is pulling back. */
  spilled: boolean;
  /** How long this attack's warning lasts. */
  warn: number;
}

interface Loose {
  id: number;
  born: number;
  homing: boolean;
}

/** The current attack, for drawing: phase timings and geometry in world units. */
export interface ColonyAttackView {
  kind: ColonyAttackKind;
  phase: ColonyAttackPhase;
  /** Seconds into the current phase, and its share of that phase's length. */
  el: number;
  u: number;
  aim: number;
  /** Streamer: rope start, full end, current tip length, full length and half-width; back is how far a cold rope has pulled back into her (0 to 1). */
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  tip: number;
  reach: number;
  hw: number;
  back: number;
  /** Burst: patch centre, current ring radius and full pop radius. */
  px: number;
  py: number;
  ring: number;
  pop: number;
  /** Radius of the loose cells the attack breaks into. */
  cell: number;
}

/** The patch a Burst left in her side: its bearing and how far it has regrown (0 just popped, 1 whole). */
export interface ColonyPatchView {
  aim: number;
  regrow: number;
}

/** A danger shape the current attack holds or is about to hold: a capsule or a disc. */
export interface ColonyDanger {
  key: string;
  live: boolean;
  seg?: [number, number, number, number, number];
  disc?: [number, number, number];
}

function ms(s: number): number {
  return Math.round(s * 1000);
}

function underControl(v: ViewRect, zones: ReadonlyArray<ViewZone>, x: number, y: number): boolean {
  return zones.some((z) => len(x - v.x - z.x * v.w, y - v.y - z.y * v.h) < z.r * v.w);
}

function insideView(v: ViewRect, x: number, y: number, m: number): boolean {
  return x - m >= v.x && x + m <= v.x + v.w && y - m >= v.y && y + m <= v.y + v.h;
}

function readable(
  v: ViewRect,
  zones: ReadonlyArray<ViewZone>,
  x: number,
  y: number,
  m: number,
): boolean {
  return insideView(v, x, y, m) && !underControl(v, zones, x, y);
}

/** Distance from (px, py) to the segment (x0, y0)-(x0 + ux*l, y0 + uy*l). */
function segDist(
  px: number,
  py: number,
  x0: number,
  y0: number,
  ux: number,
  uy: number,
  l: number,
): number {
  const along = clamp((px - x0) * ux + (py - y0) * uy, 0, Math.max(0, l));
  return len(px - x0 - ux * along, py - y0 - uy * along);
}

/** How far a ray from (x, y) along angle a runs before it leaves the dish, minus a pad. */
function wallReach(x: number, y: number, a: number, lim: number): number {
  const ux = Math.cos(a);
  const uy = Math.sin(a);
  const b = x * ux + y * uy;
  const c = x * x + y * y - lim * lim;
  return Math.max(0, -b + Math.sqrt(Math.max(0, b * b - c)));
}

export class ColonyBoss implements ApexBoss {
  readonly id: number;
  readonly kind = "colony";
  readonly feeds = true;
  private state = ColonyState.Arrive;
  private wasEdible = false;
  private r0 = 0;
  private rNow = 0;
  private area0 = 1;
  private entryR = 1;
  private plain = 1;
  private cellR = 1;
  private hw = 1;
  private fightT = -1;
  private readonly bornAt: number;
  readonly bodyAfterBites = true;
  private attack: Attack | null = null;
  /** Attacks whose danger is over, going cold before they break into cells; the next warning may already run. */
  private cooling: Array<Attack> = [];
  private nextAt = Number.POSITIVE_INFINITY;
  private burstReady = Number.NEGATIVE_INFINITY;
  private patch: { aim: number; at: number } | null = null;
  private loose: Array<Loose> = [];
  private pending: { x: number; y: number; src: ColonyAttackKind } | null = null;
  private viewNow: number = COLONY.viewEntry;
  private playerR = 0;
  private readonly cue = new CueClock();
  private readonly heldAt = new Map<number, number>();
  private budget: number = COLONY.visibleBudget;
  private readonly metrics = {
    streamers: 0,
    bursts: 0,
    cells: 0,
    eaten: 0,
    rejoined: 0,
    held: 0,
  };
  defeated = false;

  constructor(host: BossHost, x: number, y: number) {
    const c = host.spawnCreature(SPECIES.colony, x, y, COLONY.radius, 0);
    c.noCull = true;
    this.id = c.id;
    this.bornAt = host.time;
    this.entryR = host.playerR;
    const t = TUNING.player;
    this.plain =
      t.baseTopSpeed * Math.pow(Math.max(1, host.playerR) / TUNING.startRadius, t.topSpeedSizeExp);
    this.cellR = Math.max(bodyRadius(SPECIES.nodule) * 0.8, host.playerR * COLONY.cellRatio);
    this.hw = host.playerR * COLONY.streamerWidth;
    this.playerR = host.playerR;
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

  stats(): Readonly<typeof this.metrics> {
    return this.metrics;
  }

  /** Growth per loose cell: a fixed share of her spawn area, never taken from her. */
  partGain(): number {
    return this.area0 * COLONY.cellGain;
  }

  /** Her radius when she arrived, before the Feast: the bar reads anything above it as bonus. */
  meterBase(): number {
    return this.r0;
  }

  /** The bar spans her whole size, bonus included, so what the Feast gave her shows on top of her own. */
  meterSpan(): number {
    return Math.max(COLONY.meterFloor, (COLONY.meterPad * this.rNow) / Math.max(1, this.entryR));
  }

  viewShort(): number {
    const r0 = this.r0 > 0 ? this.r0 : COLONY.radius;
    const base = this.viewNow * Math.pow(r0 / COLONY.radius, COLONY.viewExp);
    return Math.max(base, (2 * this.playerR) / COLONY.viewPlayer);
  }

  onPartEaten(host: BossHost, part: Creature): void {
    const i = this.loose.findIndex((l) => l.id === part.id);
    if (i < 0) {
      return;
    }
    const l = this.loose[i];
    this.loose.splice(i, 1);
    this.metrics.eaten++;
    host.emit({
      type: "partEnd",
      id: part.id,
      set: 0,
      how: "caught",
      atMs: ms(host.time - l.born),
    });
  }

  /** A leftover she won at the Feast: bonus size on top of her own, kept for the rest of the fight. */
  feed(host: BossHost, area: number): void {
    const c = host.creatureById(this.id);
    if (!c || !c.alive) {
      return;
    }
    this.measure(c);
    c.r = Math.sqrt(c.r * c.r + area);
    this.rNow = Math.max(this.rNow, c.r);
  }

  playerGrew(host: BossHost): void {
    const c = host.creatureById(this.id);
    if (c && c.alive) {
      this.playerR = host.playerR;
      this.settle(host, c);
    }
  }

  update(host: BossHost, dt: number): void {
    const c = host.creatureById(this.id);
    if (!c || !c.alive) {
      return;
    }
    this.measure(c);
    this.rNow = Math.max(this.rNow, c.r);
    this.playerR = host.playerR;
    this.settle(host, c);
    this.budget = Math.max(COLONY.visibleBudget, reactionBudget(host.reversal));
    this.landPending(host, c);
    this.updateCue(host, c);
    this.stepLoose(host, c, dt);
    if (this.attacking(host)) {
      this.stepAttack(host, c);
    }
    this.updateView(dt);
    this.move(host, c, dt);
  }

  allowHit(c: Creature, host: BossHost): boolean {
    if (c.id !== this.id) {
      return true;
    }
    if (this.disarmed(host)) {
      return false;
    }
    if (this.cue.age(this.id, host.time) >= this.budget) {
      return true;
    }
    const t = host.time;
    const last = this.heldAt.get(c.id);
    if (last === undefined || t - last > COLONY.heldGap) {
      this.metrics.held++;
      host.emit({ type: "heldBack", id: c.id, x: c.x, y: c.y, species: "colony" });
    }
    this.heldAt.set(c.id, t);
    return false;
  }

  owns(id: number): boolean {
    return id === this.id || this.loose.some((l) => l.id === id);
  }

  recue(time: number): void {
    this.cue.clear();
    this.heldAt.clear();
    void time;
  }

  stateName(): string {
    return ["arrive", "fight", "flee"][this.state];
  }

  /** The attack in its warning or danger, or null between attacks. */
  attackView(time: number): ColonyAttackView | null {
    return this.attack ? this.viewOf(this.attack, time) : null;
  }

  /** Every attack to draw now: those going cold, then the one in its warning or danger. */
  attackViews(time: number): Array<ColonyAttackView> {
    const out = this.cooling.map((a) => this.viewOf(a, time));
    if (this.attack) {
      out.push(this.viewOf(this.attack, time));
    }
    return out;
  }

  private viewOf(a: Attack, time: number): ColonyAttackView {
    const el = Math.max(0, time - a.at);
    const coldRope = a.kind === "streamer" && a.phase === "cool";
    const span = coldRope ? COLONY.streamerCool : this.phaseSpan(a);
    const u = clamp01(el / Math.max(1e-6, span));
    const back = coldRope
      ? clamp01((el - COLONY.streamerCool) / Math.max(1e-6, COLONY.streamerRetract))
      : 0;
    const pop = this.r0 * COLONY.burstRadius;
    const live = a.phase === "live";
    const tip =
      a.kind === "streamer" && a.phase !== "warn"
        ? live
          ? Math.min(a.reach, el * COLONY.streamerSpeed)
          : a.reach * (1 - back)
        : 0;
    const ring =
      a.kind === "burst" && a.phase !== "warn"
        ? live
          ? pop * Math.min(1, el / COLONY.burstPop)
          : pop
        : 0;
    return {
      kind: a.kind,
      phase: a.phase,
      el,
      u,
      aim: a.aim,
      x0: a.x0,
      y0: a.y0,
      x1: a.x1,
      y1: a.y1,
      tip,
      reach: a.reach,
      hw: this.hw,
      back,
      px: a.x0,
      py: a.y0,
      ring,
      pop,
      cell: this.cellR,
    };
  }

  /** The gap a Burst left in her side while it regrows, which is only ever drawn. */
  patchView(time: number): ColonyPatchView | null {
    const p = this.patch;
    if (!p) {
      return null;
    }
    const regrow = clamp01((time - p.at) / COLONY.burstCooldown);
    return regrow >= 1 ? null : { aim: p.aim, regrow };
  }

  /** Every shape the current attack holds or will hold before it ends: what a reader of her warning knows. */
  dangerShapes(time: number): Array<ColonyDanger> {
    const a = this.attack;
    if (!a || a.phase === "cool") {
      return [];
    }
    const key = `${a.kind}${a.t0}`;
    const live = a.phase === "live";
    if (a.kind === "streamer") {
      return [{ key, live, seg: [a.x0, a.y0, a.x1, a.y1, this.hw] }];
    }
    void time;
    return [{ key, live, disc: [a.x0, a.y0, this.r0 * COLONY.burstRadius] }];
  }

  /** The loose cells out now, for drawing: whether each has turned for home. */
  looseHoming(id: number): boolean | null {
    const l = this.loose.find((o) => o.id === id);
    return l ? l.homing : null;
  }

  private phaseSpan(a: Attack): number {
    if (a.kind === "streamer") {
      return a.phase === "warn"
        ? a.warn
        : a.phase === "live"
          ? a.reach / COLONY.streamerSpeed + COLONY.streamerHold
          : COLONY.streamerCool + COLONY.streamerRetract;
    }
    return a.phase === "warn" ? a.warn : a.phase === "live" ? COLONY.burstPop : COLONY.burstCool;
  }

  private measure(c: Creature): void {
    if (this.r0 > 0) {
      return;
    }
    this.r0 = c.r;
    this.rNow = c.r;
    this.area0 = c.r * c.r;
  }

  private disarmed(host: BossHost): boolean {
    if (this.state === ColonyState.Flee) {
      return true;
    }
    const m = host.creatureById(this.id);
    return m !== undefined && m.alive && m.r < host.playerR;
  }

  private attacking(host: BossHost): boolean {
    return host.playerAlive && this.state === ColonyState.Fight;
  }

  private settle(host: BossHost, c: Creature): void {
    const edible = c.r < host.playerR;
    if (edible === this.wasEdible) {
      return;
    }
    this.wasEdible = edible;
    host.emit({ type: "bossEdible", id: c.id, edible });
    if (edible) {
      this.state = ColonyState.Flee;
      this.pending = null;
      c.telegraph = 0;
      c.telegraphKind = 0;
      this.cancelAttack(host, c);
      this.scatter(host);
    } else if (this.state === ColonyState.Flee) {
      this.state = ColonyState.Fight;
      this.nextAt = host.time + COLONY.gap[1];
    }
  }

  private cancelAttack(host: BossHost, c: Creature): void {
    for (const a of this.cooling) {
      this.breakUp(host, c, a);
    }
    this.cooling.length = 0;
    const a = this.attack;
    if (!a) {
      return;
    }
    this.attack = null;
    host.emit({
      type: "colonyAttack",
      id: c.id,
      kind: a.kind,
      phase: a.phase === "warn" ? "cancel" : "end",
      x: c.x,
      y: c.y,
      lead: 0,
    });
  }

  private scatter(host: BossHost): void {
    host.forEachCreature((b) => {
      if (
        !b.alive ||
        b.id === this.id ||
        b.species.hazard ||
        b.species.sizeClass === "Part" ||
        (b.species.id !== SPECIES.bud.id && b.r < host.edibleR)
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

  /** A hit found last step lands now, unless she is no longer the bigger one. */
  private landPending(host: BossHost, c: Creature): void {
    const p = this.pending;
    this.pending = null;
    if (!p || this.disarmed(host) || !host.playerAlive) {
      return;
    }
    host.hurt(p.x, p.y, p.src, c.id);
  }

  private updateCue(host: BossHost, c: Creature): void {
    const toP = Math.atan2(host.playerY - c.y, host.playerX - c.x);
    const ok = readable(
      host.view,
      host.zones,
      c.x + Math.cos(toP) * c.r,
      c.y + Math.sin(toP) * c.r,
      0,
    );
    this.cue.update(this.id, host.time, ok);
  }

  private updateView(dt: number): void {
    const target =
      this.state === ColonyState.Arrive
        ? COLONY.viewEntry
        : this.state === ColonyState.Flee
          ? COLONY.viewHunt
          : COLONY.viewFight;
    const k = 1 - Math.exp(-COLONY.viewRate * dt);
    this.viewNow += (target - this.viewNow) * k;
  }

  private beginFight(host: BossHost): void {
    if (this.fightT >= 0) {
      return;
    }
    this.fightT = host.time;
    this.nextAt = host.time + COLONY.firstAttack;
  }

  private stepAttack(host: BossHost, c: Creature): void {
    const t = host.time;
    let keep = 0;
    for (const cold of this.cooling) {
      if (cold.kind === "streamer" && !cold.spilled && t - cold.at >= COLONY.streamerCool) {
        this.breakUp(host, c, cold);
      }
      if (t - cold.at >= this.phaseSpan(cold)) {
        this.breakUp(host, c, cold);
      } else {
        this.cooling[keep++] = cold;
      }
    }
    this.cooling.length = keep;
    const a = this.attack;
    if (!a) {
      if (t >= this.nextAt) {
        this.startAttack(host, c);
      }
      return;
    }
    const el = t - a.at;
    if (a.phase === "warn") {
      if (a.kind === "burst") {
        a.x0 = c.x + a.ox;
        a.y0 = c.y + a.oy;
      }
      if (el >= this.phaseSpan(a)) {
        a.phase = "live";
        a.at = t;
        if (a.kind === "burst") {
          this.patch = { aim: a.aim, at: t };
          this.burstReady = t + COLONY.burstCooldown;
        }
        host.emit({
          type: "colonyAttack",
          id: c.id,
          kind: a.kind,
          phase: "fire",
          x: a.x0,
          y: a.y0,
          lead: a.at - a.t0,
        });
      }
      return;
    }
    if (a.phase === "live") {
      this.touch(host, a, Math.min(el, this.phaseSpan(a)));
      if (el >= this.phaseSpan(a) && !this.pending) {
        a.phase = "cool";
        a.at = t;
        this.attack = null;
        this.cooling.push(a);
        this.nextAt = t + host.rng.range(COLONY.gap[0], COLONY.gap[1]);
        host.emit({
          type: "colonyAttack",
          id: c.id,
          kind: a.kind,
          phase: "end",
          x: a.x0,
          y: a.y0,
          lead: 0,
        });
      }
    }
  }

  private touch(host: BossHost, a: Attack, el: number): void {
    if (a.hit || this.pending || (host.playerInvuln ?? 0) > 0) {
      return;
    }
    const pr = host.playerR * TUNING.capsid.damageHitboxScale;
    const px = host.playerX;
    const py = host.playerY;
    if (a.kind === "streamer") {
      const tip = Math.min(a.reach, el * COLONY.streamerSpeed);
      const ux = Math.cos(a.aim);
      const uy = Math.sin(a.aim);
      if (segDist(px, py, a.x0, a.y0, ux, uy, tip) < this.hw + pr) {
        const along = clamp((px - a.x0) * ux + (py - a.y0) * uy, 0, tip);
        a.hit = true;
        this.pending = { x: a.x0 + ux * along, y: a.y0 + uy * along, src: "streamer" };
      }
      return;
    }
    const ring = this.r0 * COLONY.burstRadius * Math.min(1, el / COLONY.burstPop);
    if (len(px - a.x0, py - a.y0) < ring + pr) {
      a.hit = true;
      this.pending = { x: a.x0, y: a.y0, src: "burst" };
    }
  }

  /**
   * The shortest warning from which a swimmer reacting late, and turning first, still steers out of the ring
   * by the nearest way the dish wall and her body leave open; null when no warning up to the longest does.
   */
  private burstWarn(host: BossHost, c: Creature, sx: number, sy: number): number | null {
    const top = Math.max(1, host.playerSwimSpeed);
    const pr = host.playerR;
    const px = host.playerX;
    const py = host.playerY;
    const ring =
      this.r0 * COLONY.burstRadius + pr * TUNING.capsid.damageHitboxScale + COLONY.burstMargin;
    const room = host.arenaR - pr;
    const body = c.r + pr;
    let best = Number.POSITIVE_INFINITY;
    let bx = 0;
    let by = 0;
    const consider = (qx: number, qy: number): void => {
      if (
        len(qx, qy) > room + 0.5 ||
        len(qx - sx, qy - sy) < ring - 0.5 ||
        len(qx - c.x, qy - c.y) < body
      ) {
        return;
      }
      const d = len(qx - px, qy - py);
      if (d < best) {
        best = d;
        bx = qx - px;
        by = qy - py;
      }
    };
    const away = Math.atan2(py - sy, px - sx);
    consider(sx + Math.cos(away) * ring, sy + Math.sin(away) * ring);
    for (let i = 0; i < COLONY.burstRoutes; i++) {
      const u = (i / COLONY.burstRoutes) * Math.PI * 2;
      consider(sx + Math.cos(u) * ring, sy + Math.sin(u) * ring);
      consider(Math.cos(u) * room, Math.sin(u) * room);
    }
    if (!Number.isFinite(best)) {
      return null;
    }
    const inward = best > 0 ? Math.max(0, -(host.playerVX * bx + host.playerVY * by) / best) : 0;
    const span =
      best / top +
      COLONY.burstReact +
      COLONY.burstSpinUp +
      (COLONY.burstTurn * inward) / top -
      COLONY.burstPop;
    return span > COLONY.burstWarnMax ? null : Math.max(span, COLONY.burstWarn);
  }

  private startAttack(host: BossHost, c: Creature): void {
    const t = host.time;
    const dx = host.playerX - c.x;
    const dy = host.playerY - c.y;
    const d = len(dx, dy) || 1;
    const gap = d - c.r - host.playerR;
    const aim = Math.atan2(dy, dx);
    const sx = c.x + Math.cos(aim) * c.r;
    const sy = c.y + Math.sin(aim) * c.r;
    if (!readable(host.view, host.zones, sx, sy, 0)) {
      this.nextAt = t + 0.2;
      return;
    }
    const near = gap < c.r * COLONY.burstNear;
    const burstWarn = near && t >= this.burstReady ? this.burstWarn(host, c, sx, sy) : null;
    if (burstWarn !== null) {
      this.attack = {
        kind: "burst",
        phase: "warn",
        at: t,
        t0: t,
        aim,
        x0: sx,
        y0: sy,
        x1: sx,
        y1: sy,
        reach: 0,
        ox: sx - c.x,
        oy: sy - c.y,
        hit: false,
        spilled: false,
        warn: burstWarn,
      };
      this.metrics.bursts++;
    } else {
      const lim = host.arenaR - this.cellR;
      const want = d - c.r + COLONY.streamerPast * this.plain;
      const reach = Math.min(
        clamp(want, COLONY.streamerReach[0], COLONY.streamerReach[1]),
        wallReach(sx, sy, aim, lim),
      );
      this.attack = {
        kind: "streamer",
        phase: "warn",
        at: t,
        t0: t,
        aim,
        x0: sx,
        y0: sy,
        x1: sx + Math.cos(aim) * reach,
        y1: sy + Math.sin(aim) * reach,
        reach,
        ox: sx - c.x,
        oy: sy - c.y,
        hit: false,
        spilled: false,
        warn: COLONY.streamerWarn,
      };
      this.metrics.streamers++;
    }
    const a = this.attack;
    host.emit({
      type: "colonyAttack",
      id: c.id,
      kind: a.kind,
      phase: "tell",
      x: a.x0,
      y: a.y0,
      lead: this.phaseSpan(a),
    });
  }

  /** The attack's danger is over: a cold Streamer leaves a few stragglers on its line as it pulls back; a Burst throws its cells. */
  private breakUp(host: BossHost, c: Creature, a: Attack): void {
    if (a.spilled) {
      return;
    }
    a.spilled = true;
    const before = this.loose.length;
    this.spill(host, c, a);
    host.emit({ type: "bossSeeds", id: c.id, count: this.loose.length - before, x: a.x0, y: a.y0 });
  }

  private spill(host: BossHost, c: Creature, a: Attack): void {
    if (a.kind === "streamer") {
      const n = COLONY.streamerStragglers;
      const from = this.cellR * 3;
      const bin = Math.max(0, a.reach - this.cellR - from) / n;
      const ux = Math.cos(a.aim);
      const uy = Math.sin(a.aim);
      for (let i = 0; i < n; i++) {
        const s = from + bin * (i + host.rng.range(0.25, 0.75));
        const side = host.rng.range(-1, 1);
        this.spawnLoose(
          host,
          c,
          a.x0 + ux * s,
          a.y0 + uy * s,
          -uy * side * COLONY.streamerScatter + ux * host.rng.range(-20, 20),
          ux * side * COLONY.streamerScatter + uy * host.rng.range(-20, 20),
        );
      }
      return;
    }
    const pop = this.r0 * COLONY.burstRadius;
    for (let i = 0; i < COLONY.burstCells; i++) {
      const k = COLONY.burstCells > 1 ? i / (COLONY.burstCells - 1) : 0.5;
      const b = a.aim + (k * 2 - 1) * COLONY.burstSpread + host.rng.range(-4, 4) * DEG;
      const at = pop * 0.85;
      const sp = COLONY.burstThrow * host.rng.range(0.85, 1.1);
      this.spawnLoose(
        host,
        c,
        a.x0 + Math.cos(b) * at,
        a.y0 + Math.sin(b) * at,
        Math.cos(b) * sp,
        Math.sin(b) * sp,
      );
    }
  }

  private spawnLoose(
    host: BossHost,
    c: Creature,
    x: number,
    y: number,
    vx: number,
    vy: number,
  ): void {
    const lim = host.arenaR - this.cellR - 2;
    const l = len(x, y);
    if (l > lim) {
      x *= lim / l;
      y *= lim / l;
    }
    const n = host.spawnCreature(SPECIES.nodule, x, y, this.cellR, 0);
    n.noCull = true;
    n.parentId = c.id;
    n.vx = vx;
    n.vy = vy;
    n.heading = Math.atan2(vy, vx);
    this.loose.push({ id: n.id, born: host.time, homing: false });
    this.metrics.cells++;
  }

  private stepLoose(host: BossHost, c: Creature, dt: number): void {
    const t = host.time;
    const lim = host.arenaR - this.cellR - 2;
    const home = COLONY.cellHome * this.plain * bossHaste(host);
    let keep = 0;
    for (const l of this.loose) {
      const n = host.creatureById(l.id);
      if (!n || !n.alive) {
        continue;
      }
      if (!l.homing && t - l.born >= COLONY.cellDrift) {
        l.homing = true;
      }
      if (l.homing) {
        const dx = c.x - n.x;
        const dy = c.y - n.y;
        const d = len(dx, dy) || 1;
        if (d < c.r + n.r * 0.2) {
          host.emit({ type: "bossReabsorb", id: n.id, x: n.x, y: n.y });
          host.emit({ type: "partEnd", id: n.id, set: 0, how: "withdrawn", atMs: ms(t - l.born) });
          host.despawn(n);
          this.metrics.rejoined++;
          continue;
        }
        const tvx = (dx / d) * home;
        const tvy = (dy / d) * home;
        const ddx = tvx - n.vx;
        const ddy = tvy - n.vy;
        const dl = len(ddx, ddy);
        const step = COLONY.cellHomeAccel * dt;
        if (dl <= step) {
          n.vx = tvx;
          n.vy = tvy;
        } else {
          n.vx += (ddx / dl) * step;
          n.vy += (ddy / dl) * step;
        }
      } else {
        const k = Math.exp(-COLONY.cellDrag * dt);
        n.vx *= k;
        n.vy *= k;
      }
      n.x += n.vx * dt;
      n.y += n.vy * dt;
      const r = len(n.x, n.y);
      if (r > lim) {
        n.x *= lim / r;
        n.y *= lim / r;
        const out = (n.vx * n.x + n.vy * n.y) / lim;
        if (out > 0) {
          n.vx -= (n.x / lim) * out;
          n.vy -= (n.y / lim) * out;
        }
      }
      if (len(n.vx, n.vy) > 1) {
        n.heading = Math.atan2(n.vy, n.vx);
      }
      this.loose[keep++] = l;
    }
    this.loose.length = keep;
  }

  private move(host: BossHost, c: Creature, dt: number): void {
    const dx = host.playerX - c.x;
    const dy = host.playerY - c.y;
    const d = len(dx, dy) || 1;
    const gap = d - c.r - host.playerR;
    const haste = bossHaste(host);
    let tvx = 0;
    let tvy = 0;
    let accel = 220;
    if (c.stun > 0) {
      c.vx *= Math.exp(-3 * dt);
      c.vy *= Math.exp(-3 * dt);
      return;
    }
    switch (this.state) {
      case ColonyState.Arrive: {
        tvx = (dx / d) * COLONY.arriveSpeed * haste;
        tvy = (dy / d) * COLONY.arriveSpeed * haste;
        if (gap < 220 || host.time - this.bornAt >= COLONY.arriveMax) {
          this.state = ColonyState.Fight;
          this.beginFight(host);
        }
        break;
      }
      case ColonyState.Fight: {
        accel = this.attack?.kind === "burst" ? COLONY.burstBrake : 90;
        if (!this.attack && gap > COLONY.standOff) {
          tvx = (dx / d) * COLONY.pursueSpeed * haste;
          tvy = (dy / d) * COLONY.pursueSpeed * haste;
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
      const s = Math.abs(side) > 1 ? -Math.sign(side) : 1;
      tx += -ny * s * w;
      ty += nx * s * w;
    }
    const tl = len(tx, ty) || 1;
    return { x: tx / tl, y: ty / tl };
  }
}

export function colonyFocus(
  px: number,
  py: number,
  bx: number,
  by: number,
  br: number,
  short: number,
): number {
  const d = len(bx - px, by - py);
  return 0.3 * clamp01((d + 0.4 * br - 0.45 * short) / (0.5 * short));
}

/** Bearing difference helper for drawing: how far angle a sits from b, in [0, pi]. */
export function colonyAngleGap(a: number, b: number): number {
  return Math.abs(wrapAngle(a - b));
}

function isColony(boss: ApexBoss): boss is ColonyBoss {
  return boss.kind === "colony";
}

export function colonyOf(boss: ApexBoss | null | undefined): ColonyBoss | null {
  return boss && isColony(boss) ? boss : null;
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
  cue: "EAT HER LOOSE CELLS",
  devourCue: "TOUCH TO DEVOUR",
  feast: true,
  create: (host, x, y) => new ColonyBoss(host, x, y),
};

import { ArcField, ArcPhase, ArcShape, arcContact } from "../arcs.ts";
import type { Arc, ArcHost } from "../arcs.ts";
import { ARC_LINKED, HUNT_CHASE } from "../behaviors.ts";
import { reactionBudget } from "../camera/reaction.ts";
import { anchorFieldRadius, applyAnchorFields } from "../fields.ts";
import { clamp, len } from "../math.ts";
import { Rng } from "../rng.ts";
import { underControl } from "../threatGate.ts";
import type { StageTwist, TwistHost, Vec2 } from "../twists.ts";
import type { Creature, ViewRect } from "../types.ts";
import type { SimEvent } from "../events.ts";
import { debuted } from "./aim.ts";
import type { AimArena, LinkTarget, LinkTiming } from "./aim.ts";
import { CORTEX_SPECIES } from "./species.ts";
import { CORTEX_STAGE } from "./stage.ts";
import { CORTEX_THREAT, cortexBudget } from "./threats.ts";

export interface ArcTarget {
  readonly id: number;
  onArcHit(host: TwistHost, c: Creature, arc: Arc, x: number, y: number): void;
  /** Whether one of its arcs may hurt the swimmer it touches now; false lets it pass. */
  allowPlayerHit?(arc: Arc): boolean;
  /** One of its arcs hurt the swimmer. */
  playerHit?(arc: Arc): void;
  /** Whether its safety veto has marked this arc to pass her harmless. */
  vetoesArc?(arc: Arc): boolean;
  /** Whether a scheduled link from a to b, charging and firing so long, leaves the swimmer a way out. */
  admitLink?(ax: number, ay: number, bx: number, by: number, charge: number, fire: number): boolean;
}

export const SYNAPSE = {
  neuronCount: 9,
  neuronScale: [1.05, 1.3] as const,
  regrowScale: [0.8, 1.25] as const,
  regrowDelay: 6,
  bossRegrowDelay: 1,
  bossRegrowOver: 1.15,
  bossGrowGap: 0.5,
  regrowRetry: 0.2,
  placeTries: 4000,
  passage: 2.5,
  webOverlap: 0.5,
  webSpotTries: 36,
  innerClear: 280,
  maxDegree: 3,
  interneuronDegree: 2,
  minRimGap: 50,
  relinkInterval: 0.5,
  graceTime: 3,
  firstDelay: [0.5, 6] as const,
  interval: [4.5, 8.5] as const,
  bossInterval: [4, 7] as const,
  /** A boss-fight link whose way out does not prove waits this long and asks again. */
  deferRetry: 0.5,
  earlySparse: 2.2,
  sparseUntil: 0.5,
  charge: 1.0,
  visibleBudget: 1.14,
  fire: 0.24,
  fade: 0.22,
  width: 6,
  shrink: 0.25,
  stun: 0.5,
  kick: 140,
  activeScreens: 2.2,
  previewClear: 1.3,
  maxChargingNear: 3,
  residuePer: 170,
  residueMax: 3,
  sparkScreens: 1.4,
  aimClear: 0.8,
} as const;

interface Link {
  a: number;
  b: number;
  next: number;
  arcId: number;
  seen: boolean;
}

function linkKey(a: number, b: number): number {
  return a < b ? a * 4_194_304 + b : b * 4_194_304 + a;
}

export function isArcNode(c: Creature): boolean {
  return c.alive && c.species.behavior === "arclink";
}

export interface AnchorBody {
  id: number;
  x: number;
  y: number;
  r: number;
  web: boolean;
}

export function arcBudget(host: { reversal: number }): number {
  return Math.max(SYNAPSE.visibleBudget, reactionBudget(host.reversal));
}

function roomFrozen(host: TwistHost): boolean {
  return host.phase === "critical" || host.phase === "boss";
}

export function passageWidth(): number {
  return SYNAPSE.passage * 2 * CORTEX_STAGE.criticalRadius;
}

export function anchorBodyOf(c: Creature): AnchorBody | null {
  if (!c.alive) {
    return null;
  }
  if (c.species === CORTEX_SPECIES.neuron) {
    return { id: c.id, x: c.x, y: c.y, r: c.r, web: false };
  }
  if (c.species.behavior === "anchor") {
    return { id: c.id, x: c.tx, y: c.ty, r: anchorFieldRadius(c), web: true };
  }
  return null;
}

export function anchorBodies(creatures: ReadonlyArray<Creature>, skip = 0): Array<AnchorBody> {
  const out: Array<AnchorBody> = [];
  for (const c of creatures) {
    const b = c.id === skip ? null : anchorBodyOf(c);
    if (b) {
      out.push(b);
    }
  }
  return out;
}

function closedBelow(a: AnchorBody, b?: AnchorBody): number {
  const webs = [a, b].filter((x): x is AnchorBody => x !== undefined && x.web);
  if (webs.length === 0) {
    return Number.NEGATIVE_INFINITY;
  }
  return -SYNAPSE.webOverlap * Math.min(...webs.map((w) => w.r));
}

export function passageOk(gap: number, closed: number): boolean {
  return gap <= closed || gap >= passageWidth();
}

export function rimPassageOk(body: AnchorBody, arenaR: number): boolean {
  return passageOk(arenaR - len(body.x, body.y) - body.r, closedBelow(body));
}

export function pairPassageOk(a: AnchorBody, b: AnchorBody): boolean {
  return passageOk(len(a.x - b.x, a.y - b.y) - a.r - b.r, closedBelow(a, b));
}

export function anchorFits(
  body: AnchorBody,
  others: ReadonlyArray<AnchorBody>,
  arenaR: number,
): boolean {
  return rimPassageOk(body, arenaR) && others.every((o) => pairPassageOk(body, o));
}

function arcImmune(c: Creature): boolean {
  const b = c.species.behavior;
  return b === "arclink" || b === "spill" || b === "nodule";
}

const ARENAS = new WeakMap<StageTwist, CortexArena>();

export function cortexArenaOf(twist: StageTwist | null): CortexArena | null {
  return (twist && ARENAS.get(twist)) ?? null;
}

export class CortexArena implements StageTwist, AimArena {
  readonly arcs = new ArcField();
  rng = new Rng(1);
  private readonly links = new Map<number, Link>();
  private relinkTimer = 0;
  private regrowTimer: number = SYNAPSE.regrowDelay;
  private readonly settled = new Set<number>();
  private readonly bossGrown = new Set<number>();
  /** Scheduled links held back because the swimmer had no shared way out. */
  deferred = 0;
  private neuronGoal = 0;
  previewArc = 0;
  previewShown = 0;
  previewDone = false;
  target: ArcTarget | null = null;
  playerSlow = 0;
  creatureZaps = 0;
  aim: { luring(id: number): boolean } | null = null;
  private readonly told = new Map<number, boolean>();
  private readonly drawnUnannounced = new Set<number>();
  private readonly nodes: Array<Creature> = [];
  private host: TwistHost | null = null;
  private readonly arcHost: ArcHost;

  constructor() {
    ARENAS.set(this, this);
    const self = this;
    this.arcHost = {
      get player() {
        return self.requireHost().player;
      },
      get creatures() {
        return self.requireHost().creatures;
      },
      get allies() {
        return self.requireHost().allies;
      },
      creatureById: (id) => this.requireHost().creatureById(id),
      arcImmune,
      hurtPlayer: (x, y, arc) => {
        if (self.target?.allowPlayerHit?.(arc) === false) {
          return false;
        }
        const hurt = self.requireHost().hurtPlayer(x, y, arc.id);
        if (hurt) {
          self.target?.playerHit?.(arc);
        }
        return hurt;
      },
      readable: (x, y) => {
        const h = self.requireHost();
        const v = h.view;
        return (
          x >= v.x &&
          x <= v.x + v.w &&
          y >= v.y &&
          y <= v.y + v.h &&
          !underControl(v, h.zones, x, y)
        );
      },
      get budget() {
        return arcBudget(self.requireHost());
      },
      onCreatureHit: (c, arc, x, y) => this.onCreatureHit(c, arc, x, y),
      onFire: (arc) => this.onFire(arc),
      onFireEnd: (arc) => this.onFireEnd(arc),
      onPlayerGap: (arc, gap) =>
        self.requireHost().arcSample?.(arc.id, gap, self.target?.vetoesArc?.(arc) ?? false),
    };
  }

  private requireHost(): TwistHost {
    if (!this.host) {
      throw new Error("CortexArena used outside update");
    }
    return this.host;
  }

  placeNeurons(host: TwistHost): Array<Creature> {
    const placed: Array<Creature> = [];
    const bodies = anchorBodies(host.creatures);
    for (
      let tries = 0;
      placed.length < SYNAPSE.neuronCount && tries < SYNAPSE.placeTries;
      tries++
    ) {
      const c = this.tryNeuron(host, bodies, false);
      if (c) {
        placed.push(c);
        bodies.push({ id: c.id, x: c.x, y: c.y, r: c.r, web: false });
      }
    }
    return placed;
  }

  private tryNeuron(
    host: TwistHost,
    others: ReadonlyArray<AnchorBody>,
    offscreen: boolean,
  ): Creature | null {
    const def = CORTEX_SPECIES.neuron;
    const scale = offscreen ? SYNAPSE.regrowScale : SYNAPSE.neuronScale;
    const grown = (def.bodyDiameter / 2) * this.rng.range(scale[0], scale[1]);
    const r = roomFrozen(host) ? Math.max(grown, host.edibleR * SYNAPSE.bossRegrowOver) : grown;
    const outer = host.arenaR - r - passageWidth();
    const inner = SYNAPSE.innerClear;
    if (outer <= inner) {
      return null;
    }
    const a = this.rng.angle();
    const d = Math.sqrt(this.rng.range(inner * inner, outer * outer));
    const x = Math.cos(a) * d;
    const y = Math.sin(a) * d;
    if (!anchorFits({ id: 0, x, y, r, web: false }, others, host.arenaR)) {
      return null;
    }
    if (offscreen && this.visible(host, x, y, r + 140)) {
      return null;
    }
    const c = host.spawnCreature(def, x, y, r, 0);
    c.noCull = true;
    if (roomFrozen(host)) {
      this.bossGrown.add(c.id);
    }
    return c;
  }

  private visible(host: TwistHost, x: number, y: number, margin: number): boolean {
    const v = host.view;
    return x > v.x - margin && x < v.x + v.w + margin && y > v.y - margin && y < v.y + v.h + margin;
  }

  private settleWebs(host: TwistHost): void {
    for (const c of host.creatures) {
      if (!c.alive || c.species.behavior !== "anchor" || this.settled.has(c.id)) {
        continue;
      }
      this.settled.add(c.id);
      const others = anchorBodies(host.creatures, c.id);
      const R = anchorFieldRadius(c);
      if (anchorFits({ id: c.id, x: c.tx, y: c.ty, r: R, web: true }, others, host.arenaR)) {
        continue;
      }
      const spot = this.webSpot(host, c, R, others);
      if (!spot) {
        host.despawn(c);
        continue;
      }
      c.x = spot.x;
      c.y = spot.y;
      c.tx = spot.x;
      c.ty = spot.y;
      c.vx = 0;
      c.vy = 0;
    }
    if (this.settled.size > 64) {
      for (const id of this.settled) {
        if (!host.creatureById(id)?.alive) {
          this.settled.delete(id);
        }
      }
    }
  }

  private webSpot(
    host: TwistHost,
    c: Creature,
    R: number,
    others: ReadonlyArray<AnchorBody>,
  ): Vec2 | null {
    const neurons = others.filter((o) => !o.web && len(o.x - c.x, o.y - c.y) < 900);
    const home = Math.atan2(c.y, c.x);
    for (let i = 0; i < SYNAPSE.webSpotTries; i++) {
      let x: number;
      let y: number;
      const kind = i % 3;
      if (kind === 0 && neurons.length > 0) {
        const n = neurons[Math.floor(this.rng.next() * neurons.length)];
        const a = this.rng.angle();
        const d = n.r + R * this.rng.range(0.3, 0.45);
        x = n.x + Math.cos(a) * d;
        y = n.y + Math.sin(a) * d;
      } else if (kind === 1) {
        const a = home + this.rng.range(-0.7, 0.7);
        const d = host.arenaR - c.r - 1;
        x = Math.cos(a) * d;
        y = Math.sin(a) * d;
      } else {
        const a = this.rng.angle();
        const d = this.rng.range(0, 500);
        x = c.x + Math.cos(a) * d;
        y = c.y + Math.sin(a) * d;
      }
      if (len(x, y) > host.arenaR - c.r - 1 || this.visible(host, x, y, c.r + 40)) {
        continue;
      }
      if (anchorFits({ id: c.id, x, y, r: R, web: true }, others, host.arenaR)) {
        return { x, y };
      }
    }
    return null;
  }

  private regrow(host: TwistHost, dt: number): void {
    let alive = 0;
    for (const c of host.creatures) {
      if (c.alive && c.species === CORTEX_SPECIES.neuron) {
        alive++;
      }
    }
    if (host.phase === "boss" && this.target) {
      return;
    }
    const delay = host.phase === "boss" ? SYNAPSE.bossRegrowDelay : SYNAPSE.regrowDelay;
    if (alive >= this.neuronGoal) {
      this.regrowTimer = delay;
      return;
    }
    this.regrowTimer -= dt;
    if (this.regrowTimer > 0) {
      return;
    }
    const others = anchorBodies(host.creatures);
    for (let tries = 0; tries < 40; tries++) {
      if (this.tryNeuron(host, others, true)) {
        this.regrowTimer = delay;
        return;
      }
    }
    this.regrowTimer = SYNAPSE.regrowRetry;
  }

  private keepBossGrownLarge(host: TwistHost): void {
    if (this.bossGrown.size === 0 || !roomFrozen(host)) {
      return;
    }
    const p = host.player;
    const target = host.edibleR * SYNAPSE.bossRegrowOver;
    for (const id of this.bossGrown) {
      const c = host.creatureById(id);
      if (!c?.alive) {
        this.bossGrown.delete(id);
        continue;
      }
      if (c.r >= target) {
        continue;
      }
      const clear =
        c.r >= host.edibleR &&
        len(c.x - p.x, c.y - p.y) - target - p.r >= p.r * SYNAPSE.bossGrowGap;
      const body = { id, x: c.x, y: c.y, r: target, web: false };
      if (clear && anchorFits(body, anchorBodies(host.creatures, id), host.arenaR)) {
        c.r = target;
      } else if (!this.visible(host, c.x, c.y, c.r + 140)) {
        this.bossGrown.delete(id);
        host.despawn(c);
      }
    }
  }

  linkCount(): number {
    return this.links.size;
  }

  forEachLink(fn: (a: Creature, b: Creature) => void): void {
    const host = this.host;
    if (!host) {
      return;
    }
    for (const l of this.links.values()) {
      const a = host.creatureById(l.a);
      const b = host.creatureById(l.b);
      if (a && b) {
        fn(a, b);
      }
    }
  }

  init(host: TwistHost): void {
    this.host = host;
    this.rng = host.rng.fork("cortex");
    this.neuronGoal = this.placeNeurons(host).length;
  }

  recue(): void {
    this.arcs.recue();
  }

  update(host: TwistHost, dt: number): void {
    this.host = host;
    this.relinkTimer -= dt;
    if (this.relinkTimer <= 0) {
      this.relinkTimer = SYNAPSE.relinkInterval;
      this.relink(host);
    }
    this.holdUnannounced(host);
    this.keepBossGrownLarge(host);
    this.regrow(host, dt);
    this.schedule(host);
    this.arcs.update(this.arcHost, dt);
    this.settleWebs(host);
    this.closeTold(host);
    this.watchPreview(host);
    for (const c of host.creatures) {
      if (c.alive && c.mode === ARC_LINKED && c.species.behavior === "arclink") {
        if (!this.arcs.busy(c.id)) {
          c.mode = 0;
        }
      }
    }
    const active =
      host.player.alive &&
      (host.phase === "feed" || host.phase === "critical" || host.phase === "boss");
    this.playerSlow = applyAnchorFields(
      host.creatures,
      active ? host.playerBody : null,
      host.topSpeed,
      dt,
    );
  }

  private relink(host: TwistHost): void {
    const nodes = this.nodes;
    nodes.length = 0;
    for (const c of host.creatures) {
      if (isArcNode(c)) {
        nodes.push(c);
      }
    }
    for (const l of this.links.values()) {
      l.seen = false;
    }
    const near: Array<{ c: Creature; d: number }> = [];
    for (const n of nodes) {
      near.length = 0;
      const range = n.species.params.linkRange ?? 420;
      for (const m of nodes) {
        if (m === n) {
          continue;
        }
        const d = len(m.x - n.x, m.y - n.y);
        const reach = Math.min(range, m.species.params.linkRange ?? 420);
        if (d < reach && d - n.r - m.r > SYNAPSE.minRimGap) {
          near.push({ c: m, d });
        }
      }
      near.sort((p, q) => p.d - q.d);
      const degree = n.species.params.speed > 0 ? SYNAPSE.interneuronDegree : SYNAPSE.maxDegree;
      for (let i = 0; i < Math.min(degree, near.length); i++) {
        const m = near[i].c;
        const key = linkKey(n.id, m.id);
        let link = this.links.get(key);
        if (!link) {
          const first = host.time < SYNAPSE.graceTime;
          const [lo, hi] = first ? SYNAPSE.firstDelay : SYNAPSE.interval;
          link = {
            a: Math.min(n.id, m.id),
            b: Math.max(n.id, m.id),
            next:
              Math.max(host.time, SYNAPSE.graceTime) +
              this.rng.range(lo, hi) * (first ? 1 : 0.5) * this.sparseness(host),
            arcId: 0,
            seen: true,
          };
          this.links.set(key, link);
        }
        link.seen = true;
      }
    }
    for (const [key, l] of this.links) {
      if (!l.seen && !(l.arcId && this.arcs.isActive(l.arcId))) {
        this.links.delete(key);
      }
    }
  }

  private earlyness(host: TwistHost): number {
    if (host.phase !== "feed") {
      return 0;
    }
    const s = CORTEX_STAGE;
    const progress = (host.player.r - s.startRadius) / (s.criticalRadius - s.startRadius);
    return 1 - clamp(progress / SYNAPSE.sparseUntil, 0, 1);
  }

  private sparseness(host: TwistHost): number {
    return 1 + (SYNAPSE.earlySparse - 1) * this.earlyness(host);
  }

  private maxChargingNear(host: TwistHost): number {
    return Math.max(1, Math.round(SYNAPSE.maxChargingNear - 2 * this.earlyness(host)));
  }

  private chargingNear(host: TwistHost): number {
    const v = host.view;
    const reach = Math.max(v.w, v.h) * 0.75;
    let n = 0;
    for (const a of this.arcs.arcs) {
      if (a.owner !== 0 || a.phase !== ArcPhase.Charge) {
        continue;
      }
      if (segDist(a.ax, a.ay, a.bx, a.by, host.player.x, host.player.y) < reach) {
        n++;
      }
    }
    return n;
  }

  private schedule(host: TwistHost): void {
    const t = host.time;
    const v = host.view;
    const screen = Math.max(v.w, v.h);
    const p = host.player;
    const boss = host.phase === "boss";
    const life = host.mods?.hazardLifeMult ?? 1;
    let charging = -1;
    for (const l of this.links.values()) {
      if (l.arcId) {
        if (this.arcs.isActive(l.arcId)) {
          continue;
        }
        l.arcId = 0;
      }
      if (t < l.next || !l.seen) {
        continue;
      }
      const a = host.creatureById(l.a);
      const b = host.creatureById(l.b);
      if (!a || !b) {
        continue;
      }
      if (this.arcs.busy(a.id) || this.arcs.busy(b.id)) {
        l.next = t + 0.35;
        continue;
      }
      if (host.phase === "feed" && (!debuted(a, host) || !debuted(b, host))) {
        l.next = t + this.rng.range(0.3, 0.9);
        continue;
      }
      const d = segDist(a.x, a.y, b.x, b.y, p.x, p.y);
      if (d > screen * SYNAPSE.activeScreens) {
        l.next = t + this.rng.range(0.8, 2.4);
        continue;
      }
      const teaching = !this.previewDone && d < screen * SYNAPSE.previewClear;
      if (teaching && (this.previewArc || this.previewShown)) {
        l.next = t + this.rng.range(0.3, 0.9);
        continue;
      }
      if (!teaching && this.aim && host.phase === "feed" && d < screen * SYNAPSE.aimClear) {
        l.next = t + this.rng.range(0.3, 0.9);
        continue;
      }
      if (d < screen * 0.8) {
        if (charging < 0) {
          charging = this.chargingNear(host);
        }
        if (charging >= this.maxChargingNear(host)) {
          l.next = t + this.rng.range(0.3, 0.9);
          continue;
        }
        charging++;
      }
      if (boss && this.target?.admitLink) {
        const timing = this.linkTiming();
        if (!this.target.admitLink(a.x, a.y, b.x, b.y, timing.charge, timing.fire)) {
          this.deferred++;
          l.next = t + SYNAPSE.deferRetry;
          continue;
        }
      }
      const arc = this.spawnLink(host, a, b, teaching);
      l.arcId = arc.id;
      const [lo, hi] = boss ? SYNAPSE.bossInterval : SYNAPSE.interval;
      l.next =
        t +
        arc.charge +
        SYNAPSE.fire * life +
        this.rng.range(lo, hi) * (boss ? 1 : this.sparseness(host));
    }
  }

  /** The charge, fire and width every link gets: the full local reaction budget, at least. */
  linkTiming(): LinkTiming {
    const host = this.requireHost();
    return {
      charge: Math.max(SYNAPSE.charge, arcBudget(host)),
      fire: SYNAPSE.fire * (host.mods?.hazardLifeMult ?? 1),
      width: SYNAPSE.width,
    };
  }

  /** Linked, idle pairs of red nodes the feed's aim may fire across the player's route. */
  aimPairs(edibleR: number, interneurons: boolean): Array<[Creature, Creature]> {
    const host = this.host;
    const out: Array<[Creature, Creature]> = [];
    if (!host) {
      return out;
    }
    for (const l of this.links.values()) {
      if (!l.seen || (l.arcId && this.arcs.isActive(l.arcId))) {
        continue;
      }
      const a = host.creatureById(l.a);
      const b = host.creatureById(l.b);
      if (
        !a?.alive ||
        !b?.alive ||
        a.r < edibleR ||
        b.r < edibleR ||
        !debuted(a, host) ||
        !debuted(b, host)
      ) {
        continue;
      }
      const neurons = a.species === CORTEX_SPECIES.neuron && b.species === CORTEX_SPECIES.neuron;
      if ((!interneurons && !neurons) || this.arcs.busy(a.id) || this.arcs.busy(b.id)) {
        continue;
      }
      out.push([a, b]);
    }
    return out;
  }

  /** Charges one link now, aimed by the feed: a crossing of her route, or a rim rider's lane. */
  fireAimed(
    a: Creature,
    b: Creature,
    target: LinkTarget,
    charge: number,
    time: number,
  ): Arc | null {
    const host = this.host;
    if (!host || host.phase !== "feed" || this.arcs.busy(a.id) || this.arcs.busy(b.id)) {
      return null;
    }
    const arc = this.spawnLink(host, a, b, false, target, charge);
    const l = this.links.get(linkKey(a.id, b.id));
    if (l) {
      l.arcId = arc.id;
      l.next =
        time +
        arc.charge +
        arc.fire +
        this.rng.range(SYNAPSE.interval[0], SYNAPSE.interval[1]) * this.sparseness(host);
    }
    return arc;
  }

  private spawnLink(
    host: TwistHost,
    a: Creature,
    b: Creature,
    teaching: boolean,
    target?: LinkTarget,
    hold = 0,
  ): Arc {
    const length = len(b.x - a.x, b.y - a.y);
    const timing = this.linkTiming();
    timing.charge = Math.max(timing.charge, hold);
    const arc = this.arcs.add({
      shape: ArcShape.Line,
      aId: a.id,
      bId: b.id,
      ax: a.x,
      ay: a.y,
      bx: b.x,
      by: b.y,
      charge: timing.charge,
      fire: timing.fire,
      fade: SYNAPSE.fade,
      width: timing.width,
      shrink: SYNAPSE.shrink,
      residue: teaching ? 0 : clamp(Math.floor(length / SYNAPSE.residuePer), 1, SYNAPSE.residueMax),
      seed: this.rng.next() * 1000,
      harmless: teaching,
    });
    if (host.phase === "feed" || host.phase === "critical") {
      this.told.set(arc.id, false);
      const tell: Extract<SimEvent, { type: "linkTell" }> = {
        type: "linkTell",
        arc: arc.id,
        actor: b.species.params.speed > 0 ? b.id : a.id,
        a: a.id,
        b: b.id,
        width: arc.width,
        harmless: teaching,
      };
      if (target) {
        tell.target = target;
      }
      host.emit(tell);
    }
    if (teaching && this.onScreen(host.view, a.x, a.y, b.x, b.y)) {
      this.previewArc = arc.id;
    }
    for (const n of [a, b]) {
      if (n.species.params.speed > 0) {
        n.mode = ARC_LINKED;
      }
    }
    return arc;
  }

  /**
   * A swimmer whose species is still to be called out never comes into view while the last
   * first sight's 3 s slot is running: one that would is taken back before it is ever drawn,
   * so each hunter appears only when its own callout can be made with room to read it.
   */
  private holdUnannounced(host: TwistHost): void {
    if (host.phase !== "feed" || !host.debuted) {
      return;
    }
    const v = host.view;
    const busy =
      host.time - (host.debutAt ?? Number.NEGATIVE_INFINITY) <
      (CORTEX_STAGE.director?.debutGap ?? 0);
    for (const c of host.creatures) {
      if (!c.alive || debuted(c, host) || !this.debutsFirst(c) || this.drawnUnannounced.has(c.id)) {
        continue;
      }
      if (c.x + c.r > v.x && c.x - c.r < v.x + v.w && c.y + c.r > v.y && c.y - c.r < v.y + v.h) {
        if (busy) {
          host.despawn(c);
        } else {
          this.drawnUnannounced.add(c.id);
        }
      }
    }
  }

  /** The Cortex's webs are anchored: one placed off screen never drifts in, so it never holds the debut ladder. */
  waivesIntro(c: Creature): boolean {
    return c.species.behavior === "anchor";
  }

  /** A swimmer that can come to her is called out before a web, which never can. */
  debutsFirst(c: Creature): boolean {
    return c.species.behavior !== "anchor";
  }

  private watchPreview(host: TwistHost): void {
    if (this.previewDone) {
      return;
    }
    if (host.phase === "boss") {
      this.previewDone = true;
      this.previewArc = 0;
      this.previewShown = 0;
      return;
    }
    if (!this.previewShown) {
      for (const arc of this.arcs.arcs) {
        if (
          arc.owner === 0 &&
          arc.harmless &&
          arc.phase === ArcPhase.Fire &&
          this.onScreen(host.view, arc.ax, arc.ay, arc.bx, arc.by)
        ) {
          this.previewShown = arc.id;
          break;
        }
      }
    }
    if (this.previewShown && !this.arcs.isActive(this.previewShown)) {
      this.previewDone = true;
      this.previewArc = 0;
      this.previewShown = 0;
    } else if (this.previewArc && !this.arcs.isActive(this.previewArc)) {
      this.previewArc = 0;
    }
  }

  private onScreen(v: ViewRect, ax: number, ay: number, bx: number, by: number): boolean {
    for (let u = 0.1; u < 0.95; u += 0.1) {
      const x = ax + (bx - ax) * u;
      const y = ay + (by - ay) * u;
      if (
        x > v.x + v.w * 0.1 &&
        x < v.x + v.w * 0.9 &&
        y > v.y + v.h * 0.1 &&
        y < v.y + v.h * 0.9
      ) {
        return true;
      }
    }
    return false;
  }

  botSteer(p: { x: number; y: number; r: number }, out: Vec2): void {
    out.x = 0;
    out.y = 0;
    const host = this.host;
    if (!host) {
      return;
    }
    let ring: Arc | null = null;
    for (const arc of this.arcs.arcs) {
      if (arc.phase === ArcPhase.Fade || arc.phase === ArcPhase.Done) {
        continue;
      }
      const k = arc.phase === ArcPhase.Fire ? 1 : clamp(arc.t / arc.charge, 0, 1);
      if (arc.shape === ArcShape.Ring) {
        const d = len(p.x - arc.cx, p.y - arc.cy);
        if (d < arc.radius && (!ring || arc.radius < ring.radius)) {
          ring = arc;
        }
      }
      const hit = arcContact(arc, p.x, p.y);
      const zone = arc.width + p.r * 1.3 + 30;
      if (hit.d < zone && k > 0.2 && hit.d > 0.001) {
        const w = Math.pow(1 - hit.d / zone, 2) * 3.2 * k;
        out.x += ((p.x - hit.x) / hit.d) * w;
        out.y += ((p.y - hit.y) / hit.d) * w;
      }
    }
    if (ring) {
      const tx = ring.cx + Math.cos(ring.gapAngle) * (ring.radius + p.r * 2);
      const ty = ring.cy + Math.sin(ring.gapAngle) * (ring.radius + p.r * 2);
      const d = len(tx - p.x, ty - p.y) || 1;
      out.x += ((tx - p.x) / d) * 2.6;
      out.y += ((ty - p.y) / d) * 2.6;
    }
    const boss = this.target ? host.creatureById(this.target.id) : undefined;
    if (!boss || !boss.alive || boss.r < p.r) {
      return;
    }
    for (const arc of this.arcs.arcs) {
      if (arc.owner !== 0 || arc.phase !== ArcPhase.Charge || arc.t < arc.charge * 0.25) {
        continue;
      }
      const hb = arcContact(arc, boss.x, boss.y);
      const hp = arcContact(arc, p.x, p.y);
      if (hb.d > boss.r * 3 || hp.d > boss.r * 3) {
        continue;
      }
      const nx = hp.x - hb.x;
      const ny = hp.y - hb.y;
      const nd = len(nx, ny);
      if (nd < 1) {
        continue;
      }
      const tx = hp.x + ((p.x - hp.x) / (hp.d || 1)) * (p.r * 2.5 + arc.width);
      const ty = hp.y + ((p.y - hp.y) / (hp.d || 1)) * (p.r * 2.5 + arc.width);
      const side = (p.x - hb.x) * (hp.x - hb.x) + (p.y - hb.y) * (hp.y - hb.y);
      if (side <= 0) {
        continue;
      }
      const d = len(tx - p.x, ty - p.y) || 1;
      out.x += ((tx - p.x) / d) * 1.4;
      out.y += ((ty - p.y) / d) * 1.4;
      return;
    }
  }

  private closeTold(host: TwistHost): void {
    for (const [id, fired] of this.told) {
      if (this.arcs.isActive(id)) {
        continue;
      }
      if (!fired) {
        host.emit({ type: "linkCancel", arc: id });
      }
      this.told.delete(id);
    }
  }

  private onFire(arc: Arc): void {
    if (this.told.has(arc.id)) {
      this.told.set(arc.id, true);
      this.requireHost().emit({ type: "linkFire", arc: arc.id });
    }
  }

  private onCreatureHit(c: Creature, arc: Arc, x: number, y: number): void {
    const host = this.requireHost();
    if (this.target && c.id === this.target.id) {
      this.target.onArcHit(host, c, arc, x, y);
      return;
    }
    if (c.species.sizeClass === "Apex") {
      return;
    }
    this.creatureZaps++;
    const red = c.r >= host.edibleR;
    const lured =
      (c.species.behavior === "hunt" && c.mode === HUNT_CHASE) || this.aim?.luring(c.id) === true;
    host.shrinkCreature(c, arc.shrink, "arc");
    if (red && this.told.has(arc.id)) {
      host.emit({
        type: "linkBait",
        arc: arc.id,
        id: c.id,
        lured,
        edible: !c.alive || c.r < host.edibleR,
      });
    }
    if (!c.alive) {
      return;
    }
    c.stun = Math.max(c.stun, SYNAPSE.stun);
    const dx = c.x - x;
    const dy = c.y - y;
    const d = len(dx, dy) || 1;
    c.vx += (dx / d) * SYNAPSE.kick;
    c.vy += (dy / d) * SYNAPSE.kick;
    if (c.r > host.player.r * 0.5 && !arc.harmless) {
      this.spawnSpark(host, x, y);
    }
  }

  private onFireEnd(arc: Arc): void {
    const host = this.requireHost();
    if (this.told.has(arc.id)) {
      host.emit({ type: "linkEnd", arc: arc.id });
    }
    for (let i = 0; i < arc.residue; i++) {
      const u = this.rng.range(0.15, 0.85);
      let x: number;
      let y: number;
      if (arc.shape === ArcShape.Ring) {
        let a = this.rng.angle();
        if (
          Math.abs(Math.atan2(Math.sin(a - arc.gapAngle), Math.cos(a - arc.gapAngle))) < arc.gapHalf
        ) {
          a += Math.PI;
        }
        x = arc.cx + Math.cos(a) * arc.radius;
        y = arc.cy + Math.sin(a) * arc.radius;
      } else {
        x = arc.ax + (arc.bx - arc.ax) * u;
        y = arc.ay + (arc.by - arc.ay) * u;
      }
      this.spawnSpark(host, x, y);
    }
  }

  spawnSpark(host: TwistHost, x: number, y: number): Creature | null {
    const def = CORTEX_SPECIES.spark;
    const v = host.view;
    const screen = Math.max(v.w, v.h);
    const p = host.player;
    if (len(x - p.x, y - p.y) > screen * SYNAPSE.sparkScreens) {
      return null;
    }
    let alive = 0;
    for (const c of host.creatures) {
      if (c.alive && c.species === def) {
        alive++;
      }
    }
    if (alive >= def.maxAlive) {
      return null;
    }
    const r = (def.bodyDiameter / 2) * clamp(p.r / 22, 1, 1.9);
    const s = host.spawnCreature(def, x, y, r, 0);
    const a = this.rng.angle();
    const speed = this.rng.range(15, 45);
    s.vx = Math.cos(a) * speed;
    s.vy = Math.sin(a) * speed;
    s.lifetime =
      cortexBudget(host.reversal) +
      this.rng.range(CORTEX_THREAT.sparkLive[0], CORTEX_THREAT.sparkLive[1]);
    return s;
  }
}

export function segDist(
  ax: number,
  ay: number,
  bx: number,
  by: number,
  x: number,
  y: number,
): number {
  const vx = bx - ax;
  const vy = by - ay;
  const l2 = vx * vx + vy * vy;
  let t = l2 > 0 ? ((x - ax) * vx + (y - ay) * vy) / l2 : 0;
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  return len(x - ax - vx * t, y - ay - vy * t);
}

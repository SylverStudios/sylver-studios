import { bossHaste } from "./boss.ts";
import type { ApexBoss, BossDef, BossHost } from "./boss.ts";
import { CueClock, reactionBudget } from "./camera/reaction.ts";
import { canEscape } from "./colonyEscape.ts";
import type { EscapeDanger, EscapeShape } from "./colonyEscape.ts";
import { clamp, clamp01, len, smoothstep, wrapAngle } from "./math.ts";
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
  /** She sends no Streamer at a swimmer whose skin is farther than this from hers, and none again until he is within streamerBack. */
  streamerFar: 800,
  streamerBack: 720,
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
  fleeLook: 0.45,
  scatterKick: 220,
  visibleBudget: 1.14,
  heldGap: 0.5,
  viewEntry: 720,
  viewFight: 1625,
  viewHunt: 875,
  viewRate: 1.2,
  viewExp: 0.75,
  /** The fight camera widens so the swimmer's diameter stays within this share of its short side. */
  viewPlayer: 0.27,
  meterFloor: 2.2,
  meterPad: 1.08,
  /** Seconds between checks along each escape route when she decides whether an attack may start. */
  escapeStep: 0.05,
  /** A swimmer who lets go coasts this many seconds' worth of its speed, spread over escapeCoastT seconds. */
  escapeCoast: 0.46,
  escapeCoastT: 0.9,
  /** The phase advances when the swimmer has grown this share of the way from her entry size to her size. */
  phaseAt: [1 / 3, 2 / 3] as const,
  phaseNames: ["Settle", "Swarm", "Disperse"] as const,
  /** In phase 3, the earliest a second attack can start after the first, seconds. */
  overlapStagger: 0.7,
  /** A Swarm warning, whose only cue is her glow, never starts within this angle of another warning on her, nor another beside it. */
  overlapApart: 50 * DEG,
  /** A Swarm's warning, the shortest of these from which the swimmer can still reach the front's gap. */
  swarmWarn: [0.9, 1.1, 1.3, 1.5] as const,
  /** Front speed as a share of the swimmer's own swim speed when the warning begins. */
  swarmSpeed: 1.25,
  /** Slower fronts, tried in turn, for a swimmer who only sees one as it comes into view. */
  swarmSlow: [1.25, 1.1, 0.95, 0.8, 0.65, 0.5] as const,
  /** Front width as a share of the fight camera's short side. */
  swarmWidth: 0.7,
  /** It opens from her side to full width over this distance, starting at this share of its width. */
  swarmOpen: 320,
  swarmTight: 0.3,
  /** It goes on this far past where the swimmer was when the warning began, then turns for home; past the Streamer's range it goes on to the wall. */
  swarmPast: 450,
  /** Big cell radius as a share of the swimmer's entry radius, and their spacing in radii. */
  swarmBig: 0.8,
  swarmBigSpacing: 2.1,
  /** Room the front's one gap leaves on each side of the swimmer's hit circle: this many of his radii, at least swarmGapMin. */
  swarmGap: 0.35,
  swarmGapMin: 45,
  swarmGapTries: 3,
  swarmTrail: 6,
  /** Tail cells of a Swarm sent past the Streamer's range: keeping far away is a poorer place to eat. */
  swarmFarTrail: 3,
  /** Out of his sight, a far front slides toward a swimmer who moves this many times as fast as he swims. */
  swarmFollow: 2,
  /** Distance from the front to the first small cell behind the gap, and small cell spacing in diameters. */
  swarmTrailGap: 120,
  swarmTrailSpacing: 2,
  swarmCooldown: 6,
  /** The cooldown while the swimmer is out of the Streamer's range, where the Swarm is all she has. */
  swarmFarCooldown: 2,
  swarmChance: 0.45,
  /** Satellites alive at once in phases 1, 2 and 3. */
  satCap: [1, 2, 3] as const,
  /** A new satellite's radius: this share of the way from the swimmer's radius to hers. */
  satShare: 0.5,
  satMinOver: 1.04,
  satMaxOfHer: 0.95,
  /** Pop radius as a share of the satellite's radius. */
  satRing: 1.3,
  /** It swells on a swimmer whose skin comes within this share of its radius. */
  satTrigger: 0.5,
  satWarn: 1,
  satPop: 0.15,
  satCool: 0.2,
  satSettle: 2.5,
  /** A bud crawls from her side to its spot at this speed, world units per second: slower than a loose cell swims home. */
  budSpeed: 170,
  /** It hurries at this speed out of the water beside her where a satellite has no room, then creeps. */
  budExit: 700,
  /** It goes round her this far outside that water. */
  budBerth: 60,
  /** It leaves her within this angle of the point facing straight away from the swimmer, on the side nearer its spot. */
  budSide: 60 * DEG,
  /** A crawling bud stops and digs in when the swimmer, at his speed and heading, would reach it within this many seconds. */
  budAlarm: 0.7,
  /** The same for a swimmer who comes at its side, so that cutting across its path still gets the bite. */
  budCut: 0.4,
  /** He must be at its side all the way in from this many seconds away; once he is not, he has to break off and come again. */
  budNotice: 1.4,
  /** He is at its side when he is within this angle of square to its heading; past that he meets it head-on or chases it. */
  budFlank: 30 * DEG,
  /** The swimmer's mouth closes on a bud this share of its radius inside his skin. */
  budMouth: 0.9,
  /** Seconds he still has to bite it once it has stopped; then it roots there. */
  budBite: 0.5,
  /**
   * A bud still crawling after the first of these many seconds roots at the first clear place in the
   * swimmer's view that it comes to. After the second it takes the first place where a satellite has
   * room, digging in if that place is too near him, or on the line to her, for a spot of its own choice.
   */
  budCrawl: [9, 16] as const,
  /** Swimmer growth for a bud eaten on its way, in loose cells' worth. */
  budCells: 1,
  /** A bud is never bigger than this share of what the swimmer can eat, so he can always eat it. */
  budEdible: 0.9,
  /** Skin gap a crawling bud keeps from the swimmer, her and rooted satellites as it goes round them. */
  budGap: 30,
  /** It starts to turn this far before that gap. */
  budLook: 90,
  satGrow: 1,
  /** The bud's radius as a share of its satellite's, which is also what it roots at. */
  satSeed: 0.3,
  satFirst: 2,
  satStagger: 1.5,
  satReplant: 5,
  /** Swimmer growth for a satellite eaten whole, as a share of its area (before biomass and frenzy). */
  satGain: 0.35,
  /**
   * Clear water kept around a new satellite, in swimmer radii, at least satChannelMin world units: the
   * widest of these at which a spot in view exists. The last is all a dug-in one needs.
   */
  satChannel: [3, 2.6, 2.2, 1.8, 1.5, 1.2] as const,
  satChannelMin: 160,
  /** Spacing of the spots tried in the swimmer's view, and over the whole dish when his view has none, world units. */
  satGrid: [50, 100] as const,
  /** The ending: she breaks into this many chunks sharing this share of her area. */
  chunks: 7,
  chunkArea: 1,
  /** Chunks flee at this share of the swimmer's swim speed, always slower than it. */
  chunkSpeed: 0.6,
  chunkAccel: 900,
  /** They burst outward from her this fast, slowing with this drag, for chunkScatter seconds before fleeing. */
  chunkBurst: 520,
  chunkDrag: 2.2,
  chunkScatter: 0.6,
  /** Chunks keep this far apart, in their radii, steering off each other. */
  chunkSpacing: 2.6,
  /** Swimmer growth per chunk eaten, as a share of its area (before biomass and frenzy). */
  chunkGain: 0.5,
  /** Her own body's radius while it hides among the chunks. */
  hiddenR: 1,
} as const;

export type ColonyAttackKind = "streamer" | "burst" | "swarm" | "satellite";
export type ColonyAttackPhase = "warn" | "live" | "cool";

const enum ColonyState {
  Arrive,
  Fight,
  /** She has broken into chunks that flee; eating the last one ends the fight. */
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
  /** Burst patch center on her skin, as an offset from hers when the warning began. */
  ox: number;
  oy: number;
  hit: boolean;
  /** Whether a cold Streamer has left its stragglers and is pulling back. */
  spilled: boolean;
  /** How long this attack's warning lasts. */
  warn: number;
  /** When its danger began. */
  fire: number;
  /** Burst and satellite: full pop radius. */
  ring: number;
  /** Satellite: the satellite's creature id. */
  sat: number;
  /** Swarm: its front, and how many trailing cells have left her. */
  sw: SwarmPath | null;
  trail: number;
  /** Swarm: how many trailing cells follow it in all. */
  tail: number;
}

/**
 * A swarm's front: a line of big cells across the way it flies, with one gap. It leaves her rim at
 * (x0, y0) along (ux, uy), opens to full width, turns after `out` units and flies home to her rim.
 */
interface SwarmPath {
  x0: number;
  y0: number;
  ux: number;
  uy: number;
  out: number;
  speed: number;
  /** Where each big cell sits across the front, and the middle of the gap. */
  cells: ReadonlyArray<number>;
  gap: number;
  half: number;
  /** The dish radius: the part of the front beyond the wall is not there. */
  rim: number;
  /** Whether her warning was in the swimmer's view when it began. */
  seen: boolean;
  /** A front sent from past the Streamer's range that still slides with the swimmer, until it comes into his view. */
  follow: boolean;
  /** No part of the warning or the front has been in his view yet, so its pace may still change, up to `fast`. */
  hidden: boolean;
  fast: number;
  /** Half the gap's clear width. */
  open: number;
}

/** Where a swarm cell `lat` across the front is once it has flown `s` units; (hx, hy) is her rim now. */
function swarmAt(sw: SwarmPath, s: number, lat: number, hx: number, hy: number): Vec2 {
  const back = Math.max(0, s - sw.out);
  const along = Math.max(0, sw.out - Math.abs(s - sw.out));
  const k = back > 0 ? Math.min(1, back / sw.out) : 0;
  const w =
    lat * (COLONY.swarmTight + (1 - COLONY.swarmTight) * smoothstep(along / COLONY.swarmOpen));
  return {
    x: sw.x0 + (hx - sw.x0) * k + sw.ux * along - sw.uy * w,
    y: sw.y0 + (hy - sw.y0) * k + sw.uy * along + sw.ux * w,
  };
}

/** A satellite: crawling out as a bud, stopped where the swimmer threatened it, growing, resting, swelling (its attack runs), settling after a pop, or food once outgrown. */
interface Satellite {
  id: number;
  state: "crawl" | "dig" | "grow" | "rest" | "swell" | "settle" | "food";
  at: number;
  /** When its bud left her. */
  born: number;
  x: number;
  y: number;
  r: number;
  /** The spot a bud is crawling to, and its bearing; once rooted, the spot is where it stands. */
  tx: number;
  ty: number;
  dir: number;
  /** The bud's own radius while it crawls. */
  bud: number;
  tryAt: number;
  /** Fully grown, when it stops being harmless; 0 until that is settled. */
  hardAt: number;
  /** Whether the swimmer closing on a bud has been at its side all the way in; null while none is. */
  flanked: boolean | null;
}

/** A satellite for drawing: its crawling bud, or its body and how far into a swell it is. */
export interface ColonySatelliteView {
  id: number;
  state: Satellite["state"];
  x: number;
  y: number;
  r: number;
  /** Swell: share of the warning done. Dig: share of the bite window gone. */
  u: number;
  /** Crawl and dig: the bud's radius and bearing. */
  bud: number;
  dir: number;
}

interface Loose {
  id: number;
  born: number;
  homing: boolean;
  /** A swarm's trailing cell follows its gap this far behind the front, out and back, then rejoins her. */
  sw: { a: Attack; lag: number } | null;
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
  /** Burst: patch center, current ring radius and full pop radius. */
  px: number;
  py: number;
  ring: number;
  pop: number;
  /** Swarm: where its gap is across the front, from -1 to 1. */
  gap: number;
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

/** Whether a satellite is still an edible, harmless bud: on its way, or stopped and about to root. */
function isBud(s: Satellite): boolean {
  return s.state === "crawl" || s.state === "dig";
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
  /** Attacks in their warning or danger: one at a time, two in phase 3, a swelling satellite counting as one. */
  private attacks: Array<Attack> = [];
  private phase = 1;
  private sats: Array<Satellite> = [];
  /** The ending: her chunks (part ids) and when she broke; once one is left she takes its place. */
  private chunks: Array<number> = [];
  private chunkTotal = 0;
  private brokeAt = -1;
  private lastChunk = false;
  /** When each eaten satellite's replacement may be planted. */
  private replants: Array<number> = [];
  private plantAt = Number.POSITIVE_INFINITY;
  private swarmReady = Number.NEGATIVE_INFINITY;
  /** The swimmer is out of the Streamer's range. */
  private far = false;
  /** Attacks whose danger is over, going cold before they break into cells; the next warning may already run. */
  private cooling: Array<Attack> = [];
  private nextAt = Number.POSITIVE_INFINITY;
  private burstReady = Number.NEGATIVE_INFINITY;
  private patch: { aim: number; at: number } | null = null;
  private loose: Array<Loose> = [];
  private pending: {
    x: number;
    y: number;
    src: ColonyAttackKind;
    a: Attack;
    sat: number;
  } | null = null;
  private viewNow: number = COLONY.viewEntry;
  private playerR = 0;
  private readonly cue = new CueClock();
  private readonly heldAt = new Map<number, number>();
  private budget: number = COLONY.visibleBudget;
  private readonly metrics = {
    streamers: 0,
    bursts: 0,
    swarms: 0,
    swells: 0,
    planted: 0,
    satsEaten: 0,
    budsEaten: 0,
    dug: 0,
    /** Spots chosen outside the swimmer's view because it had none. */
    blind: 0,
    vetoed: 0,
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

  /** In the ending, the chunks still to eat. */
  partsLeft(): number {
    return this.chunks.length + (this.lastChunk ? 1 : 0);
  }

  totalParts(): number {
    return this.chunkTotal;
  }

  /** Whether she has broken into chunks, and the chunk creatures still out (her own body when it is the last). */
  broken(): boolean {
    return this.brokeAt >= 0;
  }

  chunkIds(): ReadonlyArray<number> {
    return this.lastChunk ? [this.id] : this.chunks;
  }

  stats(): Readonly<typeof this.metrics> {
    return this.metrics;
  }

  /** Growth per loose cell: a fixed share of her spawn area, never taken from her; a satellite pays a share of its own. */
  partGain(part?: Creature): number {
    if (part?.species.id === SPECIES.satbud.id) {
      return this.area0 * COLONY.cellGain * COLONY.budCells;
    }
    if (part && this.sats.some((s) => s.id === part.id)) {
      return part.r * part.r * COLONY.satGain;
    }
    if (part && this.chunks.includes(part.id)) {
      return part.r * part.r * COLONY.chunkGain;
    }
    return this.area0 * COLONY.cellGain;
  }

  /** A satellite still growing in, or not yet hard, cannot be touched or eaten. */
  intangible(c: Creature): boolean {
    if (c.id === this.id) {
      return this.broken() && !this.lastChunk;
    }
    return this.sats.some((s) => s.id === c.id && s.state === "grow");
  }

  /** Her phase, 1 to 3. */
  phaseNow(): number {
    return this.phase;
  }

  satelliteViews(time: number): Array<ColonySatelliteView> {
    return this.sats.map((s) => {
      const a = this.attacks.find((o) => o.kind === "satellite" && o.sat === s.id);
      const u =
        s.state === "dig"
          ? clamp01((time - s.at) / COLONY.budBite)
          : a && a.phase === "warn"
            ? clamp01((time - a.at) / a.warn)
            : s.state === "swell"
              ? 1
              : 0;
      const bud = isBud(s) ? s.bud : 0;
      return { id: s.id, state: s.state, x: s.x, y: s.y, r: s.r, u, bud, dir: s.dir };
    });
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
    const ci = this.chunks.indexOf(part.id);
    if (ci >= 0) {
      this.chunks.splice(ci, 1);
      host.emit({
        type: "partEnd",
        id: part.id,
        set: 0,
        how: "caught",
        atMs: ms(host.time - this.brokeAt),
      });
      this.takeLast(host);
      return;
    }
    const si = this.sats.findIndex((s) => s.id === part.id);
    if (si >= 0) {
      const s = this.sats[si];
      if (isBud(s)) {
        this.metrics.budsEaten++;
      } else {
        this.metrics.satsEaten++;
      }
      if (s.state !== "food" && !isBud(s)) {
        this.outgrow(host, s);
      }
      this.sats.splice(si, 1);
      this.replants.push(host.time + COLONY.satReplant);
      host.emit({
        type: "partEnd",
        id: part.id,
        set: 0,
        how: "caught",
        atMs: ms(host.time - s.at),
      });
      return;
    }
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
      this.settleSatellites(host);
      this.settle(host, c);
      for (const id of this.chunkIds()) {
        const n = host.creatureById(id);
        if (n && n.alive) {
          this.keepInside(host, n);
        }
      }
    }
  }

  /** Every satellite the swimmer has outgrown turns to food now, canceling its swell or a strike still to land. */
  private settleSatellites(host: BossHost): void {
    for (const s of this.sats) {
      const n = s.id ? host.creatureById(s.id) : undefined;
      const armed = s.state !== "food" && !isBud(s) && s.state !== "grow";
      if (armed && n && n.alive && n.r < host.edibleR) {
        this.outgrow(host, s);
      }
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
    this.settleSatellites(host);
    this.settle(host, c);
    this.budget = Math.max(COLONY.visibleBudget, reactionBudget(host.reversal));
    this.landPending(host, c);
    this.updateCue(host, c);
    this.stepLoose(host, c, dt);
    if (this.broken()) {
      this.stepChunks(host, c, dt);
    }
    if (this.attacking(host)) {
      this.stepPhase(host, c);
      this.stepAttack(host, c, dt);
    }
    this.updateView(dt);
    this.move(host, c, dt);
  }

  allowHit(c: Creature, host: BossHost): boolean {
    if (c.id !== this.id) {
      const sat = this.sats.find((o) => o.id === c.id);
      if (!sat) {
        return true;
      }
      this.settleSatellites(host);
      return c.r >= host.edibleR;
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
    return (
      id === this.id || this.loose.some((l) => l.id === id) || this.sats.some((s) => s.id === id)
    );
  }

  recue(time: number): void {
    this.cue.clear();
    this.heldAt.clear();
    void time;
  }

  stateName(): string {
    return ["arrive", "fight", "flee"][this.state];
  }

  /** Her own attack (not a satellite's) in its warning or danger, the earliest first, or null between attacks. */
  attackView(time: number): ColonyAttackView | null {
    const a = this.attacks.find((o) => o.kind !== "satellite");
    return a ? this.viewOf(a, time) : null;
  }

  /** Every attack to draw now: those going cold, then those in their warning or danger. */
  attackViews(time: number): Array<ColonyAttackView> {
    return [...this.cooling, ...this.attacks].map((a) => this.viewOf(a, time));
  }

  /** The big cells at the front of each swarm out now, for drawing; cold once it has turned for home. */
  swarmFront(time: number, c: Creature): Array<{ x: number; y: number; r: number; cold: boolean }> {
    const out: Array<{ x: number; y: number; r: number; cold: boolean }> = [];
    for (const a of [...this.cooling, ...this.attacks]) {
      if (a.kind === "swarm" && a.phase !== "warn") {
        const shapes: Array<EscapeShape> = [];
        this.swarmCells(a, time - a.fire, shapes, c);
        for (const s of shapes) {
          out.push({ x: s.x0, y: s.y0, r: s.r, cold: a.phase === "cool" });
        }
      }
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
    const pop = a.ring;
    const live = a.phase === "live";
    const tip =
      a.kind === "streamer" && a.phase !== "warn"
        ? live
          ? Math.min(a.reach, el * COLONY.streamerSpeed)
          : a.reach * (1 - back)
        : 0;
    const popT = a.kind === "satellite" ? COLONY.satPop : COLONY.burstPop;
    const ring =
      (a.kind === "burst" || a.kind === "satellite") && a.phase !== "warn"
        ? live
          ? pop * Math.min(1, el / popT)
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
      gap: a.sw ? a.sw.gap / a.sw.half : 0,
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

  /**
   * Every shape the running attacks hold or will hold before they end: what a reader of the warnings
   * knows. A swarm's big cells are given as short capsules along the stretch each covers next.
   */
  dangerShapes(time: number): Array<ColonyDanger> {
    const out: Array<ColonyDanger> = [];
    for (const a of this.attacks) {
      const key = `${a.kind}${a.t0}${a.sat}`;
      const live = a.phase === "live";
      if (a.kind === "streamer") {
        out.push({ key, live, seg: [a.x0, a.y0, a.x1, a.y1, this.hw] });
      } else if (a.kind === "swarm") {
        const el = live ? time - a.at : 0;
        const now: Array<EscapeShape> = [];
        const soon: Array<EscapeShape> = [];
        this.swarmCells(a, Math.max(el, 0.001), now);
        this.swarmCells(a, el + 0.5, soon);
        for (let i = 0; i < now.length; i++) {
          const b = soon[i] ?? now[i];
          out.push({ key: `${key}:${i}`, live, seg: [now[i].x0, now[i].y0, b.x0, b.y0, now[i].r] });
        }
      } else {
        out.push({ key, live, disc: [a.x0, a.y0, a.ring] });
      }
    }
    return out;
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
    if (a.phase === "warn") {
      return a.warn;
    }
    if (a.phase === "live") {
      return this.liveSpan(a);
    }
    return a.kind === "burst"
      ? COLONY.burstCool
      : a.kind === "satellite"
        ? COLONY.satCool
        : a.sw!.out / a.sw!.speed;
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
    if (this.broken()) {
      return;
    }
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
      this.breakApart(host, c);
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
    for (const a of this.attacks) {
      host.emit({
        type: "colonyAttack",
        id: this.attackId(c, a),
        kind: a.kind,
        phase: a.phase === "warn" ? "cancel" : "end",
        x: a.x0,
        y: a.y0,
        lead: 0,
      });
      const s = this.sats.find((o) => o.id === a.sat);
      if (s && s.state === "swell") {
        s.state = "settle";
        s.at = host.time;
      }
    }
    this.attacks.length = 0;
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
    if (p.sat) {
      const s = this.sats.find((o) => o.id === p.sat);
      if (!s || s.state === "food") {
        return;
      }
    }
    host.hurt(p.x, p.y, p.src, p.sat || c.id);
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
    this.plantAt = host.time + COLONY.satFirst;
  }

  private stepAttack(host: BossHost, c: Creature, dt: number): void {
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
    for (const a of this.attacks.slice()) {
      this.advance(host, c, a, dt);
    }
    this.stepSatellites(host, c, dt);
    if (t >= this.nextAt && this.attacks.length < this.cap()) {
      this.startAttack(host, c);
    }
  }

  /** How many attacks may run at once: one, or two in phase 3. A swelling or popping satellite counts. */
  private cap(): number {
    return this.phase >= 3 ? 2 : 1;
  }

  private attackId(c: Creature, a: Attack): number {
    return a.kind === "satellite" ? a.sat : c.id;
  }

  private advance(host: BossHost, c: Creature, a: Attack, dt: number): void {
    const t = host.time;
    if (a.sw?.hidden) {
      this.stalk(host, a, a.sw, dt);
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
        a.fire = t;
        if (a.kind === "burst") {
          this.patch = { aim: a.aim, at: t };
          this.burstReady = t + COLONY.burstCooldown;
        }
        host.emit({
          type: "colonyAttack",
          id: this.attackId(c, a),
          kind: a.kind,
          phase: "fire",
          x: a.x0,
          y: a.y0,
          lead: a.at - a.t0,
        });
      }
      return;
    }
    const span = this.phaseSpan(a);
    if (a.kind === "swarm") {
      this.releaseTrail(host, c, a, t);
    }
    this.touch(host, a, Math.min(el, span));
    if (el >= span && !(this.pending && this.pending.a === a)) {
      a.phase = "cool";
      a.at = t;
      this.attacks.splice(this.attacks.indexOf(a), 1);
      this.cooling.push(a);
      const gap = host.rng.range(COLONY.gap[0], COLONY.gap[1]);
      if (a.kind === "satellite") {
        const s = this.sats.find((o) => o.id === a.sat);
        if (s && s.state !== "food") {
          s.state = "settle";
          s.at = t;
        }
        this.nextAt = Math.max(this.nextAt, t + COLONY.gap[0]);
      } else {
        this.nextAt = t + gap;
        if (a.kind === "swarm") {
          this.swarmReady = t + COLONY.swarmCooldown;
        }
      }
      host.emit({
        type: "colonyAttack",
        id: this.attackId(c, a),
        kind: a.kind,
        phase: "end",
        x: a.x0,
        y: a.y0,
        lead: 0,
      });
    }
  }

  private touch(host: BossHost, a: Attack, el: number): void {
    if (a.hit || this.pending || (host.playerInvuln ?? 0) > 0) {
      return;
    }
    const pr = host.playerR * TUNING.capsid.damageHitboxScale;
    const px = host.playerX;
    const py = host.playerY;
    const land = (x: number, y: number): void => {
      a.hit = true;
      this.pending = { x, y, src: a.kind, a, sat: a.kind === "satellite" ? a.sat : 0 };
    };
    if (a.kind === "streamer") {
      const tip = Math.min(a.reach, el * COLONY.streamerSpeed);
      const ux = Math.cos(a.aim);
      const uy = Math.sin(a.aim);
      if (segDist(px, py, a.x0, a.y0, ux, uy, tip) < this.hw + pr) {
        const along = clamp((px - a.x0) * ux + (py - a.y0) * uy, 0, tip);
        land(a.x0 + ux * along, a.y0 + uy * along);
      }
      return;
    }
    if (a.kind === "swarm") {
      const out: Array<EscapeShape> = [];
      this.swarmCells(a, el, out);
      for (const s of out) {
        if (len(px - s.x0, py - s.y0) < s.r + pr) {
          land(s.x0, s.y0);
          return;
        }
      }
      return;
    }
    const pop = a.kind === "burst" ? COLONY.burstPop : COLONY.satPop;
    const ring = a.ring * Math.min(1, el / pop);
    if (len(px - a.x0, py - a.y0) < ring + pr) {
      land(a.x0, a.y0);
    }
  }

  /**
   * The shortest warning from which a swimmer reacting late, and turning first, still steers out of the ring
   * by the nearest way the dish wall and her body leave open, and that way out; null when no warning up to
   * the longest does.
   */
  private burstWarn(
    host: BossHost,
    c: Creature,
    sx: number,
    sy: number,
  ): { warn: number; out: readonly [number, number] } | null {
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
    if (span > COLONY.burstWarnMax) {
      return null;
    }
    return { warn: Math.max(span + 0.03, COLONY.burstWarn), out: [px + bx, py + by] };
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
    const seen = readable(host.view, host.zones, sx, sy, 0);
    this.far = gap > (this.far ? COLONY.streamerBack : COLONY.streamerFar);
    const ranged = this.far || !seen;
    const running = (k: ColonyAttackKind): boolean => this.attacks.some((a) => a.kind === k);
    const base = {
      phase: "warn" as const,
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
      fire: 0,
      ring: 0,
      sat: 0,
      sw: null,
      trail: 0,
      tail: 0,
    };
    const tries: Array<{ a: Attack; hints: ReadonlyArray<readonly [number, number]> }> = [];
    const near = seen && gap < c.r * COLONY.burstNear;
    if (near && t >= this.burstReady && !running("burst")) {
      const bw = this.burstWarn(host, c, sx, sy);
      if (bw) {
        tries.push({
          a: { ...base, kind: "burst", warn: bw.warn, ring: this.r0 * COLONY.burstRadius },
          hints: [bw.out],
        });
      }
    }
    if (
      !running("swarm") &&
      (ranged
        ? t >= this.swarmReady - COLONY.swarmCooldown + COLONY.swarmFarCooldown
        : this.phase >= 2 && t >= this.swarmReady && host.rng.next() < COLONY.swarmChance)
    ) {
      for (const { warn, path, hint } of this.swarmFronts(host, sx, sy, aim, seen)) {
        const tail = ranged ? COLONY.swarmFarTrail : COLONY.swarmTrail;
        tries.push({ a: { ...base, kind: "swarm", warn, tail, sw: path }, hints: [hint] });
      }
    }
    if (!running("streamer") && !ranged) {
      const lim = host.arenaR - this.cellR;
      const want = d - c.r + COLONY.streamerPast * this.plain;
      const reach = Math.min(
        clamp(want, COLONY.streamerReach[0], COLONY.streamerReach[1]),
        wallReach(sx, sy, aim, lim),
      );
      tries.push({
        a: {
          ...base,
          kind: "streamer",
          x1: sx + Math.cos(aim) * reach,
          y1: sy + Math.sin(aim) * reach,
          reach,
          warn: COLONY.streamerWarn,
        },
        hints: [],
      });
    }
    for (const { a, hints } of tries) {
      if (this.hidesWarning(a)) {
        continue;
      }
      if (!this.escapable(host, c, a, hints)) {
        this.metrics.vetoed++;
        continue;
      }
      this.attacks.push(a);
      this.metrics[
        a.kind === "streamer" ? "streamers" : a.kind === "burst" ? "bursts" : "swarms"
      ]++;
      this.nextAt =
        this.attacks.length < this.cap() ? t + COLONY.overlapStagger : Number.POSITIVE_INFINITY;
      host.emit({
        type: "colonyAttack",
        id: c.id,
        kind: a.kind,
        phase: "tell",
        x: a.x0,
        y: a.y0,
        lead: this.phaseSpan(a),
      });
      return;
    }
    this.nextAt = t + 0.2;
  }

  /** Whether a new warning would share her side with a running one where a Swarm's glow could hide the other. */
  private hidesWarning(a: Attack): boolean {
    return this.attacks.some(
      (o) =>
        o.kind !== "satellite" &&
        o.phase === "warn" &&
        (o.kind === "swarm" || a.kind === "swarm") &&
        Math.abs(wrapAngle(o.aim - a.aim)) < COLONY.overlapApart,
    );
  }

  /**
   * Whether the swimmer can still steer clear of everything running plus `extra`, after a late reaction.
   * A satellite growing in is a body to steer round if it will be hard before the last of them ends;
   * `hard` is one that would be hard now.
   */
  private escapable(
    host: BossHost,
    c: Creature,
    extra: Attack | null,
    hints: ReadonlyArray<readonly [number, number]>,
    hard?: Satellite,
  ): boolean {
    const all = extra ? [...this.attacks, extra] : this.attacks;
    const dangers = all.map((a) => this.dangerOf(host, a));
    let blind = 0;
    for (const a of all) {
      if (a.sw) {
        const left = a.phase === "warn" ? a.warn - (host.time - a.at) : 0;
        const flown = a.phase === "live" ? (host.time - a.fire) * a.sw.speed : 0;
        blind = Math.max(blind, this.unseen(host, a.sw, left, flown));
      }
    }
    const scale = TUNING.capsid.damageHitboxScale;
    const walls: Array<EscapeShape> = [{ x0: c.x, y0: c.y, x1: c.x, y1: c.y, r: c.r * scale }];
    const end = dangers.reduce((most, d) => Math.max(most, d.to), 0);
    for (const s of this.sats) {
      const n = s.id ? host.creatureById(s.id) : undefined;
      if (!n || !n.alive || s.state === "food" || s.state === "crawl") {
        continue;
      }
      if (s.state !== "dig" && s.state !== "grow") {
        walls.push({ x0: n.x, y0: n.y, x1: n.x, y1: n.y, r: n.r * scale });
        continue;
      }
      const grown = s.at + (s.state === "dig" ? COLONY.budBite : 0) + COLONY.satGrow;
      if (s === hard || grown - host.time < end) {
        walls.push({ x0: s.x, y0: s.y, x1: s.x, y1: s.y, r: s.r * scale });
      }
    }
    return canEscape(
      {
        x: host.playerX,
        y: host.playerY,
        vx: host.playerVX,
        vy: host.playerVY,
        hit: host.playerR * scale,
        r: host.playerR,
        top: host.playerSwimSpeed,
        arenaR: host.arenaR,
      },
      dangers,
      walls,
      {
        react: blind + COLONY.burstReact,
        spinUp: COLONY.burstSpinUp,
        turn: COLONY.burstTurn,
        margin: COLONY.burstMargin,
        step: COLONY.escapeStep,
        coast: COLONY.escapeCoast,
        coastT: COLONY.escapeCoastT,
      },
      hints,
    );
  }

  /** What one attack can still do from now on, for the escape check. */
  private dangerOf(host: BossHost, a: Attack): EscapeDanger {
    const t = host.time;
    const fireIn = a.phase === "warn" ? a.warn - (t - a.at) : -(t - a.at);
    const live = a.phase === "cool" ? 0 : this.liveSpan(a);
    const from = Math.max(0, fireIn);
    const to = Math.max(from, fireIn + live);
    if (a.kind === "streamer") {
      const ux = Math.cos(a.aim);
      const uy = Math.sin(a.aim);
      return {
        from,
        to,
        at: (tt, out) => {
          const tip = Math.min(a.reach, Math.max(0, tt - fireIn) * COLONY.streamerSpeed);
          out.push({ x0: a.x0, y0: a.y0, x1: a.x0 + ux * tip, y1: a.y0 + uy * tip, r: this.hw });
        },
      };
    }
    if (a.kind === "swarm") {
      return { from, to, at: (tt, out) => this.swarmCells(a, tt - fireIn, out) };
    }
    const pop = a.kind === "burst" ? COLONY.burstPop : COLONY.satPop;
    return {
      from,
      to,
      at: (tt, out) => {
        const r = a.ring * clamp01((tt - fireIn) / pop);
        out.push({ x0: a.x0, y0: a.y0, x1: a.x0, y1: a.y0, r });
      },
    };
  }

  private liveSpan(a: Attack): number {
    if (a.kind === "streamer") {
      return a.reach / COLONY.streamerSpeed + COLONY.streamerHold;
    }
    if (a.kind === "burst") {
      return COLONY.burstPop;
    }
    if (a.kind === "satellite") {
      return COLONY.satPop;
    }
    return a.sw!.out / a.sw!.speed;
  }

  private swarmBig(): number {
    return this.entryR * COLONY.swarmBig;
  }

  /** The big cells of a swarm's front `el` seconds after it set off, leaving out those beyond the dish wall. */
  private swarmCells(a: Attack, el: number, out: Array<EscapeShape>, c?: Creature): void {
    const sw = a.sw!;
    const big = this.swarmBig();
    const s = el * sw.speed;
    const hx = c ? c.x + a.ox : sw.x0;
    const hy = c ? c.y + a.oy : sw.y0;
    for (const lat of sw.cells) {
      const p = swarmAt(sw, s, lat, hx, hy);
      if (len(p.x, p.y) <= sw.rim) {
        out.push({ x0: p.x, y0: p.y, x1: p.x, y1: p.y, r: big });
      }
    }
  }

  /** How far back toward her along (ux, uy) the swimmer can see, to the edge of the view. */
  private sight(host: BossHost, ux: number, uy: number): number {
    const v = host.view;
    const px = host.playerX;
    const py = host.playerY;
    const x = ux > 0 ? (px - v.x) / ux : ux < 0 ? (px - v.x - v.w) / ux : Number.POSITIVE_INFINITY;
    const y = uy > 0 ? (py - v.y) / uy : uy < 0 ? (py - v.y - v.h) / uy : Number.POSITIVE_INFINITY;
    return Math.max(0, Math.min(x, y));
  }

  /** Seconds until a front that has flown `flown` units comes into his view; none if he has seen her glow. */
  private unseen(host: BossHost, sw: SwarmPath, warn: number, flown: number): number {
    if (sw.seen) {
      return 0;
    }
    const d = (host.playerX - sw.x0) * sw.ux + (host.playerY - sw.y0) * sw.uy;
    return warn + Math.max(0, d - flown - this.sight(host, sw.ux, sw.uy)) / sw.speed;
  }

  /**
   * Fronts she could send at the swimmer now, shortest warning first: each covers the spot he is on,
   * with its gap to one side, at a random place he can reach before the front does. If her glow is out of
   * his sight he starts to steer only once the front comes into view, and the front may fly slower for it.
   */
  private swarmFronts(
    host: BossHost,
    sx: number,
    sy: number,
    aim: number,
    seen: boolean,
  ): Array<{ warn: number; path: SwarmPath; hint: readonly [number, number] }> {
    const ux = Math.cos(aim);
    const uy = Math.sin(aim);
    const top = Math.max(1, host.playerSwimSpeed);
    const pr = host.playerR;
    const hit = pr * TUNING.capsid.damageHitboxScale;
    const big = this.swarmBig();
    const pitch = big * COLONY.swarmBigSpacing;
    const half = (Math.max(COLONY.viewFight, this.viewShort()) * COLONY.swarmWidth) / 2;
    const roomy = hit + Math.max(COLONY.swarmGapMin, pr * COLONY.swarmGap);
    const fits = half - roomy - big * 2 > roomy;
    const open = fits || (seen && !this.far) ? roomy : hit + COLONY.swarmGapMin;
    const d = (host.playerX - sx) * ux + (host.playerY - sy) * uy;
    const wall = wallReach(sx, sy, aim, host.arenaR - big);
    const out = this.far ? wall : Math.min(d + COLONY.swarmPast, wall);
    const near = open;
    const rim = half - open - big * 2;
    const far = Math.min(rim, Math.max(near * 1.25, rim - pitch));
    const across = -host.playerVX * uy + host.playerVY * ux;
    const found: Array<{ warn: number; path: SwarmPath; hint: readonly [number, number] }> = [];
    if (far <= near || d < COLONY.swarmOpen) {
      return found;
    }
    const plans = seen
      ? COLONY.swarmWarn.map((warn) => ({ warn, speed: top * COLONY.swarmSpeed }))
      : COLONY.swarmSlow.map((k) => ({ warn: COLONY.swarmWarn[0], speed: top * k }));
    for (const { warn, speed } of plans) {
      for (let i = 0; i < COLONY.swarmGapTries; i++) {
        const side = host.rng.next() < 0.5 ? -1 : 1;
        const gap = side * host.rng.range(near, far);
        const path: SwarmPath = {
          x0: sx,
          y0: sy,
          ux,
          uy,
          out,
          speed,
          cells: [],
          gap,
          half,
          rim: host.arenaR,
          seen,
          follow: this.far && !seen,
          hidden: !seen,
          fast: speed,
          open,
        };
        const qx = sx - uy * gap;
        const qy = sy + ux * gap;
        const along = Math.min(d, wallReach(qx, qy, aim, host.arenaR - pr));
        const flight = seen ? along : this.inSight(host, path) - (d - along);
        const free =
          (seen ? warn : 0) + (flight - big - hit) / speed - COLONY.burstReact - COLONY.burstSpinUp;
        const coast = across * COLONY.escapeCoast;
        const turn = (COLONY.burstTurn * Math.max(0, -across * side)) / top;
        const need = len(gap - coast, d - along) - (open - hit - COLONY.burstMargin);
        const hx = qx + ux * along;
        const hy = qy + uy * along;
        if (need > (free - turn) * top || len(hx, hy) > host.arenaR - pr + 1) {
          continue;
        }
        const cells: Array<number> = [];
        for (let lat = gap + open + big; lat <= half - big * 0.5; lat += pitch) {
          cells.push(lat);
        }
        for (let lat = gap - open - big; lat >= -half + big * 0.5; lat -= pitch) {
          cells.push(lat);
        }
        found.push({ warn, path: { ...path, cells }, hint: [hx, hy] });
      }
      if (found.length > 0) {
        return found;
      }
    }
    return found;
  }

  /**
   * How far a front he has not seen still has to fly once it comes into view, less the ground he covers
   * toward it himself before he can turn.
   */
  private inSight(host: BossHost, sw: SwarmPath): number {
    const d = (host.playerX - sw.x0) * sw.ux + (host.playerY - sw.y0) * sw.uy;
    const closing = Math.max(0, -(host.playerVX * sw.ux + host.playerVY * sw.uy));
    return (
      Math.min(d, this.sight(host, sw.ux, sw.uy)) -
      closing * (COLONY.burstReact + COLONY.escapeCoast)
    );
  }

  /**
   * Moves a front he cannot see yet: it slows if he needs longer in sight of it to reach the gap, and one
   * from past the Streamer's range slides sideways with him. Just before any of it comes into his view it
   * holds its pace and its line for good; it stops sliding sooner if he needs the time.
   */
  private stalk(host: BossHost, a: Attack, sw: SwarmPath, dt: number): void {
    const t = host.time;
    const live = a.phase === "live";
    const flown = live ? (t - a.fire) * sw.speed : 0;
    const top = Math.max(1, host.playerSwimSpeed);
    const hit = host.playerR * TUNING.capsid.damageHitboxScale;
    const big = this.swarmBig();
    const pad = big + (sw.fast + top * COLONY.swarmFollow) * dt * 3;
    const v = host.view;
    const near = sw.cells.some((lat) => {
      const p = swarmAt(sw, flown, lat, sw.x0, sw.y0);
      return p.x > v.x - pad && p.x < v.x + v.w + pad && p.y > v.y - pad && p.y < v.y + v.h + pad;
    });
    if (near) {
      sw.hidden = false;
      sw.follow = false;
      return;
    }
    const need = Math.max(0, Math.abs(sw.gap) - (sw.open - hit - COLONY.burstMargin));
    const time = need / top + COLONY.burstReact + COLONY.burstSpinUp;
    const slow = COLONY.swarmSlow.at(-1)! * top;
    sw.speed = clamp((this.inSight(host, sw) - big - hit) / time, Math.min(slow, sw.fast), sw.fast);
    if (live) {
      a.fire = t - flown / sw.speed;
      a.at = a.fire;
    }
    const px = host.playerX - sw.x0;
    const py = host.playerY - sw.y0;
    const d = px * sw.ux + py * sw.uy;
    if (!sw.follow || d - flown < sw.speed * (time + COLONY.escapeCoast) + big + hit) {
      sw.follow = false;
      return;
    }
    const step = top * COLONY.swarmFollow * dt;
    const lat = clamp(-px * sw.uy + py * sw.ux, -step, step);
    const x = sw.x0 - sw.uy * lat;
    const y = sw.y0 + sw.ux * lat;
    const qx = x - sw.uy * sw.gap;
    const qy = y + sw.ux * sw.gap;
    const aim = Math.atan2(sw.uy, sw.ux);
    const short = d - wallReach(qx, qy, aim, host.arenaR - host.playerR);
    if (len(qx, qy) < host.arenaR && short < need) {
      sw.x0 = x;
      sw.y0 = y;
      sw.out = wallReach(x, y, aim, host.arenaR - big);
    }
  }

  /** A swarm's small cells leave her one by one behind its gap. */
  private releaseTrail(host: BossHost, c: Creature, a: Attack, t: number): void {
    const sw = a.sw!;
    const head = (t - a.fire) * sw.speed;
    const step = this.cellR * 2 * COLONY.swarmTrailSpacing;
    while (a.trail < a.tail && head - COLONY.swarmTrailGap - a.trail * step >= 0) {
      const lag = COLONY.swarmTrailGap + a.trail * step;
      const p = swarmAt(sw, head - lag, sw.gap, sw.x0, sw.y0);
      this.spawnLoose(host, c, p.x, p.y, 0, 0, { a, lag });
      a.trail++;
    }
  }

  private stepPhase(host: BossHost, c: Creature): void {
    const span = this.rNow - this.entryR;
    if (span <= 0) {
      return;
    }
    const f = (host.playerR - this.entryR) / span;
    const want = f >= COLONY.phaseAt[1] ? 3 : f >= COLONY.phaseAt[0] ? 2 : 1;
    if (want <= this.phase) {
      return;
    }
    this.phase = want;
    this.plantAt = Math.min(this.plantAt, host.time + COLONY.satStagger);
    host.emit({
      type: "colonyPhase",
      id: c.id,
      phase: want,
      name: COLONY.phaseNames[want - 1],
    });
  }

  /** Plants, grows and arms her satellites, and starts a swell on a swimmer who comes close to one. */
  private stepSatellites(host: BossHost, c: Creature, dt: number): void {
    const t = host.time;
    const cap = COLONY.satCap[this.phase - 1];
    this.replants = this.replants.filter((at) => at > t);
    if (this.sats.length + this.replants.length < cap && t >= this.plantAt) {
      this.plant(host, c);
    }
    for (const s of this.sats) {
      const n = s.id ? host.creatureById(s.id) : undefined;
      if (!n || !n.alive) {
        continue;
      }
      if (s.state === "crawl") {
        this.crawl(host, c, s, n, dt);
        continue;
      }
      if (s.state === "dig") {
        this.budSize(host, s, n);
        if (t - s.at >= COLONY.budBite) {
          this.root(host, c, s, n, true);
        }
        continue;
      }
      if (s.state === "grow") {
        const u = clamp01((t - s.at) / COLONY.satGrow);
        n.r = s.r * (COLONY.satSeed + (1 - COLONY.satSeed) * smoothstep(u));
        if (u >= 1 && n.r < host.edibleR) {
          this.outgrow(host, s);
        } else if (u >= 1 && this.hardens(host, c, s, n)) {
          s.state = "rest";
          s.at = t;
        }
        continue;
      }
      if (s.state !== "food" && n.r < host.edibleR) {
        this.outgrow(host, s);
        continue;
      }
      if (s.state === "settle" && t - s.at >= COLONY.satSettle) {
        s.state = "rest";
        s.at = t;
      }
      if (s.state !== "rest" || t < s.tryAt) {
        continue;
      }
      const gap = len(host.playerX - n.x, host.playerY - n.y) - n.r - host.playerR;
      if (gap > n.r * COLONY.satTrigger) {
        continue;
      }
      if (
        this.attacks.length >= this.cap() ||
        this.attacks.some((a) => a.kind === "satellite") ||
        !readable(host.view, host.zones, n.x, n.y, 0)
      ) {
        s.tryAt = t + 0.1;
        continue;
      }
      const a: Attack = {
        kind: "satellite",
        phase: "warn",
        at: t,
        t0: t,
        aim: Math.atan2(host.playerY - n.y, host.playerX - n.x),
        x0: n.x,
        y0: n.y,
        x1: n.x,
        y1: n.y,
        reach: 0,
        ox: 0,
        oy: 0,
        hit: false,
        spilled: false,
        warn: COLONY.satWarn,
        fire: 0,
        ring: n.r * COLONY.satRing,
        sat: n.id,
        sw: null,
        trail: 0,
        tail: 0,
      };
      if (!this.escapable(host, c, a, [])) {
        this.metrics.vetoed++;
        s.tryAt = t + 0.1;
        continue;
      }
      s.state = "swell";
      s.at = t;
      this.attacks.push(a);
      this.metrics.swells++;
      host.emit({
        type: "colonyAttack",
        id: n.id,
        kind: "satellite",
        phase: "tell",
        x: n.x,
        y: n.y,
        lead: a.warn,
      });
    }
  }

  /** The swimmer outgrew a satellite: any swell or pop of it stops at once and it is food from now on. */
  private outgrow(host: BossHost, s: Satellite): void {
    s.state = "food";
    if (this.pending && this.pending.sat === s.id) {
      this.pending = null;
    }
    const i = this.attacks.findIndex((a) => a.kind === "satellite" && a.sat === s.id);
    if (i >= 0) {
      const a = this.attacks[i];
      this.attacks.splice(i, 1);
      host.emit({
        type: "colonyAttack",
        id: s.id,
        kind: "satellite",
        phase: a.phase === "warn" ? "cancel" : "end",
        x: a.x0,
        y: a.y0,
        lead: 0,
      });
    }
  }

  /** The size a satellite planted now would have: bigger than the swimmer and smaller than her, or 0 with no room between. */
  private satelliteSize(host: BossHost, c: Creature): number {
    const pr = host.playerR;
    const r = pr + COLONY.satShare * (c.r - pr);
    return r < pr * COLONY.satMinOver || r > c.r * COLONY.satMaxOfHer ? 0 : r;
  }

  /**
   * Whether a fully grown satellite may stop being harmless. An attack that began before it took root did
   * not count on it, so while it would shut the swimmer's way out of one it waits. If he is on top of it,
   * or about to drift into it, he then gets the time to react and swim off it, and again if an attack's
   * warning begins meanwhile.
   */
  private hardens(host: BossHost, c: Creature, s: Satellite, n: Creature): boolean {
    const t = host.time;
    if (s.hardAt === 0) {
      if (t < s.tryAt) {
        return false;
      }
      if (this.attacks.some((a) => a.t0 < s.at) && !this.escapable(host, c, null, [], s)) {
        s.tryAt = t + 0.1;
        return false;
      }
    }
    if (s.hardAt === 0 || this.attacks.some((a) => a.t0 >= s.tryAt)) {
      s.hardAt = Math.max(s.hardAt, t + this.leaveTime(host, n));
      s.tryAt = t;
    }
    return t >= s.hardAt;
  }

  /** How long a swimmer touching a body, or drifting into it if he lets go, needs to react and steer off it; 0 if he is clear of it. */
  private leaveTime(host: BossHost, n: Creature): number {
    const reach = (n.r + host.playerR) * TUNING.capsid.damageHitboxScale + COLONY.burstMargin;
    const vx = host.playerVX;
    const vy = host.playerVY;
    const speed = len(vx, vy);
    const k = speed > 0 ? 1 / speed : 0;
    const drift = speed * COLONY.escapeCoast;
    const d = segDist(n.x, n.y, host.playerX, host.playerY, vx * k, vy * k, drift);
    if (d >= reach) {
      return 0;
    }
    const ox = n.x - host.playerX;
    const oy = n.y - host.playerY;
    const inward = Math.max(0, vx * ox + vy * oy) / (len(ox, oy) || 1);
    const top = Math.max(1, host.playerSwimSpeed);
    return (
      COLONY.burstReact + COLONY.burstSpinUp + (COLONY.burstTurn * inward) / top + (reach - d) / top
    );
  }

  /** Clear water a new satellite keeps round its ring, at least. */
  private channel(host: BossHost, radii: number = COLONY.satChannel.at(-1)!): number {
    return Math.max(COLONY.satChannelMin, host.playerR * radii);
  }

  /** Whether a satellite of radius r has room at a point: clear of the wall, her and every other satellite. */
  private hasRoom(
    host: BossHost,
    c: Creature,
    x: number,
    y: number,
    r: number,
    self: Satellite | undefined,
    ch: number,
    buds: boolean,
  ): boolean {
    const ring = r * COLONY.satRing;
    return (
      len(x, y) <= host.arenaR - ring - ch &&
      len(x - c.x, y - c.y) >= c.r + ring + ch &&
      this.sats.every(
        (o) =>
          o === self ||
          (!buds && o.state === "crawl") ||
          len(x - o.tx, y - o.ty) >= ring + o.r * COLONY.satRing + ch,
      )
    );
  }

  /**
   * Whether a satellite may choose to root at a point: with room, clear of the swimmer, and `aside` clear
   * water from the line between him and her, where a Streamer and the way out of it run.
   */
  private clearSpot(
    host: BossHost,
    c: Creature,
    x: number,
    y: number,
    r: number,
    self?: Satellite,
    ch = this.channel(host),
    aside = host.playerR,
  ): boolean {
    const dx = host.playerX - c.x;
    const dy = host.playerY - c.y;
    const d = len(dx, dy) || 1;
    return (
      len(x - host.playerX, y - host.playerY) >=
        r * (COLONY.satRing + COLONY.satTrigger) + host.playerR + ch &&
      segDist(x, y, c.x, c.y, dx / d, dy / d, d) >= r * COLONY.satRing + aside &&
      this.hasRoom(host, c, x, y, r, self, ch, true)
    );
  }

  /** How far a satellite's ring at a point sticks out of the swimmer's view; 0 when all of it is in view. */
  private outOfView(v: ViewRect, x: number, y: number, m: number): number {
    return len(
      Math.max(0, v.x + m - x, x + m - v.x - v.w),
      Math.max(0, v.y + m - y, y + m - v.y - v.h),
    );
  }

  /**
   * Where a satellite should root: fully in the swimmer's view, on his side of her and to one side of the
   * line between them. Of the spots tried it is the one nearest the swimmer, or for a bud already
   * crawling the one nearest the bud. With no such spot, the clear one nearest his view. A bud that is
   * `late` takes the nearest clear one, in view or not.
   */
  private findSpot(
    host: BossHost,
    c: Creature,
    r: number,
    self?: Satellite,
    late = false,
  ): Vec2 | null {
    const v = host.view;
    const ring = r * COLONY.satRing;
    const hx = self ? self.x : host.playerX;
    const hy = self ? self.y : host.playerY;
    const scan = (
      box: ViewRect,
      step: number,
      cost: (x: number, y: number) => number,
      ok: (x: number, y: number) => boolean,
    ): Vec2 | null => {
      let best: Vec2 | null = null;
      let least = Number.POSITIVE_INFINITY;
      const x0 = box.x + host.rng.next() * step;
      const y0 = box.y + host.rng.next() * step;
      for (let x = x0; x <= box.x + box.w; x += step) {
        for (let y = y0; y <= box.y + box.h; y += step) {
          const k = cost(x, y);
          if (k < least && ok(x, y)) {
            least = k;
            best = { x, y };
          }
        }
      }
      return best;
    };
    const near = (x: number, y: number): number => len(x - hx, y - hy);
    const inner = { x: v.x + ring, y: v.y + ring, w: v.w - ring * 2, h: v.h - ring * 2 };
    const ux = host.playerX - c.x;
    const uy = host.playerY - c.y;
    for (const radii of late ? [] : COLONY.satChannel) {
      const ch = this.channel(host, radii);
      const spot = scan(
        inner,
        COLONY.satGrid[0],
        near,
        (x, y) =>
          (x - c.x) * ux + (y - c.y) * uy > 0 && this.clearSpot(host, c, x, y, r, self, ch, ch),
      );
      if (spot) {
        return spot;
      }
    }
    const R = host.arenaR;
    const ch = this.channel(host);
    return scan(
      { x: -R, y: -R, w: R * 2, h: R * 2 },
      COLONY.satGrid[1],
      (x, y) => (late ? 0 : this.outOfView(v, x, y, ring)) + near(x, y) * 0.01,
      (x, y) => this.clearSpot(host, c, x, y, r, self, ch, ch),
    );
  }

  /**
   * A bud comes away from her side, the one facing away from the swimmer, and crawls round her to a clear
   * spot, where it roots into a satellite. He can eat it on the way.
   */
  private plant(host: BossHost, c: Creature): void {
    const t = host.time;
    const r = this.satelliteSize(host, c);
    const spot = r > 0 ? this.findSpot(host, c, r) : null;
    if (!spot) {
      this.plantAt = t + 0.5;
      return;
    }
    if (this.outOfView(host.view, spot.x, spot.y, r) > 0) {
      this.metrics.blind++;
    }
    const away = Math.atan2(c.y - host.playerY, c.x - host.playerX);
    const turn = wrapAngle(Math.atan2(spot.y - c.y, spot.x - c.x) - away);
    const dir = away + clamp(turn, -COLONY.budSide, COLONY.budSide);
    const x = c.x + Math.cos(dir) * c.r;
    const y = c.y + Math.sin(dir) * c.r;
    const bud = Math.min(r * COLONY.satSeed, host.edibleR * COLONY.budEdible);
    const n = host.spawnCreature(SPECIES.satbud, x, y, bud, 0);
    n.noCull = true;
    n.parentId = c.id;
    n.heading = dir;
    this.sats.push({
      id: n.id,
      state: "crawl",
      at: t,
      born: t,
      x,
      y,
      r,
      tx: spot.x,
      ty: spot.y,
      dir,
      bud,
      tryAt: 0,
      hardAt: 0,
      flanked: null,
    });
    this.metrics.planted++;
    this.plantAt = t + COLONY.satStagger;
    host.emit({ type: "colonyPlant", id: c.id, x: spot.x, y: spot.y, r });
  }

  /** Whether the swimmer, at his speed and heading now, would reach a bud too soon: a chase or a charge head-on alarms it earlier than coming at its side. */
  private threatened(host: BossHost, s: Satellite): boolean {
    const speed = len(host.playerVX, host.playerVY);
    if (speed < 1) {
      s.flanked = null;
      return false;
    }
    const ox = s.x - host.playerX;
    const oy = s.y - host.playerY;
    const along = (ox * host.playerVX + oy * host.playerVY) / speed;
    const across = Math.abs(ox * host.playerVY - oy * host.playerVX) / speed;
    const reach = host.playerR + s.bud * COLONY.budMouth;
    const time =
      along > 0 && across < reach
        ? (along - Math.sqrt(reach * reach - across * across)) / speed
        : Number.POSITIVE_INFINITY;
    if (time >= COLONY.budNotice) {
      s.flanked = null;
      return false;
    }
    s.flanked =
      s.flanked !== false &&
      Math.abs(ox * Math.cos(s.dir) + oy * Math.sin(s.dir)) <
        len(ox, oy) * Math.sin(COLONY.budFlank);
    return time < (s.flanked ? COLONY.budCut : COLONY.budAlarm);
  }

  /** Keeps a bud small enough for the swimmer to eat. */
  private budSize(host: BossHost, s: Satellite, n: Creature): void {
    s.bud = Math.min(s.bud, host.edibleR * COLONY.budEdible);
    n.r = s.bud;
  }

  /**
   * Moves a bud toward its spot, round the swimmer, rooted satellites and her. It is harmless. It first
   * makes straight for water where a satellite has room, and goes round her out there, or close in where
   * another satellite is in its way. It turns to
   * another spot when the swimmer's view moves off its own, or when that is no longer clear as it draws
   * near. Where a satellite has room, a threat makes it stop and dig in, and so does crawling too long.
   */
  private crawl(host: BossHost, c: Creature, s: Satellite, n: Creature, dt: number): void {
    const t = host.time;
    this.budSize(host, s, n);
    const bud = s.bud;
    const r = Math.max(s.r, this.satelliteSize(host, c));
    const late = t - s.born >= COLONY.budCrawl[1];
    if (
      t - s.born >= COLONY.budCrawl[0] &&
      (late || this.outOfView(host.view, s.x, s.y, r) === 0) &&
      this.clearSpot(host, c, s.x, s.y, r, s)
    ) {
      s.tx = s.x;
      s.ty = s.y;
    } else if (
      (late || this.threatened(host, s)) &&
      this.hasRoom(host, c, s.x, s.y, r, s, this.channel(host), false)
    ) {
      s.state = "dig";
      s.at = t;
      s.r = r;
      s.tx = s.x;
      s.ty = s.y;
      this.metrics.dug++;
      host.emit({ type: "colonyDig", id: s.id, x: s.x, y: s.y, r });
      return;
    }
    if (t >= s.tryAt) {
      const lost = late ? 0 : this.outOfView(host.view, s.tx, s.ty, r);
      const near = late || len(s.tx - s.x, s.ty - s.y) < COLONY.budSpeed;
      const clear = !near || this.clearSpot(host, c, s.tx, s.ty, r, s);
      if (lost > 0 || !clear) {
        s.tryAt = t + 0.25;
        const spot = this.findSpot(host, c, r, s, late);
        if (spot && (!clear || this.outOfView(host.view, spot.x, spot.y, r) < lost)) {
          s.tx = spot.x;
          s.ty = spot.y;
        }
      }
    }
    const hx = s.x - c.x;
    const hy = s.y - c.y;
    const hd = len(hx, hy) || 1;
    const room = c.r + r * COLONY.satRing + this.channel(host);
    const step = (hd < room ? COLONY.budExit : COLONY.budSpeed) * dt;
    const dx = s.tx - s.x;
    const dy = s.ty - s.y;
    const d = len(dx, dy);
    if (d <= step) {
      if (this.clearSpot(host, c, s.tx, s.ty, r, s)) {
        s.x = s.tx;
        s.y = s.ty;
        s.r = r;
        this.root(host, c, s, n, false);
      }
      return;
    }
    let ux = dx / d;
    let uy = dy / d;
    const tight = c.r + bud + COLONY.budGap;
    const boxed = this.sats.some(
      (o) =>
        o !== s &&
        o.state !== "crawl" &&
        len(o.x - s.x, o.y - s.y) < o.r + bud + COLONY.budGap + COLONY.budLook,
    );
    const clear = Math.min(
      boxed ? tight : room + COLONY.budBerth,
      wallReach(c.x, c.y, Math.atan2(hy, hx), host.arenaR - bud) - COLONY.budGap,
    );
    const close = clamp01((clear - hd) / COLONY.budLook);
    ux += (hx / hd - ux) * close;
    uy += (hy / hd - uy) * close;
    const round = (x: number, y: number, or: number): void => {
      const ox = x - s.x;
      const oy = y - s.y;
      const od = len(ox, oy) || 1;
      const keep = or + bud + COLONY.budGap;
      const w = clamp01((keep + COLONY.budLook - od) / COLONY.budLook);
      const inward = (ux * ox + uy * oy) / od;
      if (w <= 0 || inward <= 0) {
        return;
      }
      const side = ox * uy - oy * ux >= 0 ? 1 : -1;
      const push = inward * w + Math.max(0, 1 - od / keep);
      ux += (-ox * push - oy * side * inward * w) / od;
      uy += (-oy * push + ox * side * inward * w) / od;
    };
    round(c.x, c.y, clear - bud - COLONY.budGap);
    for (const o of this.sats) {
      if (o !== s && o.state !== "crawl") {
        round(o.x, o.y, o.r);
      }
    }
    round(host.playerX, host.playerY, host.playerR);
    s.dir = Math.atan2(uy, ux);
    s.x += Math.cos(s.dir) * step;
    s.y += Math.sin(s.dir) * step;
    const lim = host.arenaR - bud;
    const out = len(s.x, s.y);
    if (out > lim) {
      s.x *= lim / out;
      s.y *= lim / out;
    }
    n.x = s.x;
    n.y = s.y;
    n.heading = s.dir;
  }

  /** The bud becomes a satellite body where it stands and starts to grow: at its spot, or where it `dug` in. */
  private root(host: BossHost, c: Creature, s: Satellite, n: Creature, dug: boolean): void {
    const m = host.spawnCreature(SPECIES.satellite, s.x, s.y, s.r * COLONY.satSeed, 0);
    m.noCull = true;
    m.parentId = c.id;
    s.id = m.id;
    s.state = "grow";
    s.at = host.time;
    host.despawn(n);
    host.emit({ type: "colonyRoot", id: s.id, x: s.x, y: s.y, r: s.r, dug });
  }

  /** The attack's danger is over: a cold Streamer leaves a few stragglers on its line as it pulls back; a Burst throws its cells. */
  private breakUp(host: BossHost, c: Creature, a: Attack): void {
    if (a.kind === "swarm" || a.kind === "satellite" || a.spilled) {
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
    sw: Loose["sw"] = null,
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
    this.loose.push({ id: n.id, born: host.time, homing: false, sw });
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
      if (l.sw) {
        const sw = l.sw.a.sw!;
        const s = (t - l.sw.a.fire) * sw.speed - l.sw.lag;
        if (s >= sw.out * 2) {
          host.emit({ type: "bossReabsorb", id: n.id, x: n.x, y: n.y });
          host.emit({ type: "partEnd", id: n.id, set: 0, how: "withdrawn", atMs: ms(t - l.born) });
          host.despawn(n);
          this.metrics.rejoined++;
          continue;
        }
        const p = swarmAt(sw, Math.max(0, s), sw.gap, c.x + l.sw.a.ox, c.y + l.sw.a.oy);
        const pl = len(p.x, p.y);
        if (pl > lim) {
          p.x *= lim / pl;
          p.y *= lim / pl;
        }
        if (dt > 0) {
          n.vx = (p.x - n.x) / dt;
          n.vy = (p.y - n.y) / dt;
        }
        n.x = p.x;
        n.y = p.y;
        if (len(n.vx, n.vy) > 1) {
          n.heading = Math.atan2(n.vy, n.vx);
        }
        this.loose[keep++] = l;
        continue;
      }
      if (!l.homing && t - l.born >= COLONY.cellDrift) {
        l.homing = true;
      }
      if (l.homing) {
        const to = this.broken() ? (this.nearestChunk(host, n.x, n.y) ?? c) : c;
        const dx = to.x - n.x;
        const dy = to.y - n.y;
        const d = len(dx, dy) || 1;
        if (d < to.r + n.r * 0.2) {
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
        const own = this.attacks.filter((a) => a.kind !== "satellite");
        accel = own.some((a) => a.kind !== "streamer") ? COLONY.burstBrake : 90;
        if (own.length === 0 && gap > COLONY.standOff) {
          tvx = (dx / d) * COLONY.pursueSpeed * haste;
          tvy = (dy / d) * COLONY.pursueSpeed * haste;
        }
        break;
      }
      case ColonyState.Flee: {
        return;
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

  /**
   * The moment the swimmer outgrows her she breaks into chunks: every attack stops, a pending hit is
   * dropped, satellites still standing or growing are food, a bud stops where it is and stays edible, and her loose cells head for the nearest chunk.
   */
  private breakApart(host: BossHost, c: Creature): void {
    const t = host.time;
    for (const s of this.sats) {
      const n = s.id ? host.creatureById(s.id) : undefined;
      if (n && n.alive && s.state === "grow") {
        n.r = s.r;
      }
      if (!isBud(s)) {
        this.outgrow(host, s);
      }
    }
    this.replants.length = 0;
    const count = COLONY.chunks;
    const r = c.r * Math.sqrt(COLONY.chunkArea / count);
    const away = Math.atan2(c.y - host.playerY, c.x - host.playerX);
    for (let i = 0; i < count; i++) {
      const a = away + (i / count) * Math.PI * 2 + host.rng.range(-0.15, 0.15);
      const off = Math.max(0, c.r - r) * 0.55;
      const n = host.spawnCreature(
        SPECIES.chunk,
        c.x + Math.cos(a) * off,
        c.y + Math.sin(a) * off,
        r,
        0,
      );
      n.noCull = true;
      n.parentId = c.id;
      n.vx = c.vx + Math.cos(a) * COLONY.chunkBurst;
      n.vy = c.vy + Math.sin(a) * COLONY.chunkBurst;
      n.heading = a;
      this.chunks.push(n.id);
    }
    this.chunkTotal = count;
    this.brokeAt = t;
    for (const l of this.loose) {
      l.sw = null;
      l.homing = true;
    }
    host.emit({ type: "colonyBreak", id: c.id, x: c.x, y: c.y, count, r });
    c.r = COLONY.hiddenR;
    c.vx = 0;
    c.vy = 0;
    this.takeLast(host);
  }

  /** With one chunk left, her own body takes its place, so eating it is eating her and ends the fight. */
  private takeLast(host: BossHost): void {
    if (this.lastChunk || this.chunks.length !== 1) {
      return;
    }
    const n = host.creatureById(this.chunks[0]);
    const c = host.creatureById(this.id);
    if (!n || !c) {
      return;
    }
    c.x = n.x;
    c.y = n.y;
    c.vx = n.vx;
    c.vy = n.vy;
    c.r = n.r;
    c.heading = n.heading;
    this.chunks.length = 0;
    this.lastChunk = true;
    host.despawn(n);
  }

  /** The chunk nearest a point: her hidden body waits at the one nearest the swimmer, and each loose cell goes home to the one nearest it. */
  private nearestChunk(host: BossHost, x: number, y: number): Creature | undefined {
    let best: Creature | undefined;
    let bd = Number.POSITIVE_INFINITY;
    for (const id of this.chunkIds()) {
      const n = host.creatureById(id);
      if (!n || !n.alive) {
        continue;
      }
      const d = len(n.x - x, n.y - y);
      if (d < bd) {
        bd = d;
        best = n;
      }
    }
    return best;
  }

  /** Chunks burst out from where she broke, then flee the swimmer, slower than it swims, inside the dish. */
  private stepChunks(host: BossHost, c: Creature, dt: number): void {
    this.chunks = this.chunks.filter((id) => host.creatureById(id)?.alive === true);
    this.takeLast(host);
    const bodies: Array<Creature> = [];
    for (const id of this.chunkIds()) {
      const n = host.creatureById(id);
      if (n && n.alive) {
        bodies.push(n);
      }
    }
    const scatter = host.time - this.brokeAt < COLONY.chunkScatter;
    const speed = host.playerSwimSpeed * COLONY.chunkSpeed;
    for (const n of bodies) {
      if (scatter) {
        const k = Math.exp(-COLONY.chunkDrag * dt);
        n.vx *= k;
        n.vy *= k;
      } else {
        const dx = n.x - host.playerX;
        const dy = n.y - host.playerY;
        const d = len(dx, dy) || 1;
        let ax = dx / d;
        let ay = dy / d;
        for (const o of bodies) {
          if (o === n) {
            continue;
          }
          const ox = n.x - o.x;
          const oy = n.y - o.y;
          const od = len(ox, oy) || 1;
          const keep = (n.r + o.r) * COLONY.chunkSpacing * 0.5;
          if (od < keep) {
            const w = (1 - od / keep) * 0.8;
            ax += (ox / od) * w;
            ay += (oy / od) * w;
          }
        }
        const al = len(ax, ay) || 1;
        const dir = this.fleeDir(host, n, ax / al, ay / al, speed, this.chunkRoom(host, n));
        const tvx = dir.x * speed * bossHaste(host);
        const tvy = dir.y * speed * bossHaste(host);
        const ddx = tvx - n.vx;
        const ddy = tvy - n.vy;
        const dl = len(ddx, ddy);
        const step = COLONY.chunkAccel * dt;
        if (dl <= step) {
          n.vx = tvx;
          n.vy = tvy;
        } else {
          n.vx += (ddx / dl) * step;
          n.vy += (ddy / dl) * step;
        }
      }
      if (n.id === this.id) {
        this.keepInside(host, n);
        continue;
      }
      n.x += n.vx * dt;
      n.y += n.vy * dt;
      this.keepInside(host, n);
      if (len(n.vx, n.vy) > 1) {
        n.heading = Math.atan2(n.vy, n.vx);
      }
    }
    if (!this.lastChunk) {
      const near = this.nearestChunk(host, host.playerX, host.playerY);
      if (near) {
        c.x = near.x;
        c.y = near.y;
      }
      c.vx = 0;
      c.vy = 0;
    }
  }

  /**
   * How far from the dish center a chunk may go: never nearer the wall than the swimmer's own radius,
   * so wherever it flees the swimmer's mouth can reach it.
   */
  private chunkRoom(host: BossHost, n: Creature): number {
    return host.arenaR - Math.max(n.r, host.playerR);
  }

  private keepInside(host: BossHost, n: Creature): void {
    const lim = this.chunkRoom(host, n);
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
  }

  private fleeDir(
    host: BossHost,
    c: Creature,
    ax: number,
    ay: number,
    speed: number,
    lim: number,
  ): Vec2 {
    const toC = len(c.x, c.y);
    const room = lim - toC;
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
  const pull = 0.3 * clamp01((d + 0.4 * br - 0.45 * short) / (0.5 * short));
  return Math.min(pull, (0.3 * short) / Math.max(1, d));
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
  devourCue: "EAT EVERY CHUNK",
  feast: true,
  create: (host, x, y) => new ColonyBoss(host, x, y),
};

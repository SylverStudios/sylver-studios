import type { SimEvent } from "../../sim/events.ts";
import type { Sim } from "../../sim/sim.ts";
import { HUNT_CHASE } from "../../sim/behaviors.ts";
import { isApex, speciesById } from "../../sim/species.ts";
import { underControl } from "../../sim/threatGate.ts";
import type { ViewZone } from "../../sim/types.ts";
import { AttackLedger } from "./attacks.ts";
import type { AttackLink } from "./attacks.ts";
import { BossTracker } from "./boss.ts";
import type { Counts, EventFields, EventName, StageSummary } from "./schema.ts";

export type Emit = <K extends EventName>(type: K, fields: EventFields[K]) => void;

/** What a hit row says about the body that struck. */
type StrikerFields = Pick<
  EventFields["hit"],
  "by" | "seenMs" | "spdBy" | "closeIn" | "closeBy" | "chasing"
>;

/** The browser's view of one frame: its raw interval and the game's own work inside it, both in ms. */
export interface FrameClock {
  rawMs: number;
  workMs: number;
  /** WebGL draw calls the frame issued. */
  draws?: number;
  /** The window had focus when the frame began. */
  focused?: boolean;
}

export type TrackedSim = Pick<
  Sim,
  | "time"
  | "phase"
  | "arenaR"
  | "stage"
  | "player"
  | "creatures"
  | "view"
  | "boss"
  | "picked"
  | "stacks"
  | "creatureById"
  | "procs"
>;

/** The stage's proc log as one telemetry row: the whole stage, then the feed phase alone. */
function procsRow(sim: TrackedSim, final: boolean): EventFields["procs"] {
  const all = sim.procs.snapshot();
  const feed = sim.procs.feedSnapshot();
  return {
    ...all,
    feedCards: feed.cards,
    feedChainRule: feed.chainRule,
    feedMeals: feed.meals,
    feedDepth: feed.depth,
    feedShadow: feed.shadow,
    final,
  };
}

/** Sim seconds between `sample` events. */
export const SAMPLE_EVERY = 3;
/** World units between the player's edge and the dish wall that count as "at the rim". */
export const RIM_BAND = 150;
/** A raw frame interval over this many ms missed a 60 Hz vsync. */
export const LATE_MS = 20;
/** Bodies whose on-screen time is kept before the dead ones are dropped. */
const SHOWN_KEEP = 256;
/** Edible bodies at least this fraction of the player's radius count as useful food. */
export const USEFUL_FOOD = 0.3;
/** Feed-band edges for stages without their own feed pace (the Dish's ladder radii). */
export const DEFAULT_EDGES: ReadonlyArray<number> = [15, 22.5, 32.5, 47.5];

interface Exposure {
  [key: string]: number;
  visMs: number;
  redMs: number;
  redBodyMs: number;
}

interface Band {
  band: number;
  t0: number;
  rIn: number;
  pipsIn: number;
  activeS: number;
  firstMeal: number | null;
  meals: number;
  gain: number;
  noFoodS: number;
  rimS: number;
  lunges: number;
  hits: number;
  input: Counts;
  seen: Map<string, Exposure>;
}

interface Frame {
  red: number;
}

function hundredths(v: number): number {
  return Math.round(v * 100) / 100;
}

function add(counts: Counts, key: string, n: number): void {
  counts[key] = (counts[key] ?? 0) + n;
}

function active(phase: string): boolean {
  return phase === "feed" || phase === "critical" || phase === "boss";
}

function inView(v: { x: number; y: number; w: number; h: number }, x: number, y: number): boolean {
  return x >= v.x && x <= v.x + v.w && y >= v.y && y <= v.y + v.h;
}

/** A body that touched the player outside a proven attack ("body" for a boss's own); projectiles and creature-less sources stay unknown. */
function contact(byId: number, src: string): string | null {
  const def = speciesById(src);
  if (byId <= 0 || def?.hazard === true) {
    return null;
  }
  return def && isApex(def) ? "body" : "contact";
}

function withCast(cast: number | undefined): { cast: number } | null {
  return cast === undefined ? null : { cast };
}

/**
 * Turns one stage of a running Sim, and the events it drains each frame, into
 * telemetry events. It only reads the sim, so it cannot change play.
 */
export class PlaytestTracker {
  private readonly emit: Emit;
  private readonly attacks: AttackLedger;
  private readonly boss: BossTracker;
  private edges: ReadonlyArray<number> = DEFAULT_EDGES;
  private band: Band | null = null;
  /** The furthest feed band reached this stage; hits, dashes and deaths report it. */
  private reached = 0;
  private spdIn = 0;
  private readonly vIn = { x: 0, y: 0 };
  private lookNo = 0;
  /** Frames since the stage began, and the last one whose view was read: a striker's streak is known only while sight is tracked. */
  private frameNo = 0;
  private lookFrame = -2;
  private readonly firstSight = new Map<string, number>();
  private readonly frameSeen = new Map<string, Frame>();
  /** Per body: its current unbroken streak on screen and clear of the thumbs, and the look that last saw it. */
  private readonly shown = new Map<number, { ms: number; at: number }>();
  private lastTime = 0;
  private nextSample = SAMPLE_EVERY;
  private frames = 0;
  private frameTime = 0;
  private lateFrames = 0;
  private rawMs = 0;
  private unfocusedFrames = 0;
  private readonly workMs: Array<number> = [];
  private draws = 0;
  private drawFrames = 0;
  private lastDash = Number.NEGATIVE_INFINITY;
  private fatalLink: AttackLink | null = null;
  private scheme = "";
  private dashFrom = "";
  private livePhase = "feed";
  private eats = 0;
  private pounces = 0;
  private dashes = 0;
  private hits = 0;
  private rimHits = 0;
  private feedS = 0;
  private bossS = 0;
  private wallS = 0;
  private rimS = 0;
  private input: Counts = {};
  private open = false;

  constructor(emit: Emit) {
    this.emit = emit;
    this.attacks = new AttackLedger(emit);
    this.boss = new BossTracker(emit);
  }

  get stageOpen(): boolean {
    return this.open;
  }

  begin(sim: TrackedSim): void {
    const p = sim.player;
    this.edges = sim.stage.feedPace?.edges ?? DEFAULT_EDGES;
    this.attacks.reset();
    this.boss.reset();
    this.fatalLink = null;
    this.shown.clear();
    this.frameNo = 0;
    this.lookFrame = -2;
    this.lateFrames = 0;
    this.rawMs = 0;
    this.unfocusedFrames = 0;
    this.workMs.length = 0;
    this.draws = 0;
    this.drawFrames = 0;
    this.firstSight.clear();
    this.lastTime = sim.time;
    this.nextSample = sim.time + SAMPLE_EVERY;
    this.frames = 0;
    this.frameTime = 0;
    this.lastDash = Number.NEGATIVE_INFINITY;
    this.livePhase = sim.phase;
    this.eats = 0;
    this.pounces = 0;
    this.dashes = 0;
    this.hits = 0;
    this.rimHits = 0;
    this.feedS = 0;
    this.bossS = 0;
    this.wallS = 0;
    this.rimS = 0;
    this.input = {};
    this.spdIn = Math.hypot(p.vx, p.vy);
    this.vIn.x = p.vx;
    this.vIn.y = p.vy;
    this.open = true;
    this.emit("stageStart", {
      index: sim.stage.index,
      arenaR: sim.arenaR,
      r: p.r,
      edges: [...this.edges],
      critical: sim.stage.criticalRadius,
      level: p.level,
      pips: p.capsid,
      maxPips: p.maxCapsid,
      mut: Object.fromEntries(sim.stacks),
    });
    this.reached = this.bandOf(p.r);
    this.band = this.newBand(sim, this.reached);
  }

  frame(
    sim: TrackedSim,
    events: ReadonlyArray<SimEvent>,
    realDt: number,
    scheme: string,
    zones: ReadonlyArray<ViewZone> = [],
    dashFrom = "",
    clock?: FrameClock,
  ): void {
    if (!this.open) {
      return;
    }
    this.dashFrom = dashFrom;
    this.frameNo++;
    const p = sim.player;
    const dt = Math.max(0, sim.time - this.lastTime);
    this.lastTime = sim.time;
    this.scheme = scheme;
    if (active(sim.phase) && p.alive) {
      const rim = this.edge(sim) <= RIM_BAND;
      if (sim.phase === "boss") {
        this.bossS += dt;
      } else {
        this.feedS += dt;
      }
      this.wallS += p.onWall ? dt : 0;
      this.rimS += rim ? dt : 0;
      add(this.input, scheme, dt);
      const band = this.band;
      if (band) {
        band.activeS += dt;
        band.rimS += rim ? dt : 0;
        add(band.input, scheme, dt);
      }
      this.look(sim, band, dt, zones);
    }
    this.attacks.frame(sim, dt, zones);
    this.boss.frame(sim, dt);
    for (const e of events) {
      this.attacks.onEvent(e, sim);
      this.boss.onEvent(e, sim);
      this.onEvent(e, sim);
    }
    if (sim.phase === "feed" && this.band && this.bandOf(p.r) > this.band.band) {
      this.reached = this.bandOf(p.r);
      this.endBand(sim, "grew");
      this.band = this.newBand(sim, this.reached);
    }
    this.frames++;
    this.frameTime += realDt;
    if (clock) {
      this.lateFrames += clock.rawMs > LATE_MS ? 1 : 0;
      this.rawMs += clock.rawMs;
      this.unfocusedFrames += clock.focused === false ? 1 : 0;
      this.workMs.push(clock.workMs);
      if (clock.draws !== undefined) {
        this.draws += clock.draws;
        this.drawFrames++;
      }
    }
    if (this.open && active(sim.phase) && sim.time >= this.nextSample) {
      while (this.nextSample <= sim.time) {
        this.nextSample += SAMPLE_EVERY;
      }
      const sample: EventFields["sample"] = {
        ...this.where(sim),
        r: p.r,
        dc: Math.hypot(p.x, p.y) / sim.arenaR,
        big: this.largerInView(sim),
        on: this.bodiesInView(sim),
        fps: this.frameTime > 0 ? this.frames / this.frameTime : 0,
        ...this.clockFields(),
      };
      if (sim.view.screen) {
        sample.zoom = hundredths(sim.view.screen.w / sim.view.w);
      }
      if (this.drawFrames > 0) {
        sample.draws = hundredths(this.draws / this.drawFrames);
      }
      this.emit("sample", sample);
      this.frames = 0;
      this.frameTime = 0;
      this.lateFrames = 0;
      this.rawMs = 0;
      this.unfocusedFrames = 0;
      this.workMs.length = 0;
      this.draws = 0;
      this.drawFrames = 0;
    }
    if (active(sim.phase)) {
      this.livePhase = sim.phase;
    }
    this.spdIn = Math.hypot(p.vx, p.vy);
    this.vIn.x = p.vx;
    this.vIn.y = p.vy;
  }

  /**
   * The striking body at contact: its unbroken uncovered streak on screen, its speed, and who
   * was closing (the player's speed toward it entering the frame, and its speed toward her).
   */
  private striker(sim: TrackedSim, e: Extract<SimEvent, { type: "hit" }>): StrikerFields {
    if (e.byId <= 0) {
      return { by: null, seenMs: null, spdBy: null, closeIn: null, closeBy: null };
    }
    const tracking = this.lookFrame >= this.frameNo - 1;
    const s = this.shown.get(e.byId);
    const shown =
      s !== undefined &&
      (s.at === this.lookNo ||
        (this.lookFrame === this.frameNo &&
          s.at === this.lookNo - 1 &&
          !sim.creatureById(e.byId)?.alive));
    let nx = e.nx;
    let ny = e.ny;
    if (nx === undefined || ny === undefined) {
      const d = Math.hypot(e.fromX - e.x, e.fromY - e.y) || 1;
      nx = (e.fromX - e.x) / d;
      ny = (e.fromY - e.y) / d;
    }
    const inVx = e.inVx ?? this.vIn.x;
    const inVy = e.inVy ?? this.vIn.y;
    const hunter = speciesById(e.bySpecies)?.behavior === "hunt";
    return {
      by: e.byId,
      seenMs: !tracking ? null : shown ? hundredths(s.ms) : 0,
      spdBy:
        e.byVx === undefined || e.byVy === undefined
          ? null
          : hundredths(Math.hypot(e.byVx, e.byVy)),
      closeIn: hundredths(inVx * nx + inVy * ny),
      closeBy:
        e.byVx === undefined || e.byVy === undefined
          ? null
          : hundredths(-(e.byVx * nx + e.byVy * ny)),
      ...(hunter && e.byMode !== undefined ? { chasing: e.byMode === HUNT_CHASE } : null),
    };
  }

  /** Whatever else was moving her as she was hit, so "pulled into another body" reads off the row. */
  private pull(
    sim: TrackedSim,
    e: Extract<SimEvent, { type: "hit" }>,
  ): Pick<EventFields["hit"], "pull" | "pullBy" | "pullAtkId" | "pullSpd" | "pullClose"> | null {
    if (e.pull === undefined) {
      return null;
    }
    const vx = e.pullVx ?? 0;
    const vy = e.pullVy ?? 0;
    const by = e.pullBy ?? null;
    return {
      pull: e.pull,
      pullBy: by,
      pullAtkId: by === null ? null : this.attacks.openBy(by, sim.time),
      pullSpd: hundredths(Math.hypot(vx, vy)),
      pullClose: hundredths(vx * (e.nx ?? 0) + vy * (e.ny ?? 0)),
    };
  }

  private clockFields(): {
    late: number;
    work: number;
    workHi: number;
    rawFps?: number;
    unfocused: number;
  } | null {
    const work = this.workMs;
    if (work.length === 0) {
      return null;
    }
    const sorted = [...work].sort((a, b) => a - b);
    return {
      late: hundredths(this.lateFrames / work.length),
      work: hundredths(work.reduce((a, b) => a + b, 0) / work.length),
      workHi: hundredths(sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95))]),
      ...(this.rawMs > 0 ? { rawFps: hundredths((1000 * work.length) / this.rawMs) } : null),
      unfocused: hundredths(this.unfocusedFrames / work.length),
    };
  }

  /** Closes the stage if nothing in the sim closed it yet (quit, page left, restart). */
  end(sim: TrackedSim, result: string): void {
    if (!this.open) {
      return;
    }
    this.endBand(sim, result);
    this.boss.end(sim, result);
    this.close(sim, result);
  }

  private onEvent(e: SimEvent, sim: TrackedSim): void {
    const p = sim.player;
    switch (e.type) {
      case "eat": {
        if (e.species === "spill" || e.byClone) {
          break;
        }
        this.eats++;
        this.pounces += e.pounce ? 1 : 0;
        const band = this.band;
        if (band) {
          band.meals++;
          band.gain += e.gain;
          band.firstMeal ??= sim.time - band.t0;
        }
        break;
      }
      case "lunge": {
        this.dashes++;
        this.lastDash = sim.time;
        if (this.band) {
          this.band.lunges++;
        }
        const dash: EventFields["dash"] = { ...this.where(sim), r: p.r, left: p.lungeCharges };
        if (this.dashFrom) {
          dash.from = this.dashFrom;
        }
        this.emit("dash", dash);
        break;
      }
      case "heldBack": {
        const band = this.band;
        if (band) {
          let ex = band.seen.get(e.species);
          if (!ex) {
            ex = { visMs: 0, redMs: 0, redBodyMs: 0 };
            band.seen.set(e.species, ex);
          }
          ex.held = (ex.held ?? 0) + 1;
        }
        break;
      }
      case "hit": {
        const src = e.bySpecies || "unknown";
        const link = this.attacks.link(e.byId, sim.time, e.arcId, e.byParent ?? e.attackId);
        this.fatalLink = e.fatal ? link : null;
        const edge = this.edge(sim);
        this.hits++;
        this.rimHits += edge <= RIM_BAND ? 1 : 0;
        if (this.band) {
          this.band.hits++;
        }
        this.boss.hit(link?.kind ?? src);
        this.emit("hit", {
          ...this.where(sim),
          src,
          atk: link?.kind ?? contact(e.byId, src),
          atkId: link?.id ?? null,
          tellS: link?.tellS ?? null,
          readMs: link?.readMs ?? null,
          ...withCast(link?.cast ?? this.attacks.castBy(e.byId)),
          ...this.striker(sim, e),
          ...this.pull(sim, e),
          r: p.r,
          spill: e.spilled,
          pips: e.capsid,
          fatal: e.fatal,
          edge,
          spdIn: this.spdIn,
          steer: Math.hypot(p.moveX, p.moveY),
          dashAgo: Number.isFinite(this.lastDash) ? sim.time - this.lastDash : null,
          left: p.lungeCharges,
          input: this.scheme,
          mut: Object.fromEntries(sim.stacks),
          ...(e.cue === undefined
            ? null
            : {
                cue: e.cue,
                creditMs: e.creditMs,
                need: e.needMs,
                visibleMs: e.visibleMs,
                railMs: e.railMs,
                inheritMs: e.inheritMs,
                reversal: e.reversalS,
              }),
        });
        break;
      }
      case "death": {
        const cause = e.killer || "unknown";
        const link = this.attacks.link(e.killerId, sim.time) ?? this.fatalLink;
        this.emit("death", {
          ...this.where(sim),
          cause,
          atk: link?.kind ?? contact(e.killerId, cause),
          atkId: link?.id ?? null,
          by: e.killerId > 0 ? e.killerId : null,
          ...withCast(link?.cast ?? this.attacks.castBy(e.killerId)),
          r: p.r,
          edge: this.edge(sim),
          killerR: e.killerR,
          input: this.scheme,
        });
        this.end(sim, "death");
        break;
      }
      case "criticalMass":
        this.endBand(sim, "critical");
        this.emit("critical", { r: p.r });
        break;
      case "bossDevour":
        this.close(sim, "clear");
        break;
      default:
        break;
    }
  }

  private newBand(sim: TrackedSim, band: number): Band {
    return {
      band,
      t0: sim.time,
      rIn: sim.player.r,
      pipsIn: sim.player.capsid,
      activeS: 0,
      firstMeal: null,
      meals: 0,
      gain: 0,
      noFoodS: 0,
      rimS: 0,
      lunges: 0,
      hits: 0,
      input: {},
      seen: new Map(),
    };
  }

  private endBand(sim: TrackedSim, end: string): void {
    const b = this.band;
    if (!b) {
      return;
    }
    this.band = null;
    const p = sim.player;
    this.emit("bandEnd", {
      band: b.band,
      end,
      t0: b.t0,
      rIn: b.rIn,
      rOut: p.r,
      activeS: b.activeS,
      firstMeal: b.firstMeal,
      meals: b.meals,
      gain: b.gain,
      noFoodS: b.noFoodS,
      rimS: b.rimS,
      lunges: b.lunges,
      hits: b.hits,
      pipsIn: b.pipsIn,
      pips: p.capsid,
      input: b.input,
      mut: Object.fromEntries(sim.stacks),
    });
    if (b.seen.size > 0) {
      this.emit("exposure", { band: b.band, species: Object.fromEntries(b.seen) });
    }
  }

  /**
   * Per active frame: each body's unbroken uncovered streak on screen (bodies under a thumb zone
   * do not count) and, inside a feed band, what the player can read by species and whether any
   * food is worth eating.
   */
  private look(
    sim: TrackedSim,
    band: Band | null,
    dt: number,
    zones: ReadonlyArray<ViewZone>,
  ): void {
    this.lookNo++;
    this.lookFrame = this.frameNo;
    const v = sim.view;
    const p = sim.player;
    const seen = this.frameSeen;
    seen.clear();
    let food = false;
    for (const c of sim.creatures) {
      if (!c.alive || !inView(v, c.x, c.y)) {
        continue;
      }
      const id = c.species.id;
      if (c.edible) {
        food ||= id !== "spill" && !c.species.hazard && c.r >= p.r * USEFUL_FOOD;
      }
      if (id === "spill" || id === sim.stage.moteSpecies) {
        continue;
      }
      if (zones.length > 0 && underControl(v, zones, c.x, c.y)) {
        continue;
      }
      const s = this.shown.get(c.id);
      if (s && s.at === this.lookNo - 1) {
        s.ms += dt * 1000;
        s.at = this.lookNo;
      } else {
        this.shown.set(c.id, { ms: dt * 1000, at: this.lookNo });
      }
      let f = seen.get(id);
      if (!f) {
        f = { red: 0 };
        seen.set(id, f);
      }
      f.red += c.edible ? 0 : 1;
    }
    if (this.shown.size > SHOWN_KEEP) {
      for (const [id, s] of this.shown) {
        if (s.at !== this.lookNo) {
          this.shown.delete(id);
        }
      }
    }
    if (!band) {
      return;
    }
    band.noFoodS += food ? 0 : dt;
    const ms = dt * 1000;
    for (const [id, f] of seen) {
      let ex = band.seen.get(id);
      if (!ex) {
        ex = { visMs: 0, redMs: 0, redBodyMs: 0 };
        band.seen.set(id, ex);
      }
      if (!this.firstSight.has(id)) {
        this.firstSight.set(id, sim.time);
        ex.first = sim.time;
      }
      ex.visMs += ms;
      ex.redMs += f.red > 0 ? ms : 0;
      ex.redBodyMs += f.red * ms;
    }
  }

  private close(sim: TrackedSim, result: string): void {
    if (!this.open) {
      return;
    }
    this.endBand(sim, result);
    this.attacks.closeAll(sim);
    this.open = false;
    this.emit("procs", procsRow(sim, true));
    this.emit("stageEnd", this.summary(sim, result));
  }

  /** Sends the open stage's summary so far (the page is being hidden and may never return). */
  part(sim: TrackedSim): void {
    if (this.open) {
      this.emit("procs", procsRow(sim, false));
      this.emit("stagePart", this.summary(sim, "open"));
    }
  }

  private summary(sim: TrackedSim, result: string): StageSummary {
    return {
      result,
      dur: sim.time,
      feedS: this.feedS,
      bossS: this.bossS,
      r: sim.player.r,
      level: sim.player.level,
      eats: this.eats,
      pounces: this.pounces,
      dashes: this.dashes,
      hits: this.hits,
      wallS: this.wallS,
      rimS: this.rimS,
      rimHits: this.rimHits,
      input: { ...this.input },
      mut: Object.fromEntries(sim.stacks),
    };
  }

  private bandOf(r: number): number {
    let band = 0;
    for (const e of this.edges) {
      if (r >= e) {
        band++;
      }
    }
    return band;
  }

  /** Where the player is; a fatal hit reports the phase it happened in, not "dead". */
  private where(sim: TrackedSim) {
    const phase = active(sim.phase) ? sim.phase : this.livePhase;
    return { phase, band: this.reached };
  }

  private edge(sim: TrackedSim): number {
    const p = sim.player;
    return Math.max(0, sim.arenaR - Math.hypot(p.x, p.y) - p.r);
  }

  private bodiesInView(sim: TrackedSim): number {
    let n = 0;
    for (const c of sim.creatures) {
      if (c.alive && inView(sim.view, c.x, c.y)) {
        n++;
      }
    }
    return n;
  }

  private largerInView(sim: TrackedSim): number {
    let n = 0;
    for (const c of sim.creatures) {
      if (c.alive && !c.edible && !c.species.hazard && inView(sim.view, c.x, c.y)) {
        n++;
      }
    }
    return n;
  }
}

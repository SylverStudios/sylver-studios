// Playtest telemetry: the versioned event schema, shared by the game client and
// tools/playtest-server.mjs (which imports this file through Node's type stripping,
// so keep it to plain constants, types and pure functions).
//
// Adding an event: add one line to EventFields below, then call
// telemetry.event("name", { ...fields }) where it happens. The server stores any
// well-formed event type without changes; tools/playtest-report.mjs only reads the
// events it knows.

export const SCHEMA_VERSION = 1;

export const PLAYTEST_PATH = "api/playtest";

export const LIMITS = {
  batchBytes: 64 * 1024,
  batchEvents: 200,
  eventBytes: 4096,
  stringChars: 160,
  arrayItems: 40,
  objectKeys: 40,
  depth: 3,
} as const;

export const ID_PATTERN = /^[A-Za-z0-9_-]{6,64}$/;
export const TYPE_PATTERN = /^[a-z][A-Za-z0-9]{1,31}$/;

export type Counts = Record<string, number>;

/** Stage phase plus feed band: band 0 runs from the start radius to the first edge. */
interface Where {
  phase: string;
  band: number;
}

export interface StageSummary {
  result: string;
  dur: number;
  feedS: number;
  bossS: number;
  r: number;
  level: number;
  eats: number;
  pounces: number;
  dashes: number;
  hits: number;
  wallS: number;
  rimS: number;
  rimHits: number;
  input: Counts;
  mut: Counts;
}

/**
 * Every event also carries `type`, `at` (ms since the page loaded), and, inside a
 * run, `run` (the run id), `stage` and `t` (sim seconds since the stage began).
 * Build, tuning, seed, attempt, save tier, viewport and input live once on the
 * session and run rows and join on `run`; `mut` is the mutation stacks.
 * Fields marked "waiting" have no sim event to read yet and stay absent until a
 * builder adds one (README, "Waiting on the sim").
 */
export interface EventFields {
  session: {
    build: string;
    tuning: string;
    bundle: string;
    who: string;
    ua: string;
    vw: number;
    vh: number;
    dpr: number;
    touch: boolean;
    input: string;
    settings: object;
    params: string;
    debug: boolean;
    bot: boolean;
    started: string;
  };
  runStart: {
    seed: number;
    tuning: string;
    strain: string;
    resistance: number;
    attempt: number;
    tier: number;
    deaths: number;
    wins: number;
    cleared: number;
    best: number;
    dna: number;
    genes: Counts;
    strains: number;
    feats: number;
    dashed: boolean;
    onboarded: boolean;
    granted: Array<string>;
    input: string;
    vw: number;
    vh: number;
    settings: object;
    debug: boolean;
    bot: boolean;
  };
  stageStart: {
    index: number;
    arenaR: number;
    r: number;
    edges: Array<number>;
    critical: number;
    level: number;
    pips: number;
    maxPips: number;
    mut: Counts;
  };
  bandEnd: {
    band: number;
    end: string;
    t0: number;
    rIn: number;
    rOut: number;
    activeS: number;
    firstMeal: number | null;
    meals: number;
    area: number;
    noFoodS: number;
    rimS: number;
    lunges: number;
    hits: number;
    pipsIn: number;
    pips: number;
    input: Counts;
    mut: Counts;
  };
  exposure: {
    band: number;
    species: Record<
      string,
      {
        visMs: number;
        redMs: number;
        redBodyMs: number;
        busyMs: number;
        first?: number;
        held?: number;
      }
    >;
    declined?: Counts; // waiting: attack-declined sim event with a reason
  };
  critical: { r: number };
  attack: {
    seq: number;
    actor: string;
    kind: string;
    start: number;
    rel: number | null;
    end: number;
    out: string;
    readMs: number;
    covMs: number;
    gap: number | null;
    target?: string; // waiting: meal or lane the attack aims at
    lock?: number; // waiting: time the aim locked
    reason?: string; // waiting: why a tell was cancelled
    routes?: number; // waiting: escape routes left open
    abandoned?: boolean; // waiting: player gave up the meal
  };
  hit: Where & {
    src: string;
    atk: string;
    seq: number;
    warn: number | null;
    need?: number; // waiting: warning the gate required (budget times measured reversal)
    reversal?: number; // waiting: the sim's measured reversal R
    origin: string;
    r: number;
    pips: number;
    fatal: boolean;
    edge: number;
    spd: number;
    steer: number;
    dashAgo: number | null;
    left: number;
    input: string;
    mut: Counts;
  };
  dash: Where & { r: number; left: number };
  death: Where & {
    cause: string;
    atk: string;
    r: number;
    edge: number;
    killerR: number;
    input: string;
  };
  draft: { kind: string; offered: Array<string>; level: number };
  reroll: { offered: Array<string> };
  banish: { id: string };
  pick: { id: string; evolution: boolean };
  bossStart: {
    boss: string;
    r: number;
    area: number;
    bossR: number;
    bossArea: number;
    roster: number;
    rosterArea: number;
  };
  bossPhase: { boss: string; name: string; ft: number };
  bossMeal: { boss: string; who: string; species: string; gain: number }; // who "boss": waiting
  bossSet: {
    boss: string;
    set: number;
    size: number;
    phase: string;
    caught: number;
    expired: number;
    left: number;
    gap: number | null;
    dur: number;
    planned?: number; // waiting: planned crossing time for the set
    crossed?: number; // waiting: actual crossing time
  };
  bossEnd: {
    boss: string;
    result: string;
    dur: number;
    flipT: number | null;
    huntS: number;
    offered: number;
    caught: number;
    missed: number;
    meals: number;
    gain: number;
    hits: Counts;
    states: Counts;
    mut: Counts;
  };
  sample: Where & { r: number; dc: number; big: number; fps: number };
  stageEnd: StageSummary;
  /** The open stage so far, sent when the page is hidden; the last one stands in if no stageEnd follows. */
  stagePart: StageSummary;
  runEnd: {
    result: string;
    score: number;
    cleared: number;
    reached: string;
    cause: string;
    dna: number;
    simS: number;
    wallClockS: number;
    mut: Counts;
  };
  page: { state: string };
}

export type EventName = keyof EventFields;

export interface EventContext {
  t: number;
  at: number;
  run: string;
  stage: string;
}

export type Json = string | number | boolean | null | Array<Json> | { [key: string]: Json };

export interface TelemetryEvent {
  [key: string]: Json;
  type: string;
  at: number;
}

export interface Batch {
  v: number;
  sid: string;
  iid: string;
  build: string;
  who: string;
  seq: number;
  events: Array<TelemetryEvent>;
}

export function round(n: number, places = 2): number | null {
  if (!Number.isFinite(n)) {
    return null;
  }
  const k = 10 ** places;
  return Math.round(n * k) / k;
}

export function clean(value: unknown, depth = 0): Json | undefined {
  if (value === null) {
    return null;
  }
  switch (typeof value) {
    case "number":
      return round(value);
    case "boolean":
      return value;
    case "string":
      return value.length > LIMITS.stringChars ? value.slice(0, LIMITS.stringChars) : value;
    case "object": {
      if (depth >= LIMITS.depth) {
        return null;
      }
      if (Array.isArray(value)) {
        return value.slice(0, LIMITS.arrayItems).map((v) => clean(v, depth + 1) ?? null);
      }
      const out: { [key: string]: Json } = {};
      let n = 0;
      for (const [k, v] of Object.entries(value)) {
        const c = clean(v, depth + 1);
        if (c === undefined) {
          continue;
        }
        if (n++ >= LIMITS.objectKeys) {
          break;
        }
        out[k.slice(0, 32)] = c;
      }
      return out;
    }
    default:
      return undefined;
  }
}

export function buildEvent<K extends EventName>(
  type: K,
  fields: EventFields[K],
  ctx: EventContext,
): TelemetryEvent {
  const body = clean(fields);
  const event: TelemetryEvent = {
    ...(body !== null && typeof body === "object" && !Array.isArray(body) ? body : null),
    type,
    at: Math.max(0, Math.round(ctx.at)),
  };
  if (ctx.run) {
    event.run = ctx.run;
  }
  if (ctx.stage) {
    event.stage = ctx.stage;
    event.t = round(ctx.t);
  }
  if (JSON.stringify(event).length <= LIMITS.eventBytes) {
    return event;
  }
  const cut: TelemetryEvent = { type, at: event.at, truncated: true };
  if (ctx.run) {
    cut.run = ctx.run;
  }
  return cut;
}

// Playtest telemetry: the versioned event schema, shared by the game client and
// tools/playtest-server.mjs (which imports this file through Node's type stripping,
// so keep it to plain constants, types and pure functions).
//
// Adding an event or a field: add it to EventFields and to EVENT_SPECS below (the
// compiler checks that the two agree), then call telemetry.event("name", {...})
// where it happens. The server rejects any event type or value the specs do not
// allow, and drops fields they do not know (see knownFields), so a client one field
// ahead of the server still lands its events; tools/playtest-report.mjs only reads
// the events it knows.

export const SCHEMA_VERSION = 1;

export const PLAYTEST_PATH = "api/playtest";
/** A tester's save, kept under their alias so it can follow them to a new address. */
export const SAVE_PATH = "api/playtest/save";
/** What the server's GET answers with; the client sends nothing to anything else. */
export const PLAYTEST_SERVICE = "gigavirus-playtest";
export const PROBE_TIMEOUT_MS = 4000;

export const LIMITS = {
  batchBytes: 64 * 1024,
  batchEvents: 200,
  eventBytes: 4096,
  stringChars: 160,
  arrayItems: 40,
  objectKeys: 40,
  depth: 3,
  saveBytes: 32 * 1024,
} as const;

export const ID_PATTERN = /^[A-Za-z0-9_-]{6,64}$/;
export const STAGE_PATTERN = /^[a-z0-9-]{1,24}$/;
/** Tester alias: letters, digits, space, dot, dash and underscore. */
export const NAME_PATTERN = /^[\w .-]{0,24}$/;
const TOKEN_PATTERN = /^[\w.:+-]{0,64}$/;
/** Free text such as a GPU name: printable ASCII only, so no markup or control characters. */
const TEXT_PATTERN = /^[\u0020-\u007e]{0,128}$/;
const KEY_PATTERN = /^[\w.:+-]{1,32}$/;
const MAX_NUMBER = 1e12;
const NESTED_KEYS = 12;

export type Counts = Record<string, number>;

/** Stage phase plus feed band: the furthest band reached, 0 from the start radius to the first edge. */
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
 * session and run rows and join on `run`; `mut` is the mutation stacks. Masses
 * are in the sim's units (radius squared). A null is "not measured", never zero.
 * Fields marked "waiting" have no sim event to read yet and stay absent until a
 * builder adds one (PLAYTEST.md, "Fields waiting on the sim").
 */
export interface EventFields {
  session: {
    build: string;
    tuning: string;
    bundle: string;
    who: string;
    /** Coarse platform and browser, such as "ios-safari"; never the user agent. */
    device: string;
    vw: number;
    vh: number;
    dpr: number;
    touch: boolean;
    input: string;
    settings: object;
    debug: boolean;
    bot: boolean;
    started: string;
    /** "all" when the session plays with ?unlock=all; absent otherwise. */
    unlock?: string;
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
    /** Agility level the run plays with: the bought level, or ?agility= when set. */
    agility: number;
    strains: number;
    feats: number;
    dashed: boolean;
    onboarded: boolean;
    granted: Array<string>;
    /** Input mode and viewport when the run started. */
    input: string;
    vw: number;
    vh: number;
    settings: object;
    debug: boolean;
    bot: boolean;
    /** "all" when the run plays with ?unlock=all; absent otherwise. */
    unlock?: string;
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
    gain: number;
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
    /** Per species: visMs, redMs, redBodyMs (thumb-covered bodies excluded), first, held. */
    species: Record<string, Counts>;
    declined?: Counts; // waiting: attack-declined sim event with its first blocker
  };
  critical: { r: number };
  attack: {
    /** Stage-local attack number; hits and deaths name it in `atkId`. */
    id: number;
    actor: string;
    /** The actor's creature id, so a hit row's `by` can be matched to it; absent for a Cortex link. */
    actorId?: number;
    /** A released hunter's chase: when it stopped chasing (or was gone); null if it still chased when the row closed. */
    stop?: number | null;
    kind: string;
    start: number;
    rel: number | null;
    end: number;
    out: string;
    /**
     * Tell time (start to release) the actor's center was on screen and clear of the
     * thumb zones, and under one; null unless a tell really ran before a release.
     */
    readMs: number | null;
    covMs: number | null;
    gap: number | null;
    target?: string; // waiting: meal or lane the attack aims at
    lock?: number; // waiting: time the aim locked
    reason?: string; // waiting: why a tell was canceled
    routes?: number; // waiting: escape routes counted by a route solver
    /** The boss's own tell number for this cast, shared by the set its miss opens. */
    cast?: number;
    /** Cortex link: where along the bolt (0 at one node, 1 at the other) the player came closest. */
    seg?: number | null;
    /** Cortex link: best outcome on a larger body it zapped: "zap", "flip" (now edible) or "eat" (eaten before the record closed). */
    bait?: string;
    /** Cortex link: a zapped larger body was chasing the player when the bolt hit it. */
    lured?: boolean;
  };
  hit: Where & {
    src: string;
    /** The attack proven to have hit: its kind, "body" for a boss's own body outside one, "contact" for any other body, null when unproven. */
    atk: string | null;
    atkId: number | null;
    tellS: number | null;
    readMs: number | null;
    /** The striking body itself (a needle, not its fan) at contact; null without a body. */
    by: number | null; // its creature id, as in an attack row's actorId
    /** The boss cast the contact belongs to: its proven attack's, else a boss body's newest cast. */
    cast?: number;
    seenMs: number | null; // its unbroken streak on screen, clear of the thumbs, ending at contact
    spdBy: number | null; // its speed
    closeIn: number | null; // the player's speed toward it entering the frame, before knockback
    closeBy: number | null; // its speed toward the player
    chasing?: boolean; // a hunter: whether it was in its chase as it touched her
    pull?: string; // something else moving her at impact: "inhale", "vortex" or "current"
    pullBy?: number | null; // the creature id behind that pull (null for a current)
    pullAtkId?: number | null; // the puller's open attack, if any (not credited with the hit)
    pullSpd?: number; // the displacement's speed on top of her own velocity
    pullClose?: number; // that displacement's speed toward the striker
    r: number;
    spill: number;
    pips: number;
    fatal: boolean;
    edge: number;
    /** Player speed entering the frame of the hit, before knockback. */
    spdIn: number;
    steer: number;
    dashAgo: number | null;
    left: number;
    input: string;
    mut: Counts;
    /** The stage gate's damage credit for a gated contact (Dish, Vein, Cortex): how long she could see it coming. */
    cue?: string; // "visible" for a body seen this approach, "edge" for edge-rail only
    creditMs?: number; // uninterrupted warning the gate credited
    need?: number; // ms of warning the gate required: max(floor, 0.55 + R), edge-only max(1.25, 0.55 + R)
    visibleMs?: number; // the body's current continuous on-screen streak
    railMs?: number; // edge-rail time inside the credited streak
    inheritMs?: number; // credit a shot took from its shooter's tell, before the shot existed
    reversal?: number; // the sim's measured reversal R, in seconds
  };
  dash: Where & { r: number; left: number; from?: string };
  death: Where & {
    cause: string;
    atk: string | null;
    atkId: number | null;
    /** The killer's creature id, as in an attack row's actorId; null without a body. */
    by: number | null;
    /** The boss cast the killing contact belongs to, as on the hit row. */
    cast?: number;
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
    mass: number;
    bossR: number;
    bossMass: number;
    /** Edible, non-hazard bodies alive at the start, and their summed r². */
    food: number;
    foodMass: number;
  };
  bossPhase: { boss: string; name: string; ft: number };
  bossMeal: { boss: string; who: string; prey: number; species: string; gain: number };
  /**
   * A Colony satellite: "plant" as its bud sets off for x, y, "root" where it took hold at its spot, "stop"
   * where the player threatened the bud and it stopped, then "dug" as it took hold there or "bite" when he
   * ate it first, "eatBud" when he ate the bud on its way, "eat" when he ate the satellite.
   */
  bossSatellite: {
    boss: string;
    what: string;
    ft: number;
    x: number;
    y: number;
    r: number;
    /** From the player's center, and the player's radius then. */
    dist: number;
    pr: number;
  };
  bossSet: {
    boss: string;
    set: number;
    size: number;
    phase: string;
    caught: number;
    expired: number;
    left: number;
    /** Mean distance from the boss's skin when each part was caught or reabsorbed. */
    settleGap: number | null;
    dur: number;
    planned?: number; // waiting: planned crossing time for the set
    crossed?: number; // waiting: actual crossing time
    /** The cast (the boss's tell number) whose clean miss opened the set. */
    cast?: number;
    /** The boss's creature id, whose parts these are. */
    by?: number;
    /** Shoulder the parts left from: 1 left of her heading, -1 right. */
    side?: number;
    /** Parts the sim's proof swimmer took, in order, before the set opened. */
    proved?: number;
    /** Seconds from the set opening to each catch, in order. */
    catchT?: Array<number>;
    /** Hits the player took while the set was open. */
    hits?: number;
    /** Closest any open part came to the boss's skin, and closest the player came, in player radii. */
    partGap?: number | null;
    swimGap?: number | null;
    /** Boss area (r²) lost and player area gained to this set's catches. */
    bossLoss?: number;
    gain?: number;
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
    /** Attacks the boss chose not to start or finish, by reason. */
    vetoes?: Counts;
    /** How each boss rush ended: hit, glance, whiff, and whiffs with no bank. */
    rushes?: Counts;
  };
  sample: Where & {
    r: number;
    dc: number;
    big: number;
    /** Live bodies of any kind whose center is in view. */
    on?: number;
    /** Device pixels per world unit. */
    zoom?: number;
    fps: number;
    /** Share of frames since the last sample whose raw interval missed a 60 Hz vsync (over 20 ms). */
    late?: number;
    /** Mean and 95th-percentile ms of the game's own frame work (step through render), from the browser's clock. */
    work?: number;
    workHi?: number;
    /** Mean WebGL draw calls per frame since the last sample. */
    draws?: number;
    /** Frames per second from the browser's frame timestamps, not the smoothed delta `fps` uses. */
    rawFps?: number;
    /** Share of frames since the last sample drawn while the window did not have focus. */
    unfocused?: number;
  };
  /**
   * Proc bookkeeping for the stage, logged and not enforced: per card (`chain`, `singularity`,
   * `spore`, `aura`, ...) its rolls, wins, launches and what blocked them; each Chain roll as the
   * proposed rule would have classified it (chainRule); meals by owner and parentage; effect hits by link depth; and shadow-cap overruns. The feed*
   * fields repeat them for the feed phase alone. final is false for a stage still open when the
   * page was hidden (a later row for the same stage supersedes it).
   */
  procs: {
    cards: Record<string, Counts>;
    chainRule: Counts;
    meals: Counts;
    depth: Counts;
    shadow: Counts;
    feedCards: Record<string, Counts>;
    feedChainRule: Counts;
    feedMeals: Counts;
    feedDepth: Counts;
    feedShadow: Counts;
    final: boolean;
  };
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
  /** The page was hidden or closed mid-run: a provisional end that any later event of the run reopens. */
  runLeft: {
    reached: string;
    score: number;
    cleared: number;
    simS: number;
    wallClockS: number;
  };
  page: { state: string };
  /**
   * The display the game draws to, sent once the first frames are timed (the session
   * row goes out before there is a renderer or a frame to time), and again with each
   * runStart and after a context restore, so one dropped post cannot lose it.
   */
  display: {
    /** The renderer Phaser runs: "webgl", "canvas" (its fallback) or "none". */
    renderer: string;
    /** The WebGL renderer: the unmasked GPU name where the browser gives it, else the masked one. */
    gl: string;
    /** The GPU vendor, unmasked the same way. */
    vendor: string;
    /** WebGL's MAX_TEXTURE_SIZE. */
    maxTex: number;
    /** The renderer is software (SwiftShader, llvmpipe, Microsoft Basic Render and the like). */
    sw: boolean;
    /** Canvas backing store in device pixels. */
    cw: number;
    ch: number;
    /**
     * Frames per second over the first 60 visible frames from the first focused frame on
     * the Title or in a run (median raw interval): the refresh rate unless drawing is
     * slower; 0 when none were timed yet.
     */
    hz: number;
  };
  /** The WebGL context was lost or restored; lost and restored count them for the session so far. */
  glContext: { state: string; lost: number; restored: number };
  /**
   * Once per session, counted from the first focused frame on the Title or in a run:
   * the first visible stretch of SLOW_WINDOW_MS whose raw frame rate stayed
   * under SLOW_FPS, with the game's own mean frame work and unfocused share over it, and
   * its longest raw frame (ms), so one stall can be told from a slow stretch.
   */
  slowDevice: { rawFps: number; work: number; unfocused: number; s: number; hitch: number };
  /**
   * A single visible frame over HITCH_MS, at most HITCH_CAP a session, counted from the first
   * focused frame on the Title or in a run: its raw interval and the game's own work in it
   * (ms), focus, the active scenes, and the tier of each card on screen when a draft is up.
   */
  hitch: {
    ms: number;
    work: number;
    focused: boolean;
    n: number;
    scenes: Array<string>;
    row: Array<string>;
  };
  /**
   * The bloom stepped down to the quarter-size blur for the rest of the page: the gameplay
   * stretch's raw frame rate and length, and the canvas backing size.
   */
  bloomStep: { rawFps: number; s: number; cw: number; ch: number };
}

export type EventName = keyof EventFields;

/** How the server checks one field. A trailing "?" also allows null. */
export type Kind =
  | "bool"
  | "num"
  | "num?"
  | "tok"
  | "tok?"
  | "name"
  | "text"
  | "toks"
  | "nums"
  | "counts"
  | "nested"
  | "settings";

type KindFor<V> = [V] extends [boolean]
  ? "bool"
  : [V] extends [number]
    ? "num"
    : [V] extends [number | null]
      ? "num?"
      : [V] extends [string]
        ? "tok" | "name" | "text"
        : [V] extends [string | null]
          ? "tok?"
          : [V] extends [ReadonlyArray<string>]
            ? "toks"
            : [V] extends [ReadonlyArray<number>]
              ? "nums"
              : [V] extends [Counts]
                ? "counts"
                : [V] extends [Record<string, Counts>]
                  ? "nested"
                  : "settings";

type Specs = {
  [K in EventName]: {
    [F in keyof EventFields[K]]-?: KindFor<Exclude<EventFields[K][F], undefined>>;
  };
};

const WHERE = { phase: "tok", band: "num" } as const;
const SUMMARY = {
  result: "tok",
  dur: "num",
  feedS: "num",
  bossS: "num",
  r: "num",
  level: "num",
  eats: "num",
  pounces: "num",
  dashes: "num",
  hits: "num",
  wallS: "num",
  rimS: "num",
  rimHits: "num",
  input: "counts",
  mut: "counts",
} as const;

/** The server-side shape of every event; anything else is rejected. */
export const EVENT_SPECS = {
  session: {
    build: "tok",
    tuning: "tok",
    bundle: "tok",
    who: "name",
    device: "tok",
    vw: "num",
    vh: "num",
    dpr: "num",
    touch: "bool",
    input: "tok",
    settings: "settings",
    debug: "bool",
    bot: "bool",
    started: "tok",
    unlock: "tok",
  },
  runStart: {
    seed: "num",
    tuning: "tok",
    strain: "tok",
    resistance: "num",
    attempt: "num",
    tier: "num",
    deaths: "num",
    wins: "num",
    cleared: "num",
    best: "num",
    dna: "num",
    genes: "counts",
    agility: "num",
    strains: "num",
    feats: "num",
    dashed: "bool",
    onboarded: "bool",
    granted: "toks",
    input: "tok",
    vw: "num",
    vh: "num",
    settings: "settings",
    debug: "bool",
    bot: "bool",
    unlock: "tok",
  },
  stageStart: {
    index: "num",
    arenaR: "num",
    r: "num",
    edges: "nums",
    critical: "num",
    level: "num",
    pips: "num",
    maxPips: "num",
    mut: "counts",
  },
  bandEnd: {
    band: "num",
    end: "tok",
    t0: "num",
    rIn: "num",
    rOut: "num",
    activeS: "num",
    firstMeal: "num?",
    meals: "num",
    gain: "num",
    noFoodS: "num",
    rimS: "num",
    lunges: "num",
    hits: "num",
    pipsIn: "num",
    pips: "num",
    input: "counts",
    mut: "counts",
  },
  exposure: { band: "num", species: "nested", declined: "counts" },
  critical: { r: "num" },
  attack: {
    id: "num",
    actor: "tok",
    actorId: "num",
    stop: "num?",
    kind: "tok",
    start: "num",
    rel: "num?",
    end: "num",
    out: "tok",
    readMs: "num?",
    covMs: "num?",
    gap: "num?",
    target: "tok",
    lock: "num",
    reason: "tok",
    routes: "num",
    cast: "num",
    seg: "num?",
    bait: "tok",
    lured: "bool",
  },
  hit: {
    ...WHERE,
    src: "tok",
    atk: "tok?",
    atkId: "num?",
    tellS: "num?",
    readMs: "num?",
    by: "num?",
    cast: "num",
    seenMs: "num?",
    spdBy: "num?",
    closeIn: "num?",
    closeBy: "num?",
    chasing: "bool",
    pull: "tok",
    pullBy: "num?",
    pullAtkId: "num?",
    pullSpd: "num",
    pullClose: "num",
    r: "num",
    spill: "num",
    pips: "num",
    fatal: "bool",
    edge: "num",
    spdIn: "num",
    steer: "num",
    dashAgo: "num?",
    left: "num",
    input: "tok",
    mut: "counts",
    cue: "tok",
    creditMs: "num",
    need: "num",
    visibleMs: "num",
    railMs: "num",
    inheritMs: "num",
    reversal: "num",
  },
  dash: { ...WHERE, r: "num", left: "num", from: "tok" },
  death: {
    ...WHERE,
    cause: "tok",
    atk: "tok?",
    atkId: "num?",
    by: "num?",
    cast: "num",
    r: "num",
    edge: "num",
    killerR: "num",
    input: "tok",
  },
  draft: { kind: "tok", offered: "toks", level: "num" },
  reroll: { offered: "toks" },
  banish: { id: "tok" },
  pick: { id: "tok", evolution: "bool" },
  bossStart: {
    boss: "tok",
    r: "num",
    mass: "num",
    bossR: "num",
    bossMass: "num",
    food: "num",
    foodMass: "num",
  },
  bossPhase: { boss: "tok", name: "tok", ft: "num" },
  bossMeal: { boss: "tok", who: "tok", prey: "num", species: "tok", gain: "num" },
  bossSatellite: {
    boss: "tok",
    what: "tok",
    ft: "num",
    x: "num",
    y: "num",
    r: "num",
    dist: "num",
    pr: "num",
  },
  bossSet: {
    boss: "tok",
    set: "num",
    size: "num",
    phase: "tok",
    caught: "num",
    expired: "num",
    left: "num",
    settleGap: "num?",
    dur: "num",
    planned: "num",
    crossed: "num",
    cast: "num",
    by: "num",
    side: "num",
    proved: "num",
    catchT: "nums",
    hits: "num",
    partGap: "num?",
    swimGap: "num?",
    bossLoss: "num",
    gain: "num",
  },
  bossEnd: {
    boss: "tok",
    result: "tok",
    dur: "num",
    flipT: "num?",
    huntS: "num",
    offered: "num",
    caught: "num",
    missed: "num",
    meals: "num",
    gain: "num",
    hits: "counts",
    states: "counts",
    mut: "counts",
    vetoes: "counts",
    rushes: "counts",
  },
  sample: {
    ...WHERE,
    r: "num",
    dc: "num",
    big: "num",
    on: "num",
    zoom: "num",
    fps: "num",
    late: "num",
    work: "num",
    workHi: "num",
    draws: "num",
    rawFps: "num",
    unfocused: "num",
  },
  procs: {
    cards: "nested",
    chainRule: "counts",
    meals: "counts",
    depth: "counts",
    shadow: "counts",
    feedCards: "nested",
    feedChainRule: "counts",
    feedMeals: "counts",
    feedDepth: "counts",
    feedShadow: "counts",
    final: "bool",
  },
  stageEnd: SUMMARY,
  stagePart: SUMMARY,
  runEnd: {
    result: "tok",
    score: "num",
    cleared: "num",
    reached: "tok",
    cause: "tok",
    dna: "num",
    simS: "num",
    wallClockS: "num",
    mut: "counts",
  },
  runLeft: {
    reached: "tok",
    score: "num",
    cleared: "num",
    simS: "num",
    wallClockS: "num",
  },
  page: { state: "tok" },
  display: {
    renderer: "tok",
    gl: "text",
    vendor: "text",
    maxTex: "num",
    sw: "bool",
    cw: "num",
    ch: "num",
    hz: "num",
  },
  glContext: { state: "tok", lost: "num", restored: "num" },
  slowDevice: { rawFps: "num", work: "num", unfocused: "num", s: "num", hitch: "num" },
  hitch: {
    ms: "num",
    work: "num",
    focused: "bool",
    n: "num",
    scenes: "toks",
    row: "toks",
  },
  bloomStep: { rawFps: "num", s: "num", cw: "num", ch: "num" },
} as const satisfies Specs;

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

/** UTF-8 length of a string, without allocating. */
export function utf8Bytes(s: string): number {
  let n = 0;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    if (c < 0x80) {
      n += 1;
    } else if (c < 0x8_00) {
      n += 2;
    } else if (c >= 0xd8_00 && c <= 0xdb_ff && i + 1 < s.length) {
      n += 4;
      i++;
    } else {
      n += 3;
    }
  }
  return n;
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
  if (utf8Bytes(JSON.stringify(event)) <= LIMITS.eventBytes) {
    return event;
  }
  const cut: TelemetryEvent = { type, at: event.at, truncated: true };
  if (ctx.run) {
    cut.run = ctx.run;
  }
  return cut;
}

function isNumber(v: unknown): v is number {
  return typeof v === "number" && Number.isFinite(v) && Math.abs(v) <= MAX_NUMBER;
}

function isToken(v: unknown): v is string {
  return typeof v === "string" && TOKEN_PATTERN.test(v);
}

interface JsonRecord {
  [key: string]: Json | undefined;
}

function isRecord(v: unknown): v is JsonRecord {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function isEventName(type: string): type is EventName {
  return Object.hasOwn(EVENT_SPECS, type);
}

function isMap(v: unknown, maxKeys: number, item: (x: unknown) => boolean): boolean {
  if (!isRecord(v)) {
    return false;
  }
  const keys = Object.keys(v);
  return keys.length <= maxKeys && keys.every((k) => KEY_PATTERN.test(k) && item(v[k]));
}

function isList(v: unknown, item: (x: unknown) => boolean): boolean {
  return Array.isArray(v) && v.length <= LIMITS.arrayItems && v.every(item);
}

function isCounts(v: unknown, maxKeys: number = LIMITS.objectKeys): boolean {
  return isMap(v, maxKeys, isNumber);
}

function isSetting(v: unknown): boolean {
  return typeof v === "boolean" || isNumber(v) || isToken(v);
}

export function validValue(kind: Kind, v: unknown): boolean {
  switch (kind) {
    case "bool":
      return typeof v === "boolean";
    case "num":
      return isNumber(v);
    case "num?":
      return v === null || isNumber(v);
    case "tok":
      return isToken(v);
    case "tok?":
      return v === null || isToken(v);
    case "name":
      return typeof v === "string" && NAME_PATTERN.test(v);
    case "text":
      return typeof v === "string" && TEXT_PATTERN.test(v);
    case "toks":
      return isList(v, isToken);
    case "nums":
      return isList(v, isNumber);
    case "counts":
      return isCounts(v);
    case "nested":
      return isMap(v, LIMITS.objectKeys, (x) => isCounts(x, NESTED_KEYS));
    case "settings":
      return isMap(v, LIMITS.objectKeys, isSetting);
    default:
      return false;
  }
}

const ENVELOPE: ReadonlySet<string> = new Set(["type", "at", "run", "stage", "t"]);

/** Why an event fails the schema, or null when it passes. The server stores only passing events. */
export function eventProblem(e: unknown): string | null {
  if (!isRecord(e)) {
    return "not an object";
  }
  const type = e.type;
  if (typeof type !== "string" || !isEventName(type)) {
    return "unknown type";
  }
  if (!isNumber(e.at) || e.at < 0) {
    return "bad at";
  }
  if (e.run !== undefined && (typeof e.run !== "string" || !ID_PATTERN.test(e.run))) {
    return "bad run";
  }
  if (e.stage !== undefined && (typeof e.stage !== "string" || !STAGE_PATTERN.test(e.stage))) {
    return "bad stage";
  }
  if (e.t !== undefined && e.t !== null && !isNumber(e.t)) {
    return "bad t";
  }
  const spec: Readonly<Record<string, Kind>> = EVENT_SPECS[type];
  const truncated = e.truncated === true;
  for (const [key, v] of Object.entries(e)) {
    if (ENVELOPE.has(key)) {
      continue;
    }
    if (key === "truncated") {
      if (v !== true) {
        return "bad truncated";
      }
      continue;
    }
    if (truncated) {
      return "truncated event with fields";
    }
    const kind = Object.hasOwn(spec, key) ? spec[key] : undefined;
    if (!kind) {
      return `unknown field ${key.slice(0, 32)}`;
    }
    if (!validValue(kind, v)) {
      return `bad ${key}`;
    }
  }
  if (utf8Bytes(JSON.stringify(e)) > LIMITS.eventBytes) {
    return "too large";
  }
  return null;
}

/** An event with the fields its spec does not know taken out, and their names. */
export interface KnownFields {
  event: unknown;
  dropped: Array<string>;
}

/**
 * The event without the fields its type's spec does not know, and the names of those
 * fields. The server checks and stores what is left, so a client that ships a new
 * field before the server learns it loses only that field, never the event.
 */
export function knownFields(e: unknown): KnownFields {
  if (!isRecord(e) || typeof e.type !== "string" || !isEventName(e.type)) {
    return { event: e, dropped: [] };
  }
  const spec: Readonly<Record<string, Kind>> = EVENT_SPECS[e.type];
  const dropped = Object.keys(e).filter(
    (key) => !ENVELOPE.has(key) && key !== "truncated" && !Object.hasOwn(spec, key),
  );
  if (dropped.length === 0) {
    return { event: e, dropped };
  }
  const event = Object.fromEntries(Object.entries(e).filter(([key]) => !dropped.includes(key)));
  return { event, dropped };
}

import { describe, expect, it, onTestFinished } from "vite-plus/test";
import { DEBUT } from "./director.ts";
import { len } from "./math.ts";
import { stepPlayerVelocity } from "./player.ts";
import { Sim } from "./sim.ts";
import { bodyRadius, SPECIES } from "./species.ts";
import { stageById } from "./stages.ts";
import { deriveStats } from "./stats.ts";
import { touchesView } from "./threatGate.ts";
import type { StageThreats, ThreatHost } from "./threatGate.ts";
import type { Creature, SimInput, ViewRect } from "./types.ts";
import { veinAttack } from "./veinBehaviors.ts";
import { VEIN_DISPATCH } from "./veinDispatch.ts";
import { veinExitClear, veinReact } from "./veinExit.ts";
import { VEIN_STEADY, VEIN_THREAT } from "./veinThreats.ts";
import type { VeinThreats } from "./veinThreats.ts";

const dt = 1 / 60;

function phone(sim: Sim): ViewRect {
  const p = sim.player;
  const w = p.r * 16;
  const h = (w * 681) / 393;
  return { x: p.x - w / 2, y: p.y - h / 2, w, h };
}

/** Steers her out to a ring 450 units from the middle and around it. */
function lap(sim: Sim): SimInput {
  const p = sim.player;
  const d = len(p.x, p.y);
  if (d < 300) {
    return { moveX: 1, moveY: 0, lunge: false };
  }
  const a = Math.atan2(p.y, p.x);
  const out = (d - 450) / 450;
  return {
    moveX: -Math.sin(a) - out * Math.cos(a),
    moveY: Math.cos(a) - out * Math.sin(a),
    lunge: false,
  };
}

function isVein(t: StageThreats | null): t is VeinThreats {
  return t !== null && "dispatch" in t && "lanes" in t;
}

function threats(sim: Sim): VeinThreats {
  const t = sim.stageThreats;
  if (!isVein(t)) {
    throw new TypeError("not the Vein");
  }
  return t;
}

/** A Vein run at radius `r` (seed `seed`), its threats of `ids` already introduced and the arena cleared. */
function veinAt(r: number, ids: ReadonlyArray<string>, seed = 7): Sim {
  const sim = new Sim({ seed, stageId: "vein" });
  sim.graceEnabled = false;
  sim.godMode = true;
  sim.setPlayerRadius(r);
  for (const id of ids) {
    sim.clearCreatures();
    sim.player.x = 450;
    sim.player.y = 0;
    sim.setView(phone(sim));
    const v = sim.view;
    sim.debugSpawn(id, v.x + v.w * 0.5, v.y + v.h * 0.2, r * 1.25);
    let shown = false;
    for (let i = 0; i < 8 * 60 && !shown; i++) {
      sim.step(dt, { moveX: 0, moveY: 0, lunge: false });
      shown = sim.drainEvents().some((e) => e.type === "threatDebut" && e.species === id);
    }
  }
  sim.clearCreatures();
  sim.player.x = 450;
  sim.player.y = 0;
  sim.setView(phone(sim));
  sim.drainEvents();
  return sim;
}

interface Sent {
  quiet: number;
  ahead: number;
  hidden: boolean;
  red: boolean;
  told: boolean;
}

/** Every dispatch over `seconds` of laps: how long it had been quiet, where its hunter stood, and whether it told. */
function dispatches(sim: Sim, seconds: number): Array<Sent> {
  const d = threats(sim).dispatch;
  const sent: Array<Sent & { id: number; at: number }> = [];
  let busyAt = sim.time;
  let last = 0;
  for (let i = 0; i < seconds * 60; i++) {
    sim.setView(phone(sim));
    sim.step(dt, lap(sim));
    const events = sim.drainEvents();
    for (const e of events) {
      if (e.type === "enemyWindup") {
        const s = sent.find((x) => x.id === e.id && sim.time - x.at < VEIN_DISPATCH.giveUp + 0.5);
        if (s) {
          s.told = true;
        }
      }
    }
    if (d.hunterId !== 0 && d.hunterId !== last) {
      const c = sim.creatures.find((x) => x.id === d.hunterId)!;
      const p = sim.player;
      const sp = len(p.vx, p.vy) || 1;
      sent.push({
        id: c.id,
        at: sim.time,
        quiet: sim.time - busyAt,
        ahead: ((c.x - p.x) * p.vx + (c.y - p.y) * p.vy) / sp,
        hidden: !touchesView(sim.view, c.x, c.y, c.r),
        red: c.r >= sim.edibleRadius() * VEIN_DISPATCH.red,
        told: false,
      });
    }
    last = d.hunterId;
    const busy = sim.creatures.some(
      (c) => c.alive && (c.telegraph > 0 || (c.species.id === "antibody" && c.parentId !== 0)),
    );
    if (busy) {
      busyAt = sim.time;
    }
  }
  return sent;
}

/** Runs `f` with every lane counted steady: for dispatch timing, apart from the lock hold. */
function steadyLanes<T>(f: () => T): T {
  const swing = VEIN_STEADY.swing;
  VEIN_STEADY.swing = Number.POSITIVE_INFINITY;
  try {
    return f();
  } finally {
    VEIN_STEADY.swing = swing;
  }
}

/** Runs `f` at a fixed Vein feed growth scale, for scenes built around how long she stays a size. */
function veinGrowth<T>(scale: number, f: () => T): T {
  const stage = stageById("vein");
  const was = stage.feedGrowthScale;
  stage.feedGrowthScale = scale;
  try {
    return f();
  } finally {
    stage.feedGrowthScale = was;
  }
}

const NATIVE_MAX = bodyRadius(SPECIES.bcell) * 1.25;

interface Kept {
  /** Frames with more oversized red B-cells than the keeper count, or one that is not a keeper. */
  over: number;
  /** Frames with a keeper oversized and red to her. */
  kept: number;
  /** Distinct keepers over the run. */
  keepers: number;
}

/** Runs `seconds` with her radius set to `radius(t)` each frame, counting oversized red B-cells against the keeper. */
function keepRun(
  sim: Sim,
  seconds: number,
  radius: (t: number) => number,
  steer: (sim: Sim, t: number) => SimInput,
): Kept {
  const d = threats(sim).dispatch;
  const keepers = new Set<number>();
  let over = 0;
  let kept = 0;
  for (let i = 0; i < seconds * 60; i++) {
    const t = i / 60;
    sim.setPlayerRadius(radius(t));
    sim.setView(phone(sim));
    sim.step(dt, steer(sim, t));
    sim.drainEvents();
    const er = sim.edibleRadius();
    const big = sim.creatures.filter(
      (c) => c.alive && c.species.id === "bcell" && c.r > NATIVE_MAX + 1e-6 && c.r >= er,
    );
    if (big.length > VEIN_DISPATCH.keep.count || big.some((c) => !d.keeperIds.includes(c.id))) {
      over++;
    }
    if (big.length > 0) {
      kept++;
    }
    for (const id of d.keeperIds) {
      keepers.add(id);
    }
  }
  return { over, kept, keepers: keepers.size };
}

/** Her edible radius in the seed-129 arrival as it staged second and third keepers on the old dispatch. */
const seed129 = (t: number) => (t < 9.5 ? 51.9 : t < 12.9 ? 54.56 : 57.91);

const ramp = (from: number, to: number, seconds: number) => (t: number) =>
  from + (to - from) * Math.min(1, t / seconds);

/** Sends over 24 s of laps at radius `r` with an ambient attack always in play, each as seconds since dispatch's own last attack. */
function ambientSends(r: number): Array<number> {
  const sim = veinAt(r, ["bcell", "monocyte"]);
  const d = threats(sim).dispatch;
  const sends: Array<number> = [];
  let own = Number.NEGATIVE_INFINITY;
  let hunter = 0;
  for (let i = 0; i < 24 * 60; i++) {
    sim.setPlayerRadius(r);
    sim.setView(phone(sim));
    sim.step(dt, lap(sim));
    sim.drainEvents();
    d.update(sim.threatHost(), true, new Set());
    if (d.hunterId !== 0 && d.hunterId !== hunter) {
      sends.push(sim.time - own);
    }
    hunter = d.hunterId || hunter;
    const mine = new Set([...d.keeperIds, hunter]);
    if (sim.creatures.some((c) => c.alive && mine.has(c.id) && c.telegraph > 0)) {
      own = sim.time;
    }
  }
  return sends;
}

interface LockRepro {
  time: number;
  arenaR: number;
  edibleR: number;
  topSpeed: number;
  baseTop: number;
  creatureSpeed: number;
  player: ThreatHost["player"];
  stats: { topSpeedMult: number; accelMult: number; gripMult: number };
  creatures: ReadonlyArray<{ sp: string } & Partial<Creature>>;
  lock: number;
  tells: ReadonlyArray<readonly [number, number]>;
  groups?: ReadonlyArray<readonly [number, { start: number; firedAt?: number }]>;
}

/**
 * The state as dispatch's own B-cell locked on the RJ-touch board (393×681, touch), every
 * body red to her or in flight: crosswise seed 293 lane 37 (937 locks, 1011 began two frames
 * before) and held seed 521 lane 9 (370 locks, 348 began one frame before).
 */
const LOCK_REPROS = {
  seed293: {
    time: 276.9500000000768,
    arenaR: 1000,
    edibleR: 59.30980645432837,
    topSpeed: 474.6237402499087,
    baseTop: 382.76108084670057,
    creatureSpeed: 1,
    player: {
      x: -645.9957403998942,
      y: -348.5502579417141,
      vx: -232.9365403263154,
      vy: 368.80796132694786,
      r: 54.91648745771145,
      lunge: 0,
      dash: true,
      flowX: 0,
      flowY: 0,
      alive: true,
    },
    stats: { topSpeedMult: 1.24, accelMult: 1.6, gripMult: 1.6 },
    creatures: [
      {
        sp: "monocyte",
        id: 301,
        alive: true,
        x: -256.70158052985056,
        y: -879.349423888814,
        vx: -18.307683701349053,
        vy: 5.084672476353063,
        r: 68.75,
        heading: 2.9835638078165005,
        mode: 0,
        timer: 0.48273214527087493,
        timer2: -188.01666666670843,
        telegraph: 0,
        telegraphKind: 0,
        turn: 0,
        alert: 0,
        shotLife: 0,
        lifetime: Number.POSITIVE_INFINITY,
        tx: -394.9834531952287,
        ty: 376.9980123520565,
        age: 188.01666666670843,
        wallTimer: 0,
        parentId: 0,
        spawnR: 68.75,
        edible: false,
        stun: 0,
      },
      {
        sp: "bcell",
        id: 937,
        alive: true,
        x: -832.319182399718,
        y: -392.4869598246822,
        vx: 3.8003310236164207,
        vy: -0.18917057125268238,
        r: 67.31199123508063,
        heading: 1.2060930646922308,
        mode: 2,
        timer: 0.39999999999999886,
        timer2: -1.2588194975809908,
        telegraph: 0.4166666666666655,
        telegraphKind: 22,
        turn: 1,
        alert: 0.39999999999999886,
        shotLife: 1.55,
        lifetime: Number.POSITIVE_INFINITY,
        tx: 609.2306000425667,
        ty: -89.40690705447471,
        age: 32.633333333332764,
        wallTimer: 0,
        parentId: 0,
        spawnR: 67.31199123508063,
        edible: false,
        stun: 0,
      },
      {
        sp: "monocyte",
        id: 1008,
        alive: true,
        x: 8.309085604378252,
        y: -16.30809117374884,
        vx: -29.97885042345917,
        vy: -6.5453907755,
        r: 62.890764914462295,
        heading: -2.8737020880330344,
        mode: 0,
        timer: 5.628136029777385,
        timer2: -23.649999999999938,
        telegraph: 0,
        telegraphKind: 0,
        turn: 0,
        alert: 0,
        shotLife: 0,
        lifetime: Number.POSITIVE_INFINITY,
        tx: -318.81556907073065,
        ty: 66.47157607664937,
        age: 23.649999999999938,
        wallTimer: 0,
        parentId: 0,
        spawnR: 62.890764914462295,
        edible: false,
        stun: 0,
      },
      {
        sp: "bcell",
        id: 1011,
        alive: true,
        x: -288.8431952150932,
        y: -866.1831839048756,
        vx: -52.90947132222633,
        vy: -5.922428962868595,
        r: 63.02437754368229,
        heading: 2.16195966488908,
        mode: 2,
        timer: 0.8833333333333333,
        timer2: -0.7666666666666676,
        telegraph: 0.8833333333333333,
        telegraphKind: 22,
        turn: -1,
        alert: 0.8833333333333333,
        shotLife: 1.55,
        lifetime: Number.POSITIVE_INFINITY,
        tx: -466.23126317107517,
        ty: -68.87598230479176,
        age: 22.500000000000004,
        wallTimer: 0,
        parentId: 0,
        spawnR: 63.02437754368229,
        edible: false,
        stun: 0,
      },
      {
        sp: "monocyte",
        id: 1039,
        alive: true,
        x: -707.2167211790555,
        y: 51.51830924280455,
        vx: 29.796960101723037,
        vy: -3.4844179853062167,
        r: 68.75,
        heading: 1.3003762426877294,
        mode: 0,
        timer: 0.9076785518476271,
        timer2: -10.000000000000076,
        telegraph: 0,
        telegraphKind: 0,
        turn: 0,
        alert: 0,
        shotLife: 0,
        lifetime: Number.POSITIVE_INFINITY,
        tx: 561.8489289754834,
        ty: -269.5346783174564,
        age: 10.000000000000076,
        wallTimer: 0,
        parentId: 0,
        spawnR: 68.75,
        edible: false,
        stun: 0,
      },
      {
        sp: "monocyte",
        id: 1058,
        alive: true,
        x: -517.483970511563,
        y: 331.2554117777073,
        vx: 26.04014952405274,
        vy: 1.17394145760786,
        r: 64.30707781994715,
        heading: 0.9943255077395821,
        mode: 0,
        timer: 9.612025658475655,
        timer2: -5.449999999999986,
        telegraph: 0,
        telegraphKind: 0,
        turn: 0,
        alert: 0,
        shotLife: 0,
        lifetime: Number.POSITIVE_INFINITY,
        tx: -143.34960445467743,
        ty: 651.3232533912288,
        age: 5.449999999999986,
        wallTimer: 0,
        parentId: 0,
        spawnR: 64.30707781994715,
        edible: false,
        stun: 0,
      },
    ],
    lock: 937,
    tells: [
      [937, 276.45000000007724],
      [1011, 276.9166666667435],
    ],
  },
  seed521: {
    time: 98.19999999999571,
    arenaR: 1000,
    edibleR: 53.32709715670191,
    topSpeed: 512.2141083394529,
    baseTop: 376.62802083783305,
    creatureSpeed: 1,
    player: {
      x: 776.1306406245658,
      y: -345.82164058246894,
      vx: 173.28424692405275,
      vy: 482.0123053926576,
      r: 53.32709715670191,
      lunge: 0,
      dash: true,
      flowX: 0,
      flowY: 0,
      alive: true,
    },
    stats: { topSpeedMult: 1.3599999999999999, accelMult: 1.6, gripMult: 1.6 },
    creatures: [
      {
        sp: "monocyte",
        id: 206,
        alive: true,
        x: -495.21487133431725,
        y: -771.708223442533,
        vx: -15.68543364364727,
        vy: 10.742670005033705,
        r: 68.7184104748885,
        heading: 2.379711337526736,
        mode: 0,
        timer: 4.321224340640973,
        timer2: -45.983333333332006,
        telegraph: 0,
        telegraphKind: 0,
        turn: 0,
        alert: 0,
        shotLife: 0,
        lifetime: Number.POSITIVE_INFINITY,
        tx: 651.2884854570151,
        ty: 451.2578533994252,
        age: 45.983333333332006,
        wallTimer: 0,
        parentId: 0,
        spawnR: 68.7184104748885,
        edible: false,
        stun: 0,
      },
      {
        sp: "monocyte",
        id: 208,
        alive: true,
        x: -73.55840198338699,
        y: 77.72068875495687,
        vx: -15.49902922434137,
        vy: -3.8663222649710374,
        r: 68.38371112162713,
        heading: 0.6613468932560352,
        mode: 0,
        timer: 11.59424863910913,
        timer2: -45.14999999999872,
        telegraph: 0,
        telegraphKind: 0,
        turn: 0,
        alert: 0,
        shotLife: 0,
        lifetime: Number.POSITIVE_INFINITY,
        tx: -532.2985286309898,
        ty: 151.11906977794425,
        age: 45.14999999999872,
        wallTimer: 0,
        parentId: 0,
        spawnR: 68.38371112162713,
        edible: false,
        stun: 0,
      },
      {
        sp: "bcell",
        id: 348,
        alive: true,
        x: 857.4416527416065,
        y: -43.343013472421575,
        vx: -26.513614590636543,
        vy: 71.79677996543501,
        r: 57.71108284820949,
        heading: -1.7414756045802016,
        mode: 2,
        timer: 0.8833333333333333,
        timer2: -0.9333333333333346,
        telegraph: 0.8833333333333333,
        telegraphKind: 22,
        turn: 1,
        alert: 0.8833333333333333,
        shotLife: 1.55,
        lifetime: Number.POSITIVE_INFINITY,
        tx: -29.344933590176975,
        ty: 441.38461978077646,
        age: 7.399999999999979,
        wallTimer: 0,
        parentId: 0,
        spawnR: 57.71108284820949,
        edible: false,
        stun: 0,
      },
      {
        sp: "bcell",
        id: 370,
        alive: true,
        x: 474.83951197431526,
        y: -438.88599552088607,
        vx: -0.26637477911962254,
        vy: -3.7957009723025443,
        r: 59.408276932677374,
        heading: 0.8979587117609491,
        mode: 2,
        timer: 0.39999999999999886,
        timer2: -1.733333333333332,
        telegraph: 0.4166666666666655,
        telegraphKind: 22,
        turn: 1,
        alert: 0.39999999999999886,
        shotLife: 1.55,
        lifetime: Number.POSITIVE_INFINITY,
        tx: -395.0672586443505,
        ty: -264.8703688988351,
        age: 1.733333333333332,
        wallTimer: 0,
        parentId: 0,
        spawnR: 59.408276932677374,
        edible: false,
        stun: 0,
      },
      {
        sp: "monocyte",
        id: 378,
        alive: true,
        x: 207.22020096686956,
        y: -650.8712675980564,
        vx: -9.214628605946183,
        vy: -4.8721976022341345,
        r: 67.60335217032552,
        heading: -1.6080495416000449,
        mode: 0,
        timer: 12.56889591145636,
        timer2: -1.2166666666666672,
        telegraph: 0,
        telegraphKind: 0,
        turn: 0,
        alert: 0,
        shotLife: 0,
        lifetime: Number.POSITIVE_INFINITY,
        tx: 317.44918034553933,
        ty: 634.7938737892259,
        age: 1.2166666666666672,
        wallTimer: 0,
        parentId: 0,
        spawnR: 67.60335217032552,
        edible: false,
        stun: 0,
      },
    ],
    lock: 370,
    tells: [
      [370, 97.69999999999574],
      [348, 98.18333333332905],
    ],
  },
} satisfies Record<string, LockRepro>;

/**
 * Retries of a partner that a lock of dispatch's own retimed, locking over live shots outside
 * the pair gap, on the RJ-touch board at dda0d10: crosswise seed 396 lane 12 (712 retimed 742,
 * which re-tells and locks over 712's two shots), held seed 190 lane 62 (314 retimed 371) and
 * crosswise seed 211 lane 83 (690 retimed 724); and 712's lock itself as it retimes 742.
 */
const RETRY_REPROS = {
  seed396: {
    time: 253.60000000009396,
    arenaR: 1000,
    edibleR: 44.26295716362906,
    topSpeed: 364.96267418567714,
    baseTop: 325.859530522926,
    creatureSpeed: 1,
    player: {
      x: -766.2853021708926,
      y: -385.0066496385322,
      vx: 167.07634427297452,
      vy: 99.91379935316151,
      r: 40.98421959595283,
      lunge: 0,
      dash: true,
      flowX: 0,
      flowY: 0,
      alive: true,
    },
    stats: { topSpeedMult: 1.12, accelMult: 1.4, gripMult: 1.4 },
    creatures: [
      {
        sp: "monocyte",
        id: 353,
        alive: true,
        x: -856.7674182635124,
        y: 347.6998803371525,
        vx: 7.652819966951781,
        vy: 17.40268135012208,
        r: 60.968724210186494,
        heading: 0.9949790559558561,
        mode: 0,
        timer: 3.1745252962843598,
        timer2: -156.066666666683,
        telegraph: 0,
        telegraphKind: 0,
        turn: 0,
        alert: 0,
        shotLife: 0,
        lifetime: Number.POSITIVE_INFINITY,
        tx: 232.0229696654663,
        ty: -198.52288518230569,
        age: 156.066666666683,
        wallTimer: 0,
        parentId: 0,
        spawnR: 60.968724210186494,
        edible: false,
        stun: 0,
      },
      {
        sp: "monocyte",
        id: 646,
        alive: true,
        x: -411.2680760607621,
        y: 32.976849522515614,
        vx: -4.397936886556506,
        vy: -23.17619871423266,
        r: 67.08526773451013,
        heading: 1.3308460747877346,
        mode: 0,
        timer: 2.9309063812095983,
        timer2: -51.283333333331704,
        telegraph: 0,
        telegraphKind: 0,
        turn: 0,
        alert: 0,
        shotLife: 0,
        lifetime: Number.POSITIVE_INFINITY,
        tx: -448.08314717843734,
        ty: -527.2707215177614,
        age: 51.283333333331704,
        wallTimer: 0,
        parentId: 0,
        spawnR: 67.08526773451013,
        edible: false,
        stun: 0,
      },
      {
        sp: "bcell",
        id: 712,
        alive: true,
        x: -309.1271726215465,
        y: -404.8357076438508,
        vx: -33.69478711882389,
        vy: -46.64816164569887,
        r: 47.09407391338609,
        heading: 3.1019932571236817,
        mode: 1,
        timer: -1.061650767297806e-15,
        timer2: 0.17196512086879512,
        telegraph: 0,
        telegraphKind: 22,
        turn: 1,
        alert: 0,
        shotLife: 1.55,
        lifetime: Number.POSITIVE_INFINITY,
        tx: 140.87678258469282,
        ty: -369.31268490836663,
        age: 34.583333333332654,
        wallTimer: 0,
        parentId: 0,
        spawnR: 47.09407391338609,
        edible: false,
        stun: 0,
      },
      {
        sp: "bcell",
        id: 742,
        alive: true,
        x: -631.0308077429776,
        y: -700.2921274564206,
        vx: -4.158050160406045,
        vy: 1.3380109806987202,
        r: 47.49366312505445,
        heading: 1.390682106474447,
        mode: 2,
        timer: 0.39999999999999886,
        timer2: -0.5000000000000001,
        telegraph: 0.4166666666666655,
        telegraphKind: 22,
        turn: -1,
        alert: 0.39999999999999886,
        shotLife: 1.55,
        lifetime: Number.POSITIVE_INFINITY,
        tx: 134.63692277716396,
        ty: -197.62887219830833,
        age: 31.46666666666616,
        wallTimer: 0,
        parentId: 0,
        spawnR: 47.49366312505445,
        edible: false,
        stun: 0,
      },
      {
        sp: "bcell",
        id: 779,
        alive: true,
        x: -943.3262969663276,
        y: -112.34892437319346,
        vx: 46.948748660291784,
        vy: -40.49462926404872,
        r: 46.13184925878886,
        heading: -1.0043896466412265,
        mode: 1,
        timer: 0.0666666666666656,
        timer2: -15.150000000000333,
        telegraph: 0,
        telegraphKind: 0,
        turn: 1,
        alert: 0,
        shotLife: 1.55,
        lifetime: Number.POSITIVE_INFINITY,
        tx: 308.8103403278262,
        ty: 571.3212178506251,
        age: 17.700000000000276,
        wallTimer: 0.003333333333333348,
        parentId: 0,
        spawnR: 46.13184925878886,
        edible: false,
        stun: 0,
      },
      {
        sp: "bcell",
        id: 814,
        alive: true,
        x: -791.533185859469,
        y: -26.357328546771882,
        vx: -50.09140690141242,
        vy: -36.535612142636026,
        r: 46.95127747092001,
        heading: -1.5123484078551568,
        mode: 1,
        timer: 0.34754315949976444,
        timer2: -1.616666666666667,
        telegraph: 0,
        telegraphKind: 0,
        turn: 1,
        alert: 0,
        shotLife: 0,
        lifetime: Number.POSITIVE_INFINITY,
        tx: -28.499642357579006,
        ty: -256.59251848907513,
        age: 8.349999999999994,
        wallTimer: 0,
        parentId: 0,
        spawnR: 46.95127747092001,
        edible: false,
        stun: 0,
      },
      {
        sp: "monocyte",
        id: 817,
        alive: true,
        x: 295.2987562138796,
        y: -41.70646174098448,
        vx: -27.96795534249285,
        vy: -0.7869541415604582,
        r: 44.61069986322895,
        heading: -1.53486812771212,
        mode: 0,
        timer: 1.6868471412608566,
        timer2: -7.899999999999977,
        telegraph: 0,
        telegraphKind: 0,
        turn: 0,
        alert: 0,
        shotLife: 0,
        lifetime: Number.POSITIVE_INFINITY,
        tx: -524.0497384565244,
        ty: -164.50559877393619,
        age: 7.899999999999977,
        wallTimer: 0,
        parentId: 0,
        spawnR: 44.61069986322895,
        edible: false,
        stun: 0,
      },
      {
        sp: "bcell",
        id: 821,
        alive: true,
        x: -940.5049937331073,
        y: -107.32104604519685,
        vx: -22.519064604663704,
        vy: -55.64796781265518,
        r: 47.5,
        heading: -1.023300576522753,
        mode: 1,
        timer: 1.1759551574941725,
        timer2: -4.6999999999999895,
        telegraph: 0,
        telegraphKind: 0,
        turn: 1,
        alert: 0,
        shotLife: 0,
        lifetime: Number.POSITIVE_INFINITY,
        tx: 11.337380645016799,
        ty: -176.28630807258088,
        age: 5.616666666666652,
        wallTimer: 0,
        parentId: 0,
        spawnR: 47.5,
        edible: false,
        stun: 0,
      },
      {
        sp: "monocyte",
        id: 824,
        alive: true,
        x: -804.203604422304,
        y: 130.8302389620908,
        vx: 26.062646330864386,
        vy: -14.857269810846182,
        r: 45.57965418021388,
        heading: 1.2276324278353123,
        mode: 0,
        timer: 3.92826711507512,
        timer2: -5.28333333333332,
        telegraph: 0,
        telegraphKind: 0,
        turn: 0,
        alert: 0,
        shotLife: 0,
        lifetime: Number.POSITIVE_INFINITY,
        tx: 484.8633799638704,
        ty: -130.58244191315418,
        age: 5.28333333333332,
        wallTimer: 0,
        parentId: 0,
        spawnR: 45.57965418021388,
        edible: false,
        stun: 0,
      },
      {
        sp: "bcell",
        id: 827,
        alive: true,
        x: -825.4602002457488,
        y: -27.982290085328025,
        vx: -49.26834794405753,
        vy: -37.63814409429988,
        r: 47.5,
        heading: -1.4187264689568786,
        mode: 1,
        timer: 1.4167070182738826,
        timer2: -3.866666666666659,
        telegraph: 0,
        telegraphKind: 0,
        turn: 1,
        alert: 0,
        shotLife: 0,
        lifetime: Number.POSITIVE_INFINITY,
        tx: -194.06213511008292,
        ty: -30.340803090765625,
        age: 4.783333333333322,
        wallTimer: 0,
        parentId: 0,
        spawnR: 47.5,
        edible: false,
        stun: 0,
      },
      {
        sp: "antibody",
        id: 832,
        alive: true,
        x: -530.8412596348003,
        y: -197.69435970664648,
        vx: -252.68725947189452,
        vy: 52.119704209509386,
        r: 8.196843919190567,
        heading: 3.0703230324199753,
        mode: 0,
        timer: 0.14875256235245615,
        timer2: 260.6876244183408,
        telegraph: 0,
        telegraphKind: 0,
        turn: 1,
        alert: 0,
        shotLife: 0,
        lifetime: 0.8666666666666683,
        tx: 558.3414529986501,
        ty: -154.74948906970968,
        age: 0.6833333333333338,
        wallTimer: 0,
        parentId: 712,
        spawnR: 8.196843919190567,
        edible: false,
        stun: 0,
      },
      {
        sp: "antibody",
        id: 833,
        alive: true,
        x: -586.0225864654777,
        y: -317.36260175152637,
        vx: -245.58409915774195,
        vy: -83.19837156364028,
        r: 8.196843919190567,
        heading: -2.779777552987884,
        mode: 0,
        timer: 0.3218864748487249,
        timer2: 260.6876244183408,
        telegraph: 0,
        telegraphKind: 0,
        turn: 1,
        alert: 0,
        shotLife: 0,
        lifetime: 0.8666666666666683,
        tx: -218.28158933627057,
        ty: -501.9395064670161,
        age: 0.6833333333333338,
        wallTimer: 0,
        parentId: 712,
        spawnR: 8.196843919190567,
        edible: false,
        stun: 0,
      },
      {
        sp: "monocyte",
        id: 836,
        alive: true,
        x: 584.7926879389801,
        y: 141.5223343667346,
        vx: 2.768573116958505,
        vy: -0.6822460960236069,
        r: 61.186393861378505,
        heading: -1.3406881457552022,
        mode: 0,
        timer: 0.6989050160627804,
        timer2: -0.24999999999999997,
        telegraph: 0,
        telegraphKind: 0,
        turn: 0,
        alert: 0,
        shotLife: 0,
        lifetime: Number.POSITIVE_INFINITY,
        tx: 503.48899107974523,
        ty: -132.674107535773,
        age: 0.24999999999999997,
        wallTimer: 0,
        parentId: 0,
        spawnR: 61.186393861378505,
        edible: false,
        stun: 0,
      },
    ],
    lock: 742,
    tells: [
      [712, 252.01666666675936],
      [742, 253.10000000009356],
    ],
    groups: [
      [712, { start: 252.01666666675936, firedAt: 252.91666666676008 }],
      [742, { start: 253.10000000009356 }],
    ],
  },
  seed190: {
    time: 99.6166666666623,
    arenaR: 1000,
    edibleR: 43.485548516449676,
    topSpeed: 377.05005252111744,
    baseTop: 336.6518326081405,
    creatureSpeed: 1,
    player: {
      x: 786.5991400556208,
      y: -405.117267819476,
      vx: -111.78912082833494,
      vy: -47.58111333182484,
      r: 43.485548516449676,
      lunge: 0,
      dash: true,
      flowX: 0,
      flowY: 0,
      alive: true,
    },
    stats: { topSpeedMult: 1.12, accelMult: 1.6, gripMult: 1.6 },
    creatures: [
      {
        sp: "monocyte",
        id: 246,
        alive: true,
        x: 159.4713096145851,
        y: -159.05646634918836,
        vx: 2.8147576554136453,
        vy: 29.867660426308756,
        r: 60.98527940325019,
        heading: -2.2106594076429595,
        mode: 0,
        timer: 6.201079810658834,
        timer2: -37.39999999999916,
        telegraph: 0,
        telegraphKind: 0,
        turn: 0,
        alert: 0,
        shotLife: 0,
        lifetime: Number.POSITIVE_INFINITY,
        tx: 221.18434016202565,
        ty: 596.1759386032537,
        age: 37.39999999999916,
        wallTimer: 0,
        parentId: 0,
        spawnR: 60.98527940325019,
        edible: false,
        stun: 0,
      },
      {
        sp: "monocyte",
        id: 259,
        alive: true,
        x: -512.2822556361745,
        y: -56.81982843212071,
        vx: 8.318716350043958,
        vy: 12.967421961180259,
        r: 49.705771791431495,
        heading: 1.8703142497100609,
        mode: 0,
        timer: 10.789181130720765,
        timer2: -33.93333333333269,
        telegraph: 0,
        telegraphKind: 0,
        turn: 0,
        alert: 0,
        shotLife: 0,
        lifetime: Number.POSITIVE_INFINITY,
        tx: 132.63674028584495,
        ty: 410.3639844224759,
        age: 33.93333333333269,
        wallTimer: 0,
        parentId: 0,
        spawnR: 49.705771791431495,
        edible: false,
        stun: 0,
      },
      {
        sp: "monocyte",
        id: 262,
        alive: true,
        x: 33.44010944651682,
        y: -140.7955984294533,
        vx: -28.635540217609673,
        vy: -8.944598171279624,
        r: 68.75,
        heading: -2.781848529329907,
        mode: 0,
        timer: 2.4303063987753406,
        timer2: -32.59999999999943,
        telegraph: 0,
        telegraphKind: 0,
        turn: 0,
        alert: 0,
        shotLife: 0,
        lifetime: Number.POSITIVE_INFINITY,
        tx: -568.5683886633826,
        ty: -325.01035359887555,
        age: 32.59999999999943,
        wallTimer: 0,
        parentId: 0,
        spawnR: 68.75,
        edible: false,
        stun: 0,
      },
      {
        sp: "bcell",
        id: 276,
        alive: true,
        x: -158.4073850381169,
        y: 178.53263297114944,
        vx: 17.76633484251158,
        vy: -11.537125877696205,
        r: 47.5,
        heading: -0.14074439125403637,
        mode: 0,
        timer: -1.061650767297806e-15,
        timer2: -7.34999999999998,
        telegraph: 0,
        telegraphKind: 22,
        turn: -1,
        alert: 0,
        shotLife: 2.6,
        lifetime: Number.POSITIVE_INFINITY,
        tx: 42.658944591974596,
        ty: 177.56021983303734,
        age: 26.933333333333085,
        wallTimer: 0,
        parentId: 0,
        spawnR: 47.5,
        edible: false,
        stun: 0,
      },
      {
        sp: "bcell",
        id: 314,
        alive: true,
        x: 939.7346553585804,
        y: -94.88067570700527,
        vx: 56.15073468329223,
        vy: -26.288685675144027,
        r: 46.34149823602056,
        heading: -2.026470380188334,
        mode: 1,
        timer: -1.061650767297806e-15,
        timer2: 0.09565071225961747,
        telegraph: 0,
        telegraphKind: 22,
        turn: 1,
        alert: 0,
        shotLife: 1.55,
        lifetime: Number.POSITIVE_INFINITY,
        tx: 32.3474138066895,
        ty: -212.26029693791594,
        age: 16.31666666666702,
        wallTimer: 0,
        parentId: 0,
        spawnR: 46.34149823602056,
        edible: false,
        stun: 0,
      },
      {
        sp: "monocyte",
        id: 339,
        alive: true,
        x: -501.0742884520359,
        y: -769.5802803097516,
        vx: -15.604837747500264,
        vy: 10.86094202039052,
        r: 67.31317179655889,
        heading: 2.371161215369987,
        mode: 0,
        timer: 1.8002969415236922,
        timer2: -8.98333333333336,
        telegraph: 0,
        telegraphKind: 0,
        turn: 0,
        alert: 0,
        shotLife: 0,
        lifetime: Number.POSITIVE_INFINITY,
        tx: -371.30212942865296,
        ty: -142.81055845895946,
        age: 8.98333333333336,
        wallTimer: 0,
        parentId: 0,
        spawnR: 67.31317179655889,
        edible: false,
        stun: 0,
      },
      {
        sp: "monocyte",
        id: 344,
        alive: true,
        x: -193.68827503119036,
        y: 244.1105433009927,
        vx: -9.152136832878591,
        vy: -12.881664028543641,
        r: 44,
        heading: 0.48740165075773045,
        mode: 0,
        timer: 2.6791506754543555,
        timer2: -8.550000000000004,
        telegraph: 0,
        telegraphKind: 0,
        turn: 0,
        alert: 0,
        shotLife: 0,
        lifetime: Number.POSITIVE_INFINITY,
        tx: -676.4555481949244,
        ty: -147.6169052360575,
        age: 8.550000000000004,
        wallTimer: 0,
        parentId: 0,
        spawnR: 44,
        edible: false,
        stun: 0,
      },
      {
        sp: "bcell",
        id: 363,
        alive: true,
        x: 590.6215197616145,
        y: -6.4495237480149505,
        vx: 58.732844994619605,
        vy: -19.860838825134916,
        r: 47.09248515734216,
        heading: -1.1087287213191814,
        mode: 1,
        timer: 1.1154225238133222,
        timer2: -3.116666666666662,
        telegraph: 0,
        telegraphKind: 0,
        turn: 1,
        alert: 0,
        shotLife: 0,
        lifetime: Number.POSITIVE_INFINITY,
        tx: -591.8761364999906,
        ty: -369.53406260599843,
        age: 4.033333333333324,
        wallTimer: 0,
        parentId: 0,
        spawnR: 47.09248515734216,
        edible: false,
        stun: 0,
      },
      {
        sp: "bcell",
        id: 364,
        alive: true,
        x: 364.9034750239141,
        y: 313.18701461988036,
        vx: 51.87016226558441,
        vy: -33.963013213523084,
        r: 47.40339555226965,
        heading: -1.040023788041719,
        mode: 1,
        timer: 1.1639421649742872,
        timer2: -2.6999999999999966,
        telegraph: 0,
        telegraphKind: 0,
        turn: -1,
        alert: 0,
        shotLife: 0,
        lifetime: Number.POSITIVE_INFINITY,
        tx: 42.80194341407571,
        ty: 293.1104885186902,
        age: 3.6166666666666587,
        wallTimer: 0,
        parentId: 0,
        spawnR: 47.40339555226965,
        edible: false,
        stun: 0,
      },
      {
        sp: "bcell",
        id: 371,
        alive: true,
        x: 702.0137794453971,
        y: -604.0155435699675,
        vx: 4.366900526299222,
        vy: -0.09916811146061241,
        r: 47.5,
        heading: 0.351802810546903,
        mode: 2,
        timer: 0.39999999999999886,
        timer2: -0.5000000000000001,
        telegraph: 0.4166666666666655,
        telegraphKind: 22,
        turn: -1,
        alert: 0.39999999999999886,
        shotLife: 1.55,
        lifetime: Number.POSITIVE_INFINITY,
        tx: 504.61586719423974,
        ty: 229.58230699089194,
        age: 2.366666666666663,
        wallTimer: 0,
        parentId: 0,
        spawnR: 47.5,
        edible: false,
        stun: 0,
      },
      {
        sp: "bcell",
        id: 372,
        alive: true,
        x: 642.1066293968198,
        y: -623.5878529682053,
        vx: -16.97640060951624,
        vy: -50.09195811819337,
        r: 46.61655602018582,
        heading: 1.0192235978130282,
        mode: 1,
        timer: -1.061650767297806e-15,
        timer2: 0.84179694999281,
        telegraph: 0,
        telegraphKind: 22,
        turn: 1,
        alert: 0,
        shotLife: 1.55,
        lifetime: Number.POSITIVE_INFINITY,
        tx: -480.6562884144041,
        ty: 115.65188621553709,
        age: 1.9333333333333313,
        wallTimer: 0,
        parentId: 0,
        spawnR: 46.61655602018582,
        edible: false,
        stun: 0,
      },
      {
        sp: "antibody",
        id: 376,
        alive: true,
        x: 669.8660099294374,
        y: -92.75531487638816,
        vx: -216.39312912047092,
        vy: -154.23852808571263,
        r: 8.648781058490263,
        heading: -2.390208051740692,
        mode: 0,
        timer: 0.7806153564015403,
        timer2: 268.497313840445,
        telegraph: 0,
        telegraphKind: 0,
        turn: 1,
        alert: 0,
        shotLife: 0,
        lifetime: 0.8666666666666683,
        tx: 5.51830084196192,
        ty: 549.4224936472232,
        age: 0.6833333333333338,
        wallTimer: 0,
        parentId: 314,
        spawnR: 8.648781058490263,
        edible: false,
        stun: 0,
      },
      {
        sp: "antibody",
        id: 377,
        alive: true,
        x: 718.9570770715736,
        y: -225.63038543661884,
        vx: -91.50733229374721,
        vy: -249.48330207265917,
        r: 8.648781058490263,
        heading: -1.7902080517406942,
        mode: 0,
        timer: 0.6590984913054854,
        timer2: 268.497313840445,
        telegraph: 0,
        telegraphKind: 0,
        turn: 1,
        alert: 0,
        shotLife: 0,
        lifetime: 0.8666666666666683,
        tx: -493.78848839447033,
        ty: -428.3640700139526,
        age: 0.6833333333333338,
        wallTimer: 0,
        parentId: 314,
        spawnR: 8.648781058490263,
        edible: false,
        stun: 0,
      },
      {
        sp: "antibody",
        id: 381,
        alive: true,
        x: 689.1310143193301,
        y: -568.4618486704416,
        vx: 177.22968889094585,
        vy: 202.789766681179,
        r: 8.697109703289936,
        heading: 0.8525569311463614,
        mode: 0,
        timer: 0.8359159698011354,
        timer2: 269.32146608651243,
        telegraph: 0,
        telegraphKind: 0,
        turn: 1,
        alert: 0,
        shotLife: 0,
        lifetime: 1.5000000000000002,
        tx: -286.4279032401987,
        ty: 591.6323205393751,
        age: 0.05,
        wallTimer: 0,
        parentId: 372,
        spawnR: 8.697109703289936,
        edible: false,
        stun: 0,
      },
      {
        sp: "antibody",
        id: 382,
        alive: true,
        x: 651.0650422939091,
        y: -551.2384930918325,
        vx: 31.770258822996695,
        vy: 267.4410266756173,
        r: 8.697109703289936,
        heading: 1.4525569311463615,
        mode: 0,
        timer: 0.011173080769367516,
        timer2: 269.32146608651243,
        telegraph: 0,
        telegraphKind: 0,
        turn: 1,
        alert: 0,
        shotLife: 0,
        lifetime: 1.5000000000000002,
        tx: -19.86873413631975,
        ty: 235.40691745264613,
        age: 0.05,
        wallTimer: 0,
        parentId: 372,
        spawnR: 8.697109703289936,
        edible: false,
        stun: 0,
      },
    ],
    lock: 371,
    tells: [
      [314, 98.03333333332905],
      [372, 98.66666666666235],
      [371, 99.11666666666233],
    ],
    groups: [
      [314, { start: 98.03333333332905, firedAt: 98.933333333329 }],
      [372, { start: 98.66666666666235, firedAt: 99.5666666666623 }],
      [371, { start: 99.11666666666233 }],
    ],
  },
  seed211: {
    time: 251.566666666759,
    arenaR: 1000,
    edibleR: 37.248630728396094,
    topSpeed: 293.08636076552347,
    baseTop: 309.1732640400556,
    creatureSpeed: 1,
    player: {
      x: 297.2779219669659,
      y: -457.01154633380537,
      vx: -7.747554794267212,
      vy: 199.82813769592164,
      r: 37.248630728396094,
      lunge: 0,
      dash: true,
      flowX: 0,
      flowY: 0,
      alive: true,
    },
    stats: { topSpeedMult: 0.9479680000000001, accelMult: 1.4, gripMult: 1.4 },
    creatures: [
      {
        sp: "monocyte",
        id: 298,
        alive: true,
        x: -95.15459315804247,
        y: 919.7158012882998,
        vx: 18.850842707600172,
        vy: 2.3985516482264355,
        r: 60.04370029158488,
        heading: 0.2953398509020366,
        mode: 0,
        timer: 6.439542944480772,
        timer2: -158.150000000018,
        telegraph: 0,
        telegraphKind: 0,
        turn: 0,
        alert: 0,
        shotLife: 0,
        lifetime: Number.POSITIVE_INFINITY,
        tx: 774.6651381148484,
        ty: -102.31052740419776,
        age: 158.150000000018,
        wallTimer: 0,
        parentId: 0,
        spawnR: 60.04370029158488,
        edible: false,
        stun: 0,
      },
      {
        sp: "monocyte",
        id: 628,
        alive: true,
        x: 172.6360901536915,
        y: -290.6532893825849,
        vx: 9.63476503004875,
        vy: -15.535721963584878,
        r: 68.3901785715716,
        heading: -2.613020303043588,
        mode: 0,
        timer: 3.749927184792801,
        timer2: -48.49999999999853,
        telegraph: 0,
        telegraphKind: 0,
        turn: 0,
        alert: 0,
        shotLife: 0,
        lifetime: Number.POSITIVE_INFINITY,
        tx: 340.7228593443424,
        ty: 112.00383540280828,
        age: 48.49999999999853,
        wallTimer: 0,
        parentId: 0,
        spawnR: 68.3901785715716,
        edible: false,
        stun: 0,
      },
      {
        sp: "bcell",
        id: 634,
        alive: true,
        x: 682.7159290712018,
        y: -561.2151192310845,
        vx: -15.56522475386937,
        vy: -60.014363100523965,
        r: 47.5,
        heading: 2.879007538014187,
        mode: 1,
        timer: -1.061650767297806e-15,
        timer2: -8.03949190710999,
        telegraph: 0,
        telegraphKind: 22,
        turn: -1,
        alert: 0,
        shotLife: 1.55,
        lifetime: Number.POSITIVE_INFINITY,
        tx: 230.4472753062704,
        ty: -535.2575089938979,
        age: 45.69999999999869,
        wallTimer: 0,
        parentId: 0,
        spawnR: 47.5,
        edible: false,
        stun: 0,
      },
      {
        sp: "monocyte",
        id: 668,
        alive: true,
        x: 311.49207199585373,
        y: -362.5019521289734,
        vx: -8.722025239466415,
        vy: -23.59121149908368,
        r: 66.58626196064982,
        heading: -2.3380967908028376,
        mode: 0,
        timer: 3.9724101090491057,
        timer2: -33.66666666666604,
        telegraph: 0,
        telegraphKind: 0,
        turn: 0,
        alert: 0,
        shotLife: 0,
        lifetime: Number.POSITIVE_INFINITY,
        tx: -280.80142358014996,
        ty: 251.2914795038028,
        age: 33.66666666666604,
        wallTimer: 0,
        parentId: 0,
        spawnR: 66.58626196064982,
        edible: false,
        stun: 0,
      },
      {
        sp: "bcell",
        id: 690,
        alive: true,
        x: 255.27758322075738,
        y: -703.3984151142441,
        vx: 6.73471869557472,
        vy: -61.63313689965388,
        r: 46.46670578488847,
        heading: 1.3949289652320158,
        mode: 1,
        timer: -1.061650767297806e-15,
        timer2: 0.4524552455521174,
        telegraph: 0,
        telegraphKind: 22,
        turn: -1,
        alert: 0,
        shotLife: 1.55,
        lifetime: Number.POSITIVE_INFINITY,
        tx: 203.9860846353836,
        ty: -415.0960492398513,
        age: 27.38333333333306,
        wallTimer: 0,
        parentId: 0,
        spawnR: 46.46670578488847,
        edible: false,
        stun: 0,
      },
      {
        sp: "monocyte",
        id: 704,
        alive: true,
        x: -419.50887629555393,
        y: -86.73855383118942,
        vx: -15.91662426770986,
        vy: 3.0002993518474605,
        r: 44,
        heading: 1.8767631890262975,
        mode: 0,
        timer: 12.118759993277438,
        timer2: -24.016666666666584,
        telegraph: 0,
        telegraphKind: 0,
        turn: 0,
        alert: 0,
        shotLife: 0,
        lifetime: Number.POSITIVE_INFINITY,
        tx: -296.15389166642274,
        ty: 277.215996191857,
        age: 24.016666666666584,
        wallTimer: 0,
        parentId: 0,
        spawnR: 44,
        edible: false,
        stun: 0,
      },
      {
        sp: "bcell",
        id: 716,
        alive: true,
        x: -488.47421675951995,
        y: -235.0530921099463,
        vx: 42.16808112863659,
        vy: 18.40772001274855,
        r: 46.9289761018008,
        heading: -1.8004622673963604,
        mode: 0,
        timer: 1.0119134285487235,
        timer2: -22.300000000000015,
        telegraph: 0,
        telegraphKind: 0,
        turn: 1,
        alert: 0,
        shotLife: 0,
        lifetime: Number.POSITIVE_INFINITY,
        tx: 487.861791865762,
        ty: -417.4233132499194,
        age: 23.21666666666663,
        wallTimer: 0,
        parentId: 0,
        spawnR: 46.9289761018008,
        edible: false,
        stun: 0,
      },
      {
        sp: "bcell",
        id: 719,
        alive: true,
        x: 340.6234606773759,
        y: -855.1983981353551,
        vx: -48.32338149879013,
        vy: -16.64026493611515,
        r: 45.07879932675828,
        heading: 1.6805507551905783,
        mode: 1,
        timer: 0.39999999999999886,
        timer2: 0.09999999999999981,
        telegraph: 0,
        telegraphKind: 0,
        turn: -1,
        alert: 0,
        shotLife: 1.55,
        lifetime: Number.POSITIVE_INFINITY,
        tx: 52.48625387869535,
        ty: 290.2898519829328,
        age: 21.133333333333415,
        wallTimer: 0,
        parentId: 0,
        spawnR: 45.07879932675828,
        edible: false,
        stun: 0,
      },
      {
        sp: "bcell",
        id: 724,
        alive: true,
        x: 197.10251354596645,
        y: -817.3320631716618,
        vx: 3.5469824224963338,
        vy: -0.574865011598557,
        r: 39.36453047162731,
        heading: 1.217693444839193,
        mode: 2,
        timer: 0.39999999999999886,
        timer2: -1.3333333333333346,
        telegraph: 0.4166666666666655,
        telegraphKind: 22,
        turn: -1,
        alert: 0.39999999999999886,
        shotLife: 1.55,
        lifetime: Number.POSITIVE_INFINITY,
        tx: -45.383739319563944,
        ty: -481.62510613068457,
        age: 20.30000000000013,
        wallTimer: 0,
        parentId: 0,
        spawnR: 39.36453047162731,
        edible: false,
        stun: 0,
      },
      {
        sp: "bcell",
        id: 725,
        alive: true,
        x: 684.2253694223492,
        y: -439.4909545880363,
        vx: -0.6762909124434567,
        vy: -61.996311427388534,
        r: 44.40812980870523,
        heading: -3.084664197562637,
        mode: 1,
        timer: -1.061650767297806e-15,
        timer2: -0.9396811975170105,
        telegraph: 0,
        telegraphKind: 22,
        turn: 1,
        alert: 0,
        shotLife: 1.55,
        lifetime: Number.POSITIVE_INFINITY,
        tx: -404.5760359703331,
        ty: -569.2478359773754,
        age: 19.86666666666682,
        wallTimer: 0,
        parentId: 0,
        spawnR: 44.40812980870523,
        edible: false,
        stun: 0,
      },
      {
        sp: "bcell",
        id: 726,
        alive: true,
        x: 162.8081809853907,
        y: 829.7294524946818,
        vx: -22.031273877878178,
        vy: 5.172214857596755,
        r: 46.3320889036404,
        heading: 0.6376492495649941,
        mode: 0,
        timer: 1.4737469090614468,
        timer2: -19.733333333333494,
        telegraph: 0,
        telegraphKind: 0,
        turn: 0,
        alert: 0,
        shotLife: 0,
        lifetime: Number.POSITIVE_INFINITY,
        tx: -137.49260694766446,
        ty: -39.57728343244427,
        age: 19.733333333333494,
        wallTimer: 0,
        parentId: 0,
        spawnR: 46.3320889036404,
        edible: false,
        stun: 0,
      },
      {
        sp: "monocyte",
        id: 760,
        alive: true,
        x: 175.35967350800698,
        y: 141.0160509082525,
        vx: -19.892782937578424,
        vy: 8.424419319253566,
        r: 44,
        heading: -1.0780770284141044,
        mode: 0,
        timer: 8.249505807862924,
        timer2: -11.666666666666826,
        telegraph: 0,
        telegraphKind: 0,
        turn: 0,
        alert: 0,
        shotLife: 0,
        lifetime: Number.POSITIVE_INFINITY,
        tx: -750.2654416240937,
        ty: 254.8587213888397,
        age: 11.666666666666826,
        wallTimer: 0,
        parentId: 0,
        spawnR: 44,
        edible: false,
        stun: 0,
      },
      {
        sp: "antibody",
        id: 821,
        alive: true,
        x: 241.79208429660875,
        y: -502.3716291853599,
        vx: 114.44418855720407,
        vy: 213.24668617177537,
        r: 7.283878918844346,
        heading: 0.9475655821226465,
        mode: 0,
        timer: 0.49055521900299937,
        timer2: 244.29481150639523,
        telegraph: 0,
        telegraphKind: 0,
        turn: 1,
        alert: 0,
        shotLife: 0,
        lifetime: 1.0500000000000018,
        tx: 401.06193239196546,
        ty: -242.291564068624,
        age: 0.49999999999999994,
        wallTimer: 0,
        parentId: 690,
        spawnR: 7.283878918844346,
        edible: false,
        stun: 0,
      },
      {
        sp: "antibody",
        id: 822,
        alive: true,
        x: 140.65934508254134,
        y: -524.6967887996169,
        vx: -25.953271587626585,
        vy: 240.62013455166098,
        r: 7.283878918844346,
        heading: 1.547565582122645,
        mode: 0,
        timer: 0.3805443998426199,
        timer2: 244.29481150639523,
        telegraph: 0,
        telegraphKind: 0,
        turn: 1,
        alert: 0,
        shotLife: 0,
        lifetime: 1.0500000000000018,
        tx: 418.6498293315488,
        ty: -345.26566248675897,
        age: 0.49999999999999994,
        wallTimer: 0,
        parentId: 690,
        spawnR: 7.283878918844346,
        edible: false,
        stun: 0,
      },
    ],
    lock: 724,
    tells: [
      [690, 250.1666666667579],
      [724, 251.0666666667586],
    ],
    groups: [
      [690, { start: 250.1666666667579, firedAt: 251.0666666667586 }],
      [724, { start: 251.0666666667586 }],
    ],
  },
  seed396Lock: {
    time: 252.51666666675976,
    arenaR: 1000,
    edibleR: 44.26295716362906,
    topSpeed: 364.96267418567714,
    baseTop: 325.859530522926,
    creatureSpeed: 1,
    player: {
      x: -660.7005311814199,
      y: -182.64831405773117,
      vx: -70.50522728591574,
      vy: 177.8231113853663,
      r: 40.98421959595283,
      lunge: 0,
      dash: true,
      flowX: 0,
      flowY: 0,
      alive: true,
    },
    stats: { topSpeedMult: 1.12, accelMult: 1.4, gripMult: 1.4 },
    creatures: [
      {
        sp: "monocyte",
        id: 353,
        alive: true,
        x: -863.1921623642097,
        y: 331.35783850524103,
        vx: 7.272334831830046,
        vy: 17.56307858915396,
        r: 60.968724210186494,
        heading: 1.0084417137320512,
        mode: 0,
        timer: 4.257858629617689,
        timer2: -154.9833333333488,
        telegraph: 0,
        telegraphKind: 0,
        turn: 0,
        alert: 0,
        shotLife: 0,
        lifetime: Number.POSITIVE_INFINITY,
        tx: 232.0229696654663,
        ty: -198.52288518230569,
        age: 154.9833333333488,
        wallTimer: 0,
        parentId: 0,
        spawnR: 60.968724210186494,
        edible: false,
        stun: 0,
      },
      {
        sp: "monocyte",
        id: 646,
        alive: true,
        x: -399.7999373432177,
        y: 74.7002257097799,
        vx: -7.923917262249848,
        vy: -28.111012985917768,
        r: 67.08526773451013,
        heading: 1.2271169969037419,
        mode: 0,
        timer: 4.014239714542928,
        timer2: -50.19999999999843,
        telegraph: 0,
        telegraphKind: 0,
        turn: 0,
        alert: 0,
        shotLife: 0,
        lifetime: Number.POSITIVE_INFINITY,
        tx: -448.08314717843734,
        ty: -527.2707215177614,
        age: 50.19999999999843,
        wallTimer: 0,
        parentId: 0,
        spawnR: 67.08526773451013,
        edible: false,
        stun: 0,
      },
      {
        sp: "bcell",
        id: 712,
        alive: true,
        x: -422.05809563875437,
        y: -293.31444877050336,
        vx: -1.0734054524220307,
        vy: -4.234446082302405,
        r: 47.09407391338609,
        heading: 2.4636563657533026,
        mode: 2,
        timer: 0.39999999999999886,
        timer2: -0.8666666666666677,
        telegraph: 0.4166666666666655,
        telegraphKind: 22,
        turn: 1,
        alert: 0.39999999999999886,
        shotLife: 1.55,
        lifetime: Number.POSITIVE_INFINITY,
        tx: 140.87678258469282,
        ty: -369.31268490836663,
        age: 33.49999999999938,
        wallTimer: 0,
        parentId: 0,
        spawnR: 47.09407391338609,
        edible: false,
        stun: 0,
      },
      {
        sp: "bcell",
        id: 742,
        alive: true,
        x: -617.2580076174967,
        y: -704.0168531731475,
        vx: -12.146106914474531,
        vy: 9.008982018892135,
        r: 47.49366312505445,
        heading: 1.7341650874520722,
        mode: 2,
        timer: 0.7166666666666661,
        timer2: -2.106510964134551,
        telegraph: 0.7166666666666661,
        telegraphKind: 22,
        turn: -1,
        alert: 0.7166666666666661,
        shotLife: 1.55,
        lifetime: Number.POSITIVE_INFINITY,
        tx: 134.63692277716396,
        ty: -197.62887219830833,
        age: 30.366666666666223,
        wallTimer: 0,
        parentId: 0,
        spawnR: 47.49366312505445,
        edible: false,
        stun: 0,
      },
      {
        sp: "bcell",
        id: 779,
        alive: true,
        x: -948.3439434267824,
        y: -60.410589006102114,
        vx: -32.03333575712256,
        vy: -34.72233516923016,
        r: 46.13184925878886,
        heading: -0.4071939702351612,
        mode: 1,
        timer: 0.0666666666666656,
        timer2: -14.066666666666945,
        telegraph: 0,
        telegraphKind: 0,
        turn: 1,
        alert: 0,
        shotLife: 1.55,
        lifetime: Number.POSITIVE_INFINITY,
        tx: 308.8103403278262,
        ty: 571.3212178506251,
        age: 16.616666666667005,
        wallTimer: 0,
        parentId: 0,
        spawnR: 46.13184925878886,
        edible: false,
        stun: 0,
      },
      {
        sp: "bcell",
        id: 814,
        alive: true,
        x: -716.0235445273223,
        y: 110.87946951043625,
        vx: -51.7484515048972,
        vy: -34.148173697070575,
        r: 46.95127747092001,
        heading: -1.389814694574355,
        mode: 1,
        timer: 0.34754315949976444,
        timer2: -0.5333333333333344,
        telegraph: 0,
        telegraphKind: 0,
        turn: 1,
        alert: 0,
        shotLife: 0,
        lifetime: Number.POSITIVE_INFINITY,
        tx: -28.499642357579006,
        ty: -256.59251848907513,
        age: 7.266666666666646,
        wallTimer: 0,
        parentId: 0,
        spawnR: 46.95127747092001,
        edible: false,
        stun: 0,
      },
      {
        sp: "monocyte",
        id: 817,
        alive: true,
        x: 319.85641163772704,
        y: -46.3124270840851,
        vx: -28.849757677017514,
        vy: 8.227483331941128,
        r: 44.61069986322895,
        heading: -1.5746748277646092,
        mode: 0,
        timer: 2.770180474594186,
        timer2: -6.816666666666648,
        telegraph: 0,
        telegraphKind: 0,
        turn: 0,
        alert: 0,
        shotLife: 0,
        lifetime: Number.POSITIVE_INFINITY,
        tx: -524.0497384565244,
        ty: -164.50559877393619,
        age: 6.816666666666648,
        wallTimer: 0,
        parentId: 0,
        spawnR: 44.61069986322895,
        edible: false,
        stun: 0,
      },
      {
        sp: "bcell",
        id: 821,
        alive: true,
        x: -941.8442473190142,
        y: -43.18075685489664,
        vx: -14.877288503253405,
        vy: -45.066643233399745,
        r: 47.5,
        heading: -0.4659061858139283,
        mode: 1,
        timer: 1.1759551574941725,
        timer2: -3.61666666666666,
        telegraph: 0,
        telegraphKind: 0,
        turn: 1,
        alert: 0,
        shotLife: 0,
        lifetime: Number.POSITIVE_INFINITY,
        tx: 11.337380645016799,
        ty: -176.28630807258088,
        age: 4.533333333333323,
        wallTimer: 0,
        parentId: 0,
        spawnR: 47.5,
        edible: false,
        stun: 0,
      },
      {
        sp: "monocyte",
        id: 824,
        alive: true,
        x: -830.5643512413004,
        y: 148.6168241455718,
        vx: 26.78784600480894,
        vy: -7.952980911935759,
        r: 45.57965418021388,
        heading: 1.2401469348272707,
        mode: 0,
        timer: 5.0116004484084495,
        timer2: -4.19999999999999,
        telegraph: 0,
        telegraphKind: 0,
        turn: 0,
        alert: 0,
        shotLife: 0,
        lifetime: Number.POSITIVE_INFINITY,
        tx: 484.8633799638704,
        ty: -130.58244191315418,
        age: 4.19999999999999,
        wallTimer: 0,
        parentId: 0,
        spawnR: 45.57965418021388,
        edible: false,
        stun: 0,
      },
      {
        sp: "bcell",
        id: 827,
        alive: true,
        x: -756.02727505763,
        y: 88.54819022930899,
        vx: -52.59758745010755,
        vy: -32.82520059997028,
        r: 47.5,
        heading: -1.2389773303907945,
        mode: 1,
        timer: 1.4167070182738826,
        timer2: -2.7833333333333297,
        telegraph: 0,
        telegraphKind: 0,
        turn: 1,
        alert: 0,
        shotLife: 0,
        lifetime: Number.POSITIVE_INFINITY,
        tx: -194.06213511008292,
        ty: -30.340803090765625,
        age: 3.6999999999999917,
        wallTimer: 0,
        parentId: 0,
        spawnR: 47.5,
        edible: false,
        stun: 0,
      },
    ],
    lock: 712,
    tells: [
      [712, 252.01666666675936],
      [742, 252.3166666667596],
    ],
    groups: [
      [712, { start: 252.01666666675936 }],
      [742, { start: 252.3166666667596 }],
    ],
  },
} satisfies Record<string, LockRepro>;

const RETIMED_BY = { seed396: 712, seed190: 314, seed211: 690 } as const;

/** That lock rebuilt in a Vein run on touch, the other tell moved to begin `frames` before it when given. */
function lockRepro(
  r: LockRepro,
  {
    frames,
    owner = r.lock,
    owed = false,
  }: { frames?: number; owner?: number; owed?: boolean } = {},
) {
  const sim = new Sim({ seed: 7, stageId: "vein" });
  sim.setTouchInput(true);
  sim.setPlayerRadius(r.player.r);
  sim.time = r.time;
  const t = threats(sim);
  const creatures = r.creatures.map(({ sp, ...c }) =>
    Object.assign(sim.debugSpawn(sp, c.x ?? 0, c.y ?? 0, c.r), c),
  );
  const stats = { ...deriveStats(new Map()), ...r.stats };
  const host: ThreatHost = {
    ...sim.threatHost(),
    time: r.time,
    touch: true,
    arenaR: r.arenaR,
    edibleR: r.edibleR,
    topSpeed: r.topSpeed,
    baseTop: r.baseTop,
    creatureSpeed: r.creatureSpeed,
    player: { ...r.player },
    creatures,
    byId: (id) => creatures.find((c) => c.id === id),
    steer: (body, mx, my, step) => stepPlayerVelocity(body, mx, my, stats, step, false),
  };
  const tells = t["tells"];
  for (const [id, start] of r.tells) {
    let from = start;
    const c = creatures.find((x) => x.id === id)!;
    if (frames !== undefined && id !== r.lock) {
      const shift = r.time - start - frames * dt;
      c.timer += shift;
      c.telegraph += shift;
      from = r.time - frames * dt;
    }
    tells.set(id, from);
  }
  for (const [id, g] of r.groups ?? []) {
    t["groups"].set(id, { start: g.start, firedAt: g.firedAt, shots: new Set() });
  }
  t.dispatch["last"] = owner;
  if (owed) {
    t["owed"].add(r.lock);
  }
  const c = creatures.find((x) => x.id === r.lock)!;
  const other = creatures.find((x) => x.id !== r.lock && tells.has(x.id));
  const left = other ? veinAttack(other)?.left : undefined;
  const releaseGap = left === undefined ? Number.NaN : left - c.timer;
  const credit = Math.max(0, veinReact(host) - (r.time - tells.get(r.lock)!));
  return { sim, t, host, c, releaseGap, credit };
}

describe("Vein dispatch", () => {
  it("sends one red hunter, after two quiet seconds, from off screen to a shoulder ahead of her, and it tells", () => {
    const pace = stageById("vein").feedPace!;
    const gains = pace.gains;
    pace.gains = [0.95, 0.82, 1.6, 1.9, 0.68];
    DEBUT.on = false;
    onTestFinished(() => {
      DEBUT.on = true;
      pace.gains = gains;
    });
    const sent = steadyLanes(() =>
      veinGrowth(0.51, () => dispatches(veinAt(20, ["neutrophil"]), 30)),
    );
    expect(sent.length).toBeGreaterThan(2);
    for (const s of sent) {
      expect(s.quiet).toBeGreaterThanOrEqual(VEIN_DISPATCH.quiet - 1e-6);
      expect(s.red).toBe(true);
      if (s.hidden) {
        expect(s.ahead).toBeGreaterThan(0);
      }
    }
    expect(sent.some((s) => s.hidden)).toBe(true);
    expect(sent.filter((s) => s.told).length / sent.length).toBeGreaterThan(0.4);
  });

  it("leaves the intro band alone", () => {
    const sim = veinAt(12, []);
    dispatches(sim, 12);
    expect(threats(sim).dispatch.metrics.sent).toBe(0);
  });

  it("keeps band 5 supplied with a red hunter", () => {
    const sent = dispatches(veinAt(52, ["bcell", "monocyte"]), 20);
    expect(sent.length).toBeGreaterThan(2);
    expect(sent.every((s) => s.red)).toBe(true);
  });
});

describe("Vein dispatch's band-5 keeper", () => {
  it("stays within its count through rapid reversals", () => {
    const sim = veinAt(52, ["bcell", "monocyte"]);
    const run = keepRun(
      sim,
      40,
      () => 52,
      (_s, t) => ({
        moveX: 0,
        moveY: Math.floor(t / 0.8) % 2 === 0 ? 1 : -1,
        lunge: false,
      }),
    );
    expect(run.over).toBe(0);
    expect(run.keepers).toBeLessThanOrEqual(VEIN_DISPATCH.keep.count);
    expect(run.kept).toBeGreaterThan(600);
  });

  it("is reused rather than replaced while she grows past it", () => {
    const sim = veinAt(48, ["bcell", "monocyte"]);
    const run = keepRun(sim, 40, ramp(48, 55.5, 36), (s) => lap(s));
    expect(run.over).toBe(0);
    expect(run.kept).toBeGreaterThan(600);
  });

  it("never lets a spill re-red an oversized body past the count", () => {
    const sim = veinAt(55.5, ["bcell", "monocyte"]);
    const run = keepRun(sim, 40, ramp(55.5, 48, 36), (s) => lap(s));
    expect(run.over).toBe(0);
    expect(run.kept).toBeGreaterThan(600);
  });

  it("holds to its count through the seed-129 growth (edible 51.9, then 54.56, then 57.91)", () => {
    const sim = veinAt(48, ["bcell", "monocyte"]);
    sim.applyMutation("receptor");
    const m = sim.edibleRadius() / sim.player.r;
    const run = keepRun(
      sim,
      20,
      (t) => seed129(t) / m,
      (s) => lap(s),
    );
    expect(run.over).toBe(0);
    expect(run.keepers).toBeLessThanOrEqual(VEIN_DISPATCH.keep.count);
    expect(run.kept).toBeGreaterThan(300);
  });

  it("leaves a keeper it cannot place untouched: its size, place and edibility", () => {
    const sim = veinAt(51.3, ["bcell", "monocyte"], 129);
    sim.applyMutation("receptor");
    const d = threats(sim).dispatch;
    for (let i = 0; i < 40 * 60 && d.keeperIds.length === 0; i++) {
      sim.setPlayerRadius(51.3);
      sim.setView(phone(sim));
      sim.step(dt, lap(sim));
      sim.drainEvents();
    }
    const k = sim.creatures.find((c) => c.id === d.keeperIds[0])!;
    expect(k).toBeDefined();
    for (const c of sim.creatures) {
      c.alive = c === k;
    }
    k.r *= 0.7;
    k.mode = 0;
    k.telegraph = 0;
    const p = sim.player;
    p.x = 870;
    p.y = 0;
    p.vx = 360;
    p.vy = 0;
    sim.setView(phone(sim));
    k.x = sim.view.x - k.r - 6.01;
    k.y = 0;
    k.vx = 0;
    k.vy = 0;
    sim.time += 10;
    const state = () => ({
      r: k.r,
      spawnR: k.spawnR,
      x: k.x,
      y: k.y,
      edible: k.edible,
      red: k.r >= sim.edibleRadius(),
      seen: touchesView(sim.view, k.x, k.y, k.r),
    });
    const before = state();
    expect(before).toMatchObject({ red: false, seen: false });
    d.update(sim.threatHost(), false, new Set());
    expect(d.hunterId).toBe(0);
    expect(state()).toEqual(before);
  });

  it("in band 5 lets only its own attacks hold the quiet, not an ambient one", () => {
    DEBUT.on = false;
    onTestFinished(() => {
      DEBUT.on = true;
    });
    expect(steadyLanes(() => ambientSends(40))).toHaveLength(0);
    const late = steadyLanes(() => ambientSends(52));
    expect(late.length).toBeGreaterThan(3);
    expect(Math.min(...late)).toBeGreaterThanOrEqual(VEIN_DISPATCH.quiet - 1e-6);
  });

  it("sends a B-cell that tells as soon as its read allows, never a 0.9 s settle later", () => {
    DEBUT.on = false;
    onTestFinished(() => {
      DEBUT.on = true;
    });
    const waits = steadyLanes(() => {
      const sim = veinAt(52, ["bcell", "monocyte"]);
      const d = threats(sim).dispatch;
      const waits: Array<number> = [];
      let hunter = 0;
      let at = 0;
      let seen = Number.NaN;
      for (let i = 0; i < 40 * 60; i++) {
        sim.setPlayerRadius(52);
        sim.setView(phone(sim));
        sim.step(dt, lap(sim));
        sim.drainEvents();
        if (d.hunterId !== 0 && d.hunterId !== hunter) {
          hunter = d.hunterId;
          at = sim.time;
          seen = Number.NaN;
        }
        const c = sim.creatures.find((x) => x.id === hunter);
        if (!c?.alive) {
          continue;
        }
        const v = sim.view;
        const full =
          c.x - c.r >= v.x && c.x + c.r <= v.x + v.w && c.y - c.r >= v.y && c.y + c.r <= v.y + v.h;
        if (full && Number.isNaN(seen)) {
          seen = sim.time;
        }
        if (c.telegraph > 0 && !Number.isNaN(seen) && sim.time - at < VEIN_DISPATCH.giveUp) {
          waits.push(sim.time - seen);
          hunter = -1;
        }
      }
      return waits;
    });
    expect(waits.length).toBeGreaterThan(3);
    expect(Math.max(...waits)).toBeLessThan(0.6);
  });

  it("exit-proves its own volley at lock whenever another attack is live", () => {
    const sim = veinAt(52, ["bcell", "monocyte"]);
    const t = threats(sim);
    const d = t.dispatch;
    let stray = sim.debugSpawn("antibody", 0, -900, 8);
    let locks = 0;
    let unproven = 0;
    for (let i = 0; i < 40 * 60; i++) {
      if (!stray.alive) {
        stray = sim.debugSpawn("antibody", 0, -900, 8);
      }
      stray.lifetime = Number.POSITIVE_INFINITY;
      stray.vx = 0;
      stray.vy = 0;
      sim.setPlayerRadius(52);
      sim.setView(phone(sim));
      const before = t.metrics.lockProofs;
      sim.step(dt, lap(sim));
      for (const e of sim.drainEvents()) {
        if (e.type === "attackLock" && d.owns(e.id)) {
          locks++;
          unproven += t.metrics.lockProofs === before ? 1 : 0;
        }
      }
    }
    expect(locks).toBeGreaterThan(3);
    expect(unproven).toBe(0);
  });

  it.each(["seed293", "seed521"] as const)(
    "owes a fresh reaction at its own volley's lock over a charge just begun (%s)",
    (name) => {
      const { sim, t, host, c, releaseGap, credit } = lockRepro(LOCK_REPROS[name]);
      expect(releaseGap).toBeGreaterThan(VEIN_THREAT.pairGap + VEIN_THREAT.pairSlack);
      expect(veinReact(host)).toBeCloseTo(0.4, 6);
      expect(veinExitClear(host, credit)).toBe(true);
      expect(veinExitClear(host, veinReact(host))).toBe(false);
      sim.drainEvents();
      expect(t.lockTell(c, host)).toBe(false);
      expect(sim.drainEvents()).toContainEqual({ type: "tellCancel", id: c.id, reason: "blocked" });
    },
  );

  it.each([1, 2])(
    "owes a fresh reaction when a second charge began %i frame(s) before its lock, releasing just outside the pair gap",
    (frames) => {
      const { sim, t, host, c, releaseGap, credit } = lockRepro(LOCK_REPROS.seed293, { frames });
      expect(releaseGap).toBeGreaterThan(VEIN_THREAT.pairGap + VEIN_THREAT.pairSlack);
      expect(releaseGap).toBeLessThan(VEIN_THREAT.pairGap + 0.1);
      expect(veinExitClear(host, credit)).toBe(true);
      sim.drainEvents();
      expect(t.lockTell(c, host)).toBe(false);
      expect(sim.drainEvents()).toContainEqual({ type: "tellCancel", id: c.id, reason: "blocked" });
    },
  );

  it.each(["seed396", "seed190", "seed211"] as const)(
    "carries the fresh reaction onto the retry of a partner its own lock retimed, over live shots (%s)",
    (name) => {
      const r = RETRY_REPROS[name];
      const before = lockRepro(r, { owner: RETIMED_BY[name] });
      expect(veinExitClear(before.host, veinReact(before.host))).toBe(false);
      const { sim, t, host, c } = lockRepro(r, { owner: RETIMED_BY[name], owed: true });
      sim.drainEvents();
      expect(t.lockTell(c, host)).toBe(false);
      expect(sim.drainEvents()).toContainEqual({ type: "tellCancel", id: c.id, reason: "blocked" });
      expect(t["owed"].has(c.id)).toBe(true);
    },
  );

  it("marks the partner its own lock retimes as owing a fresh reaction until it releases (seed 396: 712 retimes 742)", () => {
    const { sim, t, host, c } = lockRepro(RETRY_REPROS.seed396Lock);
    sim.drainEvents();
    t.lockTell(c, host);
    expect(sim.drainEvents()).toContainEqual({ type: "tellCancel", id: 742, reason: "blocked" });
    expect(t["owed"].has(742)).toBe(true);
    expect(t["owed"].has(c.id)).toBe(false);
  });

  it.each(["seed396", "seed190", "seed211"] as const)(
    "re-proves any lock made while another attack is live, unowned and unmarked, and retimes it on failure (%s)",
    (name) => {
      const r = RETRY_REPROS[name];
      const { sim, t, host, c, credit } = lockRepro(r, { owner: RETIMED_BY[name] });
      expect(t["owed"].has(c.id)).toBe(false);
      expect(veinExitClear(host, credit)).toBe(false);
      const proofs = t.metrics.lockProofs;
      sim.drainEvents();
      expect(t.lockTell(c, host)).toBe(false);
      expect(t.metrics.lockProofs).toBe(proofs + 1);
      expect(sim.drainEvents()).toContainEqual({ type: "tellCancel", id: c.id, reason: "blocked" });
    },
  );
});

/** A band-4 run swimming along +x through a red-cell run, turning back after `turnAt` seconds if set. */
function interceptRun(
  seed: number,
  turnAt: number | null,
  stick = 1,
  named: ReadonlyArray<string> = ["lymphocyte", "neutrophil", "bcell", "monocyte"],
) {
  const sim = veinAt(34, named, seed);
  sim.player.x = -500;
  sim.player.y = 0;
  for (let k = 0; k < 6; k++) {
    sim.debugSpawn("redcell", -150 + k * 60, k % 2 ? 20 : -20, 14);
  }
  const d = threats(sim).dispatch;
  const sent = new Set<number>();
  const tells: Array<{ now: number; lock?: number; need: number; fresh: number }> = [];
  const owedStood: Array<number> = [];
  const heldTells: Array<number> = [];
  let stood = 0;
  for (let i = 0; i < 14 * 60; i++) {
    sim.setView(phone(sim));
    const back = turnAt !== null && sim.time > turnAt;
    sim.step(dt, { moveX: back ? -stick : stick, moveY: 0, lunge: false });
    if (d.interceptorId) {
      sent.add(d.interceptorId);
    }
    const p = sim.player;
    const sp = len(p.vx, p.vy) || 1;
    for (const e of sim.drainEvents()) {
      if ((e.type !== "enemyWindup" && e.type !== "attackLock") || e.id !== d.interceptorId) {
        continue;
      }
      const c = sim.creatureById(e.id)!;
      const along = ((c.x - p.x) * p.vx + (c.y - p.y) * p.vy) / sp;
      if (e.type === "enemyWindup") {
        if (d.held(e.id)) {
          heldTells.push(e.id);
        }
        const since = (d as unknown as { frontSince?: number }).frontSince;
        tells.push({
          now: along,
          need: p.r + c.r,
          fresh: since === undefined ? -1 : sim.time - since,
        });
      } else if (tells.length > 0) {
        tells.at(-1)!.lock = along;
      }
    }
    stood = d.metrics.stoodDown;
    const standing = (d as unknown as { standing: number }).standing;
    if (standing && threats(sim)["owed"].has(standing)) {
      owedStood.push(standing);
    }
  }
  return { sent: sent.size, tells, heldTells, owedStood, stood, metrics: d.metrics };
}

describe("Vein band-4 interceptor", () => {
  it("starts its tell only from in front of her line, in view for a fresh reaction, and is still in front at its lock", () => {
    let sent = 0;
    let told = 0;
    for (const seed of [1, 3, 4, 5, 6, 7, 8]) {
      const run = interceptRun(seed, null, 0.3, ["bcell"]);
      sent += run.sent;
      told += run.tells.length;
      for (const t of run.tells) {
        expect(t.now).toBeGreaterThanOrEqual(t.need);
        expect(t.fresh).toBeGreaterThanOrEqual(VEIN_DISPATCH.intercept.fresh - 1e-6);
        if (t.lock !== undefined) {
          expect(t.lock).toBeGreaterThanOrEqual(t.need);
        }
      }
    }
    expect(sent).toBeGreaterThan(0);
    expect(told).toBeGreaterThan(0);
  });

  it("starts its tell only from in front when she turns back on it", () => {
    for (const seed of [1, 3, 4, 5, 6]) {
      for (const t of interceptRun(seed, 4).tells) {
        expect(t.now).toBeGreaterThanOrEqual(t.need - 1e-6);
      }
    }
  });

  it("stands down when it cannot get in front: it starts no tell while held, owes none, and swims off her line", () => {
    let stood = 0;
    for (const seed of [1, 3, 4, 5, 6]) {
      const run = interceptRun(seed, null);
      stood += run.stood;
      expect(run.heldTells).toEqual([]);
      expect(run.owedStood).toEqual([]);
    }
    expect(stood).toBeGreaterThan(0);
  });

  it("leaves every other hunter's tell to the usual rules", () => {
    const sim = veinAt(34, ["neutrophil"]);
    const d = threats(sim).dispatch;
    const n = sim.debugSpawn("neutrophil", sim.player.x - 200, sim.player.y, 50);
    const host = (sim as unknown as { threatHost(): ThreatHost }).threatHost();
    expect(d.fronts(n, host)).toBe(true);
  });

  it("sends no interceptor while switched off", () => {
    VEIN_DISPATCH.intercept.on = false;
    onTestFinished(() => {
      VEIN_DISPATCH.intercept.on = true;
    });
    for (const seed of [1, 3, 4]) {
      const run = interceptRun(seed, null);
      expect(run.sent).toBe(0);
      expect(run.metrics.stoodDown).toBe(0);
    }
  });
});

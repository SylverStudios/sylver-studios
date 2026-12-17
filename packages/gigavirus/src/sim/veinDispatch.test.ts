import { describe, expect, it } from "vite-plus/test";
import { len } from "./math.ts";
import { stepPlayerVelocity } from "./player.ts";
import { Sim } from "./sim.ts";
import { bodyRadius, SPECIES } from "./species.ts";
import { deriveStats } from "./stats.ts";
import { touchesView } from "./threatGate.ts";
import type { StageThreats, ThreatHost } from "./threatGate.ts";
import type { Creature, SimInput, ViewRect } from "./types.ts";
import { veinAttack } from "./veinBehaviors.ts";
import { VEIN_DISPATCH } from "./veinDispatch.ts";
import { veinExitClear, veinReact } from "./veinExit.ts";
import { VEIN_THREAT } from "./veinThreats.ts";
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

/** That lock rebuilt in a Vein run on touch, the other tell moved to begin `frames` before it when given. */
function lockRepro(r: LockRepro, frames?: number) {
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
  t.dispatch["last"] = r.lock;
  const c = creatures.find((x) => x.id === r.lock)!;
  const other = creatures.find((x) => x.id !== r.lock && tells.has(x.id))!;
  const releaseGap = veinAttack(other)!.left - c.timer;
  const credit = Math.max(0, veinReact(host) - (r.time - tells.get(r.lock)!));
  return { sim, t, host, c, releaseGap, credit };
}

describe("Vein dispatch", () => {
  it("sends one red hunter, after two quiet seconds, from off screen to a shoulder ahead of her, and it tells", () => {
    const sent = dispatches(veinAt(20, ["neutrophil"]), 30);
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
    expect(ambientSends(40)).toHaveLength(0);
    const late = ambientSends(52);
    expect(late.length).toBeGreaterThan(3);
    expect(Math.min(...late)).toBeGreaterThanOrEqual(VEIN_DISPATCH.quiet - 1e-6);
  });

  it("sends a B-cell that tells as soon as its read allows, never a 0.9 s settle later", () => {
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
      const { sim, t, host, c, releaseGap, credit } = lockRepro(LOCK_REPROS.seed293, frames);
      expect(releaseGap).toBeGreaterThan(VEIN_THREAT.pairGap + VEIN_THREAT.pairSlack);
      expect(releaseGap).toBeLessThan(VEIN_THREAT.pairGap + 0.1);
      expect(veinExitClear(host, credit)).toBe(true);
      sim.drainEvents();
      expect(t.lockTell(c, host)).toBe(false);
      expect(sim.drainEvents()).toContainEqual({ type: "tellCancel", id: c.id, reason: "blocked" });
    },
  );
});

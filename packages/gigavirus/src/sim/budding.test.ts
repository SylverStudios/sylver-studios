import { afterAll, beforeAll, describe, expect, it } from "vite-plus/test";
import type { SimEvent } from "./events.ts";
import { featForMutation, featMutations, lockedMutations } from "./meta/feats.ts";
import { MUTATION_TUNING as MT } from "./mutationTuning.ts";
import { Sim } from "./sim.ts";
import type { Creature, SimInput } from "./types.ts";
import { pinStagedEntrances } from "./stagedEntrances.ts";

const dt = 1 / 60;
const idle: SimInput = { moveX: 0, moveY: 0, lunge: false };

function quietSim(cards: Array<string>): Sim {
  const sim = new Sim({ seed: 1, view: { x: -300, y: -300, w: 600, h: 600 } });
  sim.graceEnabled = false;
  sim.clearCreatures();
  sim.drainEvents();
  for (const id of cards) {
    sim.applyMutation(id);
  }
  sim.player.x = 0;
  sim.player.y = 0;
  sim.setPlayerRadius(16);
  return sim;
}

function stepN(sim: Sim, n: number, input: SimInput | (() => SimInput) = idle): Array<SimEvent> {
  const events: Array<SimEvent> = [];
  for (let i = 0; i < n; i++) {
    sim.step(dt, typeof input === "function" ? input() : input);
    events.push(...sim.drainEvents());
  }
  return events;
}

function held(c: Creature): Creature {
  c.stun = 999;
  c.age = 1;
  return c;
}

/** One DASH along +x from the origin onto small prey just ahead. */
function dash(sim: Sim, bite = true): Array<SimEvent> {
  const p = sim.player;
  if (bite) {
    held(sim.debugSpawn("coccus", p.x + p.r + 4, p.y, 3));
  }
  const events = stepN(sim, 1, { moveX: 1, moveY: 0, lunge: true });
  return events.concat(stepN(sim, 3, { moveX: 1, moveY: 0, lunge: false }));
}

/** Held food at an offset from where you come to rest after the DASH, in your radii. */
function near(sim: Sim, dx: number, dy: number, r = 3, sp = "coccus"): Creature {
  const p = sim.player;
  while (Math.hypot(p.vx, p.vy) > 5) {
    sim.step(dt, idle);
    sim.drainEvents();
  }
  return held(sim.debugSpawn(sp, p.x + dx * p.r, p.y + dy * p.r, r));
}

function budProcs(sim: Sim): Record<string, number> {
  return sim.procs.snapshot().cards.budding ?? {};
}

describe("Budding", () => {
  let unpin: (() => void) | undefined;
  beforeAll(() => {
    unpin = pinStagedEntrances();
  });
  afterAll(() => unpin?.());
  it("leaves one bud where the DASH took off, on its first bite only", () => {
    const sim = quietSim(["budding"]);
    const events = dash(sim);
    const spawns = events.filter((e) => e.type === "budSpawn");
    expect(spawns).toHaveLength(1);
    expect(spawns[0]?.type === "budSpawn" && spawns[0].x === 0 && spawns[0].y === 0).toBe(true);
    expect(sim.budOut()).toBe(true);
    sim.player.lungeCd = 0;
    sim.player.lungeCharges = sim.stats.lungeCharges;
    const again = dash(sim);
    expect(again.some((e) => e.type === "budSpawn")).toBe(false);
    expect(budProcs(sim).spawns).toBe(1);
  });

  it("never buds off an empty DASH or a meal outside a DASH", () => {
    const empty = quietSim(["budding"]);
    expect(dash(empty, false).some((e) => e.type === "budSpawn")).toBe(false);
    const swim = quietSim(["budding"]);
    held(swim.debugSpawn("coccus", swim.player.r + 3, 0, 3));
    const events = stepN(swim, 20, { moveX: 1, moveY: 0, lunge: false });
    expect(events.some((e) => e.type === "eat")).toBe(true);
    expect(events.some((e) => e.type === "budSpawn")).toBe(false);
  });

  it("catches calm food once and pays it once, only when it comes home", () => {
    const sim = quietSim(["budding"]);
    const events = dash(sim);
    const food = [near(sim, -2, 2.5).id, near(sim, -3, -2.5).id];
    const caught: Array<number> = [];
    let returned: SimEvent | undefined;
    let paidStep = 0;
    let unpaidSteps = 0;
    for (let i = 0; i < 900 && !returned; i++) {
      const before = sim.player.mass;
      for (const e of stepN(sim, 1)) {
        events.push(e);
        if (e.type === "budCatch") {
          caught.push(e.id);
        }
        if (e.type === "budReturn") {
          returned = e;
        }
      }
      if (returned) {
        paidStep = sim.player.mass - before;
      } else if (sim.player.mass > before + 1e-9) {
        unpaidSteps++;
      }
    }
    expect(caught).toEqual(expect.arrayContaining(food));
    expect(new Set(caught).size).toBe(caught.length);
    expect(food.every((id) => sim.creatureById(id) === undefined)).toBe(true);
    expect(events.filter((e) => e.type === "eat" && caught.includes(e.id))).toEqual([]);
    expect(returned?.type === "budReturn" && returned.catches).toBe(caught.length);
    const gain = returned?.type === "budReturn" ? returned.gain : 0;
    expect(gain).toBeGreaterThan(0);
    expect(paidStep).toBeCloseTo(gain, 3);
    expect(unpaidSteps).toBe(0);
    expect(budProcs(sim)).toMatchObject({ spawns: 1, catches: caught.length, returns: 1 });
    expect(sim.budOut()).toBe(false);
  });

  it("banks its growth on the return: a paid return that fills the meter opens a level at once", () => {
    const sim = quietSim(["budding"]);
    dash(sim);
    near(sim, -2, 2.5);
    near(sim, -3, -2.5);
    const level = sim.player.level;
    const pending = sim.pendingLevels;
    let paid = false;
    for (let i = 0; i < 900 && !paid; i++) {
      sim.player.xp = sim.xpForNextLevel() - 0.01;
      paid = stepN(sim, 1).some((e) => e.type === "budReturn" && e.catches > 0);
    }
    expect(paid).toBe(true);
    expect(sim.player.level).toBe(level + 1);
    expect(sim.pendingLevels).toBe(pending + 1);
  });

  it("goes home after 3 catches", () => {
    const sim = quietSim(["budding"]);
    dash(sim);
    for (let i = 0; i < 5; i++) {
      near(sim, -2 - 0.6 * i, 2.5, 2.5);
    }
    const events = stepN(sim, 900);
    const ret = events.find((e) => e.type === "budReturn");
    expect(ret?.type === "budReturn" && ret.catches).toBe(MT.budding.catches);
    expect(events.filter((e) => e.type === "budCatch")).toHaveLength(MT.budding.catches);
  });

  it("never takes a body mid-attack, the Pup's claim, or food you are steering at", () => {
    const sim = quietSim(["budding"]);
    dash(sim);
    const busy = near(sim, -2, 2.5);
    busy.telegraph = 5;
    const reserved = near(sim, -3, -2.5);
    sim.mut.pupClaim = reserved.id;
    const events = stepN(sim, 120);
    expect(events.some((e) => e.type === "budCatch")).toBe(false);
    expect(sim.creatureById(busy.id) === busy && sim.creatureById(reserved.id) === reserved).toBe(
      true,
    );

    const mine = quietSim(["budding"]);
    dash(mine);
    const prey = near(mine, 0, 4);
    const p = mine.player;
    const toward = (): SimInput => ({ moveX: prey.x - p.x, moveY: prey.y - p.y, lunge: false });
    const chase = stepN(mine, 60, toward);
    expect(chase.some((e) => e.type === "budCatch" && e.id === prey.id)).toBe(false);
  });

  it("is lost, unpaid, when the feed ends", () => {
    const sim = quietSim(["budding"]);
    dash(sim);
    near(sim, -2, 2.5);
    const events = stepN(sim, 60);
    expect(events.some((e) => e.type === "budCatch")).toBe(true);
    const mass = sim.player.mass;
    sim.setPlayerRadius(sim.stage.criticalRadius + 1);
    const after = stepN(sim, 3);
    expect(after.some((e) => e.type === "budLost")).toBe(true);
    expect(after.some((e) => e.type === "budReturn")).toBe(false);
    expect(sim.budOut()).toBe(false);
    expect(budProcs(sim).lost).toBe(1);
    expect(sim.player.mass).toBeGreaterThan(mass - 1e-9);
  });

  it("starts no helper chain: a catch fires no Payload, Pup claim or second bud", () => {
    const sim = quietSim(["budding", "payload", "pup"]);
    dash(sim);
    near(sim, -2.5, 2, 15, "amoeba");
    near(sim, -1, 3.5, 16.5, "amoeba");
    const events = stepN(sim, 300);
    expect(events.some((e) => e.type === "budCatch")).toBe(true);
    expect(events.some((e) => e.type === "payload")).toBe(false);
    expect(events.filter((e) => e.type === "budSpawn")).toHaveLength(0);
  });

  it("opens with Second Wind on the Pouncer feat, and the Codex reads it from the same feat", () => {
    expect(lockedMutations([]).has("budding")).toBe(true);
    expect(lockedMutations(["pouncer"]).has("budding")).toBe(false);
    const feat = featForMutation("budding");
    expect(feat?.id).toBe("pouncer");
    expect(feat && featMutations(feat)).toContain("budding");
    expect(featForMutation("second_wind")?.id).toBe("pouncer");
  });
});

/** SLOP-19's #202 replays (handoffs/SLOP-19/bud202.mts): a bud out with one catch, then the case. */
function budReplay(kind: "death" | "spill" | "flip") {
  const sim = quietSim(kind === "flip" ? ["budding", "pup"] : ["budding"]);
  const p = sim.player;
  const tick = (i = 0) => {
    sim.step(dt, { moveX: i, moveY: 0, lunge: i !== 0 });
    return sim.drainEvents();
  };
  held(sim.debugSpawn("coccus", 20, 0, 3));
  tick(1);
  for (let i = 0; i < 65; i++) {
    tick();
  }
  const food = held(
    sim.debugSpawn(
      "amoeba",
      p.x,
      p.y + 3.6 * p.r,
      kind === "death" ? 6 : 0.985 * sim.edibleRadius(),
    ),
  );
  if (kind === "spill") {
    sim["despawn"](food);
  }
  tick();
  const red = held(sim.debugSpawn("amoeba", p.x - 16, p.y, 25));
  p.capsid = kind === "death" ? 1 : 3;
  p.invuln = 0;
  if (kind === "flip") {
    sim["despawn"](red);
    sim.godMode = true;
  }
  return { sim, tick };
}

describe("Budding: SLOP-19's #202 cases", () => {
  let unpin: (() => void) | undefined;
  beforeAll(() => {
    unpin = pinStagedEntrances();
  });
  afterAll(() => unpin?.());
  it("catches nothing a hit just made too big: the live edible radius is checked at the catch", () => {
    const { sim, tick } = budReplay("spill");
    const m = sim.mut;
    const p = sim.player;
    let late: Creature | undefined;
    let hit: Array<SimEvent> = [];
    for (let f = 0; f < 80 && hit.length === 0; f++) {
      p.invuln = 0;
      if (f === 73) {
        late = held(sim.debugSpawn("amoeba", m.budX - 10, m.budY, 0.985 * sim.edibleRadius()));
      }
      const ev = tick();
      if (ev.some((e) => e.type === "hit")) {
        hit = ev;
      }
    }
    expect(late).toBeDefined();
    expect(late!.r).toBeGreaterThan(sim.edibleRadius());
    expect(hit.some((e) => e.type === "budCatch")).toBe(false);
    expect(late!.alive).toBe(true);
    expect(m.budCatches).toBe(0);
  });

  it("loses the bud and its cargo once on a fatal contact", () => {
    const { sim, tick } = budReplay("death");
    const events: Array<SimEvent> = [];
    for (let f = 0; f < 180; f++) {
      events.push(...tick());
    }
    expect(sim.phase).toBe("dead");
    expect(events.some((e) => e.type === "budCatch")).toBe(true);
    expect(events.filter((e) => e.type === "budLost")).toHaveLength(1);
    expect(events.some((e) => e.type === "budReturn")).toBe(false);
    expect(sim.budOut()).toBe(false);
    expect(sim.mut.budCargo).toBe(0);
    expect(budProcs(sim).lost).toBe(1);
  });

  it("a bud's return alone flips a cell but starts no Pup claim or helper meal", () => {
    const { sim, tick } = budReplay("flip");
    const p = sim.player;
    const cell = held(sim.debugSpawn("amoeba", p.x + 3 * p.r, p.y, 1.005 * sim.edibleRadius()));
    const events: Array<SimEvent> = [];
    for (let f = 0; f < 440; f++) {
      events.push(...tick());
    }
    expect(events.some((e) => e.type === "budReturn")).toBe(true);
    expect(events.some((e) => e.type === "flip" && e.id === cell.id && e.edible)).toBe(true);
    expect(events.some((e) => e.type.startsWith("pup") && e.type !== "pupSpring")).toBe(false);
    expect(cell.alive).toBe(true);
  });

  it("growth of your own still lets the Pup claim the cell it flips", () => {
    const sim = quietSim(["pup"]);
    const p = sim.player;
    stepN(sim, 30);
    const cell = held(sim.debugSpawn("amoeba", p.x + 3 * p.r, p.y, 1.005 * sim.edibleRadius()));
    sim.setPlayerRadius(p.r * 1.02);
    const events = stepN(sim, 10);
    expect(events.some((e) => e.type === "flip" && e.id === cell.id && e.edible)).toBe(true);
    expect(events.some((e) => e.type === "pupClaim" && e.id === cell.id)).toBe(true);
  });
});

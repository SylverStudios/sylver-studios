import { describe, expect, it } from "vite-plus/test";
import type { SimEvent } from "./events.ts";
import { BoardPilot } from "./boardPilot.ts";
import { FEATS, featForMutation, featMutations, lockedMutations } from "./meta/feats.ts";
import { GENES } from "./meta/genes.ts";
import { beginRun } from "./meta/run.ts";
import { STRAINS } from "./meta/strains.ts";
import { defaultSave } from "./save.ts";
import { MUTATION_TUNING as MT } from "./mutationTuning.ts";
import { DASH_LED, MUTATIONS, mutationById, rollEvolutions } from "./mutations.ts";
import { buildContext, heldBuild, stackChange } from "./mutationText.ts";
import { Rng } from "./rng.ts";
import { Sim } from "./sim.ts";
import type { Creature, SimInput } from "./types.ts";

const dt = 1 / 60;
const idle: SimInput = { moveX: 0, moveY: 0, lunge: false };
const R = 16;
const placed = new Set<Creature>();

function quietSim(cards: Array<string>, opts: { stageId?: string; view?: Sim["view"] } = {}): Sim {
  const sim = new Sim({
    seed: 1,
    stageId: opts.stageId,
    view: opts.view ?? { x: -400, y: -400, w: 800, h: 800 },
  });
  sim.graceEnabled = false;
  sim.clearCreatures();
  sim.drainEvents();
  for (const id of cards) {
    sim.applyMutation(id);
  }
  sim.player.x = 0;
  sim.player.y = 0;
  sim.setPlayerRadius(R);
  stepN(sim, 2);
  return sim;
}

/** Steps with only the cells this test placed on the board: the stage's own spawns are taken off first. */
function stepN(sim: Sim, n: number, input: SimInput = idle): Array<SimEvent> {
  const events: Array<SimEvent> = [];
  for (let i = 0; i < n; i++) {
    for (const c of sim.creatures) {
      if (c.alive && !placed.has(c) && !sim.bossCreature()) {
        sim["despawn"](c);
      }
    }
    sim.step(dt, input);
    events.push(...sim.drainEvents());
  }
  return events;
}

function held(c: Creature): Creature {
  placed.add(c);
  c.stun = 999;
  c.age = 1;
  return c;
}

/** You swim east and eat a cell of `share` of your radius, on a DASH or not; returns the meal's events. */
function meal(sim: Sim, share: number, lunge = true, sp = "amoeba"): Array<SimEvent> {
  const p = sim.player;
  p.vx = sim.topSpeed();
  p.vy = 0;
  held(sim.debugSpawn(sp, p.x + p.r * 0.2, p.y, p.r * share));
  const events = stepN(sim, 1, { moveX: 1, moveY: 0, lunge });
  p.vx = 0;
  p.vy = 0;
  return events;
}

/** Let the last DASH end and its cooldown pass, so the next press is a fresh DASH. */
function readyDash(sim: Sim): void {
  for (let i = 0; i < 120 && sim.player.lungeActive > 0; i++) {
    stepN(sim, 1);
  }
  sim.player.lungeCd = 0;
  stepN(sim, 1);
}

function eatGain(events: ReadonlyArray<SimEvent>): number {
  return events.reduce((s, e) => s + (e.type === "eat" ? e.gain : 0), 0);
}

function lyso(sim: Sim): Record<string, number> {
  return sim.procs.snapshot().cards.lysogeny ?? {};
}

/** Put the player `dx` radii east of the host and step once there. */
function swimTo(sim: Sim, dx: number): Array<SimEvent> {
  sim.player.x = sim.host.x + dx * sim.player.r;
  sim.player.y = sim.host.y;
  return stepN(sim, 1);
}

/** Where Hive fills an Evolution menu before Pandemic: strain, which menu, feats; and how many of the sweep's menus. */
const HIVE_FILLS = {
  "prion second killing_leap": 12,
  "prion second killing_leap+stubborn": 12,
  "prion second none": 36,
  "prion second stubborn": 36,
};

describe("Lysogeny", () => {
  it("is the Evolution Killing Leap opens, alone; a save without the feat never sees it", () => {
    const def = MUTATIONS.find((m) => m.id === "lysogeny");
    expect(def?.rarity).toBe("evolution");
    expect(def?.implemented).toBe(true);
    const feat = featForMutation("lysogeny");
    expect(feat?.id).toBe("killing_leap");
    expect(feat && featMutations(feat)).toEqual(["lysogeny"]);
    expect(lockedMutations([]).has("lysogeny")).toBe(true);
    expect(lockedMutations(["killing_leap"]).has("lysogeny")).toBe(false);
    expect(lockedMutations([]).has("apex")).toBe(false);
    expect(featForMutation("apex")).toBeUndefined();
    expect(beginRun(defaultSave()).reserve).toEqual(new Set(["swarm"]));
    expect(
      beginRun({ ...defaultSave(), meta: { ...defaultSave().meta, feats: ["pandemic"] } }).reserve
        .size,
    ).toBe(0);
    const locked = lockedMutations([]);
    for (let seed = 1; seed <= 300; seed++) {
      const offer = new Sim({ seed, blocked: locked }).beginEvolution().map((m) => m.id);
      expect(offer).not.toContain("lysogeny");
    }
  });

  it("every Evolution menu keeps one card that pays without a DASH", () => {
    let dashMenus = 0;
    for (let seed = 1; seed <= 3000; seed++) {
      const menu = rollEvolutions(new Rng(seed), new Map(), 3);
      expect(menu).toHaveLength(3);
      expect(new Set(menu.map((m) => m.id)).size).toBe(3);
      expect(menu.every((m) => DASH_LED.has(m.id))).toBe(false);
      dashMenus += menu.filter((m) => DASH_LED.has(m.id)).length === 2 ? 1 : 0;
    }
    expect(dashMenus).toBeGreaterThan(0);
  });

  it("a DASH onto a band cell pays half now and plants a host carrying .75 of the meal where the cell was", () => {
    const control = quietSim([]);
    const full = eatGain(meal(control, 0.4));
    const sim = quietSim(["lysogeny"]);
    const events = meal(sim, 0.4);
    const ate = events.find((e) => e.type === "eat");
    expect(ate?.type === "eat" && ate.pounce).toBe(true);
    expect(eatGain(events)).toBeCloseTo(full * MT.lysogeny.now, 6);
    const plant = events.find((e) => e.type === "hostPlant");
    expect(plant).toBeDefined();
    if (plant?.type === "hostPlant" && ate?.type === "eat") {
      expect(plant.x).toBeCloseTo(ate.x, 6);
      expect(plant.y).toBeCloseTo(ate.y, 6);
    }
    expect(sim.host.state).toBe("unripe");
    expect(sim.host.carry).toBeCloseTo(full * MT.lysogeny.later, 6);
    expect(sim.host.owed).toBeCloseTo(full * MT.lysogeny.settle, 6);
    expect(lyso(sim)).toMatchObject({ planted: 1, "planted:feed": 1 });
  });

  it("an ordinary meal, or a DASH outside the .25-.60 band, is unchanged", () => {
    for (const [share, lunge] of [
      [0.4, false],
      [0.2, true],
      [0.65, true],
    ] as const) {
      const control = quietSim([]);
      const full = eatGain(meal(control, share, lunge));
      const sim = quietSim(["lysogeny"]);
      expect(eatGain(meal(sim, share, lunge))).toBeCloseTo(full, 6);
      expect(sim.host.state).toBe("none");
    }
  });

  it("ripens on your next distinct catch, and pays .75 once when you swim back through it: a payment, not a meal", () => {
    const sim = quietSim(["lysogeny"]);
    meal(sim, 0.4);
    const carry = sim.host.carry;
    expect(swimTo(sim, 0).some((e) => e.type === "hostCash")).toBe(false);
    swimTo(sim, 6);
    expect(swimTo(sim, 0).some((e) => e.type === "hostCash")).toBe(false);
    expect(sim.host.state).toBe("unripe");
    swimTo(sim, 6);
    const ripen = meal(sim, 0.1, false, "coccus");
    expect(ripen.some((e) => e.type === "hostRipen")).toBe(true);
    expect(sim.host.state).toBe("ripe");
    const mass = sim.player.mass;
    const back = swimTo(sim, 0);
    const cash = back.find((e) => e.type === "hostCash");
    expect(cash?.type === "hostCash" && cash.gain).toBeCloseTo(carry, 6);
    expect(sim.player.mass).toBeCloseTo(mass + carry, 6);
    expect(back.some((e) => e.type === "eat")).toBe(false);
    expect(sim.host.state).toBe("none");
    expect(lyso(sim)).toMatchObject({ planted: 1, ripened: 1, cashed: 1 });
  });

  it("never pays twice: the half, then .75 on return, and nothing after", () => {
    const control = quietSim([]);
    const full = eatGain(meal(control, 0.4));
    const sim = quietSim(["lysogeny"]);
    const m0 = sim.player.mass;
    const events = meal(sim, 0.4);
    swimTo(sim, 6);
    const coccus = meal(sim, 0.1, false, "coccus");
    events.push(...coccus, ...swimTo(sim, 0));
    for (let i = 0; i < 5; i++) {
      events.push(...swimTo(sim, 6), ...swimTo(sim, 0));
    }
    expect(events.filter((e) => e.type === "hostCash")).toHaveLength(1);
    expect(sim.player.mass - m0 - eatGain(coccus)).toBeCloseTo(
      full * (MT.lysogeny.now + MT.lysogeny.later),
      6,
    );
  });

  it("holds one host at a time: a second DASH meal while one is out pays in full and plants nothing", () => {
    const sim = quietSim(["lysogeny"]);
    meal(sim, 0.4);
    const first = { x: sim.host.x, y: sim.host.y };
    readyDash(sim);
    swimTo(sim, 6);
    const control = quietSim([]);
    meal(control, 0.4);
    control.setPlayerRadius(sim.player.r);
    control.player.x = sim.player.x;
    readyDash(control);
    const full = eatGain(meal(control, 0.4));
    const again = meal(sim, 0.4);
    const ate = again.find((e) => e.type === "eat");
    expect(ate?.type === "eat" && ate.pounce).toBe(true);
    expect(eatGain(again)).toBeCloseTo(full, 6);
    expect(again.some((e) => e.type === "hostPlant")).toBe(false);
    expect(sim.host).toMatchObject({ state: "ripe", x: first.x, y: first.y });
    expect(lyso(sim).planted).toBe(1);
  });

  it("starts no chain: cashing fires no Pup, Rush, Payload, Singularity, Chain, Bud, Hive or Fever, and no frenzy", () => {
    const cards = [
      "lysogeny",
      "pup",
      "rush",
      "payload",
      "singularity",
      "chain",
      "budding",
      "swarm",
      "fever",
    ];
    const sim = quietSim(cards);
    meal(sim, 0.4);
    swimTo(sim, 6);
    meal(sim, 0.1, false, "coccus");
    for (let i = 0; i < 30; i++) {
      stepN(sim, 1);
    }
    const p = sim.player;
    const edge = sim.edibleRadius();
    const flipped = held(
      sim.debugSpawn("amoeba", sim.host.x - 3 * R, sim.host.y + 3 * R, edge * 1.001),
    ).id;
    stepN(sim, 1);
    const before = {
      sing: sim.mut.singularityCount,
      heat: sim.mut.feverHeat,
      frenzy: p.frenzy,
      eaten: sim.run.eaten,
      pounces: sim.run.pounces,
    };
    const back = swimTo(sim, 0);
    expect(back.some((e) => e.type === "hostCash")).toBe(true);
    expect(back.some((e) => e.type === "flip" && e.edible)).toBe(true);
    const fired = back.filter((e) =>
      [
        "eat",
        "pupGo",
        "pupSpring",
        "rushPrime",
        "payload",
        "singularity",
        "chainBurst",
        "budSpawn",
        "hiveSend",
        "feverHeat",
        "feverVent",
        "frenzy",
        "ripple",
      ].includes(e.type),
    );
    expect(fired).toEqual([]);
    expect(sim.mut.pupClaim).not.toBe(flipped);
    expect(sim["pupSight"].has(flipped)).toBe(false);
    expect(sim["rushFlips"].has(flipped)).toBe(false);
    expect({
      sing: sim.mut.singularityCount,
      heat: sim.mut.feverHeat,
      frenzy: p.frenzy,
      eaten: sim.run.eaten,
      pounces: sim.run.pounces,
    }).toEqual(before);
  });

  it("banks its growth on the return: a cash-in that fills the meter opens a level at once", () => {
    const sim = quietSim(["lysogeny"]);
    meal(sim, 0.4);
    swimTo(sim, 6);
    meal(sim, 0.1, false, "coccus");
    const level = sim.player.level;
    const pending = sim.pendingLevels;
    sim.player.xp = sim.xpForNextLevel() - 0.1;
    expect(swimTo(sim, 0).some((e) => e.type === "hostCash")).toBe(true);
    expect(sim.player.level).toBe(level + 1);
    expect(sim.pendingLevels).toBe(pending + 1);
  });

  it("is untouchable: not a body, and no helper, bud or swarm unit over it cashes it", () => {
    const sim = quietSim(["lysogeny", "swarm", "budding"]);
    const bodies = sim.creatures.filter((c) => c.alive).length;
    meal(sim, 0.4);
    expect(sim.creatures.filter((c) => c.alive).length).toBe(bodies);
    expect(sim.creatures.some((c) => c.alive && c.x === sim.host.x && c.y === sim.host.y)).toBe(
      false,
    );
    swimTo(sim, 6);
    meal(sim, 0.1, false, "coccus");
    expect(sim.host.state).toBe("ripe");
    for (let i = 0; i < 20; i++) {
      for (const u of sim.swarm) {
        u.x = sim.host.x;
        u.y = sim.host.y;
      }
      sim.mut.budX = sim.host.x;
      sim.mut.budY = sim.host.y;
      expect(stepN(sim, 1).some((e) => e.type === "hostCash")).toBe(false);
    }
    expect(sim.host.state).toBe("ripe");
  });

  it("plants nothing where it would sit off the field or on a hazard, and pays the meal in full", () => {
    const control = quietSim([]);
    const full = eatGain(meal(control, 0.4));
    const sim = quietSim(["lysogeny"]);
    sim.player.x = sim.arenaR - R;
    const edge = meal(sim, 0.4);
    expect(eatGain(edge)).toBeCloseTo(full, 6);
    expect(edge.find((e) => e.type === "hostDecline")).toMatchObject({ why: "edge" });
    const hz = quietSim(["lysogeny"]);
    held(hz.debugSpawn("needle", R * 0.2 + R * 0.4, 0));
    const hazard = meal(hz, 0.4);
    expect(hazard.find((e) => e.type === "hostDecline")).toMatchObject({ why: "hazard" });
    expect(hz.host.state).toBe("none");
    expect(lyso(hz)["declined:hazard"]).toBe(1);
  });

  it("settles its unpaid half once at the phase boundary, before the Feast, with no XP after the lock", () => {
    const sim = quietSim(["lysogeny"]);
    meal(sim, 0.4);
    const owed = sim.host.owed;
    swimTo(sim, 6);
    meal(sim, 0.1, false, "coccus");
    sim.setPlayerRadius(sim.stage.criticalRadius + 1);
    const mass = sim.player.mass;
    const xp = sim.player.xp;
    const events = stepN(sim, 1);
    expect(sim.phase).toBe("critical");
    const settle = events.find((e) => e.type === "hostSettle");
    expect(settle).toMatchObject({ ripe: true });
    expect(sim.player.mass).toBeCloseTo(mass + owed, 6);
    expect(sim.player.xp).toBe(xp);
    expect(sim.host.state).toBe("none");
    const later = [...swimTo(sim, 6), ...swimTo(sim, 0)];
    expect(later.some((e) => e.type === "hostCash" || e.type === "hostSettle")).toBe(false);
    expect(lyso(sim)).toMatchObject({ settled: 1, "settled:ripe": 1 });
  });

  it("pays no XP after the lock: a host planted at critical mass cashes for growth only", () => {
    const sim = quietSim(["lysogeny"]);
    sim.setPlayerRadius(sim.stage.criticalRadius + 1);
    stepN(sim, 1);
    expect(sim.phase).toBe("critical");
    meal(sim, 0.4);
    expect(sim.host.state).toBe("unripe");
    swimTo(sim, 6);
    meal(sim, 0.1, false, "coccus");
    const xp = sim.player.xp;
    const mass = sim.player.mass;
    const back = swimTo(sim, 0);
    expect(back.some((e) => e.type === "hostCash")).toBe(true);
    expect(sim.player.mass).toBeGreaterThan(mass);
    expect(sim.player.xp).toBe(xp);
  });

  it("is lost, unpaid and logged, the tick you die", async () => {
    const { cortexArenaOf } = await import("./cortex/arena.ts");
    const sim = quietSim(["lysogeny"], {
      stageId: "cortex",
      view: { x: -240, y: -350, w: 480, h: 700 },
    });
    meal(sim, 0.4);
    expect(sim.host.state).toBe("unripe");
    sim.player.capsid = 1;
    sim.player.invuln = 0;
    sim.player.x = 0;
    cortexArenaOf(sim.twist)!.arcs.add({
      shape: 0,
      ax: 0,
      ay: -80,
      bx: 0,
      by: 80,
      width: 10,
      charge: 1.35,
      fire: 0.45,
      fade: 0.1,
      residue: 0,
    });
    const mass = sim.player.mass;
    const events: Array<SimEvent> = [];
    for (let f = 0; f < 300 && sim.player.alive; f++) {
      sim.player.x = 0;
      sim.player.y = 0;
      events.push(...stepN(sim, 1));
    }
    expect(sim.player.alive).toBe(false);
    const died = events.findIndex((e) => e.type === "death");
    const lost = events.findIndex((e) => e.type === "hostLost");
    expect(lost).toBeGreaterThanOrEqual(0);
    expect(lost).toBeLessThan(died);
    expect(sim.host.state).toBe("none");
    expect(sim.player.mass).toBeLessThanOrEqual(mass);
    expect(events.some((e) => e.type === "hostSettle" || e.type === "hostCash")).toBe(false);
    expect(lyso(sim).lost).toBe(1);
  });
  it("opens (SWIM BACK) only once you have swum clear: two catches in one DASH ripen it under you, unopened", () => {
    const sim = quietSim(["lysogeny"]);
    const p = sim.player;
    p.vx = sim.topSpeed();
    held(sim.debugSpawn("amoeba", p.x + p.r * 0.2, p.y, p.r * 0.4));
    held(sim.debugSpawn("coccus", p.x + p.r * 0.5, p.y, p.r * 0.1));
    const events = stepN(sim, 1, { moveX: 1, moveY: 0, lunge: true });
    expect(sim.host.state).toBe("ripe");
    expect(sim.host.away).toBe(false);
    expect(events.some((e) => e.type === "hostOpen")).toBe(false);
    const pilot = new BoardPilot(false, "return");
    expect(pilot["homeFor"](sim, 1e6, 0)).toBeNull();
    const clear = swimTo(sim, 6);
    expect(clear.filter((e) => e.type === "hostOpen")).toHaveLength(1);
    expect(pilot["homeFor"](sim, 1e6, 0)).not.toBeNull();
    expect(lyso(sim)).toMatchObject({ ripened: 1, opened: 1 });
  });

  it("gives up the way back to one flower for 4 s after 1 s without closing a quarter radius, then tries it again", () => {
    const sim = quietSim(["lysogeny"]);
    const p = sim.player;
    p.vx = sim.topSpeed();
    held(sim.debugSpawn("amoeba", p.x + p.r * 0.2, p.y, p.r * 0.4));
    held(sim.debugSpawn("coccus", p.x + p.r * 0.5, p.y, p.r * 0.1));
    stepN(sim, 1, { moveX: 1, moveY: 0, lunge: true });
    swimTo(sim, 6);
    expect(sim.host.state === "ripe" && sim.host.away).toBe(true);
    const pilot = new BoardPilot(false, "return");
    const home = () => pilot["homeFor"](sim, 1e6, 0);
    let at = 6;
    const stuck = () => {
      p.x = sim.host.x + at * p.r;
      p.y = sim.host.y;
      p.vx = 0;
      p.vy = 0;
    };
    stuck();
    expect(home()).not.toBeNull();
    for (let t = 0; t < 3; t += dt) {
      at -= 0.5 * dt;
      stuck();
      stepN(sim, 1);
      expect(home()).not.toBeNull();
    }
    const start = sim.time;
    let off = Number.NaN;
    while (sim.time - start < 2) {
      stuck();
      stepN(sim, 1);
      if (!home()) {
        off = sim.time;
        break;
      }
    }
    expect(off - start).toBeGreaterThan(0.4);
    expect(off - start).toBeLessThan(1.1);
    while (sim.time - off < 3.9) {
      stuck();
      stepN(sim, 1);
      expect(home()).toBeNull();
    }
    sim.host.at += 0.001;
    expect(home()).not.toBeNull();
    sim.host.at -= 0.001;
    while (sim.time - off < 4.1) {
      stuck();
      stepN(sim, 1);
    }
    expect(home()).not.toBeNull();
    expect(sim.host.state === "ripe" && sim.host.away).toBe(true);
  });

  it("no card, card value, feat, strain or gene line a player reads says Lunge: it is DASH", () => {
    const sim = new Sim({ seed: 1 });
    for (const def of MUTATIONS) {
      sim.applyMutation(def.id);
    }
    const ctx = buildContext(sim);
    const lines = [
      ...MUTATIONS.flatMap((d) => [
        d.name,
        d.short,
        stackChange(d, buildContext(new Sim({ seed: 1 }))) ?? "",
      ]),
      ...heldBuild(ctx).map((h) => h.value ?? ""),
      ...FEATS.flatMap((f) => [f.name, f.desc]),
      ...STRAINS.flatMap((st) => [st.name, st.tagline, ...st.rules]),
      ...GENES.flatMap((g) => [g.name, g.short, g.effect(1), g.effect(2)]),
    ];
    expect(lines.filter((l) => /lunge/i.test(l))).toEqual([]);
    expect(mutationById("apex").short).toContain("DASH");
    expect(featForMutation("lysogeny")?.desc).toContain("DASH");
    expect(lines.filter((l) => /DASH (cooldown|charge)/.test(l)).length).toBeGreaterThanOrEqual(4);
  });

  it("every Evolution menu offers three cards and one outside DASH, over every strain, feat set, Dormant state, first pick and seed", () => {
    const featSets = [
      [],
      ["killing_leap"],
      ["pandemic"],
      ["stubborn"],
      ["killing_leap", "pandemic"],
      ["killing_leap", "stubborn"],
      ["pandemic", "stubborn"],
      ["killing_leap", "pandemic", "stubborn"],
    ];
    let menus = 0;
    let withLyso = 0;
    const hive = new Map<string, number>();
    for (const strain of STRAINS) {
      for (const feats of featSets) {
        for (const dormant of [false, true]) {
          for (let seed = 1; seed <= 12; seed++) {
            const save = defaultSave();
            save.meta.strains = [...new Set([...save.meta.strains, strain.id])];
            save.meta.strain = strain.id;
            save.stats.stagesCleared = 3;
            save.stats.bossesDevoured = feats.includes("pandemic") ? 5 : 3;
            save.meta.feats = [...feats];
            const ctx = beginRun(save);
            const pairs = (reserve: ReadonlySet<string>) => {
              const opts = { seed, mods: ctx.mods, blocked: ctx.blocked, reserve };
              const first = new Sim(opts);
              if (dormant) {
                first.applyMutation("dormant");
              }
              const a = first.beginEvolution().map((m) => m.id);
              return a.map((pick) => {
                const sim = new Sim(opts);
                if (dormant) {
                  sim.applyMutation("dormant");
                }
                sim.beginEvolution();
                sim.applyEvolution(pick);
                const left = new Sim({ ...opts, stageId: "vein", carry: sim.carryOut() });
                return { a, b: left.beginEvolution().map((m) => m.id), left };
              });
            };
            const held = pairs(new Set());
            const live = pairs(ctx.reserve);
            const states = [
              { menu: live[0].a, was: held[0].a, which: "first" },
              ...live.map((l, i) => ({ menu: l.b, was: held[i].b, which: "second" })),
            ];
            for (const { menu, was, which } of states) {
              menus++;
              const tag = `${strain.id} ${feats.join("+") || "none"}${dormant ? " dormant" : ""} ${seed} ${which} ${menu.join(",")}`;
              expect(menu, tag).toHaveLength(3);
              expect(new Set(menu).size, tag).toBe(3);
              expect(
                menu.some((id) => !DASH_LED.has(id)),
                tag,
              ).toBe(true);
              withLyso += menu.includes("lysogeny") ? 1 : 0;
              if (was.length === 3 && was.some((id) => !DASH_LED.has(id))) {
                expect(menu, tag).toEqual(was);
              } else {
                expect(ctx.reserve.has("swarm"), tag).toBe(true);
                expect(menu, tag).toContain("swarm");
                const key = `${strain.id} ${which} ${feats.join("+") || "none"}${dormant ? " dormant" : ""}`;
                hive.set(key, (hive.get(key) ?? 0) + 1);
              }
            }
            for (const l of live) {
              expect(l.left.reserve).toBe(ctx.reserve);
            }
          }
        }
      }
    }
    expect(menus).toBe(3072);
    expect(withLyso).toBeGreaterThan(100);
    expect(Object.fromEntries(hive)).toEqual(HIVE_FILLS);
  });
});

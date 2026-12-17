import { describe, expect, it, onTestFinished } from "vite-plus/test";
import { botInput, viewFor } from "./bot.ts";
import { aliveCap, DEBUT } from "./director.ts";
import { Sim } from "./sim.ts";
import { SPECIES, speciesById } from "./species.ts";
import { stageById } from "./stages.ts";
import { TUNING } from "./tuning.ts";
import { buildModifiers } from "./meta/modifiers.ts";
import type { RunCarry } from "./progression.ts";
import type { SimInput } from "./types.ts";

const dt = 1 / 60;
const idle: SimInput = { moveX: 0, moveY: 0, lunge: false };

function holdAt(
  sim: Sim,
  progress: number,
  seconds: number,
  each: () => void = () => {},
  swim = false,
): void {
  const s = sim.stage;
  const r = s.startRadius + (s.criticalRadius - s.startRadius) * progress;
  for (let t = 0; t < seconds; t += dt) {
    sim.setPlayerRadius(r);
    sim.setView(viewFor(sim, 0.46));
    sim.step(dt, swim ? botInput(sim, { skill: 1 }) : idle);
    each();
  }
}

/** The swimmer radius at a Vein progress. */
function radius(progress: number | undefined): number {
  return 10 + 46 * (progress ?? 0);
}

describe("Vein size windows", () => {
  it("prepare the lymphocyte from r14, the neutrophil from r18, the B-cell from r24 and the monocyte from r32.5, at 1.60/1.75/1.90/2.05 of her radius", () => {
    expect(radius(SPECIES.lymphocyte.minProgress)).toBeCloseTo(14, 1);
    expect(radius(SPECIES.neutrophil.minProgress)).toBeCloseTo(18, 1);
    expect(radius(SPECIES.bcell.minProgress)).toBeCloseTo(24, 1);
    expect(radius(SPECIES.monocyte.minProgress)).toBeCloseTo(32.5, 1);
    expect(stageById("vein").debuts).toEqual({
      redcell: { ratio: 1.45, from: 11 },
      lymphocyte: { ratio: 1.6 },
      neutrophil: { ratio: 1.75 },
      bcell: { ratio: 1.9 },
      monocyte: { ratio: 2.05 },
    });
  });

  it("allow 12 lymphocytes, 12 neutrophils, 5 monocytes and 8 B-cells, and never more", () => {
    expect(
      [SPECIES.lymphocyte, SPECIES.neutrophil, SPECIES.monocyte, SPECIES.bcell].map(
        (d) => d.maxAlive,
      ),
    ).toEqual([12, 12, 5, 8]);
    const sim = new Sim({ seed: 8, stageId: "vein" });
    sim.godMode = true;
    const most: Record<string, number> = {};
    holdAt(
      sim,
      0.6,
      60,
      () => {
        const n: Record<string, number> = {};
        for (const c of sim.creatures) {
          if (c.alive) {
            n[c.species.id] = (n[c.species.id] ?? 0) + 1;
          }
        }
        for (const [id, k] of Object.entries(n)) {
          most[id] = Math.max(most[id] ?? 0, k);
        }
      },
      true,
    );
    for (const d of [SPECIES.lymphocyte, SPECIES.neutrophil, SPECIES.monocyte, SPECIES.bcell]) {
      expect(most[d.id] ?? 0).toBeLessThanOrEqual(d.maxAlive);
    }
    expect(most.neutrophil ?? 0).toBeGreaterThan(0);
    expect(most.bcell ?? 0).toBeGreaterThan(0);
  });

  it("ask for larger bodies at a .38 share by the end of the feed", () => {
    expect(stageById("vein").director?.largerShareStart).toBe(0.65);
    expect(stageById("vein").director?.largerShareEnd).toBe(0.38);
  });

  it("open the Vein with a 12 s grace and 7 s fade, apart from the Dish's 5 s pocket", () => {
    const vein = new Sim({ seed: 2, stageId: "vein" });
    vein.godMode = true;
    holdAt(vein, 0, 11.9);
    expect(vein.inGraceWindow()).toBe(true);
    holdAt(vein, 0, 0.3);
    expect(vein.inGraceWindow()).toBe(false);
    expect(vein.graceRadius()).toBeGreaterThan(0);
    holdAt(vein, 0, 7);
    expect(vein.graceRadius()).toBe(0);
    expect(stageById("dish").director?.graceTime).toBe(5);
    expect(stageById("dish").director?.graceFadeTime).toBe(4);
    expect(TUNING.director.graceTime).toBe(20);
    expect(TUNING.director.graceFadeTime).toBe(15);
  });

  it("space the Vein's first looks at least 3 s apart and keep the default 2.5 s elsewhere", () => {
    expect(TUNING.director.debutGap).toBe(2.5);
    expect(stageById("vein").director?.debutGap).toBe(3);
    const sim = new Sim({ seed: 2, stageId: "vein" });
    sim.godMode = true;
    const times: Array<number> = [];
    for (const at of [0.1, 0.19, 0.32, 0.5]) {
      holdAt(
        sim,
        at,
        15,
        () => {
          for (const e of sim.drainEvents()) {
            if (e.type === "threatDebut") {
              times.push(sim.time);
            }
          }
        },
        true,
      );
    }
    expect(times.length).toBeGreaterThanOrEqual(3);
    for (let k = 1; k < times.length; k++) {
      expect(times[k] - times[k - 1]).toBeGreaterThanOrEqual(3 - 1e-9);
    }
  });

  it("keep the Macrophage's supporting caps at 10/4/2/3 and the new caps in the feed", () => {
    const hunters = [SPECIES.lymphocyte, SPECIES.neutrophil, SPECIES.monocyte, SPECIES.bcell];
    expect(hunters.map((d) => aliveCap({ bossActive: false }, d))).toEqual([12, 12, 5, 8]);
    expect(hunters.map((d) => aliveCap({ bossActive: true }, d))).toEqual([10, 4, 2, 3]);
    expect(aliveCap({ bossActive: true }, SPECIES.amoeba)).toBe(SPECIES.amoeba.maxAlive);
  });

  it.each([51, 92])(
    "space an idle player's first looks 3 s apart once the late monocyte supply starts (seed %i)",
    (seed) => {
      DEBUT.on = false;
      onTestFinished(() => {
        DEBUT.on = true;
      });
      const sim = new Sim({ seed, stageId: "vein" });
      sim.godMode = true;
      const looks = new Map<string, number>();
      holdAt(sim, 0.5, 35, () => {
        const v = sim.view;
        for (const c of sim.creatures) {
          const inside = c.x > v.x && c.x < v.x + v.w && c.y > v.y && c.y < v.y + v.h;
          if (c.alive && (c.species.minProgress ?? 0) > 0 && inside && !looks.has(c.species.id)) {
            looks.set(c.species.id, sim.time);
          }
        }
      });
      const times = [...looks.values()].sort((a, b) => a - b);
      expect(times.length).toBeGreaterThanOrEqual(2);
      for (let k = 1; k < times.length; k++) {
        expect(times[k] - times[k - 1]).toBeGreaterThanOrEqual(3 - 1e-9);
      }
    },
  );

  it.each([2, 5, 9])(
    "introduce one new species at a time, 3 s after the last first look, and never attack before its callout (seed %i)",
    (seed) => {
      const sim = new Sim({ seed, stageId: "vein" });
      sim.godMode = true;
      const looks = new Map<string, number>();
      const debuts = new Map<string, number>();
      const attacks = new Map<string, number>();
      holdAt(
        sim,
        0.55,
        90,
        () => {
          for (const e of sim.drainEvents()) {
            if (e.type === "threatDebut") {
              debuts.set(e.species, sim.time);
            }
            if (e.type === "alert" || e.type === "enemyWindup") {
              const kind = sim.creatureById(e.id)?.species.id;
              if (kind && !attacks.has(kind)) {
                attacks.set(kind, sim.time);
              }
            }
          }
          const v = sim.view;
          for (const c of sim.creatures) {
            const inside = c.x > v.x && c.x < v.x + v.w && c.y > v.y && c.y < v.y + v.h;
            if (c.alive && (c.species.minProgress ?? 0) > 0 && inside && !looks.has(c.species.id)) {
              looks.set(c.species.id, sim.time);
            }
          }
        },
        true,
      );
      const times = [...looks.values()].sort((a, b) => a - b);
      expect(times.length).toBeGreaterThanOrEqual(3);
      for (let k = 1; k < times.length; k++) {
        expect(times[k] - times[k - 1]).toBeGreaterThanOrEqual(3 - 1e-9);
      }
      expect(attacks.size).toBeGreaterThan(0);
      for (const [kind, at] of attacks) {
        expect(debuts.get(kind) ?? Infinity).toBeLessThanOrEqual(at);
      }
    },
  );

  it.each([5, 7, 11])(
    "announce each first example in ladder order at its ratio, fully in view, and keep every class's first tell a debut gap from another class's announcement (seed %i)",
    (seed) => {
      const sim = new Sim({ seed, stageId: "vein" });
      sim.godMode = true;
      const plan = stageById("vein").debuts ?? {};
      const debuts: Array<[string, number]> = [];
      const firsts: Array<[string, number]> = [];
      const told = new Set<string>();
      for (const at of [0.1, 0.19, 0.32, 0.5]) {
        holdAt(
          sim,
          at,
          20,
          () => {
            for (const e of sim.drainEvents()) {
              const c = e.type === "threatDebut" ? sim.creatureById(e.id) : undefined;
              if (c) {
                debuts.push([c.species.id, sim.time]);
                const ratio = plan[c.species.id]?.ratio ?? 0;
                expect(Math.abs(c.r / sim.player.r - ratio)).toBeLessThanOrEqual(0.05 + 1e-9);
                expect(c.r).toBeGreaterThanOrEqual(sim.edibleRadius());
                const v = sim.view;
                expect(c.x - c.r).toBeGreaterThanOrEqual(v.x);
                expect(c.x + c.r).toBeLessThanOrEqual(v.x + v.w);
                expect(c.y + c.r).toBeLessThanOrEqual(v.y + v.h);
              }
              if (e.type === "alert" || e.type === "enemyWindup") {
                const kind = sim.creatureById(e.id)?.species.id;
                if (kind && kind in plan && !told.has(kind)) {
                  told.add(kind);
                  firsts.push([kind, sim.time]);
                }
              }
            }
          },
          true,
        );
      }
      expect(debuts.length).toBeGreaterThanOrEqual(3);
      const rungs = Object.keys(plan).filter((id) => (speciesById(id)?.minProgress ?? 0) > 0);
      const order = debuts.flatMap(([id]) => (rungs.includes(id) ? [rungs.indexOf(id)] : []));
      expect(order).toEqual([...order].sort((a, b) => a - b));
      expect(firsts.length).toBeGreaterThan(0);
      for (const [told, t] of firsts) {
        for (const [shown, d] of debuts) {
          if (told !== shown) {
            expect(Math.abs(t - d)).toBeGreaterThanOrEqual(3 - 1e-9);
          }
        }
      }
    },
  );
});

const FULL_BANK = {
  membrane: 2,
  agility: 3,
  medium: 3,
  quick: 3,
  headstart: 3,
  reroll: 2,
  banish: 2,
  primed: 1,
  repair: 1,
  wider: 1,
};

/** The full-bank arrival at numeric seed 3, lane 3 of the Vein board (SLOP-19's live trace). */
const SEED3_LANE3: RunCarry = {
  seed: 3,
  stacks: [
    ["chemotaxis", 1],
    ["receptor", 1],
    ["spores", 1],
    ["flagella", 1],
    ["capsid", 1],
  ],
  picked: ["chemotaxis", "receptor", "spores", "flagella", "capsid"],
  score: 5578.164338712793,
  run: {
    eaten: 128,
    maxFrenzy: 42,
    grazes: 3,
    hitsTaken: 2,
    lunges: 46,
    pounces: 39,
    maxRadius: 73.98067018234646,
    bossesDevoured: 1,
    timeAlive: 167.2833333333586,
    stagesCleared: 1,
  },
  capsid: 5,
  maxCapsid: 6,
  dormantUsed: false,
  level: 6,
};

const LADDERED = new Set(["lymphocyte", "neutrophil", "bcell", "monocyte"]);

/**
 * A whole Vein feed with the bot at phone shape, refilled to two capsid: every hit or body contact
 * by a laddered class before its card, and every card shown with a second red body of its class in view.
 */
function entrances(seed: number, carry?: RunCarry) {
  const sim = new Sim({
    seed,
    stageId: "vein",
    carry,
    mods: buildModifiers(FULL_BANK, "classic", 0),
  });
  const named = new Set<string>();
  const early: Array<string> = [];
  const crowded: Array<string> = [];
  let cards = 0;
  for (let i = 0; i < 150 * 60 && sim.phase === "feed" && sim.player.alive; i++) {
    sim.setView(viewFor(sim, 393 / 681));
    const p = sim.player;
    if (p.maxCapsid >= 2) {
      p.capsid = Math.max(p.capsid, 2);
    }
    sim.step(dt, botInput(sim, { skill: 1 }));
    const er = sim.edibleRadius();
    const v = sim.view;
    for (const e of sim.drainEvents()) {
      if (e.type === "threatDebut" && LADDERED.has(e.species)) {
        cards++;
        named.add(e.species);
        const others = sim.creatures.filter(
          (c) =>
            c.alive &&
            c.id !== e.id &&
            c.species.id === e.species &&
            c.r >= er &&
            c.x + c.r > v.x &&
            c.x - c.r < v.x + v.w &&
            c.y + c.r > v.y &&
            c.y - c.r < v.y + v.h,
        );
        if (others.length > 0) {
          crowded.push(`${e.species} at ${sim.time.toFixed(2)}`);
        }
      }
      if (e.type === "hit") {
        const by = sim.creatureById(e.byId);
        const kind = by?.species.id === "antibody" ? "bcell" : by?.species.id;
        if (kind && LADDERED.has(kind) && !named.has(kind)) {
          early.push(`${kind} ${e.byId} hit at ${sim.time.toFixed(2)}`);
        }
      }
    }
    for (const c of sim.creatures) {
      if (
        c.alive &&
        LADDERED.has(c.species.id) &&
        !named.has(c.species.id) &&
        c.r >= er &&
        Math.hypot(c.x - p.x, c.y - p.y) < (c.r + p.r) * 0.84
      ) {
        early.push(`${c.species.id} ${c.id} touched at ${sim.time.toFixed(2)}`);
      }
    }
  }
  return { early, crowded, cards };
}

describe("Vein entrances", () => {
  it("lets no laddered class hit or touch her before its card on the full-bank seed 3, lane 3 arrival", () => {
    const run = entrances(3, SEED3_LANE3);
    expect(run.cards).toBeGreaterThan(0);
    expect(run.early).toEqual([]);
    expect(run.crowded).toEqual([]);
  });

  it("over the board seeds, has no pre-name hit or touch by a laddered class and no card with a second red body of its class in view", () => {
    let cards = 0;
    const early: Array<string> = [];
    const crowded: Array<string> = [];
    for (const seed of [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]) {
      const run = entrances(seed);
      cards += run.cards;
      early.push(...run.early.map((x) => `seed ${seed}: ${x}`));
      crowded.push(...run.crowded.map((x) => `seed ${seed}: ${x}`));
    }
    expect(cards).toBeGreaterThan(24);
    expect(early).toEqual([]);
    expect(crowded).toEqual([]);
  }, 60_000);
});

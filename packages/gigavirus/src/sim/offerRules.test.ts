import { describe, expect, it } from "vite-plus/test";
import type { SimEvent } from "./events.ts";
import { lockedMutations } from "./meta/feats.ts";
import { FEATS } from "./meta/feats.ts";
import { causeOfDeath, nextGoal } from "./meta/goals.ts";
import { GENES, defaultGene } from "./meta/genes.ts";
import { buildModifiers } from "./meta/modifiers.ts";
import { RunContext } from "./meta/run.ts";
import { CHANGES_PLAY, MUTATIONS, mutationById, rollDraft } from "./mutations.ts";
import type { MutationDef } from "./mutations.ts";
import { buildContext, heldValue, stackChange } from "./mutationText.ts";
import { Rng } from "./rng.ts";
import { defaultSave } from "./save.ts";
import { Sim } from "./sim.ts";
import { deriveStats } from "./stats.ts";
import type { Creature, SimInput } from "./types.ts";

const dt = 1 / 60;
const idle: SimInput = { moveX: 0, moveY: 0, lunge: false };
const RANK = ["common", "rare", "epic", "evolution"];

function quietSim(seed = 1): Sim {
  const sim = new Sim({ seed, view: { x: -150, y: -100, w: 300, h: 200 } });
  sim.clearCreatures();
  sim.drainEvents();
  return sim;
}

function stepN(sim: Sim, n: number): Array<SimEvent> {
  const events: Array<SimEvent> = [];
  for (let i = 0; i < n; i++) {
    sim.step(dt, idle);
    events.push(...sim.drainEvents());
  }
  return events;
}

function warned(sim: Sim, c: Creature): Creature {
  const gate = sim.stageThreats!.gate;
  gate.cue.start(c.id, sim.time - gate.hidden);
  gate.seen.add(c.id);
  return c;
}

function changesPlay(offer: ReadonlyArray<MutationDef>): boolean {
  return offer.some((def) => CHANGES_PLAY.has(def.id));
}

function prionSim(seed: number): Sim {
  const save = defaultSave();
  save.meta.feats.push(...FEATS.map((f) => f.id));
  const ctx = new RunContext(save.meta, save.stats, { strain: "prion", resistance: 0 });
  return new Sim({ seed, mods: ctx.mods, blocked: ctx.blocked });
}

function offered(sim: Sim, rolls: number): Set<string> {
  const seen = new Set<string>();
  for (let i = 0; i < rolls; i++) {
    for (const def of sim.rollDraft()) {
      seen.add(def.id);
    }
  }
  return seen;
}

function ctxFor(stacks: Record<string, number>, choices = 3, maxCapsid = 3) {
  return {
    stacks: new Map(Object.entries(stacks)),
    lungeCooldownMult: 1,
    fixedCapsid: 0,
    maxCapsid,
    choices,
    dormantUsed: false,
    radius: 10,
  };
}

function stormTick(seed: number, setup: (sim: Sim) => void): Sim {
  const sim = quietSim(seed);
  sim.applyMutation("storm");
  sim.setPlayerRadius(10);
  setup(sim);
  sim.drainEvents();
  sim.player.stormTimer = 0.001;
  const events = stepN(sim, 1);
  expect(events.some((e) => e.type === "nova")).toBe(true);
  return sim;
}

function pullsAt(stacks: number, distance: number): boolean {
  const speed = (chemotaxis: number): number => {
    const sim = quietSim(3);
    for (let i = 0; i < chemotaxis; i++) {
      sim.applyMutation("chemotaxis");
    }
    sim.setPlayerRadius(10);
    const prey = sim.debugSpawn("coccus", sim.player.x + distance, sim.player.y, 3);
    prey.stun = 999;
    sim.step(dt, idle);
    return prey.vx;
  };
  return speed(stacks) < speed(0) - 1e-6;
}

describe("dead stacks", () => {
  it("caps Molting Shock at one stack, even from an old carried run", () => {
    expect(mutationById("molt").maxStacks).toBe(1);
    const sim = quietSim();
    sim.applyMutation("molt");
    sim.applyMutation("molt");
    expect(sim.stacks.get("molt")).toBe(1);
    const carry = sim.carryOut();
    carry.stacks = [["molt", 3]];
    const next = new Sim({ seed: 1, stageId: "vein", carry });
    expect(next.stacks.get("molt")).toBe(1);
  });

  it("gives every remaining stackable mutation a stat change on every stack", () => {
    for (const def of MUTATIONS.filter((m) => m.maxStacks > 1)) {
      for (let n = 0; n < def.maxStacks; n++) {
        const before = JSON.stringify(deriveStats(new Map([[def.id, n]])));
        const after = JSON.stringify(deriveStats(new Map([[def.id, n + 1]])));
        expect(after, `${def.id} stack ${n + 1}`).not.toBe(before);
      }
    }
  });
});

describe("dead offers", () => {
  it("never offers Molting Shock or Titan to Prion unless an unused Dormant Spore can save it", () => {
    const sim = prionSim(11);
    expect(offered(sim, 300).has("molt")).toBe(false);
    for (let i = 0; i < 60; i++) {
      expect(sim.beginEvolution().map((m) => m.id)).not.toContain("titan");
    }
    sim.applyMutation("dormant");
    expect(sim.deadOffers().has("molt")).toBe(false);
    expect(sim.deadOffers().has("titan")).toBe(false);
    sim.player.dormantUsed = true;
    expect(sim.deadOffers().has("molt")).toBe(true);
    expect(sim.deadOffers().has("titan")).toBe(true);
  });

  it("still offers Molting Shock and Titan to strains with real Capsid", () => {
    const sim = new Sim({ seed: 11 });
    expect(sim.deadOffers().size).toBe(0);
    expect(offered(sim, 300).has("molt")).toBe(true);
  });

  it("drops Hypermutation from the last practical draft of the final stage", () => {
    const last = new Sim({ seed: 4, stageId: "cortex" });
    expect(last.finalStage).toBe(true);
    last.setPlayerRadius(last.stage.criticalRadius - 0.2);
    last.pendingLevels = 1;
    expect(last.draftsAhead()).toBe(false);
    expect(offered(last, 300).has("hypermutation")).toBe(false);
    last.pendingLevels = 2;
    expect(last.draftsAhead()).toBe(true);
    expect(offered(last, 300).has("hypermutation")).toBe(true);
    const early = new Sim({ seed: 4, stageId: "cortex" });
    early.pendingLevels = 1;
    expect(early.draftsAhead()).toBe(true);
    const dish = new Sim({ seed: 4 });
    dish.setPlayerRadius(dish.stage.criticalRadius - 0.2);
    dish.pendingLevels = 1;
    expect(dish.draftsAhead()).toBe(true);
  });
});

describe("first draft", () => {
  it("always holds a targeting or pathing mutation on a fresh save", () => {
    const locked = lockedMutations([]);
    for (let seed = 1; seed <= 300; seed++) {
      const sim = new Sim({ seed, blocked: locked });
      sim.pendingLevels = 1;
      sim.player.level = 2;
      expect(sim.firstDraft()).toBe(true);
      expect(changesPlay(sim.rollDraft()), `seed ${seed}`).toBe(true);
    }
  });

  it("swaps only the lowest-rarity card and keeps the rest of the deal", () => {
    const locked = lockedMutations([]);
    let swapped = 0;
    for (let seed = 1; seed <= 300; seed++) {
      const plain = rollDraft(new Rng(seed), new Map(), 1, 3, locked);
      const sure = rollDraft(new Rng(seed), new Map(), 1, 3, locked, true);
      if (changesPlay(plain)) {
        expect(sure).toEqual(plain);
        continue;
      }
      swapped++;
      const diff = sure.flatMap((def, i) => (def === plain[i] ? [] : [i]));
      expect(diff).toHaveLength(1);
      const low = Math.min(...plain.map((def) => RANK.indexOf(def.rarity)));
      expect(RANK.indexOf(plain[diff[0]].rarity)).toBe(low);
      expect(CHANGES_PLAY.has(sure[diff[0]].id)).toBe(true);
    }
    expect(swapped).toBeGreaterThan(30);
  });

  it("does not force later drafts", () => {
    const sim = new Sim({ seed: 3, blocked: lockedMutations([]) });
    sim.player.level = 3;
    sim.pendingLevels = 1;
    expect(sim.firstDraft()).toBe(false);
    let plain = 0;
    for (let i = 0; i < 200; i++) {
      plain += changesPlay(sim.rollDraft()) ? 0 : 1;
    }
    expect(plain).toBeGreaterThan(0);
  });
});

describe("Cytokine Storm", () => {
  it("shrinks threats only and spares edible prey", () => {
    const sim = quietSim();
    sim.applyMutation("storm");
    sim.godMode = true;
    const threat = sim.debugSpawn("amoeba", 100, 0, 30);
    const food = sim.debugSpawn("coccus", -110, 60, 4);
    threat.stun = 999;
    food.stun = 999;
    const events = stepN(sim, Math.ceil(20.05 / dt));
    expect(events.some((e) => e.type === "nova")).toBe(true);
    expect(threat.r).toBeCloseTo(24, 3);
    expect(food.alive).toBe(true);
    expect(food.r).toBe(4);
  });

  it("spares a target that the player outgrows by eating on the nova's own tick", () => {
    let target: Creature | undefined;
    const sim = stormTick(9, (s) => {
      const p = s.player;
      s.debugSpawn("coccus", p.x + 12, p.y, 8).stun = 999;
      target = s.debugSpawn("bacillus", p.x + 80, p.y, 10.1);
      target.stun = 999;
      expect(target.edible).toBe(false);
    });
    expect(sim.player.r).toBeGreaterThan(10.1);
    expect(target?.r).toBe(10.1);
  });

  it("taxes a target that stops being edible when a hit shrinks the player on the nova's own tick", () => {
    let target: Creature | undefined;
    const sim = stormTick(9, (s) => {
      const p = s.player;
      warned(s, s.debugSpawn("amoeba", p.x + 20, p.y, 16)).stun = 999;
      target = s.debugSpawn("bacillus", p.x - 80, p.y, 9.8);
      target.stun = 999;
      expect(target.edible).toBe(true);
    });
    expect(sim.player.r).toBeLessThan(9.8);
    expect(target?.r).toBeCloseTo(9.8 * 0.8, 3);
  });

  it("spares what a lunging Apex Predator can eat", () => {
    let target: Creature | undefined;
    stormTick(9, (s) => {
      s.applyMutation("apex");
      s.player.lungeActive = 0.2;
      target = s.debugSpawn("bacillus", s.player.x - 80, s.player.y, 11);
      target.stun = 999;
    });
    expect(target?.r).toBe(11);
  });
});

describe("Chemotaxis reach", () => {
  it("shows the reach the sim actually pulls at, fixed reach included", () => {
    const chemotaxis = mutationById("chemotaxis");
    expect(stackChange(chemotaxis, ctxFor({ chemotaxis: 1 }))).toBe(
      "Pull reach 8.5 radii -> 10.1 radii",
    );
    expect(heldValue("chemotaxis", ctxFor({ chemotaxis: 1, overdrive: 1 }))).toBe(
      "Pull reach 8.5 radii; Overdrive x2 reach at Frenzy 10+",
    );
    expect(pullsAt(1, 84)).toBe(true);
    expect(pullsAt(1, 86)).toBe(false);
    expect(pullsAt(2, 100)).toBe(true);
    expect(pullsAt(2, 101.5)).toBe(false);
  });
});

describe("cause of death", () => {
  it("names the killer on the death event and in the run result", () => {
    const save = defaultSave();
    const ctx = new RunContext(save.meta, save.stats);
    const sim = quietSim();
    sim.player.capsid = 1;
    const big = warned(sim, sim.debugSpawn("amoeba", 30, 0, 30));
    big.stun = 999;
    const events = stepN(sim, 2);
    const death = events.find((e) => e.type === "death");
    expect(death).toMatchObject({ killer: "amoeba", killerId: big.id });
    for (const e of events) {
      ctx.tracker.onEvent(e, sim);
    }
    const result = ctx.settle(save, { ending: "death", score: 100, seed: 1, totalStages: 3 });
    expect(result.cause).toBe("amoeba");
    expect(causeOfDeath(result.cause)).toBe("An Amoeba absorbed you.");
  });

  it("names arc hits that have no creature source", () => {
    const sim = quietSim();
    sim.player.capsid = 1;
    expect(sim.hurtPlayer(sim.player.x + 5, sim.player.y)).toBe(true);
    const death = sim.drainEvents().find((e) => e.type === "death");
    expect(death).toMatchObject({ killer: "arc", killerId: 0 });
    expect(causeOfDeath("arc")).toBe("A neural arc burned through you.");
    expect(causeOfDeath("")).toBe("Something bigger found you.");
    expect(causeOfDeath("warden")).toBe("The Warden absorbed you.");
  });
});

describe("free reroll", () => {
  it("gives every run one draft reroll before any Gene Bank purchase", () => {
    const save = defaultSave();
    expect(buildModifiers({}, "classic", 0).rerolls).toBe(1);
    const ctx = new RunContext(save.meta, save.stats);
    expect(ctx.useReroll()).toBe(true);
    expect(ctx.useReroll()).toBe(false);
    expect(buildModifiers({ reroll: 2 }, "classic", 0).rerolls).toBe(3);
  });
});

describe("next goal", () => {
  it("points a first Dish death at the Phage unlock", () => {
    const save = defaultSave();
    save.meta.dna = 9;
    const goal = nextGoal(save, { stage: "dish", progress: 0.6 });
    expect(goal).toMatchObject({ kind: "strain", id: "phage" });
    expect(goal?.text).toBe("Clear The Dish to unlock the Phage strain");
  });

  it("names the DNA still missing for the next gene and what it does", () => {
    const save = defaultSave();
    save.meta.strains.push("phage");
    save.meta.dna = 12;
    const goal = nextGoal(save, { stage: "dish", progress: 0.2 });
    expect(goal).toMatchObject({ kind: "gene" });
    expect(goal?.text).toBe("8 more DNA buys Membrane 1: +1 starting Capsid");
    save.meta.genes.membrane = 1;
    save.meta.dna = 20;
    expect(nextGoal(save, { stage: "dish", progress: 0.2 })?.text).toBe(
      "Ready in the Gene Bank (20 DNA). Agility 1: +15% grip and acceleration, for tighter turns",
    );
  });

  it("prefers a nearly finished feat", () => {
    const save = defaultSave();
    save.meta.featBest.glutton = 190;
    const goal = nextGoal(save, { stage: "dish", progress: 0.3 });
    expect(goal?.text).toBe("Eat 200 in one run (best 190) to unlock Chain Lysis");
  });
});

describe("Gene Bank default", () => {
  it("selects the first buys in order, then the cheapest affordable gene, else the cheapest", () => {
    expect(defaultGene({ dna: 0, genes: {} })).toEqual({
      index: GENES.findIndex((g) => g.id === "membrane"),
      cost: 20,
    });
    const started = { membrane: 2, agility: 1 };
    expect(defaultGene({ dna: 0, genes: { ...started } })).toEqual({
      index: GENES.findIndex((g) => g.id === "reroll"),
      cost: 15,
    });
    expect(defaultGene({ dna: 37, genes: { ...started, reroll: 1 } })).toEqual({
      index: GENES.findIndex((g) => g.id === "medium"),
      cost: 20,
    });
    expect(defaultGene({ dna: 500, genes: { ...started, reroll: 1 } }).cost).toBe(20);
  });
});

describe("card text", () => {
  it("shows every further stack as before -> after", () => {
    for (const def of MUTATIONS.filter((m) => m.maxStacks > 1)) {
      for (let held = 1; held < def.maxStacks; held++) {
        const change = stackChange(def, ctxFor({ [def.id]: held }));
        expect(change, `${def.id} at ${held}`).toMatch(/ -> /);
        expect(heldValue(def.id, ctxFor({ [def.id]: held })), def.id).not.toBeNull();
      }
    }
  });

  it("uses real values for Regeneration, Predator Sense, Chain Lysis and choice count", () => {
    const regen = mutationById("regen");
    expect(stackChange(regen, ctxFor({ regen: 1 }))).toBe("Heal 1 every 40 eats -> 32 eats");
    expect(stackChange(mutationById("sense"), ctxFor({ sense: 1 }))).toBe(
      "Speed while closing +15% -> +20%",
    );
    expect(stackChange(mutationById("chain"), ctxFor({ chain: 1 }))).toBe(
      "Burst chance 30% -> 45%",
    );
    expect(stackChange(mutationById("hypermutation"), ctxFor({}, 4))).toBe(
      "Draft choices 4 -> 5; Max Capsid 3 -> 2",
    );
    const sim = new Sim({ seed: 1, mods: buildModifiers({ wider: 1 }, "classic", 0) });
    expect(buildContext(sim).choices).toBe(4);
  });

  it("sells Cilia by the turn and reversal it measures", () => {
    const cilia = mutationById("cilia");
    expect(stackChange(cilia, ctxFor({}))).toBe("Turn 0.42 -> 0.35 s; Reverse 0.66 -> 0.55 s");
    expect(stackChange(cilia, ctxFor({ cilia: 2 }))).toBe(
      "Turn 0.30 -> 0.27 s; Reverse 0.47 -> 0.41 s",
    );
    for (let n = 1; n <= cilia.maxStacks; n++) {
      const sim = new Sim({ seed: 1 });
      for (let i = 0; i < n; i++) {
        sim.applyMutation("cilia");
      }
      const reverse = `Reverse ${sim.threatHost().reversal.toFixed(2)} s`;
      expect(heldValue("cilia", buildContext(sim)), `cilia ${n}`).toContain(reverse);
    }
  });

  it("names units and conditions", () => {
    for (const id of ["spores", "molt", "chain", "storm", "titan"]) {
      expect(mutationById(id).short, id).toContain("radius");
    }
    expect(mutationById("aura").short).toContain("mass");
    expect(mutationById("lysis").short).toContain("far side is clear");
    expect(mutationById("parasite").short).toContain("20% of its mass");
    expect(mutationById("chemotaxis").short).toContain("under 40% of your size");
    expect(mutationById("hunger").short).toContain("60% of top speed");
    expect(mutationById("parasite").short).toContain("12 s");
    expect(mutationById("sense").short).toContain("+15% speed");
    expect(mutationById("hypermutation").short).toContain("on top of other choice bonuses");
    expect(mutationById("storm").short).toContain("edible prey is spared");
  });
});

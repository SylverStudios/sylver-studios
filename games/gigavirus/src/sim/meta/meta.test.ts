import { describe, expect, it, onTestFinished } from "vite-plus/test";
import { viewFor } from "../bot.ts";
import { DEBUT, isHunter } from "../director.ts";
import type { SimEvent } from "../events.ts";
import { MUTATIONS } from "../mutations.ts";
import { defaultSave } from "../save.ts";
import { Sim } from "../sim.ts";
import { deriveStats } from "../stats.ts";
import { RUN_STAGES, nextStage } from "../progression.ts";
import { TUNING } from "../tuning.ts";
import type { Creature } from "../types.ts";
import { DEPTH_BONUS, DNA_MAX_BEFORE_RESISTANCE, computeDna, depthMark } from "./dna.ts";
import type { DepthMark } from "./dna.ts";
import { FEATS, lockedMutations, newlyCompleted, EMPTY_FEAT_RUN } from "./feats.ts";
import { GENES, buyGene, defaultGene, nextCost } from "./genes.ts";
import { AGILITY_CAP, applyRunMods, buildModifiers } from "./modifiers.ts";
import { resistanceEffects } from "./resistance.ts";
import { RunContext, beginRun } from "./run.ts";
import { STRAINS, mutationCardText, strainById } from "./strains.ts";
import { pinUnstagedDish } from "../stagedEntrances.ts";

const dt = 1 / 60;

function simFor(ctx: RunContext, seed = 7): Sim {
  const sim = new Sim({ seed, mods: ctx.mods, blocked: ctx.blocked });
  sim.setView(viewFor(sim));
  return sim;
}

function warned(sim: Sim, c: Creature): Creature {
  const gate = sim.stageThreats!.gate;
  gate.cue.start(c.id, sim.time - gate.hidden);
  gate.seen.add(c.id);
  return c;
}

function feed(ctx: RunContext, sim: Sim, events: Array<SimEvent>): void {
  ctx.tracker.observe(sim);
  for (const e of events) {
    ctx.tracker.onEvent(e, sim);
  }
}

function hunterCount(stageId: string, resistance: number): number {
  const mods = buildModifiers({}, "classic", resistance);
  let n = 0;
  DEBUT.on = false;
  const unstage = pinUnstagedDish();
  onTestFinished(() => {
    DEBUT.on = true;
    unstage();
  });
  for (let seed = 1; seed <= 48; seed++) {
    const sim = new Sim({ seed, stageId, mods });
    sim.godMode = true;
    sim.graceEnabled = false;
    const r = sim.stage.startRadius + (sim.stage.criticalRadius - sim.stage.startRadius) * 0.5;
    for (let i = 0; i < 10 * 60; i++) {
      sim.setPlayerRadius(r);
      sim.setView(viewFor(sim));
      sim.step(dt, { moveX: 0, moveY: 0, lunge: false });
      sim.drainEvents();
      if (i % 30 === 0) {
        n += sim.creatures.filter((c) => c.alive && isHunter(c.species)).length;
      }
    }
  }
  return n;
}

function at(genes: Record<string, number>, cilia = 0, override: number | null = null) {
  return applyRunMods(
    deriveStats(new Map([["cilia", cilia]])),
    buildModifiers(genes, "classic", 0, override),
  );
}

function heal(genes: Record<string, number>, from: number): number {
  const sim = new Sim({ seed: 3, mods: buildModifiers(genes, "classic", 0) });
  sim.player.capsid = from;
  sim.beginEvolution();
  sim.applyEvolution("");
  return sim.player.capsid;
}

const PAY = { picks: 0, depth: "none" as DepthMark, resistance: 0, quit: false, firstLoss: false };

describe("DNA", () => {
  it("pays 6 per settled run, 3 per mutation picked up to 4, plus the deepest mark reached", () => {
    const marks: Array<[DepthMark, number]> = [
      ["none", 0],
      ["metColony", 10],
      ["clearDish", 25],
      ["metMacrophage", 35],
      ["clearVein", 50],
      ["metWarden", 60],
      ["win", 80],
    ];
    for (const [depth, bonus] of marks) {
      expect(DEPTH_BONUS[depth]).toBe(bonus);
      expect(computeDna({ ...PAY, depth }).total, depth).toBe(6 + bonus);
      expect(computeDna({ ...PAY, depth, picks: 2 }).total, depth).toBe(6 + 6 + bonus);
    }
    expect(computeDna({ ...PAY, picks: 9 })).toMatchObject({ picks: 4, fromPicks: 12, total: 18 });
  });

  it("tops out at 98 before Resistance: 6 + 4 x 3 + 80", () => {
    expect(DNA_MAX_BEFORE_RESISTANCE).toBe(98);
    expect(computeDna({ ...PAY, picks: 30, depth: "win" }).total).toBe(98);
  });

  it("multiplies the whole payout by the Resistance bonus", () => {
    expect(computeDna({ ...PAY, picks: 4, depth: "win", resistance: 2 })).toMatchObject({
      resistanceMult: 1.5,
      total: 147,
    });
    expect(computeDna({ ...PAY, picks: 4, depth: "win", resistance: 5 }).total).toBe(
      Math.round(98 * 2.25),
    );
    expect(computeDna({ ...PAY, depth: "metColony", quit: true, resistance: 4 }).total).toBe(20);
  });

  it("keeps only the deepest mark on a quit: no base, no picks, no floor", () => {
    expect(computeDna({ ...PAY, picks: 3, depth: "metColony", quit: true })).toMatchObject({
      fromBase: 0,
      fromPicks: 0,
      fromDepth: 10,
      total: 10,
    });
    expect(computeDna({ ...PAY, quit: true, firstLoss: true }).total).toBe(0);
  });

  it("tops the first settled loss up to 20 and leaves a deeper one alone", () => {
    expect(computeDna({ ...PAY, firstLoss: true })).toMatchObject({ fromFloor: 14, total: 20 });
    expect(computeDna({ ...PAY, picks: 3, depth: "metColony", firstLoss: true })).toMatchObject({
      fromFloor: 0,
      total: 25,
    });
    expect(computeDna({ ...PAY }).total).toBe(6);
  });

  it("takes the deepest of the bosses met and the stages cleared", () => {
    expect(depthMark([], [])).toBe("none");
    expect(depthMark([0], [])).toBe("metColony");
    expect(depthMark([0], [0])).toBe("clearDish");
    expect(depthMark([0, 1], [0])).toBe("metMacrophage");
    expect(depthMark([0, 1], [0, 1])).toBe("clearVein");
    expect(depthMark([0, 1, 2], [0, 1])).toBe("metWarden");
    expect(depthMark([1], [])).toBe("metMacrophage");
  });
});

describe("DNA at settle", () => {
  it("pays a fresh save's first quick death 20, the next one 6, and a quick quit nothing", () => {
    const save = defaultSave();
    const first = new RunContext(save.meta, save.stats, { strain: "classic", resistance: 0 });
    expect(
      first.settle(save, { ending: "death", score: 120, seed: 1, totalStages: 3 }).dna.total,
    ).toBe(20);
    const second = new RunContext(save.meta, save.stats, { strain: "classic", resistance: 0 });
    expect(
      second.settle(save, { ending: "death", score: 9999, seed: 2, totalStages: 3 }).dna.total,
    ).toBe(6);
    const quit = new RunContext(save.meta, save.stats, { strain: "classic", resistance: 0 });
    expect(
      quit.settle(save, { ending: "quit", score: 120, seed: 3, totalStages: 3 }).dna.total,
    ).toBe(0);
    expect(save.meta.dna).toBe(26);
  });

  it("pays for picks and the Colony met, whatever the score", () => {
    const save = defaultSave();
    save.stats.deaths = 2;
    const ctx = new RunContext(save.meta, save.stats, { strain: "classic", resistance: 0 });
    const sim = simFor(ctx);
    feed(ctx, sim, [{ type: "bossSpawn", id: 1, x: 0, y: 0 }]);
    ctx.tracker.onDraftPick();
    ctx.tracker.onDraftPick();
    ctx.tracker.onDraftPick();
    const res = ctx.settle(save, { ending: "death", score: 0, seed: 1, totalStages: 3 });
    expect(res.dna).toMatchObject({ depth: "metColony", picks: 3, total: 6 + 9 + 10 });
  });
});

describe("gene bank", () => {
  it("has the ten genes of the ruling at their prices, with escalating costs", () => {
    expect(GENES.map((g) => [g.id, [...g.costs]])).toEqual([
      ["membrane", [20, 60]],
      ["agility", [20, 40, 70]],
      ["headstart", [25, 50, 90]],
      ["medium", [20, 40, 70]],
      ["repair", [60]],
      ["quick", [25, 45, 80]],
      ["reroll", [15, 30]],
      ["primed", [50]],
      ["banish", [30, 60]],
      ["wider", [150]],
    ]);
    for (const g of GENES) {
      for (let i = 1; i < g.costs.length; i++) {
        expect(g.costs[i]).toBeGreaterThan(g.costs[i - 1]);
      }
    }
    expect(GENES.find((g) => g.id === "membrane")?.icon).toBe("icon.gene.reinforced");
  });

  it("buys levels, refuses when broke, stops at max", () => {
    const meta = { dna: 70, genes: {} as Record<string, number> };
    expect(buyGene(meta, "membrane")).toEqual({ ok: true, cost: 20, level: 1 });
    expect(buyGene(meta, "agility")).toEqual({ ok: true, cost: 20, level: 1 });
    expect(meta.dna).toBe(30);
    expect(buyGene(meta, "membrane")).toEqual({ ok: false, reason: "dna" });
    meta.dna = 1000;
    expect(buyGene(meta, "membrane")).toEqual({ ok: true, cost: 60, level: 2 });
    expect(buyGene(meta, "membrane")).toEqual({ ok: false, reason: "max" });
    expect(nextCost(GENES[0], 2)).toBeNull();
  });

  it("preselects Membrane 1, then Agility 1, then Membrane 2, then the cheapest affordable", () => {
    const meta = { dna: 0, genes: {} as Record<string, number> };
    const pick = () => {
      const p = defaultGene(meta);
      return [GENES[p.index].id, p.cost];
    };
    expect(pick()).toEqual(["membrane", 20]);
    meta.genes.membrane = 1;
    expect(pick()).toEqual(["agility", 20]);
    meta.genes.agility = 1;
    expect(pick()).toEqual(["membrane", 60]);
    meta.genes.membrane = 2;
    meta.dna = 26;
    expect(pick()).toEqual(["reroll", 15]);
  });
});

describe("modifiers", () => {
  it("applies gene bank levels", () => {
    const m = buildModifiers(
      {
        membrane: 1,
        medium: 2,
        quick: 3,
        headstart: 2,
        reroll: 2,
        banish: 1,
        wider: 1,
        primed: 1,
        repair: 1,
      },
      "classic",
      0,
    );
    expect(m.startCapsid).toBe(4);
    expect(buildModifiers({ membrane: 2 }, "classic", 0).startCapsid).toBe(5);
    expect(m.evolveHeal).toBe(2);
    expect(buildModifiers({}, "classic", 0).evolveHeal).toBe(1);
    expect(m.biomassMult).toBeCloseTo(1.2);
    expect(m.lungeCooldownMult).toBeCloseTo(Math.pow(0.95, 3));
    const twitch = deriveStats(new Map([["twitch", 3]]));
    expect(applyRunMods(twitch, m).lungeCooldown).toBeCloseTo(1.5 * 0.92 ** 3 * 0.95 ** 3, 3);
    expect(m.headStart).toBeCloseTo(1.2);
    expect(m.rerolls).toBe(3);
    expect(m.banishes).toBe(1);
    expect(m.draftBonus).toBe(1);
    expect(m.primed).toBe(true);
  });

  it("applies strain rules", () => {
    expect(buildModifiers({}, "phage", 0)).toMatchObject({ startCapsid: 2, speedMult: 1.15 });
    expect(buildModifiers({}, "spore", 0)).toMatchObject({
      startCapsid: 4,
      speedMult: 0.9,
      startMutations: ["spores"],
    });
    expect(buildModifiers({ membrane: 2 }, "prion", 3)).toMatchObject({
      startCapsid: 1,
      fixedCapsid: 1,
      biomassMult: 1.5,
      draftBonus: 1,
    });
    expect(buildModifiers({}, "phage", 3).startCapsid).toBe(1);
  });

  it("turns Agility into grip and acceleration, capped at what full Cilia already gives", () => {
    const plain = deriveStats(new Map());
    expect(at({})).toMatchObject({ accelMult: plain.accelMult, gripMult: plain.gripMult });
    expect(at({ agility: 1 }).gripMult).toBeCloseTo(1.15);
    expect(at({ agility: 3 }).accelMult).toBeCloseTo(1.45);
    expect(at({ agility: 3 }).gripMult).toBeCloseTo(1.45);
    expect(at({}, 5)).toMatchObject({ accelMult: AGILITY_CAP, gripMult: AGILITY_CAP });
    expect(at({ agility: 3 }, 5)).toMatchObject({ accelMult: AGILITY_CAP, gripMult: AGILITY_CAP });
    expect(at({ agility: 3 }, 2)).toMatchObject({ accelMult: AGILITY_CAP, gripMult: AGILITY_CAP });
    expect(at({ agility: 1 }, 2).accelMult).toBeCloseTo(1.61);
    expect(at({ agility: 3 }).topSpeedMult).toBe(plain.topSpeedMult);
    expect(at({ agility: 3 }, 5).topSpeedMult).toBe(plain.topSpeedMult);
    expect(at({ agility: 1 }, 0, 3).gripMult).toBeCloseTo(1.45);
    expect(at({ agility: 3 }, 0, 0).gripMult).toBe(1);
    expect(buildModifiers({ agility: 2 }, "classic", 0, 9).agility).toBe(3);
    expect(buildModifiers({ agility: 9 }, "classic", 0).agility).toBe(3);
  });

  it("stacks resistance modifiers cumulatively", () => {
    expect(resistanceEffects(0)).toMatchObject({ creatureSpeedMult: 1, bossScale: 1, dnaMult: 1 });
    expect(resistanceEffects(2)).toMatchObject({ creatureSpeedMult: 1.15, capsidDelta: 0 });
    expect(resistanceEffects(2).hunterBias).toBeGreaterThan(0);
    expect(resistanceEffects(5)).toMatchObject({
      capsidDelta: -1,
      bossScale: 1.2,
      hazardLifeMult: 1.5,
      dnaMult: 2.25,
    });
  });
});

describe("sim under run modifiers", () => {
  it("runs the proofs' plain Sim as unupgraded Classic: 3 Capsid, Agility 0, Evolution heals 1", () => {
    const sim = new Sim({ seed: 1 });
    expect(sim.mods).toMatchObject({
      startCapsid: 3,
      agility: 0,
      evolveHeal: 1,
      strain: "classic",
    });
    expect(sim.player).toMatchObject({ capsid: 3, maxCapsid: 3 });
    expect(buildModifiers({}, "classic", 0)).toMatchObject({
      startCapsid: 3,
      agility: 0,
      evolveHeal: 1,
    });
  });

  it("heals 2 Capsid on Evolution with Repair, never past the cap", () => {
    expect(heal({}, 1)).toBe(2);
    expect(heal({ repair: 1 }, 1)).toBe(3);
    expect(heal({ repair: 1 }, 2)).toBe(3);
    expect(heal({ repair: 1, membrane: 2 }, 2)).toBe(4);
  });

  it("keeps Prion at 1 Capsid whatever Membrane the bank holds", () => {
    const save = defaultSave();
    save.meta.genes.membrane = 2;
    save.meta.strains.push("prion");
    const ctx = new RunContext(save.meta, save.stats, { strain: "prion", resistance: 0 });
    expect(simFor(ctx).player).toMatchObject({ capsid: 1, maxCapsid: 1 });
  });

  it("starts larger with Head Start and with the strain's Capsid", () => {
    const save = defaultSave();
    save.meta.genes.headstart = 3;
    save.meta.strains.push("spore");
    const ctx = new RunContext(save.meta, save.stats, { strain: "spore", resistance: 0 });
    const sim = simFor(ctx);
    expect(sim.player.r).toBeCloseTo(TUNING.startRadius * 1.3);
    expect(sim.player.capsid).toBe(4);
    expect(ctx.applyStart(sim)).toEqual(["spores"]);
    expect(sim.stacks.get("spores")).toBe(1);
    expect(ctx.applyStart(sim)).toEqual([]);
  });

  it("keeps a Prion at exactly 1 Capsid", () => {
    const save = defaultSave();
    const ctx = new RunContext(save.meta, save.stats, { strain: "prion", resistance: 0 });
    const sim = simFor(ctx);
    expect(sim.player.maxCapsid).toBe(1);
    sim.applyMutation("capsid");
    sim.applyMutation("titan");
    expect(sim.player.maxCapsid).toBe(1);
    expect(sim.player.capsid).toBe(1);
    expect(sim.draftChoiceCount()).toBe(4);
    for (let i = 0; i < 40; i++) {
      expect(sim.rollDraft().some((m) => m.id === "capsid" || m.id === "regen")).toBe(false);
    }
  });

  it("never offers Prion the Capsid mutations or Hypermutation, and keeps Dormant Spore", () => {
    const save = defaultSave();
    save.meta.feats.push(...FEATS.map((f) => f.id));
    const ctx = new RunContext(save.meta, save.stats, { strain: "prion", resistance: 0 });
    const sim = simFor(ctx);
    const excluded = ["capsid", "regen", "symbiosis", "hypermutation"];
    for (const id of excluded) {
      expect(ctx.blocked.has(id), id).toBe(true);
    }
    for (let i = 0; i < 60; i++) {
      for (const m of sim.rollDraft()) {
        expect(excluded, m.id).not.toContain(m.id);
      }
    }
    expect(ctx.blocked.has("dormant")).toBe(false);
    sim.applyMutation("dormant");
    sim.clearCreatures();
    const big = warned(
      sim,
      sim.debugSpawn("amoeba", sim.player.x + sim.player.r + 6, sim.player.y, 40),
    );
    big.stun = 99;
    let revived = false;
    for (let i = 0; i < 4 && !revived; i++) {
      sim.step(dt, { moveX: 0, moveY: 0, lunge: false });
      revived = sim.drainEvents().some((e) => e.type === "revive");
    }
    expect(revived).toBe(true);
    expect(sim.player.alive).toBe(true);
    expect(sim.player.capsid).toBe(1);
    expect(sim.player.maxCapsid).toBe(1);
  });

  it("describes Titan Membrane on Prion without the Capsid", () => {
    const titan = MUTATIONS.find((m) => m.id === "titan");
    expect(titan).toBeDefined();
    if (!titan) {
      return;
    }
    expect(mutationCardText(titan, "classic")).toBe(titan.short);
    expect(mutationCardText(titan, "prion")).not.toContain("Capsid;");
    expect(mutationCardText(titan, "prion")).toContain("knocked away and shrinks 30% in radius");
  });

  it("refunds Lunge cooldown on eat for Phage", () => {
    const save = defaultSave();
    const ctx = new RunContext(save.meta, save.stats, { strain: "phage", resistance: 0 });
    const sim = simFor(ctx);
    sim.clearCreatures();
    sim.step(dt, { moveX: 1, moveY: 0, lunge: true });
    const cd = sim.player.lungeCd;
    expect(cd).toBeGreaterThan(1);
    const prey = sim.debugSpawn("mote", sim.player.x + sim.player.r + 2, sim.player.y, 3);
    prey.stun = 99;
    sim.step(dt, { moveX: 1, moveY: 0, lunge: false });
    expect(sim.creatureById(prey.id)).toBeUndefined();
    expect(sim.player.lungeCd).toBeLessThan(cd - sim.stats.lungeCooldown * 0.29);
  });

  it("never readies a spent Phage charge sooner than 0.6 s after its recharge starts, and a stocked charge stays usable", () => {
    const save = defaultSave();
    const ctx = new RunContext(save.meta, save.stats, { strain: "phage", resistance: 0 });
    const sim = simFor(ctx);
    sim.clearCreatures();
    sim.applyMutation("second_wind");
    expect(sim.player.lungeCharges).toBe(2);
    const press = (lunge: boolean) => {
      const p = sim.player;
      const prey = sim.debugSpawn("mote", p.x + p.r + 2, p.y, 3);
      prey.stun = 99;
      sim.step(dt, { moveX: 1, moveY: 0, lunge });
      return sim.drainEvents();
    };
    const events = press(true);
    const start = sim.time;
    expect(sim.player.lungeCharges).toBe(1);
    let secondAt = -1;
    let readyAt = -1;
    for (let i = 0; i < 60 && readyAt < 0; i++) {
      const p = sim.player;
      const again = secondAt < 0 && p.lungeActive <= 0 && i % 2 === 1;
      const out = press(again);
      events.push(...out);
      if (again && out.some((e) => e.type === "lunge")) {
        secondAt = sim.time;
        expect(sim.player.lungeCharges).toBe(0);
      }
      if (out.some((e) => e.type === "lungeReady")) {
        readyAt = sim.time;
      }
    }
    expect(readyAt - start).toBeGreaterThanOrEqual(TUNING.lunge.refundFloor - 1e-9);
    expect(readyAt - start).toBeLessThan(TUNING.lunge.refundFloor + 2 * dt);
    expect(events.filter((e) => e.type === "eat").length).toBeGreaterThanOrEqual(10);
    expect(secondAt).toBeGreaterThan(start);
    expect(secondAt - start).toBeLessThan(0.4);
  });

  it("gives Gene Bank Primed a seeded random common", () => {
    const save = defaultSave();
    save.meta.genes.primed = 1;
    const a = new RunContext(save.meta, save.stats);
    const b = new RunContext(save.meta, save.stats);
    const sa = simFor(a, 11);
    const sb = simFor(b, 11);
    const picked = a.applyStart(sa);
    expect(picked).toHaveLength(1);
    expect(b.applyStart(sb)).toEqual(picked);
    expect(MUTATIONS.find((m) => m.id === picked[0])?.rarity).toBe("common");
  });

  it("applies resistance: -1 Capsid, faster creatures, larger bosses, longer hazards", () => {
    const save = defaultSave();
    save.meta.resistanceMax = 5;
    const ctx = new RunContext(save.meta, save.stats, { strain: "classic", resistance: 5 });
    const sim = simFor(ctx);
    expect(sim.player.capsid).toBe(TUNING.capsid.start - 1);
    sim.spawnBoss();
    const base = new Sim({ seed: 7 });
    base.setView(viewFor(base));
    base.spawnBoss();
    expect(sim.bossCreature()!.r).toBeCloseTo(base.bossCreature()!.r * 1.2);
    expect(sim.mods.creatureSpeedMult).toBeCloseTo(1.15);
    expect(sim.mods.hazardLifeMult).toBeCloseTo(1.5);
  });

  it.each(["dish", "vein", "cortex"])(
    "spawns clearly more hunters at Resistance 2 in %s, pooled over 48 seeds",
    (stageId) => {
      expect(hunterCount(stageId, 2)).toBeGreaterThan(hunterCount(stageId, 0) * 1.15);
    },
    30_000,
  );
});

describe("feats and unlocks", () => {
  it("locks about a third of the pool and keeps every common unlocked", () => {
    const locked = lockedMutations([]);
    expect(locked.size).toBe(11);
    expect(locked.size / MUTATIONS.length).toBeCloseTo(1 / 3, 1);
    for (const m of MUTATIONS.filter((x) => x.rarity === "common")) {
      expect(locked.has(m.id)).toBe(false);
    }
    for (const f of FEATS) {
      expect(
        MUTATIONS.some((m) => m.id === f.unlocks),
        f.unlocks,
      ).toBe(true);
    }
    expect(new Set(FEATS.map((f) => f.unlocks)).size).toBe(FEATS.length);
    expect(locked.has("overdrive") && locked.has("adrenaline") && locked.has("lysogeny")).toBe(
      true,
    );
    expect(locked.has("apex")).toBe(false);
    expect(lockedMutations(FEATS.map((f) => f.id)).size).toBe(0);
  });

  it("never drafts or evolves into a locked mutation", () => {
    const save = defaultSave();
    const ctx = new RunContext(save.meta, save.stats);
    const sim = simFor(ctx);
    const locked = lockedMutations([]);
    for (let i = 0; i < 200; i++) {
      for (const m of sim.rollDraft()) {
        expect(locked.has(m.id), m.id).toBe(false);
      }
    }
    for (let i = 0; i < 20; i++) {
      for (const m of sim.beginEvolution()) {
        expect(locked.has(m.id), m.id).toBe(false);
      }
    }
    for (const id of locked) {
      expect(ctx.blocked.has(id), id).toBe(true);
    }
  });

  it("removes a banished mutation for the rest of the run", () => {
    const save = defaultSave();
    save.meta.genes.banish = 1;
    save.meta.genes.reroll = 2;
    const ctx = new RunContext(save.meta, save.stats);
    const sim = simFor(ctx);
    expect(ctx.banish("flagella")).toBe(true);
    expect(ctx.banish("cilia")).toBe(false);
    for (let i = 0; i < 100; i++) {
      expect(sim.rollDraft().some((m) => m.id === "flagella")).toBe(false);
    }
    const keep = sim.rollDraft().map((m) => m.id);
    const extra = sim.rollDraft(keep, 1);
    expect(keep).not.toContain(extra[0]?.id);
    expect(ctx.useReroll()).toBe(true);
    expect(ctx.useReroll()).toBe(true);
    expect(ctx.useReroll()).toBe(true);
    expect(ctx.useReroll()).toBe(false);
  });

  it("tracks feats from sim events", () => {
    const save = defaultSave();
    const ctx = new RunContext(save.meta, save.stats);
    const sim = simFor(ctx);
    feed(ctx, sim, [
      {
        type: "eat",
        id: 1,
        species: "colony",
        x: 0,
        y: 0,
        r: 40,
        score: 40,
        gain: 1,
        pounce: true,
        frenzy: 21,
        byClone: false,
        boss: true,
      },
      { type: "bossDevour", id: 1, x: 0, y: 0, r: 40 },
    ]);
    const t = ctx.tracker;
    expect(t.apexLunge).toBe(1);
    expect(t.clearedUnhit).toBe(1);
    expect(t.clearedStages).toEqual(["dish"]);
    const fresh = ctx.checkUnlocks(save);
    expect(fresh.map((u) => (u.kind === "mutation" ? u.mutation : u.kind))).toEqual([
      "overdrive",
      "adrenaline",
      "lysogeny",
      "strain",
    ]);
    expect(save.meta.strains).toContain("phage");
    expect(ctx.checkUnlocks(save)).toEqual([]);
  });

  it("counts a hit against the stage and resets per stage", () => {
    const save = defaultSave();
    const ctx = new RunContext(save.meta, save.stats);
    const a = simFor(ctx);
    feed(ctx, a, [
      {
        type: "hit",
        x: 0,
        y: 0,
        fromX: 0,
        fromY: 0,
        capsid: 1,
        spilled: 1,
        byId: 2,
        bySpecies: "amoeba",
        fatal: false,
      },
    ]);
    feed(ctx, a, [{ type: "bossDevour", id: 1, x: 0, y: 0, r: 40 }]);
    expect(ctx.tracker.clearedUnhit).toBe(0);
    const b = simFor(ctx, 8);
    feed(ctx, b, [{ type: "bossDevour", id: 1, x: 0, y: 0, r: 40 }]);
    expect(ctx.tracker.clearedUnhit).toBe(1);
    expect(ctx.tracker.stagesCleared).toBe(2);
  });

  it("completes lifetime feats with this run's contribution", () => {
    const life = { deaths: 2, bossesDevoured: 4 };
    const done = newlyCompleted({ ...EMPTY_FEAT_RUN, dead: true, apexes: 1 }, life, []);
    expect(done.map((f) => f.id)).toEqual(["stubborn", "pandemic"]);
  });
});

describe("settling a run", () => {
  it("pays DNA, records stats and best scores", () => {
    const save = defaultSave();
    const ctx = beginRun(save);
    expect(save.stats.runs).toBe(1);
    const sim = simFor(ctx);
    feed(ctx, sim, [{ type: "graze", id: 3, x: 0, y: 0, score: 5 }]);
    const res = ctx.settle(save, { ending: "death", score: 4321, seed: 99, totalStages: 3 });
    expect(res.dna).toMatchObject({ fromBase: 6, fromFloor: 14, total: 20 });
    expect(save.meta.dna).toBe(20);
    expect(save.stats.deaths).toBe(1);
    expect(save.stats.bestScore).toBe(4321);
    expect(res.newBest).toBe(true);
    expect(res.rank).toBe(1);
    expect(save.meta.records[0]).toMatchObject({ score: 4321, seed: 99, victory: false });
    expect(save.meta.featBest.close_shave).toBe(1);
    expect(ctx.settle(save, { ending: "death", score: 1, seed: 1, totalStages: 3 })).toBe(res);
  });

  it("keeps the top five records", () => {
    const save = defaultSave();
    for (const score of [500, 900, 100, 700, 300, 800]) {
      beginRun(save).settle(save, { ending: "death", score, seed: score, totalStages: 3 });
    }
    expect(save.meta.records.map((r) => r.score)).toEqual([900, 800, 700, 500, 300]);
    const res = beginRun(save).settle(save, {
      ending: "death",
      score: 50,
      seed: 1,
      totalStages: 3,
    });
    expect(res.rank).toBe(0);
  });

  it("wins after three stages: Prion and Resistance unlock, testable via stage skip", () => {
    const save = defaultSave();
    const ctx = beginRun(save);
    let score = 0;
    for (let stage = 0; stage < RUN_STAGES; stage++) {
      const sim = simFor(ctx, 20 + stage);
      sim.skipStage();
      feed(ctx, sim, sim.drainEvents());
      score += sim.score;
    }
    expect(ctx.tracker.stagesCleared).toBe(RUN_STAGES);
    const res = ctx.settle(save, {
      ending: "victory",
      score,
      seed: 20,
      totalStages: RUN_STAGES,
    });
    expect(res.won).toBe(true);
    expect(res.dna).toMatchObject({ depth: "win", fromDepth: 80 });
    expect(save.stats.wins).toBe(1);
    expect(save.meta.strains).toEqual(expect.arrayContaining(["phage", "prion"]));
    expect(save.meta.resistanceMax).toBe(1);
    expect(res.unlocks.map((u) => u.kind)).toEqual(
      expect.arrayContaining(["strain", "resistance"]),
    );
  });

  it("does not count an unfinished outbreak as a win", () => {
    const save = defaultSave();
    const ctx = beginRun(save);
    const sim = simFor(ctx);
    sim.skipStage();
    feed(ctx, sim, sim.drainEvents());
    const res = ctx.settle(save, { ending: "victory", score: 10, seed: 1, totalStages: 3 });
    expect(res.won).toBe(false);
    expect(save.meta.resistanceMax).toBe(0);
    expect(save.meta.strains).not.toContain("prion");
  });

  it("counts stages carried in from a synthetic arrival", () => {
    const save = defaultSave();
    const ctx = beginRun(save);
    const sim = simFor(ctx);
    sim.skipStage();
    feed(ctx, sim, sim.drainEvents());
    const res = ctx.settle(save, {
      ending: "victory",
      score: 10,
      seed: 1,
      totalStages: 3,
      stagesCleared: 3,
      apexes: 3,
    });
    expect(res.won).toBe(true);
    expect(res.dna).toMatchObject({ depth: "win", fromDepth: 80 });
  });

  it("unlocks the next Resistance level only by winning at the current maximum", () => {
    const save = defaultSave();
    save.meta.resistanceMax = 3;
    save.meta.strains.push("prion");
    const low = beginRun(save, { strain: "classic", resistance: 1 });
    low.tracker.stagesCleared = 3;
    low.settle(save, { ending: "victory", score: 1, seed: 1, totalStages: 3 });
    expect(save.meta.resistanceMax).toBe(3);
    const top = beginRun(save, { strain: "classic", resistance: 3 });
    top.tracker.stagesCleared = 3;
    const res = top.settle(save, { ending: "victory", score: 1, seed: 1, totalStages: 3 });
    expect(save.meta.resistanceMax).toBe(4);
    expect(res.unlocks).toContainEqual({ kind: "resistance", level: 4 });
    expect(res.dna.resistanceMult).toBe(1.75);
  });

  it("has four strains with the doc's unlock conditions", () => {
    expect(STRAINS.map((s) => [s.id, s.unlock.kind])).toEqual([
      ["classic", "start"],
      ["phage", "clearStage"],
      ["spore", "clearStage"],
      ["prion", "win"],
    ]);
    expect(strainById("nope").id).toBe("classic");
  });
});

describe("a real three-stage run", () => {
  it("ends on The Warden: a win, Prion, Resistance 1, and the Warden counts for Pandemic and Killing Leap", () => {
    const save = defaultSave();
    save.stats.bossesDevoured = 2;
    const ctx = beginRun(save);
    let sim = new Sim({ seed: 31, stageId: "dish", mods: ctx.mods, blocked: ctx.blocked });
    for (const id of ["dish", "vein"]) {
      expect(sim.stage.id).toBe(id);
      sim.skipStage();
      feed(ctx, sim, sim.drainEvents());
      sim.completeStage();
      const next = nextStage(id);
      expect(next).toBeDefined();
      sim = new Sim({
        seed: 31,
        stageId: next?.id,
        carry: sim.carryOut(),
        mods: ctx.mods,
        blocked: ctx.blocked,
      });
      sim.drainEvents();
    }
    expect(sim.stage.id).toBe("cortex");
    expect(ctx.tracker.stagesCleared).toBe(2);
    sim.godMode = true;
    sim.clearCreatures();
    sim.setPlayerRadius(TUNING.criticalRadius + 0.5);
    let events: Array<SimEvent> = [];
    for (let i = 0; i < Math.ceil(TUNING.boss.warningTime / dt) + 4; i++) {
      sim.step(dt, { moveX: 0, moveY: 0, lunge: false });
      events.push(...sim.drainEvents());
    }
    feed(ctx, sim, events);
    const warden = sim.bossCreature();
    expect(warden?.species.id).toBe("warden");
    if (!warden) {
      return;
    }
    warden.r = sim.player.r * 0.5;
    warden.stun = 999;
    warden.vx = 0;
    warden.vy = 0;
    warden.x = sim.player.x + sim.player.r + warden.r + 6;
    warden.y = sim.player.y;
    events = [];
    for (let i = 0; i < 30 && !events.some((e) => e.type === "bossDevour"); i++) {
      sim.step(dt, { moveX: 1, moveY: 0, lunge: true });
      events.push(...sim.drainEvents());
    }
    feed(ctx, sim, events);
    const eat = events.find((e) => e.type === "eat" && e.boss);
    expect(eat).toMatchObject({ species: "warden", pounce: true });
    expect(ctx.tracker.stagesCleared).toBe(3);
    expect(ctx.tracker.apexes).toBe(3);
    sim.completeStage();
    const res = ctx.settle(save, {
      ending: "victory",
      score: sim.score,
      seed: 31,
      totalStages: RUN_STAGES,
    });
    expect(res.won).toBe(true);
    expect(save.stats.wins).toBe(1);
    expect(save.meta.strains).toContain("prion");
    expect(save.meta.resistanceMax).toBe(1);
    expect(save.meta.feats).toEqual(expect.arrayContaining(["pandemic", "killing_leap"]));
    expect(res.unlocks).toEqual(
      expect.arrayContaining([
        { kind: "strain", strain: "prion" },
        { kind: "resistance", level: 1 },
        expect.objectContaining({ kind: "mutation", mutation: "swarm" }),
        expect.objectContaining({ kind: "mutation", mutation: "lysogeny" }),
      ]),
    );
  });
});

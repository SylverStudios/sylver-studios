import { describe, expect, it } from "vite-plus/test";
import type { SimEvent } from "./events.ts";
import { len } from "./math.ts";
import { MUTATION_TUNING as MT } from "./mutationTuning.ts";
import { Sim } from "./sim.ts";
import { TUNING } from "./tuning.ts";
import type { Creature, SimInput } from "./types.ts";

const dt = 1 / 60;
const idle: SimInput = { moveX: 0, moveY: 0, lunge: false };
const SPECIAL = new Set(["latch", "lysisWake", "lysisDeflect"]);

function quietSim(cards: Array<string>, seed = 1): Sim {
  const sim = new Sim({ seed, view: { x: -150, y: -100, w: 300, h: 200 } });
  sim.graceEnabled = false;
  sim.clearCreatures();
  sim.drainEvents();
  for (const id of cards) {
    sim.applyMutation(id);
  }
  aim(sim, 1, 0);
  return sim;
}

/** The stick's last deliberate aim, as a held thumb leaves it. */
function aim(sim: Sim, x: number, y: number): void {
  sim.player.aimX = x;
  sim.player.aimY = y;
  sim.player.aimT = sim.time;
}

function stepN(sim: Sim, n: number, input: SimInput = idle): Array<SimEvent> {
  const events: Array<SimEvent> = [];
  for (let i = 0; i < n; i++) {
    sim.step(dt, input);
    events.push(...sim.drainEvents());
  }
  return events;
}

/** One deliberate DASH along (x, y): the press, then the held stick for `hold` steps. */
function dash(sim: Sim, x: number, y: number, hold = 20, after: SimInput = idle): Array<SimEvent> {
  const events = stepN(sim, 1, { moveX: x, moveY: y, lunge: true });
  events.push(...stepN(sim, 1, { moveX: x, moveY: y, lunge: false }));
  return events.concat(stepN(sim, hold, after));
}

/** A held-still red cell, already warned, so any ordinary contact with it would hurt. */
function still(sim: Sim, c: Creature): Creature {
  c.stun = 999;
  if (!c.species.hazard) {
    warned(sim, c);
  }
  return c;
}

/** A red cell the player has been warned about, so ordinary contact can hurt. */
function warned(sim: Sim, c: Creature): Creature {
  const gate = sim.stageThreats!.gate;
  gate.cue.start(c.id, sim.time - gate.hidden);
  gate.seen.add(c.id);
  return c;
}

function hit(sim: Sim, c: Creature): number {
  return (sim.player.r + c.r) * TUNING.capsid.damageHitboxScale;
}

describe("DASH Bond", () => {
  it("latches on a deliberate DASH into a bigger cell, drains 20% of its mass over 0.9 s, and does not hurt", () => {
    const sim = quietSim(["parasite"]);
    const big = still(sim, sim.debugSpawn("amoeba", 40, 0, 20));
    const mass = sim.player.mass;
    const events = dash(sim, 1, 0, 80);
    expect(events.filter((e) => e.type === "latch").map((e) => e.id)).toEqual([big.id]);
    expect(events.some((e) => e.type === "unlatch")).toBe(true);
    expect(events.some((e) => e.type === "hit")).toBe(false);
    expect(sim.player.capsid).toBe(TUNING.capsid.start);
    expect(big.r * big.r).toBeCloseTo(400 * (1 - MT.parasite.drain), 0);
    expect(sim.player.mass).toBeGreaterThan(mass);
  });

  it("does not latch on an ordinary touch: a bigger red cell still hurts without a DASH", () => {
    const sim = quietSim(["parasite"]);
    const big = still(sim, sim.debugSpawn("amoeba", 26, 0, 20));
    const events = stepN(sim, 40, { moveX: 1, moveY: 0, lunge: false });
    expect(events.some((e) => e.type === "latch")).toBe(false);
    expect(events.some((e) => e.type === "hit")).toBe(true);
    expect(big.bonded).toBe(false);
  });

  it("needs intent: a DASH whose centre ray passes outside the host's own radius does not attach", () => {
    const sim = quietSim(["parasite"]);
    const big = still(sim, sim.debugSpawn("amoeba", 30, 22, 20));
    expect(hit(sim, big)).toBeGreaterThan(22);
    const events = dash(sim, 1, 0, 20);
    expect(events.some((e) => e.type === "latch")).toBe(false);
    const sim2 = quietSim(["parasite"]);
    still(sim2, sim2.debugSpawn("amoeba", 30, 18, 20));
    expect(dash(sim2, 1, 0, 20).some((e) => e.type === "latch")).toBe(true);
  });

  it("peels off early when you steer away, pays only the share drained, and starts the cooldown at release", () => {
    const sim = quietSim(["parasite"]);
    const big = still(sim, sim.debugSpawn("amoeba", 40, 0, 20));
    const events = dash(sim, 1, 0, 0);
    for (let i = 0; i < 60 && !events.some((e) => e.type === "latch"); i++) {
      events.push(...stepN(sim, 1, { moveX: 1, moveY: 0, lunge: false }));
    }
    expect(events.some((e) => e.type === "latch")).toBe(true);
    stepN(sim, 24, idle);
    expect(sim.mut.latchId).toBe(big.id);
    expect(sim.mut.parasiteCd).toBe(0);
    const out = stepN(sim, 1, { moveX: -1, moveY: 0, lunge: false });
    expect(out.some((e) => e.type === "unlatch")).toBe(true);
    expect(sim.mut.parasiteCd).toBeCloseTo(MT.parasite.cooldown, 5);
    const lost = 1 - (big.r * big.r) / 400;
    expect(lost).toBeGreaterThan(0.08);
    expect(lost).toBeLessThan(0.16);
    const later = stepN(sim, 40, idle);
    expect(later.some((e) => e.type === "hit")).toBe(false);
    expect(len(sim.player.x - big.x, sim.player.y - big.y)).toBeGreaterThan(hit(sim, big));
  });

  it("attaches once per creature life, even after the cooldown", () => {
    const sim = quietSim(["parasite"]);
    sim.godMode = true;
    const big = still(sim, sim.debugSpawn("amoeba", 40, 0, 20));
    expect(dash(sim, 1, 0, 80).filter((e) => e.type === "latch")).toHaveLength(1);
    stepN(sim, Math.ceil(MT.parasite.cooldown / dt) + 2, idle);
    expect(sim.mut.parasiteCd).toBe(0);
    sim.player.x = big.x - big.r - 20;
    sim.player.y = big.y;
    sim.player.vx = 0;
    sim.player.vy = 0;
    expect(dash(sim, 1, 0, 30).some((e) => e.type === "latch")).toBe(false);
    stepN(sim, Math.ceil(TUNING.lunge.cooldown / dt) + 2, idle);
    const fresh = still(sim, sim.debugSpawn("amoeba", sim.player.x - 40, sim.player.y, 20));
    expect(
      dash(sim, -1, 0, 30)
        .filter((e) => e.type === "latch")
        .map((e) => e.id),
    ).toEqual([fresh.id]);
  });

  it("never attaches to a hazard or an Apex", () => {
    for (const species of ["macrophage", "colony"]) {
      const sim = quietSim(["parasite"]);
      sim.godMode = true;
      const c = still(sim, sim.debugSpawn(species, 60, 0, 30));
      expect(dash(sim, 1, 0, 30).some((e) => e.type === "latch")).toBe(false);
      expect(c.bonded).toBe(false);
    }
  });

  it("drains inside the secondary-shrink cap: no trailing second takes more than 25% of the host", () => {
    const sim = quietSim(["parasite"]);
    const big = still(sim, sim.debugSpawn("amoeba", 40, 0, 20));
    big.species = { ...big.species, shrinkResist: 2 };
    const trace: Array<[number, number]> = [];
    stepN(sim, 1, { moveX: 1, moveY: 0, lunge: true });
    for (let i = 0; i < 120; i++) {
      stepN(sim, 1, idle);
      trace.push([sim.time, big.r * big.r]);
    }
    expect(trace.at(-1)![1]).toBeLessThan(400);
    for (const [t0, m0] of trace) {
      for (const [t1, m1] of trace) {
        if (t1 > t0 && t1 - t0 <= MT.shrinkCap.windowS) {
          expect(1 - m1 / m0).toBeLessThanOrEqual(MT.shrinkCap.mass + 1e-6);
        }
      }
    }
  });
});

describe("Lysis Wake", () => {
  it("passes through one bigger cell to a proved clear landing, with no bite and no hit", () => {
    const sim = quietSim(["lysis"]);
    const c = still(sim, sim.debugSpawn("amoeba", 26, 0, 14));
    const plan = sim.dashPreview();
    expect(plan?.kind).toBe("pass");
    expect(plan?.id).toBe(c.id);
    const events = dash(sim, 1, 0, 30);
    const wake = events.find((e) => e.type === "lysisWake");
    expect(wake).toBeDefined();
    expect(events.some((e) => e.type === "hit" || e.type === "lysisDeflect")).toBe(false);
    expect(c.r).toBe(14);
    expect(sim.player.x).toBeGreaterThan(c.x + hit(sim, c));
  });

  it("deflects on the near side, unhurt, when the landing is not clear", () => {
    const sim = quietSim(["lysis"]);
    const c = still(sim, sim.debugSpawn("amoeba", 26, 0, 14));
    still(sim, sim.debugSpawn("amoeba", 66, 0, 14));
    expect(sim.dashPreview()?.kind).toBe("deflect");
    const events = dash(sim, 1, 0, 30);
    expect(events.filter((e) => SPECIAL.has(e.type)).map((e) => e.type)).toEqual(["lysisDeflect"]);
    expect(events.some((e) => e.type === "hit")).toBe(false);
    expect(sim.player.x).toBeLessThan(c.x - hit(sim, c));
  });

  it("deflects rather than passes when the far side is the dish rim", () => {
    const sim = quietSim(["lysis"]);
    sim.player.x = sim.arenaR - 50;
    still(sim, sim.debugSpawn("amoeba", sim.arenaR - 24, 0, 14));
    const events = dash(sim, 1, 0, 30);
    expect(events.filter((e) => SPECIAL.has(e.type)).map((e) => e.type)).toEqual(["lysisDeflect"]);
  });

  it("deflects when the DASH left cannot carry you out of a big cell", () => {
    const sim = quietSim(["lysis"]);
    still(sim, sim.debugSpawn("amoeba", 50, 0, 40));
    expect(
      dash(sim, 1, 0, 30)
        .filter((e) => SPECIAL.has(e.type))
        .map((e) => e.type),
    ).toEqual(["lysisDeflect"]);
  });

  it("never passes or deflects off a boss: the boss body is ordinary contact", () => {
    const sim = new Sim({ seed: 2, stageId: "vein", view: { x: -150, y: -100, w: 300, h: 200 } });
    sim.graceEnabled = false;
    sim.clearCreatures();
    sim.drainEvents();
    sim.applyMutation("lysis");
    sim.applyMutation("parasite");
    sim.setView({ x: -1200, y: -1200, w: 2400, h: 2400 });
    sim.setPlayerRadius(TUNING.criticalRadius + 0.5);
    stepN(sim, 2);
    stepN(sim, Math.ceil(TUNING.boss.warningTime / dt) + 2);
    expect(sim.phase).toBe("boss");
    const boss = sim.bossCreature()!;
    const d = len(boss.x - sim.player.x, boss.y - sim.player.y) || 1;
    const ux = (boss.x - sim.player.x) / d;
    const uy = (boss.y - sim.player.y) / d;
    sim.player.x = boss.x - ux * (hit(sim, boss) + 4);
    sim.player.y = boss.y - uy * (hit(sim, boss) + 4);
    expect(sim.dashPreview()).toBeNull();
    const events = dash(sim, ux, uy, 20);
    expect(events.some((e) => SPECIAL.has(e.type))).toBe(false);
  });
});

describe("DASH arbitration", () => {
  it("resolves one outcome per DASH contact: a ready, aimed Bond wins over Lysis Wake", () => {
    const sim = quietSim(["parasite", "lysis"]);
    still(sim, sim.debugSpawn("amoeba", 40, 0, 20));
    expect(sim.dashPreview()?.kind).toBe("bond");
    const events = dash(sim, 1, 0, 20);
    expect(events.filter((e) => SPECIAL.has(e.type)).map((e) => e.type)).toEqual(["latch"]);
  });

  it("falls to Lysis Wake while Bond cools, and to ordinary contact with neither", () => {
    const sim = quietSim(["parasite", "lysis"]);
    sim.mut.parasiteCd = 5;
    still(sim, sim.debugSpawn("amoeba", 26, 0, 14));
    expect(sim.dashPreview()?.kind).toBe("pass");
    expect(
      dash(sim, 1, 0, 20)
        .filter((e) => SPECIAL.has(e.type))
        .map((e) => e.type),
    ).toEqual(["lysisWake"]);
    const bare = quietSim([]);
    still(bare, bare.debugSpawn("amoeba", 26, 0, 14));
    expect(bare.dashPreview()).toBeNull();
    expect(dash(bare, 1, 0, 20).some((e) => SPECIAL.has(e.type))).toBe(false);
  });

  it("spends the one special contact on the first red cell: a second cell on the same DASH gets none", () => {
    const sim = quietSim(["lysis"]);
    sim.godMode = true;
    still(sim, sim.debugSpawn("amoeba", 24, 0, 12));
    still(sim, sim.debugSpawn("amoeba", 60, 0, 12));
    const events = dash(sim, 1, 0, 20);
    expect(events.filter((e) => SPECIAL.has(e.type))).toHaveLength(1);
  });

  it("never stacks a Bond on a Wake pass from the same DASH", () => {
    const sim = quietSim(["lysis", "parasite"]);
    sim.godMode = true;
    const first = still(sim, sim.debugSpawn("amoeba", 26, 0, 11));
    still(sim, sim.debugSpawn("amoeba", 70, 0, 20));
    const events = dash(sim, 1, 0, 30);
    const special = events.filter((e) => SPECIAL.has(e.type));
    expect(special).toHaveLength(1);
    expect(first.bonded || special[0].type !== "latch").toBe(true);
  });
});

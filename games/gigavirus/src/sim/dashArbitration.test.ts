import { describe, expect, it } from "vite-plus/test";
import type { SimEvent } from "./events.ts";
import { len } from "./math.ts";
import { MUTATION_TUNING as MT } from "./mutationTuning.ts";
import { Sim } from "./sim.ts";
import { TUNING } from "./tuning.ts";
import { SYNAPSE, cortexArenaOf } from "./cortex/arena.ts";
import type { Creature, DashPlan, SimInput } from "./types.ts";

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

  it("needs intent: a DASH whose center ray passes outside the host's own radius does not attach", () => {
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
  it("passes through one bigger cell to a proved clear landing, with no bite and no hit, and pays 5% of its area on the far side", () => {
    const sim = quietSim(["lysis"]);
    const c = still(sim, sim.debugSpawn("amoeba", 26, 0, 14));
    const plan = sim.dashPreview();
    expect(plan?.kind).toBe("pass");
    expect(plan?.id).toBe(c.id);
    const events = dash(sim, 1, 0, 30);
    const wake = events.find((e) => e.type === "lysisWake");
    expect(wake).toBeDefined();
    expect(events.some((e) => e.type === "hit" || e.type === "lysisDeflect")).toBe(false);
    expect(c.r * c.r).toBeCloseTo(196 * (1 - MT.lysis.passPay), 6);
    expect(events.filter((e) => e.type === "wakePay")).toHaveLength(1);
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

interface Body {
  at: [number, number];
  r: number;
  species?: string;
  v?: [number, number];
  live?: boolean;
  mode?: number;
}

interface Trial {
  hz?: number;
  stage?: string;
  held?: number;
  seconds?: number;
  cooldown?: number;
  cover?: boolean;
}

/** SLOP-19's controlled DASH trials on king-repo#171 (dash-171.mts): one press along +x, then a held stick. */
function trial(cards: Array<string>, bodies: Array<Body>, o: Trial = {}) {
  const hz = o.hz ?? 60;
  const sim = new Sim({ seed: 1, stageId: o.stage, view: { x: -150, y: -100, w: 300, h: 200 } });
  sim.graceEnabled = false;
  sim.clearCreatures();
  sim.drainEvents();
  for (const id of cards) {
    sim.applyMutation(id);
  }
  aim(sim, 1, 0);
  sim.mut.parasiteCd = o.cooldown ?? 0;
  const made = bodies.map((b) => {
    const c = sim.debugSpawn(b.species ?? "amoeba", b.at[0], b.at[1], b.r);
    c.vx = b.v?.[0] ?? 0;
    c.vy = b.v?.[1] ?? 0;
    c.stun = b.live ? 0 : 999;
    if (b.mode !== undefined) {
      c.mode = b.mode;
      c.timer = 1;
    }
    const gate = sim.stageThreats?.gate;
    if (gate) {
      gate.cue.start(c.id, sim.time - gate.hidden - 2);
      gate.seen.add(c.id);
    }
    return c;
  });
  if (o.cover) {
    sim.setControlZones([{ x: 0.62, y: 0.5, r: 0.15 }]);
  }
  const ids = made.map((c) => c.id);
  const preview = sim.dashPreview();
  const events: Array<SimEvent> = [];
  const steps = Math.round(hz * (o.seconds ?? 0.9));
  for (let i = 0; i < steps && sim.player.alive; i++) {
    sim.step(1 / hz, { moveX: i === 0 ? 1 : (o.held ?? 1), moveY: 0, lunge: i === 0 });
    events.push(...sim.drainEvents());
  }
  const kinds = events.flatMap((e) => (SPECIAL.has(e.type) || e.type === "hit" ? [e.type] : []));
  return { sim, preview, events, kinds, made, ids };
}

describe("king-repo#171 review: the promise is the outcome", () => {
  it("proves a pass's exit momentum: a cell just past the landing turns the promise into a deflect, at any frame rate", () => {
    for (const hz of [20, 33, 48, 60]) {
      const r = trial(
        ["lysis"],
        [
          { at: [26, 0], r: 14 },
          { at: [111, 0], r: 14 },
        ],
        {
          hz,
          held: -1,
          seconds: 0.41,
        },
      );
      expect(r.preview?.kind, `${hz} Hz`).toBe("deflect");
      expect(r.kinds, `${hz} Hz`).toEqual(["lysisDeflect"]);
    }
    const open = trial(["lysis"], [{ at: [26, 0], r: 14 }], { held: -1, seconds: 0.9 });
    expect(open.preview?.kind).toBe("pass");
    expect(open.kinds).toEqual(["lysisWake"]);
  });

  it("keeps a promised Bond or deflect at the end of the DASH: never a hit on the last tick", () => {
    for (const hz of [20, 33, 48, 60]) {
      const bond = trial(["parasite"], [{ at: [103, 0], r: 14 }], { hz, seconds: 0.4 });
      expect(bond.preview?.kind, `${hz} Hz`).toBe("bond");
      expect(bond.kinds, `${hz} Hz`).toEqual(["latch"]);
    }
    const deflect = trial(["lysis"], [{ at: [105, 0], r: 14 }], { seconds: 0.32 });
    expect(deflect.preview?.kind).toBe("deflect");
    expect(deflect.kinds).toEqual(["lysisDeflect"]);
  });

  it("binds the outcome at the press: a Bond re-arming mid-flight does not take a promised pass", () => {
    const r = trial(["parasite", "lysis"], [{ at: [40, 0], r: 16 }], { cooldown: 0.025 });
    expect(r.preview?.kind).toBe("pass");
    expect(r.kinds).toEqual(["lysisWake"]);
    expect(r.made[0].bonded).toBe(false);
  });

  it("binds the target at the press: with no mark shown, no later or crossing body is latched", () => {
    const graze = trial(
      ["parasite"],
      [
        { at: [27, 19], r: 14 },
        { at: [61, 0], r: 16 },
      ],
    );
    expect(graze.preview).toBeNull();
    expect(graze.kinds).not.toContain("latch");
    const crossing = trial(["parasite"], [{ at: [60, 22], r: 20, v: [0, -60] }]);
    expect(crossing.preview).toBeNull();
    expect(crossing.kinds).not.toContain("latch");
  });

  it("shows a meal as a meal: Apex Predator's pounce on the cell is not read as a Bond", () => {
    const r = trial(["parasite", "lysis", "apex"], [{ at: [32, 0], r: 12 }]);
    expect(r.preview).toBeNull();
    expect(r.events.some((e) => e.type === "eat" && e.id === r.ids[0])).toBe(true);
    expect(r.kinds.filter((k) => k !== "hit")).toEqual([]);
  });

  it("brakes a promise the world closes after the press instead of switching outcome", () => {
    const sim = quietSim(["parasite", "lysis"]);
    const c = still(sim, sim.debugSpawn("amoeba", 40, 0, 16));
    expect(sim.dashPreview()?.kind).toBe("bond");
    stepN(sim, 1, { moveX: 1, moveY: 0, lunge: true });
    c.mode = 2;
    const events = stepN(sim, 20, { moveX: 1, moveY: 0, lunge: false });
    expect(
      events.filter((e) => SPECIAL.has(e.type) || e.type === "dashBrake").map((e) => e.type),
    ).toEqual(["dashBrake"]);
    expect(events.some((e) => e.type === "hit")).toBe(false);
    expect(c.bonded).toBe(false);
  });
});

describe("king-repo#171 review: Bond's admission and peel", () => {
  it("does not offer or take a cell under the thumb controls", () => {
    const r = trial(["parasite"], [{ at: [40, 0], r: 20 }], { cover: true });
    expect(r.preview).toBeNull();
    expect(r.kinds).not.toContain("latch");
  });

  it("does not offer or take a cell mid-attack: a chasing Lymphocyte", () => {
    const r = trial(
      ["parasite"],
      [{ at: [50, 0], r: 20, species: "lymphocyte", live: true, mode: 2 }],
      {
        stage: "vein",
        seconds: 0.2,
      },
    );
    expect(r.preview).toBeNull();
    expect(r.kinds).not.toContain("latch");
  });

  it("does not offer a Bond whose held-stick peel is not clear", () => {
    const r = trial(
      ["parasite"],
      [
        { at: [40, 0], r: 20 },
        { at: [5, -23], r: 15, v: [0, 34] },
      ],
      { held: 0, seconds: 0.6 },
    );
    expect(r.preview).toBeNull();
    expect(r.kinds).not.toContain("latch");
  });

  it("breaks at once on a hit while latched and pays only what was drained", () => {
    const sim = quietSim(["parasite"]);
    const host = still(sim, sim.debugSpawn("amoeba", 40, 0, 20));
    const events = dash(sim, 1, 0, 0);
    for (let i = 0; i < 30 && sim.mut.latchId === 0; i++) {
      events.push(...stepN(sim, 1, idle));
    }
    expect(sim.mut.latchId).toBe(host.id);
    stepN(sim, 6, idle);
    while (sim.player.lungeInvuln > 0) {
      stepN(sim, 1, idle);
    }
    expect(sim.mut.latchId).toBe(host.id);
    const before = host.r * host.r;
    expect(sim.hurtPlayer(sim.player.x, sim.player.y - 30)).toBe(true);
    const after = stepN(sim, 1, idle);
    expect(sim.mut.latchId).toBe(0);
    expect(after.some((e) => e.type === "unlatch")).toBe(true);
    stepN(sim, 30, idle);
    expect(host.r * host.r).toBeCloseTo(before, 6);
    expect(1 - before / 400).toBeLessThan(MT.parasite.drain);
  });

  it("lets go when its peel route closes while attached", () => {
    const sim = quietSim(["parasite"]);
    sim.godMode = true;
    const host = still(sim, sim.debugSpawn("amoeba", 40, 0, 20));
    dash(sim, 1, 0, 0);
    for (let i = 0; i < 30 && sim.mut.latchId === 0; i++) {
      stepN(sim, 1, idle);
    }
    expect(sim.mut.latchId).toBe(host.id);
    const p = sim.player;
    const intruder = sim.debugSpawn("amoeba", p.x - 60, p.y, 15);
    intruder.stun = 999;
    intruder.vx = 0;
    const events = stepN(sim, 2, idle);
    expect(events.some((e) => e.type === "unlatch")).toBe(true);
    expect(sim.mut.latchId).toBe(0);
  });
});

/** SLOP-19's replays on b867222 (check-b867222.mts): a press on an aimed, warned, still or drifting cell. */
function pressSim(stage: string, card: string, r = 10): Sim {
  const sim = new Sim({ seed: 1, stageId: stage, view: { x: -210, y: -170, w: 420, h: 340 } });
  sim.graceEnabled = false;
  sim.clearCreatures();
  sim.drainEvents();
  sim.applyMutation(card);
  sim.setPlayerRadius(r);
  Object.assign(sim.player, { x: 0, y: 0, aimX: 1, aimY: 0, aimT: sim.time, moveX: 1, moveY: 0 });
  return sim;
}

function actor(sim: Sim, x: number, y: number, r: number, vy = 0, species = "amoeba"): Creature {
  const c = sim.debugSpawn(species, x, y, r);
  Object.assign(c, { stun: 999, vx: 0, vy, age: 10 });
  const gate = sim.stageThreats?.gate;
  if (gate?.cue) {
    gate.cue.start(c.id, sim.time - gate.hidden - 2);
    gate.seen.add(c.id);
  }
  return c;
}

/** One press along (cos turn, sin turn), then the stick held at (stick, 0); times are seconds from the press. */
function press(
  sim: Sim,
  o: { hz?: number; stick?: number; turn?: number; after?: () => void } = {},
) {
  const hz = o.hz ?? 60;
  const t = sim.time;
  const preview: DashPlan | null = sim.dashPreview();
  const events: Array<[string, number]> = [];
  let bound = 0;
  for (let i = 0; i < hz * 0.625 && sim.player.alive; i++) {
    const turn = o.turn ?? 0;
    sim.step(1 / hz, {
      moveX: i ? (o.stick ?? 1) : Math.cos(turn),
      moveY: i ? 0 : Math.sin(turn),
      lunge: i === 0,
    });
    if (i === 0) {
      bound = sim.mut.planId;
      o.after?.();
    }
    for (const e of sim.drainEvents()) {
      if (["hit", "latch", "lysisWake", "dashBrake", "lysisDeflect"].includes(e.type)) {
        events.push([e.type, sim.time - t]);
      }
    }
  }
  return { preview, bound, events };
}

/** A brake or deflect followed by a hit inside the fresh response time. */
function stoppedInPinch(events: Array<[string, number]>): boolean {
  const stop = events.find(([type]) => type === "dashBrake" || type === "lysisDeflect");
  return (
    stop !== undefined &&
    events.some(([type, at]) => type === "hit" && at > stop[1] && at - stop[1] < MT.lysis.response)
  );
}

function cortexArc(card: string, x: number, forceChase: boolean) {
  const sim = pressSim("cortex", card, 14);
  const arena = cortexArenaOf(sim.twist)!;
  const glia = actor(sim, card === "parasite" ? 80 : 40, 0, 18, 0, "glia");
  arena.arcs.add({
    shape: 0,
    ax: x,
    ay: -120,
    bx: x,
    by: 120,
    charge: 1.35,
    fire: SYNAPSE.fire,
    fade: SYNAPSE.fade,
    width: SYNAPSE.width,
    residue: 0,
  });
  stepN(sim, 70, { moveX: 0, moveY: 0, lunge: false });
  sim.drainEvents();
  Object.assign(sim.player, { aimX: 1, aimY: 0, aimT: sim.time, moveX: 1, moveY: 0 });
  return press(sim, { after: () => (forceChase ? (glia.mode = 2) : undefined) });
}

describe("king-repo#171 review 2: the brake is proved before the pinch", () => {
  it("offers no Bond whose near-side brake would recoil into a drifting cell, at 20 and 60 Hz", () => {
    for (const hz of [20, 60]) {
      const sim = pressSim("dish", "parasite");
      actor(sim, 104, 0, 14);
      actor(sim, 70, 28, 14, -45);
      const r = press(sim, { hz });
      expect(stoppedInPinch(r.events), `${hz} Hz`).toBe(false);
      if (r.preview) {
        expect(
          r.events.some(([type]) => type === "hit"),
          `${hz} Hz`,
        ).toBe(false);
      }
    }
  });

  it("does not promise a Wake landing on a charging Cortex line, and its deflect keeps the fresh response time", () => {
    const r = cortexArc("lysis", 103, false);
    expect(r.preview?.kind).toBe("deflect");
    expect(stoppedInPinch(r.events)).toBe(false);
    expect(r.events.some(([type]) => type === "lysisWake")).toBe(false);
  });

  it("offers no Bond whose brake would recoil across a line about to fire", () => {
    const r = cortexArc("parasite", 50, true);
    expect(r.preview).toBeNull();
    expect(stoppedInPinch(r.events)).toBe(false);
  });

  it("holds a braked cell solid but harmless for the fresh response time on a stick held into it", () => {
    const sim = quietSim(["lysis"]);
    still(sim, sim.debugSpawn("amoeba", 26, 0, 14));
    still(sim, sim.debugSpawn("amoeba", 66, 0, 14));
    const events = dash(sim, 1, 0, 0);
    const at = sim.time;
    for (let i = 0; i < 30; i++) {
      events.push(...stepN(sim, 1, { moveX: 1, moveY: 0, lunge: false }));
      if (sim.time - at <= MT.lysis.response) {
        expect(events.some((e) => e.type === "hit")).toBe(false);
      }
    }
    expect(events.some((e) => e.type === "lysisDeflect")).toBe(true);
  });
});

describe("king-repo#171 review 2: the press buys what the body showed", () => {
  it("keeps a steady light stick's shown Bond through the press when the aim memory runs out", () => {
    for (const y of [0, -0.005]) {
      const sim = pressSim("dish", "parasite");
      const host = actor(sim, 101, 12.5, 14);
      const id = host.id;
      sim.step(1 / 60, { moveX: 1, moveY: 0, lunge: false });
      const marks: Array<string> = [];
      for (let i = 0; i < 35; i++) {
        sim.step(1 / 60, { moveX: 0.2, moveY: y, lunge: false });
        marks.push(sim.shown?.kind ?? "-");
      }
      sim.drainEvents();
      expect(marks.slice(-6)).toEqual(Array(6).fill("bond"));
      const events: Array<SimEvent> = [];
      sim.step(1 / 60, { moveX: 0.2, moveY: y, lunge: true });
      expect(sim.mut.planId, `stick y ${y}`).toBe(id);
      events.push(...sim.drainEvents(), ...stepN(sim, 19, { moveX: 0.2, moveY: y, lunge: false }));
      expect(events.some((e) => e.type === "hit")).toBe(false);
      expect(events.some((e) => e.type === "latch" && e.id === id)).toBe(true);
    }
  });

  it("keeps the shown Bond on a press nudged a few hundredths of a radian, and on a neutral-stick press", () => {
    for (const turn of [0, -0.025, -0.05]) {
      const sim = pressSim("dish", "parasite");
      const id = actor(sim, 83, 13, 14).id;
      const r = press(sim, { turn });
      expect(r.preview?.kind).toBe("bond");
      expect(r.bound, `turn ${turn}`).toBe(id);
      expect(r.events.map(([type]) => type)).toEqual(["latch"]);
    }
    for (const y of [0, -0.025]) {
      const sim = pressSim("dish", "parasite");
      Object.assign(sim.player, {
        aimT: sim.time - 0.59,
        vx: 100,
        vy: 100 * y,
        moveX: 0,
        moveY: 0,
      });
      const id = actor(sim, 83, 13, 14).id;
      expect(sim.dashPreview()?.kind).toBe("bond");
      const events = stepN(sim, 1, { moveX: 0, moveY: 0, lunge: true });
      expect(sim.mut.planId, `neutral ${y}`).toBe(id);
      events.push(...stepN(sim, 19, idle));
      expect(events.some((e) => e.type === "hit")).toBe(false);
    }
  });

  it("lets a deliberate re-aim buy a fresh read instead", () => {
    const sim = pressSim("dish", "parasite");
    actor(sim, 83, 13, 14);
    expect(sim.dashPreview()?.kind).toBe("bond");
    const r = press(sim, { turn: Math.PI / 2 });
    expect(r.bound).toBe(0);
  });
});

describe("king-repo#171 review 3", () => {
  it("does not snap a press that clearly re-aims off the shown read onto it", () => {
    for (const card of ["parasite", "lysis"]) {
      for (const a of [-0.05, -0.1, -0.19]) {
        const sim = pressSim("dish", card);
        const id = actor(sim, 83, 13, 14).id;
        const r = press(sim, { turn: a, stick: Math.cos(a) });
        expect(r.preview, `${card} ${a}`).not.toBeNull();
        expect(r.bound, `${card} ${a}`).toBe(Math.abs(a) <= MT.lysis.reaim ? id : 0);
        if (r.bound === 0) {
          expect(r.events.filter(([type]) => SPECIAL.has(type) || type === "dashBrake")).toEqual(
            [],
          );
        }
      }
    }
  });

  it("lets a fresh press that shows a pass supersede the braked contact on the same cell (Second Wind)", () => {
    for (const hz of [20, 60]) {
      for (const delay of [0.05, 0.18]) {
        let marked = 0;
        let passed = 0;
        for (const [x, r] of [
          [62, 14],
          [53, 32],
          [40, 20],
          [70, 24],
        ]) {
          const sim = pressSim("dish", "lysis");
          sim.applyMutation("second_wind");
          sim.player.lungeCharges = sim.stats.lungeCharges;
          actor(sim, x, 0, r);
          if (sim.dashPreview()?.kind !== "deflect") {
            continue;
          }
          const events: Array<SimEvent> = [];
          let deflectAt = -1;
          let pressed = false;
          for (let i = 0; i < hz * 0.9; i++) {
            const again =
              !pressed &&
              deflectAt >= 0 &&
              sim.time - deflectAt >= delay &&
              sim.mut.quietId !== 0 &&
              sim.shown?.kind === "pass";
            if (again) {
              pressed = true;
              marked++;
            }
            sim.step(1 / hz, { moveX: 1, moveY: 0, lunge: i === 0 || again });
            for (const e of sim.drainEvents()) {
              events.push(e);
              if (e.type === "lysisDeflect" && deflectAt < 0) {
                deflectAt = sim.time;
              }
            }
          }
          if (pressed && events.some((e) => e.type === "lysisWake")) {
            passed++;
          }
        }
        expect(marked, `${hz} Hz, ${delay} s`).toBeGreaterThan(0);
        expect(passed, `${hz} Hz, ${delay} s`).toBe(marked);
      }
    }
  });
});

describe("Lysis Wake pay", () => {
  it("pays 5% of the passed cell's area once, at plain food efficiency, with no meal triggers", () => {
    const sim = quietSim(["lysis", "enzymes", "fever"]);
    const c = still(sim, sim.debugSpawn("amoeba", 26, 0, 14));
    const mass = sim.player.mass;
    const events = dash(sim, 1, 0, 60);
    const pay = events.filter((e) => e.type === "wakePay");
    expect(pay).toHaveLength(1);
    const gain = 196 * MT.lysis.passPay * sim.efficiency();
    expect(pay[0]?.type === "wakePay" && pay[0].gain).toBeCloseTo(gain, 2);
    expect(sim.player.mass - mass).toBeGreaterThanOrEqual(gain * 0.98);
    expect(events.some((e) => (e.type === "eat" && e.id === c.id) || e.type === "feverHeat")).toBe(
      false,
    );
    expect(c.alive).toBe(true);
  });

  it("banks the Growth level when the pay crosses it, at 20 and 60 Hz", () => {
    for (const hz of [20, 60]) {
      const s = new Sim({ seed: 1, view: { x: -150, y: -100, w: 300, h: 200 } });
      s.graceEnabled = false;
      s.clearCreatures();
      s.applyMutation("lysis");
      const p = s.player;
      s.grantXp(s.xpForNextLevel() - 0.5);
      s.setPlayerRadius(Math.sqrt(100 + p.xp));
      aim(s, 1, 0);
      still(s, s.debugSpawn("amoeba", 35, 0, 18));
      s.drainEvents();
      const level = p.level;
      let paidAt = -1;
      for (let i = 0; i < hz && paidAt < 0; i++) {
        s.step(1 / hz, { moveX: i < 2 ? 1 : 0, moveY: 0, lunge: i === 0 });
        if (s.drainEvents().some((e) => e.type === "wakePay")) {
          paidAt = i;
        }
      }
      expect(paidAt, `${hz} Hz`).toBeGreaterThanOrEqual(0);
      expect(p.level, `${hz} Hz`).toBe(level + 1);
      expect(p.xp, `${hz} Hz`).toBeLessThan(s.xpForNextLevel());
    }
  });

  it("pays nothing on a deflect", () => {
    const sim = quietSim(["lysis"]);
    const c = still(sim, sim.debugSpawn("amoeba", 26, 0, 14));
    still(sim, sim.debugSpawn("amoeba", 66, 0, 14));
    const mass = sim.player.mass;
    const events = dash(sim, 1, 0, 60);
    expect(events.some((e) => e.type === "wakePay")).toBe(false);
    expect(sim.player.mass).toBe(mass);
    expect(c.r).toBe(14);
  });

  it("keeps inside the cell's secondary-shrink room", () => {
    const sim = quietSim(["lysis"]);
    const c = still(sim, sim.debugSpawn("amoeba", 26, 0, 14));
    sim.shrinkCreature(c, 0.12, "chain");
    dash(sim, 1, 0, 60);
    expect(c.r * c.r).toBeCloseTo(196 * (1 - MT.shrinkCap.mass), 6);
  });
});

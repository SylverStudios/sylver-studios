import { describe, expect, it } from "vite-plus/test";
import { ArcField, ArcPhase, ArcShape, arcContact, arcTouches, inRingGap } from "../arcs.ts";
import type { Arc, ArcHost } from "../arcs.ts";
import { bossDef } from "../bosses.ts";
import type { SimEvent } from "../events.ts";
import { anchorFieldRadius, applyAnchorFields } from "../fields.ts";
import type { FieldBody } from "../fields.ts";
import { len } from "../math.ts";
import { Rng } from "../rng.ts";
import { viewFor } from "../bot.ts";
import { buildModifiers, NEUTRAL_MODS } from "../meta/modifiers.ts";
import type { RunModifiers } from "../meta/modifiers.ts";
import { nextStage, stageIndexOf } from "../progression.ts";
import { Sim } from "../sim.ts";
import { STAGES } from "../stages.ts";
import { TUNING } from "../tuning.ts";
import type { SimInput } from "../types.ts";
import {
  anchorBodies,
  cortexArenaOf,
  pairPassageOk,
  passageWidth,
  rimPassageOk,
  SYNAPSE,
} from "./arena.ts";
import type { AnchorBody } from "./arena.ts";
import { CORTEX_SPECIES } from "./species.ts";
import { WARDEN, wardenOf } from "./warden.ts";

const dt = 1 / 60;
const idle: SimInput = { moveX: 0, moveY: 0, lunge: false };

function stepN(sim: Sim, n: number, input: SimInput = idle): Array<SimEvent> {
  const events: Array<SimEvent> = [];
  for (let i = 0; i < n; i++) {
    sim.step(dt, input);
    events.push(...sim.drainEvents());
  }
  return events;
}

function cortexSim(seed = 1, mods?: RunModifiers): Sim {
  const sim = new Sim({
    seed,
    stageId: "cortex",
    view: { x: -150, y: -100, w: 300, h: 200 },
    mods,
  });
  sim.drainEvents();
  return sim;
}

function lineArc(field: ArcField, ax: number, ay: number, bx: number, by: number): Arc {
  return field.add({
    shape: ArcShape.Line,
    ax,
    ay,
    bx,
    by,
    charge: SYNAPSE.charge,
    fire: SYNAPSE.fire,
    fade: SYNAPSE.fade,
    width: SYNAPSE.width,
    shrink: SYNAPSE.shrink,
  });
}

function fakeHost(): ArcHost & { hurts: number } {
  const host = {
    hurts: 0,
    player: { x: 50, y: 0, r: 10, alive: true },
    creatures: [],
    allies: [],
    creatureById: () => undefined,
    arcImmune: () => false,
    hurtPlayer: () => {
      host.hurts++;
      return true;
    },
    onCreatureHit: () => {},
  };
  return host;
}

function neurons(sim: Sim): Array<{ x: number; y: number }> {
  return sim.creatures
    .filter((c) => c.alive && c.species.id === "neuron")
    .map((c) => ({ x: c.x, y: c.y }));
}

function bodyName(b: AnchorBody): string {
  return `${b.web ? "web" : "neuron"}#${b.id}`;
}

function passageFaults(sim: Sim, fresh: ReadonlySet<number>): Array<string> {
  const bodies = anchorBodies(sim.creatures);
  const faults: Array<string> = [];
  for (const b of bodies) {
    if (!fresh.has(b.id)) {
      continue;
    }
    if (!rimPassageOk(b, TUNING.arenaRadius)) {
      faults.push(`${bodyName(b)}-rim ${Math.round(TUNING.arenaRadius - len(b.x, b.y) - b.r)}`);
    }
    for (const o of bodies) {
      if (o !== b && !pairPassageOk(b, o)) {
        faults.push(
          `${bodyName(b)}-${bodyName(o)} ${Math.round(len(b.x - o.x, b.y - o.y) - b.r - o.r)}`,
        );
      }
    }
  }
  return faults;
}

function wardenFight(seed: number, mods?: RunModifiers): Sim {
  const sim = cortexSim(seed, mods);
  sim.clearCreatures();
  sim.setPlayerRadius(TUNING.criticalRadius + 0.5);
  let events = stepN(sim, 2);
  expect(events.some((e) => e.type === "criticalMass")).toBe(true);
  events = stepN(sim, Math.ceil(TUNING.boss.warningTime / dt) + 2);
  expect(events.some((e) => e.type === "bossSpawn")).toBe(true);
  expect(sim.phase).toBe("boss");
  expect(sim.bossCreature()?.species.id).toBe("warden");
  expect(wardenOf(sim.boss)).not.toBeNull();
  return sim;
}

describe("arc geometry", () => {
  it("measures contact against lines and spokes", () => {
    const field = new ArcField();
    const line = lineArc(field, 0, 0, 100, 0);
    const hit = arcContact(line, 50, 20);
    expect(hit.d).toBeCloseTo(20);
    expect(hit.x).toBeCloseTo(50);
    expect(arcContact(line, 130, 0).d).toBeCloseTo(30);
    const spoke = field.add({
      shape: ArcShape.Spoke,
      cx: 0,
      cy: 0,
      angle: Math.PI / 2,
      inner: 10,
      outer: 100,
      charge: 1,
      fire: 1,
    });
    expect(spoke.ay).toBeCloseTo(10);
    expect(spoke.by).toBeCloseTo(100);
    expect(arcContact(spoke, 5, 50).d).toBeCloseTo(5);
  });

  it("leaves rings open at the gap", () => {
    const ring = new ArcField().add({
      shape: ArcShape.Ring,
      cx: 0,
      cy: 0,
      radius: 200,
      gapAngle: 0,
      gapHalf: 0.4,
      width: WARDEN.arcWidth,
      charge: 1,
      fire: 1,
    });
    expect(inRingGap(ring, 0.3)).toBe(true);
    expect(inRingGap(ring, 0.5)).toBe(false);
    expect(arcTouches(ring, 200, 0, 30)).toBeNull();
    expect(arcTouches(ring, -200, 0, 30)).not.toBeNull();
    expect(arcTouches(ring, 0, 205, 10)).not.toBeNull();
  });
});

describe("arc lifecycle", () => {
  it("charges harmlessly, fires once, fades, and clears", () => {
    const field = new ArcField();
    const host = fakeHost();
    const arc = lineArc(field, 0, 0, 100, 0);
    let firedAt = -1;
    let t = 0;
    while (field.arcs.length > 0 && t < 5) {
      field.update(host, dt);
      t += dt;
      if (arc.phase === ArcPhase.Charge) {
        expect(host.hurts).toBe(0);
      }
      if (arc.phase === ArcPhase.Fire && firedAt < 0) {
        firedAt = t;
      }
    }
    expect(firedAt).toBeGreaterThanOrEqual(0.8);
    expect(host.hurts).toBe(1);
    expect(t).toBeCloseTo(SYNAPSE.charge + SYNAPSE.fire + SYNAPSE.fade, 1);
    expect(field.arcs).toHaveLength(0);
  });

  it("telegraphs every Cortex attack for at least 0.6 s and every arc for 0.8 s", () => {
    expect(SYNAPSE.charge).toBeGreaterThanOrEqual(0.8);
    expect(WARDEN.spokeCharge).toBeGreaterThanOrEqual(0.8);
    expect(WARDEN.ringCharge).toBeGreaterThanOrEqual(0.8);
    expect(WARDEN.pounceTelegraph).toBeGreaterThanOrEqual(0.6);
    expect(WARDEN.ringPounceTelegraph).toBeGreaterThanOrEqual(0.6);
    const sim = cortexSim(4);
    const arena = cortexArenaOf(sim.twist)!;
    const chargeSeen = new Map<number, number>();
    for (let i = 0; i < 60 * 40; i++) {
      sim.godMode = true;
      stepN(sim, 1, { moveX: Math.cos(i / 90), moveY: Math.sin(i / 70), lunge: false });
      for (const a of arena.arcs.arcs) {
        if (a.phase === ArcPhase.Fire && !chargeSeen.has(a.id)) {
          chargeSeen.set(a.id, a.age - a.t);
        }
      }
    }
    expect(chargeSeen.size).toBeGreaterThan(5);
    for (const charged of chargeSeen.values()) {
      expect(charged).toBeGreaterThanOrEqual(0.8 - 1e-6);
    }
  });
});

describe("anchor fields", () => {
  it("drag creatures and cap the player's speed inside the web", () => {
    const sim = cortexSim();
    sim.clearCreatures();
    const astro = sim.debugSpawn("astrocyte", 400, 0);
    const glia = sim.debugSpawn("glia", 420, 0);
    const neuron = sim.debugSpawn("neuron", 380, 30);
    glia.vx = 200;
    neuron.vx = 50;
    const top = 300;
    const inside: FieldBody = { x: 400, y: 10, vx: 400, vy: 0, r: 10 };
    let slow = 0;
    for (let i = 0; i < 30; i++) {
      slow = applyAnchorFields(sim.creatures, inside, top, dt);
    }
    expect(slow).toBeCloseTo(CORTEX_SPECIES.astrocyte.params.fieldSlow ?? 0, 5);
    expect(len(inside.vx, inside.vy)).toBeLessThan(top * (1 - slow) + 1);
    expect(glia.vx).toBeLessThan(100);
    expect(neuron.vx).toBe(50);
    const outside: FieldBody = {
      x: 400 + anchorFieldRadius(astro) + 40,
      y: 0,
      vx: 400,
      vy: 0,
      r: 10,
    };
    expect(applyAnchorFields(sim.creatures, outside, top, dt)).toBe(0);
    expect(outside.vx).toBe(400);
  });
});

describe("the cortex arena", () => {
  it("places spaced neurons around a clear start and links them", () => {
    expect(passageWidth()).toBe(SYNAPSE.passage * 2 * TUNING.criticalRadius);
    for (let seed = 1; seed <= 40; seed++) {
      const sim = cortexSim(seed);
      const placed = sim.creatures.filter((c) => c.alive && c.species === CORTEX_SPECIES.neuron);
      expect(placed.length).toBeGreaterThanOrEqual(6);
      for (const a of placed) {
        expect(len(a.x, a.y)).toBeGreaterThanOrEqual(SYNAPSE.innerClear);
      }
      expect(passageFaults(sim, new Set(placed.map((c) => c.id)))).toEqual([]);
      stepN(sim, 30);
      expect(cortexArenaOf(sim.twist)!.linkCount()).toBeGreaterThanOrEqual(placed.length / 2);
    }
  });

  it("keeps regrown neurons and astrocyte webs clear of narrow passages", () => {
    let moved = 0;
    let kept = 0;
    for (let seed = 1; seed <= 6; seed++) {
      const sim = cortexSim(seed);
      const goal = sim.creatures.filter((c) => c.species === CORTEX_SPECIES.neuron).length;
      sim.clearCreatures();
      const rng = new Rng(seed * 101);
      const seen = new Set<number>();
      for (let t = 0; t < 60 * 60; t++) {
        if (t % 90 === 0) {
          const a = rng.angle();
          const d = rng.range(300, TUNING.arenaRadius - 20);
          const id = sim.debugSpawn("astrocyte", Math.cos(a) * d, Math.sin(a) * d).id;
          stepN(sim, 1);
          const web = sim.creatures.find((c) => c.id === id);
          if (web) {
            kept++;
            moved += web.tx === Math.cos(a) * d ? 0 : 1;
          }
        } else {
          stepN(sim, 1);
        }
        const fresh = new Set<number>();
        for (const b of anchorBodies(sim.creatures)) {
          if (!seen.has(b.id)) {
            fresh.add(b.id);
            seen.add(b.id);
          }
        }
        if (fresh.size > 0) {
          expect(passageFaults(sim, fresh)).toEqual([]);
        }
      }
      const regrown = sim.creatures.filter((c) => c.alive && c.species === CORTEX_SPECIES.neuron);
      expect(regrown.length).toBeGreaterThan(0);
      expect(regrown.length).toBeLessThanOrEqual(goal);
    }
    expect(kept).toBeGreaterThan(0);
    expect(moved).toBeGreaterThan(0);
  });

  it("is deterministic under the run seed", () => {
    expect(neurons(cortexSim(5))).toEqual(neurons(cortexSim(5)));
    expect(neurons(cortexSim(5))).not.toEqual(neurons(cortexSim(6)));
  });

  it("shrinks creatures and hurts the player along a firing arc", () => {
    const sim = cortexSim(2);
    sim.clearCreatures();
    const arena = cortexArenaOf(sim.twist)!;
    const glia = sim.debugSpawn("glia", 200, 60, 12);
    glia.stun = 999;
    sim.player.invuln = 0;
    lineArc(arena.arcs, -100, 0, 100, 0);
    lineArc(arena.arcs, 200, 0, 200, 120);
    const capsid = sim.player.capsid;
    const before = stepN(sim, Math.floor((SYNAPSE.charge - 0.05) / dt));
    expect(before.some((e) => e.type === "hit")).toBe(false);
    const events = stepN(sim, 30);
    expect(events.some((e) => e.type === "hit" && e.byId === 0)).toBe(true);
    expect(sim.player.capsid).toBe(capsid - 1);
    expect(glia.r).toBeLessThan(12);
    expect(arena.creatureZaps).toBeGreaterThanOrEqual(1);
  });
});

describe("The Warden", () => {
  it("casts rings and spokes that always leave room to escape", () => {
    const sim = wardenFight(3);
    sim.godMode = true;
    const arena = cortexArenaOf(sim.twist)!;
    const w = wardenOf(sim.boss)!;
    const seen = new Set<number>();
    let rings = 0;
    let spokes = 0;
    for (let i = 0; i < 60 * 40; i++) {
      stepN(sim, 1);
      const spokeAngles: Array<number> = [];
      for (const a of arena.arcs.arcs) {
        if (a.owner !== w.id || seen.has(a.id)) {
          continue;
        }
        seen.add(a.id);
        if (a.shape === ArcShape.Ring) {
          rings++;
          const chord = 2 * a.radius * Math.sin(a.gapHalf);
          expect(chord).toBeGreaterThanOrEqual(4 * sim.player.r);
        } else if (a.shape === ArcShape.Spoke) {
          spokes++;
          spokeAngles.push(a.angle);
          expect(a.immune).toBe(w.id);
        }
      }
      expect(spokeAngles.length).toBeLessThanOrEqual(WARDEN.spokeCount[2]);
    }
    expect(rings).toBeGreaterThanOrEqual(WARDEN.ringCount[0]);
    expect(spokes).toBeGreaterThanOrEqual(WARDEN.spokeCount[0]);
  });

  it("shrinks under its own and the neurons' arcs, flees when edible, and ends the run", () => {
    const sim = wardenFight(5);
    sim.godMode = true;
    const arena = cortexArenaOf(sim.twist)!;
    const w = wardenOf(sim.boss)!;
    const boss = sim.bossCreature()!;
    const r0 = boss.r;
    let edible = false;
    let shrinks = 0;
    for (let i = 0; i < 16 && !edible; i++) {
      boss.stun = 999;
      boss.vx = 0;
      boss.vy = 0;
      const arc = lineArc(arena.arcs, boss.x - 400, boss.y, boss.x + 400, boss.y);
      arc.owner = i === 0 ? w.id : 0;
      const events = stepN(
        sim,
        Math.ceil((SYNAPSE.charge + SYNAPSE.fire + WARDEN.zapCooldown) / dt),
      );
      shrinks += events.filter((e) => e.type === "bossShrink").length;
      edible = events.some((e) => e.type === "bossEdible" && e.edible);
    }
    expect(w.selfZaps).toBe(1);
    expect(w.zaps).toBeGreaterThan(2);
    expect(shrinks).toBe(w.zaps);
    expect(boss.r).toBeLessThan(r0 * 0.6);
    expect(edible).toBe(true);
    boss.stun = 0;
    stepN(sim, 1);
    expect(w.stateName()).toBe("flee");
    sim.player.x = boss.x;
    sim.player.y = boss.y;
    const events = stepN(sim, 1);
    expect(events.some((e) => e.type === "bossDevour")).toBe(true);
    expect(sim.phase).toBe("outbreak");
    expect(nextStage("cortex")).toBeUndefined();
    const cleared = sim.run.stagesCleared;
    sim.completeStage();
    expect(sim.phase).toBe("complete");
    expect(sim.run.stagesCleared).toBe(cleared + 1);
  });

  it("is registered as the last stage's Apex", () => {
    expect(STAGES.at(-1)?.id).toBe("cortex");
    expect(stageIndexOf("cortex")).toBe(STAGES.length - 1);
    expect(bossDef("warden").title).toBe("THE WARDEN");
  });
});

function topSpeed(
  sim: Sim,
  frames: number,
  pick: (sim: Sim) => Array<{ vx: number; vy: number }>,
): number {
  let top = 0;
  for (let i = 0; i < frames; i++) {
    stepN(sim, 1);
    for (const c of pick(sim)) {
      top = Math.max(top, len(c.vx, c.vy));
    }
  }
  return top;
}

function bossBody(sim: Sim): Array<{ vx: number; vy: number }> {
  return [sim.bossCreature()!];
}

function typicalSpeed(sim: Sim): number {
  const speeds: Array<number> = [];
  for (let i = 0; i < 90; i++) {
    stepN(sim, 10);
    for (const c of sim.creatures) {
      if (c.alive && (c.species.id === "vesicle" || c.species.id === "glia") && c.stun <= 0) {
        speeds.push(len(c.vx, c.vy));
      }
    }
  }
  speeds.sort((x, y) => x - y);
  return speeds[Math.floor(speeds.length / 2)];
}

describe("Resistance in The Cortex", () => {
  const maxed = buildModifiers({}, "classic", 5);

  it("scales The Warden and speeds it up", () => {
    const plain = wardenFight(3);
    const hard = wardenFight(3, maxed);
    expect(hard.bossCreature()!.r).toBeCloseTo(plain.bossCreature()!.r * maxed.bossScale, 5);
    const faster = { ...NEUTRAL_MODS, creatureSpeedMult: maxed.creatureSpeedMult };
    const a = wardenFight(3);
    const b = wardenFight(3, faster);
    a.godMode = true;
    b.godMode = true;
    const ratio = topSpeed(b, 60 * 8, bossBody) / topSpeed(a, 60 * 8, bossBody);
    expect(ratio).toBeGreaterThan(1.1);
    expect(ratio).toBeLessThan(1.2);
  });

  it("makes the Warden's and the neurons' arcs last longer", () => {
    const sim = wardenFight(3, maxed);
    sim.godMode = true;
    const arena = cortexArenaOf(sim.twist)!;
    const w = wardenOf(sim.boss)!;
    const fires = new Map<string, number>();
    for (let i = 0; i < 60 * 30; i++) {
      stepN(sim, 1);
      for (const a of arena.arcs.arcs) {
        const kind = a.owner === w.id ? (a.shape === ArcShape.Ring ? "ring" : "spoke") : "neuron";
        fires.set(kind, a.fire);
      }
    }
    const feed = cortexSim(3, maxed);
    feed.godMode = true;
    stepN(feed, 60 * 20);
    for (const a of cortexArenaOf(feed.twist)!.arcs.arcs) {
      fires.set("neuron", a.fire);
    }
    expect(fires.get("ring")).toBeCloseTo(WARDEN.ringFire * maxed.hazardLifeMult, 5);
    expect(fires.get("spoke")).toBeCloseTo(WARDEN.spokeFire * maxed.hazardLifeMult, 5);
    expect(fires.get("neuron")).toBeCloseTo(SYNAPSE.fire * maxed.hazardLifeMult, 5);
  });

  it("speeds up Cortex creatures", () => {
    const plain = cortexSim(2);
    const fast = cortexSim(2, { ...NEUTRAL_MODS, creatureSpeedMult: maxed.creatureSpeedMult });
    plain.godMode = true;
    fast.godMode = true;
    expect(typicalSpeed(fast) / typicalSpeed(plain)).toBeGreaterThan(1.08);
  });

  it("keeps hunter-biased spawns behind the microglia's gate", () => {
    const sim = cortexSim(4, maxed);
    sim.godMode = true;
    const s = sim.stage;
    const holdAt = (progress: number, seconds: number) => {
      const r = s.startRadius + (s.criticalRadius - s.startRadius) * progress;
      let most = 0;
      for (let i = 0; i < seconds * 60; i++) {
        sim.setPlayerRadius(r);
        sim.setView(viewFor(sim));
        stepN(sim, 1);
        most = Math.max(
          most,
          sim.creatures.filter((c) => c.alive && c.species.id === "microglia").length,
        );
      }
      return most;
    };
    const gate = CORTEX_SPECIES.microglia.minProgress ?? 0;
    expect(holdAt(gate - 0.08, 60)).toBe(0);
    expect(holdAt(gate + 0.2, 60)).toBeGreaterThan(0);
  });
});

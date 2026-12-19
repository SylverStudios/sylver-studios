import { afterAll, beforeAll, describe, expect, it, onTestFinished } from "vite-plus/test";
import {
  ARC_HITBOX,
  ArcField,
  ArcPhase,
  ArcShape,
  arcContact,
  arcTouches,
  inRingGap,
} from "../arcs.ts";
import type { Arc, ArcHost } from "../arcs.ts";
import { bossDef } from "../bosses.ts";
import { feedPaceGain } from "../feedPace.ts";
import type { SimEvent } from "../events.ts";
import { anchorFieldRadius, applyAnchorFields } from "../fields.ts";
import type { FieldBody } from "../fields.ts";
import { len } from "../math.ts";
import { Rng } from "../rng.ts";
import { botInput, viewFor } from "../bot.ts";
import { buildModifiers, NEUTRAL_MODS } from "../meta/modifiers.ts";
import type { RunModifiers } from "../meta/modifiers.ts";
import { nextStage, stageIndexOf } from "../progression.ts";
import { HUNT_CHASE } from "../behaviors.ts";
import { Sim } from "../sim.ts";
import { STAGES } from "../stages.ts";
import { TUNING } from "../tuning.ts";
import type { Creature, SimInput, ViewRect } from "../types.ts";
import {
  anchorBodies,
  arcBudget,
  cortexArenaOf,
  pairPassageOk,
  passageWidth,
  rimPassageOk,
  SYNAPSE,
} from "./arena.ts";
import type { AnchorBody } from "./arena.ts";
import { planRingLane } from "./ringLane.ts";
import { CORTEX_SPECIES } from "./species.ts";
import { CORTEX_STAGE } from "./stage.ts";
import { WARDEN, wardenOf } from "./warden.ts";
import { pinStagedEntrances } from "../stagedEntrances.ts";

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

/** Steps with the camera following the swimmer on a phone-shaped view, as the game's does. */
function stepFollow(sim: Sim, n: number, input: SimInput = idle): Array<SimEvent> {
  const events: Array<SimEvent> = [];
  for (let i = 0; i < n; i++) {
    sim.setView(viewFor(sim, PHONE_VIEW.w / PHONE_VIEW.h));
    sim.step(dt, input);
    events.push(...sim.drainEvents());
  }
  return events;
}

function bump(m: Map<number, number>, id: number): void {
  m.set(id, (m.get(id) ?? 0) + 1);
}

function lineVisible(a: Arc, v: ViewRect): boolean {
  for (let u = 0; u <= 1.001; u += 0.1) {
    const x = a.ax + (a.bx - a.ax) * u;
    const y = a.ay + (a.by - a.ay) * u;
    if (x > v.x && x < v.x + v.w && y > v.y && y < v.y + v.h) {
      return true;
    }
  }
  return false;
}

function sweepInput(pattern: number, t: number): SimInput {
  if (pattern === 0) {
    return { moveX: Math.cos(0.6 * t), moveY: Math.sin(0.6 * t), lunge: false };
  }
  if (pattern === 1) {
    return { moveX: Math.floor(t / 3) % 2 === 0 ? 1 : -1, moveY: 0, lunge: false };
  }
  return {
    moveX: Math.floor(t / 2) % 2 === 0 ? 1 : -1,
    moveY: Math.floor(t / 5) % 2 === 0 ? 0.6 : -0.6,
    lunge: false,
  };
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

function gapReachable(arc: Arc, pr: number, arenaR: number): boolean {
  const clear = arc.width + pr * ARC_HITBOX.player;
  const lim = arenaR - pr;
  const lo = Math.max(arc.minRadius, arc.radius - arc.closeSpeed * arc.fire);
  const probe: Arc = { ...arc };
  for (let d = lo; d <= arc.radius; d += 4) {
    for (let k = -8; k <= 8; k++) {
      const th = arc.gapAngle + (k / 8) * arc.gapHalf;
      const x = arc.cx + Math.cos(th) * d;
      const y = arc.cy + Math.sin(th) * d;
      if (len(x, y) > lim) {
        continue;
      }
      let worst = Number.POSITIVE_INFINITY;
      const hi = Math.min(arc.radius, d + 3 * clear);
      for (let rho = Math.max(arc.minRadius, d - 3 * clear); rho <= hi; rho += 2) {
        probe.radius = rho;
        worst = Math.min(worst, arcContact(probe, x, y).d);
      }
      if (worst >= clear) {
        return true;
      }
    }
  }
  return false;
}

interface RingCast {
  sim: Sim;
  rings: Array<Arc>;
  fallbacks: number;
}

function holdForRings(seed: number, x: number, y: number, wardenScale = 1): RingCast {
  const sim = new Sim({ seed, stageId: "cortex" });
  sim.drainEvents();
  sim.godMode = true;
  let scaled = false;
  for (let i = 0; i < 60 * 120; i++) {
    sim.setPlayerRadius(TUNING.criticalRadius);
    sim.player.x = x;
    sim.player.y = y;
    sim.player.vx = 0;
    sim.player.vy = 0;
    sim.setView(viewFor(sim));
    sim.step(dt, idle);
    sim.drainEvents();
    const w = wardenOf(sim.boss);
    const boss = sim.bossCreature();
    if (!w || !boss) {
      continue;
    }
    if (!scaled) {
      boss.r *= wardenScale;
      scaled = true;
    }
    const rings = cortexArenaOf(sim.twist)!.arcs.arcs.filter(
      (a) => a.owner === w.id && a.shape === ArcShape.Ring,
    );
    if (rings.length > 0) {
      return { sim, rings, fallbacks: w.ringFallbacks };
    }
  }
  return { sim, rings: [], fallbacks: wardenOf(sim.boss)?.ringFallbacks ?? 0 };
}

function followLane(sim: Sim): number {
  const w = wardenOf(sim.boss)!;
  const lane = w.lane!;
  const arena = cortexArenaOf(sim.twist)!;
  const ids = new Set(w.laneArcs);
  const t0 = sim.time - dt;
  let next = 1;
  let touched = 0;
  for (let i = 0; i < 60 * 20; i++) {
    const p = sim.player;
    sim.setPlayerRadius(TUNING.criticalRadius);
    sim.setView(viewFor(sim));
    const target = lane.path[Math.min(next, lane.path.length - 1)];
    const stop = lane.stops.find((s) => len(s.x - target.x, s.y - target.y) < 0.01);
    const dx = target.x - p.x;
    const dy = target.y - p.y;
    const d = len(dx, dy);
    const hold = (stop && sim.time - t0 < stop.pass) || next >= lane.path.length - 1;
    if (!hold && d < 14) {
      next++;
    }
    const m = hold ? Math.min(1, d / 40) : 1;
    sim.step(dt, {
      moveX: d > 0 ? (dx / d) * m : 0,
      moveY: d > 0 ? (dy / d) * m : 0,
      lunge: false,
    });
    sim.drainEvents();
    let live = 0;
    for (const a of arena.arcs.arcs) {
      if (!ids.has(a.id) || a.phase === ArcPhase.Done) {
        continue;
      }
      live++;
      const r = sim.player.r * ARC_HITBOX.player;
      if (a.phase === ArcPhase.Fire && arcTouches(a, sim.player.x, sim.player.y, r)) {
        touched++;
      }
    }
    if (live === 0) {
      break;
    }
  }
  return touched;
}

const ARENA_VIEW: ViewRect = { x: -1100, y: -1100, w: 2200, h: 2200 };
/** What a 393x681 phone shows of the Cortex around a swimmer at the critical radius. */
const PHONE_VIEW: ViewRect = { x: -280, y: -485, w: 560, h: 970 };

/**
 * Walls the swimmer in with still glia too big to eat 170 units out (neurons are harmless scenery in her fight), over `span` radians turned away from
 * the Warden, while she tells a cast, and reports what she casts.
 */
function castInCage(span: number, boost = 0) {
  const sim = wardenFight(3);
  sim.godMode = true;
  const w = wardenOf(sim.boss)!;
  const arena = cortexArenaOf(sim.twist)!;
  const full = span >= Math.PI * 2 - 1e-9;
  const n = full ? 10 : 9;
  let cast = false;
  for (let i = 0; i < 60 * 60 && !cast; i++) {
    const p = sim.player;
    if (w.stateName() === "cast-telegraph" && w.casting === "rings") {
      const boss = sim.bossCreature()!;
      const away = Math.atan2(p.y - boss.y, p.x - boss.x);
      const wall: Array<{ c: Creature; x: number; y: number }> = [];
      for (let k = 0; k < n; k++) {
        const a = full ? (k / n) * Math.PI * 2 : away + (k / (n - 1) - 0.5) * span;
        const x = p.x + Math.cos(a) * 170;
        const y = p.y + Math.sin(a) * 170;
        wall.push({ c: sim.debugSpawn("wardenGlia", x, y, 60), x, y });
      }
      if (boost > 0) {
        sim.speedBoost = boost;
      }
      for (let k = 0; k < Math.ceil(WARDEN.castTelegraph / dt) + 2; k++) {
        for (const b of wall) {
          b.c.x = b.x;
          b.c.y = b.y;
          b.c.vx = 0;
          b.c.vy = 0;
        }
        stepN(sim, 1);
      }
      cast = true;
    } else {
      stepN(sim, 1);
    }
  }
  return {
    cast,
    fallbacks: w.ringFallbacks,
    spokes: arena.arcs.arcs.some((a) => a.owner === w.id && a.shape === ArcShape.Spoke),
    vetoes: w.vetoes(),
  };
}

function wardenFight(seed: number, mods?: RunModifiers): Sim {
  const sim = cortexSim(seed, mods);
  sim.clearCreatures();
  sim.setView(PHONE_VIEW);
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

  it("teaches with one harmless on-screen link before any other link fires nearby", () => {
    let taught = 0;
    let lessons = 0;
    for (let seed = 1; seed <= 60; seed++) {
      const sim = cortexSim(seed);
      const arena = cortexArenaOf(sim.twist)!;
      const known = new Set<number>();
      let lesson: Arc | null = null;
      let after: Arc | null = null;
      let hurt = false;
      for (let i = 0; i < 60 * 90 && !after; i++) {
        const p = sim.player;
        const v = viewFor(sim);
        const screen = Math.max(v.w, v.h);
        sim.setView(v);
        const held = arena.previewArc !== 0 || arena.previewShown !== 0;
        const picked = arena.arcs.arcs.find((a) => a.id === arena.previewArc);
        const pinned =
          picked !== undefined &&
          picked.phase === ArcPhase.Charge &&
          picked.t > picked.charge - 0.1;
        sim.godMode = !pinned && lesson?.phase !== ArcPhase.Fire;
        if (picked && pinned) {
          p.x = (picked.ax + picked.bx) / 2;
          p.y = (picked.ay + picked.by) / 2;
          p.vx = 0;
          p.vy = 0;
          p.invuln = 0;
        }
        const events = stepN(sim, 1, {
          moveX: Math.cos(i / 140),
          moveY: Math.sin(i / 110),
          lunge: false,
        });
        hurt ||= events.some(
          (e) => e.type === "hit" && e.byId === 0 && lesson?.phase === ArcPhase.Fire,
        );
        if (!lesson && arena.previewShown) {
          lesson = arena.arcs.arcs.find((a) => a.id === arena.previewShown) ?? null;
          expect(lesson).not.toBeNull();
          expect(lesson!.phase).toBe(ArcPhase.Fire);
          expect(lesson!.harmless).toBe(true);
          expect(lesson!.residue).toBe(0);
          expect(lineVisible(lesson!, v)).toBe(true);
        }
        for (const a of arena.arcs.arcs) {
          if (a.owner !== 0 || a.phase === ArcPhase.Done) {
            continue;
          }
          const d = arcContact(a, p.x, p.y).d;
          const fresh = !known.has(a.id);
          known.add(a.id);
          if (!arena.previewDone) {
            if (d < screen * 0.5) {
              expect(a.harmless).toBe(true);
            }
            if (held && fresh) {
              expect(d).toBeGreaterThan(screen * 0.8);
            }
          } else if (lesson && fresh && d < screen * 0.5 && !after) {
            after = a;
          }
        }
      }
      if (lesson) {
        lessons++;
      }
      expect(hurt).toBe(false);
      if (after) {
        expect(after.harmless).toBe(false);
        taught++;
      }
    }
    expect(lessons).toBeGreaterThanOrEqual(55);
    expect(taught).toBeGreaterThanOrEqual(50);
  }, 30_000);

  it("finishes the preview only on a harmless zap the moving camera shows", () => {
    let runs = 0;
    let seen = 0;
    let harmfulFirst = 0;
    let doneUnseen = 0;
    let taught = 0;
    let overlaps = 0;
    for (let seed = 1; seed <= 12; seed++) {
      for (const aspect of [16 / 10, 390 / 844]) {
        for (const pattern of [0, 1, 2]) {
          const sim = cortexSim(seed);
          sim.godMode = true;
          const arena = cortexArenaOf(sim.twist)!;
          let cx = sim.player.x;
          let cy = sim.player.y;
          let first: Arc | null = null;
          let harmlessSeen = false;
          let doneAt = -1;
          let harmfulAfter = false;
          const known = new Set<number>();
          for (let i = 0; i < 60 * 45; i++) {
            const want = viewFor(sim, aspect);
            cx += (sim.player.x - cx) * (4 * dt);
            cy += (sim.player.y - cy) * (4 * dt);
            const v = { x: cx - want.w / 2, y: cy - want.h / 2, w: want.w, h: want.h };
            sim.setView(v);
            const held = arena.previewArc !== 0 || arena.previewShown !== 0;
            stepN(sim, 1, sweepInput(pattern, i * dt));
            for (const a of arena.arcs.arcs) {
              if (a.owner === 0 && !known.has(a.id)) {
                known.add(a.id);
                const near = arcContact(a, sim.player.x, sim.player.y).d < Math.max(v.w, v.h) * 0.8;
                if (held && near) {
                  overlaps++;
                }
              }
            }
            for (const a of arena.arcs.arcs) {
              if (a.owner !== 0 || a.phase !== ArcPhase.Fire || !lineVisible(a, v)) {
                continue;
              }
              first ??= a;
              harmlessSeen ||= a.harmless;
              harmfulAfter ||= doneAt >= 0 && !a.harmless;
            }
            if (arena.previewDone && doneAt < 0) {
              doneAt = sim.time;
              if (!harmlessSeen) {
                doneUnseen++;
              }
            }
          }
          runs++;
          if (first) {
            seen++;
            if (!first.harmless) {
              harmfulFirst++;
            }
          }
          if (harmfulAfter) {
            taught++;
          }
        }
      }
    }
    expect(harmfulFirst).toBe(0);
    expect(doneUnseen).toBe(0);
    expect(overlaps).toBe(0);
    expect(seen).toBeGreaterThanOrEqual(runs * 0.85);
    expect(taught).toBeGreaterThanOrEqual(runs * 0.5);
  }, 60_000);

  it("is deterministic under the run seed", () => {
    expect(neurons(cortexSim(5))).toEqual(neurons(cortexSim(5)));
    expect(neurons(cortexSim(5))).not.toEqual(neurons(cortexSim(6)));
  });

  it("tells telemetry each feed link once and names the bolt behind its hit and its bait", () => {
    const sim = cortexSim(3);
    sim.clearCreatures();
    const arena = cortexArenaOf(sim.twist)!;
    arena.previewDone = true;
    arena.aim = null;
    const p = sim.player;
    const a = sim.debugSpawn("neuron", -150, 60, 40);
    const b = sim.debugSpawn("neuron", 150, 60, 40);
    const c = sim.debugSpawn("neuron", -150, -220, 40);
    const hunter = sim.debugSpawn("microglia", 60, 60, 30);
    for (const n of [a, b, c, hunter]) {
      n.noCull = true;
    }
    const tells = new Map<number, { a: number; b: number; harmless: boolean }>();
    const fired = new Map<number, number>();
    const ended = new Map<number, number>();
    const cancelled = new Map<number, number>();
    const hits: Array<Extract<SimEvent, { type: "hit" }>> = [];
    const baits: Array<Extract<SimEvent, { type: "linkBait" }>> = [];
    let pinned = 0;
    let cut = 0;
    for (let i = 0; i < 60 * 40 && (hits.length === 0 || cut === 0 || tells.size < 3); i++) {
      if (pinned && arena.arcs.isActive(pinned)) {
        p.x = 0;
        p.y = 60;
        p.vx = 0;
        p.vy = 0;
        hunter.x = 60;
        hunter.y = 60;
        hunter.stun = 1;
        hunter.mode = HUNT_CHASE;
      } else {
        p.x = 0;
        p.y = -40;
        p.invuln = 0;
      }
      sim.setView({ x: p.x - 300, y: p.y - 300, w: 600, h: 600 });
      for (const e of stepN(sim, 1)) {
        if (e.type === "linkTell") {
          tells.set(e.arc, { a: e.a, b: e.b, harmless: e.harmless });
          const ends = new Set([e.a, e.b]);
          if (!pinned && hits.length === 0 && ends.has(a.id) && ends.has(b.id)) {
            pinned = e.arc;
          } else if (cut === 0 && ends.has(c.id)) {
            cut = e.arc;
            c.alive = false;
          }
        } else if (e.type === "linkFire") {
          bump(fired, e.arc);
        } else if (e.type === "linkEnd") {
          bump(ended, e.arc);
        } else if (e.type === "linkCancel") {
          bump(cancelled, e.arc);
        } else if (e.type === "hit") {
          hits.push(e);
        } else if (e.type === "linkBait") {
          baits.push(e);
        }
      }
      if (pinned && !arena.arcs.isActive(pinned) && hits.length > 0) {
        pinned = -1;
      }
    }
    expect(cut).toBeGreaterThan(0);
    expect(cancelled.get(cut)).toBe(1);
    expect(fired.has(cut)).toBe(false);
    for (const [id, t] of tells) {
      expect(t.harmless).toBe(false);
      const done = (fired.get(id) ?? 0) + (cancelled.get(id) ?? 0);
      expect(done).toBeLessThanOrEqual(1);
      expect(ended.get(id) ?? 0).toBe(fired.get(id) ?? 0);
    }
    expect(hits.length).toBeGreaterThan(0);
    const bolt = hits[0]?.arcId ?? 0;
    expect(hits[0]?.bySpecies).toBe("arc");
    expect(tells.get(bolt)).toMatchObject({ a: Math.min(a.id, b.id), b: Math.max(a.id, b.id) });
    expect(baits).toContainEqual({
      type: "linkBait",
      arc: bolt,
      id: hunter.id,
      lured: true,
      edible: false,
    });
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

describe("the Cortex feed clocks", () => {
  it("opens with a 10 s body grace and a 5 s fade", () => {
    const sim = cortexSim(2);
    sim.godMode = true;
    stepN(sim, Math.round(9.9 / dt));
    expect(sim.inGraceWindow()).toBe(true);
    stepN(sim, Math.round(0.3 / dt));
    expect(sim.inGraceWindow()).toBe(false);
    expect(sim.graceRadius()).toBeGreaterThan(0);
    stepN(sim, Math.round(5 / dt));
    expect(sim.graceRadius()).toBe(0);
  });

  it("debuts its gated species one at a time, at least 10 s apart", () => {
    for (const seed of [2, 7, 9]) {
      const sim = cortexSim(seed);
      sim.godMode = true;
      const r = sim.stage.startRadius + (sim.stage.criticalRadius - sim.stage.startRadius) * 0.45;
      const times: Array<number> = [];
      const debuts = new Set<string>();
      for (let i = 0; i < 60 * 90; i++) {
        sim.setPlayerRadius(r);
        sim.setView(viewFor(sim));
        for (const e of stepN(sim, 1, botInput(sim, { skill: 1 }))) {
          if (e.type === "threatDebut") {
            times.push(sim.time);
            debuts.add(e.species);
          }
        }
        while (sim.pendingLevels > 0) {
          sim.consumeLevel();
        }
      }
      expect(debuts.size).toBeGreaterThanOrEqual(3);
      expect(times[0]).toBeGreaterThanOrEqual(10);
      for (let k = 1; k < times.length; k++) {
        expect(times[k] - times[k - 1]).toBeGreaterThanOrEqual(
          (CORTEX_STAGE.director?.cardGap ?? 3) - 1e-9,
        );
      }
    }
  });

  it("paces growth by band at .75 of the base yield, slowing the last band", () => {
    const pace = CORTEX_STAGE.feedPace;
    expect(CORTEX_STAGE.feedGrowthScale).toBe(0.75);
    expect(pace?.edges).toEqual([15, 22.5, 32.5, 47.5]);
    const gains = [0.58, 0.76, 1.45, 1.45, 0.55];
    [12, 18, 27, 40, 52].forEach((r, i) => expect(feedPaceGain(pace, r)).toBeCloseTo(gains[i], 9));
    const cortex = cortexSim(1);
    const dish = new Sim({ seed: 1, stageId: "dish" });
    cortex.setPlayerRadius(52);
    dish.setPlayerRadius(52);
    const dishScale = (dish.stage.feedGrowthScale ?? 1) * feedPaceGain(dish.stage.feedPace, 52);
    expect(cortex.efficiency()).toBeCloseTo((dish.efficiency() / dishScale) * 0.75 * 0.55, 9);
  });
});

/** A live, not edible Warden just ahead of a swimmer who dashes straight into her. */
function dashInto(apex: boolean) {
  const sim = wardenFight(3);
  if (apex) {
    sim.applyMutation("apex");
  }
  sim.setPlayerRadius(60);
  const p = sim.player;
  p.x = 0;
  p.y = 0;
  p.vx = 0;
  p.vy = 0;
  const m = sim.bossCreature()!;
  m.r = 72;
  m.x = 125;
  m.y = 0;
  m.vx = 0;
  m.vy = 0;
  sim.step(dt, idle);
  sim.drainEvents();
  const flags = { edible: m.edible, pounceable: m.pounceable };
  sim.step(dt, { moveX: 1, moveY: 0, lunge: true });
  const events = sim.drainEvents();
  return {
    flags,
    eaten: events.some((e) => e.type === "eat" && e.species === "warden"),
    alive: m.alive,
    phase: sim.phase,
  };
}

describe("The Warden", () => {
  it("cannot be eaten by an Apex Predator dash into her while she is not edible", () => {
    const dash = dashInto(true);
    expect(dash.flags).toEqual({ edible: false, pounceable: false });
    expect(dash.eaten).toBe(false);
    expect(dash.alive).toBe(true);
    expect(dash.phase).toBe("boss");
    expect(dashInto(false).alive).toBe(true);
  });

  it("changes size only by her own payment: no mutation proc, contact or remote effect shrinks, drains or latches her", () => {
    const sim = wardenFight(3);
    const kit = {
      cilia: 3,
      flagella: 3,
      enzymes: 3,
      chain: 1,
      regen: 1,
      hunger: 1,
      capsid: 1,
      overdrive: 1,
      titan: 1,
      mitosis: 1,
      lysis: 1,
      fever: 1,
      singularity: 1,
      molt: 1,
      spores: 1,
      parasite: 1,
    };
    for (const [id, n] of Object.entries(kit)) {
      for (let i = 0; i < n; i++) {
        sim.applyMutation(id);
      }
    }
    sim.setPlayerRadius(63.51);
    const m = sim.bossCreature()!;
    const rng = new Rng(11);
    for (let i = 0; i < 40; i++) {
      const a = rng.range(0, Math.PI * 2);
      const d = rng.range(160, 700);
      sim.debugSpawn("glia", sim.player.x + Math.cos(a) * d, sim.player.y + Math.sin(a) * d, 12);
    }
    let r = m.r;
    const stray: Array<string> = [];
    for (let i = 0; i < 60 * 10; i++) {
      const input = botInput(sim, { skill: 1 });
      const near = len(m.x - sim.player.x, m.y - sim.player.y) - m.r - sim.player.r < 120;
      sim.step(dt, { ...input, lunge: near || input.lunge });
      for (const e of sim.drainEvents()) {
        if (e.type === "bossShrink" && e.id === m.id) {
          r = e.r;
        }
        if ((e.type === "shrink" || e.type === "virionHit") && e.id === m.id) {
          stray.push(e.type);
        }
      }
      if (m.r !== r) {
        stray.push(`radius ${r.toFixed(1)} -> ${m.r.toFixed(1)}`);
        r = m.r;
      }
      if (!m.alive || m.edible) {
        break;
      }
    }
    expect(stray).toEqual([]);
  });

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

  it.each([
    ["near rim", 910, 0, 120, 1],
    ["mid-arena", 500, 0, 120, 1],
    ["near rim, three rings", 910, 0, 30, 0.6],
  ] as const)(
    "only opens ring gaps the player can reach inside the glass, and can walk through (%s)",
    (name, x, y, seeds, scale) => {
      let casts = 0;
      let unreachable = 0;
      let touched = 0;
      let threeRing = 0;
      for (let seed = 1; seed <= seeds; seed++) {
        const cast = holdForRings(seed, x, y, scale);
        if (cast.rings.length === 0) {
          continue;
        }
        casts++;
        threeRing += cast.rings.length === 3 ? 1 : 0;
        unreachable += cast.rings.filter(
          (a) => !gapReachable(a, TUNING.criticalRadius, 1000),
        ).length;
        touched += followLane(cast.sim) > 0 ? 1 : 0;
      }
      expect({ name, unreachable, touched }).toEqual({ name, unreachable: 0, touched: 0 });
      expect(casts).toBeGreaterThanOrEqual(Math.floor(seeds * 0.95));
      if (scale < 1) {
        expect(threeRing).toBe(casts);
      }
    },
    60_000,
  );

  it("falls back to spokes when no ring lane can be walked", () => {
    const blocked = planRingLane({
      cx: 900,
      cy: 0,
      px: 900,
      py: 0,
      pr: 56,
      speed: 300,
      reversal: 0.5625,
      arenaR: 1000,
      closeSpeed: 80,
      minRadius: 24,
      width: WARDEN.arcWidth,
      rings: [{ radius: 260, gapAngle: 0, gapHalf: 0.56, charge: 1, fire: 7 }],
      blockers: [],
      slows: [],
    });
    expect(blocked).toBeNull();
    const open = castInCage((Math.PI * 4) / 3);
    expect(open.cast).toBe(true);
    expect(open.fallbacks).toBeGreaterThanOrEqual(1);
    expect(open.spokes).toBe(true);
  });

  it("casts neither rings nor spokes for a swimmer caged all round", () => {
    for (const boost of [0, 1.1081]) {
      const shut = castInCage(Math.PI * 2, boost);
      expect(shut.cast).toBe(true);
      expect(shut.fallbacks).toBeGreaterThanOrEqual(1);
      expect(shut.spokes).toBe(false);
      expect(shut.vetoes["spokes:vetoed"]).toBeGreaterThanOrEqual(1);
    }
  });

  it("marks her crossing's lock as the fight's first only on its first crossing, from the lock's own frame, with no band bias in a cue", () => {
    const sim = wardenFight(5);
    sim.godMode = true;
    sim.setView(ARENA_VIEW);
    const w = wardenOf(sim.boss)!;
    const boss = sim.bossCreature()!;
    const locks: Array<{ at: number; arc: number; first: boolean; t: number }> = [];
    let before = true;
    let cueFrames = 0;
    for (let i = 0; i < 60 * 240 && locks.length < 3; i++) {
      const events = stepN(sim, 1);
      if (events.some((e) => e.type === "attackLock" && e.id === boss.id)) {
        const cue = w.crossCue();
        if (cue) {
          locks.push({ ...cue, t: sim.time });
        }
      } else if (locks.length === 0 && w.crossCue()) {
        before = false;
      }
      if (w.crossCue() || w.duelFrame()?.x !== undefined) {
        cueFrames++;
        expect(w.bandBias()).toBeNull();
      }
    }
    expect(before).toBe(true);
    expect(cueFrames).toBeGreaterThan(0);
    expect(locks.map((l) => l.first)).toEqual([true, false, false]);
    expect(new Set(locks.map((l) => l.arc)).size).toBe(3);
    for (const l of locks) {
      expect(l.at).toBeCloseTo(l.t, 9);
    }
  });

  it("keeps a still-legal cast goal she is closing on, so a swimmer swinging side to side never waits 18 s for a tell", () => {
    const worst: Array<number> = [];
    for (const seed of [2, 4]) {
      const sim = new Sim({ seed, stageId: "cortex" });
      sim.clearCreatures();
      sim.setView({ x: -280, y: -485, w: 560, h: 970 });
      sim.setPlayerRadius(TUNING.criticalRadius + 0.5);
      for (let i = 0; i < 60 * 30 && !sim.bossCreature(); i++) {
        stepN(sim, 1);
      }
      sim.godMode = true;
      const boss = sim.bossCreature()!;
      const t0 = sim.time;
      let last = t0;
      let gap = 0;
      for (let i = 0; i < 60 * 120 && boss.alive; i++) {
        for (const e of stepFollow(sim, 1, sweepInput(1, sim.time - t0))) {
          if (
            (e.type === "bossBait" && e.phase === "offer") ||
            (e.type === "bossCast" && e.phase === "tell") ||
            (e.type === "attackLock" && e.id === boss.id)
          ) {
            gap = Math.max(gap, sim.time - last);
            last = sim.time;
          }
        }
      }
      worst.push(Math.max(gap, sim.time - last));
    }
    expect(Math.max(...worst)).toBeLessThan(18);
  }, 60_000);

  it("shrinks only when her rush misses across her own crossing line, flees when edible, and ends the run", () => {
    const sim = wardenFight(5);
    sim.godMode = true;
    sim.setView(ARENA_VIEW);
    const arena = cortexArenaOf(sim.twist)!;
    const w = wardenOf(sim.boss)!;
    const boss = sim.bossCreature()!;
    const r0 = boss.r;
    for (let i = 0; i < 3; i++) {
      boss.stun = 999;
      boss.vx = 0;
      boss.vy = 0;
      const arc = lineArc(arena.arcs, boss.x - 400, boss.y, boss.x + 400, boss.y);
      arc.owner = i === 0 ? w.id : 0;
      stepN(sim, Math.ceil((SYNAPSE.charge + SYNAPSE.fire) / dt));
    }
    expect(w.passiveZaps).toBeGreaterThanOrEqual(3);
    expect(w.zaps).toBe(0);
    expect(boss.r).toBe(r0);
    boss.stun = 0;
    const entry = (TUNING.criticalRadius + 0.5) ** 2;
    let still = true;
    let side: SimInput | null = null;
    let sideUntil = -1;
    let edible = false;
    let shrinks = 0;
    for (let i = 0; i < 60 * 240 && !edible; i++) {
      const input = side && sim.time < sideUntil ? side : idle;
      const events = stepN(sim, 1, input);
      for (const e of events) {
        if (e.type === "attackLock" && e.id === boss.id && w.funnel.called > 0 && !still) {
          const h = Math.atan2(sim.player.y - boss.y, sim.player.x - boss.x);
          let ux = -Math.sin(h);
          let uy = Math.cos(h);
          if (ux * sim.player.x + uy * sim.player.y > 0) {
            ux = -ux;
            uy = -uy;
          }
          side = { moveX: ux, moveY: uy, lunge: false };
          sideUntil = sim.time + 0.9;
        }
        if (e.type === "bossBait" && e.phase === "offer" && still && w.funnel.landed > 0) {
          still = false;
        }
      }
      shrinks += events.filter((e) => e.type === "bossShrink").length;
      edible = events.some((e) => e.type === "bossEdible" && e.edible);
    }
    expect(w.funnel.landed).toBeGreaterThanOrEqual(1);
    expect(w.passiveZaps).toBeGreaterThanOrEqual(3);
    expect(w.zaps).toBe(w.funnel.paid);
    expect(w.zaps).toBeGreaterThanOrEqual(5);
    expect(w.zaps).toBeLessThanOrEqual(7);
    expect(shrinks).toBe(w.zaps);
    const paid = entry * Math.min(WARDEN.creditCap, w.zaps * WARDEN.baitCredit);
    expect(w.paidArea).toBeCloseTo(paid, 6);
    expect(sim.player.r ** 2).toBeGreaterThanOrEqual(entry + paid - 1e-6);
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
  sim["seenThreats"].add("glia");
  for (let k = 0; k < 16; k++) {
    const a = (k / 16) * Math.PI * 2;
    sim.debugSpawn("glia", Math.cos(a) * (250 + k * 20), Math.sin(a) * (250 + k * 20));
  }
  const speeds: Array<number> = [];
  for (let i = 0; i < 90; i++) {
    stepN(sim, 10);
    for (const c of sim.creatures) {
      if (c.alive && c.species.id === "glia" && c.stun <= 0) {
        speeds.push(len(c.vx, c.vy));
      }
    }
  }
  speeds.sort((x, y) => x - y);
  return speeds[Math.floor(speeds.length / 2)];
}

const HANDLINGS = [
  { name: "today's handling", accelTime: 0.4, budget: 1.14 },
  { name: "the heavy-start trial's handling", accelTime: 0.4 / 0.85, budget: 0.55 + 0.6583 },
];

function pinAccelTime(accelTime: number): void {
  const player = TUNING.player as { accelTime: number };
  const was = player.accelTime;
  player.accelTime = accelTime;
  onTestFinished(() => {
    player.accelTime = was;
  });
}

function readHost(budget: number): ArcHost & { hurts: number; seen: boolean } {
  const host = { ...fakeHost(), budget, seen: true, readable: () => host.seen };
  host.hurtPlayer = () => {
    host.hurts++;
    return true;
  };
  return host;
}

function firstHurt(field: ArcField, host: ArcHost & { hurts: number }, until = 4): number {
  for (let t = dt; t <= until; t += dt) {
    field.update(host, dt);
    if (host.hurts > 0) {
      return field.arcs[0]?.age ?? t;
    }
  }
  return -1;
}

function longLine(field: ArcField, charge: number): Arc {
  return field.add({
    shape: ArcShape.Line,
    ax: 0,
    ay: 0,
    bx: 100,
    by: 0,
    charge,
    fire: 3,
    fade: SYNAPSE.fade,
    width: SYNAPSE.width,
  });
}

interface Thumb {
  x: number;
  y: number;
  on: boolean;
}

function thumbHost(
  view: ViewRect,
  thumb: Thumb,
  player: { x: number; y: number },
): ArcHost & { hurts: number; hurtAt: Array<number>; frame: number } {
  const r = (view.w * 68) / 390;
  const host = {
    ...fakeHost(),
    hurtAt: [] as Array<number>,
    frame: 0,
    budget: 1.14,
    player: { x: player.x, y: player.y, r: 56, alive: true },
    readable: (x: number, y: number) =>
      x >= view.x &&
      x <= view.x + view.w &&
      y >= view.y &&
      y <= view.y + view.h &&
      !(thumb.on && len(x - thumb.x, y - thumb.y) < r),
  };
  host.hurtPlayer = () => {
    host.hurts++;
    host.hurtAt.push(host.frame);
    return true;
  };
  return host;
}

function closingRing(field: ArcField, gapAngle: number): Arc {
  return field.add({
    shape: ArcShape.Ring,
    cx: 0,
    cy: 0,
    radius: 259.2,
    closeSpeed: 72,
    minRadius: 24,
    width: 9,
    charge: 1.20833,
    fire: 7,
    gapAngle,
    gapHalf: 145.6 / 259.2,
  });
}

const RING_VIEW: ViewRect = { x: -122, y: -606, w: 560, h: 1212 };

function closingRingHits(covered: boolean): Array<number> {
  const field = new ArcField();
  const host = thumbHost(RING_VIEW, { x: 112.9, y: 0, on: covered }, { x: 158, y: 0 });
  closingRing(field, Math.PI);
  for (host.frame = 1; host.frame <= 240 && host.hurts === 0; host.frame++) {
    field.update(host, dt);
  }
  return host.hurtAt;
}

function gapCrossingHits(covered: boolean): Array<number> {
  const field = new ArcField();
  const thumb = { x: 96, y: 132, on: covered };
  const host = thumbHost(RING_VIEW, thumb, { x: 83, y: 0 });
  closingRing(field, 0);
  for (host.frame = 1; host.frame <= 240 && host.hurts === 0; host.frame++) {
    host.player.y = 0.4 * (host.frame - 206.5);
    thumb.on = covered && host.frame <= 206;
    field.update(host, dt);
  }
  return host.hurtAt;
}

interface DrawnCheck {
  short: Array<string>;
  checked: Record<string, number>;
}

/** Every arc whose charge showed for less than the budget or its own charge, counted from the first frame it shows to the frame it fires. */
function drawnShort(sim: Sim, frames: number, input: (i: number) => SimInput): DrawnCheck {
  const arena = cortexArenaOf(sim.twist)!;
  const born = new Map<number, { frame: number; budget: number; kind: string }>();
  const checked: Record<string, number> = {};
  const short: Array<string> = [];
  for (let i = 0; i < frames; i++) {
    sim.godMode = true;
    stepFollow(sim, 1, input(i));
    for (const a of arena.arcs.arcs) {
      const b = born.get(a.id);
      if (!b) {
        const kind =
          a.owner === 0
            ? "link"
            : a.bait !== 0
              ? "crossing"
              : a.shape === ArcShape.Ring
                ? "ring"
                : "spoke";
        born.set(a.id, { frame: i, budget: arcBudget(sim.threatHost()), kind });
      } else if (a.phase === ArcPhase.Fire && b.frame >= 0) {
        const drawn = (i - b.frame) * dt;
        checked[b.kind] = (checked[b.kind] ?? 0) + 1;
        if (drawn < Math.max(b.budget, a.charge) - 1e-9) {
          short.push(`${b.kind} ${a.id} drew ${drawn.toFixed(4)} of ${a.charge.toFixed(4)}`);
        }
        b.frame = -1;
      }
    }
  }
  return { short, checked };
}

function pounceOutcome(gap: number, coverStep: number) {
  const sim = wardenFight(3);
  sim.godMode = true;
  sim.setView(ARENA_VIEW);
  const boss = sim.bossCreature()!;
  let tell = -1;
  let tellAt = -1;
  let released = -1;
  let cancelled = -1;
  for (let i = 0; i < 60 * 12 && released < 0 && cancelled < 0; i++) {
    boss.x = -300;
    boss.y = 0;
    sim.player.x = boss.x + boss.r + sim.player.r + gap;
    sim.player.y = 0;
    sim.player.vx = 0;
    sim.player.vy = 0;
    const covered = tell >= 0 && i - tell === coverStep;
    if (covered) {
      const x = boss.x + Math.cos(boss.heading) * boss.r;
      const y = boss.y + Math.sin(boss.heading) * boss.r;
      sim.setControlZones([
        {
          x: (x - ARENA_VIEW.x) / ARENA_VIEW.w,
          y: (y - ARENA_VIEW.y) / ARENA_VIEW.h,
          r: (boss.r * 0.3) / ARENA_VIEW.w,
        },
      ]);
    }
    const events = stepN(sim, 1);
    if (covered) {
      sim.setControlZones([]);
    }
    for (const e of events) {
      if (e.type === "bossTelegraph" && e.id === boss.id && e.kind === "surge" && tell < 0) {
        tell = i;
        tellAt = sim.time;
      } else if (tell >= 0 && e.type === "tellCancel" && e.id === boss.id) {
        cancelled = i - tell;
      } else if (tell >= 0 && e.type === "bossSurge" && e.id === boss.id) {
        released = i - tell;
      }
    }
  }
  return { sim, tellAt, released, cancelled };
}

/** A pounce set up from 200 units while a spoke of her own burns above the swimmer, who holds `stick` and drifts on `vy`. */
function pounceOverSpoke(stick: number, vy: number) {
  const sim = wardenFight(3);
  sim.godMode = true;
  sim.setView(ARENA_VIEW);
  const w = wardenOf(sim.boss)!;
  const boss = sim.bossCreature()!;
  const arena = cortexArenaOf(sim.twist)!;
  const p = sim.player;
  let told = -1;
  for (let i = 0; i < 150 && told < 0; i++) {
    boss.x = -300;
    boss.y = 0;
    p.x = boss.x + boss.r + p.r + 200;
    p.y = 0;
    p.vx = 0;
    p.vy = vy;
    if (i === 0) {
      arena.arcs.add({
        shape: ArcShape.Spoke,
        owner: w.id,
        immune: w.id,
        cx: p.x,
        cy: p.y - p.r - 30,
        angle: Math.PI,
        inner: 0,
        outer: 600,
        charge: 0,
        fire: 3,
        width: WARDEN.arcWidth,
      });
    }
    const events = stepN(sim, 1, { moveX: 0, moveY: stick, lunge: false });
    if (events.some((e) => e.type === "bossTelegraph" && e.id === boss.id)) {
      told = i;
    }
  }
  return { told, refused: w.vetoes()["pounce:tell"] ?? 0 };
}

interface Opening {
  offer: number;
  settled: number;
  bumps: number;
  pounces: number;
  casts: Array<{ t: number; kind: string }>;
  fires: Array<{ t: number; shown: boolean }>;
}

/** The first 24 s of her fight against a swimmer held still at (x, 0), timed from her arrival. */
function opening(seed: number, x: number): Opening {
  const sim = new Sim({ seed, stageId: "cortex" });
  sim.drainEvents();
  sim.godMode = true;
  const out: Opening = { offer: -1, settled: -1, bumps: 0, pounces: 0, casts: [], fires: [] };
  let t0 = -1;
  let state = "";
  for (let i = 0; i < 60 * 90; i++) {
    sim.setPlayerRadius(TUNING.criticalRadius);
    sim.player.x = x;
    sim.player.y = 0;
    sim.player.vx = 0;
    sim.player.vy = 0;
    sim.setView(viewFor(sim));
    sim.step(dt, idle);
    const events = sim.drainEvents();
    const w = wardenOf(sim.boss);
    if (!w) {
      continue;
    }
    if (t0 < 0) {
      t0 = sim.time;
    }
    const t = sim.time - t0;
    const was = state;
    state = w.stateName();
    for (const e of events) {
      if (e.type === "bossBait" && e.phase === "offer" && out.offer < 0) {
        out.offer = t;
      }
      if (e.type === "bossBait" && e.phase === "standDown" && out.settled < 0) {
        out.settled = t;
      }
      if (e.type === "bossCast" && e.phase === "tell") {
        out.casts.push({ t, kind: e.kind });
      }
      if (e.type === "bossCast" && e.phase === "fire") {
        const m = sim.bossCreature()!;
        const v = sim.view;
        const shown =
          m.x - m.r >= v.x &&
          m.x + m.r <= v.x + v.w &&
          m.y - m.r >= v.y + v.h * WARDEN.hudTop &&
          m.y + m.r <= v.y + v.h;
        out.fires.push({ t, shown });
      }
    }
    if (out.settled < 0 && out.offer >= 0 && was === "pounce" && state === "recover") {
      out.settled = t;
    }
    if (out.settled < 0) {
      out.bumps += was === "hunt" && state === "recover" ? 1 : 0;
      out.pounces += was !== "pounce" && state === "pounce" && w.funnel.released === 0 ? 1 : 0;
    }
    if (t > 24) {
      break;
    }
  }
  return out;
}

/** The live phone's thumbs with the stick fixed: DASH at the right, the stick at the left. */
const FIXED_THUMBS = [
  { x: 0.776, y: 0.871, r: 0.229 },
  { x: 0.224, y: 0.871, r: 0.173 },
];
const HELD_STEER: SimInput = { moveX: -0.291, moveY: 0.291, lunge: false };

interface HeldTrace {
  frames: number;
  clipped: Array<string>;
  offers: number;
  launches: number;
  casts: number;
}

/**
 * Seconds 0-26 of her fight on the phone's view with the stick fixed, the swimmer placed at (x, 0)
 * before she spawns and, from her first line's beam on, holding (-.291, +.291) with no DASH,
 * peeling square off her line from each lock when `peel` is set: every frame of a line, launch, cast tell or cast, any frame
 * whose view does not hold the swimmer's whole disk in its usable area.
 */
function heldTrace(seed: number, x: number, peel: boolean): HeldTrace {
  const sim = new Sim({ seed, stageId: "cortex" });
  sim.drainEvents();
  sim.setControlZones(FIXED_THUMBS);
  sim.setTouchInput(true);
  sim.godMode = true;
  const out: HeldTrace = { frames: 0, clipped: [], offers: 0, launches: 0, casts: 0 };
  let t0 = -1;
  let away: SimInput | null = null;
  let held = false;
  for (let i = 0; i < 60 * 120; i++) {
    const w = wardenOf(sim.boss);
    const m = sim.bossCreature();
    if (t0 < 0 && w) {
      t0 = sim.time;
    }
    if (t0 < 0) {
      sim.setPlayerRadius(TUNING.criticalRadius + 0.6);
      sim.player.x = x;
      sim.player.y = 0;
      sim.player.vx = 0;
      sim.player.vy = 0;
    }
    const v = viewFor(sim, PHONE_VIEW.w / PHONE_VIEW.h);
    sim.setView(v);
    if (t0 >= 0 && w && m?.alive) {
      const st = w.stateName();
      const line = cortexArenaOf(sim.twist)?.arcs.arcs.find(
        (a) => a.bait === m.id && (a.phase === ArcPhase.Charge || a.phase === ArcPhase.Fire),
      );
      const cue =
        st === "pounce"
          ? "launch"
          : line
            ? "line"
            : st === "cast-telegraph" || st === "spokes" || st === "rings"
              ? st
              : null;
      if (cue) {
        const p = sim.player;
        out.frames++;
        const whole =
          p.x - p.r >= v.x &&
          p.x + p.r <= v.x + v.w &&
          p.y - p.r >= v.y + v.h * WARDEN.hudTop &&
          p.y + p.r <= v.y + v.h &&
          !FIXED_THUMBS.some(
            (z) => len(p.x - v.x - z.x * v.w, p.y - v.y - z.y * v.h) < z.r * v.w + p.r,
          );
        if (!whole) {
          out.clipped.push(
            `${seed}/${x}${peel ? " peel" : ""} ${cue} +${(sim.time - t0).toFixed(2)}`,
          );
        }
      }
      if (peel && line?.phase === ArcPhase.Fire && !away) {
        const d = len(line.bx - line.ax, line.by - line.ay) || 1;
        const nx = -(line.by - line.ay) / d;
        const ny = (line.bx - line.ax) / d;
        const s = nx * (sim.player.x - m.x) + ny * (sim.player.y - m.y) >= 0 ? 1 : -1;
        away = { moveX: nx * s, moveY: ny * s, lunge: false };
      }
      if (!line && st !== "pounce" && st !== "pounce-telegraph") {
        away = null;
      }
    }
    const before = w?.stateName();
    sim.step(dt, held ? (away ?? HELD_STEER) : idle);
    for (const e of sim.drainEvents()) {
      if (e.type === "bossBait" && e.phase === "offer") {
        out.offers++;
        held = true;
      }
      out.casts += e.type === "bossCast" && e.phase === "fire" ? 1 : 0;
    }
    const after = wardenOf(sim.boss);
    if (t0 >= 0 && after?.stateName() === "pounce" && before !== "pounce") {
      out.launches++;
    }
    if (t0 >= 0 && sim.time - t0 > 26) {
      break;
    }
    if (!sim.player.alive) {
      break;
    }
  }
  return out;
}

/**
 * Her first ring cast against a swimmer held still at (x, 0); then the swimmer carries its stick
 * (here none) .40 s and holds one full throw at the first displayed opening, `err` off its centre.
 */
interface RingRun {
  cast: boolean;
  hit: boolean;
}

/**
 * One ring cast against a swimmer pinned at (x, 0). With `boost`, the swimmer has a timed speed
 * boost at the cast that then fades as it really does.
 */
function ringRun(seed: number, x: number, err: number, boost = 0): RingRun {
  const sim = new Sim({ seed, stageId: "cortex" });
  sim.drainEvents();
  sim.godMode = true;
  let rings: Array<Arc> = [];
  for (let i = 0; i < 60 * 90 && rings.length === 0; i++) {
    sim.setPlayerRadius(TUNING.criticalRadius);
    sim.player.x = x;
    sim.player.y = 0;
    sim.player.vx = 0;
    sim.player.vy = 0;
    if (boost > 0) {
      sim.speedBoost = boost;
    }
    sim.setView(viewFor(sim));
    sim.step(dt, idle);
    sim.drainEvents();
    const w = wardenOf(sim.boss);
    if (w) {
      rings = cortexArenaOf(sim.twist)!.arcs.arcs.filter(
        (a) => a.owner === w.id && a.shape === ArcShape.Ring && a.phase === ArcPhase.Charge,
      );
    }
  }
  if (rings.length === 0) {
    return { cast: false, hit: false };
  }
  sim.godMode = false;
  sim.player.invuln = 0;
  const p = sim.player;
  const d = len(p.x - rings[0].cx, p.y - rings[0].cy);
  const first = rings.filter((a) => a.radius > d).sort((a, b) => a.radius - b.radius)[0];
  const aim =
    Math.atan2(
      first.cy + Math.sin(first.gapAngle) * first.radius - p.y,
      first.cx + Math.cos(first.gapAngle) * first.radius - p.x,
    ) + err;
  const out = Math.max(...rings.map((a) => a.radius)) + p.r * 2;
  const go: SimInput = { moveX: Math.cos(aim), moveY: Math.sin(aim), lunge: false };
  let hit = false;
  const t0 = sim.time;
  while (sim.time - t0 < 8 && p.alive) {
    sim.setView(viewFor(sim));
    const away = len(p.x - first.cx, p.y - first.cy) >= out;
    sim.step(dt, sim.time - t0 < WARDEN.ringReact || away ? idle : go);
    hit ||= sim.drainEvents().some((e) => e.type === "hit" && rings.some((r) => r.id === e.arcId));
  }
  return { cast: true, hit };
}

describe("the Warden's opening", () => {
  it("teaches her line first: no bump or other pounce before it settles, spokes before rings, no rings before 20 s", () => {
    const lit: Array<number> = [];
    for (const x of [0, 500]) {
      for (let seed = 1; seed <= 6; seed++) {
        const o = opening(seed, x);
        expect({ seed, x, bumps: o.bumps, pounces: o.pounces }).toEqual({
          seed,
          x,
          bumps: 0,
          pounces: 0,
        });
        if (o.offer >= 0) {
          lit.push(o.offer);
        }
        if (o.offer >= 0 && o.offer < WARDEN.openNoLine) {
          for (const cast of o.casts) {
            expect(cast.t).toBeGreaterThan(o.offer);
          }
        }
        expect(o.casts.length).toBeGreaterThan(0);
        expect(o.casts[0].kind).toBe("spokes");
        expect(o.casts[0].t).toBeGreaterThanOrEqual(WARDEN.firstPattern - 1e-6);
        for (const cast of o.casts) {
          if (cast.kind === "rings") {
            expect(cast.t).toBeGreaterThanOrEqual(WARDEN.ringsFrom - 1e-6);
          }
        }
      }
    }
    expect(lit.filter((t) => t <= 3).length).toBeGreaterThanOrEqual(8);
  });

  it("fires each opening cast from where her whole disk reads, with no run of cancelled cues", () => {
    let fires = 0;
    for (const x of [0, 500]) {
      for (let seed = 1; seed <= 6; seed++) {
        const o = opening(seed, x);
        fires += o.fires.length;
        expect(o.fires.filter((f) => !f.shown)).toEqual([]);
        expect(o.casts.length - o.fires.length).toBeLessThanOrEqual(1);
      }
    }
    expect(fires).toBeGreaterThanOrEqual(12);
  });

  it("casts before any line only when no safe line has lit by the fallback time", () => {
    for (const x of [0, 500]) {
      for (let seed = 1; seed <= 6; seed++) {
        const o = opening(seed, x);
        const first = o.casts[0];
        if (first && (o.offer < 0 || o.offer > first.t)) {
          expect(first.t).toBeGreaterThanOrEqual(WARDEN.openNoLine - 1e-6);
        }
      }
    }
  });

  it("keeps the swimmer whole on the phone from her beam through her launch with the stick held (-.291, +.291)", () => {
    const t = heldTrace(2, -400, false);
    expect(t.offers).toBeGreaterThanOrEqual(1);
    expect(t.launches).toBeGreaterThanOrEqual(1);
    expect(t.clipped).toEqual([]);
  }, 60_000);

  it("never clips the swimmer's disk in any frame of a line, launch or cast, held or peeling", () => {
    const clipped: Array<string> = [];
    let launches = 0;
    let casts = 0;
    for (const peel of [false, true]) {
      for (const x of [-400, 400]) {
        for (let seed = 1; seed <= 8; seed++) {
          const t = heldTrace(seed, x, peel);
          clipped.push(...t.clipped);
          launches += t.launches;
          casts += t.casts;
        }
      }
    }
    expect(clipped).toEqual([]);
    expect(launches).toBeGreaterThanOrEqual(16);
    expect(casts).toBeGreaterThanOrEqual(16);
  }, 120_000);

  it("admits a ring cast only when one full-throw heading at its shown first opening clears it, thumb error included", () => {
    const hits: Array<string> = [];
    let casts = 0;
    for (const x of [0, 500]) {
      for (let seed = 1; seed <= 4; seed++) {
        for (const err of [0, -WARDEN.ringAim, WARDEN.ringAim]) {
          const run = ringRun(seed, x, err);
          casts += run.cast ? 1 : 0;
          if (run.hit) {
            hits.push(`${seed}@${x}${err > 0 ? "+" : err < 0 ? "-" : ""}`);
          }
        }
      }
    }
    expect(casts).toBeGreaterThanOrEqual(18);
    expect(hits).toEqual([]);
  }, 120_000);

  it("admits rings only if they clear both under a fading speed boost and without it", () => {
    const hits: Array<string> = [];
    let casts = 0;
    for (const x of [0, 500]) {
      for (let seed = 1; seed <= 4; seed++) {
        for (const err of [0, -WARDEN.ringAim, WARDEN.ringAim]) {
          const run = ringRun(seed, x, err, 1.1081);
          casts += run.cast ? 1 : 0;
          if (run.hit) {
            hits.push(`${seed}@${x}${err > 0 ? "+" : err < 0 ? "-" : ""}`);
          }
        }
      }
    }
    expect(casts).toBeGreaterThanOrEqual(6);
    expect(hits).toEqual([]);
  }, 120_000);

  it("fades her own live arcs when she turns edible, so a flip is never taken back by them", () => {
    const sim = wardenFight(2);
    sim.godMode = true;
    const w = wardenOf(sim.boss)!;
    const arena = cortexArenaOf(sim.twist)!;
    const hers = (): Array<Arc> =>
      arena.arcs.arcs.filter(
        (a) => a.owner === w.id && (a.phase === ArcPhase.Fire || a.phase === ArcPhase.Charge),
      );
    for (let i = 0; i < 60 * 40 && !hers().some((a) => a.phase === ArcPhase.Fire); i++) {
      sim.setView(viewFor(sim));
      stepN(sim, 1);
    }
    const live = hers().filter((a) => a.phase === ArcPhase.Fire);
    expect(live.length).toBeGreaterThan(0);
    sim.godMode = false;
    sim.player.invuln = 0;
    const m = sim.bossCreature()!;
    m.r = sim.edibleRadius() * 0.8;
    stepN(sim, 1);
    expect(hers()).toEqual([]);
    const a = live[0];
    const hits: Array<string> = [];
    for (let i = 0; i < 30; i++) {
      sim.player.x = (a.ax + a.bx) / 2;
      sim.player.y = (a.ay + a.by) / 2;
      for (const e of stepN(sim, 1)) {
        if (e.type === "hit") {
          hits.push(String(e.byId));
        }
      }
    }
    expect(hits).toEqual([]);
  });

  it("does the swimmer no harm with neuron or link-node bodies in her fight", () => {
    const sim = wardenFight(4);
    const p = sim.player;
    const hits: Array<string> = [];
    for (const id of ["neuron", "interneuron"]) {
      const body = sim.debugSpawn(id, p.x + p.r * 0.5, p.y, 40);
      expect(sim.boss?.harmlessBody?.(body)).toBe(true);
      for (let i = 0; i < 20; i++) {
        body.x = p.x + p.r * 0.5;
        body.y = p.y;
        for (const e of stepN(sim, 1)) {
          if (e.type === "hit" && e.byId === body.id) {
            hits.push(id);
          }
        }
      }
      body.alive = false;
    }
    expect(hits).toEqual([]);
  });

  it("fires no scheduled room link in her fight that her held-stick escape proof did not admit", () => {
    const sim = cortexSim(3);
    sim.setView(PHONE_VIEW);
    sim.setPlayerRadius(TUNING.criticalRadius + 0.5);
    stepN(sim, Math.ceil(TUNING.boss.warningTime / dt) + 4);
    expect(sim.phase).toBe("boss");
    sim.godMode = true;
    const arena = cortexArenaOf(sim.twist)!;
    let admits = 0;
    let wrapped = false;
    const seen = new Set<number>();
    let links = 0;
    for (let i = 0; i < 60 * 60; i++) {
      sim.setView(viewFor(sim));
      sim.step(dt, botInput(sim, { skill: 1 }));
      sim.drainEvents();
      const target = arena.target;
      if (!wrapped && sim.phase === "boss" && target?.admitLink) {
        const admit = target.admitLink.bind(target);
        target.admitLink = (ax, ay, bx, by, charge, fire) => {
          const ok = admit(ax, ay, bx, by, charge, fire);
          admits += ok ? 1 : 0;
          return ok;
        };
        wrapped = true;
        for (const a of arena.arcs.arcs) {
          seen.add(a.id);
        }
        continue;
      }
      if (!wrapped) {
        continue;
      }
      for (const a of arena.arcs.arcs) {
        if (seen.has(a.id)) {
          continue;
        }
        seen.add(a.id);
        if (a.shape !== ArcShape.Line || a.owner !== 0 || a.harmless || a.bait !== 0) {
          continue;
        }
        links++;
        expect(admits).toBeGreaterThan(0);
        admits--;
      }
      admits = 0;
      if (!sim.bossCreature()?.alive) {
        break;
      }
    }
    expect(wrapped).toBe(true);
    expect(links).toBeGreaterThan(0);
  });

  it("never lays her line through a neuron or web body, nor keeps it lit across one", () => {
    let offers = 0;
    for (const seed of [2, 5]) {
      const sim = wardenFight(seed);
      sim.godMode = true;
      sim.setView(ARENA_VIEW);
      const rng = new Rng(seed);
      for (let i = 0; i < 24; i++) {
        const a = rng.range(0, Math.PI * 2);
        const d = rng.range(150, 600);
        sim.debugSpawn(
          i % 4 === 0 ? "astrocyte" : "neuron",
          sim.player.x + Math.cos(a) * d,
          sim.player.y + Math.sin(a) * d,
          rng.range(24, 44),
        );
      }
      const w = wardenOf(sim.boss)!;
      const arena = cortexArenaOf(sim.twist)!;
      const bodies = () =>
        sim.creatures.filter(
          (c) => c.alive && (c.species.behavior === "arclink" || c.species.behavior === "anchor"),
        );
      for (let i = 0; i < 60 * 30; i++) {
        const events = stepN(sim, 1);
        const line = arena.arcs.arcs.find(
          (a) => a.bait !== 0 && (a.phase === ArcPhase.Charge || a.phase === ArcPhase.Fire),
        );
        if (!line) {
          continue;
        }
        const fresh = events.some((e) => e.type === "bossBait" && e.phase === "offer");
        offers += fresh ? 1 : 0;
        for (const b of bodies()) {
          const d = arcContact(line, b.x, b.y).d;
          expect(d).toBeGreaterThanOrEqual(fresh ? b.r + WARDEN.arcWidth : b.r);
        }
        if (w.funnel.called > 0) {
          continue;
        }
      }
    }
    expect(offers).toBeGreaterThan(0);
  });
});

describe("the Warden's fresh proofs", () => {
  it("admits a pounce over a live spoke only with an escape from the stick she holds", () => {
    for (const vy of [60, -60]) {
      const away = pounceOverSpoke(1, vy);
      expect(away.told).toBeGreaterThanOrEqual(0);
      const into = pounceOverSpoke(-1, vy);
      expect(into.told).toBe(-1);
      expect(into.refused).toBeGreaterThan(0);
    }
  });

  it("never opens a spoke or ring cast while her pounce is told or in flight", () => {
    const sim = wardenFight(5);
    sim.godMode = true;
    const w = wardenOf(sim.boss)!;
    let casts = 0;
    for (let i = 0; i < 60 * 60; i++) {
      const before = w.stateName();
      const events = stepFollow(sim, 1, {
        moveX: Math.cos(i / 50),
        moveY: Math.sin(i / 40),
        lunge: false,
      });
      for (const e of events) {
        if (e.type === "bossCast" && (e.phase === "tell" || e.phase === "fire")) {
          casts++;
          expect(before).not.toBe("pounce-telegraph");
          expect(before).not.toBe("pounce");
        }
      }
    }
    expect(casts).toBeGreaterThan(4);
  });
});

describe("the Cortex warning clock", () => {
  it("draws an arc's whole charge after the frame it appears in, at any frame rate", () => {
    for (const frame of [1 / 30, 1 / 60, 1 / 144]) {
      const field = new ArcField();
      const host = fakeHost();
      const arc = longLine(field, 1.14);
      field.update(host, frame);
      let drawn = 0;
      while (arc.phase === ArcPhase.Charge) {
        drawn += frame;
        field.update(host, frame);
      }
      expect(drawn).toBeGreaterThanOrEqual(arc.charge - 1e-9);
      expect(drawn).toBeLessThan(arc.charge + frame + 1e-9);
    }
  });

  it("draws every link's and every Warden arc's charge for at least the reaction budget", () => {
    const feed = drawnShort(cortexSim(4), 60 * 40, (i) => ({
      moveX: Math.cos(i / 90),
      moveY: Math.sin(i / 70),
      lunge: false,
    }));
    expect(feed.short).toEqual([]);
    expect(feed.checked.link).toBeGreaterThan(5);
    const boss = drawnShort(wardenFight(3), 60 * 150, (i) => ({
      moveX: Math.cos(i / 50),
      moveY: Math.sin(i / 40),
      lunge: false,
    }));
    expect(boss.short).toEqual([]);
    expect(boss.checked.crossing).toBeGreaterThanOrEqual(1);
    expect(boss.checked.spoke).toBeGreaterThanOrEqual(WARDEN.spokeCount[0]);
    expect(boss.checked.ring).toBeGreaterThanOrEqual(1);
  });

  it("lets an arc hurt only once its nearest point has been read for the reaction budget", () => {
    const field = new ArcField();
    const host = readHost(1.2);
    longLine(field, 0.5);
    const at = firstHurt(field, host);
    expect(at).toBeGreaterThanOrEqual(1.2);
    expect(at).toBeLessThan(1.2 + 3 * dt);
  });

  it("restarts an arc's read when it leaves the screen or goes under a thumb, and on re-cue", () => {
    const field = new ArcField();
    const host = readHost(1.2);
    longLine(field, 0.5);
    host.seen = false;
    for (let t = 0; t < 0.9; t += dt) {
      field.update(host, dt);
    }
    host.seen = true;
    const hidden = firstHurt(field, host);
    expect(host.hurts).toBe(1);
    expect(hidden).toBeGreaterThanOrEqual(0.9 + 1.2 - dt);
    const again = new ArcField();
    const recued = readHost(1.2);
    longLine(again, 0.5);
    for (let t = 0; t < 1; t += dt) {
      again.update(recued, dt);
    }
    again.recue();
    const after = firstHurt(again, recued);
    expect(after).toBeGreaterThanOrEqual(1 + 1.2 - dt);
  });

  it("reads a closing ring at the radius it will hit with, not the radius it had", () => {
    expect(closingRingHits(false)).toEqual([115]);
    expect(closingRingHits(true)).toEqual([]);
  });

  it("keeps a separate clock on each lip of a ring's gap, so crossing it carries no credit", () => {
    expect(gapCrossingHits(false)).toEqual([208]);
    expect(gapCrossingHits(true)).toEqual([]);
  });

  it("restarts a ring's read when the player crosses its centre onto a side they had not seen", () => {
    const field = new ArcField();
    const seen = { left: false };
    const host = {
      ...fakeHost(),
      budget: 1.14,
      player: { x: 5, y: 0, r: 56, alive: true },
      readable: (x: number) => x > 0 || seen.left,
    };
    const ring = field.add({
      shape: ArcShape.Ring,
      cx: 0,
      cy: 0,
      radius: 200,
      width: 9,
      charge: 5,
      fire: 1,
    });
    for (let t = 0; t < 1.5; t += dt) {
      field.update(host, dt);
    }
    expect(field.warned(host, ring)).toBe(true);
    seen.left = true;
    host.player.x = -5;
    field.update(host, dt);
    expect(field.warned(host, ring)).toBe(false);
    for (let t = 0; t < 1.2; t += dt) {
      field.update(host, dt);
    }
    expect(field.warned(host, ring)).toBe(true);
  });

  for (const { name, accelTime, budget } of HANDLINGS) {
    it(`charges every Cortex arc for at least the live reaction budget, with ${name}`, () => {
      pinAccelTime(accelTime);
      const sim = cortexSim(4);
      expect(arcBudget(sim.bossHost())).toBeCloseTo(budget, 3);
      const charged = new Map<number, number>();
      const watch = (s: Sim) => {
        for (const a of cortexArenaOf(s.twist)!.arcs.arcs) {
          if (!charged.has(a.id)) {
            charged.set(a.id, a.charge);
          }
        }
      };
      for (let i = 0; i < 60 * 30; i++) {
        sim.godMode = true;
        stepN(sim, 1, { moveX: Math.cos(i / 90), moveY: Math.sin(i / 70), lunge: false });
        watch(sim);
      }
      const synapses = charged.size;
      expect(synapses).toBeGreaterThan(5);
      const fight = wardenFight(3);
      fight.godMode = true;
      const w = wardenOf(fight.boss)!;
      let owned = 0;
      for (let i = 0; i < 60 * 30; i++) {
        stepN(fight, 1);
        for (const a of cortexArenaOf(fight.twist)!.arcs.arcs) {
          if (a.owner === w.id && !charged.has(a.id + 1e6)) {
            charged.set(a.id + 1e6, a.charge);
            owned++;
          }
        }
      }
      expect(owned).toBeGreaterThan(3);
      expect(charged.size).toBe(synapses + owned);
      for (const charge of charged.values()) {
        expect(charge).toBeGreaterThanOrEqual(budget - 1e-3);
      }
    });

    it(`charges every ring for the budget and shows one straight lane at the first opening, with ${name}`, () => {
      pinAccelTime(accelTime);
      for (const seed of [2, 5, 8]) {
        const cast = holdForRings(seed, 500, 0);
        const w = wardenOf(cast.sim.boss)!;
        const arena = cortexArenaOf(cast.sim.twist)!;
        const rings = w.laneArcs.map((id) => arena.arcs.arcs.find((a) => a.id === id)!);
        expect(rings.length).toBeGreaterThan(0);
        for (const ring of rings) {
          expect(ring.phase).toBe(ArcPhase.Charge);
          expect(ring.charge).toBeGreaterThanOrEqual(budget - 1e-3);
        }
        const lane = w.lane!;
        expect(lane.stops).toEqual([]);
        expect(lane.path.length).toBe(2);
        const [from, to] = lane.path;
        const first = rings.reduce((m, a) => (a.radius < m.radius ? a : m));
        const gx = first.cx + Math.cos(first.gapAngle) * first.radius;
        const gy = first.cy + Math.sin(first.gapAngle) * first.radius;
        const turn =
          Math.atan2(to.y - from.y, to.x - from.x) - Math.atan2(gy - from.y, gx - from.x);
        expect(Math.abs(Math.atan2(Math.sin(turn), Math.cos(turn)))).toBeLessThan(1e-6);
        const outer = Math.max(...rings.map((a) => a.radius));
        expect(len(to.x - first.cx, to.y - first.cy)).toBeGreaterThan(outer);
      }
    });

    it(`starts no pounce tell while her front is off screen or under a thumb, with ${name}`, () => {
      pinAccelTime(accelTime);
      const sim = wardenFight(3);
      sim.godMode = true;
      const boss = sim.bossCreature()!;
      const hold = () => {
        boss.x = -300;
        boss.y = 0;
        sim.player.x = boss.x + boss.r + sim.player.r + 150;
        sim.player.y = 0;
        sim.player.vx = 0;
        sim.player.vy = 0;
      };
      const tells = (n: number) => {
        let told = false;
        for (let i = 0; i < n; i++) {
          hold();
          told ||= stepN(sim, 1).some(
            (e) => e.type === "bossTelegraph" && e.id === boss.id && e.kind === "surge",
          );
        }
        return told;
      };
      sim.setView({ x: 2000, y: 2000, w: 300, h: 200 });
      expect(tells(60 * 3)).toBe(false);
      sim.setView(ARENA_VIEW);
      expect(tells(60 * 3)).toBe(true);
      const covered = wardenFight(3);
      covered.godMode = true;
      covered.setView(ARENA_VIEW);
      const body = covered.bossCreature()!;
      covered.setControlZones([
        {
          x: (-300 - ARENA_VIEW.x) / ARENA_VIEW.w,
          y: (0 - ARENA_VIEW.y) / ARENA_VIEW.h,
          r: (body.r * 2.5) / ARENA_VIEW.w,
        },
      ]);
      let told = false;
      for (let i = 0; i < 60 * 3; i++) {
        body.x = -300;
        body.y = 0;
        covered.player.x = body.x + body.r + covered.player.r + 150;
        covered.player.y = 0;
        covered.player.vx = 0;
        covered.player.vy = 0;
        told ||= stepN(covered, 1).some(
          (e) => e.type === "bossTelegraph" && e.id === body.id && e.kind === "surge",
        );
      }
      expect(told).toBe(false);
    });

    for (const gap of [200, WARDEN.crossGap[0] + 10]) {
      it(`holds a pounce from ${gap} units until her read covers the budget, and reads her front on the release step itself, with ${name}`, () => {
        pinAccelTime(accelTime);
        const clear = pounceOutcome(gap, -1);
        expect(clear.cancelled).toBe(-1);
        expect(clear.released).toBeGreaterThan(Math.round((WARDEN.pounceTelegraph + 0.05) / dt));
        const k = clear.released;
        for (const step of [k, k - 1]) {
          const covered = pounceOutcome(gap, step);
          expect(covered.released).toBe(-1);
          expect(covered.cancelled).toBe(
            Math.max(step, Math.round((WARDEN.crossTrack + WARDEN.crossLock) / dt)),
          );
        }
        const early = pounceOutcome(gap, 10);
        expect(early.released).toBe(-1);
        expect(early.cancelled).toBeGreaterThanOrEqual(Math.floor(WARDEN.pounceTelegraph / dt) - 1);
        expect(early.cancelled).toBeLessThanOrEqual(k);
      });
    }

    it(`clocks a pounce's contact from its own readable tell, and re-cues it, with ${name}`, () => {
      pinAccelTime(accelTime);
      const { sim, tellAt, released } = pounceOutcome(WARDEN.crossGap[0] + 10, -1);
      expect(released).toBeGreaterThan(0);
      const w = wardenOf(sim.boss)!;
      const boss = sim.bossCreature()!;
      const host = sim.bossHost();
      expect(w.allowHit(boss, host)).toBe(sim.time - tellAt >= budget - 1e-9);
      sim.recueThreats();
      expect(w.allowHit(boss, host)).toBe(false);
    });
  }
});

interface CalloutFaults {
  early: Array<string>;
  onTop: Array<string>;
}

/**
 * The stationary two-stage hold, then full steering from frame 3900 on a slowly turning
 * heading: every alert, chase and link from a gated species, and every first-sight callout.
 */
function calloutFaults(seed: number): CalloutFaults {
  const gate = CORTEX_SPECIES.microglia.minProgress ?? 0;
  const sim = cortexSim(seed, buildModifiers({}, "classic", 5));
  sim.godMode = true;
  const s = sim.stage;
  const announced = new Set<string>();
  const early: Array<string> = [];
  const onTop: Array<string> = [];
  let frame = 0;
  for (const progress of [gate - 0.08, gate + 0.2]) {
    const r = s.startRadius + (s.criticalRadius - s.startRadius) * progress;
    for (let i = 0; i < 60 * 60; i++, frame++) {
      sim.setPlayerRadius(r);
      sim.setView(viewFor(sim));
      const a = seed * 2.4 + (0.4 * (frame - 3900)) / 60;
      const input = frame > 3900 ? { moveX: Math.cos(a), moveY: Math.sin(a), lunge: false } : idle;
      const p = sim.player;
      for (const e of stepN(sim, 1, input)) {
        if (e.type === "threatDebut") {
          announced.add(e.species);
          const c = sim.creatures.find((x) => x.id === e.id);
          if (c && len(c.x - p.x, c.y - p.y) - c.r - p.r <= 0) {
            onTop.push(`${e.species} ${sim.time.toFixed(2)}`);
          }
        }
        const ids =
          e.type === "alert" || e.type === "huntChase"
            ? [e.id]
            : e.type === "linkTell"
              ? [e.a, e.b]
              : [];
        for (const id of ids) {
          const c = sim.creatures.find((x) => x.id === id);
          if (c && (c.species.minProgress ?? 0) > 0 && !announced.has(c.species.id)) {
            early.push(`${e.type} ${c.species.id} ${sim.time.toFixed(2)}`);
          }
        }
      }
    }
  }
  return { early, onTop };
}

describe("the Cortex debut ladder", () => {
  let unpin: (() => void) | undefined;
  beforeAll(() => {
    unpin = pinStagedEntrances();
  });
  afterAll(() => unpin?.());
  it("debuts microglia for a player who never looks at the webs, after the Astrocyte's card and 10 s on", () => {
    const gate = CORTEX_SPECIES.microglia.minProgress ?? 0;
    const gap = CORTEX_STAGE.director?.cardGap ?? 0;
    const stalled: Array<number> = [];
    let unseenWebs = 0;
    for (let seed = 1; seed <= 32; seed++) {
      const sim = cortexSim(seed, buildModifiers({}, "classic", 5));
      sim.godMode = true;
      const s = sim.stage;
      const debuts: Array<{ species: string; at: number }> = [];
      let microglia = 0;
      for (const progress of [gate - 0.08, gate + 0.2]) {
        const r = s.startRadius + (s.criticalRadius - s.startRadius) * progress;
        for (let i = 0; i < 60 * 60; i++) {
          sim.setPlayerRadius(r);
          sim.setView(viewFor(sim));
          const v = sim.view;
          for (const e of stepN(sim, 1)) {
            if (e.type === "threatDebut") {
              const r = sim.creatures.find((c) => c.id === e.id)?.r ?? 0;
              expect(Math.max(v.x - e.x, e.x - v.x - v.w, v.y - e.y, e.y - v.y - v.h)).toBeLessThan(
                r,
              );
              debuts.push({ species: e.species, at: sim.time });
            }
          }
          microglia = Math.max(
            microglia,
            sim.creatures.filter((c) => c.alive && c.species.id === "microglia").length,
          );
        }
      }
      if (microglia === 0) {
        stalled.push(seed);
      }
      const species = debuts.map((d) => d.species);
      expect(new Set(species).size).toBe(species.length);
      for (let k = 1; k < debuts.length; k++) {
        expect(debuts[k].at - debuts[k - 1].at).toBeGreaterThanOrEqual(gap - 1e-9);
      }
      const mg = species.indexOf("microglia");
      const web = species.indexOf("astrocyte");
      if (mg >= 0 && (web < 0 || web > mg)) {
        unseenWebs++;
      }
    }
    expect(stalled).toEqual([]);
    expect(unseenWebs).toBe(0);
  }, 120_000);

  it("lets no species alert, chase or link before its own callout, and calls none out on top of her", () => {
    for (const seed of [17, 19, 24]) {
      expect({ seed, ...calloutFaults(seed) }).toEqual({ seed, early: [], onTop: [] });
    }
  }, 60_000);
});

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
      stepFollow(sim, 1);
      for (const a of arena.arcs.arcs) {
        if (a.bait !== 0) {
          continue;
        }
        const kind = a.owner === w.id ? (a.shape === ArcShape.Ring ? "ring" : "spoke") : "neuron";
        fires.set(kind, a.fire);
      }
    }
    const feed = cortexSim(3, maxed);
    feed.godMode = true;
    for (let i = 0; i < 60 * 20; i++) {
      stepN(feed, 1);
      for (const a of cortexArenaOf(feed.twist)!.arcs.arcs) {
        fires.set("neuron", a.fire);
      }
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

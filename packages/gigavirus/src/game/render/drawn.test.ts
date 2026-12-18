import { afterAll, describe, expect, it, vi, beforeEach, onTestFinished } from "vite-plus/test";
import { placeRail } from "../../sim/camera/rail.ts";
import { pinPreLadder } from "../../sim/cortex/preLadder.ts";
import { Sim } from "../../sim/sim.ts";
import { TUNING } from "../../sim/tuning.ts";
import type { Creature, SimInput, ViewRect } from "../../sim/types.ts";
import type { CameraDirector, CameraTarget } from "./cameraDirector.ts";
import { bossRailMark, drawsBody, threatRailMarks } from "./drawn.ts";

const W = 1107;
const H = 906;
const DT = 1 / 60;
const SAFE = { top: 0, right: 0, bottom: 0, left: 0 };
const RAIL = { left: 3, top: 3, right: W - 3, bottom: H - 3 };
const IDLE: SimInput = { moveX: 0, moveY: 0, lunge: false };
const AHEAD: SimInput = { moveX: 1, moveY: 0, lunge: false };

interface EdgeStage {
  gap: number;
  r: number;
  busy: boolean;
  y?: number;
}

interface Hit {
  t: string;
  sinceCalloutMs: number;
  creditMs: number;
  needMs: number;
}

interface EdgeRun {
  exposed: number;
  drawn: Array<string>;
  held: number;
  rail: Array<string>;
  removedUnseen: boolean;
  calloutAt: number | null;
  touched: boolean;
  hits: Array<Hit>;
}

function viewOf(cam: CameraDirector): ViewRect {
  const z = cam.effectiveZoom;
  const w = W / z;
  const h = H / z;
  return { x: cam.x - w / 2, y: cam.y - h / 2, w, h, screen: { w: W, h: H, dpr: 1, safe: SAFE } };
}

function targetOf(sim: Sim): CameraTarget {
  const p = sim.player;
  return { x: p.x, y: p.y, vx: p.vx + sim.drift.x, vy: p.vy + sim.drift.y, r: p.r };
}

function touches(c: Creature, v: ViewRect): boolean {
  return c.x + c.r > v.x && c.x - c.r < v.x + v.w && c.y + c.r > v.y && c.y - c.r < v.y + v.h;
}

/**
 * The staged right edge: seed 13 at 1107x906 DPR1, the Cortex feed at t=1 with creatures cleared, grace and god
 * mode off, an r20 swimmer at the origin at top speed to the right under the play camera, and a microglia `gap`
 * units past the right edge. With `busy`, a callout lands that moment so its 3 s slot is running; otherwise the
 * slot is free and the microglia gets its own callout when it comes into view. Each frame runs PlayScene's order
 * (view, step, camera) and then asks what the creature renderer and the threat rail draw for the new view.
 */
async function stagedEdge(stage: EdgeStage): Promise<EdgeRun> {
  const { CameraDirector } = await import("./cameraDirector.ts");
  const sim = new Sim({ seed: 13, stageId: "cortex" });
  sim.drainEvents();
  const cam = new CameraDirector();
  cam.snapTo(targetOf(sim), sim.progress());
  const announced = new Map<string, number>();
  const hits: Array<Hit> = [];
  const frame = (input: SimInput): ViewRect => {
    sim.setView(viewOf(cam));
    sim.step(DT, input);
    for (const e of sim.drainEvents()) {
      if (e.type === "threatDebut") {
        announced.set(e.species, sim.time);
      } else if (e.type === "hit" && e.bySpecies === "microglia") {
        const at = announced.get(e.bySpecies) ?? sim.time;
        hits.push({
          t: sim.time.toFixed(3),
          sinceCalloutMs: Math.round((sim.time - at) * 1000),
          creditMs: e.creditMs ?? 0,
          needMs: e.needMs ?? 0,
        });
      }
    }
    cam.update(DT, targetOf(sim), sim.progress());
    return viewOf(cam);
  };
  while (sim.time < 1 - DT - 1e-9) {
    frame(IDLE);
  }
  sim.clearCreatures();
  sim.graceEnabled = false;
  sim.godMode = false;
  sim.mut.parasiteCd = 4;
  sim.setPlayerRadius(20);
  if (stage.busy) {
    const corner = viewOf(cam);
    sim.debugSpawn("interneuron", corner.x + 40, corner.y + 40);
    frame(IDLE);
    expect([...announced.keys()]).toEqual(["interneuron"]);
    sim.clearCreatures();
  } else {
    sim.time += DT;
  }
  const p = sim.player;
  p.x = 0;
  p.y = 0;
  p.vx = sim.topSpeed();
  p.vy = 0;
  cam.snapTo(targetOf(sim), sim.progress());
  const v0 = viewOf(cam);
  const mg = sim.debugSpawn("microglia", v0.x + v0.w + stage.gap + stage.r, stage.y ?? 0, stage.r);
  const run: EdgeRun = {
    exposed: 0,
    drawn: [],
    held: 0,
    rail: [],
    removedUnseen: false,
    calloutAt: null,
    touched: false,
    hits,
  };
  const end = stage.busy ? 3 : 4;
  for (
    let i = 0;
    i < 60 * end && mg.alive && (stage.busy ? !announced.has("microglia") : true);
    i++
  ) {
    const view = frame(AHEAD);
    const marks = placeRail(RAIL, threatRailMarks(sim, view, cam.effectiveZoom), 1);
    const t = sim.time.toFixed(3);
    run.touched ||= mg.alive && Math.hypot(mg.x - p.x, mg.y - p.y) < mg.r + p.r;
    for (const c of sim.creatures) {
      const quiet =
        c.species.behavior !== "anchor" &&
        (c.species.minProgress ?? 0) > 0 &&
        !announced.has(c.species.id);
      if (!c.alive || !quiet) {
        continue;
      }
      const body = drawsBody(c, view, (x) => sim.veiled(x));
      if (touches(c, view)) {
        run.exposed++;
        if (body) {
          run.drawn.push(`${c.species.id}#${c.id} ${t}`);
        }
      }
      if (body) {
        run.held++;
      }
      if (marks.some((m) => m.keys.includes(c.id))) {
        run.rail.push(`${c.species.id}#${c.id} ${t}`);
      }
    }
  }
  run.calloutAt = announced.get("microglia") ?? null;
  run.removedUnseen = !mg.alive && !announced.has("microglia");
  return run;
}

describe("drawing a Cortex swimmer before its callout", () => {
  vi.stubGlobal("window", { location: { search: "" } });
  beforeEach(() => {
    onTestFinished(pinPreLadder());
  });
  afterAll(() => {
    vi.unstubAllGlobals();
  });

  it("draws no frame of a microglia one unit past the right edge while the camera leads into it", async () => {
    const { services } = await import("../services.ts");
    Object.assign(services.layout, { w: W, h: H, dpr: 1, safe: SAFE });
    const run = await stagedEdge({ gap: 1, r: 32, busy: true });
    expect(run.exposed).toBeGreaterThan(0);
    expect({ ...run, exposed: 0, touched: false }).toEqual({
      exposed: 0,
      drawn: [],
      held: 0,
      rail: [],
      removedUnseen: true,
      calloutAt: null,
      touched: false,
      hits: [],
    });
  });

  it("gives no edge-rail mark or body to one she closes on from off screen", async () => {
    const { services } = await import("../services.ts");
    Object.assign(services.layout, { w: W, h: H, dpr: 1, safe: SAFE });
    for (const gap of [60, 160, 400]) {
      const run = await stagedEdge({ gap, r: 32, busy: true });
      expect(run.exposed).toBeGreaterThan(0);
      expect({
        gap,
        drawn: run.drawn,
        held: run.held,
        rail: run.rail,
        gone: run.removedUnseen,
      }).toEqual({
        gap,
        drawn: [],
        held: 0,
        rail: [],
        gone: true,
      });
    }
  });

  it("starts a free-slot microglia's warning at its callout, not on the hidden rail", async () => {
    const { services } = await import("../services.ts");
    Object.assign(services.layout, { w: W, h: H, dpr: 1, safe: SAFE });
    for (const gap of [160, 190]) {
      const run = await stagedEdge({ gap, r: 30, busy: false });
      expect(run.calloutAt).not.toBeNull();
      expect(run.touched).toBe(true);
      expect(run.hits.length).toBeGreaterThan(0);
      for (const h of run.hits) {
        expect({ gap, ...h, early: h.sinceCalloutMs < h.needMs }).toEqual({
          gap,
          ...h,
          early: false,
        });
        expect(h.creditMs).toBeLessThanOrEqual(h.sinceCalloutMs + 1);
      }
      expect({ gap, drawn: run.drawn, held: run.held, rail: run.rail }).toEqual({
        gap,
        drawn: [],
        held: 0,
        rail: [],
      });
    }
  });

  it("credits no free-slot hit with warning she never saw, from any approach", async () => {
    const { services } = await import("../services.ts");
    Object.assign(services.layout, { w: W, h: H, dpr: 1, safe: SAFE });
    const faults: Array<string> = [];
    let hits = 0;
    for (let gap = 20; gap <= 380; gap += 60) {
      for (const y of [-90, 0, 90]) {
        for (const r of [26, 34]) {
          const run = await stagedEdge({ gap, r, busy: false, y });
          for (const h of run.hits) {
            hits++;
            if (h.sinceCalloutMs < h.needMs || h.creditMs > h.sinceCalloutMs + 1) {
              faults.push(
                `${gap}/${y}/r${r} ${h.t}: ${h.creditMs} credited, ${h.sinceCalloutMs} since callout`,
              );
            }
          }
        }
      }
    }
    expect(hits).toBeGreaterThan(10);
    expect(faults).toEqual([]);
  }, 60_000);
});

function viewAround(x: number, y: number): ViewRect {
  return { x: x - 600, y: y - 1040, w: 1200, h: 2080 };
}

describe("the Warden's edge mark", () => {
  it("marks her at the rail edge toward her only while her whole disk is not in the usable view", () => {
    const sim = new Sim({ seed: 1, stageId: "cortex" });
    sim.clearCreatures();
    sim.setPlayerRadius(TUNING.criticalRadius + 0.5);
    for (let i = 0; i < 60 * 30 && !sim.bossCreature(); i++) {
      sim.setView({ x: -280, y: -485, w: 560, h: 970 });
      sim.step(DT, IDLE);
    }
    const m = sim.bossCreature()!;
    expect(m).toBeDefined();
    sim.setView({ x: m.x - 600, y: m.y - 1040, w: 1200, h: 2080 });
    sim.step(DT, IDLE);
    expect(bossRailMark(sim, viewAround(m.x, m.y), 0.5)).toBeNull();
    const off = bossRailMark(sim, viewAround(m.x - 2000, m.y), 0.5);
    expect(off?.key).toBe(m.id);
    expect(off!.sx).toBeGreaterThan(1200 * 0.5);
    const edge = bossRailMark(sim, viewAround(m.x - 600 + m.r * 0.5, m.y), 0.5);
    expect(edge).not.toBeNull();
  });
});

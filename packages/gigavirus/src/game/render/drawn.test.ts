import { afterAll, describe, expect, it, vi } from "vite-plus/test";
import { placeRail } from "../../sim/camera/rail.ts";
import { Sim } from "../../sim/sim.ts";
import type { Creature, SimInput, ViewRect } from "../../sim/types.ts";
import type { CameraDirector, CameraTarget } from "./cameraDirector.ts";
import { drawsBody, threatRailMarks } from "./drawn.ts";

const W = 1107;
const H = 906;
const DT = 1 / 60;
const SAFE = { top: 0, right: 0, bottom: 0, left: 0 };
const RAIL = { left: 3, top: 3, right: W - 3, bottom: H - 3 };
const IDLE: SimInput = { moveX: 0, moveY: 0, lunge: false };
const AHEAD: SimInput = { moveX: 1, moveY: 0, lunge: false };

interface EdgeRun {
  exposed: number;
  drawn: Array<string>;
  held: number;
  rail: Array<string>;
  removedUnseen: boolean;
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
 * The staged right edge: seed 13 at 1107x906 DPR1, the Cortex feed at t=1 with creatures cleared and grace off,
 * a callout that moment so its 3 s slot is running, an r20 swimmer at the origin at top speed to the right under
 * the play camera, and an r32 microglia `gap` units past the right edge. Each frame runs PlayScene's order (view,
 * step, camera) and then asks what the creature renderer and the threat rail draw for the new view.
 */
async function stagedEdge(gap: number): Promise<EdgeRun> {
  const { CameraDirector } = await import("./cameraDirector.ts");
  const sim = new Sim({ seed: 13, stageId: "cortex" });
  sim.drainEvents();
  const cam = new CameraDirector();
  cam.snapTo(targetOf(sim), sim.progress());
  const announced = new Set<string>();
  const frame = (input: SimInput): ViewRect => {
    sim.setView(viewOf(cam));
    sim.step(DT, input);
    for (const e of sim.drainEvents()) {
      if (e.type === "threatDebut") {
        announced.add(e.species);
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
  sim.setPlayerRadius(20);
  const corner = viewOf(cam);
  sim.debugSpawn("interneuron", corner.x + 40, corner.y + 40);
  frame(IDLE);
  expect([...announced]).toEqual(["interneuron"]);
  sim.clearCreatures();
  const p = sim.player;
  p.x = 0;
  p.y = 0;
  p.vx = sim.topSpeed();
  p.vy = 0;
  cam.snapTo(targetOf(sim), sim.progress());
  const v0 = viewOf(cam);
  const mg = sim.debugSpawn("microglia", v0.x + v0.w + gap + 32, 0, 32);
  const run: EdgeRun = { exposed: 0, drawn: [], held: 0, rail: [], removedUnseen: false };
  for (let i = 0; i < 60 * 3 && mg.alive && !announced.has("microglia"); i++) {
    const view = frame(AHEAD);
    const marks = placeRail(RAIL, threatRailMarks(sim, view, cam.effectiveZoom), 1);
    const t = sim.time.toFixed(3);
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
  run.removedUnseen = !mg.alive && !announced.has("microglia");
  return run;
}

describe("drawing a Cortex swimmer before its callout", () => {
  vi.stubGlobal("window", { location: { search: "" } });
  afterAll(() => {
    vi.unstubAllGlobals();
  });

  it("draws no frame of a microglia one unit past the right edge while the camera leads into it", async () => {
    const { services } = await import("../services.ts");
    Object.assign(services.layout, { w: W, h: H, dpr: 1, safe: SAFE });
    const run = await stagedEdge(1);
    expect(run.exposed).toBeGreaterThan(0);
    expect(run).toEqual({
      exposed: run.exposed,
      drawn: [],
      held: 0,
      rail: [],
      removedUnseen: true,
    });
  });

  it("gives no edge-rail mark or body to one she closes on from off screen", async () => {
    const { services } = await import("../services.ts");
    Object.assign(services.layout, { w: W, h: H, dpr: 1, safe: SAFE });
    for (const gap of [60, 160, 400]) {
      const run = await stagedEdge(gap);
      expect(run.exposed).toBeGreaterThan(0);
      expect({ gap, ...run }).toEqual({
        gap,
        exposed: run.exposed,
        drawn: [],
        held: 0,
        rail: [],
        removedUnseen: true,
      });
    }
  });
});

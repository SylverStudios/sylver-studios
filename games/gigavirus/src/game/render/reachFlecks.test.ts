import { describe, expect, it } from "vite-plus/test";
import { len, wrapAngle } from "../../sim/math.ts";
import {
  coneWeight,
  mouthOf,
  PULSE,
  pulseAccel,
  pulseReach,
  stepPulseFlow,
} from "../../sim/rotiferPulse.ts";
import { Sim } from "../../sim/sim.ts";
import type { ViewRect } from "../../sim/types.ts";
import { REACH_FLECKS, ReachFlecks } from "./reachFlecks.ts";
import type { DrawCamera, FleckPool } from "./reachFlecks.ts";
import { pinUnstagedDish } from "../../sim/stagedEntrances.ts";

const dt = 1 / 60;
const PORTRAIT: ViewRect = { x: -240, y: -520, w: 480, h: 1040 };
const CAM: DrawCamera = { x: 0, y: 0, zoom: 2, w: 960, h: 2080, dpr: 2 };

interface Mark {
  shown: boolean;
  gen: number;
  x: number;
  y: number;
  alpha: number;
  angle: number;
  width: number;
  length: number;
}

class Pool implements FleckPool {
  readonly marks: Array<Mark> = Array.from({ length: 16 }, () => ({
    shown: false,
    gen: 0,
    x: 0,
    y: 0,
    alpha: 0,
    angle: 0,
    width: 0,
    length: 0,
  }));

  get length(): number {
    return this.marks.length;
  }

  show(
    i: number,
    x: number,
    y: number,
    alpha: number,
    angle: number,
    width: number,
    length: number,
  ): void {
    const m = this.marks[i];
    if (!m.shown) {
      m.gen++;
    }
    Object.assign(m, {
      shown: true,
      x: CAM.x + (x - CAM.w / 2) / CAM.zoom,
      y: CAM.y + (y - CAM.h / 2) / CAM.zoom,
      alpha,
      angle,
      width,
      length,
    });
  }

  hide(i: number): void {
    this.marks[i].shown = false;
  }
}

interface Frame {
  phase: string | undefined;
  aim: number;
  mouth: { x: number; y: number };
  locked: boolean;
  player: number;
  p: { x: number; y: number; r: number };
  top: number;
  marks: Array<Mark & { i: number }>;
}

function pulseScene(steps = 320) {
  const pool = new Pool();
  const unstage = pinUnstagedDish();
  const sim = new Sim({ seed: 7, stageId: "dish", view: PORTRAIT });
  sim.clearCreatures();
  sim.graceEnabled = false;
  sim.time = 45;
  sim.setPlayerRadius(30);
  sim.setView(PORTRAIT);
  Object.assign(sim.player, { x: 0, y: 0, vx: 0, vy: 0 });
  const rot = sim.debugSpawn("rotifer", 0, -195, 55);
  Object.assign(rot, { age: 10, heading: Math.PI / 2, vx: 0, vy: 0 });
  const th = sim.threats!;
  const draw = new ReachFlecks();
  const frames: Array<Frame> = [];
  let told = false;
  for (let i = 0; i < steps; i++) {
    if (!told) {
      Object.assign(sim.player, { x: 0, y: 0, vx: 0, vy: -0.4 * sim.topSpeed() });
      Object.assign(rot, { heading: Math.PI / 2 });
    }
    Object.assign(rot, { x: 0, y: -195, vx: 0, vy: 0 });
    sim.step(
      dt,
      told ? { moveX: 0, moveY: 0, lunge: false } : { moveX: 0, moveY: -0.4, lunge: false },
    );
    for (const c of sim.creatures) {
      if (c !== rot) {
        c.alive = false;
      }
    }
    told ||= sim.drainEvents().some((e) => e.type === "dishTell" && e.id === rot.id);
    draw.update(sim, pool, CAM, dt);
    const tv = th.tellOf(rot, sim.time);
    frames.push({
      phase: tv?.phase,
      aim: tv?.aim ?? rot.heading,
      mouth: mouthOf(rot, tv?.aim ?? rot.heading, { x: 0, y: 0 }),
      locked: tv?.locked ?? false,
      player: th.pull(rot, sim.time)?.player ?? 0,
      p: { x: sim.player.x, y: sim.player.y, r: sim.player.r },
      top: sim.topSpeed(),
      marks: pool.marks.flatMap((m, n) => (m.shown ? [{ ...m, i: n }] : [])),
    });
  }
  unstage();
  return { rot, frames, reach: pulseReach(rot) };
}

const scene = pulseScene();
const tell = scene.frames.findIndex((f) => f.phase === "tell");
const lock = scene.frames.findIndex((f) => f.locked);
const done = scene.frames.findIndex(
  (f, n) => n > tell && f.phase !== "tell" && f.phase !== "sweep",
);
const settled = Math.ceil((REACH_FLECKS.stagger * REACH_FLECKS.max + REACH_FLECKS.fadeIn) / dt);

describe("rotifer reach flecks", () => {
  it("draw nothing before the tell and nothing once the inhale has faded", () => {
    expect(tell).toBeGreaterThan(0);
    expect(done).toBeGreaterThan(lock);
    for (const f of scene.frames.slice(0, tell)) {
      expect(f.marks).toHaveLength(0);
    }
    const gone = done + Math.ceil(REACH_FLECKS.fadeOut / dt) + 1;
    const again = scene.frames.findIndex((f, n) => n > done && f.phase === "tell");
    expect(again).toBeGreaterThan(gone);
    for (const f of scene.frames.slice(gone, again)) {
      expect(f.marks).toHaveLength(0);
    }
  });

  it("draw 8 to 12 flecks, every one inside the real cone and reach", () => {
    let most = 0;
    for (const f of scene.frames.slice(tell, done)) {
      most = Math.max(most, f.marks.length);
      for (const m of f.marks) {
        expect(coneWeight(f.mouth.x, f.mouth.y, f.aim, scene.reach, m.x, m.y)).toBeGreaterThan(0);
        expect(len(m.x - f.mouth.x, m.y - f.mouth.y)).toBeLessThanOrEqual(scene.reach);
      }
    }
    expect(most).toBeLessThanOrEqual(REACH_FLECKS.max);
    for (const f of scene.frames.slice(tell + settled, done)) {
      expect(f.marks.length).toBeGreaterThanOrEqual(REACH_FLECKS.min - 2);
    }
    expect(scene.frames[tell + settled].marks.length).toBeGreaterThanOrEqual(REACH_FLECKS.min);
  });

  it("appear staggered rather than all at once", () => {
    const counts = scene.frames.slice(tell, tell + settled).map((f) => f.marks.length);
    expect(counts[0]).toBeLessThan(REACH_FLECKS.min / 2);
    expect(new Set(counts).size).toBeGreaterThan(4);
  });

  it("keep two or three in the outer third and one near her while she is inside", () => {
    let checked = 0;
    for (const f of scene.frames.slice(tell + settled, done)) {
      const outer = f.marks.filter(
        (m) => len(m.x - f.mouth.x, m.y - f.mouth.y) >= (scene.reach * 2) / 3,
      );
      expect(outer.length).toBeGreaterThanOrEqual(REACH_FLECKS.outer[0] - 1);
      if (coneWeight(f.mouth.x, f.mouth.y, f.aim, scene.reach, f.p.x, f.p.y) >= 0.2) {
        const near = f.marks.some(
          (m) => len(m.x - f.p.x, m.y - f.p.y) <= f.p.r * REACH_FLECKS.near + 4,
        );
        expect(near).toBe(true);
        checked++;
      }
    }
    expect(checked).toBeGreaterThan(20);
    const steady = scene.frames[tell + settled];
    expect(
      steady.marks.filter(
        (m) => len(m.x - steady.mouth.x, m.y - steady.mouth.y) >= (scene.reach * 2) / 3,
      ).length,
    ).toBeGreaterThanOrEqual(REACH_FLECKS.outer[0]);
  });

  it("show light blue-gray flecks at .55-.70 that brighten to .85-.90 within .08 s of lock", () => {
    for (const f of scene.frames.slice(tell, lock)) {
      for (const m of f.marks) {
        expect(m.alpha).toBeLessThanOrEqual(REACH_FLECKS.alpha[1] + 1e-9);
      }
    }
    const tracking = scene.frames[lock - 1].marks.map((m) => m.alpha);
    expect(Math.max(...tracking)).toBeGreaterThanOrEqual(REACH_FLECKS.alpha[0]);
    const lit = scene.frames[lock + Math.ceil(REACH_FLECKS.lockRise / dt)].marks.map(
      (m) => m.alpha,
    );
    expect(Math.max(...lit)).toBeGreaterThanOrEqual(REACH_FLECKS.lockAlpha[0]);
    for (const f of scene.frames.slice(lock, done)) {
      for (const m of f.marks) {
        expect(m.alpha).toBeLessThanOrEqual(REACH_FLECKS.lockAlpha[1] + 1e-9);
      }
    }
  });

  it("are 2-3 px wide and stretch to 4-8 px along their actual velocity", () => {
    let stretched = 0;
    for (let n = tell + 1; n < done; n++) {
      const prev = scene.frames[n - 1];
      for (const m of scene.frames[n].marks) {
        expect(m.width).toBeGreaterThanOrEqual(REACH_FLECKS.width[0]);
        expect(m.width).toBeLessThanOrEqual(REACH_FLECKS.width[1]);
        expect(m.length).toBeGreaterThanOrEqual(m.width);
        expect(m.length).toBeLessThanOrEqual(REACH_FLECKS.stretch[1]);
        const was = prev.marks.find((q) => q.i === m.i && q.gen === m.gen);
        if (!was || m.length < m.width + 1) {
          continue;
        }
        const heading = Math.atan2(m.y - was.y, m.x - was.x);
        expect(Math.abs(wrapAngle(heading - m.angle))).toBeLessThan(0.05);
        stretched++;
      }
    }
    expect(stretched).toBeGreaterThan(50);
  });

  it("ride the same current the swimmer feels once the aim locks", () => {
    let checked = 0;
    for (let n = lock + 2; n < done; n++) {
      const [a, b, c] = [scene.frames[n - 2], scene.frames[n - 1], scene.frames[n]];
      if (b.phase !== "sweep" || c.phase !== "sweep") {
        continue;
      }
      for (const m of c.marks) {
        const mb = b.marks.find((q) => q.i === m.i && q.gen === m.gen);
        const ma = a.marks.find((q) => q.i === m.i && q.gen === m.gen);
        if (!mb || !ma) {
          continue;
        }
        const v0 = { x: (mb.x - ma.x) / dt, y: (mb.y - ma.y) / dt };
        const q = c.mouth;
        const pull = pulseAccel(q.x, q.y, c.aim, scene.reach, mb.x, mb.y, c.p.r, c.player, {
          x: 0,
          y: 0,
        });
        const want = stepPulseFlow(v0, pull.x, pull.y, dt, c.top);
        const v1 = { x: (m.x - mb.x) / dt, y: (m.y - mb.y) / dt };
        const tol = 1e-3 * Math.max(1, len(pull.x, pull.y) * dt);
        expect(Math.abs(v1.x - want.x)).toBeLessThan(tol);
        expect(Math.abs(v1.y - want.y)).toBeLessThan(tol);
        checked += pull.y !== 0 ? 1 : 0;
      }
    }
    expect(checked).toBeGreaterThan(100);
  });

  it("drift toward the mouth while it tracks", () => {
    const f = scene.frames[lock - 1];
    const g = scene.frames[lock - 11];
    let closer = 0;
    for (const m of f.marks) {
      const was = g.marks.find((q) => q.i === m.i && q.gen === m.gen);
      if (
        was &&
        len(m.x - f.mouth.x, m.y - f.mouth.y) < len(was.x - g.mouth.x, was.y - g.mouth.y)
      ) {
        closer++;
      }
    }
    expect(closer).toBeGreaterThan(3);
    expect(PULSE.gape).toBeGreaterThan((lock - tell) * dt - 1e-9);
  });
});

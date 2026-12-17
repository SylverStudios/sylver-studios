import { describe, expect, it } from "vite-plus/test";
import { len } from "../../sim/math.ts";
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
import { REACH_SPECKS, ReachSpecks } from "./reachSpecks.ts";
import type { DrawCamera, SpeckPool } from "./reachSpecks.ts";

const dt = 1 / 60;
const PORTRAIT: ViewRect = { x: -240, y: -520, w: 480, h: 1040 };
const CAM: DrawCamera = { x: 0, y: 0, zoom: 2, w: 960, h: 2080 };

interface Dot {
  x: number;
  y: number;
  held: boolean;
  alpha: number;
}

class Pool implements SpeckPool {
  readonly dots: Array<Dot>;

  constructor(world: ReadonlyArray<[number, number]>) {
    this.dots = world.map(([x, y]) => ({
      x: CAM.w / 2 + (x - CAM.x) * CAM.zoom,
      y: CAM.h / 2 + (y - CAM.y) * CAM.zoom,
      held: false,
      alpha: 0.3,
    }));
  }

  get length(): number {
    return this.dots.length;
  }

  at(i: number): Readonly<{ x: number; y: number; alpha: number }> {
    return this.dots[i];
  }

  hold(i: number, x: number, y: number, alpha: number): void {
    Object.assign(this.dots[i], { x, y, held: true, alpha });
  }

  free(i: number, scatter: boolean): void {
    this.dots[i].held = false;
    this.dots[i].alpha = 0.3;
    if (scatter) {
      this.dots[i].x = -1;
    }
  }

  world(i: number) {
    const d = this.dots[i];
    return {
      x: CAM.x + (d.x - CAM.w / 2) / CAM.zoom,
      y: CAM.y + (d.y - CAM.h / 2) / CAM.zoom,
    };
  }
}

interface Frame {
  phase: string | undefined;
  aim: number;
  mouth: { x: number; y: number };
  locked: boolean;
  player: number;
  r: number;
  top: number;
  at: Array<{ x: number; y: number; held: boolean; alpha: number }>;
}

function pulseScene(pool: Pool, steps = 200) {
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
  const draw = new ReachSpecks();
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
      r: sim.player.r,
      top: sim.topSpeed(),
      at: pool.dots.map((d, n) => ({ ...pool.world(n), held: d.held, alpha: d.alpha })),
    });
  }
  return { rot, frames };
}

describe("rotifer reach specks", () => {
  it("draw only the water inside the reach, and pull it as hard as the swimmer is pulled", () => {
    const pool = new Pool([
      [0, -60],
      [20, 40],
      [0, 130],
      [200, -100],
      [-25, -10],
    ]);
    const { rot, frames: all } = pulseScene(pool);
    const tell = all.findIndex((f) => f.phase === "tell");
    expect(tell).toBeGreaterThan(0);
    const done = all.findIndex((f, n) => n > tell && f.phase === undefined);
    expect(done).toBeGreaterThan(tell);
    const frames = all.slice(0, done + Math.ceil(PULSE.slack / dt) + 1);
    for (const f of frames.slice(0, tell)) {
      expect(f.at.some((a) => a.held)).toBe(false);
    }
    const m = mouthOf(rot, Math.PI / 2, { x: 0, y: 0 });
    const reach = pulseReach(rot);
    expect(len(0 - m.x, 130 - m.y)).toBeGreaterThan(reach);
    for (const f of frames) {
      expect(f.at[2]).toMatchObject({ x: 0, y: 130, held: false });
      expect(f.at[3]).toMatchObject({ x: 200, y: -100, held: false });
    }
    const track = frames[tell + 10];
    expect(track.locked).toBe(false);
    expect(track.at[0].held && track.at[1].held).toBe(true);
    expect(track.at[1].y).toBeLessThan(40);
    let checked = 0;
    for (let n = tell + 2; n < frames.length; n++) {
      const [a, b, c] = [frames[n - 2], frames[n - 1], frames[n]];
      if (b.phase !== "sweep" || c.phase !== "sweep" || !c.at[1].held) {
        continue;
      }
      const v0 = { x: (b.at[1].x - a.at[1].x) / dt, y: (b.at[1].y - a.at[1].y) / dt };
      const v1 = (c.at[1].y - b.at[1].y) / dt;
      const x = b.at[1].x;
      const y = b.at[1].y;
      const q = c.mouth;
      const pull = pulseAccel(q.x, q.y, c.aim, reach, x, y, c.r, c.player, { x: 0, y: 0 });
      const want = stepPulseFlow(v0, pull.x, pull.y, dt, c.top).y;
      expect(Math.abs(v1 - want)).toBeLessThan(1e-3 * Math.max(1, Math.abs(pull.y) * dt));
      checked += pull.y !== 0 ? 1 : 0;
    }
    expect(checked).toBeGreaterThan(20);
    const end = frames.at(-1)!;
    expect(end.phase).toBeUndefined();
    expect(end.at.some((a) => a.held)).toBe(false);
  });

  it("lay three specks along the reach, fading in, when no water speck lies inside it", () => {
    const pool = new Pool([
      [0, 400],
      [-230, -300],
      [230, -300],
      [200, 300],
      [-200, 300],
    ]);
    const { rot, frames } = pulseScene(pool, 70);
    const tell = frames.findIndex((f) => f.phase === "tell");
    const m = mouthOf(rot, Math.PI / 2, { x: 0, y: 0 });
    const reach = pulseReach(rot);
    const first = frames[tell].at.filter((a) => a.held);
    expect(first).toHaveLength(REACH_SPECKS.min);
    for (const a of first) {
      expect(a.alpha).toBeLessThan(0.2);
      expect(coneWeight(m.x, m.y, Math.PI / 2, reach, a.x, a.y)).toBeGreaterThan(0);
    }
    const later = frames[tell + Math.ceil(REACH_SPECKS.fadeIn / dt) + 1].at.filter((a) => a.held);
    expect(later.every((a) => a.alpha === REACH_SPECKS.alpha)).toBe(true);
  });

  it("never draw more than five specks", () => {
    const pool = new Pool(
      Array.from({ length: 12 }, (_, n): [number, number] => [(n % 3) * 12 - 12, -100 + n * 14]),
    );
    const { frames } = pulseScene(pool, 120);
    const most = Math.max(...frames.map((f) => f.at.filter((a) => a.held).length));
    expect(most).toBe(REACH_SPECKS.max);
  });
});

import { describe, expect, it } from "vite-plus/test";
import { BoardPilot } from "./boardPilot.ts";
import { len } from "./math.ts";
import { Sim } from "./sim.ts";
import type { Creature } from "./types.ts";

const dt = 1 / 60;

function quietSim(seed = 1): Sim {
  const sim = new Sim({ seed, view: { x: -300, y: -200, w: 600, h: 400 } });
  sim.graceEnabled = false;
  sim.clearCreatures();
  sim.drainEvents();
  return sim;
}

function held(c: Creature): Creature {
  c.stun = 999;
  return c;
}

/** The angle between the stick and the way to `c`. */
function off(sim: Sim, x: number, y: number, c: Creature): number {
  const p = sim.player;
  const a = Math.atan2(y, x) - Math.atan2(c.y - p.y, c.x - p.x);
  return Math.abs(Math.atan2(Math.sin(a), Math.cos(a)));
}

describe("board pilot", () => {
  it("leaves a target it is not closing on and takes the next one", () => {
    const sim = quietSim();
    const pilot = new BoardPilot();
    const a = held(sim.debugSpawn("coccus", 60, 0, 6));
    const b = held(sim.debugSpawn("coccus", -90, 0, 5));
    const p = sim.player;
    let input = pilot.input(sim);
    expect(off(sim, input.moveX, input.moveY, a)).toBeLessThan(0.3);
    for (let i = 0; i < 90; i++) {
      sim.step(dt, input);
      sim.drainEvents();
      p.x = 0;
      p.y = 0;
      p.vx = 0;
      p.vy = 0;
      input = pilot.input(sim);
    }
    expect(a.alive && b.alive).toBe(true);
    expect(off(sim, input.moveX, input.moveY, b)).toBeLessThan(0.3);
  });

  it("gives up every food in sight after 10 s with nothing eaten, and keeps it given up while still stalled", () => {
    const sim = quietSim();
    const pilot = new BoardPilot();
    const food = new Set<Creature>();
    for (const [x, y] of [
      [160, 0],
      [-160, 20],
      [0, 170],
    ]) {
      food.add(held(sim.debugSpawn("coccus", x, y, 6)));
    }
    const p = sim.player;
    const targets: Array<[number, number]> = [];
    for (let i = 0; i < 30 * 60; i++) {
      for (const c of sim.creatures) {
        if (c.alive && !food.has(c)) {
          sim["despawn"](c);
        }
      }
      const input = pilot.input(sim);
      targets.push([sim.time, sim.pilotTargetId]);
      sim.step(dt, { ...input, lunge: false });
      sim.drainEvents();
      p.x = 0;
      p.y = 0;
      p.vx = 0;
      p.vy = 0;
    }
    expect(sim.run.eaten).toBe(0);
    const at = (from: number, to: number) =>
      targets.flatMap(([t, id]) => (t >= from && t < to ? [id] : []));
    expect(at(0, 10).filter((id) => id !== 0).length).toBeGreaterThan(0.6 * at(0, 10).length);
    expect(new Set(at(0, 10)).size).toBeGreaterThan(1);
    expect([...new Set(at(10.2, 30))]).toEqual([0]);
  });

  it("keeps a target it is closing on", () => {
    const sim = quietSim();
    const pilot = new BoardPilot();
    const a = held(sim.debugSpawn("coccus", 160, 0, 6));
    held(sim.debugSpawn("coccus", -120, 0, 5));
    for (let i = 0; i < 40 && a.alive; i++) {
      const input = pilot.input(sim);
      expect(off(sim, input.moveX, input.moveY, a)).toBeLessThan(0.3);
      sim.step(dt, input);
      sim.drainEvents();
    }
  });

  it("never presses into the rim: next to it, the stick has no outward part", () => {
    for (const aim of [false, true]) {
      const sim = quietSim();
      const pilot = new BoardPilot(aim);
      const p = sim.player;
      p.x = sim.arenaR - p.r - 1;
      p.y = 0;
      held(sim.debugSpawn("coccus", sim.arenaR - 8, 70, 5));
      for (let i = 0; i < 60; i++) {
        const input = pilot.input(sim);
        const r = len(p.x, p.y);
        if (!input.lunge) {
          expect(
            (input.moveX * p.x + input.moveY * p.y) / r,
            `aim ${aim} step ${i}`,
          ).toBeLessThanOrEqual(1e-9);
        }
        sim.step(dt, input);
        sim.drainEvents();
      }
    }
  });

  it("aims its DASH at prey in reach on a clear line, and holds it when a red body is in the way", () => {
    const clear = quietSim();
    const prey = held(clear.debugSpawn("coccus", 40, 0, 5));
    const input = new BoardPilot(true).input(clear);
    expect(input.lunge).toBe(true);
    expect(off(clear, input.moveX, input.moveY, prey)).toBeLessThan(0.05);

    const blocked = quietSim();
    held(blocked.debugSpawn("coccus", 70, 0, 5));
    held(blocked.debugSpawn("amoeba", 45, 0, 12));
    expect(new BoardPilot(true).input(blocked).lunge).toBe(false);
  });
});

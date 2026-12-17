import { describe, expect, it } from "vite-plus/test";
import { EXIT, exitClear } from "./exitTest.ts";
import type { ExitRules, ExitWorld } from "./exitTest.ts";
import { Sim } from "./sim.ts";

const RULES: ExitRules = {
  end: 1.5,
  reactLeft: 0.23,
  dash: false,
  clearance: 0.25,
  rimBand: 60,
  inward: 0.2,
};

function open(): Sim {
  const sim = new Sim({ seed: 2, stageId: "dish" });
  sim.clearCreatures();
  sim.player.vx = 0;
  sim.player.vy = 0;
  return sim;
}

function world(struck: ExitWorld["struck"]): ExitWorld & { starts: number } {
  const w = {
    starts: 0,
    start: () => {
      w.starts++;
    },
    pull: (_x: number, _y: number, _t: number, out: { x: number; y: number }) => {
      out.x = 0;
      out.y = 0;
    },
    struck,
  };
  return w;
}

describe("shared exit test", () => {
  it("passes in open water and starts the world once per heading and throw", () => {
    const sim = open();
    const w = world(() => false);
    expect(exitClear(sim.threatHost(), w, RULES)).toBe(true);
    expect(w.starts).toBe(EXIT.headings * EXIT.mags.length);
    const dash = world(() => false);
    expect(exitClear(sim.threatHost(), dash, { ...RULES, dash: true })).toBe(true);
    expect(dash.starts).toBe(EXIT.headings * (EXIT.mags.length + 1));
  });

  it("fails when every route is struck, and passes with half the water open", () => {
    const sim = open();
    const p = sim.player;
    expect(
      exitClear(
        sim.threatHost(),
        world(() => true),
        RULES,
      ),
    ).toBe(false);
    const x0 = p.x;
    expect(
      exitClear(
        sim.threatHost(),
        world((b) => b.x > x0 + 5),
        RULES,
      ),
    ).toBe(true);
  });

  it("at the rim needs an exit that points inward", () => {
    const sim = open();
    const p = sim.player;
    p.x = sim.arenaR - p.r - 10;
    p.y = 0;
    const x0 = p.x;
    const host = sim.threatHost();
    expect(
      exitClear(
        host,
        world(() => false),
        RULES,
      ),
    ).toBe(true);
    expect(
      exitClear(
        host,
        world((b) => b.x < x0 - 5),
        RULES,
      ),
    ).toBe(false);
  });
});

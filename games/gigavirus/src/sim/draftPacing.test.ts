import { describe, expect, it } from "vite-plus/test";
import { botInput, viewFor } from "./bot.ts";
import { DRAFT_SPACING, DraftPacer } from "./draftPacing.ts";
import { Sim } from "./sim.ts";
import type { SimInput } from "./types.ts";

const dt = 1 / 60;
const idle: SimInput = { moveX: 0, moveY: 0, lunge: false };
const bot = (sim: Sim): SimInput => botInput(sim, { skill: 1 });

interface Menu {
  t: number;
  level: number;
  phase: string;
  pick: string;
}

/** PlayScene's level-up flow without the tweens: a menu opens when the pacer allows, and the pick returns control at once. */
class Flow {
  readonly pacer = new DraftPacer();
  readonly menus: Array<Menu> = [];

  constructor(readonly sim: Sim) {}

  frame(input: SimInput = idle, paused = false): void {
    const sim = this.sim;
    if (!paused) {
      sim.setView(viewFor(sim));
      sim.step(dt, input);
      sim.drainEvents();
    }
    this.pacer.tick(paused ? 0 : dt);
    if (!paused && this.pacer.ready(sim) && sim.player.alive) {
      const level = sim.player.level - sim.pendingLevels + 1;
      const pick = sim.rollDraft()[0].id;
      sim.applyMutation(pick);
      sim.consumeLevel();
      sim.recueThreats();
      this.pacer.returned();
      this.menus.push({ t: sim.time, level, phase: sim.phase, pick });
    }
  }

  play(seconds: number, input?: (sim: Sim) => SimInput): void {
    const end = this.sim.time + seconds;
    while (this.sim.time < end - 1e-9) {
      this.frame(input?.(this.sim));
    }
  }

  earn(levels = 1): void {
    const sim = this.sim;
    for (let i = 0; i < levels; i++) {
      sim.grantXp(sim.xpForNextLevel() - sim.player.xp + 1e-6);
    }
  }
}

function newFlow(seed = 1): Flow {
  const sim = new Sim({ seed });
  sim.godMode = true;
  return new Flow(sim);
}

function botRun(seed: number) {
  const f = newFlow(seed);
  for (const banked of [2, 1, 3]) {
    f.earn(banked);
    f.play(1, bot);
    f.earn();
    f.play(8, bot);
  }
  f.play(20, bot);
  const p = f.sim.player;
  return {
    menus: f.menus.map((m) => [m.t.toFixed(4), m.level, m.pick]),
    state: [p.x, p.y, p.r, p.level, f.sim.score, f.sim.phase, f.sim.creatures.length],
  };
}

describe("draft spacing", () => {
  it("opens two levels earned 1 s apart at least 3.0 s of play apart", () => {
    const f = newFlow();
    f.play(1);
    f.earn();
    f.frame();
    f.play(1);
    f.earn();
    f.play(1.5);
    expect(f.menus).toHaveLength(1);
    expect(f.sim.pendingLevels).toBe(1);
    f.play(3);
    expect(f.menus).toHaveLength(2);
    const gap = f.menus[1].t - f.menus[0].t;
    expect(gap).toBeGreaterThanOrEqual(DRAFT_SPACING - 1e-9);
    expect(gap).toBeLessThan(DRAFT_SPACING + 2 * dt);
  });

  it("resolves three banked levels one at a time, oldest first, losing none", () => {
    const f = newFlow();
    f.play(0.5);
    const first = f.sim.player.level + 1;
    f.earn(3);
    expect(f.sim.pendingLevels).toBe(3);
    f.play(10);
    expect(f.menus.map((m) => m.level)).toEqual([first, first + 1, first + 2]);
    expect(f.sim.pendingLevels).toBe(0);
    expect(f.sim.picked).toEqual(f.menus.map((m) => m.pick));
    for (let i = 1; i < f.menus.length; i++) {
      expect(f.menus[i].t - f.menus[i - 1].t).toBeGreaterThanOrEqual(DRAFT_SPACING - 1e-9);
    }
  });

  it("still offers a level earned inside the window just before critical mass before the boss arrives", () => {
    const f = newFlow();
    f.play(0.5);
    f.earn();
    f.frame();
    f.play(1);
    f.earn();
    f.frame();
    expect(f.menus).toHaveLength(1);
    expect(f.pacer.holding(f.sim)).toBe(true);
    f.sim.setPlayerRadius(f.sim.stage.criticalRadius);
    f.frame();
    expect(f.sim.phase).toBe("critical");
    expect(f.menus).toHaveLength(2);
    expect(f.menus[1].phase).toBe("critical");
    expect(f.sim.boss).toBeFalsy();
    expect(f.sim.pendingLevels).toBe(0);
  });

  it("does not count paused time toward the floor", () => {
    const f = newFlow();
    f.play(0.5);
    f.earn();
    f.frame();
    f.earn();
    f.play(2);
    for (let i = 0; i < 600; i++) {
      f.frame(idle, true);
    }
    expect(f.menus).toHaveLength(1);
    expect(f.pacer.holding(f.sim)).toBe(true);
    f.play(1.1);
    expect(f.menus).toHaveLength(2);
    expect(f.menus[1].t - f.menus[0].t).toBeGreaterThanOrEqual(DRAFT_SPACING - 1e-9);
  });

  it("is deterministic: the same seed and the same picks give the same run", () => {
    const a = botRun(7);
    expect(a.menus.length).toBeGreaterThanOrEqual(9);
    for (let i = 1; i < a.menus.length; i++) {
      expect(Number(a.menus[i][0]) - Number(a.menus[i - 1][0])).toBeGreaterThanOrEqual(
        DRAFT_SPACING - 1e-3,
      );
    }
    expect(botRun(7)).toEqual(a);
  });
});

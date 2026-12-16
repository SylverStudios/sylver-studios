import { describe, expect, it } from "vite-plus/test";
import { botInput, viewFor } from "./bot.ts";
import { THREAT } from "./dishThreats.ts";
import type { ThreatHost } from "./dishThreats.ts";
import { Sim } from "./sim.ts";
import type { ViewRect } from "./types.ts";

const dt = 1 / 60;
const FAR: ViewRect = { x: 5000, y: 5000, w: 300, h: 200 };

function quietDish(): Sim {
  const sim = new Sim({ seed: 7, stageId: "dish", view: { x: -150, y: -100, w: 300, h: 200 } });
  sim.clearCreatures();
  sim.graceEnabled = false;
  return sim;
}

function hostAt(sim: Sim, time: number, view: ViewRect): ThreatHost {
  return { ...sim.threatHost(), time, view };
}

function playDish(seed: number, seconds: number, each: (sim: Sim) => boolean | void): Sim {
  const sim = new Sim({ seed, stageId: "dish" });
  while (sim.time < seconds && sim.phase === "feed" && sim.player.alive) {
    sim.setView(viewFor(sim, 0.46));
    sim.step(dt, botInput(sim, { skill: 1 }));
    while (sim.pendingLevels > 0) {
      sim.applyMutation(sim.rollDraft()[0].id);
      sim.consumeLevel();
    }
    if (each(sim) === true) {
      break;
    }
  }
  return sim;
}

describe("Dish body-read attacks", () => {
  it("run only on the Dish", () => {
    expect(new Sim({ seed: 1, stageId: "dish" }).threats).not.toBeNull();
    expect(new Sim({ seed: 1, stageId: "vein" }).threats).toBeNull();
  });

  it("hold back a larger body's hit until it has been on screen for the visible budget", () => {
    const sim = quietDish();
    const threats = sim.threats!;
    const big = sim.debugSpawn("paramecium", 60, 0, sim.player.r * 3);
    big.age = 10;
    big.vx = -sim.topSpeed();
    big.vy = 0;
    const view: ViewRect = { x: -150, y: -100, w: 300, h: 200 };
    for (let t = 0; t < 3; t += dt) {
      threats.update(hostAt(sim, t, FAR), dt);
      expect(threats.allowHit(big, hostAt(sim, t, FAR))).toBe(false);
    }
    const shown = 3;
    for (let t = shown; t < shown + 2; t += dt) {
      threats.update(hostAt(sim, t, view), dt);
      const ok = threats.allowHit(big, hostAt(sim, t, view));
      expect(ok).toBe(t - shown >= THREAT.visibleBudget);
    }
  });

  it("re-cue every incoming body after a draft or pause so play never resumes into a hit", () => {
    const sim = quietDish();
    const threats = sim.threats!;
    const big = sim.debugSpawn("amoeba", 60, 0, sim.player.r * 3);
    big.vx = -sim.topSpeed();
    big.vy = 0;
    const view: ViewRect = { x: -150, y: -100, w: 300, h: 200 };
    let t = 0;
    for (; t < 2; t += dt) {
      threats.update(hostAt(sim, t, view), dt);
    }
    expect(threats.allowHit(big, hostAt(sim, t, view))).toBe(true);
    sim.recueThreats();
    const resumed = t;
    for (; t < resumed + 2; t += dt) {
      threats.update(hostAt(sim, t, view), dt);
      expect(threats.allowHit(big, hostAt(sim, t, view))).toBe(t - resumed >= THREAT.visibleBudget);
    }
  });

  it("let a body the player drives into hit as before, cue or not", () => {
    const sim = quietDish();
    const threats = sim.threats!;
    const idle = sim.debugSpawn("amoeba", 60, 0, sim.player.r * 3);
    idle.age = 10;
    idle.vx = 0;
    idle.vy = 0;
    const view: ViewRect = { x: -150, y: -100, w: 300, h: 200 };
    sim.recueThreats();
    threats.update(hostAt(sim, 0, view), dt);
    expect(threats.allowHit(idle, hostAt(sim, 0, view))).toBe(true);
  });

  it("show every attack on the creature's own body for at least 0.6 s before it moves", () => {
    const told = new Map<number, number>();
    const kinds = new Set<string>();
    let fires = 0;
    for (let seed = 1; seed <= 4; seed++) {
      playDish(seed, 120, (sim) => {
        for (const e of sim.drainEvents()) {
          if (e.type === "dishTell") {
            told.set(e.id, sim.time);
            kinds.add(e.kind);
          } else if (e.type === "dishFire") {
            const at = told.get(e.id);
            expect(at).toBeDefined();
            expect(sim.time - at!).toBeGreaterThanOrEqual(0.6);
            fires++;
          }
        }
      });
    }
    expect(fires).toBeGreaterThan(0);
    expect([...kinds].sort()).toEqual(["bow", "curl", "fan"]);
  });

  it("cancel an unfired attack when its owner turns edible", () => {
    let checked = 0;
    for (let seed = 1; seed <= 6 && checked === 0; seed++) {
      playDish(seed, 120, (sim) => {
        const tell = sim.drainEvents().find((e) => e.type === "dishTell");
        if (!tell || tell.type !== "dishTell") {
          return false;
        }
        const owner = sim.creatureById(tell.id)!;
        sim.setPlayerRadius(owner.r * 1.6);
        sim.step(dt, { moveX: 0, moveY: 0, lunge: false });
        expect(sim.threats!.tellOf(owner, sim.time)).toBeUndefined();
        expect(owner.telegraph).toBe(0);
        for (let i = 0; i < 90; i++) {
          sim.step(dt, { moveX: 0, moveY: 0, lunge: false });
          for (const e of sim.drainEvents()) {
            expect(e.type === "dishFire" && e.id === tell.id).toBe(false);
          }
        }
        checked++;
        return true;
      });
    }
    expect(checked).toBe(1);
  });
});

import { describe, expect, it } from "vite-plus/test";
import { botInput, viewFor } from "./bot.ts";
import { THREAT } from "./dishThreats.ts";
import type { ThreatHost } from "./dishThreats.ts";
import type { SimEvent } from "./events.ts";
import { wrapAngle } from "./math.ts";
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

  it("never let a fan carry warning time from before a pause or draft", () => {
    for (const seed of [14, 24]) {
      const sim = new Sim({ seed, stageId: "dish" });
      const tellAt = new Map<number, number>();
      let paused = 0;
      let armed = 0;
      const still = { moveX: 0, moveY: 0, lunge: false };
      const advance = (input: typeof still): void => {
        sim.setView(viewFor(sim, 0.46));
        sim.step(dt, input);
        while (sim.pendingLevels > 0) {
          sim.applyMutation(sim.rollDraft()[0].id);
          sim.consumeLevel();
        }
      };
      while (sim.time < 120 && sim.phase === "feed" && sim.player.alive) {
        advance(botInput(sim, { skill: 1 }));
        for (const e of sim.drainEvents()) {
          if (e.type === "dishTell" && e.kind === "fan") {
            tellAt.set(e.id, sim.time);
          }
        }
        for (const [id, at] of tellAt) {
          if (at + THREAT.fanTell - sim.time > dt + 1e-6) {
            continue;
          }
          tellAt.delete(id);
          sim.recueThreats();
          paused++;
          const resumed = sim.time;
          const needles = new Set<number>();
          while (
            sim.time < resumed + THREAT.visibleBudget + dt &&
            sim.phase === "feed" &&
            sim.player.alive
          ) {
            advance(still);
            for (const e of sim.drainEvents()) {
              if (e.type === "hit" && needles.has(e.byId)) {
                expect(sim.time - resumed, `seed ${seed}`).toBeGreaterThanOrEqual(
                  THREAT.visibleBudget,
                );
              }
            }
            const early = sim.time - resumed < THREAT.visibleBudget - 1e-6;
            for (const c of sim.creatures) {
              if (c.alive && c.species.id === "needle") {
                needles.add(c.id);
                if (early) {
                  armed++;
                  expect(sim.threats!.allowHit(c, sim.threatHost())).toBe(false);
                }
              }
            }
          }
        }
      }
      expect(paused).toBeGreaterThan(0);
      expect(armed).toBeGreaterThan(0);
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
    expect([...kinds].filter((k) => k !== "claim" && k !== "inhale").sort()).toEqual([
      "bow",
      "curl",
      "fan",
    ]);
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

  describe("back half", () => {
    const WIDE: ViewRect = { x: -600, y: -350, w: 1200, h: 700 };

    interface Approach {
      sim: Sim;
      meal: ReturnType<Sim["debugSpawn"]>;
    }

    function approach(): Approach {
      const sim = quietDish();
      sim.setPlayerRadius(33);
      sim.setView(WIDE);
      const meal = sim.debugSpawn("coccus", 200, 0, 12);
      meal.age = 10;
      return { sim, meal };
    }

    function run(sim: Sim, seconds: number, view: ViewRect = WIDE): Array<SimEvent> {
      const threats = sim.threats!;
      const p = sim.player;
      const events: Array<SimEvent> = [];
      p.x = -560;
      p.y = 0;
      p.vx = sim.topSpeed() * 0.6;
      p.vy = 0;
      for (let t = 4; t < 4 + seconds; t += dt) {
        p.x += p.vx * dt;
        threats.update({ ...hostAt(sim, t, view), progress: 0.6 }, dt);
        events.push(...sim.drainEvents());
      }
      return events;
    }

    it("give a red amoeba first claim on the rich meal's exit, told with its alert ring", () => {
      const { sim, meal } = approach();
      const amoeba = sim.debugSpawn("amoeba", 330, 70, 45);
      amoeba.age = 10;
      sim.debugSpawn("coccus", -200, -260, 12).age = 10;
      const tells = run(sim, 1.5).filter((e) => e.type === "dishTell");
      expect(tells.map((e) => e.type === "dishTell" && e.kind)).toEqual(["claim"]);
      const tv = sim.threats!.tellOf(amoeba, sim.threatHost().time);
      expect(tv?.kind).toBe("claim");
      expect(amoeba.telegraphKind).toBe(1);
      const out = { ax: 0, ay: 0, cap: 0 };
      const host = { ...hostAt(sim, 20, WIDE), progress: 0.6 };
      expect(sim.threats!.drive(amoeba, host, dt, out)).toBe(true);
      expect(out.ay).toBeLessThan(0);
      expect(Math.abs(meal.y)).toBeLessThan(1);
    });

    it("let an eligible rotifer turn its mouth to inhale the meal across the approach", () => {
      const { sim, meal } = approach();
      const rotifer = sim.debugSpawn("rotifer", 250, 170, 60);
      rotifer.age = 10;
      rotifer.heading = Math.PI / 2;
      sim.debugSpawn("coccus", -200, -260, 12).age = 10;
      const tells = run(sim, 1.5).filter((e) => e.type === "dishTell");
      expect(tells.map((e) => e.type === "dishTell" && e.kind)).toEqual(["inhale"]);
      const out = { ax: 0, ay: 0, cap: 0 };
      const host = { ...hostAt(sim, 20, WIDE), progress: 0.6 };
      for (let i = 0; i < 90; i++) {
        sim.threats!.drive(rotifer, host, dt, out);
      }
      const toMeal = Math.atan2(meal.y - rotifer.y, meal.x - rotifer.x);
      expect(Math.abs(wrapAngle(rotifer.heading - toMeal))).toBeLessThan(0.05);
    });

    it("hold every contest when no other meal has an unobstructed steering route", () => {
      for (const blocked of [false, true]) {
        const { sim } = approach();
        sim.debugSpawn("amoeba", 330, 70, 45).age = 10;
        sim.debugSpawn("coccus", -200, -260, 12).age = 10;
        if (blocked) {
          sim.debugSpawn("rotifer", -330, -150, 80).age = 10;
        }
        const tells = run(sim, 1.5).filter((e) => e.type === "dishTell");
        expect(tells.length, blocked ? "blocked" : "open").toBe(blocked ? 0 : 1);
      }
    });

    it("start attacks after halfway in ordinary bot runs", () => {
      let late = 0;
      for (let seed = 1; seed <= 6; seed++) {
        playDish(seed, 150, (sim) => {
          for (const e of sim.drainEvents()) {
            if (e.type === "dishTell" && sim.progress() >= 0.5) {
              late++;
            }
          }
        });
      }
      expect(late).toBeGreaterThan(0);
    });
  });
});

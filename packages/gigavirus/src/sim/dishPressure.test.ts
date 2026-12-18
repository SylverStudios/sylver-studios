import { afterEach, describe, expect, it, onTestFinished } from "vite-plus/test";
import { STAGED } from "./director.ts";
import { CALM } from "./behaviors.ts";
import {
  DISH_PRESSURE,
  DISH_PRESSURE_OFF,
  chaseSpeed,
  parseDishPressure,
  setDishPressure,
} from "./dishPressure.ts";
import { Sim } from "./sim.ts";
import type { ViewRect, ViewZone } from "./types.ts";

const dt = 1 / 60;
const SAVED = { ...DISH_PRESSURE };

function quietDish(view: ViewRect, playerR: number): Sim {
  const sim = new Sim({ seed: 7, stageId: "dish", view });
  sim.clearCreatures();
  sim.graceEnabled = false;
  sim.godMode = true;
  sim.setPlayerRadius(playerR);
  return sim;
}

function alerts(sim: Sim, seconds: number): Array<{ id: number; t: number }> {
  const out: Array<{ id: number; t: number }> = [];
  for (let t = 0; t < seconds; t += dt) {
    sim.step(dt, { moveX: 0, moveY: 0, lunge: false });
    for (const e of sim.drainEvents()) {
      if (e.type === "alert") {
        out.push({ id: e.id, t: sim.time });
      }
    }
  }
  return out;
}

describe("Dish pressure", () => {
  afterEach(() => {
    setDishPressure(SAVED);
  });

  it("parse a URL arm on top of the defaults, with off restoring the old Dish", () => {
    expect(parseDishPressure("")).toEqual({});
    expect(parseDishPressure("chaseSpeed:100, alertGap:2,bogus:3,pullStrength:-1")).toEqual({
      chaseSpeed: 100,
      alertGap: 2,
    });
    expect(parseDishPressure("off,pullStrength:340")).toEqual({
      ...DISH_PRESSURE_OFF,
      pullStrength: 340,
    });
  });

  it("ramp the chase speed between the two progress marks when an early speed is set", () => {
    expect(chaseSpeed(0.1)).toBe(DISH_PRESSURE.chaseSpeed);
    setDishPressure(parseDishPressure("chaseSpeedEarly:100"));
    expect(chaseSpeed(0.25)).toBe(100);
    expect(chaseSpeed(0.375)).toBeCloseTo(120);
    expect(chaseSpeed(0.6)).toBe(140);
  });

  it("raise the larger-body share on the Dish only", () => {
    expect(new Sim({ seed: 1, stageId: "dish" }).stage.director?.largerShareEnd).toBe(0.34);
    expect(new Sim({ seed: 1, stageId: "vein" }).stage.director?.largerShareEnd).toBe(0.38);
    expect(new Sim({ seed: 1, stageId: "cortex" }).stage.director?.largerShareEnd).toBeUndefined();
  });

  it("let one red amoeba pursue at a time before 65% progress, at the faster chase speed", () => {
    const sim = quietDish({ x: -150, y: -100, w: 300, h: 200 }, 10);
    const a = sim.debugSpawn("amoeba", 70, 40, 30);
    const b = sim.debugSpawn("amoeba", -70, -40, 30);
    a.age = 10;
    b.age = 10;
    const told = alerts(sim, 0.75);
    expect(told).toHaveLength(1);
    expect(told[0].t).toBeGreaterThanOrEqual(0.3);
    const hunter = told[0].id === a.id ? a : b;
    let top = 0;
    for (let t = 0; t < 1.2; t += dt) {
      sim.step(dt, { moveX: 0, moveY: 0, lunge: false });
      sim.drainEvents();
      top = Math.max(top, Math.hypot(hunter.vx, hunter.vy));
    }
    expect(top).toBeGreaterThan(DISH_PRESSURE_OFF.chaseSpeed * 1.4);
    expect(top).toBeLessThanOrEqual(DISH_PRESSURE.chaseSpeed * 1.05);
  });

  it("allow a second pursuit after 65% progress, 1.5 s after the first alert", () => {
    const sim = quietDish({ x: -400, y: -300, w: 800, h: 600 }, 42);
    expect(sim.progress()).toBeGreaterThan(0.65);
    sim.debugSpawn("amoeba", 220, 120, 60).age = 10;
    sim.debugSpawn("amoeba", -220, -120, 60).age = 10;
    const told = alerts(sim, 2.6);
    expect(told).toHaveLength(2);
    expect(told[1].t - told[0].t).toBeGreaterThanOrEqual(DISH_PRESSURE.alertGap);
  });

  it("start no pursuit alert off screen or where a touch control covers the ring", () => {
    const view: ViewRect = { x: -150, y: -100, w: 300, h: 200 };
    const off = quietDish(view, 10);
    off.debugSpawn("amoeba", 230, 0, 30).age = 10;
    expect(alerts(off, 2)).toHaveLength(0);
    const thumb: ReadonlyArray<ViewZone> = [{ x: (70 + 150) / 300, y: (40 + 100) / 200, r: 0.05 }];
    const under = quietDish(view, 10);
    under.debugSpawn("amoeba", 70, 40, 30).age = 10;
    under.setControlZones(thumb);
    expect(alerts(under, 2)).toHaveLength(0);
    under.setControlZones([]);
    expect(alerts(under, 1)).toHaveLength(1);
  });

  it("end a pursuit after chaseMost and rest chaseRest before the next alert", () => {
    STAGED.on = false;
    onTestFinished(() => {
      STAGED.on = true;
    });
    CALM.on = false;
    onTestFinished(() => {
      CALM.on = true;
    });
    const sim = quietDish({ x: -300, y: -300, w: 600, h: 600 }, 10);
    const a = sim.debugSpawn("amoeba", 160, 0, 40);
    a.age = 10;
    let chaseFrom = Number.NaN;
    const chases: Array<number> = [];
    let endedAt = Number.NaN;
    const rests: Array<number> = [];
    for (let t = 0; t < 14; t += dt) {
      sim.player.x = 0;
      sim.player.y = 0;
      sim.step(dt, { moveX: 0, moveY: 0, lunge: false });
      for (const e of sim.drainEvents()) {
        if (e.type === "huntChase" && e.id === a.id) {
          chaseFrom = sim.time;
        }
        if (e.type === "alert" && e.id === a.id && !Number.isNaN(endedAt)) {
          rests.push(sim.time - endedAt);
          endedAt = Number.NaN;
        }
      }
      if (!Number.isNaN(chaseFrom) && a.mode !== 2) {
        chases.push(sim.time - chaseFrom);
        chaseFrom = Number.NaN;
        endedAt = sim.time;
      }
    }
    expect(chases.length).toBeGreaterThanOrEqual(2);
    for (const c of chases) {
      expect(c).toBeLessThanOrEqual(DISH_PRESSURE.chaseMost + 2 * dt);
    }
    expect(rests.length).toBeGreaterThanOrEqual(1);
    for (const r of rests) {
      expect(r).toBeGreaterThanOrEqual(DISH_PRESSURE.chaseRest - dt);
    }
  });

  it("restore the old pursuit with the off arm, keeping the cue rule", () => {
    setDishPressure(DISH_PRESSURE_OFF);
    const sim = quietDish({ x: -150, y: -100, w: 300, h: 200 }, 10);
    const a = sim.debugSpawn("amoeba", 70, 40, 30);
    const b = sim.debugSpawn("amoeba", -70, -40, 30);
    a.age = 10;
    b.age = 10;
    const told = alerts(sim, 0.75);
    expect(told).toHaveLength(2);
    let top = 0;
    for (let t = 0; t < 1.2; t += dt) {
      sim.step(dt, { moveX: 0, moveY: 0, lunge: false });
      sim.drainEvents();
      top = Math.max(top, Math.hypot(a.vx, a.vy));
    }
    expect(top).toBeLessThanOrEqual(DISH_PRESSURE_OFF.chaseSpeed * 1.05);
  });
});

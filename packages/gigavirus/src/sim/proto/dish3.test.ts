import { describe, expect, test } from "vite-plus/test";
import { len } from "../math.ts";
import { hiddenBudget, reactionBudget } from "../camera/reaction.ts";
import { reversalTime } from "../player/hands.ts";
import { dishHands, newHands, stepDishHands } from "./d3hands.ts";
import { C3, Colony3, colony3Config } from "./colony3.ts";
import type { C3Config, C3Input } from "./colony3.ts";
import {
  D3ChasePilot,
  D3DodgePilot,
  D3FeedPilot,
  D3HoldPilot,
  D3OrbitPilot,
  D3ParkPilot,
} from "./d3pilot.ts";
import type { D3Pilot } from "./d3pilot.ts";
import {
  D3,
  D3_CAMERA,
  Dish3,
  colonyCarry,
  d3Record,
  dish3Camera,
  growthOf,
  grownBy,
  tuneD3,
} from "./dish3.ts";
import type { D3AttackKind } from "./dish3.ts";

const DT = 1 / 120;

function feedCfg(kit = "fresh"): C3Config {
  return colony3Config(kit, undefined, undefined, undefined, true, { feed: true });
}

function play(sim: Dish3, pilot: D3Pilot, until: number, each?: () => void): void {
  while (sim.t < until && sim.result === "none") {
    sim.step(DT, pilot.input(sim));
    sim.drainEvents();
    each?.();
  }
}

describe("dish3 growth", () => {
  test("growth runs 14 to 26 by area, one eighth of the prey per swallow", () => {
    expect(growthOf(D3.startD)).toBe(0);
    expect(growthOf(D3.endD)).toBe(1);
    expect(grownBy(14, 11) ** 2).toBeCloseTo(14 * 14 + (11 * 11) / 8, 6);
    expect(grownBy(25.9, 24)).toBe(D3.endD);
  });
});

describe("dish3 camera", () => {
  test("defaults follow the adopted numbers and the URL clamp keeps them sane", () => {
    expect(D3_CAMERA).toMatchObject({
      dish: 1000,
      zoom14: 1.6,
      zoom26: 1.16,
      lag: 0.09,
      lead: 0.14,
      leadMax: 26,
      dashLag: 0.2,
      fixed: false,
    });
    expect(dish3Camera({ zoom14: 99, dish: -5 })).toMatchObject({ zoom14: 6, dish: 300 });
    const sim = new Dish3(feedCfg(), 1);
    expect(sim.zoomTarget(14)).toBeCloseTo(1.6, 6);
    expect(sim.zoomTarget(20)).toBeCloseTo(1.38, 6);
    expect(sim.zoomTarget(26)).toBeCloseTo(1.16, 6);
  });

  test("the view follows inside the rim and the virus never draws under 22 px", () => {
    for (const seed of [1, 2]) {
      const sim = new Dish3(feedCfg(), seed);
      let minPx = Number.POSITIVE_INFINITY;
      let maxOff = 0;
      play(sim, new D3FeedPilot(), 150, () => {
        minPx = Math.min(minPx, sim.ppu * sim.player.d);
        const lim = sim.R - Math.min(sim.viewW, sim.viewH) + sim.cam.wallAllow;
        maxOff = Math.max(maxOff, len(sim.camX, sim.camY) - lim);
      });
      expect(minPx).toBeGreaterThanOrEqual(22 - 1e-6);
      expect(maxOff).toBeLessThanOrEqual(1e-6);
    }
  });

  test("the fixed debug view shows the whole dish", () => {
    const sim = new Dish3(feedCfg(), 3, dish3Camera({ fixed: true }));
    play(sim, new D3ParkPilot(), 2);
    expect(2 * Math.min(sim.viewW, sim.viewH)).toBeGreaterThanOrEqual(sim.cam.dish);
    expect(sim.camX).toBe(0);
    expect(sim.camY).toBe(0);
  });
});

describe("dish3 fairness", () => {
  test("cue budgets come from the shared reaction model", () => {
    const sim = new Dish3(feedCfg(), 1);
    const rev = reversalTime(dishHands(sim.cfg, sim.kit));
    const noGrip = (sim.cfg.accelT * Math.log(20)) / Math.LN10;
    if (sim.cfg.gripT > 0) {
      expect(rev).toBeLessThan(noGrip);
    } else {
      expect(rev).toBeCloseTo(noGrip, 9);
    }
    expect(sim.budget).toBeCloseTo(reactionBudget(rev), 9);
    expect(sim.budget).toBeGreaterThanOrEqual(1);
    expect(sim.hiddenNeed).toBeCloseTo(hiddenBudget(rev), 9);
    expect(sim.hiddenNeed).toBeGreaterThanOrEqual(1.25);
  });

  test("a steering pilot at 0.30 s reaches 26 untouched, and no hit lands inside its cue budget", () => {
    for (const seed of [1, 2, 3, 4]) {
      const sim = new Dish3(feedCfg(), seed);
      let hostileMax = 0;
      play(sim, new D3FeedPilot({ react: 0.3, every: 0.1 }), 240, () => {
        hostileMax = Math.max(hostileMax, sim.local().filter((b) => sim.hostile(b)).length);
      });
      expect(hostileMax).toBeLessThanOrEqual(3);
      const rec = d3Record(sim, "portrait", "test");
      expect(rec.result).toBe("admit");
      expect(rec.hitsTotal).toBe(0);
      expect(rec.needleMax).toBeLessThanOrEqual(14);
    }
  });

  test("a slow pilot at 0.45 s survives, and every hit was cued for at least the budget", () => {
    for (const seed of [1, 2, 3, 4]) {
      const sim = new Dish3(feedCfg(), seed);
      play(sim, new D3FeedPilot({ react: 0.45, every: 0.2 }), 240);
      expect(sim.result).toBe("admit");
      for (const h of sim.metrics.hits) {
        expect(h.cue).toBeGreaterThanOrEqual(sim.budget - 0.01);
      }
    }
  });

  test("parking, holding one vector or orbiting one way does not reach the Colony", () => {
    for (const seed of [1, 2]) {
      const pilots: Array<D3Pilot> = [
        new D3ParkPilot(),
        new D3HoldPilot(seed),
        new D3OrbitPilot(seed % 2 === 1 ? 1 : -1, 90),
      ];
      for (const pilot of pilots) {
        const sim = new Dish3(feedCfg(), seed);
        play(sim, pilot, 150);
        expect(sim.result).not.toBe("admit");
      }
    }
  });
});

describe("dish3 contest", () => {
  test("chasing the nearest mint without reading is not the safe route; reading it is", () => {
    let chaseHits = 0;
    let chaseUnhurt = 0;
    let readHits = 0;
    for (let seed = 1; seed <= 8; seed++) {
      const a = new Dish3(feedCfg(), seed);
      play(a, new D3ChasePilot(), 240);
      chaseHits += a.metrics.hits.length;
      if (a.result === "admit" && a.metrics.hits.length === 0) {
        chaseUnhurt++;
      }
      const b = new Dish3(feedCfg(), seed);
      play(b, new D3DodgePilot(), 240);
      expect(b.result).toBe("admit");
      readHits += b.metrics.hits.length;
    }
    expect(chaseHits).toBeGreaterThanOrEqual(5);
    expect(chaseUnhurt).toBeLessThanOrEqual(4);
    expect(readHits).toBeLessThanOrEqual(2);
  });

  test("every attack keeps its full tell, including a coiled guard that waits", () => {
    const tells = {
      curl: D3.curlTell,
      bow: D3.bowTell,
      fan: D3.fanTell,
      ring: D3.ringTell,
    } satisfies Record<D3AttackKind, number>;
    let waited = 0;
    for (const seed of [1, 2, 3, 4]) {
      const sim = new Dish3(feedCfg(), seed);
      const done = new Set<number>();
      play(sim, new D3DodgePilot(), 240, () => {
        for (const b of sim.bodies) {
          const a = b.atk;
          if (a && a.fired && !done.has(a.id)) {
            done.add(a.id);
            expect(sim.t - a.tellAt).toBeGreaterThanOrEqual(tells[a.kind] - DT);
            if (sim.t - a.tellAt > tells[a.kind] + 0.2) {
              waited++;
            }
          }
        }
      });
    }
    expect(waited).toBeGreaterThan(0);
  });

  test("the juvenile shows a ring on screen before the player outgrows her", () => {
    let seen = 0;
    for (let seed = 1; seed <= 8; seed++) {
      const sim = new Dish3(feedCfg(), seed);
      play(sim, new D3DodgePilot(), 240);
      expect(sim.metrics.teacher.spawns).toBeGreaterThan(0);
      if (sim.metrics.teacher.seenAt >= 0) {
        seen++;
      }
    }
    expect(seen).toBeGreaterThanOrEqual(6);
  });

  test("no new body buds once the player reaches 26", () => {
    for (const seed of [1, 2]) {
      const sim = new Dish3(feedCfg(), seed);
      const pilot = new D3DodgePilot();
      let full = false;
      let late = 0;
      while (sim.t < 240 && sim.result === "none") {
        sim.step(DT, pilot.input(sim));
        for (const e of sim.drainEvents()) {
          if (e.type === "full") {
            full = true;
          } else if (e.type === "bud" && full) {
            late++;
          }
        }
      }
      expect(full).toBe(true);
      expect(late).toBe(0);
    }
  });

  test("late catches split danger from turning for prey", () => {
    const sim = new Dish3(feedCfg(), 3);
    play(sim, new D3ChasePilot(), 240);
    const late = d3Record(sim, "portrait", "x").catches.lastThird;
    expect(late.danger + late.preyTurn).toBeLessThanOrEqual(late.total);
    expect(late.danger).toBeGreaterThanOrEqual(Math.max(late.near, late.exit, late.dodge));
  });
});

describe("dish3 run", () => {
  test("a seed replays exactly", () => {
    const a = new Dish3(feedCfg(), 7);
    const b = new Dish3(feedCfg(), 7);
    play(a, new D3FeedPilot(), 40);
    play(b, new D3FeedPilot(), 40);
    expect(d3Record(a, "portrait", "x")).toEqual(d3Record(b, "portrait", "x"));
  });

  test("the hand-off carries size, pips and charges into the Colony fight", () => {
    const sim = new Dish3(feedCfg(), 2);
    play(sim, new D3FeedPilot(), 240);
    expect(sim.result).toBe("admit");
    const c = sim.carry();
    expect(c.d).toBe(D3.endD);
    expect(c.capsid).toBeGreaterThan(0);
    expect(c.capsid).toBeLessThanOrEqual(c.maxCapsid);
    expect(len(c.x, c.y)).toBeLessThan(D3.chamberH);
    const rec = d3Record(sim, "portrait", "x");
    expect(rec.entry).toMatchObject({ pips: c.capsid, size: D3.endD, charges: c.charges });
    expect(rec.boss).toBeNull();
  });

  test("a spent life and a half-charged dash stay spent in the Colony", () => {
    const sim = new Dish3(feedCfg("adapted"), 4);
    play(sim, new D3DodgePilot(), 3);
    const p = sim.player;
    p.capsid = 1;
    p.dormantUsed = true;
    p.charges = 0;
    p.rechargeT = sim.cfg.lungeRecharge * 0.6;
    const fight = new Colony3(colony3Config("adapted"), sim.seed, colonyCarry(sim.carry()));
    expect(fight.entry).toMatchObject({ capsid: 1, charges: 0, dormantUsed: true, carried: true });
    expect(fight.player.dormantUsed).toBe(true);
    expect(fight.player.rechargeT).toBeCloseTo(sim.cfg.lungeRecharge * 0.6, 6);
  });

  test("world numbers tune from overrides and ignore unknown keys", () => {
    const before = D3.visMin;
    const applied = tuneD3({ visMin: 7, nope: 3, budGap: Number.NaN });
    expect(applied).toMatchObject({ visMin: 7 });
    expect(applied).not.toHaveProperty("nope");
    expect(applied).not.toHaveProperty("budGap");
    expect(D3.visMin).toBe(7);
    tuneD3({ visMin: before });
    expect(D3.visMin).toBe(before);
  });
});

describe("dish hands parity", () => {
  test("the shared hands with the Dish clamp match Colony3 movement step for step", () => {
    const sim = new Colony3(feedCfg(), 5);
    const p = structuredClone(sim.player);
    const twin = newHands(sim.kit, p.x, p.y, p.d);
    expect(twin.x).toBe(p.x);
    const inputs: Array<[number, C3Input]> = [
      [0.5, { moveX: -1, moveY: 0, lunge: false }],
      [0.4, { moveX: 0.3, moveY: 0.9, lunge: false }],
      [0.3, { moveX: 0, moveY: 0, lunge: false }],
      [C3.entrance, { moveX: 0.6, moveY: -0.6, lunge: false }],
      [DT, { moveX: -0.8, moveY: -0.4, lunge: true }],
      [0.4, { moveX: -0.8, moveY: -0.4, lunge: false }],
    ];
    let maxErr = 0;
    let lunged = false;
    for (const [dur, input] of inputs) {
      const end = sim.t + dur;
      let first = true;
      while (sim.t < end - 1e-9) {
        const step = first ? input : { ...input, lunge: false };
        first = false;
        const dish = { hw: sim.hw, hh: sim.hh, rc: sim.rc };
        sim.step(DT, step);
        sim.drainEvents();
        stepDishHands(p, step, dishHands(sim.cfg, sim.kit), DT, dish, sim.t >= C3.entrance);
        const q = sim.player;
        maxErr = Math.max(maxErr, len(q.x - p.x, q.y - p.y), len(q.vx - p.vx, q.vy - p.vy));
        expect(p.lungeT).toBe(q.lungeT);
        lunged ||= q.lungeT > 0.1;
        expect(p.charges).toBe(q.charges);
      }
    }
    expect(lunged).toBe(true);
    expect(maxErr).toBeLessThan(1e-6);
  });
});

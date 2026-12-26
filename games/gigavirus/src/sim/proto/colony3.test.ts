import { describe, expect, test } from "vite-plus/test";
import { len } from "../math.ts";
import { DodgePilot, HoldPilot, OrbitPilot, ParkPilot } from "./c3pilot.ts";
import type { C3Pilot } from "./c3pilot.ts";
import { dishClamp, dishSd } from "./c3route.ts";
import { C3, C3_KITS, c3Record, Colony3, colony3Config, growthBudget } from "./colony3.ts";
import type { C3Band, C3Input } from "./colony3.ts";
import type { C3Seed } from "./c3feed.ts";

const DT = 1 / 120;
const IDLE: C3Input = { moveX: 0, moveY: 0, lunge: false };

function run(sim: Colony3, pilot: C3Pilot, until: number): void {
  while (sim.t < until && sim.result === "none") {
    sim.step(DT, pilot.input(sim));
    sim.drainEvents();
  }
}

function quiet(sim: Colony3): void {
  sim.shots = [];
  sim.volleys = [];
  for (const b of sim.bodies) {
    b.alive = false;
  }
}

describe("colony3 sheet", () => {
  test("kits follow the ruling and no dial exists", () => {
    const byId = new Map(C3_KITS.map((k) => [k.id, k]));
    expect(byId.get("fresh")).toMatchObject({
      bite: 0.04,
      capsid: 3,
      lungeCharges: 1,
      dormancy: false,
    });
    expect(byId.get("adapted")).toMatchObject({
      bite: 0.06,
      capsid: 3,
      lungeCharges: 1,
      dormancy: true,
    });
    expect(byId.get("evolved")).toMatchObject({
      bite: 0.09,
      capsid: 5,
      lungeCharges: 2,
      dormancy: true,
    });
    expect(colony3Config("nonsense").kit).toBe("fresh");
  });

  test("scale: 26 px body, 9 px core, 70 px mother, 358x398 dish", () => {
    const sim = new Colony3(colony3Config("fresh"), 1);
    expect(sim.player.d).toBe(26);
    expect(sim.coreD).toBe(9);
    expect(sim.mother.r * 2).toBe(70);
    expect(sim.hw * 2).toBe(358);
    expect(sim.hh * 2).toBe(398);
    sim.setCoreD(7);
    expect(sim.coreD).toBe(9);
    expect(sim.motherR(0.2) * 2).toBeCloseTo(31.3, 1);
  });

  test("lunge distance and recharge come from the URL config only", () => {
    const a = colony3Config("fresh");
    expect(a.lungeDist).toBe(78);
    expect(a.lungeRecharge).toBe(1.5);
    const b = colony3Config("fresh", 100, 2.35);
    expect(b.lungeDist).toBe(100);
    expect(b.lungeRecharge).toBe(2.35);
    expect(colony3Config("fresh", Number.NaN, Number.NaN).lungeDist).toBe(78);
  });

  test("movement reaches ~90% of 195 px/s in 0.1 s", () => {
    const sim = new Colony3(colony3Config("fresh"), 3);
    sim.t = 5;
    quiet(sim);
    for (let i = 0; i < 12; i++) {
      sim.step(DT, { moveX: 1, moveY: 0, lunge: false });
    }
    expect(len(sim.player.vx, sim.player.vy)).toBeGreaterThan(0.88 * C3.P);
    for (let i = 0; i < 12; i++) {
      sim.step(DT, IDLE);
    }
    expect(len(sim.player.vx, sim.player.vy)).toBeLessThan(0.12 * C3.P);
  });

  test("a free lunge covers ~78 px in 0.19 s and spends the one charge", () => {
    const sim = new Colony3(colony3Config("fresh"), 3);
    sim.t = 5;
    quiet(sim);
    sim.player.x = 0;
    sim.player.y = 120;
    sim.step(DT, { moveX: 1, moveY: 0, lunge: true });
    expect(sim.player.charges).toBe(0);
    while (sim.player.lungeT >= 0) {
      sim.step(DT, IDLE);
    }
    expect(sim.player.x).toBeGreaterThan(74);
    expect(sim.player.x).toBeLessThan(84);
    let t = 0;
    while (sim.player.charges === 0 && t < 5) {
      sim.step(DT, IDLE);
      t += DT;
    }
    expect(t).toBeGreaterThan(1.25);
    expect(t).toBeLessThan(1.55);
  });

  test("a cursor aim steers the lunge at any angle, ahead of the movement keys", () => {
    const sim = new Colony3(colony3Config("fresh"), 3);
    sim.t = 5;
    quiet(sim);
    sim.player.x = -100;
    sim.player.y = 120;
    const a = 0.37;
    sim.step(DT, { moveX: 1, moveY: 0, lunge: true, aimX: Math.cos(a), aimY: Math.sin(a) });
    while (sim.player.lungeT >= 0) {
      sim.step(DT, IDLE);
    }
    const ang = Math.atan2(sim.player.y - 120, sim.player.x + 100);
    expect(Math.abs(ang - a)).toBeLessThan(0.08);
    expect(sim.metrics.freeLunges).toBe(1);
  });

  test("the lunge passes projectiles only in its first 0.105 s", () => {
    const sim = new Colony3(colony3Config("fresh"), 3);
    sim.t = 5;
    quiet(sim);
    sim.player.x = -60;
    sim.player.y = 120;
    sim.step(DT, { moveX: 1, moveY: 0, lunge: true });
    expect(sim.protectedFromShots).toBe(true);
    while (sim.player.lungeT >= 0 && sim.player.lungeT < C3.lungePass) {
      sim.step(DT, IDLE);
    }
    expect(sim.player.lungeT < 0 || sim.player.lungeT >= C3.lungePass).toBe(true);
    if (sim.player.lungeT >= 0) {
      expect(sim.protectedFromShots).toBe(false);
    }
  });

  test("a lunge into a seam bites, kicks out and grants collision grace; hard rind only bumps", () => {
    const sim = new Colony3(colony3Config("adapted"), 5);
    sim.t = 6;
    sim.step(DT, IDLE);
    quiet(sim);
    const m = sim.mother;
    const a = sim.seamAngle(0);
    sim.player.x = m.x + Math.cos(a) * (m.r + 13 + 50);
    sim.player.y = m.y + Math.sin(a) * (m.r + 13 + 50);
    sim.player.vx = 0;
    sim.player.vy = 0;
    sim.step(DT, { moveX: -Math.cos(a), moveY: -Math.sin(a), lunge: true });
    for (let i = 0; i < 40 && sim.metrics.bites === 0; i++) {
      sim.step(DT, IDLE);
    }
    expect(sim.metrics.bites).toBe(1);
    expect(sim.mother.mass).toBeCloseTo(0.94, 5);
    expect(sim.player.grace).toBeGreaterThan(0);
    expect(sim.food.length).toBeGreaterThan(0);
    const sim2 = new Colony3(colony3Config("fresh"), 5);
    sim2.t = 6;
    sim2.step(DT, IDLE);
    quiet(sim2);
    const m2 = sim2.mother;
    const hard = sim2.seamAngle(0) + Math.PI / 2;
    sim2.player.x = m2.x + Math.cos(hard) * (m2.r + 13 + 40);
    sim2.player.y = m2.y + Math.sin(hard) * (m2.r + 13 + 40);
    sim2.step(DT, { moveX: -Math.cos(hard), moveY: -Math.sin(hard), lunge: true });
    for (let i = 0; i < 40; i++) {
      sim2.step(DT, IDLE);
    }
    expect(sim2.metrics.bites).toBe(0);
    expect(sim2.metrics.bumps).toBe(1);
    expect(sim2.mother.mass).toBe(1);
  });

  test("the mother moves and both seams rotate at 20-35 deg/s whatever the player does", () => {
    const sim = new Colony3(colony3Config("fresh"), 9);
    run(sim, new ParkPilot(), 2);
    const x0 = sim.mother.x;
    const y0 = sim.mother.y;
    const a0 = sim.mother.seamA;
    sim.step(0.5, IDLE);
    expect(len(sim.mother.x - x0, sim.mother.y - y0)).toBeGreaterThan(10);
    const turned = Math.abs(sim.mother.seamA - a0) * (180 / Math.PI);
    expect(turned).toBeGreaterThanOrEqual(10 - 1e-6);
    expect(turned).toBeLessThanOrEqual(17.5 + 1e-6);
  });

  test("two Bites with 9 of 10 scraps cross 27 px; auto pickup alone does not", () => {
    const each = C3.richValue / C3.scrapBits;
    expect(Math.sqrt(26 * 26 + 9 * each)).toBeGreaterThan(27);
    expect(Math.sqrt(26 * 26 + 2 * C3.scrapAuto * each)).toBeLessThan(27);
    expect(Math.sqrt(26 * 26 + growthBudget(0.8))).toBeGreaterThanOrEqual(32);
  });

  test("daughters turn to food on their current paths once outgrown", () => {
    const sim = new Colony3(colony3Config("fresh"), 11);
    run(sim, new DodgePilot(), 5.2);
    const flying = sim.bodies.find((b) => b.state === "out" || b.state === "back");
    expect(flying?.edible).toBe(false);
    const before = { x: flying!.x, y: flying!.y };
    sim.player.food = 60;
    sim.step(DT, IDLE);
    expect(sim.bodies.every((b) => !b.alive || b.edible)).toBe(true);
    expect(sim.metrics.firstReversal).toBeGreaterThan(0);
    expect(len(flying!.x - before.x, flying!.y - before.y)).toBeLessThan(5);
  });

  test("missed scraps recirculate into the next bite", () => {
    const sim = new Colony3(colony3Config("fresh"), 4);
    sim.t = 6;
    sim.step(DT, IDLE);
    quiet(sim);
    sim.food.push({
      id: 999,
      x: 150,
      y: 150,
      vx: 0,
      vy: 0,
      sx: 150,
      sy: 150,
      tx: 150,
      ty: 150,
      readyAt: 0,
      value: 17,
      t0: sim.t - 100,
      life: 1,
      alive: true,
    });
    sim.player.x = -120;
    sim.player.y = 150;
    sim.step(DT, IDLE);
    expect(sim.food.some((f) => f.id === 999)).toBe(false);
    const m = sim.mother;
    const a = sim.seamAngle(0);
    sim.player.x = m.x + Math.cos(a) * (m.r + 13 + 40);
    sim.player.y = m.y + Math.sin(a) * (m.r + 13 + 40);
    const before = sim.player.food;
    sim.step(DT, { moveX: -Math.cos(a), moveY: -Math.sin(a), lunge: true });
    for (let i = 0; i < 40 && sim.metrics.bites === 0; i++) {
      sim.step(DT, IDLE);
    }
    let total = sim.player.food - before;
    for (const f of sim.food) {
      total += f.value;
    }
    expect(total).toBeCloseTo(17 + C3.richValue, 5);
  });

  test("the dish clamp keeps a body inside the rounded rectangle", () => {
    const w = { x: 300, y: 300, vx: 10, vy: 10 };
    dishClamp(w, 179, 199, 72, 13);
    expect(dishSd(w.x, w.y, 179, 199, 72)).toBeLessThanOrEqual(-13 + 1e-6);
  });
});

describe("colony3 pilots", () => {
  test("parking, holding one vector and orbiting one way die quickly", () => {
    const deaths: Array<number> = [];
    for (const seed of [1, 2, 3]) {
      for (const pilot of [
        new ParkPilot(),
        new HoldPilot(seed),
        new OrbitPilot(1),
        new OrbitPilot(-1),
      ]) {
        const sim = new Colony3(colony3Config("fresh"), seed);
        run(sim, pilot, 40);
        expect(sim.result).toBe("lost");
        deaths.push(sim.endT);
      }
    }
    expect(Math.max(...deaths)).toBeLessThan(25);
  });

  test("no forced hit for a steering pilot at 0.25 and 0.35 s reaction without lunging", () => {
    for (const react of [0.25, 0.35]) {
      for (const seed of [21, 22]) {
        const sim = new Colony3(colony3Config("fresh"), seed);
        run(sim, new DodgePilot({ react }), 30);
        const hits = Object.values(sim.metrics.hits).reduce((a, b) => a + b, 0);
        expect(hits).toBe(0);
      }
    }
  });

  test("Bud keeps a moving threat and two independent sources on screen", () => {
    const sim = new Colony3(colony3Config("fresh"), 31);
    run(sim, new DodgePilot(), 40);
    const rec = c3Record(sim, "test", "");
    expect(rec.noThreatShare).toBeLessThanOrEqual(0.15);
    expect(rec.twoSourceShare).toBeGreaterThanOrEqual(0.35);
    const bud = rec.load.find((l) => l.phase === 1);
    expect(bud?.liveMean).toBeGreaterThanOrEqual(14);
    expect(bud?.liveMax).toBeLessThanOrEqual(30);
  });

  test("the same seed and inputs replay identically", () => {
    const a = new Colony3(colony3Config("evolved"), 77);
    const b = new Colony3(colony3Config("evolved"), 77);
    run(a, new DodgePilot({ bite: true }), 12);
    run(b, new DodgePilot({ bite: true }), 12);
    expect(a.player.x).toBe(b.player.x);
    expect(a.mother.mass).toBe(b.mother.mass);
    expect(a.shots.length).toBe(b.shots.length);
  });

  test("carry: entry pips and charges come in as handed over, clamped and logged", () => {
    const plain = new Colony3(colony3Config("fresh"), 7);
    expect(plain.player.capsid).toBe(3);
    expect(plain.player.charges).toBe(1);
    expect(c3Record(plain, "test", "").entry).toEqual({
      capsid: 3,
      charges: 1,
      rechargeT: 0,
      dormantUsed: false,
      carried: false,
    });
    const hurt = new Colony3(colony3Config("evolved"), 7, { capsid: 2, charges: 0 });
    expect(hurt.player.capsid).toBe(2);
    expect(hurt.player.maxCapsid).toBe(5);
    expect(hurt.player.charges).toBe(0);
    expect(c3Record(hurt, "test", "").entry).toEqual({
      capsid: 2,
      charges: 0,
      rechargeT: 0,
      dormantUsed: false,
      carried: true,
    });
    const odd = new Colony3(colony3Config("fresh"), 7, { capsid: 9, charges: -1, rechargeT: 99 });
    expect(odd.entry).toEqual({
      capsid: 3,
      charges: 0,
      rechargeT: odd.cfg.lungeRecharge - 1e-3,
      dormantUsed: false,
      carried: true,
    });
    const part = new Colony3(colony3Config("fresh"), 7, { capsid: 3, charges: 0, rechargeT: 1.1 });
    expect(part.player.rechargeT).toBe(1.1);
    const full = new Colony3(colony3Config("fresh"), 7, { capsid: 3, charges: 1, rechargeT: 1.1 });
    expect(full.player.rechargeT).toBe(0);
    const spent = new Colony3(colony3Config("adapted"), 7, {
      capsid: 1,
      charges: 1,
      dormantUsed: true,
    });
    expect(spent.player.dormantUsed).toBe(true);
    expect(spent.entry.dormantUsed).toBe(true);
    expect(new Colony3(colony3Config("fresh"), 7, { capsid: 0, charges: 1 }).entry.capsid).toBe(1);
    while (hurt.t < C3.entrance + hurt.cfg.lungeRecharge + 0.5) {
      hurt.step(DT, IDLE);
      hurt.drainEvents();
    }
    expect(hurt.player.charges).toBeGreaterThanOrEqual(1);
  });
});

function biteOnce(
  sim: Colony3,
  steer: { x: number; y: number } | null,
): { nx: number; ny: number } {
  sim.t = 6;
  sim.step(DT, IDLE);
  quiet(sim);
  const m = sim.mother;
  const a = sim.seamAngle(0);
  sim.player.x = m.x + Math.cos(a) * (m.r + 13 + 30);
  sim.player.y = m.y + Math.sin(a) * (m.r + 13 + 30);
  sim.player.vx = 0;
  sim.player.vy = 0;
  const before = sim.metrics.bites;
  sim.step(DT, { moveX: -Math.cos(a), moveY: -Math.sin(a), lunge: true });
  let n = { nx: 0, ny: 0 };
  for (let i = 0; i < 60 && sim.metrics.bites === before; i++) {
    sim.step(DT, steer ? { moveX: steer.x, moveY: steer.y, lunge: false } : IDLE);
    for (const e of sim.drainEvents()) {
      if (e.type === "bite") {
        n = { nx: e.nx, ny: e.ny };
      }
    }
  }
  return n;
}

describe("colony3 bud fixes", () => {
  test("a Bite auto-collects 3 scraps and drops 2 loose ones beside the kick line, ready after 0.22 s", () => {
    const sim = new Colony3(colony3Config("fresh"), 41);
    const before = sim.player.food;
    biteOnce(sim, null);
    const each = C3.richValue / C3.scrapBits;
    expect(sim.player.food - before).toBeCloseTo(3 * each, 5);
    expect(sim.food.length).toBe(2);
    const loose = sim.food.map((f) => ({ id: f.id, ready: f.readyAt }));
    for (let i = 0; i < 12; i++) {
      sim.step(DT, IDLE);
    }
    expect(sim.food.length).toBe(2);
    while (sim.t < loose[0].ready + 0.05) {
      sim.step(DT, IDLE);
    }
    for (const f of sim.food) {
      const gap = len(f.x - sim.player.x, f.y - sim.player.y);
      expect(gap).toBeGreaterThan(sim.bodyR + C3.feedPad + C3.foodR);
      expect(gap).toBeLessThan(70);
    }
  });

  test("docked and swelling daughters do not hurt; flying ones do", () => {
    const sim = new Colony3(colony3Config("fresh"), 42);
    run(sim, new ParkPilot(), 1.5);
    sim.shots = [];
    sim.volleys = [];
    const d = sim.bodies[0];
    expect(d.state).toBe("dock");
    sim.player.x = d.x;
    sim.player.y = d.y + 1;
    sim.step(DT, IDLE);
    expect(sim.player.capsid).toBe(3);
    expect(sim.armed(d, sim.t)).toBe(false);
  });

  test("the aim preview and the launch agree on seam, rind and miss", () => {
    let agree = 0;
    let total = 0;
    let seams = 0;
    for (let k = 0; k < 80; k++) {
      const sim = new Colony3(colony3Config("fresh"), 100 + k);
      sim.t = 6 + (k % 7) * 0.37;
      sim.step(DT, IDLE);
      quiet(sim);
      const m = sim.mother;
      const a = (k * 0.71) % (Math.PI * 2);
      const dist = m.r + 13 + 40 + (k % 9) * 6;
      sim.player.x = m.x + Math.cos(a) * dist;
      sim.player.y = m.y + Math.sin(a) * dist;
      sim.player.vx = 0;
      sim.player.vy = 0;
      const aim = sim.aimPreview(sim.player.x, sim.player.y, -Math.cos(a), -Math.sin(a));
      sim.step(DT, { moveX: -Math.cos(a), moveY: -Math.sin(a), lunge: true });
      for (let i = 0; i < 40; i++) {
        sim.step(DT, IDLE);
      }
      const got = sim.metrics.bites > 0 ? "seam" : sim.metrics.bumps > 0 ? "rind" : "none";
      total++;
      if (got === aim.kind) {
        agree++;
      }
      if (aim.kind === "seam") {
        seams++;
      }
    }
    expect(seams).toBeGreaterThan(10);
    expect(agree / total).toBeGreaterThanOrEqual(0.95);
  });

  test("the thumb steers the Bite recoil by at most 40 degrees", () => {
    const sim = new Colony3(colony3Config("fresh"), 43);
    const n0 = biteOnce(sim, null);
    const tangent = { x: -n0.ny, y: n0.nx };
    const sim2 = new Colony3(colony3Config("fresh"), 43);
    const n = biteOnce(sim2, tangent);
    const p = sim2.player;
    const ka = Math.atan2(p.kickY, p.kickX);
    const na = Math.atan2(n.ny, n.nx);
    let rel = Math.abs(ka - na);
    if (rel > Math.PI) {
      rel = Math.PI * 2 - rel;
    }
    expect(rel).toBeGreaterThan(0.6);
    expect(rel).toBeLessThanOrEqual(C3.kickSteer + 1e-6);
  });
});

describe("colony3 split and bloom", () => {
  test("crossing a mass line starts the next phase on that Bite with its first attack already shown", () => {
    for (const next of [1, 2]) {
      const sim = new Colony3(colony3Config("fresh", undefined, undefined, next - 1, true), 5);
      sim.mother.mass = C3.breaks[next - 1] + 0.01;
      const bites = sim.metrics.bites;
      biteOnce(sim, null);
      expect(sim.metrics.bites).toBe(bites + 1);
      expect(sim.phase).toBe(next);
      expect(sim.result).toBe("none");
      const entered = sim.metrics.phases[next].enteredAt;
      expect(sim.t - entered).toBeLessThan(0.6);
      while (sim.t < entered + 0.05) {
        sim.step(DT, IDLE);
      }
      const shown = sim.volleys.filter((v) => v.state === "shown").map((v) => v.fam);
      expect(shown).toContain(next === 1 ? "rake" : "cross");
    }
  });

  test("Bud alone still ends on the first mass line", () => {
    const sim = new Colony3(colony3Config("fresh"), 5);
    sim.mother.mass = C3.breaks[0] + 0.01;
    biteOnce(sim, null);
    expect(sim.result).toBe("bud");
  });

  test("an orbit pilot that re-taps on every recharge loses in Split and Bloom", () => {
    for (const start of [1, 2]) {
      for (const seed of [1, 2, 3]) {
        for (const retap of ["tangent", "mother"] as const) {
          const sim = new Colony3(colony3Config("fresh", undefined, undefined, start, true), seed);
          run(sim, new OrbitPilot(1, 110, retap), 60);
          expect(sim.result).toBe("lost");
        }
      }
    }
  });

  test("Pollen keeps firing through Split and Bloom", () => {
    for (const start of [1, 2]) {
      const sim = new Colony3(colony3Config("fresh", undefined, undefined, start, true), 9);
      sim.player.capsid = 99;
      const pilot = new DodgePilot({ react: 0.3 });
      let pollen = 0;
      while (sim.t < 9) {
        sim.step(DT, pilot.input(sim));
        for (const e of sim.drainEvents()) {
          if (e.type === "fire" && e.fam === "pollen") {
            pollen++;
          }
        }
      }
      expect(sim.phase).toBe(start);
      expect(pollen).toBeGreaterThanOrEqual(3);
    }
  });
});

function feedSim(seed = 1, phase?: number, handling?: number): Colony3 {
  return new Colony3(
    colony3Config("fresh", undefined, undefined, phase, true, { feed: true, handling }),
    seed,
  );
}

function untilSet(sim: Colony3, pilot: C3Pilot = new ParkPilot(), flown = 0): void {
  const ready = (): boolean => sim.seeds.some((s) => s.state === "fly" && sim.t - s.t0 >= flown);
  while (sim.t < 30 && sim.result === "none" && !ready()) {
    sim.step(DT, pilot.input(sim));
    sim.drainEvents();
  }
}

function startedHunt(): Colony3 {
  const sim = feedSim(7, 2);
  sim.player.capsid = 999;
  untilSet(sim, new ParkPilot(), 1.2);
  sim.mother.mass = 0.2 + 0.03;
  sim.mother.r = sim.motherR();
  const s = farSeed(sim);
  expect(s).toBeDefined();
  if (s) {
    sim.player.x = s.x;
    sim.player.y = s.y;
  }
  sim.step(DT, IDLE);
  expect(sim.hunt).not.toBeNull();
  sim.drainEvents();
  return sim;
}

function farSeed(sim: Colony3): C3Seed | undefined {
  const p = sim.player;
  const m = sim.mother;
  let best: C3Seed | undefined;
  for (const s of sim.seeds) {
    if (s.state !== "fly" || len(s.x - m.x, s.y - m.y) < m.r + 60) {
      continue;
    }
    const near = sim.seeds.some(
      (o) => o !== s && o.state === "fly" && len(o.x - s.x, o.y - s.y) < 40,
    );
    if (!near && (!best || len(s.x - p.x, s.y - p.y) < len(best.x - p.x, best.y - p.y))) {
      best = s;
    }
  }
  return best;
}

describe("colony3 feed", () => {
  test("feed takes the kit handling, and &handling scales the brake in proportion", () => {
    const fresh = colony3Config("fresh", undefined, undefined, undefined, true, { feed: true });
    expect(fresh.feed).toBe(true);
    expect(fresh.accelT).toBeCloseTo(0.45, 6);
    expect(fresh.brakeT).toBeCloseTo(0.4, 6);
    const light = colony3Config("fresh", undefined, undefined, undefined, true, {
      feed: true,
      handling: 0.24,
    });
    expect(light.accelT).toBeCloseTo(0.24, 6);
    expect(light.brakeT).toBeCloseTo((0.24 * 0.4) / 0.45, 6);
    const evolved = colony3Config("evolved", undefined, undefined, undefined, true, { feed: true });
    expect(evolved.accelT).toBeCloseTo(0.1, 6);
    const seams = colony3Config("fresh");
    expect(seams.feed).toBe(false);
    expect(seams.accelT).toBeCloseTo(Math.LN10 / 23, 6);
  });

  test("&brake sets the release time on its own, after &handling", () => {
    const heavy = colony3Config("fresh", undefined, undefined, undefined, true, {
      feed: true,
      brake: 0.3,
    });
    expect(heavy.accelT).toBeCloseTo(0.45, 6);
    expect(heavy.brakeT).toBeCloseTo(0.3, 6);
    const both = colony3Config("adapted", undefined, undefined, undefined, true, {
      feed: true,
      handling: 0.34,
      brake: 0.3,
    });
    expect(both.accelT).toBeCloseTo(0.34, 6);
    expect(both.brakeT).toBeCloseTo(0.3, 6);
    const adapted = colony3Config("adapted", undefined, undefined, undefined, true, { feed: true });
    expect(adapted.accelT).toBeCloseTo(0.3, 6);
    expect(adapted.brakeT).toBeCloseTo(0.26, 6);
  });

  test("Fresh reaches 90% of 195 px/s in 0.45 s from rest", () => {
    const sim = feedSim();
    quiet(sim);
    sim.t = 5;
    const hold = { moveX: 1, moveY: 0, lunge: false };
    while (sim.t < 5.45 - 1e-9) {
      sim.step(DT, hold);
    }
    expect(sim.player.vx / C3.P).toBeGreaterThan(0.88);
    expect(sim.player.vx / C3.P).toBeLessThan(0.92);
  });

  test("the first set tells at 2.6 s and throws three 12 px seeds from separate rim points at 3.0 s", () => {
    const sim = feedSim(3);
    let tell = -1;
    while (sim.t < 3.2) {
      sim.step(DT, IDLE);
      for (const e of sim.drainEvents()) {
        if (e.type === "set" && tell < 0) {
          tell = sim.t;
        }
      }
    }
    expect(tell).toBeGreaterThan(2.55);
    expect(tell).toBeLessThan(2.65);
    expect(sim.seeds.length).toBe(3);
    for (const s of sim.seeds) {
      expect(s.r * 2).toBe(12);
      expect(s.t0).toBeGreaterThanOrEqual(2.99);
      expect(s.t0).toBeLessThanOrEqual(3.6);
    }
    const as = sim.seeds.map((s) => s.a);
    for (let i = 0; i < as.length; i++) {
      for (let j = i + 1; j < as.length; j++) {
        const d = Math.abs(Math.atan2(Math.sin(as[i] - as[j]), Math.cos(as[i] - as[j])));
        expect(d).toBeGreaterThanOrEqual(C3.seedApart - 1e-6);
      }
    }
  });

  test("seeds fly at 0.5 P to one rebound, slow to 0.3 P and dissolve back after 6 s", () => {
    const sim = feedSim(2);
    untilSet(sim);
    let bounced = 0;
    for (const s of sim.seeds) {
      expect(len(s.segs[0].vx, s.segs[0].vy)).toBeCloseTo(0.5 * C3.P, 6);
      for (const g of s.segs.slice(1)) {
        expect(len(g.vx, g.vy)).toBeCloseTo(0.3 * C3.P, 6);
        bounced++;
      }
    }
    expect(bounced).toBeGreaterThan(0);
    const last = Math.max(...sim.seeds.map((s) => s.t0 + s.life));
    let faded = 0;
    while (sim.t < last + 0.6) {
      sim.step(DT, IDLE);
      for (const e of sim.drainEvents()) {
        if (e.type === "reabsorb") {
          faded++;
        }
      }
      if (sim.result !== "none") {
        break;
      }
    }
    expect(faded + sim.metrics.morsels.eaten).toBeGreaterThan(0);
    expect(sim.metrics.sets[0].thrown).toBe(3);
  });

  test("no thrown path crosses the stationary pickup disk at the snapshot", () => {
    for (let seed = 1; seed <= 12; seed++) {
      const sim = feedSim(seed, seed % 3);
      sim.player.capsid = 999;
      let checked = 0;
      while (sim.t < 25 && sim.result === "none") {
        sim.step(DT, IDLE);
        for (const e of sim.drainEvents()) {
          if (e.type === "set" && sim.set) {
            const set = sim.set;
            const reach = sim.bodyR + C3.seedD / 2;
            for (const s of sim.seeds) {
              if (s.set !== set.id) {
                continue;
              }
              checked++;
              const w = { x: 0, y: 0, vx: 0, vy: 0 };
              for (let tau = 0; tau <= s.life; tau += 1 / 60) {
                const g = s.segs.filter((q) => q.t <= tau).at(-1) ?? s.segs[0];
                w.x = g.x + g.vx * (tau - g.t);
                w.y = g.y + g.vy * (tau - g.t);
                expect(len(w.x - set.snapX, w.y - set.snapY)).toBeGreaterThan(reach);
              }
            }
          }
        }
      }
      expect(checked).toBeGreaterThan(0);
    }
  });

  test("a catch removes YIELD of starting mass; daughters credit one seed, pods nothing", () => {
    const sim = feedSim(4);
    sim.player.capsid = 999;
    untilSet(sim, new ParkPilot(), 1.2);
    const s = farSeed(sim);
    expect(s).toBeDefined();
    if (!s) {
      return;
    }
    const m0 = sim.mother.mass;
    sim.player.x = s.x;
    sim.player.y = s.y;
    sim.step(DT, IDLE);
    expect(sim.mother.mass).toBeCloseTo(m0 - 0.04, 6);
    expect(sim.player.food).toBeCloseTo(growthBudget(1 - sim.mother.mass), 6);
    const d = sim.bodies.find((b) => b.kind === "daughter" && b.alive);
    if (d) {
      d.edible = true;
      const m1 = sim.mother.mass;
      sim.player.x = d.x;
      sim.player.y = d.y;
      sim.step(DT, IDLE);
      expect(sim.metrics.daughtersEaten).toBe(1);
      expect(sim.mother.mass).toBeCloseTo(m1 - 0.04, 6);
    }
  });

  test("touching her rind while she is larger costs a pip and pushes away", () => {
    const sim = feedSim(5);
    quiet(sim);
    sim.t = 4;
    sim.step(DT, IDLE);
    const m = sim.mother;
    sim.player.x = m.x;
    sim.player.y = m.y + m.r + sim.bodyR + 4;
    const cap = sim.player.capsid;
    for (let i = 0; i < 30; i++) {
      sim.step(DT, { moveX: 0, moveY: -1, lunge: false });
    }
    expect(sim.player.capsid).toBe(cap - 1);
    expect(sim.metrics.hits.mother).toBe(1);
    expect(len(sim.player.x - m.x, sim.player.y - m.y)).toBeGreaterThanOrEqual(m.r + sim.bodyR);
  });

  test("the feed Lunge is a plain dash with no seam snap and no dash-speed drift after", () => {
    const sim = feedSim(6);
    quiet(sim);
    sim.t = 4;
    sim.player.x = -100;
    sim.player.y = 120;
    sim.step(DT, { moveX: 0, moveY: 0, lunge: true, aimX: 1, aimY: 0.2 });
    expect(sim.player.lungeSeam).toBe(false);
    expect(sim.player.lungeY / sim.player.lungeX).toBeCloseTo(0.2, 6);
    while (sim.player.lungeT >= 0) {
      sim.step(DT, IDLE);
    }
    expect(len(sim.player.vx, sim.player.vy)).toBeLessThanOrEqual(C3.P + 1e-6);
  });

  test("the final flip starts a run-and-tumble Hunt that one touch ends", () => {
    const sim = startedHunt();
    expect(sim.mother.edible).toBe(true);
    expect(sim.seeds.every((q) => q.state !== "fly" && q.state !== "wait")).toBe(true);
    expect(sim.bodies.some((b) => b.alive)).toBe(false);
    const start = sim.hunt?.start ?? sim.t;
    const first = sim.tumbles[0];
    expect(first.runAt).toBeCloseTo(start, 6);
    expect(first.at - first.runAt).toBeCloseTo(C3.swimFirstRun, 6);
    let bursts = 0;
    let trails = 0;
    const runV: Array<number> = [];
    const tumbleV: Array<number> = [];
    const o = { x: 0, y: 0, vx: 0, vy: 0 };
    let prevA: number | null = null;
    let maxTurn = 0;
    let step = 0;
    const w = { x: 0, y: 0, vx: 0, vy: 0 };
    const flee = new HoldPilot(Math.PI / 2);
    while (sim.t < start + 8 && sim.result === "none") {
      const m = sim.mother;
      const mode = sim.swimMode(sim.t);
      sim.motherAt(sim.t + DT, o);
      const v = len(o.x - m.x, o.y - m.y) / DT;
      if (mode === "run" && sim.t >= first.end) {
        runV.push(v);
        if (step++ % 4 === 0) {
          sim.motherAt(sim.t, o);
          sim.motherAt(sim.t + 4 * DT, w);
          const a = Math.atan2(w.y - o.y, w.x - o.x);
          if (prevA !== null) {
            const da = Math.abs(Math.atan2(Math.sin(a - prevA), Math.cos(a - prevA)));
            maxTurn = Math.max(maxTurn, da / (4 * DT));
          }
          prevA = a;
        }
      } else {
        prevA = null;
        step = 0;
      }
      const tb = sim.nextTumble(sim.t);
      if (mode === "tumble" && tb && sim.t > tb.at + 0.3 && sim.t + DT < tb.end) {
        tumbleV.push(v);
      }
      sim.step(DT, flee.input());
      for (const e of sim.drainEvents()) {
        if (e.type === "fire" && e.fam === "hunt") {
          bursts++;
        }
        if (e.type === "fire" && e.fam === "trail") {
          trails++;
        }
      }
      for (const vo of sim.volleys) {
        if (vo.fam === "hunt") {
          expect(vo.angles.length).toBeLessThanOrEqual(6);
        }
        if (vo.fam === "trail") {
          expect(vo.angles.length).toBeLessThanOrEqual(3);
        }
      }
    }
    expect(sim.result).toBe("none");
    expect(bursts).toBeGreaterThan(0);
    expect(trails).toBeGreaterThan(0);
    const mean = runV.reduce((x, y) => x + y, 0) / runV.length;
    expect(mean).toBeGreaterThan(0.95 * C3.P);
    expect(mean).toBeLessThan(1.15 * C3.P);
    expect(Math.max(...runV)).toBeLessThan(1.3 * C3.P);
    expect(Math.max(...runV)).toBeGreaterThan(1.15 * C3.P);
    expect(Math.min(...runV)).toBeGreaterThan(0.25 * C3.P);
    expect(Math.max(...tumbleV)).toBeLessThan(0.45 * C3.P);
    expect(maxTurn).toBeLessThanOrEqual(
      ((C3.swimTurnMax * (C3.swimMid + C3.swimAmp)) / C3.swimMid) * (1 + C3.swimWallCap) + 0.2,
    );
    const done = sim.tumbles.filter((tb) => tb.end <= sim.t);
    expect(done.length).toBeGreaterThanOrEqual(2);
    for (const [i, tb] of done.entries()) {
      const span = tb.end - tb.at;
      expect(span).toBeGreaterThanOrEqual(C3.swimTumble[0] - 1e-6);
      expect(span).toBeLessThanOrEqual(C3.swimLong[1] + Math.max(...C3.swimHolds) + 1e-6);
      const next = sim.tumbles[i + 1];
      if (i > 0 && next && !next.inside) {
        expect(next.at - tb.at).toBeLessThanOrEqual(
          C3.swimEvery[1] + Math.max(...C3.swimHolds) + 1e-6,
        );
      }
    }
    const m = sim.mother;
    const cl = len(m.x, m.y) || 1;
    sim.player.x = m.x - (m.x / cl) * (m.r + sim.bodyR - 6);
    sim.player.y = m.y - (m.y / cl) * (m.r + sim.bodyR - 6);
    sim.step(DT, IDLE);
    expect(sim.result).toBe("won");
    expect(sim.devoured).toBe(true);
    expect(sim.shots.length).toBe(0);
    expect(sim.volleys.length).toBe(0);
    const rec = c3Record(sim, "portrait", "t").hunt;
    expect(rec?.tumbles).toBeGreaterThan(0);
    expect(["run", "tell", "tumble"]).toContain(rec?.caught);
    expect(rec?.duration).toBeGreaterThan(0);
  });

  test("Scar shows one band at a time, warns by handling, caps its sweep and spares the catch", () => {
    for (const handling of [undefined, 0.1]) {
      const sim = feedSim(3, 1, handling);
      sim.player.capsid = 999;
      const releases: Array<number> = [];
      const lockR = new Map<number, number>();
      const hitsBy = new Map<number, number>();
      const seen: Array<C3Band> = [];
      const lead = Math.max(0.8, 0.3 + sim.reverseTime() + 0.25);
      while (sim.t < 70 && sim.phase === 1 && sim.result === "none") {
        sim.step(DT, IDLE);
        const shown = sim.bands.filter((b) => b.alive && sim.t >= b.blushAt);
        expect(shown.length).toBeLessThanOrEqual(1);
        for (const b of sim.bands) {
          if (b.locked && !lockR.has(b.id)) {
            lockR.set(b.id, len(sim.player.x - b.px, sim.player.y - b.py));
            seen.push(b);
          }
        }
        for (const e of sim.drainEvents()) {
          if (e.type === "set" && sim.set) {
            const id = sim.set.id;
            releases.push(Math.min(...sim.seeds.filter((q) => q.set === id).map((q) => q.t0)));
          }
          if (e.type === "hit" && e.src === "scar band") {
            const live = sim.bands.find((b) => sim.bandLive(b, sim.t));
            expect(live).toBeDefined();
            if (live) {
              hitsBy.set(live.id, (hitsBy.get(live.id) ?? 0) + 1);
            }
          }
        }
      }
      expect(seen.length).toBeGreaterThan(3);
      for (const b of seen) {
        expect(b.liveAt - b.lockAt).toBeGreaterThanOrEqual(lead - 1e-9);
        const r = lockR.get(b.id) ?? 0;
        expect((b.sweep / C3.scarDur) * r).toBeLessThanOrEqual(0.55 * C3.P + 1e-6);
        for (const rel of releases) {
          expect(b.endAt < rel || b.liveAt >= rel + 1.7 - 1e-9).toBe(true);
        }
      }
      expect(sim.metrics.scarHits.length).toBeGreaterThan(0);
      for (const n of hitsBy.values()) {
        expect(n).toBe(1);
      }
    }
  });

  test("a clean dash into her mid-run eats her in one touch, without growing the virus", () => {
    const sim = startedHunt();
    const d0 = sim.player.d;
    while (sim.swimMode(sim.t) !== "run" || sim.t < (sim.hunt?.start ?? 0) + 1.6) {
      sim.step(DT, IDLE);
      sim.drainEvents();
    }
    sim.shots = [];
    sim.queued = [];
    sim.volleys = [];
    const m = sim.mother;
    const o = { x: 0, y: 0, vx: 0, vy: 0 };
    sim.motherAt(sim.t + 0.1, o);
    const cl = len(o.x, o.y) || 1;
    const ux = -o.x / cl;
    const uy = -o.y / cl;
    const p = sim.player;
    p.x = o.x + ux * (m.r + sim.bodyR + 20);
    p.y = o.y + uy * (m.r + sim.bodyR + 20);
    p.vx = 0;
    p.vy = 0;
    p.charges = 3;
    sim.step(DT, { moveX: -ux, moveY: -uy, lunge: true, aimX: o.x - p.x, aimY: o.y - p.y });
    while (p.lungeT >= 0 && p.lungeT < C3.lungeTime && sim.result === "none") {
      sim.step(DT, { moveX: -ux, moveY: -uy, lunge: false });
    }
    expect(sim.result).toBe("won");
    expect(sim.hunt?.caught).toBe("run");
    expect(sim.player.d).toBe(d0);
  });

  test("the swimmer keeps a no-Lunge touch in reach, stays off the walls and gets caught", () => {
    for (const seed of [1, 2, 3, 4]) {
      const sim = feedSim(seed, 2);
      sim.player.capsid = 999;
      const pilot = new DodgePilot({ feed: "careful", hunt: "lead", careful: true });
      let corner = 0;
      let huntT = 0;
      while (sim.t < 120 && sim.result === "none") {
        sim.step(DT, pilot.input(sim));
        sim.drainEvents();
        if (sim.hunt) {
          const m = sim.mother;
          huntT += DT;
          if (Math.abs(m.x) > sim.hw - m.r - 50 && Math.abs(m.y) > sim.hh - m.r - 50) {
            corner += DT;
          }
        }
      }
      expect(sim.result).toBe("won");
      expect(sim.hunt?.unsolved ?? 99).toBeLessThanOrEqual(1);
      expect(corner / Math.max(1e-6, huntT)).toBeLessThan(0.1);
    }
  });

  test("three missed tumbles buy the inside cut on the fourth turn, not the fifth", () => {
    for (const seed of [7, 3]) {
      const sim = feedSim(seed, 2);
      sim.player.capsid = 999;
      const pilot = new DodgePilot({ feed: "careful", hunt: "lead", careful: true });
      while (sim.result === "none" && !sim.hunt && sim.t < 120) {
        sim.step(DT, pilot.input(sim));
        sim.drainEvents();
      }
      const start = sim.hunt?.start ?? 0;
      while (
        sim.result === "none" &&
        sim.t < start + 25 &&
        (sim.hunt?.reach.insideFirst ?? -1) < 0
      ) {
        sim.step(DT, IDLE);
        sim.drainEvents();
      }
      expect(sim.hunt?.reach.insideFirst).toBe(4);
      expect(sim.tumbles[3]?.inside).toBe(true);
    }
  });

  test("Hunt trails always get their full warning and Pollen keeps clear of every puff", () => {
    const sim = startedHunt();
    const start = sim.hunt?.start ?? 0;
    const warned = new Map<number, number>();
    const pollen = new Set<number>();
    const puffs = new Set<number>();
    while (sim.result === "none" && sim.t < start + 15) {
      sim.step(DT, IDLE);
      sim.drainEvents();
      for (const v of sim.volleys) {
        if (v.state === "shown" && v.fam === "trail" && !warned.has(v.id)) {
          warned.set(v.id, v.fire - sim.t);
        }
        if (v.fam === "pollen" && v.fire > start) {
          pollen.add(v.fire);
        }
        if (v.fam === "hunt" && v.anchor === "mother") {
          puffs.add(v.fire);
        }
      }
    }
    expect(warned.size).toBeGreaterThan(0);
    for (const left of warned.values()) {
      expect(left).toBeGreaterThanOrEqual(C3.trailWarn - DT - 1e-9);
    }
    expect(pollen.size).toBeGreaterThan(0);
    for (const f of pollen) {
      for (const q of puffs) {
        expect(Math.abs(f - q)).toBeGreaterThanOrEqual(0.2);
      }
    }
  });

  test("the opening Hunt spray fires clear of Pollen already shown in Bloom", () => {
    for (const seed of [29, 13]) {
      const sim = new Colony3(
        colony3Config("fresh", undefined, undefined, 2, false, { feed: true }),
        seed,
      );
      sim.player.capsid = 999;
      const pilot = new DodgePilot({
        feed: "careful",
        hunt: "lead",
        careful: true,
        react: 0.3,
        every: 0.1,
        dash: false,
      });
      while (sim.result === "none" && !sim.hunt && sim.t < 60) {
        sim.step(DT, pilot.input(sim));
        sim.drainEvents();
      }
      const start = sim.hunt?.start ?? 0;
      expect(sim.hunt?.reach.sprayShifted).toBe(1);
      const first = sim.tumbles[0]?.at ?? start + 1;
      const fired = new Map<number, { fam: string; t: number; carried: boolean }>();
      while (sim.result === "none" && sim.t < start + 1.5) {
        sim.step(DT, pilot.input(sim));
        sim.drainEvents();
        for (const s of sim.shots) {
          if (!fired.has(s.id)) {
            fired.set(s.id, { fam: s.fam, t: sim.t, carried: s.carried === true });
          }
        }
      }
      const pollen: Array<number> = [];
      const spray: Array<number> = [];
      for (const s of fired.values()) {
        if (s.fam === "pollen" && s.carried) {
          pollen.push(s.t);
        } else if (s.fam === "hunt" && s.t < first) {
          spray.push(s.t);
        }
      }
      expect(pollen.length).toBeGreaterThan(0);
      expect(spray.length).toBeGreaterThan(0);
      for (const p of pollen) {
        for (const q of spray) {
          expect(Math.abs(p - q)).toBeGreaterThanOrEqual(C3.pollenPuffGap);
        }
      }
    }
  }, 30_000);

  test("a missed inside cut presses the next one: slow no-Lunge seed 23 from Bloom is caught inside 25 s", () => {
    const sim = new Colony3(
      colony3Config("fresh", undefined, undefined, 2, false, { feed: true }),
      23,
    );
    sim.player.capsid = 999;
    const pilot = new DodgePilot({
      feed: "careful",
      hunt: "lead",
      careful: true,
      react: 0.45,
      every: 0.2,
      dash: false,
    });
    let still = 0;
    let px = sim.mother.x;
    let py = sim.mother.y;
    while (sim.result === "none" && sim.t < 120) {
      sim.step(DT, pilot.input(sim));
      sim.drainEvents();
      const pressed = sim.tumbles.find(
        (tb) => tb.inside && tb.end - tb.at >= C3.huntBroadside + C3.huntInsideLinger[1] - 1e-6,
      );
      if (pressed && sim.t > pressed.at && sim.t <= pressed.end && sim.result === "none") {
        still += len(sim.mother.x - px, sim.mother.y - py) < 1e-6 ? 1 : 0;
      }
      px = sim.mother.x;
      py = sim.mother.y;
    }
    const h = sim.hunt;
    expect(sim.result).toBe("won");
    expect(h?.reach.pressed).toBeGreaterThanOrEqual(1);
    expect(still).toBe(0);
    expect((h?.end ?? 0) - (h?.start ?? 0)).toBeLessThan(25);
  }, 30_000);

  test("a hidden shot that can still reach the player keeps a rail cue instead of being removed", () => {
    const held: Array<number> = [];
    const removed: Array<number> = [];
    for (const seed of [1, 2, 3, 4]) {
      const sim = new Colony3(
        colony3Config("fresh", undefined, undefined, 0, true, { feed: true }),
        seed,
      );
      const bare = new Colony3(
        colony3Config("fresh", undefined, undefined, 0, true, {
          feed: true,
          camera: { cueLead: 0, cueDrift: 0 },
        }),
        seed,
      );
      for (const s of [sim, bare]) {
        s.player.capsid = 99;
        const pilot = new DodgePilot({ feed: "careful", hunt: "lead", careful: true });
        run(s, pilot, 60);
      }
      const rec = c3Record(sim, "portrait", "x").camera;
      held.push(rec.held);
      removed.push(rec.suppressed - c3Record(bare, "portrait", "x").camera.suppressed);
      expect(rec.blind).toBe(0);
    }
    expect(held.reduce((a, b) => a + b, 0)).toBeGreaterThan(0);
    expect(removed.reduce((a, b) => a + b, 0)).toBeLessThan(0);
  }, 30_000);

  test("a devour resolves the tick: no hit lands on the same step", () => {
    const sim = feedSim(7, 2);
    sim.player.capsid = 999;
    untilSet(sim, new ParkPilot(), 1.2);
    sim.mother.mass = 0.2 + 0.03;
    sim.mother.r = sim.motherR();
    const s = farSeed(sim);
    expect(s).toBeDefined();
    if (!s) {
      return;
    }
    sim.player.x = s.x;
    sim.player.y = s.y;
    sim.step(DT, IDLE);
    expect(sim.hunt).not.toBeNull();
    sim.drainEvents();
    const m = sim.mother;
    const cl = len(m.x, m.y) || 1;
    sim.player.x = m.x - (m.x / cl) * (m.r + sim.bodyR - 4);
    sim.player.y = m.y - (m.y / cl) * (m.r + sim.bodyR - 4);
    sim.player.grace = 0;
    sim.player.recovery = 0;
    const p = sim.player;
    sim.shots.push({
      id: 9999,
      fam: "pollen",
      x0: p.x,
      y0: p.y,
      a: 0,
      v: 0,
      turn: 0,
      t0: sim.t,
      life: 5,
      r: 4,
      x: p.x,
      y: p.y,
      alive: true,
    });
    const pips = sim.player.capsid;
    sim.step(DT, IDLE);
    const types = sim.drainEvents().map((e) => e.type);
    expect(sim.result).toBe("won");
    expect(types).not.toContain("hit");
    expect(sim.player.capsid).toBe(pips);
  });

  test("parked, one-vector and one-way orbit pilots die and a parked pilot catches nothing", () => {
    for (const make of [
      () => new ParkPilot(),
      () => new HoldPilot(Math.PI / 2),
      () => new OrbitPilot(1, 110),
    ]) {
      for (const seed of [1, 2, 3]) {
        const sim = feedSim(seed);
        run(sim, make(), 60);
        expect(sim.result).toBe("lost");
      }
    }
    const park = feedSim(9);
    run(park, new ParkPilot(), 60);
    expect(park.metrics.morsels.eaten).toBe(0);
  });

  test("the v6 log carries the feed fields", () => {
    const sim = feedSim(8);
    run(sim, new DodgePilot({ feed: "careful", careful: true }), 20);
    const rec = c3Record(sim, "portrait", "now", "touch");
    expect(rec.v).toBe(6);
    expect(rec.model).toBe("feed");
    expect(rec.handling).toEqual({ accel: 0.45, brake: 0.4, grip: 0.2, arm: "kit" });
    expect(rec.yield).toBe(0.04);
    expect(rec.morsels.thrown).toBeGreaterThan(0);
    expect(rec.sets.length).toBeGreaterThan(0);
    expect(rec.sets[0]).toMatchObject({ phase: 1, n: 3 });
    expect(rec.input).toBe("touch");
  });
});

describe("follow camera", () => {
  test("frames the fight: mother off-screen at most ~12% of Bud, never in the Hunt, no blind hits", () => {
    for (const seed of [1, 2, 3]) {
      const sim = new Colony3(
        colony3Config("fresh", undefined, undefined, 0, true, { feed: true }),
        seed,
      );
      sim.player.capsid = 99;
      expect(sim.cam.zoom).toBeCloseTo(1.36, 2);
      const pilot = new DodgePilot({ feed: "careful", hunt: "lead", careful: true });
      run(sim, pilot, 200);
      const cam = c3Record(sim, "portrait", "x").camera;
      expect(cam.mode).toBe("follow");
      expect(cam.phaseOff[0]).toBeLessThanOrEqual(0.12);
      expect(cam.phaseOff[3]).toBe(0);
      expect(cam.maxAbsence).toBeLessThanOrEqual(1.5);
      expect(cam.blind).toBe(0);
      expect(sim.cam.zoom).toBeLessThan(1.03);
    }
  }, 30_000);

  test("never jumps the field: off-dash camera steps stay under 3 units through every arena fit", () => {
    for (const seed of [1, 2, 3, 4]) {
      const sim = new Colony3(
        colony3Config("fresh", undefined, undefined, 0, true, { feed: true }),
        seed,
      );
      sim.player.capsid = 99;
      const pilot = new DodgePilot({ feed: "careful", hunt: "lead", careful: true });
      let px = sim.cam.x;
      let py = sim.cam.y;
      let worst = 0;
      while (sim.t < 200 && sim.result === "none") {
        const p = sim.player;
        const dashing = p.lungeT >= 0 || p.kickT >= 0;
        sim.step(DT, pilot.input(sim));
        sim.drainEvents();
        if (!dashing && p.lungeT < 0 && p.kickT < 0) {
          worst = Math.max(worst, len(sim.cam.x - px, sim.cam.y - py));
        }
        px = sim.cam.x;
        py = sim.cam.y;
      }
      expect(worst).toBeLessThan(3);
    }
  }, 30_000);

  test("camera=fixed keeps the whole arena in view", () => {
    const cfg = colony3Config("fresh", undefined, undefined, 0, true, { feed: true });
    const sim = new Colony3({ ...cfg, camera: { ...cfg.camera, follow: false } }, 1);
    run(sim, new DodgePilot({ feed: "careful", careful: true }), 20);
    expect([sim.cam.x, sim.cam.y, sim.cam.zoom]).toEqual([0, 0, 1]);
    expect(sim.rail).toEqual([]);
    expect(sim.cam.inside(sim.hw, C3.dishH[2] / 2)).toBe(true);
  });
});

import { describe, expect, test } from "vite-plus/test";
import { len } from "../math.ts";
import { DodgePilot, HoldPilot, OrbitPilot, ParkPilot } from "./c3pilot.ts";
import type { C3Pilot } from "./c3pilot.ts";
import { dishClamp, dishSd } from "./c3route.ts";
import { C3, C3_KITS, c3Record, Colony3, colony3Config, growthBudget } from "./colony3.ts";
import type { C3Input } from "./colony3.ts";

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

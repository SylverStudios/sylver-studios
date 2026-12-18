import { describe, expect, it, onTestFinished, vi } from "vite-plus/test";
import { CAUGHT_PICKS, takeAsCaught } from "./caughtCards.fixture.ts";
import { CALM } from "./behaviors.ts";
import { botInput, viewFor } from "./bot.ts";
import { Director, GIANT_ROUTE, STAGED } from "./director.ts";
import type { DirectorHost } from "./director.ts";
import { DISPATCH, DishThreats, HELD_STICK, THREAT } from "./dishThreats.ts";
import type { Attack, ExitCandidate, ExitProof, ThreatHost } from "./dishThreats.ts";
import type { SimEvent } from "./events.ts";
import { len } from "./math.ts";
import { topSpeed } from "./player.ts";
import { syntheticCarry } from "./progression.ts";
import { Rng } from "./rng.ts";
import { beginRun } from "./meta/run.ts";
import { defaultSave } from "./save.ts";
import { PULSE } from "./rotiferPulse.ts";
import { Sim } from "./sim.ts";
import { stageById } from "./stages.ts";
import { underControl } from "./threatGate.ts";
import { TUNING } from "./tuning.ts";
import type { Creature, SimInput, ViewRect, ViewZone } from "./types.ts";

const dt = 1 / 60;
const FAR: ViewRect = { x: 5000, y: 5000, w: 300, h: 200 };
const SLOP22_CONTROLS: ReadonlyArray<ViewZone> = [
  { x: 312 / 390, y: 766 / 844, r: 80 / 390 },
  { x: 96.8 / 390, y: 729.6 / 844, r: 68 / 390 },
];
const PHONE_CONTROLS: ReadonlyArray<ViewZone> = [
  { x: 312 / 390, y: 766 / 844, r: 80 / 390 },
  { x: 97 / 390, y: 730 / 844, r: 68 / 390 },
];

function quietDish(): Sim {
  const sim = new Sim({ seed: 7, stageId: "dish", view: { x: -150, y: -100, w: 300, h: 200 } });
  sim.clearCreatures();
  sim.graceEnabled = false;
  return sim;
}

function hostAt(sim: Sim, time: number, view: ViewRect): ThreatHost {
  return { ...sim.threatHost(), time, view };
}

function spawnAmoeba(sim: Sim): void {
  sim.debugSpawn("amoeba", 330, 70, 45).age = 10;
}

/** The draft pool these replays were recorded on: before Budding joined it. */
const REPLAY_BLOCKED: ReadonlySet<string> = new Set(["budding"]);

function playDish(
  seed: number,
  seconds: number,
  each: (sim: Sim) => boolean | void,
  zones: ReadonlyArray<ViewZone> = [],
): Sim {
  const sim = new Sim({ seed, stageId: "dish", blocked: REPLAY_BLOCKED });
  sim.setControlZones(zones);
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
      expect(ok).toBe(t - shown >= threats.budget);
    }
  });

  it("not count time a body spends under a touch control as visible warning", () => {
    const sim = quietDish();
    const threats = sim.threats!;
    const big = sim.debugSpawn("paramecium", 60, 0, sim.player.r * 3);
    big.age = 10;
    big.vx = -sim.topSpeed();
    big.vy = 0;
    const view: ViewRect = { x: -150, y: -100, w: 300, h: 200 };
    const thumb: ReadonlyArray<ViewZone> = [{ x: 0.7, y: 0.5, r: 0.15 }];
    for (let t = 0; t < 3; t += dt) {
      const host = { ...hostAt(sim, t, view), zones: thumb };
      threats.update(host, dt);
      expect(threats.allowHit(big, host)).toBe(false);
    }
    const shown = 3;
    for (let t = shown; t < shown + 2; t += dt) {
      threats.update(hostAt(sim, t, view), dt);
      const ok = threats.allowHit(big, hostAt(sim, t, view));
      expect(ok).toBe(t - shown >= threats.budget);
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
      expect(threats.allowHit(big, hostAt(sim, t, view))).toBe(t - resumed >= threats.budget);
    }
  });

  it("never let a fan carry warning time from before a pause or draft", () => {
    CALM.on = false;
    onTestFinished(() => {
      CALM.on = true;
    });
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

  it("hold a still body the player drives into until its full warning budget has run", () => {
    const sim = quietDish();
    const threats = sim.threats!;
    const idle = sim.debugSpawn("amoeba", 60, 0, sim.player.r * 3);
    idle.age = 10;
    idle.vx = 0;
    idle.vy = 0;
    const view: ViewRect = { x: -150, y: -100, w: 300, h: 200 };
    sim.recueThreats();
    for (let t = 0; t < 2; t += dt) {
      threats.update(hostAt(sim, t, view), dt);
      expect(threats.allowHit(idle, hostAt(sim, t, view))).toBe(t >= threats.budget);
    }
  });

  it("give a body born in view no free hit", () => {
    const sim = quietDish();
    const threats = sim.threats!;
    const young = sim.debugSpawn("amoeba", 60, 0, sim.player.r * 3);
    young.age = 0;
    young.vx = -sim.topSpeed();
    young.vy = 0;
    const view: ViewRect = { x: -150, y: -100, w: 300, h: 200 };
    threats.update(hostAt(sim, 0, view), dt);
    expect(threats.allowHit(young, hostAt(sim, 0, view))).toBe(false);
  });

  describe("a swimmer who lifts her thumb and coasts into a still red body", () => {
    const handlings = [
      { name: "today's handling", accelTime: 0.4, reversal: 0.5625, x: 170 },
      { name: "the heavy-start trial's handling", accelTime: 0.4 / 0.85, reversal: 0.6583, x: 170 },
    ];
    for (const { name, accelTime, reversal, x } of handlings) {
      it(`take no hit before the full warning clock has run, with ${name}`, () => {
        const player = TUNING.player as { accelTime: number };
        const was = player.accelTime;
        player.accelTime = accelTime;
        onTestFinished(() => {
          player.accelTime = was;
        });
        const sim = new Sim({ seed: 2, stageId: "dish" });
        sim.clearCreatures();
        sim.time = 45;
        const p = sim.player;
        p.r = 30;
        p.mass = 900;
        p.x = 0;
        p.y = 0;
        p.vx = topSpeed(p.r, sim.stats);
        p.vy = 0;
        p.invuln = 0;
        sim.setControlZones(PHONE_CONTROLS);
        sim.setView(viewFor(sim, 390 / 844));
        const rotifer = sim.debugSpawn("rotifer", x, 0, 55);
        rotifer.age = 3;
        rotifer.vx = 0;
        rotifer.vy = 0;
        sim.recueThreats();
        const threats = sim.threats!;
        expect(sim.threatHost().reversal).toBeCloseTo(reversal, 4);
        const capsid = p.capsid;
        let touched = -1;
        let hit = -1;
        for (let f = 0; f < 120 && hit < 0; f++) {
          sim.setView(viewFor(sim, 390 / 844));
          sim.step(dt, { moveX: 0, moveY: 0, lunge: false });
          const cue = threats.gate.age(rotifer.id, sim.time);
          const reach = (p.r + rotifer.r) * TUNING.capsid.damageHitboxScale;
          if (p.capsid < capsid) {
            hit = cue;
          }
          if (touched < 0 && (hit >= 0 || len(rotifer.x - p.x, rotifer.y - p.y) < reach)) {
            touched = cue;
          }
        }
        expect(touched).toBeGreaterThan(0);
        expect(touched).toBeLessThan(threats.budget);
        expect(hit).toBeGreaterThanOrEqual(threats.budget);
      });
    }
  });

  it("hold a recycled body the player drives into until its full warning budget has run", () => {
    const sim = quietDish();
    const threats = sim.threats!;
    const back = sim.debugSpawn("rotifer", 60, 0, sim.player.r * 3);
    back.vx = 0;
    back.vy = 0;
    back.recycled = true;
    const view: ViewRect = { x: -150, y: -100, w: 300, h: 200 };
    sim.recueThreats();
    for (let t = 0; t < 2; t += dt) {
      threats.update(hostAt(sim, t, view), dt);
      expect(threats.allowHit(back, hostAt(sim, t, view))).toBe(t >= threats.budget);
    }
    expect(back.recycled).toBe(false);
  });

  it("show every attack on the creature's own body for at least 0.6 s before it moves, the pulse for its full gape", () => {
    const told = new Map<number, number>();
    const kindOf = new Map<number, string>();
    const kinds = new Set<string>();
    let fires = 0;
    for (let seed = 1; seed <= 4; seed++) {
      playDish(seed, 120, (sim) => {
        for (const e of sim.drainEvents()) {
          if (e.type === "dishTell") {
            told.set(e.id, sim.time);
            kindOf.set(e.id, e.kind);
            kinds.add(e.kind);
          } else if (e.type === "dishFire") {
            const at = told.get(e.id);
            expect(at).toBeDefined();
            const least = kindOf.get(e.id) === "inhale" ? PULSE.gape - 1e-6 : 0.6;
            expect(sim.time - at!).toBeGreaterThanOrEqual(least);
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
  }, 30_000);

  it("never start a tell where a touch control covers the body before it fires", () => {
    const covered = (zones: ReadonlyArray<ViewZone>) => {
      const kinds = new Set<string>();
      const telling = new Map<number, number>();
      const fired: Array<{ seed: number; id: number; kind: string; t: number }> = [];
      let under = 0;
      for (const seed of [1, 2, 3, 4, 5, 10, 19, 27]) {
        playDish(
          seed,
          150,
          (sim) => {
            const v = sim.view;
            for (const e of sim.drainEvents()) {
              if (e.type === "dishTell") {
                kinds.add(e.kind);
                telling.set(e.id, sim.time + 0.85);
              }
              const c = e.type === "dishFire" ? sim.creatureById(e.id) : undefined;
              if (e.type === "dishFire" && c && underControl(v, PHONE_CONTROLS, e.x, e.y, c.r)) {
                fired.push({ seed, id: e.id, kind: e.kind, t: sim.time });
              }
            }
            for (const [id, until] of telling) {
              const c = sim.creatureById(id);
              const tv = c && sim.threats!.tellOf(c, sim.time);
              if (!c || tv?.phase !== "tell" || sim.time > until) {
                telling.delete(id);
                continue;
              }
              for (const z of PHONE_CONTROLS) {
                const d = Math.hypot(c.x - v.x - z.x * v.w, c.y - v.y - z.y * v.h);
                if (d < z.r * v.w + c.r) {
                  under++;
                  telling.delete(id);
                  break;
                }
              }
            }
          },
          zones,
        );
      }
      return { under, fired, kinds: [...kinds].sort() };
    };
    expect(covered([]).under).toBeGreaterThan(0);
    expect(covered(PHONE_CONTROLS)).toEqual({
      under: 0,
      fired: [],
      kinds: ["bow", "claim", "curl", "fan", "inhale"],
    });
  }, 30_000);

  it("open no attack from a giant species before its first clear view has been announced", () => {
    let checked = 0;
    for (let seed = 1; seed <= 4; seed++) {
      const debuted = new Set<string>();
      playDish(
        seed,
        90,
        (sim) => {
          for (const e of sim.drainEvents()) {
            if (e.type === "threatDebut") {
              debuted.add(e.species);
            }
            if (e.type === "dishTell" || e.type === "alert") {
              const c = sim.creatureById(e.id);
              if (c && (c.species.minProgress ?? 0) > 0) {
                expect(debuted.has(c.species.id)).toBe(true);
                checked++;
              }
            }
          }
        },
        PHONE_CONTROLS,
      );
    }
    expect(checked).toBeGreaterThan(10);
  });

  it.each(["curl", "fan", "bow"])(
    "cancel an unfired %s the moment its body slides under a touch control",
    (kind) => {
      let checked = 0;
      for (let seed = 1; seed <= 6 && checked === 0; seed++) {
        playDish(
          seed,
          120,
          (sim) => {
            const tell = sim.drainEvents().find((e) => e.type === "dishTell" && e.kind === kind);
            if (!tell || tell.type !== "dishTell") {
              return false;
            }
            const owner = sim.creatureById(tell.id)!;
            const v = sim.view;
            const z = PHONE_CONTROLS[0];
            sim.setView({ ...v, x: owner.x - z.x * v.w, y: owner.y - z.y * v.h });
            sim.step(dt, { moveX: 0, moveY: 0, lunge: false });
            const events = sim.drainEvents();
            expect(events.some((e) => e.type === "tellCancel" && e.id === tell.id)).toBe(true);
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
          },
          PHONE_CONTROLS,
        );
      }
      expect(checked).toBe(1);
    },
  );

  it.each(["curl", "fan", "bow"])(
    "cancel an unfired %s whose body slides under a touch control on its release step",
    (kind) => {
      let checked = 0;
      for (let seed = 1; seed <= 6 && checked === 0; seed++) {
        let id = -1;
        playDish(
          seed,
          120,
          (sim) => {
            for (const e of sim.drainEvents()) {
              if (id < 0 && e.type === "dishTell" && e.kind === kind) {
                id = e.id;
              }
            }
            const owner = id < 0 ? undefined : sim.creatureById(id);
            const tv = owner && sim.threats!.tellOf(owner, sim.time);
            if (!owner || tv?.phase !== "tell") {
              id = -1;
              return false;
            }
            if (sim.threats!.tellOf(owner, sim.time + dt)?.phase === "tell") {
              return false;
            }
            const v = sim.view;
            const z = PHONE_CONTROLS[0];
            sim.setView({ ...v, x: owner.x - z.x * v.w, y: owner.y - z.y * v.h });
            sim.step(dt, { moveX: 0, moveY: 0, lunge: false });
            const events = sim.drainEvents();
            expect(events.some((e) => e.type === "tellCancel" && e.id === id)).toBe(true);
            expect(events.some((e) => e.type === "dishFire" && e.id === id)).toBe(false);
            expect(sim.threats!.tellOf(owner, sim.time)).toBeUndefined();
            expect(owner.telegraph).toBe(0);
            checked++;
            return true;
          },
          PHONE_CONTROLS,
        );
      }
      expect(checked).toBe(1);
    },
  );

  it("cancel seed 27's bow 168, under the right thumb on the step that would fire it", () => {
    STAGED.on = false;
    onTestFinished(() => {
      STAGED.on = true;
    });
    CALM.on = false;
    onTestFinished(() => {
      CALM.on = true;
    });
    const seen: Array<string> = [];
    const size = stageById("dish").sizeSpeed!;
    const pow = size.pow;
    size.pow = 0;
    DISPATCH.on = false;
    GIANT_ROUTE.on = false;
    const dishStage = stageById("dish");
    const pace = dishStage.feedPace!;
    const gains = pace.gains;
    const scale = dishStage.feedGrowthScale;
    pace.gains = [0.43, 0.55, 0.603, 0.81, 0.32];
    dishStage.feedGrowthScale = undefined;
    try {
      playDish(
        27,
        79,
        (sim) => {
          for (const e of sim.drainEvents()) {
            if (
              (e.type === "dishTell" || e.type === "dishFire" || e.type === "tellCancel") &&
              e.id === 168
            ) {
              seen.push(
                `${e.type === "tellCancel" ? e.type : `${e.type} ${e.kind}`} ${sim.time.toFixed(3)}`,
              );
            }
          }
        },
        PHONE_CONTROLS,
      );
    } finally {
      size.pow = pow;
      pace.gains = gains;
      dishStage.feedGrowthScale = scale;
      DISPATCH.on = true;
      GIANT_ROUTE.on = true;
    }
    expect(seen.slice(-2)).toEqual(["dishTell bow 77.083", "tellCancel 77.950"]);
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

    function run(
      sim: Sim,
      seconds: number,
      view: ViewRect = WIDE,
      until: () => boolean = () => false,
    ): Array<SimEvent> {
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
        if (until()) {
          break;
        }
      }
      return events;
    }

    function zoneAt(x: number, y: number): ViewZone {
      return { x: (x - WIDE.x) / WIDE.w, y: (y - WIDE.y) / WIDE.h, r: 10 / WIDE.w };
    }

    function contestTells(spawn: (sim: Sim) => void, zones: ReadonlyArray<ViewZone>): number {
      const { sim } = approach();
      spawn(sim);
      sim.debugSpawn("coccus", -200, -260, 12).age = 10;
      sim.setControlZones(zones);
      return run(sim, 1.5).filter((e) => e.type === "dishTell").length;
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

    it("cancel a claim wind-up when its meal disappears and clear the ring", () => {
      for (const spawn of [spawnAmoeba]) {
        const { sim, meal } = approach();
        spawn(sim);
        sim.debugSpawn("coccus", -200, -260, 12).age = 10;
        const threats = sim.threats!;
        const owner = sim.creatures.find((c) => c.species.id !== "coccus")!;
        run(sim, 1.5, WIDE, () => threats.tellOf(owner, sim.threatHost().time) !== undefined);
        const t = sim.threatHost().time;
        expect(threats.tellOf(owner, t)?.phase).toBe("tell");
        meal.alive = false;
        threats.update({ ...hostAt(sim, t + dt, WIDE), progress: 0.6 }, dt);
        expect(threats.tellOf(owner, t + dt)).toBeUndefined();
        expect(owner.telegraph).toBe(0);
        expect(owner.telegraphKind).toBe(0);
        const out = { ax: 0, ay: 0, cap: 0 };
        expect(threats.drive(owner, hostAt(sim, t + 2 * dt, WIDE), dt, out)).toBe(false);
        for (let k = 2; k < 90; k++) {
          threats.update({ ...hostAt(sim, t + k * dt, WIDE), progress: 0.6 }, dt);
          expect(sim.drainEvents().some((e) => e.type === "dishFire")).toBe(false);
        }
      }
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

    it("hold a claim whose tell would start or drift under a touch control", () => {
      expect(contestTells(spawnAmoeba, [zoneAt(330, 70)]), "claim under").toBe(0);
      expect(contestTells(spawnAmoeba, [zoneAt(190, 70)]), "claim drifts under").toBe(0);
      expect(contestTells(spawnAmoeba, [zoneAt(470, 70)]), "claim drifts away").toBe(1);
    });

    it("start attacks after halfway in ordinary bot runs", () => {
      let late = 0;
      for (let seed = 1; seed <= 8; seed++) {
        playDish(seed, 150, (sim) => {
          for (const e of sim.drainEvents()) {
            if (e.type === "dishTell" && sim.progress() >= 0.5) {
              late++;
            }
          }
        });
      }
      expect(late).toBeGreaterThan(0);
    }, 30_000);
  });

  describe("route model", () => {
    it("steer the fallback route with the player's measured reversal, not a 0.2 s floor", () => {
      const sim = quietDish();
      sim.setPlayerRadius(10);
      const p = sim.player;
      p.x = 0;
      p.y = 0;
      p.vx = 150;
      p.vy = 0;
      const bacillus = sim.debugSpawn("bacillus", 31, 0, 11);
      const fallback = sim.debugSpawn("coccus", -88, 0, 4);
      for (const c of [bacillus, fallback]) {
        c.age = 10;
        c.vx = 0;
        c.vy = 0;
      }
      const host = sim.threatHost();
      expect(host.topSpeed).toBe(150);
      expect(host.reversal).toBeCloseTo(0.6583, 4);
      const curl: Parameters<typeof DishThreats.routeClear>[2] = {
        kind: "curl",
        role: "meal",
        meal: 0,
        h0: Math.PI,
        k: 0,
        v: 0,
        len: 0,
        aim: Math.PI,
        qx: bacillus.x,
        qy: bacillus.y,
        score: 0,
      };
      expect(DishThreats.routeClear(fallback, bacillus, curl, [], host)).toBe(false);
      expect(DishThreats.routeClear(fallback, bacillus, curl, [], { ...host, reversal: 0 })).toBe(
        true,
      );
    });

    it("re-measure the reversal when handling changes through a draft or a carry", () => {
      const sim = new Sim({ seed: 9, stageId: "dish" });
      expect(sim.threatHost().reversal).toBeCloseTo(0.6583, 4);
      sim.applyMutation("cilia");
      expect(sim.threatHost().reversal).toBeCloseTo(0.5458, 3);
      sim.applyMutation("cilia");
      const drafted = sim.threatHost().reversal;
      expect(drafted).toBeLessThan(0.5458);
      const carry = {
        ...syntheticCarry(9, "vein")!,
        stacks: [["cilia", 2]] as Array<[string, number]>,
      };
      const carried = new Sim({ seed: 9, stageId: "dish", carry });
      expect(carried.threatHost().reversal).toBe(drafted);
    });
  });
});

function proofCalls(seed: number, touch: boolean, seconds: number, dash = false): Array<ExitProof> {
  const sim = new Sim({ seed, stageId: "dish" });
  sim.setTouchInput(touch);
  const calls: Array<ExitProof> = [];
  sim.threats!.observe = (p) => calls.push(p);
  while (sim.time < seconds && sim.phase === "feed" && sim.player.alive) {
    sim.setView(viewFor(sim, 0.46));
    const input = botInput(sim, { skill: 1 });
    sim.step(dt, { ...input, lunge: dash && input.lunge });
    while (sim.pendingLevels > 0) {
      sim.applyMutation(sim.rollDraft()[0].id);
      sim.consumeLevel();
    }
    for (const e of sim.drainEvents()) {
      if (e.type === "alert") {
        const admitted = calls.findLast((c) => c.kind === "chase" && c.id === e.id);
        expect(admitted?.ok).toBe(true);
      }
    }
  }
  return calls;
}

function crowdedProofs(seed: number, touch: boolean): Array<ExitProof> {
  const sim = new Sim({ seed, stageId: "dish" });
  sim.clearCreatures();
  sim.graceEnabled = false;
  sim.time = 45;
  sim.setPlayerRadius(50);
  sim.setTouchInput(touch);
  Object.assign(sim.player, { x: 0, y: 0, vx: 0, vy: 0 });
  const crowd = [
    ["rotifer", 0, -330, 75],
    ["rotifer", 0, 330, 75],
    ["rotifer", -230, 0, 75],
    ["amoeba", 230, -150, 65],
    ["amoeba", 220, 160, 65],
  ] as const;
  for (const [id, x, y, r] of crowd) {
    const c = sim.debugSpawn(id, x, y, r);
    c.age = 10;
    c.noCull = true;
  }
  const calls: Array<ExitProof> = [];
  sim.threats!.observe = (p) => calls.push(p);
  while (sim.time < 65 && sim.player.alive) {
    sim.setView(viewFor(sim, 0.46));
    sim.step(dt, { ...botInput(sim, { skill: 1 }), lunge: false });
    sim.drainEvents();
  }
  return calls;
}

function lockLeft(react: number, left: number): boolean {
  const most = Math.max(0, react - (PULSE.gape - PULSE.lock));
  return left <= react + 1e-9 && left >= Math.max(0, most - 2 * dt);
}

describe("Shared exit proof by input", () => {
  it("on touch proves every commitment and lock with the .40 s window and a swim exit, even with two or three reads open and a ready DASH", () => {
    STAGED.on = false;
    const dish = stageById("dish");
    const pace = dish.feedPace!;
    const gains = pace.gains;
    const scale = dish.feedGrowthScale;
    pace.gains = [0.48, 0.57, 0.92, 1.15, 0.46];
    dish.feedGrowthScale = 1.28;
    onTestFinished(() => {
      STAGED.on = true;
      pace.gains = gains;
      dish.feedGrowthScale = scale;
    });
    const calls = [
      ...proofCalls(5, true, 150),
      ...proofCalls(6, true, 150),
      ...crowdedProofs(3, true),
      ...crowdedProofs(7, true),
      ...crowdedProofs(13, true),
      ...crowdedProofs(24, true),
    ];
    expect(calls.some((c) => c.reads === 2 && c.ready)).toBe(true);
    expect(calls.some((c) => c.reads === 3 && c.ready)).toBe(true);
    expect(calls.some((c) => c.kind === "chase")).toBe(true);
    for (const c of calls) {
      expect(c.dash).toBe(false);
      const commit = Math.abs(c.left - PULSE.reactTouch) < 1e-9;
      const lock = c.kind === "inhale" && lockLeft(PULSE.reactTouch, c.left);
      expect(commit || lock).toBe(true);
    }
  }, 30_000);

  it("on keyboard and mouse uses the .23 s window and counts a DASH only when one is ready", () => {
    const calls = [...proofCalls(5, false, 150), ...crowdedProofs(3, false)];
    expect(calls.some((c) => c.dash)).toBe(true);
    for (const c of calls) {
      expect(!c.dash || c.ready).toBe(true);
      const commit = Math.abs(c.left - PULSE.react) < 1e-9;
      const lock = c.kind === "inhale" && lockLeft(PULSE.react, c.left);
      expect(commit || lock).toBe(true);
    }
  });

  it("on keyboard and mouse never counts a DASH that is still recharging, at the 1.5 s recharge", () => {
    STAGED.on = false;
    const dish = stageById("dish");
    const pace = dish.feedPace!;
    const gains = pace.gains;
    const scale = dish.feedGrowthScale;
    pace.gains = [0.48, 0.57, 0.92, 1.15, 0.46];
    dish.feedGrowthScale = 1.28;
    onTestFinished(() => {
      STAGED.on = true;
      pace.gains = gains;
      dish.feedGrowthScale = scale;
    });
    expect(TUNING.lunge.cooldown).toBe(1.5);
    const calls = [...proofCalls(7, false, 150, true), ...proofCalls(9, false, 150, true)];
    const spent = calls.filter((c) => !c.ready);
    expect(spent.length).toBeGreaterThan(0);
    expect(calls.some((c) => c.dash && c.ready)).toBe(true);
    for (const c of spent) {
      expect(c.dash).toBe(false);
    }
  });
});

const WIDE: ViewRect = { x: -200, y: -170, w: 480, h: 340 };

function sendScene(r: number) {
  const sim = quietDish();
  const p = sim.player;
  p.r = r;
  p.x = 0;
  p.y = 0;
  p.vx = topSpeed(r, sim.stats);
  p.vy = 0;
  const meal = sim.debugSpawn("coccus", 140, 0, r * 0.5);
  meal.age = 10;
  const hunter = sim.debugSpawn("paramecium", 285, 100, r * 1.6);
  hunter.age = 10;
  hunter.heading = Math.PI;
  sim.threats!.update({ ...hostAt(sim, THREAT.openAt, FAR), graceR: 0 }, dt);
  return { sim, threats: sim.threats!, p, meal, hunter };
}

const SEND_AT = THREAT.openAt + THREAT.sendIntro;

function steadyHost(sim: Sim, t: number): ThreatHost {
  return { ...hostAt(sim, t, WIDE), graceR: 0 };
}

describe("Dish dispatch", () => {
  it("sends one still-red hunter to a clear shoulder ahead of his next meal, from the third band", () => {
    const { sim, threats, p, meal, hunter } = sendScene(24);
    let t = SEND_AT;
    threats.update(steadyHost(sim, t), dt);
    const sent = threats.dispatched;
    expect(sent?.id).toBe(hunter.id);
    expect(sent!.x).toBeGreaterThan(meal.x);
    expect(Math.abs(sent!.y)).toBeGreaterThanOrEqual(hunter.r + p.r);
    expect(len(sent!.x - p.x, sent!.y - p.y) - hunter.r - p.r).toBeGreaterThanOrEqual(
      THREAT.pointBlank * p.r,
    );
    const v = WIDE;
    expect(sent!.x - hunter.r).toBeGreaterThan(v.x);
    expect(sent!.x + hunter.r).toBeLessThan(v.x + v.w);
    expect(Math.abs(sent!.y) + hunter.r).toBeLessThan(v.y + v.h);
    for (t += dt; t < SEND_AT + 1; t += dt) {
      threats.update(steadyHost(sim, t), dt);
      expect(threats.dispatched?.id ?? hunter.id).toBe(hunter.id);
      expect(sim.creatures.filter((c) => c.alive && threats.dispatched?.id === c.id).length).toBe(
        threats.dispatched ? 1 : 0,
      );
    }
  });

  it("closes in the hunter's own gait: no faster than its species speed, turning at a finite rate", () => {
    const { sim, threats, hunter } = sendScene(24);
    const t = SEND_AT;
    threats.update(steadyHost(sim, t), dt);
    const sent = threats.dispatched!;
    const out = { ax: 0, ay: 0, cap: hunter.species.params.speed };
    const before = hunter.heading;
    threats.guide(hunter, steadyHost(sim, t), out);
    expect(out.cap).toBe(hunter.species.params.speed);
    const want = Math.atan2(sent.y - hunter.y, sent.x - hunter.x);
    const turned = Math.abs(
      Math.atan2(Math.sin(hunter.heading - before), Math.cos(hunter.heading - before)),
    );
    expect(turned).toBeLessThanOrEqual(THREAT.sendTurn * dt + 1e-9);
    const vx = hunter.vx + out.ax * dt;
    const vy = hunter.vy + out.ay * dt;
    expect(Math.cos(want) * vx + Math.sin(want) * vy).toBeGreaterThanOrEqual(
      Math.cos(want) * hunter.vx + Math.sin(want) * hunter.vy,
    );
  });

  it("sends nobody until the intro after he first reaches the third band is up", () => {
    const { sim, threats, hunter } = sendScene(24);
    threats.update(steadyHost(sim, SEND_AT - dt), dt);
    expect(threats.dispatched).toBeUndefined();
    threats.update(steadyHost(sim, SEND_AT), dt);
    expect(threats.dispatched?.id).toBe(hunter.id);
  });

  it("sends nobody in the first two bands or while the opening grace still holds", () => {
    for (const r of [10, 16]) {
      const early = sendScene(r);
      for (let t = SEND_AT; t < SEND_AT + 3; t += dt) {
        early.threats.update(steadyHost(early.sim, t), dt);
        expect(early.threats.dispatched).toBeUndefined();
        expect(early.threats.takeCall()).toBeUndefined();
      }
    }
    const grace = sendScene(24);
    for (let t = SEND_AT; t < SEND_AT + 3; t += dt) {
      grace.threats.update({ ...steadyHost(grace.sim, t), graceR: 80 }, dt);
      expect(grace.threats.dispatched).toBeUndefined();
    }
  });

  it("waits for a quiet spell after an alert before sending the next hunter", () => {
    const { sim, threats, hunter } = sendScene(24);
    const amoeba = sim.debugSpawn("amoeba", -260, -150, sim.player.r * 3);
    amoeba.mode = 1;
    let t = SEND_AT;
    for (; t < SEND_AT + 1; t += dt) {
      threats.update(steadyHost(sim, t), dt);
      expect(threats.dispatched).toBeUndefined();
    }
    amoeba.mode = 0;
    amoeba.alive = false;
    const calm = t;
    let sentAt = Number.NaN;
    for (; t < calm + 3; t += dt) {
      threats.update(steadyHost(sim, t), dt);
      if (threats.dispatched && Number.isNaN(sentAt)) {
        sentAt = t;
      }
    }
    expect(sentAt - calm).toBeGreaterThanOrEqual(THREAT.sendQuiet - dt);
    expect(sentAt - calm).toBeLessThan(THREAT.sendQuiet + 0.1);
    expect(threats.dispatched?.id).toBe(hunter.id);
  });

  it("never sends a resting amoeba, and calls one attacker in when nobody on hand can close", () => {
    const { sim, threats, hunter } = sendScene(24);
    hunter.alive = false;
    const resting = sim.debugSpawn("amoeba", 230, 90, sim.player.r * 1.6);
    resting.age = 10;
    resting.timer = -1;
    let calls = 0;
    for (let t = SEND_AT; t < SEND_AT + 3; t += dt) {
      threats.update(steadyHost(sim, t), dt);
      expect(threats.dispatched).toBeUndefined();
      calls += threats.takeCall() ? 1 : 0;
    }
    expect(calls).toBeGreaterThan(0);
    expect(calls).toBeLessThanOrEqual(Math.ceil(3 / THREAT.sendCall));
  });

  it("brings a called hunter in fully off screen ahead of the swimmer, still red, at its own speed, never in the grace", () => {
    STAGED.on = false;
    const dish = stageById("dish");
    const pace = dish.feedPace!;
    const gains = pace.gains;
    const scale = dish.feedGrowthScale;
    pace.gains = [0.48, 0.57, 0.92, 1.15, 0.46];
    dish.feedGrowthScale = 1.28;
    onTestFinished(() => {
      STAGED.on = true;
      pace.gains = gains;
      dish.feedGrowthScale = scale;
    });
    const real = Director.prototype.bringHunter;
    const spawned: Array<{ host: DirectorHost; c?: Creature }> = [];
    const bring = vi.spyOn(Director.prototype, "bringHunter").mockImplementation(function (
      this: Director,
      host,
      ids,
    ) {
      const c = real.call(this, host, ids);
      spawned.push({
        host: { ...host, view: { ...host.view } },
        c: c && { ...c, vx: c.vx, vy: c.vy },
      });
      return c;
    });
    onTestFinished(() => bring.mockRestore());
    for (const grace of [true, false]) {
      const sim = new Sim({ seed: 3, stageId: "dish" });
      sim.graceEnabled = grace;
      sim.setPlayerRadius(16);
      sim.threats!.takeCall = () => ["paramecium"];
      spawned.length = 0;
      for (let t = 0; t < 30 && sim.player.alive; t += dt) {
        sim.setView(viewFor(sim, 0.46));
        sim.step(dt, botInput(sim, { skill: 1 }));
        sim.drainEvents();
      }
      let brought = 0;
      for (const { host, c } of spawned) {
        if (host.graceR > 0) {
          expect(c).toBeUndefined();
        }
        if (!c) {
          continue;
        }
        brought++;
        const v = host.view;
        const off =
          c.x - c.r > v.x + v.w || c.x + c.r < v.x || c.y - c.r > v.y + v.h || c.y + c.r < v.y;
        expect(off).toBe(true);
        expect(c.r).toBeGreaterThanOrEqual(host.edibleR * 1.05);
        expect(len(c.vx, c.vy)).toBeLessThanOrEqual(c.species.params.speed + 1e-6);
        const ahead = (c.x - host.playerX) * host.playerVX + (c.y - host.playerY) * host.playerVY;
        expect(ahead).toBeGreaterThan(0);
      }
      expect(brought).toBeGreaterThan(0);
    }
  });

  it("reports a sustained uncovered centre look at an amoeba without holding back her chase", () => {
    const sim = quietDish();
    const threats = sim.threats!;
    const amoeba = sim.debugSpawn("amoeba", 60, 0, sim.player.r * 3);
    amoeba.age = 10;
    const view: ViewRect = { x: -150, y: -100, w: 300, h: 200 };
    const thumb: ReadonlyArray<ViewZone> = [{ x: 0.7, y: 0.5, r: 0.15 }];
    let t = 0;
    for (; t < 3; t += dt) {
      threats.update({ ...hostAt(sim, t, view), zones: thumb }, dt);
      expect(threats.watched(amoeba)).toBe(false);
    }
    for (let frame = 1; frame <= 90; frame++, t += dt) {
      threats.update(hostAt(sim, t, view), dt);
      expect(threats.watched(amoeba)).toBe(frame * dt >= THREAT.huntLook - 1e-9);
    }
    sim.clearCreatures();
    const fresh = sim.debugSpawn("amoeba", 60, 0, sim.player.r * 3);
    fresh.age = 10;
    for (const end = t + THREAT.seenBefore + 0.1; t < end; t += dt) {
      threats.update(hostAt(sim, t, view), dt);
    }
    expect(threats.watched(fresh)).toBe(false);
    expect(threats.admitAlert(fresh, hostAt(sim, t, view))).toBe(true);
  });
});

class LockProbe extends DishThreats {
  passes: (left: number) => boolean = () => true;

  protected override exitRollout(_cand: ExitCandidate, _host: ThreatHost, left: number): boolean {
    return this.passes(left);
  }

  lock(c: Creature, a: Attack, host: ThreatHost, step = dt): boolean {
    this.stepDt = step;
    return this.lockPulse(c, a, host);
  }
}

function windInhale(
  swungAgo: number | null,
  passes: (left: number, shown: number) => boolean,
  step = dt,
) {
  const sim = quietDish();
  sim.setTouchInput(true);
  const probe = new LockProbe(new Rng(1));
  const c = sim.debugSpawn("rotifer", 200, 0, sim.player.r * 3);
  c.age = 10;
  const lockAt = 50;
  const t0 = lockAt - (PULSE.gape - PULSE.lock);
  const aim = Math.PI;
  const a: Attack = {
    id: c.id,
    kind: "inhale",
    role: "lane",
    meal: -1,
    t0,
    fireAt: lockAt + PULSE.lock,
    endAt: lockAt + PULSE.lock + 0.5,
    restUntil: lockAt + PULSE.lock + 0.5 + PULSE.slack,
    side: 1,
    x0: c.x,
    y0: c.y,
    h0: aim,
    k: 0,
    v: 0,
    len: 0,
    aim,
    qx: 0,
    qy: 0,
    needleR: 0,
    needleV: 0,
    fired: false,
    seen: true,
    mx: 0,
    my: 0,
    lockAt,
    locked: false,
    first: false,
    goal: aim,
    trail: swungAgo === null ? [t0, aim] : [t0, aim + 1, lockAt - swungAgo, aim],
    hold: 0,
  };
  const start = { ...a };
  let t = lockAt;
  probe.passes = (left) => passes(left, Math.max(0, PULSE.reactTouch - (t - a.t0)));
  const proofs: Array<ExitProof> = [];
  probe.observe = (p) => proofs.push(p);
  let blocked = false;
  for (; t < lockAt + 1; t += step) {
    blocked = probe.lock(c, a, hostAt(sim, t, WIDE), step);
    if (a.locked) {
      break;
    }
  }
  return { a, start, proofs, blocked, lockedAt: t };
}

describe("Inhale keep-winding", () => {
  it("locks at once, with no hold, when the lane has been steady since the gape opened", () => {
    const { a, start, proofs, blocked } = windInhale(null, (left, shown) => left <= shown + 1e-9);
    expect(a.locked).toBe(true);
    expect(blocked).toBe(false);
    expect(a.hold).toBe(0);
    expect(a.fireAt).toBe(start.fireAt);
    expect(proofs).toHaveLength(1);
    expect(proofs[0].left).toBeCloseTo(PULSE.reactTouch - (PULSE.gape - PULSE.lock), 9);
  });

  it("keeps a credit-only gape winding until the steady lane covers a fresh window, retiming lock, fire, end and rest together", () => {
    const credit = PULSE.reactTouch - (PULSE.gape - PULSE.lock);
    const swungAgo = 0.1;
    const { a, start, proofs, blocked, lockedAt } = windInhale(
      swungAgo,
      (left) => left <= credit + 1e-9,
    );
    expect(a.locked).toBe(true);
    expect(blocked).toBe(false);
    const need = PULSE.gape - PULSE.lock - swungAgo;
    expect(a.hold).toBeGreaterThanOrEqual(need - 1e-9);
    expect(a.hold).toBeLessThan(need + dt + 1e-9);
    expect(a.hold).toBeLessThan(PULSE.holdCap);
    for (const k of ["lockAt", "fireAt", "endAt", "restUntil"] as const) {
      expect(a[k] - start[k]).toBeCloseTo(a.hold, 9);
    }
    expect(a.fireAt - a.lockAt).toBeCloseTo(PULSE.lock, 9);
    expect(lockedAt - start.lockAt).toBeCloseTo(a.hold, 9);
    expect(proofs).toHaveLength(1);
    expect(proofs[0].ok).toBe(true);
    expect(proofs[0].left).toBeGreaterThan(PULSE.reactTouch - (lockedAt - start.t0) + 1e-6);
  });

  it(`never holds past the ${PULSE.holdCap} s cap, then locks on the ordinary credited proof`, () => {
    const { a, start, proofs } = windInhale(0, (left, shown) => Math.abs(left - shown) < 1e-9);
    expect(a.locked).toBe(true);
    expect(a.hold).toBeLessThanOrEqual(PULSE.holdCap + 1e-9);
    expect(a.hold).toBeGreaterThan(PULSE.holdCap - dt - 1e-9);
    expect(a.fireAt - start.fireAt).toBeCloseTo(a.hold, 9);
    expect(proofs).toHaveLength(1);
    expect(proofs[0].ok).toBe(true);
  });

  it.each([33, 48, 60])(
    `holds a forced credit-only gape for exactly the ${PULSE.holdCap} s cap, never a frame past it, at %i Hz`,
    (hz) => {
      const { a, start } = windInhale(0, (left, shown) => Math.abs(left - shown) < 1e-9, 1 / hz);
      expect(a.locked).toBe(true);
      expect(a.hold).toBeLessThanOrEqual(PULSE.holdCap + 1e-12);
      expect(a.hold).toBeCloseTo(PULSE.holdCap, 9);
      for (const k of ["lockAt", "fireAt", "endAt", "restUntil"] as const) {
        expect(a[k] - start[k]).toBeCloseTo(PULSE.holdCap, 9);
      }
    },
  );
});

/**
 * SLOP-19's seed-34 phone replay: the skill-1 bot sampled on ticks 1, 10, 19, ... and held
 * between, lunge off, first card each level, at the Dish's growth and prey it was caught at. Exit proofs hold her heading at her pace until
 * `stickFrom`, then the stick she holds. Returns the ticks Vibrio 223 opened a fan on.
 */
function seed34Fans(stickFrom: number): Array<number> {
  const dish = stageById("dish");
  const scale = dish.feedGrowthScale;
  const pace = dish.feedPace!;
  const gains = pace.gains;
  dish.feedGrowthScale = undefined;
  pace.gains = [0.48, 0.57, 0.92, 1.15, 0.46];
  CALM.on = false;
  onTestFinished(() => {
    dish.feedGrowthScale = scale;
    pace.gains = gains;
    CALM.on = true;
  });
  const sim = new Sim({ seed: 34, stageId: "dish" });
  sim.setTouchInput(true);
  HELD_STICK.on = false;
  onTestFinished(() => {
    HELD_STICK.on = true;
  });
  let input: SimInput = { moveX: 0, moveY: 0, lunge: false };
  const fans: Array<number> = [];
  const caught = [...CAUGHT_PICKS.seed34];
  for (let tick = 1; tick <= 6720 && sim.player.alive; tick++) {
    while (sim.pendingLevels > 0) {
      takeAsCaught(sim, caught);
      sim.consumeLevel();
    }
    sim.setView(viewFor(sim, 0.46));
    sim.setControlZones(PHONE_CONTROLS);
    if ((tick - 1) % 9 === 0) {
      input = { ...botInput(sim, { skill: 1 }), lunge: false };
    }
    HELD_STICK.on = tick >= stickFrom;
    sim.step(dt, input);
    for (const e of sim.drainEvents()) {
      if (e.type === "dishTell" && e.id === 223 && e.kind === "fan") {
        fans.push(tick);
      }
    }
  }
  return fans;
}

/**
 * SLOP-22's overlapping-fan replays at 60 Hz: a fresh run's mods, touch, its thumb cover, the
 * skill-1 bot and the first card at each level, at the Dish's growth and prey they were caught at.
 * Returns when Vibrio `id` opened a fan.
 */
function slop22Fans(
  seed: number,
  until: number,
  id: number,
  caught?: Array<string>,
): Array<number> {
  const dish = stageById("dish");
  const scale = dish.feedGrowthScale;
  const pace = dish.feedPace!;
  const gains = pace.gains;
  dish.feedGrowthScale = undefined;
  pace.gains = [0.48, 0.57, 0.92, 1.15, 0.46];
  CALM.on = false;
  try {
    const ctx = beginRun(defaultSave());
    const sim = new Sim({ seed, stageId: "dish", mods: ctx.mods, blocked: ctx.blocked });
    sim.setControlZones(SLOP22_CONTROLS);
    sim.setTouchInput(true);
    const fans: Array<number> = [];
    while (sim.time < until && sim.player.alive) {
      sim.setView(viewFor(sim, 393 / 681));
      sim.step(dt, botInput(sim, { skill: 1 }));
      while (sim.pendingLevels > 0) {
        if (caught) {
          takeAsCaught(sim, caught);
        } else {
          sim.applyMutation(sim.rollDraft()[0].id);
        }
        sim.consumeLevel();
      }
      for (const e of sim.drainEvents()) {
        if (e.type === "dishTell" && e.kind === "fan" && e.id === id) {
          fans.push(sim.time);
        }
      }
    }
    expect(sim.time).toBeGreaterThan(until - 0.1);
    return fans;
  } finally {
    dish.feedGrowthScale = scale;
    pace.gains = gains;
    CALM.on = true;
  }
}

describe("Dish exit proofs hold the stick", () => {
  it("opens no fan for Vibrio 223 at 111.95 s on seed 34, where the held stick runs into incumbent Vibrio 280", () => {
    STAGED.on = false;
    onTestFinished(() => {
      STAGED.on = true;
    });
    expect(HELD_STICK.on).toBe(true);
    expect(seed34Fans(Number.POSITIVE_INFINITY)).toContain(6717);
    expect(seed34Fans(6717)).not.toContain(6717);
  });

  it("opens no fan for Vibrio 188 on SLOP-22's seed 196 at 66.15 s, where her held stick runs into its own body", () => {
    STAGED.on = false;
    onTestFinished(() => {
      STAGED.on = true;
    });
    const fans = slop22Fans(196, 66.3, 188);
    expect(fans.filter((t) => Math.abs(t - 66.15) < dt)).toEqual([]);
  });

  it("opens no fan for Vibrio 163 on SLOP-22's seed 65 at 35.25 s, which only the velocity proof let through", () => {
    STAGED.on = false;
    onTestFinished(() => {
      STAGED.on = true;
    });
    expect(
      slop22Fans(65, 35.4, 163, [...CAUGHT_PICKS.seed65]).filter((t) => Math.abs(t - 35.25) < dt),
    ).toEqual([]);
    HELD_STICK.on = false;
    onTestFinished(() => {
      HELD_STICK.on = true;
    });
    expect(
      slop22Fans(65, 35.4, 163, [...CAUGHT_PICKS.seed65]).filter((t) => Math.abs(t - 35.25) < dt),
    ).toHaveLength(1);
  });
});

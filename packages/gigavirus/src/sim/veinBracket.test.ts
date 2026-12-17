import { describe, expect, it, onTestFinished } from "vite-plus/test";
import { ANTIBODY } from "./antibody.ts";
import { len } from "./math.ts";
import { Sim } from "./sim.ts";
import { inView, underControl } from "./threatGate.ts";
import type { StageThreats } from "./threatGate.ts";
import type { BracketAim, Creature, SimInput, ViewRect, ViewZone } from "./types.ts";
import { AB_BRACKET, bracketSpent, VEIN_BRACKET } from "./veinBracket.ts";
import { VEIN_LOCK } from "./veinBehaviors.ts";
import { veinReact, veinSeamClear } from "./veinExit.ts";
import type { VeinThreats } from "./veinThreats.ts";

const dt = 1 / 60;
const ZONES: ReadonlyArray<ViewZone> = [
  { x: 320 / 393, y: 608 / 681, r: 75 / 393 },
  { x: 73 / 393, y: 608 / 681, r: 68 / 393 },
];

function phone(sim: Sim): ViewRect {
  const p = sim.player;
  const w = p.r * 16;
  const h = (w * 681) / 393;
  return { x: p.x - w / 2, y: p.y - h / 2, w, h };
}

function isVein(t: StageThreats | null): t is VeinThreats {
  return t !== null && "dispatch" in t && "lanes" in t;
}

function threats(sim: Sim): VeinThreats {
  const t = sim.stageThreats;
  if (!isVein(t)) {
    throw new TypeError("not the Vein");
  }
  return t;
}

/** A Vein run at radius `r`, every threat class named and the arena cleared, on RJ's fixed phone layout. */
function veinAt(r: number, seed: number): Sim {
  const sim = new Sim({ seed, stageId: "vein" });
  sim.graceEnabled = false;
  sim.godMode = true;
  sim.setPlayerRadius(r);
  for (const id of ["lymphocyte", "neutrophil", "bcell", "monocyte"]) {
    sim.clearCreatures();
    sim.player.x = 450;
    sim.player.y = 0;
    sim.setView(phone(sim));
    const v = sim.view;
    sim.debugSpawn(id, v.x + v.w * 0.5, v.y + v.h * 0.4, r * 1.25);
    let shown = false;
    for (let i = 0; i < 8 * 60 && !shown; i++) {
      sim.step(dt, { moveX: 0, moveY: 0, lunge: false });
      shown = sim.drainEvents().some((e) => e.type === "threatDebut" && e.species === id);
    }
  }
  sim.clearCreatures();
  sim.player.x = 450;
  sim.player.y = 0;
  sim.setControlZones(ZONES);
  sim.setTouchInput(true);
  sim.setView(phone(sim));
  sim.drainEvents();
  return sim;
}

/** Steers her round a ring 450 units from the middle at `stick`. */
function lap(sim: Sim, stick: number): SimInput {
  const p = sim.player;
  const a = Math.atan2(p.y, p.x);
  const out = (len(p.x, p.y) - 450) / 450;
  return {
    moveX: (-Math.sin(a) - out * Math.cos(a)) * stick,
    moveY: (Math.cos(a) - out * Math.sin(a)) * stick,
    lunge: false,
  };
}

interface Told {
  id: number;
  start: BracketAim;
  pr: number;
  lead: number;
  locked?: BracketAim;
  changedAfterLock: boolean;
  seamAtLock?: boolean;
  shots: Array<Pick<Creature, "mode" | "turn" | "tx" | "ty" | "x" | "y" | "heading">>;
}

/**
 * B-cells telling lane brackets while she laps at band-4 size through a lane of food. With
 * `block`, a red body is dropped into each bracket's seam just before its lock.
 */
function bracketRun(seed: number, block = false) {
  const sim = veinAt(36, seed);
  const t = threats(sim);
  const told = new Map<number, Told>();
  const fired: Array<{ id: number; count: number; species: string; phase: string }> = [];
  const cancelled: Array<number> = [];
  const harmlessHits: Array<number> = [];
  let blocked = 0;
  for (let i = 0; i < 40 * 60; i++) {
    sim.setView(phone(sim));
    if (i % 30 === 0) {
      const p = sim.player;
      const sp = len(p.vx, p.vy) || 1;
      for (let k = 2; k < 6; k++) {
        sim.debugSpawn(
          "redcell",
          p.x + (p.vx / sp) * p.r * 3 * k,
          p.y + (p.vy / sp) * p.r * 3 * k,
          12,
        );
      }
      if (sim.creatures.filter((c) => c.alive && c.species.id === "bcell").length < 2) {
        const v = sim.view;
        sim.debugSpawn("bcell", v.x + v.w * 0.5 + (p.vx / sp) * v.w * 0.3, v.y + v.h * 0.35, 50);
      }
    }
    for (const c of sim.creatures) {
      const b = c.alive ? c.bracket : undefined;
      if (!b) {
        continue;
      }
      const rec = told.get(c.id);
      if (rec && !rec.locked && block && !b.frozen && c.timer <= VEIN_LOCK + dt * 1.5) {
        sim.debugSpawn("monocyte", (b.ax + b.bx) / 2, (b.ay + b.by) / 2, sim.player.r * 1.6);
        blocked++;
      }
      if (rec?.locked && (b.ax !== rec.locked.ax || b.bx !== rec.locked.bx)) {
        rec.changedAfterLock = true;
      }
    }
    sim.step(dt, lap(sim, 0.7));
    const p = sim.player;
    if (p.r > 37) {
      sim.setPlayerRadius(36);
    }
    for (const e of sim.drainEvents()) {
      if (e.type === "enemyWindup" && e.kind === "charge") {
        const c = sim.creatureById(e.id);
        if (c?.bracket) {
          const mx = (c.bracket.ax + c.bracket.bx) / 2;
          const my = (c.bracket.ay + c.bracket.by) / 2;
          const flow = { x: 0, y: 0 };
          sim["threatHost"]().flowAt(p.x, p.y, flow);
          const pace = Math.max(len(p.vx + flow.x, p.vy + flow.y), sim.topSpeed() * 0.5);
          told.set(c.id, {
            id: c.id,
            start: { ...c.bracket },
            pr: p.r,
            lead: len(mx - p.x, my - p.y) / pace,
            changedAfterLock: false,
            shots: [],
          });
        }
      }
      if (e.type === "attackLock") {
        const c = sim.creatureById(e.id);
        const rec = told.get(e.id);
        if (c?.bracket && rec) {
          rec.locked = { ...c.bracket };
          rec.seamAtLock = veinSeamClear(sim["threatHost"](), c, veinReact(sim["threatHost"]()));
        }
      }
      if (e.type === "tellCancel" && told.has(e.id) && e.reason === "blocked") {
        cancelled.push(e.id);
      }
      if (e.type === "antibodyFire") {
        fired.push({
          id: e.id,
          count: e.count,
          species: sim.creatureById(e.id)?.species.id ?? "",
          phase: sim.phase,
        });
        const rec = told.get(e.id);
        if (rec) {
          rec.shots = sim.creatures
            .filter((s) => s.alive && s.parentId === e.id)
            .map((s) => ({
              mode: s.mode,
              turn: s.turn,
              tx: s.tx,
              ty: s.ty,
              x: s.x,
              y: s.y,
              heading: s.heading,
            }));
        }
      }
      if (e.type === "hit") {
        const by = sim.creatureById(e.byId);
        if (by && bracketSpent(by)) {
          harmlessHits.push(by.id);
        }
      }
    }
  }
  return { sim, t, told: [...told.values()], fired, cancelled, harmlessHits, blocked };
}

describe("Vein B-cell lane bracket", () => {
  it("lays exactly two antibodies that fly straight to the frozen spots and never turn", () => {
    let laid = 0;
    for (const seed of [1, 2, 3]) {
      const run = bracketRun(seed);
      for (const rec of run.told.filter((r) => r.shots.length > 0)) {
        laid++;
        expect(rec.shots).toHaveLength(2);
        const locked = rec.locked;
        expect(locked).toBeDefined();
        for (const s of rec.shots) {
          expect(s.mode).toBe(AB_BRACKET);
          expect(s.turn).toBe(0);
          const h = s.heading;
          expect(
            [locked?.ax, locked?.bx].some(
              (x, k) => x === s.tx && [locked?.ay, locked?.by][k] === s.ty,
            ),
          ).toBe(true);
          expect(Math.atan2(s.ty - s.y, s.tx - s.x)).toBeCloseTo(h, 2);
        }
      }
    }
    expect(laid).toBeGreaterThan(0);
  });

  it("frames a gap of four of her radii edge to edge, at the farthest readable point .5-1.2 s ahead, and freezes it at the lock", () => {
    let seen = 0;
    for (const seed of [1, 2, 3]) {
      const run = bracketRun(seed);
      const v = run.sim.view;
      for (const rec of run.told) {
        seen++;
        const b = rec.start;
        const gap = len(b.ax - b.bx, b.ay - b.by) - 2 * b.r;
        expect(gap).toBeCloseTo(VEIN_BRACKET.gap * rec.pr, 1);
        expect(rec.lead).toBeGreaterThan(VEIN_BRACKET.lead[0] - 0.05);
        expect(rec.lead).toBeLessThan(VEIN_BRACKET.lead[1] + 0.05);
        expect(rec.changedAfterLock).toBe(false);
        expect(v.w).toBeGreaterThan(0);
      }
    }
    expect(seen).toBeGreaterThan(0);
  });

  it("shows both spots whole below the HUD band and off the controls when it starts", () => {
    let seen = 0;
    for (const seed of [1, 2, 3]) {
      const sim = veinAt(36, seed);
      for (let i = 0; i < 30 * 60; i++) {
        sim.setView(phone(sim));
        sim.step(dt, lap(sim, 0.7));
        for (const e of sim.drainEvents()) {
          const c = e.type === "enemyWindup" ? sim.creatureById(e.id) : undefined;
          const b = c?.bracket;
          if (!b) {
            continue;
          }
          seen++;
          const v = sim.view;
          for (const [x, y] of [
            [b.ax, b.ay],
            [b.bx, b.by],
          ]) {
            expect(inView(v, x, y, b.r, VEIN_BRACKET.inset - 1)).toBe(true);
            expect(y - b.r).toBeGreaterThan(v.y + v.h * VEIN_BRACKET.hud);
            expect(underControl(v, ZONES, x, y, b.r)).toBe(false);
          }
        }
        if (i % 30 === 0) {
          const p = sim.player;
          const sp = len(p.vx, p.vy) || 1;
          sim.debugSpawn("redcell", p.x + (p.vx / sp) * p.r * 8, p.y + (p.vy / sp) * p.r * 8, 12);
          if (sim.creatures.filter((c) => c.alive && c.species.id === "bcell").length < 2) {
            const v = sim.view;
            sim.debugSpawn("bcell", v.x + v.w * 0.5, v.y + v.h * 0.35, 50);
          }
        }
      }
    }
    expect(seen).toBeGreaterThan(0);
  });

  it("locks only with its seam proven, and cancels with nothing owed when its seam is shut", () => {
    let locks = 0;
    for (const seed of [1, 2, 3]) {
      for (const rec of bracketRun(seed).told) {
        if (rec.seamAtLock !== undefined) {
          locks++;
          expect(rec.seamAtLock).toBe(true);
        }
      }
    }
    expect(locks).toBeGreaterThan(0);
    const shut = bracketRun(2, true);
    expect(shut.blocked).toBeGreaterThan(0);
    expect(shut.cancelled.length).toBeGreaterThan(0);
    expect(shut.t.metrics.seamRefused).toBeGreaterThan(0);
    for (const id of shut.cancelled) {
      expect(shut.t["owed"].has(id)).toBe(false);
    }
  });

  it("does no damage between its antibodies or once they start to fade", () => {
    const sim = veinAt(36, 4);
    const host = sim["threatHost"]();
    const p = sim.player;
    const pair = [-1, 1].map((side) => {
      const s = sim.debugSpawn("antibody", p.x, p.y + side * (p.r * 2 + 8), 7);
      s.mode = AB_BRACKET;
      s.timer2 = 0;
      s.tx = s.x;
      s.ty = s.y;
      s.lifetime = 2;
      return s;
    });
    for (let i = 0; i < 60; i++) {
      sim.step(dt, { moveX: 0, moveY: 0, lunge: false });
    }
    expect(sim.drainEvents().filter((e) => e.type === "hit")).toEqual([]);
    const s = pair[0];
    s.lifetime = ANTIBODY.fade * 0.9;
    expect(bracketSpent(s)).toBe(true);
    expect(threats(sim).allowHit(s, host)).toBe(false);
    s.lifetime = ANTIBODY.fade * 1.5;
    expect(bracketSpent(s)).toBe(false);
  });

  it("never looses a feed volley while the bracket is on", () => {
    let fired = 0;
    for (const seed of [1, 2, 3]) {
      const run = bracketRun(seed);
      for (const f of run.fired) {
        fired++;
        expect(f.species).toBe("bcell");
        expect(f.phase).toBe("feed");
        expect(f.count).toBe(2);
      }
      for (const s of run.sim.creatures) {
        if (s.alive && s.species.id === "antibody") {
          expect(s.mode).toBe(AB_BRACKET);
        }
      }
    }
    expect(fired).toBeGreaterThan(0);
  });

  it("looses today's homing volley again when switched off", () => {
    VEIN_BRACKET.on = false;
    onTestFinished(() => {
      VEIN_BRACKET.on = true;
    });
    let shots = 0;
    for (const seed of [1, 2]) {
      const run = bracketRun(seed);
      expect(run.told).toEqual([]);
      for (const s of run.sim.creatures) {
        if (s.alive && s.species.id === "antibody") {
          shots++;
          expect(s.mode).not.toBe(AB_BRACKET);
          expect(s.turn).toBeGreaterThan(0);
        }
      }
      expect(run.fired.length).toBeGreaterThan(0);
    }
    expect(shots).toBeGreaterThan(0);
  });
});

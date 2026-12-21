import { describe, expect, it } from "vite-plus/test";
import { AttackLedger } from "../game/telemetry/attacks.ts";
import { COLONY, colonyOf } from "./colony.ts";
import type { ColonyBoss } from "./colony.ts";
import type { SimEvent } from "./events.ts";
import { len } from "./math.ts";
import { topSpeed } from "./player.ts";
import { Sim } from "./sim.ts";
import { TUNING } from "./tuning.ts";
import type { Creature } from "./types.ts";

const dt = 1 / 60;
const idle = { moveX: 0, moveY: 0, lunge: false };

function colonySim(muts: ReadonlyArray<string> = [], seed = 3): Sim {
  const sim = new Sim({ seed, view: { x: -150, y: -100, w: 300, h: 200 } });
  sim.clearCreatures();
  sim.graceEnabled = false;
  for (const m of muts) {
    sim.applyMutation(m);
  }
  sim.setPlayerRadius(TUNING.criticalRadius + 0.5);
  for (let i = 0; i < Math.ceil(TUNING.boss.warningTime / dt) + 4; i++) {
    sim.step(dt, idle);
  }
  sim.drainEvents();
  return sim;
}

/** A wide view on the swimmer, so every warning she starts is readable. */
function watch(sim: Sim): void {
  const p = sim.player;
  sim.setView({ x: p.x - 1400, y: p.y - 1400, w: 2800, h: 2800 });
}

function stepN(sim: Sim, n: number, input = idle): Array<SimEvent> {
  const out: Array<SimEvent> = [];
  for (let i = 0; i < n; i++) {
    watch(sim);
    sim.step(dt, input);
    out.push(...sim.drainEvents());
  }
  return out;
}

function cells(sim: Sim): Array<Creature> {
  const boss = sim.bossCreature();
  return sim.creatures.filter((c) => boss && c.alive && c.parentId === boss.id);
}

function col(sim: Sim): ColonyBoss {
  return colonyOf(sim.boss)!;
}

/** Steps until her next warning of this kind starts, with the swimmer held at (x, y) from her centre if given. */
function nextTell(
  sim: Sim,
  kind: "streamer" | "burst",
  hold?: { gap: number; bearing?: number },
): Array<SimEvent> {
  const boss = sim.bossCreature()!;
  const out: Array<SimEvent> = [];
  for (let i = 0; i < 60 * 30; i++) {
    if (hold) {
      const a = hold.bearing ?? Math.atan2(-boss.y, -boss.x);
      const p = sim.player;
      const d = boss.r + p.r + hold.gap;
      p.x = boss.x + Math.cos(a) * d;
      p.y = boss.y + Math.sin(a) * d;
      p.vx = 0;
      p.vy = 0;
    }
    const ev = stepN(sim, 1);
    out.push(...ev);
    if (ev.some((e) => e.type === "colonyAttack" && e.kind === kind && e.phase === "tell")) {
      return out;
    }
  }
  throw new Error(`no ${kind} tell`);
}

function fightOn(sim: Sim): void {
  for (let i = 0; i < 600 && col(sim).stateName() === "arrive"; i++) {
    stepN(sim, 1);
  }
}

describe("the Colony: fixed size, Streamer and Burst (SYL-80)", () => {
  it("keeps one size the whole fight: a cell eaten, a hit taken, nothing changes her radius", () => {
    const sim = colonySim();
    const boss = sim.bossCreature()!;
    const r = boss.r;
    expect(r).toBeCloseTo(COLONY.radius, 6);
    fightOn(sim);
    sim.godMode = true;
    let eaten = 0;
    const p = sim.player;
    for (let i = 0; i < 60 * 40 && eaten < 12; i++) {
      const c = cells(sim)[0];
      if (c) {
        p.x = c.x;
        p.y = c.y;
        p.vx = 0;
        p.vy = 0;
      }
      for (const e of stepN(sim, 1)) {
        if (e.type === "eat" && e.species === "nodule") {
          eaten++;
        }
        expect(e.type).not.toBe("bossShrink");
      }
      expect(boss.r).toBe(r);
    }
    expect(eaten).toBeGreaterThanOrEqual(12);
    expect(p.r).toBeLessThan(boss.r);
  });

  it("grows the swimmer by a fixed share of her spawn area per cell, scaled by biomass", () => {
    const sim = colonySim(["enzymes", "enzymes"]);
    const boss = sim.bossCreature()!;
    fightOn(sim);
    const gain = col(sim).partGain();
    expect(gain).toBeCloseTo(COLONY.cellGain * COLONY.radius * COLONY.radius, 6);
    const p = sim.player;
    sim.godMode = true;
    for (let i = 0; i < 60 * 30; i++) {
      const c = cells(sim)[0];
      if (!c) {
        stepN(sim, 1);
        continue;
      }
      p.x = c.x;
      p.y = c.y;
      p.vx = 0;
      p.vy = 0;
      const ev = stepN(sim, 1);
      const eat = ev.find((e) => e.type === "eat" && e.species === "nodule");
      if (eat?.type === "eat") {
        const f = TUNING.frenzy;
        const frenzy = 1 + Math.min(f.biomassCap, f.biomassPerStack * eat.frenzy);
        expect(eat.gain).toBeCloseTo(gain * sim.stats.biomassMult * frenzy, 3);
        expect(boss.r).toBeCloseTo(COLONY.radius, 6);
        return;
      }
    }
    throw new Error("no cell eaten");
  });

  it("fights only with Streamer and Burst, one at a time, and every loose cell comes off an attack whose danger is over", () => {
    const sim = colonySim();
    sim.godMode = true;
    const boss = sim.bossCreature()!;
    const kinds = new Set<string>();
    let open: string | null = null;
    let ended = 0;
    let cellsSeen = new Set<number>();
    const p = sim.player;
    for (let i = 0; i < 60 * 90; i++) {
      const a = (i / 600) * Math.PI;
      const d = boss.r + p.r + (i % 1200 < 600 ? 90 : 650);
      p.x = boss.x + Math.cos(a) * d;
      p.y = boss.y + Math.sin(a) * d;
      p.vx = 0;
      p.vy = 0;
      for (const e of stepN(sim, 1)) {
        if (e.type === "colonyAttack") {
          kinds.add(e.kind);
          if (e.phase === "tell") {
            expect(open).toBeNull();
            open = e.kind;
          } else if (e.phase === "end" || e.phase === "cancel") {
            expect(open).toBe(e.kind);
            open = null;
            ended++;
          }
        }
        expect([
          "bossSplit",
          "bossBloom",
          "bossSurge",
          "bossTelegraph",
          "bossShrink",
        ]).not.toContain(e.type);
      }
      for (const c of sim.creatures) {
        if (!c.alive || c.id === boss.id) {
          continue;
        }
        expect(c.species.id).toBe("nodule");
        expect(c.parentId).toBe(boss.id);
        if (!cellsSeen.has(c.id)) {
          cellsSeen.add(c.id);
          expect(open === null || col(sim).attackView(sim.time)?.phase === "warn").toBe(true);
          expect(c.r).toBeLessThan(p.r);
        }
      }
    }
    expect([...kinds].sort()).toEqual(["burst", "streamer"]);
    expect(ended).toBeGreaterThan(20);
    expect(cellsSeen.size).toBeGreaterThan(100);
    cellsSeen = new Set();
  });

  it("aims the Streamer where the swimmer was when its warning began and hurts one who stays on the line, for one pip", () => {
    const sim = colonySim();
    fightOn(sim);
    const boss = sim.bossCreature()!;
    const p = sim.player;
    nextTell(sim, "streamer", { gap: 500 });
    const tellAt = sim.time;
    const at = { x: p.x, y: p.y };
    const view = col(sim).attackView(sim.time)!;
    expect(view.kind).toBe("streamer");
    const aim = Math.atan2(at.y - boss.y, at.x - boss.x);
    expect(Math.abs(view.aim - aim)).toBeLessThan(1e-6);
    p.invuln = 0;
    const pips = p.capsid;
    const hits: Array<Extract<SimEvent, { type: "hit" }>> = [];
    let fireAt = -1;
    for (let i = 0; i < 60 * 3 && hits.length === 0; i++) {
      p.x = at.x;
      p.y = at.y;
      p.vx = 0;
      p.vy = 0;
      for (const e of stepN(sim, 1)) {
        if (e.type === "colonyAttack" && e.phase === "fire") {
          fireAt = sim.time;
        }
        if (e.type === "hit") {
          hits.push(e);
        }
      }
    }
    expect(fireAt - tellAt).toBeCloseTo(COLONY.streamerWarn, 1);
    expect(hits).toHaveLength(1);
    expect(hits[0].bySpecies).toBe("streamer");
    expect(hits[0].byParent).toBe(boss.id);
    expect(p.capsid).toBe(pips - 1);
  });

  it("misses a swimmer who leaves the line during the warning, then breaks into cells only after it goes cold", () => {
    const sim = colonySim();
    fightOn(sim);
    const boss = sim.bossCreature()!;
    const p = sim.player;
    nextTell(sim, "streamer", { gap: 500 });
    const v = col(sim).attackView(sim.time)!;
    const side = v.aim + Math.PI / 2;
    const ox = p.x + Math.cos(side) * (v.hw + p.r * 2);
    const oy = p.y + Math.sin(side) * (v.hw + p.r * 2);
    p.invuln = 0;
    let endAt = -1;
    let firstCell = -1;
    const before = new Set(cells(sim).map((c) => c.id));
    for (let i = 0; i < 60 * 4 && firstCell < 0; i++) {
      p.x = ox;
      p.y = oy;
      p.vx = 0;
      p.vy = 0;
      for (const e of stepN(sim, 1)) {
        expect(e.type).not.toBe("hit");
        if (e.type === "colonyAttack" && e.kind === "streamer" && e.phase === "end") {
          endAt = sim.time;
        }
      }
      if (firstCell < 0 && cells(sim).some((c) => !before.has(c.id))) {
        firstCell = sim.time;
      }
    }
    expect(endAt).toBeGreaterThan(0);
    expect(firstCell - endAt).toBeGreaterThanOrEqual(COLONY.streamerCool - dt);
    const line = cells(sim).filter((c) => !before.has(c.id));
    expect(line.length).toBeGreaterThan(8);
    expect(boss.r).toBeCloseTo(COLONY.radius, 6);
  });

  it("Bursts at a swimmer close to her, pops a ring that hurts inside it, and waits for the patch to regrow", () => {
    const sim = colonySim();
    fightOn(sim);
    const p = sim.player;
    const boss = sim.bossCreature()!;
    const bearing = Math.atan2(-boss.y, -boss.x);
    nextTell(sim, "burst", { gap: 60, bearing });
    const tellAt = sim.time;
    p.invuln = 0;
    const hits: Array<Extract<SimEvent, { type: "hit" }>> = [];
    let popAt = -1;
    for (let i = 0; i < 60 * 2; i++) {
      const d = boss.r + p.r + 60;
      p.x = boss.x + Math.cos(bearing) * d;
      p.y = boss.y + Math.sin(bearing) * d;
      p.vx = 0;
      p.vy = 0;
      for (const e of stepN(sim, 1)) {
        if (e.type === "colonyAttack" && e.kind === "burst" && e.phase === "fire") {
          popAt = sim.time;
        }
        if (e.type === "hit") {
          hits.push(e);
        }
      }
    }
    expect(popAt - tellAt).toBeCloseTo(COLONY.burstWarn, 1);
    expect(hits).toHaveLength(1);
    expect(hits[0].bySpecies).toBe("burst");
    expect(col(sim).patchView(sim.time)!.regrow).toBeGreaterThan(0);
    sim.godMode = true;
    let next = -1;
    for (let i = 0; i < 60 * 8 && next < 0; i++) {
      const d = boss.r + p.r + 60;
      p.x = boss.x + Math.cos(bearing) * d;
      p.y = boss.y + Math.sin(bearing) * d;
      for (const e of stepN(sim, 1)) {
        if (e.type === "colonyAttack" && e.kind === "burst" && e.phase === "fire") {
          next = sim.time;
        }
      }
    }
    expect(next - popAt).toBeGreaterThanOrEqual(COLONY.burstCooldown - dt);
  });

  it("spares a swimmer who backs out of the Burst during its warning and throws her cells out past him", () => {
    const sim = colonySim();
    fightOn(sim);
    const p = sim.player;
    const boss = sim.bossCreature()!;
    const bearing = Math.atan2(-boss.y, -boss.x);
    nextTell(sim, "burst", { gap: 60, bearing });
    const v = col(sim).attackView(sim.time)!;
    const away = v.pop + p.r + 20;
    p.x = v.px + Math.cos(bearing) * away;
    p.y = v.py + Math.sin(bearing) * away;
    p.invuln = 0;
    const before = new Set(cells(sim).map((c) => c.id));
    let thrown: Array<Creature> = [];
    for (let i = 0; i < 60 * 2 && thrown.length === 0; i++) {
      p.vx = 0;
      p.vy = 0;
      for (const e of stepN(sim, 1)) {
        expect(e.type).not.toBe("hit");
      }
      thrown = cells(sim).filter((c) => !before.has(c.id));
    }
    expect(thrown).toHaveLength(COLONY.burstCells);
    sim.godMode = true;
    stepN(sim, 50);
    const far = thrown.filter((c) => len(c.x - v.px, c.y - v.py) > len(p.x - v.px, p.y - v.py));
    expect(far.length).toBeGreaterThan(COLONY.burstCells / 2);
  });

  it("loose cells drift, then swim home and rejoin her; none fades or vanishes in place", () => {
    const sim = colonySim();
    sim.godMode = true;
    fightOn(sim);
    const boss = sim.bossCreature()!;
    const p = sim.player;
    const born = new Map<number, number>();
    const gone: Array<{ d: number; age: number }> = [];
    for (let i = 0; i < 60 * 40; i++) {
      p.x = boss.x + boss.r + p.r + 600;
      p.y = boss.y;
      const live = new Map(cells(sim).map((c) => [c.id, c] as const));
      const last = new Map(
        [...live].map(([id, c]) => [id, len(c.x - boss.x, c.y - boss.y) - boss.r]),
      );
      const eaten = new Set<number>();
      for (const e of stepN(sim, 1)) {
        if (e.type === "eat") {
          eaten.add(e.id);
        }
      }
      for (const c of cells(sim)) {
        if (!born.has(c.id)) {
          born.set(c.id, sim.time);
        }
      }
      for (const [id, d] of last) {
        if (!sim.creatureById(id)?.alive && !eaten.has(id)) {
          gone.push({ d, age: sim.time - born.get(id)! });
        }
      }
    }
    expect(gone.length).toBeGreaterThan(40);
    for (const g of gone) {
      expect(g.d).toBeLessThan(40);
      expect(g.age).toBeGreaterThan(COLONY.cellDrift);
    }
  });

  it("never gets worse with time: her warnings keep their length and her rhythm does not quicken", () => {
    const sim = colonySim();
    sim.godMode = true;
    fightOn(sim);
    const boss = sim.bossCreature()!;
    const p = sim.player;
    const tells: Array<{ t: number; lead: number; kind: string }> = [];
    for (let i = 0; i < 60 * 120; i++) {
      p.x = boss.x + boss.r + p.r + 600;
      p.y = boss.y;
      for (const e of stepN(sim, 1)) {
        if (e.type === "colonyAttack" && e.phase === "tell") {
          tells.push({ t: sim.time, lead: e.lead, kind: e.kind });
        }
      }
    }
    const gaps = tells.slice(1).map((x, i) => x.t - tells[i].t);
    const half = Math.floor(gaps.length / 2);
    const mean = (a: Array<number>) => a.reduce((s, x) => s + x, 0) / a.length;
    expect(mean(gaps.slice(half))).toBeGreaterThan(mean(gaps.slice(0, half)) * 0.9);
    for (const x of tells) {
      expect(x.lead).toBeCloseTo(x.kind === "streamer" ? COLONY.streamerWarn : COLONY.burstWarn, 6);
    }
    expect(Math.max(...gaps)).toBeLessThan(3.5);
  });

  it("outgrowing her cancels damage due in the same step, then she turns edible and flees as before", () => {
    const sim = colonySim();
    fightOn(sim);
    const boss = sim.bossCreature()!;
    const p = sim.player;
    nextTell(sim, "streamer", { gap: 500 });
    const at = { x: p.x, y: p.y };
    p.invuln = 0;
    let crossed = false;
    const ev: Array<SimEvent> = [];
    for (let i = 0; i < 60 * 3 && !crossed; i++) {
      p.x = at.x;
      p.y = at.y;
      p.vx = 0;
      p.vy = 0;
      watch(sim);
      sim.step(dt, idle);
      const step = sim.drainEvents();
      ev.push(...step);
      const v = col(sim).attackView(sim.time);
      const pr = p.r * TUNING.capsid.damageHitboxScale;
      if (v?.phase === "live" && v.tip >= len(at.x - v.x0, at.y - v.y0) - v.hw - pr) {
        sim.setPlayerRadius(boss.r + 1);
        col(sim).playerGrew(sim.bossHost());
        crossed = true;
      }
    }
    expect(crossed).toBe(true);
    ev.push(...stepN(sim, 30));
    expect(ev.some((e) => e.type === "hit")).toBe(false);
    expect(ev.some((e) => e.type === "bossEdible" && e.edible)).toBe(true);
    expect(col(sim).stateName()).toBe("flee");
    expect(col(sim).attackView(sim.time)).toBeNull();
    const swim = topSpeed(p.r, sim.stats);
    p.x = boss.x - boss.r - p.r * 3;
    p.y = boss.y;
    stepN(sim, 60);
    expect(len(boss.vx, boss.vy)).toBeCloseTo(swim * COLONY.fleeSpeedFactor, 0);
    p.x = boss.x;
    p.y = boss.y;
    expect(stepN(sim, 1).some((e) => e.type === "bossDevour")).toBe(true);
  });

  it("widens the fight camera from 720 to 1,250, keeps the growing swimmer inside it, and returns to 875 for the Hunt", () => {
    const sim = colonySim();
    sim.godMode = true;
    const c = col(sim);
    stepN(sim, 1);
    expect(c.viewShort()).toBeLessThan(760);
    fightOn(sim);
    stepN(sim, 300);
    expect(c.viewShort()).toBeGreaterThan(1200);
    expect(c.meterSpan()).toBeCloseTo((1.08 * COLONY.radius) / (TUNING.criticalRadius + 0.5), 6);
    sim.setPlayerRadius(200);
    stepN(sim, 1);
    expect((2 * sim.player.r) / c.viewShort()).toBeLessThanOrEqual(COLONY.viewPlayer + 1e-6);
    sim.setPlayerRadius(COLONY.radius + 2);
    stepN(sim, 300);
    expect(c.stateName()).toBe("flee");
    expect(c.viewShort()).toBeLessThan(1600);
  });

  it("reads Feast growth as bonus: her base stays her arrival size while the bar spans her whole size", () => {
    const sim = colonySim();
    const boss = sim.bossCreature()!;
    const c = col(sim);
    stepN(sim, 1);
    const span0 = c.meterSpan();
    c.feed(sim.bossHost(), boss.r * boss.r * 0.21);
    stepN(sim, 1);
    expect(c.meterBase()).toBeCloseTo(COLONY.radius, 6);
    expect(boss.r).toBeCloseTo(COLONY.radius * 1.1, 6);
    expect(c.meterSpan()).toBeCloseTo(span0 * 1.1, 6);
    expect(c.partGain()).toBeCloseTo(COLONY.cellGain * COLONY.radius * COLONY.radius, 6);
  });

  it("names Streamer and Burst in the attack record and credits their hits to them, not her body", () => {
    const rec: Array<{ kind: string; fields: Record<string, unknown> }> = [];
    const ledger = new AttackLedger((kind, fields) =>
      rec.push({ kind, fields: fields as Record<string, unknown> }),
    );
    const sim = colonySim();
    fightOn(sim);
    const boss = sim.bossCreature()!;
    const p = sim.player;
    const feed = (ev: Array<SimEvent>) => {
      for (const e of ev) {
        ledger.onEvent(e, sim);
      }
    };
    feed(nextTell(sim, "streamer", { gap: 500 }));
    const at = { x: p.x, y: p.y };
    p.invuln = 0;
    let link: ReturnType<AttackLedger["link"]> = null;
    for (let i = 0; i < 60 * 3 && !link; i++) {
      p.x = at.x;
      p.y = at.y;
      const ev = stepN(sim, 1);
      feed(ev);
      for (const e of ev) {
        if (e.type === "hit") {
          link = ledger.link(e.byId, sim.time, e.arcId, e.byParent ?? e.attackId);
        }
      }
    }
    expect(link?.kind).toBe("streamer");
    expect(link?.tellS).toBeCloseTo(COLONY.streamerWarn, 1);
    let ended = false;
    for (let i = 0; i < 60 * 2 && !ended; i++) {
      const ev = stepN(sim, 1);
      feed(ev);
      ended = ev.some(
        (e) => e.type === "colonyAttack" && e.kind === "streamer" && e.phase === "end",
      );
    }
    expect(ended).toBe(true);
    const done = rec.filter((r) => r.kind === "attack").map((r) => r.fields);
    expect(done.some((f) => f.kind === "streamer" && f.out === "hit" && f.actor === "colony")).toBe(
      true,
    );
    expect(ledger.link(boss.id, sim.time)).toBeNull();
  });
});

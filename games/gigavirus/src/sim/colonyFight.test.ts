import { describe, expect, it } from "vite-plus/test";
import { AttackLedger } from "../game/telemetry/attacks.ts";
import type { EventFields, EventName } from "../game/telemetry/schema.ts";
import { COLONY, colonyFocus, colonyOf } from "./colony.ts";
import { viewFor } from "./bot.ts";
import type { ColonyBoss } from "./colony.ts";
import type { SimEvent } from "./events.ts";
import { len } from "./math.ts";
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
  return sim.creatures.filter(
    (c) => boss && c.alive && c.parentId === boss.id && c.species.id === "nodule",
  );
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

function face(a: number) {
  return { moveX: Math.cos(a), moveY: Math.sin(a), lunge: false };
}

interface Row<K extends EventName> {
  kind: K;
  fields: EventFields[K];
}

function isAttack(row: Row<EventName>): row is Row<"attack"> {
  return row.kind === "attack";
}

function mean(a: Array<number>): number {
  return a.reduce((s, x) => s + x, 0) / a.length;
}

/** Phone swimmer at the dish wall: idle to her first warning, wait 0.4 s, then hold one heading. */
function wallAttempt(heading: number) {
  const sim = new Sim({ seed: 3, stageId: "dish" });
  sim.setTouchInput(true);
  sim.clearCreatures();
  sim.graceEnabled = false;
  sim.setPlayerRadius(TUNING.criticalRadius + 0.5);
  const p = sim.player;
  p.x = sim.arenaR - p.r;
  p.y = 0;
  let tellAt = -1;
  let aim = 0;
  let burst = false;
  for (let i = 0; i < 60 * 20; i++) {
    const t = tellAt < 0 ? -1 : i - tellAt - Math.round(COLONY.burstReact / dt);
    const input =
      t > 0
        ? { moveX: Math.cos(aim + heading), moveY: Math.sin(aim + heading), lunge: false }
        : idle;
    const b = sim.bossCreature();
    if (b && sim.boss?.viewShort) {
      const w = sim.boss.viewShort();
      const h = (w * 681) / 393;
      const k = colonyFocus(p.x, p.y, b.x, b.y, b.r, w);
      sim.setView({ x: p.x + (b.x - p.x) * k - w / 2, y: p.y + (b.y - p.y) * k - h / 2, w, h });
    } else {
      sim.setView(viewFor(sim, 393 / 681));
    }
    sim.step(dt, input);
    for (const e of sim.drainEvents()) {
      if (e.type === "colonyAttack" && e.phase === "tell" && tellAt < 0) {
        tellAt = i;
        burst = e.kind === "burst";
        aim = col(sim).attackView(sim.time)!.aim;
      }
      if (e.type === "hit") {
        return { hit: true, burst };
      }
      if (e.type === "colonyAttack" && e.phase === "end" && tellAt >= 0) {
        return { hit: false, burst };
      }
    }
  }
  throw new Error("no attack ended");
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
    const cellsSeen = new Set<number>();
    const p = sim.player;
    const r = p.r;
    for (let i = 0; i < 60 * 90; i++) {
      sim.setPlayerRadius(r);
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
        if (c.species.id === "satellite" || c.species.id === "satbud") {
          continue;
        }
        expect(c.species.id).toBe("nodule");
        expect(c.parentId).toBe(boss.id);
        if (!cellsSeen.has(c.id)) {
          cellsSeen.add(c.id);
          expect(col(sim).attackView(sim.time)?.phase).not.toBe("live");
          expect(c.r).toBeLessThan(p.r);
        }
      }
    }
    expect(kinds.has("burst") && kinds.has("streamer")).toBe(true);
    expect([...kinds].every((k) => ["burst", "streamer", "satellite"].includes(k))).toBe(true);
    expect(ended).toBeGreaterThan(20);
    expect(cellsSeen.size).toBeGreaterThan(100);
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

  it("misses a swimmer who leaves the line during the warning, goes cold, then snaps back into her and leaves a handful of stragglers that swim home", () => {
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
    expect(line).toHaveLength(COLONY.streamerStragglers);
    const ids = line.map((c) => c.id);
    for (const c of line) {
      const along = (c.x - v.x0) * Math.cos(v.aim) + (c.y - v.y0) * Math.sin(v.aim);
      const across = -(c.x - v.x0) * Math.sin(v.aim) + (c.y - v.y0) * Math.cos(v.aim);
      expect(along).toBeGreaterThan(0);
      expect(along).toBeLessThan(v.reach);
      expect(Math.abs(across)).toBeLessThan(v.hw + c.r * 2);
    }
    const rope = () =>
      col(sim)
        .attackViews(sim.time)
        .find((a) => a.kind === "streamer" && a.phase === "cool");
    expect(rope()!.tip).toBeLessThan(v.reach);
    expect(
      col(sim)
        .dangerShapes(sim.time)
        .filter((d) => d.seg && d.seg[0] === v.x0 && d.seg[1] === v.y0 && d.seg[2] === v.x1),
    ).toEqual([]);
    let tip = rope()!.tip;
    let gone = -1;
    for (let i = 0; i < 60 && gone < 0; i++) {
      stepN(sim, 1);
      const r = rope();
      if (!r) {
        gone = sim.time - firstCell;
      } else {
        expect(r.tip).toBeLessThanOrEqual(tip);
        tip = r.tip;
      }
    }
    expect(gone).toBeGreaterThan(0);
    expect(gone).toBeLessThanOrEqual(COLONY.streamerRetract + dt);
    const home = new Set<number>();
    for (let i = 0; i < 60 * 6; i++) {
      for (const e of stepN(sim, 1)) {
        if (e.type === "bossReabsorb" || e.type === "eat") {
          home.add(e.id);
        }
      }
    }
    expect(ids.every((id) => home.has(id))).toBe(true);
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
    expect(popAt - tellAt).toBeGreaterThanOrEqual(COLONY.burstWarn - dt);
    expect(popAt - tellAt).toBeLessThanOrEqual(COLONY.burstWarnMax + dt);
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

  it("lets a swimmer who walked in, then reacts 0.4 s late, steer out of the Burst without DASH; her cells land outside the ring", () => {
    for (const seed of [1, 2, 3, 4]) {
      const sim = colonySim([], seed);
      fightOn(sim);
      const p = sim.player;
      const boss = sim.bossCreature()!;
      const toHer = () => Math.atan2(boss.y - p.y, boss.x - p.x);
      sim.godMode = true;
      let tell = false;
      for (let round = 0; round < 20 && !tell; round++) {
        nextTell(sim, "streamer", { gap: 230 });
        while (col(sim).attackView(sim.time)) {
          stepN(sim, 1);
        }
        for (let i = 0; i < 60 && !tell; i++) {
          const ev = stepN(sim, 1, face(toHer()));
          const t = ev.find((e) => e.type === "colonyAttack" && e.phase === "tell");
          if (t?.type === "colonyAttack") {
            tell = t.kind === "burst";
            break;
          }
        }
      }
      expect(tell).toBe(true);
      const inward = -(p.vx * Math.cos(toHer() + Math.PI) + p.vy * Math.sin(toHer() + Math.PI));
      expect(inward).toBeGreaterThan(0);
      sim.godMode = false;
      p.invuln = 0;
      const v = col(sim).attackView(sim.time)!;
      const ev = stepN(sim, Math.round(COLONY.burstReact / dt));
      let before: Set<number> | null = null;
      let thrown: Array<Creature> = [];
      for (let i = 0; i < 60 * 3 && thrown.length === 0; i++) {
        const step = stepN(sim, 1, face(toHer() + Math.PI));
        ev.push(...step);
        if (
          !before &&
          step.some((e) => e.type === "colonyAttack" && e.kind === "burst" && e.phase === "end")
        ) {
          before = new Set(cells(sim).map((c) => c.id));
        }
        if (before) {
          thrown = cells(sim).filter((c) => !before!.has(c.id));
        }
      }
      expect(ev.filter((e) => e.type === "hit")).toEqual([]);
      expect(
        ev.some((e) => e.type === "colonyAttack" && e.kind === "burst" && e.phase === "fire"),
      ).toBe(true);
      expect(thrown).toHaveLength(COLONY.burstCells);
      sim.godMode = true;
      stepN(sim, 50);
      const far = thrown.filter((c) => c.alive && len(c.x - v.px, c.y - v.py) > v.pop);
      expect(far.length).toBeGreaterThan(COLONY.burstCells / 2);
    }
  });

  it("at the dish wall, where backing straight away is blocked, a phone swimmer reacting 0.4 s late still steers out sideways", () => {
    const runs = Array.from({ length: 36 }, (_, i) => wallAttempt((i / 36) * Math.PI * 2));
    expect(runs[0].burst).toBe(true);
    expect(runs.filter((r) => !r.hit).length).toBeGreaterThan(0);
  });

  it("a bite that outgrows her wins over her body touched in the same step; without the cell the body hits", () => {
    for (const withCell of [true, false]) {
      const sim = colonySim();
      fightOn(sim);
      const p = sim.player;
      const boss = sim.bossCreature()!;
      sim.godMode = true;
      let cell: Creature | undefined;
      for (let i = 0; i < 60 * 30 && !cell; i++) {
        nextTell(sim, "streamer", { gap: 400 });
        while (col(sim).attackView(sim.time) || cells(sim).length === 0) {
          stepN(sim, 1);
        }
        cell = cells(sim)[0];
      }
      sim.godMode = false;
      p.invuln = 0;
      p.capsid = 1;
      sim.setPlayerRadius(boss.r - 0.1);
      const top = sim.topSpeed();
      const hitDist = (boss.r + p.r) * TUNING.capsid.damageHitboxScale;
      const bite = p.r + 0.9 * cell!.r;
      const nd = len(cell!.x - boss.x, cell!.y - boss.y);
      const td = hitDist - 1;
      const a =
        Math.atan2(cell!.y - boss.y, cell!.x - boss.x) +
        Math.acos((nd ** 2 + td ** 2 - (bite - 4) ** 2) / (2 * nd * td));
      const d = hitDist - 1 + top * dt;
      p.x = boss.x + Math.cos(a) * d;
      p.y = boss.y + Math.sin(a) * d;
      p.vx = -top * Math.cos(a);
      p.vy = -top * Math.sin(a);
      expect(len(p.x - boss.x, p.y - boss.y)).toBeGreaterThan(hitDist);
      expect(len(p.x - cell!.x, p.y - cell!.y)).toBeGreaterThan(bite);
      if (!withCell) {
        for (const c of sim.creatures) {
          if (c.parentId === boss.id) {
            c.alive = false;
          }
        }
      }
      const ev = stepN(sim, 1, { moveX: -Math.cos(a), moveY: -Math.sin(a), lunge: false });
      expect(len(p.x - boss.x, p.y - boss.y)).toBeLessThan(hitDist);
      const types = ev.map((e) => e.type);
      if (withCell) {
        expect(types).toContain("bossEdible");
        expect(types).not.toContain("hit");
        expect(p.alive).toBe(true);
      } else {
        expect(types).toContain("hit");
        expect(types).not.toContain("bossEdible");
      }
    }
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
    const r = p.r;
    for (let i = 0; i < 60 * 120; i++) {
      p.x = boss.x + boss.r + p.r + 600;
      p.y = boss.y;
      sim.setPlayerRadius(r);
      for (const e of stepN(sim, 1)) {
        if (e.type === "colonyAttack" && e.phase === "tell" && e.kind !== "satellite") {
          tells.push({ t: sim.time, lead: e.lead, kind: e.kind });
        }
      }
    }
    const gaps = tells.slice(1).map((x, i) => x.t - tells[i].t);
    const half = Math.floor(gaps.length / 2);
    expect(mean(gaps.slice(half))).toBeGreaterThan(mean(gaps.slice(0, half)) * 0.9);
    for (const x of tells) {
      expect(x.lead).toBeCloseTo(x.kind === "streamer" ? COLONY.streamerWarn : COLONY.burstWarn, 6);
    }
    expect(Math.max(...gaps)).toBeLessThan(3.5);
  });

  it("outgrowing her cancels damage due in the same step, then she breaks into chunks", () => {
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
    expect(ev.some((e) => e.type === "colonyBreak" && e.count === COLONY.chunks)).toBe(true);
    expect(col(sim).partsLeft()).toBe(COLONY.chunks);
  });

  it("widens the fight camera from 720 to 1,625, keeps the growing swimmer inside it, and returns to 875 for the Hunt", () => {
    const sim = colonySim();
    sim.godMode = true;
    const c = col(sim);
    stepN(sim, 1);
    expect(c.viewShort()).toBeLessThan(760);
    fightOn(sim);
    stepN(sim, 300);
    expect(c.viewShort()).toBeGreaterThan(1560);
    expect(c.viewShort()).toBeLessThanOrEqual(COLONY.viewFight);
    expect(c.meterSpan()).toBeCloseTo((1.08 * COLONY.radius) / (TUNING.criticalRadius + 0.5), 6);
    sim.setPlayerRadius(200);
    stepN(sim, 1);
    expect((2 * sim.player.r) / c.viewShort()).toBeLessThanOrEqual(COLONY.viewPlayer + 1e-6);
    sim.setPlayerRadius(COLONY.radius + 2);
    stepN(sim, 300);
    expect(c.stateName()).toBe("flee");
    expect(c.viewShort()).toBeLessThan(Math.max(1600, (2 * sim.player.r) / COLONY.viewPlayer + 1));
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
    const done: Array<EventFields["attack"]> = [];
    const ledger = new AttackLedger((kind, fields) => {
      const row = { kind, fields: { ...fields } };
      if (isAttack(row)) {
        done.push(row.fields);
      }
    });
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
    expect(done.some((f) => f.kind === "streamer" && f.out === "hit" && f.actor === "colony")).toBe(
      true,
    );
    expect(ledger.link(boss.id, sim.time)).toBeNull();
  });
});

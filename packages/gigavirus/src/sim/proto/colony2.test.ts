import { describe, expect, it } from "vite-plus/test";
import { wrapAngle } from "../math.ts";
import { Sim } from "../sim.ts";
import {
  ADAPTED_KIT,
  C2,
  C2_SPORE,
  COLONY2,
  c2Intensity,
  c2Phase,
  c2RunRecord,
  gateLaneHalf,
  protoConfig,
  protoKit,
  pxPerUnit,
} from "./colony2.ts";
import type { C2Pattern } from "./colony2.ts";
import type { C2CastLog, C2RunRecord } from "./colony2.ts";
import { ProtoPilot } from "./pilot.ts";

interface Played {
  record: C2RunRecord;
  casts: Array<C2CastLog>;
}

function play(kit: string, seed: number, intensity: string, phase: number, tank: boolean): Played {
  const cfg = protoConfig(kit, undefined, phase, tank, intensity);
  const sim = new Sim({ seed, proto: cfg });
  if (tank) {
    sim.player.capsid = 999;
    sim.player.maxCapsid = 999;
  }
  const pilot = new ProtoPilot({ seed, wander: tank ? 1 : 0.3 });
  let won = false;
  for (let i = 0; i < 60 * (tank ? 45 : 150); i++) {
    sim.step(1 / 60, pilot.input(sim));
    sim.drainEvents();
    if (sim.phase === "outbreak") {
      won = true;
      break;
    }
    if (!sim.player.alive) {
      break;
    }
  }
  const c2 = sim.c2;
  if (!c2) {
    throw new Error("no colony");
  }
  return { record: c2RunRecord(c2, cfg, seed, won, sim.time), casts: c2.stats.casts };
}

describe("colony2 route admission", () => {
  it("keeps every promised lane at least 60 CSS px wide and rarely falls back", () => {
    const casts: Array<C2CastLog> = [];
    for (const intensity of ["gentle", "harsh"]) {
      for (let phase = 0; phase < 3; phase++) {
        for (let seed = 1; seed <= 4; seed++) {
          casts.push(...play("fresh", seed, intensity, phase, true).casts);
        }
      }
    }
    const lanes = casts.filter(
      (c) =>
        (c.pattern === "ring" || c.pattern === "twins" || c.pattern === "bloom") && c.gapCss >= 0,
    );
    expect(lanes.length).toBeGreaterThan(100);
    expect(Math.min(...lanes.map((c) => c.gapCss))).toBeGreaterThanOrEqual(60);
    expect(new Set(casts.map((c) => c.pattern))).toEqual(
      new Set(["ring", "twins", "pinwheel", "sweep", "bloom"]),
    );
    const fallbacks = casts.filter((c) => c.admit === "fallback").length;
    expect(fallbacks / casts.length).toBeLessThan(0.02);
    const passages = casts.flatMap((c) => (c.passageCss >= 0 ? [c.passageCss] : []));
    expect(passages.filter((v) => v < C2.passageCss).length / passages.length).toBeLessThan(0.01);
  });
});

describe("colony2 dodger", () => {
  it("devours the Colony as Fresh and Evolved on Gentle and logs the two rates", () => {
    for (const kit of ["fresh", "evolved"]) {
      const { record } = play(kit, 1, "gentle", 0, false);
      expect(record.won).toBe(true);
      expect(record.phaseReached).toBe(3);
      expect(record.hitsTaken).toBeLessThanOrEqual(1);
      expect(record.converted).toBeGreaterThan(0.9);
      expect(record.perAttack.map((a) => a.pattern)).toContain("bloom");
      expect(record.v).toBe(3);
      expect(record.capsid).toBe(kit === "fresh" ? 3 : 5);
      expect(record.entryPips).toBe(record.capsid);
      expect(record.result).toBe("devoured");
      expect(record.reversalSeen).toBe(true);
      expect(record.daughtersCaught).toBe(2);
      expect(record.patternHits + record.rindHits).toBe(record.hitsTaken);
      expect(record.openings.length).toBe(record.opened);
      expect(record.openings.filter((o) => o.outcome === "taken").length).toBe(record.landed);
      for (const [i, o] of record.openings.entries()) {
        expect(o.t).toBeGreaterThanOrEqual(i > 0 ? record.openings[i - 1].t : 0);
      }
      for (const a of record.perAttack) {
        expect(a.rate).toBe(a.casts > 0 ? a.hits / a.casts : 0);
      }
    }
  });
});

function longestRun(order: ReadonlyArray<C2Pattern>, p: C2Pattern): number {
  let best = 0;
  let run = 0;
  for (const q of order) {
    run = q === p ? run + 1 : 0;
    best = Math.max(best, run);
  }
  return best;
}

describe("colony2 steering", () => {
  it("keeps the first Ring stationary-safe, then lights an off-bearing lane that standing still cannot use", () => {
    for (const id of ["gentle", "standard", "harsh"]) {
      const intensity = c2Intensity(id);
      let askedAll = 0;
      let laterAll = 0;
      for (let seed = 1; seed <= 3; seed++) {
        const sim = new Sim({ seed, proto: protoConfig("fresh", undefined, 0, false, id) });
        const pilot = new ProtoPilot({ seed, wander: 0.3 });
        let prev = "";
        let lit: Array<number> = [];
        let litChecked = 0;
        for (let i = 0; i < 60 * 150 && sim.phase !== "outbreak" && sim.player.alive; i++) {
          sim.step(1 / 60, pilot.input(sim));
          sim.drainEvents();
          const c2 = sim.c2;
          if (!c2) {
            continue;
          }
          const now = `${c2.state}:${c2.pattern}`;
          if (now === "telegraph:ring" && prev !== now) {
            lit = [...c2.litSlots];
            expect(lit.length).toBeGreaterThan(0);
          }
          if (c2.state === "window" && prev === "cast:ring") {
            const slots = c2.ripeIds.map((rid) => sim.creatureById(rid)?.slot ?? -1);
            expect(slots).toEqual(lit);
            litChecked++;
          }
          prev = now;
        }
        const c2 = sim.c2;
        if (!c2) {
          throw new Error("no colony");
        }
        expect(litChecked).toBeGreaterThan(4);
        const rings = c2.stats.casts.filter((c) => c.pattern === "ring");
        expect(rings[0].admit).toBe("clear");
        expect(rings[0].moveCss).toBe(0);
        expect(rings[0].still).toBe(true);
        const later = rings.slice(1);
        expect(later.length).toBeGreaterThan(4);
        const asked = later.filter(
          (c) =>
            c.admit === "clear" && c.moveCss >= intensity.laneMin && c.moveCss <= intensity.laneMax,
        );
        askedAll += asked.length;
        laterAll += later.length;
        expect(later.filter((c) => c.still).length / later.length).toBeLessThan(0.05);
        expect(longestRun(c2.stats.order, "ring")).toBeLessThanOrEqual(intensity.maxRun);
      }
      expect(askedAll / laterAll).toBeGreaterThan(0.75);
    }
  });
});

describe("colony2 intensity", () => {
  it("varies lane distance, direction and two-beat Rings, never spore speed", () => {
    const speeds = new Map<string, string>();
    for (const id of ["gentle", "standard", "harsh"]) {
      const intensity = c2Intensity(id);
      const sim = new Sim({ seed: 3, proto: protoConfig("fresh", undefined, 0, false, id) });
      const pilot = new ProtoPilot({ seed: 3, wander: 0.3 });
      const seen = new Map<number, number>();
      let beatAt = -1;
      let beats = 0;
      for (let i = 0; i < 60 * 150 && sim.phase !== "outbreak" && sim.player.alive; i++) {
        const before = sim.c2?.wavesFired ?? 0;
        sim.step(1 / 60, pilot.input(sim));
        sim.drainEvents();
        const c2 = sim.c2;
        if (!c2) {
          continue;
        }
        if (c2.pattern === "ring" && c2.waves === 2 && c2.wavesFired !== before) {
          if (c2.wavesFired === 1) {
            beatAt = sim.time;
          } else if (c2.wavesFired === 2) {
            expect(sim.time - beatAt).toBeGreaterThanOrEqual(C2.pairGap - 1e-6);
            beats++;
          }
        }
        for (const s of sim.creatures) {
          if (s.alive && s.species.id === C2_SPORE && s.slot === 1) {
            seen.set(c2.phase, Math.round(Math.hypot(s.vx, s.vy)));
          }
        }
      }
      const c2 = sim.c2;
      if (!c2) {
        throw new Error("no colony");
      }
      speeds.set(id, JSON.stringify([...seen].sort((a, b) => a[0] - b[0])));
      const moves = c2.stats.casts
        .filter((c) => c.pattern === "ring" && c.admit === "clear")
        .slice(1)
        .map((c) => c.moveCss)
        .sort((a, b) => a - b);
      const mid = moves[Math.floor(moves.length / 2)];
      expect(mid).toBeGreaterThanOrEqual(intensity.laneMin);
      expect(mid).toBeLessThanOrEqual(intensity.laneMax);
      if (intensity.pairEvery > 0) {
        expect(c2.stats.pairs).toBeGreaterThan(0);
        expect(beats).toBeGreaterThan(0);
      } else {
        expect(c2.stats.pairs).toBe(0);
      }
    }
    expect(new Set(speeds.values()).size).toBe(1);
  });
});

describe("colony2 two-beat guide", () => {
  it("keeps the first lane lit until its wave has passed the player, then hands off", () => {
    let handoffs = 0;
    for (const phase of [0, 1]) {
      for (let seed = 1; seed <= 3; seed++) {
        const sim = new Sim({ seed, proto: protoConfig("fresh", undefined, phase, false, null) });
        const pilot = new ProtoPilot({ seed, wander: 0.3 });
        let first: Array<number> = [];
        let castAt = -1;
        for (let i = 0; i < 60 * 60 && sim.player.alive && sim.phase !== "outbreak"; i++) {
          sim.step(1 / 60, pilot.input(sim));
          sim.drainEvents();
          const c2 = sim.c2;
          const m = c2 ? sim.creatureById(c2.id) : undefined;
          if (!c2 || !m || c2.pattern !== "ring" || c2.waves !== 2) {
            continue;
          }
          if (c2.state === "telegraph") {
            first = [...c2.gates];
            castAt = -1;
            continue;
          }
          if (c2.state !== "cast" || c2.wavesFired === 0) {
            continue;
          }
          if (castAt < 0) {
            castAt = sim.time - c2.stateT;
          }
          if (c2.gates2.length > 0) {
            expect(c2.gates).toEqual(first);
            continue;
          }
          if (c2.handoffAge() > 1e-6) {
            continue;
          }
          const t = sim.time - castAt;
          const rho = Math.hypot(sim.player.x - m.x, sim.player.y - m.y);
          const second = C2.castR + c2.sporeSpeed() * (t - c2.waveGap) + 5;
          const wave1 = sim.creatures.filter((s) => {
            const d = Math.hypot(s.x - m.x, s.y - m.y);
            return s.alive && s.species.id === C2_SPORE && s.slot === 1 && d > second;
          });
          for (const s of wave1) {
            const d = Math.hypot(s.x - m.x, s.y - m.y);
            expect(d - s.r).toBeGreaterThan(rho + sim.coreRadius() - 2);
          }
          expect(t).toBeGreaterThan(0.1);
          expect(c2.gates).not.toEqual(first);
          handoffs++;
        }
      }
    }
    expect(handoffs).toBeGreaterThan(3);
  });

  it("times the second wave so a player who follows the handoff reaches the next lane", () => {
    let pairs = 0;
    let late = 0;
    for (let seed = 1; seed <= 8; seed++) {
      const sim = new Sim({ seed, proto: protoConfig("fresh", undefined, 0, false, null) });
      sim.player.capsid = 99;
      sim.player.maxCapsid = 99;
      const pilot = new ProtoPilot({ seed, reaction: 0.25, speed: 0.75, wander: 0.3 });
      let counted = false;
      let hits = 0;
      for (let i = 0; i < 60 * 70 && sim.phase !== "outbreak"; i++) {
        sim.step(1 / 60, pilot.input(sim));
        sim.drainEvents();
        const c2 = sim.c2;
        if (!c2 || c2.pattern !== "ring" || c2.waves !== 2 || c2.state !== "cast") {
          counted = false;
          continue;
        }
        if (!counted) {
          counted = true;
          pairs++;
          hits = c2.stats.hitsBy.get("ring") ?? 0;
          expect(c2.waveGap).toBeGreaterThanOrEqual(C2.pairGap);
          expect(c2.waveGap).toBeLessThanOrEqual(C2.pairGapMax + 1e-6);
        }
        const now = c2.stats.hitsBy.get("ring") ?? 0;
        if (now > hits && c2.gates2.length === 0 && c2.handoffAge() < 3) {
          late++;
        }
        hits = now;
      }
    }
    expect(pairs).toBeGreaterThan(5);
    expect(late).toBe(0);
  });
});

describe("colony2 twins arrival", () => {
  it("does not flip the twins on the tick the player's radius resets at the seal", () => {
    for (const seed of [35, 58, 94, 122]) {
      const sim = new Sim({ seed, proto: protoConfig("fresh", undefined, 0, false, null) });
      let flips = 0;
      for (let i = 0; i < 60 * 5; i++) {
        sim.step(1 / 60, { moveX: 0, moveY: 0, lunge: false });
        for (const e of sim.drainEvents()) {
          if (e.type === "protoTwinFlip") {
            flips++;
          }
        }
      }
      expect(flips).toBe(0);
      expect(sim.c2?.stats.firstFlip).toBeLessThan(0);
    }
  });
});

describe("colony2 kits", () => {
  it("offers ADAPTED between Fresh and Evolved and sets its sheet on the player", () => {
    expect(protoKit("adapted")).toBe(ADAPTED_KIT);
    expect(ADAPTED_KIT).toMatchObject({ bite: 0.06, capsid: 3, lungeCharges: 1, dormancy: true });
    const cfg = protoConfig("adapted", undefined, 0, false, "standard", 2);
    expect(cfg.kit).toBe("adapted");
    expect(cfg.bite).toBe(0.06);
    expect(cfg.capsid).toBe(3);
    expect(protoConfig("fresh").intensity).toBe("harsh");
    expect(c2Intensity(null).id).toBe("harsh");
    expect(protoConfig("fresh").capsid).toBe(3);
    for (const pips of [2, 3]) {
      const fresh = new Sim({
        seed: 1,
        proto: protoConfig("fresh", undefined, 0, false, null, pips),
      });
      expect(fresh.player.capsid).toBe(pips);
      expect(fresh.player.maxCapsid).toBe(pips);
    }
    const sim = new Sim({ seed: 1, proto: cfg });
    expect(sim.player.capsid).toBe(3);
    expect(sim.stats.lungeCharges).toBe(1);
    expect(sim.stats.dormant).toBe(true);
  });
});

describe("colony2 bursts", () => {
  it("scars each burst, seeds launch sites at the Bloom burst only, and tires the mother", () => {
    const sim = new Sim({ seed: 2, proto: protoConfig("fresh", undefined, 0, false, "gentle") });
    const pilot = new ProtoPilot({ seed: 2, wander: 0.3 });
    const seen = new Set<number>();
    let bloomsChecked = 0;
    let early = -1;
    let late = -1;
    for (let i = 0; i < 60 * 200 && sim.phase !== "outbreak" && sim.player.alive; i++) {
      const c2 = sim.c2;
      const finished = c2?.state === "finished";
      sim.step(1 / 60, finished ? { moveX: 0, moveY: 0, lunge: false } : pilot.input(sim));
      sim.drainEvents();
      if (!c2) {
        continue;
      }
      if (c2.phase > 0 && !seen.has(c2.phase)) {
        seen.add(c2.phase);
        const oldR = c2Phase(c2.phase - 1).arenaR;
        const newR = c2Phase(c2.phase).arenaR;
        expect(c2.scars.at(-1)).toBe(oldR);
        if (!c2Phase(c2.phase).deck.includes("bloom")) {
          expect(c2.sites).toEqual([]);
          continue;
        }
        expect(c2.sites.length).toBe(2);
        for (const s of c2.sites) {
          const d = Math.hypot(s.x - c2.centerX, s.y - c2.centerY);
          expect(d).toBeGreaterThan(oldR);
          expect(d).toBeLessThan(newR);
        }
        const [a, b] = c2.sites;
        expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThan(newR);
      }
      if (c2.pattern === "bloom" && c2.state === "telegraph" && c2.bloom && c2.stateT < 1 / 60) {
        bloomsChecked++;
      }
      const m = sim.creatureById(c2.id);
      if (finished && m) {
        const v = Math.hypot(m.vx, m.vy);
        if (c2.stateT > 0.6 && c2.stateT < 0.8) {
          early = Math.max(early, v);
        }
        if (c2.stateT > 3 && c2.stateT < 3.2) {
          late = Math.max(late, v);
        }
        if (c2.stateT > 3.3) {
          break;
        }
      }
    }
    expect([...seen]).toEqual([1, 2]);
    expect(bloomsChecked).toBeGreaterThan(0);
    const c2 = sim.c2;
    if (!c2) {
      throw new Error("no colony");
    }
    const blooms = c2.stats.casts.filter((c) => c.pattern === "bloom");
    expect(blooms.length).toBe(bloomsChecked);
    expect(blooms.every((c) => c.phase === 2)).toBe(true);
    expect(early).toBeGreaterThan(0);
    expect(late / early).toBeLessThan(C2.tiredFlee / C2.fleeFactor + 0.05);
  });
});

describe("colony2 bloom", () => {
  it("fires mirrored crescents from the sites, in sequence on Gentle, with a refuge first", () => {
    const gaps = new Map<string, Array<number>>();
    for (const id of ["gentle", "standard"]) {
      const firsts: Array<boolean> = [];
      const later: Array<boolean> = [];
      const spread: Array<number> = [];
      for (let seed = 1; seed <= 3; seed++) {
        const sim = new Sim({ seed, proto: protoConfig("fresh", undefined, 2, true, id) });
        sim.player.capsid = 999;
        sim.player.maxCapsid = 999;
        const pilot = new ProtoPilot({ seed, wander: 0.3, bite: false });
        for (let i = 0; i < 60 * 100 && sim.player.alive; i++) {
          sim.step(1 / 60, pilot.input(sim));
          sim.drainEvents();
          const c2 = sim.c2;
          if (c2?.pattern !== "bloom" || c2.state !== "telegraph" || c2.stateT >= 1 / 60) {
            continue;
          }
          const b = c2.bloom;
          if (!b) {
            continue;
          }
          const [w1, w2] = b.waves;
          const at = (w: { sx: number; sy: number }): number =>
            c2.sites.findIndex((s) => s.x === w.sx && s.y === w.sy);
          expect(at(w1)).toBeGreaterThanOrEqual(0);
          expect(at(w2)).toBe(1 - at(w1));
          const r = c2Phase(c2.phase).sporeR;
          const clear =
            (Math.hypot(b.ex - w1.sx, b.ey - w1.sy) + r - COLONY2.twinR * 0.6) / c2.sporeSpeed();
          spread.push(w2.t - w1.t - clear);
        }
        const c2 = sim.c2;
        if (!c2) {
          throw new Error("no colony");
        }
        const blooms = c2.stats.casts.filter((c) => c.pattern === "bloom");
        expect(blooms.length).toBeGreaterThan(2);
        firsts.push(blooms[0].still);
        later.push(...blooms.slice(1).map((c) => c.still));
      }
      expect(firsts.every(Boolean)).toBe(true);
      expect(later.filter(Boolean).length / later.length).toBeLessThan(0.25);
      gaps.set(id, spread);
    }
    expect((gaps.get("gentle") ?? []).every((d) => d > 0)).toBe(true);
    expect((gaps.get("standard") ?? []).some((d) => d < 0)).toBe(true);
  });
});

describe("colony2 ring gates", () => {
  it("never fires a spore into either drawn lane, at three radii in every phase", () => {
    let gatesChecked = 0;
    for (let phase = 0; phase < 3; phase++) {
      for (let seed = 1; seed <= 3; seed++) {
        const sim = new Sim({ seed, proto: protoConfig("fresh", undefined, phase, true) });
        const pilot = new ProtoPilot({ seed, wander: 1 });
        let prev = "";
        for (let i = 0; i < 60 * 40; i++) {
          sim.step(1 / 60, pilot.input(sim));
          sim.drainEvents();
          const c2 = sim.c2;
          if (!c2) {
            continue;
          }
          const now = `${c2.state}:${c2.pattern}`;
          if (now === "cast:ring" && prev !== now) {
            const sporeR = c2.def().sporeR;
            const coreR = sim.coreRadius();
            const grace = C2.laneGraceCss / pxPerUnit(c2.memR);
            const fired = sim.creatures
              .filter((s) => s.alive && s.species.id === C2_SPORE && s.slot === 1)
              .map((s) => Math.atan2(s.vy, s.vx));
            expect(fired.length).toBeGreaterThan(0);
            for (const g of c2.gates) {
              for (const r of [C2.castR, (C2.castR + c2.memR) / 2, c2.memR - sporeR]) {
                const lane = gateLaneHalf(c2.gateHalf, r, sporeR, coreR, grace);
                expect(lane).toBeGreaterThan(0);
                for (const a of fired) {
                  const off = Math.abs(wrapAngle(a - g)) - lane;
                  expect(off).toBeGreaterThan(0);
                  expect(2 * r * Math.sin(off / 2)).toBeGreaterThanOrEqual(sporeR + coreR);
                }
              }
              gatesChecked++;
            }
          }
          prev = now;
        }
      }
    }
    expect(gatesChecked).toBeGreaterThan(30);
  });
});

import { describe, expect, it } from "vite-plus/test";
import { wrapAngle } from "../math.ts";
import { Sim } from "../sim.ts";
import { C2, C2_SPORE, c2RunRecord, gateLaneHalf, protoConfig, pxPerUnit } from "./colony2.ts";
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
      for (const a of record.perAttack) {
        expect(a.rate).toBe(a.casts > 0 ? a.hits / a.casts : 0);
      }
    }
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
              .filter((s) => s.alive && s.species.id === C2_SPORE)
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

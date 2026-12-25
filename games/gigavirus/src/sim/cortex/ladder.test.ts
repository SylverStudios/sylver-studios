import { describe, expect, it } from "vite-plus/test";
import { botInput } from "../bot.ts";
import { DraftPacer } from "../draftPacing.ts";
import { Sim } from "../sim.ts";
import { underControl } from "../threatGate.ts";
import type { Creature, ViewRect, ViewZone } from "../types.ts";
import { CORTEX_SPECIES } from "./species.ts";
import { CORTEX_STAGE } from "./stage.ts";
import { pinStagedEntrances } from "../stagedEntrances.ts";

/** Recorded on the staged entrances these rules describe; the stages no longer use them. */
pinStagedEntrances();

const dt = 1 / 60;
const ZONES: ReadonlyArray<ViewZone> = [
  { x: 320 / 393, y: 608 / 681, r: 75 / 393 },
  { x: 73 / 393, y: 608 / 681, r: 68 / 393 },
];
const LADDER = ["glia", "astrocyte", "microglia", "interneuron"] as const;
const RATIO = new Map([
  ["glia", 1.45],
  ["astrocyte", 1.6],
  ["microglia", 1.75],
  ["interneuron", 1.9],
]);
/** Her radius through each rung's stretch of the run: just past its gate. */
const STEPS: ReadonlyArray<[number, number]> = [
  [11.4, 30],
  [16, 30],
  [18.6, 30],
  [24.6, 30],
];

function phone(sim: Sim): ViewRect {
  const p = sim.player;
  const w = p.r * 2 * (12 - 7 * sim.progress());
  const h = (w * 681) / 393;
  return { x: p.x - w / 2, y: p.y - h / 2, w, h };
}

function touches(v: ViewRect, c: Creature): boolean {
  return c.x + c.r > v.x && c.x - c.r < v.x + v.w && c.y + c.r > v.y && c.y - c.r < v.y + v.h;
}

function whole(v: ViewRect, c: Creature): boolean {
  return (
    c.x - c.r >= v.x &&
    c.x + c.r <= v.x + v.w &&
    c.y - c.r >= v.y + v.h * 0.2 &&
    c.y + c.r <= v.y + v.h &&
    !underControl(v, ZONES, c.x, c.y, c.r)
  );
}

interface Card {
  sp: string;
  t: number;
  ratio: number;
  whole: boolean;
  others: number;
  maxRed: number;
  levelDue: boolean;
}

/** A Cortex run on RJ's fixed phone layout, her radius held through each rung, with a level due every 6 s through the real draft pacer. */
function ladderRun(seed: number) {
  const sim = new Sim({ seed, stageId: "cortex" });
  sim.godMode = true;
  sim.setControlZones(ZONES);
  sim.setTouchInput(true);
  const pacer = new DraftPacer();
  const cards: Array<Card> = [];
  const drafts: Array<number> = [];
  const groups: Array<{ t: number; id: number; n: number; inView: number }> = [];
  const seenGroups = new Set<number>();
  let levelAt = 6;
  for (const [r, secs] of STEPS) {
    for (let i = 0; i < secs * 60; i++) {
      sim.setPlayerRadius(r);
      const v = phone(sim);
      sim.setView(v);
      if (sim.time >= levelAt) {
        sim.pendingLevels++;
        levelAt += 6;
      }
      sim.step(dt, botInput(sim, { skill: 1 }));
      const er = sim.edibleRadius();
      for (const e of sim.drainEvents()) {
        if (e.type !== "threatDebut") {
          continue;
        }
        const c = sim.creatureById(e.id);
        if (!c) {
          continue;
        }
        const named = new Set(cards.map((k) => k.sp));
        cards.push({
          sp: e.species,
          t: sim.time,
          ratio: c.r / sim.player.r,
          whole: whole(v, c),
          others: sim.creatures.filter(
            (o) =>
              o.alive &&
              o !== c &&
              o.r >= er &&
              touches(v, o) &&
              (o.species === c.species ||
                (RATIO.has(o.species.id) &&
                  (!named.has(o.species.id) ||
                    cards.some((k) => k.sp === o.species.id && sim.time - k.t < 5)))),
          ).length,
          maxRed: 1,
          levelDue: sim.pendingLevels > 0,
        });
      }
      for (const k of cards) {
        if (sim.time - k.t < 5) {
          const n = sim.creatures.filter(
            (o) => o.alive && o.species.id === k.sp && o.r >= er && touches(v, o),
          ).length;
          k.maxRed = Math.max(k.maxRed, n);
        }
      }
      for (const c of sim.creatures) {
        if (
          c.alive &&
          c.species === CORTEX_SPECIES.glia &&
          c.groupId &&
          !seenGroups.has(c.groupId)
        ) {
          seenGroups.add(c.groupId);
          const members = sim.creatures.filter((o) => o.alive && o.groupId === c.groupId);
          groups.push({
            t: sim.time,
            id: c.groupId,
            n: members.length,
            inView: members.filter((o) => touches(v, o)).length,
          });
        }
      }
      pacer.tick(dt);
      if (pacer.ready(sim)) {
        drafts.push(sim.time);
        sim.consumeLevel();
        pacer.returned();
      }
      sim.setDraftQuiet(pacer.quiet(false));
    }
  }
  return { sim, cards, drafts, groups };
}

const RUNS = [1, 2, 3].map((seed) => ladderRun(seed));

describe("Cortex threat ladder", () => {
  it("names Glia, Astrocyte, Microglia and Interneuron in order, each at its ratio", () => {
    expect(Object.keys(CORTEX_STAGE.debuts ?? {})).toEqual([...LADDER]);
    for (const run of RUNS) {
      expect(run.cards.map((k) => k.sp)).toEqual([...LADDER]);
      for (const k of run.cards) {
        expect(Math.abs(k.ratio - (RATIO.get(k.sp) ?? 0))).toBeLessThanOrEqual(0.05 + 1e-9);
      }
    }
  });

  it("shows each card only with its one red body wholly in the usable view and no other un-read red body beside it", () => {
    for (const run of RUNS) {
      for (const k of run.cards) {
        expect(k.whole).toBe(true);
        expect(k.others).toBe(0);
      }
    }
  });

  it("keeps a class's example its only red body in view for 5 s after its card", () => {
    for (const run of RUNS) {
      for (const k of run.cards) {
        expect(k.maxRed).toBe(1);
      }
    }
  });

  it("keeps class cards 10 s apart, out of drafts and their floor, and holds a draft due within 2 s after a card", () => {
    for (const run of RUNS) {
      for (let i = 1; i < run.cards.length; i++) {
        expect(run.cards[i].t - run.cards[i - 1].t).toBeGreaterThanOrEqual(10 - 1e-9);
      }
      for (const k of run.cards) {
        expect(k.levelDue).toBe(false);
        expect(run.drafts.some((d) => d <= k.t && k.t - d < 3)).toBe(false);
        expect(run.drafts.some((d) => d >= k.t && d - k.t < 2)).toBe(false);
      }
      expect(run.drafts.length).toBeGreaterThan(10);
      expect(run.sim.pendingLevels).toBeLessThanOrEqual(1);
    }
  });

  it("brings the first Glia school as one batch of at most four from off screen, alone for its first seconds", () => {
    for (const run of RUNS) {
      const glia = run.cards.find((k) => k.sp === "glia");
      const first = run.groups[0];
      expect(glia).toBeDefined();
      expect(first).toBeDefined();
      expect(first.n).toBeLessThanOrEqual(4);
      expect(first.inView).toBe(0);
      expect(first.t - (glia?.t ?? 0)).toBeGreaterThanOrEqual(5);
      for (const g of run.groups) {
        expect(g.inView).toBe(0);
      }
      const next = run.groups[1];
      if (next) {
        expect(next.t - first.t).toBeGreaterThanOrEqual(12 - 1e-6);
      }
    }
  });

  it("keeps red Microglia hunting into waves 4 and 5", () => {
    for (const r of [40, 52]) {
      const sim = new Sim({ seed: 4, stageId: "cortex" });
      sim.godMode = true;
      sim.graceEnabled = false;
      sim.setControlZones(ZONES);
      sim.setTouchInput(true);
      for (const id of LADDER) {
        sim["seenThreats"].add(id);
      }
      let red = 0;
      for (let i = 0; i < 30 * 60; i++) {
        sim.setPlayerRadius(r);
        sim.setView(phone(sim));
        sim.step(dt, botInput(sim, { skill: 1 }));
        sim.drainEvents();
        if (
          sim.creatures.some(
            (c) => c.alive && c.species === CORTEX_SPECIES.microglia && c.r >= sim.edibleRadius(),
          )
        ) {
          red++;
        }
      }
      expect(red / (30 * 60)).toBeGreaterThan(0.5);
    }
  });
});

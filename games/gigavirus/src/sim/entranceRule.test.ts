import { describe, expect, it } from "vite-plus/test";
import { botInput, viewFor } from "./bot.ts";
import { gateOf } from "./director.ts";
import type { SimEvent } from "./events.ts";
import { Sim } from "./sim.ts";
import { speciesById } from "./species.ts";
import { stageById } from "./stages.ts";

const dt = 1 / 60;
const TOUCH = [
  { x: 317 / 390, y: 771 / 844, r: 75 / 390 },
  { x: 94 / 390, y: 683 / 844, r: 68 / 390 },
];

interface Trace {
  cards: Array<{ t: number; kind: string }>;
  early: Array<string>;
}

function gated(stageId: string, kind: string | undefined): boolean {
  const def = kind === undefined ? undefined : speciesById(kind);
  return def !== undefined && gateOf(stageById(stageId), def) > 0;
}

/** A feed run of the plain bot on a .46 touch view, at 60 Hz: its cards, and every alert, tell, fire or hit by a gated kind before its card. */
function feed(stageId: string, seed: number, limit = 90): Trace {
  const sim = new Sim({ seed, stageId });
  sim.setControlZones(TOUCH);
  sim.setTouchInput(true);
  const seen = new Set<string>();
  const out: Trace = { cards: [], early: [] };
  const note = (e: SimEvent): void => {
    if (e.type === "threatDebut") {
      seen.add(e.species);
      out.cards.push({ t: sim.time, kind: e.species });
      return;
    }
    let id: number | undefined;
    let kind: string | undefined;
    if (e.type === "hit") {
      id = e.byId;
      kind = e.bySpecies;
    } else if (
      e.type === "alert" ||
      e.type === "dishTell" ||
      e.type === "dishFire" ||
      e.type === "enemyWindup"
    ) {
      id = e.id;
      kind = sim.creatureById(e.id)?.species.id;
    }
    if (kind !== undefined && gated(stageId, kind) && !seen.has(kind)) {
      out.early.push(`${stageId} seed ${seed}: ${kind} ${id} ${e.type} at ${sim.time.toFixed(3)}`);
    }
  };
  while (sim.phase === "feed" && sim.time < limit && sim.player.alive) {
    sim.setView(viewFor(sim, 0.46));
    sim.step(dt, botInput(sim, { skill: 1 }));
    for (const e of sim.drainEvents()) {
      note(e);
    }
    while (sim.pendingLevels > 0) {
      sim.consumeLevel();
    }
  }
  return out;
}

describe("one entrance rule (SYL-78)", () => {
  it("lets no gated Dish kind alert, tell, fire or hit before its card: SLOP-19's seed 29 Amoeba and seed 110 Rotifer", () => {
    for (const seed of [29, 110]) {
      expect(feed("dish", seed).early).toEqual([]);
    }
  }, 60_000);

  it("names every gated kind in gate order, at least 3 s apart, and nothing gated attacks first, in every stage", () => {
    const early: Array<string> = [];
    const order: Array<string> = [];
    for (const stageId of ["dish", "vein", "cortex"]) {
      const stage = stageById(stageId);
      const rank = (kind: string): number => {
        const def = speciesById(kind);
        return def ? gateOf(stage, def) : 0;
      };
      for (let seed = 1; seed <= 6; seed++) {
        const run = feed(stageId, seed, 120);
        early.push(...run.early);
        expect(run.cards.length, `${stageId} seed ${seed}`).toBeGreaterThan(0);
        for (let i = 1; i < run.cards.length; i++) {
          const [a, b] = [run.cards[i - 1], run.cards[i]];
          expect(
            b.t - a.t,
            `${stageId} seed ${seed} ${a.kind} -> ${b.kind}`,
          ).toBeGreaterThanOrEqual(3 - 1e-9);
          if (rank(b.kind) < rank(a.kind)) {
            order.push(`${stageId} seed ${seed}: ${b.kind} after ${a.kind}`);
          }
        }
        expect(run.cards.every((c) => rank(c.kind) > 0)).toBe(true);
      }
    }
    expect(early).toEqual([]);
    expect(order).toEqual([]);
  }, 300_000);
});

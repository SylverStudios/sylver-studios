import { onTestFinished } from "vite-plus/test";
import { MUTATION_TUNING as MT } from "./mutationTuning.ts";
import type { Sim } from "./sim.ts";
import type { Creature } from "./types.ts";

/**
 * Replays caught before the pool-and-pace pass took the first card at each level from the old
 * pool, at the old card numbers. These are the cards they took (recorded at 7041982), and
 * `takeAsCaught` gives each its old value, so the replay still reaches the moment it was caught at.
 */
export const CAUGHT_PICKS = {
  seed3: ["twitch", "regen", "overdrive"],
  seed34: ["flagella"],
  seed65: ["flagella"],
} as const;

/** The old per-rank values of the cards above that the pass changed. */
const OLD = { flagella: 0.12, twitch: 0.9, overdriveSpeed: 0.25 } as const;

/** Takes the next caught card in place of the first offer, at the value it had when caught. */
export function takeAsCaught(sim: Sim, picks: Array<string>): void {
  sim.rollDraft();
  const id = picks.shift();
  if (id === undefined) {
    throw new Error("the replay levelled more often than when it was caught");
  }
  sim.applyMutation(id);
  const n = (card: string) => sim.stacks.get(card) ?? 0;
  const s = sim.stats;
  s.topSpeedMult *= (1 + OLD.flagella * n("flagella")) / (1 + 0.06 * n("flagella"));
  s.lungeCooldown *= (OLD.twitch / 0.92) ** n("twitch");
  if (id === "overdrive") {
    const speed = MT.overdrive.speed;
    Object.assign(MT.overdrive, { speed: OLD.overdriveSpeed });
    onTestFinished(() => {
      Object.assign(MT.overdrive, { speed });
    });
  }
}

/**
 * Replays caught before Lysis Wake (PR 3) held Lysis Lunge: any DASH into a bigger ordinary body bit 15% of
 * its mass into shed motes, ended the DASH with a bounce and left 0.35 s of invulnerability, at most once per
 * body per 0.4 s, and promised nothing. This gives the replay's sim that old contact back, so the replay keeps
 * its creature ids and still reaches the moment it was caught at.
 */
export function lysisAsCaught(sim: Sim): void {
  const ordinary = sim["contactDanger"].bind(sim);
  const bitten = new Map<number, number>();
  sim["contactDanger"] = (c: Creature, d: number, dx: number, dy: number) => {
    const p = sim.player;
    sim.mut.planId = 0;
    if (!sim.stats.lysis || p.lungeActive <= 0 || c.species.hazard || sim["bossBody"](c)) {
      ordinary(c, d, dx, dy);
      return;
    }
    if (sim.time - (bitten.get(c.id) ?? -10) < 0.4) {
      return;
    }
    bitten.set(c.id, sim.time);
    const nx = d > 0 ? dx / d : 1;
    const ny = d > 0 ? dy / d : 0;
    const lost = c.r * c.r * 0.15 * (c.species.shrinkResist ?? 1);
    c.r = Math.sqrt(c.r * c.r - lost);
    sim["spawnShed"](c, lost, 4);
    p.lungeActive = 0;
    const bounce = sim.topSpeed() * 1.1;
    p.vx = -nx * bounce;
    p.vy = -ny * bounce;
    p.invuln = Math.max(p.invuln, 0.35);
  };
}

import { onTestFinished } from "vite-plus/test";
import { MUTATION_TUNING as MT } from "./mutationTuning.ts";
import type { SimEvent } from "./events.ts";
import type { Sim } from "./sim.ts";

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
 * Replays caught before Lysis Wake (PR 3) held Lysis Lunge, whose DASH into a bigger cell bit 15% of its
 * mass into shed motes and left 0.35 s of invulnerability. Lysis Wake deflects that same DASH with the same
 * bounce and no bite, so this puts the old bite back on the deflect: the replay keeps its creature ids and
 * still reaches the moment it was caught at.
 */
export function biteAsCaught(sim: Sim, e: SimEvent): void {
  if (e.type !== "lysisDeflect") {
    return;
  }
  const c = sim.creatureById(e.id);
  if (!c) {
    return;
  }
  const lost = c.r * c.r * 0.15 * (c.species.shrinkResist ?? 1);
  c.r = Math.sqrt(c.r * c.r - lost);
  sim["spawnShed"](c, lost, 4);
  sim.player.invuln = Math.max(sim.player.invuln, 0.35);
}

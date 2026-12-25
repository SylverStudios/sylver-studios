import type { CountMap } from "../save.ts";

type Prices = ReadonlyMap<string, ReadonlyArray<number>>;

const V2_COSTS: Prices = new Map([
  ["reinforced", [180]],
  ["medium", [25, 45, 70, 100, 140]],
  ["quick", [40, 75, 120]],
  ["headstart", [50, 100, 170]],
  ["reroll", [30, 60, 110]],
  ["banish", [45, 100]],
  ["wider", [450]],
  ["primed", [90]],
  ["splicer", [35, 60, 95, 140, 200]],
]);

const V3_COSTS: Prices = new Map([
  ["membrane", [20, 60]],
  ["agility", [20, 40, 70]],
  ["headstart", [25, 50, 90]],
  ["medium", [20, 40, 70]],
  ["repair", [60]],
  ["quick", [25, 45, 80]],
  ["reroll", [15, 30]],
  ["primed", [50]],
  ["banish", [30, 60]],
  ["wider", [150]],
]);

const RENAMED: ReadonlyMap<string, string> = new Map([["reinforced", "membrane"]]);

export interface BankRefund {
  genes: CountMap;
  refund: number;
}

export function refundV2Bank(genes: Readonly<CountMap>): BankRefund {
  const out: CountMap = {};
  let refund = 0;
  for (const [id, raw] of Object.entries(genes)) {
    const old = V2_COSTS.get(id);
    if (!old) {
      out[id] = raw;
      continue;
    }
    const owned = Math.max(0, Math.min(old.length, Math.floor(raw)));
    const to = RENAMED.get(id) ?? id;
    const now = V3_COSTS.get(to) ?? [];
    const kept = Math.min(owned, now.length);
    for (let i = 0; i < owned; i++) {
      refund += i < kept ? Math.max(0, old[i] - now[i]) : old[i];
    }
    if (kept > 0) {
      out[to] = Math.max(out[to] ?? 0, kept);
    }
  }
  return { genes: out, refund };
}

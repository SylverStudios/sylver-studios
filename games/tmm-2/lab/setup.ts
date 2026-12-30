import { VARIANTS } from "./variants.ts";
import type { Variant } from "./variants.ts";
export async function setup(name: string, given?: Variant) {
  const v = given ?? VARIANTS[name];
  if (!v) throw new Error(`No variant ${name}`);
  (globalThis as any).PLAYTEST = false;
  (globalThis as any).LAB = v.lab ?? {};
  const W: any = await import("../src/mechanics/works/balance.ts");
  const B: any = await import("../src/economy/balance.ts");
  W.PLAYED.forEach((era: any, i: number) => {
    const p = (v.prices ?? 1) * (v.onlyPrices ?? 1);
    era.prices = era.prices.map((x: number) => x * p);
    if (v.ends) { era.prices[1] *= v.ends ** (i + 1); era.prices[2] *= v.ends ** (i + 1); era.prices[0] *= v.ends ** i; }
    const k = v.payback?.[i] ?? 1;
    era.payback = [era.payback[0] * k, era.payback[1] * k * (v.tail?.[i] ?? 1)];
    era.fame *= v.fame ?? 1;
  });
  for (const d of B.DENOMINATIONS) d.price *= (v.prices ?? 1) * (v.onlyPrices ?? 1);
  Object.assign(W.DEALS, v.deals);
  Object.assign(W.MORE, v.more);
  W.SPREAD.by = v.spread ?? 0;
  W.PLAYED.forEach((era: any, i: number) => (era.prices[2] *= v.finale?.[i] ?? 1));
  Object.assign(W.UPGRADE, v.upgrade);
  Object.assign(W.ONCE.product, v.product);
  Object.assign(W.ONCE.stunt, v.stunt);
  const C: any = await import("../src/economy/cronies.ts");
  for (const def of C.PEOPLE) if (def.id !== "anthony-scaramucci") def.shelfLife *= v.loyalty ?? 1;
  if (v.bringers) W.SPREAD.never = C.PEOPLE.flatMap((def: any) => Object.values(def.comes ?? {}));
  Object.assign(C.AWAY_SECONDS, v.away);
  Object.assign(C.ASKS, v.asks);
  Object.assign(C.RAISE, v.raise);
  const S: any = await import("../src/mechanics/posting/slot.ts");
  Object.assign(S.FRENZY, v.frenzy);
  const D: any = await import("../src/mechanics/works/dilemmas.ts");
  if (v.cards)
    for (const card of [...D.DILEMMAS, ...D.CASES])
      for (const a of card.answers) for (const o of a.outcomes) if (o.effects.money) o.effects.money *= v.cards;
  if (v.buffs)
    for (const card of [...D.DILEMMAS, ...D.CASES])
      for (const a of card.answers) for (const o of a.outcomes) if (o.effects.buff) o.effects.buff.seconds = Math.round(o.effects.buff.seconds * v.buffs);
  const T: any = await import("../src/mechanics/second-term/slot.ts");
  T.TRIBUTES.every *= v.tributes ?? 1;
  const F: any = await import("../src/mechanics/second-term/facts.ts");
  if (v.judges) for (const j of F.JUDGES) { j.seconds *= v.judges; if (j.lifts) j.lifts *= v.judges; }
  return await import("./player.ts");
}

/** bun lab/measure.ts <variant> <seeds> [players,comma] [samples per era per seed for the wrong purchase] */
import { setup } from "./setup.ts";
import { VARIANTS } from "./variants.ts";
const [, , name = "today", n = "10", which = "careful,loose,any,fast,noraise,allraise,norehire", k = "4", from = "1"] = process.argv;
const P = await setup(name);
const { isHeld } = await import("../src/mechanics/works/model.ts");
const { works } = await import("../src/mechanics/works/model.ts");
const { canAfford, workingCronies } = await import("../src/economy/economy.ts");
const { eraIndex } = await import("../src/economy/eras.ts");
const PLAYERS: Record<string, [any, any]> = {
  careful: [P.SHREWD, {}],
  loose: [P.SHREWD, { buys: "loose" }],
  think: [P.SHREWD, { buys: "think" }],
  ponder: [P.SHREWD, { buys: "think", ponders: 10 }],
  ponder5: [P.SHREWD, { buys: "think", ponders: 5 }],
  think1: [P.SHREWD, { buys: "think" }],
  think5: [P.SHREWD, { buys: "think" }],
  think3: [P.SHREWD, { buys: "think" }],
  any: [P.SHREWD, { buys: "any" }],
  order: [P.SHREWD, { buys: "order" }],
  new: [P.SHREWD, { buys: "new" }],
  asHeDid: [P.AS_HE_DID, {}],
  hopeless: [P.HOPELESS, { fires: false }],
  fast: [P.SHREWD, { clicksPerSecond: 10, buys: "think" }],
  fastLoose: [P.SHREWD, { clicksPerSecond: 10, buys: "loose" }],
  slow: [P.SHREWD, { clicksPerSecond: 1, buys: "think" }],
  noraise: [P.SHREWD, { raises: "never", buys: "think" }],
  allraise: [P.SHREWD, { raises: "always", buys: "think" }],
  norehire: [P.SHREWD, { rehires: false, buys: "think" }],
  nohire: [P.SHREWD, { hires: false, buys: "think" }],
};
const SEEDS = Array.from({ length: Number(n) }, (_, i) => i + Number(from));
const mean = (a: number[]) => a.reduce((x, y) => x + y, 0) / Math.max(1, a.length);
const q = (a: number[], p: number) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.min(s.length - 1, Math.floor(p * s.length))]! : NaN; };
const out: any = { name, seeds: SEEDS.length, variant: VARIANTS[name], players: {} };
/** Everything about how fast things come up, for each era. */
function rhythm() {
  const eras = Array.from({ length: 6 }, () => ({ buys: 0, shopBuys: 0, news: 0, mores: 0, ups: 0, people: 0, spentNew: 0, spentMore: 0, spentPeople: 0, free: 0, held: 0, none: 0, two: 0, counts: [] as number[], waits: [] as number[], between: [] as number[], spread: [] as number[], spreadCan: [] as number[], firstWait: [] as number[], priceSec: [] as number[], choices: [] as number[] }));
  let open: { era: number; at: number } | null = null;
  let last = -1; let lastEra = -1; let free = 0;
  P.watchers.bought = (before: any, after: any, what: any) => {
    const i = eraIndex(before.era); const e = eras[i]!;
    e.buys++;
    const income = P.incomeOf(before, P.HAND);
    if (what.offer) { if (what.offer.how === "new") e.spentNew += what.price; else e.spentMore += what.price; } else e.spentPeople += what.price;
    if (what.offer) {
      e.shopBuys++;
      if (what.offer.how === "new") e.news++; else if (what.offer.how === "more") e.mores++; else e.ups++;
      e.priceSec.push(what.price / income);
      const on = P.onShow(before).filter((o: any) => Number.isFinite(o.back));
      const backs = on.map((o: any) => o.back).sort((a: number, b: number) => a - b);
      if (backs.length > 1) e.spread.push(q(backs, 0.5) / backs[0]!);
      const can = on.filter((o: any) => canAfford(before, o.price)).map((o: any) => o.back).sort((a: number, b: number) => a - b);
      e.choices.push(can.length);
      if (can.length > 1) e.spreadCan.push(can.at(-1)! / can[0]!);
      if (last >= 0 && lastEra === i) e.between.push(free - last);
      last = free; lastEra = i;
      open = { era: i, at: free };
    } else e.people++;
  };
  return {
    eras,
    step: (state: any) => {
      const i = eraIndex(state.era); const e = eras[i]!;
      const ending = works.of(state).ending !== null || works.of(state).count !== null || works.of(state).returned !== null;
      if (isHeld(state)) { e.held += 0.5; return false; }
      if (ending) { open = null; return false; }
      free += 0.5; e.free += 0.5;
      const can = P.onShow(state).filter((o: any) => canAfford(state, o.price)).length;
      e.counts.push(can);
      if (can === 0) e.none += 0.5;
      if (can > 1) e.two += 0.5;
      if (open && can > 0) { eras[open.era]!.waits.push(Math.max(0, free - open.at - 0.5)); open = null; }
      return false;
    },
  };
}
for (const p of which.split(",").filter((each) => each !== "none")) {
  const [mind, habits] = PLAYERS[p]!;
  P.THINKS.keen = p === "think1" ? 1.2 : p === "think5" ? 0.5 : p === "think3" ? 0.25 : 0.8;
  const runs = SEEDS.map((seed) => {
    P.roll(seed);
    const r = rhythm();
    const sim = P.carryOn(P.begin(seed), mind, { ...P.HAND, ...habits }, { step: r.step });
    return { eras: P.erasOf(sim), dull: sim.dull, clicks: sim.state.clicks, r: r.eras };
  });
  const eras = [0, 1, 2, 3, 4, 5].map((i) => mean(runs.map((x) => x.eras[i] ?? Infinity)));
  const totals = runs.map((x) => x.eras.reduce((a, b) => a + b, 0));
  const total = mean(totals);
  const by = [0, 1, 2, 3, 4, 5].map((i) => {
    const all = runs.map((x) => x.r[i]!);
    const cat = (key: string) => all.flatMap((e: any) => e[key] as number[]);
    const sum = (key: string) => all.reduce((a, e: any) => a + e[key], 0);
    const free = sum("free");
    return {
      shopPerMin: sum("shopBuys") / (free / 60), allPerMin: sum("buys") / (free / 60),
      spend: (() => { const a = sum("spentNew"), b = sum("spentMore"), c = sum("spentPeople"); return [a, b, c].map((x) => x / (a + b + c)); })(), shopBuys: sum("shopBuys") / runs.length, news: sum("news") / runs.length, mores: sum("mores") / runs.length, ups: sum("ups") / runs.length, people: sum("people") / runs.length,
      atOnce: cat("waits").filter((x) => x === 0).length / cat("waits").length,
      wait: [q(cat("waits"), 0.25), q(cat("waits"), 0.5), q(cat("waits"), 0.75), q(cat("waits"), 0.9)],
      between: [q(cat("between"), 0.25), q(cat("between"), 0.5), q(cat("between"), 0.75)],
      some: 1 - sum("none") / free, two: sum("two") / free, canNow: mean(cat("counts")), choices: mean(cat("choices")),
      spread: q(cat("spread"), 0.5), spreadCan: q(cat("spreadCan"), 0.5), priceSec: q(cat("priceSec"), 0.5), held: sum("held") / runs.length / 60,
    };
  });
  out.players[p] = { eras, total, sd: Math.sqrt(mean(totals.map((x) => (x - total) ** 2))), min: Math.min(...totals), max: Math.max(...totals), dull: Math.max(...runs.map((x) => x.dull)), clicks: mean(runs.map((x) => x.clicks)), by, totals, all: runs.map((x) => x.eras) };
  console.log(name.padEnd(16), p.padEnd(9), eras.map((x) => x.toFixed(1).padStart(5)).join(" "), "=", total.toFixed(1), `±${out.players[p].sd.toFixed(1)}`, "dull", out.players[p].dull);
}
P.watchers.bought = undefined;
/** What one wrong purchase costs, and what ten seconds of doing nothing but think cost: the same moment played on twice. */
const K = Number(k);
if (K > 0) {
  const costs = Array.from({ length: 6 }, () => ({ wrong: [] as number[], think: [] as number[], worst: [] as number[] }));
  const H = { ...P.HAND, buys: "think" };
  for (const seed of SEEDS) {
    P.roll(seed + 100);
    const kept: any[][] = [[], [], [], [], [], []]; const seenN = [0, 0, 0, 0, 0, 0];
    const base = P.carryOn(P.begin(seed), P.SHREWD, H, {
      shops: (sim: any) => {
        const st = sim.state; if (isHeld(st)) return;
        const i = eraIndex(st.era);
        const can = P.payable(st).filter((x: any) => x.offer && x.offer.thing.kind !== "finale");
        if (can.length === 0) return;
        seenN[i]!++;
        if (kept[i]!.length < K) kept[i]!.push(P.copy(sim));
        else { const at = Math.floor(P.random() * seenN[i]!); if (at < K) kept[i]![at] = P.copy(sim); }
      },
    });
    const ends = P.erasOf(base); let sum = 0; const endAt = ends.map((x) => (sum += x * 60));
    for (let i = 0; i < 6; i++) for (const snap of kept[i]!) {
      const until = (st: any) => eraIndex(st.era) > i;
      let first: any = null;
      P.watchers.bought = (_: any, __: any, what: any) => { first ??= what; };
      P.shopOnce(snap.state, H);
      P.watchers.bought = undefined;
      const can = P.payable(snap.state).filter((x: any) => x.offer && x.offer.thing.kind !== "finale" && !(first?.offer && first.offer.id === x.offer.id && first.offer.how === x.offer.how));
      const finish = (sim: any) => { P.carryOn(sim, P.SHREWD, H, { step: until }); return eraIndex(sim.state.era) > i ? sim.state.eraStarts[i + 1] : sim.state.seconds; };
      const real = endAt[i]!;
      if (can.length > 0) {
        const pick = can[Math.floor(P.random() * can.length)];
        const s2 = P.copy(snap); s2.state = pick.buy(s2.state) ?? s2.state;
        s2.shopped = s2.seconds; // it cost him this visit
        costs[i]!.wrong.push(finish(s2) - real);
        const [bad] = can.filter((x: any) => x.offer.how === "more").sort((a: any, b: any) => b.offer.back - a.offer.back);
        if (bad) {
          const s4 = P.copy(snap); s4.state = bad.buy(s4.state) ?? s4.state; s4.shopped = s4.seconds;
          costs[i]!.worst.push(finish(s4) - real);
        }
      }
      const s3 = P.copy(snap); s3.away = s3.seconds + 10; s3.shopped = -Infinity;
      costs[i]!.think.push(finish(s3) - real);
    }
  }
  const trim = (a: number[]) => { const s = [...a].sort((x, y) => x - y); const c = Math.floor(s.length * 0.1); return mean(s.slice(c, s.length - c)); };
  out.costs = costs.map((c) => ({ wrong: trim(c.wrong), wrongMid: q(c.wrong, 0.5), wrong75: q(c.wrong, 0.75), n: c.wrong.length, think: trim(c.think) }));
  out.raw = costs;
  const worst = costs.flatMap((c) => c.worst);
  console.log(name, "worst expansion mean", trim(worst).toFixed(1), "p25/50/75/90", [0.25, 0.5, 0.75, 0.9].map((p) => q(worst, p)).join("/"), "n", worst.length);
  const w = costs.flatMap((c) => c.wrong); const t = costs.flatMap((c) => c.think);
  out.cost = { wrong: trim(w), wrongMid: q(w, 0.5), wrong75: q(w, 0.75), think: trim(t), n: w.length };
  console.log(name, "wrong", out.costs.map((c: any) => c.wrong.toFixed(0)).join(" "), "| all", out.cost.wrong.toFixed(1), "mid", out.cost.wrongMid, "p25", q(w, 0.25), "p75", out.cost.wrong75, "think10", out.cost.think.toFixed(1), "n", out.cost.n);
}
await Bun.write(`lab/out/${name}${process.argv[7] ?? ""}.json`, JSON.stringify(out));

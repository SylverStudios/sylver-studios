/** Who comes when, as a share of the era, and how his people behave: bun lab/people.ts <variant> <seeds> */
import { setup } from "./setup.ts";
const [, , name = "today", n = "4"] = process.argv;
const P = await setup(name);
const { PEOPLE, isAround, canGo } = await import("../src/economy/cronies.ts");
const { eraIndex } = await import("../src/economy/eras.ts");
const { isHere, personPrice, raisePrice, cronyOf, secondsLeft } = await import("../src/economy/economy.ts");
const here: Record<string, number[]> = {}; const hires = [0,0,0,0,0,0]; const raisesN = [0,0,0,0,0,0]; const posts=[0,0,0,0,0,0]; const visits=[0,0,0,0,0,0]; const mins=[0,0,0,0,0,0];
const level: number[][] = [[],[],[],[],[]]; const hireBack: number[] = []; const hireSec: number[] = []; const N = +n;
for (let seed = 1; seed <= N; seed++) {
  const met = new Map<string, number>(); let postsSeen = 0, told = 0;
  P.watchers.bought = (b: any, _: any, w: any) => {
    if (w.offer || !("who" in w)) return;
    const i = eraIndex(b.era);
    if (w.kind === "hire") { hires[i]!++; hireBack.push(w.back); hireSec.push(w.price / P.incomeOf(b, P.HAND)); }
    else { raisesN[i]!++; level[cronyOf(b, w.who).raises]!.push(secondsLeft(b, w.who) / w.back); }
  };
  const sim = P.carryOn(P.begin(seed), P.SHREWD, { ...P.HAND, buys: "think" }, { step: (st: any) => {
    const i = eraIndex(st.era);
    for (const def of PEOPLE) { const k = def.id + "/" + i; if (!met.has(k) && isAround(def, st.era) && isHere(st, def)) met.set(k, st.seconds); }
    const p = st.mechanics.posting?.posts ?? 0; if (p > postsSeen) { posts[i]! += p - postsSeen; postsSeen = p; }
    const v = st.mechanics.visitors?.told?.n ?? 0; if (v > told) { visits[i]! += v - told; told = v; }
    return false;
  } });
  const e = P.erasOf(sim); e.forEach((m: number, i: number) => mins[i]! += m);
  for (const [k, at] of met) { const [id, i] = k.split("/"); const start = sim.state.eraStarts[+i!]!; (here[k] ??= []).push((at - start) / (e[+i!]! * 60)); }
}
const mean = (a: number[]) => a.reduce((x, y) => x + y, 0) / a.length;
const late = Object.entries(here).map(([k, a]) => [k, +mean(a).toFixed(2)]).filter(([, x]: any) => x > 0.6);
const med = (a: number[]) => [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)];
console.log(JSON.stringify({ name, seeds: N, minutes: mins.map((x) => +(x / N).toFixed(1)), hires: hires.map((x) => +(x / N).toFixed(1)), raises: raisesN.map((x) => +(x / N).toFixed(1)), posts: posts.map((x) => +(x / N).toFixed(1)), visitors: visits.map((x) => +(x / N).toFixed(1)), raisesByLevel: level.map((l) => +(l.length / N).toFixed(1)), raiseReturn: level.map((l) => med(l)?.toFixed(1)), hireSeconds: med(hireSec)?.toFixed(1), later: late }));

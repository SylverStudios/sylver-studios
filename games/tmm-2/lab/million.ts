import { setup } from "./setup.ts";
const [, , name = "today", n = "4"] = process.argv; const P = await setup(name); const at: number[] = []; const fast: number[] = [];
for (let s = 1; s <= +n; s++) for (const [list, cps] of [[at, 4], [fast, 10]] as const) P.carryOn(P.begin(s), P.SHREWD, { ...P.HAND, clicksPerSecond: cps, buys: "think" }, { step: (st: any, t: number) => { if (st.lifetimeEarned >= 1e6) { list.push(st.seconds); return true; } return st.era !== "trust-fund-kid" && st.era !== "casinos"; } });
console.log(name, "million at", at.map((x) => (x / 60).toFixed(1)).join(" "), "| 10 clicks", fast.map((x) => (x / 60).toFixed(1)).join(" "));

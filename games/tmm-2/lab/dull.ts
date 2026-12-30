import { setup } from "./setup.ts";
const [, , name = "today", n = "6"] = process.argv; const P = await setup(name);
const { works } = await import("../src/mechanics/works/model.ts"); const { eraIndex } = await import("../src/economy/eras.ts");
for (const buys of ["think", "best", "loose"]) { P.roll(1);
  const long: string[] = []; let [c30, c60, c120, red] = [0, 0, 0, 0]; let total = 0;
  for (let s = 1; s <= +n; s++) { let run = 0, inRed = 0; P.carryOn(P.begin(s), P.SHREWD, { ...P.HAND, buys }, { step: (st: any) => {
    const w = works.of(st); const watch = w.count !== null || w.returned !== null || w.ending !== null;
    if (P.isBusy(st)) { if (run > 30) c30++; if (run > 60) c60++; if (run > 120) { c120++; long.push(`${eraIndex(st.era) + 1}:${run}s${inRed > run / 2 ? " red" : ""}`); } total += run; run = 0; inRed = 0; } else if (!watch) { run += 0.5; if (st.cash < 0) { inRed += 0.5; red += 0.5; } } return false; } }); }
  console.log(name, buys, "a game has stretches with nothing to press over 30 s:", (c30 / +n).toFixed(1), "60 s:", (c60 / +n).toFixed(1), "120 s:", (c120 / +n).toFixed(1), "in the red", (red / +n / 60).toFixed(1), "min", long.slice(0, 8).join(", ")); }

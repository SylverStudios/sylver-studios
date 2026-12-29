import "./globals.ts";
const { run, HAND, SHREWD } = await import("../src/playtest/player.ts");
const t=performance.now();const r=run(SHREWD,HAND,1);
console.log(r.eras.join(" "), Math.round(performance.now()-t)+"ms");

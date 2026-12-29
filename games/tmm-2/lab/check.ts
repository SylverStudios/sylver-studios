import "./globals.ts";
const P = await import("./player.ts");
const t=performance.now();
for(const b of ["best","any","order"] as const){P.roll(1);const s=P.carryOn(P.begin(1),P.SHREWD,{...P.HAND,buys:b});console.log(b,P.erasOf(s).map(x=>x.toFixed(3)).join(" "),s.dull,Math.round(performance.now()-t));}

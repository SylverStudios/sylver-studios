import "./globals.ts";
const { run, HAND, SHREWD, AS_HE_DID, HOPELESS } = await import("../src/playtest/player.ts");
const go=(n:string,m:any,h:any,s=1)=>{const t=performance.now();const r=run(m,{...HAND,...h},s);
console.log(n, r.eras.map((x:number)=>x.toFixed(2)).join(" "), "=",r.eras.reduce((a:number,b:number)=>a+b,0).toFixed(1), "dull",r.dull, "clicks",r.state.clicks, Math.round(performance.now()-t)+"ms");}
for (const s of [1,2,3]) go("shrewd",SHREWD,{},s);
go("order",SHREWD,{buys:"order"});go("new",SHREWD,{buys:"new"});go("ashedid",AS_HE_DID,{});go("hopeless",HOPELESS,{fires:false});go("10cps",SHREWD,{clicksPerSecond:10});go("0.5cps",SHREWD,{clicksPerSecond:.5});

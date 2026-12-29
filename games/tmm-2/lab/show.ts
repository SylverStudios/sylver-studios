const names = process.argv.slice(2);
for (const n of names) { const o = await Bun.file(`lab/out/${n}.json`).json();
 for (const p of ["careful","loose"]) { const x=o.players[p]; if(!x) continue; console.log("\n"+n, p, x.total.toFixed(1), "seeds", o.seeds);
 console.table(x.by.map((b:any,i:number)=>({min:+x.eras[i].toFixed(1), held:+b.held.toFixed(1), shopPM:+b.shopPerMin.toFixed(1), allPM:+b.allPerMin.toFixed(1), new:b.news, more:+b.mores.toFixed(0), up:+b.ups.toFixed(0), ppl:+b.people.toFixed(0), spend:b.spend.map((y:number)=>Math.round(y*100)).join("/"), atOnce:Math.round(b.atOnce*100)+"%", wait:b.wait.join("/"), between:b.between.join("/"), some:Math.round(b.some*100)+"%", two:Math.round(b.two*100)+"%", can:+b.canNow.toFixed(1), ch:+b.choices.toFixed(1), spread:+b.spread.toFixed(1), spCan:+b.spreadCan?.toFixed?.(1), priceS:+b.priceSec.toFixed(1)})));}
 if(o.costs) console.log("cost",o.cost,o.costs.map((c:any)=>[c.wrong.toFixed(1),c.think.toFixed(1),c.n].join("/")).join("  ")); }

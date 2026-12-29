import { setup } from "./setup.ts";
const P = await setup(process.argv[2]!);
for (const [n,h] of Object.entries({careful:{},loose:{buys:"loose"},any:{buys:"any"},noraise:{raises:"never"},allraise:{raises:"always"},norehire:{rehires:false},nohire:{hires:false}} as any)){
 const all=[1,2].map(sd=>{P.roll(sd);const s=P.carryOn(P.begin(sd),P.SHREWD,{...P.HAND,...(h as any)});return P.erasOf(s)});
 const m=all[0].map((_,i)=>(all[0][i]+all[1][i])/2);
 console.log(process.argv[2],n,m.map(x=>x.toFixed(1)).join(" "),"=",m.reduce((a,b)=>a+b,0).toFixed(1));}

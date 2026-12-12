// 12 Dec 2026: today's power and spend include the charge running now. Run: node tests/v22/live_spend_test.js
const fs=require('fs'),path=require('path');
const html=fs.readFileSync(path.join(__dirname,'../../app/src/main/assets/web/index.html'),'utf8');
const src=html.match(/function liveAdd\(s\)\{[\s\S]*?\n\}\n/)[0];
let fail=0;const ok=(c,m)=>{console.log((c?'PASS ':'FAIL ')+m);if(!c)fail++;};
function run(live,rng,side){
  const window={__L22:live,FARR_SIDE:side};const FARR_SIDE=side;const S={rateHome:3.88,rateSolar:0};let range=rng;
  const cutOf=d=>d==='today'?new Date(2026,11,12).getTime():Date.now()-d*864e5;
  const f=new Function('window','FARR_SIDE','S','range','cutOf',src+';return liveAdd;')(window,FARR_SIDE,S,range,cutOf);
  const s={wall:0.799,cost:3.10};const k=f(s);return {k,s};
}
const T=new Date(2026,11,12,19,25).getTime();
let r=run({live:{charging:true,session:{start_ms:T,kwh:3.6}}},'today');
ok(Math.abs(r.s.wall-4.399)<1e-9,'tonight: wall = finished part + running part ('+r.s.wall.toFixed(3)+' kWh)');
ok(Math.abs(r.s.cost-(3.10+3.6*3.88))<1e-9,'tonight: spend R'+r.s.cost.toFixed(2)+' (not R3.10)');
ok(r.k===3.6,'running kWh shown');
r=run({live:{charging:false,session:null}},'today');ok(r.k===0&&r.s.wall===0.799,'not charging: nothing added');
r=run({demo:true,live:{charging:true,session:{start_ms:T,kwh:3.6}}},'today');ok(r.k===0,'demo: nothing added');
r=run(undefined,'today');ok(r.k===0,'meter not reachable: nothing added, no crash');
r=run({live:{charging:true,session:{start_ms:T,kwh:2}}},7);ok(r.k===2,'7-day range includes it');
console.log(fail?'FAILURES '+fail:'ALL PASS');process.exit(fail?1:0);

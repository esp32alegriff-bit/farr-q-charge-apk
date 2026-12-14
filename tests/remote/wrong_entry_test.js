// 2.2.8.5_I: today's mistake replayed. An Anytime log after a measured charge and a drive is a reading, not a charge;
// entries listed in the Sheet tab "Wrong entries" are removed from the phone. Usage: node tests/remote/wrong_entry_test.js
const {chromium}=require(process.env.PW_MODULE||'playwright');
const path=require('path');
(async()=>{
 const b=await chromium.launch();
 const pg=await b.newPage();const errs=[];pg.on('pageerror',e=>errs.push(String(e)));
 const NOW=Date.now();
 const T13=NOW-30*3600e3;                       // last reading: 74% at 4001 km
 const S0=NOW-28*3600e3, S1=NOW-24*3600e3;       // the Shelly charge after it (12.33 kWh)
 const BAD=NOW-5*3600e3;                         // the wrong charge entry (Anytime log saved as a charge)
 await pg.addInitScript(({T13,S0,S1,BAD})=>{
  const cfg={remoteUrl:'https://example.test/x',remoteToken:'pw',remoteName:'Antonio',meterUrl:'x'};
  window.__calls=[];window.__voids=[];
  const sess=[{start_ms:S0,end_ms:S1,kwh:12.33,duration_s:14400,peak_w:2700,end_reason:'below_threshold'}];
  window.FarrNative={sync(m,a){a=JSON.parse(a||'{}');
    if(m==='config')return JSON.stringify(cfg);
    if(m==='setConfig'){Object.assign(cfg,a);return JSON.stringify(cfg);}
    if(m==='sessions')return JSON.stringify({sessions:sess});
    return JSON.stringify({});},
   call(id,m,a){window.__calls.push({m,a:JSON.parse(a)});setTimeout(()=>window.__farrCb(id,true,JSON.stringify({ok:true,message:'Sheet updated',script:'2.2.8.5',readings:[],voids:window.__voids})),10);},
   shareText(){},shareFile(){}};
  localStorage.setItem('farrq.entries',JSON.stringify([
   {ts:T13-48*3600e3,kind:'charge',odo:3927,pct:100,where:'Home'},
   {ts:T13,kind:'trip',odo:4001,pct:74,where:''},
   {ts:BAD,kind:'charge',odo:4066,pct:78,where:'Home',carKm:312},
   {ts:BAD,kind:'trip',odo:4066,pct:78,carKm:312}]));
 },{T13,S0,S1,BAD});
 await pg.goto('file://'+path.resolve(__dirname,'../../app/src/main/assets/web/index.html'));
 await pg.waitForTimeout(1500);
 let f=0;const ok=(c,m)=>{console.log((c?'PASS ':'FAIL ')+m);if(!c)f++;};
 ok(/2\.2\.8\.5_I/.test(await pg.evaluate(()=>window.FARR_VER)),'version is 2.2.8.5_I');
 // 1. the Sheet lists the wrong charge: the phone removes it, the trip at the same time stays
 await pg.evaluate(({BAD})=>{window.__voids=[{kind:'charge',ts:BAD+700}];},{BAD});
 await pg.evaluate(()=>window.farrRmVoids?farrRmVoids(window.__voids):null);
 const after=await pg.evaluate(()=>E.map(e=>e.kind+'@'+e.ts));
 ok(!after.includes('charge@'+BAD),'wrong charge removed from the phone');
 ok(after.includes('trip@'+BAD),'the reading at the same time stays');
 ok(after.length===3,'nothing else removed ('+after.length+' entries left)');
 ok(!JSON.parse(await pg.evaluate(()=>localStorage.getItem('farrq.entries'))).some(e=>e.kind==='charge'&&e.ts===BAD),'removal is saved');
 const d=await pg.evaluate(()=>derive().map(r=>({t:r.type,ts:r.ts,auto:!!r.auto,wall:r.wall,km:r.km})));
 ok(d.some(r=>r.t==='charge'&&r.auto&&Math.abs(r.wall-12.33)<1e-9),'the 12.33 kWh charge is back as an AUTO charge');
 ok(d.some(r=>r.t==='trip'&&r.ts===BAD&&r.km===65),'the drive 4001 to 4066 km is a 65 km trip');
 ok(await pg.evaluate(()=>farrRmVoids([{kind:'trip',ts:1}]).removed)===0,'a list entry that matches nothing removes nothing');
 // 2. a sync with voids removes it too (the real path)
 await pg.evaluate(({BAD})=>{E.push({ts:BAD+3600e3,kind:'charge',odo:4066,pct:79,where:'Home'});save();window.__voids=[{kind:'charge',ts:BAD+3600e3}];},{BAD});
 await pg.evaluate(()=>farrRemoteSend());await pg.waitForTimeout(400);
 ok(!(await pg.evaluate(({BAD})=>E.some(e=>e.ts===BAD+3600e3),{BAD})),'a sync answer with the list removes the entry');
 // 3. today's Anytime log again: battery higher, car moved, Shelly charged in between -> Anytime reading
 await pg.evaluate(({BAD})=>{E=E.filter(e=>e.ts<BAD);save();},{BAD});
 await pg.evaluate(()=>{go('trip');});await pg.waitForTimeout(200);
 await pg.evaluate(()=>{document.getElementById('tOdo').value='4066';document.getElementById('tPct').value='78';document.getElementById('tCar').value='312';previewTrip();});
 ok(/Anytime reading/.test(await pg.evaluate(()=>document.getElementById('tPrev').textContent)),'preview says it is an Anytime reading');
 await pg.evaluate(()=>saveTrip());
 const last=await pg.evaluate(()=>E[E.length-1]);
 ok(last.kind==='trip'&&last.odo===4066&&last.pct===78,'Anytime log after the charge is saved as a reading, not a charge');
 // 4. old behaviour kept: battery higher, car did NOT move -> a charge
 await pg.evaluate(()=>{go('trip');document.getElementById('tOdo').value='4066';document.getElementById('tPct').value='100';document.getElementById('tCar').value='';});
 await pg.evaluate(()=>saveTrip());
 const l2=await pg.evaluate(()=>E[E.length-1]);
 ok(l2.kind==='charge'&&l2.pct===100,'battery higher with the car standing still is still a charge');
 // 5. no Shelly charge in between, car moved, battery higher (Station charge) -> a charge, as before
 await pg.evaluate(()=>{E.push({ts:Date.now()+5,kind:'trip',odo:4100,pct:60});save();go('trip');document.getElementById('tOdo').value='4150';document.getElementById('tPct').value='90';});
 await pg.waitForTimeout(50);await pg.evaluate(()=>saveTrip());
 const l3=await pg.evaluate(()=>E[E.length-1]);
 ok(l3.kind==='charge'&&l3.unlogged,'no meter charge in between (Station): still saved as a charge');
 ok(errs.length===0,'no page errors '+(errs[0]||''));
 await b.close();console.log(f?f+' FAILED':'ALL PASSED');process.exit(f?1:0);
})();

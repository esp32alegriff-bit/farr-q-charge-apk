// Wrong entries + keypad odometer: the live old Sheet stack on a fake Google Sheet. Usage: node tests/wrong/test_wrong.js
const fs=require('fs'),vm=require('vm'),P=require('path');
const rd=f=>fs.readFileSync(P.join(__dirname,f),'utf8');
let fail=0;const ok=(c,m)=>{console.log((c?'PASS ':'FAIL ')+m);if(!c)fail++;};
function mkSheet(name){const rows=[];return {name,rows,
 appendRow(r){rows.push(r.slice());},setFrozenRows(){},setColumnWidth(){},clear(){rows.length=0;},deleteRow(n){rows.splice(n-1,1);},
 getLastRow(){return rows.length;},getLastColumn(){return rows.reduce((m,r)=>Math.max(m,r.length),0);},
 getRange(r,c,nr,nc){nr=nr||1;nc=nc||1;if(typeof r==='string')return {setFontWeight(){return this;}};
  return {setFontWeight(){return this;},setNumberFormat(){return this;},
   getValues(){return rows.slice(r-1,r-1+nr).map(x=>{const o=[];for(let i=0;i<nc;i++)o.push(x[c-1+i]===undefined?'':x[c-1+i]);return o;});},
   setValue(v){rows[r-1]=rows[r-1]||[];rows[r-1][c-1]=v;return this;},
   setValues(v){v.forEach((x,i)=>{rows[r-1+i]=rows[r-1+i]||[];x.forEach((y,j)=>rows[r-1+i][c-1+j]=y);});return this;},
   sort(o){const body=rows.slice(r-1,r-1+nr);body.sort((a,b)=>(+a[o.column-1])<(+b[o.column-1])?1:-1);body.forEach((x,i)=>rows[r-1+i]=x);}};}};}
const kp=rd('keypad-patch-append.gs').replace(/^function doPost\(e\) \{/m,'function doPostKp_(e) {');
const app=rd('../fold/old.gs').replace(/^function doPost\(e\) \{/m,'function doPostApp_(e) {').replace("'CHANGE-ME'","'pw'");
const src=app+'\n'+rd('../fold/FoldGaps.gs')+'\n'+kp+'\n'+rd('../../docs/WrongEntries_KeypadOdo.gs');
const sheets={};const ss={getSheetByName:n=>sheets[n]||null,insertSheet:n=>sheets[n]=mkSheet(n),getSheets:()=>Object.values(sheets)};
const props={};
const ctx={SpreadsheetApp:{getActiveSpreadsheet:()=>ss},LockService:{getScriptLock:()=>({waitLock(){},tryLock(){return true;},releaseLock(){}})},
 PropertiesService:{getScriptProperties:()=>({getProperty:k=>props[k]||null,setProperty:(k,v)=>{props[k]=v;}})},
 ContentService:{MimeType:{JSON:1},createTextOutput:s=>({s,getContent(){return s;},setMimeType(){return this;}})},Utilities:{formatDate:d=>String(d)},
 Session:{getScriptTimeZone:()=>'Africa/Johannesburg'},Date,JSON,Math,String,console};
vm.createContext(ctx);vm.runInContext(src,ctx);
const post=o=>JSON.parse(ctx.doPost({postData:{contents:JSON.stringify(o)}}).s);
const T13=Date.UTC(2026,11,13,14,28,0), TBAD=1797259235325, T21=Date.UTC(2026,11,14,19,12,0), AUTO13=Date.UTC(2026,11,13,19,14,0);
const goodR=[{ts:T13,kind:'trip',odo:4001,pct:74,where:'',carKm:298},{ts:TBAD,kind:'trip',odo:4066,pct:78,where:'',carKm:312},{ts:T21,kind:'charge',odo:4066,pct:100,where:'Home',carKm:400}];
const badR={ts:TBAD,kind:'charge',odo:4066,pct:78,where:'Home',carKm:312};
const appSend=(readings,charges,extra)=>post(Object.assign({token:'pw',kind:'app',phone:'Antonio',app:'Ver_FarrQ_2.2.8.5_H',wantReadings:true,readings,charges,trips:[],summary:{}},extra||{}));
const R=()=>sheets['Readings'].rows.slice(1), C=()=>sheets['Charge log'].rows.slice(1);

// 1. before the fix list exists: the old phone puts the wrong charge in (what happened today)
let r=appSend(goodR.concat([badR]),[{ts:TBAD,where:'Home',pct:78,stored:1.71,wall:12.33,cost:47.82,measured:true,auto:false},{ts:AUTO13,where:'Home',pct:100,stored:11.21,wall:12.33,cost:47.82,measured:true,auto:true}]);
ok(r.ok,'app send accepted');
ok(R().some(x=>+x[0]===TBAD&&x[1]==='charge'),'without the list the wrong charge is saved (today)');
ok(sheets['Wrong entries']&&sheets['Wrong entries'].rows.length===1,'the "Wrong entries" tab is made with its headings');
// 2. add the wrong entry to the list
sheets['Wrong entries'].appendRow([new Date(TBAD),'charge','Anytime log saved as a charge (14 Dec)',new Date()]);
r=appSend(goodR.concat([badR]),[{ts:TBAD,where:'Home',pct:78,stored:1.71,wall:12.33,cost:47.82,measured:true,auto:false},{ts:AUTO13,where:'Home',pct:100,stored:11.21,wall:12.33,cost:47.82,measured:true,auto:true}]);
ok(r.ok,'app send still accepted');
ok(!R().some(x=>+x[0]===TBAD&&x[1]==='charge'),'old phone sends it again: wrong charge reading is gone');
ok(R().some(x=>+x[0]===TBAD&&x[1]==='trip'&&x[2]===4066),'the Anytime reading at the same time stays');
ok(!C().some(x=>+x[0]===TBAD),'wrong row gone from Charge log');
ok(C().some(x=>+x[0]===AUTO13&&x[7]==='yes'),'13 Dec AUTO row (12.33 kWh) stays');
ok(!(r.readings||[]).some(x=>x.ts===TBAD&&x.kind==='charge'),'the wrong charge is never handed to a phone');
ok((r.readings||[]).some(x=>x.ts===TBAD&&x.kind==='trip'),'the good Anytime reading is still handed to phones');
ok(r.voids&&r.voids.length===1&&r.voids[0].kind==='charge'&&r.voids[0].ts===TBAD,'answer lists it so the new app removes it');
ok(r.script==='2.2.8.5','script version answer unchanged (2.2.5 and 2.2.8.5 apps happy)');
// 3. Estelle 2.2.5 style pull: no wrong entry
r=appSend([],[]);ok(!(r.readings||[]).some(x=>x.kind==='charge'&&x.ts===TBAD),'another phone pulling gets no wrong entry');
// 4. a near-miss time is not removed
r=appSend([{ts:TBAD+5000,kind:'charge',odo:4070,pct:80,where:'Home',carKm:''}],[]);
ok(R().some(x=>+x[0]===TBAD+5000&&x[1]==='charge'),'an entry 5 s away is NOT touched');
// 5. keypad odometer
const ks=Math.round(Date.UTC(2026,11,15,15,0,0)/1000);
r=post({token:'pw',kind:'keypad',ts:ks,ev:'reading',pct:61,odo:4120,note:'keypad battery percent',src:'keypad',fw:'1.02_OTA7'});
ok(r.ok,'keypad reading with odometer accepted');
ok(R().some(x=>+x[0]===ks*1000&&x[1]==='trip'&&x[2]===4120&&x[3]===61&&x[6]==='Keypad'),'keypad odometer becomes an Anytime reading (trip, Keypad)');
const kl=sheets['Keypad log'].rows.slice(1);ok(kl.some(x=>x[1]==='reading'&&/odometer 4120 km/.test(x[5])),'Keypad log note shows the odometer');
r=appSend([],[]);ok((r.readings||[]).some(x=>x.ts===ks*1000&&x.kind==='trip'&&+x.odo===4120&&x.phone==='Keypad'),'phones get the keypad reading on their next sync');
const ks2=ks+600;r=post({token:'pw',kind:'keypad',ts:ks2,ev:'reading',pct:60,odo:3990,note:'keypad battery percent',src:'keypad',fw:'1.02_OTA7'});
ok(r.ok&&!R().some(x=>+x[0]===ks2*1000),'lower odometer refused: nothing in Readings');
ok(sheets['Keypad log'].rows.some(x=>/refused/.test(String(x[5]))),'Keypad log says it was refused');
const ks3=ks+900;r=post({token:'pw',kind:'keypad',ts:ks3,ev:'reading',pct:60,note:'keypad battery percent',src:'keypad',fw:'1.02_OTA7'});
ok(r.ok&&!R().some(x=>+x[0]===ks3*1000),'keypad reading without odometer: no Readings row (as before)');
r=post({token:'pw',kind:'keypad',ts:ks+10,ev:'charge_started',pct:61,odo:4120,src:'keypad',fw:'1.02_OTA7'});
ok(r.ok&&R().filter(x=>x[2]===4120).length===1,'charge_started row does not add a second reading');
r=post({token:'bad',kind:'keypad',ts:ks+20,ev:'reading',pct:61,odo:4200});ok(!r.ok,'wrong password still refused');
ok(!R().some(x=>x[2]===4200),'wrong password: nothing written');
r=post({token:'bad',kind:'app',readings:[]});ok(!r.ok&&/Wrong password/.test(r.message),'app with wrong password: refused as before');
// 6. meter send still works
r=post({token:'pw',kind:'meter',phone:'Antonio',sessions:[{start_ms:Date.UTC(2026,11,14,14,40),end_ms:Date.UTC(2026,11,14,18,50),kwh:10.47,duration_s:15000,peak_w:2600,end_reason:'below_threshold',tariff:3.88,cost:40.62}],alerts:[],live:{charging:false,watts:0}});
ok(r.ok&&sheets['Meter sessions'].rows.length===2,'meter send works as before');
console.log(fail?fail+' FAILED':'ALL PASSED');process.exit(fail?1:0);

// FoldGaps test: both Sheet scripts on a fake Google Sheet. Usage: node test_fold.js
const fs=require('fs'),vm=require('vm');
const fold=fs.readFileSync(__dirname+'/FoldGaps.gs','utf8');
let fail=0;const ok=(c,m)=>{console.log((c?'PASS ':'FAIL ')+m);if(!c)fail++;};
function mkSheet(name){const rows=[];const sh={name,rows,
 appendRow(r){rows.push(r.slice());},setFrozenRows(){},setColumnWidth(){},clear(){rows.length=0;},
 getLastRow(){return rows.length;},getLastColumn(){return rows.reduce((m,r)=>Math.max(m,r.length),0);},deleteRow(n){rows.splice(n-1,1);},
 getRange(r,c,nr,nc){nr=nr||1;nc=nc||1;if(typeof r==='string')return {setFontWeight(){return this;}};
  return {setFontWeight(){return this;},setNumberFormat(){return this;},
   getValues(){return rows.slice(r-1,r-1+nr).map(x=>{const o=[];for(let i=0;i<nc;i++)o.push(x[c-1+i]===undefined?'':x[c-1+i]);return o;});},
   setValue(v){rows[r-1]=rows[r-1]||[];rows[r-1][c-1]=v;return this;},
   setValues(v){v.forEach((x,i)=>{rows[r-1+i]=rows[r-1+i]||[];x.forEach((y,j)=>rows[r-1+i][c-1+j]=y);});return this;},
   sort(o){const body=rows.slice(r-1,r-1+nr);body.sort((a,b)=>(+a[o.column-1])<(+b[o.column-1])?1:-1);body.forEach((x,i)=>rows[r-1+i]=x);}};}};return sh;}
function load(file,pw){
 const src=fs.readFileSync(__dirname+'/'+file,'utf8').replace("'CHANGE-ME'","'"+pw+"'");
 const sheets={};const ss={getSheetByName:n=>sheets[n]||null,insertSheet:n=>sheets[n]=mkSheet(n),getSheets:()=>Object.values(sheets)};
 const props={};
 const ctx={SpreadsheetApp:{getActiveSpreadsheet:()=>ss,openById:()=>ss},LockService:{getScriptLock:()=>({waitLock(){},tryLock(){return true;},releaseLock(){}})},
  PropertiesService:{getScriptProperties:()=>({getProperty:k=>props[k]||null,setProperty:(k,v)=>{props[k]=v;}})},
  ContentService:{MimeType:{JSON:1},createTextOutput:s=>({s,setMimeType(){return this;}})},Utilities:{formatDate:(d)=>String(d)},Session:{getScriptTimeZone:()=>'Africa/Johannesburg'},Date,JSON,Math,String,console};
 vm.createContext(ctx);vm.runInContext(src+'\n'+fold,ctx);
 return {sheets,post:o=>JSON.parse(ctx.doPost({postData:{contents:JSON.stringify(o)}}).s),ctx};
}
const MIN=60000;
const A0=Date.UTC(2026,11,12,17,2), A1=Date.UTC(2026,11,12,17,21), B0=Date.UTC(2026,11,12,17,25), B1=Date.UTC(2026,11,12,20,40);
const sA={start_ms:A0,end_ms:A1,kwh:0.799,duration_s:19*60,peak_w:2760,end_reason:'meter_gap',tariff:3.88,cost:3.1};
const sB={start_ms:B0,end_ms:B1,kwh:9.0,duration_s:195*60,peak_w:2800,end_reason:'below_threshold',tariff:3.88,cost:34.92};
const old9={start_ms:Date.UTC(2026,11,9,15,44),end_ms:Date.UTC(2026,11,9,16,48),kwh:2.748,duration_s:64*60,peak_w:2789,end_reason:'below_threshold',tariff:3.88,cost:10.66};
const gapFar={start_ms:Date.UTC(2026,11,10,8,0),end_ms:Date.UTC(2026,11,10,8,30),kwh:1,duration_s:1800,peak_w:2700,end_reason:'meter_gap',tariff:3.88,cost:3.88};
const after40={start_ms:Date.UTC(2026,11,10,9,10),end_ms:Date.UTC(2026,11,10,9,40),kwh:1,duration_s:1800,peak_w:2700,end_reason:'below_threshold',tariff:3.88,cost:3.88};
const alertsSplit=[{ts:A0,type:'session_start',level:'info',text:'Charging started'},{ts:A1,type:'session_end',level:'info',text:'Charging finished, 0.80 kWh in 19 min'},
 {ts:A1+5*MIN,type:'charge_not_full',level:'info',text:'Charge ended before full, 0.80 kWh. A relay was switched off while the car was charging.'},
 {ts:Date.UTC(2026,11,12,17,24),type:'meter_online',level:'info',text:'EV meter is back online'},{ts:B0,type:'session_start',level:'info',text:'Charging started'},
 {ts:B1,type:'session_end',level:'info',text:'Charging finished, 9.00 kWh in 195 min'},{ts:B1+6*MIN,type:'charge_full',level:'info',text:'Full charge recorded, 9.00 kWh. The car stopped by itself.'}];
const det=s=>({start:s.start_ms,end:s.end_ms,min:Math.round(s.duration_s/60),wall:s.kwh,batt:Math.round(s.kwh*0.891*1000)/1000,cost:s.cost,peakW:s.peak_w,avgW:2525,avgA:11,peakA:12,why:s.end_reason,before:s===sA?39:'',after:s===sA?'':100,src:'x',lossK:Math.round(s.kwh*0.109*1000)/1000,lossR:0.34,rate:3.88});
const autoC=s=>({ts:s.end_ms,where:'Home',pct:43,stored:Math.round(s.kwh*0.9*100)/100,wall:s.kwh,cost:s.cost,measured:true,auto:true});

for (const [file,pw,isAdv] of [['old.gs','pw1',false],['adv.gs','pw2',true]]) {
  const L=load(file,pw), S=L.sheets, tag=isAdv?'Advanced: ':'Old Sheet: ';
  const side=isAdv?{side:'Eskom',app:'VER:6DEC_0.0.5'}:{};
  const meter=(sessions,alerts)=>L.post(Object.assign({token:pw,kind:'meter',phone:'Antonio',sessions,alerts:alerts||[],live:{charging:false,watts:0}},side));
  const app=(sessions)=>L.post(Object.assign({token:pw,kind:'app',phone:'Antonio',charges:sessions.map(autoC),trips:[],readings:[],summary:{},extra:{detail:sessions.map(det),alerts:[]}},side));
  // the split as it happened: A closed by meter_gap, B still running
  let r=meter([old9,sA],alertsSplit.slice(0,4)); ok(r.ok,tag+'sync accepted while B is running');
  const sess=()=>S['Meter sessions'].rows.slice(1);
  const col=n=>S['Meter sessions'].rows[0].indexOf(n);
  ok(sess().length===2,tag+'while B runs, A stays as it is (nothing to join yet)');
  // B ends
  r=meter([old9,sA,sB],alertsSplit); app([old9,sA,sB]);
  let rowsToday=sess().filter(x=>+x[0]>=A0);
  ok(rowsToday.length===1,tag+'one charge for tonight, not two');
  let j=rowsToday[0];
  ok(+j[0]===A0&&+j[col('Ended')]===B1,tag+'joined charge runs from the first start to the last end');
  ok(Math.abs(j[col('kWh')]-9.799)<1e-9,tag+'kWh added up: '+j[col('kWh')]);
  ok(Math.abs(j[col('Cost R')]-38.02)<1e-9,tag+'money added up: R'+j[col('Cost R')]);
  ok(j[col('Minutes')]===214&&j[col('Peak W')]===2800,tag+'minutes added, highest peak kept');
  ok(j[col('Why it ended')]==='below_threshold (joined)',tag+'why it ended shows the last reason, marked joined');
  ok(sess().some(x=>+x[0]===old9.start_ms&&x[col('kWh')]===2.748),tag+'other charges untouched');
  const totalK=()=>sess().reduce((a,x)=>a+(+x[col('kWh')]),0);
  const t1=totalK();
  // phones re-send raw rows again and again
  for(let k=0;k<3;k++){meter([old9,sA,sB],alertsSplit);app([old9,sA,sB]);}
  ok(sess().filter(x=>+x[0]>=A0).length===1&&Math.abs(totalK()-t1)<1e-9,tag+'re-sending raw rows 3 times: still one charge, same total');
  meter([sB]); ok(sess().filter(x=>+x[0]>=A0).length===1&&Math.abs(totalK()-t1)<1e-9,tag+'re-sending only the second part: not counted twice');
  meter([sA]); ok(sess().filter(x=>+x[0]>=A0).length===1&&Math.abs(totalK()-t1)<1e-9,tag+'re-sending only the first part: still one charge, same total');
  meter([sA,sB]); ok(Math.abs(totalK()-t1)<1e-9,tag+'and back again: same total');
  // Charge detail
  const D=S['Charge detail'], dc=n=>D.rows[0].indexOf(n), dToday=D.rows.slice(1).filter(x=>+x[0]>=A0);
  ok(dToday.length===1,tag+'Charge detail: one row');
  ok(Math.abs(dToday[0][dc('Wall kWh')]-9.799)<1e-9&&Math.abs(dToday[0][dc('Cost R')]-38.02)<1e-9,tag+'Charge detail: wall kWh and money added up');
  ok(dToday[0][dc('Before %')]===39&&dToday[0][dc('After %')]===100,tag+'Charge detail: before % from the start, after % from the end');
  // Charge log AUTO rows
  const C=S['Charge log'], cc=n=>C.rows[0].indexOf(n), cToday=C.rows.slice(1).filter(x=>+x[0]>=A0);
  ok(cToday.length===1,tag+'Charge log: one AUTO row for tonight');
  ok(Math.abs(cToday[0][cc('Wall kWh')]-9.8)<1e-9&&Math.abs(cToday[0][cc('Cost R')]-38.02)<1e-9,tag+'Charge log: wall kWh and money added up: '+cToday[0][cc('Wall kWh')]+' R'+cToday[0][cc('Cost R')]);
  app([old9,sA,sB]); app([old9,sA,sB]);
  const c2=C.rows.slice(1).filter(x=>+x[0]>=A0);
  ok(c2.length===1&&Math.abs(c2[0][cc('Cost R')]-38.02)<1e-9,tag+'Charge log: re-sent twice, still one row, same money');
  // Alerts
  const al=S['Alerts'].rows.slice(1).map(x=>x[1]+'@'+(+x[0]));
  ok(!al.includes('charge_not_full@'+(A1+5*MIN)),tag+'false "relay switched off" alert removed');
  ok(!al.includes('session_end@'+A1)&&!al.includes('session_start@'+B0),tag+'split end/start alerts removed');
  ok(al.includes('session_start@'+A0)&&al.includes('meter_online@'+Date.UTC(2026,11,12,17,24))&&al.includes('charge_full@'+(B1+6*MIN))&&al.includes('session_end@'+B1),tag+'real start, final end, full and meter alerts kept');
  const txt=t=>{const h=S['Alerts'].rows[0],x=S['Alerts'].rows.slice(1).find(x=>x[1]+'@'+(+x[0])===t);return x?String(x[h.indexOf('What happened')]):'';};
  ok(txt('session_end@'+B1)==='Charging finished, 9.80 kWh in 218 min',tag+'end alert shows the whole charge: '+txt('session_end@'+B1));
  ok(txt('charge_full@'+(B1+6*MIN))==='Full charge recorded, 9.80 kWh. The car stopped by itself.',tag+'full alert shows the whole charge: '+txt('charge_full@'+(B1+6*MIN)));
  meter([old9,sA,sB],alertsSplit);
  ok(txt('session_end@'+B1)==='Charging finished, 9.80 kWh in 218 min',tag+'phone re-sends the old alert text: still the whole charge');
  for(let k=0;k<4;k++) meter([old9,sA,sB],alertsSplit);
  const cnt=ty=>S['Alerts'].rows.slice(1).filter(x=>x[1]===ty&&+x[0]===(ty==='session_end'?B1:B1+6*MIN)).length;
  ok(cnt('session_end')===1&&cnt('charge_full')===1,tag+'old alert text re-sent 5 more times: still ONE end alert and ONE full alert ('+cnt('session_end')+','+cnt('charge_full')+')');
  ok(txt('session_end@'+old9.end_ms)===''||!/9\.80/.test(txt('session_end@'+old9.end_ms)),tag+'other charges alerts untouched');
  // 13 Dec 2026: minute data of a charge that grew after a join is completed, never doubled
  const mrow=(t,w)=>[t,w,w/230,w,0,0];
  const post=m=>L.post(Object.assign({token:pw,kind:'app',phone:'Antonio',charges:[],trips:[],readings:[],summary:{},extra:{detail:[],alerts:[],minutes:m}},side));
  const before=(S['Minute data']?S['Minute data'].rows.length:1);
  post([{start:A0,rows:[mrow(A0,2600),mrow(A0+MIN,2600)]}]);
  post([{start:A0,rows:[mrow(A0,2600),mrow(A0+MIN,2600),mrow(A0+2*MIN,2600),mrow(A0+3*MIN,2600)]}]);
  post([{start:A0,rows:[mrow(A0,2600),mrow(A0+MIN,2600),mrow(A0+2*MIN,2600),mrow(A0+3*MIN,2600)]}]);
  const mins=S['Minute data'].rows.length-before;
  ok(mins===4,tag+'minute data: first part, then the whole joined charge, then again = 4 rows, not 2 and not 10 ('+mins+')');
  // a long gap is two real charges
  meter([gapFar,after40]);
  ok(sess().filter(x=>+x[0]===gapFar.start_ms||+x[0]===after40.start_ms).length===2,tag+'a gap of 40 min stays two charges');
  // before 1 Dec nothing is touched
  const nov={start_ms:Date.UTC(2026,10,20,8,0),end_ms:Date.UTC(2026,10,20,8,30),kwh:1,duration_s:1800,peak_w:2700,end_reason:'meter_gap',cost:3.88,tariff:3.88};
  const nov2=Object.assign({},nov,{start_ms:Date.UTC(2026,10,20,8,35),end_ms:Date.UTC(2026,10,20,9,0),end_reason:'below_threshold'});
  meter([nov,nov2]); ok(sess().filter(x=>+x[0]<Date.UTC(2026,10,21)).length===2,tag+'charges before 1 Dec are never changed');
}
console.log(fail?'FAILED '+fail:'ALL PASS');process.exit(fail?1:0);

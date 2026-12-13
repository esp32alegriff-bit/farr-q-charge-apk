// 13 Dec 2026: a joined charge's minutes are fetched again and sent again; normal charges are not resent
const fs=require('fs');const src=fs.readFileSync(process.argv[2]||require('path').join(__dirname,'../../app/src/main/assets/web/farrq-22.js'),'utf8');
const pick=re=>src.match(re)[0];
let fail=0;const ok=(c,m)=>{console.log((c?'PASS ':'FAIL ')+m);if(!c)fail++;};
const MINS={};let calls=0;
const call=async()=>{calls++;return {points:[[1000,2600,11,230],[2000,2600,11,230]]};};
const saveMins=()=>{};let MODEL=null;
eval(pick(/function minsOk\(x\)\{[^\n]*\}/)+'\n'+pick(/async function minutesFor[\s\S]*?\n\}/));
(async()=>{
 const A={start_ms:0,end_ms:20*60000,end_reason:'meter_gap'};
 MINS[0]={pts:[[0,1]],end:20*60000};
 const J={start_ms:0,end_ms:600*60000,end_reason:'below_threshold (joined)'};
 ok(minsOk(A),'first part: stored minutes are complete');
 ok(!minsOk(J),'joined charge: stored minutes are NOT complete, so they are fetched again');
 await minutesFor(J.start_ms,J.end_ms,false);
 ok(calls===1&&MINS[0].end===J.end_ms&&minsOk(J),'fetched again and now complete');
 await minutesFor(J.start_ms,J.end_ms,false);
 ok(calls===1,'not fetched a third time');
 // sender rule
 const sent=[0]; const sentKey=x=>x.start_ms+':'+x.end_ms, joined=x=>String(x.end_reason||'').indexOf('(joined)')>=0;
 const skip=x=>sent.includes(sentKey(x))||(sent.includes(x.start_ms)&&!joined(x));
 ok(skip({start_ms:0,end_ms:5,end_reason:'below_threshold'}),'a normal charge sent before (old list) is not sent again');
 ok(!skip(J),'the joined charge is sent again');
 sent.push(sentKey(J)); ok(skip(J),'after sending, it is not sent again');
 console.log(fail?'FAILURES '+fail:'ALL PASS');process.exit(fail?1:0);
})();

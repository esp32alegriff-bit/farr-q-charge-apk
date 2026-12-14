// 2.2.8.5_H: the MANUAL/AUTO buttons and AUTO rules are gone (AUTO did nothing with the Shelly).
const fs=require('fs'),path=require('path');
const h=fs.readFileSync(path.join(__dirname,'../../app/src/main/assets/web/index.html'),'utf8');
let bad=0;const ok=(c,m)=>{console.log((c?'PASS ':'FAIL ')+m);if(!c)bad++;};
ok(!/farrMode\(/.test(h),'no MANUAL/AUTO buttons anywhere');
ok(!/farrAutoSave\(/.test(h),'no AUTO rules card');
ok(!/Relays and AUTO/.test(h),'no "Relays and AUTO" headings');
ok(/farrRelay\(1,true\)/.test(h)&&/farrRelay\(1,false\)/.test(h),'relay 1 ON and OFF stay');
ok(/farrCharge\(true\)/.test(h)&&/farrCharge\(false\)/.test(h),'START and STOP stay');
ok(/Ver_FarrQ_2\.2\.8\.5_H/.test(h),'version shows 2.2.8.5_H');
console.log(bad?'FAILED':'ALL PASS');process.exit(bad?1:0);

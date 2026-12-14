const cp=require('child_process'),fs=require('fs');const { cdpPage } = require('D:/Quran App/quran-karim/tools/qa/fs-motion/measure.js');
const sh=c=>cp.execSync('adb -s bee81250 '+c,{encoding:'utf8'});
(async()=>{const pid=sh('shell pidof com.quran.karim').trim();sh('forward tcp:9222 localabstract:webview_devtools_remote_'+pid);
const p=await cdpPage('http://127.0.0.1:9222');const snap=JSON.parse(fs.readFileSync('ls-snapshot-549.json'));
await p.evaluate(()=>{location.hash='#/'});await new Promise(r=>setTimeout(r,800));
await p.evaluate(s=>{localStorage.setItem('q.last',s)},snap['q.last']);
await p.evaluate(()=>location.reload());await new Promise(r=>setTimeout(r,3000));
const back=await p.evaluate(()=>{const o={};for(let i=0;i<localStorage.length;i++){const k=localStorage.key(i);o[k]=localStorage.getItem(k)}return {o,h:location.hash}});
const diff=Object.keys(Object.assign({},snap,back.o)).filter(k=>snap[k]!==back.o[k]);console.log(JSON.stringify({diff,h:back.h}));
const r=require('./phone549-results.json');r.restore2={diff,hash:back.h,note:'q.last re-saved by route after first restore; fixed in a second restore from home'};fs.writeFileSync('phone549-results.json',JSON.stringify(r,null,1));process.exit(0)})()

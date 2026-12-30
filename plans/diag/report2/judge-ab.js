// Same recitations into two versions of app.js, on a fixed clock (the app's timers run only when told to): are the verdicts the same, and how long does one
// result take on the real clock? node judge-ab.js <old app.js> [sessions] [other app.js, else web/app.js] [seed]
const path=require('path'),fs=require('fs'),cp=require('child_process'),root=cp.execSync('npm root -g',{encoding:'utf8',shell:true}).trim(),pw=require(path.join(root,'@playwright/test/node_modules/playwright'));
const [,,OLD,N0,OTHER,SEED]=process.argv,N=+N0||40,W='file:///'+path.resolve(__dirname,'../../../web/index.html').replace(/\\/g,'/').replace(/ /g,'%20');
const open=async(b,file)=>{const p=await(await b.newContext({viewport:{width:360,height:740}})).newPage();p.errs=[];p.T=[];p.on('pageerror',e=>p.errs.push(e.message));
 if(file)await p.route('**/web/app.js*',r=>r.fulfill({body:fs.readFileSync(file),contentType:'text/javascript'}));
 await p.addInitScript(()=>{window.__pn=performance.now.bind(performance)});await p.clock.install({time:new Date('2026-12-27T10:00:00')});
 await p.addInitScript(()=>{window.QA_NOFS=true;window.ReciteBridge={start(){},stop(){},setHints(){}};for(const k of['tour','micTips','onboarded','skipTip'])localStorage.setItem('q.'+k,'1');localStorage.setItem('q.mode','"pages"');
  window.ws=(a,b)=>QURAN.t[a-1][b-1].split(' ').filter(w=>/[ء-يٱ]/.test(w))});
 await p.goto(W);await p.clock.runFor(1500);return p};
const session=async(p,q)=>{const all={};const grab=async()=>Object.assign(all,await p.evaluate(()=>window.__rec?window.__rec.V:{}));
 await p.evaluate(()=>{window.QA_repEnd&&QA_repEnd();document.querySelectorAll('.dlg-back').forEach(x=>x.remove());localStorage.removeItem('q.hzResume');location.hash='#/'});await p.clock.runFor(400);
 await p.evaluate(q=>hzTestStart({k:'a',s:q.s,a1:q.a,a2:q.b,w:'o'},'m'),q);await p.clock.runFor(1200);
 await p.evaluate(()=>{if(!window.__rec.on)document.querySelector('#hifzBar [data-c="mic"]').click();onRecite('','state:listening')});
 for(const [t,m] of q.ev){const d=await p.evaluate(([t,m])=>{const a=__pn();onRecite(t,m);const d=__pn()-a;return[d,Object.assign({},window.__rec.V)]},[t,m]);if(m==='final')p.T.push(d[0]);Object.assign(all,d[1]);await p.clock.runFor(300)}
 await grab();await p.clock.runFor(3000);return JSON.stringify(Object.keys(all).sort().map(x=>x+'='+all[x]))};
(async()=>{const b=await pw.chromium.launch(),A=await open(b,OLD),B=await open(b,OTHER||null);let s=+SEED||7;const R=()=>(s=(s*16807)%2147483647)/2147483647;let diff=0,words=0;const cnt={};
 for(let k=0;k<N;k++){const sura=[67,78,36,55,2,112][k%6],n=sura===112?4:5+Math.floor(R()*4),a=sura===112?1:1+Math.floor(R()*10),q={s:sura,a,b:a+n-1,ev:[]};
  for(let y=a;y<a+n;y++){const z=R();if(z<.12)continue;let w=await A.evaluate(([s,y])=>ws(s,y),[sura,y]);const v=R();if(v<.25)w=w.map(x=>R()<.2?'زخرف':x);else if(v<.4)w=w.filter(()=>R()>.2);else if(v<.5)w=w.slice(0,Math.ceil(w.length/2));q.ev.push([w.slice(0,Math.ceil(w.length/2)).join(' '),'partial'],[w.join(' '),'final'])}
  const [x,y]=k%2?[await session(A,q),await session(B,q)]:(r=>r.reverse())([await session(B,q),await session(A,q)]);const l=JSON.parse(x);words+=l.length;l.forEach(e=>{const c=e.split('=')[1];cnt[c]=(cnt[c]||0)+1});if(x!==y){diff++;if(diff<4)console.log('DIFF',k,x.slice(0,300),'\n',y.slice(0,300))}}
 const st=T=>{T=T.sort((a,b)=>a-b);return{med:+T[T.length>>1].toFixed(1),p95:+T[Math.floor(T.length*.95)].toFixed(1)}};
 console.log(JSON.stringify({sessions:N,finals:A.T.length,verdicts:words,byValue:cnt,sessionsDifferent:diff,ms:{old:st(A.T),new:st(B.T)},errs:[A.errs,B.errs]}));await b.close()})();

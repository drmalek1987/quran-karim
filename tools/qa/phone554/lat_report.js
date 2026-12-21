const fs=require('fs'),r=JSON.parse(fs.readFileSync(process.argv[2],'utf8'));const e=r.events;
let last=null;const out=[];let t0=r.playStart;
for(const x of e){ if(x.k==='final'){ out.push({t:((x.ts-t0)/1000).toFixed(1),gapFromLastPartial:last?x.ts-last.ts:null,decMs:x.ms,lenMs:x.len,txt:x.t.slice(0,50)}); } if(x.k==='partial'||x.k==='final') last=x; }
console.log(out.map(o=>JSON.stringify(o)).join('\n'));console.log('red:',(r.red||[]).join(' '));console.log('w123',JSON.stringify(r.w123),'w191',JSON.stringify(r.w191));

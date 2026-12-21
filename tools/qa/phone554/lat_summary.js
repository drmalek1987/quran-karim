const fs=require('fs'),D='plans/phone555/';const med=a=>{if(!a.length)return null;a=a.slice().sort((x,y)=>x-y);const m=a.length>>1;return a.length%2?a[m]:(a[m-1]+a[m])/2};
const out={};
for(const f of fs.readdirSync(D).filter(x=>/^lat-(base|ovl)-(ownR2?|d2x\d)\.json$/.test(x))){
  const r=JSON.parse(fs.readFileSync(D+f,'utf8')),fin=[];let last=null;
  for(const x of r.events){ if(x.k==='final'){fin.push({dec:x.ms,len:x.len,gap:last?x.ts-last.ts:null,t:x.t});} if(x.k==='partial'||x.k==='final')last=x; }
  const after=[],other=[];fin.forEach((x,i)=>{ if(i>0&&fin[i-1].len>=12000)after.push(x);else other.push(x)});
  const w=r.words||[],find=(a,t)=>{const x=w.find(y=>y.a===a&&y.t.replace(/[\u064B-\u065F\u0670\u06D6-\u06ED]/g,'').includes(t));return x?x.i+':'+x.c:null};
  out[f.slice(4,-5)]={finals:fin.length,forcedCuts:fin.filter(x=>x.len>=12000).length,afterCut:{n:after.length,decMedMs:med(after.map(x=>x.dec)),decList:after.map(x=>x.dec),lenList:after.map(x=>x.len),gapMed:med(after.map(x=>x.gap).filter(Boolean))},
   other:{n:other.length,decMedMs:med(other.map(x=>x.dec)),gapMed:med(other.map(x=>x.gap).filter(Boolean))},
   red:(r.red||[]).join(' '),shown:w.filter(x=>/shown/.test(x.c)).length+'/'+w.length,la276:find(276,'لا'),ittaqu281:find(281,'وٱتقوا')||find(281,'واتقوا'),ayah276:w.filter(x=>x.a===276).map(x=>x.t+(/miss/.test(x.c)?'(RED)':'')).join(' ')};
}
fs.writeFileSync(D+'results.json',JSON.stringify(out,null,1));
for(const k of Object.keys(out).sort()){const o=out[k];console.log(k,'fin',o.finals,'cuts',o.forcedCuts,'after n',o.afterCut.n,'decMed',o.afterCut.decMedMs,'gapMed',o.afterCut.gapMed,'| other n',o.other.n,'decMed',o.other.decMedMs,'gapMed',o.other.gapMed,'| red',o.red,'| 276lA',o.la276,'| 281',o.ittaqu281)}

const fs=require('fs');
const sk=s=>s.replace(/[\u064B-\u065F\u0670\u06D6-\u06ED\u0640۞]/g,'').replace(/[أإآٱ]/g,'ا').replace(/ة/g,'ه').replace(/ى/g,'ي').replace(/[ؤئء]/g,'').replace(/[^\u0621-\u064A]/g,'');
function lcs(a,b){const n=a.length,m=b.length,d=Array.from({length:n+1},()=>new Int16Array(m+1));for(let i=n-1;i>=0;i--)for(let j=m-1;j>=0;j--)d[i][j]=a[i]===b[j]?d[i+1][j+1]+1:Math.max(d[i+1][j],d[i][j+1]);const out=[];let i=0,j=0;while(i<n&&j<m){if(a[i]===b[j]){out.push(i);i++;j++}else if(d[i+1][j]>=d[i][j+1])i++;else j++}return out}
function first(f){const r=JSON.parse(fs.readFileSync(f));const exp=r.words.map(w=>sk(w.t));const t0=r.playStart;const seen=new Array(exp.length).fill(null);let fin=[];
 for(const e of r.events){if(e.k!=='partial'&&e.k!=='final')continue;const words=[...fin,...e.t.split(/\s+/).map(sk).filter(Boolean)];
  for(const i of lcs(exp,words)) if(seen[i]===null) seen[i]=e.ts-t0; if(e.k==='final')fin=fin.concat(e.t.split(/\s+/).map(sk).filter(Boolean));}
 return seen;}
for(const k of ['d2x1','d2x2']){const a=first(`lat-base-${k}.json`),b=first(`lat-ovl-${k}.json`);const d=[];a.forEach((x,i)=>{if(x!==null&&b[i]!==null)d.push(b[i]-x)});d.sort((x,y)=>x-y);
 const q=p=>d[Math.floor(p*(d.length-1))];console.log(k,'n',d.length,'ovl-base ms: p10',q(.1),'med',q(.5),'p90',q(.9),'max',d[d.length-1],'min',d[0]);
 const big=[];a.forEach((x,i)=>{if(x!==null&&b[i]!==null&&Math.abs(b[i]-x)>1500)big.push(i+':'+(b[i]-x))});console.log(' |diff|>1.5s',big.join(' '));}
// edge words: words that appear in a forced-cut final's last 2 words in base OR first 2 words of the next final in ovl -> compare their first-shown time
function cutTimes(f){const r=JSON.parse(fs.readFileSync(f));return r.events.filter(e=>e.k==='final'&&e.len>=12000).map(e=>e.ts-r.playStart)}
for(const k of ['d2x1','d2x2']){const a=first(`lat-base-${k}.json`),b=first(`lat-ovl-${k}.json`),ca=cutTimes(`lat-base-${k}.json`);
 const d=[];a.forEach((x,i)=>{if(x===null||b[i]===null)return;const near=ca.some(c=>x>c-2500&&x<c+2500);if(near&&Math.abs(b[i]-x)<4000)d.push(b[i]-x)});d.sort((x,y)=>x-y);
 console.log(k,'edge words n',d.length,'ovl-base ms med',d[Math.floor(d.length/2)],'mean',Math.round(d.reduce((s,x)=>s+x,0)/d.length),'list',d.join(','));}

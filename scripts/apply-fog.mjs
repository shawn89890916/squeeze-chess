import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();

function replaceExact(src, target, replacement, label) {
  const count = src.split(target).length - 1;
  if (count !== 1) {
    throw new Error(`[${label}] Expected 1 match for target, found ${count}:\n${target.slice(0, 200)}`);
  }
  return src.replace(target, replacement);
}

function patchStringLiteral(jsCode, varName, fn) {
  const marker = `const ${varName}="`;
  const idx = jsCode.indexOf(marker);
  if (idx < 0) throw new Error(`Missing ${marker}`);
  const startQuote = idx + `const ${varName}=`.length;
  let k = startQuote + 1;
  while (k < jsCode.length) {
    if (jsCode[k] === '\\') { k += 2; continue; }
    if (jsCode[k] === '"') break;
    k++;
  }
  if (jsCode[k] !== '"') throw new Error(`Unterminated string for ${varName}`);
  const oldVal = JSON.parse(jsCode.slice(startQuote, k + 1));
  const newVal = fn(oldVal);
  return jsCode.slice(0, startQuote) + JSON.stringify(newVal) + jsCode.slice(k + 1);
}

// ---------- Shared rule snippets ----------
const xiangqiVisibleFn = `
function visible(s,t){
let n=90,vis=new Uint8Array(n)
if(!s.fog||s.end){vis.fill(1);return vis}
if(!t)return vis
let probe={...s,t}
for(let i=0;i<n;i++){
if(side(s.b[i])!==t)continue
vis[i]=1
for(let j=0;j<n;j++)if(can(probe,i,j))vis[j]=1
}
return vis}
`.trim();

const xiangqiMaskFn = `
function maskState(s,t){
let vis=visible(s,t),b=s.b.map((p,i)=>vis[i]?p:'.')
let legal=null
if(t&&t===s.t){
legal={}
for(let i=0;i<90;i++){
if(side(s.b[i])!==t)continue
let list=[]
for(let j=0;j<90;j++)if(play(s,i,j))list.push(j)
if(list.length)legal[i]=list
}}
let last=null,dest=-1
if(s.last){
if(s.t===-t){last=s.last;dest=s.dest}
else{
let a=vis[s.last[0]]?s.last[0]:-1,bIdx=vis[s.last[1]]?s.last[1]:-1
if(bIdx>=0){last=[a,bIdx];dest=bIdx}
}}
return {...s,b,vis:Array.from(vis,v=>v?'1':'0').join(''),legal,last,dest,took:s.took===t?1:0}}
`.trim();

const chessVisibleFn = `
function visible(s,t){
let n=64,vis=new Uint8Array(n)
if(!s.fog||s.end){vis.fill(1);return vis}
if(!t)return vis
let probe={...s,t,ep:t===s.t?s.ep:-1}
for(let i=0;i<n;i++){
if(side(s.b[i])!==t)continue
vis[i]=1
for(let j=0;j<n;j++)if(can(probe,i,j))vis[j]=1
}
if(probe.ep>=0){
for(let i=0;i<n;i++){
if(side(s.b[i])===t&&s.b[i].toLowerCase()==='p'&&can(probe,i,probe.ep)){vis[probe.ep+8*t]=1;break}
}}
return vis}
`.trim();

const chessMaskFn = `
function maskState(s,t){
let vis=visible(s,t),b=s.b.map((p,i)=>vis[i]?p:'.')
let legal=null
if(t&&t===s.t){
legal={}
for(let i=0;i<64;i++){
if(side(s.b[i])!==t)continue
let list=[]
for(let j=0;j<64;j++)if(play(s,i,j))list.push(j)
if(list.length)legal[i]=list
}}
let last=null,dest=-1
if(s.last){
if(s.t===-t){last=s.last;dest=s.dest}
else{
let a=vis[s.last[0]]?s.last[0]:-1,bIdx=vis[s.last[1]]?s.last[1]:-1
if(bIdx>=0){last=[a,bIdx];dest=bIdx}
}}
let ep=-1
if(t===s.t&&s.ep>=0){
for(let i=0;i<64;i++)if(side(s.b[i])===t&&s.b[i].toLowerCase()==='p'&&can(s,i,s.ep)){ep=s.ep;break}
}
let rook=s.rook
if(s.t===t&&rook&&!vis[rook[0]]&&!vis[rook[1]])rook=null
let pass=s.pass>=0&&vis[s.pass]?s.pass:-1
return {...s,b,vis:Array.from(vis,v=>v?'1':'0').join(''),legal,last,dest,ep,rook,pass,took:s.took===t?1:0}}
`.trim();

// ---------- 1. Patch src/server-core.mjs ----------
let server = fs.readFileSync(path.join(root, 'src', 'server-core.mjs'), 'utf8');
const westStartMarker = "const westRoom=(()=>{";
const wIdx = server.indexOf(westStartMarker);
let serverX = server.slice(0, wIdx);
let serverW = server.slice(wIdx);

// Xiangqi play
serverX = replaceExact(
  serverX,
  "let b=s.b.slice(),q={...s,b,t:-s.t,k:s.k+1,last:[i,j],dest:j},d=s.d\nb[j]=b[i];b[i]='.'\nif(s.bomb){",
  "let b=s.b.slice(),q={...s,b,t:-s.t,k:s.k+1,last:[i,j],dest:j,took:side(s.b[j])},d=s.d\nb[j]=b[i];b[i]='.'\nif(s.bomb){",
  'server xiangqi play took'
);
serverX = replaceExact(
  serverX,
  "}else if(q.k%s.n===0&&q.l<q.r){\nlet x=d===1?q.l++:q.r--,stop=d===1?q.r:q.l\nfor(let y=0;y<90;y+=9){",
  "}else if(!s.fog&&q.k%s.n===0&&q.l<q.r){\nlet x=d===1?q.l++:q.r--,stop=d===1?q.r:q.l\nfor(let y=0;y<90;y+=9){",
  'server xiangqi play skip push on fog'
);

// Xiangqi initial + visible + maskState
serverX = replaceExact(
  serverX,
  "function initial(n,d,c,bomb,show,seed,settings){\n let q={...start(n,d,c),stale:bomb&&false,show:!!show}\n return bomb?aim({...q,bomb:true,freedom:[0,1,2].includes(settings?.freedom)?settings.freedom:2,flying:settings?.flying??false,classic:true,seed,zone:{...blastConfig(q.b.length,settings),freedom:settings?.freedom??2,flying:settings?.flying??false}}):q\n}",
  "function initial(n,d,c,bomb,show,seed,settings,fog=false){\n if(fog)return {...start(5,1,false),fog:true,classic:true,freedom:0,flying:true,stale:false,show:false}\n let q={...start(n,d,c),stale:bomb&&false,show:!!show}\n return bomb?aim({...q,bomb:true,freedom:[0,1,2].includes(settings?.freedom)?settings.freedom:2,flying:settings?.flying??false,classic:true,seed,zone:{...blastConfig(q.b.length,settings),freedom:settings?.freedom??2,flying:settings?.flying??false}}):q\n}\n" + xiangqiVisibleFn + "\n" + xiangqiMaskFn,
  'server xiangqi initial+visible+maskState'
);

// Xiangqi room
serverX = replaceExact(
  serverX,
  "r={[black?'black':'red']:key,s:initial(n,d,!!c,!!o.bomb,o.show===true,Math.floor(Math.random()*4294967296),o.zone)};if(!r.s.bomb)r.s.stale=o.stale===true;if(!r.s.bomb&&o.shuffle===true){r.s.shuffle=true;r.s.flow=Math.floor(Math.random()*4294967296)}",
  "r={[black?'black':'red']:key,s:initial(n,d,!!c,!!o.bomb,o.show===true,Math.floor(Math.random()*4294967296),o.zone,o.fog===true)};if(!r.s.bomb&&!r.s.fog)r.s.stale=o.stale===true;if(!r.s.bomb&&!r.s.fog&&o.shuffle===true){r.s.shuffle=true;r.s.flow=Math.floor(Math.random()*4294967296)}",
  'server xiangqi room init'
);

serverX = replaceExact(
  serverX,
  "return [r,{s:r.s,t,chat:t?r.chat||[]:[],ready:!!(r.red&&r.black),history:r.history}]}",
  "if(r.s.fog&&!r.s.end)return [r,{s:maskState(r.s,t),t,chat:t?r.chat||[]:[],ready:!!(r.red&&r.black),history:null}]\nreturn [r,{s:r.s,t,chat:t?r.chat||[]:[],ready:!!(r.red&&r.black),history:r.history}]}",
  'server xiangqi room mask return'
);

// Chess castleOK
serverW = replaceExact(
  serverW,
  "for(let u=i+d;u!==r;u+=d)if(s.b[u]!=='.')return false\n if(danger(s,z))return false",
  "for(let u=i+d;u!==r;u+=d)if(s.b[u]!=='.')return false\n if(s.fog)return true\n if(danger(s,z))return false",
  'server chess castleOK fog'
);
// Chess play king capture + took + skip push
serverW = replaceExact(
  serverW,
  "if(s.classic&&!s.analysis20&&s.b[j].toLowerCase()==='k')return",
  "if(s.classic&&!s.fog&&!s.analysis20&&s.b[j].toLowerCase()==='k')return",
  'server chess play allow king capture in fog'
);
serverW = replaceExact(
  serverW,
  "let b=s.b.slice(),q={...s,b,t:-s.t,k:s.k+1,last:[i,j],dest:j},d=s.d",
  "let b=s.b.slice(),q={...s,b,t:-s.t,k:s.k+1,last:[i,j],dest:j,took:(s.classic&&s.b[i].toLowerCase()==='p'&&j===s.ep&&s.b[j]==='.')?-s.t:side(s.b[j])},d=s.d",
  'server chess play took'
);
serverW = replaceExact(
  serverW,
  "}else if(q.k%s.n===0&&q.l<q.r){\nlet x=d===1?q.l++:q.r--,stop=d===1?q.r:q.l\nfor(let y=0;y<64;y+=8){",
  "}else if(!s.fog&&q.k%s.n===0&&q.l<q.r){\nlet x=d===1?q.l++:q.r--,stop=d===1?q.r:q.l\nfor(let y=0;y<64;y+=8){",
  'server chess play skip push on fog'
);
// Chess initial + visible + maskState
serverW = replaceExact(
  serverW,
  "function initial(n,d,c,bomb,show,seed,settings){\n let q={...start(n,d,c),stale:bomb&&true,rights:15,show:!!show}\n return bomb?aim({...q,bomb:true,classic:true,seed,zone:blastConfig(q.b.length,settings)}):q\n}",
  "function initial(n,d,c,bomb,show,seed,settings,fog=false){\n if(fog)return {...start(5,1,false),fog:true,classic:true,rights:15,ep:-1,stale:true,show:false}\n let q={...start(n,d,c),stale:bomb&&true,rights:15,show:!!show}\n return bomb?aim({...q,bomb:true,classic:true,seed,zone:blastConfig(q.b.length,settings)}):q\n}\n" + chessVisibleFn + "\n" + chessMaskFn,
  'server chess initial+visible+maskState'
);
serverW = replaceExact(
  serverW,
  "r={[black?'black':'red']:key,s:initial(n,d,!!c,!!o.bomb,o.show===true,Math.floor(Math.random()*4294967296),o.zone)};if(!r.s.bomb)r.s.stale=o.stale===true;if(!r.s.bomb&&o.shuffle===true){r.s.shuffle=true;r.s.flow=Math.floor(Math.random()*4294967296)}",
  "r={[black?'black':'red']:key,s:initial(n,d,!!c,!!o.bomb,o.show===true,Math.floor(Math.random()*4294967296),o.zone,o.fog===true)};if(!r.s.bomb&&!r.s.fog)r.s.stale=o.stale===true;if(!r.s.bomb&&!r.s.fog&&o.shuffle===true){r.s.shuffle=true;r.s.flow=Math.floor(Math.random()*4294967296)}",
  'server chess room init'
);
serverW = replaceExact(
  serverW,
  "return [r,{s:r.s,t,chat:t?r.chat||[]:[],ready:!!(r.red&&r.black),history:r.history}]}",
  "if(r.s.fog&&!r.s.end)return [r,{s:maskState(r.s,t),t,chat:t?r.chat||[]:[],ready:!!(r.red&&r.black),history:null}]\nreturn [r,{s:r.s,t,chat:t?r.chat||[]:[],ready:!!(r.red&&r.black),history:r.history}]}",
  'server chess room mask return'
);

fs.writeFileSync(path.join(root, 'src', 'server-core.mjs'), serverX + serverW, 'utf8');
console.log('Patched src/server-core.mjs');

// ---------- Helper: Build belief board on client & fog AI inside brain ----------
function makeFogBeliefHelper(isChess) {
  const N = isChess ? 64 : 90;
  const fallbackIdx = isChess
    ? `(s.t===1?Array.from({length:8},(_,i)=>i):Array.from({length:8},(_,i)=>56+i))`
    : `(s.t===1?[3,4,5,12,13,14,21,22,23]:[84,85,86,75,76,77,66,67,68])`;
  return `
function buildBelief(frames,t){
let base=frames[0].b.slice(),mem=base.slice(),origCount={}
for(let p of base)if(side(p)===-t)origCount[p]=(origCount[p]||0)+1
for(let f of frames){
let v=visible(f,t)
for(let u=0;u<${N};u++){
if(v[u])mem[u]=f.b[u]
else if(side(mem[u])===t)mem[u]='.'
}}
let cur={}
for(let u=0;u<${N};u++)if(side(mem[u])===-t)cur[mem[u]]=(cur[mem[u]]||0)+1
let vNow=visible(frames.at(-1),t)
for(let p in cur){
while(cur[p]>(origCount[p]||0)){
let idx=mem.findIndex((x,u)=>x===p&&!vNow[u])
if(idx<0)break
mem[idx]='.';cur[p]--
}}
let ek=t===1?'k':'K'
if(!mem.includes(ek)){
let s=frames.at(-1),pref=${fallbackIdx}.filter(u=>!vNow[u]&&mem[u]==='.')
let pos=pref.length?pref[0]:mem.findIndex((x,u)=>!vNow[u]&&x==='.')
if(pos>=0)mem[pos]=ek
}
return mem}
`.trim();
}

function patchBrain(brain, isChess) {
  const N = isChess ? 64 : 90;
  const posWin = isChess ? '白方胜' : '红方胜';
  const fallbackKing = isChess
    ? `(s.t===1?Array.from({length:8},(_,i)=>i):Array.from({length:8},(_,i)=>56+i))`
    : `(s.t===1?[3,4,5,12,13,14,21,22,23]:[84,85,86,75,76,77,66,67,68])`;

  // Mirror rules
  if (!isChess) {
    brain = replaceExact(
      brain,
      "let b=s.b.slice(),q={...s,b,t:-s.t,k:s.k+1,last:[i,j],dest:j},d=s.d\nb[j]=b[i];b[i]='.'\nif(s.bomb){",
      "let b=s.b.slice(),q={...s,b,t:-s.t,k:s.k+1,last:[i,j],dest:j,took:side(s.b[j])},d=s.d\nb[j]=b[i];b[i]='.'\nif(s.bomb){",
      'xq brain play took'
    );
    brain = replaceExact(
      brain,
      "}else if(q.k%s.n===0&&q.l<q.r){\nlet x=d===1?q.l++:q.r--,stop=d===1?q.r:q.l\nfor(let y=0;y<90;y+=9){",
      "}else if(!s.fog&&q.k%s.n===0&&q.l<q.r){\nlet x=d===1?q.l++:q.r--,stop=d===1?q.r:q.l\nfor(let y=0;y<90;y+=9){",
      'xq brain skip push'
    );
    brain = replaceExact(
      brain,
      "function initial(n,d,c,bomb,show,seed,settings){\n let q={...start(n,d,c),stale:bomb&&false,show:!!show}\n return bomb?aim({...q,bomb:true,freedom:[0,1,2].includes(settings?.freedom)?settings.freedom:2,flying:settings?.flying??false,classic:true,seed,zone:{...blastConfig(q.b.length,settings),freedom:settings?.freedom??2,flying:settings?.flying??false}}):q\n}",
      "function initial(n,d,c,bomb,show,seed,settings,fog=false){\n if(fog)return {...start(5,1,false),fog:true,classic:true,freedom:0,flying:true,stale:false,show:false}\n let q={...start(n,d,c),stale:bomb&&false,show:!!show}\n return bomb?aim({...q,bomb:true,freedom:[0,1,2].includes(settings?.freedom)?settings.freedom:2,flying:settings?.flying??false,classic:true,seed,zone:{...blastConfig(q.b.length,settings),freedom:settings?.freedom??2,flying:settings?.flying??false}}):q\n}\n" + xiangqiVisibleFn,
      'xq brain initial+visible'
    );
    // baseValue collapse penalty gate
    brain = replaceExact(
      brain,
      "(s.c&&s.l<s.r?(400*(a[14]-b[14])+1600*(a[5]-b[5]))/n:0)}",
      "(!s.bomb&&!s.fog&&s.c&&s.l<s.r?(400*(a[14]-b[14])+1600*(a[5]-b[5]))/n:0)}",
      'xq brain baseValue'
    );
    // push in solve
    brain = replaceExact(
      brain,
      "push=s.l<s.r&&(s.k+1)%s.n===0,quiet=d<=0&&!check&&!push",
      "push=!s.bomb&&!s.fog&&s.l<s.r&&(s.k+1)%s.n===0,quiet=d<=0&&!check&&!push",
      'xq brain solve push'
    );
  } else {
    brain = replaceExact(
      brain,
      "for(let u=i+d;u!==r;u+=d)if(s.b[u]!=='.')return false\n if(danger(s,z))return false",
      "for(let u=i+d;u!==r;u+=d)if(s.b[u]!=='.')return false\n if(s.fog)return true\n if(danger(s,z))return false",
      'ch brain castleOK'
    );
    brain = replaceExact(
      brain,
      "if(s.classic&&!s.analysis20&&s.b[j].toLowerCase()==='k')return",
      "if(s.classic&&!s.fog&&!s.analysis20&&s.b[j].toLowerCase()==='k')return",
      'ch brain king cap'
    );
    brain = replaceExact(
      brain,
      "let b=s.b.slice(),q={...s,b,t:-s.t,k:s.k+1,last:[i,j],dest:j},d=s.d",
      "let b=s.b.slice(),q={...s,b,t:-s.t,k:s.k+1,last:[i,j],dest:j,took:(s.classic&&s.b[i].toLowerCase()==='p'&&j===s.ep&&s.b[j]==='.')?-s.t:side(s.b[j])},d=s.d",
      'ch brain play took'
    );
    brain = replaceExact(
      brain,
      "}else if(q.k%s.n===0&&q.l<q.r){\nlet x=d===1?q.l++:q.r--,stop=d===1?q.r:q.l\nfor(let y=0;y<64;y+=8){",
      "}else if(!s.fog&&q.k%s.n===0&&q.l<q.r){\nlet x=d===1?q.l++:q.r--,stop=d===1?q.r:q.l\nfor(let y=0;y<64;y+=8){",
      'ch brain skip push'
    );
    brain = replaceExact(
      brain,
      "function initial(n,d,c,bomb,show,seed,settings){\n let q={...start(n,d,c),stale:bomb&&true,rights:15,show:!!show}\n return bomb?aim({...q,bomb:true,classic:true,seed,zone:blastConfig(q.b.length,settings)}):q\n}",
      "function initial(n,d,c,bomb,show,seed,settings,fog=false){\n if(fog)return {...start(5,1,false),fog:true,classic:true,rights:15,ep:-1,stale:true,show:false}\n let q={...start(n,d,c),stale:bomb&&true,rights:15,show:!!show}\n return bomb?aim({...q,bomb:true,classic:true,seed,zone:blastConfig(q.b.length,settings)}):q\n}\n" + chessVisibleFn,
      'ch brain initial+visible'
    );
    brain = replaceExact(
      brain,
      "if(s.c&&s.l<s.r&&x===(s.d>0?s.l:s.r))v-=Math.min(1900,v*.85)/(s.n-s.k%s.n)",
      "if(!s.bomb&&!s.fog&&s.c&&s.l<s.r&&x===(s.d>0?s.l:s.r))v-=Math.min(1900,v*.85)/(s.n-s.k%s.n)",
      'ch brain baseValue'
    );
    brain = replaceExact(
      brain,
      "let push=s.l<s.r&&(s.k+1)%s.n===0",
      "let push=!s.bomb&&!s.fog&&s.l<s.r&&(s.k+1)%s.n===0",
      'ch brain solve push'
    );
    brain = replaceExact(
      brain,
      "if((s.k+2)%s.n!==0||s.l===s.r){\n let safe=ls.filter(q=>q.end||!danger(q,-q.t))\n if(safe.length)ls=safe\n}",
      "if(!s.fog&&((s.k+2)%s.n!==0||s.l===s.r)){\n let safe=ls.filter(q=>q.end||!danger(q,-q.t))\n if(safe.length)ls=safe\n}",
      'ch brain safe filter'
    );
  }

  // CRITICAL BUG FIX: value(s) checked !s.classic instead of !s.bomb
  brain = replaceExact(
    brain,
    "let v=baseline(s)\n if(!s.classic)return v",
    "let v=baseline(s)\n if(!s.bomb)return v",
    (isChess ? 'ch' : 'xq') + ' brain value() !s.bomb fix'
  );

  // Fair Fog-of-War belief search inside onmessage
  const fogHandler = `
if(s.fog&&e.data.belief){
let win=s.t===1?'${posWin}':'黑方胜'
let instant=ls.find(q=>q.end===win)
if(instant){postMessage({best:instant,depth:0,ms:390,nodes:0});return}
let ms=level===0?650:level===2?1400:950
if(ls.length===1)ms=350
let margin=[180,45,0][level]
let pairs=ls.map(q=>{
let [i,j]=q.last,bb=e.data.belief.slice()
if(q.rook){bb[q.rook[1]]=bb[q.rook[0]];bb[q.rook[0]]='.'}
if(q.pass>=0)bb[q.pass]='.'
bb[j]=q.b[j];bb[i]='.'
let vq=visible(q,s.t),vc=0
for(let u=0;u<${N};u++)if(vq[u]){bb[u]=q.b[u];vc++}
let ek=s.t===1?'k':'K'
if(!q.end&&!bb.includes(ek)){
let pref=${fallbackKing}.filter(u=>!vq[u]&&bb[u]==='.')
let pos=pref.length?pref[0]:bb.findIndex((x,u)=>!vq[u]&&x==='.')
if(pos>=0)bb[pos]=ek
}
let bq={...q,b:bb}
return {real:q,bq,vc}
})
function pickPair(rows){
let best=rows[0][1]
if(!margin||Math.abs(best)>990000)return rows[0][0].real
let subset=rows.filter(x=>best-x[1]<margin).slice(0,level?5:9)
let w=subset.map(x=>Math.exp((x[1]-best)/(margin*.52)))
let r=Math.random()*w.reduce((a,b)=>a+b,0)
for(let i=0;i<w.length;i++)if((r-=w[i])<=0)return subset[i][0].real
return rows[0][0].real
}
until=performance.now()+ms-100;nodes=0;table=new Map();killers=[]
let rows=pairs.map(p=>[p,(p.real.end?(p.real.end==='和棋'?0:p.real.end===win?1e6:-1e6):-value(p.bq))+3*p.vc])
rows.sort((a,b)=>b[1]-a[1])
let best=pickPair(rows),depth=0
if(typeof self!=='undefined')postMessage({partial:best})
try{
let ordered=rows.map(x=>x[0])
for(let d=1;d<=[1,3,6][level];d++){
let a=-Infinity,nextRows=[]
for(let p of ordered){
let v=-solve(p.bq,d-1,-Infinity,margin-a,1)+3*p.vc
nextRows.push([p,v])
if(v>a)a=v
if(a>=999999)break
}
nextRows.sort((a,b)=>b[1]-a[1])
best=pickPair(nextRows);depth=d
if(typeof self!=='undefined')postMessage({partial:best})
ordered=nextRows.map(x=>x[0])
if(Math.abs(a)>990000||ordered.length===1)break
}}catch(err){if(err!==0)throw err}
postMessage({best,depth,ms,nodes});return}
`;

  brain = replaceExact(
    brain,
    "let ms=Math.min(1180,460+ls.length*10+(danger(s,s.t)?180:0)+(s.l<s.r&&s.n-s.k%s.n<=2?150:0))",
    fogHandler + "let ms=Math.min(1180,460+ls.length*10+(danger(s,s.t)?180:0)+(s.l<s.r&&s.n-s.k%s.n<=2?150:0))",
    (isChess ? 'ch' : 'xq') + ' brain fog onmessage'
  );

  return brain;
}

// ---------- 2. Patch HTML files ----------
function patchHtml(fileName, isChess) {
  let doc = fs.readFileSync(path.join(root, 'src', fileName), 'utf8');
  const tag = isChess ? 'chess' : 'xiangqi';
  const N = isChess ? 64 : 90;

  // --- CSS ---
  const fogCss = `
#fogCurtain{position:absolute;inset:0;z-index:8;display:flex;align-items:center;justify-content:center;background:#0d131ad9;backdrop-filter:blur(7px);border-radius:10px;color:#edf2f7;text-align:center;padding:24px}
#fogCurtain[hidden]{display:none!important}
#fogCurtain>div{display:flex;flex-direction:column;align-items:center;gap:14px;background:#1a222c;border:1px solid #415164;border-radius:14px;padding:24px 32px;box-shadow:0 16px 40px #0008}
#fogCurtain p{margin:0;font-size:20px;font-weight:700;letter-spacing:.04em}
#curtainToken{width:28px;height:28px;border-radius:50%;background:var(--side,var(--red));border:2px solid #ffffff99;display:block}
#reviewFog{margin:8px 0}
#reviewFog[hidden]{display:none!important}
#reviewFog button{font-size:13px;padding:7px 4px}
.boardWrapFog{position:relative}
@media(max-width:480px){#stylePick{grid-auto-flow:row;grid-template-columns:repeat(3,1fr)}}
.sample .fogSweep{animation:fogSweep 3.3s cubic-bezier(.5,0,.2,1) infinite}
.sample .fogReveal{animation:fogReveal 3.3s ease-in-out infinite}
@keyframes fogSweep{0%,22%{transform:none;opacity:1}50%,88%{transform:translateX(112px);opacity:0}100%{transform:none;opacity:1}}
@keyframes fogReveal{0%,32%{opacity:0}52%,88%{opacity:1}100%{opacity:0}}
#board{position:relative}
main{position:relative}
`;
  doc = replaceExact(doc, '</style><body', fogCss + '</style><body', `${tag} css`);

  // --- SVG defs & #fog layer ---
  doc = replaceExact(
    doc,
    '<pattern id="zoneStripe"',
    '<pattern id="fogPattern" width="28" height="28" patternUnits="userSpaceOnUse"><path d="M-7 7L7-7M0 28L28 0M21 35L35 21" stroke="#8aa4bd" stroke-width="4" opacity=".09"/></pattern><pattern id="zoneStripe"',
    `${tag} fogPattern def`
  );
  doc = replaceExact(
    doc,
    '<g id="pieces"></g><g id="targets"></g>',
    '<g id="pieces"></g><g id="fog" pointer-events="none"></g><g id="targets"></g>',
    `${tag} fog svg group`
  );

  // --- Pass-and-play curtain ---
  doc = replaceExact(
    doc,
    '<div class="seat" id="south" data-local></div>',
    '<div id="fogCurtain" data-local hidden><div><i id="curtainToken"></i><p id="curtainTitle"></p><button type="button" id="curtainBtn" class="dark"></button></div></div><div class="seat" id="south" data-local></div>',
    `${tag} fogCurtain markup`
  );

  // --- Settings #stylePick and #kinds ---
  doc = replaceExact(
    doc,
    '<button type="button" aria-pressed="false">随机轰炸</button><button type="button" aria-pressed="false">自定义</button>',
    '<button type="button" aria-pressed="false">随机轰炸</button><button type="button" aria-pressed="false">迷雾</button><button type="button" aria-pressed="false">自定义</button>',
    `${tag} stylePick fog btn`
  );
  doc = replaceExact(
    doc,
    '<button type="button" aria-pressed="false">轰炸</button></div></div>',
    '<button type="button" aria-pressed="false">轰炸</button><button type="button" aria-pressed="false">迷雾</button></div></div>',
    `${tag} kinds fog btn`
  );

  // --- Rules dialog note ---
  const fogRuleZh = isChess
    ? '<p>迷雾模式：仅可见己方棋子及合法可走格。兵被挡住的前格不可见，但可斜向侦察或吃子；无将军提示，可直接王车易位（不提示受攻），吃掉对方国王即获胜。</p>'
    : '<p>迷雾模式：仅可见己方棋子及合法可走格。炮可见炮架前的空格与架后可吃敌子，马腿被挡时看不到落点。无将军提示，允许飞将，吃掉对方将帅即获胜。</p>';
  doc = replaceExact(
    doc,
    '<p>● 可以走　× 有危险，仍可走</p>',
    fogRuleZh + '<p>● 可以走　× 有危险，仍可走</p>',
    `${tag} rules fog text`
  );

  // --- Replay perspective switcher ---
  const viewButtons = isChess
    ? '<div id="reviewFog" class="choices" hidden><button type="button" aria-pressed="true">全景</button><button type="button" aria-pressed="false">白方视野</button><button type="button" aria-pressed="false">黑方视野</button></div>'
    : '<div id="reviewFog" class="choices" hidden><button type="button" aria-pressed="true">全景</button><button type="button" aria-pressed="false">红方视野</button><button type="button" aria-pressed="false">黑方视野</button></div>';
  doc = replaceExact(
    doc,
    '<div id="frameCount" data-local></div>',
    viewButtons + '<div id="frameCount" data-local></div>',
    `${tag} reviewFog markup`
  );

  // --- Split script for clean surgical edits ---
  const sStart = doc.indexOf('<script>') + 8;
  const sEnd = doc.lastIndexOf('</script>');
  let js = doc.slice(sStart, sEnd);

  // 1) Patch embedded `const brain="..."` FIRST so its escaped copy doesn't duplicate client rule matches
  js = patchStringLiteral(js, 'brain', (b) => patchBrain(b, isChess));

  // 2) Mirror rules in client script
  if (!isChess) {
    js = replaceExact(
      js,
      "let b=s.b.slice(),q={...s,b,t:-s.t,k:s.k+1,last:[i,j],dest:j},d=s.d\nb[j]=b[i];b[i]='.'\nif(s.bomb){",
      "let b=s.b.slice(),q={...s,b,t:-s.t,k:s.k+1,last:[i,j],dest:j,took:side(s.b[j])},d=s.d\nb[j]=b[i];b[i]='.'\nif(s.bomb){",
      `${tag} script play took`
    );
    js = replaceExact(
      js,
      "}else if(q.k%s.n===0&&q.l<q.r){\nlet x=d===1?q.l++:q.r--,stop=d===1?q.r:q.l\nfor(let y=0;y<90;y+=9){",
      "}else if(!s.fog&&q.k%s.n===0&&q.l<q.r){\nlet x=d===1?q.l++:q.r--,stop=d===1?q.r:q.l\nfor(let y=0;y<90;y+=9){",
      `${tag} script skip push`
    );
    js = replaceExact(
      js,
      "function initial(n,d,c,bomb,show,seed,settings){\n let q={...start(n,d,c),stale:bomb&&false,show:!!show}\n return bomb?aim({...q,bomb:true,freedom:[0,1,2].includes(settings?.freedom)?settings.freedom:2,flying:settings?.flying??false,classic:true,seed,zone:{...blastConfig(q.b.length,settings),freedom:settings?.freedom??2,flying:settings?.flying??false}}):q\n}",
      "function initial(n,d,c,bomb,show,seed,settings,fog=false){\n if(fog)return {...start(5,1,false),fog:true,classic:true,freedom:0,flying:true,stale:false,show:false}\n let q={...start(n,d,c),stale:bomb&&false,show:!!show}\n return bomb?aim({...q,bomb:true,freedom:[0,1,2].includes(settings?.freedom)?settings.freedom:2,flying:settings?.flying??false,classic:true,seed,zone:{...blastConfig(q.b.length,settings),freedom:settings?.freedom??2,flying:settings?.flying??false}}):q\n}\n" + xiangqiVisibleFn + "\n" + makeFogBeliefHelper(false),
      `${tag} script initial+visible+belief`
    );
  } else {
    js = replaceExact(
      js,
      "for(let u=i+d;u!==r;u+=d)if(s.b[u]!=='.')return false\n if(danger(s,z))return false",
      "for(let u=i+d;u!==r;u+=d)if(s.b[u]!=='.')return false\n if(s.fog)return true\n if(danger(s,z))return false",
      `${tag} script castleOK`
    );
    js = replaceExact(
      js,
      "if(s.classic&&!s.analysis20&&s.b[j].toLowerCase()==='k')return",
      "if(s.classic&&!s.fog&&!s.analysis20&&s.b[j].toLowerCase()==='k')return",
      `${tag} script king cap`
    );
    js = replaceExact(
      js,
      "let b=s.b.slice(),q={...s,b,t:-s.t,k:s.k+1,last:[i,j],dest:j},d=s.d",
      "let b=s.b.slice(),q={...s,b,t:-s.t,k:s.k+1,last:[i,j],dest:j,took:(s.classic&&s.b[i].toLowerCase()==='p'&&j===s.ep&&s.b[j]==='.')?-s.t:side(s.b[j])},d=s.d",
      `${tag} script play took`
    );
    js = replaceExact(
      js,
      "}else if(q.k%s.n===0&&q.l<q.r){\nlet x=d===1?q.l++:q.r--,stop=d===1?q.r:q.l\nfor(let y=0;y<64;y+=8){",
      "}else if(!s.fog&&q.k%s.n===0&&q.l<q.r){\nlet x=d===1?q.l++:q.r--,stop=d===1?q.r:q.l\nfor(let y=0;y<64;y+=8){",
      `${tag} script skip push`
    );
    js = replaceExact(
      js,
      "function initial(n,d,c,bomb,show,seed,settings){\n let q={...start(n,d,c),stale:bomb&&true,rights:15,show:!!show}\n return bomb?aim({...q,bomb:true,classic:true,seed,zone:blastConfig(q.b.length,settings)}):q\n}",
      "function initial(n,d,c,bomb,show,seed,settings,fog=false){\n if(fog)return {...start(5,1,false),fog:true,classic:true,rights:15,ep:-1,stale:true,show:false}\n let q={...start(n,d,c),stale:bomb&&true,rights:15,show:!!show}\n return bomb?aim({...q,bomb:true,classic:true,seed,zone:blastConfig(q.b.length,settings)}):q\n}\n" + chessVisibleFn + "\n" + makeFogBeliefHelper(true),
      `${tag} script initial+visible+belief`
    );
  }

  // 3) demo(kind) & examples()
  const fogDemoBranch = `else if(kind===3){
 art=man(84,28,'R','shift')+man(196,84,w?'n':'h','fogReveal')
 art+='<rect x="224" y="0" width="112" height="112" fill="#0e141b" opacity=".85"/><g class="fogSweep"><rect x="112" y="0" width="112" height="112" fill="#0e141b" opacity=".85"/><path d="M112 0V112" stroke="#6b859e" stroke-width="3" opacity=".65"/></g>'
 }`;
  js = replaceExact(
    js,
    "}else art+=man(84,28,'R','shift')+man(252,84,'p','fall')",
    "}" + fogDemoBranch + "else art+=man(84,28,'R','shift')+man(252,84,'p','fall')",
    `${tag} demo(3)`
  );
  js = replaceExact(
    js,
    "['推板将相邻两子向右推一格，空格后的棋子不动','左边一列连同两枚棋子消失','一枚棋子逃出红圈，另一枚被炸掉'][kind]",
    "['推板将相邻两子向右推一格，空格后的棋子不动','左边一列连同两枚棋子消失','一枚棋子逃出红圈，另一枚被炸掉','棋子移动后驱散迷雾，显现暗处的敌方棋子'][kind]",
    `${tag} demo aria-label`
  );
  js = replaceExact(
    js,
    "let names=['挤压','坍塌','随机轰炸'],desc=['碰到空位就停。整行排满时，最远的棋子被推出去。','边列消失，其他棋子留在原位。','按点可选 1×1 到 7×7，超出棋盘的部分忽略。按行可分别设置横行和竖列数。橙色区域内的棋子在倒计时结束时出局。']",
    "let names=['挤压','坍塌','随机轰炸','迷雾'],desc=['碰到空位就停。整行排满时，最远的棋子被推出去。','边列消失，其他棋子留在原位。','按点可选 1×1 到 7×7，超出棋盘的部分忽略。按行可分别设置横行和竖列数。橙色区域内的棋子在倒计时结束时出局。','仅可见己方棋子及合法可走格。无将军提示，吃掉对方将王即胜。']",
    `${tag} examples()`
  );

  // 4) fitBoard & wallView
  js = replaceExact(
    js,
    "let w=q.b.length===90?900:800,h=w===900?1000:800,p=q.bomb?0:118\n let lip=q.bomb||q.c?0:q.shuffle?118:78",
    "let w=q.b.length===90?900:800,h=w===900?1000:800,p=q.bomb||q.fog?0:118\n let lip=q.bomb||q.fog||q.c?0:q.shuffle?118:78",
    `${tag} fitBoard`
  );
  js = replaceExact(
    js,
    "function wallView(q,n){\n if(q.bomb)return ''",
    "function wallView(q,n){\n if(q.bomb||q.fog)return ''",
    `${tag} wallView`
  );

  // 5) Helper functions for Fog UI + data-i on piece()
  const fogUiHelpers = `
let fogWait=false,reviewFogSide=0
const pieceNode=k=>$('pieces').querySelector('[data-i="'+k+'"]')
function viewerSide(){
if(!s.fog||s.end)return 0
if(id)return me
if(mode===0&&practice)return 0
if(mode===0)return me
return fogWait?0:s.t
}
function getVis(q){
if(!q.fog||q.end)return new Uint8Array(q.b.length).fill(1)
if(id&&typeof q.vis==='string')return Uint8Array.from(q.vis,c=>c==='1'?1:0)
return visible(q,viewerSide())
}
function isLegalMove(q,i,j){
if(id&&q.fog&&!q.end)return Boolean(q.legal?.[i]?.includes(j))
return Boolean(play(q,i,j))
}
function fogView(q,vis){
if(!q.fog||!vis)return ''
let W=q.b.length===90?9:8,H=q.b.length/W,path='',edge=''
for(let u=0;u<W*H;u++){
if(vis[u])continue
let x=X(u)-50,y=Y(u)-50,c=u%W,r=Math.floor(u/W)
path+='M'+x+' '+y+'h100v100h-100Z'
if(r>0&&vis[u-W])edge+='M'+x+' '+y+'h100'
if(r<H-1&&vis[u+W])edge+='M'+x+' '+(y+100)+'h100'
if(c>0&&vis[u-1])edge+='M'+x+' '+y+'v100'
if(c<W-1&&vis[u+1])edge+='M'+(x+100)+' '+y+'v100'
}
return path?'<g pointer-events="none"><path d="'+path+'" fill="#0e141b" opacity=".82"/><path d="'+path+'" fill="url(#fogPattern)"/>'+(edge?'<path d="'+edge+'" fill="none" stroke="#6b859e" stroke-width="3.5" opacity=".55"/>':'')+'</g>':''
}
function updateCurtain(){
let el=$('fogCurtain');if(!el)return
let show=fogWait&&mode===1&&!!s.fog&&!s.end&&!document.body.classList.contains('starting')
el.hidden=!show
if(!show)return
$('curtainToken').style.setProperty('--side',s.t>0?'var(--red)':'var(--ink)')
$('curtainTitle').textContent=s.t>0?(western?bi('请交给白方','Pass to White'):bi('请交给红方','Pass to Red')):bi('请交给黑方','Pass to Black')
$('curtainBtn').textContent=bi('点击查看视野','Reveal view')
}
`.trim();

  if (!isChess) {
    js = replaceExact(
      js,
      "function piece(p,i,selected){\nlet key='rheakcpRHEAKCP'.indexOf(p)\nreturn `<g transform=\"translate(${X(i)} ${Y(i)})\">${metalPart('coin'+key,1,selected)}</g>`\n}",
      "function piece(p,i,selected){\nlet key='rheakcpRHEAKCP'.indexOf(p)\nreturn `<g data-i=\"${i}\" transform=\"translate(${X(i)} ${Y(i)})\">${metalPart('coin'+key,1,selected)}</g>`\n}\n" + fogUiHelpers,
      'xiangqi piece data-i + fog helpers'
    );
  } else {
    js = replaceExact(
      js,
      "function piece(p,i,selected){\n let key=p.toLowerCase(),size={p:.79,k:1.03,q:1,n:.96,r:.91,b:.97}[key]\n let flat=planar(p,i,selected).replace(/^<g[^>]*>/,'').slice(0,-4)\n return `<g transform=\"translate(${X(i)} ${Y(i)})\"><g class=\"solidShape\">${metalPart(key+Number(side(p)>0),size,selected)}</g><g class=\"flatShape\">${flat}</g></g>`\n}",
      "function piece(p,i,selected){\n let key=p.toLowerCase(),size={p:.79,k:1.03,q:1,n:.96,r:.91,b:.97}[key]\n let flat=planar(p,i,selected).replace(/^<g[^>]*>/,'').slice(0,-4)\n return `<g data-i=\"${i}\" transform=\"translate(${X(i)} ${Y(i)})\"><g class=\"solidShape\">${metalPart(key+Number(side(p)>0),size,selected)}</g><g class=\"flatShape\">${flat}</g></g>`\n}\n" + fogUiHelpers,
      'chess piece data-i + fog helpers'
    );
  }

  // 6) destination() neutral hints in Fog mode
  js = replaceExact(
    js,
    "function destination(q,j){\n let k=trace(s,q).indexOf(sel),lost=k<0||!q.b.includes(s.t===1?'K':'k')\n let threat=!q.end&&(danger(q,s.t)||q.b.some((p,i)=>side(p)===q.t&&k>=0&&can(q,i,k)))\n let bad=lost||threat,occupied=s.b[j]!=='.'",
    "function destination(q,j){\n let bad=false,occupied=s.b[j]!=='.'\n if(q&&!(s.fog&&!s.end)){\n let k=trace(s,q).indexOf(sel),lost=k<0||!q.b.includes(s.t===1?'K':'k')\n let threat=!q.end&&(danger(q,s.t)||q.b.some((p,i)=>side(p)===q.t&&k>=0&&can(q,i,k)))\n bad=lost||threat\n }",
    `${tag} destination fog neutral`
  );

  // 7) showCheck() suppress in Fog
  js = replaceExact(
    js,
    "let alert=!s.analysis20&&!s.end&&ready&&danger(s,s.t)",
    "let alert=!s.fog&&!s.analysis20&&!s.end&&ready&&danger(s,s.t)",
    `${tag} showCheck fog`
  );

  // 8) result20() suppress check hint in Fog & explore20() fog:false
  js = replaceExact(
    js,
    "let position={...s,b:s.b.slice(),end:'',resigned:0,analysis20:true,ignoreDraw:true,flip20:turned,show:false}",
    "let position={...s,b:s.b.slice(),end:'',resigned:0,fog:false,analysis20:true,ignoreDraw:true,flip20:turned,show:false}",
    `${tag} explore20 fog false`
  );
  js = replaceExact(
    js,
    "if(!s.analysis20&&!s.end&&!drawOffer&&s.classic&&danger(s,s.t)){",
    "if(!s.fog&&!s.analysis20&&!s.end&&!drawOffer&&s.classic&&danger(s,s.t)){",
    `${tag} result20 fog`
  );

  // 9) preview() choice.stylePick === 4
  js = replaceExact(
    js,
    "choice.stylePick===3?'':'每 5 步，'",
    "choice.stylePick===4?'':'每 5 步，'",
    `${tag} preview zh stylePick 4`
  );
  js = replaceExact(
    js,
    "choice.stylePick===3?'':' every 5 moves'",
    "choice.stylePick===4?'':' every 5 moves'",
    `${tag} preview en stylePick 4`
  );

  // 10) render()
  const renderCols = isChess ? 8 : 9;
  js = replaceExact(
    js,
    `function render(){fitBoard(B,s);if(!s.bomb)warm19();\nif(!$('targets'))B.insertAdjacentHTML('beforeend','<g id="targets"></g>')\n$('targets').innerHTML=sights(s)\n\nB.classList.toggle('turned',reversed());B.style.visibility=awaitingSeat?'hidden':''\nlet n=s.n-s.k%s.n\n$('wall').innerHTML=wallView(s,n)+(!s.c&&!s.bomb?badge17((s.d===1?s.l*100:(s.r+1)*100)-57*s.d,rows*100,n,s):'')\n$('river').innerHTML=river(s);if(s.c&&!s.bomb&&n===1&&!s.end&&s.l<s.r)floor17(s.d>0?s.l:s.r)\nlet hints='',marks='',pieces='',check=danger(s,s.t)\nif(s.last){\nlet [i,j]=s.last\nif(i%${renderCols}>=s.l&&i%${renderCols}<=s.r)marks+='<circle cx="'+X(i)+'" cy="'+Y(i)+'" r="16" fill="none" stroke="#346359" stroke-width="4" opacity=".7"/>'\nif(s.dest!==-1)marks+=frame(s.dest??j,'#f7aa61')}\ns.b.forEach((p,i)=>{\nif(p!=='.')pieces+=piece(p,i,sel===i)\nif(!s.end&&!s.analysis20&&p.toLowerCase()==='k'&&danger(s,side(p)))marks+=frame(i,'#ff5820')\nif(sel>=0){let q=play(s,sel,i);if(q)hints+=destination(q,i)}\n})\n$('hints').innerHTML=hints\n$('marks').innerHTML=marks;$('pieces').innerHTML=pieces\n}`,
    `function render(){fitBoard(B,s);if(!s.bomb&&!s.fog)warm19();
if(!$('targets'))B.insertAdjacentHTML('beforeend','<g id="targets"></g>')
$('targets').innerHTML=sights(s)
B.classList.toggle('turned',reversed());B.style.visibility=awaitingSeat?'hidden':''
let n=s.n-s.k%s.n
$('wall').innerHTML=wallView(s,n)+(!s.c&&!s.bomb&&!s.fog?badge17((s.d===1?s.l*100:(s.r+1)*100)-57*s.d,rows*100,n,s):'')
$('river').innerHTML=river(s);if(s.c&&!s.bomb&&!s.fog&&n===1&&!s.end&&s.l<s.r)floor17(s.d>0?s.l:s.r)
let vis=s.fog&&!s.end?getVis(s):null
let hints='',marks='',pieces=''
if(s.last){
let [i,j]=s.last
if(i>=0&&(!vis||vis[i])&&i%${renderCols}>=s.l&&i%${renderCols}<=s.r)marks+='<circle cx="'+X(i)+'" cy="'+Y(i)+'" r="16" fill="none" stroke="#346359" stroke-width="4" opacity=".7"/>'
let dj=s.dest??j
if(s.dest!==-1&&dj>=0&&(!vis||vis[dj]))marks+=frame(dj,'#f7aa61')}
s.b.forEach((p,i)=>{
if(p!=='.'&&(!vis||vis[i]))pieces+=piece(p,i,sel===i)
if(!s.fog&&!s.end&&!s.analysis20&&p.toLowerCase()==='k'&&danger(s,side(p)))marks+=frame(i,'#ff5820')
if(sel>=0&&!(id&&s.fog&&!s.end)){let q=play(s,sel,i);if(q)hints+=destination(q,i)}
})
if(sel>=0&&id&&s.fog&&!s.end){for(let j of (s.legal?.[sel]||[]))hints+=destination(null,j)}
$('hints').innerHTML=hints
$('marks').innerHTML=marks;$('pieces').innerHTML=pieces
if($('fog'))$('fog').innerHTML=vis?fogView(s,vis):''
updateCurtain()
}`,
    `${tag} render`
  );

  // 11) setupView: curtain button & reviewFog listeners + Escape/Enter
  js = replaceExact(
    js,
    "if(!$('pick').hidden)$('settings').setAttribute('aria-labelledby','pickTitle')\n}",
    `if($('curtainBtn'))$('curtainBtn').onclick=()=>{fogWait=false;draw();B.focus({preventScroll:true})}
if($('reviewFog'))Array.from($('reviewFog').children).forEach((b,i)=>b.onclick=()=>{
reviewFogSide=[0,1,-1][i]
Array.from($('reviewFog').children).forEach((el,k)=>el.setAttribute('aria-pressed',String(k===i)))
showAt(pointer)
})
document.addEventListener('keydown',e=>{if(fogWait&&(e.key==='Enter'||e.key===' ')&&!document.querySelector('dialog[open]')){e.preventDefault();fogWait=false;draw()}})
if(!$('pick').hidden)$('settings').setAttribute('aria-labelledby','pickTitle')
}`,
    `${tag} setupView fog listeners`
  );

  // 12) advance() safe animation & pass-and-play curtain & map via data-i
  js = replaceExact(
    js,
    "if(q.last&&prev.k+1===q.k){\nq.dest=trace(prev,q).indexOf(q.last[0])\nif(!id&&stack.length)stack.at(-1).chain.push(q)}",
    "if(q.last&&prev.k+1===q.k){\nif(q.last[0]>=0&&q.last[1]>=0)q.dest=trace(prev,q).indexOf(q.last[0])\nif(!id&&stack.length)stack.at(-1).chain.push(q)}",
    `${tag} advance trace guard`
  );
  js = replaceExact(
    js,
    "if(reduced.matches||!q.last||prev.k+1!==q.k){if(prev.k+1===q.k){flashEvent(prev,q);fx(q.hit?.length?'boom':q.l!==prev.l||q.r!==prev.r?q.c?'fall':'wall':'move');outcome(q)}draw();after?.();return}\nmoving=true;$('undo').disabled=true\nlet [i,j]=q.last,old=Array.from($('pieces').children),map=[],idx=0\nprev.b.forEach((p,k)=>{if(p!=='.')map[k]=old[idx++]})\nif(!map[i]){moving=false;draw();after?.();return}",
    `if(q.fog&&!q.end&&prev.k+1===q.k){
let visAfter=getVis(q),li=q.last?.[0]??-1,lj=q.last?.[1]??-1
let hideAnim=li<0||lj<0||!visAfter[lj]||!pieceNode(li)
if(hideAnim){
fx(q.took||(lj>=0&&prev.b[lj]&&prev.b[lj]!=='.')?'take':'move')
if(mode===1&&!id&&q.k>0)fogWait=true
outcome(q);draw();after?.();return
}}
if(reduced.matches||!q.last||prev.k+1!==q.k){if(prev.k+1===q.k){flashEvent(prev,q);fx(q.hit?.length?'boom':q.l!==prev.l||q.r!==prev.r?q.c?'fall':'wall':'move');if(mode===1&&!id&&q.fog&&!q.end&&q.k>0)fogWait=true;outcome(q)}draw();after?.();return}
moving=true;$('undo').disabled=true
let [i,j]=q.last,map=[]
for(let g of $('pieces').children)if(g.dataset.i!=null)map[+g.dataset.i]=g
if(!map[i]){moving=false;if(mode===1&&!id&&q.fog&&!q.end&&q.k>0)fogWait=true;draw();after?.();return}`,
    `${tag} advance fog+data-i`
  );
  js = replaceExact(
    js,
    "function complete(){if(token!==motion)return;flashEvent(prev,q);outcome(q);moving=false;draw();after?.()}",
    "function complete(){if(token!==motion)return;if(mode===1&&!id&&q.fog&&!q.end&&q.k>0)fogWait=true;flashEvent(prev,q);outcome(q);moving=false;draw();after?.()}",
    `${tag} advance complete fogWait`
  );

  // 13) outcome() suppress check/alarm in Fog
  js = replaceExact(
    js,
    "function outcome(q){\n if(q.end)fx('end')\n else if(danger(q,q.t))fx('check')\n else if((q.bomb||q.l!==q.r)&&q.n-q.k%q.n===1)fx('alarm')\n}",
    "function outcome(q){\n if(q.end)fx('end')\n else if(q.fog)return\n else if(danger(q,q.t))fx('check')\n else if((q.bomb||q.l!==q.r)&&q.n-q.k%q.n===1)fx('alarm')\n}",
    `${tag} outcome fog`
  );

  // 14b) updateClock() skip squeeze countdown in Fog mode & preserve Fog labels
  js = replaceExact(
    js,
    "function updateClock(){\n if(recentEvent)notice18(...recentEvent);if(!s||s.end||drawOffer)return",
    "function updateClock(){\n if(recentEvent)notice18(...recentEvent);if(!s||s.end||drawOffer)return\n if(s.fog){say($('left'),bi('战争迷雾','Fog of War'));say($('info'),id&&!me?bi('迷雾对局进行中 · 终局后揭晓','Fog game in progress · Revealed at game over'):(western?bi('迷雾模式 · 吃王获胜','Fog of War · Capture the king'):bi('迷雾模式 · 吃将获胜','Fog of War · Capture the general')));return}",
    `${tag} updateClock fog`
  );

  // 14c) begin button label uses bi() so dynamic EN toggle translates it
  js = replaceExact(
    js,
    "$('begin').firstChild.nodeValue=choice.players>=2?'创建房间':'开始对局'",
    "$('begin').firstChild.nodeValue=choice.players>=2?bi('创建房间','Create room'):bi('开始对局','Play')",
    `${tag} begin label bi()`
  );

  // 14) evaluateFile() skip in Fog
  js = replaceExact(
    js,
    "if(s.bomb||s.l!==s.r||s.end||!ready||disputed||s.ignoreDraw||id&&!me||moving)return",
    "if(s.bomb||s.fog||s.l!==s.r||s.end||!ready||disputed||s.ignoreDraw||id&&!me||moving)return",
    `${tag} evaluateFile fog`
  );

  // 15) panel()
  js = replaceExact(
    js,
    "let n=s.n-s.k%s.n,check=danger(s,s.t),ended=!!s.end",
    "let n=s.n-s.k%s.n,check=!s.fog&&danger(s,s.t),ended=!!s.end",
    `${tag} panel check fog`
  );
  if (!isChess) {
    js = replaceExact(
      js,
      "$('reason').textContent=ended?(s.end==='和棋'?(s.b.includes('k')?'旧版和棋':'将帅同时出局'):!s.b.includes('k')||!s.b.includes('K')?(s.l+(8-s.r)===s.k/s.n?(s.c?'边列坍塌':'被挤出棋盘'):'吃将'):'困毙 · 无棋可走'):(ready?tactic(s):'')",
      "$('reason').textContent=ended?(s.end==='和棋'?(s.b.includes('k')?'旧版和棋':'将帅同时出局'):!s.b.includes('k')||!s.b.includes('K')?(!s.fog&&!s.bomb&&s.l+(8-s.r)===s.k/s.n?(s.c?'边列坍塌':'被挤出棋盘'):'吃将'):'困毙 · 无棋可走'):(ready?tactic(s):'')",
      'xiangqi panel reason fog'
    );
  } else {
    js = replaceExact(
      js,
      "$('reason').textContent=ended?(s.end==='和棋'?(s.b.includes('k')?'旧版和棋':'双王同时出局'):!s.b.includes('k')||!s.b.includes('K')?(s.l+(7-s.r)===s.k/s.n?(s.c?'边列坍塌':'被挤出棋盘'):'吃王'):'困毙 · 无棋可走'):(ready?tactic(s):'')",
      "$('reason').textContent=ended?(s.end==='和棋'?(s.b.includes('k')?'旧版和棋':'双王同时出局'):!s.b.includes('k')||!s.b.includes('K')?(!s.fog&&!s.bomb&&s.l+(7-s.r)===s.k/s.n?(s.c?'边列坍塌':'被挤出棋盘'):'吃王'):'困毙 · 无棋可走'):(ready?tactic(s):'')",
      'chess panel reason fog'
    );
  }
  js = replaceExact(
    js,
    "let meter=$('meter')\nmeter.hidden=s.l===s.r\nlet alert=s.l<s.r&&n===1&&!ended&&ready",
    "if(s.fog&&!ended)$('left').textContent='战争迷雾'\nlet meter=$('meter')\nmeter.hidden=s.l===s.r||!!s.fog\nlet alert=!s.fog&&s.l<s.r&&n===1&&!ended&&ready",
    `${tag} panel meter fog`
  );
  js = replaceExact(
    js,
    "if(s.bomb&&!ended)$('info').textContent=zoneText(s.zone)+' · 每 '+s.n+' 步轰炸'",
    "if(s.bomb&&!ended)$('info').textContent=zoneText(s.zone)+' · 每 '+s.n+' 步轰炸'\nif(s.fog&&!ended)$('info').textContent=id&&!me?'迷雾对局进行中 · 终局后揭晓':(western?'迷雾模式 · 吃王获胜':'迷雾模式 · 吃将获胜')",
    `${tag} panel info fog`
  );

  // 16) undo() via data-i and reset fogWait
  js = replaceExact(
    js,
    "s=prev;sel=-1;frames.length=s.k+1;book.seq.length=s.k;persist();draw()\nif(reduced.matches)return\nlet duration=360\nfor(let [idx,g] of Array.from($('pieces').children).entries()){\nlet k=s.b.map((p,i)=>p==='.'?-1:i).filter(i=>i>=0)[idx],j=ids.indexOf(k)",
    "fogWait=false;s=prev;sel=-1;frames.length=s.k+1;book.seq.length=s.k;persist();draw()\nif(reduced.matches)return\nlet duration=360\nfor(let g of Array.from($('pieces').children)){\nif(g.dataset.i==null)continue\nlet k=+g.dataset.i,j=ids.indexOf(k)",
    `${tag} undo fogWait+data-i`
  );

  // 17) draw() via pieceNode
  js = replaceExact(
    js,
    "let g=$('pieces').children[s.b.slice(0,sel).filter(p=>p!=='.').length]",
    "let g=pieceNode(sel)",
    `${tag} draw pieceNode`
  );

  // 18) enabled() + pointer handlers + isLegalMove + pieceNode
  js = replaceExact(
    js,
    "function enabled(){return !drawOffer&& !paused&&!moving&&ready&&!busy&&!s.end&&(mode===1||me===s.t)}",
    "function enabled(){return !fogWait&&!drawOffer&& !paused&&!moving&&ready&&!busy&&!s.end&&(mode===1||me===s.t)}",
    `${tag} enabled fogWait`
  );
  js = replaceExact(
    js,
    "drag.node=$('pieces').children[s.b.slice(0,k).filter(p=>p!=='.').length]}}",
    "drag.node=pieceNode(k)}}",
    `${tag} pointerdown pieceNode`
  );
  js = replaceExact(
    js,
    "drag.ring.setAttribute('transform',play(s,sel,k)?'translate('+X(k)+' '+Y(k)+')':'translate(-100 -100)')}",
    "drag.ring.setAttribute('transform',isLegalMove(s,sel,k)?'translate('+X(k)+' '+Y(k)+')':'translate(-100 -100)')}",
    `${tag} pointermove isLegalMove`
  );
  js = replaceExact(
    js,
    "if(!play(s,sel,j)){\nlet start=d.node.getAttribute('transform').replace(/translate\\(([\\d.]+) ([\\d.]+)\\)/,'translate($1px,$2px)')\nsel=-1;draw()\nlet g=$('pieces').children[s.b.slice(0,d.k).filter(p=>p!=='.').length]",
    "if(!isLegalMove(s,sel,j)){\nlet start=d.node.getAttribute('transform').replace(/translate\\(([\\d.]+) ([\\d.]+)\\)/,'translate($1px,$2px)')\nsel=-1;draw()\nlet g=pieceNode(d.k)",
    `${tag} pointerup isLegalMove+pieceNode`
  );

  // 19) choose() online Fog support
  js = replaceExact(
    js,
    "function choose(j,promotion){\nif(drawOffer||paused||moving||!ready||busy||s.end||mode!==1&&me!==s.t)return\nif(s.classic&&s.b.length===64&&!promotion&&s.b[sel]?.toLowerCase()==='p'&&(j<8||j>=56)&&play(s,sel,j)){\n let base=s,from=sel;releasePose=null\n Array.from($('promotion').querySelectorAll('button')).forEach((b,i)=>b.onclick=()=>{$('promotion').close();if(s.k===base.k&&sel===from)choose(j,'qrbn'[i])})\n $('promotion').showModal();return}\nlet q=play(s,sel,j,promotion)\nif(!q){let bad=sel>=0&&side(s.b[j])!==s.t;sel=bad?sel:sel!==j&&side(s.b[j])===s.t?j:-1;draw();if(bad)fx('bad');if(bad)$('reason').textContent='这里不能走';return}\nlet i=sel;sel=-1\nif(id){let k=s.k;advance(finish(q));record(s);if(reduced.matches)liveUpdate();return sync({i,j,k,promotion})}\nfuture=[];stack.push({...s,chain:[s]});advance(finish(q),think)\n}",
    `function choose(j,promotion){
if(fogWait||drawOffer||paused||moving||!ready||busy||s.end||mode!==1&&me!==s.t)return
if(s.classic&&s.b.length===64&&!promotion&&s.b[sel]?.toLowerCase()==='p'&&(j<8||j>=56)&&isLegalMove(s,sel,j)){
 let base=s,from=sel;releasePose=null
 Array.from($('promotion').querySelectorAll('button')).forEach((b,i)=>b.onclick=()=>{$('promotion').close();if(s.k===base.k&&sel===from)choose(j,'qrbn'[i])})
 $('promotion').showModal();return}
if(id&&s.fog&&!s.end){
 if(!isLegalMove(s,sel,j)){let bad=sel>=0&&side(s.b[j])!==s.t;sel=bad?sel:sel!==j&&side(s.b[j])===s.t?j:-1;draw();if(bad)fx('bad');if(bad)$('reason').textContent='这里不能走';return}
 let i=sel,k=s.k;sel=-1;draw();return sync({i,j,k,promotion})}
let q=play(s,sel,j,promotion)
if(!q){let bad=sel>=0&&side(s.b[j])!==s.t;sel=bad?sel:sel!==j&&side(s.b[j])===s.t?j:-1;draw();if(bad)fx('bad');if(bad)$('reason').textContent='这里不能走';return}
let i=sel;sel=-1
if(id){let k=s.k;advance(finish(q));record(s);if(reduced.matches)liveUpdate();return sync({i,j,k,promotion})}
future=[];stack.push({...s,chain:[s]});advance(finish(q),think)
}`,
    `${tag} choose online fog`
  );

  // 20) again onclick preserve fog
  js = replaceExact(
    js,
    "s={...initial(s.n,s.d,s.c,s.bomb,s.show,parseInt(random(4),16),s.zone),shuffle:s.shuffle,flow:parseInt(random(4),16),stale:s.stale};launch()",
    "fogWait=false;s={...initial(s.n,s.d,s.c,s.bomb,s.show,parseInt(random(4),16),s.zone,!!s.fog),shuffle:s.fog?false:s.shuffle,flow:parseInt(random(4),16),stale:s.fog?s.stale:s.stale};launch()",
    `${tag} again onclick fog`
  );

  // 21) sync() fog guard for out.s.last compare & firstJoin & fogWait reset
  js = replaceExact(
    js,
    "if(out.s.end!==s.end||out.s.k!==s.k||out.s.last?.join()!==s.last?.join()||changed||data.n||out.s.n!==s.n||$('status').textContent.startsWith('连接中断')){if(moving)cancelMotion();if(firstJoin||changed&&out.s.k!==s.k){s=out.s;draw()}else advance(out.s)}",
    "if(out.s.end!==s.end||out.s.k!==s.k||out.s.last?.join()!==s.last?.join()||out.s.vis!==s.vis||changed||data.n||out.s.n!==s.n||$('status').textContent.startsWith('连接中断')){if(moving)cancelMotion();if(firstJoin||out.s.fog&&out.s.end&&!s.end||changed&&out.s.k!==s.k){s=out.s;draw()}else advance(out.s)}",
    `${tag} sync fog`
  );

  // 22) chooseSetting()
  js = replaceExact(
    js,
    "let custom=choice.stylePick===3,kind=custom?choice.kinds:choice.stylePick\n$('advanced').hidden=!custom\n$('directions').parentElement.hidden=kind===2",
    "let custom=choice.stylePick===4,kind=custom?choice.kinds:choice.stylePick\n$('advanced').hidden=!custom\n$('directions').parentElement.hidden=kind===2||kind===3\n$('period').closest('.setting').hidden=kind===3",
    `${tag} chooseSetting custom=4 kind=3`
  );
  const fogHintZh = isChess
    ? '仅可见己方棋子及可到达的位置。无将军提示，吃掉对方国王即胜。'
    : '仅可见己方棋子及可到达的位置。无将军提示，吃掉对方将帅即胜。';
  const fogHintEn = isChess
    ? 'See only your pieces and legal moves. No check alerts; capture the enemy king to win.'
    : 'See only your pieces and legal moves. No check alerts; capture the enemy general to win.';
  js = replaceExact(
    js,
    "$('visibilityPick').parentElement.hidden=false",
    "$('visibilityPick').parentElement.hidden=kind===3",
    `${tag} chooseSetting visibilityPick`
  );
  js = replaceExact(
    js,
    "let desc=kind===1?['边列连同棋子一起下陷','The outer file sinks']:custom&&choice.directions===2?['随机选一侧挤压','Push from a random side']:custom&&choice.directions===1?['向左挤压一列','Push left one file']:['向右挤压一列','Push right one file']\n $('hint').dataset.local=''\n $('hint').textContent=bi((interval?'每 '+interval+' 步，':'')+desc[0],desc[1]+(interval?' every '+interval+' moves':''))\n $('hint').insertAdjacentHTML('afterbegin',demo(kind));$('blastPanel').hidden=kind!==2\n$('radius').parentElement.hidden=choice.shape===1;$('lines').hidden=choice.shape===0\n$('stales').parentElement.hidden=kind===2;document.querySelector('.lawNote').hidden=kind===2",
    `let desc=kind===3?['${fogHintZh}','${fogHintEn}']:kind===1?['边列连同棋子一起下陷','The outer file sinks']:custom&&choice.directions===2?['随机选一侧挤压','Push from a random side']:custom&&choice.directions===1?['向左挤压一列','Push left one file']:['向右挤压一列','Push right one file']
 $('hint').dataset.local=''
 $('hint').textContent=kind===3?bi(desc[0],desc[1]):bi((interval?'每 '+interval+' 步，':'')+desc[0],desc[1]+(interval?' every '+interval+' moves':''))
 $('hint').insertAdjacentHTML('afterbegin',demo(kind));$('blastPanel').hidden=kind!==2
$('radius').parentElement.hidden=choice.shape===1;$('lines').hidden=choice.shape===0
$('stales').parentElement.hidden=kind===2||kind===3;document.querySelector('.lawNote').hidden=kind===2||kind===3`,
    `${tag} chooseSetting hint & panels`
  );

  // 23) form onsubmit
  if (!isChess) {
    js = replaceExact(
      js,
      "let custom=choice.stylePick===3,kind=custom?choice.kinds:choice.stylePick;s=initial(custom?+$('period').value:kind===1?3:kind===2?5:7,custom&&kind!==2&&choice.directions===1?-1:1,kind===1,kind===2,choice.visibilityPick===1,parseInt(random(4),16),bombSettings())\nif(!s.bomb)s.stale=custom?!!choice.stales:false\nif(!s.bomb&&(custom&&choice.directions===2)){s.shuffle=true;s.d=Math.random()<.5?-1:1;s.flow=parseInt(random(4),16)}",
      "fogWait=false;let custom=choice.stylePick===4,kind=custom?choice.kinds:choice.stylePick,fog=kind===3;s=initial(custom?+$('period').value:kind===1?3:kind===2?5:7,custom&&kind!==2&&choice.directions===1?-1:1,kind===1,kind===2,choice.visibilityPick===1,parseInt(random(4),16),bombSettings(),fog)\nif(!s.bomb&&!s.fog)s.stale=custom?!!choice.stales:false\nif(!s.bomb&&!s.fog&&(custom&&choice.directions===2)){s.shuffle=true;s.d=Math.random()<.5?-1:1;s.flow=parseInt(random(4),16)}",
      'xiangqi form onsubmit'
    );
  } else {
    js = replaceExact(
      js,
      "let custom=choice.stylePick===3,kind=custom?choice.kinds:choice.stylePick;s=initial(custom?+$('period').value:kind===1?7:5,custom&&kind!==2&&choice.directions===1?-1:1,kind===1,kind===2,choice.visibilityPick===1,parseInt(random(4),16),bombSettings())\nif(!s.bomb&&custom&&choice.directions===2){s.shuffle=true;s.d=Math.random()<.5?-1:1;s.flow=parseInt(random(4),16)}\nif(!s.bomb)s.stale=custom?!!choice.stales:true",
      "fogWait=false;let custom=choice.stylePick===4,kind=custom?choice.kinds:choice.stylePick,fog=kind===3;s=initial(custom?+$('period').value:kind===1?7:5,custom&&kind!==2&&choice.directions===1?-1:1,kind===1,kind===2,choice.visibilityPick===1,parseInt(random(4),16),bombSettings(),fog)\nif(!s.bomb&&!s.fog&&custom&&choice.directions===2){s.shuffle=true;s.d=Math.random()<.5?-1:1;s.flow=parseInt(random(4),16)}\nif(!s.bomb&&!s.fog)s.stale=custom?!!choice.stales:true",
      'chess form onsubmit'
    );
  }
  js = replaceExact(
    js,
    "sync({n:s.n,d:s.d,c:s.c,bomb:s.bomb,seat:choice.seats,zone:s.zone,shuffle:s.shuffle,stale:s.stale,show:s.show})",
    "sync({n:s.n,d:s.d,c:s.c,bomb:s.bomb,fog:!!s.fog,seat:choice.seats,zone:s.zone,shuffle:s.shuffle,stale:s.stale,show:s.show})",
    `${tag} form sync fog`
  );

  // 24) think() pass belief in Fog mode
  js = replaceExact(
    js,
    "ai.postMessage({position:s,level:difficulty})",
    "ai.postMessage(s.fog?{position:s,belief:buildBelief(frames,s.t),level:difficulty}:{position:s,level:difficulty})",
    `${tag} think belief`
  );

  // 25) seats17() hide diff & unknown captures in Fog
  js = replaceExact(
    js,
    "for(let i=1;i<(frames?.length||0);i++){\n let a=frames[i-1],b=frames[i];if(a.t!==t||!b.last)continue\n let v=a.b[b.pass>=0?b.pass:b.last[1]]\n if(v&&v!=='.'&&side(v)===-t)taken.push(v)\n }",
    "let vs=s.fog&&!s.end?viewerSide():0\n for(let i=1;i<(frames?.length||0);i++){\n let a=frames[i-1],b=frames[i];if(a.t!==t||!b.last)continue\n if(vs&&t!==vs)continue\n let v=a.b[b.pass>=0?b.pass:b.last[1]]\n if(v&&v!=='.'&&side(v)===-t)taken.push(v)\n }",
    `${tag} seats17 captures fog`
  );
  js = replaceExact(
    js,
    "<b>'+(t*diff>0?'+'+t*diff:'')+'</b>'",
    "<b>'+((!s.fog||s.end)&&t*diff>0?'+'+t*diff:'')+'</b>'",
    `${tag} seats17 diff fog`
  );

  // 26) historyView() mask opponent moves in Fog
  js = replaceExact(
    js,
    "let key=[book?.key,s.k,enUI(),s.last?.join(),end].join(':')\n if(pane.dataset.key===key)return\n pane.dataset.key=key\n say($('moveTotal'),bi('着法记录','Moves')+' · '+end)\n $('moveLog').hidden=!end\n pane.replaceChildren()\n for(let i=1;i<=end;i++){\n  let q=frames[i],p=frames[i-1],row=document.createElement('li'),event=incident(p,q)\n  let label=document.createElement('span');label.textContent=q.k+'. '+who(p.t)\n  let move=document.createElement('b');move.textContent=moveName(p,q)",
    `let vs=s.fog&&!s.end?viewerSide():0,hideLog=s.fog&&!s.end
 let key=[book?.key,s.k,enUI(),s.last?.join(),end,s.end,fogWait,vs].join(':')
 if(pane.dataset.key===key)return
 pane.dataset.key=key
 say($('moveTotal'),bi('着法记录','Moves')+' · '+end)
 $('moveLog').hidden=!end
 pane.replaceChildren()
 for(let i=1;i<=end;i++){
  let q=frames[i],p=frames[i-1],row=document.createElement('li'),event=incident(p,q)
  let label=document.createElement('span');label.textContent=q.k+'. '+who(p.t)
  let move=document.createElement('b')
  if(hideLog&&p.t!==vs){
   let capSq=q.pass>=0?q.pass:(q.last&&q.last[1]>=0&&side(p.b[q.last[1]])===vs?q.last[1]:-1)
   move.textContent=capSq>=0?'× '+dataSquare(capSq):'???'
  }else move.textContent=moveName(p,q)`,
    `${tag} historyView fog mask`
  );

  // 27) describe() mask fogged squares in aria-label & use isLegalMove
  js = replaceExact(
    js,
    "let off=i%cols<s.l||i%cols>s.r,move=sel>=0&&play(s,sel,i)\n let hazard=s.targets?.includes(i)||!s.bomb&&s.l!==s.r&&s.n-s.k%s.n===1&&i%cols===(s.d>0?s.l:s.r)\n a.setAttribute('aria-label',dataSquare(i)+', '+(off?bi('已移除','removed'):pieceTitle(s.b[i]))+(hazard?bi('，危险区',', hazard'):'')+(move?bi('，可走',', legal move'):''))",
    `let visD=s.fog&&!s.end?getVis(s):null
 let off=i%cols<s.l||i%cols>s.r,move=sel>=0&&isLegalMove(s,sel,i)
 let hazard=!s.fog&&(s.targets?.includes(i)||!s.bomb&&s.l!==s.r&&s.n-s.k%s.n===1&&i%cols===(s.d>0?s.l:s.r))
 let fogged=visD&&!visD[i]
 a.setAttribute('aria-label',dataSquare(i)+', '+(off?bi('已移除','removed'):fogged?bi('迷雾','fog'):pieceTitle(s.b[i]))+(hazard?bi('，危险区',', hazard'):'')+(move?bi('，可走',', legal move'):''))`,
    `${tag} describe fog`
  );

  // 28) tactic() suppress in Fog
  js = replaceExact(
    js,
    "if(q.analysis20||q.end)return ''",
    "if(q.fog||q.analysis20||q.end)return ''",
    `${tag} tactic fog`
  );

  // 29) liveUpdate() in chess: hide #tally during live Fog game
  if (isChess) {
    js = replaceExact(
      js,
      "function liveUpdate(){\npointsView('tally',s)\n$('live').hidden=!s.show||!ready",
      "function liveUpdate(){\nlet hideTally=!!s.fog&&!s.end\nlet tp=$('tally')?.closest('.points');if(tp)tp.hidden=hideTally\nif(!hideTally)pointsView('tally',s)\n$('live').hidden=!s.show||!ready||hideTally",
      'chess liveUpdate hide tally in fog'
    );
  } else {
    js = replaceExact(
      js,
      "$('live').hidden=!s.show||!ready",
      "$('live').hidden=!s.show||!ready||(!!s.fog&&!s.end)",
      'xiangqi liveUpdate hide odds in fog'
    );
  }

  // 30) archives() label Fog games
  js = replaceExact(
    js,
    "(rec.base.bomb?'轰炸':rec.base.c?'坍塌':'挤压')+' · '+rec.base.n+' 步　'",
    "(rec.base.fog?'迷雾':(rec.base.bomb?'轰炸':rec.base.c?'坍塌':'挤压')+' · '+rec.base.n+' 步')+'　'",
    `${tag} archives fog label`
  );

  // 31) openReview() & showAt() perspective toggle
  js = replaceExact(
    js,
    "viewBook=rec;follow=rec===book;shown=follow?frames.slice():replay(rec)\n$('viewer').showModal();showAt(shown.length-1)}",
    `viewBook=rec;follow=rec===book;shown=follow?frames.slice():replay(rec)
reviewFogSide=0
if($('reviewFog')){
$('reviewFog').hidden=!rec?.base?.fog
Array.from($('reviewFog').children).forEach((el,k)=>el.setAttribute('aria-pressed',String(k===0)))
}
$('viewer').showModal();showAt(shown.length-1)}`,
    `${tag} openReview fog toggle`
  );

  const boardW = isChess ? 800 : 900;
  const boardH = isChess ? 800 : 1000;
  js = replaceExact(
    js,
    "$('reviewBoard').innerHTML=($('board').querySelector('defs').outerHTML+'<rect width=\"" + boardW + "\" height=\"" + boardH + "\" fill=\"url(#wood)\"/>'+$('grid').innerHTML+river(q)+wallView(q,q.n-q.k%q.n)+(q.dest>=0?frame(q.dest,'#28755b'):'')+q.b.map((p,i)=>p==='.'?'':piece(p,i,false)).join('')+sights(q)).replaceAll('id=\"','id=\"re-').replaceAll('url(#','url(#re-').replaceAll('href=\"#model','href=\"#re-model')",
    `let rVis=viewBook?.base?.fog&&reviewFogSide?visible({...q,end:''},reviewFogSide):null
let rDest=q.dest>=0&&(!rVis||rVis[q.dest])?frame(q.dest,'#28755b'):''
$('reviewBoard').innerHTML=($('board').querySelector('defs').outerHTML+'<rect width="${boardW}" height="${boardH}" fill="url(#wood)"/>'+$('grid').innerHTML+river(q)+wallView(q,q.n-q.k%q.n)+rDest+q.b.map((p,i)=>p==='.'||rVis&&!rVis[i]?'':piece(p,i,false)).join('')+(rVis?fogView(q,rVis):'')+sights(q)).replaceAll('id="','id="re-').replaceAll('url(#','url(#re-').replaceAll('href="#model','href="#re-model')`,
    `${tag} showAt fog overlay`
  );

  // 32) Bilingual dictionary additions
  const fogDict = [
    '迷雾|Fog',
    '战争迷雾|Fog of War',
    '迷雾模式 · 吃将获胜|Fog of War · Capture the general',
    '迷雾模式 · 吃王获胜|Fog of War · Capture the king',
    '迷雾对局进行中 · 终局后揭晓|Fog game in progress · Revealed at game over',
    '全景|Full',
    '红方视野|Red view',
    '白方视野|White view',
    '黑方视野|Black view',
    '请交给红方|Pass to Red',
    '请交给白方|Pass to White',
    '请交给黑方|Pass to Black',
    '点击查看视野|Reveal view',
    '棋子移动后驱散迷雾，显现暗处的敌方棋子|Moving a piece clears fog and reveals hidden enemies',
    '仅可见己方棋子及合法可走格。无将军提示，吃掉对方将王即胜。|See only your pieces and legal moves. No check alerts; capture the enemy king or general to win.',
    '仅可见己方棋子及可到达的位置。无将军提示，吃掉对方将帅即胜。|See only your pieces and legal moves. No check alerts; capture the enemy general to win.',
    '仅可见己方棋子及可到达的位置。无将军提示，吃掉对方国王即胜。|See only your pieces and legal moves. No check alerts; capture the enemy king to win.',
    '迷雾模式：仅可见己方棋子及合法可走格。炮可见炮架前的空格与架后可吃敌子，马腿被挡时看不到落点。无将军提示，允许飞将，吃掉对方将帅即获胜。|Fog mode: See only your pieces and legal moves. Cannons reveal squares before a screen and capturable enemies behind it; blocked horses hide their destination. No check alerts; flying general is allowed; capture the general to win.',
    '迷雾模式：仅可见己方棋子及合法可走格。兵被挡住的前格不可见，但可斜向侦察或吃子；无将军提示，可直接王车易位（不提示受攻），吃掉对方国王即获胜。|Fog mode: See only your pieces and legal moves. A blocked square directly ahead of a pawn stays hidden, while diagonals remain visible. No check alerts; castling is allowed without check restrictions; capture the king to win.',
  ].join('\n');

  js = replaceExact(js, 'const dict=`', 'const dict=`' + fogDict + '\n', `${tag} dict fog entries`);

  doc = doc.slice(0, sStart) + js + doc.slice(sEnd);
  fs.writeFileSync(path.join(root, 'src', fileName), doc, 'utf8');
  console.log('Patched src/' + fileName);
}

patchHtml('xiangqi.html', false);
patchHtml('chess.html', true);

// Patch src/lan-tail.js to send proper Content-Type: application/json
{
  const lanTailPath = path.join(root, 'src', 'lan-tail.js');
  let lanTail = fs.readFileSync(lanTailPath, 'utf8');
  if (!lanTail.includes("res.setHeader('Content-Type','application/json');res.end(JSON.stringify(out))")) {
    lanTail = replaceExact(
      lanTail,
      'rooms.set(req.url,r);res.end(JSON.stringify(out))',
      "rooms.set(req.url,r);res.setHeader('Content-Type','application/json');res.end(JSON.stringify(out))",
      'lan-tail json header'
    );
    fs.writeFileSync(lanTailPath, lanTail, 'utf8');
    console.log('Patched src/lan-tail.js');
  }
}

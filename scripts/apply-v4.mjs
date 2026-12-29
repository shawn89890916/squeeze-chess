import fs from 'node:fs';
import path from 'node:path';
import { CHESS_EVAL_JS, XQ_EVAL_JS, makePosKeyJs } from './eval-lib.mjs';

const root = process.cwd();
const trainPath = path.join(root, 'data', 'all-modes-training.json');
if (!fs.existsSync(trainPath)) {
  throw new Error('Missing data/all-modes-training.json — run node scripts/train-all-ai.mjs first');
}
const trained = JSON.parse(fs.readFileSync(trainPath, 'utf8'));

function replaceExact(src, target, replacement, label) {
  const count = src.split(target).length - 1;
  if (count !== 1) {
    throw new Error(`[${label}] Expected 1 match for target, found ${count}:\n${target.slice(0, 260)}`);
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

function addHmAndFifty(code, isChess, label) {
  const winCheck = isChess
    ? "if(!red||!black)q.end=red?'白方胜':black?'黑方胜':'和棋'\nreturn q}"
    : "if(!red||!black)q.end=red?'红方胜':black?'黑方胜':'和棋'\nreturn q}";
  const limit = isChess ? 100 : 120;
  const resetCond = isChess
    ? "(s.b[j]!=='.'||q.pass>=0||s.b[i].toLowerCase()==='p'||q.l!==s.l||q.r!==s.r||(q.hit&&q.hit.length))"
    : "(s.b[j]!=='.'||q.l!==s.l||q.r!==s.r||(q.hit&&q.hit.length))";
  const replacement = (isChess
    ? "if(!red||!black)q.end=red?'白方胜':black?'黑方胜':'和棋'"
    : "if(!red||!black)q.end=red?'红方胜':black?'黑方胜':'和棋'")
    + `\nq.hm=${resetCond}?0:(s.hm|0)+1`
    + `\nif(!q.end&&!q.analysis20&&q.hm>=${limit}){q.end='和棋';q.drawReason='fifty'}`
    + '\nreturn q}';
  return replaceExact(code, winCheck, replacement, label);
}

// ---------- 1. Patch src/server-core.mjs ----------
{
  const serverPath = path.join(root, 'src', 'server-core.mjs');
  const full = fs.readFileSync(serverPath, 'utf8');
  const wIdx = full.indexOf('const westRoom=(()=>{');
  let sx = full.slice(0, wIdx);
  let sw = full.slice(wIdx);

  // Xiangqi server
  sx = sx.replaceAll('s.fogCheck|0', '(s.fogCheck??1)|0');
  sx = replaceExact(
    sx,
    "function replaySeq(base,seq){",
    makePosKeyJs(false) + "\nfunction countReps(base,seq){\nlet m={},cur={...base,b:base.b.slice()};m[posKey(cur)]=1\nfor(let code of seq){\nlet next=play(cur,Math.floor((code%8100)/90),code%90,'qrbn'[Math.floor(code/8100)])\nif(!next)break;cur=next;let pk=posKey(cur);m[pk]=(m[pk]||0)+1}\nreturn m}\nfunction replaySeq(base,seq){",
    'server xq posKey+countReps'
  );
  sx = addHmAndFifty(sx, false, 'server xq hm+fifty');
  sx = replaceExact(
    sx,
    "return {...s,b,vis:Array.from(vis,v=>v?'1':'0').join(''),legal,last,dest,checks,took:s.took===t?1:0}}",
    "let hitSq=s.took===t?(s.pass>=0?s.pass:(s.dest??(s.last?s.last[1]:-1))):-1\nreturn {...s,b,vis:Array.from(vis,v=>v?'1':'0').join(''),legal,last,dest,checks,hitSq,took:s.took===t?1:0}}",
    'server xq maskState hitSq'
  );
  sx = replaceExact(
    sx,
    "if(!r.history)r.history={base:r.s,seq:[]}",
    "if(!r.history)r.history={base:r.s,seq:[]}\nif(!r.reps)r.reps=countReps(r.history.base,r.history.seq)",
    'server xq init reps'
  );
  sx = replaceExact(
    sx,
    "r.s=replaySeq(r.history.base,r.history.seq)",
    "r.s=replaySeq(r.history.base,r.history.seq);r.reps=countReps(r.history.base,r.history.seq)",
    'server xq rebuild reps on undo'
  );
  sx = replaceExact(
    sx,
    "r.undoReq=null;r.s=next;r.history.seq.push(i*90+j+(next.promote||0)*8100)",
    "let pk=posKey(next);r.reps[pk]=(r.reps[pk]||0)+1;if(!next.end&&!next.analysis20&&r.reps[pk]>=3){next.end='和棋';next.drawReason='rep'}\nr.undoReq=null;r.s=next;r.history.seq.push(i*90+j+(next.promote||0)*8100)",
    'server xq rep draw on move'
  );

  // Chess server
  sw = sw.replaceAll('s.fogCheck|0', '(s.fogCheck??1)|0');
  sw = replaceExact(
    sw,
    "function replaySeq(base,seq){",
    makePosKeyJs(true) + "\nfunction countReps(base,seq){\nlet m={},cur={...base,b:base.b.slice()};m[posKey(cur)]=1\nfor(let code of seq){\nlet next=play(cur,Math.floor((code%8100)/90),code%90,'qrbn'[Math.floor(code/8100)])\nif(!next)break;cur=next;let pk=posKey(cur);m[pk]=(m[pk]||0)+1}\nreturn m}\nfunction replaySeq(base,seq){",
    'server ch posKey+countReps'
  );
  sw = addHmAndFifty(sw, true, 'server ch hm+fifty');
  sw = replaceExact(
    sw,
    "return {...s,b,vis:Array.from(vis,v=>v?'1':'0').join(''),legal,last,dest,ep,rook,pass,checks,took:s.took===t?1:0}}",
    "let hitSq=s.took===t?(s.pass>=0?s.pass:(s.dest??(s.last?s.last[1]:-1))):-1\nreturn {...s,b,vis:Array.from(vis,v=>v?'1':'0').join(''),legal,last,dest,ep,rook,pass,checks,hitSq,took:s.took===t?1:0}}",
    'server ch maskState hitSq'
  );
  sw = replaceExact(
    sw,
    "if(!r.history)r.history={base:r.s,seq:[]}",
    "if(!r.history)r.history={base:r.s,seq:[]}\nif(!r.reps)r.reps=countReps(r.history.base,r.history.seq)",
    'server ch init reps'
  );
  sw = replaceExact(
    sw,
    "r.s=replaySeq(r.history.base,r.history.seq)",
    "r.s=replaySeq(r.history.base,r.history.seq);r.reps=countReps(r.history.base,r.history.seq)",
    'server ch rebuild reps on undo'
  );
  sw = replaceExact(
    sw,
    "r.undoReq=null;r.s=next;r.history.seq.push(i*90+j+(next.promote||0)*8100)",
    "let pk=posKey(next);r.reps[pk]=(r.reps[pk]||0)+1;if(!next.end&&!next.analysis20&&r.reps[pk]>=3){next.end='和棋';next.drawReason='rep'}\nr.undoReq=null;r.s=next;r.history.seq.push(i*90+j+(next.promote||0)*8100)",
    'server ch rep draw on move'
  );

  fs.writeFileSync(serverPath, sx + sw, 'utf8');
  console.log('Patched v4 server-core.mjs');
}

// ---------- 2. Patch AI brains ----------
function makeBeliefParticlesJs(isChess) {
  const N = isChess ? 64 : 90;
  const W = isChess ? 8 : 9;
  const ekPref = isChess
    ? `(t===1?Array.from({length:8},(_,i)=>i):Array.from({length:8},(_,i)=>56+i))`
    : `(t===1?[3,4,5,12,13,14,21,22,23]:[84,85,86,75,76,77,66,67,68])`;
  const atkOrder = isChess
    ? `['q','r','b','n','p']`
    : `['r','c','h','p']`;
  return `
function buildBeliefParticles(frames,t,maxK=12){
let t0=performance.now(),N=${N},W=${W},base=frames[0].b.slice(),origCount={}
for(let p of base)if(side(p)===-t)origCount[p]=(origCount[p]||0)+1
let ek=t===1?'k':'K',mk=t===1?'K':'k'
let atkTypes=${atkOrder}.map(x=>t===1?x:x.toUpperCase())
function syncMem(mem,f,v,hitSq){
for(let u=0;u<N;u++){if(v[u])mem[u]=f.b[u];else if(side(mem[u])===t)mem[u]='.'}
if(hitSq>=0&&!v[hitSq]&&side(mem[hitSq])===t)mem[hitSq]='.'
let cur={}
for(let u=0;u<N;u++)if(side(mem[u])===-t)cur[mem[u]]=(cur[mem[u]]||0)+1
for(let p in cur){while(cur[p]>(origCount[p]||0)){let idx=mem.findIndex((x,u)=>x===p&&!v[u]&&u!==hitSq);if(idx<0)idx=mem.findIndex((x,u)=>x===p&&!v[u]);if(idx<0)break;mem[idx]='.';cur[p]--}}
if(!mem.includes(ek)){let pref=${ekPref}.filter(u=>!v[u]&&mem[u]==='.');let pos=pref.length?pref[0]:mem.findIndex((x,u)=>!v[u]&&x==='.');if(pos>=0)mem[pos]=ek}
return mem}
function unseenPool(b,v){
let visCnt={}
for(let u=0;u<N;u++)if(v[u]&&side(b[u])===-t)visCnt[b[u]]=(visCnt[b[u]]||0)+1
let pool={}
for(let p in origCount){let rem=origCount[p]-(visCnt[p]||0);if(rem>0)pool[p]=rem}
return pool}
function placePiece(src,u,p,v){
let nb=src.slice()
if(nb[u]===p)return nb
let ghost=nb.findIndex((x,idx)=>idx!==u&&!v[idx]&&x===p)
if(ghost>=0)nb[ghost]='.'
nb[u]=p
return nb}
function repairParticles(mem,f,v,hitSq,obsChk){
let out=[],seen=new Set(),pool=unseenPool(f.b,v)
let push=nb=>{let key=nb.join('');if(seen.has(key)||out.length>=maxK)return;seen.add(key);out.push(nb)}
let kSq=mem.indexOf(mk)
let poolTypes=atkTypes.filter(p=>(pool[p]||0)>0)
let trySq=(u,wantChk)=>{
let cur=mem[u];if(v[u]||side(cur)===t||cur===ek)return
for(let p of poolTypes){
let nb=placePiece(mem,u,p,v)
if(wantChk!==null&&danger({...f,b:nb},t)!==wantChk)continue
push(nb);if(out.length>=maxK)return
}}
if(obsChk===true&&kSq>=0){
if(hitSq>=0&&!v[hitSq])trySq(hitSq,true)
for(let u=0;u<N&&out.length<maxK;u++){
if(v[u]||side(mem[u])===t||u===hitSq)continue
let probe={...f,b:mem.slice(),t:-t}
for(let p of poolTypes){
probe.b[u]=p
if(can(probe,u,kSq)){
let nb=placePiece(mem,u,p,v)
if(danger({...f,b:nb},t))push(nb)
}
if(out.length>=maxK)break
}}
}
if(!out.length&&hitSq>=0&&!v[hitSq]){trySq(hitSq,obsChk);if(!out.length)trySq(hitSq,null)}
if(!out.length)push(mem.slice())
return out}
let applyMoveToBoard=(pb,prevF,curF)=>{
let nb=pb.slice(),[i,j]=curF.last||[-1,-1]
if(i<0||j<0)return nb
if(curF.rook){nb[curF.rook[1]]=nb[curF.rook[0]];nb[curF.rook[0]]='.'}
if(curF.pass>=0)nb[curF.pass]='.'
nb[j]=curF.b[j];nb[i]='.'
return nb}
let mem=base.slice(),particles=[base.slice()]
for(let m=1;m<frames.length;m++){
let pf=frames[m-1],cf=frames[m]
let v=visible(cf,t)
let hitSq=cf.took===t?(cf.pass>=0?cf.pass:(cf.last?cf.last[1]:-1)):-1
let obsChk=((cf.fogCheck??1)|0)>=1&&cf.t===t?danger(cf,t):null
mem=syncMem(mem,cf,v,hitSq)
let lastFrame=m===frames.length-1
if(performance.now()-t0>120&&!lastFrame){particles=[mem.slice()];continue}
let next=[],seen=new Set()
let add=(nb,sc)=>{let key=nb.join('');if(seen.has(key))return;seen.add(key);next.push([nb,sc])}
if(pf.t===t){
for(let pb of particles){
let nb=applyMoveToBoard(pb,pf,cf),ok=true
for(let u=0;u<N;u++)if(v[u]&&nb[u]!==cf.b[u]){ok=false;break}
if(ok&&obsChk!==null&&danger({...cf,b:nb},t)!==obsChk)ok=false
if(ok)add(nb,0)
}
if(!next.length){
for(let pb of particles){
let nb=applyMoveToBoard(pb,pf,cf)
for(let u=0;u<N;u++)if(v[u])nb[u]=cf.b[u]
if(obsChk===null||danger({...cf,b:nb},t)===obsChk)add(nb,0)
}}
}else{
let parents=particles.slice(0,lastFrame?8:6)
for(let pb of parents){
let ps={...pf,b:pb,t:-t,end:''}
for(let i=0;i<N;i++){
if(side(pb[i])!==-t)continue
let pLow=pb[i].toLowerCase()
for(let j=0;j<N;j++){
if(hitSq>=0&&j!==hitSq&&!(pLow==='p'&&ps.ep>=0&&j===ps.ep&&hitSq===j+8*t))continue
if(side(pb[j])===-t||!can(ps,i,j))continue
let q=play(ps,i,j);if(!q)continue
let nb=q.b,ok=true
for(let u=0;u<N;u++)if(v[u]&&nb[u]!==cf.b[u]){ok=false;break}
if(!ok)continue
if(obsChk!==null&&danger({...cf,b:nb},t)!==obsChk)continue
let r=Math.floor(j/W),c=j%W
let sc=(pb[j]!=='.'?180:0)+(obsChk===true?120:0)+(pLow==='p'||pLow==='n'||pLow==='h'?12:0)-(Math.abs(c-(W-1)/2)*2)-Math.abs(r-(${isChess?3.5:4.5}))
add(nb,sc)
if(next.length>=maxK*3)break
}
if(next.length>=maxK*3)break
}
if(next.length>=maxK*3)break
}}
if(next.length){
next.sort((a,b)=>b[1]-a[1])
particles=next.slice(0,maxK).map(x=>x[0])
}else{
particles=repairParticles(mem,cf,v,hitSq,obsChk)
}}
if(!particles.length)particles=[mem.slice()]
return particles}
function threatAwareFallback(s,bel,t,maxK=12){
let v=visible(s,t),hitSq=s.took===t?(s.pass>=0?s.pass:(s.dest??(s.last?s.last[1]:-1))):-1
let obsChk=((s.fogCheck??1)|0)>=1&&s.t===t?danger(s,t):null
let base=[{...s,b:bel.slice(),t:s.t}]
return buildBeliefParticles([{...s,b:bel.slice(),t:-t,k:Math.max(0,s.k-1)},s],t,maxK)}
`.trim();
}

function patchBrainV4(brain, isChess) {
  const g = isChess ? trained.chess : trained.xiangqi;
  const tag = isChess ? 'ch' : 'xq';
  const N = isChess ? 64 : 90;
  const evalCode = isChess ? CHESS_EVAL_JS : XQ_EVAL_JS;
  const stdEvalFn = isChess ? 'chStdEval' : 'xqStdEval';
  const scoutFn = isChess ? 'chFogScout' : 'xqFogScout';
  const resFn = isChess ? 'chModeRes' : 'xqModeRes';
  const winStr = isChess ? '白方胜' : '红方胜';

  // Default fogCheck -> 1 (Heartbeat: zero leak, zero sudden early deaths)
  brain = brain.replaceAll('s.fogCheck|0', '(s.fogCheck??1)|0');

  // Fix Xiangqi solve() missing immediate-king-capture guard (prevents quiescence stand-pat hanging General)
  if (!isChess) {
    brain = replaceExact(
      brain,
      "let check=danger(s,s.t),push=!s.bomb&&!s.fog&&!s.standard&&s.l<s.r&&(s.k+1)%s.n===0,quiet=d<=0&&!check&&!push",
      "let push=!s.bomb&&!s.fog&&!s.standard&&s.l<s.r&&(s.k+1)%s.n===0\nif(!push&&danger(s,-s.t))return 1e6-ply-1\nlet check=danger(s,s.t),quiet=d<=0&&!check&&!push",
      'xq brain solve hanging-king guard'
    );
  }

  // Add hm + 50/60-move draw
  brain = addHmAndFifty(brain, isChess, `${tag} brain hm+fifty`);

  // Inject posKey, eval libs, and trained all-mode weights right before function value(s)
  const weightsBlock = `
${makePosKeyJs(isChess)}
${evalCode}
const aiW={std:${JSON.stringify(g.standard.weights.eval)},fogE:${JSON.stringify(g.fog.weights.eval)},fogS:${JSON.stringify(g.fog.weights.scout)},push:${JSON.stringify(g.push.weights.res)},collapse:${JSON.stringify(g.collapse.weights.res)},bomb:${JSON.stringify(g.bomb.weights.res)}}
function resBonus(s,w){if(!w.some(Boolean))return 0;let f=${resFn}(s),a=0;for(let i=0;i<f.length;i++)a+=f[i]*w[i];return a*160}
`.trim();

  brain = replaceExact(
    brain,
    `function value(s){
 let v=baseline(s)
 if(!s.bomb)return v
 let f=exposure(s),bonus=0
 for(let j=0;j<f.length;j++)bonus+=f[j]*blastWeights[j+1]
 return (0.76+blastWeights[0]*.6)*v+145*bonus*s.t
}`,
    `${weightsBlock}
function value(s){
 if(s.standard)return ${stdEvalFn}(s,aiW.std)
 if(s.fog)return ${stdEvalFn}(s,aiW.fogE)
 let v=baseline(s)
 if(!s.bomb)return v+resBonus(s,s.c?aiW.collapse:aiW.push)
 let f=exposure(s),bonus=0
 for(let j=0;j<f.length;j++)bonus+=f[j]*blastWeights[j+1]
 return (0.76+blastWeights[0]*.6)*v+145*bonus*s.t+resBonus(s,aiW.bomb)
}`,
    `${tag} brain value routing`
  );

  // Add repetition-aware histCount + path tracking inside solve()
  brain = replaceExact(
    brain,
    "let until,nodes,table,killers\nfunction solve(s,d,a,b,ply){",
    "let until,nodes,table,killers,histCount=new Map(),pathCount=new Map()\nfunction solve(s,d,a,b,ply){",
    `${tag} brain solve decl`
  );
  brain = replaceExact(
    brain,
    `if(s.end)return s.end==='和棋'?0:(s.end===(s.t===1?'${winStr}':'黑方胜')?1:-1)*(1e6-ply)`,
    `if(s.end)return s.end==='和棋'?0:(s.end===(s.t===1?'${winStr}':'黑方胜')?1:-1)*(1e6-ply)
let rpk=posKey(s),rc=(histCount.get(rpk)||0)+(pathCount.get(rpk)||0)
if(ply>0&&rc>=2)return 0`,
    `${tag} brain solve rep draw`
  );
  brain = replaceExact(
    brain,
    "let v=-solve(q,d-1,-b,-a,ply+1)",
    "pathCount.set(rpk,(pathCount.get(rpk)||0)+1)\nlet v=-solve(q,d-1,-b,-a,ply+1)\nlet nrc=(pathCount.get(rpk)||1)-1;if(nrc<=0)pathCount.delete(rpk);else pathCount.set(rpk,nrc)",
    `${tag} brain solve path push/pop`
  );

  // Initialize histCount & lastOwn in onmessage
  brain = replaceExact(
    brain,
    "let {position:s,level}=e.data,ls=options(s).map(([i,j])=>play(s,i,j)).filter(Boolean)",
    "let {position:s,level}=e.data,ls=options(s).map(([i,j])=>play(s,i,j)).filter(Boolean)\nhistCount=new Map();pathCount=new Map()\nif(Array.isArray(e.data.history))for(let h of e.data.history)histCount.set(h,(histCount.get(h)||0)+1)\nlet lastOwn=e.data.lastOwn||null",
    `${tag} brain onmessage histCount`
  );

  // Upgrade Fog scoring to StrangeFish2/Misty-inspired Sequential Particle Belief + Risk-Averse Mean+Min Multi-Particle Search
  const oldFogBlockStart = `let pairs=ls.map(q=>{`;
  const oldFogBlockEnd = `postMessage({best,depth,ms,nodes});return}`;
  const f1 = brain.indexOf(oldFogBlockStart);
  const f2 = brain.indexOf(oldFogBlockEnd, f1) + oldFogBlockEnd.length;
  if (f1 < 0 || f2 <= f1) throw new Error(`[${tag}] missing Fog block in brain`);
  const ekPref = isChess
    ? `(s.t===1?Array.from({length:8},(_,i)=>i):Array.from({length:8},(_,i)=>56+i))`
    : `(s.t===1?[3,4,5,12,13,14,21,22,23]:[84,85,86,75,76,77,66,67,68])`;
  const newFogBlock = `
${makeBeliefParticlesJs(isChess)}
let particles=Array.isArray(e.data.frames)&&e.data.frames.length>=1?buildBeliefParticles(e.data.frames,s.t,12):threatAwareFallback(s,e.data.belief,s.t,12)
let P=particles.length,ek=s.t===1?'k':'K'
let isBack=q=>lastOwn&&q.last&&q.last[0]===lastOwn[1]&&q.last[1]===lastOwn[0]&&s.b[q.last[1]]==='.'&&!danger(s,s.t)
function applyOwnToParticle(pb,q){
let nb=pb.slice(),[i,j]=q.last
if(q.rook){nb[q.rook[1]]=nb[q.rook[0]];nb[q.rook[0]]='.'}
if(q.pass>=0)nb[q.pass]='.'
nb[j]=q.b[j];nb[i]='.'
if(!q.end&&!nb.includes(ek)){
let vq=visible(q,s.t),pref=${ekPref}.filter(u=>!vq[u]&&nb[u]==='.')
let pos=pref.length?pref[0]:nb.findIndex((x,u)=>!vq[u]&&x==='.')
if(pos>=0)nb[pos]=ek
}
return {...q,b:nb}}
let fogBias=(q,pbq,vq)=>{let f=${scoutFn}(q,pbq,vq,s.t),acc=0;for(let k=0;k<aiW.fogS.length;k++)acc+=aiW.fogS[k]*f[k];let pen=0,pk=posKey(q),rp=histCount.get(pk)||0;if(rp===1)pen-=110;if(isBack(q))pen-=35;return acc*180+pen}
let pairs=ls.map(q=>{
let vq=visible(q,s.t),sum=0,minSc=Infinity,deadCnt=0,worstIdx=0,pbqs=[]
for(let pi=0;pi<P;pi++){
let pbq=applyOwnToParticle(particles[pi],q),sc
if(!pbq.b.includes(ek)&&vNow[q.last[1]])sc=950000
else if(danger(pbq,s.t)){sc=-950000;deadCnt++}
else sc=-value(pbq)
if(sc<minSc){minSc=sc;worstIdx=pi}
sum+=sc;pbqs.push(pbq)
}
let deadFrac=deadCnt/P,meanSc=sum/P
let bias=fogBias(q,pbqs[0],vq)
let base=(histCount.get(posKey(q))||0)>=2?0:deadFrac===1?-950000:(0.65*meanSc+0.35*minSc-45000*deadFrac+bias)
return {real:q,pbqs,worstIdx,deadFrac,bias,base}
})
function pickPair(rows){
let safe=rows[0][0].deadFrac===0?rows.filter(x=>x[0].deadFrac===0):rows
let best=safe[0][1]
if(!margin||Math.abs(best)>900000)return safe[0][0].real
let subset=safe.filter(x=>best-x[1]<margin).slice(0,level?5:9)
let w=subset.map(x=>Math.exp((x[1]-best)/(margin*.52)))
let r=Math.random()*w.reduce((a,b)=>a+b,0)
for(let i=0;i<w.length;i++)if((r-=w[i])<=0)return subset[i][0].real
return safe[0][0].real
}
until=performance.now()+ms-100;nodes=0;table=new Map();killers=[]
let rows=pairs.map(p=>[p,p.base])
rows.sort((a,b)=>b[1]-a[1])
let best=pickPair(rows),depth=0
if(typeof self!=='undefined')postMessage({partial:best})
let S=Math.min(P,level===0?2:level===1?3:4)
try{
let ordered=rows.map(x=>x[0])
for(let d=1;d<=[1,3,5][level];d++){
let a=-Infinity,nextRows=[]
for(let p of ordered){
if((histCount.get(posKey(p.real))||0)>=2){nextRows.push([p,0]);continue}
if(p.deadFrac===1){nextRows.push([p,-950000]);continue}
let idxs=[p.worstIdx]
for(let k=0;k<P&&idxs.length<S;k++)if(k!==p.worstIdx)idxs.push(k)
let sum=0,minSc=Infinity,dCnt=0
for(let pi of idxs){
let pbq=p.pbqs[pi],sc
if(!pbq.b.includes(ek)&&vNow[p.real.last[1]])sc=950000
else if(danger(pbq,s.t)){sc=-950000;dCnt++}
else sc=-solve(pbq,d-1,-Infinity,margin-a,1)
if(sc<minSc)minSc=sc
sum+=sc
}
let df=dCnt/idxs.length
let v=df===1?-950000:(0.65*(sum/idxs.length)+0.35*minSc-45000*df+.55*p.bias)
nextRows.push([p,v])
if(v>a)a=v
if(a>=940000)break
}
nextRows.sort((a,b)=>b[1]-a[1])
best=pickPair(nextRows);depth=d
if(typeof self!=='undefined')postMessage({partial:best})
ordered=nextRows.map(x=>x[0])
if(Math.abs(a)>940000||ordered.length===1)break
}}catch(err){if(err!==0)throw err}
postMessage({best,depth,ms,nodes});return}`.trim();
  brain = brain.slice(0, f1) + newFogBlock + brain.slice(f2);

  // Instant capture in Fog only if visible to mover (fair & prevents magic blind capture)
  brain = replaceExact(
    brain,
    "let instant=ls.find(q=>q.end===win)",
    "let vNow=visible(s,s.t)\nlet instant=ls.find(q=>q.end===win&&vNow[q.last[1]])",
    `${tag} brain fog fair instant capture`
  );

  // Open modes root anti-repetition / anti-shuffle penalty
  brain = replaceExact(
    brain,
    "let a=-Infinity,rows=[]\nfor(let q of ls){\nlet v=-solve(q,d-1,-Infinity,margin-a,1)",
    "let isBack=q=>lastOwn&&q.last&&q.last[0]===lastOwn[1]&&q.last[1]===lastOwn[0]&&s.b[q.last[1]]==='.'&&!danger(s,s.t)\nlet a=-Infinity,rows=[]\nfor(let q of ls){\nlet pk=posKey(q),rp=histCount.get(pk)||0\nlet v=q.end?(q.end==='和棋'?0:q.end===(s.t===1?'"+winStr+"':'黑方胜')?1e6:-1e6):rp>=2?0:-solve(q,d-1,-Infinity,margin-a,1)-(rp===1?70:0)-(isBack(q)?35:0)",
    `${tag} brain open mode rep guard`
  );

  return brain;
}

// ---------- 3. Patch HTML files ----------
function patchHtmlV4(fileName, isChess) {
  let doc = fs.readFileSync(path.join(root, 'src', fileName), 'utf8');
  const tag = isChess ? 'chess' : 'xiangqi';

  // CSS: .hitRing pulsing amber impact animation & .chkPath highlight
  const v4Css = `
@keyframes hitPulse{0%{transform:scale(.75);opacity:1}70%{transform:scale(1.12);opacity:.85}100%{transform:scale(.9);opacity:.55}}
.hitRing{transform-box:fill-box;transform-origin:center;animation:hitPulse 1.15s ease-in-out infinite}
`.trim();
  doc = replaceExact(doc, '.chkRing{animation:chkPulse 1.1s ease-in-out infinite}', '.chkRing{animation:chkPulse 1.1s ease-in-out infinite}\n' + v4Css, `${tag} v4 css`);

  // Keep authentic Fog copy (no check alerts by default)
  doc = doc.replaceAll(
    '仅可见己方棋子及合法可走格。无将军提示，吃掉对方将王即胜。',
    '仅见己方视野，无将军提示，吃将王即胜。'
  );
  doc = doc.replaceAll(
    '仅可见己方棋子及可到达的位置。无将军提示，吃掉对方将帅即胜。',
    '仅见己方视野，无将军提示，吃将即胜。'
  );
  doc = doc.replaceAll(
    '仅可见己方棋子及可到达的位置。无将军提示，吃掉对方国王即胜。',
    '仅见己方视野，无将军提示，吃王即胜。'
  );

  // Split script
  const sStart = doc.indexOf('<script>') + 8;
  const sEnd = doc.lastIndexOf('</script>');
  let js = doc.slice(sStart, sEnd);

  // 1) Patch embedded AI brain FIRST
  js = patchStringLiteral(js, 'brain', (b) => patchBrainV4(b, isChess));

  // 2) Client default fogCheck -> 1 (Heartbeat)
  js = js.replaceAll('s.fogCheck|0', '(s.fogCheck??1)|0');
  js = js.replaceAll('q.fogCheck|0', '(q.fogCheck??1)|0');

  // 3) Client play() hm + 50/60-move draw
  js = addHmAndFifty(js, isChess, `${tag} script hm+fifty`);

  // 4) Client posKey + checkRepDraw helper
  const repHelpers = `
${makePosKeyJs(isChess)}
function checkRepDraw(q,list){
if(!q||q.end||q.analysis20||!Array.isArray(list))return q
let k=posKey(q),c=0
for(let f of list)if(f&&posKey(f)===k&&++c>=2){q.end='和棋';q.drawReason='rep';break}
return q}
`.trim();
  js = replaceExact(
    js,
    'let fogWait=false,reviewFogSide=0',
    repHelpers + '\nlet fogWait=false,reviewFogSide=0',
    `${tag} script repHelpers`
  );

  // 5) Enhance checkOverlay() with Heartbeat (fc=1), Attacker (fc=2), Attack Line (fc=3) + hbKingSq + hitOverlay()
  const bw = isChess ? 800 : 900;
  const bh = isChess ? 800 : 1000;
  const oldCheckOverlay = `function checkOverlay(q,sideView){
let fc=(q.fogCheck??1)|0
if(!q.fog||q.end||!fc||!sideView||sideView!==q.t)return ''
let list=id&&Array.isArray(q.checks)?q.checks:getChecks(q,sideView)
if(!list.length)return ''
let out='<g pointer-events="none">'
for(let c of list){
out+=frame(c.to,'#ff4d2e')
out+='<circle class="chkRing" cx="'+X(c.from)+'" cy="'+Y(c.from)+'" r="44" fill="#ff3b1d28" stroke="#ff5a3c" stroke-width="5"/>'
if(fc>=2){
out+='<line x1="'+X(c.from)+'" y1="'+Y(c.from)+'" x2="'+X(c.to)+'" y2="'+Y(c.to)+'" stroke="#ff5a3c" stroke-width="6" stroke-dasharray="14 10" stroke-linecap="round" opacity=".88"/>'
}
}
return out+'</g>'}`;
  const newCheckOverlay = `function hbKingSq(q,sideView){
if(!q||!q.fog||q.end||((q.fogCheck??1)|0)!==1||!sideView||sideView!==q.t)return -1
if(id)return q.checks?.length?q.checks[0].to:-1
return danger(q,sideView)?q.b.indexOf(sideView===1?'K':'k'):-1}
function checkOverlay(q,sideView){
let fc=(q.fogCheck??1)|0
if(!q.fog||q.end||!fc||!sideView||sideView!==q.t)return ''
if(fc===1){
let kSq=hbKingSq(q,sideView)
if(kSq<0)return ''
let kx=X(kSq),ky=Y(kSq)
return '<g pointer-events="none"><rect class="hbEdge" x="6" y="6" width="${bw - 12}" height="${bh - 12}" rx="12" fill="none" stroke="#ff331f" stroke-width="16"/><rect class="hbEdge" x="18" y="18" width="${bw - 36}" height="${bh - 36}" rx="10" fill="none" stroke="#ff331f" stroke-width="24" opacity=".24"/><circle class="hbPulse" cx="'+kx+'" cy="'+ky+'" r="47" fill="#ff2e1a20" stroke="#ff4b36" stroke-width="5"/><circle class="hbPulse" cx="'+kx+'" cy="'+ky+'" r="34" fill="none" stroke="#ff8268" stroke-width="2.5" opacity=".7"/></g>'
}
let list=id&&Array.isArray(q.checks)?q.checks:getChecks(q,sideView)
if(!list.length)return ''
let out='<g pointer-events="none">'
for(let c of list){
if(fc>=3&&Array.isArray(c.path)){
for(let u of c.path)out+='<rect x="'+(X(u)-50)+'" y="'+(Y(u)-50)+'" width="100" height="100" fill="#ff4d2e" opacity=".18"/>'
}
out+=frame(c.to,'#ff4d2e')
out+='<circle class="chkRing" cx="'+X(c.from)+'" cy="'+Y(c.from)+'" r="44" fill="#ff3b1d33" stroke="#ff5a3c" stroke-width="5"/>'
if(fc>=3){
out+='<line x1="'+X(c.from)+'" y1="'+Y(c.from)+'" x2="'+X(c.to)+'" y2="'+Y(c.to)+'" stroke="#ff5a3c" stroke-width="6" stroke-dasharray="14 10" stroke-linecap="round" opacity=".9"/>'
}
}
return out+'</g>'}
function unseenHitSq(q,sideView,vis){
if(!q||!q.fog||q.end||!sideView||!vis||sideView!==q.t)return -1
let sq=id?(q.hitSq??-1):(q.took===sideView&&q.last?(q.pass>=0?q.pass:(q.dest??q.last[1])):-1)
return sq>=0&&!vis[sq]?sq:-1}
function hitOverlay(q,sideView,vis){
let sq=unseenHitSq(q,sideView,vis)
if(sq<0)return ''
let cx=X(sq),cy=Y(sq)
return '<g pointer-events="none"><circle class="hitRing" cx="'+cx+'" cy="'+cy+'" r="40" fill="#ff8f1f30" stroke="#ffa033" stroke-width="5"/><path d="M'+(cx-16)+' '+(cy-16)+'L'+(cx+16)+' '+(cy+16)+'M'+(cx+16)+' '+(cy-16)+'L'+(cx-16)+' '+(cy+16)+'" stroke="#ffb35c" stroke-width="6" stroke-linecap="round"/></g>'}`;
  js = replaceExact(js, oldCheckOverlay, newCheckOverlay, `${tag} checkOverlay+hitOverlay`);

  // 6) singleSideSvg() includes hitOverlay and wraps hbKing
  js = replaceExact(
    js,
    "let ps=q.b.map((p,i)=>p==='.'||!vis[i]?'':piece(p,i,false)).join('')",
    "let hkS=hbKingSq(q,sideView)\nlet ps=q.b.map((p,i)=>p==='.'||!vis[i]?'':(i===hkS?'<g class=\"hbKing\">'+piece(p,i,false)+'</g>':piece(p,i,false))).join('')",
    `${tag} singleSideSvg hbKing`
  );
  js = replaceExact(
    js,
    "let fg=fogView({...q,end:''},vis)+checkOverlay({...q,end:''},sideView)",
    "let fg=fogView({...q,end:''},vis)+checkOverlay({...q,end:''},sideView)+hitOverlay({...q,end:''},sideView,vis)",
    `${tag} singleSideSvg hitOverlay`
  );

  // 7) render() shows checkOverlay in Global View & hitOverlay in single-side view + hbKing
  js = replaceExact(
    js,
    "if($('fog'))$('fog').innerHTML=(vis?fogView(s,vis):'')+(vsChk?checkOverlay(s,vsChk):'')",
    "let hkLive=globalFog?hbKingSq(s,s.t):(vsChk?hbKingSq(s,vsChk):-1)\nif(hkLive>=0)$('pieces').querySelector('[data-i=\"'+hkLive+'\"]')?.classList.add('hbKing')\nif($('fog'))$('fog').innerHTML=(vis?fogView(s,vis):'')+(globalFog?checkOverlay(s,s.t):(vsChk?checkOverlay(s,vsChk)+hitOverlay(s,vsChk,vis):''))",
    `${tag} render global check+hitOverlay+hbKing`
  );

  // 8) Replay showAt() shows checkOverlay in Global View & hitOverlay in single-side view
  js = replaceExact(
    js,
    "let rFog=rVis?fogView(q,rVis)+checkOverlay({...q,end:''},reviewFogSide):''",
    "let rFog=rVis?fogView(q,rVis)+checkOverlay({...q,end:''},reviewFogSide)+hitOverlay({...q,end:''},reviewFogSide,rVis):(rGlobal?checkOverlay({...q,end:''},q.t):'')",
    `${tag} replay global check+hitOverlay`
  );

  // 9) showCheck() alerts in Global View & Split View too, uses 杀气逼近 for Heartbeat, and flashes unseen hit notice
  js = replaceExact(
    js,
    "let fogChk=s.fog&&((s.fogCheck??1)|0)>=1&&(mode===0&&practice&&(liveFogView===0||liveFogView===2)?false:(id?!!s.checks?.length:viewerSide()===s.t&&danger(s,s.t)))",
    "let fogChk=s.fog&&((s.fogCheck??1)|0)>=1&&(mode===0&&practice&&(liveFogView===0||liveFogView===2)?danger(s,s.t):(id?!!s.checks?.length:viewerSide()===s.t&&danger(s,s.t)))",
    `${tag} showCheck all views`
  );
  js = replaceExact(
    js,
    "r.classList.toggle('inCheck',alert)\n}",
    `if(alert&&s.fog&&((s.fogCheck??1)|0)===1){r.textContent=bi('杀气逼近','Danger sensed');r.dataset.ply=s.k}
if(!alert&&s.fog&&!s.end&&ready){
let hvs=viewerSide(),hsq=hvs?unseenHitSq(s,hvs,getVis(s)):-1
if(hsq>=0){r.textContent=bi(dataSquare(hsq)+' 棋子被吃','Piece captured at '+dataSquare(hsq));r.dataset.ply=s.k}
}
r.classList.toggle('inCheck',alert)\n}`,
    `${tag} showCheck unseen hit text`
  );

  // 10) think() sends compact frames (for sequential particle belief), posKey history & lastOwn to AI worker
  js = replaceExact(
    js,
    "ai.postMessage(s.fog?{position:s,belief:buildBelief(frames,s.t),level:difficulty}:{position:s,level:difficulty})",
    "ai.postMessage(s.fog?{position:s,belief:buildBelief(frames,s.t),frames:frames.map(f=>({b:f.b,t:f.t,k:f.k,l:f.l,r:f.r,n:f.n,d:f.d,c:f.c,fog:f.fog,fogCheck:f.fogCheck,standard:f.standard,rights:f.rights,ep:f.ep,last:f.last,dest:f.dest,rook:f.rook,pass:f.pass,took:f.took,end:f.end})),history:frames.map(posKey),lastOwn:frames.length>=2?frames.at(-2)?.last:null,level:difficulty}:{position:s,history:frames.map(posKey),lastOwn:frames.length>=2?frames.at(-2)?.last:null,level:difficulty})",
    `${tag} think pass frames+history+lastOwn`
  );

  // 12) checkRepDraw on AI move, human move, and replay(rec)
  js = replaceExact(
    js,
    "let fl=finish(legal);tickLocalMove(s.t,!!fl.end);advance(fl,think)",
    "let fl=finish(legal);checkRepDraw(fl,frames);tickLocalMove(s.t,!!fl.end);advance(fl,think)",
    `${tag} ai move checkRepDraw`
  );
  js = replaceExact(
    js,
    "let fq=finish(q);tickLocalMove(s.t,!!fq.end);future=[];stack.push(snap);advance(fq,think)",
    "let fq=finish(q);checkRepDraw(fq,frames);tickLocalMove(s.t,!!fq.end);future=[];stack.push(snap);advance(fq,think)",
    `${tag} human move checkRepDraw`
  );
  js = replaceExact(
    js,
    "if(!next)break\nlist.push(next)}",
    "if(!next)break\ncheckRepDraw(next,list);list.push(next)}",
    `${tag} replay checkRepDraw`
  );

  // 13) panel() displays repetition & 50/60-move draw reasons clearly
  if (isChess) {
    js = replaceExact(
      js,
      "s.end==='和棋'?(s.standard?'逼和 · 无棋可走':s.b.includes('k')?'旧版和棋':'双王同时出局')",
      "s.end==='和棋'?(s.drawReason==='rep'?'三次重复局面 · 和棋':s.drawReason==='fifty'?'50回合无吃子 · 和棋':s.standard?'逼和 · 无棋可走':s.b.includes('k')?'旧版和棋':'双王同时出局')",
      'ch panel drawReason'
    );
  } else {
    js = replaceExact(
      js,
      "s.end==='和棋'?(s.b.includes('k')?'旧版和棋':'将帅同时出局')",
      "s.end==='和棋'?(s.drawReason==='rep'?'三次重复局面 · 和棋':s.drawReason==='fifty'?'60回合无吃子 · 和棋':s.b.includes('k')?'旧版和棋':'将帅同时出局')",
      'xq panel drawReason'
    );
  }

  // 14) Dictionary entries for v4
  const v4Dict = [
    '三次重复局面 · 和棋|Threefold repetition · Draw',
    '50回合无吃子 · 和棋|50-move rule · Draw',
    '60回合无吃子 · 和棋|60-move rule · Draw',
    '棋子被吃|Piece captured',
    '仅见己方视野，默认提示将军线路与受击位置，吃将王即胜。|Own vision only. Check lines and blind captures are highlighted; capture the king to win.',
  ].join('\n');
  js = replaceExact(js, 'const dict=`', 'const dict=`' + v4Dict + '\n', `${tag} dict v4`);

  doc = doc.slice(0, sStart) + js + doc.slice(sEnd);
  fs.writeFileSync(path.join(root, 'src', fileName), doc, 'utf8');
  console.log('Patched v4 src/' + fileName);
}

patchHtmlV4('xiangqi.html', false);
patchHtmlV4('chess.html', true);

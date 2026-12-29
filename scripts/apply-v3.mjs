import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const trainData = JSON.parse(fs.readFileSync(path.join(root, 'data', 'fog-training.json'), 'utf8'));

function replaceExact(src, target, replacement, label) {
  const count = src.split(target).length - 1;
  if (count !== 1) {
    throw new Error(`[${label}] Expected 1 match for target, found ${count}:\n${target.slice(0, 240)}`);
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

function makeCheckHelpers(isChess) {
  const W = isChess ? 8 : 9;
  return `
function getChecks(s,t){
let king=s.b.indexOf(t===1?'K':'k');if(king<0)return []
let res=[],probe={...s,t:-t}
for(let i=0;i<s.b.length;i++){
if(side(s.b[i])!==-t||!can(probe,i,king))continue
let p=s.b[i].toLowerCase(),path=[],x=i%${W},y=Math.floor(i/${W}),u=king%${W},v=Math.floor(king/${W}),dx=u-x,dy=v-y
if(p==='h'){path.push(Math.abs(dx)===2?i+Math.sign(dx):i+Math.sign(dy)*${W})}
else if(p==='r'||p==='c'||p==='b'||p==='q'||p==='k'){
let sx=Math.sign(dx),sy=Math.sign(dy)
if(Math.abs(dx)>1||Math.abs(dy)>1){let cx=x+sx,cy=y+sy;while(cx!==u||cy!==v){path.push(cy*${W}+cx);cx+=sx;cy+=sy}}
}
res.push({from:i,to:king,path})
}
return res}
`.trim();
}

function makeVisibleFnV3(isChess) {
  const N = isChess ? 64 : 90;
  const epSetup = isChess ? ',ep:t===s.t?s.ep:-1' : '';
  const epBlock = isChess
    ? `\nif(probe.ep>=0){for(let i=0;i<n;i++){if(side(s.b[i])===t&&s.b[i].toLowerCase()==='p'&&can(probe,i,probe.ep)){vis[probe.ep+8*t]=1;break}}}`
    : '';
  return `
function visible(s,t){
let n=${N},vis=new Uint8Array(n)
if(!s.fog||s.end){vis.fill(1);return vis}
if(!t)return vis
let probe={...s,t${epSetup}}
for(let i=0;i<n;i++){
if(side(s.b[i])!==t)continue
vis[i]=1
for(let j=0;j<n;j++)if(can(probe,i,j))vis[j]=1
}${epBlock}
let fc=(s.fogCheck??1)|0
if(fc>=2&&t===s.t){
for(let c of getChecks(s,t)){
vis[c.from]=1
if(fc>=3)for(let u of c.path)vis[u]=1
}}
return vis}
`.trim();
}

function makeFogFeaturesFn(isChess) {
  const N = isChess ? 64 : 90;
  const W = isChess ? 8 : 9;
  const H = isChess ? 8 : 10;
  const half = H / 2;
  return `
function fogFeatures(q,bq,vis,t){
let N=${N},W=${W},half=${half},vc=0,ev=0,mob=0,hang=0,shel=0,ep=0,mat=0
let kIdx=bq.b.indexOf(t===1?'K':'k'),ekIdx=bq.b.indexOf(t===1?'k':'K')
let thr=kIdx>=0&&danger(bq,t)?1:0
for(let u=0;u<N;u++){
if(vis[u]){vc++;let r=Math.floor(u/W);if(t===1?r<half:r>=half)ev++}
let p=bq.b[u],sd=side(p);if(!sd)continue
if(p.toLowerCase()!=='k')mat+=sd*t*(price[p.toLowerCase()]||100)
}
let po={...bq,t},pp={...bq,t:-t}
for(let i=0;i<N;i++){
let p=bq.b[i],sd=side(p);if(sd!==t)continue
if(kIdx>=0&&p.toLowerCase()!=='k'&&Math.abs(i%W-kIdx%W)<=1&&Math.abs(Math.floor(i/W)-Math.floor(kIdx/W))<=1)shel++
if(ekIdx>=0&&can(po,i,ekIdx))ep++
if(p.toLowerCase()!=='k'){
if(bq.b.some((x,ei)=>side(x)===-t&&can(pp,ei,i)))hang+=(price[p.toLowerCase()]||100)/500
for(let j=0;j<N;j++)if(can(po,i,j))mob++
}}
return [vc/N,ev/(N/2),-thr,shel/4,ep/2,mob/40,-hang/3,Math.tanh(mat/1500)]}
`.trim();
}

// ---------- 1. Patch src/server-core.mjs ----------
{
  const serverPath = path.join(root, 'src', 'server-core.mjs');
  const full = fs.readFileSync(serverPath, 'utf8');
  const wIdx = full.indexOf('const westRoom=(()=>{');
  let sx = full.slice(0, wIdx);
  let sw = full.slice(wIdx);

  // Xiangqi server
  sx = replaceExact(
    sx,
    "function initial(n,d,c,bomb,show,seed,settings,fog=false,standard=false){\n if(standard)return {...start(5,1,false),standard:true,classic:true,freedom:0,flying:true,stale:false,show:!!show}\n if(fog)return {...start(5,1,false),fog:true,classic:true,freedom:0,flying:true,stale:false,show:false}",
    `function initial(n,d,c,bomb,show,seed,settings,fog=false,standard=false,fogCheck=1){
 if(standard)return {...start(5,1,false),standard:true,classic:true,freedom:0,flying:true,stale:false,show:!!show}
 if(fog)return {...start(5,1,false),fog:true,fogCheck:[0,1,2,3].includes(fogCheck)?fogCheck:1,classic:true,freedom:0,flying:true,stale:false,show:false}`,
    'server xq initial fogCheck'
  );
  sx = replaceExact(
    sx,
    /function visible\(s,t\)\{[\s\S]*?\nreturn vis\}/,
    makeCheckHelpers(false) + '\n' + makeVisibleFnV3(false),
    'server xq visible v3'
  );
  sx = replaceExact(
    sx,
    "return {...s,b,vis:Array.from(vis,v=>v?'1':'0').join(''),legal,last,dest,took:s.took===t?1:0}}",
    "let fc=(s.fogCheck??1)|0,checks=[]\nif(fc>=1&&t===s.t){let raw=getChecks(s,t);checks=fc===1?(raw.length?[{to:raw[0].to}]:[]):fc===2?raw.map(c=>({from:c.from,to:c.to})):raw}\nreturn {...s,b,vis:Array.from(vis,v=>v?'1':'0').join(''),legal,last,dest,checks,took:s.took===t?1:0}}",
    'server xq maskState checks'
  );
  sx = replaceExact(
    sx,
    "o.zone,o.fog===true,o.standard===true)}",
    `o.zone,o.fog===true,o.standard===true,[0,1,2,3].includes(o.fogCheck)?o.fogCheck:1)}`,
    'server xq room fogCheck'
  );

  // Chess server
  sw = replaceExact(
    sw,
    "function initial(n,d,c,bomb,show,seed,settings,fog=false,standard=false){\n if(standard)return {...start(5,1,false),standard:true,classic:true,rights:15,ep:-1,stale:true,show:!!show}\n if(fog)return {...start(5,1,false),fog:true,classic:true,rights:15,ep:-1,stale:true,show:false}",
    `function initial(n,d,c,bomb,show,seed,settings,fog=false,standard=false,fogCheck=1){
 if(standard)return {...start(5,1,false),standard:true,classic:true,rights:15,ep:-1,stale:true,show:!!show}
 if(fog)return {...start(5,1,false),fog:true,fogCheck:[0,1,2,3].includes(fogCheck)?fogCheck:1,classic:true,rights:15,ep:-1,stale:true,show:false}`,
    'server ch initial fogCheck'
  );
  sw = replaceExact(
    sw,
    /function visible\(s,t\)\{[\s\S]*?\nreturn vis\}/,
    makeCheckHelpers(true) + '\n' + makeVisibleFnV3(true),
    'server ch visible v3'
  );
  sw = replaceExact(
    sw,
    "return {...s,b,vis:Array.from(vis,v=>v?'1':'0').join(''),legal,last,dest,ep,rook,pass,took:s.took===t?1:0}}",
    "let fc=(s.fogCheck??1)|0,checks=[]\nif(fc>=1&&t===s.t){let raw=getChecks(s,t);checks=fc===1?(raw.length?[{to:raw[0].to}]:[]):fc===2?raw.map(c=>({from:c.from,to:c.to})):raw}\nreturn {...s,b,vis:Array.from(vis,v=>v?'1':'0').join(''),legal,last,dest,ep,rook,pass,checks,took:s.took===t?1:0}}",
    'server ch maskState checks'
  );
  sw = replaceExact(
    sw,
    "o.zone,o.fog===true,o.standard===true)}",
    `o.zone,o.fog===true,o.standard===true,[0,1,2,3].includes(o.fogCheck)?o.fogCheck:1)}`,
    'server ch room fogCheck'
  );

  fs.writeFileSync(serverPath, sx + sw, 'utf8');
  console.log('Patched v3 server-core.mjs');
}

// ---------- 2. Patch AI brains ----------
function patchBrainV3(brain, isChess) {
  const weights = isChess ? trainData.chess.weights : trainData.xiangqi.weights;
  const defFc = 1;
  const N = isChess ? 64 : 90;
  const fallbackKing = isChess
    ? `(s.t===1?Array.from({length:8},(_,i)=>i):Array.from({length:8},(_,i)=>56+i))`
    : `(s.t===1?[3,4,5,12,13,14,21,22,23]:[84,85,86,75,76,77,66,67,68])`;
  const posWin = isChess ? '白方胜' : '红方胜';

  // Update initial() with fogCheck
  if (!isChess) {
    brain = replaceExact(
      brain,
      "function initial(n,d,c,bomb,show,seed,settings,fog=false,standard=false){\n if(standard)return {...start(5,1,false),standard:true,classic:true,freedom:0,flying:true,stale:false,show:!!show}\n if(fog)return {...start(5,1,false),fog:true,classic:true,freedom:0,flying:true,stale:false,show:false}",
      `function initial(n,d,c,bomb,show,seed,settings,fog=false,standard=false,fogCheck=${defFc}){
 if(standard)return {...start(5,1,false),standard:true,classic:true,freedom:0,flying:true,stale:false,show:!!show}
 if(fog)return {...start(5,1,false),fog:true,fogCheck:[0,1,2,3].includes(fogCheck)?fogCheck:${defFc},classic:true,freedom:0,flying:true,stale:false,show:false}`,
      'brain xq initial fogCheck'
    );
  } else {
    brain = replaceExact(
      brain,
      "function initial(n,d,c,bomb,show,seed,settings,fog=false,standard=false){\n if(standard)return {...start(5,1,false),standard:true,classic:true,rights:15,ep:-1,stale:true,show:!!show}\n if(fog)return {...start(5,1,false),fog:true,classic:true,rights:15,ep:-1,stale:true,show:false}",
      `function initial(n,d,c,bomb,show,seed,settings,fog=false,standard=false,fogCheck=${defFc}){
 if(standard)return {...start(5,1,false),standard:true,classic:true,rights:15,ep:-1,stale:true,show:!!show}
 if(fog)return {...start(5,1,false),fog:true,fogCheck:[0,1,2,3].includes(fogCheck)?fogCheck:${defFc},classic:true,rights:15,ep:-1,stale:true,show:false}`,
      'brain ch initial fogCheck'
    );
  }

  brain = replaceExact(
    brain,
    /function visible\(s,t\)\{[\s\S]*?\nreturn vis\}/,
    makeCheckHelpers(isChess) + '\n' + makeVisibleFnV3(isChess) + '\nconst fogWeights=' + JSON.stringify(weights) + ';\n' + makeFogFeaturesFn(isChess),
    (isChess ? 'ch' : 'xq') + ' brain fogWeights + visible'
  );

  // Replace fog onmessage scoring to use trained fogWeights + fogFeatures + alpha-beta belief search
  brain = replaceExact(
    brain,
    /let rows=pairs\.map\(p=>\[p,\(p\.real\.end\?\(p\.real\.end==='和棋'\?0:p\.real\.end===win\?1e6:-1e6\):-value\(p\.bq\)\)\+3\*p\.vc\]\)/,
    `let fogBias=p=>{let f=fogFeatures(p.real,p.bq,p.vq,s.t),acc=0;for(let k=0;k<fogWeights.length;k++)acc+=fogWeights[k]*f[k];return acc*190}
let rows=pairs.map(p=>[p,(p.real.end?(p.real.end==='和棋'?0:p.real.end===win?1e6:-1e6):-.52*value(p.bq)+fogBias(p))])`,
    (isChess ? 'ch' : 'xq') + ' brain fog root score'
  );
  brain = replaceExact(
    brain,
    "let vq=visible(q,s.t),vc=0\nfor(let u=0;u<" + N + ";u++)if(vq[u]){bb[u]=q.b[u];vc++}",
    "let vq=visible(q,s.t),vc=0\nfor(let u=0;u<" + N + ";u++)if(vq[u]){bb[u]=q.b[u];vc++}",
    (isChess ? 'ch' : 'xq') + ' brain verify vq'
  );
  brain = replaceExact(
    brain,
    "return {real:q,bq,vc}",
    "return {real:q,bq,vc,vq}",
    (isChess ? 'ch' : 'xq') + ' brain return vq'
  );
  brain = replaceExact(
    brain,
    "let v=-solve(p.bq,d-1,-Infinity,margin-a,1)+3*p.vc",
    "let v=-solve(p.bq,d-1,-Infinity,margin-a,1)+.55*fogBias(p)",
    (isChess ? 'ch' : 'xq') + ' brain fog search bias'
  );
  return brain;
}

// ---------- 3. Patch HTML files ----------
function patchHtmlV3(fileName, isChess) {
  let doc = fs.readFileSync(path.join(root, 'src', fileName), 'utf8');
  const tag = isChess ? 'chess' : 'xiangqi';
  const defFc = 1;
  const W = isChess ? 8 : 9;
  const N = isChess ? 64 : 90;

  // --- CSS polish (clean #stylePick without subtitles, clean #fogCurtain, #undoBanner, #brandHome, material pills, dual vision legend) ---
  const v3Css = `
body:not(.starting) header strong>a:last-child{display:inline-flex;align-items:center;font-weight:700;font-size:17px;letter-spacing:.02em;white-space:nowrap}
.points summary em.matLead.light,.matLead.light{font-style:normal;font-variant-numeric:tabular-nums;font-weight:700;font-size:12px;line-height:1;padding:4px 8px;border-radius:99px;white-space:nowrap;flex:none;background:#f4f1ea;color:#1c1e20;box-shadow:inset 0 0 0 1px #0003}
.points summary em.matLead.dark,.matLead.dark{font-style:normal;font-variant-numeric:tabular-nums;font-weight:700;font-size:12px;line-height:1;padding:4px 8px;border-radius:99px;white-space:nowrap;flex:none;background:#2b3036;color:#f0efec;box-shadow:inset 0 0 0 1px #ffffff30}
.matTrail{font-style:normal;font-variant-numeric:tabular-nums;font-weight:600;font-size:12px;line-height:1;padding:4px;border-radius:99px;white-space:nowrap;flex:none;color:var(--muted)}
.points summary b.behind{opacity:.56;font-weight:500}
.seat .matLead,.seat .matTrail{margin-right:2px}
#liveFogWrap{display:flex;flex-direction:column;align-items:center;gap:6px;margin:6px 0 4px;width:100%}
#liveFogWrap[hidden]{display:none!important}
#liveFogPick{width:min(100%,440px)}
#liveFogPick button,#reviewFog button{font-size:13px;padding:7px 4px;color:var(--ink);border-color:var(--line);background:transparent;transition:background .12s ease,color .12s ease,transform .12s ease}
#liveFogPick button[aria-pressed=true],#reviewFog button[aria-pressed=true]{background:#303438;color:#fff;box-shadow:none;border-color:transparent}
#fogLegend,#reviewFogLegend{display:flex;gap:12px;flex-wrap:wrap;justify-content:center;font-size:12px;color:var(--muted);align-items:center}
#fogLegend[hidden],#reviewFogLegend[hidden]{display:none!important}
#fogLegend i,#reviewFogLegend i{display:inline-block;width:11px;height:11px;border-radius:3px;margin-right:4px;vertical-align:-1.5px;box-sizing:border-box}
#fogLegend .lgA,#reviewFogLegend .lgA{background:#f5be58;border:1px solid #f5c469}
#fogLegend .lgB,#reviewFogLegend .lgB{background:#4da6ff;border:1px solid #5cb0ff}
#fogLegend .lgBoth,#reviewFogLegend .lgBoth{background:transparent;border:1px solid var(--line)}
#fogLegend .lgNone,#reviewFogLegend .lgNone{background:#0d131b repeating-linear-gradient(-45deg,#ffffff22 0 2px,transparent 2px 5px);border:1px solid #596b80}
#reviewFogLegend{margin:0 0 8px}
body:not(.starting) main.splitFog{max-width:min(100%,max(320px,calc((100svh - 290px) * 2 * var(--boardRatio,1) + 20px)))!important;margin-top:8px!important}
.splitWrap{display:grid;grid-template-columns:1fr 1fr;gap:16px;width:100%;align-items:start}
.splitWrap[hidden],#board[hidden],#reviewBoard[hidden],main.splitFog #board,#viewer.splitMode #reviewBoard{display:none!important}
.splitPane{margin:0;display:flex;flex-direction:column;gap:6px;min-width:0}
.splitPane figcaption{display:flex;align-items:center;justify-content:center;gap:6px;font-size:13px;font-weight:600;color:var(--muted)}
.splitPane .spDot{width:9px;height:9px;border-radius:50%;display:inline-block;flex:none}
.splitPane .spDot.light{background:#f5be58;box-shadow:0 0 0 1px #b88425}
.splitPane .spDot.dark{background:#4da6ff;box-shadow:0 0 0 1px #256bb8}
.splitPane svg{display:block;width:100%;height:auto;border-radius:10px;background:#292d31;box-shadow:0 0 0 1px #25282b,0 0 14px #1d242433;font-family:var(--song)}
#viewer.splitMode{width:min(1060px,96vw)}
#viewer.splitMode .reviewLayout{grid-template-columns:1fr;gap:14px}
#reviewSplit .splitPane svg{width:min(100%,calc(50dvh * var(--boardRatio,1)));margin:0 auto}
@media(max-width:600px){.splitWrap{gap:8px}.splitPane figcaption{font-size:12px}}
#fogCheckPick{display:grid;grid-template-columns:1fr 1fr;gap:6px}
#fogCheckPick button{font-size:13px;padding:8px 3px}
#visionTint{pointer-events:none}
.seatClock{font-variant-numeric:tabular-nums;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:14px;font-weight:700;padding:3px 8px;border-radius:7px;background:#e3e1dc;color:#292d31;border:1px solid #292d3124;position:relative;z-index:1;flex:none;transition:background .18s ease,color .18s ease}
.seatClock.ticking{background:#b43f0c18;color:#9c3106;border-color:#b43f0c88}
.seatClock.low{background:#b3261e;color:#fff;border-color:#b3261e}
#notices #reviewEnd,#notices #again{font-weight:600;margin:6px 6px;padding:0 18px;height:44px;min-height:44px;border-radius:12px;display:inline-flex;align-items:center;justify-content:center;color:var(--ink);border:1px solid var(--line);background:transparent}
#notices #continue20{margin:6px 6px;height:44px;min-height:44px;display:inline-flex;align-items:center;justify-content:center}
#notices #reviewEnd[hidden],#notices #again[hidden],#notices #continue20[hidden]{display:none!important}
#undoBanner{margin:6px auto 0;padding:6px 10px;border-radius:99px;background:#e3e1dc;color:#292d31;border:1px solid #292d3122;display:inline-flex;align-items:center;gap:8px;flex-wrap:wrap;justify-content:center;font-size:13px;max-width:100%;animation:popIn .18s ease-out}
#undoBanner[hidden]{display:none!important}
#undoBanner button{padding:4px 11px;font-size:13px;border-radius:99px;cursor:pointer;color:#292d31;border:1px solid #292d3130;background:transparent;transition:transform .12s ease}
#undoBanner button.dark{background:#292d31;color:#fff;border-color:transparent}
#undoBanner button:active{transform:scale(.95)}
@media(prefers-color-scheme:dark){
.choices button[aria-pressed=true]{background:#e5e3de;color:#181a1d;box-shadow:none;border-color:transparent}
#liveFogPick button[aria-pressed=true],#reviewFog button[aria-pressed=true]{background:#e5e3de;color:#181a1d;box-shadow:none;border-color:transparent}
.seatClock{background:#262b30;color:#d6dce2;border-color:#414952}
.seatClock.ticking{background:#ef7a2128;color:#ffc596;border-color:#ed782f}
.seatClock.low{background:#c9332b;color:#fff;border-color:#ff7b72}
#undoBanner{background:#262c34;color:#f1f5f9;border-color:#ffffff24}
#undoBanner button{color:#f1f5f9;border-color:#ffffff30}
#undoBanner button.dark{background:#e5e3de;color:#181a1d;border-color:transparent}
}
@keyframes popIn{from{opacity:0;transform:translateY(4px)}to{opacity:1;transform:none}}
@keyframes fogFade{from{opacity:0;transform:scale(.98)}to{opacity:1;transform:none}}
@keyframes chkPulse{0%,100%{opacity:.95}50%{opacity:.55}}
.chkRing{animation:chkPulse 1.1s ease-in-out infinite}
@keyframes hbRing{0%,100%{transform:scale(.9);opacity:.42}14%{transform:scale(1.16);opacity:1}28%{transform:scale(.96);opacity:.55}42%{transform:scale(1.12);opacity:.92}68%{transform:scale(.9);opacity:.38}}
@keyframes hbVignette{0%,100%{opacity:.18}14%{opacity:.58}28%{opacity:.26}42%{opacity:.5}68%{opacity:.16}}
@keyframes hbQuake{0%,50%,100%{translate:0 0}12%{translate:-2.5px 1px}20%{translate:2.5px -1px}36%{translate:-2px -1px}44%{translate:2px 1px}}
.hbPulse{transform-box:fill-box;transform-origin:center;animation:hbRing 1.25s ease-in-out infinite}
.hbEdge{animation:hbVignette 1.25s ease-in-out infinite}
.hbKing{animation:hbQuake 1.25s ease-in-out infinite}
@media(prefers-reduced-motion:reduce){.hbPulse,.hbEdge,.hbKing{animation:none}}
`;

  // Clean up earlier v2/fog CSS overrides cleanly
  doc = replaceExact(
    doc,
    `#fogCurtain{position:absolute;inset:0;z-index:8;display:flex;align-items:center;justify-content:center;background:#0d131ad9;backdrop-filter:blur(7px);border-radius:10px;color:#edf2f7;text-align:center;padding:24px}
#fogCurtain[hidden]{display:none!important}
#fogCurtain>div{display:flex;flex-direction:column;align-items:center;gap:14px;background:#1a222c;border:1px solid #415164;border-radius:14px;padding:24px 32px;box-shadow:0 16px 40px #0008}
#fogCurtain p{margin:0;font-size:20px;font-weight:700;letter-spacing:.04em}
#curtainToken{width:28px;height:28px;border-radius:50%;background:var(--side,var(--red));border:2px solid #ffffff99;display:block}`,
    `#fogCurtain{position:absolute;inset:0;z-index:8;display:flex;align-items:center;justify-content:center;background:#0d131ad9;backdrop-filter:blur(8px);border-radius:10px;color:#edf2f7;text-align:center;padding:24px;animation:fogFade .2s ease-out}
#fogCurtain[hidden]{display:none!important}
#fogCurtain>div{display:flex;flex-direction:column;align-items:center;gap:14px}
#fogCurtain p{margin:0;font-size:21px;font-weight:700;letter-spacing:.03em}
#curtainToken{width:24px;height:24px;border-radius:50%;background:var(--side,var(--red));border:2px solid #ffffff88;display:block}`,
    `${tag} clean fogCurtain css`
  );
  doc = replaceExact(
    doc,
    `#stylePick button{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:3px;padding:10px 6px;min-height:78px;white-space:normal;text-align:center;line-height:1.25}
#stylePick button svg{width:22px;height:22px;opacity:.82;flex-shrink:0}
#stylePick button b{font-size:14px;font-weight:650}
#stylePick button small{font-size:11px;color:var(--muted);font-weight:400}
#stylePick button[aria-pressed=true] small{color:inherit;opacity:.8}`,
    `#stylePick button{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:5px;padding:10px 6px;min-height:62px;white-space:normal;text-align:center;line-height:1.2;transition:background .16s ease,border-color .16s ease,transform .12s ease}
#stylePick button:active:enabled{transform:scale(.97)}
#stylePick button svg{width:21px;height:21px;opacity:.84;flex-shrink:0}
#stylePick button b{font-size:14px;font-weight:650}`,
    `${tag} clean stylePick css`
  );
  doc = replaceExact(
    doc,
    `.seatClock{font-variant-numeric:tabular-nums;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:15px;font-weight:700;padding:4px 9px;border-radius:8px;background:#262b30;color:#d6dce2;border:1px solid #414952;margin-left:auto;position:relative;z-index:1;flex:none}`,
    `.seatClock{font-variant-numeric:tabular-nums;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:14px;font-weight:700;padding:3px 8px;border-radius:7px;background:#262b30;color:#d6dce2;border:1px solid #414952;position:relative;z-index:1;flex:none;transition:background .18s ease,color .18s ease}`,
    `${tag} seatClock css`
  );
  doc = replaceExact(
    doc,
    `#undoBanner{margin:6px auto 0;padding:8px 12px;border-radius:10px;background:#232a33;border:1px solid #4c5b6e;color:#f1f5f9;display:inline-flex;align-items:center;gap:8px;flex-wrap:wrap;justify-content:center;font-size:14px;max-width:100%}
#undoBanner[hidden]{display:none!important}
#undoBanner button{padding:5px 12px;font-size:13px;border-radius:7px;cursor:pointer}`,
    `#undoBanner{margin:6px auto 0;padding:6px 10px;border-radius:99px;background:#232a33e6;color:#f1f5f9;display:inline-flex;align-items:center;gap:8px;flex-wrap:wrap;justify-content:center;font-size:13px;max-width:100%;animation:popIn .18s ease-out}
#undoBanner[hidden]{display:none!important}
#undoBanner button{padding:4px 11px;font-size:13px;border-radius:99px;cursor:pointer;transition:transform .12s ease}
#undoBanner button:active{transform:scale(.95)}`,
    `${tag} clean undoBanner css`
  );
  doc = replaceExact(doc, '</style><body', v3Css + '</style><body', `${tag} v3 css`);

  // --- Remove decorative <small> subtitles inside #stylePick ---
  for (const sub of ['<small>标准规则</small>', '<small>推板缩圈</small>', '<small>边列下陷</small>', '<small>定时清格</small>', '<small>视野遮蔽</small>', '<small>自由调参</small>']) {
    doc = replaceExact(doc, sub, '', `${tag} strip ${sub}`);
  }

  // --- Header brand link & More menu `游戏选择` ---
  doc = replaceExact(
    doc,
    '<a href="/">挤压象棋</a>',
    `<a href="/" id="brandHome">${isChess ? '挤压国际象棋' : '挤压象棋'}</a>`,
    `${tag} brandHome`
  );
  doc = replaceExact(
    doc,
    '<div id="menuItems"><button id="libraryBtn"',
    '<div id="menuItems"><button type="button" id="homeGamesBtn">游戏选择</button><button id="libraryBtn"',
    `${tag} homeGamesBtn`
  );

  // --- SVG #visionTint layer right BEFORE #pieces (so pieces stay legible on top in Global View!) ---
  doc = replaceExact(
    doc,
    '<g id="marks"></g><g id="pieces"></g>',
    '<g id="marks"></g><g id="visionTint" pointer-events="none"></g><g id="pieces"></g>',
    `${tag} visionTint layer`
  );

  // --- Live AI-vs-AI Fog perspective switcher & Split boards ---
  const boardW = isChess ? 800 : 900;
  const boardH = isChess ? 800 : 1000;
  const sideLabel = isChess ? '白方视角' : '红方视角';
  const sideLegend = isChess ? '白独见' : '红独见';
  const legendInner = `<span><i class="lgA"></i>${sideLegend}</span><span><i class="lgB"></i>黑独见</span><span><i class="lgBoth"></i>共见</span><span><i class="lgNone"></i>盲区</span>`;
  doc = replaceExact(
    doc,
    '<div id="fogCurtain"',
    `<div id="splitBoards" class="splitWrap" data-local hidden><figure class="splitPane"><figcaption><i class="spDot light"></i><span>${sideLabel}</span></figcaption><svg id="splitA" viewBox="0 0 ${boardW} ${boardH}" aria-label="${sideLabel}"></svg></figure><figure class="splitPane"><figcaption><i class="spDot dark"></i><span>黑方视角</span></figcaption><svg id="splitB" class="turned" viewBox="0 0 ${boardW} ${boardH}" aria-label="黑方视角"></svg></figure></div><div id="fogCurtain"`,
    `${tag} splitBoards markup`
  );
  doc = replaceExact(
    doc,
    '<div id="notices">',
    `<div id="liveFogWrap" data-local hidden><div id="liveFogPick" class="choices"><button type="button" aria-pressed="true">全局视角</button><button type="button" aria-pressed="false">同时显示</button><button type="button" aria-pressed="false">${sideLabel}</button><button type="button" aria-pressed="false">黑方视角</button></div><div id="fogLegend">${legendInner}</div></div><div id="notices">`,
    `${tag} liveFogWrap markup`
  );

  // --- Replay #reviewSplit, #reviewFog 4-way switcher & #reviewFogLegend ---
  const oldReviewFog = isChess
    ? '<div id="reviewFog" class="choices" hidden><button type="button" aria-pressed="true">全景</button><button type="button" aria-pressed="false">白方视野</button><button type="button" aria-pressed="false">黑方视野</button></div>'
    : '<div id="reviewFog" class="choices" hidden><button type="button" aria-pressed="true">全景</button><button type="button" aria-pressed="false">红方视野</button><button type="button" aria-pressed="false">黑方视野</button></div>';
  doc = replaceExact(
    doc,
    `<svg id="reviewBoard" viewBox="0 0 ${boardW} ${boardH}" aria-label="回放棋盘"></svg>`,
    `<svg id="reviewBoard" viewBox="0 0 ${boardW} ${boardH}" aria-label="回放棋盘"></svg><div id="reviewSplit" class="splitWrap" hidden><figure class="splitPane"><figcaption><i class="spDot light"></i><span>${sideLabel}</span></figcaption><svg id="reviewSplitA" viewBox="0 0 ${boardW} ${boardH}" aria-label="${sideLabel}"></svg></figure><figure class="splitPane"><figcaption><i class="spDot dark"></i><span>黑方视角</span></figcaption><svg id="reviewSplitB" class="turned" viewBox="0 0 ${boardW} ${boardH}" aria-label="黑方视角"></svg></figure></div>`,
    `${tag} reviewSplit markup`
  );
  doc = replaceExact(
    doc,
    oldReviewFog,
    `<div id="reviewFog" class="choices" hidden><button type="button" aria-pressed="true">全局视角</button><button type="button" aria-pressed="false">同时显示</button><button type="button" aria-pressed="false">${sideLabel}</button><button type="button" aria-pressed="false">黑方视角</button></div><div id="reviewFogLegend" hidden>${legendInner}</div>`,
    `${tag} reviewFog markup`
  );

  // --- On-demand #fogCheckRow inside #advanced (ONLY under 自定义 -> 迷雾) ---
  doc = replaceExact(
    doc,
    '<div class="setting">间隔步数<div class="step">',
    `<div class="setting" id="fogCheckRow" hidden>将军提示<div class="choices" id="fogCheckPick"><button type="button" aria-pressed="${defFc === 0}">不提示</button><button type="button" aria-pressed="${defFc === 1}">杀气心跳</button><button type="button" aria-pressed="${defFc === 2}">攻击源</button><button type="button" aria-pressed="${defFc === 3}">攻击线路</button></div></div><div class="setting">间隔步数<div class="step">`,
    `${tag} fogCheckRow inside advanced`
  );

  // --- Add compact empirical summary in #rules dialog ---
  const statsSummary = isChess ? trainData.chess : trainData.xiangqi;
  const cm0 = statsSummary.checkModes['0'], cm1 = statsSummary.checkModes['1'], cm2 = statsSummary.checkModes['2'];
  const simNote = `<details><summary>迷雾将军提示模拟数据</summary><p>每档 60 盘自对弈（${statsSummary.validation.scorePct}% 胜率训练 AI）：不提示胜率差 ${cm0.winGapPP}pp / 16 步内暴毙 ${cm0.suddenDeathPct}%；提示攻击源 ${cm1.winGapPP}pp / ${cm1.suddenDeathPct}%；提示攻击线路 ${cm2.winGapPP}pp / ${cm2.suddenDeathPct}%。默认选用综合最均衡项。</p></details>`;
  doc = replaceExact(
    doc,
    '<button class="dark" onclick="$(\'rules\').close()">知道了</button>',
    simNote + '<button class="dark" onclick="$(\'rules\').close()">知道了</button>',
    `${tag} rules simNote`
  );

  // --- Split script ---
  const sStart = doc.indexOf('<script>') + 8;
  const sEnd = doc.lastIndexOf('</script>');
  let js = doc.slice(sStart, sEnd);

  // 1) Patch embedded AI brain FIRST
  js = patchStringLiteral(js, 'brain', (b) => patchBrainV3(b, isChess));

  // 2) Mirror getChecks + visible v3 + initial fogCheck in client script
  if (!isChess) {
    js = replaceExact(
      js,
      "function initial(n,d,c,bomb,show,seed,settings,fog=false,standard=false){\n if(standard)return {...start(5,1,false),standard:true,classic:true,freedom:0,flying:true,stale:false,show:!!show}\n if(fog)return {...start(5,1,false),fog:true,classic:true,freedom:0,flying:true,stale:false,show:false}",
      `function initial(n,d,c,bomb,show,seed,settings,fog=false,standard=false,fogCheck=${defFc}){
 if(standard)return {...start(5,1,false),standard:true,classic:true,freedom:0,flying:true,stale:false,show:!!show}
 if(fog)return {...start(5,1,false),fog:true,fogCheck:[0,1,2,3].includes(fogCheck)?fogCheck:${defFc},classic:true,freedom:0,flying:true,stale:false,show:false}`,
      'xq script initial fogCheck'
    );
  } else {
    js = replaceExact(
      js,
      "function initial(n,d,c,bomb,show,seed,settings,fog=false,standard=false){\n if(standard)return {...start(5,1,false),standard:true,classic:true,rights:15,ep:-1,stale:true,show:!!show}\n if(fog)return {...start(5,1,false),fog:true,classic:true,rights:15,ep:-1,stale:true,show:false}",
      `function initial(n,d,c,bomb,show,seed,settings,fog=false,standard=false,fogCheck=${defFc}){
 if(standard)return {...start(5,1,false),standard:true,classic:true,rights:15,ep:-1,stale:true,show:!!show}
 if(fog)return {...start(5,1,false),fog:true,fogCheck:[0,1,2,3].includes(fogCheck)?fogCheck:${defFc},classic:true,rights:15,ep:-1,stale:true,show:false}`,
      'ch script initial fogCheck'
    );
  }
  js = replaceExact(
    js,
    /function visible\(s,t\)\{[\s\S]*?\nreturn vis\}/,
    makeCheckHelpers(isChess) + '\n' + makeVisibleFnV3(isChess),
    `${tag} script visible v3`
  );

  // 3) Add liveFogView state, chromatic dualFogView(), checkOverlay(), singleSideSvg()
  const dualHelpers = `
let liveFogView=0
function dualFogView(q){
let W=${W},H=${N / W},v1=visible({...q,end:''},1),v2=visible({...q,end:''},-1)
let only1='',only2='',none='',b1='',b2=''
let addEdge=(u,v,x,y)=>{let dx=X(v)-X(u),dy=Y(v)-Y(u);if(dy<0)return 'M'+x+' '+(y+2.5)+'h100';if(dy>0)return 'M'+x+' '+(y+97.5)+'h100';if(dx<0)return 'M'+(x+2.5)+' '+y+'v100';return 'M'+(x+97.5)+' '+y+'v100'}
for(let u=0;u<${N};u++){
let x=X(u)-50,y=Y(u)-50,c=u%W,r=Math.floor(u/W),rect='M'+x+' '+y+'h100v100h-100Z'
if(v1[u]&&!v2[u])only1+=rect
else if(!v1[u]&&v2[u])only2+=rect
else if(!v1[u]&&!v2[u])none+=rect
if(v1[u]||v2[u]){
for(let [nc,nr] of [[c-1,r],[c+1,r],[c,r-1],[c,r+1]]){
if(nc<0||nc>=W||nr<0||nr>=H)continue
let v=nr*W+nc
if(v1[u]&&!v1[v])b1+=addEdge(u,v,x,y)
if(v2[u]&&!v2[v])b2+=addEdge(u,v,x,y)
}}}
let out='<g pointer-events="none">'
if(only1)out+='<path d="'+only1+'" fill="#f5be58" opacity=".28"/>'
if(only2)out+='<path d="'+only2+'" fill="#4da6ff" opacity=".28"/>'
if(none)out+='<path d="'+none+'" fill="#080c12" opacity=".78"/><path d="'+none+'" fill="url(#fogPattern)"/>'
if(b1)out+='<path d="'+b1+'" fill="none" stroke="#f5c469" stroke-width="3" stroke-linecap="square" opacity=".92"/>'
if(b2)out+='<path d="'+b2+'" fill="none" stroke="#5cb0ff" stroke-width="3" stroke-linecap="square" opacity=".92"/>'
return out+'</g>'}
function checkOverlay(q,sideView){
let fc=q.fogCheck|0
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
return out+'</g>'}
function singleSideSvg(q,sideView,pfx,includeSights){
let vis=visible({...q,end:''},sideView),m=''
if(q.last){
let [i,j]=q.last
if(i>=0&&vis[i]&&i%${W}>=q.l&&i%${W}<=q.r)m+='<circle cx="'+X(i)+'" cy="'+Y(i)+'" r="16" fill="none" stroke="#346359" stroke-width="4" opacity=".7"/>'
let dj=q.dest??j
if(q.dest!==-1&&dj>=0&&vis[dj])m+=frame(dj,includeSights?'#28755b':'#f7aa61')
}
let ps=q.b.map((p,i)=>p==='.'||!vis[i]?'':piece(p,i,false)).join('')
let fg=fogView({...q,end:''},vis)+checkOverlay({...q,end:''},sideView)
return ($('board').querySelector('defs').outerHTML+'<rect width="${boardW}" height="${boardH}" fill="url(#wood)"/>'+$('grid').innerHTML+river(q)+wallView(q,q.n-q.k%q.n)+m+ps+fg+(includeSights?sights(q):'')).replaceAll('id="','id="'+pfx).replaceAll('url(#','url(#'+pfx).replaceAll('href="#model','href="#'+pfx+'model')}
`.trim();

  js = replaceExact(
    js,
    "let fogWait=false,reviewFogSide=0",
    "let fogWait=false,reviewFogSide=0\n" + dualHelpers,
    `${tag} inject dualHelpers`
  );

  // 4) Update viewerSide() to support liveFogView in AI-vs-AI (0/2 -> 0, 1 -> 1, -1 -> -1)
  js = replaceExact(
    js,
    "if(mode===0&&practice)return 0",
    "if(mode===0&&practice)return liveFogView===2?0:liveFogView",
    `${tag} viewerSide liveFogView`
  );

  // 5) Update render() for chromatic Global View, Side-by-Side split & check overlay
  const renderCols = isChess ? 8 : 9;
  js = replaceExact(
    js,
    `let vis=s.fog&&!s.end?getVis(s):null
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
updateCurtain()`,
    `let splitFog=!!s.fog&&!s.end&&mode===0&&practice&&liveFogView===2
let globalFog=!!s.fog&&!s.end&&mode===0&&practice&&liveFogView===0
let vis=s.fog&&!s.end&&!globalFog&&!splitFog?getVis(s):null
let vsChk=s.fog&&!s.end&&!globalFog&&!splitFog?viewerSide():0
B.parentElement.classList.toggle('splitFog',splitFog)
B.toggleAttribute('hidden',splitFog)
if($('splitBoards')){$('splitBoards').hidden=!splitFog;if(splitFog){$('splitA').innerHTML=singleSideSvg(s,1,'sa-',false);$('splitB').innerHTML=singleSideSvg(s,-1,'sb-',false)}}
let hints='',marks='',pieces=''
if(!splitFog){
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
if($('visionTint'))$('visionTint').innerHTML=globalFog?dualFogView(s):''
if($('fog'))$('fog').innerHTML=(vis?fogView(s,vis):'')+(vsChk?checkOverlay(s,vsChk):'')
}
if($('liveFogWrap')){let showLF=!!s.fog&&!s.end&&mode===0&&practice;$('liveFogWrap').hidden=!showLF;if($('fogLegend'))$('fogLegend').hidden=!showLF||liveFogView!==0}
if(s.fog&&!s.end&&mode===0&&practice)B.classList.toggle('turned',liveFogView===-1)
updateCurtain()`,
    `${tag} render globalFog+splitFog+checkOverlay`
  );

  // 6) showCheck() & outcome() respect s.fogCheck
  js = replaceExact(
    js,
    "let alert=!s.fog&&!s.analysis20&&!s.end&&ready&&danger(s,s.t)",
    "let fogChk=s.fog&&(s.fogCheck|0)>=1&&(mode===0&&practice&&(liveFogView===0||liveFogView===2)?false:(id?!!s.checks?.length:viewerSide()===s.t&&danger(s,s.t)))\nlet alert=(!s.fog&&!s.analysis20&&!s.end&&ready&&danger(s,s.t))||(!s.end&&ready&&fogChk)",
    `${tag} showCheck fogCheck`
  );
  js = replaceExact(
    js,
    "else if(q.fog)return",
    "else if(q.fog){let fc=(q.fogCheck??1)|0;if(fc===1&&(id?q.checks?.length:danger(q,q.t))){cue19('bass',.38,.62,0);cue19('bass',.26,.54,.19)}else if(fc>=2&&(id?q.checks?.length:danger(q,q.t)))fx('check');return}",
    `${tag} outcome fogCheck`
  );

  // 7) Wire #brandHome, #homeGamesBtn, #liveFogPick (4 options) & #reviewFog (4 options)
  js = replaceExact(
    js,
    "if($('curtainBtn'))$('curtainBtn').onclick=()=>{fogWait=false;resumeLocalClock();draw();B.focus({preventScroll:true})}",
    `function goGamePicker(e){if(e)e.preventDefault();if(location.pathname==='/'&&!location.search&&!location.hash)location.reload();else location.href='/'}
if($('brandHome'))$('brandHome').onclick=goGamePicker
if($('homeGamesBtn'))$('homeGamesBtn').onclick=goGamePicker
if($('liveFogPick'))Array.from($('liveFogPick').children).forEach((b,i)=>b.onclick=()=>{liveFogView=[0,2,1,-1][i];Array.from($('liveFogPick').children).forEach((el,k)=>el.setAttribute('aria-pressed',String(k===i)));draw()})
if($('curtainBtn'))$('curtainBtn').onclick=()=>{fogWait=false;resumeLocalClock();draw();B.focus({preventScroll:true})}`,
    `${tag} wire brandHome+homeGamesBtn+liveFogPick`
  );
  js = replaceExact(
    js,
    "reviewFogSide=[0,1,-1][i]",
    "reviewFogSide=[0,2,1,-1][i]",
    `${tag} reviewFog 4-way click`
  );

  // 8) Upgrade Replay showAt() for Global Dual-Color View, Side-by-Side Split & checkOverlay
  js = replaceExact(
    js,
    `let rVis=viewBook?.base?.fog&&reviewFogSide?visible({...q,end:''},reviewFogSide):null
let rDest=q.dest>=0&&(!rVis||rVis[q.dest])?frame(q.dest,'#28755b'):''
$('reviewBoard').innerHTML=($('board').querySelector('defs').outerHTML+'<rect width="${boardW}" height="${boardH}" fill="url(#wood)"/>'+$('grid').innerHTML+river(q)+wallView(q,q.n-q.k%q.n)+rDest+q.b.map((p,i)=>p==='.'||rVis&&!rVis[i]?'':piece(p,i,false)).join('')+(rVis?fogView(q,rVis):'')+sights(q)).replaceAll('id="','id="re-').replaceAll('url(#','url(#re-').replaceAll('href="#model','href="#re-model')`,
    `let rSplit=!!(viewBook?.base?.fog&&reviewFogSide===2)
let rGlobal=!!(viewBook?.base?.fog&&reviewFogSide===0)
let rVis=viewBook?.base?.fog&&(reviewFogSide===1||reviewFogSide===-1)?visible({...q,end:''},reviewFogSide):null
if($('reviewFogLegend'))$('reviewFogLegend').hidden=!rGlobal
$('viewer').classList.toggle('splitMode',rSplit)
$('reviewBoard').toggleAttribute('hidden',rSplit)
if($('reviewSplit')){$('reviewSplit').hidden=!rSplit;if(rSplit){$('reviewSplitA').innerHTML=singleSideSvg(q,1,'ra-',true);$('reviewSplitB').innerHTML=singleSideSvg(q,-1,'rb-',true)}}
if(!rSplit){
if(viewBook?.base?.fog&&reviewFogSide)$('reviewBoard').classList.toggle('turned',reviewFogSide===-1)
let rDest=q.dest>=0&&(!rVis||rVis[q.dest])?frame(q.dest,'#28755b'):''
let rFog=rVis?fogView(q,rVis)+checkOverlay({...q,end:''},reviewFogSide):''
$('reviewBoard').innerHTML=($('board').querySelector('defs').outerHTML+'<rect width="${boardW}" height="${boardH}" fill="url(#wood)"/>'+$('grid').innerHTML+river(q)+wallView(q,q.n-q.k%q.n)+(rGlobal?dualFogView(q):'')+rDest+q.b.map((p,i)=>p==='.'||rVis&&!rVis[i]?'':piece(p,i,false)).join('')+rFog+sights(q)).replaceAll('id="','id="re-').replaceAll('url(#','url(#re-').replaceAll('href="#model','href="#re-model')
}`,
    `${tag} replay dualFogView+split+checkOverlay`
  );

  // 9) Clear Chess material advantage pill on seats17() and pointsView()
  js = replaceExact(
    js,
    "<b>'+((!s.fog||s.end)&&t*diff>0?'+'+t*diff:'')+'</b><time class=\"seatClock\" hidden></time>'",
    `'+((!s.fog||s.end)&&diff!==0?(western?(t*diff>0?'<em class="matLead '+(t>0?'light':'dark')+'">'+who(t)+' +'+Math.abs(diff)+'</em>':'<em class="matTrail">−'+Math.abs(diff)+'</em>'):(t*diff>0?'<b>+'+t*diff+'</b>':'')):'')+'<time class="seatClock" hidden></time>'`,
    `${tag} seats17 material pill`
  );
  if (isChess) {
    js = replaceExact(
      js,
      "let text='<b>白方 '+a+' 点</b><em>'+(a===b?'子力持平':(a>b?'白方':'黑方')+' +'+Math.abs(a-b))+'</em><b>黑方 '+b+' 点</b>'",
      "let lead=a===b?'<em>'+bi('持平','Equal')+'</em>':'<em class=\"matLead '+(a>b?'light':'dark')+'\">'+who(a>b?1:-1)+' +'+Math.abs(a-b)+'</em>'\nlet text='<b class=\"'+(a<b?'behind':'')+'\">'+bi('白方 ','White ')+a+'</b>'+lead+'<b class=\"'+(b<a?'behind':'')+'\">'+bi('黑方 ','Black ')+b+'</b>'",
      'ch pointsView lead pill'
    );
  }

  // 10) Add fogCheckPick to choice, chooseSetting (only under 自定义->迷雾), form onsubmit (preset enforces defFc), again
  js = replaceExact(
    js,
    "timePick:0,incPick:0}",
    `timePick:0,incPick:0,fogCheckPick:${defFc}}`,
    `${tag} choice fogCheckPick`
  );
  js = replaceExact(
    js,
    "$('incRow').hidden=choice.timePick===0",
    "$('incRow').hidden=choice.timePick===0\n$('fogCheckRow').hidden=!(custom&&kind===4)",
    `${tag} chooseSetting fogCheckRow`
  );
  js = replaceExact(
    js,
    isChess
      ? "['仅可见己方棋子及可到达的位置。无将军提示，吃掉对方国王即胜。','See only your pieces and legal moves. No check alerts; capture the enemy king to win.']"
      : "['仅可见己方棋子及可到达的位置。无将军提示，吃掉对方将帅即胜。','See only your pieces and legal moves. No check alerts; capture the enemy general to win.']",
    isChess
      ? "['仅见己方视野，将军提示进攻线路，吃王即胜。','Own vision only. Check shows attack line; capture king to win.']"
      : "['仅见己方视野，将军提示进攻线路，吃将即胜。','Own vision only. Check shows attack line; capture general to win.']",
    `${tag} chooseSetting fog desc`
  );
  js = replaceExact(
    js,
    "bombSettings(),fog,std)",
    `bombSettings(),fog,std,custom?choice.fogCheckPick:${defFc})`,
    `${tag} onsubmit initial fogCheck`
  );
  js = replaceExact(
    js,
    "fog:!!s.fog,standard:!!s.standard,time:clockSpec.time",
    `fog:!!s.fog,fogCheck:custom?choice.fogCheckPick:${defFc},standard:!!s.standard,time:clockSpec.time`,
    `${tag} onsubmit sync fogCheck`
  );
  js = replaceExact(
    js,
    "s.zone,!!s.fog,!!s.standard),shuffle:",
    "s.zone,!!s.fog,!!s.standard,s.fogCheck??choice.fogCheckPick),shuffle:",
    `${tag} again fogCheck`
  );
  js = replaceExact(
    js,
    "liveFogView=0",
    "liveFogView=0",
    `${tag} verify liveFogView`
  );
  js = replaceExact(
    js,
    "fogWait=false;undoReq=null;undoToast=null;clockSpec=",
    "fogWait=false;liveFogView=0;if($('liveFogPick'))Array.from($('liveFogPick').children).forEach((el,k)=>el.setAttribute('aria-pressed',String(k===0)));undoReq=null;undoToast=null;clockSpec=",
    `${tag} onsubmit reset liveFogView`
  );

  // 11) Post-game 复盘 button + fix explore20() keeping exact game mode (Fog stays Fog, clear timeout/clock, preserve ?game=cn)
  js = replaceExact(
    js,
    "$('again').insertAdjacentHTML('beforebegin','<button data-local hidden id=\"continue20\"></button>');$('continue20').onclick=explore20",
    "$('again').insertAdjacentHTML('beforebegin','<button type=\"button\" data-local hidden id=\"reviewEnd\"></button><button data-local hidden id=\"continue20\"></button>');$('reviewEnd').onclick=()=>{if(book)openReview(book)};$('continue20').onclick=explore20",
    `${tag} mount17 reviewEnd`
  );
  js = replaceExact(
    js,
    "function result20(){\n if(!$('continue20'))return",
    "function result20(){\n if($('reviewEnd')){$('reviewEnd').hidden=!s.end||!book;say($('reviewEnd'),bi('复盘','Review'))}\n if(!$('continue20'))return",
    `${tag} result20 reviewEnd`
  );
  js = replaceExact(
    js,
    ` let position={...s,b:s.b.slice(),end:'',resigned:0,fog:false,analysis20:true,ignoreDraw:true,flip20:turned,show:false}
 delete position.chain
 if(!moves(position,true).length){
  for(let i=frames.length-2;i>=0;i--){
   let alt={...frames[i],end:'',analysis20:true,ignoreDraw:true,flip20:turned,show:false}
   if(moves(alt,true).length){position=alt;break}
  }
 }
 if(!moves(position,true).length)return
 epoch++;clearTimeout(timer);cancelMotion();clearProof();clearEvent()
 id='';history.replaceState(null,'',location.pathname)
 ready=true;expired=false;busy=false;disconnected=false;awaitingSeat=false
 mode=1;me=1;practice=false;paused=false;sel=-1;cursor=-1;future=[];stack=[]
 s=position;resetBook();book.branchOf=original;book.black=turned
 draw();B.focus({preventScroll:true})`,
    ` let position={...s,b:s.b.slice(),end:'',resigned:0,timeout:0,analysis20:true,ignoreDraw:true,flip20:turned,show:false}
 delete position.chain
 if(!moves(position,true).length){
  for(let i=frames.length-2;i>=0;i--){
   let alt={...frames[i],b:frames[i].b.slice(),end:'',resigned:0,timeout:0,analysis20:true,ignoreDraw:true,flip20:turned,show:false}
   if(moves(alt,true).length){position=alt;break}
  }
 }
 if(!moves(position,true).length)return
 epoch++;clearTimeout(timer);if(clockTimer){clearInterval(clockTimer);clockTimer=null}clock=null;clockTimeoutReq=false;cancelMotion();clearProof();clearEvent()
 if(id){id='';history.replaceState(null,'',location.pathname+(location.search.includes('game=cn')?'?game=cn':''))}
 ready=true;expired=false;busy=false;disconnected=false;awaitingSeat=false
 fogWait=false;liveFogView=0;undoReq=null;undoToast=null
 mode=1;me=1;practice=false;paused=false;sel=-1;cursor=-1;future=[];stack=[]
 s=position;resetBook();book.branchOf=original;book.black=turned
 paintClocks();draw();B.focus({preventScroll:true})`,
    `${tag} explore20 preserve mode`
  );
  js = js.replaceAll(
    "if(mode===1&&!id&&q.k>0){fogWait=true;pauseLocalClock()}",
    "if(mode===1&&!id&&!q.analysis20&&q.k>0){fogWait=true;pauseLocalClock()}"
  );
  js = js.replaceAll(
    "if(mode===1&&!id&&q.fog&&!q.end&&q.k>0){fogWait=true;pauseLocalClock()}",
    "if(mode===1&&!id&&q.fog&&!q.end&&!q.analysis20&&q.k>0){fogWait=true;pauseLocalClock()}"
  );

  // 12) Tighten user-facing copy (cut filler)
  js = replaceExact(
    js,
    "$('curtainTitle').textContent=s.t>0?(western?bi('请交给白方','Pass to White'):bi('请交给红方','Pass to Red')):bi('请交给黑方','Pass to Black')",
    "$('curtainTitle').textContent=s.t>0?(western?bi('轮到白方','White\\'s turn'):bi('轮到红方','Red\\'s turn')):bi('轮到黑方','Black\\'s turn')",
    `${tag} curtain title copy`
  );
  js = replaceExact(
    js,
    "bi('点击查看视野','Reveal view')",
    "bi('查看棋盘','Reveal')",
    `${tag} curtain btn copy`
  );
  js = replaceExact(
    js,
    "bi('已发送悔棋请求，等待对方同意…','Takeback requested, waiting…')",
    "bi('等待对方同意悔棋','Waiting for reply')",
    `${tag} undo wait copy`
  );
  js = replaceExact(
    js,
    "bi('对方请求悔棋','Opponent requests takeback')",
    "bi('对方请求悔棋','Takeback request')",
    `${tag} undo incoming copy`
  );
  js = replaceExact(
    js,
    "bi('已同意悔棋','Takeback accepted')",
    "bi('已悔棋','Taken back')",
    `${tag} undo accepted copy`
  );
  js = replaceExact(
    js,
    "bi('对方拒绝了悔棋','Takeback declined')",
    "bi('对方已拒绝','Declined')",
    `${tag} undo declined copy`
  );
  js = replaceExact(
    js,
    "bi('迷雾对局进行中 · 终局后揭晓','Fog game in progress · Revealed at game over')",
    "bi('迷雾对局中，终局揭晓','Hidden until game over')",
    `${tag} updateClock fog spec copy`
  );
  js = replaceExact(
    js,
    "bi('迷雾模式 · 吃王获胜','Fog of War · Capture the king')",
    "bi('迷雾 · 吃王即胜','Fog · Capture the king')",
    `${tag} updateClock fog king copy`
  );
  js = replaceExact(
    js,
    "bi('迷雾模式 · 吃将获胜','Fog of War · Capture the general')",
    "bi('迷雾 · 吃将即胜','Fog · Capture the general')",
    `${tag} updateClock fog gen copy`
  );
  js = replaceExact(
    js,
    "bi('国际标准 · 易位/过路兵/逼和','Standard chess · Castling, en passant & stalemate')",
    "bi('标准规则 · 须解将','Standard · Resolve check')",
    `${tag} updateClock std chess copy`
  );
  js = replaceExact(
    js,
    "bi('传统规则 · 须应将与禁照面','Classic rules · Check & no facing generals')",
    "bi('传统规则 · 须应将','Classic · Resolve check')",
    `${tag} updateClock std xq copy`
  );
  js = replaceExact(
    js,
    "if(s.fog&&!ended)$('info').textContent=id&&!me?'迷雾对局进行中 · 终局后揭晓':(western?'迷雾模式 · 吃王获胜':'迷雾模式 · 吃将获胜')",
    "if(s.fog&&!ended)$('info').textContent=id&&!me?'迷雾对局中，终局揭晓':(western?'迷雾 · 吃王即胜':'迷雾 · 吃将即胜')",
    `${tag} panel info fog copy`
  );
  js = replaceExact(
    js,
    "if(s.standard&&!ended)$('info').textContent=western?'国际标准 · 易位/过路兵/逼和':'传统规则 · 须应将与禁照面'",
    "if(s.standard&&!ended)$('info').textContent=western?'标准规则 · 须解将':'传统规则 · 须应将'",
    `${tag} panel info std copy`
  );

  // Dictionary entries for v3
  const v3Dict = [
    '游戏选择|Choose game',
    '持平|Equal',
    '全局视角|Global',
    '复盘|Review',
    '同时显示|Split',
    '红方视角|Red view',
    '白方视角|White view',
    '黑方视角|Black view',
    '红独见|Red only',
    '白独见|White only',
    '黑独见|Black only',
    '共见|Both',
    '盲区|Blind',
    '红视距|Red sight',
    '白视距|White sight',
    '黑视距|Black sight',
    '将军提示|Check hint',
    '不提示|Off',
    '杀气心跳|Heartbeat',
    '杀气逼近|Danger sensed',
    '提示攻击源|Attacker',
    '攻击源|Attacker',
    '提示攻击线路|Attack line',
    '攻击线路|Attack line',
    '轮到红方|Red\'s turn',
    '轮到白方|White\'s turn',
    '轮到黑方|Black\'s turn',
    '查看棋盘|Reveal',
    '迷雾 · 吃将即胜|Fog · Capture the general',
    '迷雾 · 吃王即胜|Fog · Capture the king',
    '迷雾对局中，终局揭晓|Hidden until game over',
    '传统规则 · 须应将|Classic · Resolve check',
    '标准规则 · 须解将|Standard · Resolve check',
    '等待对方同意悔棋|Waiting for reply',
    '已悔棋|Taken back',
    '对方已拒绝|Declined',
    '迷雾将军提示模拟数据|Fog check-hint simulation',
  ].join('\n');
  js = replaceExact(js, 'const dict=`', 'const dict=`' + v3Dict + '\n', `${tag} dict v3`);

  doc = doc.slice(0, sStart) + js + doc.slice(sEnd);
  fs.writeFileSync(path.join(root, 'src', fileName), doc, 'utf8');
  console.log('Patched v3 src/' + fileName);
}

patchHtmlV3('xiangqi.html', false);
patchHtmlV3('chess.html', true);

import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();

function replaceExact(src, target, replacement, label) {
  const count = src.split(target).length - 1;
  if (count !== 1) {
    throw new Error(`[${label}] Expected 1 match for target, found ${count}:\n${target.slice(0, 220)}`);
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

const clockHelpersSrc = `
function replaySeq(base,seq){
let cur={...base,b:base.b.slice()}
for(let code of seq){
let next=play(cur,Math.floor((code%8100)/90),code%90,'qrbn'[Math.floor(code/8100)])
if(!next)break
cur=next
}
return finish(cur)}
function settleClock(r,now){
if(!r.clock||!r.clock.base||r.s.end||!r.red||!r.black)return
if(!r.clock.since){r.clock.since=now;r.clock.active=r.s.t;return}
let idx=r.s.t===1?0:1,elapsed=Math.max(0,now-r.clock.since),rem=Math.max(0,r.clock.ms[idx]-elapsed)
if(rem<=0){
r.clock.ms[idx]=0;r.clock.since=0;r.clock.active=0;r.undoReq=null
r.s={...r.s,timeout:r.s.t,end:r.s.t===1?'黑方胜':(r.s.b.length===90?'红方胜':'白方胜')}
}}
`.trim();

// ---------- 1. Patch src/server-core.mjs ----------
{
  const serverPath = path.join(root, 'src', 'server-core.mjs');
  const full = fs.readFileSync(serverPath, 'utf8');
  const westMarker = 'const westRoom=(()=>{';
  const wIdx = full.indexOf(westMarker);
  let sx = full.slice(0, wIdx);
  let sw = full.slice(wIdx);

  // --- Xiangqi server ---
  sx = replaceExact(
    sx,
    "if(s.end||!Number.isInteger(i)||!Number.isInteger(j)||side(s.b[i])!==s.t||!can(s,i,j))return\n\nlet b=s.b.slice(),q={...s,b,t:-s.t,k:s.k+1,last:[i,j],dest:j,took:side(s.b[j])},d=s.d\nb[j]=b[i];b[i]='.'\nif(s.bomb){",
    "if(s.end||!Number.isInteger(i)||!Number.isInteger(j)||side(s.b[i])!==s.t||!can(s,i,j))return\nif(s.standard&&!s.analysis20&&s.b[j].toLowerCase()==='k')return\nlet b=s.b.slice(),q={...s,b,t:-s.t,k:s.k+1,last:[i,j],dest:j,took:side(s.b[j])},d=s.d\nb[j]=b[i];b[i]='.'\nif(s.standard&&!s.analysis20&&danger(q,s.t))return\nif(s.bomb){",
    'server xq play standard'
  );
  sx = replaceExact(
    sx,
    "}else if(!s.fog&&q.k%s.n===0&&q.l<q.r){",
    "}else if(!s.fog&&!s.standard&&q.k%s.n===0&&q.l<q.r){",
    'server xq play skip push standard'
  );
  sx = replaceExact(
    sx,
    "function finish(s){if(s.resigned)return s;",
    "function finish(s){if(s.resigned||s.timeout)return s;",
    'server xq finish timeout'
  );
  sx = replaceExact(
    sx,
    "function initial(n,d,c,bomb,show,seed,settings,fog=false){\n if(fog)return {...start(5,1,false),fog:true,classic:true,freedom:0,flying:true,stale:false,show:false}",
    "function initial(n,d,c,bomb,show,seed,settings,fog=false,standard=false){\n if(standard)return {...start(5,1,false),standard:true,classic:true,freedom:0,flying:true,stale:false,show:!!show}\n if(fog)return {...start(5,1,false),fog:true,classic:true,freedom:0,flying:true,stale:false,show:false}",
    'server xq initial standard'
  );
  sx = replaceExact(
    sx,
    "function room(r,o){",
    clockHelpersSrc + "\nfunction room(r,o){",
    'server xq clock helpers'
  );
  sx = replaceExact(
    sx,
    "r={[black?'black':'red']:key,s:initial(n,d,!!c,!!o.bomb,o.show===true,Math.floor(Math.random()*4294967296),o.zone,o.fog===true)};if(!r.s.bomb&&!r.s.fog)r.s.stale=o.stale===true;if(!r.s.bomb&&!r.s.fog&&o.shuffle===true){r.s.shuffle=true;r.s.flow=Math.floor(Math.random()*4294967296)}\n}",
    "let tBase=[0,180,300,600,900,1800].includes(o.time)?o.time*1000:0\nlet tInc=tBase&&[0,3,5,10].includes(o.inc)?o.inc*1000:0\nr={[black?'black':'red']:key,s:initial(n,d,!!c,!!o.bomb,o.show===true,Math.floor(Math.random()*4294967296),o.zone,o.fog===true,o.standard===true)};if(!r.s.bomb&&!r.s.fog&&!r.s.standard)r.s.stale=o.stale===true;if(!r.s.bomb&&!r.s.fog&&!r.s.standard&&o.shuffle===true){r.s.shuffle=true;r.s.flow=Math.floor(Math.random()*4294967296)}\nif(tBase>0)r.clock={base:tBase,inc:tInc,ms:[tBase,tBase],since:0,active:0}\n}",
    'server xq room init'
  );
  sx = replaceExact(
    sx,
    "if(r.s.end&&!r.s.resigned)finish(r.s);if(!r.history)r.history={base:r.s,seq:[]}\nif(!r.red&&r.black!==key)r.red=key\nif(!r.black&&r.red!==key)r.black=key\nlet t=r.red===key?1:r.black===key?-1:0\nif(t&&o.dispute===true&&r.s.l===r.s.r)r.s.ignoreDraw=true\nif(t&&r.red&&r.black&&o.resign===true&&!r.s.end)r.s={...r.s,resigned:t,end:t===1?'黑方胜':r.s.b.length===90?'红方胜':'白方胜'}\nelse if(!r.s.end&&t===r.s.t&&r.red&&r.black&&k===r.s.k){\nlet next=play(r.s,i,j,o.promotion);if(next){r.s=finish(next);r.history.seq.push(i*90+j+(next.promote||0)*8100)}}",
    `let now=Date.now()
if(r.s.end&&!r.s.resigned&&!r.s.timeout)finish(r.s);if(!r.history)r.history={base:r.s,seq:[]}
if(!r.red&&r.black!==key)r.red=key
if(!r.black&&r.red!==key)r.black=key
let t=r.red===key?1:r.black===key?-1:0
settleClock(r,now)
if(t&&o.dispute===true&&r.s.l===r.s.r)r.s.ignoreDraw=true
if(t&&r.red&&r.black&&o.resign===true&&!r.s.end){if(r.clock){r.clock.since=0;r.clock.active=0}r.undoReq=null;r.s={...r.s,resigned:t,end:t===1?'黑方胜':r.s.b.length===90?'红方胜':'白方胜'}}
else if(t&&r.red&&r.black&&!r.s.end&&typeof o.undo==='string'){
if(o.undo==='ask'&&!r.undoReq){let cnt=r.s.t===t?2:1;if(r.history.seq.length>=cnt)r.undoReq={by:t,k:r.s.k,count:cnt}}
else if(o.undo==='cancel'&&r.undoReq?.by===t)r.undoReq=null
else if(o.undo==='reject'&&r.undoReq?.by===-t){r.undoReq=null;r.undoNote={type:'rejected',by:t,id:now}}
else if(o.undo==='accept'&&r.undoReq?.by===-t){
if(r.clock&&r.clock.base>0&&r.clock.since){let ai=r.s.t===1?0:1;r.clock.ms[ai]=Math.max(0,r.clock.ms[ai]-Math.max(0,now-r.clock.since))}
r.history.seq.length=Math.max(0,r.history.seq.length-r.undoReq.count)
r.s=replaySeq(r.history.base,r.history.seq)
if(r.clock&&r.clock.base>0){r.clock.since=now;r.clock.active=r.s.t}
r.undoReq=null;r.undoNote={type:'accepted',k:r.s.k,id:now}
}}
else if(!r.s.end&&t===r.s.t&&r.red&&r.black&&k===r.s.k){
let next=play(r.s,i,j,o.promotion);if(next){
let moverIdx=r.s.t===1?0:1
next=finish(next)
if(r.clock&&r.clock.base>0){
let elapsed=r.clock.since?Math.max(0,now-r.clock.since):0
r.clock.ms[moverIdx]=Math.max(0,r.clock.ms[moverIdx]-elapsed)+(next.end?0:r.clock.inc)
r.clock.since=next.end?0:now;r.clock.active=next.end?0:next.t
}
r.undoReq=null;r.s=next;r.history.seq.push(i*90+j+(next.promote||0)*8100)}}`,
    'server xq room logic'
  );
  sx = replaceExact(
    sx,
    "if(r.s.fog&&!r.s.end)return [r,{s:maskState(r.s,t),t,chat:t?r.chat||[]:[],ready:!!(r.red&&r.black),history:null}]\nreturn [r,{s:r.s,t,chat:t?r.chat||[]:[],ready:!!(r.red&&r.black),history:r.history}]}",
    "let extra={undoReq:t?r.undoReq||null:null,undoNote:t?r.undoNote||null:null,clock:r.clock?{...r.clock,now}:null}\nif(r.s.fog&&!r.s.end)return [r,{s:maskState(r.s,t),t,chat:t?r.chat||[]:[],ready:!!(r.red&&r.black),history:null,...extra}]\nreturn [r,{s:r.s,t,chat:t?r.chat||[]:[],ready:!!(r.red&&r.black),history:r.history,...extra}]}",
    'server xq room return'
  );

  // --- Chess server ---
  sw = replaceExact(
    sw,
    "b[j]=b[i];b[i]='.'\nif(b[j]==='P'&&j<8||b[j]==='p'&&j>=56){\n let idx=s.classic?['q','r','b','n'].indexOf(promote):0\n if(idx<0)return\n q.promote=idx;b[j]=s.t===1?'QRBN'[idx]:'qrbn'[idx]\n}\nif(s.bomb){",
    "b[j]=b[i];b[i]='.'\nif(b[j]==='P'&&j<8||b[j]==='p'&&j>=56){\n let idx=s.classic?['q','r','b','n'].indexOf(promote):0\n if(idx<0)return\n q.promote=idx;b[j]=s.t===1?'QRBN'[idx]:'qrbn'[idx]\n}\nif(s.standard&&!s.analysis20&&danger(q,s.t))return\nif(s.bomb){",
    'server ch play standard'
  );
  sw = replaceExact(
    sw,
    "}else if(!s.fog&&q.k%s.n===0&&q.l<q.r){",
    "}else if(!s.fog&&!s.standard&&q.k%s.n===0&&q.l<q.r){",
    'server ch play skip push standard'
  );
  sw = replaceExact(
    sw,
    "function finish(s){if(s.resigned)return s;",
    "function finish(s){if(s.resigned||s.timeout)return s;",
    'server ch finish timeout'
  );
  sw = replaceExact(
    sw,
    "function initial(n,d,c,bomb,show,seed,settings,fog=false){\n if(fog)return {...start(5,1,false),fog:true,classic:true,rights:15,ep:-1,stale:true,show:false}",
    "function initial(n,d,c,bomb,show,seed,settings,fog=false,standard=false){\n if(standard)return {...start(5,1,false),standard:true,classic:true,rights:15,ep:-1,stale:true,show:!!show}\n if(fog)return {...start(5,1,false),fog:true,classic:true,rights:15,ep:-1,stale:true,show:false}",
    'server ch initial standard'
  );
  sw = replaceExact(
    sw,
    "function room(r,o){",
    clockHelpersSrc + "\nfunction room(r,o){",
    'server ch clock helpers'
  );
  sw = replaceExact(
    sw,
    "r={[black?'black':'red']:key,s:initial(n,d,!!c,!!o.bomb,o.show===true,Math.floor(Math.random()*4294967296),o.zone,o.fog===true)};if(!r.s.bomb&&!r.s.fog)r.s.stale=o.stale===true;if(!r.s.bomb&&!r.s.fog&&o.shuffle===true){r.s.shuffle=true;r.s.flow=Math.floor(Math.random()*4294967296)}\n}",
    "let tBase=[0,180,300,600,900,1800].includes(o.time)?o.time*1000:0\nlet tInc=tBase&&[0,3,5,10].includes(o.inc)?o.inc*1000:0\nr={[black?'black':'red']:key,s:initial(n,d,!!c,!!o.bomb,o.show===true,Math.floor(Math.random()*4294967296),o.zone,o.fog===true,o.standard===true)};if(!r.s.bomb&&!r.s.fog&&!r.s.standard)r.s.stale=o.stale===true;if(!r.s.bomb&&!r.s.fog&&!r.s.standard&&o.shuffle===true){r.s.shuffle=true;r.s.flow=Math.floor(Math.random()*4294967296)}\nif(tBase>0)r.clock={base:tBase,inc:tInc,ms:[tBase,tBase],since:0,active:0}\n}",
    'server ch room init'
  );
  sw = replaceExact(
    sw,
    "if(r.s.end&&!r.s.resigned)finish(r.s);if(!r.history)r.history={base:r.s,seq:[]}\nif(!r.red&&r.black!==key)r.red=key\nif(!r.black&&r.red!==key)r.black=key\nlet t=r.red===key?1:r.black===key?-1:0\nif(t&&o.dispute===true&&r.s.l===r.s.r)r.s.ignoreDraw=true\nif(t&&r.red&&r.black&&o.resign===true&&!r.s.end)r.s={...r.s,resigned:t,end:t===1?'黑方胜':r.s.b.length===90?'红方胜':'白方胜'}\nelse if(!r.s.end&&t===r.s.t&&r.red&&r.black&&k===r.s.k){\nlet next=play(r.s,i,j,o.promotion);if(next){r.s=finish(next);r.history.seq.push(i*90+j+(next.promote||0)*8100)}}",
    `let now=Date.now()
if(r.s.end&&!r.s.resigned&&!r.s.timeout)finish(r.s);if(!r.history)r.history={base:r.s,seq:[]}
if(!r.red&&r.black!==key)r.red=key
if(!r.black&&r.red!==key)r.black=key
let t=r.red===key?1:r.black===key?-1:0
settleClock(r,now)
if(t&&o.dispute===true&&r.s.l===r.s.r)r.s.ignoreDraw=true
if(t&&r.red&&r.black&&o.resign===true&&!r.s.end){if(r.clock){r.clock.since=0;r.clock.active=0}r.undoReq=null;r.s={...r.s,resigned:t,end:t===1?'黑方胜':r.s.b.length===90?'红方胜':'白方胜'}}
else if(t&&r.red&&r.black&&!r.s.end&&typeof o.undo==='string'){
if(o.undo==='ask'&&!r.undoReq){let cnt=r.s.t===t?2:1;if(r.history.seq.length>=cnt)r.undoReq={by:t,k:r.s.k,count:cnt}}
else if(o.undo==='cancel'&&r.undoReq?.by===t)r.undoReq=null
else if(o.undo==='reject'&&r.undoReq?.by===-t){r.undoReq=null;r.undoNote={type:'rejected',by:t,id:now}}
else if(o.undo==='accept'&&r.undoReq?.by===-t){
if(r.clock&&r.clock.base>0&&r.clock.since){let ai=r.s.t===1?0:1;r.clock.ms[ai]=Math.max(0,r.clock.ms[ai]-Math.max(0,now-r.clock.since))}
r.history.seq.length=Math.max(0,r.history.seq.length-r.undoReq.count)
r.s=replaySeq(r.history.base,r.history.seq)
if(r.clock&&r.clock.base>0){r.clock.since=now;r.clock.active=r.s.t}
r.undoReq=null;r.undoNote={type:'accepted',k:r.s.k,id:now}
}}
else if(!r.s.end&&t===r.s.t&&r.red&&r.black&&k===r.s.k){
let next=play(r.s,i,j,o.promotion);if(next){
let moverIdx=r.s.t===1?0:1
next=finish(next)
if(r.clock&&r.clock.base>0){
let elapsed=r.clock.since?Math.max(0,now-r.clock.since):0
r.clock.ms[moverIdx]=Math.max(0,r.clock.ms[moverIdx]-elapsed)+(next.end?0:r.clock.inc)
r.clock.since=next.end?0:now;r.clock.active=next.end?0:next.t
}
r.undoReq=null;r.s=next;r.history.seq.push(i*90+j+(next.promote||0)*8100)}}`,
    'server ch room logic'
  );
  sw = replaceExact(
    sw,
    "if(r.s.fog&&!r.s.end)return [r,{s:maskState(r.s,t),t,chat:t?r.chat||[]:[],ready:!!(r.red&&r.black),history:null}]\nreturn [r,{s:r.s,t,chat:t?r.chat||[]:[],ready:!!(r.red&&r.black),history:r.history}]}",
    "let extra={undoReq:t?r.undoReq||null:null,undoNote:t?r.undoNote||null:null,clock:r.clock?{...r.clock,now}:null}\nif(r.s.fog&&!r.s.end)return [r,{s:maskState(r.s,t),t,chat:t?r.chat||[]:[],ready:!!(r.red&&r.black),history:null,...extra}]\nreturn [r,{s:r.s,t,chat:t?r.chat||[]:[],ready:!!(r.red&&r.black),history:r.history,...extra}]}",
    'server ch room return'
  );

  fs.writeFileSync(serverPath, sx + sw, 'utf8');
  console.log('Patched v2 server-core.mjs');
}

// ---------- 2. Patch AI brain ----------
function patchBrainV2(brain, isChess) {
  if (!isChess) {
    brain = replaceExact(
      brain,
      "if(s.end||!Number.isInteger(i)||!Number.isInteger(j)||side(s.b[i])!==s.t||!can(s,i,j))return\n\nlet b=s.b.slice(),q={...s,b,t:-s.t,k:s.k+1,last:[i,j],dest:j,took:side(s.b[j])},d=s.d\nb[j]=b[i];b[i]='.'\nif(s.bomb){",
      "if(s.end||!Number.isInteger(i)||!Number.isInteger(j)||side(s.b[i])!==s.t||!can(s,i,j))return\nif(s.standard&&!s.analysis20&&s.b[j].toLowerCase()==='k')return\nlet b=s.b.slice(),q={...s,b,t:-s.t,k:s.k+1,last:[i,j],dest:j,took:side(s.b[j])},d=s.d\nb[j]=b[i];b[i]='.'\nif(s.standard&&!s.analysis20&&danger(q,s.t))return\nif(s.bomb){",
      'xq brain play standard'
    );
    brain = replaceExact(
      brain,
      "}else if(!s.fog&&q.k%s.n===0&&q.l<q.r){",
      "}else if(!s.fog&&!s.standard&&q.k%s.n===0&&q.l<q.r){",
      'xq brain skip push standard'
    );
    brain = replaceExact(
      brain,
      "function finish(s){if(s.resigned)return s;",
      "function finish(s){if(s.resigned||s.timeout)return s;",
      'xq brain finish timeout'
    );
    brain = replaceExact(
      brain,
      "function initial(n,d,c,bomb,show,seed,settings,fog=false){\n if(fog)return {...start(5,1,false),fog:true,classic:true,freedom:0,flying:true,stale:false,show:false}",
      "function initial(n,d,c,bomb,show,seed,settings,fog=false,standard=false){\n if(standard)return {...start(5,1,false),standard:true,classic:true,freedom:0,flying:true,stale:false,show:!!show}\n if(fog)return {...start(5,1,false),fog:true,classic:true,freedom:0,flying:true,stale:false,show:false}",
      'xq brain initial standard'
    );
    brain = replaceExact(
      brain,
      "(!s.bomb&&!s.fog&&s.c&&s.l<s.r?(400*(a[14]-b[14])+1600*(a[5]-b[5]))/n:0)}",
      "(!s.bomb&&!s.fog&&!s.standard&&s.c&&s.l<s.r?(400*(a[14]-b[14])+1600*(a[5]-b[5]))/n:0)}",
      'xq brain baseValue standard'
    );
    brain = replaceExact(
      brain,
      "push=!s.bomb&&!s.fog&&s.l<s.r&&(s.k+1)%s.n===0,quiet=d<=0&&!check&&!push",
      "push=!s.bomb&&!s.fog&&!s.standard&&s.l<s.r&&(s.k+1)%s.n===0,quiet=d<=0&&!check&&!push",
      'xq brain solve push standard'
    );
  } else {
    brain = replaceExact(
      brain,
      "b[j]=b[i];b[i]='.'\nif(b[j]==='P'&&j<8||b[j]==='p'&&j>=56){\n let idx=s.classic?['q','r','b','n'].indexOf(promote):0\n if(idx<0)return\n q.promote=idx;b[j]=s.t===1?'QRBN'[idx]:'qrbn'[idx]\n}\nif(s.bomb){",
      "b[j]=b[i];b[i]='.'\nif(b[j]==='P'&&j<8||b[j]==='p'&&j>=56){\n let idx=s.classic?['q','r','b','n'].indexOf(promote):0\n if(idx<0)return\n q.promote=idx;b[j]=s.t===1?'QRBN'[idx]:'qrbn'[idx]\n}\nif(s.standard&&!s.analysis20&&danger(q,s.t))return\nif(s.bomb){",
      'ch brain play standard'
    );
    brain = replaceExact(
      brain,
      "}else if(!s.fog&&q.k%s.n===0&&q.l<q.r){",
      "}else if(!s.fog&&!s.standard&&q.k%s.n===0&&q.l<q.r){",
      'ch brain skip push standard'
    );
    brain = replaceExact(
      brain,
      "function finish(s){if(s.resigned)return s;",
      "function finish(s){if(s.resigned||s.timeout)return s;",
      'ch brain finish timeout'
    );
    brain = replaceExact(
      brain,
      "function initial(n,d,c,bomb,show,seed,settings,fog=false){\n if(fog)return {...start(5,1,false),fog:true,classic:true,rights:15,ep:-1,stale:true,show:false}",
      "function initial(n,d,c,bomb,show,seed,settings,fog=false,standard=false){\n if(standard)return {...start(5,1,false),standard:true,classic:true,rights:15,ep:-1,stale:true,show:!!show}\n if(fog)return {...start(5,1,false),fog:true,classic:true,rights:15,ep:-1,stale:true,show:false}",
      'ch brain initial standard'
    );
    brain = replaceExact(
      brain,
      "if(!s.bomb&&!s.fog&&s.c&&s.l<s.r&&x===(s.d>0?s.l:s.r))v-=Math.min(1900,v*.85)/(s.n-s.k%s.n)",
      "if(!s.bomb&&!s.fog&&!s.standard&&s.c&&s.l<s.r&&x===(s.d>0?s.l:s.r))v-=Math.min(1900,v*.85)/(s.n-s.k%s.n)",
      'ch brain baseValue standard'
    );
    brain = replaceExact(
      brain,
      "let push=!s.bomb&&!s.fog&&s.l<s.r&&(s.k+1)%s.n===0",
      "let push=!s.bomb&&!s.fog&&!s.standard&&s.l<s.r&&(s.k+1)%s.n===0",
      'ch brain solve push standard'
    );
    brain = replaceExact(
      brain,
      "if(!s.fog&&((s.k+2)%s.n!==0||s.l===s.r)){",
      "if(!s.fog&&!s.standard&&((s.k+2)%s.n!==0||s.l===s.r)){",
      'ch brain safe filter standard'
    );
  }
  return brain;
}

// ---------- 3. Patch HTML files ----------
const stylePickCards = `<div class="choices" id="stylePick" role="group" aria-label="选择预设">` +
  `<button type="button" aria-pressed="false"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="4" width="16" height="16" rx="2"/><path d="M4 12h16M12 4v16"/></svg><b>常规</b><small>标准规则</small></button>` +
  `<button type="button" aria-pressed="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 4v16M8 12h10m-4-4 4 4-4 4M20 4v16"/></svg><b>挤压</b><small>推板缩圈</small></button>` +
  `<button type="button" aria-pressed="false"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 6h6v12H4zM14 6h6M14 12h6M14 18h6M7 9v6"/></svg><b>坍塌</b><small>边列下陷</small></button>` +
  `<button type="button" aria-pressed="false"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="7"/><path d="M12 2v4M12 18v4M2 12h4M18 12h4"/></svg><b>随机轰炸</b><small>定时清格</small></button>` +
  `<button type="button" aria-pressed="false"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 12s4-6 10-6 10 6 10 6-4 6-10 6-10-6-10-6Z"/><circle cx="12" cy="12" r="2.5"/><path d="M4 4l16 16"/></svg><b>迷雾</b><small>视野遮蔽</small></button>` +
  `<button type="button" aria-pressed="false"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 7h10M18 7h2M4 17h4M12 17h8M4 12h16"/><circle cx="16" cy="7" r="2"/><circle cx="10" cy="17" r="2"/></svg><b>自定义</b><small>自由调参</small></button>`;

const v2Css = `
#stylePick{display:grid;grid-auto-flow:row;grid-template-columns:repeat(3,1fr);gap:8px}
#stylePick button{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:3px;padding:10px 6px;min-height:78px;white-space:normal;text-align:center;line-height:1.25}
#stylePick button svg{width:22px;height:22px;opacity:.82;flex-shrink:0}
#stylePick button b{font-size:14px;font-weight:650}
#stylePick button small{font-size:11px;color:var(--muted);font-weight:400}
#stylePick button[aria-pressed=true] small{color:inherit;opacity:.8}
@media(max-width:420px){#stylePick{grid-template-columns:repeat(2,1fr)}#timePick{grid-auto-flow:row;grid-template-columns:repeat(3,1fr)}#kinds{grid-auto-flow:row;grid-template-columns:repeat(3,1fr)}}
#timePick button,#incPick button{font-size:13px;padding:8px 3px}
.seatClock{font-variant-numeric:tabular-nums;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:15px;font-weight:700;padding:4px 9px;border-radius:8px;background:#262b30;color:#d6dce2;border:1px solid #414952;margin-left:auto;position:relative;z-index:1;flex:none}
.seatClock.ticking{background:#ef7a2122;color:#ffb884;border-color:#ed782f}
.seatClock.low{background:#b3261e;color:#fff;border-color:#ff7b72}
#undoBanner{margin:6px auto 0;padding:8px 12px;border-radius:10px;background:#232a33;border:1px solid #4c5b6e;color:#f1f5f9;display:inline-flex;align-items:center;gap:8px;flex-wrap:wrap;justify-content:center;font-size:14px;max-width:100%}
#undoBanner[hidden]{display:none!important}
#undoBanner button{padding:5px 12px;font-size:13px;border-radius:7px;cursor:pointer}
`;

function patchHtmlV2(fileName, isChess) {
  let doc = fs.readFileSync(path.join(root, 'src', fileName), 'utf8');
  const tag = isChess ? 'chess' : 'xiangqi';

  // CSS
  doc = replaceExact(doc, '</style><body', v2Css + '</style><body', `${tag} v2 css`);

  // #stylePick 3x2 cards
  doc = replaceExact(
    doc,
    '<div class="choices" id="stylePick" role="group" aria-label="选择预设"><button type="button" aria-pressed="true">挤压</button><button type="button" aria-pressed="false">坍塌</button><button type="button" aria-pressed="false">随机轰炸</button><button type="button" aria-pressed="false">迷雾</button><button type="button" aria-pressed="false">自定义</button>',
    stylePickCards,
    `${tag} stylePick 3x2 cards`
  );

  // #kinds 5 modes
  doc = replaceExact(
    doc,
    '<div class="choices" id="kinds" role="group" aria-label="机关类型"><button type="button" aria-pressed="true">挤压</button><button type="button" aria-pressed="false">坍塌</button><button type="button" aria-pressed="false">轰炸</button><button type="button" aria-pressed="false">迷雾</button></div></div>',
    '<div class="choices" id="kinds" role="group" aria-label="机关类型"><button type="button" aria-pressed="false">常规</button><button type="button" aria-pressed="true">挤压</button><button type="button" aria-pressed="false">坍塌</button><button type="button" aria-pressed="false">轰炸</button><button type="button" aria-pressed="false">迷雾</button></div></div>',
    `${tag} kinds 5 modes`
  );

  // Time control pickers right above #seats
  const timeMarkup =
    '<div class="setting">时间限制<div class="choices" id="timePick"><button type="button" aria-pressed="true">不限</button><button type="button" aria-pressed="false">3分</button><button type="button" aria-pressed="false">5分</button><button type="button" aria-pressed="false">10分</button><button type="button" aria-pressed="false">15分</button><button type="button" aria-pressed="false">30分</button></div></div>' +
    '<div class="setting" id="incRow" hidden>每步加秒<div class="choices" id="incPick"><button type="button" aria-pressed="true">无</button><button type="button" aria-pressed="false">+3秒</button><button type="button" aria-pressed="false">+5秒</button><button type="button" aria-pressed="false">+10秒</button></div></div>';
  doc = replaceExact(
    doc,
    '<div class="setting">我执<div class="choices" id="seats">',
    timeMarkup + '<div class="setting">我执<div class="choices" id="seats">',
    `${tag} timePick markup`
  );

  // #undoBanner inside #notices
  doc = replaceExact(
    doc,
    '<div id="notices"></div>',
    '<div id="notices"><div id="undoBanner" data-local hidden></div></div>',
    `${tag} undoBanner markup`
  );

  // Rules dialog note for Standard mode
  const stdRuleNote = isChess
    ? '<p>常规模式：标准国际象棋规则，须解将，支持王车易位、吃过路兵、升变与逼和，无缩圈或轰炸机关。</p>'
    : '<p>常规模式：传统中国象棋规则，须应将、禁将帅照面，无缩圈或轰炸机关。</p>';
  doc = replaceExact(
    doc,
    '<div id="examples"></div>',
    stdRuleNote + '<div id="examples"></div>',
    `${tag} rules standard note`
  );

  // Split script
  const sStart = doc.indexOf('<script>') + 8;
  const sEnd = doc.lastIndexOf('</script>');
  let js = doc.slice(sStart, sEnd);

  // 1) Patch embedded brain FIRST
  js = patchStringLiteral(js, 'brain', (b) => patchBrainV2(b, isChess));

  // 2) Mirror Standard rules in client script
  if (!isChess) {
    js = replaceExact(
      js,
      "if(s.end||!Number.isInteger(i)||!Number.isInteger(j)||side(s.b[i])!==s.t||!can(s,i,j))return\n\nlet b=s.b.slice(),q={...s,b,t:-s.t,k:s.k+1,last:[i,j],dest:j,took:side(s.b[j])},d=s.d\nb[j]=b[i];b[i]='.'\nif(s.bomb){",
      "if(s.end||!Number.isInteger(i)||!Number.isInteger(j)||side(s.b[i])!==s.t||!can(s,i,j))return\nif(s.standard&&!s.analysis20&&s.b[j].toLowerCase()==='k')return\nlet b=s.b.slice(),q={...s,b,t:-s.t,k:s.k+1,last:[i,j],dest:j,took:side(s.b[j])},d=s.d\nb[j]=b[i];b[i]='.'\nif(s.standard&&!s.analysis20&&danger(q,s.t))return\nif(s.bomb){",
      'xq script play standard'
    );
    js = replaceExact(
      js,
      "}else if(!s.fog&&q.k%s.n===0&&q.l<q.r){",
      "}else if(!s.fog&&!s.standard&&q.k%s.n===0&&q.l<q.r){",
      'xq script skip push standard'
    );
    js = replaceExact(
      js,
      "function finish(s){if(s.resigned)return s;",
      "function finish(s){if(s.resigned||s.timeout)return s;",
      'xq script finish timeout'
    );
    js = replaceExact(
      js,
      "function initial(n,d,c,bomb,show,seed,settings,fog=false){\n if(fog)return {...start(5,1,false),fog:true,classic:true,freedom:0,flying:true,stale:false,show:false}",
      "function initial(n,d,c,bomb,show,seed,settings,fog=false,standard=false){\n if(standard)return {...start(5,1,false),standard:true,classic:true,freedom:0,flying:true,stale:false,show:!!show}\n if(fog)return {...start(5,1,false),fog:true,classic:true,freedom:0,flying:true,stale:false,show:false}",
      'xq script initial standard'
    );
  } else {
    js = replaceExact(
      js,
      "b[j]=b[i];b[i]='.'\nif(b[j]==='P'&&j<8||b[j]==='p'&&j>=56){\n let idx=s.classic?['q','r','b','n'].indexOf(promote):0\n if(idx<0)return\n q.promote=idx;b[j]=s.t===1?'QRBN'[idx]:'qrbn'[idx]\n}\nif(s.bomb){",
      "b[j]=b[i];b[i]='.'\nif(b[j]==='P'&&j<8||b[j]==='p'&&j>=56){\n let idx=s.classic?['q','r','b','n'].indexOf(promote):0\n if(idx<0)return\n q.promote=idx;b[j]=s.t===1?'QRBN'[idx]:'qrbn'[idx]\n}\nif(s.standard&&!s.analysis20&&danger(q,s.t))return\nif(s.bomb){",
      'ch script play standard'
    );
    js = replaceExact(
      js,
      "}else if(!s.fog&&q.k%s.n===0&&q.l<q.r){",
      "}else if(!s.fog&&!s.standard&&q.k%s.n===0&&q.l<q.r){",
      'ch script skip push standard'
    );
    js = replaceExact(
      js,
      "function finish(s){if(s.resigned)return s;",
      "function finish(s){if(s.resigned||s.timeout)return s;",
      'ch script finish timeout'
    );
    js = replaceExact(
      js,
      "function initial(n,d,c,bomb,show,seed,settings,fog=false){\n if(fog)return {...start(5,1,false),fog:true,classic:true,rights:15,ep:-1,stale:true,show:false}",
      "function initial(n,d,c,bomb,show,seed,settings,fog=false,standard=false){\n if(standard)return {...start(5,1,false),standard:true,classic:true,rights:15,ep:-1,stale:true,show:!!show}\n if(fog)return {...start(5,1,false),fog:true,classic:true,rights:15,ep:-1,stale:true,show:false}",
      'ch script initial standard'
    );
  }

  // 3) demo(kind) & examples() for 5 modes (0=standard,1=push,2=collapse,3=bomb,4=fog)
  js = replaceExact(
    js,
    ` if(kind===1){\n art+='<rect width="112" height="112" fill="#11151a"/>'+man(140,28,w?'n':'h')\n for(let y of [28,84])art+=\`<g transform="translate(84 \${y})"><g class="sinkDemo"><rect x="-28" y="-28" width="56" height="56" fill="\${w&&y===84?'#9ba0a2':'#41474c'}" stroke="#e87c38" stroke-width="2"/>\${man(0,0,y===28?'R':'p')}</g></g>\`\n }else if(kind===0){\n art+=man(84,28,'R','shift')+man(140,28,w?'n':'h','shift')+man(84,84,'p','shift')+'<g class="shift"><rect x="-60" width="114" height="112" fill="#242629"/><path stroke="silver" stroke-width="9" d="M-50 25H38M-50 87H38"/><rect x="32" width="23" height="112" fill="#ff7729"/><path stroke="#282829" stroke-width="8" d="M32 20l23-16M32 45l23-16M32 70l23-16M32 95l23-16M32 120l23-16"/></g>'\n }else if(kind===3){\n art=man(84,28,'R','shift')+man(196,84,w?'n':'h','fogReveal')\n art+='<rect x="224" y="0" width="112" height="112" fill="#0e141b" opacity=".85"/><g class="fogSweep"><rect x="112" y="0" width="112" height="112" fill="#0e141b" opacity=".85"/><path d="M112 0V112" stroke="#6b859e" stroke-width="3" opacity=".65"/></g>'\n }else art+=man(84,28,'R','shift')+man(252,84,'p','fall')+'<path d="M59 28a25 25 0 1 0 50 0a25 25 0 1 0-50 0M227 84a25 25 0 1 0 50 0a25 25 0 1 0-50 0" stroke="#ff7628" stroke-width="4" fill="none" stroke-dasharray="12 4" class="blast"/>'`,
    ` if(kind===0){
 art=man(84,28,'R','shift')+man(196,84,w?'n':'h')+'<path d="M112 28H190" stroke="#99f7df" stroke-width="4" stroke-dasharray="7 5" opacity=".75"/>'
 }else if(kind===2){
 art+='<rect width="112" height="112" fill="#11151a"/>'+man(140,28,w?'n':'h')
 for(let y of [28,84])art+=\`<g transform="translate(84 \${y})"><g class="sinkDemo"><rect x="-28" y="-28" width="56" height="56" fill="\${w&&y===84?'#9ba0a2':'#41474c'}" stroke="#e87c38" stroke-width="2"/>\${man(0,0,y===28?'R':'p')}</g></g>\`
 }else if(kind===1){
 art+=man(84,28,'R','shift')+man(140,28,w?'n':'h','shift')+man(84,84,'p','shift')+'<g class="shift"><rect x="-60" width="114" height="112" fill="#242629"/><path stroke="silver" stroke-width="9" d="M-50 25H38M-50 87H38"/><rect x="32" width="23" height="112" fill="#ff7729"/><path stroke="#282829" stroke-width="8" d="M32 20l23-16M32 45l23-16M32 70l23-16M32 95l23-16M32 120l23-16"/></g>'
 }else if(kind===4){
 art=man(84,28,'R','shift')+man(196,84,w?'n':'h','fogReveal')
 art+='<rect x="224" y="0" width="112" height="112" fill="#0e141b" opacity=".85"/><g class="fogSweep"><rect x="112" y="0" width="112" height="112" fill="#0e141b" opacity=".85"/><path d="M112 0V112" stroke="#6b859e" stroke-width="3" opacity=".65"/></g>'
 }else art+=man(84,28,'R','shift')+man(252,84,'p','fall')+'<path d="M59 28a25 25 0 1 0 50 0a25 25 0 1 0-50 0M227 84a25 25 0 1 0 50 0a25 25 0 1 0-50 0" stroke="#ff7628" stroke-width="4" fill="none" stroke-dasharray="12 4" class="blast"/>'`,
    `${tag} demo 0..4`
  );
  js = replaceExact(
    js,
    "['推板将相邻两子向右推一格，空格后的棋子不动','左边一列连同两枚棋子消失','一枚棋子逃出红圈，另一枚被炸掉','棋子移动后驱散迷雾，显现暗处的敌方棋子'][kind]",
    "['经典棋局，无缩圈或轰炸机关','推板将相邻两子向右推一格，空格后的棋子不动','左边一列连同两枚棋子消失','一枚棋子逃出红圈，另一枚被炸掉','棋子移动后驱散迷雾，显现暗处的敌方棋子'][kind]",
    `${tag} demo aria-label 0..4`
  );
  js = replaceExact(
    js,
    "let names=['挤压','坍塌','随机轰炸','迷雾'],desc=['碰到空位就停。整行排满时，最远的棋子被推出去。','边列消失，其他棋子留在原位。','按点可选 1×1 到 7×7，超出棋盘的部分忽略。按行可分别设置横行和竖列数。橙色区域内的棋子在倒计时结束时出局。','仅可见己方棋子及合法可走格。无将军提示，吃掉对方将王即胜。']",
    `let names=['常规','挤压','坍塌','随机轰炸','迷雾'],desc=['${isChess ? '标准国际象棋规则，须解将，支持易位、过路兵、升变与逼和。' : '传统中国象棋规则，须应将、禁将帅照面，无机关。'}','碰到空位就停。整行排满时，最远的棋子被推出去。','边列消失，其他棋子留在原位。','按点可选 1×1 到 7×7，超出棋盘的部分忽略。按行可分别设置横行和竖列数。橙色区域内的棋子在倒计时结束时出局。','仅可见己方棋子及合法可走格。无将军提示，吃掉对方将王即胜。']`,
    `${tag} examples 5 modes`
  );
  js = replaceExact(
    js,
    "$('homeDemo').innerHTML=demo(0)",
    "$('homeDemo').innerHTML=demo(1)",
    `${tag} homeDemo push`
  );

  // 4) fitBoard, wallView, warm19, render for s.standard
  js = replaceExact(
    js,
    "let w=q.b.length===90?900:800,h=w===900?1000:800,p=q.bomb||q.fog?0:118\n let lip=q.bomb||q.fog||q.c?0:q.shuffle?118:78",
    "let w=q.b.length===90?900:800,h=w===900?1000:800,p=q.bomb||q.fog||q.standard?0:118\n let lip=q.bomb||q.fog||q.standard||q.c?0:q.shuffle?118:78",
    `${tag} fitBoard standard`
  );
  js = replaceExact(
    js,
    "function wallView(q,n){\n if(q.bomb||q.fog)return ''",
    "function wallView(q,n){\n if(q.bomb||q.fog||q.standard)return ''",
    `${tag} wallView standard`
  );
  js = replaceExact(
    js,
    "if(!s.bomb&&!s.fog)warm19();",
    "if(!s.bomb&&!s.fog&&!s.standard)warm19();",
    `${tag} render warm19 standard`
  );
  js = replaceExact(
    js,
    "$('wall').innerHTML=wallView(s,n)+(!s.c&&!s.bomb&&!s.fog?badge17((s.d===1?s.l*100:(s.r+1)*100)-57*s.d,rows*100,n,s):'')\n$('river').innerHTML=river(s);if(s.c&&!s.bomb&&!s.fog&&n===1&&!s.end&&s.l<s.r)floor17(s.d>0?s.l:s.r)",
    "$('wall').innerHTML=wallView(s,n)+(!s.c&&!s.bomb&&!s.fog&&!s.standard?badge17((s.d===1?s.l*100:(s.r+1)*100)-57*s.d,rows*100,n,s):'')\n$('river').innerHTML=river(s);if(s.c&&!s.bomb&&!s.fog&&!s.standard&&n===1&&!s.end&&s.l<s.r)floor17(s.d>0?s.l:s.r)",
    `${tag} render wall standard`
  );

  // 5) Clock + Takeback client engine (injected right after fogUiHelpers)
  const v2StateHelpers = `
const TIME_OPTS=[0,180,300,600,900,1800],INC_OPTS=[0,3,5,10]
let clock=null,clockSpec={time:0,inc:0},clockSkew=0,clockTimer=null,clockTimeoutReq=false
let undoReq=null,undoNoteSeen=0,undoToast=null,undoToastTimer=null
function formatClock(ms){
let v=Math.max(0,ms)
if(v<20000){let s=(v/1000).toFixed(1);return '0:'+(v<10000?'0':'')+s}
let sec=Math.ceil(v/1000),m=Math.floor(sec/60),r=sec%60
return m+':'+(r<10?'0':'')+r
}
function clockRunning(){return !!(clock&&clock.base>0&&clock.since&&ready&&!s.end&&!drawOffer&&!paused&&!fogWait&&!expired)}
function clockRemaining(t){
if(!clock||!clock.base)return 0
let idx=t===1?0:1,v=clock.ms[idx]
if(clockRunning()&&s.t===t){
let now=id?Date.now()-clockSkew:Date.now()
v=Math.max(0,v-Math.max(0,now-clock.since))
}
return v
}
function paintClocks(){
for(let [el,t] of [[$('north'),reversed()?1:-1],[$('south'),reversed()?-1:1]]){
let node=el?.querySelector('.seatClock')
if(!node)continue
if(!clock||!clock.base){node.hidden=true;continue}
let rem=clockRemaining(t)
node.hidden=false
node.textContent=formatClock(rem)
node.classList.toggle('ticking',clockRunning()&&s.t===t)
node.classList.toggle('low',rem<20000&&!s.end)
}}
function ensureClockTimer(){
if(clockTimer)return
clockTimer=setInterval(()=>{
if(!clock||!clock.base){clearInterval(clockTimer);clockTimer=null;return}
paintClocks()
if(!clockRunning())return
let rem=clockRemaining(s.t)
if(rem<=0){
if(id){if(!clockTimeoutReq){clockTimeoutReq=true;sync({})}}
else{
let idx=s.t===1?0:1;clock.ms[idx]=0;clock.since=0;clock.active=0
cancelMotion();clearProof()
s={...s,timeout:s.t,end:s.t===1?'黑方胜':(western?'白方胜':'红方胜')}
fx('end');persist();draw()
}}
},150)
}
function initLocalClock(spec){
clockTimeoutReq=false
if(!spec||!spec.time){clock=null;return}
let b=spec.time*1000,inc=(spec.inc||0)*1000
clock={base:b,inc,ms:[b,b],since:Date.now(),active:1}
ensureClockTimer()
}
function pauseLocalClock(){
if(id||!clock||!clock.base||!clock.since)return
let idx=s.t===1?0:1
clock.ms[idx]=Math.max(0,clock.ms[idx]-Math.max(0,Date.now()-clock.since))
clock.since=0
}
function resumeLocalClock(){
if(id||!clock||!clock.base||clock.since||s.end||paused||fogWait||drawOffer)return
clock.since=Date.now();clock.active=s.t;ensureClockTimer()
}
function tickLocalMove(moverSide,ended){
if(id||!clock||!clock.base)return
let idx=moverSide===1?0:1
if(clock.since)clock.ms[idx]=Math.max(0,clock.ms[idx]-Math.max(0,Date.now()-clock.since))
if(!ended)clock.ms[idx]+=clock.inc
clock.since=ended||fogWait||paused?0:Date.now()
clock.active=ended?0:-moverSide
ensureClockTimer()
}
function showUndoToast(msg){
undoToast=msg;clearTimeout(undoToastTimer)
undoToastTimer=setTimeout(()=>{undoToast=null;renderUndoBanner()},3500)
renderUndoBanner()
}
function renderUndoBanner(){
let el=$('undoBanner');if(!el)return
if(undoReq&&id&&me&&!s.end){
el.hidden=false;el.replaceChildren()
let txt=document.createElement('span')
if(undoReq.by===me){
txt.textContent=bi('已发送悔棋请求，等待对方同意…','Takeback requested, waiting…')
let cancel=document.createElement('button');cancel.type='button';cancel.textContent=bi('取消','Cancel')
cancel.onclick=()=>sync({undo:'cancel'})
el.append(txt,cancel)
}else{
txt.textContent=bi('对方请求悔棋','Opponent requests takeback')
let yes=document.createElement('button');yes.type='button';yes.className='dark';yes.textContent=bi('同意','Accept')
yes.onclick=()=>sync({undo:'accept'})
let no=document.createElement('button');no.type='button';no.textContent=bi('拒绝','Decline')
no.onclick=()=>sync({undo:'reject'})
el.append(txt,yes,no)
}
}else if(undoToast){
el.hidden=false;el.replaceChildren()
let txt=document.createElement('span');txt.textContent=undoToast
el.append(txt)
}else{el.hidden=true;el.replaceChildren()}
if($('notices'))$('notices').classList.toggle('quiet',!(undoReq||undoToast)&&!!ready&&!s.end&&!drawOffer&&!paused&&!disconnected&&!expired)
}
`.trim();

  js = replaceExact(
    js,
    "function updateCurtain(){",
    v2StateHelpers + "\nfunction updateCurtain(){",
    `${tag} inject v2StateHelpers`
  );

  // Curtain click resumes local clock
  js = replaceExact(
    js,
    "if($('curtainBtn'))$('curtainBtn').onclick=()=>{fogWait=false;draw();B.focus({preventScroll:true})}",
    "if($('curtainBtn'))$('curtainBtn').onclick=()=>{fogWait=false;resumeLocalClock();draw();B.focus({preventScroll:true})}",
    `${tag} curtainBtn resumeLocalClock`
  );
  js = replaceExact(
    js,
    "document.addEventListener('keydown',e=>{if(fogWait&&(e.key==='Enter'||e.key===' ')&&!document.querySelector('dialog[open]')){e.preventDefault();fogWait=false;draw()}})",
    "document.addEventListener('keydown',e=>{if(fogWait&&(e.key==='Enter'||e.key===' ')&&!document.querySelector('dialog[open]')){e.preventDefault();fogWait=false;resumeLocalClock();draw()}})",
    `${tag} curtain keydown resumeLocalClock`
  );

  // Pause local clock when fogWait turns on
  js = replaceExact(
    js,
    "if(mode===1&&!id&&q.k>0)fogWait=true\noutcome(q);draw();after?.();return",
    "if(mode===1&&!id&&q.k>0){fogWait=true;pauseLocalClock()}\noutcome(q);draw();after?.();return",
    `${tag} advance hideAnim pauseLocalClock`
  );
  js = replaceExact(
    js,
    "if(mode===1&&!id&&q.fog&&!q.end&&q.k>0)fogWait=true;outcome(q)}draw();after?.();return}",
    "if(mode===1&&!id&&q.fog&&!q.end&&q.k>0){fogWait=true;pauseLocalClock()}outcome(q)}draw();after?.();return}",
    `${tag} advance reduced pauseLocalClock`
  );
  js = replaceExact(
    js,
    "if(mode===1&&!id&&q.fog&&!q.end&&q.k>0)fogWait=true;draw();after?.();return}",
    "if(mode===1&&!id&&q.fog&&!q.end&&q.k>0){fogWait=true;pauseLocalClock()}draw();after?.();return}",
    `${tag} advance nomap pauseLocalClock`
  );
  js = replaceExact(
    js,
    "if(mode===1&&!id&&q.fog&&!q.end&&q.k>0)fogWait=true;flashEvent(prev,q);",
    "if(mode===1&&!id&&q.fog&&!q.end&&q.k>0){fogWait=true;pauseLocalClock()}flashEvent(prev,q);",
    `${tag} advance complete pauseLocalClock`
  );

  // Pause/resume local clock on AI-vs-AI pause toggle
  if (js.includes("paused=!paused")) {
    js = replaceExact(
      js,
      "paused=!paused;",
      "paused=!paused;if(paused)pauseLocalClock();else resumeLocalClock();",
      `${tag} pauseGame toggle clock`
    );
  }

  // Seats clock badge & undo button state
  js = replaceExact(
    js,
    "<b>'+((!s.fog||s.end)&&t*diff>0?'+'+t*diff:'')+'</b>'",
    "<b>'+((!s.fog||s.end)&&t*diff>0?'+'+t*diff:'')+'</b><time class=\"seatClock\" hidden></time>'",
    `${tag} seats17 clock element`
  );
  js = replaceExact(
    js,
    "for(let [key,txt] of Object.entries({undo:bi('悔棋','Undo'),redo:bi('重做','Redo')",
    "paintClocks();renderUndoBanner();for(let [key,txt] of Object.entries({undo:id?bi('请求悔棋','Request takeback'):bi('悔棋','Undo'),redo:bi('重做','Redo')",
    `${tag} seats17 paintClocks + undo title`
  );

  // Keep #notices visible when undoReq/undoToast active
  js = replaceExact(
    js,
    "$('notices').classList.toggle('quiet',!!ready&&!s.end&&!drawOffer&&!paused&&!disconnected&&!expired)",
    "$('notices').classList.toggle('quiet',!(undoReq||undoToast)&&!!ready&&!s.end&&!drawOffer&&!paused&&!disconnected&&!expired)",
    `${tag} seats17 notices quiet`
  );

  // outcome() suppress alarm in s.standard
  js = replaceExact(
    js,
    "else if((q.bomb||q.l!==q.r)&&q.n-q.k%q.n===1)fx('alarm')",
    "else if(!q.standard&&(q.bomb||q.l!==q.r)&&q.n-q.k%q.n===1)fx('alarm')",
    `${tag} outcome standard`
  );

  // evaluateFile() skip in s.standard
  js = replaceExact(
    js,
    "if(s.bomb||s.fog||s.l!==s.r||s.end||!ready||disputed||s.ignoreDraw||id&&!me||moving)return",
    "if(s.bomb||s.fog||s.standard||s.l!==s.r||s.end||!ready||disputed||s.ignoreDraw||id&&!me||moving)return",
    `${tag} evaluateFile standard`
  );

  // updateClock() for s.standard
  js = replaceExact(
    js,
    "if(s.fog){say($('left'),bi('战争迷雾','Fog of War'));say($('info'),id&&!me?bi('迷雾对局进行中 · 终局后揭晓','Fog game in progress · Revealed at game over'):(western?bi('迷雾模式 · 吃王获胜','Fog of War · Capture the king'):bi('迷雾模式 · 吃将获胜','Fog of War · Capture the general')));return}",
    "if(s.fog){say($('left'),bi('战争迷雾','Fog of War'));say($('info'),id&&!me?bi('迷雾对局进行中 · 终局后揭晓','Fog game in progress · Revealed at game over'):(western?bi('迷雾模式 · 吃王获胜','Fog of War · Capture the king'):bi('迷雾模式 · 吃将获胜','Fog of War · Capture the general')));return}\n if(s.standard){say($('left'),bi('常规对局','Standard'));say($('info'),western?bi('国际标准 · 易位/过路兵/逼和','Standard chess · Castling, en passant & stalemate'):bi('传统规则 · 须应将与禁照面','Classic rules · Check & no facing generals'));return}",
    `${tag} updateClock standard`
  );

  // panel() standard & timeout & online undo button
  js = replaceExact(
    js,
    "if(s.end&&!s.resigned){finish(s);if(book&&book.result&&!s.end){book.result='';persist()}}",
    "if(s.end&&!s.resigned&&!s.timeout){finish(s);if(book&&book.result&&!s.end){book.result='';persist()}}",
    `${tag} panel finish timeout`
  );
  if (!isChess) {
    js = replaceExact(
      js,
      "$('reason').textContent=ended?(s.end==='和棋'?(s.b.includes('k')?'旧版和棋':'将帅同时出局'):!s.b.includes('k')||!s.b.includes('K')?(!s.fog&&!s.bomb&&s.l+(8-s.r)===s.k/s.n?(s.c?'边列坍塌':'被挤出棋盘'):'吃将'):'困毙 · 无棋可走'):(ready?tactic(s):'')",
      "$('reason').textContent=ended?(s.timeout?who(s.timeout)+'方超时':s.end==='和棋'?(s.b.includes('k')?'旧版和棋':'将帅同时出局'):!s.b.includes('k')||!s.b.includes('K')?(!s.fog&&!s.bomb&&!s.standard&&s.l+(8-s.r)===s.k/s.n?(s.c?'边列坍塌':'被挤出棋盘'):'吃将'):(s.standard&&danger(s,s.t)?'将死':'困毙 · 无棋可走')):(ready?tactic(s):'')",
      'xq panel reason standard+timeout'
    );
  } else {
    js = replaceExact(
      js,
      "$('reason').textContent=ended?(s.end==='和棋'?(s.b.includes('k')?'旧版和棋':'双王同时出局'):!s.b.includes('k')||!s.b.includes('K')?(!s.fog&&!s.bomb&&s.l+(7-s.r)===s.k/s.n?(s.c?'边列坍塌':'被挤出棋盘'):'吃王'):'困毙 · 无棋可走'):(ready?tactic(s):'')",
      "$('reason').textContent=ended?(s.timeout?who(s.timeout)+'方超时':s.end==='和棋'?(s.standard?'逼和 · 无棋可走':s.b.includes('k')?'旧版和棋':'双王同时出局'):!s.b.includes('k')||!s.b.includes('K')?(!s.fog&&!s.bomb&&!s.standard&&s.l+(7-s.r)===s.k/s.n?(s.c?'边列坍塌':'被挤出棋盘'):'吃王'):(s.standard&&danger(s,s.t)?'将死':'困毙 · 无棋可走')):(ready?tactic(s):'')",
      'ch panel reason standard+timeout'
    );
  }
  js = replaceExact(
    js,
    "if(s.fog&&!ended)$('left').textContent='战争迷雾'\nlet meter=$('meter')\nmeter.hidden=s.l===s.r||!!s.fog\nlet alert=!s.fog&&s.l<s.r&&n===1&&!ended&&ready",
    "if(s.fog&&!ended)$('left').textContent='战争迷雾'\nif(s.standard&&!ended)$('left').textContent='常规对局'\nlet meter=$('meter')\nmeter.hidden=s.l===s.r||!!s.fog||!!s.standard\nlet alert=!s.fog&&!s.standard&&s.l<s.r&&n===1&&!ended&&ready",
    `${tag} panel meter standard`
  );
  js = replaceExact(
    js,
    "if(s.fog&&!ended)$('info').textContent=id&&!me?'迷雾对局进行中 · 终局后揭晓':(western?'迷雾模式 · 吃王获胜':'迷雾模式 · 吃将获胜')",
    "if(s.fog&&!ended)$('info').textContent=id&&!me?'迷雾对局进行中 · 终局后揭晓':(western?'迷雾模式 · 吃王获胜':'迷雾模式 · 吃将获胜')\nif(s.standard&&!ended)$('info').textContent=western?'国际标准 · 易位/过路兵/逼和':'传统规则 · 须应将与禁照面'",
    `${tag} panel info standard`
  );
  js = replaceExact(
    js,
    "$('undo').disabled=!stack.length||!!id||moving\n$('undo').hidden=!!id",
    "$('undo').disabled=id?(!ready||ended||!me||moving||!!undoReq||s.k<(s.t===me?2:1)):(!stack.length||moving)\n$('undo').hidden=!!id&&(!me||!ready||ended)",
    `${tag} panel online undo button`
  );

  // undo() restores local clock snapshot
  js = replaceExact(
    js,
    "fogWait=false;s=prev;sel=-1;frames.length=s.k+1;book.seq.length=s.k;persist();draw()",
    "fogWait=false;if(prev.clockMs&&clock){clock.ms=prev.clockMs.slice();clock.since=paused||prev.end?0:Date.now();clock.active=prev.t;ensureClockTimer()}delete prev.clockMs;s=prev;sel=-1;frames.length=s.k+1;book.seq.length=s.k;persist();draw()",
    `${tag} undo restore local clock`
  );

  // choose() & undo.onclick & again.onclick & think() local clock tick
  js = replaceExact(
    js,
    "future=[];stack.push({...s,chain:[s]});advance(finish(q),think)",
    "let snap={...s,chain:[s]};if(clock?.base)snap.clockMs=clock.ms.slice();let fq=finish(q);tickLocalMove(s.t,!!fq.end);future=[];stack.push(snap);advance(fq,think)",
    `${tag} choose local clock tick`
  );
  js = replaceExact(
    js,
    "if(practice){future=[];stack.push({...s,chain:[s]})}",
    "if(practice){let ps={...s,chain:[s]};if(clock?.base)ps.clockMs=clock.ms.slice();future=[];stack.push(ps)}",
    `${tag} ai reply practice clock snap`
  );
  js = replaceExact(
    js,
    "if(legal)advance(finish(legal),think);else{finish(s);persist();draw()}",
    "if(legal){let fl=finish(legal);tickLocalMove(s.t,!!fl.end);advance(fl,think)}else{finish(s);persist();draw()}",
    `${tag} ai reply clock tick`
  );
  js = replaceExact(
    js,
    "$('undo').onclick=undo",
    "$('undo').onclick=()=>{if(id){if(!s.end&&me&&ready&&!undoReq&&s.k>=(s.t===me?2:1))sync({undo:'ask'});return}undo()}",
    `${tag} undo onclick online ask`
  );
  js = replaceExact(
    js,
    "fogWait=false;s={...initial(s.n,s.d,s.c,s.bomb,s.show,parseInt(random(4),16),s.zone,!!s.fog),shuffle:s.fog?false:s.shuffle,flow:parseInt(random(4),16),stale:s.fog?s.stale:s.stale};launch()",
    "fogWait=false;undoReq=null;undoToast=null;s={...initial(s.n,s.d,s.c,s.bomb,s.show,parseInt(random(4),16),s.zone,!!s.fog,!!s.standard),shuffle:s.fog||s.standard?false:s.shuffle,flow:parseInt(random(4),16),stale:s.stale};initLocalClock(clockSpec);launch()",
    `${tag} again onclick standard+clock`
  );

  // sync() handle clock, undoReq, undoNote, and rewind (out.s.k < s.k)
  js = replaceExact(
    js,
    "awaitingSeat=false;B.style.visibility='';reconcile(out);readChat17(out.chat,out.t);if(out.s.k!==s.k)sel=-1",
    `awaitingSeat=false;B.style.visibility='';reconcile(out);readChat17(out.chat,out.t);if(out.s.k!==s.k)sel=-1
if(out.clock){clock=out.clock;clockSkew=Date.now()-out.clock.now;clockTimeoutReq=false;ensureClockTimer()}else{clock=null}
let prevReq=undoReq;undoReq=out.undoReq||null
if(undoReq&&undoReq.by===-out.t&&(!prevReq||prevReq.k!==undoReq.k||prevReq.by!==undoReq.by))fx('alarm')
if(out.undoNote&&out.undoNote.id>undoNoteSeen){
undoNoteSeen=out.undoNote.id
if(out.undoNote.type==='accepted'){fx('undo');showUndoToast(bi('已同意悔棋','Takeback accepted'))}
else if(out.undoNote.type==='rejected'&&out.undoNote.by===-out.t)showUndoToast(bi('对方拒绝了悔棋','Takeback declined'))
}
let rewound=out.s.k<s.k`,
    `${tag} sync clock+undoReq`
  );
  js = replaceExact(
    js,
    "if(out.s.end!==s.end||out.s.k!==s.k||out.s.last?.join()!==s.last?.join()||out.s.vis!==s.vis||changed||data.n||out.s.n!==s.n||$('status').textContent.startsWith('连接中断')){if(moving)cancelMotion();if(firstJoin||out.s.fog&&out.s.end&&!s.end||changed&&out.s.k!==s.k){s=out.s;draw()}else advance(out.s)}",
    "if(out.s.end!==s.end||out.s.k!==s.k||out.s.last?.join()!==s.last?.join()||out.s.vis!==s.vis||changed||data.n||out.s.n!==s.n||$('status').textContent.startsWith('连接中断')){if(moving)cancelMotion();if(firstJoin||rewound||out.s.fog&&out.s.end&&!s.end||changed&&out.s.k!==s.k){s=out.s;draw()}else advance(out.s)}\nrenderUndoBanner()",
    `${tag} sync rewound+banner`
  );

  // reconcile() handle timeout & standard/fog base comparison
  js = replaceExact(
    js,
    "function reconcile(out){if(out.s.end&&!out.s.resigned)finish(out.s)",
    "function reconcile(out){if(out.s.end&&!out.s.resigned&&!out.s.timeout)finish(out.s)",
    `${tag} reconcile timeout`
  );
  js = replaceExact(
    js,
    "book.base.stale===base.stale&&book.base.show===base.show&&book.black===(out.t===-1)",
    "book.base.stale===base.stale&&book.base.show===base.show&&book.base.fog===base.fog&&book.base.standard===base.standard&&book.black===(out.t===-1)",
    `${tag} reconcile fog+standard`
  );

  // choice + chooseSetting() for 6-card stylePick (0=std,1=push,2=col,3=bomb,4=fog,5=custom) + timePick/incPick
  if (!isChess) {
    js = replaceExact(
      js,
      "let difficulty=1,choice={freedom:2,flightPick:+false,levels:1,players:0,kinds:0,directions:0,stylePick:0,seats:0,visibilityPick:0,shape:0,radius:0,training:0,stales:0}",
      "let difficulty=1,choice={freedom:2,flightPick:+false,levels:1,players:0,kinds:1,directions:0,stylePick:1,seats:0,visibilityPick:0,shape:0,radius:0,training:0,stales:0,timePick:0,incPick:0}",
      'xq choice defaults'
    );
  } else {
    js = replaceExact(
      js,
      "let difficulty=1,choice={levels:1,players:0,kinds:0,directions:0,stylePick:0,seats:0,visibilityPick:0,shape:0,radius:0,training:0,stales:1}",
      "let difficulty=1,choice={levels:1,players:0,kinds:1,directions:0,stylePick:2,seats:0,visibilityPick:0,shape:0,radius:0,training:0,stales:1,timePick:0,incPick:0}",
      'ch choice defaults'
    );
  }

  const stdHintZh = isChess
    ? '标准国际象棋规则。须解将，支持王车易位、吃过路兵、升变与逼和。'
    : '传统中国象棋规则。须应将、禁将帅照面，无缩圈或轰炸机关。';
  const stdHintEn = isChess
    ? 'Standard chess rules. Resolve check; includes castling, en passant, promotion & stalemate.'
    : 'Classic Xiangqi rules. Resolve check, no facing generals, no board hazards.';
  const fogHintZh = isChess
    ? '仅可见己方棋子及可到达的位置。无将军提示，吃掉对方国王即胜。'
    : '仅可见己方棋子及可到达的位置。无将军提示，吃掉对方将帅即胜。';
  const fogHintEn = isChess
    ? 'See only your pieces and legal moves. No check alerts; capture the enemy king to win.'
    : 'See only your pieces and legal moves. No check alerts; capture the enemy general to win.';
  const stdInterval = isChess ? "kind===2?7:5" : "kind===2?3:kind===3?5:7";

  js = replaceExact(
    js,
    `let custom=choice.stylePick===4,kind=custom?choice.kinds:choice.stylePick\n$('advanced').hidden=!custom\n$('directions').parentElement.hidden=kind===2||kind===3\n$('period').closest('.setting').hidden=kind===3\nlet practicing=custom&&choice.players===0&&choice.training===1\n$('training').parentElement.hidden=choice.players!==0\n$('levelRow').hidden=choice.players!==0||practicing\n$('seats').parentElement.hidden=choice.players===1||practicing\n$('visibilityPick').parentElement.hidden=kind===3\nlet interval=custom?'':(kind===1?`,
    `let custom=choice.stylePick===5,kind=custom?choice.kinds:choice.stylePick
$('advanced').hidden=!custom
$('directions').parentElement.hidden=kind===0||kind===3||kind===4
$('period').closest('.setting').hidden=kind===0||kind===4
$('incRow').hidden=choice.timePick===0
let practicing=custom&&choice.players===0&&choice.training===1
$('training').parentElement.hidden=choice.players!==0
$('levelRow').hidden=choice.players!==0||practicing
$('seats').parentElement.hidden=choice.players===1||practicing
$('visibilityPick').parentElement.hidden=kind===4
let interval=custom?'':(kind===2?`,
    `${tag} chooseSetting v2 part1`
  );
  // Fix interval expr for push/collapse/bomb
  js = replaceExact(
    js,
    isChess ? "let interval=custom?'':(kind===2?7:5)" : "let interval=custom?'':(kind===2?3:(custom?5:7))",
    `let interval=custom?'':(${stdInterval})`,
    `${tag} chooseSetting interval`
  );
  js = replaceExact(
    js,
    `let desc=kind===3?['${fogHintZh}','${fogHintEn}']:kind===1?['边列连同棋子一起下陷','The outer file sinks']:custom&&choice.directions===2?['随机选一侧挤压','Push from a random side']:custom&&choice.directions===1?['向左挤压一列','Push left one file']:['向右挤压一列','Push right one file']\n $('hint').dataset.local=''\n $('hint').textContent=kind===3?bi(desc[0],desc[1]):bi((interval?'每 '+interval+' 步，':'')+desc[0],desc[1]+(interval?' every '+interval+' moves':''))\n $('hint').insertAdjacentHTML('afterbegin',demo(kind));$('blastPanel').hidden=kind!==2\n$('radius').parentElement.hidden=choice.shape===1;$('lines').hidden=choice.shape===0\n$('stales').parentElement.hidden=kind===2||kind===3;document.querySelector('.lawNote').hidden=kind===2||kind===3\nif(kind===2)preview()`,
    `let desc=kind===0?['${stdHintZh}','${stdHintEn}']:kind===4?['${fogHintZh}','${fogHintEn}']:kind===2?['边列连同棋子一起下陷','The outer file sinks']:custom&&choice.directions===2?['随机选一侧挤压','Push from a random side']:custom&&choice.directions===1?['向左挤压一列','Push left one file']:['向右挤压一列','Push right one file']
 $('hint').dataset.local=''
 $('hint').textContent=kind===0||kind===4?bi(desc[0],desc[1]):bi((interval?'每 '+interval+' 步，':'')+desc[0],desc[1]+(interval?' every '+interval+' moves':''))
 $('hint').insertAdjacentHTML('afterbegin',demo(kind));$('blastPanel').hidden=kind!==3
$('radius').parentElement.hidden=choice.shape===1;$('lines').hidden=choice.shape===0
$('stales').parentElement.hidden=kind===0||kind===3||kind===4;document.querySelector('.lawNote').hidden=kind===0||kind===3||kind===4
if(kind===3)preview()`,
    `${tag} chooseSetting v2 part2`
  );

  // preview() stylePick===5
  js = replaceExact(js, "choice.stylePick===4?'':'每 5 步，'", "choice.stylePick===5?'':'每 5 步，'", `${tag} preview zh 5`);
  js = replaceExact(js, "choice.stylePick===4?'':' every 5 moves'", "choice.stylePick===5?'':' every 5 moves'", `${tag} preview en 5`);

  // form onsubmit
  if (!isChess) {
    js = replaceExact(
      js,
      "fogWait=false;let custom=choice.stylePick===4,kind=custom?choice.kinds:choice.stylePick,fog=kind===3;s=initial(custom?+$('period').value:kind===1?3:kind===2?5:7,custom&&kind!==2&&choice.directions===1?-1:1,kind===1,kind===2,choice.visibilityPick===1,parseInt(random(4),16),bombSettings(),fog)\nif(!s.bomb&&!s.fog)s.stale=custom?!!choice.stales:false\nif(!s.bomb&&!s.fog&&(custom&&choice.directions===2)){s.shuffle=true;s.d=Math.random()<.5?-1:1;s.flow=parseInt(random(4),16)}",
      "fogWait=false;undoReq=null;undoToast=null;clockSpec={time:TIME_OPTS[choice.timePick]||0,inc:choice.timePick?INC_OPTS[choice.incPick]||0:0};let custom=choice.stylePick===5,kind=custom?choice.kinds:choice.stylePick,std=kind===0,fog=kind===4;s=initial(custom?+$('period').value:kind===2?3:kind===3?5:7,custom&&kind!==0&&kind!==3&&kind!==4&&choice.directions===1?-1:1,kind===2,kind===3,choice.visibilityPick===1,parseInt(random(4),16),bombSettings(),fog,std)\nif(!s.bomb&&!s.fog&&!s.standard)s.stale=custom?!!choice.stales:false\nif(!s.bomb&&!s.fog&&!s.standard&&(custom&&choice.directions===2)){s.shuffle=true;s.d=Math.random()<.5?-1:1;s.flow=parseInt(random(4),16)}",
      'xq onsubmit v2'
    );
  } else {
    js = replaceExact(
      js,
      "fogWait=false;let custom=choice.stylePick===4,kind=custom?choice.kinds:choice.stylePick,fog=kind===3;s=initial(custom?+$('period').value:kind===1?7:5,custom&&kind!==2&&choice.directions===1?-1:1,kind===1,kind===2,choice.visibilityPick===1,parseInt(random(4),16),bombSettings(),fog)\nif(!s.bomb&&!s.fog&&custom&&choice.directions===2){s.shuffle=true;s.d=Math.random()<.5?-1:1;s.flow=parseInt(random(4),16)}\nif(!s.bomb&&!s.fog)s.stale=custom?!!choice.stales:true",
      "fogWait=false;undoReq=null;undoToast=null;clockSpec={time:TIME_OPTS[choice.timePick]||0,inc:choice.timePick?INC_OPTS[choice.incPick]||0:0};let custom=choice.stylePick===5,kind=custom?choice.kinds:choice.stylePick,std=kind===0,fog=kind===4;s=initial(custom?+$('period').value:kind===2?7:5,custom&&kind!==0&&kind!==3&&kind!==4&&choice.directions===1?-1:1,kind===2,kind===3,choice.visibilityPick===1,parseInt(random(4),16),bombSettings(),fog,std)\nif(!s.bomb&&!s.fog&&!s.standard&&custom&&choice.directions===2){s.shuffle=true;s.d=Math.random()<.5?-1:1;s.flow=parseInt(random(4),16)}\nif(!s.bomb&&!s.fog&&!s.standard)s.stale=custom?!!choice.stales:true",
      'ch onsubmit v2'
    );
  }
  js = replaceExact(
    js,
    "resetBook();if(id){awaitingSeat=true;join();sync({n:s.n,d:s.d,c:s.c,bomb:s.bomb,fog:!!s.fog,seat:choice.seats,zone:s.zone,shuffle:s.shuffle,stale:s.stale,show:s.show})}else {launch()}",
    "resetBook();if(id){clock=null;awaitingSeat=true;join();sync({n:s.n,d:s.d,c:s.c,bomb:s.bomb,fog:!!s.fog,standard:!!s.standard,time:clockSpec.time,inc:clockSpec.inc,seat:choice.seats,zone:s.zone,shuffle:s.shuffle,stale:s.stale,show:s.show})}else {initLocalClock(clockSpec);launch()}",
    `${tag} onsubmit sync+clock`
  );

  // Default startup stylePick index shifted (+1 because 常规 inserted at 0)
  if (!isChess) {
    js = replaceExact(js, "chooseSetting('stylePick',0)", "chooseSetting('stylePick',1)", 'xq default stylePick 1');
  } else {
    js = replaceExact(js, "chooseSetting('stylePick',1)", "chooseSetting('stylePick',2)", 'ch default stylePick 2');
  }

  // archives() label Standard games
  js = replaceExact(
    js,
    "(rec.base.fog?'迷雾':(rec.base.bomb?'轰炸':rec.base.c?'坍塌':'挤压')+' · '+rec.base.n+' 步')+'　'",
    "(rec.base.standard?'常规':rec.base.fog?'迷雾':(rec.base.bomb?'轰炸':rec.base.c?'坍塌':'挤压')+' · '+rec.base.n+' 步')+'　'",
    `${tag} archives standard label`
  );

  // Dictionary additions
  const v2Dict = [
    '常规|Standard',
    '常规对局|Standard',
    '标准规则|Classic rules',
    '推板缩圈|Moving wall',
    '边列下陷|Sinking files',
    '定时清格|Timed blasts',
    '视野遮蔽|Hidden board',
    '自由调参|Tune rules',
    '时间限制|Time limit',
    '每步加秒|Increment',
    '不限|Unlimited',
    '3分|3 min',
    '5分|5 min',
    '10分|10 min',
    '15分|15 min',
    '30分|30 min',
    '无|None',
    '+3秒|+3s',
    '+5秒|+5s',
    '+10秒|+10s',
    '请求悔棋|Request takeback',
    '对方请求悔棋|Opponent requests takeback',
    '已发送悔棋请求，等待对方同意…|Takeback requested, waiting…',
    '同意|Accept',
    '拒绝|Decline',
    '已同意悔棋|Takeback accepted',
    '对方拒绝了悔棋|Takeback declined',
    '红方超时|Red timed out',
    '白方超时|White timed out',
    '黑方超时|Black timed out',
    '传统规则 · 须应将与禁照面|Classic rules · Check & no facing generals',
    '国际标准 · 易位/过路兵/逼和|Standard chess · Castling, en passant & stalemate',
    '传统中国象棋规则。须应将、禁将帅照面，无缩圈或轰炸机关。|Classic Xiangqi rules. Resolve check, no facing generals, no board hazards.',
    '标准国际象棋规则。须解将，支持王车易位、吃过路兵、升变与逼和。|Standard chess rules. Resolve check; includes castling, en passant, promotion & stalemate.',
    '传统中国象棋规则，须应将、禁将帅照面，无机关。|Classic Xiangqi rules: resolve check, no facing generals, no hazards.',
    '标准国际象棋规则，须解将，支持易位、过路兵、升变与逼和。|Standard chess rules: resolve check; castling, en passant, promotion & stalemate.',
    '常规模式：传统中国象棋规则，须应将、禁将帅照面，无缩圈或轰炸机关。|Standard mode: Classic Xiangqi rules. Resolve check, no facing generals, no board hazards.',
    '常规模式：标准国际象棋规则，须解将，支持王车易位、吃过路兵、升变与逼和。|Standard mode: Standard chess rules. Resolve check; castling, en passant, promotion & stalemate.',
    '经典棋局，无缩圈或轰炸机关|Classic game with no board hazards',
    '逼和 · 无棋可走|Stalemate · Draw',
  ].join('\n');
  js = replaceExact(js, 'const dict=`', 'const dict=`' + v2Dict + '\n', `${tag} dict v2`);

  // Translate `s.text` fix for `逼和 · 无棋可走` & timeout handled by dict
  doc = doc.slice(0, sStart) + js + doc.slice(sEnd);
  fs.writeFileSync(path.join(root, 'src', fileName), doc, 'utf8');
  console.log('Patched v2 src/' + fileName);
}

patchHtmlV2('xiangqi.html', false);
patchHtmlV2('chess.html', true);

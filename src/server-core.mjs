function validateFeedback(o){
 let {board,turn,file,stale,ply}=o
 if(typeof board!=='string'||![90,64].includes(board.length)||!Number.isInteger(file)||file<0||file>=(board.length===90?9:8)||![-1,1].includes(turn)||!Number.isInteger(ply)||ply<0||!board.includes('k')||!board.includes('K')||!/^[.aehnrbkpcq]+$/i.test(board)||[...board].some((p,i)=>p!=='.'&&i%(board.length===90?9:8)!==file))throw Error()
 return {board,turn,file,stale:!!stale,ply,time:Date.now()}
}
function start(n=5,d=1,c=false){
let a='rheakaehr......... .c.....c. p.p.p.p.p .........'.replaceAll(' ','')
return {b:[...a,...a.toUpperCase().split('').reverse()],l:0,r:8,t:1,k:0,n,d,c,end:''}}
function side(p){return !p||p==='.'?0:p===p.toUpperCase()?1:-1}
function can(s,i,j){
let b=s.b,p=b[i],z=side(p),x=i%9,y=i/9|0,u=j%9,v=j/9|0,h=u-x,g=v-y,a=Math.abs(h),m=Math.abs(g)
if(!z||side(b[j])===z||u<s.l||u>s.r||j<0||j>=90)return false
switch(p.toLowerCase()){
case 'p':return a+m===1&&(g===-z||(!g&&(z===1?y<5:y>4)))
case 'h':return a*m===2&&b[i+(a===2?h/2:g*4.5)]==='.'
case 'e':return (!s.classic||s.freedom===2||(z===1?v>=5:v<=4))&&a===2&&m===2&&b[(i+j)/2]==='.'
case 'a':return (!s.classic||s.freedom===2||u>=3&&u<=5&&(z===1?v>=7:v<=2))&&a===1&&m===1
case 'k':
 if(s.classic){
 if(s.flying!==false&&!a&&b[j].toLowerCase()==='k'){for(let l=i+Math.sign(g)*9;l!==j;l+=Math.sign(g)*9)if(b[l]!=='.')return false;return true}
 if(!s.freedom&&(u<3||u>5||(z===1?v<7:v>2)))return false
 }
 return a+m===1
}
if(a*m)return false
let count=0,step=Math.sign(j-i)*(a?1:9)
for(let o=i+step;o!==j;o+=step)if(b[o]!=='.')count++
return count===+(p.toLowerCase()==='c'&&b[j]!=='.')
}
function danger(s,t){let j=s.b.indexOf(t===1?'K':'k');return j>=0&&s.b.some((p,i)=>side(p)===-t&&can(s,i,j))}
function play(s,i,j,promote='q'){
if(s.end||!Number.isInteger(i)||!Number.isInteger(j)||side(s.b[i])!==s.t||!can(s,i,j))return
if(s.standard&&!s.analysis20&&s.b[j].toLowerCase()==='k')return
let b=s.b.slice(),q={...s,b,t:-s.t,k:s.k+1,last:[i,j],dest:j,took:side(s.b[j])},d=s.d
b[j]=b[i];b[i]='.'
if(s.standard&&!s.analysis20&&danger(q,s.t))return
if(s.bomb){
 
 q.hit=[]
 if(q.k%s.n===0){
 q.hit=s.targets
 for(let u of q.hit){if(u===j)q.dest=-1;b[u]='.'}
 
 aim(q)
 }
}else if(!s.fog&&!s.standard&&q.k%s.n===0&&q.l<q.r){
let x=d===1?q.l++:q.r--,stop=d===1?q.r:q.l
for(let y=0;y<90;y+=9){
if(j-y===x&&s.c)q.dest=-1;let carry=b[y+x];b[y+x]='.'
if(!s.c)for(let u=x+d;carry!=='.'&&u*d<=stop*d;u+=d){if(y+u-d===j)q.dest=y+u;if(y+u===j&&u===stop)q.dest=-1;[carry,b[y+u]]=[b[y+u],carry]}
}}
if(s.shuffle&&q.l+q.r!==s.l+s.r&&q.l<q.r){
 q.flow=(Math.imul(s.flow,1664525)+1013904223)>>>0;q.d=q.flow<2147483648?1:-1}
let red=b.includes('K'),black=b.includes('k')
if(s.analysis20){red=b.some(v=>side(v)===1);black=b.some(v=>side(v)===-1)}if(!red||!black)q.end=red?'红方胜':black?'黑方胜':'和棋'
q.hm=(s.b[j]!=='.'||q.l!==s.l||q.r!==s.r||(q.hit&&q.hit.length))?0:(s.hm|0)+1
if(!q.end&&!q.analysis20&&q.hm>=120){q.end='和棋';q.drawReason='fifty'}
return q}
function moves(s,one=false){
let list=[]
for(let i=0;i<90;i++)if(side(s.b[i])===s.t)for(let j=0;j<90;j++){
let q=play(s,i,j);if(q){list.push(q);if(one)return list}}
return list}
function finish(s){if(s.resigned||s.timeout)return s;let positive=s.b.length===90?'红方胜':'白方胜',red=s.analysis20?s.b.some(v=>side(v)===1):s.b.includes('K'),black=s.analysis20?s.b.some(v=>side(v)===-1):s.b.includes('k');s.end='';if(!red||!black)s.end=red?positive:black?'黑方胜':'和棋';else if(!moves(s,true).length)s.end=s.bomb&&!s.analysis20?'和棋':s.stale&&!danger(s,s.t)?'和棋':s.t===1?'黑方胜':'红方胜';return s}

function blastConfig(K,b){
 let w=K===90?9:8,h=K/w
 let count=(v,m)=>Number.isInteger(v)?Math.min(m,Math.max(0,v)):1
 let rows=count(b?.rows,h),cols=count(b?.cols,w)
 if(!rows&&!cols)rows=1
 return b?.lines===true?{lines:true,rows,cols}:{size:[1,3,5,7].includes(b?.size)?b.size:1}
}
function aim(q){
 let W=q.b.length===90?9:8,H=q.b.length/W,config=q.zone||{size:1}
 let next=()=>{q.seed=(Math.imul(q.seed,1664525)+1013904223)>>>0;return q.seed/4294967296}
 let pick=(n,k)=>{
 let pool=Array.from({length:n},(_,i)=>i),chosen=[]
 while(chosen.length<k&&pool.length)chosen.push(pool.splice(Math.floor(next()*pool.length),1)[0])
 return chosen}
 q.centers=[];q.targets=[]
 if(config.lines){
 q.rows=pick(H,config.rows);q.cols=pick(W,config.cols)
 for(let u=0;u<W*H;u++)if(q.rows.includes(Math.floor(u/W))||q.cols.includes(u%W))q.targets.push(u)
 }else{
 for(let t of [1,-1]){
 let pool=[]
 q.b.forEach((p,i)=>{if(side(p)===t)pool.push(i)})
 let r=next()
 if(pool.length)q.centers.push(pool[Math.floor(r*pool.length)])
 }
 let rad=(config.size-1)/2
 if(!rad)q.targets=q.centers.slice()
 else for(let u=0;u<W*H;u++)if(q.centers.some(v=>Math.abs(u%W-v%W)<=rad&&Math.abs(Math.floor(u/W)-Math.floor(v/W))<=rad))q.targets.push(u)
 }
 return q
}
function initial(n,d,c,bomb,show,seed,settings,fog=false,standard=false,fogCheck=1){
 if(standard)return {...start(5,1,false),standard:true,classic:true,freedom:0,flying:true,stale:false,show:!!show}
 if(fog)return {...start(5,1,false),fog:true,fogCheck:[0,1,2,3].includes(fogCheck)?fogCheck:1,classic:true,freedom:0,flying:true,stale:false,show:false}
 let q={...start(n,d,c),stale:bomb&&false,show:!!show}
 return bomb?aim({...q,bomb:true,freedom:[0,1,2].includes(settings?.freedom)?settings.freedom:2,flying:settings?.flying??false,classic:true,seed,zone:{...blastConfig(q.b.length,settings),freedom:settings?.freedom??2,flying:settings?.flying??false}}):q
}
function getChecks(s,t){
let king=s.b.indexOf(t===1?'K':'k');if(king<0)return []
let res=[],probe={...s,t:-t}
for(let i=0;i<s.b.length;i++){
if(side(s.b[i])!==-t||!can(probe,i,king))continue
let p=s.b[i].toLowerCase(),path=[],x=i%9,y=Math.floor(i/9),u=king%9,v=Math.floor(king/9),dx=u-x,dy=v-y
if(p==='h'){path.push(Math.abs(dx)===2?i+Math.sign(dx):i+Math.sign(dy)*9)}
else if(p==='r'||p==='c'||p==='b'||p==='q'||p==='k'){
let sx=Math.sign(dx),sy=Math.sign(dy)
if(Math.abs(dx)>1||Math.abs(dy)>1){let cx=x+sx,cy=y+sy;while(cx!==u||cy!==v){path.push(cy*9+cx);cx+=sx;cy+=sy}}
}
res.push({from:i,to:king,path})
}
return res}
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
let fc=(s.fogCheck??1)|0
if(fc>=2&&t===s.t){
for(let c of getChecks(s,t)){
vis[c.from]=1
if(fc>=3)for(let u of c.path)vis[u]=1
}}
return vis}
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
let fc=(s.fogCheck??1)|0,checks=[]
if(fc>=1&&t===s.t){let raw=getChecks(s,t);checks=fc===1?(raw.length?[{to:raw[0].to}]:[]):fc===2?raw.map(c=>({from:c.from,to:c.to})):raw}
let hitSq=s.took===t?(s.pass>=0?s.pass:(s.dest??(s.last?s.last[1]:-1))):-1
return {...s,b,vis:Array.from(vis,v=>v?'1':'0').join(''),legal,last,dest,checks,hitSq,took:s.took===t?1:0}}
function posKey(s){return s.b.join('')+'|'+s.t+'|'+s.l+','+s.r+(s.bomb?'|'+(s.targets||[]).join(','):'')}
function countReps(base,seq){
let m={},cur={...base,b:base.b.slice()};m[posKey(cur)]=1
for(let code of seq){
let next=play(cur,Math.floor((code%8100)/90),code%90,'qrbn'[Math.floor(code/8100)])
if(!next)break;cur=next;let pk=posKey(cur);m[pk]=(m[pk]||0)+1}
return m}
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
function room(r,o){
let {key,n,d,c,i,j,k}=o
if(!/^[a-f0-9]{32}$/.test(String(key))||typeof key!=='string')throw Error()
if(!r){
if(!Number.isInteger(n)||n<1||n>30||![1,-1].includes(d))return
let black=o.seat===1||o.seat===2&&Math.random()<.5
let tBase=[0,180,300,600,900,1800].includes(o.time)?o.time*1000:0
let tInc=tBase&&[0,3,5,10].includes(o.inc)?o.inc*1000:0
r={[black?'black':'red']:key,s:initial(n,d,!!c,!!o.bomb,o.show===true,Math.floor(Math.random()*4294967296),o.zone,o.fog===true,o.standard===true,[0,1,2,3].includes(o.fogCheck)?o.fogCheck:1)};if(!r.s.bomb&&!r.s.fog&&!r.s.standard)r.s.stale=o.stale===true;if(!r.s.bomb&&!r.s.fog&&!r.s.standard&&o.shuffle===true){r.s.shuffle=true;r.s.flow=Math.floor(Math.random()*4294967296)}
if(tBase>0)r.clock={base:tBase,inc:tInc,ms:[tBase,tBase],since:0,active:0}
}
let now=Date.now()
if(r.s.end&&!r.s.resigned&&!r.s.timeout)finish(r.s);if(!r.history)r.history={base:r.s,seq:[]}
if(!r.reps)r.reps=countReps(r.history.base,r.history.seq)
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
r.s=replaySeq(r.history.base,r.history.seq);r.reps=countReps(r.history.base,r.history.seq)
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
let pk=posKey(next);r.reps[pk]=(r.reps[pk]||0)+1;if(!next.end&&!next.analysis20&&r.reps[pk]>=3){next.end='和棋';next.drawReason='rep'}
r.undoReq=null;r.s=next;r.history.seq.push(i*90+j+(next.promote||0)*8100)}}
if(t&&r.red&&r.black&&!r.s.end&&typeof o.message==='string'&&o.message.trim()&&o.message.length<=180&&/^[0-9a-f]{24}$/.test(o.mid)){
 let log=r.chat||(r.chat=[]),now=Date.now()
 if(!log.some(m=>m.id===o.mid||m.t===t&&now-m.time<600)){
 log.push({id:o.mid,t,time:now,text:o.message.trim(),n:(log.at(-1)?.n||0)+1})
 if(log.length>40)log.shift()
 }}
let extra={undoReq:t?r.undoReq||null:null,undoNote:t?r.undoNote||null:null,clock:r.clock?{...r.clock,now}:null}
if(r.s.fog&&!r.s.end)return [r,{s:maskState(r.s,t),t,chat:t?r.chat||[]:[],ready:!!(r.red&&r.black),history:null,...extra}]
return [r,{s:r.s,t,chat:t?r.chat||[]:[],ready:!!(r.red&&r.black),history:r.history,...extra}]}
const westRoom=(()=>{function start(n=5,d=1,c=false){
return {b:[...'rnbqkbnrpppppppp................................PPPPPPPPRNBQKBNR'],l:0,r:7,t:1,k:0,n,d,c,end:''}}
function side(p){return !p||p==='.'?0:p===p.toUpperCase()?1:-1}
function castleOK(s,i,j,z){
 let h=z>0?60:4,d=j>i?1:-1,r=h+(d>0?3:-4)
 if(i!==h||!(s.rights&(z>0?(d>0?1:2):(d>0?4:8)))||s.b[r]!== (z>0?'R':'r'))return false
 for(let u=i+d;u!==r;u+=d)if(s.b[u]!=='.')return false
 if(s.fog)return true
 if(danger(s,z))return false
 let b=s.b.slice();b[i]='.';b[i+d]=s.b[i]
 if(danger({...s,b},z))return false
 b[i+d]=b[r];b[r]='.';b[j]=s.b[i]
 return !danger({...s,b},z)
}
function can(s,i,j){
let b=s.b,p=b[i],z=side(p),x=i%8,y=i/8|0,u=j%8,v=j/8|0,h=u-x,g=v-y,a=Math.abs(h),m=Math.abs(g)
if(!z||side(b[j])===z||u<s.l||u>s.r||j<0||j>=64)return false
switch(p.toLowerCase()){
case 'p':return a===1?g===-z&&(side(b[j])===-z||(s.classic&&s.ep===j&&b[j+8*z]===(z===1?'p':'P'))):!a&&b[j]==='.'&&(g===-z||g===-2*z&&y===(z===1?6:1)&&b[i-z*8]==='.')
case 'n':return a*m===2
case 'b':if(a!==m)return false;break
case 'r':if(a*m)return false;break
case 'q':if(a*m&&a!==m)return false;break
case 'k':return Math.max(a,m)===1||a===2&&!m&&b[j]==='.'&&castleOK(s,i,j,z)
default:return false}
let step=Math.sign(h)+Math.sign(g)*8
for(let o=i+step;o!==j;o+=step)if(b[o]!=='.')return false
return true}
function danger(s,t){let j=s.b.indexOf(t===1?'K':'k');return j>=0&&s.b.some((p,i)=>side(p)===-t&&can(s,i,j))}
function play(s,i,j,promote='q'){
if(s.end||!Number.isInteger(i)||!Number.isInteger(j)||side(s.b[i])!==s.t||!can(s,i,j))return
if(s.classic&&!s.fog&&!s.analysis20&&s.b[j].toLowerCase()==='k')return
let b=s.b.slice(),q={...s,b,t:-s.t,k:s.k+1,last:[i,j],dest:j,took:(s.classic&&s.b[i].toLowerCase()==='p'&&j===s.ep&&s.b[j]==='.')?-s.t:side(s.b[j])},d=s.d
q.rook=null
if(b[i].toLowerCase()==='k'&&Math.abs(i-j)===2){
 let a=j>i?i+3:i-4,u=(i+j)/2;b[u]=b[a];b[a]='.';q.rook=[a,u]
}
q.promote=0;q.pass=-1;q.ep=-1
if(s.classic&&b[i].toLowerCase()==='p'){
 if(Math.abs(j-i)===16)q.ep=(i+j)/2
 if(j===s.ep&&b[j]==='.'){q.pass=j+8*s.t;b[q.pass]='.'}
}
b[j]=b[i];b[i]='.'
if(b[j]==='P'&&j<8||b[j]==='p'&&j>=56){
 let idx=s.classic?['q','r','b','n'].indexOf(promote):0
 if(idx<0)return
 q.promote=idx;b[j]=s.t===1?'QRBN'[idx]:'qrbn'[idx]
}
if(s.standard&&!s.analysis20&&danger(q,s.t))return
if(s.bomb){
 if(s.classic&&!s.analysis20&&danger(q,s.t))return
 q.hit=[]
 if(q.k%s.n===0){
 q.hit=s.targets
 for(let u of q.hit){if(u===j)q.dest=-1;b[u]='.'}
 if(s.classic&&!s.analysis20&&b.includes("K")&&b.includes("k")&&danger(q,s.t))return
 aim(q)
 }
}else if(!s.fog&&!s.standard&&q.k%s.n===0&&q.l<q.r){
let x=d===1?q.l++:q.r--,stop=d===1?q.r:q.l
for(let y=0;y<64;y+=8){
if(j-y===x&&s.c)q.dest=-1;let carry=b[y+x];b[y+x]='.'
if(!s.c)for(let u=x+d;carry!=='.'&&u*d<=stop*d;u+=d){if(q.rights&&(y===0||y===56)&&(u===0||u===7))q.rights&=~(y===0?(u===7?4:8):(u===7?1:2));if(y+u-d===j)q.dest=y+u;if(y+u===j&&u===stop)q.dest=-1;[carry,b[y+u]]=[b[y+u],carry]}
}}
if(q.rights){
 if(b[60]!=='K'||i===60)q.rights&=12
 if(b[4]!=='k'||i===4)q.rights&=3
 for(let [r,bit] of [[63,1],[56,2],[7,4],[0,8]])if(i===r||j===r||b[r]!== (r>7?'R':'r'))q.rights&=~bit
}
if(s.shuffle&&q.l+q.r!==s.l+s.r&&q.l<q.r){q.flow=(Math.imul(s.flow,1664525)+1013904223)>>>0;q.d=q.flow<2147483648?1:-1}let red=b.includes('K'),black=b.includes('k')
if(s.analysis20){red=b.some(v=>side(v)===1);black=b.some(v=>side(v)===-1)}if(!red||!black)q.end=red?'白方胜':black?'黑方胜':'和棋'
q.hm=(s.b[j]!=='.'||q.pass>=0||s.b[i].toLowerCase()==='p'||q.l!==s.l||q.r!==s.r||(q.hit&&q.hit.length))?0:(s.hm|0)+1
if(!q.end&&!q.analysis20&&q.hm>=100){q.end='和棋';q.drawReason='fifty'}
return q}
function moves(s,one=false){
let list=[]
for(let i=0;i<64;i++)if(side(s.b[i])===s.t)for(let j=0;j<64;j++){
let q=play(s,i,j);if(q){list.push(q);if(one)return list}}
return list}
function finish(s){if(s.resigned||s.timeout)return s;let positive=s.b.length===90?'红方胜':'白方胜',red=s.analysis20?s.b.some(v=>side(v)===1):s.b.includes('K'),black=s.analysis20?s.b.some(v=>side(v)===-1):s.b.includes('k');s.end='';if(!red||!black)s.end=red?positive:black?'黑方胜':'和棋';else if(!moves(s,true).length)s.end=s.stale&&!danger(s,s.t)?'和棋':s.t===1?'黑方胜':'白方胜';return s}

function blastConfig(K,b){
 let w=K===90?9:8,h=K/w
 let count=(v,m)=>Number.isInteger(v)?Math.min(m,Math.max(0,v)):1
 let rows=count(b?.rows,h),cols=count(b?.cols,w)
 if(!rows&&!cols)rows=1
 return b?.lines===true?{lines:true,rows,cols}:{size:[1,3,5,7].includes(b?.size)?b.size:1}
}
function aim(q){
 let W=q.b.length===90?9:8,H=q.b.length/W,config=q.zone||{size:1}
 let next=()=>{q.seed=(Math.imul(q.seed,1664525)+1013904223)>>>0;return q.seed/4294967296}
 let pick=(n,k)=>{
 let pool=Array.from({length:n},(_,i)=>i),chosen=[]
 while(chosen.length<k&&pool.length)chosen.push(pool.splice(Math.floor(next()*pool.length),1)[0])
 return chosen}
 q.centers=[];q.targets=[]
 if(config.lines){
 q.rows=pick(H,config.rows);q.cols=pick(W,config.cols)
 for(let u=0;u<W*H;u++)if(q.rows.includes(Math.floor(u/W))||q.cols.includes(u%W))q.targets.push(u)
 }else{
 for(let t of [1,-1]){
 let pool=[]
 q.b.forEach((p,i)=>{if(side(p)===t)pool.push(i)})
 let r=next()
 if(pool.length)q.centers.push(pool[Math.floor(r*pool.length)])
 }
 let rad=(config.size-1)/2
 if(!rad)q.targets=q.centers.slice()
 else for(let u=0;u<W*H;u++)if(q.centers.some(v=>Math.abs(u%W-v%W)<=rad&&Math.abs(Math.floor(u/W)-Math.floor(v/W))<=rad))q.targets.push(u)
 }
 return q
}
function initial(n,d,c,bomb,show,seed,settings,fog=false,standard=false,fogCheck=1){
 if(standard)return {...start(5,1,false),standard:true,classic:true,rights:15,ep:-1,stale:true,show:!!show}
 if(fog)return {...start(5,1,false),fog:true,fogCheck:[0,1,2,3].includes(fogCheck)?fogCheck:1,classic:true,rights:15,ep:-1,stale:true,show:false}
 let q={...start(n,d,c),stale:bomb&&true,rights:15,show:!!show}
 return bomb?aim({...q,bomb:true,classic:true,seed,zone:blastConfig(q.b.length,settings)}):q
}
function getChecks(s,t){
let king=s.b.indexOf(t===1?'K':'k');if(king<0)return []
let res=[],probe={...s,t:-t}
for(let i=0;i<s.b.length;i++){
if(side(s.b[i])!==-t||!can(probe,i,king))continue
let p=s.b[i].toLowerCase(),path=[],x=i%8,y=Math.floor(i/8),u=king%8,v=Math.floor(king/8),dx=u-x,dy=v-y
if(p==='h'){path.push(Math.abs(dx)===2?i+Math.sign(dx):i+Math.sign(dy)*8)}
else if(p==='r'||p==='c'||p==='b'||p==='q'||p==='k'){
let sx=Math.sign(dx),sy=Math.sign(dy)
if(Math.abs(dx)>1||Math.abs(dy)>1){let cx=x+sx,cy=y+sy;while(cx!==u||cy!==v){path.push(cy*8+cx);cx+=sx;cy+=sy}}
}
res.push({from:i,to:king,path})
}
return res}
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
if(probe.ep>=0){for(let i=0;i<n;i++){if(side(s.b[i])===t&&s.b[i].toLowerCase()==='p'&&can(probe,i,probe.ep)){vis[probe.ep+8*t]=1;break}}}
let fc=(s.fogCheck??1)|0
if(fc>=2&&t===s.t){
for(let c of getChecks(s,t)){
vis[c.from]=1
if(fc>=3)for(let u of c.path)vis[u]=1
}}
return vis}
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
let fc=(s.fogCheck??1)|0,checks=[]
if(fc>=1&&t===s.t){let raw=getChecks(s,t);checks=fc===1?(raw.length?[{to:raw[0].to}]:[]):fc===2?raw.map(c=>({from:c.from,to:c.to})):raw}
let hitSq=s.took===t?(s.pass>=0?s.pass:(s.dest??(s.last?s.last[1]:-1))):-1
return {...s,b,vis:Array.from(vis,v=>v?'1':'0').join(''),legal,last,dest,ep,rook,pass,checks,hitSq,took:s.took===t?1:0}}
function posKey(s){return s.b.join('')+'|'+s.t+'|'+(s.rights|0)+'|'+(s.ep??-1)+'|'+s.l+','+s.r+(s.bomb?'|'+(s.targets||[]).join(','):'')}
function countReps(base,seq){
let m={},cur={...base,b:base.b.slice()};m[posKey(cur)]=1
for(let code of seq){
let next=play(cur,Math.floor((code%8100)/90),code%90,'qrbn'[Math.floor(code/8100)])
if(!next)break;cur=next;let pk=posKey(cur);m[pk]=(m[pk]||0)+1}
return m}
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
function room(r,o){
let {key,n,d,c,i,j,k}=o
if(!/^[a-f0-9]{32}$/.test(String(key))||typeof key!=='string')throw Error()
if(!r){
if(!Number.isInteger(n)||n<1||n>30||![1,-1].includes(d))return
let black=o.seat===1||o.seat===2&&Math.random()<.5
let tBase=[0,180,300,600,900,1800].includes(o.time)?o.time*1000:0
let tInc=tBase&&[0,3,5,10].includes(o.inc)?o.inc*1000:0
r={[black?'black':'red']:key,s:initial(n,d,!!c,!!o.bomb,o.show===true,Math.floor(Math.random()*4294967296),o.zone,o.fog===true,o.standard===true,[0,1,2,3].includes(o.fogCheck)?o.fogCheck:1)};if(!r.s.bomb&&!r.s.fog&&!r.s.standard)r.s.stale=o.stale===true;if(!r.s.bomb&&!r.s.fog&&!r.s.standard&&o.shuffle===true){r.s.shuffle=true;r.s.flow=Math.floor(Math.random()*4294967296)}
if(tBase>0)r.clock={base:tBase,inc:tInc,ms:[tBase,tBase],since:0,active:0}
}
let now=Date.now()
if(r.s.end&&!r.s.resigned&&!r.s.timeout)finish(r.s);if(!r.history)r.history={base:r.s,seq:[]}
if(!r.reps)r.reps=countReps(r.history.base,r.history.seq)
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
r.s=replaySeq(r.history.base,r.history.seq);r.reps=countReps(r.history.base,r.history.seq)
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
let pk=posKey(next);r.reps[pk]=(r.reps[pk]||0)+1;if(!next.end&&!next.analysis20&&r.reps[pk]>=3){next.end='和棋';next.drawReason='rep'}
r.undoReq=null;r.s=next;r.history.seq.push(i*90+j+(next.promote||0)*8100)}}
if(t&&r.red&&r.black&&!r.s.end&&typeof o.message==='string'&&o.message.trim()&&o.message.length<=180&&/^[0-9a-f]{24}$/.test(o.mid)){
 let log=r.chat||(r.chat=[]),now=Date.now()
 if(!log.some(m=>m.id===o.mid||m.t===t&&now-m.time<600)){
 log.push({id:o.mid,t,time:now,text:o.message.trim(),n:(log.at(-1)?.n||0)+1})
 if(log.length>40)log.shift()
 }}
let extra={undoReq:t?r.undoReq||null:null,undoNote:t?r.undoNote||null:null,clock:r.clock?{...r.clock,now}:null}
if(r.s.fog&&!r.s.end)return [r,{s:maskState(r.s,t),t,chat:t?r.chat||[]:[],ready:!!(r.red&&r.black),history:null,...extra}]
return [r,{s:r.s,t,chat:t?r.chat||[]:[],ready:!!(r.red&&r.black),history:r.history,...extra}]}
return room})();

import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();

function replaceExact(src, target, replacement, label) {
  const count = src.split(target).length - 1;
  if (count !== 1) {
    throw new Error(`[${label}] Expected 1 match for target, found ${count}:\n${target.slice(0, 260)}`);
  }
  return src.replace(target, replacement);
}

function makeDemoEngineJs(isChess) {
  const W = isChess ? 8 : 9;
  const H = isChess ? 8 : 10;
  const BW = isChess ? 800 : 900;
  const BH = isChess ? 800 : 1000;

  const scenariosBody = isChess
    ? `
function demoScenarios(kind,opts={}){
let dir=opts.dir===-1?-1:1,fc=opts.fogCheck??1
let run=(st,seq)=>{let cur=st,out=[cur];for(let [a,b] of seq){let nxt=play(cur,a,b);if(!nxt)break;cur=nxt;out.push(cur)}return out}
if(kind===0){
let f=run(initial(5,1,false,false,false,1,null,false,true),[[52,36],[13,21],[59,31],[14,22]])
return [
{s:f[2],tap:f[3].last,label:bi('点亮格照将试走','Tap to deliver check'),hold:3200},
{s:f[3],chk:4,label:bi('落子将军','Check the king'),hold:1700},
{s:f[4],label:bi('必须解将','Must answer check'),hold:2100}
]}
if(kind===1){
let f=run(initial(3,dir,false,false,false,1,null,false,false),[[52,36],[12,28],[51,35]])
return [
{s:f[1],label:bi('剩 2 步挤压','2 moves to push'),hold:1400},
{s:f[2],tap:f[3].last,label:bi('点亮格走一步，触发推板挤压','Tap to move and trigger the push'),hold:3600},
{s:f[3],label:bi('推板前移，挤出即出局','Wall pushes · Pushed off = out'),hold:3100}
]}
if(kind===2){
let seq=dir===1?[[52,36],[12,28],[62,45]]:[[52,36],[12,28],[57,42]]
let f=run(initial(3,dir,true,false,false,1,null,false,false),seq)
return [
{s:f[1],label:bi('边列倒计时剩 2 步','2 moves to collapse'),hold:1300},
{s:f[2],tap:f[3].last,label:bi('点亮格走一步，触发边列下陷','Tap to move and trigger collapse'),hold:3600},
{s:f[3],label:bi('边列下陷 · 格上出局','File collapses · Pieces lost'),hold:2900}
]}
if(kind===3){
let f=run(initial(3,1,false,true,false,7,null,false,false),[[52,36],[12,28],[62,45]])
return [
{s:f[1],label:bi('橙格为待轰炸区','Marked zone blasts soon'),hold:1300},
{s:f[2],tap:f[3].last,label:bi('点亮格走一步，触发橙区清场','Tap to move and trigger blast'),hold:3600},
{s:f[3],label:bi('先落子，再清场轰炸','Move first, then blast clears'),hold:2600}
]}
if(fc===0){
let f=run(initial(5,1,false,false,false,1,null,true,false,0),[[52,36],[12,28],[51,35],[28,35]])
return [
{s:f[0],viewSide:1,tap:f[1].last,label:bi('点亮格前进一步，推开迷雾','Tap to move and clear the fog'),hold:3400},
{s:f[1],viewSide:1,label:bi('推进开雾侦察','Advance to reveal fog'),hold:1500},
{s:f[4],viewSide:1,label:bi('无将军提示 · 吃王即胜','No check alerts · Capture king'),hold:2600}
]}
let f=run(initial(5,1,false,false,false,1,null,true,false,fc),[[52,36],[12,28],[53,45],[3,39]])
return [
{s:f[0],viewSide:1,tap:f[1].last,label:bi('点亮格前进一步，推开迷雾','Tap to move and clear the fog'),hold:3400},
{s:f[1],viewSide:1,label:bi('推进开雾侦察','Advance to reveal fog'),hold:1500},
{s:f[4],viewSide:1,label:bi('被攻击预警 · 隐去攻击源','Under attack · Source hidden'),hold:2900}
]}
`.trim()
    : `
function demoScenarios(kind,opts={}){
let dir=opts.dir===-1?-1:1,fc=opts.fogCheck??1
let run=(st,seq)=>{let cur=st,out=[cur];for(let [a,b] of seq){let nxt=play(cur,a,b);if(!nxt)break;cur=nxt;out.push(cur)}return out}
if(kind===0){
let f=run(initial(5,1,false,false,false,1,null,false,true),[[70,67],[3,13],[67,31],[13,3]])
return [
{s:f[2],tap:f[3].last,label:bi('点亮格照将试走','Tap to deliver check'),hold:3200},
{s:f[3],chk:4,label:bi('照将进攻','Deliver check'),hold:1700},
{s:f[4],label:bi('必须应将解围','Must resolve check'),hold:2100}
]}
if(kind===1){
let f=run(initial(3,dir,false,false,false,1,null,false,false),[[70,67],[19,22],[58,49]])
return [
{s:f[1],label:bi('剩 2 步挤压','2 moves to push'),hold:1400},
{s:f[2],tap:f[3].last,label:bi('点亮格走一步，触发推板挤压','Tap to move and trigger the push'),hold:3600},
{s:f[3],label:bi('推板前移，挤出即出局','Wall pushes · Pushed off = out'),hold:3100}
]}
if(kind===2){
let f=run(initial(3,dir,true,false,false,1,null,false,false),[[70,67],[19,22],[58,49]])
return [
{s:f[1],label:bi('边列倒计时剩 2 步','2 moves to collapse'),hold:1300},
{s:f[2],tap:f[3].last,label:bi('点亮格走一步，触发边列下陷','Tap to move and trigger collapse'),hold:3600},
{s:f[3],label:bi('边列下陷 · 格上出局','File collapses · Pieces lost'),hold:2900}
]}
if(kind===3){
let f=run(initial(3,1,false,true,false,7,null,false,false),[[70,67],[1,20],[88,69]])
return [
{s:f[1],label:bi('橙格为待轰炸区','Marked zone blasts soon'),hold:1300},
{s:f[2],tap:f[3].last,label:bi('点亮格走一步，触发橙区清场','Tap to move and trigger blast'),hold:3600},
{s:f[3],label:bi('先落子，再清场轰炸','Move first, then blast clears'),hold:2600}
]}
if(fc===0){
let f=run(initial(5,1,false,false,false,1,null,true,false,0),[[58,49],[19,22],[88,69],[22,49]])
return [
{s:f[0],viewSide:1,tap:f[1].last,label:bi('点亮格前进一步，推开迷雾','Tap to move and clear the fog'),hold:3400},
{s:f[1],viewSide:1,label:bi('推进开雾侦察','Advance to reveal fog'),hold:1500},
{s:f[4],viewSide:1,label:bi('无将军提示 · 吃将即胜','No check alerts · Capture general'),hold:2600}
]}
let f=run(initial(5,1,false,false,false,1,null,true,false,fc),[[56,47],[19,22],[86,76],[22,58]])
return [
{s:f[0],viewSide:1,tap:f[1].last,label:bi('点亮格前进一步，推开迷雾','Tap to move and clear the fog'),hold:3400},
{s:f[1],viewSide:1,label:bi('推进开雾侦察','Advance to reveal fog'),hold:1500},
{s:f[4],viewSide:1,label:bi('被攻击预警 · 隐去攻击源','Under attack · Source hidden'),hold:2900}
]}
`.trim();

  return `
${scenariosBody}
function pfxHtml(html,pfx){
return html.replaceAll('url(#','url(#'+pfx).replaceAll('href="#model','href="#'+pfx+'model')}
function mountLiveDemo(box,kind,opts={}){
if(!box)return {stop(){}}
let pfx=opts.pfx||'dm-',steps=demoScenarios(kind,opts),idx=steps[1]?.tap?1:0,renderedIdx=-1,timer=null,dead=false,animTok=0,busy=false
box.innerHTML='<div class="liveDemo'+(opts.hero?' hero':opts.compact?' compact':'')+'"><svg class="demoBoard" viewBox="0 0 ${BW} ${BH}" aria-hidden="true"></svg><div class="demoCtrl" data-local><div class="demoDots">'+steps.map((_,i)=>'<button type="button" class="demoDot" aria-label="'+bi('第 '+(i+1)+' 步','Step '+(i+1))+'" aria-pressed="'+(i===idx)+'"></button>').join('')+'</div><span class="demoCap"></span></div></div>'
let svg=box.querySelector('svg'),cap=box.querySelector('.demoCap'),dots=Array.from(box.querySelectorAll('.demoDot'))
let defs=$('board').querySelector('defs').outerHTML.replaceAll('id="','id="'+pfx).replaceAll('url(#','url(#'+pfx)
svg.innerHTML=defs+'<rect width="${BW}" height="${BH}" fill="url(#'+pfx+'wood)"/><g class="dGrid" id="'+pfx+'grid">'+$('grid').innerHTML+'</g><g class="dRiver" id="'+pfx+'river"></g><g class="dWall"></g><g class="dTargets"></g><g class="dMarks"></g><g class="dPieces"></g><g class="dFog" pointer-events="none"></g><g class="dFx" pointer-events="none"></g>'
let gRiver=svg.querySelector('.dRiver'),gWall=svg.querySelector('.dWall'),gTgt=svg.querySelector('.dTargets'),gMarks=svg.querySelector('.dMarks'),gPieces=svg.querySelector('.dPieces'),gFog=svg.querySelector('.dFog'),gFx=svg.querySelector('.dFx')
function clearFx(){gFx.replaceChildren()}
function cancelAnims(){animTok++;busy=false;try{svg.getAnimations({subtree:true}).forEach(a=>a.cancel())}catch{}}
function demoFloor(edge,q,fall=false,dOverride=null){
let x=edge*100,h=${BH},layer=document.createElementNS(svg.namespaceURI,'g')
layer.setAttribute('class','pit17')
layer.setAttribute('transform','translate('+x+' 0)')
let d=dOverride!=null?dOverride:((edge===q.l&&!fall)||(fall&&edge<q.l)?1:-1)
layer.innerHTML=pfxHtml(well18(d===1?100:0,h,d),pfx)
for(let y=0;y<${H};y++){
let top=y*100
layer.insertAdjacentHTML('beforeend','<g transform="translate(0 '+top+')"><g class="slab17"><rect width="100" height="100" fill="#191c20" y="7"/><rect width="100" height="100" fill="#454951" y="3"/><svg width="100" height="100" viewBox="'+x+' '+top+' 100 100" overflow="hidden"><rect width="${BW}" height="'+h+'" fill="url(#'+pfx+'wood)"/><use href="#'+pfx+'grid"/><use href="#'+pfx+'river"/></svg><rect x="1" y="1" width="98" height="98" fill="#ed7229" fill-opacity="'+(fall?0:.12)+'" stroke="'+(fall?'#16191d':'#ed833e')+'" stroke-width="2"/><path d="M2 97V2H98" stroke="#ffffff45" fill="none" stroke-width="2"/><rect class="shade18" width="100" height="100" fill="url(#'+pfx+'shade18)" opacity="0"/></g></g>')
}
gWall.append(layer)
if(!fall)layer.classList.add('quake17')
return layer}
function paintStatic(st,stepIdx=-1){
let q=st.s,vis=q.fog?visible({...q,end:''},st.viewSide||1):null,n=q.n-q.k%q.n
fitBoard(svg,q)
gRiver.innerHTML=river(q)
let wHtml=wallView(q,n)+(!q.c&&!q.bomb&&!q.fog&&!q.standard?badge17((q.d===1?q.l*100:(q.r+1)*100)-57*q.d,${BH},n,q):'')
gWall.innerHTML=pfxHtml(wHtml.replaceAll('rotate(180)','rotate(0)'),pfx)
if(q.c&&!q.bomb&&!q.fog&&!q.standard&&n===1&&!q.end&&q.l<q.r)demoFloor(q.d>0?q.l:q.r,q,false,q.d>0?1:-1)
gTgt.innerHTML=pfxHtml(sights(q),pfx)
let marks=''
if(q.last){
let [a,b]=q.last
if(!vis||vis[a])marks+='<circle cx="'+X(a)+'" cy="'+Y(a)+'" r="16" fill="none" stroke="#346359" stroke-width="4" opacity=".7"/>'
let dj=q.dest>=0?q.dest:b
if(dj>=0&&(!vis||vis[dj]))marks+=frame(dj,'#f7aa61')
}
if(st.chk!=null)marks+=frame(st.chk,'#ff5820')
if(st.tap){
let [ta,tb]=st.tap
marks+='<line x1="'+X(ta)+'" y1="'+Y(ta)+'" x2="'+X(tb)+'" y2="'+Y(tb)+'" stroke="#ff9548" stroke-width="5" stroke-dasharray="10 8" stroke-linecap="round" opacity=".55"/>'
marks+='<circle class="demoSrc" cx="'+X(ta)+'" cy="'+Y(ta)+'" r="46" fill="none" stroke="#ff9548" stroke-width="4" opacity=".82"/>'
marks+='<g class="demoTap" transform="translate('+X(tb)+' '+Y(tb)+')"><circle class="demoTapRing" r="32" fill="#ff7a2e22" stroke="#ff8642" stroke-width="4"/><circle r="12" fill="#ff8642"/></g>'
}
svg.classList.toggle('canTap',!!st.tap)
gMarks.innerHTML=marks
gPieces.innerHTML=pfxHtml(q.b.map((p,u)=>p==='.'||(vis&&!vis[u])?'':piece(p,u,false)).join(''),pfx)
gFog.innerHTML=pfxHtml(vis?fogView({...q,end:''},vis)+checkOverlay({...q,end:''},st.viewSide||1):'',pfx)
clearFx()
renderedIdx=stepIdx
busy=false
return vis}
function demoPush(prev,q,map,tok,done){
renderedIdx=-1
let d=prev.d,edge=d===1?prev.l:prev.r,length=prev.r-prev.l+1
let backing=gWall.children[1].cloneNode()
backing.setAttribute('x',d===1?-100:${BW});backing.setAttribute('width',100);gWall.prepend(backing)
let chute=gWall.children[1],ram=document.createElementNS(svg.namespaceURI,'g')
for(let el of Array.from(gWall.children))if(el!==backing&&el!==chute)ram.append(el)
gWall.append(ram)
const PUSH_DUR=620,PUSH_EASE='cubic-bezier(.32,.84,.28,1)'
let anims=[ram.animate([{transform:'translateX(0px)'},{transform:'translateX('+(100*d)+'px)'}],{duration:PUSH_DUR,easing:PUSH_EASE,fill:'forwards'})]
for(let i=0;i<${H};i++){
let n=0;while(n<length&&map[i*${W}+edge+d*n])n++
if(!n)continue
for(let j=0;j<n;j++){
let k=i*${W}+edge+d*j,node=map[k],lost=j===length-1,wDelay=j*14
if(lost){
let pos=(x,y,r,u)=>'translate('+(X(k)+d*x)+'px,'+(Y(k)+y)+'px) rotate('+d*r+'deg) scale('+u+',1)'
anims.push(node.animate([
{transform:pos(0,0,0,1),opacity:1,easing:PUSH_EASE},
{transform:pos(52,0,0,1),offset:.5,opacity:1,easing:'ease-in'},
{transform:pos(68,3,7,.88),offset:.68,opacity:1},
{transform:pos(96,18,27,.18),opacity:.08}
],{duration:PUSH_DUR+160,delay:wDelay,fill:'forwards'}))
gFx.insertAdjacentHTML('beforeend','<circle class="fxDrop" cx="'+(X(k)+d*58)+'" cy="'+Y(k)+'" r="22" fill="none" stroke="#ff8642" stroke-width="4" opacity="0"/>')
let ring=gFx.lastElementChild
if(ring)ring.animate([{transform:'scale(.75)',opacity:0},{transform:'scale(1.1)',opacity:.78,offset:.25},{transform:'scale(1.95)',opacity:0}],{duration:400,delay:wDelay+290,easing:'ease-out',fill:'forwards'})
}else{
node.animate([{transform:'translate('+X(k)+'px,'+Y(k)+'px)'},{transform:'translate('+(X(k)+100*d)+'px,'+Y(k)+'px)'}],{duration:Math.max(360,PUSH_DUR-wDelay),delay:wDelay,easing:PUSH_EASE,fill:'forwards'})
}}}
let pending=anims.length
const tick=()=>{if(--pending===0&&tok===animTok&&!dead)done()}
for(let a of anims)a.onfinish=tick}
function demoFall(prev,q,map,tok,done){
renderedIdx=-1
let edge=q.l!==prev.l?prev.l:prev.r,d=edge===prev.l?1:-1
gWall.querySelector('.pit17')?.remove()
let layer=demoFloor(edge,prev,true,d)
let clamp=v=>Math.min(1,Math.max(0,v))
layer.querySelectorAll('.slab17').forEach((tile,y)=>{
let k=y*${W}+edge,delay=y*34,sign=y%2?1:-1
let opts={duration:635,delay,fill:'forwards'},faces=[],men=[],shade=[]
for(let j=0;j<=16;j++){
let t=j/16,u=clamp((t-.11)/.89),z=u*u,depth=1/(1+2.8*z)
let tilt=(.82+.1*sign)*u*u*3.25,spin=d*sign*(.06*u+.31*z)
let dx=-d*13*z,dy=43*z,matrix=(a,b,c)=>'rotate('+a+'rad) scale('+b+','+c+')'
let stress=Math.sin(t*42)*clamp(1-4*t)*2.2
faces.push({transform:'translate('+(dx+stress)+'px,'+dy+'px) '+matrix(spin,depth,depth*Math.cos(tilt)),opacity:1-clamp((t-.78)/.22)})
shade.push({opacity:clamp(u*1.18)})
let v=clamp((t-.19)/.81),scale=1/(1+2.4*v*v)
men.push({transform:'translate('+(X(k)+dx+sign*7*v)+'px,'+(Y(k)+dy-12*Math.sin(v*Math.PI))+'px) '+matrix(-sign*v*v*.95,scale,scale*Math.cos(1.32*v*v)),opacity:1-clamp((v-.52)/.46)})
}
tile.style.transformOrigin='50px 50px'
tile.animate(faces,opts);tile.querySelector('.shade18').animate(shade,opts)
if(map[k])map[k].animate(men,opts)
for(let i=0;i<4;i++){
let ox=d>0?96:4,oy=y*100+12+i*24
layer.insertAdjacentHTML('beforeend','<path fill="'+(i%2?'#a29c91':'#55595d')+'" d="M-3 0L0-4L4 1L-1 4Z" opacity="0"/>')
let a='translate('+ox+'px,'+oy+'px)'
layer.lastChild.animate([{transform:a,opacity:0},{transform:a+' translate('+(-d*6)+'px,-6px)',opacity:.93,offset:.18},{transform:a+' translate('+(-d*(13+i*6))+'px,42px) rotate(190deg) scale(.2)',opacity:0}],{delay:delay+120+i*26,duration:300+i*28,easing:'ease-in'})
}})
let badge=gWall.querySelector('.badge18')
if(badge)badge.animate([{opacity:1},{opacity:0}],{duration:160,delay:340,fill:'forwards'})
layer.animate([{opacity:1},{opacity:1}],{duration:650+34*(${H}-1)}).onfinish=()=>{
if(tok!==animTok||dead)return
done()
gWall.querySelector('.badge18')?.animate([{opacity:0,translate:(-d*30)+'px 0'},{opacity:1,translate:'0px 0'}],{duration:190,easing:'ease-out'})
}}
function demoExplode(prev,q,map,tok,done){
renderedIdx=-1
for(let u of q.hit)if(map[u])map[u].animate([{transform:'translate('+X(u)+'px,'+Y(u)+'px) scale(1)',opacity:1},{transform:'translate('+X(u)+'px,'+Y(u)+'px) scale(.45)',opacity:0}],{duration:280,fill:'forwards'})
let cores=prev.centers?.length?prev.centers:q.hit.filter(i=>map[i]).slice(0,12)
let html=q.hit.map(i=>'<rect x="'+(X(i)-50)+'" y="'+(Y(i)-50)+'" width="101" height="101" fill="url(#'+pfx+'heat)"/>').join('')
html+=cores.map(i=>'<g transform="translate('+X(i)+' '+Y(i)+')"><circle class="fxShock" r="37" fill="none" stroke="#ffedac" stroke-width="6"/>'+Array.from({length:10},(_,j)=>'<g transform="rotate('+(j*36+i)+')"><path class="fxSpark" d="M0 6v'+(13+(j*7)%20)+'" stroke="'+(j%2?'#ffca65':'#fff8db')+'" stroke-width="5" stroke-linecap="round"/></g>').join('')+'</g>').join('')
gFx.innerHTML=html
gFx.querySelectorAll('.fxShock').forEach(e=>e.animate([{transform:'scale(.6)',opacity:1},{transform:'scale(3.4)',opacity:0}],{duration:440,fill:'forwards'}))
gFx.querySelectorAll('.fxSpark').forEach((e,j)=>e.animate([{transform:'translateY(0)',opacity:1},{transform:'translateY('+(74+j%7*12)+'px)',opacity:0}],{duration:380+j%5*34,fill:'forwards',easing:'ease-out'}))
gFx.animate([{opacity:.12},{opacity:1,offset:.11},{opacity:.55,offset:.45},{opacity:0}],{duration:540,fill:'none'}).onfinish=()=>{if(tok===animTok&&!dead)done()}}
function paint(i,animate=false){
cancelAnims()
let tok=animTok
let prevIdx=idx
let prevStep=animate?steps[prevIdx]:null
idx=i
let st=steps[idx],q=st.s,prev=prevStep?.s
cap.textContent=st.label
dots.forEach((d,k)=>d.setAttribute('aria-pressed',String(k===idx)))
let isPush=!q.c&&!q.bomb&&!q.fog&&!q.standard&&prev&&(q.l!==prev.l||q.r!==prev.r)
let isCollapse=!!q.c&&prev&&(q.l!==prev.l||q.r!==prev.r)
let isBomb=!!(q.hit&&q.hit.length)&&prev
let mvOk=prev&&q.last&&prev.k+1===q.k
if(animate&&!reduced.matches&&prevStep&&!mvOk){
let fadeOut=svg.animate([{opacity:1},{opacity:.14}],{duration:170,easing:'ease-out',fill:'forwards'})
fadeOut.onfinish=()=>{
if(tok!==animTok||dead)return
paintStatic(st,idx)
svg.animate([{opacity:.14},{opacity:1}],{duration:220,easing:'ease-in',fill:'forwards'})
}
return}
if(animate&&!reduced.matches&&mvOk&&(isPush||isCollapse||isBomb)){
busy=true
if(renderedIdx!==prevIdx)paintStatic(prevStep,prevIdx)
let map=Array(${W*H}).fill(null)
gPieces.querySelectorAll('[data-i]').forEach(el=>{map[+el.dataset.i]=el})
let [a,b]=q.last,mover=map[a],victim=map[b],ease='cubic-bezier(.22,.72,.25,1)'
if(victim)victim.animate([{opacity:1},{opacity:0}],{duration:160,fill:'forwards'})
let finishPhase=()=>{if(tok===animTok&&!dead)paintStatic(st,idx)}
if(mover){
renderedIdx=-1
mover.setAttribute('transform','translate('+X(b)+' '+Y(b)+')')
mover.dataset.i=String(b)
let mx=(X(a)+X(b))/2,my=(Y(a)+Y(b))/2-14
let fl=mover.animate([{transform:'translate('+X(a)+'px,'+Y(a)+'px) scale(1)'},{transform:'translate('+mx+'px,'+my+'px) scale(1.08)',offset:.52},{transform:'translate('+X(b)+'px,'+Y(b)+'px) scale(1)'}],{duration:260,easing:ease})
map[b]=mover;map[a]=null
fl.onfinish=()=>{
if(tok!==animTok||dead)return
if(victim)victim.remove()
gMarks.innerHTML='<circle cx="'+X(a)+'" cy="'+Y(a)+'" r="16" fill="none" stroke="#346359" stroke-width="4" opacity=".7"/>'+frame(b,'#f7aa61')
if(isBomb)demoExplode(prev,q,map,tok,finishPhase)
else if(isCollapse)demoFall(prev,q,map,tok,finishPhase)
else demoPush(prev,q,map,tok,finishPhase)
}}else finishPhase()
return}
let visPrev=prev&&prev.fog?visible({...prev,end:''},prevStep.viewSide||1):null
let vis=paintStatic(st,idx)
if(!animate||!prev||reduced.matches)return
let ease='cubic-bezier(.22,.72,.25,1)'
if(mvOk){
let [a,b]=q.last,destIdx=q.dest>=0?q.dest:b
let mover=gPieces.querySelector('[data-i="'+destIdx+'"]')
if(mover&&(!vis||vis[b])){
let mx=(X(a)+X(b))/2,my=(Y(a)+Y(b))/2-16
mover.animate([
{transform:'translate('+X(a)+'px,'+Y(a)+'px) scale(1)'},
{transform:'translate('+mx+'px,'+my+'px) scale(1.085)'},
{transform:'translate('+X(b)+'px,'+Y(b)+'px) scale(1)'}
],{duration:340,easing:ease})
}
if(prev.b[b]&&prev.b[b]!=='.'&&(!vis||vis[b])){
gFx.insertAdjacentHTML('beforeend',pfxHtml('<g class="fxCap">'+piece(prev.b[b],b,false)+'</g>',pfx))
let capEl=gFx.lastElementChild
if(capEl)capEl.animate([{opacity:1,transform:'scale(1)'},{opacity:0,transform:'scale(.55)'}],{duration:220,easing:'ease-out',fill:'forwards'})
}}
if(q.fog&&vis&&visPrev){
let rev=''
for(let u=0;u<vis.length;u++)if(!visPrev[u]&&vis[u])rev+='<rect x="'+(X(u)-50)+'" y="'+(Y(u)-50)+'" width="100" height="100" fill="#0e141b" opacity=".82"/>'
if(rev){
gFx.insertAdjacentHTML('beforeend','<g class="fxFog">'+rev+'</g>')
let fe=gFx.lastElementChild
if(fe)fe.animate([{opacity:1},{opacity:0}],{duration:440,easing:'ease-out',fill:'forwards'})
}
gFog.querySelectorAll('line').forEach(ln=>{
ln.style.strokeDasharray='500'
ln.animate([{strokeDashoffset:'500',opacity:0},{strokeDashoffset:'0',opacity:.92}],{duration:440,easing:ease})
})
gFog.querySelectorAll('.chkRing').forEach(cr=>cr.animate([{transform:'scale(.5)',opacity:0},{transform:'scale(1)',opacity:1}],{duration:360,easing:ease}))
}}
function schedule(){
stop()
if(dead||reduced.matches||document.hidden)return
let delay=steps[idx].hold||2000
timer=setTimeout(()=>{if(dead||document.hidden)return;paint((idx+1)%steps.length,true);schedule()},delay)
}
function stop(){if(timer){clearTimeout(timer);timer=null}}
function onVis(){if(dead)return;if(document.hidden){stop();cancelAnims()}else{paint(idx,false);schedule()}}
function onLang(){if(!dead)setTimeout(()=>{steps=demoScenarios(kind,opts);cap.textContent=steps[idx].label},0)}
svg.onclick=()=>{if(dead||busy||!steps[idx]?.tap)return;let nxt=(idx+1)%steps.length;paint(nxt,true);schedule()}
document.addEventListener('visibilitychange',onVis)
$('lang')?.addEventListener('click',onLang)
dots.forEach((d,k)=>d.onclick=()=>{paint(k,true);schedule()})
paint(idx,false);schedule()
return {stop:()=>{dead=true;stop();cancelAnims();document.removeEventListener('visibilitychange',onVis);$('lang')?.removeEventListener('click',onLang)},setStep:i=>{paint(i,true);schedule()}}}
let arenaWorkerURL=null
function mountHeroArena(box,opts={}){
if(!box)return {stop(){}}
let pfx=opts.pfx||'hd-',dir=1,dead=false,animTok=0,timer=null,watchdog=null,worker=null
let cur,frames,histKeys,lastBySide
const openings=${isChess ? '[[52,36],[51,35],[62,45],[50,34]]' : '[[70,67],[64,67],[58,49],[88,69]]'}
box.innerHTML='<div class="liveDemo hero"><svg class="demoBoard" viewBox="0 0 ${BW} ${BH}" aria-hidden="true"></svg><div class="demoCtrl" data-local><span class="liveDot" aria-hidden="true"></span><span class="demoCap"></span></div></div>'
let svg=box.querySelector('svg'),cap=box.querySelector('.demoCap')
let defs=$('board').querySelector('defs').outerHTML.replaceAll('id="','id="'+pfx).replaceAll('url(#','url(#'+pfx)
svg.innerHTML=defs+'<rect width="${BW}" height="${BH}" fill="url(#'+pfx+'wood)"/><g class="dGrid" id="'+pfx+'grid">'+$('grid').innerHTML+'</g><g class="dRiver" id="'+pfx+'river"></g><g class="dWall"></g><g class="dTargets"></g><g class="dMarks"></g><g class="dPieces"></g><g class="dFog" pointer-events="none"></g><g class="dFx" pointer-events="none"></g>'
let gRiver=svg.querySelector('.dRiver'),gWall=svg.querySelector('.dWall'),gTgt=svg.querySelector('.dTargets'),gMarks=svg.querySelector('.dMarks'),gPieces=svg.querySelector('.dPieces'),gFx=svg.querySelector('.dFx')
function clearFx(){gFx.replaceChildren()}
function stopTimers(){if(timer){clearTimeout(timer);timer=null}if(watchdog){clearTimeout(watchdog);watchdog=null}}
function killWorker(){if(watchdog){clearTimeout(watchdog);watchdog=null}if(worker){try{worker.terminate()}catch{}worker=null}}
function cancelAnims(){animTok++;try{svg.getAnimations({subtree:true}).forEach(a=>a.cancel())}catch{}}
function resetState(flip=false){
if(flip)dir=-dir
cur=initial(3,dir,false,false,false,1,null,false,false)
frames=[cur];histKeys=[posKey(cur)];lastBySide={1:null,[-1]:null}}
function refreshCap(pushing=false){
if(pushing){cap.textContent=bi('大师 AI 对弈 · 推板前移，挤出即出局','Master AI · Wall pushes · Pushed off = out');return}
if(cur.end){
let en=cur.end==='红方胜'?'Red wins':cur.end==='白方胜'?'White wins':cur.end==='黑方胜'?'Black wins':'Draw'
cap.textContent=bi('大师 AI 对弈 · '+cur.end,'Master AI · '+en);return}
if(cur.k===0){cap.textContent=bi('大师 AI 对弈 · 即将开局','Master AI · Live');return}
let rem=cur.n-cur.k%cur.n
cap.textContent=bi('大师 AI 对弈 · 第 '+cur.k+' 步 · '+(rem===1?'下步挤压':'剩 '+rem+' 步挤压'),'Master AI · Move '+cur.k+' · '+(rem===1?'Push next move':rem+' to push'))}
function paintStatic(q){
let n=q.n-q.k%q.n
fitBoard(svg,q)
gRiver.innerHTML=river(q)
let wHtml=wallView(q,n)+badge17((q.d===1?q.l*100:(q.r+1)*100)-57*q.d,${BH},n,q)
gWall.innerHTML=pfxHtml(wHtml.replaceAll('rotate(180)','rotate(0)'),pfx)
gTgt.innerHTML=pfxHtml(sights(q),pfx)
let marks=''
if(q.last){
let [a,b]=q.last
marks+='<circle cx="'+X(a)+'" cy="'+Y(a)+'" r="16" fill="none" stroke="#346359" stroke-width="4" opacity=".7"/>'
let dj=q.dest>=0?q.dest:b
if(dj>=0)marks+=frame(dj,'#f7aa61')}
if(!q.end&&danger(q,q.t)){let ki=q.b.indexOf(q.t===1?'K':'k');if(ki>=0)marks+=frame(ki,'#ff5820')}
gMarks.innerHTML=marks
gPieces.innerHTML=pfxHtml(q.b.map((p,u)=>p==='.'?'':piece(p,u,false)).join(''),pfx)
clearFx();refreshCap(false)}
function arenaPush(prev,q,map,tok,done){
let d=prev.d,edge=d===1?prev.l:prev.r,length=prev.r-prev.l+1
let backing=gWall.children[1].cloneNode()
backing.setAttribute('x',d===1?-100:${BW});backing.setAttribute('width',100);gWall.prepend(backing)
let chute=gWall.children[1],ram=document.createElementNS(svg.namespaceURI,'g')
for(let el of Array.from(gWall.children))if(el!==backing&&el!==chute)ram.append(el)
gWall.append(ram)
const PUSH_DUR=620,PUSH_EASE='cubic-bezier(.32,.84,.28,1)'
let anims=[ram.animate([{transform:'translateX(0px)'},{transform:'translateX('+(100*d)+'px)'}],{duration:PUSH_DUR,easing:PUSH_EASE,fill:'forwards'})]
for(let i=0;i<${H};i++){
let n=0;while(n<length&&map[i*${W}+edge+d*n])n++
if(!n)continue
for(let j=0;j<n;j++){
let k=i*${W}+edge+d*j,node=map[k],lost=j===length-1,wDelay=j*14
if(lost){
let pos=(x,y,r,u)=>'translate('+(X(k)+d*x)+'px,'+(Y(k)+y)+'px) rotate('+d*r+'deg) scale('+u+',1)'
anims.push(node.animate([
{transform:pos(0,0,0,1),opacity:1,easing:PUSH_EASE},
{transform:pos(52,0,0,1),offset:.5,opacity:1,easing:'ease-in'},
{transform:pos(68,3,7,.88),offset:.68,opacity:1},
{transform:pos(96,18,27,.18),opacity:.08}
],{duration:PUSH_DUR+160,delay:wDelay,fill:'forwards'}))
gFx.insertAdjacentHTML('beforeend','<circle class="fxDrop" cx="'+(X(k)+d*58)+'" cy="'+Y(k)+'" r="22" fill="none" stroke="#ff8642" stroke-width="4" opacity="0"/>')
let ring=gFx.lastElementChild
if(ring)ring.animate([{transform:'scale(.75)',opacity:0},{transform:'scale(1.1)',opacity:.78,offset:.25},{transform:'scale(1.95)',opacity:0}],{duration:400,delay:wDelay+290,easing:'ease-out',fill:'forwards'})
}else{
node.animate([{transform:'translate('+X(k)+'px,'+Y(k)+'px)'},{transform:'translate('+(X(k)+100*d)+'px,'+Y(k)+'px)'}],{duration:Math.max(360,PUSH_DUR-wDelay),delay:wDelay,easing:PUSH_EASE,fill:'forwards'})
}}}
let pending=anims.length
const tick=()=>{if(--pending===0&&tok===animTok&&!dead)done()}
for(let a of anims)a.onfinish=tick}
function commitMove(prev,nxt){
if(dead||document.hidden)return
cur=nxt;frames.push(cur);histKeys.push(posKey(cur))
if(cur.last)lastBySide[prev.t]=cur.last
if(reduced.matches){paintStatic(cur);nextTurn();return}
cancelAnims();let tok=animTok
let isPush=cur.l!==prev.l||cur.r!==prev.r
if(isPush&&cur.last){
let map=Array(${W*H}).fill(null)
gPieces.querySelectorAll('[data-i]').forEach(el=>{map[+el.dataset.i]=el})
let [a,b]=cur.last,mover=map[a],victim=map[b],ease='cubic-bezier(.22,.72,.25,1)'
if(victim)victim.animate([{opacity:1},{opacity:0}],{duration:160,fill:'forwards'})
let finishPhase=()=>{if(tok!==animTok||dead)return;paintStatic(cur);nextTurn()}
if(mover){
mover.setAttribute('transform','translate('+X(b)+' '+Y(b)+')');mover.dataset.i=String(b)
let mx=(X(a)+X(b))/2,my=(Y(a)+Y(b))/2-14
let fl=mover.animate([{transform:'translate('+X(a)+'px,'+Y(a)+'px) scale(1)'},{transform:'translate('+mx+'px,'+my+'px) scale(1.08)',offset:.52},{transform:'translate('+X(b)+'px,'+Y(b)+'px) scale(1)'}],{duration:260,easing:ease})
map[b]=mover;map[a]=null
fl.onfinish=()=>{
if(tok!==animTok||dead)return
if(victim)victim.remove()
gMarks.innerHTML='<circle cx="'+X(a)+'" cy="'+Y(a)+'" r="16" fill="none" stroke="#346359" stroke-width="4" opacity=".7"/>'+frame(b,'#f7aa61')
refreshCap(true)
arenaPush(prev,cur,map,tok,finishPhase)
}}else finishPhase()
return}
paintStatic(cur)
if(cur.last){
let [a,b]=cur.last,destIdx=cur.dest>=0?cur.dest:b
let mover=gPieces.querySelector('[data-i="'+destIdx+'"]')
if(mover){
let mx=(X(a)+X(b))/2,my=(Y(a)+Y(b))/2-14
mover.animate([{transform:'translate('+X(a)+'px,'+Y(a)+'px) scale(1)'},{transform:'translate('+mx+'px,'+my+'px) scale(1.08)',offset:.52},{transform:'translate('+X(b)+'px,'+Y(b)+'px) scale(1)'}],{duration:280,easing:'cubic-bezier(.22,.72,.25,1)'})}
if(prev.b[b]&&prev.b[b]!=='.'){
gFx.insertAdjacentHTML('beforeend',pfxHtml('<g class="fxCap">'+piece(prev.b[b],b,false)+'</g>',pfx))
gFx.lastElementChild?.animate([{opacity:1,transform:'scale(1)'},{opacity:0,transform:'scale(.55)'}],{duration:200,easing:'ease-out',fill:'forwards'})}}
nextTurn()}
function nextTurn(){
stopTimers();killWorker()
if(dead||document.hidden)return
if(cur.end){
timer=setTimeout(()=>{
if(dead||document.hidden)return
let tok=++animTok
let fo=svg.animate([{opacity:1},{opacity:.14}],{duration:180,easing:'ease-out',fill:'forwards'})
fo.onfinish=()=>{
if(tok!==animTok||dead)return
resetState(true);paintStatic(cur)
svg.animate([{opacity:.14},{opacity:1}],{duration:220,easing:'ease-in',fill:'forwards'})
nextTurn()}},2600)
return}
if(cur.k===0){
timer=setTimeout(()=>{
if(dead||document.hidden)return
let pool=openings.filter(([a,b])=>play(cur,a,b))
let mv=pool.length?pool[Math.floor(Math.random()*pool.length)]:null
let nxt=mv?play(cur,mv[0],mv[1]):moves(cur,true)[0]
if(nxt){finish(nxt);commitMove(cur,nxt)}},700)
return}
let prev=cur,startMs=performance.now(),fallback=null
arenaWorkerURL??=URL.createObjectURL(new Blob([brain],{type:'text/javascript'}))
let w=worker=new Worker(arenaWorkerURL)
let doneMove=best=>{
if(w!==worker||dead||document.hidden)return
killWorker()
let m=best?.last,nxt=m&&play(prev,m[0],m[1],'qrbn'[best.promote||0])
nxt||=moves(prev,true)[0]
if(!nxt){cur.end='和棋';refreshCap(false);nextTurn();return}
finish(nxt);checkRepDraw(nxt,frames)
if(!nxt.end&&nxt.k>=160){nxt.end='和棋';nxt.drawReason='fifty'}
let wait=Math.max(120,950-(performance.now()-startMs))
timer=setTimeout(()=>{if(!dead&&!document.hidden&&prev===cur)commitMove(prev,nxt)},wait)}
w.onmessage=e=>{if(e.data?.partial)fallback=e.data.partial;else if(e.data?.best)doneMove(e.data.best)}
w.onerror=()=>doneMove(fallback)
watchdog=setTimeout(()=>doneMove(fallback),1450)
w.postMessage({position:prev,level:2,history:histKeys,lastOwn:lastBySide[prev.t]})}
function onVis(){if(dead)return;if(document.hidden){stopTimers();killWorker();cancelAnims()}else{paintStatic(cur);nextTurn()}}
function onLang(){if(!dead)setTimeout(()=>refreshCap(false),0)}
document.addEventListener('visibilitychange',onVis)
$('lang')?.addEventListener('click',onLang)
resetState(false);paintStatic(cur);nextTurn()
return {stop:()=>{dead=true;stopTimers();killWorker();cancelAnims();document.removeEventListener('visibilitychange',onVis);$('lang')?.removeEventListener('click',onLang)}}}
`.trim();
}

function patchHtmlV5(fileName, isChess) {
  let doc = fs.readFileSync(path.join(root, 'src', fileName), 'utf8');
  const tag = isChess ? 'chess' : 'xiangqi';
  const sideName = isChess ? '国际象棋' : '中国象棋';
  const sideEn = isChess ? 'Chess' : 'Xiangqi';

  // 1) CSS for real-board live demo, clean #hint bar, tabbed #rules, #roomIntro, dialog motion
  const v5Css = `
@keyframes dlgIn{from{opacity:0;transform:translateY(8px) scale(.985)}to{opacity:1;transform:none}}
dialog[open]{animation:dlgIn .18s cubic-bezier(.22,.72,.25,1)}
@keyframes warnBlink{0%,100%{opacity:.22}50%{opacity:.46}}
.demoWarn{animation:warnBlink 1s ease-in-out infinite}
.liveDemo{display:flex;flex-direction:column;align-items:center;gap:10px;width:100%;contain:layout style paint}
.liveDemo.compact{max-width:300px;margin:0 auto}
.liveDemo.hero{max-width:none;gap:12px}
.liveDemo.hero .demoBoard{max-width:100%;max-height:calc(100svh - 190px);border-radius:12px;box-shadow:0 0 0 1px #25282b,0 16px 38px -16px #0008}
.liveDemo.hero .demoCap{font-size:15px;font-weight:550;color:var(--ink)}
@keyframes livePulse{0%,100%{opacity:.4;transform:scale(.85)}50%{opacity:1;transform:scale(1.15)}}
.liveDot{width:7px;height:7px;border-radius:50%;background:var(--red);flex:none;animation:livePulse 1.8s ease-in-out infinite}
.demoBoard{display:block;width:100%;max-width:336px;max-height:290px;height:auto;border-radius:10px;background:#292d31;box-shadow:0 0 0 1px #25282b,0 10px 26px -12px #0006;font-family:var(--song);contain:layout style paint}
.demoBoard .stone,.demoBoard .figure,.demoBoard use{filter:none!important}
.demoBoard.canTap{cursor:pointer}
@keyframes tapPulse{0%,100%{transform:scale(.88);opacity:.62}50%{transform:scale(1.14);opacity:1}}
.demoTapRing{transform-box:fill-box;transform-origin:center;animation:tapPulse 1.4s ease-in-out infinite}
@media(prefers-reduced-motion:reduce){.demoTapRing,.liveDot{animation:none}}
.dFx g,.dFx circle,.dFx rect,.rFx g,.rFx circle,.rFx rect{transform-box:fill-box;transform-origin:center}
.demoCtrl{display:flex;align-items:center;justify-content:center;gap:10px;min-height:22px;width:100%;flex-wrap:wrap}
.demoDots{display:inline-flex;align-items:center;gap:6px}
.demoDot{width:8px;height:8px;min-width:8px;min-height:8px;padding:0;border-radius:99px;border:0;background:var(--line);cursor:pointer;transition:width .18s ease,background .18s ease}
.demoDot[aria-pressed=true]{width:20px;background:var(--red)}
.demoCap{font-size:13px;color:var(--muted);line-height:1.35}
#hint{display:flex!important;align-items:center;justify-content:space-between;gap:10px;margin:10px 0 6px;padding:0;background:none;border:0;font-size:13px;color:var(--muted);line-height:1.4}
#hint .hintTxt{flex:1;min-width:0}
#hintDemoBtn{flex:none;padding:4px 8px;min-height:28px;font-size:13px;font-weight:600;color:var(--red);border:0;background:transparent;border-radius:8px;white-space:nowrap}
#hintDemoBtn:hover{background:#ef7a2116}
#advanced{border-top:1px solid var(--line);margin-top:10px;padding-top:10px}
#blastMini{display:flex;align-items:center;gap:10px;margin:6px 0 2px;font-size:12px;color:var(--muted)}
#blastMini .mini{width:46px;height:auto;flex:none}
#rules,#roomIntro{width:min(440px,94vw);padding:20px 22px;max-height:92dvh;overflow:auto}
#rules .dialogTop,#roomIntro .dialogTop{display:flex;align-items:center;justify-content:space-between;gap:12px;margin:0 0 14px;padding:0;border:0;position:static;background:transparent}
#rules .dialogTop h2,#roomIntro .dialogTop h2{margin:0;font-size:20px;outline:none;white-space:nowrap;flex:1;text-align:left}
#rules .dialogTop button{width:34px!important;height:34px!important;min-width:34px!important;min-height:34px!important;padding:0!important;flex:none!important;display:inline-flex;align-items:center;justify-content:center;border-radius:99px;font-size:20px;line-height:1}
#riSkip{width:auto!important;flex:none!important;white-space:nowrap;padding:5px 14px!important;min-height:32px!important;font-size:13px;color:var(--muted);border:1px solid var(--line);background:transparent;border-radius:99px}
#rulesTabs{margin:0 0 14px;display:grid;grid-template-columns:repeat(5,1fr);gap:4px}
#rulesTabs button{font-size:13px;padding:7px 2px;min-height:36px;white-space:nowrap;color:var(--ink);border-color:var(--line);background:transparent}
#rulesTabs button[aria-pressed=true]{background:#303438;color:#fff;border-color:transparent;box-shadow:none}
#rulesStage,#riStage{margin:0 auto 12px;display:flex;justify-content:center}
#rulesCopy,#riDesc{margin:0 0 16px;font-size:14px;line-height:1.55;color:var(--muted);text-align:center}
#riMeta{margin:-6px 0 12px;font-size:13px;font-weight:600;color:var(--ink);text-align:center}
#riMeta:empty{display:none}
#riGo,#rulesClose{width:100%;min-height:44px;font-weight:650}
@media(prefers-color-scheme:dark){
#rulesTabs button[aria-pressed=true]{background:#e5e3de;color:#181a1d;border-color:transparent}
#hintDemoBtn{color:#ffaa78}
#riSkip{color:#bfbeb8;border-color:#ffffff2b}
}
@media(max-width:420px){
#rules,#roomIntro{padding:16px}
.demoBoard{max-width:252px}
#rulesTabs button{font-size:12px;padding:6px 1px}
#hint{flex-wrap:wrap}
}
`.trim();
  doc = replaceExact(doc, '</style><body', v5Css + '</style><body', `${tag} v5 css`);

  // 2) Clean up #pick slogan paragraph
  doc = replaceExact(
    doc,
    '<section id="homeDemo"></section><p>每隔几步，推板向前一格。挤出棋盘的棋子出局。</p>',
    '<section id="homeDemo"></section>',
    `${tag} clean pick slogan`
  );

  // 3) Remove redundant PRD heading "自定义规则机制" inside #advanced (if present) & add #blastMini
  doc = doc.replace('<div class="customHead">自定义规则机制</div>', '');
  doc = replaceExact(
    doc,
    '</div><p id="hint"></p>',
    '<div id="blastMini" hidden></div></div><p id="hint"></p>',
    `${tag} add blastMini`
  );

  // 4) Wire & rename menu button `玩法` -> `玩法规则` calling openRules()
  doc = replaceExact(
    doc,
    'onclick="$(\'rules\').showModal();$(\'rules\').scrollTop=0">',
    'type="button" id="rulesBtn">',
    `${tag} wire rulesBtn attr`
  );
  doc = replaceExact(doc, '</svg>玩法</button>', '</svg>玩法规则</button>', `${tag} rename rulesBtn`);

  // 5) Replace entire #rules dialog with clean tabbed real-board showcase + add #roomIntro dialog
  const r1 = doc.indexOf('<dialog id="rules">');
  const r2 = doc.indexOf('</dialog>', r1) + 9;
  if (r1 < 0 || r2 < r1) throw new Error(`[${tag}] missing #rules dialog`);
  const newRulesAndIntro = `<dialog id="rules"><div class="dialogTop"><h2 tabindex="-1" autofocus>玩法规则</h2><button type="button" aria-label="关闭窗口" onclick="$('rules').close()">×</button></div><div class="choices" id="rulesTabs" role="tablist" aria-label="玩法"><button type="button" aria-pressed="false">常规</button><button type="button" aria-pressed="true">挤压</button><button type="button" aria-pressed="false">坍塌</button><button type="button" aria-pressed="false">轰炸</button><button type="button" aria-pressed="false">迷雾</button></div><div id="rulesStage"></div><p id="rulesCopy"></p><button type="button" id="rulesClose" class="dark" onclick="$('rules').close()">知道了</button></dialog><dialog id="roomIntro"><div class="dialogTop"><h2 id="riTitle" tabindex="-1"></h2><button type="button" id="riSkip">跳过</button></div><p id="riMeta"></p><div id="riStage"></div><p id="riDesc"></p><button type="button" id="riGo" class="dark">开始对局</button></dialog>`;
  doc = doc.slice(0, r1) + newRulesAndIntro + doc.slice(r2);

  // 6) Split script
  const sStart = doc.indexOf('<script>') + 8;
  const sEnd = doc.lastIndexOf('</script>');
  let js = doc.slice(sStart, sEnd);

  // 7) Inject real-board demo engine + openRules() + openRoomIntro() right before `let fogWait=false`
  const engineJs = makeDemoEngineJs(isChess);
  const helpersJs = `
${engineJs}
let homeDemoCtl=null,rulesDemoCtl=null,riDemoCtl=null,rulesTab=1
const MODE_NAMES_ZH=['常规','挤压','坍塌','轰炸','迷雾']
const MODE_NAMES_EN=['Standard','Push','Collapse','Blast','Fog']
function modeSummary(k){
if(k===0)return western?bi('标准规则，须解将，支持易位、过路兵与逼和。','Standard chess. Resolve check; castling, en passant & stalemate.'):bi('传统规则，须应将、禁照面，无棋盘机关。','Classic Xiangqi. Resolve check, no facing generals.')
if(k===1)return bi('倒计时归零，先落子，推板再前移一列；挤出棋盘即出局。','When the timer hits 0, move first, then the wall pushes one file.')
if(k===2)return bi('倒计时归零，先落子，边列下陷；格上棋子全部出局。','When the timer hits 0, move first, then the edge file sinks.')
if(k===3)return bi('倒计时归零，先落子，橙色区域清场；区内棋子出局。','When the timer hits 0, move first, then marked squares clear.')
return western?bi('仅见己方视野，王受击预警且隐去来源，吃王即胜。','Own vision only. Attack alert hides source; capture the king.'):bi('仅见己方视野，将受击预警且隐去来源，吃将即胜。','Own vision only. Attack alert hides source; capture the general.')}
function currentModeKind(st=s){return st?.standard?0:st?.fog?4:st?.bomb?3:st?.c?2:1}
function selectRulesTab(k){
rulesTab=k
if($('rulesTabs'))Array.from($('rulesTabs').children).forEach((b,i)=>b.setAttribute('aria-pressed',String(i===k)))
if($('rulesCopy'))$('rulesCopy').textContent=modeSummary(k)
rulesDemoCtl?.stop()
let fcDemo=s?.fog?(s.fogCheck??1):(choice?.stylePick===5?choice.fogCheckPick:1)
if($('rulesStage'))rulesDemoCtl=mountLiveDemo($('rulesStage'),k,{pfx:'rl-',dir:s?.d||1,fogCheck:fcDemo})
}
function openRules(k){
let target=Number.isInteger(k)?k:currentModeKind(s)
if(!$('rules').open)$('rules').showModal()
$('rules').scrollTop=0
selectRulesTab(target)
}
function openRoomIntro(st,sideT,clk){
let k=currentModeKind(st)
let title=enUI()?MODE_NAMES_EN[k]+' ${sideEn}':MODE_NAMES_ZH[k]+'${sideName}'
$('riTitle').textContent=title
let parts=[]
if(!st.standard&&!st.fog){
let dirTxt=st.shuffle?bi('随机侧','random side'):(st.d===1?bi('向右','right'):bi('向左','left'))
parts.push(st.bomb?bi('每 '+st.n+' 步轰炸','Blast every '+st.n):bi('每 '+st.n+' 步'+dirTxt,'Every '+st.n+' · '+dirTxt))
}
if(clk&&clk.base){
let mins=Math.round(clk.base/60000),inc=Math.round((clk.inc||0)/1000)
parts.push(mins+bi('分','m')+(inc?' +'+inc+bi('秒','s'):''))
}
parts.push(sideT===0?bi('观战','Spectating'):bi('你执'+(sideT>0?(western?'白':'红'):'黑'),sideT>0?(western?'White':'Red'):'Black'))
$('riMeta').textContent=parts.join(' · ')
$('riDesc').textContent=modeSummary(k)
riDemoCtl?.stop()
if(!$('roomIntro').open)$('roomIntro').showModal()
riDemoCtl=mountLiveDemo($('riStage'),k,{pfx:'ri-',dir:st.d||1,fogCheck:st.fogCheck??1})
}
let jitTimer=null
function maybeJitTip(){
if(document.body.classList.contains('starting')||!s||s.end||drawOffer||recentEvent||moving||s.standard)return
let key='',msg=''
if(s.fog){
let alerted=s.fogCheck===1&&((me!==0&&danger(s,me))||(mode===1&&danger(s,s.t)))
if(alerted){key='jit-fog-hb';msg=western?bi('王受攻击，来源藏在迷雾中','King under attack · Source hidden in fog'):bi('将受攻击，来源藏在迷雾中','General under attack · Source hidden in fog')}
}else{
let rem=s.n-s.k%s.n
if(rem===1&&s.bomb){key='jit-bomb';msg=bi('下步落子后，橙格全部清场','Next move blasts the marked zone')}
else if(rem===1&&s.c&&s.l<s.r){key='jit-collapse';msg=bi('下步落子后，边列连子下陷','Next move collapses the edge file')}
else if(rem===1&&!s.c&&s.l<s.r){key='jit-squeeze';msg=((reversed()?-s.d:s.d)===1?bi('下步落子后，推板右移一列','Next move pushes the wall right'):bi('下步落子后，推板左移一列','Next move pushes the wall left'))}
}
if(!key)return
let el=$('boardEvent');if(!el||el.textContent)return
try{if(localStorage.getItem(key))return;localStorage.setItem(key,'1')}catch{return}
say(el,msg)
clearTimeout(jitTimer)
jitTimer=setTimeout(()=>{if(!recentEvent&&el.textContent===msg)say(el,'')},4200)
}
`.trim();
  js = replaceExact(
    js,
    'let fogWait=false,reviewFogSide=0',
    helpersJs + '\nlet fogWait=false,reviewFogSide=0',
    `${tag} inject v5 demo engine`
  );

  // 8) Wire #homeDemo to real-board live demo & clean up on close/submit
  js = replaceExact(
    js,
    "$('homeDemo').innerHTML=demo(1)",
    "if(!$('pick').hidden&&!homeDemoCtl){homeDemoCtl=mountHeroArena($('homeDemo'),{pfx:'hd-'})}",
    `${tag} mount real homeDemo`
  );

  // 9) Wire #rulesBtn, #rulesTabs, #rules close, #roomIntro buttons & close
  js = replaceExact(
    js,
    "$('confirmGo').onclick=()=>{$('confirmNew').close();$('settings').showModal()}",
    `$('confirmGo').onclick=()=>{$('confirmNew').close();$('settings').showModal()}
if($('rulesBtn'))$('rulesBtn').onclick=()=>openRules()
if($('rulesTabs'))Array.from($('rulesTabs').children).forEach((b,i)=>b.onclick=()=>selectRulesTab(i))
if($('rules'))$('rules').addEventListener('close',()=>{rulesDemoCtl?.stop();rulesDemoCtl=null})
function closeRoomIntro(){riDemoCtl?.stop();riDemoCtl=null;if($('roomIntro').open)$('roomIntro').close();B.focus({preventScroll:true})}
if($('riSkip'))$('riSkip').onclick=closeRoomIntro
if($('riGo'))$('riGo').onclick=closeRoomIntro
if($('roomIntro'))$('roomIntro').addEventListener('close',()=>{riDemoCtl?.stop();riDemoCtl=null})`,
    `${tag} wire rules and roomIntro`
  );

  // 10) Replace #hint fake 2-row SVG with clean 1-line summary + "查看演示 ›" button
  const oldHintBlock = isChess
    ? ` let desc=kind===0?['标准国际象棋规则。须解将，支持王车易位、吃过路兵、升变与逼和。','Standard chess rules. Resolve check; includes castling, en passant, promotion & stalemate.']:kind===4?['仅见己方视野，将军提示进攻线路，吃王即胜。','Own vision only. Check shows attack line; capture king to win.']:kind===2?['边列连同棋子一起下陷','The outer file sinks']:custom&&choice.directions===2?['随机选一侧挤压','Push from a random side']:custom&&choice.directions===1?['向左挤压一列','Push left one file']:['向右挤压一列','Push right one file']
 $('hint').dataset.local=''
 $('hint').textContent=kind===0||kind===4?bi(desc[0],desc[1]):bi((interval?'每 '+interval+' 步，':'')+desc[0],desc[1]+(interval?' every '+interval+' moves':''))
 $('hint').insertAdjacentHTML('afterbegin',demo(kind));$('blastPanel').hidden=kind!==3`
    : ` let desc=kind===0?['传统中国象棋规则。须应将、禁将帅照面，无缩圈或轰炸机关。','Classic Xiangqi rules. Resolve check, no facing generals, no board hazards.']:kind===4?['仅见己方视野，将军提示进攻线路，吃将即胜。','Own vision only. Check shows attack line; capture general to win.']:kind===2?['边列连同棋子一起下陷','The outer file sinks']:custom&&choice.directions===2?['随机选一侧挤压','Push from a random side']:custom&&choice.directions===1?['向左挤压一列','Push left one file']:['向右挤压一列','Push right one file']
 $('hint').dataset.local=''
 $('hint').textContent=kind===0||kind===4?bi(desc[0],desc[1]):bi((interval?'每 '+interval+' 步，':'')+desc[0],desc[1]+(interval?' every '+interval+' moves':''))
 $('hint').insertAdjacentHTML('afterbegin',demo(kind));$('blastPanel').hidden=kind!==3`;

  const newHintBlock = ` let desc=kind===0?[${isChess ? "'标准规则，无棋盘机关。','Standard rules, no hazards.'" : "'传统规则，无棋盘机关。','Classic rules, no hazards.'"}]:kind===4?[${isChess ? "'仅见己方视野，吃王即胜。','Own vision, capture king.'" : "'仅见己方视野，吃将即胜。','Own vision, capture general.'"}]:kind===3?['清场橙区，区内出局。','Clear marked zone.']:kind===2?['边列下陷，格上出局。','Edge file sinks.']:custom&&choice.directions===2?['随机一侧推板，挤出出局。','Random side pushes off.']:custom&&choice.directions===1?['推板左移一列，挤出出局。','Push left, off = out.']:['推板右移一列，挤出出局。','Push right, off = out.']
 let ht=kind===0||kind===4?bi(desc[0],desc[1]):bi((interval?'每 '+interval+' 步，':'')+desc[0],desc[1]+(interval?' every '+interval+' moves':''))
 $('hint').dataset.local=''
 $('hint').innerHTML='<span class="hintTxt">'+ht+'</span><button type="button" id="hintDemoBtn">'+bi('查看演示 ›','Demo ›')+'</button>'
 $('hintDemoBtn').onclick=()=>openRules(kind)
 $('blastPanel').hidden=kind!==3`;
  js = replaceExact(js, oldHintBlock, newHintBlock, `${tag} clean #hint bar`);

  js = replaceExact(
    js,
    "if(recentEvent)notice18(...recentEvent)\n}",
    "if(recentEvent)notice18(...recentEvent);else maybeJitTip()\n}",
    `${tag} updateClock jit tip`
  );
  js = replaceExact(
    js,
    "bi('迷雾 · 吃将即胜','Fog · Capture the general')));return}",
    "bi('迷雾 · 吃将即胜','Fog · Capture the general')));maybeJitTip();return}",
    `${tag} updateClock fog jit tip`
  );
  // 11) Redirect preview() mini blast grid into #blastMini so #hint isn't clobbered
  js = replaceExact(
    js,
    "$('hint').innerHTML=`<svg class=\"mini\" viewBox=\"0 0 ${W*10} ${H*10}\">${fill}</svg><span>${bi((choice.stylePick===5?'':'每 5 步，')+(z.lines?'随机轰炸整行或整列':'轰炸双方标记区'),(z.lines?'Blast rows or columns':'Blast both marked areas')+(choice.stylePick===5?'':' every 5 moves'))}</span>`",
    "let bm=$('blastMini');if(bm){bm.hidden=false;bm.innerHTML=`<svg class=\"mini\" viewBox=\"0 0 ${W*10} ${H*10}\">${fill}</svg><span>${bi((choice.stylePick===5?'':'每 5 步，')+(z.lines?'随机轰炸整行或整列':'轰炸标记区'),(z.lines?'Blast rows/cols':'Blast marked zone')+(choice.stylePick===5?'':' every 5 moves'))}</span>`}",
    `${tag} preview to blastMini`
  );

  // 12) Mark host room as already seen so host never gets #roomIntro; stop homeDemo on game start
  js = replaceExact(
    js,
    "resetBook();if(id){clock=null;awaitingSeat=true;join();",
    "homeDemoCtl?.stop();resetBook();if(id){try{sessionStorage.setItem('intro-'+id,'1')}catch{}clock=null;awaitingSeat=true;join();",
    `${tag} host mark intro seen`
  );

  // 13) Trigger skippable #roomIntro automatically for friend joining a room
  const sideKey = isChess ? 'wside-' : 'side-';
  js = replaceExact(
    js,
    `let changed=disconnected||me!==out.t||ready!==out.ready;me=out.t;ready=out.ready;if(me===-1)localStorage.setItem('${sideKey}'+id,'black');disconnected=false`,
    `let changed=disconnected||me!==out.t||ready!==out.ready;me=out.t;ready=out.ready;if(me===-1)localStorage.setItem('${sideKey}'+id,'black');disconnected=false
if(id&&!out.s.end&&!document.querySelector('dialog[open]')){let ik='intro-'+id,seen=false;try{seen=!!sessionStorage.getItem(ik)}catch{};if(!seen){try{sessionStorage.setItem(ik,'1')}catch{};openRoomIntro(out.s,out.t,out.clock)}}`,
    `${tag} friend roomIntro trigger`
  );

  // 14) Guard examples() since #rules now uses tabbed real-board showcase
  js = replaceExact(
    js,
    "$('examples').innerHTML=names.map((t,i)=>'<h3>'+t+'</h3>'+demo(i)+'<p>'+desc[i]+'</p>').join('')",
    "let el=$('examples');if(!el)return;el.innerHTML=names.map((t,i)=>'<h3>'+t+'</h3>'+demo(i)+'<p>'+desc[i]+'</p>').join('')",
    `${tag} guard examples()`
  );

  // 14b) Upgrade Replay #reviewBoard to real persistent-layer animated board!
  const BW_R = isChess ? 800 : 900;
  const BH_R = isChess ? 800 : 1000;
  const W_R = isChess ? 8 : 9;
  const H_R = isChess ? 8 : 10;
  const revHelpers = `
let reviewAnimTok=0,reviewPrevPtr=-1,reviewPrevBook=null,reviewPrevFog=null
function ensureReviewLayers(svg){
if(svg.querySelector('.rPieces'))return svg
let defs=$('board').querySelector('defs').outerHTML.replaceAll('id="','id="re-').replaceAll('url(#','url(#re-')
svg.innerHTML=defs+'<rect width="${BW_R}" height="${BH_R}" fill="url(#re-wood)"/><g class="rGrid" id="re-grid">'+$('grid').innerHTML+'</g><g class="rRiver" id="re-river"></g><g class="rWall"></g><g class="rTargets"></g><g class="rMarks"></g><g class="rVision" pointer-events="none"></g><g class="rPieces"></g><g class="rFog" pointer-events="none"></g><g class="rFx" pointer-events="none"></g>'
return svg}
function cancelReviewAnims(){
reviewAnimTok++
let rb=$('reviewBoard');if(!rb)return
try{rb.getAnimations({subtree:true}).forEach(a=>a.cancel())}catch{}}
function revFloor(svg,gWall,edge,q,fall=false,dOv=null){
let x=edge*100,h=${BH_R},layer=document.createElementNS(svg.namespaceURI,'g')
layer.setAttribute('class','pit17');layer.setAttribute('transform','translate('+x+' 0)')
let d=dOv!=null?dOv:((edge===q.l&&!fall)||(fall&&edge<q.l)?1:-1)
layer.innerHTML=pfxHtml(well18(d===1?100:0,h,d),'re-')
for(let y=0;y<${H_R};y++){
let top=y*100
layer.insertAdjacentHTML('beforeend','<g transform="translate(0 '+top+')"><g class="slab17"><rect width="100" height="100" fill="#191c20" y="7"/><rect width="100" height="100" fill="#454951" y="3"/><svg width="100" height="100" viewBox="'+x+' '+top+' 100 100" overflow="hidden"><rect width="${BW_R}" height="'+h+'" fill="url(#re-wood)"/><use href="#re-grid"/><use href="#re-river"/></svg><rect x="1" y="1" width="98" height="98" fill="#ed7229" fill-opacity="'+(fall?0:.12)+'" stroke="'+(fall?'#16191d':'#ed833e')+'" stroke-width="2"/><path d="M2 97V2H98" stroke="#ffffff45" fill="none" stroke-width="2"/><rect class="shade18" width="100" height="100" fill="url(#re-shade18)" opacity="0"/></g></g>')
}
gWall.append(layer);if(!fall)layer.classList.add('quake17');return layer}
function paintReviewStatic(svg,q,rGlobal,rVis,rSide){
ensureReviewLayers(svg)
let gRiver=svg.querySelector('.rRiver'),gWall=svg.querySelector('.rWall'),gTgt=svg.querySelector('.rTargets'),gMarks=svg.querySelector('.rMarks'),gVis=svg.querySelector('.rVision'),gPieces=svg.querySelector('.rPieces'),gFog=svg.querySelector('.rFog'),gFx=svg.querySelector('.rFx')
let n=q.n-q.k%q.n
gRiver.innerHTML=river(q)
let turned=svg.classList.contains('turned')
let wHtml=wallView(q,n)+(!q.c&&!q.bomb&&!q.fog&&!q.standard?badge17((q.d===1?q.l*100:(q.r+1)*100)-57*q.d,${BH_R},n,q):'')
gWall.innerHTML=pfxHtml(turned?wHtml:wHtml.replaceAll('rotate(180)','rotate(0)'),'re-')
if(q.c&&!q.bomb&&!q.fog&&!q.standard&&n===1&&!q.end&&q.l<q.r)revFloor(svg,gWall,q.d>0?q.l:q.r,q,false,q.d>0?1:-1)
gTgt.innerHTML=pfxHtml(sights(q),'re-')
let rDest=q.dest>=0&&(!rVis||rVis[q.dest])?frame(q.dest,'#28755b'):''
gMarks.innerHTML=rDest
gVis.innerHTML=rGlobal?pfxHtml(dualFogView(q),'re-'):''
gPieces.innerHTML=pfxHtml(q.b.map((p,i)=>p==='.'||rVis&&!rVis[i]?'':piece(p,i,false)).join(''),'re-')
let rFog=rVis?fogView(q,rVis)+checkOverlay({...q,end:''},rSide):(rGlobal?checkOverlay({...q,end:''},q.t):'')
gFog.innerHTML=pfxHtml(rFog,'re-')
gFx.replaceChildren()}
function revPush(svg,prev,q,map,tok,done){
let gWall=svg.querySelector('.rWall'),gFx=svg.querySelector('.rFx')
let d=prev.d,edge=d===1?prev.l:prev.r,length=prev.r-prev.l+1
let backing=gWall.children[1].cloneNode()
backing.setAttribute('x',d===1?-100:${BW_R});backing.setAttribute('width',100);gWall.prepend(backing)
let chute=gWall.children[1],ram=document.createElementNS(svg.namespaceURI,'g')
for(let el of Array.from(gWall.children))if(el!==backing&&el!==chute)ram.append(el)
gWall.append(ram)
const PUSH_DUR=620,PUSH_EASE='cubic-bezier(.32,.84,.28,1)'
let anims=[ram.animate([{transform:'translateX(0px)'},{transform:'translateX('+(100*d)+'px)'}],{duration:PUSH_DUR,easing:PUSH_EASE,fill:'forwards'})]
for(let i=0;i<${H_R};i++){
let n=0;while(n<length&&map[i*${W_R}+edge+d*n])n++
if(!n)continue
for(let j=0;j<n;j++){
let k=i*${W_R}+edge+d*j,node=map[k],lost=j===length-1,wDelay=j*14
if(lost){
let pos=(x,y,r,u)=>'translate('+(X(k)+d*x)+'px,'+(Y(k)+y)+'px) rotate('+d*r+'deg) scale('+u+',1)'
anims.push(node.animate([
{transform:pos(0,0,0,1),opacity:1,easing:PUSH_EASE},
{transform:pos(52,0,0,1),offset:.5,opacity:1,easing:'ease-in'},
{transform:pos(68,3,7,.88),offset:.68,opacity:1},
{transform:pos(96,18,27,.18),opacity:.08}
],{duration:PUSH_DUR+160,delay:wDelay,fill:'forwards'}))
gFx.insertAdjacentHTML('beforeend','<circle class="fxDrop" cx="'+(X(k)+d*58)+'" cy="'+Y(k)+'" r="22" fill="none" stroke="#ff8642" stroke-width="4" opacity="0"/>')
let ring=gFx.lastElementChild
if(ring)ring.animate([{transform:'scale(.75)',opacity:0},{transform:'scale(1.1)',opacity:.78,offset:.25},{transform:'scale(1.95)',opacity:0}],{duration:400,delay:wDelay+290,easing:'ease-out',fill:'forwards'})
}else{
node.animate([{transform:'translate('+X(k)+'px,'+Y(k)+'px)'},{transform:'translate('+(X(k)+100*d)+'px,'+Y(k)+'px)'}],{duration:Math.max(360,PUSH_DUR-wDelay),delay:wDelay,easing:PUSH_EASE,fill:'forwards'})
}}}
let pending=anims.length
const tick=()=>{if(--pending===0&&tok===reviewAnimTok)done()}
for(let a of anims)a.onfinish=tick}
function revFall(svg,prev,q,map,tok,done){
let gWall=svg.querySelector('.rWall')
let edge=q.l!==prev.l?prev.l:prev.r,d=edge===prev.l?1:-1
gWall.querySelector('.pit17')?.remove()
let layer=revFloor(svg,gWall,edge,prev,true,d)
let clamp=v=>Math.min(1,Math.max(0,v))
layer.querySelectorAll('.slab17').forEach((tile,y)=>{
let k=y*${W_R}+edge,delay=y*28,sign=y%2?1:-1
let opts={duration:520,delay,fill:'forwards'},faces=[],men=[],shade=[]
for(let j=0;j<=14;j++){
let t=j/14,u=clamp((t-.11)/.89),z=u*u,depth=1/(1+2.8*z)
let tilt=(.82+.1*sign)*u*u*3.25,spin=d*sign*(.06*u+.31*z)
let dx=-d*13*z,dy=43*z,matrix=(a,b,c)=>'rotate('+a+'rad) scale('+b+','+c+')'
let stress=Math.sin(t*42)*clamp(1-4*t)*2.2
faces.push({transform:'translate('+(dx+stress)+'px,'+dy+'px) '+matrix(spin,depth,depth*Math.cos(tilt)),opacity:1-clamp((t-.78)/.22)})
shade.push({opacity:clamp(u*1.18)})
let v=clamp((t-.19)/.81),scale=1/(1+2.4*v*v)
men.push({transform:'translate('+(X(k)+dx+sign*7*v)+'px,'+(Y(k)+dy-12*Math.sin(v*Math.PI))+'px) '+matrix(-sign*v*v*.95,scale,scale*Math.cos(1.32*v*v)),opacity:1-clamp((v-.52)/.46)})
}
tile.style.transformOrigin='50px 50px'
tile.animate(faces,opts);tile.querySelector('.shade18').animate(shade,opts)
if(map[k])map[k].animate(men,opts)
})
layer.animate([{opacity:1},{opacity:1}],{duration:540+28*(${H_R}-1)}).onfinish=()=>{if(tok===reviewAnimTok)done()}}
function revExplode(svg,prev,q,map,tok,done){
let gFx=svg.querySelector('.rFx')
for(let u of q.hit)if(map[u])map[u].animate([{transform:'translate('+X(u)+'px,'+Y(u)+'px) scale(1)',opacity:1},{transform:'translate('+X(u)+'px,'+Y(u)+'px) scale(.45)',opacity:0}],{duration:260,fill:'forwards'})
let cores=prev.centers?.length?prev.centers:q.hit.filter(i=>map[i]).slice(0,10)
let html=q.hit.map(i=>'<rect x="'+(X(i)-50)+'" y="'+(Y(i)-50)+'" width="101" height="101" fill="url(#re-heat)"/>').join('')
html+=cores.map(i=>'<g transform="translate('+X(i)+' '+Y(i)+')"><circle class="fxShock" r="37" fill="none" stroke="#ffedac" stroke-width="6"/>'+Array.from({length:8},(_,j)=>'<g transform="rotate('+(j*45+i)+')"><path class="fxSpark" d="M0 6v'+(13+(j*7)%18)+'" stroke="'+(j%2?'#ffca65':'#fff8db')+'" stroke-width="5" stroke-linecap="round"/></g>').join('')+'</g>').join('')
gFx.innerHTML=html
gFx.querySelectorAll('.fxShock').forEach(e=>e.animate([{transform:'scale(.6)',opacity:1},{transform:'scale(3.2)',opacity:0}],{duration:400,fill:'forwards'}))
gFx.querySelectorAll('.fxSpark').forEach((e,j)=>e.animate([{transform:'translateY(0)',opacity:1},{transform:'translateY('+(70+j%7*10)+'px)',opacity:0}],{duration:340+j%5*30,fill:'forwards',easing:'ease-out'}))
gFx.animate([{opacity:.15},{opacity:1,offset:.12},{opacity:.5,offset:.48},{opacity:0}],{duration:460}).onfinish=()=>{if(tok===reviewAnimTok)done()}}
`.trim();

  js = replaceExact(
    js,
    "function openReview(rec){",
    revHelpers + "\nfunction openReview(rec){reviewPrevPtr=-1;reviewPrevBook=null;reviewPrevFog=null;cancelReviewAnims();",
    `${tag} inject review animation engine`
  );
  js = replaceExact(
    js,
    `let rDest=q.dest>=0&&(!rVis||rVis[q.dest])?frame(q.dest,'#28755b'):''
let rFog=rVis?fogView(q,rVis)+checkOverlay({...q,end:''},reviewFogSide):(rGlobal?checkOverlay({...q,end:''},q.t):'')
$('reviewBoard').innerHTML=($('board').querySelector('defs').outerHTML+'<rect width="${BW_R}" height="${BH_R}" fill="url(#wood)"/>'+$('grid').innerHTML+river(q)+wallView(q,q.n-q.k%q.n)+(rGlobal?dualFogView(q):'')+rDest+q.b.map((p,i)=>p==='.'||rVis&&!rVis[i]?'':piece(p,i,false)).join('')+rFog+sights(q)).replaceAll('id="','id="re-').replaceAll('url(#','url(#re-').replaceAll('href="#model','href="#re-model')
}`,
    `let rb=$('reviewBoard')
cancelReviewAnims()
let tok=reviewAnimTok
let canAnim=!reduced.matches&&reviewPrevBook===viewBook&&reviewPrevFog===reviewFogSide&&reviewPrevPtr>=0&&Math.abs(k-reviewPrevPtr)===1
let prev=canAnim?shown[reviewPrevPtr]:null
reviewPrevPtr=k;reviewPrevBook=viewBook;reviewPrevFog=reviewFogSide
if(canAnim&&prev&&k>0&&q.last&&prev.k+1===q.k){
let isPush=!q.c&&!q.bomb&&!q.fog&&!q.standard&&(q.l!==prev.l||q.r!==prev.r)
let isCollapse=!!q.c&&(q.l!==prev.l||q.r!==prev.r)
let isBomb=!!(q.hit&&q.hit.length)
let finishR=()=>{if(tok===reviewAnimTok)paintReviewStatic(rb,q,rGlobal,rVis,reviewFogSide)}
if(isPush||isCollapse||isBomb){
let pVis=viewBook?.base?.fog&&(reviewFogSide===1||reviewFogSide===-1)?visible({...prev,end:''},reviewFogSide):null
paintReviewStatic(rb,prev,rGlobal,pVis,reviewFogSide)
let map=Array(${W_R*H_R}).fill(null)
rb.querySelectorAll('.rPieces [data-i]').forEach(el=>{map[+el.dataset.i]=el})
let [a,b]=q.last,mover=map[a],victim=map[b],ease='cubic-bezier(.22,.72,.25,1)'
if(victim)victim.animate([{opacity:1},{opacity:0}],{duration:140,fill:'forwards'})
if(mover){
mover.setAttribute('transform','translate('+X(b)+' '+Y(b)+')')
mover.dataset.i=String(b)
let mx=(X(a)+X(b))/2,my=(Y(a)+Y(b))/2-(rb.classList.contains('turned')?-12:12)
let fl=mover.animate([{transform:'translate('+X(a)+'px,'+Y(a)+'px) scale(1)'},{transform:'translate('+mx+'px,'+my+'px) scale(1.08)',offset:.52},{transform:'translate('+X(b)+'px,'+Y(b)+'px) scale(1)'}],{duration:220,easing:ease})
map[b]=mover;map[a]=null
if(q.rook&&map[q.rook[0]]){let [ri,rj]=q.rook;map[ri].setAttribute('transform','translate('+X(rj)+' '+Y(rj)+')');map[ri].dataset.i=String(rj);map[ri].animate([{transform:'translate('+X(ri)+'px,'+Y(ri)+'px)'},{transform:'translate('+X(rj)+'px,'+Y(rj)+'px)'}],{duration:220,easing:ease});map[rj]=map[ri];map[ri]=null}
fl.onfinish=()=>{
if(tok!==reviewAnimTok)return
if(victim)victim.remove()
if(isBomb)revExplode(rb,prev,q,map,tok,finishR)
else if(isCollapse)revFall(rb,prev,q,map,tok,finishR)
else revPush(rb,prev,q,map,tok,finishR)
}}else finishR()
return}
let pVis=viewBook?.base?.fog&&(reviewFogSide===1||reviewFogSide===-1)?visible({...prev,end:''},reviewFogSide):null
paintReviewStatic(rb,q,rGlobal,rVis,reviewFogSide)
let ease='cubic-bezier(.22,.72,.25,1)'
let [a,b]=q.last,destIdx=q.dest>=0?q.dest:b
let mover=rb.querySelector('.rPieces [data-i="'+destIdx+'"]')
if(mover&&(!rVis||rVis[b])){
let mx=(X(a)+X(b))/2,my=(Y(a)+Y(b))/2-(rb.classList.contains('turned')?-12:12)
mover.animate([{transform:'translate('+X(a)+'px,'+Y(a)+'px) scale(1)'},{transform:'translate('+mx+'px,'+my+'px) scale(1.08)',offset:.52},{transform:'translate('+X(b)+'px,'+Y(b)+'px) scale(1)'}],{duration:260,easing:ease})
}
if(q.rook){let [ri,rj]=q.rook,rk=rb.querySelector('.rPieces [data-i="'+rj+'"]');if(rk&&(!rVis||rVis[rj]))rk.animate([{transform:'translate('+X(ri)+'px,'+Y(ri)+'px)'},{transform:'translate('+X(rj)+'px,'+Y(rj)+'px)'}],{duration:260,easing:ease})}
let gFx=rb.querySelector('.rFx')
if(prev.b[b]&&prev.b[b]!=='.'&&(!rVis||rVis[b])){
gFx.insertAdjacentHTML('beforeend',pfxHtml('<g class="fxCap">'+piece(prev.b[b],b,false)+'</g>','re-'))
gFx.lastElementChild?.animate([{opacity:1,transform:'scale(1)'},{opacity:0,transform:'scale(.55)'}],{duration:200,easing:'ease-out',fill:'forwards'})
}
if(q.fog&&rVis&&pVis){
let rev='';for(let u=0;u<rVis.length;u++)if(!pVis[u]&&rVis[u])rev+='<rect x="'+(X(u)-50)+'" y="'+(Y(u)-50)+'" width="100" height="100" fill="#0e141b" opacity=".82"/>'
if(rev){gFx.insertAdjacentHTML('beforeend','<g class="fxFog">'+rev+'</g>');gFx.lastElementChild?.animate([{opacity:1},{opacity:0}],{duration:360,easing:'ease-out',fill:'forwards'})}
}
}else if(canAnim&&prev&&prev.last&&prev.k-1===q.k&&!prev.c&&!prev.hit?.length&&prev.l===q.l&&prev.r===q.r){
paintReviewStatic(rb,q,rGlobal,rVis,reviewFogSide)
let [a,b]=prev.last,mover=rb.querySelector('.rPieces [data-i="'+a+'"]')
if(mover&&(!rVis||rVis[a]))mover.animate([{transform:'translate('+X(b)+'px,'+Y(b)+'px)'},{transform:'translate('+X(a)+'px,'+Y(a)+'px)'}],{duration:190,easing:'cubic-bezier(.22,.72,.25,1)'})
}else{
paintReviewStatic(rb,q,rGlobal,rVis,reviewFogSide)
}}`,
    `${tag} persistent animated replay showAt`
  );

  // 15) Bilingual dictionary entries for v5
  const v5Dict = [
    '玩法规则|Rules',
    '查看演示 ›|Demo ›',
    '跳过|Skip',
    '第 2 步|Step 2',
    '第 3 步|Step 3',
    '剩 2 步挤压|2 moves to push',
    '下步挤压|Push next move',
    '推板前移，挤出即出局|Wall pushes · Pushed off = out',
    '倒计时剩 2 步|2 moves to push',
    '倒计时剩 1 步|1 move to push',
    '先落子，再推板挤压|Move first, then wall pushes',
    '边列倒计时剩 2 步|2 moves to collapse',
    '边列松动即将下陷|Edge file shakes & sinks next',
    '边列下陷 · 格上出局|File collapses · Pieces lost',
    '橙格为待轰炸区|Marked zone blasts soon',
    '先落子，再清场轰炸|Move first, then blast clears',
    '标准规则 · 无机关|Standard rules · No hazards',
    '传统规则 · 无机关|Classic rules · No hazards',
    '落子将军|Check the king',
    '必须解将|Must answer check',
    '照将进攻|Deliver check',
    '必须应将解围|Must resolve check',
    '仅见己方视野|See own vision only',
    '推进开雾侦察|Advance to reveal fog',
    '无将军提示 · 吃王即胜|No check alerts · Capture king',
    '无将军提示 · 吃将即胜|No check alerts · Capture general',
    '被攻击预警 · 隐去攻击源|Under attack · Source hidden',
    '常规中国象棋|Standard Xiangqi',
    '挤压中国象棋|Squeeze Xiangqi',
    '坍塌中国象棋|Collapse Xiangqi',
    '轰炸中国象棋|Blast Xiangqi',
    '迷雾中国象棋|Fog Xiangqi',
    '常规国际象棋|Standard Chess',
    '挤压国际象棋|Squeeze Chess',
    '坍塌国际象棋|Collapse Chess',
    '轰炸国际象棋|Blast Chess',
    '迷雾国际象棋|Fog Chess',
  ].join('\n');
  js = replaceExact(js, 'const dict=`', 'const dict=`' + v5Dict + '\n', `${tag} dict v5`);

  // 16) Chess: remove 3D/realistic mode (立体) completely, keep only flat vector pieces (平面)
  if (isChess) {
    js = replaceExact(
      js,
      `function piece(p,i,selected){
 let key=p.toLowerCase(),size={p:.79,k:1.03,q:1,n:.96,r:.91,b:.97}[key]
 let flat=planar(p,i,selected).replace(/^<g[^>]*>/,'').slice(0,-4)
 return \`<g data-i="\${i}" transform="translate(\${X(i)} \${Y(i)})"><g class="solidShape">\${metalPart(key+Number(side(p)>0),size,selected)}</g><g class="flatShape">\${flat}</g></g>\`
}`,
      `function piece(p,i,selected){
 let flat=planar(p,i,selected).replace(/^<g[^>]*>/,'').slice(0,-4)
 return \`<g data-i="\${i}" transform="translate(\${X(i)} \${Y(i)})">\${flat}</g>\`
}`,
      'chess flat-only piece()'
    );
    js = replaceExact(
      js,
      `function appearance(flat,save){
 document.body.classList.toggle('flatView',flat)
 Array.from($('styles').children).forEach((b,i)=>b.setAttribute('aria-pressed',String(i===+flat)))
 if(save){
  try{localStorage.setItem('west.visual',flat?'flat':'solid')}catch{}
  if(!reduced.matches&&!moving)$('pieces').animate([{opacity:.5},{opacity:1}],{duration:190})
 }
}
Array.from($('styles').children).forEach((b,i)=>b.onclick=()=>appearance(!!i,true))
try{appearance(localStorage.getItem('west.visual')!=='solid')}catch{appearance(true)}`,
      `document.body.classList.add('flatView')`,
      'chess force flatView'
    );
  }

  doc = doc.slice(0, sStart) + js + doc.slice(sEnd);
  if (isChess) {
    doc = replaceExact(
      doc,
      '<div id="styles" role="group" aria-label="棋子样式"><button aria-pressed="false">立体</button><button aria-pressed="true">平面</button></div>',
      '',
      'chess remove #styles switcher'
    );
  }
  fs.writeFileSync(path.join(root, 'src', fileName), doc, 'utf8');
  console.log('Patched v5 src/' + fileName);
}

patchHtmlV5('xiangqi.html', false);
patchHtmlV5('chess.html', true);

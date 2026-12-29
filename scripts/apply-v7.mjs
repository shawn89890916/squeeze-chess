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

function patchHtmlV7(fileName, isChess) {
  let doc = fs.readFileSync(path.join(root, 'src', fileName), 'utf8');
  const tag = isChess ? 'chess' : 'xiangqi';
  const W = isChess ? 8 : 9;
  const H = isChess ? 8 : 10;
  const BW = isChess ? 800 : 900;
  const BH = isChess ? 800 : 1000;

  // 1) CSS for interactive local split-screen + face-to-face mobile stacking
  const v7Css = `
.splitWrap.localSplit{gap:18px}
.splitWrap.localSplit .splitPane{transition:opacity .2s ease}
.splitWrap.localSplit .splitPane.active svg{cursor:pointer;box-shadow:0 0 0 2px var(--red),0 12px 26px -12px #0007}
.splitWrap.localSplit .splitPane.active figcaption{color:var(--ink)}
.splitWrap.localSplit .splitPane.inactive{opacity:.82}
@media(max-width:680px){
.splitWrap.localSplit{grid-template-columns:1fr;gap:14px}
.splitWrap.localSplit .splitPane:last-child{order:-1}
.splitWrap.localSplit .splitPane svg{width:min(100%,380px);margin:0 auto}
}
`.trim();
  doc = replaceExact(doc, '</style><body', v7Css + '</style><body', `${tag} v7 css`);

  // 2) Settings UI: #splitRow right after #levelRow
  const oldLevelRow = `<div class="setting" id="levelRow">AI 难度<div class="choices" id="levels"><button type="button" aria-pressed="false">入门</button><button type="button" aria-pressed="true">标准</button><button type="button" aria-pressed="false">大师</button></div></div>`;
  const newLevelRow = oldLevelRow + `<div class="setting" id="splitRow" hidden>棋盘视角<div class="choices" id="splitPick"><button type="button" aria-pressed="true">单盘共用</button><button type="button" aria-pressed="false">双人分屏</button></div></div>`;
  doc = replaceExact(doc, oldLevelRow, newLevelRow, `${tag} add #splitRow`);

  // Split script
  const sStart = doc.indexOf('<script>') + 8;
  const sEnd = doc.lastIndexOf('</script>');
  let js = doc.slice(sStart, sEnd);

  // 3) State flag & choice.splitPick
  js = replaceExact(
    js,
    'fogCheckPick:1}',
    'fogCheckPick:1,splitPick:0}',
    `${tag} choice.splitPick`
  );
  js = replaceExact(
    js,
    "choice[name]=i;$('levelRow').hidden=choice.players!==0",
    "choice[name]=i;$('levelRow').hidden=choice.players!==0;$('splitRow').hidden=choice.players!==1",
    `${tag} toggle #splitRow visibility`
  );
  js = replaceExact(
    js,
    "$('levelRow').hidden=choice.players!==0||practicing",
    "$('levelRow').hidden=choice.players!==0||practicing;$('splitRow').hidden=choice.players!==1||practicing",
    `${tag} hide #splitRow during AI vs AI practice`
  );
  js = replaceExact(
    js,
    'let fogWait=false,reviewFogSide=0',
    'let fogWait=false,localSplit=false,reviewFogSide=0',
    `${tag} localSplit state`
  );

  // 4) Set localSplit on form submit & reset in explore20 / room route
  js = replaceExact(
    js,
    'difficulty=choice.levels;mode=choice.players;fogWait=false;liveFogView=0;',
    'difficulty=choice.levels;mode=choice.players;localSplit=mode===1&&choice.splitPick===1;fogWait=false;liveFogView=0;',
    `${tag} set localSplit on start`
  );
  js = replaceExact(
    js,
    'fogWait=false;liveFogView=0;undoReq=null;undoToast=null',
    'fogWait=false;localSplit=false;liveFogView=0;undoReq=null;undoToast=null',
    `${tag} reset localSplit in explore20`
  );
  js = replaceExact(
    js,
    "awaitingSeat=true;enter();id=r.roomId;mode=location.protocol==='http:'?3:2;chooseSetting('players',mode);join();sync();updateRouteTitle();return",
    "localSplit=false;awaitingSeat=true;enter();id=r.roomId;mode=location.protocol==='http:'?3:2;chooseSetting('players',mode);join();sync();updateRouteTitle();return",
    `${tag} reset localSplit on room route`
  );

  // 5) Generalize singleSideSvg to support all 5 modes + interactive highlights + upright countdown badge
  const oldSingleSide = `function singleSideSvg(q,sideView,pfx,includeSights){
let vis=visible({...q,end:''},sideView),m=''
if(q.last){
let [i,j]=q.last
if(i>=0&&vis[i]&&i%${W}>=q.l&&i%${W}<=q.r)m+='<circle cx="'+X(i)+'" cy="'+Y(i)+'" r="16" fill="none" stroke="#346359" stroke-width="4" opacity=".7"/>'
let dj=q.dest??j
if(q.dest!==-1&&dj>=0&&vis[dj])m+=frame(dj,includeSights?'#28755b':'#f7aa61')
}
let ps=q.b.map((p,i)=>p==='.'||!vis[i]?'':piece(p,i,false)).join('')
let fg=fogView({...q,end:''},vis)+checkOverlay({...q,end:''},sideView)
return ($('board').querySelector('defs').outerHTML+'<rect width="${BW}" height="${BH}" fill="url(#wood)"/>'+$('grid').innerHTML+river(q)+wallView(q,q.n-q.k%q.n)+m+ps+fg+(includeSights?sights(q):'')).replaceAll('id="','id="'+pfx).replaceAll('url(#','url(#'+pfx).replaceAll('href="#model','href="#'+pfx+'model')}`;

  const newSingleSide = `function singleSideSvg(q,sideView,pfx,includeSights,interactive=false){
let useFog=!!q.fog&&!q.end,vis=useFog?visible({...q,end:''},sideView):null,n=q.n-q.k%q.n,m='',hs=''
if(q.last){
let [i,j]=q.last
if(i>=0&&(!vis||vis[i])&&i%${W}>=q.l&&i%${W}<=q.r)m+='<circle cx="'+X(i)+'" cy="'+Y(i)+'" r="16" fill="none" stroke="#346359" stroke-width="4" opacity=".7"/>'
let dj=q.dest??j
if(q.dest!==-1&&dj>=0&&(!vis||vis[dj]))m+=frame(dj,includeSights?'#28755b':'#f7aa61')
}
if(!useFog&&!q.end&&!q.analysis20)q.b.forEach((p,i)=>{if(p.toLowerCase()==='k'&&danger(q,side(p)))m+=frame(i,'#ff5820')})
if(interactive&&!q.end&&q.t===sideView&&sel>=0){
for(let i=0;i<${W*H};i++){let nxt=play(q,sel,i);if(nxt)hs+=destination(nxt,i)}
}
let wRaw=wallView(q,n)+(!q.c&&!q.bomb&&!q.fog&&!q.standard?badge17((q.d===1?q.l*100:(q.r+1)*100)-57*q.d,${BH},n,q):'')
let wHtml=wRaw.replaceAll('rotate(180)','rotate('+(sideView===-1?180:0)+')').replaceAll('rotate(0)','rotate('+(sideView===-1?180:0)+')')
let cWarn=q.c&&!q.bomb&&!q.fog&&!q.standard&&n===1&&!q.end&&q.l<q.r?'<rect x="'+((q.d>0?q.l:q.r)*100)+'" width="100" height="${BH}" fill="#ed7229" fill-opacity=".18" stroke="#ed833e" stroke-width="4" stroke-dasharray="14 8"/>':''
let ps=q.b.map((p,i)=>p==='.'||(vis&&!vis[i])?'':piece(p,i,interactive&&!q.end&&q.t===sideView&&sel===i)).join('')
let fg=useFog?fogView({...q,end:''},vis)+checkOverlay({...q,end:''},sideView):''
return ($('board').querySelector('defs').outerHTML+'<rect width="${BW}" height="${BH}" fill="url(#wood)"/>'+$('grid').innerHTML+river(q)+wHtml+cWarn+(q.bomb||includeSights?sights(q):'')+m+hs+ps+fg).replaceAll('id="','id="'+pfx).replaceAll('url(#','url(#'+pfx).replaceAll('href="#model','href="#'+pfx+'model')}`;

  js = replaceExact(js, oldSingleSide, newSingleSide, `${tag} generalize singleSideSvg`);

  // 6) Update render() splitFog logic to support localSplit across all 5 modes + active-turn UI
  const oldSplitRender = `let splitFog=!!s.fog&&!s.end&&mode===0&&practice&&liveFogView===2
let globalFog=!!s.fog&&!s.end&&mode===0&&practice&&liveFogView===0
let vis=s.fog&&!s.end&&!globalFog&&!splitFog?getVis(s):null
let vsChk=s.fog&&!s.end&&!globalFog&&!splitFog?viewerSide():0
B.parentElement.classList.toggle('splitFog',splitFog)
B.toggleAttribute('hidden',splitFog)
if($('splitBoards')){$('splitBoards').hidden=!splitFog;if(splitFog){$('splitA').innerHTML=singleSideSvg(s,1,'sa-',false);$('splitB').innerHTML=singleSideSvg(s,-1,'sb-',false)}}`;

  const sideAName = isChess ? '白方视角' : '红方视角';
  const sideAEn = isChess ? 'White' : 'Red';
  const newSplitRender = `let splitLive=mode===1&&localSplit&&!id&&!s.analysis20
let splitFog=splitLive||(!!s.fog&&!s.end&&mode===0&&practice&&liveFogView===2)
let globalFog=!!s.fog&&!s.end&&mode===0&&practice&&liveFogView===0
let vis=s.fog&&!s.end&&!globalFog&&!splitFog?getVis(s):null
let vsChk=s.fog&&!s.end&&!globalFog&&!splitFog?viewerSide():0
B.parentElement.classList.toggle('splitFog',splitFog)
B.toggleAttribute('hidden',splitFog)
if($('splitBoards')){
$('splitBoards').hidden=!splitFog
$('splitBoards').classList.toggle('localSplit',splitLive)
if(splitFog){
fitBoard($('splitA'),s);fitBoard($('splitB'),s)
$('splitA').innerHTML=singleSideSvg(s,1,'sa-',false,splitLive)
$('splitB').innerHTML=singleSideSvg(s,-1,'sb-',false,splitLive)
for(let [el,sv,zh,en] of [[$('splitA').parentElement,1,'${sideAName}','${sideAEn}'],[$('splitB').parentElement,-1,'黑方视角','Black']]){
let act=splitLive&&!s.end&&s.t===sv
el.classList.toggle('active',act)
el.classList.toggle('inactive',splitLive&&!s.end&&s.t!==sv)
let cap=el.querySelector('figcaption span');if(cap)cap.textContent=act?bi(zh+' · 轮到落子',en+' · Your turn'):bi(zh,en)
}}}`;

  js = replaceExact(js, oldSplitRender, newSplitRender, `${tag} update render() splitLive`);

  // 7) Skip #fogCurtain (fogWait=true) whenever localSplit is active
  const fwCount = js.split('mode===1&&!id&&').length - 1;
  if (fwCount < 4) {
    throw new Error(`[${tag}] Expected >=4 mode===1&&!id&& fogWait guards, found ${fwCount}`);
  }
  js = js.replaceAll('if(mode===1&&!id&&!q.analysis20&&q.k>0){fogWait=true', 'if(mode===1&&!id&&!localSplit&&!q.analysis20&&q.k>0){fogWait=true');
  js = js.replaceAll('if(mode===1&&!id&&q.fog&&!q.end&&!q.analysis20&&q.k>0){fogWait=true', 'if(mode===1&&!id&&!localSplit&&q.fog&&!q.end&&!q.analysis20&&q.k>0){fogWait=true');

  // 8) Add smooth dual-board move flight animation when localSplit is active
  const oldAnimAnchor = "if(q.fog&&!q.end&&prev.k+1===q.k){";
  const newAnimAnchor = `if(mode===1&&localSplit&&!id&&!q.analysis20){
if(prev.k+1===q.k){
flashEvent(prev,q)
fx(q.hit?.length?'boom':q.l!==prev.l||q.r!==prev.r?(q.c?'fall':'wall'):(q.took||(q.last&&prev.b[q.last[1]]&&prev.b[q.last[1]]!=='.')?'take':'move'))
outcome(q)
}
draw()
if(!reduced.matches&&q.last&&prev.k+1===q.k){
let [ai,aj]=q.last,destIdx=q.dest>=0?q.dest:aj,ease='cubic-bezier(.22,.72,.25,1)'
for(let paneId of ['splitA','splitB']){
let pe=$(paneId);if(!pe)continue
let mv=pe.querySelector('[data-i="'+destIdx+'"]')
if(mv)mv.animate([{transform:'translate('+X(ai)+'px,'+Y(ai)+'px)'},{transform:'translate('+X(aj)+'px,'+Y(aj)+'px)'}],{duration:240,easing:ease})
if(q.rook){let [ri,rj]=q.rook,rk=pe.querySelector('[data-i="'+rj+'"]');if(rk)rk.animate([{transform:'translate('+X(ri)+'px,'+Y(ri)+'px)'},{transform:'translate('+X(rj)+'px,'+Y(rj)+'px)'}],{duration:240,easing:ease})}
}}
after?.();return}
if(q.fog&&!q.end&&prev.k+1===q.k){`;
  js = replaceExact(js, oldAnimAnchor, newAnimAnchor, `${tag} split-screen move animation`);

  // 9) Wire #splitPick and bind interactive pointer handlers on #splitA and #splitB
  js = replaceExact(
    js,
    "if($('liveFogPick'))Array.from($('liveFogPick').children).forEach((b,i)=>b.onclick=()=>{liveFogView=",
    `if($('splitPick'))Array.from($('splitPick').children).forEach((b,i)=>b.onclick=()=>chooseSetting('splitPick',i))
function bindSplitPane(svgEl,sideView){
if(!svgEl)return
svgEl.addEventListener('pointerdown',e=>{
if(!localSplit||mode!==1||id||!enabled()||!e.isPrimary||e.button!==0||s.t!==sideView)return
let pt=new DOMPoint(e.clientX,e.clientY).matrixTransform(svgEl.getScreenCTM().inverse())
let k=pt.x<0||pt.x>=${BW}||pt.y<0||pt.y>=${BH}?-1:Math.floor(pt.x/100)+${W}*Math.floor(pt.y/100)
if(k<0)return
cursor=k
if(side(s.b[k])===sideView){sel=sel===k?-1:k;fx('select');draw();return}
if(sel>=0)choose(k)
})}
bindSplitPane($('splitA'),1);bindSplitPane($('splitB'),-1)
if($('liveFogPick'))Array.from($('liveFogPick').children).forEach((b,i)=>b.onclick=()=>{liveFogView=`,
    `${tag} wire #splitPick and bindSplitPane`
  );

  // 10) Bilingual dictionary entries
  const v7Dict = [
    '棋盘视角|Board view',
    '单盘共用|Single board',
    '双人分屏|Split screen',
  ].join('\n');
  js = replaceExact(js, 'const dict=`', 'const dict=`' + v7Dict + '\n', `${tag} dict v7`);

  doc = doc.slice(0, sStart) + js + doc.slice(sEnd);
  fs.writeFileSync(path.join(root, 'src', fileName), doc, 'utf8');
  console.log('Patched v7 src/' + fileName);
}

patchHtmlV7('xiangqi.html', false);
patchHtmlV7('chess.html', true);

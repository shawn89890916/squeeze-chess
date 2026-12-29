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

const SHARED_ROUTER_JS = `
const GAME_META={
 xiangqi:{name:'中国象棋',short:'象棋',defMode:'squeeze'},
 chess:{name:'国际象棋',short:'国象',defMode:'collapse'}
};
const MODE_META={
 standard:{name:'常规',desc:'传统标准规则，无棋盘机关。'},
 squeeze:{name:'挤压',desc:'每隔数步，推板前移挤压一列，挤出棋盘即出局。'},
 collapse:{name:'坍塌',desc:'每隔数步，边缘一列连同棋子下陷出局。'},
 bomb:{name:'轰炸',desc:'每隔数步，随机轰炸橙色标记区域。'},
 fog:{name:'迷雾',desc:'仅见己方视野，将王受击时预警，吃将王即胜。'},
 custom:{name:'自定义',desc:'自由组合玩法、间隔步数、方向与时间限制。'}
};
function parseRoute(rawPath){
 let p=(rawPath||'/').split('?')[0].split('#')[0];
 if(p.length>1)p=p.replace(/\\/+$/,'');
 if(p==='/')return {page:'lobby',game:'xiangqi',canonical:'/',title:'挤压棋局 · NavoPath',desc:'中国象棋与国际象棋创新玩法：挤压、坍塌、随机轰炸、迷雾战争与标准对局。'};
 let parts=p.slice(1).split('/');
 let g=parts[0];
 if(!GAME_META[g])return null;
 let gm=GAME_META[g];
 if(parts.length===1){
  let dm=gm.defMode,mm=MODE_META[dm];
  return {page:'play',game:g,mode:dm,canonical:'/'+g,title:gm.name+' · 挤压棋局',desc:mm.desc};
 }
 if(parts.length===2&&MODE_META[parts[1]]){
  let m=parts[1],mm=MODE_META[m];
  return {page:'play',game:g,mode:m,canonical:'/'+g+'/'+m,title:mm.name+gm.name+' · NavoPath',desc:mm.desc};
 }
 if(parts.length===2&&parts[1]==='rules'){
  let dm=gm.defMode;
  return {page:'rules',game:g,mode:dm,canonical:'/'+g+'/rules',title:'玩法规则 · '+gm.name,desc:'真实棋盘动态演示：常规、挤压、坍塌、轰炸与迷雾规则。'};
 }
 if(parts.length===3&&parts[1]==='rules'&&MODE_META[parts[2]]&&parts[2]!=='custom'){
  let m=parts[2],mm=MODE_META[m];
  return {page:'rules',game:g,mode:m,canonical:'/'+g+'/rules/'+m,title:mm.name+'规则 · '+gm.name,desc:mm.desc};
 }
 if(parts.length===2&&parts[1]==='history'){
  return {page:'history',game:g,canonical:'/'+g+'/history',title:'历史棋谱 · '+gm.name,desc:'查看本机保存的'+gm.name+'历史对局与复盘。'};
 }
 if(parts.length===3&&parts[1]==='room'&&/^[a-f0-9]{24}$/.test(parts[2])){
  return {page:'room',game:g,roomId:parts[2],canonical:'/'+g+'/room/'+parts[2],title:'好友联机 · '+gm.name,desc:'点击加入好友房间，立即开始'+gm.name+'对局。'};
 }
 return null;
}
function injectMeta(doc,route){
 let esc=s=>String(s).replaceAll('&','&amp;').replaceAll('"','&quot;').replaceAll('<','&lt;');
 let t=esc(route.title),d=esc(route.desc),c='https://chess.navopath.com'+route.canonical;
 return doc.replace(/<title>[^<]*<\\/title>/,'<title>'+t+'</title><meta name="description" content="'+d+'"><meta property="og:title" content="'+t+'"><meta property="og:description" content="'+d+'"><link rel="canonical" href="'+c+'">');
}
const notFoundHtml='<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>页面不存在 · 挤压棋局</title><link rel="icon" href="/favicon.svg" type="image/svg+xml"><style>:root{color-scheme:light dark;--bg:#f5f3ee;--ink:#1f2328;--muted:#5c646d;--line:#1f232824;--accent:#d9621f}@media(prefers-color-scheme:dark){:root{--bg:#15181b;--ink:#eceae4;--muted:#9aa3ad;--line:#ffffff22;--accent:#f18944}}*{box-sizing:border-box}body{margin:0;min-height:100svh;display:grid;place-items:center;padding:24px;background:var(--bg);color:var(--ink);font:15px/1.5 -apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;text-align:center}.code{font-size:64px;font-weight:800;letter-spacing:-.04em;color:var(--accent);line-height:1;margin:0 0 12px}h1{font-size:22px;margin:0 0 8px}p{margin:0 0 24px;color:var(--muted)}nav{display:flex;gap:10px;flex-wrap:wrap;justify-content:center}a{padding:9px 18px;border-radius:99px;border:1px solid var(--line);color:var(--ink);text-decoration:none;font-weight:600;transition:background .15s,border-color .15s}a.primary{background:var(--ink);color:var(--bg);border-color:transparent}a:hover{border-color:var(--accent)}</style></head><body><main><div class="code">404</div><h1>页面不存在</h1><p>你访问的子页面地址无效或已移动。</p><nav><a class="primary" href="/">返回大厅</a><a href="/xiangqi">中国象棋</a><a href="/chess">国际象棋</a></nav></main></body></html>';
`.trim();

// ---------- 1. Rewrite src/worker-tail.mjs ----------
const newWorkerTail = `export class Match{
constructor(state){this.db=state.storage}
async fetch(req){
try{let o=await req.json()
let out=await this.db.transaction(async tx=>{
if(new URL(req.url).pathname==='/feedback'){
 let row=validateFeedback(o),n=(await tx.get('count'))||0
 await tx.put('position-'+(n%1024),row);await tx.put('count',n+1);return {ok:true}
}
let old=await tx.get('r'),before=JSON.stringify(old)
let [r,out]=(new URL(req.url).pathname.startsWith('/w/')?westRoom:room)(old,o)
if(JSON.stringify(r)!==before){await tx.put('r',r);await tx.setAlarm(Date.now()+86400000)}
return out})
return Response.json(out)
}catch{return new Response(null,{status:400})}}
async alarm(){await this.db.deleteAll()}}
const faviconSvg='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="7" fill="#23272c"/><path d="M5 7h4v18H5z" fill="#ff7326"/><path d="M9 16h9m-3-3.5L18.5 16 15 19.5" stroke="#fff3e0" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" fill="none"/><rect x="21" y="7" width="6" height="6" rx="1.4" fill="#9ba3aa"/><rect x="21" y="15" width="6" height="6" rx="1.4" fill="#e58a4d"/><path d="M21 24h6v1.5h-6z" fill="#ff5a2a" opacity=".75"/></svg>'
${SHARED_ROUTER_JS}
export default {fetch(req,env){
let url=new URL(req.url),path=url.pathname
if(path==='/favicon.svg'||path==='/favicon.ico')return new Response(faviconSvg,{headers:{'Content-Type':'image/svg+xml;charset=utf-8','Cache-Control':'public,max-age=86400'}})
if(path==='/rig19.js')return new Response(rig,{headers:{'Content-Type':'application/javascript','Cache-Control':'public,max-age=300'}})
if(path==='/press19.mp3')return new Response(Uint8Array.from(atob(audio),s=>s.charCodeAt(0)),{headers:{'Content-Type':'audio/mpeg','Cache-Control':'public,max-age=86400'}})
if(path==='/feedback'&&req.method==='POST'&&req.headers.get('content-type')==='application/json'&&+req.headers.get('content-length')<=1024)return env.GAME.get(env.GAME.idFromName('draw-feedback')).fetch(req)
if(path==='/lan.mjs'||path==='/chess-lan.mjs')return new Response(lan(path==='/lan.mjs'?'':'/chess'),{headers:{'Content-Disposition':'attachment; filename='+path.slice(1),'Content-Type':'application/octet-stream'}})
if(/^\\/[rw]\\/[a-f0-9]{24}$/.test(path)&&req.method==='POST'&&req.headers.get('content-type')==='application/json'&&+req.headers.get('content-length')<=2048)return env.GAME.get(env.GAME.idFromName(path)).fetch(req)
let route=parseRoute(path)
if(route){
 let doc=route.game==='chess'?west:html
 return new Response(injectMeta(doc,route),{headers:{'content-type':'text/html;charset=utf-8','referrer-policy':'no-referrer'}})
}
return new Response(notFoundHtml,{status:404,headers:{'content-type':'text/html;charset=utf-8'}})}}
`;
fs.writeFileSync(path.join(root, 'src', 'worker-tail.mjs'), newWorkerTail, 'utf8');
console.log('Patched v6 src/worker-tail.mjs');

// ---------- 2. Rewrite src/lan-tail.js ----------
const newLanTail = `
${SHARED_ROUTER_JS}
const lanFavSvg='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="7" fill="#23272c"/><path d="M5 7h4v18H5z" fill="#ff7326"/><path d="M9 16h9m-3-3.5L18.5 16 15 19.5" stroke="#fff3e0" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" fill="none"/><rect x="21" y="7" width="6" height="6" rx="1.4" fill="#9ba3aa"/><rect x="21" y="15" width="6" height="6" rx="1.4" fill="#e58a4d"/><path d="M21 24h6v1.5h-6z" fill="#ff5a2a" opacity=".75"/></svg>'
http.createServer(async(req,res)=>{
try{
let pathOnly=(req.url||'/').split('?')[0]
if(pathOnly==='/favicon.svg'||pathOnly==='/favicon.ico'){res.setHeader('Content-Type','image/svg+xml;charset=utf-8');return res.end(lanFavSvg)}
if(pathOnly==='/rig19.js'){res.setHeader('Content-Type','application/javascript');return res.end(rig)}
if(pathOnly==='/press19.mp3'){res.setHeader('Content-Type','audio/mpeg');return res.end(Buffer.from(audio,'base64'))}
if(pathOnly==='/feedback'&&req.method==='POST'&&req.headers['content-type']==='application/json'){let data='';for await(let part of req){data+=part;if(data.length>1024)throw Error()}let row=validateFeedback(JSON.parse(data));fs.appendFileSync('draw-feedback.jsonl',JSON.stringify(row)+'\\n');return res.end('{}')}
if(/^\\/[rw]\\/[a-f0-9]{24}$/.test(pathOnly)&&req.method==='POST'&&req.headers['content-type']==='application/json'){
 let data='';for await(let part of req){data+=part;if(data.length>2048)throw Error()}
 let [r,out]=(pathOnly.startsWith('/w/')?westRoom:room)(rooms.get(pathOnly),JSON.parse(data))
 rooms.set(pathOnly,r);res.setHeader('Content-Type','application/json');return res.end(JSON.stringify(out))
}
if(req.method==='GET'||req.method==='HEAD'){
 let route=parseRoute(pathOnly)
 if(route){res.setHeader('Content-Type','text/html;charset=utf-8');return res.end(injectMeta(route.game==='chess'?west:html,route))}
 res.writeHead(404,{'Content-Type':'text/html;charset=utf-8'});return res.end(notFoundHtml)
}
res.writeHead(400);res.end()
}catch{res.writeHead(400);res.end()}}).listen(8787,'0.0.0.0')
try{for(let n of Object.values(os.networkInterfaces()).flat())if(n.family==='IPv4'&&!n.internal)console.log('http://'+n.address+':8787'+entry)
}catch{console.log("http://localhost:8787")}
`;
fs.writeFileSync(path.join(root, 'src', 'lan-tail.js'), newLanTail, 'utf8');
console.log('Patched v6 src/lan-tail.js');

// ---------- 3. Patch src/xiangqi.html & src/chess.html ----------
function patchHtmlV6(fileName, isChess) {
  let doc = fs.readFileSync(path.join(root, 'src', fileName), 'utf8');
  const tag = isChess ? 'chess' : 'xiangqi';
  const gameSlug = isChess ? 'chess' : 'xiangqi';
  const otherSlug = isChess ? 'xiangqi' : 'chess';
  const gameName = isChess ? '国际象棋' : '中国象棋';
  const otherName = isChess ? '中国象棋' : '国际象棋';
  const defStyle = isChess ? 2 : 1;

  // CSS for lobby quick-jump pills, clean breadcrumb bar, and smooth spacing
  const v6Css = `
body:has(#pick:not([hidden])) #homeGamesBtn{display:none}
body.starting #settings:has(#pick:not([hidden])){width:min(1040px,100%);max-width:100%;min-height:calc(100svh - 90px);display:grid;align-items:center;padding:clamp(12px,3vh,32px) 0 28px!important}
#pick .lobbyHero{display:grid;grid-template-columns:minmax(0,1.18fr) minmax(300px,360px);gap:clamp(32px,5vw,72px);align-items:center;text-align:left}
#pick #homeDemo{width:100%;max-width:min(500px,calc((100svh - 175px) * 1.096));margin:0 auto}
#pick .lobbyAside{display:flex;flex-direction:column;gap:20px;min-width:0}
#pick #pickTitle{font-size:28px;font-weight:700;margin:0;letter-spacing:-.01em}
#pick .lobbyGrid{display:grid;grid-template-columns:1fr;gap:14px;margin:0}
#pick .lobbyCard{display:grid;grid-template-columns:60px 1fr auto;align-items:center;justify-items:start;padding:18px 22px;gap:16px;color:var(--ink);font-size:19px;font-weight:700;background:var(--raised);border:1px solid var(--line);border-radius:16px;text-decoration:none;transition:background .16s ease,border-color .16s ease,transform .16s ease}
#pick .lobbyCard:hover,#pick .lobbyCard:focus-visible{background:#ffe2cb;color:#80350d;border-color:#df712e;transform:translateY(-1px)}
#pick .lobbyCard b{font:46px/56px serif;width:58px;height:58px;display:grid;place-items:center}
#pick .lobbyCard.xq b{width:58px;height:58px;border:3.5px double;border-radius:50%;color:var(--red);font:bold 31px/1 serif}
#pick .lobbyCard i{font-style:normal;font-size:22px;line-height:1;color:var(--muted);transition:transform .16s ease,color .16s ease}
#pick .lobbyCard:hover i,#pick .lobbyCard:focus-visible i{transform:translateX(3px);color:var(--red)}
.switchBar{display:flex;align-items:center;justify-content:space-between;gap:10px;margin:0 0 14px;padding:0 0 10px;border-bottom:1px solid var(--line);font-size:13px;flex-wrap:wrap}
.crumb{display:inline-flex;align-items:center;gap:6px;color:var(--muted);min-width:0}
.crumb a{color:var(--muted);text-decoration:none;white-space:nowrap}
.crumb a:hover{color:var(--ink);text-decoration:underline}
.crumb span{opacity:.45;font-size:12px}
.crumb b{color:var(--ink);font-weight:650;white-space:nowrap}
.swapGame{color:var(--red);text-decoration:none;font-weight:600;white-space:nowrap;font-size:13px}
.swapGame:hover{text-decoration:underline}
@media(prefers-color-scheme:dark){
#pick .lobbyCard:hover,#pick .lobbyCard:focus-visible{background:#492f23;color:#ffcfab;border-color:#ed9968}
#pick .lobbyCard:hover i,#pick .lobbyCard:focus-visible i{color:#ffaa78}
.swapGame{color:#ffaa78}
}
@media(max-width:860px){
body.starting #settings:has(#pick:not([hidden])){min-height:calc(100svh - 70px);padding:12px 0 24px!important}
#pick .lobbyHero{grid-template-columns:1fr;gap:20px;text-align:center}
#pick #homeDemo{max-width:min(380px,100%)}
.liveDemo.hero .demoBoard{max-height:min(420px,52svh)}
.liveDemo.hero .demoCap{font-size:14px}
#pick .lobbyAside{gap:14px}
#pick #pickTitle{font-size:22px;text-align:center}
#pick .lobbyGrid{grid-template-columns:1fr 1fr;gap:12px}
#pick .lobbyCard{grid-template-columns:1fr;justify-items:center;padding:18px 10px;gap:8px;font-size:16px}
#pick .lobbyCard i{display:none}
#pick .lobbyCard b{width:52px;height:52px;font-size:40px;line-height:52px}
#pick .lobbyCard.xq b{width:52px;height:52px;font-size:27px;line-height:1}
}
`.trim();
  doc = replaceExact(doc, '</style><body', v6Css + '</style><body', `${tag} v6 css`);

  // Enhanced Lobby HTML (#pick)
  const newPickHtml = `<div id="pick" hidden><div class="lobbyHero"><section id="homeDemo"></section><div class="lobbyAside"><h2 id="pickTitle">选择棋种</h2><div class="lobbyGrid"><a class="lobbyCard xq" href="/xiangqi"><b>帥</b><span>中国象棋</span><i aria-hidden="true">›</i></a><a class="lobbyCard ch" href="/chess"><b>♞</b><span>国际象棋</span><i aria-hidden="true">›</i></a></div></div></div></div>`;
  doc = replaceExact(
    doc,
    '<div id="pick" hidden><section id="homeDemo"></section><h2 id="pickTitle">选择棋种</h2><div><a href="/?game=cn"><b>帥</b>中国象棋</a><a href="/chess"><b>♞</b>国际象棋</a></div></div>',
    newPickHtml,
    `${tag} v6 lobby html`
  );

  // Clean Breadcrumb + Mode-Preserving Switcher inside #form
  const oldSwitch = isChess
    ? '<div class="switchGame"><a href="/?game=cn">中国象棋</a><span>国际象棋</span></div>'
    : '<div class="switchGame"><span>中国象棋</span><a href="/chess">国际象棋</a></div>';
  const newSwitch = `<div class="switchBar"><nav class="crumb" aria-label="导航路径"><a href="/">大厅</a><span>/</span><a href="/${gameSlug}">${gameName}</a><span>/</span><b id="crumbMode"></b></nav><a class="swapGame" id="swapGameLink" href="/${otherSlug}">切换${otherName} ›</a></div>`;
  doc = replaceExact(doc, oldSwitch, newSwitch, `${tag} v6 breadcrumb switchBar`);

  // Split script
  const sStart = doc.indexOf('<script>') + 8;
  const sEnd = doc.lastIndexOf('</script>');
  let js = doc.slice(sStart, sEnd);

  // Fix demo() check using western flag instead of pathname
  js = replaceExact(js, "let w=location.pathname==='/chess'", "let w=western", `${tag} demo western flag`);

  // Inject client router helpers right before `function openRules(`
  const routerHelpers = `
const GAME_SLUG='${gameSlug}',OTHER_SLUG='${otherSlug}',MODE_SLUGS=['standard','squeeze','collapse','bomb','fog','custom']
const MODE_TITLE_ZH=['常规','挤压','坍塌','轰炸','迷雾','自定义']
const MODE_TITLE_EN=['Standard','Squeeze','Collapse','Blast','Fog','Custom']
let routeBooting=false,rulesReturnUrl='',archiveReturnUrl='',skipArchiveRestore=false
function parseClientRoute(rawPath=location.pathname){
let p=(rawPath||'/').split('?')[0].split('#')[0]
if(p.length>1)p=p.replace(/\\/+$/,'')
if(p==='/')return {page:'lobby',modeIdx:${defStyle},rulesTab:1,roomId:''}
let parts=p.slice(1).split('/')
if(parts[0]!==GAME_SLUG)return {page:'other',path:p,modeIdx:${defStyle},rulesTab:1,roomId:''}
if(parts.length===1)return {page:'play',modeIdx:${defStyle},rulesTab:1,roomId:''}
if(parts.length===2&&MODE_SLUGS.includes(parts[1]))return {page:'play',modeIdx:MODE_SLUGS.indexOf(parts[1]),rulesTab:1,roomId:''}
if(parts.length===2&&parts[1]==='rules')return {page:'rules',modeIdx:${defStyle},rulesTab:${defStyle},roomId:''}
if(parts.length===3&&parts[1]==='rules'){let ri=MODE_SLUGS.indexOf(parts[2]);if(ri>=0&&ri<5)return {page:'rules',modeIdx:${defStyle},rulesTab:ri,roomId:''}}
if(parts.length===2&&parts[1]==='history')return {page:'history',modeIdx:${defStyle},rulesTab:1,roomId:''}
if(parts.length===3&&parts[1]==='room'&&/^[a-f0-9]{24}$/.test(parts[2]))return {page:'room',modeIdx:${defStyle},rulesTab:1,roomId:parts[2]}
return {page:'play',modeIdx:${defStyle},rulesTab:1,roomId:''}
}
function routeTitleFor(r){
let gZh=western?'国际象棋':'中国象棋',gEn=western?'Chess':'Xiangqi'
if(r.page==='lobby')return enUI()?'Squeeze Chess · NavoPath':'挤压棋局 · NavoPath'
if(r.page==='room')return enUI()?'Online Room · '+gEn:'好友联机 · '+gZh
if(r.page==='history')return enUI()?'Match History · '+gEn:'历史棋谱 · '+gZh
if(r.page==='rules'){let mZh=MODE_TITLE_ZH[r.rulesTab]||'玩法',mEn=MODE_TITLE_EN[r.rulesTab]||'Rules';return enUI()?mEn+' Rules · '+gEn:mZh+'规则 · '+gZh}
let mZh=MODE_TITLE_ZH[r.modeIdx]??'',mEn=MODE_TITLE_EN[r.modeIdx]??''
return enUI()?mEn+' '+gEn+' · NavoPath':mZh+gZh+' · NavoPath'
}
function updateCrumbUI(modeIdx=choice?.stylePick??${defStyle}){
let ms=MODE_SLUGS[modeIdx]||MODE_SLUGS[${defStyle}]
if($('crumbMode'))$('crumbMode').textContent=enUI()?MODE_TITLE_EN[modeIdx]:MODE_TITLE_ZH[modeIdx]
if($('swapGameLink')){$('swapGameLink').href='/'+OTHER_SLUG+'/'+ms;$('swapGameLink').textContent=bi('切换${otherName} ›','Switch to ${isChess ? 'Xiangqi' : 'Chess'} ›')}
}
function syncUrl(targetPath,replace=false){
try{if(location.pathname!==targetPath)history[replace?'replaceState':'pushState'](null,'',targetPath)}catch{}
let r=parseClientRoute(targetPath)
if(r.page!=='other')document.title=routeTitleFor(r)
updateCrumbUI(choice?.stylePick??${defStyle})
}
function updateRouteTitle(){
let r=parseClientRoute(location.pathname)
if(r.page!=='other')document.title=routeTitleFor(r)
updateCrumbUI(choice?.stylePick??${defStyle})
}
`.trim();

  js = replaceExact(
    js,
    'function openRules(k){',
    routerHelpers + '\nfunction openRules(k,opts={}){',
    `${tag} inject routerHelpers`
  );

  // Sync URL inside selectRulesTab & openRules
  js = replaceExact(
    js,
    `if($('rulesStage'))rulesDemoCtl=mountLiveDemo($('rulesStage'),k,{pfx:'rl-',dir:s?.d||1,fogCheck:fcDemo})
}`,
    `if($('rulesStage'))rulesDemoCtl=mountLiveDemo($('rulesStage'),k,{pfx:'rl-',dir:s?.d||1,fogCheck:fcDemo})
if(!routeBooting&&$('rules')?.open)syncUrl('/'+GAME_SLUG+'/rules/'+MODE_SLUGS[k],true)
}`,
    `${tag} selectRulesTab url sync`
  );
  js = replaceExact(
    js,
    `let target=Number.isInteger(k)?k:currentModeKind(s)
if(!$('rules').open)$('rules').showModal()
$('rules').scrollTop=0
selectRulesTab(target)
}`,
    `let target=Number.isInteger(k)?k:currentModeKind(s)
if(!opts.skipRoute&&!rulesReturnUrl)rulesReturnUrl=location.pathname
if(!$('rules').open)$('rules').showModal()
$('rules').scrollTop=0
if(!opts.skipRoute&&!routeBooting)syncUrl('/'+GAME_SLUG+'/rules/'+MODE_SLUGS[target],false)
selectRulesTab(target)
}`,
    `${tag} openRules url sync`
  );
  js = replaceExact(
    js,
    `if($('rules'))$('rules').addEventListener('close',()=>{rulesDemoCtl?.stop();rulesDemoCtl=null})`,
    `if($('rules'))$('rules').addEventListener('close',()=>{rulesDemoCtl?.stop();rulesDemoCtl=null;if(rulesReturnUrl){let back=rulesReturnUrl;rulesReturnUrl='';if(!routeBooting)syncUrl(back,true)}})`,
    `${tag} rules close restores url`
  );

  // Sync URL when opening/closing #archive (history)
  js = replaceExact(
    js,
    `btn.onclick=()=>{$('archive').close();openReview(rec)}`,
    `btn.onclick=()=>{skipArchiveRestore=true;$('archive').close();openReview(rec)}`,
    `${tag} archives btn skipRestore`
  );
  js = replaceExact(
    js,
    "$('archive').showModal()}",
    `if(!archiveReturnUrl&&!location.pathname.endsWith('/history'))archiveReturnUrl=location.pathname
if(!routeBooting)syncUrl('/'+GAME_SLUG+'/history',false)
$('archive').showModal()}`,
    `${tag} archives show url sync`
  );
  js = replaceExact(
    js,
    `if($('rules'))$('rules').addEventListener('close'`,
    `if($('archive'))$('archive').addEventListener('close',()=>{if(skipArchiveRestore){skipArchiveRestore=false;return}if(archiveReturnUrl){let back=archiveReturnUrl;archiveReturnUrl='';if(!routeBooting)syncUrl(back,true)}})
if($('rules'))$('rules').addEventListener('close'`,
    `${tag} archive close restores url`
  );

  // Sync URL & breadcrumb on chooseSetting('stylePick', i)
  js = replaceExact(
    js,
    "$('fogCheckRow').hidden=!(custom&&kind===4)",
    "$('fogCheckRow').hidden=!(custom&&kind===4)\nupdateCrumbUI(choice.stylePick)\nif(name==='stylePick'&&!routeBooting&&!id&&$('form')&&!$('form').hidden&&!$('rules')?.open&&!$('archive')?.open)syncUrl('/'+GAME_SLUG+'/'+MODE_SLUGS[i],true)",
    `${tag} chooseSetting url sync`
  );

  // Sync URL on #form submit (local mode -> /<game>/<mode>, online/LAN room -> /<game>/room/<id>)
  js = replaceExact(
    js,
    "history.replaceState(null,'',location.pathname+(id?'#'+id:''))",
    "syncUrl(id?'/'+GAME_SLUG+'/room/'+id:'/'+GAME_SLUG+'/'+MODE_SLUGS[choice.stylePick],false)",
    `${tag} form submit url sync`
  );

  // Clean URL on explore20() & Xiangqi reset (replace ?game=cn legacy code)
  js = replaceExact(
    js,
    "if(id){id='';history.replaceState(null,'',location.pathname+(location.search.includes('game=cn')?'?game=cn':''))}",
    "if(id){id='';syncUrl('/'+GAME_SLUG+'/'+MODE_SLUGS[currentModeKind(position)],true)}",
    `${tag} explore20 url sync`
  );
  if (!isChess) {
    js = replaceExact(
      js,
      "id='';history.replaceState(null,'',location.pathname)",
      "id='';syncUrl('/'+GAME_SLUG+'/'+MODE_SLUGS[currentModeKind(q)],true)",
      'xq reset url sync'
    );
  }

  // Clean goGamePicker
  js = replaceExact(
    js,
    "function goGamePicker(e){if(e)e.preventDefault();if(location.pathname==='/'&&!location.search&&!location.hash)location.reload();else location.href='/'}",
    "function goGamePicker(e){if(e)e.preventDefault();if(location.pathname==='/'){location.reload()}else location.href='/'}",
    `${tag} goGamePicker clean`
  );

  // Replace boot sequence with full route dispatcher + popstate listener
  const oldBoot = isChess
    ? `if(/^#[a-f0-9]{24}$/.test(location.hash)){awaitingSeat=true;enter();id=location.hash.slice(1);mode=location.protocol==='http:'?3:2;chooseSetting('players',mode);join();sync()}else {chooseSetting('stales',choice.stales);chooseSetting('stylePick',2)
if(location.pathname==='/'&&!location.search.includes('game=cn')){$('pick').hidden=false;$('form').hidden=true}
$('settings').show();if(!$('pick').hidden)document.activeElement.blur();$('chooseTitle').setAttribute('tabindex','-1');$('chooseTitle').focus({preventScroll:true})}`
    : `if(/^#[a-f0-9]{24}$/.test(location.hash)){awaitingSeat=true;enter();id=location.hash.slice(1);mode=location.protocol==='http:'?3:2;chooseSetting('players',mode);join();sync()}else {chooseSetting('freedom',choice.freedom);chooseSetting('flightPick',choice.flightPick);chooseSetting('stales',choice.stales);chooseSetting('stylePick',1)
if(location.pathname==='/'&&!location.search.includes('game=cn')){$('pick').hidden=false;$('form').hidden=true}
$('settings').show();if(!$('pick').hidden)document.activeElement.blur();$('chooseTitle').setAttribute('tabindex','-1');$('chooseTitle').focus({preventScroll:true})}`;

  const extraInit = isChess
    ? `chooseSetting('stales',choice.stales);`
    : `chooseSetting('freedom',choice.freedom);chooseSetting('flightPick',choice.flightPick);chooseSetting('stales',choice.stales);`;

  const newBoot = `function applyClientRoute(r,isBoot=false){
routeBooting=true
try{
if(r.page==='other'){location.assign(r.path);return}
if(r.page==='room'){
if($('rules')?.open)$('rules').close()
if($('archive')?.open)$('archive').close()
if($('settings')?.open)$('settings').close()
awaitingSeat=true;enter();id=r.roomId;mode=location.protocol==='http:'?3:2;chooseSetting('players',mode);join();sync();updateRouteTitle();return
}
if(r.page==='lobby'){
${extraInit}chooseSetting('stylePick',${defStyle})
$('pick').hidden=false;$('form').hidden=true
if(!$('settings').open)$('settings').show()
homeDemoCtl?.stop();homeDemoCtl=mountLiveDemo($('homeDemo'),1,{pfx:'hd-',hero:true})
document.activeElement?.blur()
updateRouteTitle();return
}
${extraInit}chooseSetting('stylePick',r.modeIdx)
$('pick').hidden=true;$('form').hidden=false
if(!id&&!$('settings').open)$('settings').show()
if(r.page==='rules'){rulesReturnUrl='/'+GAME_SLUG;openRules(r.rulesTab,{skipRoute:true})}
else if(r.page==='history'){archiveReturnUrl='/'+GAME_SLUG;archives()}
else{if($('rules')?.open)$('rules').close();if($('archive')?.open)$('archive').close()}
if(isBoot&&!id&&r.page==='play'){$('chooseTitle').setAttribute('tabindex','-1');$('chooseTitle').focus({preventScroll:true})}
updateRouteTitle()
}finally{routeBooting=false}}
window.addEventListener('popstate',()=>{let r=parseClientRoute(location.pathname);if(r.page==='other'||r.page==='lobby'){location.assign(location.pathname);return}applyClientRoute(r,false)})
applyClientRoute(parseClientRoute(location.pathname),true)`;

  js = replaceExact(js, oldBoot, newBoot, `${tag} v6 boot router`);

  // Update document.title in paint() to respect active sub-page route
  js = replaceExact(
    js,
    "document.title=english?'Squeeze Chess':location.pathname==='/chess'?'挤压国际象棋':'挤压象棋'",
    "updateRouteTitle()",
    `${tag} paint() route title`
  );

  // Dictionary entries for lobby/breadcrumb
  const v6Dict = [
    '大厅|Lobby',
    '中国象棋|Xiangqi',
    '国际象棋|Chess',
    '象棋规则|Xiangqi rules',
    '国象规则|Chess rules',
    '象棋棋谱|Xiangqi history',
    '国象棋谱|Chess history',
    '切换中国象棋 ›|Switch to Xiangqi ›',
    '切换国际象棋 ›|Switch to Chess ›',
  ].join('\n');
  js = replaceExact(js, 'const dict=`', 'const dict=`' + v6Dict + '\n', `${tag} dict v6`);

  doc = doc.slice(0, sStart) + js + doc.slice(sEnd);
  fs.writeFileSync(path.join(root, 'src', fileName), doc, 'utf8');
  console.log('Patched v6 src/' + fileName);
}

patchHtmlV6('xiangqi.html', false);
patchHtmlV6('chess.html', true);

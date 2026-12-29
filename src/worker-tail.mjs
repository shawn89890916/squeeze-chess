export class Match{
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
const GAME_META={
 xiangqi:{name:'中国象棋',short:'象棋',defMode:'squeeze'},
 chess:{name:'国际象棋',short:'国象',defMode:'collapse'}
};
const MODE_META={
 standard:{name:'常规',desc:'传统标准规则，无棋盘机关。'},
 squeeze:{name:'挤压',desc:'每隔数步，推板前移挤压一列，挤出棋盘即出局。'},
 collapse:{name:'坍塌',desc:'每隔数步，边缘一列连同棋子下陷出局。'},
 bomb:{name:'轰炸',desc:'每隔数步，随机轰炸橙色标记区域。'},
 fog:{name:'迷雾',desc:'仅见己方视野，杀气心跳预警将军，吃将王即胜。'},
 custom:{name:'自定义',desc:'自由组合玩法、间隔步数、方向与时间限制。'}
};
function parseRoute(rawPath){
 let p=(rawPath||'/').split('?')[0].split('#')[0];
 if(p.length>1)p=p.replace(/\/+$/,'');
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
 return doc.replace(/<title>[^<]*<\/title>/,'<title>'+t+'</title><meta name="description" content="'+d+'"><meta property="og:title" content="'+t+'"><meta property="og:description" content="'+d+'"><link rel="canonical" href="'+c+'">');
}
const notFoundHtml='<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>页面不存在 · 挤压棋局</title><link rel="icon" href="/favicon.svg" type="image/svg+xml"><style>:root{color-scheme:light dark;--bg:#f5f3ee;--ink:#1f2328;--muted:#5c646d;--line:#1f232824;--accent:#d9621f}@media(prefers-color-scheme:dark){:root{--bg:#15181b;--ink:#eceae4;--muted:#9aa3ad;--line:#ffffff22;--accent:#f18944}}*{box-sizing:border-box}body{margin:0;min-height:100svh;display:grid;place-items:center;padding:24px;background:var(--bg);color:var(--ink);font:15px/1.5 -apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;text-align:center}.code{font-size:64px;font-weight:800;letter-spacing:-.04em;color:var(--accent);line-height:1;margin:0 0 12px}h1{font-size:22px;margin:0 0 8px}p{margin:0 0 24px;color:var(--muted)}nav{display:flex;gap:10px;flex-wrap:wrap;justify-content:center}a{padding:9px 18px;border-radius:99px;border:1px solid var(--line);color:var(--ink);text-decoration:none;font-weight:600;transition:background .15s,border-color .15s}a.primary{background:var(--ink);color:var(--bg);border-color:transparent}a:hover{border-color:var(--accent)}</style></head><body><main><div class="code">404</div><h1>页面不存在</h1><p>你访问的子页面地址无效或已移动。</p><nav><a class="primary" href="/">返回大厅</a><a href="/xiangqi">中国象棋</a><a href="/chess">国际象棋</a></nav></main></body></html>';
export default {fetch(req,env){
let url=new URL(req.url),path=url.pathname
if(path==='/favicon.svg'||path==='/favicon.ico')return new Response(faviconSvg,{headers:{'Content-Type':'image/svg+xml;charset=utf-8','Cache-Control':'public,max-age=86400'}})
if(path==='/rig19.js')return new Response(rig,{headers:{'Content-Type':'application/javascript','Cache-Control':'public,max-age=300'}})
if(path==='/press19.mp3')return new Response(Uint8Array.from(atob(audio),s=>s.charCodeAt(0)),{headers:{'Content-Type':'audio/mpeg','Cache-Control':'public,max-age=86400'}})
if(path==='/feedback'&&req.method==='POST'&&req.headers.get('content-type')==='application/json'&&+req.headers.get('content-length')<=1024)return env.GAME.get(env.GAME.idFromName('draw-feedback')).fetch(req)
if(path==='/lan.mjs'||path==='/chess-lan.mjs')return new Response(lan(path==='/lan.mjs'?'':'/chess'),{headers:{'Content-Disposition':'attachment; filename='+path.slice(1),'Content-Type':'application/octet-stream'}})
if(/^\/[rw]\/[a-f0-9]{24}$/.test(path)&&req.method==='POST'&&req.headers.get('content-type')==='application/json'&&+req.headers.get('content-length')<=2048)return env.GAME.get(env.GAME.idFromName(path)).fetch(req)
let route=parseRoute(path)
if(route){
 let doc=route.game==='chess'?west:html
 return new Response(injectMeta(doc,route),{headers:{'content-type':'text/html;charset=utf-8','referrer-policy':'no-referrer'}})
}
return new Response(notFoundHtml,{status:404,headers:{'content-type':'text/html;charset=utf-8'}})}}

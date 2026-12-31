import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import worker,{Match} from '../dist/main.mjs';
class Store{
 constructor(){this.m=new Map();this.tail=Promise.resolve()}
 async get(k){return structuredClone(this.m.get(k))}
 async put(k,v){this.m.set(k,structuredClone(v))}
 async setAlarm(t){this.alarm=t}
 async deleteAll(){this.m.clear()}
 async transaction(fn){let p=this.tail.then(()=>fn(this));this.tail=p.catch(()=>{});return p}
}
const namespaces=new Map();
const env={GAME:{idFromName:x=>x,get(id){if(!namespaces.has(id)){let storage=new Store();namespaces.set(id,{storage,match:new Match({storage})})}return namespaces.get(id).match}}};
const base='https://chess.navopath.com',id='000042',path='/p/'+id,a='a'.repeat(32),b='b'.repeat(32),c='c'.repeat(32);
async function req(path,body=null){let init=body?{method:'POST',headers:{'Content-Type':'application/json','Content-Length':String(JSON.stringify(body).length)},body:JSON.stringify(body)}:{};return worker.fetch(new Request(base+path,init),env)}
function create(key,game='xiangqi'){return {create:true,key,game,variant:'standard',options:{n:5,time:300}}}
const r=await Promise.all([req(path,create(a)),req(path,create(b))]);
assert.deepEqual(r.map(x=>x.status).sort(),[200,409]);
let first=r[0].status===200?a:b,guest=first===a?b:a;
const ok=r.find(x=>x.status===200),initial=await ok.json();
assert.equal(initial.ready,false);assert.equal(initial.party.seat,1);
const secondTry=await req(path,create(first));
assert.equal(secondTry.status,200);assert.equal((await secondTry.json()).ready,false);
assert.equal((await req(path,create(c))).status,409);
assert.equal((await req('/r/'+id,{create:true,key:c,n:5,d:1,standard:true})).status,409);
assert.equal((await req('/w/'+id,{create:true,key:c,n:5,d:1,standard:true})).status,409);
assert.equal((await req('/p/000043',{key:c})).status,400);
let joined=await (await req(path,{key:guest})).json();assert.equal(joined.party.seat,-1);assert(joined.ready);
assert.equal((await req(path,{key:c})).status,400);
let move=await (await req(path,{key:first,version:1,round:1,i:54,j:45,k:0})).json();assert.equal(move.s.k,1);
let propose=await (await req(path,{key:guest,version:1,partyAction:{type:'propose',game:'chess',variant:'fog'}})).json();
let switched=await (await req(path,{key:first,version:1,partyAction:{type:'accept',id:propose.party.proposal.id}})).json();
assert.equal(switched.party.game,'chess');assert.equal(switched.party.version,2);assert.equal(switched.s.b.length,64);assert(switched.ready);
let reload=await (await req(path,{key:guest})).json();assert.equal(reload.party.seat,-1);assert.equal(reload.party.game,'chess');
let invite=await req('/party/'+id);assert.equal(invite.status,302);assert.equal(new URL(invite.headers.get('Location')).pathname,'/room/'+id);
assert.equal((await req('/room/'+id)).status,200);assert.equal((await req('/room/'+id+'?game=chess')).status,200);assert.equal((await req('/chess/party/'+id)).status,200);assert.equal((await req('/xiangqi/party/'+id)).status,200);
assert(!JSON.stringify(switched).includes(first));assert(!JSON.stringify(switched).includes(guest));
assert.equal((await namespaces.get('short-room:'+id).storage.get('r')).createdBy,first);
for(const game of ['chess','xiangqi']){
 const html=fs.readFileSync('src/'+game+'.html','utf8'),start=html.indexOf('function shortRoomCode(){'),end=html.indexOf('function installJoinCode(){',start);
 const data=new Map(),ctx=vm.createContext({crypto:{getRandomValues(a){a[0]=42;return a}},Uint32Array,URL,location:{origin:base},id,party:true,key:first,sessionStorage:{getItem:k=>data.get(k)||null,setItem:(k,v)=>data.set(k,v),removeItem:k=>data.delete(k)},localStorage:{setItem:(k,v)=>data.set(k,v)}});
 vm.runInContext(html.slice(start,end)+'\nglobalThis.setPending=v=>{pendingCreate=v;savePending()};globalThis.clear=clearPending;',ctx);
 assert.equal(ctx.shortRoomCode(),id);assert.equal(ctx.roomJoinPath(id),'/room/'+id);assert.equal(ctx.roomJoinPath(base+'/party/'+id),'/party/'+id);assert.equal(ctx.roomJoinPath('https://evil.invalid/party/'+id),null);assert.equal(ctx.roomJoinPath('12345'),null);
 ctx.setPending({id,key:first,party:true,attempts:0,payload:create(first)});assert.equal(ctx.recoverPending().key,first);ctx.clear();assert.equal(ctx.recoverPending(),null);
}
console.log('PASS: 6-digit leading zero; concurrent collision 200/409; same creator retry idempotent; cross-mode collision; guest auth; third-seat rejection; same room cross-game switch; refresh; paste code and invite URL; pending creation recovery');

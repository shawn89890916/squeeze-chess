import assert from 'node:assert/strict';
import worker,{Match} from '../dist/main.mjs';

class Store{
 constructor(){this.m=new Map()}
 async get(k){return structuredClone(this.m.get(k))}
 async put(k,v){this.m.set(k,structuredClone(v))}
 async setAlarm(t){this.alarm=t}
 async deleteAll(){this.m.clear()}
 async transaction(fn){return await fn(this)}
}
const namespaces=new Map();
const env={GAME:{idFromName:x=>x,get(id){
 if(!namespaces.has(id)){
  const storage=new Store();
  namespaces.set(id,{storage,match:new Match({storage})})
 }
 return namespaces.get(id).match
}}};
const domain='https://chess.navopath.com';
const a='a'.repeat(32),b='b'.repeat(32),c='c'.repeat(32),rid='3'.repeat(24),path='/p/'+rid;
let count=0;
async function req(path,body=null){
 let init=body?{method:'POST',headers:{'Content-Type':'application/json','Content-Length':String(JSON.stringify(body).length)},body:JSON.stringify(body)}:{};
 return worker.fetch(new Request(domain+path,init),env)
}
async function post(body,expected=200,p=path){
 const res=await req(p,body);assert.equal(res.status,expected,JSON.stringify(body));count++;
 return expected===200?await res.json():null
}
let out=await post({create:true,game:'xiangqi',variant:'standard',key:a,options:{n:5,time:300}});
assert(!out.ready);assert.equal(out.party.version,1);assert.equal(out.party.seat,1);assert.equal(out.s.b.length,90);
out=await post({key:a,message:'before join',mid:'4'.repeat(24)});assert.equal(out.chat.length,1);
out=await post({key:b});assert(out.ready);assert.equal(out.party.seat,-1);assert.equal(out.chat[0].text,'before join');await post({key:c},400);
out=await post({key:a,version:1,round:1,i:54,j:45,k:0});assert.equal(out.s.k,1);
const custom={combo:true,kind:'combo',n:6,d:-1,shuffle:false,shrink:2,bomb:true,bombN:4,zone:{lines:true,rows:2,cols:3},fogMask:3,fogCheck:1,strictCheck:true,castle:false,epRule:false,autoQueen:true,stale:false,time:600,inc:5};
out=await post({key:b,version:1,partyAction:{type:'propose',game:'chess',variant:'custom',options:custom}});
const prop=out.party.proposal;assert.equal(prop.by,-1);assert.equal(out.s.k,1);assert.equal(out.party.version,1);
out=await post({key:a,version:1,partyAction:{type:'propose',game:'chess',variant:'standard'}});assert.equal(out.party.error,'pending');assert.equal(out.party.proposal.id,prop.id);
out=await post({key:b,version:1,partyAction:{type:'accept',id:prop.id}});assert.equal(out.party.error,'stale');assert.equal(out.party.version,1);
out=await post({key:a,version:1,partyAction:{type:'reject',id:prop.id}});assert.equal(out.party.proposal,null);assert.equal(out.s.k,1);
out=await post({key:a,version:1,partyAction:{type:'propose',game:'chess',variant:'custom',options:custom}});const nextConfig=out.party.proposal.config,pid=out.party.proposal.id;
out=await post({key:b,version:1,partyAction:{type:'accept',id:pid}});
assert.deepEqual(out.party.config,nextConfig);assert.equal(out.party.version,2);assert.equal(out.party.game,'chess');assert.equal(out.s.b.length,64);assert.equal(out.s.k,0);assert(out.s.combo);assert.equal(out.s.bombN,4);assert.equal(out.s.zone.rows,2);assert.equal(out.party.config.time,600);assert.equal(out.party.config.inc,5);assert.equal(out.party.config.castle,false);assert.equal(out.party.config.epRule,false);assert.equal(out.party.config.autoQueen,true);assert.equal(out.history,null);assert.equal(out.chat[0].text,'before join');
const otherFog=await post({key:a});assert.equal(otherFog.history,null);assert.equal(otherFog.party.seat,1);
out=await post({key:a,version:1,round:1,k:0,i:48,j:40});assert.equal(out.party.error,'stale');assert.equal(out.s.k,0);
out=await post({key:a,version:2,partyAction:{type:'propose',game:'xiangqi',variant:'standard'}});const pid2=out.party.proposal.id;
out=await post({key:b,version:2,partyAction:{type:'accept',id:pid2}});assert.equal(out.party.version,3);assert.equal(out.s.b.length,90);assert.equal(out.party.seat,-1);assert.equal(out.party.config.standard,true);
out=await post({key:a,version:3,round:1,resign:true});assert(out.s.end);
out=await post({key:b,message:'after finished',mid:'5'.repeat(24)});assert.equal(out.chat.at(-1).text,'after finished');
out=await post({key:b,version:3,round:1,rematch:'ask'});assert(out.rematchReq);
out=await post({key:a,version:3,round:1,rematch:'accept'});assert.equal(out.round,2);assert.equal(out.party.version,3);assert.equal(out.party.seat,1);assert.equal(out.t,-1);assert.equal(out.s.end,'');
await new Promise(r=>setTimeout(r,650)); // real room enforces 600 ms between messages from same member
out=await post({key:a,message:'same identity after color swap',mid:'6'.repeat(24)});assert.equal(out.chat.at(-1).t,1);assert.equal(out.chat.at(-1).text,'same identity after color swap');
out=await post({key:a,version:3,round:1,k:0,i:54,j:45});assert.equal(out.party.error,'stale');assert.equal(out.s.k,0);
assert.equal((await req('/party/'+rid)).status,302);assert.equal((await req('/xiangqi/party/'+rid)).status,200);assert.equal((await req('/chess/party/'+rid)).status,200);
for(const legacy of ['/r/'+rid,'/w/'+rid]){
 let old=await post({key:a,n:5,d:1,standard:true},200,legacy);assert(!old.party);
 await post({key:b},200,legacy);assert.equal((await req((legacy[1]==='r'?'/xiangqi':'/chess')+'/room/'+rid)).status,200)
}
assert.deepEqual([...namespaces.keys()].sort(),[path,'/r/'+rid,'/w/'+rid].sort());
const privateState=await namespaces.get(path).storage.get('r');
assert(privateState.members.includes(a)&&privateState.members.includes(b));assert(!JSON.stringify(out).includes(a));assert(namespaces.get(path).storage.alarm-Date.now()>29*86400000);
console.log('Party integration passed',count,'requests; legacy routes and isolated storage, hidden-state handling and chat identity verified');

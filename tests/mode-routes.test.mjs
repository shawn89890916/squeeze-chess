import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import worker from '../dist/main.mjs';
const origin='https://chess.navopath.com';
for(const game of ['chess','xiangqi']){
 const html=fs.readFileSync('src/'+game+'.html','utf8'),start=html.indexOf('const GAME_SLUG='),end=html.indexOf('function routeTitleFor(',start);
 const ctx=vm.createContext({location:{pathname:'/'}});
 vm.runInContext(html.slice(start,end),ctx);
 for(const variant of ['standard','squeeze','collapse','bomb','fog','custom']){
  for(const mode of ['ai','local']){
   const path='/'+game+'/'+mode+'/'+variant;
   const r=ctx.parseClientRoute(path);
   assert.equal(r.page,'session');assert.equal(r.players,mode==='ai'?0:1);
   const res=await worker.fetch(new Request(origin+path),{});
   assert.equal(res.status,200);assert((await res.text()).includes('href="'+origin+path+'"'));
  }
 }
 assert.equal(ctx.parseClientRoute('/room/000042').persistent,true);
 assert.equal(ctx.parseClientRoute('/room/000042').roomId,'000042');
}
assert.equal((await worker.fetch(new Request(origin+'/room/000042?game=chess'),{})).status,200);
assert.equal((await worker.fetch(new Request(origin+'/chess/ai/invalid'),{})).status,404);
console.log('PASS: 24 game × player × variant deep-links, six-digit room and invalid route');

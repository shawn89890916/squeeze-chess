import assert from 'node:assert/strict'
import {read,source,game} from '../scripts/fog/lib.mjs'

for(const name of ['xiangqi','chess']){
 const src=source(name),g=game(src),doc=read('src/'+name+'.html')
 const {input,defence}=Function(src+'\n'+read('scripts/fog/input.js')+';return {input:fogInput,defence:fogDefence}')()
 assert(doc.includes(read('scripts/fog/defence.js')))
 assert(doc.includes('watchdog=setTimeout(rescue,'))
 const samples=name==='xiangqi'?[
  [[85,76],[25,24],[83,63],[19,37],[70,71],[37,40]],
  [[89,80],[1,18],[70,69],[19,28],[69,71],[29,38],[71,68],[28,82],[54,45],[25,79],[81,72],[18,29],[68,23],[8,17],[23,50],[17,26],[50,49]]
 ]:[
  [[48,32],[15,23],[52,44],[9,17],[60,52],[14,30],[44,36],[11,27],[54,46],[2,16],[51,43],[6,21],[57,42],[4,11],[61,47]]
 ]
 for(let line of samples){
  let frames=[g.initial(5,1,false,false,false,1,{},true)]
  for(let m of line)frames.push(g.play(frames.at(-1),...m))
  let s=frames.at(-1)
  for(let level of [0,1,2]){
   let packet=input(frames,s,level)
   assert(packet.position.pulse&&!g.danger(packet.position,s.t))
   const escapes=m=>!g.danger(g.play(s,...m.last),s.t)
   if(line===samples[0])assert(escapes(defence(packet)[0]),'timeout')
   let answers=[]
   Function('postMessage','performance','self',src.replace('performance.now()>until','nodes>=512')+';return onmessage')(m=>answers.push(m.best||m.partial),{now:()=>0},{})({data:packet})
   assert(answers.length&&answers.every(escapes),name+' defence '+level)
  }
  const silent=input(frames.map(f=>({...f,fogCheck:0})),s,2)
  assert(!silent.position.pulse)
  assert.deepEqual(defence(silent),silent.choices.filter(q=>!g.danger(q,s.t)))
 }
 console.log(name,'fog defence OK')
}

import assert from 'node:assert/strict'
import {read,source,game} from '../scripts/fog/lib.mjs'
for(const name of ['xiangqi','chess']){
 const src=source(name),g=game(src),input=Function(src+'\n'+read('scripts/fog/input.js')+';return fogInput')()
 const doc=read('src/'+name+'.html')
 assert(doc.includes(read('scripts/fog/input.js')))
 let best
 const run=Function('postMessage','performance',src.replace('performance.now()>until','nodes>=1024')+';return onmessage')(v=>{if(v.best)best=v.best.last},{now:()=>0})
 const initial=()=>g.initial(5,1,false,false,false,1,{},true)
 function test(line){
  let frames=[initial()]
  for(let [i,j] of line)frames.push(g.play(frames.at(-1),i,j))
  const s=frames.at(-1),data=input(frames,s,2)
  for(const frame of data.frames)frame.b.forEach((p,i)=>assert(frame.sight[i]||p==='.'))
  assert.equal(data.position.pulse,true)
  run({data})
  let q=g.play(s,...best)
  assert(q&&!g.danger(q,s.t),name+' failed to escape '+best)
  console.log(name,'escaped',best)
 }
 if(name==='xiangqi'){
  test([[64,37],[19,21],[37,38],[25,52],[38,39],[52,49]])
  test([[56,47],[19,22],[86,76],[22,58]])
 }else test([[52,36],[12,28],[53,45],[3,39]])
 // Swapping indistinguishable hidden men must not alter a single worker input.
 let a=initial(),b={...a,b:a.b.slice()}
 let [i,j]=name==='chess'?[1,7]:[0,2]
 ;[b.b[i],b.b[j]]=[b.b[j],b.b[i]]
 assert.notDeepEqual(a.b,b.b)
 assert.deepEqual(input([a],a,2),input([b],b,2))
 const model=JSON.parse(read('data/'+name+'.json'))
 assert(src.includes('const riskWeights='+JSON.stringify(model.weights)))
 assert(model.brier<model.visibleOnly)
}

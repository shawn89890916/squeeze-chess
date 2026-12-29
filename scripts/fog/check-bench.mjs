// Seeded legal histories. Full information is used to generate and grade scenarios only.
import {source,game,read} from './lib.mjs'
const [name,first='0',count='100',nodes='1024']=process.argv.slice(2)
const src=source(name),g=game(src),input=Function(src+'\n'+read('scripts/fog/input.js')+';return fogInput')()
let move
const run=Function('postMessage','performance',src.replace('performance.now()>until','nodes>='+Number(nodes))+';return onmessage')(m=>{if(m.best)move=m.best.last},{now:()=>0})
for(let seed=+first;seed<+first+ +count;seed++){
 let r=Math.imul(seed+321,2654435761)>>>0
 const random=()=>((r=Math.imul(1664525,r)+1013904223>>>0)/2**32)
 let s=g.initial(5,1,false,false,false,1,{},true),frames=[s]
 for(let k=0;k<65;k++){
  let opts=g.options(s).map(([i,j])=>g.play(s,i,j)).filter(Boolean)
  if(opts.some(q=>q.end))break
  let safe=opts.filter(q=>!g.danger(q,s.t))
  if(!safe.length)break
  if(g.danger(s,s.t)&&k>=4+seed%25){
   let data=input(frames,s,2)
   move=null;run({data})
   let q=g.play(s,...move),ok=!g.danger(q,s.t)
   let visible=g.danger(data.position,s.t)
   console.log(JSON.stringify({seed,visible,ok,move,line:frames.slice(1).map(u=>u.last)}))
   break
  }
  let checks=safe.filter(q=>g.danger(q,-s.t))
  let pool=checks.length&&k>=3+seed%25?checks:safe
  s=pool[Math.floor(random()*pool.length)];frames.push(s)
 }
}

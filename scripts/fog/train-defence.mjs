import {source,game,read} from './lib.mjs'
const [name,first,count]=process.argv.slice(2),src=source(name),g=game(src)
const {input,threats}=Function(src+'\n'+read('scripts/fog/input.js')+'\n'+read('scripts/fog/features.js')+';return {input:fogInput,threats:fogThreats}')()
for(let seed=+first;seed<+first+ +count;seed++){
 let r=Math.imul(seed+321,2654435761)>>>0
 const random=()=>((r=Math.imul(1664525,r)+1013904223>>>0)/2**32)
 let s=g.initial(5,1,false,false,false,1,{},true),frames=[s]
 for(let k=0;k<54;k++){
  let opts=g.options(s),next
  if(g.danger(s,s.t)){
   const {position,frames:obs}=input(frames,s,2)
   if(!g.danger(position,s.t)){
    const candidates=threats(position,obs)
    let truth=candidates.findIndex(a=>s.b[a.i]===a.p&&g.can(s,a.i,s.b.indexOf(s.t===1?'K':'k')))
    if(truth>=0&&candidates.length>1)console.log(JSON.stringify([truth,candidates.map(a=>a.f)]))
   }
  }
  while(opts.length){
   let idx=Math.floor(random()*opts.length),[i,j]=opts[idx]
   opts[idx]=opts.at(-1);opts.pop()
   let q=g.play(s,i,j)
   if(!q||q.end||g.danger(q,s.t))continue
   next=q
   if(k%5!==4||g.danger(q,-s.t))break
  }
  if(!next)break
  s=next;frames.push(s)
 }
}

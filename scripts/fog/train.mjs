import {game,source} from './lib.mjs'
const name=process.argv[2],g=game(source(name))
let seed=73487,rand=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/2**32)
const rows=[],valid=[]
for(let n=0;n<420;n++){
 let s=g.initial(5,1,false,false,false,1,{},true),mem=[s.b.slice(),s.b.slice()]
 for(let k=0;k<74&&!s.end;k++){
  let t=s.t,v=g.visible(s,t),m=mem[+(t===1)],best=-Infinity,choice
  let obs=s.b.map((p,i)=>{if(v[i])m[i]=p;else if(g.side(m[i])===t)m[i]='.';return v[i]?p:'.'})
  for(let [i,j] of g.options(s)){
   let q=g.play(s,i,j)
   if(!q)continue
   let atk=b=>b.some((p,u)=>g.side(p)===-t&&g.can({...q,b},u,j))
   let attacked=atk(q.b)
   if(rand()<.22&&!q.end){
    let step=b=>{let a=b.slice();a[i]='.';a[j]=q.b[j];if(q.pass>=0)a[q.pass]='.';if(q.rook){a[q.rook[1]]=a[q.rook[0]];a[q.rook[0]]='.'}return a}
    let x=g.fogExposure({...q,b:step(obs)},v,t,j,atk(step(m)))
    ;(n<360?rows:valid).push([x,+attacked])
   }
   let score=(g.price[s.b[j].toLowerCase()]||0)-attacked*(g.price[s.b[i].toLowerCase()]||0)*.72+(g.danger(q,-t)?145:0)-(g.danger(q,t)?3000:0)+rand()*270
   if(score>best){best=score;choice=q}
  }
  if(!choice)break
  s=choice
 }
}
let weights=rows[0][0].map(()=>0)
for(let epoch=0;epoch<16;epoch++){
 for(let i=0;i<rows.length;i++){
  let [x,y]=rows[Math.floor(rand()*rows.length)],err=y-g.fogRisk(x,weights)
  for(let j=0;j<x.length;j++)weights[j]+=(err*x[j]-.00015*weights[j])*.035/(1+epoch)
 }
}
let loss=f=>valid.reduce((a,[x,y])=>a+(f(x)-y)**2,0)/valid.length
console.log(JSON.stringify({name,train:rows.length,validation:valid.length,visibleOnly:loss(x=>x[1]),brier:loss(x=>g.fogRisk(x,weights)),weights:weights.map(x=>+x.toFixed(5))}))

// Search several compatible positions. Normalize each score against that
// position's material so a hypothetical extra rook cannot bias move choice.
const view=s.b.map((p,i)=>vNow[i]?p:'.')
let worlds=particles.map(b=>({b,base:value({...s,b})}))
let pairs=ls.map(real=>{
 let [i,j]=real.last,shown=applyOwnToParticle(view,real),hits=0,dead=0,total=0,space=0
 let states=worlds.map(({b,base})=>{
  let q=applyOwnToParticle(b,real),unsafe=danger(q,s.t)
  if(unsafe)dead++
  if(q.b.some((p,u)=>side(p)===-s.t&&can(q,u,j)))hits++
  let delta=-value(q)-base
  total+=delta
  return {q,base,unsafe,delta}
 })
 let risk=fogRisk(fogExposure(shown,vNow,s.t,j,hits*2>=P),riskWeights)
 let cost=Math.min(950,price[s.b[i].toLowerCase()]||100)
 let sight=visible(states[0].q,s.t)
 for(let u=0;u<sight.length;u++)if(sight[u]&&!vNow[u])space++
 let bias=space*5-cost*(.42*risk+.18*hits/P)-(isBack(real)?115:0)
 let score=total/P+bias-dead/P*9000
 return {real,states,dead,score,bias}
})
const safest=Math.min(...pairs.map(p=>p.dead))
pairs=pairs.filter(p=>p.dead===safest).sort((a,b)=>b.score-a.score)
let best=pairs[0].real,depth=0
if(typeof self!=='undefined')postMessage({partial:best})
until=performance.now()+ms-100;nodes=0;table=new Map();killers=[]
try{
 for(let d=1;d<=[2,4,7][level];d++){
  let count=Math.min(P,[1,3,5][level]),rows=[]
  for(let p of pairs){
   let sum=0,worst=Infinity
   for(let k=0;k<count;k++){
    let {q,base,unsafe}=p.states[Math.floor(k*P/count)]
    let v=unsafe?-3200:-solve(q,d-1,-Infinity,Infinity,1)-base
    v=Math.max(-3200,Math.min(3200,v))
    sum+=v;worst=Math.min(worst,v)
   }
   rows.push({...p,score:.84*sum/count+.16*worst+.65*p.bias})
  }
  rows.sort((a,b)=>b.score-a.score)
  depth=d
  let pool=rows.filter(r=>rows[0].score-r.score<=margin).slice(0,4)
  best=pool[level===2?0:Math.floor(Math.random()*pool.length)].real
  if(typeof self!=='undefined')postMessage({partial:best})
  if(rows.length===1)break
  pairs=rows.slice(0,d===1?9:5)
 }
}catch(err){if(err!==0)throw err}
postMessage({best,depth,ms,nodes});return}

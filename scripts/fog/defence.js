// Only use the observation, never the real board after a candidate move.
// A heartbeat reveals check, not its origin. Test each plausible attacker
// against every reply, including screens, horse legs and discovered attacks.
function fogDefence(data,particles=[]){
 const {position:s,choices,frames=[]}=data,t=s.t,v=s.sight
 if(!v||!choices?.length)return null
 const king=t===1?'K':'k',k=s.b.indexOf(king),w=s.b.length===90?9:8
 if(k<0)return null
 const win=t===-1?'黑方胜':w===9?'红方胜':'白方胜'
 const immediate=choices.find(q=>q.end===win)
 if(immediate)return [immediate]
 // A wall or blast changes the board after the move. Delegate those plies
 // to the existing per-world simulation instead of testing stale squares.
 const live=choices.filter(q=>!q.end||q.end==='和棋')
 const options=live.length?live:choices
 if(s.combo&&((s.shrink&&(s.k+1)%s.n===0)||(s.bomb&&(s.k+1)%(s.bombN||s.n)===0)))return options
 const clear=options.filter(q=>!danger(q,t))
 const list=clear.length?clear:options
 if(danger(s,t)){
  // Let a defender capture instead when it is not shielding a line to the king.
  const guarded=new Set(),free=new Set()
  for(let q of clear){
   let [i,j]=q.last,dx=Math.abs(i%w-k%w),dy=Math.abs((i/w|0)-(k/w|0))
   if(dx&&dy&&(w===9||dx!==dy)&&side(s.b[j])===-t&&can(s,j,k)){guarded.add(j);free.add(q)}
  }
  return list.filter(q=>free.has(q)||!guarded.has(q.last[1]))
 }
 if(!s.pulse)return list
 const hypotheses=fogThreats(s,frames)
 for(let h of hypotheses){
  let z=0
  for(let j=0;j<h.f.length;j++)z+=h.f[j]*defenceWeights[j]
  h.weight=Math.exp(z)
 }
 const scores=list.map(q=>{
  let dangerMass=0,total=0
  for(let {p,i,weight} of hypotheses){
   const b=q.b.slice();b[i]=p
   if(can({...q,b},i,b.indexOf(king)))dangerMass+=weight
   total+=weight
  }
  const probability=total?dangerMass/total:0
  let deaths=0,n=0
  for(let b of particles){
   if(!danger({...s,b},t))continue
   let next=b.slice(),[i,j]=q.last
   next[i]='.';next[j]=q.b[j]
   if(q.rook){next[q.rook[1]]=next[q.rook[0]];next[q.rook[0]]='.'}
   if(q.pass>=0)next[q.pass]='.'
   deaths+=+danger({...q,b:next},t);n++
  }
  return {q,risk:probability+(n ? .52*deaths/n : 0)}
 })
 const min=Math.min(...scores.map(a=>a.risk))
 return scores.filter(a=>a.risk<=min+.002).map(a=>a.q)
}

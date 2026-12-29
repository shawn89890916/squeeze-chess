// Return observations, not hidden boards. Only an actual opening is public.
function fogInput(frames,s,level){
 const t=s.t,own=t===1?3:12,cache=fogInput.cache??=new WeakMap()
 const seen=frames.map(f=>{
  let pair=cache.get(f)
  if(!pair)cache.set(f,pair={})
  if(pair[t])return pair[t]
  let sight=visible(f,t),b=f.b.map((p,i)=>sight[i]?p:'.')
  let ep=f.t===t&&f.ep>=0&&sight[f.ep]?f.ep:-1
  let obs={b,sight,t:f.t,k:f.k,n:f.n,d:f.d,l:f.l,r:f.r,fog:true,classic:true,end:'',
   freedom:f.freedom,flying:f.flying,fogCheck:f.fogCheck,rights:(f.rights&own)|(15^own),ep,
   pulse:f.t===t&&f.fogCheck!==0?danger(f,t):false}
  if(f.t!==t)Object.assign(obs,{last:f.last,rook:f.rook,pass:f.pass})
  return pair[t]=obs
 })
 const position=seen.at(-1),choices=moves(s).map(q=>{
  let [i,j]=q.last,b=position.b.slice()
  b[i]='.';b[j]=q.b[j]
  if(q.rook){b[q.rook[1]]=b[q.rook[0]];b[q.rook[0]]='.'}
  if(q.pass>=0)b[q.pass]='.'
  return {...position,b,t:-t,k:q.k,last:q.last,rook:q.rook,pass:q.pass,ep:q.ep,rights:(q.rights&own)|(15^own),end:q.end}
 })
 let first=seen[0],opening=start().b
 let belief=first.k===0&&first.b.every((p,i)=>!first.sight[i]||p===opening[i])?opening:first.b
 return {position,choices,belief,frames:seen,lastOwn:seen.at(-2)?.last,level}
}

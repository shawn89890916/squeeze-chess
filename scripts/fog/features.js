// Rank possible check sources from public evidence. Use the same features
// for training on simulated histories and inference on masked observations.
function fogThreats(s,frames){
 const t=s.t,v=s.sight,k=s.b.indexOf(t===1?'K':'k'),w=v.length===90?9:8
 const prev=frames.at(-2),lost=prev?.b.findIndex((p,u)=>side(p)===t&&side(s.b[u])!==t)??-1
 const recent=new Map(),types=w===9?'crhpk':'qrbnpk'
 for(let m=frames.length-2;m>=Math.max(0,frames.length-8);m--){
  let f=frames[m]
  for(let u=0;u<v.length;u++)if(side(f.b[u])===-t&&!recent.has(u))recent.set(u,f.b[u])
 }
 const out=[]
 for(let i=0;i<v.length;i++){
  if(v[i])continue
  for(let type of types){
   const p=t===1?type:type.toUpperCase(),b=s.b.slice()
   b[i]=p
   const probe={...s,b,t:-t}
   if(!can(probe,i,k)||b.some((a,u)=>side(a)===t&&can(probe,u,i)))continue
   let route=0
   for(let [u,x] of recent){
    if(x!==p||s.b[u]!=='.'||i===u)continue
    let from=s.b.slice();from[u]=p
    if(can({...s,b:from,t:-t},u,i))route=Math.max(route,prev?.b[u]===p?1:.4)
   }
   let x=i%w,y=i/w|0,dx=Math.abs(x-k%w),dy=Math.abs(y-(k/w|0))
   const rank=t===1?v.length/w-1-y:y,home=t===1?v.length/w-1-(k/w|0):k/w|0
   const f=[+(lost===i),+(recent.get(i)===p),route,+(prev?.sight?.[i]||0),+(lost>=0&&i!==lost)]
   for(let c of types)f.push(...(type===c?[1,+(dx===0),+(dy===0),rank/8,Math.min(1,s.k/30),Math.max(dx,dy)/8,+(home===0),+(x===0||x===w-1),+(x===4),+(rank===2),+(rank===7)]:Array(11).fill(0)))
   out.push({i,p,f})
  }
 }
 return out
}

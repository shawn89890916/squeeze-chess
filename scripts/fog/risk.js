// Features shared by the trainer and the worker. Only the training labels see hidden enemies.
function fogExposure(q,vis,t,j,remembered){
 const w=q.b.length===90?9:8,x=j%w,y=j/w|0,b=q.b
 let known=0,knight=0,near=0,line=0,diagonal=0,screen=0
 for(let i=0;i<b.length;i++){
  if(side(b[i])===-t&&can(q,i,j))known=1
  if(vis[i])continue
  let dx=Math.abs(x-i%w),dy=Math.abs(y-(i/w|0))
  if(dx*dy===2)knight++
  if(Math.max(dx,dy)===1)near++
  if(dx&&dy&&(dx!==dy||w===9))continue
  let step=Math.sign(x-i%w)+w*Math.sign(y-(i/w|0)),n=0
  for(let k=i+step;k!==j;k+=step)if(b[k]!=='.')n++
  if(!n){if(dx&&dy)diagonal++;else line++}
  if(n===1&&w===9)screen++
 }
 let rank=t===1?b.length/w-1-y:y
 return [1,known,+remembered,knight/4,near/4,line/6,diagonal/5,screen/6,rank/8,Math.abs(x-(w-1)/2)/4,Math.min(q.k,80)/80,+(b[j].toLowerCase()==='k'),+(rank>=b.length/w-2)]
}
function fogRisk(x,weights){
 let z=0
 for(let i=0;i<x.length;i++)z+=x[i]*weights[i]
 return 1/(1+Math.exp(-z))
}

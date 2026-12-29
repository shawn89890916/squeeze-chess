import {read} from './lib.mjs'
const rows=read(0).trim().split('\n').map(line=>JSON.parse(line))
const weights=rows[0][1][0].map(()=>0)
for(let epoch=0;epoch<12;epoch++){
 let rate=.045/(1+epoch*.65)
 for(let [truth,features] of rows){
  let values=features.map(f=>Math.exp(f.reduce((s,x,i)=>s+x*weights[i],0)))
  let z=values.reduce((a,b)=>a+b,0)
  for(let i=0;i<weights.length;i++){
   let gradient=features[truth][i]-weights[i]*.00012
   for(let j=0;j<values.length;j++)gradient-=values[j]/z*features[j][i]
   weights[i]+=rate*gradient
  }
 }
}
console.log(JSON.stringify({samples:rows.length,weights:weights.map(x=>+x.toFixed(5))}))

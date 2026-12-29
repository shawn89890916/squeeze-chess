import {execFileSync} from 'node:child_process'
import {source,game,read} from './lib.mjs'
const [name,offset='0',num='2',budget='1024',ref='59eaeb2']=process.argv.slice(2)
let old=execFileSync('git',['show',ref+':src/'+name+'.html'],{encoding:'utf8'}),current=source(name),g=game(current)
let input=Function(current+'\n'+read('scripts/fog/input.js')+';return fogInput')()
let baseline=JSON.parse(old.split('const brain=')[1].split(';\n')[0])
const belief=Function(baseline+'\n'+old.slice(old.indexOf('function buildBelief('),old.indexOf('const brain='))+';return buildBelief')()
function engine(src){
 let reply
 const run=Function('postMessage','performance',src.replace('performance.now()>until','nodes>='+Number(budget))+';return onmessage')(u=>reply=u,{now:()=>0})
 return data=>{reply=null;run({data});return reply.best.last}
}
const before=engine(baseline),after=engine(current)
for(let n=+offset;n<+offset+ +num;n++){
 let seed=348237+n*13573,rand=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/2**32)
 let opening=[g.initial(5,1,false,false,false,1,{},true)]
 for(let k=0;k<4;k++){
  let s=opening.at(-1),ls=g.options(s).map(([i,j])=>g.play(s,i,j)).filter(q=>q&&!q.end&&!g.danger(q,s.t))
  opening.push(ls[Math.floor(rand()*ls.length)])
 }
 for(let t of [1,-1]){
  let frames=opening.slice(),s=frames.at(-1),seen=new Map()
  while(!s.end&&s.k<84){
   let key=g.posKey(s);seen.set(key,(seen.get(key)||0)+1)
   if(seen.get(key)>=3)break
   let [i,j]=s.t===t?after(input(frames,s,2)):before({position:s,frames,belief:belief(frames,s.t),history:frames.map(g.posKey),lastOwn:frames.at(-2).last,level:2})
   s=g.finish(g.play(s,i,j));frames.push(s)
  }
  let result=!s.end?'limit':s.end==='和棋'?'draw':(s.end==='黑方胜'?-1:1)===t?'win':'loss'
  console.log(name,n,t,result,s.k)
 }
}

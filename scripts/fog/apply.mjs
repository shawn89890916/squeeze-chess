import fs from 'node:fs'
import {source,read,risk} from './lib.mjs'
for(const name of ['xiangqi','chess']){
 let file='src/'+name+'.html',doc=read(file),old=source(name)
 const weights=JSON.stringify(JSON.parse(read('data/'+name+'.json')).weights)
 if(old.includes('const riskWeights=')){
  const brain=old.replace(/const riskWeights=\[[^\]]+\]/,'const riskWeights='+weights)
  fs.writeFileSync(file,doc.replace(JSON.stringify(old),()=>JSON.stringify(brain)))
  continue
 }
 let brain=old.slice(0,old.indexOf('let fogScale='))+read('scripts/fog/search.js')+old.slice(old.indexOf('let ms=Math.min(1180'))
 brain=brain.replace('onmessage=e=>{',risk+'\nconst riskWeights='+weights+'\nonmessage=e=>{')
 .replace('ls=options(s).map','ls=e.data.choices||options(s).map')
 .replace('let vNow=visible(s,s.t)','let vNow=s.sight||visible(s,s.t)')
 .replace('base=frames[0].b.slice()','base=(frames[0].sight?e.data.belief:frames[0].b).slice()')
 .replace('let v=visible(cf,t)','let v=cf.sight||visible(cf,t)')
 .replace('?danger(cf,t):null','?(cf.pulse??danger(cf,t)):null')
 .replace('let vq=visible(q,s.t),pref','let vq=vNow,pref')
 .replace('if(!q.end&&!nb.includes(ek))','if(pb!==view&&!q.end&&!nb.includes(ek))')
 .replace("&&!danger(s,s.t)\nfunction applyOwn","&&!s.pulse\nfunction applyOwn")
 .replace('if(obsChk===true&&kSq>=0){','if(obsChk===true&&kSq>=0){\nif(danger({...f,b:mem},t))return [mem.slice()]')
 .replace('for(let j=0;j<N;j++){\nif(lostSq','for(let j of targets[pLow][i]){\nif(lostSq')
 .replace('if(side(pb[j])===-t||!can(ps,i,j))','if(lostSq<0&&side(pb[j])===t||side(pb[j])===-t||!can(ps,i,j))')
 .replaceAll('if(next.length>=maxK*3)break','')

 doc=doc.replace(JSON.stringify(old),()=>JSON.stringify(brain))
 .replace('function think(){',read('scripts/fog/input.js')+'\nfunction think(){')
 .replace(/ai.postMessage\(s.fog\?.*?:\{position:s,history:/,'ai.postMessage(s.fog?fogInput(frames,s,difficulty):{position:s,history:')
 if(!doc.includes('const riskWeights=')||!doc.includes('s.fog?fogInput('))throw Error(file)
 fs.writeFileSync(file,doc)
}

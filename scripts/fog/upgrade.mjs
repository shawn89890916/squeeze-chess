import {read,source} from './lib.mjs'
import fs from 'node:fs'

for(const name of ['xiangqi','chess']){
 const defence='const defenceWeights='+JSON.stringify(JSON.parse(read('data/'+name+'-defence.json')).weights)+'\n'+read('scripts/fog/features.js')+read('scripts/fog/defence.js')
 const file='src/'+name+'.html',doc=read(file),old=source(name)
 if(doc.includes('function fogDefence('))continue
 const packet=doc.includes('function fogComboInput(')
  ? 'sideHasFog(s,s.t)?(s.combo?fogComboInput:fogInput)(frames,s,difficulty)'
  : 's.fog?fogInput(frames,s,difficulty)'
 const next=old.replace('onmessage=e=>{',defence+'\nonmessage=e=>{')
 .replace('let P=particles.length', 'ls=fogDefence(e.data,particles)||ls\nlet P=particles.length')
 const html=doc.replace(JSON.stringify(old),()=>JSON.stringify(next))
 .replace('function think(){',defence+'\nfunction think(){')
 .replace('let fallback;ai.onmessage=',`let packet=${packet}:null
let fallback,answered=false
function rescue(){
 if(token!==motion||answered)return
 reply(fallback||(packet&&fogDefence(packet)?.[0])||moves(s,true)[0],0)
}
ai.onerror=rescue
ai.onmessage=`)
 .replace('function reply(best,ms){\nif(token!==motion)return','function reply(best,ms){\nif(token!==motion||answered)return\nanswered=true')
 .replace('setTimeout(()=>reply(fallback||moves(s,true)[0],0),','setTimeout(rescue,')
 .replace('ai.postMessage('+packet+':','ai.postMessage(packet||')
 if(!html.includes('ai.postMessage(packet||')||!html.includes('answered=true'))throw Error(name)
 fs.writeFileSync(file,html)
}

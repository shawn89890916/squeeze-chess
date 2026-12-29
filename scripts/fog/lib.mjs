import fs from 'node:fs'
export const read=file=>fs.readFileSync(file,'utf8')
export function source(name){
 const s=read('src/'+name+'.html')
 return JSON.parse(s.split('const brain=')[1].split(';\n')[0])
}
export const risk=read('scripts/fog/risk.js')
export function game(src){
 return Function('postMessage',src+'\n'+risk+';return {initial,options,play,can,side,visible,danger,price,fogExposure,fogRisk,finish,posKey} ')(()=>{})
}

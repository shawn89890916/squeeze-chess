// Shared evaluation code injected into both train-all-ai.mjs and apply-v4.mjs
// so training and runtime use byte-identical PSTs and feature vectors.

export function makePosKeyJs(isChess) {
  return isChess
    ? `function posKey(s){return s.b.join('')+'|'+s.t+'|'+(s.rights|0)+'|'+(s.ep??-1)+'|'+s.l+','+s.r+(s.bomb?'|'+(s.targets||[]).join(','):'')}`
    : `function posKey(s){return s.b.join('')+'|'+s.t+'|'+s.l+','+s.r+(s.bomb?'|'+(s.targets||[]).join(','):'')}`;
}

// Chess: 64-square PSTs (White perspective, row 0 = rank 8, row 7 = rank 1)
// Classic balanced PeSTO-inspired middlegame/endgame tables.
export const CHESS_EVAL_JS = `
const chMat={p:100,n:320,b:335,r:500,q:920,k:20000}
const chPst={
p:[
  0,  0,  0,  0,  0,  0,  0,  0,
 50, 50, 50, 50, 50, 50, 50, 50,
 14, 16, 22, 30, 30, 22, 16, 14,
  6,  8, 14, 28, 28, 14,  8,  6,
  2,  4, 12, 24, 24, 12,  4,  2,
  4,  2,  2,-10,-10,  2,  2,  4,
  6, 10, 10,-18,-18, 10, 10,  6,
  0,  0,  0,  0,  0,  0,  0,  0
],
n:[
-52,-40,-30,-30,-30,-30,-40,-52,
-40,-20,  2,  4,  4,  2,-20,-40,
-34,  4, 14, 18, 18, 14,  4,-34,
-32,  6, 18, 24, 24, 18,  6,-32,
-32,  2, 18, 24, 24, 18,  2,-32,
-34,  4, 16, 18, 18, 16,  4,-34,
-40,-20,  0,  6,  6,  0,-20,-40,
-52,-38,-30,-30,-30,-30,-38,-52
],
b:[
-20,-10,-10,-10,-10,-10,-10,-20,
-10,  2,  2,  2,  2,  2,  2,-10,
-10,  6, 10, 12, 12, 10,  6,-10,
-10,  4, 12, 14, 14, 12,  4,-10,
-10,  8, 10, 14, 14, 10,  8,-10,
-10, 12, 12, 10, 10, 12, 12,-10,
-10,  8,  2,  2,  2,  2,  8,-10,
-20,-12,-12,-10,-10,-12,-12,-20
],
r:[
  2,  2,  2,  4,  4,  2,  2,  2,
  8, 14, 14, 14, 14, 14, 14,  8,
 -4,  0,  0,  2,  2,  0,  0, -4,
 -4,  0,  0,  2,  2,  0,  0, -4,
 -4,  0,  0,  2,  2,  0,  0, -4,
 -4,  0,  0,  2,  2,  0,  0, -4,
 -4,  0,  0,  2,  2,  0,  0, -4,
  0,  0,  4,  8,  8,  4,  0,  0
],
q:[
-20,-10,-10, -5, -5,-10,-10,-20,
-10,  0,  0,  0,  0,  0,  0,-10,
-10,  0,  6,  6,  6,  6,  0,-10,
 -5,  0,  6,  6,  6,  6,  0, -5,
  0,  0,  6,  6,  6,  6,  0, -5,
-10,  4,  6,  6,  6,  6,  0,-10,
-10,  0,  4,  0,  0,  0,  0,-10,
-20,-10,-10, -5, -5,-10,-10,-20
],
k:[
-30,-40,-40,-50,-50,-40,-40,-30,
-30,-40,-40,-50,-50,-40,-40,-30,
-30,-40,-40,-50,-50,-40,-40,-30,
-30,-40,-40,-50,-50,-40,-40,-30,
-20,-30,-30,-40,-40,-30,-30,-20,
-10,-20,-20,-20,-20,-20,-20,-10,
 14, 16, -2,-10,-10, -2, 16, 14,
 20, 32, 12,  0,  0, 12, 32, 20
],
ke:[
-45,-35,-25,-18,-18,-25,-35,-45,
-30,-12,  0, 10, 10,  0,-12,-30,
-20, -2, 16, 26, 26, 16, -2,-20,
-18,  2, 22, 34, 34, 22,  2,-18,
-18,  2, 22, 34, 34, 22,  2,-18,
-20, -2, 16, 26, 26, 16, -2,-20,
-30,-15, -4,  4,  4, -4,-15,-30,
-45,-35,-25,-18,-18,-25,-35,-45
]}
function chStdFeat(s){
let b=s.b,t=s.t,mat=0,phase=0,wB=0,bB=0,wDev=0,bDev=0,wCtr=0,bCtr=0,wSafe=0,bSafe=0,wRook=0,bRook=0,wPass=0,bPass=0,wMob=0,bMob=0
let wK=-1,bK=-1,wPFiles=new Uint8Array(8),bPFiles=new Uint8Array(8)
for(let i=0;i<64;i++){
let p=b[i];if(p==='.')continue
let z=side(p),a=p.toLowerCase(),x=i&7,y=i>>3
if(a==='k'){if(z===1)wK=i;else bK=i}
else{
if(a==='p'){if(z===1)wPFiles[x]|=1<<(7-y);else bPFiles[x]|=1<<y}
else phase+=a==='q'?4:a==='r'?2:1
if(a==='b'){if(z===1)wB++;else bB++}
if((a==='n'||a==='b')&&y!==(z===1?7:0)){if(z===1)wDev++;else bDev++}
}}
let eg=Math.max(0,1-phase/24)
for(let i=0;i<64;i++){
let p=b[i];if(p==='.')continue
let z=side(p),a=p.toLowerCase(),x=i&7,y=i>>3,idx=z===1?i:((7-y)<<3)|x
let v=chMat[a]+(a==='k'?chPst.k[idx]*(1-eg)+chPst.ke[idx]*eg:chPst[a][idx])
mat+=z*v
// Center occupancy & rim knight penalty
if(x>=2&&x<=5&&y>=2&&y<=5){
let cw=(x===3||x===4)&&(y===3||y===4)?1.0:.42
if(a==='p')cw*=1.25;else if(a==='n'||a==='b')cw*=.85;else cw*=.35
if(z===1)wCtr+=cw;else bCtr+=cw
}
if(a==='p'){
// Passed pawn check
let clear=true
for(let f=Math.max(0,x-1);f<=Math.min(7,x+1);f++){
let mask=z===1?bPFiles[f]:wPFiles[f]
if(z===1){for(let r=y-1;r>=1;r--)if(mask&(1<<r)){clear=false;break}}
else{for(let r=y+1;r<=6;r++)if(mask&(1<<(7-r))){clear=false;break}}
if(!clear)break
}
if(clear){let adv=z===1?6-y:y-1;if(z===1)wPass+=adv*.28;else bPass+=adv*.28}
}else if(a==='r'){
let ownP=z===1?wPFiles[x]:bPFiles[x],oppP=z===1?bPFiles[x]:wPFiles[x]
if(!ownP){if(z===1)wRook+=!oppP?1.0:.55;else bRook+=!oppP?1.0:.55}
}
}
// King pawn shield (middlegame only)
if(eg<.85){
if(wK>=0){let kx=wK&7,ky=wK>>3;if(ky>=6)for(let f=Math.max(0,kx-1);f<=Math.min(7,kx+1);f++)if(b[(ky-1)*8+f]==='P')wSafe+=1;else if(ky>=2&&b[(ky-2)*8+f]==='P')wSafe+=.45}
if(bK>=0){let kx=bK&7,ky=bK>>3;if(ky<=1)for(let f=Math.max(0,kx-1);f<=Math.min(7,kx+1);f++)if(b[(ky+1)*8+f]==='p')bSafe+=1;else if(ky<=5&&b[(ky+2)*8+f]==='p')bSafe+=.45}
}
// Fast mobility + center attack + hanging count
let po={...s,t:1},pp={...s,t:-1},wHang=0,bHang=0,wAtkK=0,bAtkK=0
let wDef=new Uint8Array(64),bDef=new Uint8Array(64)
for(let i=0;i<64;i++){
let p=b[i];if(p==='.')continue
let z=side(p),a=p.toLowerCase(),pr=z===1?po:pp,def=z===1?wDef:bDef
let list=targets[a][i]
for(let k=0;k<list.length;k++){
let j=list[k]
if(a==='p'){if((j&7)===(i&7))continue;if((j>>3)-(i>>3)!==-z)continue;def[j]++;continue}
// Quick ray/step check for attacks
if(a==='k'){if(Math.abs((j&7)-(i&7))<=1&&Math.abs((j>>3)-(i>>3))<=1)def[j]++;continue}
if(can(pr,i,j)){
def[j]++
if(z===1){wMob++;if(j===27||j===28||j===35||j===36)wCtr+=.18;if(bK>=0&&Math.abs((j&7)-(bK&7))<=1&&Math.abs((j>>3)-(bK>>3))<=1)wAtkK++}
else{bMob++;if(j===27||j===28||j===35||j===36)bCtr+=.18;if(wK>=0&&Math.abs((j&7)-(wK&7))<=1&&Math.abs((j>>3)-(wK>>3))<=1)bAtkK++}
}}}
for(let i=0;i<64;i++){
let p=b[i];if(p==='.')continue
let z=side(p),a=p.toLowerCase();if(a==='k')continue
let val=chMat[a]/500
if(z===1&&bDef[i]&&!wDef[i])wHang+=val
else if(z===-1&&wDef[i]&&!bDef[i])bHang+=val
}
return [
t*mat/1000,
t*(wCtr-bCtr)/4,
t*(wDev-bDev)/4,
t*(wSafe-bSafe)*(1-eg)/3,
t*(wMob-bMob)/30,
t*((wB>=2?1:0)-(bB>=2?1:0)),
t*(wRook-bRook)/2,
t*(wPass-bPass)/2,
-t*(wHang-bHang)/3,
t*(wAtkK-bAtkK)/3
]}
function chStdEval(s,w){
let f=chStdFeat(s),acc=0
for(let i=0;i<f.length;i++)acc+=f[i]*w[i]
return acc*1000}
function chFogScout(q,bq,vis,t){
let vc=0,ec=0,threat=0,shel=0,ep=0,hang=0
let kIdx=bq.b.indexOf(t===1?'K':'k'),ekIdx=bq.b.indexOf(t===1?'k':'K')
if(kIdx>=0&&danger(bq,t))threat=1
for(let u=0;u<64;u++){
if(!vis[u])continue
vc++
let x=u&7,y=u>>3
if(t===1?y<4:y>=4){ec+=(x>=2&&x<=5)?1.2:(x===1||x===6)?.7:.25}
}
let po={...bq,t},pp={...bq,t:-t}
for(let i=0;i<64;i++){
let p=bq.b[i];if(side(p)!==t)continue
let a=p.toLowerCase()
if(kIdx>=0&&a!=='k'&&Math.abs((i&7)-(kIdx&7))<=1&&Math.abs((i>>3)-(kIdx>>3))<=1)shel++
if(ekIdx>=0&&can(po,i,ekIdx))ep++
if(a!=='k'&&bq.b.some((x,ei)=>side(x)===-t&&can(pp,ei,i)))hang+=(chMat[a]||100)/500
}
return [vc/64,ec/24,-threat,shel/4,ep/2,-hang/3]}
function chModeRes(s){
let b=s.b,t=s.t,wMob=0,bMob=0,wSafe=0,bSafe=0,wHang=0,bHang=0,wCtr=0,bCtr=0
let po={...s,t:1},pp={...s,t:-1},wK=b.indexOf('K'),bK=b.indexOf('k')
let wAtk=new Uint8Array(64),bAtk=new Uint8Array(64)
let edge=s.d>0?s.l:s.r,mid=(s.l+s.r)/2
for(let i=0;i<64;i++){
let p=b[i];if(p==='.')continue
let z=side(p),a=p.toLowerCase(),x=i&7,y=i>>3,pr=z===1?po:pp,atk=z===1?wAtk:bAtk
if(a!=='k'){
let cd=1-Math.abs(x-mid)/4
if(z===1)wCtr+=cd;else bCtr+=cd
}
if(s.l<s.r&&!s.bomb&&a==='k'){
let dEdge=Math.abs(x-edge)/Math.max(1,s.r-s.l)
if(z===1)wSafe+=dEdge;else bSafe+=dEdge
}
for(let j of targets[a][i]){
if(a==='p'){if((j&7)!==(i&7)&&(j>>3)-(i>>3)===-z)atk[j]++;continue}
if(can(pr,i,j)){atk[j]++;if(z===1)wMob++;else bMob++}
}}
for(let i=0;i<64;i++){
let p=b[i];if(p==='.')continue
let z=side(p),a=p.toLowerCase();if(a==='k')continue
if(z===1&&bAtk[i]&&!wAtk[i])wHang+=chMat[a]/500
else if(z===-1&&wAtk[i]&&!bAtk[i])bHang+=chMat[a]/500
}
let wChk=bK>=0&&wAtk[bK]?1:0,bChk=wK>=0&&bAtk[wK]?1:0
return [
t*(wMob-bMob)/35,
t*(wSafe-bSafe),
-t*(wHang-bHang)/3,
t*(wCtr-bCtr)/4,
t*(wChk-bChk),
t*Math.sign(s.t)*(s.l<s.r&&!s.bomb?1/(s.n-s.k%s.n):0)
]}
`.trim();

// Xiangqi: 90-square PSTs (Red perspective, row 0 = Black back rank, row 9 = Red back rank)
export const XQ_EVAL_JS = `
const xqMat={p:100,a:185,e:190,h:415,c:445,r:900,k:20000}
const xqPst={
p:[
  9,  9,  9, 11, 13, 11,  9,  9,  9,
 20, 26, 36, 48, 52, 48, 36, 26, 20,
 20, 28, 34, 42, 46, 42, 34, 28, 20,
 14, 20, 26, 34, 38, 34, 26, 20, 14,
 10, 14, 18, 22, 24, 22, 18, 14, 10,
  2,  0,  8,  0, 12,  0,  8,  0,  2,
 -4,  0, -2,  0,  6,  0, -2,  0, -4,
  0,  0,  0,  0,  0,  0,  0,  0,  0,
  0,  0,  0,  0,  0,  0,  0,  0,  0,
  0,  0,  0,  0,  0,  0,  0,  0,  0
],
h:[
 -2,  4,  8, 10,  4, 10,  8,  4, -2,
  2, 12, 18, 20, 10, 20, 18, 12,  2,
  4, 12, 22, 26, 22, 26, 22, 12,  4,
  2, 16, 20, 24, 24, 24, 20, 16,  2,
  2, 14, 22, 22, 24, 22, 22, 14,  2,
  0, 10, 16, 18, 18, 18, 16, 10,  0,
 -4,  6, 14, 12, 10, 12, 14,  6, -4,
 -6,  4, 10, 10,  2, 10, 10,  4, -6,
 -8, -4,  2,  2,-10,  2,  2, -4, -8,
-14,-12, -2, -2, -6, -2, -2,-12,-14
],
c:[
  6,  4,  0,-10,-12,-10,  0,  4,  6,
  2,  2,  0, -4,-14, -4,  0,  2,  2,
  2,  2,  0,-10, -8,-10,  0,  2,  2,
  0,  0, -2,  4, 10,  4, -2,  0,  0,
  0,  0,  0,  2,  6,  2,  0,  0,  0,
 -2,  0,  4,  2,  8,  2,  4,  0, -2,
  0,  0,  0,  2,  6,  2,  0,  0,  0,
  4,  0,  8,  6, 18,  6,  8,  0,  4,
  0,  2,  4,  6,  8,  6,  4,  2,  0,
  0,  0,  2,  6,  8,  6,  2,  0,  0
],
r:[
 14, 14, 12, 18, 16, 18, 12, 14, 14,
 16, 20, 18, 24, 26, 24, 18, 20, 16,
 12, 12, 12, 18, 18, 18, 12, 12, 12,
 12, 18, 16, 22, 22, 22, 16, 18, 12,
 12, 14, 12, 18, 18, 18, 12, 14, 12,
 12, 16, 14, 20, 20, 20, 14, 16, 12,
  6, 10,  8, 14, 14, 14,  8, 10,  6,
  4,  8,  6, 14, 12, 14,  6,  8,  4,
  8,  4,  8, 16,  8, 16,  8,  4,  8,
 -6,  6,  4, 12,  0, 12,  4,  6, -6
],
a:[0,0,0,0,0,0,0,0,0, 0,0,0,0,0,0,0,0,0, 0,0,0,0,0,0,0,0,0, 0,0,0,0,0,0,0,0,0, 0,0,0,0,0,0,0,0,0, 0,0,0,0,0,0,0,0,0, 0,0,0,0,0,0,0,0,0, 0,0,0,4,0,4,0,0,0, 0,0,0,0,10,0,0,0,0, 0,0,0,6,0,6,0,0,0],
e:[0,0,0,0,0,0,0,0,0, 0,0,0,0,0,0,0,0,0, 0,0,0,0,0,0,0,0,0, 0,0,0,0,0,0,0,0,0, 0,0,0,0,0,0,0,0,0, 0,0,4,0,0,0,4,0,0, 0,0,0,0,0,0,0,0,0, 2,0,0,0,12,0,0,0,2, 0,0,0,0,0,0,0,0,0, 0,0,6,0,0,0,6,0,0],
k:[0,0,0,0,0,0,0,0,0, 0,0,0,0,0,0,0,0,0, 0,0,0,0,0,0,0,0,0, 0,0,0,0,0,0,0,0,0, 0,0,0,0,0,0,0,0,0, 0,0,0,0,0,0,0,0,0, 0,0,0,0,0,0,0,0,0, 0,0,0,-4,-6,-4,0,0,0, 0,0,0,2,4,2,0,0,0, 0,0,0,8,14,8,0,0,0]
}
function xqStdFeat(s){
let b=s.b,t=s.t,mat=0,rCtr=0,bCtr=0,rDev=0,bDev=0,rGuard=0,bGuard=0,rXP=0,bXP=0,rCC=0,bCC=0,rMob=0,bMob=0
let rK=-1,bK=-1
for(let i=0;i<90;i++){
let p=b[i];if(p==='.')continue
let z=side(p),a=p.toLowerCase(),x=i%9,y=i/9|0,idx=z===1?i:(9-y)*9+(8-x)
if(a==='k'){if(z===1)rK=i;else bK=i}
mat+=z*(xqMat[a]+(xqPst[a]?xqPst[a][idx]:0))
if(x>=3&&x<=5&&(a==='r'||a==='c'||a==='h')){if(z===1)rCtr+=x===4?1:.5;else bCtr+=x===4?1:.5}
if((a==='r'||a==='h'||a==='c')&&y!==(z===1?9:0)){if(z===1)rDev++;else bDev++}
if(a==='a'||a==='e'){if(z===1)rGuard++;else bGuard++}
if(a==='p'&&(z===1?y<5:y>4)){if(z===1)rXP++;else bXP++}
if(a==='c'&&x===4){if(z===1&&bK>=0&&(bK%9)===4)rCC++;else if(z===-1&&rK>=0&&(rK%9)===4)bCC++}
}
let po={...s,t:1},pp={...s,t:-1},rAtk=new Uint8Array(90),bAtk=new Uint8Array(90),rAtkK=0,bAtkK=0
for(let i=0;i<90;i++){
let p=b[i];if(p==='.')continue
let z=side(p),a=p.toLowerCase(),pr=z===1?po:pp,atk=z===1?rAtk:bAtk
if(a==='k')continue
for(let j of targets[a][i]){
if(can(pr,i,j)){
atk[j]++
if(z===1){rMob++;if(bK>=0&&Math.abs(j%9-bK%9)<=1&&Math.abs((j/9|0)-(bK/9|0))<=1)rAtkK++}
else{bMob++;if(rK>=0&&Math.abs(j%9-rK%9)<=1&&Math.abs((j/9|0)-(rK/9|0))<=1)bAtkK++}
}}}
let rHang=0,bHang=0
for(let i=0;i<90;i++){
let p=b[i];if(p==='.')continue
let z=side(p),a=p.toLowerCase();if(a==='k')continue
if(z===1&&bAtk[i]&&!rAtk[i])rHang+=xqMat[a]/500
else if(z===-1&&rAtk[i]&&!bAtk[i])bHang+=xqMat[a]/500
}
return [
t*mat/1000,
t*(rCtr-bCtr)/4,
t*(rDev-bDev)/6,
t*(rGuard-bGuard)/4,
t*(rMob-bMob)/40,
t*(rXP-bXP)/3,
t*(rCC-bCC)/2,
t*(rAtkK-bAtkK)/2,
-t*(rHang-bHang)/3,
t*((bK>=0&&rAtk[bK]?1:0)-(rK>=0&&bAtk[rK]?1:0))
]}
function xqStdEval(s,w){
let f=xqStdFeat(s),acc=0
for(let i=0;i<f.length;i++)acc+=f[i]*w[i]
return acc*1000}
function xqFogScout(q,bq,vis,t){
let vc=0,ec=0,threat=0,shel=0,ep=0,hang=0
let kIdx=bq.b.indexOf(t===1?'K':'k'),ekIdx=bq.b.indexOf(t===1?'k':'K')
if(kIdx>=0&&danger(bq,t))threat=1
for(let u=0;u<90;u++){
if(!vis[u])continue
vc++
let x=u%9,y=u/9|0
if(t===1?y<5:y>=5){ec+=(x>=2&&x<=6)?1.15:(x===1||x===7)?.7:.3}
}
let po={...bq,t},pp={...bq,t:-t}
for(let i=0;i<90;i++){
let p=bq.b[i];if(side(p)!==t)continue
let a=p.toLowerCase()
if(kIdx>=0&&a!=='k'&&Math.abs(i%9-kIdx%9)<=1&&Math.abs((i/9|0)-(kIdx/9|0))<=1)shel++
if(ekIdx>=0&&can(po,i,ekIdx))ep++
if(a!=='k'&&bq.b.some((x,ei)=>side(x)===-t&&can(pp,ei,i)))hang+=(xqMat[a]||100)/500
}
return [vc/90,ec/35,-threat,shel/4,ep/2,-hang/3]}
function xqModeRes(s){
let b=s.b,t=s.t,rMob=0,bMob=0,rSafe=0,bSafe=0,rHang=0,bHang=0,rCtr=0,bCtr=0
let po={...s,t:1},pp={...s,t:-1},rK=b.indexOf('K'),bK=b.indexOf('k')
let rAtk=new Uint8Array(90),bAtk=new Uint8Array(90)
let edge=s.d>0?s.l:s.r,mid=(s.l+s.r)/2
for(let i=0;i<90;i++){
let p=b[i];if(p==='.')continue
let z=side(p),a=p.toLowerCase(),x=i%9,pr=z===1?po:pp,atk=z===1?rAtk:bAtk
if(a!=='k'){
let cd=1-Math.abs(x-mid)/4.5
if(z===1)rCtr+=cd;else bCtr+=cd
}
if(s.l<s.r&&!s.bomb&&a==='k'){
let dEdge=Math.abs(x-edge)/Math.max(1,s.r-s.l)
if(z===1)rSafe+=dEdge;else bSafe+=dEdge
}
if(a==='k')continue
for(let j of targets[a][i]){
if(can(pr,i,j)){atk[j]++;if(z===1)rMob++;else bMob++}
}}
for(let i=0;i<90;i++){
let p=b[i];if(p==='.')continue
let z=side(p),a=p.toLowerCase();if(a==='k')continue
if(z===1&&bAtk[i]&&!rAtk[i])rHang+=xqMat[a]/500
else if(z===-1&&rAtk[i]&&!bAtk[i])bHang+=xqMat[a]/500
}
let rChk=bK>=0&&rAtk[bK]?1:0,bChk=rK>=0&&bAtk[rK]?1:0
return [
t*(rMob-bMob)/45,
t*(rSafe-bSafe),
-t*(rHang-bHang)/3,
t*(rCtr-bCtr)/5,
t*(rChk-bChk),
t*Math.sign(s.t)*(s.l<s.r&&!s.bomb?1/(s.n-s.k%s.n):0)
]}
`.trim();

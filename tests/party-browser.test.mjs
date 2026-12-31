import worker,{Match} from '../dist/main.mjs';
import {createRequire} from 'node:module';const require=createRequire(process.cwd()+'/test.cjs');const {chromium}=require('playwright');
class Store{constructor(){this.m=new Map();this.tail=Promise.resolve()}async get(k){return structuredClone(this.m.get(k))}async put(k,v){this.m.set(k,structuredClone(v))}async setAlarm(t){this.alarm=t}async deleteAll(){this.m.clear()}async transaction(fn){const p=this.tail.then(()=>fn(this));this.tail=p.catch(()=>{});return p}}
const namespaces=new Map();const env={GAME:{idFromName:x=>x,get(id){if(!namespaces.has(id)){const storage=new Store();namespaces.set(id,{storage,match:new Match({storage})})}return namespaces.get(id).match}}};
const b=await chromium.launch({headless:true,executablePath:'/usr/bin/chromium',args:['--no-sandbox']});let errors=[];
async function page(){const ctx=await b.newContext({viewport:{width:1000,height:850}});await ctx.route('https://chess.navopath.com/**',async route=>{try{const r=route.request(),headers=await r.allHeaders(),data=r.postData();const body=data||undefined;if(body)headers['content-length']=String(Buffer.byteLength(body));else delete headers['content-length'];const response=await worker.fetch(new Request(r.url(),{method:r.method(),headers,body}),env);await route.fulfill({status:response.status,headers:Object.fromEntries(response.headers.entries()),body:Buffer.from(await response.arrayBuffer())})}catch(e){errors.push('route '+e.message);await route.abort()}});await ctx.route('https://fonts.googleapis.com/**',r=>r.abort());const p=await ctx.newPage();p.on('pageerror',e=>{errors.push('page '+e.message);console.log('PAGEERROR',e.message)});return p}
try{
 const p1=await page();await p1.goto('https://chess.navopath.com/xiangqi/standard');
 await p1.locator('#players button').nth(2).click();await p1.locator('#begin').click();
 await p1.waitForURL(/\/xiangqi\/party\/[a-f0-9]{24}/,{timeout:12000});
 console.log('P1',p1.url(),await p1.locator('#status').innerText());
 await p1.locator('#party17').waitFor({state:'visible',timeout:12000});
 const id=p1.url().split('/').at(-1);
 const p2=await page();await p2.goto('https://chess.navopath.com/party/'+id);
 await p2.waitForURL(/\/xiangqi\/party\//);
 await p2.waitForFunction(()=>document.querySelector('#party17')&&!document.querySelector('#party17').hidden);
 for(const p of [p1,p2]){await p.evaluate(()=>{document.querySelectorAll('dialog[open]').forEach(d=>{if(d.id!=='partyRoom')d.close()})})}
 console.log('P2',p2.url(),await p2.locator('#status').innerText());
 await p1.locator('#party17').click();
 await p1.waitForFunction(()=>!document.querySelector('#partyPropose').disabled);
 await p1.locator('#partyGame').selectOption('chess');await p1.locator('#partyVariant').selectOption('fog');await p1.locator('#partyPropose').click();
 await p2.waitForFunction(()=>document.querySelector('#party17').classList.contains('unread'),{timeout:14000});
 await p2.locator('#party17').click();
 console.log('Proposal visible',await p2.locator('#partyOfferText').innerText());
 await p2.locator('#partyOfferActions button').first().click();
 await Promise.all([p1.waitForURL(/\/chess\/party\//,{timeout:18000}),p2.waitForURL(/\/chess\/party\//,{timeout:18000})]);
 console.log('Both switched',p1.url(),p2.url());
 for(const p of [p1,p2]){await p.waitForFunction(()=>document.querySelector('#party17')&&!document.querySelector('#party17').hidden);await p.evaluate(()=>{document.querySelectorAll('dialog[open]').forEach(d=>d.close())})}
 await p1.locator('#chat17').click();await p1.locator('#draft17').fill('persistent-room browser message');await p1.locator('#send17').click();
 await p2.waitForFunction(()=>document.querySelector('#chat17').classList.contains('unread'),{timeout:16000});
 await p2.locator('#chat17').click();await p2.locator('#messages17').getByText('persistent-room browser message').waitFor();
 console.log('Chat visible in other board, errors',errors);
 if(errors.length)throw Error(errors.join('; '));
}finally{await b.close()}

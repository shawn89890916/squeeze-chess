import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
for(const name of ['xiangqi','chess']){
 const html=fs.readFileSync('src/'+name+'.html','utf8');
 const start=html.indexOf('function partyUI17(){'),end=html.indexOf('function canContinue20(){',start);
 assert(start>=0&&end>start);
 class Element{
  constructor(){this.children=[];this.dataset={};this.hidden=false;this.open=true;this.disabled=false;this.replaces=0;this.classList={toggle(){}}}
  replaceChildren(){this.replaces++;this.children=[]}
  append(el){this.children.push(el)}
 }
 const els=new Map(),$=id=>{if(!els.has(id))els.set(id,new Element());return els.get(id)}
 const c={$,document:{createElement:()=>new Element()},party:true,awaitingSeat:false,id:'test',me:1,expired:false,ready:true,disconnected:false,partySending:false,partySnapshot:{game:'chess',variant:'fog',seat:1,proposal:{id:'A',by:-1,game:'chess',variant:'fog',config:{}}},partyName:g=>g,partyMode:m=>m,partyConfigText:()=>'',bi:(a,b)=>b,enUI:()=>true,partySend(){}};
 vm.createContext(c);vm.runInContext(html.slice(start,end),c);c.partyUI17();
 const actions=$('partyOfferActions'),[yes,no]=actions.children;assert(yes&&no);assert.equal(actions.replaces,1);
 for(let i=0;i<10;i++){c.partySnapshot={...c.partySnapshot,proposal:{...c.partySnapshot.proposal}};c.partyUI17()}
 assert.equal(actions.children[0],yes);assert.equal(actions.children[1],no);assert.equal(actions.replaces,1);
 c.partySending=true;c.partyUI17();assert.equal(actions.children[0],yes);assert.equal(yes.disabled,true);
 c.partySending=false;c.partyUI17();assert.equal(actions.children[0],yes);assert.equal(yes.disabled,false);
 c.partySnapshot.proposal={...c.partySnapshot.proposal,id:'B'};c.partyUI17();assert.notEqual(actions.children[0],yes);assert.equal(actions.replaces,2);
 c.partySnapshot.proposal=null;c.partyUI17();assert.equal(actions.children.length,0);assert.equal(actions.replaces,3);
 console.log(name+' proposal DOM stays stable during polls and disabling');
}

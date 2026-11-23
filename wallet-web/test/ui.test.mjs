import {test} from 'node:test';
import assert from 'node:assert/strict';

// Small event harness for application races; not a substitute for browser layout QA.
async function harness({expireAfterPurchase=false}={}){
 const elements=new Map();
 class Element {
  value='';textContent='';hidden=false;disabled=false;returnValue='';open=false;handlers=new Map();children=[];classList={toggle(){}};
  set id(value){elements.set(value,this);}
  addEventListener(name,handler){this.handlers.set(name,handler);}
  fire(name){return this.handlers.get(name)?.({preventDefault(){}});}
  append(...items){this.children.push(...items);}
  replaceChildren(...items){this.children=items;}
  querySelector(){return this.button??=new Element();}
  showModal(){this.open=true;}
  close(value){if(!this.open)return;this.open=false;if(value!==undefined)this.returnValue=value;this.fire('close');}
 }
 const element=id=>{if(!elements.has(id))elements.set(id,new Element());return elements.get(id);};
 globalThis.document={getElementById:element,createElement:()=>new Element()};
 globalThis.window={addEventListener(){}};
 const storage=new Map();globalThis.sessionStorage={getItem:k=>storage.get(k)??null,setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)};
 let purchases=0;
 globalThis.fetch=async(path)=>{
  const response=(body,status=200)=>new Response(JSON.stringify(body),{status});
  if(path.endsWith('/login'))return response({accessToken:'access',refreshToken:'refresh'});
  if(path.endsWith('/me'))return response({id:'buyer',name:'Comprador'});
  if(path==='/api/bank/tickets'){purchases++;return response({tickets:[]},201);}
  if(expireAfterPurchase&&purchases)return response({},401);
  if(path.endsWith('/account'))return response({balanceCents:200000});
  return response({items:[]});
 };
 await import(`../public/app.mjs?case=${crypto.randomUUID()}`);
 const settle=async()=>{for(let i=0;i<20;i++)await new Promise(r=>setImmediate(r));};
 element('email').value='buyer@example.test';element('password').value='fake-password';element('login-form').fire('submit');await settle();
 return {element,settle,storage,purchases:()=>purchases};
}
test('Escape cancela una nueva selección después de una confirmación anterior',async()=>{
 const h=await harness(),el=h.element;
 el('qty-5000').value='1';el('purchase-form').fire('submit');el('confirm-dialog').close('confirm');await h.settle();
 assert.equal(h.purchases(),1);
 el('qty-5000').value='2';el('purchase-form').fire('submit');el('confirm-dialog').close();await h.settle();
 assert.equal(h.purchases(),1);assert.equal(h.storage.size,0);
});
test('sesión rechazada al actualizar después de comprar vuelve al acceso',async()=>{
 const h=await harness({expireAfterPurchase:true}),el=h.element;
 el('qty-5000').value='1';el('purchase-form').fire('submit');el('confirm-dialog').close('confirm');await h.settle();
 assert.equal(h.purchases(),1);assert.equal(el('access').hidden,false);assert.equal(el('wallet').hidden,true);assert.equal(h.storage.size,0);
});

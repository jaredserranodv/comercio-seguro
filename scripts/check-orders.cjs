const {request}=require('node:https');
const {readFileSync}=require('node:fs');
const {resolve}=require('node:path');
const {randomUUID}=require('node:crypto');
const assert=require('node:assert/strict');
const ca=readFileSync(resolve(__dirname,'../infra/tls/generated/ca.pem'));
function call(path,method='GET',body,token,key){return new Promise((resolve,reject)=>{
 const req=request({hostname:'127.0.0.1',port:18443,path,method,ca,agent:false,headers:{'content-type':'application/json',...(token?{authorization:`Bearer ${token}`} : {}),...(key?{'idempotency-key':key}:{})}},res=>{
 let text='';res.on('data',c=>text+=c);res.on('error',reject);res.on('end',()=>{clearTimeout(timer);try{resolve({status:res.statusCode,body:text?JSON.parse(text):null});}catch{reject(new Error('Respuesta no JSON'));}});
 });const timer=setTimeout(()=>req.destroy(new Error('Tiempo agotado')),15000);req.on('error',e=>{clearTimeout(timer);reject(e);});req.end(body===undefined?undefined:JSON.stringify(body));
});}
(async()=>{
 const login=async()=>{const email=`orders-${randomUUID()}@example.com`,password=randomUUID();assert.equal((await call('/auth/register','POST',{name:'Prueba pedidos',email,password})).status,201);const r=await call('/auth/login','POST',{email,password});assert.equal(r.status,200);return r.body;};
 const a=await login(),b=await login();let order;
 try{
  const catalog=await call('/products');assert.equal(catalog.status,200);const product=catalog.body.items.find(p=>p.stock>0);assert.ok(product,'Se requiere un producto con existencias');
  const body={items:[{productId:product.id,quantity:1}]},key=randomUUID();
  const created=await call('/orders','POST',body,a.accessToken,key);assert.equal(created.status,201);order=created.body;
  assert.equal(order.totalCents,product.priceCents);assert.equal(Date.parse(order.expiresAt)-Date.parse(order.createdAt),240000);console.log('PASS reserva de 4 minutos y precio del servidor');
  const repeat=await call('/orders','POST',body,a.accessToken,key);assert.equal(repeat.status,200);assert.equal(repeat.body.id,order.id);console.log('PASS reintento sin duplicar pedido');
  assert.equal((await call('/orders','POST',{items:[{productId:product.id,quantity:2}]},a.accessToken,key)).status,409);console.log('PASS rechazo de clave con otro contenido');
  assert.equal((await call(`/orders/${order.id}`,'GET',undefined,b.accessToken)).status,404);assert.equal((await call(`/orders/${order.id}/cancel`,'POST',undefined,b.accessToken)).status,404);console.log('PASS aislamiento entre compradores');
  for(let i=0;i<2;i++)assert.equal((await call(`/orders/${order.id}/cancel`,'POST',undefined,a.accessToken)).body.status,'CANCELLED');console.log('PASS cancelación repetible');
  await call('/auth/logout','POST',{refreshToken:a.refreshToken});assert.equal((await call(`/orders/${order.id}`,'GET',undefined,a.accessToken)).status,401);console.log('PASS rechazo de sesión revocada');
 }finally{if(order)await call(`/orders/${order.id}/cancel`,'POST',undefined,a.accessToken).catch(()=>{});await call('/auth/logout','POST',{refreshToken:a.refreshToken}).catch(()=>{});await call('/auth/logout','POST',{refreshToken:b.refreshToken}).catch(()=>{});}
})().catch(e=>{console.error('FAIL pedidos:',e.message);process.exitCode=1;});

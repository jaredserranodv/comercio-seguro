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
 const pause=ms=>new Promise(r=>setTimeout(r,ms));
 const login=async()=>{const email=`payments-${randomUUID()}@example.com`,password=randomUUID();assert.equal((await call('/auth/register','POST',{name:'Prueba Pagos',email,password})).status,201);const response=await call('/auth/login','POST',{email,password});assert.equal(response.status,200);return {...response.body,password};};
 const a=await login(),b=await login();
 const finish=async(id)=>{for(let n=0;n<20;n++){const r=await call(`/payments/${id}`,'GET',undefined,a.accessToken);assert.equal(r.status,200);if(['SUCCEEDED','REJECTED','CANCELLED','COMPENSATED'].includes(r.body.status))return r.body;await pause(1500);}throw new Error(`Pago ${id} sigue pendiente; consulta ese identificador, no crees otro pago.`);};
 try{
  const catalog=await call('/products');assert.equal(catalog.status,200);
  const p=catalog.body.items.filter(p=>p.stock>=2&&p.priceCents>=10000&&p.priceCents<=200000&&p.priceCents%5000===0).sort((x,y)=>x.priceCents-y.priceCents)[0];assert.ok(p,'Se requiere producto con dos unidades, precio entre $100 y $2000 y múltiplo de $50');
  const quantities=new Map([[5000,1]]);let rest=p.priceCents-5000;
  for(const value of [50000,20000,10000,5000]){const q=Math.floor(rest/value);if(q)quantities.set(value,(quantities.get(value)||0)+q);rest%=value;}
  const issued=await call('/bank/tickets','POST',{items:[...quantities].map(([valueCents,quantity])=>({valueCents,quantity}))},a.accessToken,randomUUID());assert.equal(issued.status,201);
  const ticketIds=issued.body.tickets.map(t=>t.payload.id).sort();assert.ok(ticketIds.length>=2);
  const reserve=async()=>{const r=await call('/orders','POST',{items:[{productId:p.id,quantity:1}]},a.accessToken,randomUUID());assert.equal(r.status,201);return r.body;};
  const order=await reserve(),paymentId=randomUUID();
  const authBody={orderId:order.id,paymentId,ticketIds,password:a.password};
  assert.equal((await call('/auth/payment-authorization','POST',{...authBody,password:'contraseña incorrecta'},a.accessToken)).status,401);
  const authorization=await call('/auth/payment-authorization','POST',authBody,a.accessToken);assert.equal(authorization.status,200);console.log('PASS autorización con reautenticación y monto del pedido');
  const paid=await call('/payments','POST',{authorization:authorization.body},a.accessToken);assert.equal(paid.status,202);assert.equal((await finish(paymentId)).status,'SUCCEEDED');
  assert.equal((await call(`/orders/${order.id}`,'GET',undefined,a.accessToken)).body.status,'PAID');console.log('PASS compra confirmada mediante RabbitMQ y canje de varios tickets');
  assert.equal((await call('/payments','POST',{authorization:authorization.body},a.accessToken)).status,200);
  assert.equal((await call(`/payments/${paymentId}`,'GET',undefined,b.accessToken)).status,404);
  assert.equal((await call(`/payments/${paymentId}/cancel`,'POST',undefined,a.accessToken)).status,409);console.log('PASS reintento, propietario y compra confirmada inmutable');
  const second=await reserve(),secondId=randomUUID();
  const secondAuth=await call('/auth/payment-authorization','POST',{orderId:second.id,paymentId:secondId,ticketIds,password:a.password},a.accessToken);assert.equal(secondAuth.status,200);
  assert.equal((await call('/payments','POST',{authorization:secondAuth.body},a.accessToken)).status,202);
  assert.equal((await finish(secondId)).status,'REJECTED');assert.equal((await call(`/orders/${second.id}`,'GET',undefined,a.accessToken)).body.status,'CANCELLED');console.log('PASS doble gasto rechazado y reserva liberada');
  await call('/auth/logout','POST',{refreshToken:a.refreshToken});assert.equal((await call(`/payments/${paymentId}`,'GET',undefined,a.accessToken)).status,401);console.log('PASS sesión revocada');
 }finally{await call('/auth/logout','POST',{refreshToken:a.refreshToken}).catch(()=>{});await call('/auth/logout','POST',{refreshToken:b.refreshToken}).catch(()=>{});}
})().catch(e=>{console.error('FAIL Pagos:',e.message);process.exitCode=1;});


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
 const {createPublicKey,verify,constants}=require('node:crypto');
 const publicKey=createPublicKey(readFileSync(resolve(__dirname,'../infra/tls/bank-generated/tickets-public.pem')));
 const login=async()=>{const email=`bank-${randomUUID()}@example.com`,password=randomUUID();assert.equal((await call('/auth/register','POST',{name:'Prueba Banco',email,password})).status,201);const result=await call('/auth/login','POST',{email,password});assert.equal(result.status,200);return result.body;};
 const a=await login(),b=await login();
 try{
  for(let i=0;i<2;i++){const account=await call('/bank/account','GET',undefined,a.accessToken);assert.equal(account.status,200);assert.equal(account.body.balanceCents,200000);}console.log('PASS saldo inicial único de $2000 ficticios');
  const body={items:[{valueCents:5000,quantity:2}]},key=randomUUID();
  const issued=await call('/bank/tickets','POST',body,a.accessToken,key);assert.equal(issued.status,201);assert.equal(issued.body.balanceCents,190000);assert.equal(issued.body.tickets.length,2);
  for(const ticket of issued.body.tickets){assert.ok(verify('sha256',Buffer.from(JSON.stringify(ticket.payload)),{key:publicKey,padding:constants.RSA_PKCS1_PSS_PADDING,saltLength:32},Buffer.from(ticket.signature,'base64url')));assert.equal(Date.parse(ticket.payload.expiresAt)-Date.parse(ticket.payload.issuedAt),2592000000);}console.log('PASS emisión y firma RSA-PSS, vigencia de 30 días');
  const replay=await call('/bank/tickets','POST',body,a.accessToken,key);assert.equal(replay.status,200);assert.deepEqual(replay.body,issued.body);assert.equal((await call('/bank/account','GET',undefined,a.accessToken)).body.balanceCents,190000);console.log('PASS reintento sin nuevo débito');
  assert.equal((await call('/bank/tickets','POST',{items:[{valueCents:5000,quantity:1}]},a.accessToken,key)).status,409);
  assert.equal((await call('/bank/tickets','POST',{items:[{valueCents:50000,quantity:4}]},a.accessToken,randomUUID())).status,409);assert.equal((await call('/bank/account','GET',undefined,a.accessToken)).body.balanceCents,190000);console.log('PASS rechazo de cambio de contenido y saldo insuficiente');
  assert.equal((await call(`/bank/tickets/${issued.body.tickets[0].payload.id}`,'GET',undefined,b.accessToken)).status,404);assert.equal((await call('/bank/tickets','GET',undefined,a.accessToken)).body.items.length,2);console.log('PASS tickets privados por comprador');
  await call('/auth/logout','POST',{refreshToken:a.refreshToken});assert.equal((await call('/bank/account','GET',undefined,a.accessToken)).status,401);console.log('PASS sesión revocada');
 }finally{await call('/auth/logout','POST',{refreshToken:a.refreshToken}).catch(()=>{});await call('/auth/logout','POST',{refreshToken:b.refreshToken}).catch(()=>{});}
})().catch(e=>{console.error('FAIL Banco:',e.message);process.exitCode=1;});


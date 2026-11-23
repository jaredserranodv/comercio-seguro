import {test} from 'node:test';
import assert from 'node:assert/strict';
import {request} from 'node:https';
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {generateKeyPairSync,randomUUID} from 'node:crypto';
import {createApp} from '../src/create-app';
const backend=resolve(__dirname,'../../..');
// The test double must throw the exception class of the service handling it.
const {NotFoundException}=require(resolve(backend,'payments/node_modules/@nestjs/common'));
const {createIdentityApp}=require(resolve(backend,'identity/dist/src/app')),{Auth}=require(resolve(backend,'identity/dist/src/auth')),{Passwords}=require(resolve(backend,'identity/dist/src/passwords')),{Tokens}=require(resolve(backend,'identity/dist/src/tokens')),{MemoryStore}=require(resolve(backend,'identity/dist/test/memory-store')),{PaymentAuthorization}=require(resolve(backend,'identity/dist/src/payment-authorization'));
const {createPaymentsApp}=require(resolve(backend,'payments/dist/src/app')),{BuyerToken}=require(resolve(backend,'payments/dist/src/buyer-token')),finance=require(resolve(backend,'finance'));
test('gateway→Identidad/Pagos mTLS: autorización con contraseña, 202, propietario y revocación',async()=>{
 const keys=generateKeyPairSync('rsa',{modulusLength:3072}),passwords=new Passwords(),auth=new Auth(new MemoryStore(),passwords,new Tokens(keys.privateKey,keys.publicKey),await passwords.hash('dummy-not-user'));
 const tls=(service:string)=>{const file=(name:string)=>readFileSync(resolve(`../../infra/tls/${service}-generated`,name));return {key:file(`${service}-key.pem`),cert:file(`${service}.pem`),ca:file('client-ca.pem'),requestCert:true,rejectUnauthorized:true};};
 const orderId=randomUUID(),paymentId=randomUUID(),ticketId=randomUUID();let owner='',calls=0;
 const authorizer=new PaymentAuthorization(auth,{request:async(_to:string,_type:string,b:any)=>({ok:true,order:{id:b.orderId,buyerId:b.ownerId,totalCents:5000,currency:'MXN',status:'RESERVED',expiresAt:Date.now()+240000}})},keys.privateKey);
 const identity=await createIdentityApp(auth,tls('identity'),authorizer);
 const repo={forOrder:async(buyer:string,id:string)=>{if(buyer!==owner||id!==orderId)throw new NotFoundException();return {id:paymentId,orderId,status:'ADMITTING'};},create:async(buyer:string,b:any)=>{const p=finance.validateAuthorization(b.authorization,keys.publicKey);assert.equal(p.ownerId,buyer);owner=buyer;calls++;return {status:202,body:{id:p.paymentId,status:'ADMITTING'}};},get:async(buyer:string,id:string)=>{if(buyer!==owner)throw new NotFoundException();return {id,status:'ADMITTING'};},cancel:async()=>({status:'CANCELLING'})};
 const payments=await createPaymentsApp(repo,new BuyerToken(keys.publicKey),tls('payments'));
 await identity.listen(0,'127.0.0.1');await payments.listen(0,'127.0.0.1');
 process.env.IDENTITY_HOST='127.0.0.1';process.env.IDENTITY_PORT=String(identity.getHttpServer().address().port);process.env.PAYMENTS_HOST='127.0.0.1';process.env.PAYMENTS_PORT=String(payments.getHttpServer().address().port);
 const gateway=await createApp();await gateway.listen(0,'127.0.0.1');
 const call=(path:string,method:string,body?:unknown,token?:string)=>new Promise<{status:number;body:any}>((resolve,reject)=>{
  const req=request({hostname:'127.0.0.1',port:gateway.getHttpServer().address().port,path,method,ca:readFileSync('../../infra/tls/generated/ca.pem'),agent:false,headers:{'content-type':'application/json',...(token?{authorization:`Bearer ${token}`}:{})}},res=>{let text='';res.on('data',c=>text+=c);res.on('end',()=>resolve({status:res.statusCode!,body:text?JSON.parse(text):null}));});req.on('error',reject);req.end(body===undefined?undefined:JSON.stringify(body));
 });
 try{
  const login=async()=>{const email=`${randomUUID()}@example.com`,password='contraseña de prueba segura';assert.equal((await call('/auth/register','POST',{name:'Test',email,password})).status,201);const session=await call('/auth/login','POST',{email,password});assert.equal(session.status,200);return {...session.body,password};};
  const a=await login(),b=await login(),body={orderId,paymentId,ticketIds:[ticketId],password:a.password};
  assert.equal((await call('/auth/payment-authorization','POST',{...body,password:'incorrecta'},a.accessToken)).status,401);
  const authorization=await call('/auth/payment-authorization','POST',body,a.accessToken);assert.equal(authorization.status,200);assert.equal(authorization.body.payload.totalCents,5000);
  assert.equal((await call('/payments','POST',{authorization:authorization.body})).status,401);
  assert.equal((await call('/payments','POST',{authorization:authorization.body},a.accessToken)).status,202);assert.equal(calls,1);
  assert.equal((await call(`/payments/${paymentId}`,'GET',undefined,b.accessToken)).status,404);
  assert.equal((await call(`/payments/by-order/${orderId}`,'GET',undefined,a.accessToken)).body.id,paymentId);
  assert.equal((await call(`/payments/by-order/${orderId}`,'GET',undefined,b.accessToken)).status,404);
  assert.equal((await call('/payments/by-order/invalid','GET',undefined,a.accessToken)).status,400);
  assert.equal((await call(`/payments/${paymentId}/cancel`,'POST',undefined,a.accessToken)).status,200);
  await call('/auth/logout','POST',{refreshToken:a.refreshToken});assert.equal((await call(`/payments/${paymentId}`,'GET',undefined,a.accessToken)).status,401);
  assert.equal((await call(`/payments/by-order/${orderId}`,'GET',undefined,a.accessToken)).status,401);
 }finally{await gateway.close();await payments.close();await identity.close();for(const key of ['IDENTITY_HOST','IDENTITY_PORT','PAYMENTS_HOST','PAYMENTS_PORT'])delete process.env[key];}
});

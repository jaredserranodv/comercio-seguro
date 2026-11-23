import {test} from 'node:test';
import assert from 'node:assert/strict';
import {request} from 'node:https';
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {generateKeyPairSync,randomUUID} from 'node:crypto';
import {createApp} from '../src/create-app';
const identityRoot=resolve(__dirname,'../../../identity/dist'),bankRoot=resolve(__dirname,'../../../bank/dist');
const {createIdentityApp}=require(`${identityRoot}/src/app.js`),{Auth}=require(`${identityRoot}/src/auth.js`),{Passwords}=require(`${identityRoot}/src/passwords.js`),{Tokens}=require(`${identityRoot}/src/tokens.js`),{MemoryStore}=require(`${identityRoot}/test/memory-store.js`);
const {createBankApp}=require(`${bankRoot}/src/app.js`),{BankService}=require(`${bankRoot}/src/service.js`),{BuyerToken}=require(`${bankRoot}/src/buyer-token.js`),{Tickets}=require(`${bankRoot}/src/tickets.js`);
test('Banco por gateway/mTLS: sesión, firma, validación, propietario y revocación',async()=>{
 const keys=generateKeyPairSync('rsa',{modulusLength:3072}),passwords=new Passwords(),signer=new Tickets(keys.privateKey,keys.publicKey);
 const tls=(name:string)=>{const file=(n:string)=>readFileSync(resolve(`../../infra/tls/${name}-generated`,n));return {key:file(`${name}-key.pem`),cert:file(`${name}.pem`),ca:file('client-ca.pem'),requestCert:true,rejectUnauthorized:true};};
 const identity=await createIdentityApp(new Auth(new MemoryStore(),passwords,new Tokens(keys.privateKey,keys.publicKey),await passwords.hash('dummy-not-user')),tls('identity'));
 let owner='',ticket:any,calls=0;
 const repo={account:async()=>({balanceCents:200000,currency:'MXN'}),issue:async(buyer:string,input:any)=>{owner=buyer;calls++;ticket=signer.issue(buyer,input.items[0].valueCents,Date.now());return {kind:'success',replayed:false,response:{tickets:[ticket],balanceCents:195000,currency:'MXN'}};},list:async(buyer:string)=>buyer===owner?[{ticket,status:'AVAILABLE'}]:[],find:async(buyer:string)=>buyer===owner?{ticket,status:'AVAILABLE'}:null};
 const bank=await createBankApp(new BankService(repo,new BuyerToken(keys.publicKey)),tls('bank'));
 await identity.listen(0,'127.0.0.1');await bank.listen(0,'127.0.0.1');
 process.env.IDENTITY_HOST='127.0.0.1';process.env.IDENTITY_PORT=String(identity.getHttpServer().address().port);process.env.BANK_HOST='127.0.0.1';process.env.BANK_PORT=String(bank.getHttpServer().address().port);
 const gateway=await createApp();await gateway.listen(0,'127.0.0.1');
 const call=(path:string,method='GET',body?:unknown,token?:string)=>new Promise<{status:number;body:any}>((resolve,reject)=>{
  const req=request({hostname:'127.0.0.1',port:gateway.getHttpServer().address().port,path,method,ca:readFileSync('../../infra/tls/generated/ca.pem'),agent:false,headers:{'content-type':'application/json','idempotency-key':randomUUID(),'x-user-id':'attacker',...(token?{authorization:`Bearer ${token}`}:{})}},res=>{let text='';res.on('data',c=>text+=c);res.on('end',()=>{assert.equal(res.headers['cache-control'],'no-store');resolve({status:res.statusCode!,body:text?JSON.parse(text):null});});});req.on('error',reject);req.end(body===undefined?undefined:JSON.stringify(body));
 });
 try{
  const login=async()=>{const email=`${randomUUID()}@example.com`,password='a secure test password';const user=await call('/auth/register','POST',{name:'Test',email,password});assert.equal(user.status,201);return {user:user.body,session:(await call('/auth/login','POST',{email,password})).body};};
  const a=await login(),b=await login(),body={items:[{valueCents:5000,quantity:1}]};
  assert.equal((await call('/bank/account')).status,401);assert.equal((await call('/bank/account','GET',undefined,a.session.accessToken)).body.balanceCents,200000);
  assert.equal((await call('/bank/tickets','POST',{...body,ownerId:b.user.id},a.session.accessToken)).status,400);assert.equal(calls,0);
  const issued=await call('/bank/tickets','POST',body,a.session.accessToken);assert.equal(issued.status,201);assert.equal(owner,a.user.id);assert.ok(signer.verify(issued.body.tickets[0]));
  assert.equal((await call(`/bank/tickets/${ticket.payload.id}`,'GET',undefined,b.session.accessToken)).status,404);
  assert.equal((await call('/bank/tickets?limit=0','GET',undefined,a.session.accessToken)).status,400);
  assert.equal((await call('/bank/tickets?limit=1','GET',undefined,a.session.accessToken)).body.items.length,1);
  await call('/auth/logout','POST',{refreshToken:a.session.refreshToken});assert.equal((await call('/bank/tickets','POST',body,a.session.accessToken)).status,401);assert.equal(calls,1);
  await identity.close();assert.equal((await call('/bank/account','GET',undefined,b.session.accessToken)).status,503);
 }finally{await gateway.close();await bank.close();await identity.close();for(const key of ['BANK_HOST','BANK_PORT','IDENTITY_HOST','IDENTITY_PORT'])delete process.env[key];}
});

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {generateKeyPairSync,randomUUID} from 'node:crypto';
import {resolve} from 'node:path';
import {createBankHandler} from '../src/redemption';
import {Tickets} from '../src/tickets';
test('bank rejects forged authorization and unauthorized sender before accessing SQL',async()=>{
 const {signAuthorization}=require(resolve(__dirname,'../../../finance'));
 const keys=generateKeyPairSync('rsa',{modulusLength:3072}),handler=createBankHandler({},keys.publicKey,new Tickets(keys.privateKey,keys.publicKey));
 const now=Date.now(),authorization=signAuthorization({version:1,issuer:'identity',audience:'bank',paymentId:randomUUID(),orderId:randomUUID(),ownerId:randomUUID(),merchant:'comercio',currency:'MXN',totalCents:50000,ticketIds:[randomUUID()],issuedAt:now,expiresAt:now+120000,jti:randomUUID()},keys.privateKey);
 const header={from:'payments',to:'bank',type:'Redeem',correlationId:authorization.payload.paymentId};
 await assert.rejects(()=>handler(undefined as any,{header:{...header,from:'store'},body:{authorization}}),/no permitido/);
 authorization.payload.totalCents=100000;
 await assert.rejects(()=>handler(undefined as any,{header,body:{authorization}}),/signature/i);
});
test('authorization reaching expiration while ticket locks wait cannot spend',async()=>{
 const finance=require(resolve(__dirname,'../../../finance'));
 const keys=generateKeyPairSync('rsa',{modulusLength:3072}),tickets=new Tickets(keys.privateKey,keys.publicKey),now=Date.now(),owner=randomUUID(),ticket=tickets.issue(owner,5000,now);
 const authorization=finance.signAuthorization({version:1,issuer:'identity',audience:'bank',paymentId:randomUUID(),orderId:randomUUID(),ownerId:owner,merchant:'comercio',currency:'MXN',totalCents:5000,ticketIds:[ticket.payload.id],issuedAt:now,expiresAt:now+120000,jti:randomUUID()},keys.privateKey);
 let clock=0,result:any,spent=false;
 const db={execute:async(sql:string,args:any[])=>{
  if(sql.startsWith('SELECT * FROM redemptions'))return [[{status:'PENDING',intent_hash:finance.intentHash(authorization.payload)}]];
  if(sql.startsWith('SELECT * FROM tickets'))return [[{id:ticket.payload.id,owner_id:owner,value_cents:5000,expires_at:Date.parse(ticket.payload.expiresAt),state:'AVAILABLE',signed_json:ticket}]];
  if(sql.startsWith('UPDATE tickets'))spent=true;
  return [[]];
 },query:async(sql:string)=>sql.startsWith('SELECT CAST')?[[{n:clock++===0?now:now+120000}]]:[[]]};
 const codec={seal:(_to:string,_type:string,body:any)=>{result=body;return {header:{id:randomUUID()}};}};
 await createBankHandler(codec,keys.publicKey,tickets)(db as any,{header:{from:'payments',to:'bank',type:'Redeem',correlationId:authorization.payload.paymentId},body:{authorization}});
 assert.equal(spent,false);assert.equal(result.status,'REJECTED');assert.equal(result.reason,'AUTHORIZATION_EXPIRED');
});

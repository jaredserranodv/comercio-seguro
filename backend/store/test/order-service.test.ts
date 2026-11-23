import {test} from 'node:test';
import assert from 'node:assert/strict';
import {generateKeyPairSync,randomUUID} from 'node:crypto';
import {BuyerToken} from '../src/buyer-token';
import {OrderService} from '../src/order-service';
import {OrdersRepository,Order} from '../src/orders-contract';
import {ExpiryWorker} from '../src/expiry-worker';
test('servicio usa comprador firmado, distingue creación/repetición y rechaza ajenos',async()=>{
 const {SignJWT}=await import('jose'),keys=generateKeyPairSync('rsa',{modulusLength:2048}),buyer=randomUUID(),id=randomUUID(),key=randomUUID();
 const token=await new SignJWT({sid:randomUUID(),role:'buyer'}).setSubject(buyer).setJti(randomUUID()).setIssuedAt().setExpirationTime('15m').setIssuer('comercio-identity').setAudience('comercio-api').setProtectedHeader({alg:'RS256'}).sign(keys.privateKey);
 const header=`Bearer ${token}`,order:Order={id,status:'RESERVED',items:[],totalCents:5000,currency:'MXN',createdAt:new Date().toISOString(),expiresAt:new Date().toISOString()};
 let replayed=false,mode='success',received='';
 const repo:OrdersRepository={list:async()=>[],create:async(owner)=>{received=owner;return mode==='success'?{kind:'success',order,replayed}:mode==='conflict'?{kind:'conflict'}:{kind:'rejected',reason:'INSUFFICIENT_STOCK'};},get:async()=>null,cancel:async()=>null,expireBatch:async()=>0};
 const service=new OrderService(repo,new BuyerToken(keys.publicKey)),body={items:[{productId:randomUUID(),quantity:1}]};
 assert.equal((await service.create(header,key,body)).status,201);assert.equal(received,buyer);
 replayed=true;assert.equal((await service.create(header,key,body)).status,200);
 mode='conflict';await assert.rejects(service.create(header,key,body),{status:409});
 mode='rejected';await assert.rejects(service.create(header,key,body),{status:409});
 await assert.rejects(service.create(undefined,key,body),{status:401});
 await assert.rejects(service.get(header,id),{status:404});await assert.rejects(service.cancel(header,id),{status:404});
});
test('worker ejecuta al inicio, no se solapa y se detiene',async()=>{
 let calls=0,running=0,max=0;
 const worker=new ExpiryWorker(async()=>{calls++;running++;max=Math.max(max,running);await new Promise(r=>setTimeout(r,30));running--;},5);
 await worker.start();await new Promise(r=>setTimeout(r,70));await worker.stop();
 assert.ok(calls>=2);assert.equal(max,1);assert.equal(running,0);
 const previous=calls;await new Promise(r=>setTimeout(r,25));assert.equal(calls,previous);
});

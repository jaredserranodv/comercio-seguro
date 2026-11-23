import {test} from 'node:test';
import assert from 'node:assert/strict';
import {resolve} from 'node:path';
import {randomUUID,generateKeyPairSync} from 'node:crypto';
import {database} from '../src/database';
import {migrate} from '../src/migrate';
import {MysqlBank} from '../src/mysql-bank';
import {Tickets} from '../src/tickets';
import {issuance} from '../src/contracts';
test('MySQL redemption: concurrent spend, semantic replay, cancel tombstone, immutable intent and compensation once',async()=>{
 assert.equal(process.env.DB_NAME,'bank_test');process.env.FINANCE_ENABLED='1';await migrate();
 const finance=require(resolve(__dirname,'../../../finance'));
 const {createBankHandler}=require('../src/redemption');
 const pool=database(),keys=generateKeyPairSync('rsa',{modulusLength:3072}),tickets=new Tickets(keys.privateKey,keys.publicKey),repo=new MysqlBank(pool,tickets),owner=randomUUID();
 const codec={service:'bank',seal:(_to:string,_type:string,body:any,correlationId:string)=>({header:{id:randomUUID(),to:'payments',correlationId},body})};
 const handler=createBankHandler(codec,keys.publicKey,tickets);
 const auth=(ids:string[],total=100000)=>{const now=Date.now();return finance.signAuthorization({version:1,issuer:'identity',audience:'bank',paymentId:randomUUID(),orderId:randomUUID(),ownerId:owner,merchant:'comercio',currency:'MXN',totalCents:total,ticketIds:ids.sort(),issuedAt:now,expiresAt:now+120000,jti:randomUUID()},keys.privateKey);};
 const run=async(type:string,authorization:any)=>{const db=await pool.getConnection();try{await db.beginTransaction();await handler(db,{header:{id:randomUUID(),from:'payments',to:'bank',type,correlationId:authorization.payload.paymentId},body:{authorization}});await db.commit();}catch(e){await db.rollback();throw e;}finally{db.release();}};
 const status=async(a:any)=>{const [r]=await pool.query<any[]>('SELECT status FROM redemptions WHERE payment_id=?',[a.payload.paymentId]);return r[0].status;};
 try{
 const issued=await repo.issue(owner,issuance({items:[{valueCents:50000,quantity:4}]},randomUUID()));assert.equal(issued.kind,'success');if(issued.kind!=='success')throw Error();
 const ids=issued.response.tickets.map(t=>t.payload.id),a=auth(ids.slice(0,2)),b=auth(ids.slice(0,2));
 await Promise.all([run('Redeem',a),run('Redeem',b)]);assert.deepEqual([await status(a),await status(b)].sort(),['REDEEMED','REJECTED']);
 const winner=(await status(a))==='REDEEMED'?a:b;await run('Redeem',winner);await Promise.all([run('Compensate',winner),run('Compensate',winner)]);assert.equal(await status(winner),'COMPENSATED');assert.equal((await repo.account(owner)).balanceCents,100000);
 assert.equal((await repo.find(owner,ids[0]))?.status,'REDEEMED');await run('Redeem',winner);assert.equal(await status(winner),'COMPENSATED');
 const cancelled=auth(ids.slice(2));await run('Cancel',cancelled);await run('Redeem',cancelled);assert.equal(await status(cancelled),'CANCELLED');assert.equal((await repo.find(owner,ids[2]))?.status,'AVAILABLE');
 const changed=finance.signAuthorization({...winner.payload,totalCents:50000},keys.privateKey);await run('Redeem',changed);assert.equal(await status(winner),'COMPENSATED');
 const wrongSum=auth(ids.slice(2),50000);await run('Redeem',wrongSum);assert.equal(await status(wrongSum),'REJECTED');assert.equal((await repo.find(owner,ids[2]))?.status,'AVAILABLE');
 const tampered=auth(ids.slice(2));tampered.signature='invalid';await assert.rejects(()=>run('Redeem',tampered));
 const expiredBase=auth(ids.slice(2)),past=Date.now()-180000,expired=finance.signAuthorization({...expiredBase.payload,issuedAt:past,expiresAt:past+120000},keys.privateKey);
 await run('Redeem',expired);assert.equal(await status(expired),'REJECTED');
 const cancelExpired=finance.signAuthorization({...expired.payload,paymentId:randomUUID()},keys.privateKey);await run('Cancel',cancelExpired);await run('Redeem',cancelExpired);assert.equal(await status(cancelExpired),'CANCELLED');
 const foreignBase=auth(ids.slice(2)),foreign=finance.signAuthorization({...foreignBase.payload,ownerId:randomUUID()},keys.privateKey);await run('Redeem',foreign);assert.equal(await status(foreign),'REJECTED');
 // A failure when persisting the result must roll back every ticket mutation.
 const rollback=auth(ids.slice(2)),broken=createBankHandler({service:'bank',seal:()=>{throw Error('outbox unavailable');}},keys.publicKey,tickets),db=await pool.getConnection();
 try{await db.beginTransaction();await assert.rejects(()=>broken(db,{header:{id:randomUUID(),from:'payments',to:'bank',type:'Redeem',correlationId:rollback.payload.paymentId},body:{authorization:rollback}}));await db.rollback();}finally{db.release();}
 assert.equal((await repo.find(owner,ids[2]))?.status,'AVAILABLE');assert.equal((await repo.find(owner,ids[3]))?.status,'AVAILABLE');
 // A valid first ticket must not be spent when the second persisted signature is corrupt.
 await pool.execute('UPDATE tickets SET signed_json=? WHERE id=?',[JSON.stringify({...issued.response.tickets[3],signature:'invalid'}),ids[3]]);
 const corrupt=auth(ids.slice(2));await run('Redeem',corrupt);assert.equal(await status(corrupt),'REJECTED');assert.equal((await repo.find(owner,ids[2]))?.status,'AVAILABLE');
 }finally{await pool.end();}
});


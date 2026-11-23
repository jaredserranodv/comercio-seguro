import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createPrivateKey,createPublicKey,randomUUID} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
import {Pool} from 'mysql2/promise';
import {database} from '../src/database';
import {Payments} from '../src/repository';

// Explicit integration entrypoint: requires isolated *_test databases and the
// provisioned RabbitMQ TLS service accounts. No mocks or in-memory transport.
test('MySQL + RabbitMQ TLS: purchase, replay, double spend, cancellation and recovery', {timeout:180000}, async()=>{
 const services=['identity','store','bank','payments'] as const;
 type Service=typeof services[number];
 const backend=resolve(__dirname,'../../..'),root=process.env.FINANCE_ROOT??'/run/finance-config';
 const finance=require(resolve(backend,'finance'));
 const pools={} as Record<Service,Pool>,codecs={} as Record<Service,any>,buses={} as Record<Service,any>;
 const original={DB_NAME:process.env.DB_NAME,DB_USER:process.env.DB_USER,DB_PASSWORD:process.env.DB_PASSWORD,FINANCE_ENABLED:process.env.FINANCE_ENABLED};
 assert.ok(process.env.DB_NAME?.endsWith('_test'),'DB_NAME must explicitly identify a test database');
 const errors:string[]=[];
 async function eventually(label:string,check:()=>Promise<boolean>){
  const deadline=Date.now()+25000;
  while(Date.now()<deadline){if(await check())return;await delay(100);}
  assert.fail(`${label} timed out; transport errors: ${errors.slice(-5).join('; ')}`);
 }
 try{
  process.env.FINANCE_ENABLED='1';
  // Migrators read process.env, so keep these strictly sequential. Each pool
  // captures its own credentials before the next service changes the env.
  for(const service of services){
   process.env.DB_NAME=`${service}_test`;process.env.DB_USER=service;
   const password=process.env[`${service.toUpperCase()}_DB_PASSWORD`];
   assert.ok(password,`${service.toUpperCase()}_DB_PASSWORD is required`);
   process.env.DB_PASSWORD=password;
   await require(resolve(backend,service,'dist/src/migrate')).migrate();
   pools[service]=database();
   codecs[service]=finance.createCodec(service,resolve(root,service));
  }
  const authPrivate=createPrivateKey(readFileSync(resolve(root,'identity/identity/authorization-private.pem')));
  const authPublic=createPublicKey(readFileSync(resolve(root,'payments/identity/authorization-public.pem')));
  const {Tickets}=require(resolve(backend,'bank/dist/src/tickets'));
  const tickets=new Tickets(createPrivateKey(readFileSync('/run/bank/tickets-private.pem')),createPublicKey(readFileSync('/run/bank/tickets-public.pem')));
  const {MysqlBank}=require(resolve(backend,'bank/dist/src/mysql-bank'));
  const {issuance}=require(resolve(backend,'bank/dist/src/contracts'));
  const bank=new MysqlBank(pools.bank,tickets),payments=new Payments(pools.payments,codecs.payments,authPublic);
  const {StoreFinance}=require(resolve(backend,'store/dist/src/finance'));
  const store=new StoreFinance(authPublic,codecs.store);
  const {createBankHandler}=require(resolve(backend,'bank/dist/src/redemption'));
  const handlers:Record<Service,any>={identity:async()=>{throw new Error('Unexpected identity command');},store:store.handler.bind(store),bank:createBankHandler(codecs.bank,authPublic,tickets),payments:payments.handler};
  function newBus(service:Service){
   const env=readFileSync(resolve(root,`${service}.env`),'utf8');
   const amqpUrl=env.split(/\r?\n/).find(line=>line.startsWith('AMQP_URL='))?.slice('AMQP_URL='.length);
   assert.ok(amqpUrl?.startsWith('amqps://'),'Provisioned TLS AMQP_URL required');
   return finance.createBus({pool:pools[service],service,codec:codecs[service],handler:handlers[service],amqpUrl,caFile:process.env.AMQP_CA_FILE??'/run/rabbit-ca.pem',onError:(error:Error)=>errors.push(error.message)});
  }
  for(const service of services){buses[service]=newBus(service);await buses[service].start();}
  const owner=randomUUID();
  async function issue(){
   const result=await bank.issue(owner,issuance({items:[{valueCents:5000,quantity:2}]},randomUUID()));
   assert.equal(result.kind,'success');
   return result.response.tickets.map((ticket:any)=>ticket.payload.id).sort() as string[];
  }
  async function order(ticketIds:string[]){
   const id=randomUUID(),productId=randomUUID(),now=Date.now();
   const db=await pools.store.getConnection();
   try{
    await db.beginTransaction();
    await db.execute('INSERT INTO products(id,name,description,price_cents,stock) VALUES(?,?,?,?,?)',[productId,'Finance integration','Reserved one unit',10000,9]);
    await db.execute("INSERT INTO orders(id,buyer_id,status,total_cents,created_at,expires_at) VALUES(?,?,'RESERVED',10000,?,?)",[id,owner,now,now+300000]);
    await db.execute('INSERT INTO order_items(order_id,product_id,name,quantity,unit_price_cents) VALUES(?,?,?,1,10000)',[id,productId,'Finance integration']);
    await db.commit();
   }catch(error){await db.rollback();throw error;}finally{db.release();}
   const authorization=finance.signAuthorization({version:1,issuer:'identity',audience:'bank',paymentId:randomUUID(),orderId:id,ownerId:owner,merchant:'comercio',currency:'MXN',totalCents:10000,ticketIds,issuedAt:now,expiresAt:now+120000,jti:randomUUID()},authPrivate);
   return {id,productId,authorization,paymentId:authorization.payload.paymentId};
  }
  async function terminal(o:any,status:string){await eventually(`payment ${status}`,async()=>(await payments.get(owner,o.paymentId)).status===status);}
  async function inventory(o:any,status:string,stock:number){
   const [rows]=await pools.store.query<any[]>('SELECT o.status,p.stock FROM orders o JOIN order_items i ON i.order_id=o.id JOIN products p ON p.id=i.product_id WHERE o.id=?',[o.id]);
   assert.equal(rows[0].status,status);assert.equal(rows[0].stock,stock);
  }
  async function send(service:Service,to:Service,type:string,o:any,extra:any={}){
   await finance.enqueue(pools[service],codecs[service],to,type,{authorization:o.authorization,...extra},o.paymentId);
  }
  async function drained(){
   await eventually('all persisted messages delivered',async()=>{
    for(const service of services){
     const [rows]=await pools[service].query<any[]>('SELECT id,to_service,published_at FROM finance_outbox');
     for(const row of rows){
      if(!row.published_at)return false;
      const [received]=await pools[row.to_service as Service].query<any[]>('SELECT id FROM finance_inbox WHERE id=?',[row.id]);
      if(!received.length)return false;
     }
    }
    return true;
   });
  }
  const ids=await issue(),purchase=await order(ids);
  const lookup=await buses.identity.request('store','OrderLookup',{orderId:purchase.id,ownerId:owner},15000);
  assert.equal(lookup.ok,true);assert.equal(lookup.order.totalCents,10000);
  const hidden=await buses.identity.request('store','OrderLookup',{orderId:purchase.id,ownerId:randomUUID()},15000);
  assert.equal(hidden.ok,false);
  assert.equal((await payments.create(owner,{authorization:purchase.authorization})).status,202);
  await terminal(purchase,'SUCCEEDED');await inventory(purchase,'PAID',9);
  const recoveredHistory=new Payments(pools.payments,codecs.payments,authPublic);
  assert.equal((await recoveredHistory.forOrder(owner,purchase.id)).id,purchase.paymentId);
  await assert.rejects(()=>recoveredHistory.forOrder(randomUUID(),purchase.id),(e:any)=>e.getStatus()===404);
  assert.equal((await payments.create(owner,{authorization:purchase.authorization})).status,200);
  const conflicting=finance.signAuthorization({...purchase.authorization.payload,totalCents:15000},authPrivate);
  await assert.rejects(()=>payments.create(owner,{authorization:conflicting}),(error:any)=>error.getStatus()===409);
  await assert.rejects(()=>payments.get(randomUUID(),purchase.paymentId));
  await assert.rejects(()=>payments.cancel(owner,purchase.paymentId));
  // Fresh envelope IDs exercise semantic idempotency, not just inbox dedup.
  await send('payments','bank','Redeem',purchase);
  await send('payments','store','OrderAdmit',purchase);
  await send('payments','store','OrderFinalize',purchase,{outcome:'PAID'});
  await drained();await terminal(purchase,'SUCCEEDED');await inventory(purchase,'PAID',9);
  // Simulate the confirm/SQL-mark crash window: publish an identical envelope
  // again and require the receiver's existing inbox receipt to absorb it.
  const [delivered]=await pools.payments.query<any[]>('SELECT id,to_service FROM finance_outbox ORDER BY created_at,id LIMIT 1');
  const duplicate=delivered[0];
  await pools.payments.execute('UPDATE finance_outbox SET published_at=NULL WHERE id=?',[duplicate.id]);
  await drained();
  const [receipts]=await pools[duplicate.to_service as Service].query<any[]>('SELECT COUNT(*) n FROM finance_inbox WHERE id=?',[duplicate.id]);
  assert.equal(Number(receipts[0].n),1);await inventory(purchase,'PAID',9);
  const doubleSpend=await order(ids);
  await payments.create(owner,{authorization:doubleSpend.authorization});
  await terminal(doubleSpend,'REJECTED');await inventory(doubleSpend,'CANCELLED',10);
  await send('payments','store','OrderFinalize',doubleSpend,{outcome:'CANCELLED'});
  await drained();await inventory(doubleSpend,'CANCELLED',10);
  // Stop all consumers before admission: cancellation is durable before any
  // command can be consumed, regardless of cross-queue delivery order.
  for(const service of services)await buses[service].stop();
  const cancelIds=await issue(),cancelled=await order(cancelIds);
  await payments.create(owner,{authorization:cancelled.authorization});
  await payments.cancel(owner,cancelled.paymentId);
  for(const service of services){buses[service]=newBus(service);await buses[service].start();}
  await terminal(cancelled,'CANCELLED');await inventory(cancelled,'CANCELLED',10);
  await send('payments','bank','Redeem',cancelled);
  await drained();await terminal(cancelled,'CANCELLED');
  const [unspent]=await pools.bank.query<any[]>('SELECT state FROM tickets WHERE id IN (?,?)',cancelIds);
  assert.equal(unspent.length,2);assert.ok(unspent.every(row=>row.state==='AVAILABLE'));
  // A freshly constructed publisher must recover an unpublished SQL outbox.
  await buses.payments.stop();
  const recovered=await order(await issue());
  await payments.create(owner,{authorization:recovered.authorization});
  const [pending]=await pools.payments.query<any[]>('SELECT COUNT(*) n FROM finance_outbox WHERE published_at IS NULL');
  assert.ok(pending[0].n>0);
  await buses.store.stop();
  buses.payments=newBus('payments');await buses.payments.start();
  await eventually('durable command published while store offline',async()=>{
   const [rows]=await pools.payments.query<any[]>('SELECT COUNT(*) n FROM finance_outbox WHERE published_at IS NULL');return Number(rows[0].n)===0;
  });
  assert.equal((await payments.get(owner,recovered.paymentId)).status,'ADMITTING');
  buses.store=newBus('store');await buses.store.start();
  await terminal(recovered,'SUCCEEDED');await drained();await inventory(recovered,'PAID',9);
  const [spent]=await pools.bank.query<any[]>('SELECT state FROM tickets WHERE id IN (?,?)',ids);
  assert.equal(spent.length,2);assert.ok(spent.every(row=>row.state==='REDEEMED'));
  const [compensations]=await pools.bank.query<any[]>('SELECT COUNT(*) n FROM compensation_ledger WHERE owner_id=?',[owner]);
  assert.equal(Number(compensations[0].n),0);
  assert.equal((await bank.account(owner)).balanceCents,170000);
 }finally{
  for(const bus of Object.values(buses))await bus.stop();
  for(const pool of Object.values(pools))await pool.end();
  for(const [key,value] of Object.entries(original)){if(value===undefined)delete process.env[key];else process.env[key]=value;}
 }
});

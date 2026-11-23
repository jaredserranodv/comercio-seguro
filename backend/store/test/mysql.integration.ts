import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {database} from '../src/database';
import {MysqlCatalog} from '../src/mysql-catalog';
import {migrate} from '../src/migrate';
test('MySQL real: catálogo, seed repetible, restricciones y aislamiento',async()=>{
  assert.equal(process.env.DB_NAME,'store_test','Solo en base aislada de pruebas');
  await migrate();await migrate();
  const pool=database();
  try {
    const catalog=new MysqlCatalog(pool),id='11111111-1111-4111-8111-111111111111';
    const product=await catalog.find(id);assert.equal(product?.priceCents,50000);assert.equal(product?.currency,'MXN');
    const page=await catalog.list(1,0);assert.equal(page.length,1);
    assert.notEqual((await catalog.list(1,1))[0].id,page[0].id);
    const inactive=randomUUID();
    await pool.execute('INSERT INTO products(id,name,description,price_cents,stock,active) VALUES(?,?,?,?,?,FALSE)',[inactive,'Oculto','Prueba',5000,0]);
    assert.equal(await catalog.find(inactive),null);
    assert.equal((await catalog.list(50,0)).some(p=>p.id===inactive),false);
    const db=await pool.getConnection();
    try {
      await db.beginTransaction();
      await db.execute('UPDATE products SET stock=0,name=? WHERE id=?',['Nombre editado',id]);
      const sql=readFileSync(resolve(__dirname,'../../migrations/001_catalog.sql'),'utf8');
      const seed=sql.split(';').find(s=>s.trim().startsWith('INSERT'))!;
      await db.query(seed);
      const [rows]=await db.query<any[]>('SELECT stock,name FROM products WHERE id=?',[id]);
      assert.equal(rows[0].stock,0);assert.equal(rows[0].name,'Nombre editado');
      await assert.rejects(db.execute('UPDATE products SET price_cents=1250 WHERE id=?',[id]));
      await assert.rejects(db.execute('UPDATE products SET stock=-1 WHERE id=?',[id]));
    }finally{await db.rollback();db.release();}
    for(const schema of ['identity','payments','bank'])await assert.rejects(pool.query(`SELECT * FROM ${schema}.permission_probe`),(e:any)=>['ER_DBACCESS_DENIED_ERROR','ER_TABLEACCESS_DENIED_ERROR'].includes(e.code));
  }finally{await pool.end();}
});

test('MySQL real: payment holds reservation and duplicate cancellation restores exactly once in one transaction',async()=>{
 assert.equal(process.env.DB_NAME,'store_test','Solo en base aislada de pruebas');
 await migrate();const pool=database(); const db=await pool.getConnection();
 try {
  const {generateKeyPairSync}=await import('node:crypto');const {StoreFinance}=await import('../src/finance.js');
  const finance=require(resolve(__dirname,'../../../finance'));const keys=generateKeyPairSync('rsa',{modulusLength:3072});
  const orderId=randomUUID(),ownerId=randomUUID(),paymentId=randomUUID(),productId=randomUUID(),now=Date.now();
  const authorization=finance.signAuthorization({version:1,issuer:'identity',audience:'bank',paymentId,orderId,ownerId,merchant:'comercio',currency:'MXN',totalCents:5000,ticketIds:[randomUUID()],issuedAt:now,expiresAt:now+120000,jti:randomUUID()},keys.privateKey);
  const codec={seal:(to:string,type:string,body:any,correlationId:string)=>({header:{id:randomUUID(),to,type,correlationId},body})};
  const handler=new StoreFinance(keys.publicKey,codec);
  await db.beginTransaction();
  await db.execute('INSERT INTO products(id,name,description,price_cents,stock,active) VALUES(?,?,?,?,?,TRUE)',[productId,'Pago','Prueba',5000,0]);
  await db.execute("INSERT INTO orders(id,buyer_id,status,total_cents,created_at,expires_at) VALUES(?,?,'RESERVED',?,?,?)",[orderId,ownerId,5000,now,now+240000]);
  await db.execute('INSERT INTO order_items(order_id,product_id,name,quantity,unit_price_cents) VALUES(?,?,?,?,?)',[orderId,productId,'Pago',1,5000]);
  const send=(type:string,outcome?:string)=>handler.handler(db,{header:{from:'payments',type,correlationId:randomUUID()},body:{authorization,...(outcome?{outcome}:{})}});
  await send('OrderAdmit');await db.execute('UPDATE orders SET expires_at=0 WHERE id=?',[orderId]);await send('OrderAdmit');
  let [rows]=await db.query<any[]>('SELECT status FROM orders WHERE id=?',[orderId]);assert.equal(rows[0].status,'PAYMENT_PENDING');
  await send('OrderFinalize','CANCELLED');await send('OrderFinalize','CANCELLED');await send('OrderAdmit');
  [rows]=await db.query<any[]>('SELECT stock FROM products WHERE id=?',[productId]);assert.equal(rows[0].stock,1);
  [rows]=await db.query<any[]>('SELECT status FROM orders WHERE id=?',[orderId]);assert.equal(rows[0].status,'CANCELLED');
  [rows]=await db.query<any[]>('SELECT COUNT(*) n FROM finance_outbox');assert.ok(Number(rows[0].n)>=5);
 } finally {await db.rollback();db.release();await pool.end();}
});


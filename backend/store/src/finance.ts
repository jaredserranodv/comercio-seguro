import { KeyObject } from 'node:crypto';
import { resolve } from 'node:path';
const finance=require(resolve(__dirname,'../../../finance'));
export class StoreFinance {
 constructor(private readonly publicKey:KeyObject,private readonly codec:any) {}
 async handler(db:any,message:any) {
  const {header,body}=message;
  if(header.from==='identity' && header.type==='OrderLookup') {
   if(!finance.uuid(body.orderId) || !finance.uuid(body.ownerId)) throw new Error('Invalid lookup');
   const [rows]=await db.execute('SELECT * FROM orders WHERE id=? AND buyer_id=?',[body.orderId.toLowerCase(),body.ownerId.toLowerCase()]);
   const o=rows[0];
   return finance.reply(db,this.codec,message,o?{ok:true,order:{id:o.id,buyerId:o.buyer_id,totalCents:Number(o.total_cents),currency:'MXN',status:o.status,expiresAt:Number(o.expires_at)}}:{ok:false});
  }
  if(header.from!=='payments' || !['OrderAdmit','OrderFinalize'].includes(header.type)) throw new Error('Unexpected financial command');
  const a=finance.validateAuthorization(body.authorization,this.publicKey,{allowExpired:true});
  const hash=finance.intentHash(a);
  // Lock the operation before the order, including a cancel that arrives first.
  await db.execute("INSERT INTO order_payments(payment_id,order_id,intent_hash,state) VALUES(?,?,?,'NEW') ON DUPLICATE KEY UPDATE payment_id=order_payments.payment_id",[a.paymentId,a.orderId,hash]);
  const [ops]=await db.execute('SELECT * FROM order_payments WHERE payment_id=? FOR UPDATE',[a.paymentId]);
  const op=ops[0];
  const [orders]=await db.execute('SELECT * FROM orders WHERE id=? FOR UPDATE',[a.orderId]);
  const o=orders[0];
  const matches=op.intent_hash===hash && o && o.buyer_id===a.ownerId && Number(o.total_cents)===a.totalCents && a.currency==='MXN';
  const send=(type:string,result:any)=>finance.enqueue(db,this.codec,'payments',type,{authorization:body.authorization,...result},header.correlationId);
  if(header.type==='OrderAdmit') {
   let accepted=false;
   if(matches && ['ADMITTED','PAID'].includes(op.state) && o.payment_id===a.paymentId && ['PAYMENT_PENDING','PAID'].includes(o.status)) accepted=true;
   else if(matches && op.state==='NEW' && o.status==='RESERVED') {
    const [times]=await db.query('SELECT CAST(UNIX_TIMESTAMP(CURRENT_TIMESTAMP(3))*1000 AS UNSIGNED) now_ms');
    const now=Number(times[0].now_ms);
    if(Number(o.expires_at)>now && a.expiresAt>now) {
     await db.execute("UPDATE orders SET status='PAYMENT_PENDING',payment_id=? WHERE id=?",[a.paymentId,a.orderId]);
     await db.execute("UPDATE order_payments SET state='ADMITTED' WHERE payment_id=?",[a.paymentId]);
     accepted=true;
    }
   }
   if(!accepted && op.state==='NEW') await db.execute("UPDATE order_payments SET state='REJECTED' WHERE payment_id=?",[a.paymentId]);
   return send('OrderAdmitted',{accepted,...(!accepted?{reason:'ORDER_UNAVAILABLE'}:{})});
  }
  if(!['PAID','CANCELLED'].includes(body.outcome)) throw new Error('Invalid outcome');
  let applied=false;
  if(body.outcome==='PAID') {
   if(matches && o.payment_id===a.paymentId && ['PAYMENT_PENDING','PAID'].includes(o.status) && ['ADMITTED','PAID'].includes(op.state)) {
    await db.execute("UPDATE orders SET status='PAID' WHERE id=?",[a.orderId]);
    await db.execute("UPDATE order_payments SET state='PAID' WHERE payment_id=?",[a.paymentId]); applied=true;
   }
  } else if(op.intent_hash===hash && op.state!=='PAID' && !(matches && o.payment_id===a.paymentId && o.status==='PAID')) {
   if(matches && (o.status==='RESERVED' || (o.status==='PAYMENT_PENDING' && o.payment_id===a.paymentId))) {
    const [lines]=await db.execute('SELECT product_id,quantity FROM order_items WHERE order_id=? ORDER BY product_id',[a.orderId]);
    for(const line of lines) await db.execute('UPDATE products SET stock=stock+? WHERE id=?',[line.quantity,line.product_id]);
    await db.execute("UPDATE orders SET status='CANCELLED',payment_id=? WHERE id=?",[a.paymentId,a.orderId]);
   }
   await db.execute("UPDATE order_payments SET state='CANCELLED' WHERE payment_id=?",[a.paymentId]); applied=true;
  }
  return send('OrderFinalized',{outcome:body.outcome,applied});
 }
}

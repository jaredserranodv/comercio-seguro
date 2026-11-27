import {KeyObject} from 'node:crypto';
import {resolve} from 'node:path';
import {PoolConnection,RowDataPacket} from 'mysql2/promise';
import {Ticket,Tickets} from './tickets';
const decoded=(v:any)=>typeof v==='string'?JSON.parse(v):v;

/** Runs entirely inside the bus transaction: no commit, acknowledgement or network IO. */
export function createBankHandler(codec:any,authorizationPublicKey:KeyObject,tickets:Tickets){
 const {validateAuthorization,intentHash,enqueue}=require(resolve(__dirname,'../../../finance'));
 return async(db:PoolConnection,message:any)=>{
  const {header,body}=message;
  if(header.type==='Demo'){await db.execute('INSERT INTO demo_pings(id,note,created_at) VALUES(?,?,?)',[header.id,String(body?.note??''),Date.now()]);return;}
  if(header.from!=='payments'||header.to!=='bank'||!['Redeem','Cancel','Compensate'].includes(header.type))throw new Error('Comando bancario no permitido');
  // Verify signature and schema before SQL; expiration only applies to first redemption.
  const authorization=body.authorization,p=validateAuthorization(authorization,authorizationPublicKey,{allowExpired:true});
  const hash=intentHash(p);
  await db.execute("INSERT INTO redemptions(payment_id,intent_hash,owner_id,authorization_json,status,created_at) VALUES(?,?,?,?,'PENDING',?) ON DUPLICATE KEY UPDATE payment_id=redemptions.payment_id",[p.paymentId,hash,p.ownerId,JSON.stringify(authorization),Date.now()]);
  const [operations]=await db.execute<RowDataPacket[]>('SELECT * FROM redemptions WHERE payment_id=? FOR UPDATE',[p.paymentId]);
  const operation=operations[0];
  const respond=async(status:string,reason?:string)=>enqueue(db,codec,'payments','BankResult',{authorization,status,...(reason?{reason}:{})},header.correlationId);
  if(operation.intent_hash!==hash){await respond('REJECTED','INTENT_CONFLICT');return;}
  let status=operation.status,reason=operation.reason;
  const [clock]=await db.query<RowDataPacket[]>('SELECT CAST(UNIX_TIMESTAMP(CURRENT_TIMESTAMP(3))*1000 AS UNSIGNED) n');
  const now=Number(clock[0].n);
  if(header.type==='Cancel'&&status==='PENDING')status='CANCELLED';
  if(header.type==='Redeem'&&status==='PENDING'){
   if(p.expiresAt<=now){status='REJECTED';reason='AUTHORIZATION_EXPIRED';}
   else{
    let total=0,invalid=false,earliestExpiry=Number.POSITIVE_INFINITY;
    // Stable locking order prevents two overlapping ticket sets from deadlocking.
    for(const id of [...p.ticketIds].sort()){
     const [rows]=await db.execute<RowDataPacket[]>('SELECT * FROM tickets WHERE id=? FOR UPDATE',[id]);
     const row=rows[0];
     let ticket:Ticket|undefined;try{ticket=row&&decoded(row.signed_json);}catch{invalid=true;}
     if(!row||!ticket||!tickets.verify(ticket)||row.owner_id!==p.ownerId||row.state!=='AVAILABLE'||Number(row.expires_at)<=now||ticket.payload.id!==id||ticket.payload.ownerId!==p.ownerId||ticket.payload.valueCents!==Number(row.value_cents)||Date.parse(ticket.payload.expiresAt)!==Number(row.expires_at)||ticket.payload.currency!==p.currency){invalid=true;continue;}
     total+=ticket.payload.valueCents;
     earliestExpiry=Math.min(earliestExpiry,Number(row.expires_at));
    }
    const [lockedClock]=await db.query<RowDataPacket[]>('SELECT CAST(UNIX_TIMESTAMP(CURRENT_TIMESTAMP(3))*1000 AS UNSIGNED) n');
    const lockedNow=Number(lockedClock[0].n);
    if(p.expiresAt<=lockedNow){status='REJECTED';reason='AUTHORIZATION_EXPIRED';}
    else if(invalid||total!==p.totalCents||earliestExpiry<=lockedNow){status='REJECTED';reason='INVALID_TICKETS';}
    else{
     for(const id of p.ticketIds)await db.execute("UPDATE tickets SET state='REDEEMED' WHERE id=?",[id]);
     status='REDEEMED';
    }
   }
  }
  if(header.type==='Compensate'&&status==='REDEEMED'){
   // Operation row serializes compensation; unique ledger key supplies a second guard.
   await db.execute('INSERT INTO compensation_ledger(payment_id,owner_id,amount_cents,created_at) VALUES(?,?,?,?)',[p.paymentId,p.ownerId,p.totalCents,now]);
   await db.execute('UPDATE accounts SET balance_cents=balance_cents+? WHERE owner_id=?',[p.totalCents,p.ownerId]);
   status='COMPENSATED';
  }
  // A reordered compensation cannot authorize a subsequent redemption.
  if(header.type==='Compensate'&&status==='PENDING'){status='CANCELLED';reason='NOT_REDEEMED';}
  await db.execute('UPDATE redemptions SET status=?,reason=? WHERE payment_id=?',[status,reason??null,p.paymentId]);
  await respond(status,reason??undefined);
 };
}

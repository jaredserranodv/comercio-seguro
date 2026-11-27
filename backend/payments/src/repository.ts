import {Pool,PoolConnection,RowDataPacket} from 'mysql2/promise';
import {KeyObject} from 'node:crypto';
import {resolve} from 'node:path';
import {BadRequestException,ConflictException,HttpException,NotFoundException,ServiceUnavailableException} from '@nestjs/common';
import {boundedQuery} from './bounded-query';
import {advance} from './state';
const finance=()=>require(resolve(__dirname,'../../../finance'));
const decoded=(v:any)=>typeof v==='string'?JSON.parse(v):v;
export class Payments {
 constructor(private readonly pool:Pool,private readonly codec:any,private readonly publicKey:KeyObject){}
 private async tx<T>(work:(db:PoolConnection)=>Promise<T>):Promise<T>{
  for(let n=0;n<2;n++)try{return await boundedQuery(this.pool,async db=>{await db.query('SET SESSION innodb_lock_wait_timeout=1');await db.beginTransaction();try{const result=await work(db);await db.commit();return result;}catch(e){await db.rollback().catch(()=>{});throw e;}},2000);}catch(e){if(e instanceof HttpException)throw e;if(n===0&&['ER_LOCK_DEADLOCK','ER_LOCK_WAIT_TIMEOUT'].includes((e as any).code))continue;throw new ServiceUnavailableException('Pago en estado desconocido; consulta o reintenta con el mismo identificador');}
  throw new ServiceUnavailableException();
 }
 private async load(db:PoolConnection,id:string){const [r]=await db.execute<RowDataPacket[]>('SELECT * FROM payments WHERE id=? FOR UPDATE',[id]);return r[0];}
 private view(row:RowDataPacket){const a=decoded(row.authorization_json).payload;return {id:row.id,orderId:row.order_id,status:row.status,cancelRequested:!!row.cancel_requested,totalCents:a.totalCents,currency:a.currency,createdAt:new Date(Number(row.created_at)).toISOString()};}
 async create(owner:string,body:unknown){
  if(!body||typeof body!=='object'||Array.isArray(body)||Object.keys(body).length!==1||!Object.hasOwn(body,'authorization'))throw new BadRequestException('Solicitud inválida');
  const authorization=(body as any).authorization,{validateAuthorization,intentHash,enqueue}=finance();let p:any;
  try{p=validateAuthorization(authorization,this.publicKey,{allowExpired:true});}catch{throw new BadRequestException('Autorización inválida');}
  if(p.ownerId!==owner)throw new BadRequestException('Autorización inválida');
  const hash=intentHash(p);
  return this.tx(async db=>{
   const [clock]=await db.query<RowDataPacket[]>('SELECT CAST(UNIX_TIMESTAMP(CURRENT_TIMESTAMP(3))*1000 AS UNSIGNED) n');const now=Number(clock[0].n);
   const existing=await this.load(db,p.paymentId);
   if(existing){if(existing.owner_id!==owner||existing.intent_hash!==hash)throw new ConflictException('Identificador utilizado');return {status:200,body:this.view(existing)};}
   if(p.expiresAt<=now)throw new BadRequestException('Autorización vencida');
   try{await db.execute("INSERT INTO payments(id,order_id,owner_id,intent_hash,authorization_json,status,created_at,updated_at) VALUES(?,?,?,?,?,'ADMITTING',?,?)",[p.paymentId,p.orderId,owner,hash,JSON.stringify(authorization),now,now]);}
   catch(e){if((e as any).code==='ER_DUP_ENTRY')throw new ConflictException('Ya existe un pago para este pedido');throw e;}
   await enqueue(db,this.codec,'store','OrderAdmit',{authorization},p.paymentId);
   return {status:202,body:this.view((await this.load(db,p.paymentId))!)};
  });
 }
 async get(owner:string,id:string){return this.tx(async db=>{const row=await this.load(db,id);if(!row||row.owner_id!==owner)throw new NotFoundException('Pago no encontrado');return this.view(row);});}
 async forOrder(owner:string,orderId:string){return this.tx(async db=>{
  const [rows]=await db.execute<RowDataPacket[]>('SELECT * FROM payments WHERE order_id=? AND owner_id=?',[orderId,owner]);
  if(!rows.length)throw new NotFoundException('Pago no encontrado');
  return this.view(rows[0]);
 });}
 async cancel(owner:string,id:string){return this.tx(async db=>{
  const row=await this.load(db,id);if(!row||row.owner_id!==owner)throw new NotFoundException('Pago no encontrado');
  if(['SUCCEEDED','COMPENSATING'].includes(row.status)||(row.status==='FINALIZING'&&row.finalize_outcome==='PAID'))throw new ConflictException('El pago ya está confirmando la compra');
  if(['REJECTED','CANCELLED','COMPENSATED'].includes(row.status)||row.cancel_requested)return this.view(row);
  await db.execute("UPDATE payments SET cancel_requested=TRUE,status='CANCELLING',updated_at=? WHERE id=?",[Date.now(),id]);
  await finance().enqueue(db,this.codec,'bank','Cancel',{authorization:decoded(row.authorization_json)},id);
  return this.view((await this.load(db,id))!);
 });}
 /** Demo-only: Pagos sella un mensaje real (AES-256-GCM+RSA) dirigido a Banco, para que el Atacante lo altere y Banco lo abra/rechace vía HTTP. */
 sealDemo(note:unknown){return this.codec.seal('bank','Demo',{note:String(note??'')});}
 /** Demo-only: publica un evento real por RabbitMQ hacia Banco, para mostrar la deduplicación de su inbox transaccional al reenviarlo. */
 async publishDemo(note:unknown){const {enqueue}=finance();return this.tx(async db=>({id:await enqueue(db,this.codec,'bank','Demo',{note:String(note??'')})}));}
 async republishDemo(id:string){return this.tx(async db=>{const [r]=await db.execute("UPDATE finance_outbox SET published_at=NULL WHERE id=? AND to_service='bank'",[id]) as any;if(!r.affectedRows)throw new NotFoundException('Evento no encontrado');return {id};});}
 handler=async(db:PoolConnection,message:any)=>{
  const {header,body}=message;
  if(!((header.from==='store'&&['OrderAdmitted','OrderFinalized'].includes(header.type))||(header.from==='bank'&&header.type==='BankResult')))throw new Error('Remitente inválido');
  const {validateAuthorization,intentHash,enqueue}=finance();const p=validateAuthorization(body.authorization,this.publicKey,{allowExpired:true});
  const row=await this.load(db,p.paymentId);if(!row||row.intent_hash!==intentHash(p))throw new Error('Resultado no correlacionado');
  const next=advance({status:row.status,cancelRequested:!!row.cancel_requested,bankStatus:row.bank_status,finalizeOutcome:row.finalize_outcome},header.type,body);
  await db.execute('UPDATE payments SET status=?,bank_status=?,finalize_outcome=?,updated_at=? WHERE id=?',[next.state.status,next.state.bankStatus,next.state.finalizeOutcome,Date.now(),row.id]);
  for(const action of next.actions)await enqueue(db,this.codec,action.to,action.type,{authorization:decoded(row.authorization_json),...(action.outcome?{outcome:action.outcome}:{})},row.id);
 };
}

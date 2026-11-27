import {Pool,PoolConnection,RowDataPacket} from 'mysql2/promise';
import {randomUUID} from 'node:crypto';
import {ServiceUnavailableException} from '@nestjs/common';
import {boundedQuery} from './bounded-query';
import {IssueInput} from './contracts';
import {Ticket,Tickets} from './tickets';
export type IssueResult={kind:'success';replayed:boolean;response:{tickets:Ticket[];balanceCents:number;currency:'MXN'}}|{kind:'rejected'}|{kind:'conflict'};
const decoded=(v:any)=>typeof v==='string'?JSON.parse(v):v;
export class MysqlBank {
 constructor(private readonly pool:Pool,private readonly signer:Tickets){}
 private async tx<T>(work:(db:PoolConnection)=>Promise<T>):Promise<T>{
  for(let attempt=0;attempt<2;attempt++)try{return await boundedQuery(this.pool,async db=>{
   await db.query('SET SESSION innodb_lock_wait_timeout=1');await db.beginTransaction();
   try{const result=await work(db);await db.commit();return result;}catch(e){await db.rollback().catch(()=>{});throw e;}
  },2000);}catch(e){if(attempt===0&&['ER_LOCK_DEADLOCK','ER_LOCK_WAIT_TIMEOUT'].includes((e as any).code))continue;throw new ServiceUnavailableException('Banco no disponible; conserva la clave de reintento');}
  throw new ServiceUnavailableException();
 }
 private async now(db:PoolConnection):Promise<number>{const [r]=await db.query<RowDataPacket[]>('SELECT CAST(UNIX_TIMESTAMP(CURRENT_TIMESTAMP(3))*1000 AS UNSIGNED) n');return Number(r[0].n);}
 private async accountRow(db:PoolConnection,owner:string):Promise<number>{
  const now=await this.now(db);
  await db.execute('INSERT INTO accounts(owner_id,balance_cents,created_at) VALUES(?,200000,?) ON DUPLICATE KEY UPDATE owner_id=accounts.owner_id',[owner,now]);
  await db.execute("INSERT INTO ledger(id,owner_id,operation_key,kind,amount_cents,created_at) VALUES(?,?,?,'INITIAL',200000,?) ON DUPLICATE KEY UPDATE id=ledger.id",[randomUUID(),owner,owner,now]);
  const [rows]=await db.execute<RowDataPacket[]>('SELECT balance_cents FROM accounts WHERE owner_id=? FOR UPDATE',[owner]);return Number(rows[0].balance_cents);
 }
 async account(owner:string){return this.tx(async db=>({balanceCents:await this.accountRow(db,owner),currency:'MXN' as const}));}
 async issue(owner:string,input:IssueInput):Promise<IssueResult>{return this.tx(async db=>{
  await db.execute("INSERT INTO issuance_requests(owner_id,request_key,payload_hash,status) VALUES(?,?,?,'PENDING') ON DUPLICATE KEY UPDATE request_key=issuance_requests.request_key",[owner,input.key,input.hash]);
  const [rows]=await db.execute<RowDataPacket[]>('SELECT * FROM issuance_requests WHERE owner_id=? AND request_key=? FOR UPDATE',[owner,input.key]);const previous=rows[0];
  if(previous.payload_hash!==input.hash)return {kind:'conflict'};
  if(previous.status==='SUCCESS')return {kind:'success',replayed:true,response:decoded(previous.response_json)};
  if(previous.status==='REJECTED')return {kind:'rejected'};
  const balance=await this.accountRow(db,owner);
  if(balance<input.total){await db.execute("UPDATE issuance_requests SET status='REJECTED' WHERE owner_id=? AND request_key=?",[owner,input.key]);return {kind:'rejected'};}
  const now=await this.now(db),tickets:Ticket[]=[];
  for(const item of input.items)for(let n=0;n<item.quantity;n++){
   const ticket=this.signer.issue(owner,item.valueCents,now);tickets.push(ticket);
   await db.execute('INSERT INTO tickets(id,owner_id,value_cents,expires_at,signed_json) VALUES(?,?,?,?,?)',[ticket.payload.id,owner,item.valueCents,now+2592000000,JSON.stringify(ticket)]);
  }
  await db.execute('UPDATE accounts SET balance_cents=balance_cents-? WHERE owner_id=?',[input.total,owner]);
  await db.execute("INSERT INTO ledger(id,owner_id,operation_key,kind,amount_cents,created_at) VALUES(?,?,?,'ISSUANCE',?,?)",[randomUUID(),owner,input.key,-input.total,now]);
  const response={tickets,balanceCents:balance-input.total,currency:'MXN' as const};
  await db.execute("UPDATE issuance_requests SET status='SUCCESS',response_json=? WHERE owner_id=? AND request_key=?",[JSON.stringify(response),owner,input.key]);return {kind:'success',replayed:false,response};
 });}
 private view(row:RowDataPacket,now:number){return {ticket:decoded(row.signed_json) as Ticket,status:row.state==='REDEEMED'?'REDEEMED':Number(row.expires_at)<=now?'EXPIRED':'AVAILABLE'};}
 async list(owner:string,limit:number,offset:number){return this.tx(async db=>{const now=await this.now(db);const [r]=await db.query<RowDataPacket[]>('SELECT * FROM tickets WHERE owner_id=? ORDER BY id LIMIT ? OFFSET ?',[owner,limit,offset]);return r.map(x=>this.view(x,now));});}
 async find(owner:string,id:string){return this.tx(async db=>{const now=await this.now(db);const [r]=await db.execute<RowDataPacket[]>('SELECT * FROM tickets WHERE owner_id=? AND id=?',[owner,id]);return r[0]?this.view(r[0],now):null;});}
 /** Demo-only: ejercita el verificador RSA-PSS real y el mismo cambio de estado AVAILABLE->REDEEMED que usa la redención de producción, vía HTTP. */
 async verifyDemo(owner:string,ticket:unknown):Promise<{accepted:boolean;reason?:string}>{
  if(!this.signer.verify(ticket))return {accepted:false,reason:'INVALID_SIGNATURE'};
  const t=ticket as Ticket;
  if(t.payload.ownerId!==owner)return {accepted:false,reason:'NOT_OWNER'};
  return this.tx(async db=>{
   const now=await this.now(db);
   const [rows]=await db.execute<RowDataPacket[]>('SELECT * FROM tickets WHERE id=? FOR UPDATE',[t.payload.id]);
   const row=rows[0];
   if(!row)return {accepted:false,reason:'NOT_FOUND'};
   if(row.state==='REDEEMED')return {accepted:false,reason:'ALREADY_REDEEMED'};
   if(Number(row.expires_at)<=now)return {accepted:false,reason:'EXPIRED'};
   await db.execute("UPDATE tickets SET state='REDEEMED' WHERE id=?",[t.payload.id]);
   return {accepted:true};
  });
 }
 /** Demo-only: contador real de un evento de RabbitMQ recibido por esta instancia de Banco (nunca pasa de 1, aunque se reenvíe). */
 async inboxStatus(id:string){return this.tx(async db=>{
  const [a]=await db.execute<RowDataPacket[]>('SELECT COUNT(*) n FROM finance_inbox WHERE id=?',[id]);
  const [b]=await db.execute<RowDataPacket[]>('SELECT COUNT(*) n FROM demo_pings WHERE id=?',[id]);
  return {received:Number(a[0].n),processed:Number(b[0].n)};
 });}
}

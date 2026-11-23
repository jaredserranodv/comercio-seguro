import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { KeyObject, randomUUID } from 'node:crypto';
import { resolve } from 'node:path';
import { Auth } from './auth';
const finance = require(resolve(__dirname,'../../../finance'));
export class PaymentAuthorization {
  constructor(private readonly auth: Auth, private readonly bus: {request(to:string,type:string,body:unknown):Promise<any>}, private readonly key: KeyObject, private readonly now=Date.now) {}
  async authorize(header:string|undefined, body:unknown) {
    const b=body as any;
    if (!b || typeof b!=='object' || Array.isArray(b) || Object.keys(b).sort().join(',')!=='orderId,password,paymentId,ticketIds' || typeof b.password!=='string' || b.password.length<1 || b.password.length>1024) throw new BadRequestException();
    let paymentId:string,orderId:string,ticketIds:string[];
    try {
      if(!finance.uuid(b.paymentId) || !finance.uuid(b.orderId)) throw new Error();
      paymentId=b.paymentId.toLowerCase(); orderId=b.orderId.toLowerCase();
      if (!Array.isArray(b.ticketIds) || b.ticketIds.length<1 || b.ticketIds.length>20) throw new Error();
      if(!b.ticketIds.every(finance.uuid)) throw new Error();
      ticketIds=b.ticketIds.map((id:string)=>id.toLowerCase()).sort();
      if(new Set(ticketIds).size!==ticketIds.length) throw new Error();
    } catch {throw new BadRequestException();}
    const owner=await this.auth.reauthenticate(header,b.password);
    const result=await this.bus.request('store','OrderLookup',{orderId,ownerId:owner.id});
    const o=result?.order;
    if (!result?.ok || !o || o.buyerId!==owner.id || o.id!==orderId) throw new NotFoundException();
    const issuedAt=this.now();
    if(o.status!=='RESERVED' || Number(o.expiresAt)<=issuedAt) throw new ConflictException('Reserva no disponible');
    return finance.signAuthorization({version:1,issuer:'identity',audience:'bank',paymentId,orderId,ownerId:owner.id,merchant:'comercio',currency:o.currency,totalCents:o.totalCents,ticketIds,issuedAt,expiresAt:issuedAt+120000,jti:randomUUID()},this.key);
  }
}

import {ConflictException,NotFoundException} from '@nestjs/common';
import {BuyerToken} from './buyer-token';
import {MysqlBank} from './mysql-bank';
import {issuance,pagination,uuid} from './contracts';
export class BankService {
 constructor(private readonly bank:MysqlBank,private readonly tokens:BuyerToken,private readonly codec?:any){}
 async account(token:unknown){return this.bank.account(await this.tokens.buyer(token));}
 async issue(token:unknown,key:unknown,body:unknown){
  const owner=await this.tokens.buyer(token),result=await this.bank.issue(owner,issuance(body,key));
  if(result.kind==='conflict')throw new ConflictException('Clave utilizada con otro contenido');
  if(result.kind==='rejected')throw new ConflictException('Saldo insuficiente');
  return {status:result.replayed?200:201,body:result.response};
 }
 async list(token:unknown,query:Record<string,unknown>){const owner=await this.tokens.buyer(token),{limit,offset}=pagination(query);return {items:await this.bank.list(owner,limit,offset),limit,offset};}
 async find(token:unknown,id:string){const owner=await this.tokens.buyer(token),result=await this.bank.find(owner,uuid(id));if(!result)throw new NotFoundException('Ticket no encontrado');return result;}
 async verifyDemo(token:unknown,body:unknown){const owner=await this.tokens.buyer(token);return this.bank.verifyDemo(owner,(body as any)?.ticket);}
 async openDemo(token:unknown,body:unknown):Promise<{accepted:boolean;body?:unknown;reason?:string}>{
  await this.tokens.buyer(token);
  try{return {accepted:true,body:this.codec.open((body as any)?.envelope).body};}
  catch(e){return {accepted:false,reason:(e as Error).message};}
 }
 async statusDemo(token:unknown,id:string){await this.tokens.buyer(token);return this.bank.inboxStatus(uuid(id));}
}

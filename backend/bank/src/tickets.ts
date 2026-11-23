import {KeyObject,randomUUID,sign,verify,constants} from 'node:crypto';
import {denominations,uuid} from './contracts';
export interface Payload {version:1;id:string;issuer:'comercio-bank';ownerId:string;valueCents:number;currency:'MXN';issuedAt:string;expiresAt:string;kid:'bank-tickets-v1'}
export interface Ticket {payload:Payload;signature:string}
export class Tickets {
 constructor(private readonly privateKey:KeyObject,private readonly publicKey:KeyObject){
  for(const key of [privateKey,publicKey])if(key.asymmetricKeyType!=='rsa'||key.asymmetricKeyDetails?.modulusLength!==3072)throw new Error('Se requiere RSA3072');
  const probe=sign('sha256',Buffer.from('bank-key-check'),this.options(privateKey));
  if(!verify('sha256',Buffer.from('bank-key-check'),this.options(publicKey),probe))throw new Error('Claves no coinciden');
 }
 private options(key:KeyObject){return {key,padding:constants.RSA_PKCS1_PSS_PADDING,saltLength:32};}
 private canonical(p:Payload):string {
  if(!p||typeof p!=='object'||Array.isArray(p)||Object.keys(p).length!==9||p.version!==1||p.issuer!=='comercio-bank'||p.currency!=='MXN'||p.kid!=='bank-tickets-v1'||!denominations.includes(p.valueCents)||uuid(p.id)!==p.id||uuid(p.ownerId)!==p.ownerId)throw new Error('Ticket inválido');
  for(const date of [p.issuedAt,p.expiresAt])if(typeof date!=='string'||new Date(date).toISOString()!==date)throw new Error('Fecha inválida');
  if(Date.parse(p.expiresAt)-Date.parse(p.issuedAt)!==2592000000)throw new Error('Vigencia inválida');
  return JSON.stringify({version:p.version,id:p.id,issuer:p.issuer,ownerId:p.ownerId,valueCents:p.valueCents,currency:p.currency,issuedAt:p.issuedAt,expiresAt:p.expiresAt,kid:p.kid});
 }
 issue(owner:string,value:number,now:number):Ticket {
  const payload:Payload={version:1,id:randomUUID(),issuer:'comercio-bank',ownerId:uuid(owner),valueCents:value,currency:'MXN',issuedAt:new Date(now).toISOString(),expiresAt:new Date(now+2592000000).toISOString(),kid:'bank-tickets-v1'};
  return {payload,signature:sign('sha256',Buffer.from(this.canonical(payload)),this.options(this.privateKey)).toString('base64url')};
 }
 verify(ticket:unknown):boolean {
  try{const t=ticket as Ticket;if(!t||typeof t!=='object'||Object.keys(t).length!==2||typeof t.signature!=='string'||!/^[A-Za-z0-9_-]{512}$/.test(t.signature))return false;
   return verify('sha256',Buffer.from(this.canonical(t.payload)),this.options(this.publicKey),Buffer.from(t.signature,'base64url'));
  }catch{return false;}
 }
}

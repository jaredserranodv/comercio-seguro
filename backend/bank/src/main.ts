import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {createPrivateKey,createPublicKey} from 'node:crypto';
import {database} from './database';
import {MysqlBank} from './mysql-bank';
import {Tickets} from './tickets';
import {BuyerToken} from './buyer-token';
import {BankService} from './service';
import {createBankApp} from './app';
import {createBankHandler} from './redemption';
async function main(){
 const dir=process.env.BANK_KEYS_DIR??resolve(__dirname,'../../../../infra/tls/bank-generated'),file=(name:string)=>readFileSync(resolve(dir,name)),pool=database();
 let bus:any;
 try{
  const [rows]=await pool.query<any[]>('SELECT version FROM schema_migrations WHERE version=1');if(!rows.length)throw new Error('Migración pendiente');
  const tickets=new Tickets(createPrivateKey(file('tickets-private.pem')),createPublicKey(file('tickets-public.pem')));
  let codec:any;
  if(process.env.FINANCE_ENABLED==='1'){
   const [migrations]=await pool.query<any[]>('SELECT version FROM schema_migrations WHERE version=2');if(!migrations.length)throw new Error('Migración financiera pendiente');
   const {createCodec,createBus}=require(resolve(__dirname,'../../../finance'));
   const financeDir=process.env.FINANCE_KEYS_DIR;if(!financeDir)throw new Error('FINANCE_KEYS_DIR requerido');
   codec=createCodec('bank',financeDir);
   const authorizationKey=createPublicKey(readFileSync(resolve(financeDir,'identity/authorization-public.pem')));
   bus=createBus({pool,service:'bank',codec,handler:createBankHandler(codec,authorizationKey,tickets)});
   await bus.start();
  }
  const identityKey=createPublicKey(readFileSync(process.env.JWT_PUBLIC_KEY_FILE??resolve(dir,'../identity-generated/jwt-public.pem')));
  const app=await createBankApp(new BankService(new MysqlBank(pool,tickets),new BuyerToken(identityKey),codec),{key:file('bank-key.pem'),cert:file('bank.pem'),ca:file('client-ca.pem'),requestCert:true,rejectUnauthorized:true,minVersion:'TLSv1.2'});
  app.enableShutdownHooks();const server=app.getHttpServer();server.requestTimeout=10000;server.headersTimeout=5000;server.on('close',()=>{void (async()=>{if(bus)await bus.stop();await pool.end();})();});
  await app.listen(Number(process.env.PORT??18446),'0.0.0.0');console.log('Banco listo (mTLS)');
 }catch(e){if(bus)await bus.stop();await pool.end();throw e;}
}
main().catch(()=>{console.error('Banco no pudo iniciar: revisar migración, conexión y claves.');process.exitCode=1;});

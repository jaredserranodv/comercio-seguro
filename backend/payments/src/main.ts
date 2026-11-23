import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {createPublicKey} from 'node:crypto';
import {database} from './database';
import {Payments} from './repository';
import {BuyerToken} from './buyer-token';
import {createPaymentsApp} from './app';
async function main(){
 const dir=process.env.PAYMENTS_KEYS_DIR??resolve(__dirname,'../../../../infra/tls/payments-generated'),file=(n:string)=>readFileSync(resolve(dir,n)),pool=database();let bus:any;
 try{
  const [rows]=await pool.query<any[]>('SELECT version FROM schema_migrations WHERE version=1');if(!rows.length)throw new Error('Migración pendiente');
  const {createCodec,createBus}=require(resolve(__dirname,'../../../finance')),financeDir=process.env.FINANCE_KEYS_DIR!;
  const codec=createCodec('payments',financeDir),payments=new Payments(pool,codec,createPublicKey(readFileSync(resolve(financeDir,'identity/authorization-public.pem'))));
  bus=createBus({pool,service:'payments',codec,handler:payments.handler});await bus.start();
  const tokens=new BuyerToken(createPublicKey(readFileSync(process.env.JWT_PUBLIC_KEY_FILE!)));
  const app=await createPaymentsApp(payments,tokens,{key:file('payments-key.pem'),cert:file('payments.pem'),ca:file('client-ca.pem'),requestCert:true,rejectUnauthorized:true,minVersion:'TLSv1.2'});
  app.enableShutdownHooks();const server=app.getHttpServer();server.requestTimeout=10000;server.headersTimeout=5000;server.on('close',()=>{void bus.stop().then(()=>pool.end());});
  await app.listen(Number(process.env.PORT??18447),'0.0.0.0');console.log('Pagos listo (mTLS)');
 }catch(e){if(bus)await bus.stop();await pool.end();throw e;}
}
main().catch(()=>{console.error('Pagos no pudo iniciar: revisar configuración, claves y migración.');process.exitCode=1;});

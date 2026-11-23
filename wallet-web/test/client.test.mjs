import {test} from 'node:test';
import assert from 'node:assert/strict';
import {WalletClient, PendingPurchase} from '../public/client.mjs';

const reply=(body,status=200)=>new Response(JSON.stringify(body),{status});
const tokens={accessToken:'access',refreshToken:'refresh',expiresIn:900};
const memory=()=>{const m=new Map();return {getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,v),removeItem:k=>m.delete(k)};};
test('renovación concurrente usa una sola rotación y repite con token nuevo',async()=>{
 let rotations=0;
 const api=new WalletClient(async(path,opts)=>{
  if(path.endsWith('/login'))return reply(tokens);
  if(path.endsWith('/me'))return reply({id:'buyer'});
  if(path.endsWith('/refresh')){rotations++;await new Promise(r=>setTimeout(r,10));return reply({...tokens,accessToken:'new'});}
  return opts.headers.Authorization==='Bearer new'?reply({balanceCents:200000}):reply({},401);
 });
 await api.login('a@b.mx','password');
 const results=await Promise.all([api.get('/bank/account'),api.get('/bank/account')]);
 assert.equal(rotations,1);assert.equal(results[0].balanceCents,200000);
});
test('cerrar sesión impide que una respuesta tardía vuelva a autenticar',async()=>{
 let finish;const api=new WalletClient(async()=>await new Promise(r=>finish=r));
 const login=api.login('a@b.mx','password');await api.logout();finish(reply(tokens));
 await assert.rejects(login);assert.equal(api.user,null);
});
test('compra incierta conserva clave y cuerpo tras recargar y separa propietarios',()=>{
 const storage=memory(),a=new PendingPurchase(storage,'buyer-a');
 const first=a.begin([{valueCents:5000,quantity:2}]);
 assert.deepEqual(new PendingPurchase(storage,'buyer-a').current,first);
 assert.equal(new PendingPurchase(storage,'buyer-b').current,null);
 assert.throws(()=>a.begin([{valueCents:10000,quantity:1}]));
 a.complete();assert.equal(new PendingPurchase(storage,'buyer-a').current,null);
});
test('no se envía una compra si no puede persistirse y se validan cantidades',()=>{
 const a=new PendingPurchase({getItem:()=>null,setItem:()=>{throw Error('disabled');},removeItem:()=>{}},'buyer');
 assert.throws(()=>a.begin([{valueCents:5000,quantity:1}]));assert.equal(a.current,null);
 const b=new PendingPurchase(memory(),'buyer');
 for(const items of [[],[{valueCents:1,quantity:1}],[{valueCents:5000,quantity:21}],[{valueCents:5000,quantity:1.5}]])assert.throws(()=>b.begin(items));
});
test('emisión repite exactamente la clave proporcionada, sin reintentar errores 503',async()=>{
 const calls=[];const api=new WalletClient(async(path,opts)=>{
  if(path.endsWith('/login'))return reply(tokens);
  if(path.endsWith('/me'))return reply({id:'buyer'});
  calls.push(opts);return reply({},503);
 });
 await api.login('a@b.mx','password');
 await assert.rejects(api.issue({key:'same-key',items:[{valueCents:5000,quantity:1}]}));
 assert.equal(calls.length,1);assert.equal(calls[0].headers['Idempotency-Key'],'same-key');
});

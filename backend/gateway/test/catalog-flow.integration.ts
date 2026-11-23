import {test} from 'node:test';
import assert from 'node:assert/strict';
import {request} from 'node:https';
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {createApp} from '../src/create-app';
const {createStoreApp}=require(resolve(__dirname,'../../../store/dist/src/app.js'));
test('gateway → Tienda mTLS: catálogo, detalle, parámetros, inexistente y caída',async()=>{
  const file=(n:string)=>readFileSync(resolve('../../infra/tls/store-generated',n));
  const product={id:'11111111-1111-4111-8111-111111111111',name:'Teclado',description:'Ejemplo',priceCents:50000,currency:'MXN',stock:10};
  const store=await createStoreApp({list:async()=>[product],find:async(id:string)=>id===product.id?product:null},{key:file('store-key.pem'),cert:file('store.pem'),ca:file('client-ca.pem'),requestCert:true,rejectUnauthorized:true});
  await store.listen(0,'127.0.0.1');
  process.env.STORE_HOST='127.0.0.1';process.env.STORE_PORT=String(store.getHttpServer().address().port);
  const gateway=await createApp();await gateway.listen(0,'127.0.0.1');
  const call=(path:string)=>new Promise<{status:number;body:any}>((resolve,reject)=>{
    const req=request({hostname:'127.0.0.1',port:gateway.getHttpServer().address().port,path,ca:readFileSync('../../infra/tls/generated/ca.pem'),agent:false},res=>{
      let body='';res.on('data',c=>body+=c);res.on('end',()=>resolve({status:res.statusCode!,body:JSON.parse(body)}));
    });req.on('error',reject);req.end();
  });
  try {
    const list=await call('/products?limit=1');assert.equal(list.status,200);assert.deepEqual(list.body.items,[product]);assert.equal(list.body.limit,1);
    assert.deepEqual((await call(`/products/${product.id}`)).body,product);
    assert.equal((await call('/products/22222222-2222-4222-8222-222222222222')).status,404);
    assert.equal((await call('/products?limit=51')).status,400);
    assert.equal((await call('/products?limit=1&limit=2')).status,400);
    assert.equal((await call('/products?host=other')).status,400);
    await store.close();
    assert.equal((await call('/products')).status,503);
  }finally{await gateway.close();await store.close();delete process.env.STORE_HOST;delete process.env.STORE_PORT;}
});

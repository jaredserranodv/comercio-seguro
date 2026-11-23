import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Payments} from '../src/repository';
test('búsqueda por pedido filtra propietario y devuelve sólo vista pública',async()=>{
 let found=true;
 const db={query:async()=>[[]],beginTransaction:async()=>{},commit:async()=>{},rollback:async()=>{},release:()=>{},
  execute:async(sql:string,args:unknown[])=>{
   assert.match(sql,/order_id=\? AND owner_id=\?/);
   assert.deepEqual(args,['order','buyer']);
   return [found?[{id:'payment',order_id:'order',status:'PAYING',cancel_requested:0,created_at:1,authorization_json:{payload:{totalCents:5000,currency:'MXN'},signature:'secret'}}]:[]];
  }};
 const repo=new Payments({getConnection:async()=>db} as any,{} as any,{} as any);
 const result=await repo.forOrder('buyer','order');
 assert.equal(result.id,'payment');assert.equal(result.status,'PAYING');assert.equal('authorization' in result,false);
 found=false;await assert.rejects(()=>repo.forOrder('buyer','order'),{status:404});
});

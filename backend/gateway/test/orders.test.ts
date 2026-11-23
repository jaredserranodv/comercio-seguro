import {test} from 'node:test';
import assert from 'node:assert/strict';
import {OrdersController} from '../src/orders.controller';
test('pedidos comprueban sesión vigente antes de Tienda y conservan Bearer y clave',async()=>{
 let status=200,calls=0;
 const identity={call:async()=>({status,body:{}})};
 const store={order:async(...args:unknown[])=>{calls++;assert.deepEqual(args,['create',undefined,'Bearer signed','key',{items:[]}]);return {status:201,body:{id:'order'}};}};
 const controller=new OrdersController(store as any,identity as any,{check:()=>{}} as any);
 const req={headers:{authorization:'Bearer signed','idempotency-key':'key','x-user-id':'attacker'},socket:{remoteAddress:'127.0.0.1'}};
 const res={setHeader:()=>{},status:(s:number)=>{assert.equal(s,201);return res;},json:(b:unknown)=>b};
 assert.deepEqual(await controller.create({items:[]},req,res),{id:'order'});assert.equal(calls,1);
 status=401;await assert.rejects(()=>controller.create({items:[]},req,res),{status:401});assert.equal(calls,1);
 status=503;await assert.rejects(()=>controller.create({items:[]},req,res),{status:503});assert.equal(calls,1);
});

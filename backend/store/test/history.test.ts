import {test} from 'node:test';
import assert from 'node:assert/strict';
import {OrderService} from '../src/order-service';
test('historial usa comprador autenticado y valida paginación antes de consultar',async()=>{
 const received:unknown[][]=[];
 const service=new OrderService({list:async(...args:unknown[])=>{received.push(args);return [];}} as any,{buyer:async()=> 'signed-buyer'} as any);
 assert.deepEqual(await service.list('Bearer signed',{limit:'2',offset:'4'}),{items:[],limit:2,offset:4});
 assert.deepEqual(received,[['signed-buyer',2,4]]);
 for(const query of [{buyer:'attacker'},{limit:'0'},{limit:'51'},{offset:'10001'},{limit:['1','2']},{offset:'-1'}])await assert.rejects(()=>service.list('Bearer signed',query),{status:400});
 assert.equal(received.length,1);
});

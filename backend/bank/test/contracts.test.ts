import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {issuance} from '../src/contracts';
test('denominaciones, cantidades, claves y hash normalizados',()=>{
 const key=randomUUID(),items=[{valueCents:5000,quantity:2},{valueCents:10000,quantity:1}];
 const a=issuance({items},key),b=issuance({items:[...items].reverse()},key);
 assert.equal(a.total,20000);assert.equal(a.hash,b.hash);assert.equal(a.hash.length,64);
 for(const body of [{items:[]},{items:[{valueCents:1,quantity:1}]},{items:[{valueCents:5000,quantity:21}]},{items:[items[0],items[0]]},{items,owner:'fake'},{items:[{...items[0],price:1}]}])assert.throws(()=>issuance(body,key));
 assert.throws(()=>issuance({items},'invalid'));
});

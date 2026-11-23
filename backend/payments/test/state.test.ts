import {test} from 'node:test';
import assert from 'node:assert/strict';
import {advance,State} from '../src/state';
const initial:State={status:'ADMITTING',cancelRequested:false,bankStatus:null,finalizeOutcome:null};
test('admisión, canje y confirmación completan pago',()=>{
 const admitted=advance(initial,'OrderAdmitted',{accepted:true});assert.equal(admitted.state.status,'PAYING');assert.equal(admitted.actions[0].type,'Redeem');
 const redeemed=advance(admitted.state,'BankResult',{status:'REDEEMED'});assert.equal(redeemed.actions[0].outcome,'PAID');assert.equal(redeemed.state.status,'FINALIZING');
 const done=advance(redeemed.state,'OrderFinalized',{outcome:'PAID',applied:true});assert.equal(done.state.status,'SUCCEEDED');assert.equal(advance(done.state,'BankResult',{status:'REJECTED'}).state.status,'SUCCEEDED');
});
test('cancelación antes de admisión y resultado incierto no libera inventario',()=>{
 const waiting={...initial,status:'CANCELLING',cancelRequested:true};
 const admitted=advance(waiting,'OrderAdmitted',{accepted:true});assert.equal(admitted.actions[0].type,'Cancel');
 const result=advance(waiting,'BankResult',{status:'CANCELLED'});assert.equal(result.actions[0].outcome,'CANCELLED');
 assert.equal(advance(result.state,'OrderFinalized',{outcome:'CANCELLED',applied:true}).state.status,'CANCELLED');
 assert.deepEqual(advance(initial,'Timeout',{}).actions,[]);
});
test('canje previo a cancelación compensa; rechazo de venta también',()=>{
 const cancelling={...initial,status:'CANCELLING',cancelRequested:true};
 const result=advance(cancelling,'BankResult',{status:'REDEEMED'});assert.equal(result.actions[0].type,'Compensate');
 const compensated=advance(result.state,'BankResult',{status:'COMPENSATED'});assert.equal(compensated.actions[0].outcome,'CANCELLED');
 assert.equal(advance(compensated.state,'BankResult',{status:'REDEEMED'}).actions.length,0);
 assert.equal(advance(compensated.state,'OrderFinalized',{outcome:'CANCELLED',applied:true}).state.status,'COMPENSATED');
 const finalize={...initial,status:'FINALIZING',bankStatus:'REDEEMED',finalizeOutcome:'PAID'};
 assert.equal(advance(finalize,'OrderFinalized',{outcome:'PAID',applied:false}).actions[0].type,'Compensate');
});

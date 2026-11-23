export type State={status:string;cancelRequested:boolean;bankStatus:string|null;finalizeOutcome:string|null};
export type Action={to:'bank'|'store';type:string;outcome?:string};
export function advance(current:State,type:string,body:any):{state:State;actions:Action[]}{
 const state={...current},actions:Action[]=[];
 if(['SUCCEEDED','REJECTED','CANCELLED','COMPENSATED'].includes(state.status))return {state,actions};
 if(type==='OrderAdmitted'&&['ADMITTING','CANCELLING'].includes(state.status)){
  if(body.accepted===true){state.status=state.cancelRequested?'CANCELLING':'PAYING';actions.push({to:'bank',type:state.cancelRequested?'Cancel':'Redeem'});}
  else if(body.accepted===false&&!state.cancelRequested)state.status='REJECTED';
 }else if(type==='BankResult'){
  const status=body.status;
  if(!['REDEEMED','REJECTED','CANCELLED','COMPENSATED'].includes(status))throw new Error('Resultado bancario inválido');
  if(state.bankStatus==='COMPENSATED'&&status!=='COMPENSATED')return {state,actions};
  if(state.bankStatus==='REDEEMED'&&['REJECTED','CANCELLED'].includes(status))return {state,actions};
  state.bankStatus=status;
  if(status==='REDEEMED'&&(state.cancelRequested||state.status==='COMPENSATING')){
   state.status='COMPENSATING';actions.push({to:'bank',type:'Compensate'});
  }else{
   state.status='FINALIZING';state.finalizeOutcome=status==='REDEEMED'?'PAID':'CANCELLED';actions.push({to:'store',type:'OrderFinalize',outcome:state.finalizeOutcome});
  }
 }else if(type==='OrderFinalized'&&state.status==='FINALIZING'&&body.outcome===state.finalizeOutcome){
  if(body.applied===true){
   state.status=body.outcome==='PAID'?'SUCCEEDED':state.bankStatus==='COMPENSATED'?'COMPENSATED':state.bankStatus==='REJECTED'?'REJECTED':'CANCELLED';
  }else if(body.applied===false&&body.outcome==='PAID'){
   state.status='COMPENSATING';actions.push({to:'bank',type:'Compensate'});
  }
 }
 return {state,actions};
}

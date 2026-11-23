import {WalletClient,PendingPurchase,denominations,validateItems} from './client.mjs';
const $=id=>document.getElementById(id),api=new WalletClient();
const money=value=>new Intl.NumberFormat('es-MX',{style:'currency',currency:'MXN'}).format(value/100);
let pending=null,balance=null,offset=0,pageSize=0,busy=false,selected=null,uiGeneration=0;
function notice(message,error=false){$('notice').textContent=message;$('notice').classList.toggle('error',error);$('notice').hidden=!message;}
function showSession(){const signed=!!api.user;$('access').hidden=signed;$('wallet').hidden=!signed;$('logout').hidden=!signed;if(signed)$('buyer-name').textContent=api.user.name;}
function items(){return denominations.map(valueCents=>({valueCents,quantity:Number($('qty-'+valueCents).value)})).filter(x=>x.quantity!==0);}
function summary(){
 const list=items(),total=list.reduce((sum,x)=>sum+x.valueCents*x.quantity,0),count=list.reduce((sum,x)=>sum+x.quantity,0);
 $('total').textContent=money(total)+' MXN';$('ticket-count').textContent=`${count} ticket${count===1?'':'s'}`;
 let valid=true;try{validateItems(list);}catch{valid=false;}
 $('review').disabled=busy||!valid||balance===null||total>balance||!pending||!!pending.current;
 $('selection').disabled=busy||!pending||!!pending.current;
 $('retry').disabled=busy||!pending?.current;
 $('refresh').disabled=busy;$('previous').disabled=busy||offset===0;$('next').disabled=busy||pageSize<20||offset>=10000;
 $('pending-panel').hidden=!pending?.current;
 if(pending?.current){const p=pending.current;$('pending-detail').textContent=p.items.map(x=>`${x.quantity} × ${money(x.valueCents)}`).join(' · ')+` — Total ${money(p.items.reduce((s,x)=>s+x.valueCents*x.quantity,0))} MXN`;}
}
async function action(work){
 if(busy)return;busy=true;const generation=uiGeneration;summary();
 try{await work();}catch(error){if(generation===uiGeneration){notice(error.message,true);if(!api.user){showSession();$('password').value='';}}}
 finally{if(generation===uiGeneration){busy=false;summary();}}
}
for(const value of denominations){
 const div=document.createElement('div');div.className='denomination';
 const title=document.createElement('strong');title.textContent=money(value);
 const label=document.createElement('label');label.htmlFor='qty-'+value;label.textContent='Cantidad';
 const input=document.createElement('input');input.id='qty-'+value;input.type='number';input.min='0';input.max='20';input.step='1';input.value='0';input.inputMode='numeric';input.addEventListener('input',summary);
 div.append(title,label,input);$('denominations').append(div);
}
function renderTickets(rows){
 $('ticket-list').replaceChildren();
 if(!rows.length){const p=document.createElement('p');p.className='empty';p.textContent=offset===0?'Aún no tienes tickets. Elige una denominación para comenzar.':'No hay más tickets en esta página.';$('ticket-list').append(p);}
 for(const row of rows){
  const p=row.ticket.payload,article=document.createElement('article');article.className='ticket-row';
  const value=document.createElement('span');value.className='ticket-value';value.textContent=money(p.valueCents);
  const detail=document.createElement('div');detail.className='ticket-detail';detail.textContent='Vence: '+new Intl.DateTimeFormat('es-MX',{dateStyle:'medium',timeStyle:'short'}).format(new Date(p.expiresAt));
  const id=document.createElement('code');id.textContent=p.id;detail.append(id);
  const status=document.createElement('span');status.className='status '+({AVAILABLE:'available',EXPIRED:'expired'}[row.status]??'');status.textContent={AVAILABLE:'Disponible',EXPIRED:'Vencido',REDEEMED:'Canjeado'}[row.status]??'Sin confirmar';
  article.append(value,detail,status);$('ticket-list').append(article);
 }
 $('page-label').textContent=`Página ${Math.floor(offset/20)+1}`;
}
async function load(){
 const generation=uiGeneration;
 const [account,list]=await Promise.all([api.get('/bank/account'),api.get(`/bank/tickets?limit=20&offset=${offset}`)]);
 if(generation!==uiGeneration)return;
 balance=account.balanceCents;pageSize=list.items.length;$('balance').textContent=money(balance);renderTickets(list.items);
}
$('login-form').addEventListener('submit',event=>{event.preventDefault();action(async()=>{
 const button=$('login-form').querySelector('button');button.disabled=true;notice('');
 try{
  await api.login($('email').value,$('password').value);$('password').value='';offset=0;balance=null;pending=null;showSession();
  try{pending=new PendingPurchase(sessionStorage,api.user.id);}catch{notice('No se pudo leer el registro de adquisiciones. Puedes consultar tus tickets, pero la adquisición está deshabilitada. Revisa los datos del sitio antes de borrarlos.',true);}
  await load();
 }finally{button.disabled=false;}
 });});
$('logout').addEventListener('click',async()=>{
 uiGeneration++;busy=false;pending=null;balance=null;selected=null;$('confirm-dialog').close();
 const closing=api.logout();showSession();$('ticket-list').replaceChildren();$('balance').textContent='—';$('buyer-name').textContent='';$('password').value='';notice('Sesión cerrada.');summary();
 try{await closing;}catch{notice('Se cerró el acceso local, pero no se confirmó la revocación remota. Vuelve a ingresar cuando el servicio esté disponible.',true);}
});
$('refresh').addEventListener('click',()=>action(async()=>{await load();notice('Datos actualizados.');}));
for(const [id,delta] of [['previous',-20],['next',20]])$(id).addEventListener('click',()=>action(async()=>{const previous=offset;offset+=delta;try{await load();}catch(error){offset=previous;throw error;}}));
$('purchase-form').addEventListener('submit',event=>{
 event.preventDefault();if(busy||pending?.current||!pending)return;
 try{selected=validateItems(items());const total=selected.reduce((sum,x)=>sum+x.valueCents*x.quantity,0);if(total>balance)throw Error('Tu saldo no alcanza para esta selección.');$('confirm-text').textContent=selected.map(x=>`${x.quantity} × ${money(x.valueCents)}`).join(' + ')+` = ${money(total)} MXN ficticios`;$('confirm-dialog').returnValue='';$('confirm-dialog').showModal();}catch(error){notice(error.message,true);}
});
async function purchase(){
 const record=pending,current=record.current,generation=uiGeneration;
 try{await api.issue(current);}catch(error){if(generation===uiGeneration&&[400,409].includes(error.status))record.complete();throw error;}
 // Clear the exact operation even if logout happened after the server committed.
 record.complete();if(generation!==uiGeneration)return;
 for(const value of denominations)$('qty-'+value).value='0';offset=0;
 notice('Tickets adquiridos. Ya pertenecen a tu cuenta.');
 try{await load();}catch(error){
  if(generation!==uiGeneration)return;
  if(error.status===401)throw error;
  balance=null;$('balance').textContent='—';notice('Tickets adquiridos. No se pudo actualizar el saldo y el listado; pulsa Actualizar datos.',true);
 }
}
$('confirm-dialog').addEventListener('close',()=>{
 const selection=selected;selected=null;
 if($('confirm-dialog').returnValue==='confirm'&&selection&&api.user)action(async()=>{pending.begin(selection);await purchase();});
});
$('retry').addEventListener('click',()=>action(purchase));
window.addEventListener('beforeunload',event=>{if(pending?.current){event.preventDefault();event.returnValue='';}});
showSession();summary();

import {WalletClient,PendingPurchase,denominations,validateItems,rawLogin} from './client.mjs';
const $=id=>document.getElementById(id),api=new WalletClient();
const money=value=>new Intl.NumberFormat('es-MX',{style:'currency',currency:'MXN'}).format(value/100);
let pending=null,balance=null,offset=0,pageSize=0,busy=false,selected=null,uiGeneration=0;
let buyerPassword=null,buyerEmail=null,loginAttempts=0;
function showLog(el,data){el.hidden=false;el.textContent=typeof data==='string'?data:JSON.stringify(data,null,1);}
function showVerdict(el,ok,text){el.hidden=false;el.className='verdict '+(ok?'ok':'rejected');el.textContent=text;}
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
$('login-attack-toggle').addEventListener('click',()=>{$('login-attack-panel').hidden=!$('login-attack-panel').hidden;});
$('login-attack-fire').addEventListener('click',async()=>{
 const log=$('login-attack-log');log.hidden=false;
 for(let i=0;i<8;i++){
  loginAttempts++;const result=await rawLogin(buyerEmail??'',`clave-incorrecta-${loginAttempts}`);
  log.textContent=(log.textContent?log.textContent+'\n':'')+`#${loginAttempts} → ${result.status} ${JSON.stringify(result.body)}`;
  if(result.status===429)break;
 }
});
$('ticket-attack-toggle').addEventListener('click',()=>{$('ticket-attack-panel').hidden=!$('ticket-attack-panel').hidden;});
$('ticket-attack-send').addEventListener('click',async()=>{
 try{
  const ticket=JSON.parse($('ticket-attack-payload').value);
  const result=await api.verifyTicketDemo(ticket);
  showLog($('ticket-attack-result'),result.body);
  showVerdict($('ticket-attack-verdict'),result.status===200&&result.body?.accepted,result.status===200?'Aceptado por el Banco':`Rechazado por el Banco (${result.body?.reason??result.status})`);
 }catch(error){showVerdict($('ticket-attack-verdict'),false,'JSON inválido: '+error.message);}
});
$('store-attack-toggle').addEventListener('click',()=>{$('store-attack-panel').hidden=!$('store-attack-panel').hidden;});
$('store-attack-send').addEventListener('click',async()=>{
 try{
  const ticket=JSON.parse($('store-attack-payload').value);
  const result=await api.verifyTicketDemo(ticket);
  showLog($('store-attack-result'),result.body);
  showVerdict($('store-attack-verdict'),result.status===200&&result.body?.accepted,result.status===200?'Aceptado por el Banco':`Rechazado por el Banco (${result.body?.reason??result.status})`);
 }catch(error){showVerdict($('store-attack-verdict'),false,'JSON inválido: '+error.message);}
});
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
async function loadStore(){
 const result=await api.get('/products');
 const list=$('store-list');list.replaceChildren();
 for(const product of result.items){
  const article=document.createElement('article');article.className='ticket-row';
  const name=document.createElement('span');name.className='ticket-value';name.textContent=product.name;
  const detail=document.createElement('div');detail.className='ticket-detail';detail.textContent=`${money(product.priceCents)} · ${product.stock} disponibles`;
  const buy=document.createElement('button');buy.className='secondary';buy.textContent='Comprar con mis tickets';
  buy.addEventListener('click',()=>buyFromStore(product.id,buy));
  article.append(name,detail,buy);list.append(article);
 }
}
async function buyFromStore(productId,button){
 if(!buyerPassword){notice('Vuelve a iniciar sesión para comprar en la tienda.',true);return;}
 button.disabled=true;notice('');
 try{
  const result=await api.buyProductWithTickets({productId,password:buyerPassword});
  const el=$('store-security');el.hidden=false;
  showLog($('store-security-log'),{orden:result.order,autorizacion:{status:result.authorization.status,body:result.authorization.body},pago:result.payment?{status:result.payment.status,body:result.payment.body}:null});
  $('store-attack-panel').hidden=true;$('store-attack-result').hidden=true;$('store-attack-verdict').textContent='';$('store-attack-verdict').className='';
  const ticket=result.tickets?.[0];
  if(ticket)$('store-attack-payload').value=JSON.stringify(ticket,null,1);
  await load();await loadStore();
  notice(result.payment?.status==='SUCCEEDED'?'Compra real completada.':'Compra procesada; revisa el resultado real abajo.');
 }catch(error){notice(error.message,true);}
 finally{button.disabled=false;}
}
$('login-form').addEventListener('submit',event=>{event.preventDefault();action(async()=>{
 const button=$('login-form').querySelector('button');button.disabled=true;notice('');
 try{
  const email=$('email').value,password=$('password').value;
  await api.login(email,password);buyerPassword=password;buyerEmail=email;loginAttempts=0;
  $('password').value='';offset=0;balance=null;pending=null;showSession();
  $('login-security').hidden=false;$('login-security-note').textContent=`Contraseña verificada con Argon2id (m=65536, t=3, p=1) para ${buyerEmail}. Límite real: 5 intentos/60s por correo, 10/60s por IP.`;
  $('login-attack-panel').hidden=true;$('login-attack-log').hidden=true;$('login-attack-log').textContent='';
  try{pending=new PendingPurchase(sessionStorage,api.user.id);}catch{notice('No se pudo leer el registro de adquisiciones. Puedes consultar tus tickets, pero la adquisición está deshabilitada. Revisa los datos del sitio antes de borrarlos.',true);}
  await load();
  try{await loadStore();}catch{}
 }finally{button.disabled=false;}
 });});
$('logout').addEventListener('click',async()=>{
 uiGeneration++;busy=false;pending=null;balance=null;selected=null;buyerPassword=null;buyerEmail=null;$('confirm-dialog').close();
 $('login-security').hidden=true;$('ticket-security').hidden=true;$('store-security').hidden=true;$('store-list').replaceChildren();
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
 let result;
 try{result=await api.issue(current);}catch(error){if(generation===uiGeneration&&[400,409].includes(error.status))record.complete();throw error;}
 // Clear the exact operation even if logout happened after the server committed.
 record.complete();if(generation!==uiGeneration)return;
 for(const value of denominations)$('qty-'+value).value='0';offset=0;
 notice('Tickets adquiridos. Ya pertenecen a tu cuenta.');
 const ticket=result?.tickets?.[0];
 if(ticket){
  const el=$('ticket-security');el.hidden=false;
  const extra=result.tickets.length>1?` (+${result.tickets.length-1} ticket(s) más emitidos en esta operación)`:'';
  $('ticket-security-note').textContent=`Firma RSA-PSS (sha256, salt 32) verificada al emitir este ticket${extra}.`;
  showLog($('ticket-security-log'),ticket);
  $('ticket-attack-panel').hidden=true;$('ticket-attack-result').hidden=true;$('ticket-attack-verdict').textContent='';$('ticket-attack-verdict').className='';
  $('ticket-attack-payload').value=JSON.stringify(ticket,null,1);
 }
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

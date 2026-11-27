import {WalletClient,rawLogin,ticketPlan} from './client.mjs';
const $=id=>document.getElementById(id);
const api=new WalletClient(),apiB=new WalletClient();
let buyerPassword=null,buyerEmail=null;

function notice(message,error=false){$('notice').textContent=message;$('notice').classList.toggle('error',error);$('notice').hidden=!message;}
function showLog(el,data){el.hidden=false;el.textContent=typeof data==='string'?data:JSON.stringify(data,null,1);}
function showVerdict(el,ok,text){el.hidden=false;el.className='verdict '+(ok?'ok':'rejected');el.textContent=text;}
function uuid(){return crypto.randomUUID();}

// --- Pestañas ---
for(const tab of document.querySelectorAll('[role=tab]')){
 tab.addEventListener('click',()=>{
  for(const t of document.querySelectorAll('[role=tab]'))t.setAttribute('aria-selected',String(t===tab));
  for(const panel of document.querySelectorAll('.demo-panel'))panel.classList.toggle('active',panel.dataset.panel===tab.dataset.tab);
  if(tab.dataset.tab==='stock')loadProducts().catch(()=>{});
 });
}

// --- Acceso ---
$('login-form').addEventListener('submit',async event=>{
 event.preventDefault();const button=$('login-form').querySelector('button');button.disabled=true;notice('');
 try{
  const email=$('email').value,password=$('password').value;
  await api.login(email,password);
  buyerPassword=password;buyerEmail=email;
  $('access').hidden=true;$('demo').hidden=false;$('buyer-name').textContent=api.user.name;
  $('login-buyer-email').textContent='Email del Comprador: '+buyerEmail;
 }catch(error){notice(error.message,true);}
 finally{button.disabled=false;}
});

// --- Pestaña 1: firma del ticket ---
let firmaTicket=null;
$('firma-issue').addEventListener('click',async()=>{
 try{
  const result=await api.authFetch('/bank/tickets',{method:'POST',body:{items:[{valueCents:5000,quantity:1}]},headers:{'Idempotency-Key':uuid()}});
  showLog($('firma-issue-log'),result.body);
  firmaTicket=result.body.tickets?.[0];
  if(firmaTicket){$('firma-ticket').value=JSON.stringify(firmaTicket,null,1);$('firma-ticket').disabled=false;$('firma-send').disabled=false;}
 }catch(error){notice(error.message,true);}
});
$('firma-send').addEventListener('click',async()=>{
 try{
  const ticket=JSON.parse($('firma-ticket').value);
  const result=await api.verifyTicketDemo(ticket);
  showLog($('firma-result'),result.body);
  showVerdict($('firma-verdict'),result.status===200&&result.body?.accepted,result.status===200?'Aceptado por el Banco':`Rechazado por el Banco (${result.body?.reason??result.status})`);
 }catch(error){showVerdict($('firma-verdict'),false,'JSON inválido: '+error.message);}
});

// --- Pestaña 2: doble gasto ---
let dgTicket=null;
$('dg-issue').addEventListener('click',async()=>{
 try{
  const result=await api.authFetch('/bank/tickets',{method:'POST',body:{items:[{valueCents:5000,quantity:1}]},headers:{'Idempotency-Key':uuid()}});
  showLog($('dg-issue-log'),result.body);
  dgTicket=result.body.tickets?.[0];
  if(dgTicket){$('dg-ticket').value=JSON.stringify(dgTicket,null,1);$('dg-ticket').disabled=false;$('dg-send1').disabled=false;$('dg-send2').disabled=false;}
 }catch(error){notice(error.message,true);}
});
async function dgSend(targetId){
 const ticket=JSON.parse($('dg-ticket').value);
 const result=await api.verifyTicketDemo(ticket);
 showLog($(targetId),result.body);
}
$('dg-send1').addEventListener('click',()=>dgSend('dg-result1').catch(e=>notice(e.message,true)));
$('dg-send2').addEventListener('click',()=>dgSend('dg-result2').catch(e=>notice(e.message,true)));

// --- Pestaña 3: AES-GCM ---
$('aes-seal').addEventListener('click',async()=>{
 try{
  const envelope=await api.authFetch('/payments/demo/seal',{method:'POST',body:{note:$('aes-note').value}});
  $('aes-envelope').value=JSON.stringify(envelope.body,null,1);$('aes-envelope').disabled=false;$('aes-open').disabled=false;
 }catch(error){notice(error.message,true);}
});
$('aes-open').addEventListener('click',async()=>{
 try{
  const envelope=JSON.parse($('aes-envelope').value);
  const result=await api.authFetch('/bank/demo/open',{method:'POST',body:{envelope}});
  showLog($('aes-result'),result.body);
  showVerdict($('aes-verdict'),result.status===200&&result.body?.accepted,result.status===200?'Banco descifró el mensaje':`Banco rechazó el mensaje (${result.body?.reason??result.status})`);
 }catch(error){showVerdict($('aes-verdict'),false,'JSON inválido: '+error.message);}
});

// --- Pestaña 4: login / límite de intentos ---
let loginAttempts=0;
function appendLoginLog(line){const el=$('login-log');el.hidden=false;el.textContent=(el.textContent?el.textContent+'\n':'')+line;$('login-counter').textContent=`Intentos del Atacante: ${loginAttempts}`;}
$('login-attack').addEventListener('click',async()=>{
 loginAttempts++;const result=await rawLogin(buyerEmail??'',`clave-incorrecta-${loginAttempts}`);
 appendLoginLog(`#${loginAttempts} → ${result.status} ${JSON.stringify(result.body)}`);
});
$('login-attack-many').addEventListener('click',async()=>{
 for(let i=0;i<8;i++){
  loginAttempts++;const result=await rawLogin(buyerEmail??'',`clave-incorrecta-${loginAttempts}`);
  appendLoginLog(`#${loginAttempts} → ${result.status} ${JSON.stringify(result.body)}`);
  if(result.status===429)break;
 }
});

// --- Pestaña 5: última unidad ---
async function loadProducts(){
 const result=await api.authFetch('/products');
 const select=$('stock-product');select.replaceChildren();
 for(const product of result.body.items){
  const option=document.createElement('option');option.value=product.id;option.textContent=`${product.name} — stock ${product.stock}`;select.append(option);
 }
}
let stockReady=false,stockBReady=false;
function maybeEnableRace(){$('stock-race').disabled=!(stockReady&&stockBReady);}
$('stock-prepare').addEventListener('click',async()=>{
 const productId=$('stock-product').value,log=$('stock-prepare-log');log.hidden=false;log.textContent='';
 try{
  let product=(await api.authFetch('/products/'+productId)).body;
  while(product.stock>1){
   const order=await api.authFetch('/orders',{method:'POST',body:{items:[{productId,quantity:1}]},headers:{'Idempotency-Key':uuid()}});
   log.textContent+=`Compra real: stock ${product.stock} → ${order.status===201?'ok':order.status}\n`;
   product=(await api.authFetch('/products/'+productId)).body;
  }
  log.textContent+=`Stock final real: ${product.stock}`;stockReady=true;maybeEnableRace();
 }catch(error){log.textContent+='Error: '+error.message;}
});
$('stock-register-b').addEventListener('click',async()=>{
 try{
  const email=`atacante-${Date.now()}@comercio-seguro.test`,password=`Prueba-${uuid()}`;
  await apiB.register('Comprador B',email,password);
  await apiB.login(email,password);
  $('stock-b-status').textContent='Comprador B listo: '+email;
  stockBReady=true;maybeEnableRace();
 }catch(error){$('stock-b-status').textContent='Error: '+error.message;}
});
$('stock-race').addEventListener('click',async()=>{
 const productId=$('stock-product').value;
 const [a,b]=await Promise.all([
  api.authFetch('/orders',{method:'POST',body:{items:[{productId,quantity:1}]},headers:{'Idempotency-Key':uuid()}}),
  apiB.authFetch('/orders',{method:'POST',body:{items:[{productId,quantity:1}]},headers:{'Idempotency-Key':uuid()}}),
 ]);
 const finalProduct=(await api.authFetch('/products/'+productId)).body;
 showLog($('stock-result'),{compradorA:a,compradorB:b,stockFinal:finalProduct.stock});
});

// --- Pestaña 6: vencimiento de reserva ---
const MOUSE_PRODUCT='22222222-2222-4222-8222-222222222222';
async function reserveAndPay(targetLogId){
 const log=$(targetLogId);log.hidden=false;log.textContent='Procesando...';
 const result=await api.buyProductWithTickets({productId:MOUSE_PRODUCT,password:buyerPassword});
 log.textContent=`Reserva: ${JSON.stringify(result.order,null,1)}\nAutorización: ${result.authorization.status} ${JSON.stringify(result.authorization.body)}\nPago: ${result.payment?.status} ${JSON.stringify(result.payment?.body)}`;
 return result;
}
$('reserva-ok').addEventListener('click',()=>reserveAndPay('reserva-ok-log').catch(e=>notice(e.message,true)));
let lateOrder=null,countdownTimer=null;
$('reserva-start').addEventListener('click',async()=>{
 try{
  const order=await api.authFetch('/orders',{method:'POST',body:{items:[{productId:MOUSE_PRODUCT,quantity:1}]},headers:{'Idempotency-Key':uuid()}});
  lateOrder=order.body;
  clearInterval(countdownTimer);
  countdownTimer=setInterval(()=>{
   const remaining=Math.max(0,Math.round((Date.parse(lateOrder.expiresAt)-Date.now())/1000));
   $('reserva-countdown').textContent=remaining>0?`Vence en ${remaining}s (tiempo real del servidor)`:'Vencida — puedes intentar pagar ahora';
   $('reserva-late-pay').disabled=remaining>0;
   if(remaining<=0)clearInterval(countdownTimer);
  },500);
 }catch(error){notice(error.message,true);}
});
$('reserva-late-pay').addEventListener('click',async()=>{
 const log=$('reserva-result');log.hidden=false;
 try{
  const product=(await api.authFetch('/products/'+MOUSE_PRODUCT)).body;
  const tickets=await api.authFetch('/bank/tickets',{method:'POST',body:{items:ticketPlan(product.priceCents)},headers:{'Idempotency-Key':uuid()}});
  const ticketIds=(tickets.body.tickets??[]).map(t=>t.payload.id);
  const authorization=await api.authFetch('/auth/payment-authorization',{method:'POST',body:{orderId:lateOrder.id,password:buyerPassword,paymentId:uuid(),ticketIds}});
  log.textContent=`Autorización tras vencer: ${authorization.status} ${JSON.stringify(authorization.body)}`;
 }catch(error){log.textContent='Error: '+error.message;}
});

// --- Pestaña 7: RabbitMQ ---
let rabbitEventId=null;
$('rabbit-publish').addEventListener('click',async()=>{
 try{
  const publish=await api.authFetch('/payments/demo/publish',{method:'POST',body:{note:$('rabbit-note').value}});
  rabbitEventId=publish.body.id;
  await new Promise(r=>setTimeout(r,800));
  const status=await api.authFetch('/bank/demo/status/'+rabbitEventId);
  showLog($('rabbit-result'),{publicado:publish.body,estado:status.body});
  $('rabbit-republish').disabled=false;
 }catch(error){notice(error.message,true);}
});
$('rabbit-republish').addEventListener('click',async()=>{
 try{
  const before=(await api.authFetch('/bank/demo/status/'+rabbitEventId)).body;
  await api.authFetch('/payments/demo/republish/'+rabbitEventId,{method:'POST',body:{}});
  await new Promise(r=>setTimeout(r,1500));
  const after=(await api.authFetch('/bank/demo/status/'+rabbitEventId)).body;
  showLog($('rabbit-result'),{antesDeReenviar:before,despuesDeReenviar:after,nota:'processed no debe superar 1 aunque received confirme la reentrega real.'});
 }catch(error){notice(error.message,true);}
});

export class ApiError extends Error {
 constructor(status,message){super(message);this.status=status;}
}
const messages={400:'Revisa los datos de la solicitud.',401:'Tu sesión terminó o las credenciales son incorrectas.',403:'Acceso no permitido.',409:'El Banco rechazó la operación: saldo insuficiente o clave ya utilizada.',429:'Demasiados intentos. Espera un minuto y vuelve a intentar.'};
export class WalletClient {
 #access=null;#refresh=null;#rotation=null;#generation=0;
 user=null;
 constructor(fetcher=globalThis.fetch.bind(globalThis)){this.fetcher=fetcher;}
 async #send(path,{method='GET',body,headers={}}={}){
  let response;
  try{response=await this.fetcher('/api'+path,{method,headers:{...headers,...(body?{'Content-Type':'application/json'}:{})},body:body?JSON.stringify(body):undefined,cache:'no-store',credentials:'omit',redirect:'error',signal:AbortSignal.timeout(12000)});}
  catch{throw new ApiError(0,'No se confirmó la respuesta. Si adquirías tickets, reintenta la operación pendiente.');}
  if(!response.ok)throw new ApiError(response.status,messages[response.status]??'Servicio temporalmente no disponible. Vuelve a intentar.');
  if(response.status===204)return null;
  try{return await response.json();}catch{throw new ApiError(0,'Respuesta incompleta; conserva la operación pendiente.');}
 }
 #clear(){this.#generation++;this.#access=null;this.#refresh=null;this.#rotation=null;this.user=null;}
 async login(email,password){
  this.#clear();const generation=this.#generation;
  const tokens=await this.#send('/auth/login',{method:'POST',body:{email:email.trim(),password}});
  if(generation!==this.#generation)throw new ApiError(401,messages[401]);
  this.#access=tokens.accessToken;this.#refresh=tokens.refreshToken;
  try{const user=await this.get('/auth/me');if(generation!==this.#generation)throw new ApiError(401,messages[401]);this.user=user;return user;}
  catch(error){if(generation===this.#generation)this.#clear();throw error;}
 }
 async #renew(){
  if(this.#rotation)return this.#rotation;
  const generation=this.#generation;
  const work=(async()=>{
   try{
    if(!this.#refresh)throw new ApiError(401,messages[401]);
    const tokens=await this.#send('/auth/refresh',{method:'POST',body:{refreshToken:this.#refresh}});
    if(generation!==this.#generation)throw new ApiError(401,messages[401]);
    this.#access=tokens.accessToken;this.#refresh=tokens.refreshToken;
   }catch{if(generation===this.#generation)this.#clear();throw new ApiError(401,'Inicia sesión nuevamente para continuar. Tu operación pendiente se conserva.');}
  })();
  this.#rotation=work;
  try{await work;}finally{if(this.#rotation===work)this.#rotation=null;}
 }
 async request(path,options={}){
  if(!this.#access)throw new ApiError(401,messages[401]);
  const generation=this.#generation,used=this.#access;
  let result;
  try{result=await this.#send(path,{...options,headers:{...options.headers,Authorization:`Bearer ${used}`}});}
  catch(error){
   if(error.status!==401)throw error;
   if(generation!==this.#generation)throw error;
   if(this.#access===used)await this.#renew();
   try{result=await this.#send(path,{...options,headers:{...options.headers,Authorization:`Bearer ${this.#access}`}});}
   catch(retryError){if(retryError.status===401&&generation===this.#generation)this.#clear();throw retryError;}
  }
  if(generation!==this.#generation)throw new ApiError(401,messages[401]);
  return result;
 }
 get(path){return this.request(path);}
 issue(pending){return this.request('/bank/tickets',{method:'POST',body:{items:pending.items},headers:{'Idempotency-Key':pending.key}});}
 async logout(){const refreshToken=this.#refresh;this.#clear();if(refreshToken)await this.#send('/auth/logout',{method:'POST',body:{refreshToken}});}
 register(name,email,password){return this.#send('/auth/register',{method:'POST',body:{name,email:email.trim(),password}});}
 /** Para los paneles de demo: siempre devuelve {status,body} real (éxito o rechazo), sin la capa de mensajes genéricos de #send. */
 async authFetch(path,{method='GET',body,headers={}}={}){
  if(!this.#access)throw new ApiError(401,messages[401]);
  const run=async token=>{
   let response;
   try{response=await this.fetcher('/api'+path,{method,headers:{...headers,...(body?{'Content-Type':'application/json'}:{}),Authorization:`Bearer ${token}`},body:body?JSON.stringify(body):undefined,cache:'no-store',credentials:'omit',redirect:'error',signal:AbortSignal.timeout(12000)});}
   catch{throw new ApiError(0,'No se confirmó la respuesta.');}
   const text=await response.text();let json=null;try{json=text?JSON.parse(text):null;}catch{}
   return {status:response.status,body:json};
  };
  let result=await run(this.#access);
  if(result.status===401){await this.#renew();result=await run(this.#access);}
  return result;
 }
 /** Reutilizado por el flujo real de compra y por /demo-seguridad: verificación RSA-PSS real de un ticket (o reenvío) contra el Banco. */
 verifyTicketDemo(ticket){return this.authFetch('/bank/tickets/verify-demo',{method:'POST',body:{ticket}});}
 /**
  * Reutilizado por el flujo real de compra y por /demo-seguridad (pestaña 6): reserva un producto,
  * emite los tickets exactos para pagarlo, obtiene la autorización firmada (requiere re-autenticación
  * con la contraseña real) y paga, esperando a que el pago llegue a un estado terminal real.
  */
 async buyProductWithTickets({productId,password}){
  const product=(await this.authFetch('/products/'+productId)).body;
  const order=await this.authFetch('/orders',{method:'POST',body:{items:[{productId,quantity:1}]},headers:{'Idempotency-Key':crypto.randomUUID()}});
  const tickets=await this.authFetch('/bank/tickets',{method:'POST',body:{items:ticketPlan(product.priceCents)},headers:{'Idempotency-Key':crypto.randomUUID()}});
  const ticketIds=(tickets.body.tickets??[]).map(t=>t.payload.id);
  const authorization=await this.authFetch('/auth/payment-authorization',{method:'POST',body:{orderId:order.body.id,password,paymentId:crypto.randomUUID(),ticketIds}});
  if(authorization.status!==200)return {order:order.body,tickets:tickets.body.tickets,authorization,payment:null};
  let payment=await this.authFetch('/payments',{method:'POST',body:{authorization:authorization.body}});
  for(let i=0;i<8&&!['SUCCEEDED','REJECTED','CANCELLED','COMPENSATED'].includes(payment.body?.status);i++){
   await new Promise(r=>setTimeout(r,400));
   payment=await this.authFetch('/payments/'+payment.body.id,{});
  }
  return {order:order.body,tickets:tickets.body.tickets,authorization,payment};
 }
}

/** Intento de login "crudo", sin tocar el estado de ninguna sesión: lo usa el panel Atacante para fuerza bruta contra el email del Comprador. */
export async function rawLogin(email,password){
 const response=await fetch('/api/auth/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email,password}),cache:'no-store',credentials:'omit',redirect:'error'});
 const text=await response.text();let body=null;try{body=text?JSON.parse(text):null;}catch{}
 return {status:response.status,body};
}
export const denominations=[5000,10000,20000,50000];
/** Compone la cantidad exacta de tickets (de mayor a menor denominación) para cubrir un precio real. */
export function ticketPlan(totalCents){
 let remaining=totalCents;const items=[];
 for(const valueCents of [...denominations].sort((a,b)=>b-a)){
  const quantity=Math.floor(remaining/valueCents);
  if(quantity>0){items.push({valueCents,quantity});remaining-=valueCents*quantity;}
 }
 if(remaining!==0)throw Error('El precio no se puede componer con las denominaciones de ticket disponibles.');
 return items;
}
export function validateItems(items){
 if(!Array.isArray(items)||items.length===0||items.length>4)throw Error('Selecciona al menos un ticket.');
 let count=0;const seen=new Set();
 for(const x of items){if(!x||!denominations.includes(x.valueCents)||!Number.isInteger(x.quantity)||x.quantity<1||x.quantity>20||seen.has(x.valueCents))throw Error('Cantidades inválidas.');seen.add(x.valueCents);count+=x.quantity;}
 if(count>20)throw Error('Puedes adquirir hasta 20 tickets por operación.');
 return items.map(({valueCents,quantity})=>({valueCents,quantity})).sort((a,b)=>a.valueCents-b.valueCents);
}
export class PendingPurchase {
 constructor(storage,owner){
  this.storage=storage;this.storageKey=`wallet.pending.${owner}`;this.owner=owner;this.current=null;
  const saved=storage.getItem(this.storageKey);
  if(saved){const value=JSON.parse(saved);if(value.owner!==owner||!/^[0-9a-f-]{36}$/i.test(value.key))throw Error('Registro pendiente inválido. Revisa tus tickets antes de borrar los datos del sitio.');this.current={owner,key:value.key,items:validateItems(value.items)};}
 }
 begin(items){
  if(this.current)throw Error('Resuelve primero la adquisición pendiente.');
  const value={owner:this.owner,key:crypto.randomUUID(),items:validateItems(items)};
  this.storage.setItem(this.storageKey,JSON.stringify(value));this.current=value;return value;
 }
 complete(){this.storage.removeItem(this.storageKey);this.current=null;}
}

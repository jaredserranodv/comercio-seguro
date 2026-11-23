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
}

export const denominations=[5000,10000,20000,50000];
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

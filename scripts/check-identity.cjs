// Uses the local public CA. No TLS bypass and no printing bearer tokens.
const {request}=require('node:https');
const {readFileSync}=require('node:fs');
const {resolve}=require('node:path');
const {randomUUID}=require('node:crypto');
const assert=require('node:assert/strict');
const ca=readFileSync(resolve(__dirname,'../infra/tls/generated/ca.pem'));
function call(action,body,token) {
  return new Promise((resolve,reject)=>{
    const req=request({hostname:'127.0.0.1',port:18443,path:`/auth/${action}`,method:action==='me'?'GET':'POST',ca,agent:false,headers:{'content-type':'application/json',...(token?{authorization:`Bearer ${token}`}:{})}},res=>{
      let text='';res.on('data',chunk=>text+=chunk);res.on('error',reject);
      res.on('end',()=>{clearTimeout(timer);try{resolve({status:res.statusCode,body:text?JSON.parse(text):null,cache:res.headers['cache-control']});}catch{reject(new Error('Respuesta no JSON'));}});
    });
    const timer=setTimeout(()=>req.destroy(new Error('Tiempo de espera agotado')),10000);
    req.on('error',e=>{clearTimeout(timer);reject(e);});
    req.end(body===undefined?undefined:JSON.stringify(body));
  });
}
(async()=>{
  const email=`demo-${randomUUID()}@example.com`,password=`demo-${randomUUID()}`;
  const registered=await call('register',{name:'Usuario de prueba',email,password});
  assert.equal(registered.status,201);assert.equal(registered.body.role,'buyer');assert.equal(registered.cache,'no-store');
  console.log('PASS registro (cuenta ficticia de prueba creada)');
  const login=await call('login',{email,password});assert.equal(login.status,200);assert.equal(login.body.expiresIn,900);
  console.log('PASS inicio de sesión');
  const me=await call('me',undefined,login.body.accessToken);assert.equal(me.status,200);assert.equal(me.body.id,registered.body.id);
  console.log('PASS consulta de usuario');
  const refresh=await call('refresh',{refreshToken:login.body.refreshToken});assert.equal(refresh.status,200);assert.notEqual(refresh.body.refreshToken,login.body.refreshToken);assert.equal(refresh.body.sessionExpiresAt,login.body.sessionExpiresAt);
  console.log('PASS renovación rotativa');
  const logout=await call('logout',{refreshToken:refresh.body.refreshToken});assert.equal(logout.status,204);
  assert.equal((await call('me',undefined,refresh.body.accessToken)).status,401);
  assert.equal((await call('refresh',{refreshToken:refresh.body.refreshToken})).status,401);
  console.log('PASS cierre y rechazo de sesión revocada');
})().catch(error=>{console.error('FAIL comprobación Identidad:',error.message);process.exitCode=1;});

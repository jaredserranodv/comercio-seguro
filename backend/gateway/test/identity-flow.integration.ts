// Cross-service wiring test with a test-only memory store. SQL has a separate suite.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {request} from 'node:https';
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {generateKeyPairSync} from 'node:crypto';
import {createApp} from '../src/create-app';
const identityRoot=resolve(__dirname,'../../../identity/dist');
const {createIdentityApp}=require(`${identityRoot}/src/app.js`);
const {Auth}=require(`${identityRoot}/src/auth.js`);
const {Passwords}=require(`${identityRoot}/src/passwords.js`);
const {Tokens}=require(`${identityRoot}/src/tokens.js`);
const {MemoryStore}=require(`${identityRoot}/test/memory-store.js`);

test('gateway HTTPS → Identidad mTLS: ciclo completo y límites conectados',async()=>{
  const keys=generateKeyPairSync('rsa',{modulusLength:2048}),passwords=new Passwords();
  const dir=resolve('../../infra/tls/identity-generated'),file=(n:string)=>readFileSync(resolve(dir,n));
  const identity=await createIdentityApp(new Auth(new MemoryStore(),passwords,new Tokens(keys.privateKey,keys.publicKey),await passwords.hash('dummy-not-a-user')),{key:file('identity-key.pem'),cert:file('identity.pem'),ca:file('client-ca.pem'),requestCert:true,rejectUnauthorized:true});
  await identity.listen(0,'127.0.0.1');
  process.env.IDENTITY_HOST='127.0.0.1';process.env.IDENTITY_PORT=String(identity.getHttpServer().address().port);
  const gateway=await createApp();await gateway.listen(0,'127.0.0.1');
  const port=gateway.getHttpServer().address().port;
  function call(action:string,body?:unknown,token?:string):Promise<{status:number;body:any}> {
    return new Promise((resolve,reject)=>{
      const req=request({hostname:'127.0.0.1',port,path:`/auth/${action}`,method:action==='me'?'GET':'POST',ca:readFileSync('../../infra/tls/generated/ca.pem'),agent:false,headers:{'content-type':'application/json','x-user-role':'admin','x-forwarded-for':Math.random().toString(),...(token?{authorization:`Bearer ${token}`}:{})}},res=>{
        let text='';res.on('data',c=>text+=c);res.on('end',()=>{assert.equal(res.headers['cache-control'],'no-store');resolve({status:res.statusCode!,body:text?JSON.parse(text):null});});
      });req.on('error',reject);req.end(body===undefined?undefined:JSON.stringify(body));
    });
  }
  try {
    const email='gateway@example.com',password='contraseña de prueba segura';
    const registered=await call('register',{name:'Ana',email,password});assert.equal(registered.status,201);assert.equal(registered.body.role,'buyer');
    const login=await call('login',{email,password});assert.equal(login.status,200);
    assert.equal((await call('me',undefined,login.body.accessToken)).body.id,registered.body.id);
    const refresh=await call('refresh',{refreshToken:login.body.refreshToken});assert.equal(refresh.status,200);
    assert.equal((await call('logout',{refreshToken:refresh.body.refreshToken})).status,204);
    assert.equal((await call('me',undefined,refresh.body.accessToken)).status,401);
    for(let i=0;i<4;i++)assert.equal((await call('login',{email,password:'contraseña equivocada'})).status,401);
    assert.equal((await call('login',{email,password})).status,429);
    await identity.close();
    assert.equal((await call('me',undefined,refresh.body.accessToken)).status,503);
  }finally{await gateway.close();await identity.close();delete process.env.IDENTITY_HOST;delete process.env.IDENTITY_PORT;}
});

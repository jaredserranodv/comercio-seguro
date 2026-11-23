import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {generateKeyPairSync} from 'node:crypto';
import {request} from 'node:https';
import {createIdentityApp} from '../src/app';
import {Auth} from '../src/auth';
import {Tokens} from '../src/tokens';
import {Passwords} from '../src/passwords';
import {MemoryStore} from './memory-store';

test('API Identidad HTTPS: registro/login/me/logout, rechazo rol, body acotado, no-store y mTLS',async()=>{
  const directory=resolve('../../infra/tls/identity-generated');
  const file=(n:string)=>readFileSync(resolve(directory,n));
  const keys=generateKeyPairSync('rsa',{modulusLength:2048}),passwords=new Passwords();
  const auth=new Auth(new MemoryStore(),passwords,new Tokens(keys.privateKey,keys.publicKey),await passwords.hash('dummy-not-a-user'));
  const app=await createIdentityApp(auth,{key:file('identity-key.pem'),cert:file('identity.pem'),ca:file('client-ca.pem'),requestCert:true,rejectUnauthorized:true});
  await app.listen(0,'127.0.0.1');
  const port=app.getHttpServer().address().port;
  function call(action:string,body?:unknown,token?:string,withClient=true) {
    return new Promise<{status:number;body:any;cache:unknown}>((resolve,reject)=>{
      const req=request({hostname:'127.0.0.1',port,servername:'identity',path:`/auth/${action}`,method:action==='me'?'GET':'POST',ca:file('server-ca.pem'),...(withClient?{key:file('gateway-client-key.pem'),cert:file('gateway-client.pem')}:{}),headers:{'content-type':'application/json',...(token?{authorization:`Bearer ${token}`}:{})},agent:false},res=>{
        let text='';res.on('data',chunk=>text+=chunk);res.on('end',()=>resolve({status:res.statusCode!,body:text?JSON.parse(text):null,cache:res.headers['cache-control']}));
      });
      req.on('error',reject);req.end(body===undefined?undefined:JSON.stringify(body));
    });
  }
  try {
    const data={name:'Ana',email:'ana@example.com',password:'contraseña segura de pruebas'};
    assert.equal((await call('login','SECRET')).status,400);
    assert.equal((await call('register',{...data,role:'admin'})).status,400);
    assert.equal((await call('register',{...data,name:'a'.repeat(9000)})).status,413);
    const user=await call('register',data);assert.equal(user.status,201);assert.equal(user.cache,'no-store');
    const login=await call('login',{email:data.email,password:data.password});assert.equal(login.status,200);assert.equal(login.cache,'no-store');
    assert.equal((await call('me',undefined,login.body.accessToken)).body.id,user.body.id);
    await assert.rejects(call('me',undefined,login.body.accessToken,false));
    assert.equal((await call('logout',{refreshToken:login.body.refreshToken})).status,204);
    const denied=await call('me',undefined,login.body.accessToken);assert.equal(denied.status,401);assert.equal(denied.cache,'no-store');
  }finally{await app.close();}
});

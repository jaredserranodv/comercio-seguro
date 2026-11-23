import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createServer,request,RequestOptions} from 'node:https';
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {AuthLimits} from '../src/rate-limit';
import {IdentityClient} from '../src/identity-client';
import {createApp} from '../src/create-app';

test('límites de acceso combinan IP y correo normalizado y expiran',()=>{
  const limits=new AuthLimits();
  for(let i=0;i<5;i++)limits.check('login','ip',' ANA@EXAMPLE.COM ',1000);
  assert.throws(()=>limits.check('login','different','ana@example.com',1000),{status:429});
  for(let i=0;i<5;i++)limits.check('login','ip',`other${i}@example.com`,1000);
  assert.throws(()=>limits.check('login','ip','fresh@example.com',1000),{status:429});
  limits.check('login','ip','ana@example.com',61000);
  for(let i=0;i<5;i++)limits.check('register','another',null,1000);
  assert.throws(()=>limits.check('register','another',null,1000),{status:429});
});
test('proxy mTLS reenvía contrato, rechaza ruta arbitraria y cliente sin certificado',async()=>{
  const dir=resolve('../../infra/tls/identity-generated');
  const file=(name:string)=>readFileSync(resolve(dir,name));
  const server=createServer({key:file('identity-key.pem'),cert:file('identity.pem'),ca:file('client-ca.pem'),requestCert:true,rejectUnauthorized:true},(req,res)=>{
    assert.equal(req.url,'/auth/me');assert.equal(req.headers.authorization,'Bearer sample');
    assert.equal(req.headers['x-user-role'],undefined);
    res.writeHead(200,{'content-type':'application/json'});res.end('{"id":"buyer"}');
  });
  await new Promise<void>(r=>server.listen(0,'127.0.0.1',r));
  try {
    const options:RequestOptions={hostname:'127.0.0.1',port:(server.address() as {port:number}).port,servername:'identity',ca:file('server-ca.pem'),key:file('gateway-client-key.pem'),cert:file('gateway-client.pem')};
    assert.deepEqual(await new IdentityClient(options).call('me',undefined,'Bearer sample'),{status:200,body:{id:'buyer'}});
    await assert.rejects(new IdentityClient(options).call('../admin',{}));
    await assert.rejects(new IdentityClient({...options,key:undefined,cert:undefined}).call('me',undefined,'Bearer sample'));
    await assert.rejects(new IdentityClient({...options,servername:'wrong'}).call('me',undefined,'Bearer sample'));
  } finally { await new Promise<void>(r=>server.close(()=>r())); }
});
test('proxy aplica tiempo total de espera sin reintentos',async()=>{
  const dir=resolve('../../infra/tls/identity-generated'),file=(n:string)=>readFileSync(resolve(dir,n));
  let calls=0;
  const server=createServer({key:file('identity-key.pem'),cert:file('identity.pem')},()=>{calls++;});
  await new Promise<void>(r=>server.listen(0,'127.0.0.1',r));
  try {
    const client=new IdentityClient({hostname:'127.0.0.1',port:(server.address() as {port:number}).port,servername:'identity',ca:file('server-ca.pem')},100);
    await assert.rejects(client.call('login',{email:'ana@example.com'}),{status:504});
    assert.equal(calls,1);
  }finally{server.closeAllConnections();await new Promise<void>(r=>server.close(()=>r()));}
});
test('gateway no devuelve fragmentos de contraseña ante JSON inválido',async()=>{
  const app=await createApp();await app.listen(0,'127.0.0.1');
  try {
    const result=await new Promise<{status:number;body:string}>((resolve,reject)=>{
      const req=request({hostname:'127.0.0.1',port:app.getHttpServer().address().port,path:'/auth/login',method:'POST',ca:readFileSync('../../infra/tls/generated/ca.pem'),headers:{'content-type':'application/json'}},res=>{
        let body='';res.on('data',c=>body+=c);res.on('end',()=>resolve({status:res.statusCode!,body}));
      });req.on('error',reject);req.end('{"password":"SUPERSECRET" extra');
    });
    assert.equal(result.status,400);assert.equal(result.body.includes('SUPERSECRET'),false);
  }finally{await app.close();}
});

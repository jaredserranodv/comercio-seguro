import {test} from 'node:test';
import assert from 'node:assert/strict';
import https from 'node:https';
import http from 'node:http';
import {readFileSync} from 'node:fs';
import {createHandler} from '../server.mjs';
const tlsDir=new URL('../../infra/tls/generated/',import.meta.url);
const ca=readFileSync(new URL('ca.pem',tlsDir));
const listen=server=>new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
test('proxy restringido: HTTPS verificado, credenciales mínimas, CSP y rechazo de origen/ruta',async t=>{
 const seen=[];
 const upstream=https.createServer({key:readFileSync(new URL('server-key.pem',tlsDir)),cert:readFileSync(new URL('server.pem',tlsDir))},(req,res)=>{
  seen.push(req.headers);res.setHeader('Content-Type','application/json');res.setHeader('Set-Cookie','untrusted=1');res.end(JSON.stringify({balanceCents:200000}));
 });
 await listen(upstream);t.after(()=>upstream.close());
 const server=http.createServer(createHandler({upstream:`https://127.0.0.1:${upstream.address().port}`,ca,origin:'https://localhost:18448'}));
 await listen(server);t.after(()=>server.close());const base=`http://127.0.0.1:${server.address().port}`;
 const good=await fetch(base+'/api/bank/account',{headers:{Authorization:'Bearer test',Cookie:'secret=1','X-User-Id':'fake'}});
 assert.equal(good.status,200);assert.equal((await good.json()).balanceCents,200000);
 assert.equal(seen[0].authorization,'Bearer test');assert.equal(seen[0].cookie,undefined);assert.equal(seen[0]['x-user-id'],undefined);assert.equal(good.headers.get('set-cookie'),null);
 assert.equal((await fetch(base+'/api/payments')).status,404);
 assert.equal((await fetch(base+'/api/auth/login',{method:'POST',headers:{Origin:'https://evil.test','Content-Type':'application/json'},body:'{}'})).status,403);
 assert.equal((await fetch(base+'/api/auth/login',{method:'POST',headers:{Origin:'https://localhost:18448','Content-Type':'application/json'},body:'x'.repeat(9000)})).status,413);
 const page=await fetch(base+'/');assert.equal(page.status,200);assert.match(page.headers.get('content-security-policy'),/default-src 'none'/);assert.equal(page.headers.get('cache-control'),'no-store');
});

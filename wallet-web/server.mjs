import https from 'node:https';
import {readFile} from 'node:fs/promises';

const files=new Map([
 ['/', ['index.html','text/html; charset=utf-8']],
 ['/style.css',['style.css','text/css; charset=utf-8']],
 ['/app.mjs',['app.mjs','text/javascript; charset=utf-8']],
 ['/client.mjs',['client.mjs','text/javascript; charset=utf-8']],
 ['/demo-seguridad',['demo.html','text/html; charset=utf-8']],
 ['/demo.mjs',['demo.mjs','text/javascript; charset=utf-8']],
]);
const UUID='[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
const routes=[
 ['POST',/^\/auth\/login$/],['POST',/^\/auth\/refresh$/],['POST',/^\/auth\/logout$/],['POST',/^\/auth\/register$/],['POST',/^\/auth\/payment-authorization$/],['GET',/^\/auth\/me$/],
 ['GET',/^\/bank\/account$/],['GET',/^\/bank\/tickets$/],['POST',/^\/bank\/tickets$/],['POST',/^\/bank\/tickets\/verify-demo$/],
 ['POST',/^\/bank\/demo\/open$/],['GET',new RegExp(`^/bank/demo/status/${UUID}$`,'i')],
 ['GET',/^\/products$/],['GET',new RegExp(`^/products/${UUID}$`,'i')],
 ['POST',/^\/orders$/],['GET',/^\/orders$/],['GET',new RegExp(`^/orders/${UUID}$`,'i')],['POST',new RegExp(`^/orders/${UUID}/cancel$`,'i')],
 ['POST',/^\/payments$/],['GET',new RegExp(`^/payments/${UUID}$`,'i')],['GET',new RegExp(`^/payments/by-order/${UUID}$`,'i')],
 ['POST',/^\/payments\/demo\/seal$/],['POST',/^\/payments\/demo\/publish$/],
 ['POST',new RegExp(`^/payments/demo/republish/${UUID}$`,'i')],
];
const matchesRoute=(method,path)=>routes.some(([m,re])=>m===method&&re.test(path));
const paginated=new Set(['/bank/tickets','/orders']);
const security={
 'Cache-Control':'no-store',
 'Content-Security-Policy':"default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'",
 'X-Content-Type-Options':'nosniff', 'X-Frame-Options':'DENY',
 'Referrer-Policy':'no-referrer', 'Permissions-Policy':'camera=(), microphone=(), geolocation=()',
};
const json=(res,status,message)=>{res.writeHead(status,{'Content-Type':'application/json'});res.end(JSON.stringify({message}));};

export function createHandler({upstream,ca,origin,publicDir=new URL('./public/',import.meta.url)}) {
 const target=new URL(upstream);
 if(target.protocol!=='https:'||target.username||target.password)throw Error('Gateway HTTPS requerido');
 return async(req,res)=>{
  for(const [key,value] of Object.entries(security))res.setHeader(key,value);
  try {
   const url=new URL(req.url,'https://wallet.invalid');
   if(!url.pathname.startsWith('/api/')){
    const file=files.get(url.pathname);
    if(req.method!=='GET'||!file)return json(res,404,'Recurso no disponible');
    const data=await readFile(new URL(file[0],publicDir));
    res.writeHead(200,{'Content-Type':file[1]});res.end(data);return;
   }
   const path=url.pathname.slice(4);
   if(!matchesRoute(req.method,path))return json(res,404,'Ruta no disponible');
   if(req.headers['sec-fetch-site']==='cross-site'||(req.headers.origin&&req.headers.origin!==origin))return json(res,403,'Origen no permitido');
   if(req.method==='POST'&&req.headers.origin!==origin)return json(res,403,'Origen requerido');
   if(req.method==='POST'&&!/^application\/json(?:\s*;|$)/i.test(req.headers['content-type']??''))return json(res,415,'Se requiere JSON');
   if(url.search&&(req.method!=='GET'||!paginated.has(path)))return json(res,400,'Consulta inválida');
   const queryKeys=new Set();
   for(const [key,value] of url.searchParams){
    if(!['limit','offset'].includes(key)||queryKeys.has(key)||!/^\d{1,5}$/.test(value))return json(res,400,'Paginación inválida');
    queryKeys.add(key);
   }
   const chunks=[];let size=0;
   for await(const chunk of req){size+=chunk.length;if(size>8192){json(res,413,'Solicitud demasiado grande');return;}chunks.push(chunk);}
   const body=Buffer.concat(chunks);
   const headers={'Accept':'application/json'};
   if(req.method==='POST'){headers['Content-Type']='application/json';headers['Content-Length']=String(body.length);}
   for(const name of ['authorization','idempotency-key'])if(typeof req.headers[name]==='string')headers[name]=req.headers[name];
   await new Promise(resolve=>{
    let done=false;let timer;
    const finish=(status,data)=>{if(done)return;done=true;clearTimeout(timer);if(!res.destroyed){res.writeHead(status,{'Content-Type':'application/json'});res.end(data);}resolve();};
    const fail=()=>finish(502,JSON.stringify({message:'Gateway no disponible; conserva la operación para reintentar'}));
    const outgoing=https.request({hostname:target.hostname,port:target.port||443,servername:'localhost',ca,method:req.method,path:path+url.search,headers},incoming=>{
     const parts=[];let length=0;
     incoming.on('data',part=>{length+=part.length;if(length>262144){incoming.destroy();outgoing.destroy();fail();}else parts.push(part);});
     incoming.on('error',fail);
     incoming.on('end',()=>{
      const code=incoming.statusCode??502;
      if(![200,201,202,204,400,401,403,404,409,413,415,429,500,502,503,504].includes(code)){fail();return;}
      const data=Buffer.concat(parts);
      if(code!==204){try{JSON.parse(data.toString('utf8'));}catch{fail();return;}}
      finish(code,data);
     });
    });
    timer=setTimeout(()=>{outgoing.destroy();fail();},10000);
    outgoing.on('error',fail);outgoing.end(req.method==='POST'?body:undefined);
   });
  } catch {if(!res.headersSent&&!res.destroyed)json(res,500,'No se pudo atender la solicitud');}
 };
}

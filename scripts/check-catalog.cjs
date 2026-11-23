const {request}=require('node:https');
const {readFileSync}=require('node:fs');
const {resolve}=require('node:path');
const assert=require('node:assert/strict');
const ca=readFileSync(resolve(__dirname,'../infra/tls/generated/ca.pem'));
function get(path){return new Promise((resolve,reject)=>{
  const req=request({hostname:'127.0.0.1',port:18443,path,ca,agent:false},res=>{
    let text='';res.on('data',c=>text+=c);res.on('error',reject);res.on('end',()=>{clearTimeout(timer);try{resolve({status:res.statusCode,body:JSON.parse(text)});}catch(e){reject(e);}});
  });
  const timer=setTimeout(()=>req.destroy(new Error('Tiempo de espera agotado')),10000);
  req.on('error',e=>{clearTimeout(timer);reject(e);});req.end();
});}
(async()=>{
  const list=await get('/products?limit=2');assert.equal(list.status,200);assert.equal(list.body.limit,2);assert.ok(list.body.items.length>0);
  console.log('PASS catálogo público');
  const product=list.body.items[0],detail=await get(`/products/${product.id}`);assert.equal(detail.status,200);assert.deepEqual(detail.body,product);assert.ok(Number.isInteger(product.priceCents)&&product.priceCents%5000===0);assert.equal(product.currency,'MXN');
  console.log('PASS detalle y precios en centavos');
  assert.equal((await get('/products/00000000-0000-0000-0000-000000000000')).status,404);console.log('PASS producto inexistente');
  assert.equal((await get('/products?limit=51')).status,400);console.log('PASS validación de paginación');
})().catch(e=>{console.error('FAIL catálogo:',e.message);process.exitCode=1;});

// Generates isolated credentials and public/private key mounts. Never prints secrets.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const root=path.resolve(__dirname,'..'),destination=path.join(root,'infra/finance/generated');
if(fs.existsSync(destination)){console.log('Configuración financiera existente; no se sobrescribe.');process.exit(0);}
const stage=path.join(root,'infra/finance',`stage-${crypto.randomUUID()}`);fs.mkdirSync(stage,{recursive:true});
const services=['identity','store','payments','bank'],keys={};
for(const service of services){keys[service]={};for(const purpose of ['sign','encrypt',...(service==='identity'?['authorization']:[])])keys[service][purpose]=crypto.generateKeyPairSync('rsa',{modulusLength:3072,publicKeyEncoding:{type:'spki',format:'pem'},privateKeyEncoding:{type:'pkcs8',format:'pem'}});}
const users=[],permissions=[],topic_permissions=[];
for(const service of services){
 const runtime=path.join(stage,service);fs.mkdirSync(runtime,{recursive:true});
 for(const peer of services){const dir=path.join(runtime,peer);fs.mkdirSync(dir);for(const [purpose,pair]of Object.entries(keys[peer])){fs.writeFileSync(path.join(dir,`${purpose}-public.pem`),pair.publicKey);if(peer===service)fs.writeFileSync(path.join(dir,`${purpose}-private.pem`),pair.privateKey,{mode:0o600});}}
 const password=crypto.randomBytes(32).toString('hex'),salt=crypto.randomBytes(4),hash=Buffer.concat([salt,crypto.createHash('sha256').update(Buffer.concat([salt,Buffer.from(password)])).digest()]).toString('base64');
 users.push({name:service,password_hash:hash,hashing_algorithm:'rabbit_password_hashing_sha256',tags:[]});
 permissions.push({user:service,vhost:'comercio',configure:'^$',write:'^finance$',read:`^finance\\.${service}$`});
 const targets={identity:'store',store:'(identity|payments)',payments:'(store|bank)',bank:'payments'};
 topic_permissions.push({user:service,vhost:'comercio',exchange:'finance',write:`^${targets[service]}$`,read:`^${service}$`});
 fs.writeFileSync(path.join(stage,`${service}.env`),`AMQP_URL=amqps://${service}:${password}@rabbitmq:5671/comercio\nAMQP_CA_FILE=/run/rabbit-ca.pem\n`,{mode:0o600});
}
const definitions={users,vhosts:[{name:'comercio'}],permissions,topic_permissions,exchanges:[{name:'finance',vhost:'comercio',type:'topic',durable:true,auto_delete:false,internal:false,arguments:{}}],queues:services.map(service=>({name:`finance.${service}`,vhost:'comercio',durable:true,auto_delete:false,arguments:{}})),bindings:services.map(service=>({source:'finance',vhost:'comercio',destination:`finance.${service}`,destination_type:'queue',routing_key:service,arguments:{}}))};
fs.writeFileSync(path.join(stage,'definitions.json'),JSON.stringify(definitions,null,2));
fs.renameSync(stage,destination);console.log('Claves y credenciales financieras creadas; privados separados por servicio.');

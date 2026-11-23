import { RequestOptions, request } from 'node:https';
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {HttpException,ServiceUnavailableException,GatewayTimeoutException} from '@nestjs/common';
export class IdentityClient {
  constructor(private readonly options?:RequestOptions,private readonly timeout=5000) {}
  private configuration():RequestOptions {
    if(this.options)return this.options;
    const dir=process.env.IDENTITY_KEYS_DIR??resolve(__dirname,'../../../../infra/tls/identity-generated');
    const file=(name:string)=>readFileSync(resolve(dir,name));
    return {hostname:process.env.IDENTITY_HOST??'identity',port:Number(process.env.IDENTITY_PORT??18444),servername:'identity',ca:file('server-ca.pem'),key:file('gateway-client-key.pem'),cert:file('gateway-client.pem'),minVersion:'TLSv1.2'};
  }
  async call(action:string,body:unknown,authorization?:string):Promise<{status:number;body:unknown}> {
    if(!['register','login','refresh','logout','me','payment-authorization'].includes(action))throw new HttpException('Ruta inválida',400);
    let options:RequestOptions;
    try{options=this.configuration();}catch{throw new ServiceUnavailableException('Identidad no disponible');}
    return new Promise((resolve,reject)=>{
      const payload=action==='me'?undefined:JSON.stringify(body);
      const headers:Record<string,string>={'accept':'application/json'};
      if(payload){headers['content-type']='application/json';headers['content-length']=String(Buffer.byteLength(payload));}
      if(authorization)headers.authorization=authorization;
      const req=request({...options,path:`/auth/${action}`,method:action==='me'?'GET':'POST',headers,agent:false,rejectUnauthorized:true},res=>{
        let bytes=0;const chunks:Buffer[]=[];
        res.on('data',(chunk:Buffer)=>{bytes+=chunk.length;if(bytes>16384){req.destroy(new Error('Respuesta demasiado grande'));return;}chunks.push(chunk);});
        res.on('error',()=>{clearTimeout(timer);reject(new ServiceUnavailableException('Identidad no disponible'));});
        res.on('end',()=>{
          clearTimeout(timer);
          try {const status=res.statusCode??503;if(![200,201,204,400,401,404,409,413,429,503].includes(status))throw new Error('Respuesta inesperada');resolve({status,body:status===204?undefined:JSON.parse(Buffer.concat(chunks).toString('utf8'))});}
          catch{reject(new ServiceUnavailableException('Respuesta inválida de Identidad'));}
        });
      });
      const timer=setTimeout(()=>{reject(new GatewayTimeoutException('Identidad no respondió'));req.destroy();},this.timeout);
      req.on('error',()=>{clearTimeout(timer);reject(new ServiceUnavailableException('Identidad no disponible'));});
      req.end(payload);
    });
  }
}

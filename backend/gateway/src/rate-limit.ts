import {HttpException} from '@nestjs/common';
import {createHash} from 'node:crypto';
export class AuthLimits {
  private readonly counters=new Map<string,{count:number;until:number}>();
  check(action:string,ip:string,email:unknown,now=Date.now()):void {
    for(const [key,value] of this.counters)if(value.until<=now)this.counters.delete(key);
    this.take(`${action}:${ip}`,action==='register'||action==='payment-authorization'?5:action==='login'?10:action==='refresh'?30:60,now);
    if(action==='login'&&typeof email==='string')this.take(`email:${createHash('sha256').update(email.trim().toLowerCase()).digest('hex')}`,5,now);
  }
  private take(key:string,max:number,now:number) {
    const counter=this.counters.get(key);
    if(counter) {if(counter.count>=max)throw new HttpException('Demasiados intentos',429);counter.count++;}
    else {if(this.counters.size>=10000)throw new HttpException('Servicio ocupado',429);this.counters.set(key,{count:1,until:now+60000});}
  }
}

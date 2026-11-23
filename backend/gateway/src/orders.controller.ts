import {Controller,Post,Get,Param,Body,Req,Res,Inject,HttpException,UnauthorizedException} from '@nestjs/common';
import {StoreClient} from './store-client';
import {IdentityClient} from './identity-client';
import {AuthLimits} from './rate-limit';
@Controller('orders')
export class OrdersController {
 constructor(@Inject(StoreClient) private readonly store:StoreClient,@Inject(IdentityClient) private readonly identity:IdentityClient,@Inject(AuthLimits) private readonly limits:AuthLimits) {}
 private async forward(action:'create'|'get'|'cancel'|'list',id:string|undefined,body:unknown,req:any,res:any) {
  res.setHeader('Cache-Control','no-store');
  this.limits.check('orders',req.socket.remoteAddress??'unknown',undefined);
  const token=req.headers.authorization;
  if(typeof token!=='string'||token.length>4096||!token.startsWith('Bearer '))throw new UnauthorizedException();
  const session=await this.identity.call('me',undefined,token);
  if(session.status!==200)throw new HttpException(session.status===401?'Sesión inválida':'Identidad no disponible',session.status===401?401:503);
  const result=action==='list'
   ? await this.store.order(action,id,token,undefined,undefined,req.query)
   : await this.store.order(action,id,token,req.headers['idempotency-key'],body);
  return res.status(result.status).json(result.body);
 }
 @Post() create(@Body() body:unknown,@Req() req:any,@Res() res:any){return this.forward('create',undefined,body,req,res);}
 @Get() list(@Req() req:any,@Res() res:any){return this.forward('list',undefined,undefined,req,res);}
 @Get(':id') get(@Param('id') id:string,@Req() req:any,@Res() res:any){return this.forward('get',id,undefined,req,res);}
 @Post(':id/cancel') cancel(@Param('id') id:string,@Req() req:any,@Res() res:any){return this.forward('cancel',id,undefined,req,res);}
}

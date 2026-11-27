import {Controller,Post,Get,Param,Body,Req,Res,Inject,HttpException,UnauthorizedException} from '@nestjs/common';
import {PaymentsClient} from './payments-client';
import {IdentityClient} from './identity-client';
import {AuthLimits} from './rate-limit';
@Controller('payments')
export class PaymentsController {
 constructor(@Inject(PaymentsClient) private readonly store:PaymentsClient,@Inject(IdentityClient) private readonly identity:IdentityClient,@Inject(AuthLimits) private readonly limits:AuthLimits) {}
 private async forward(action:'create'|'get'|'cancel'|'forOrder'|'sealDemo'|'publishDemo'|'republishDemo',id:string|undefined,body:unknown,req:any,res:any) {
  res.setHeader('Cache-Control','no-store');
  this.limits.check('payments',req.socket.remoteAddress??'unknown',undefined);
  const token=req.headers.authorization;
  if(typeof token!=='string'||token.length>4096||!token.startsWith('Bearer '))throw new UnauthorizedException();
  const session=await this.identity.call('me',undefined,token);
  if(session.status!==200)throw new HttpException(session.status===401?'Sesión inválida':'Identidad no disponible',session.status===401?401:503);
  const result=await this.store.order(action,id,token,req.headers['idempotency-key'],body);
  return res.status(result.status).json(result.body);
 }
 @Post() create(@Body() body:unknown,@Req() req:any,@Res() res:any){return this.forward('create',undefined,body,req,res);}
 @Get(':id') get(@Param('id') id:string,@Req() req:any,@Res() res:any){return this.forward('get',id,undefined,req,res);}
 @Get('by-order/:orderId') forOrder(@Param('orderId') id:string,@Req() req:any,@Res() res:any){return this.forward('forOrder',id,undefined,req,res);}
 @Post(':id/cancel') cancel(@Param('id') id:string,@Req() req:any,@Res() res:any){return this.forward('cancel',id,undefined,req,res);}
 @Post('demo/seal') sealDemo(@Body() body:unknown,@Req() req:any,@Res() res:any){return this.forward('sealDemo',undefined,body,req,res);}
 @Post('demo/publish') publishDemo(@Body() body:unknown,@Req() req:any,@Res() res:any){return this.forward('publishDemo',undefined,body,req,res);}
 @Post('demo/republish/:id') republishDemo(@Param('id') id:string,@Req() req:any,@Res() res:any){return this.forward('republishDemo',id,undefined,req,res);}
}


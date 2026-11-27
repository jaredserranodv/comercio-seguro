import {Controller,Get,Post,Param,Query,Body,Req,Res,Inject,HttpException,UnauthorizedException} from '@nestjs/common';
import {BankClient} from './bank-client';
import {IdentityClient} from './identity-client';
import {AuthLimits} from './rate-limit';
@Controller('bank')
export class BankController {
 constructor(@Inject(BankClient) private readonly bank:BankClient,@Inject(IdentityClient) private readonly identity:IdentityClient,@Inject(AuthLimits) private readonly limits:AuthLimits){}
 private async forward(action:'account'|'issue'|'list'|'find'|'verifyDemo'|'openDemo'|'statusDemo',id:string|undefined,body:unknown,query:Record<string,unknown>,req:any,res:any){
  res.setHeader('Cache-Control','no-store');this.limits.check('bank',req.socket.remoteAddress??'unknown',undefined);
  const token=req.headers.authorization;if(typeof token!=='string'||token.length>4096||!token.startsWith('Bearer '))throw new UnauthorizedException();
  const session=await this.identity.call('me',undefined,token);if(session.status!==200)throw new HttpException(session.status===401?'Sesión inválida':'Identidad no disponible',session.status===401?401:503);
  const result=await this.bank.call(action,id,token,req.headers['idempotency-key'],body,query);return res.status(result.status).json(result.body);
 }
 @Get('account') account(@Req() req:any,@Res() res:any){return this.forward('account',undefined,undefined,{},req,res);}
 @Post('tickets') issue(@Body() body:unknown,@Req() req:any,@Res() res:any){return this.forward('issue',undefined,body,{},req,res);}
 @Get('tickets') list(@Query() query:Record<string,unknown>,@Req() req:any,@Res() res:any){return this.forward('list',undefined,undefined,query,req,res);}
 @Get('tickets/:id') find(@Param('id') id:string,@Req() req:any,@Res() res:any){return this.forward('find',id,undefined,{},req,res);}
 @Post('tickets/verify-demo') verifyDemo(@Body() body:unknown,@Req() req:any,@Res() res:any){return this.forward('verifyDemo',undefined,body,{},req,res);}
 @Post('demo/open') openDemo(@Body() body:unknown,@Req() req:any,@Res() res:any){return this.forward('openDemo',undefined,body,{},req,res);}
 @Get('demo/status/:id') statusDemo(@Param('id') id:string,@Req() req:any,@Res() res:any){return this.forward('statusDemo',id,undefined,{},req,res);}
}

import 'reflect-metadata';
import {Body,Controller,Get,Post,Headers,Param,Res,Inject,Module,Header} from '@nestjs/common';
import {NestFactory} from '@nestjs/core';
import {ServerOptions} from 'node:https';
import {Payments} from './repository';
import {BuyerToken} from './buyer-token';
import {uuid} from './validation';
@Controller('payments')
class PaymentsController {
 constructor(@Inject(Payments)private readonly payments:Payments,@Inject(BuyerToken)private readonly tokens:BuyerToken){}
 @Post() async create(@Headers('authorization') token:unknown,@Body() body:unknown,@Res() res:any){const result=await this.payments.create(await this.tokens.buyer(token),body);res.status(result.status).json(result.body);}
 @Get(':id') @Header('Cache-Control','no-store') async get(@Headers('authorization') token:unknown,@Param('id') id:string){return this.payments.get(await this.tokens.buyer(token),uuid(id));}
 @Get('by-order/:orderId') @Header('Cache-Control','no-store') async forOrder(@Headers('authorization') token:unknown,@Param('orderId') id:string){return this.payments.forOrder(await this.tokens.buyer(token),uuid(id));}
 @Post(':id/cancel') async cancel(@Headers('authorization') token:unknown,@Param('id') id:string,@Res() res:any){res.status(200).json(await this.payments.cancel(await this.tokens.buyer(token),uuid(id)));}
 @Post('demo/seal') async sealDemo(@Headers('authorization') token:unknown,@Body() body:unknown){await this.tokens.buyer(token);return this.payments.sealDemo((body as any)?.note);}
 @Post('demo/publish') async publishDemo(@Headers('authorization') token:unknown,@Body() body:unknown){await this.tokens.buyer(token);return this.payments.publishDemo((body as any)?.note);}
 @Post('demo/republish/:id') async republishDemo(@Headers('authorization') token:unknown,@Param('id') id:string){await this.tokens.buyer(token);return this.payments.republishDemo(uuid(id));}
}
export async function createPaymentsApp(payments:Payments,tokens:BuyerToken,tls:ServerOptions){
 @Module({controllers:[PaymentsController],providers:[{provide:Payments,useValue:payments},{provide:BuyerToken,useValue:tokens}]})class AppModule{}
 const app=await NestFactory.create(AppModule,{logger:false,bodyParser:false,httpsOptions:tls as any});const express=require('express');app.getHttpAdapter().getInstance().disable('x-powered-by');app.use((_req:any,res:any,next:()=>void)=>{res.setHeader('Cache-Control','no-store');next();});app.use(express.json({limit:'8kb',strict:true}));return app;
}

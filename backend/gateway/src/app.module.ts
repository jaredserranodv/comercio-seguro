import { Module } from '@nestjs/common';
import { HealthController } from './health.controller';
import {AuthController} from './auth.controller';
import {IdentityClient} from './identity-client';
import {AuthLimits} from './rate-limit';
import {ProductsController} from './products.controller';
import {StoreClient} from './store-client';
import {OrdersController} from './orders.controller';
import {BankController} from './bank.controller';
import {BankClient} from './bank-client';
import {PaymentsClient} from './payments-client';
import {PaymentsController} from './payments.controller';

@Module({ controllers: [HealthController,AuthController,ProductsController,OrdersController,BankController,PaymentsController],providers:[{provide:PaymentsClient,useFactory:()=>new PaymentsClient()},{provide:BankClient,useFactory:()=>new BankClient()},{provide:StoreClient,useFactory:()=>new StoreClient()},{provide:IdentityClient,useFactory:()=>new IdentityClient()},{provide:AuthLimits,useFactory:()=>new AuthLimits()}] })
export class AppModule {}

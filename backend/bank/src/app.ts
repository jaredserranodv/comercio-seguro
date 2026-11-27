import "reflect-metadata";
import {
  Controller,
  Get,
  Post,
  Headers,
  Param,
  Query,
  Body,
  Res,
  Inject,
  Module,
} from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { ServerOptions } from "node:https";
import { BankService } from "./service";
@Controller("bank")
class BankController {
  constructor(@Inject(BankService) private readonly service: BankService) {}
  @Get("account") account(@Headers("authorization") token: unknown) {
    return this.service.account(token);
  }
  @Post("tickets") async issue(
    @Headers("authorization") token: unknown,
    @Headers("idempotency-key") key: unknown,
    @Body() body: unknown,
    @Res() res: any,
  ) {
    const result = await this.service.issue(token, key, body);
    return res.status(result.status).json(result.body);
  }
  @Get("tickets") list(
    @Headers("authorization") token: unknown,
    @Query() query: Record<string, unknown>,
  ) {
    return this.service.list(token, query);
  }
  @Get("tickets/:id") find(
    @Headers("authorization") token: unknown,
    @Param("id") id: string,
  ) {
    return this.service.find(token, id);
  }
  @Post("tickets/verify-demo") async verifyDemo(
    @Headers("authorization") token: unknown,
    @Body() body: unknown,
    @Res() res: any,
  ) {
    const result = await this.service.verifyDemo(token, body);
    return res.status(result.accepted ? 200 : 409).json(result);
  }
  @Post("demo/open") async openDemo(
    @Headers("authorization") token: unknown,
    @Body() body: unknown,
    @Res() res: any,
  ) {
    const result = await this.service.openDemo(token, body);
    return res.status(result.accepted ? 200 : 409).json(result);
  }
  @Get("demo/status/:id") statusDemo(
    @Headers("authorization") token: unknown,
    @Param("id") id: string,
  ) {
    return this.service.statusDemo(token, id);
  }
}
export async function createBankApp(service: BankService, tls: ServerOptions) {
  @Module({
    controllers: [BankController],
    providers: [{ provide: BankService, useValue: service }],
  })
  class AppModule {}
  const app = await NestFactory.create(AppModule, {
    logger: false,
    bodyParser: false,
    httpsOptions: tls as any,
  });
  const express = require("express");
  app.getHttpAdapter().getInstance().disable("x-powered-by");
  app.use((_req: any, res: any, next: () => void) => {
    res.setHeader("Cache-Control", "no-store");
    next();
  });
  app.use(express.json({ limit: "8kb", strict: true }));
  return app;
}

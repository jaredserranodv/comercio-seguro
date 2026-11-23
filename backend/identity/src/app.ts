import "reflect-metadata";
import {
  Body,
  Controller,
  Get,
  Post,
  HttpCode,
  Module,
  Headers,
  Header,
  Inject,
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  Optional,
  ServiceUnavailableException,
} from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { ServerOptions } from "node:https";
import { PaymentAuthorization } from "./payment-authorization";
import { Auth } from "./auth";

@Controller("auth")
class AuthController {
  constructor(@Inject(Auth) private readonly auth: Auth,
    @Optional() @Inject(PaymentAuthorization) private readonly payments?: PaymentAuthorization) {}
  @Post("payment-authorization")
  @HttpCode(200)
  @Header("Cache-Control", "no-store")
  authorize(@Headers("authorization") header:string|undefined,@Body() body:unknown) {
    if(!this.payments) throw new ServiceUnavailableException();
    return this.payments.authorize(header,body);
  }
  @Post("register")
  @Header("Cache-Control", "no-store")
  register(@Body() body: unknown) {
    return this.auth.register(body);
  }
  @Post("login")
  @HttpCode(200)
  @Header("Cache-Control", "no-store")
  login(@Body() body: unknown) {
    return this.auth.login(body);
  }
  @Post("refresh")
  @HttpCode(200)
  @Header("Cache-Control", "no-store")
  refresh(@Body() body: unknown) {
    return this.auth.refresh(body);
  }
  @Post("logout")
  @HttpCode(204)
  @Header("Cache-Control", "no-store")
  logout(@Body() body: unknown) {
    return this.auth.logout(body);
  }
  @Get("me")
  @Header("Cache-Control", "no-store")
  me(@Headers("authorization") header: string | undefined) {
    return this.auth.me(header);
  }
}
@Catch()
class SafeErrors implements ExceptionFilter {
  catch(error: unknown, host: ArgumentsHost) {
    const response = host.switchToHttp().getResponse();
    const status =
      error instanceof HttpException
        ? error.getStatus()
        : (error as { type?: string })?.type === "entity.too.large"
          ? 413
          : 503;
    response.setHeader("Cache-Control", "no-store");
    response
      .status(status)
      .json({
        statusCode: status,
        message:
          status === 503
            ? "Servicio no disponible"
            : status === 401
              ? "Credenciales o sesión inválidas"
              : "Solicitud rechazada",
      });
  }
}
export async function createIdentityApp(
  auth: Auth,
  httpsOptions: ServerOptions,
  payments?: PaymentAuthorization,
) {
  @Module({
    controllers: [AuthController],
    providers: [{ provide: Auth, useValue: auth }, ...(payments ? [{provide: PaymentAuthorization,useValue:payments}] : [])],
  })
  class IdentityModule {}
  const app = await NestFactory.create(IdentityModule, {
    logger: false,
    bodyParser: false,
    httpsOptions: httpsOptions as any,
  });
  // Nest's own Express adapter provides body parsing without logging payloads.
  app.getHttpAdapter().getInstance().disable("x-powered-by");
  const express = require("express");
  app.use(express.json({ limit: "8kb", strict: true }));
  app.useGlobalFilters(new SafeErrors());
  return app;
}

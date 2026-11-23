import "reflect-metadata";
import {
  Module,
  Controller,
  Get,
  Query,
  Param,
  Inject,
  Header,
} from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { ServerOptions } from "node:https";
import { Catalog, CatalogRepository } from "./catalog";
import { OrderService } from "./order-service";
import { OrdersController } from "./orders.controller";
@Controller("products")
class ProductsController {
  constructor(@Inject(Catalog) private readonly catalog: Catalog) {}
  @Get()
  @Header("Cache-Control", "no-store")
  list(@Query() query: Record<string, unknown>) {
    return this.catalog.list(query);
  }
  @Get(":id")
  @Header("Cache-Control", "no-store")
  detail(@Param("id") id: string) {
    return this.catalog.detail(id);
  }
}
export async function createStoreApp(
  repository: CatalogRepository,
  tls: ServerOptions,
  orders?: OrderService,
) {
  @Module({
    controllers: [ProductsController, ...(orders ? [OrdersController] : [])],
    providers: [
      { provide: Catalog, useValue: new Catalog(repository) },
      ...(orders ? [{ provide: OrderService, useValue: orders }] : []),
    ],
  })
  class AppModule {}
  const app = await NestFactory.create(AppModule, {
    logger: false,
    bodyParser: false,
    httpsOptions: tls as any,
  });
  app.getHttpAdapter().getInstance().disable("x-powered-by");
  const express = require("express");
  app.use((req: any, res: any, next: () => void) => {
    if (req.path.startsWith("/orders"))
      res.setHeader("Cache-Control", "no-store");
    next();
  });
  app.use(express.json({ limit: "8kb", strict: true }));
  return app;
}

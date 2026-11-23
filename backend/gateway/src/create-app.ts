import "reflect-metadata";
import { NestFactory } from "@nestjs/core";
import { AppModule } from "./app.module";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { ServerOptions } from "node:https";

export async function createApp() {
  const directory =
    process.env.TLS_DIR ??
    resolve(__dirname, "../../../../infra/tls/generated");
  const httpsOptions = {
    key: readFileSync(resolve(directory, "server-key.pem")),
    cert: readFileSync(resolve(directory, "server.pem")),
    minVersion: "TLSv1.2",
  } satisfies ServerOptions;
  const app=await NestFactory.create(AppModule, {
    logger: false,
    bodyParser:false,
    httpsOptions,
  });
  const express=require('express');
  app.getHttpAdapter().getInstance().disable('x-powered-by');
  app.use((req:any,res:any,next:()=>void)=>{if(req.path.startsWith('/auth')||req.path.startsWith('/orders')||req.path.startsWith('/bank')||req.path.startsWith('/payments'))res.setHeader('Cache-Control','no-store');next();});
  app.use(express.json({limit:'8kb',strict:true}));
  return app;
}


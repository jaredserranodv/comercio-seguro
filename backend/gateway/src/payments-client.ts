import { request } from "node:https";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  BadRequestException,
  GatewayTimeoutException,
  ServiceUnavailableException,
} from "@nestjs/common";

export class PaymentsClient {
  async order(
    action: "create" | "get" | "cancel" | "forOrder" | "sealDemo" | "publishDemo" | "republishDemo",
    id: string | undefined,
    authorization: string,
    key?: string,
    body?: unknown,
  ): Promise<{ status: number; body: unknown }> {
    const needsId = !["create", "sealDemo", "publishDemo"].includes(action);
    if (
      needsId &&
      (!id ||
        !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
          id,
        ))
    )
      throw new BadRequestException("Identificador inválido");
    const path = action === 'forOrder' ? `/payments/by-order/${id}` :
      action === 'sealDemo' ? '/payments/demo/seal' :
      action === 'publishDemo' ? '/payments/demo/publish' :
      action === 'republishDemo' ? `/payments/demo/republish/${id}` :
      action === "create"
        ? "/payments"
        : `/payments/${id}${action === "cancel" ? "/cancel" : ""}`;
    return this.send(
      path,
      ["get", "forOrder"].includes(action) ? "GET" : "POST",
      authorization,
      key,
      body,
    );
  }
  private async send(
    path: string,
    method: string,
    authorization?: string,
    idempotencyKey?: string,
    body?: unknown,
  ): Promise<{ status: number; body: unknown }> {
    const payload = body === undefined ? undefined : JSON.stringify(body);
    const headers: Record<string, string> = { accept: "application/json" };
    if (authorization) headers.authorization = authorization;
    if (idempotencyKey) headers["idempotency-key"] = idempotencyKey;
    if (payload) {
      headers["content-type"] = "application/json";
      headers["content-length"] = String(Buffer.byteLength(payload));
    }
    const dir =
      process.env.PAYMENTS_KEYS_DIR ??
      resolve(__dirname, "../../../../infra/tls/payments-generated");
    let ca: Buffer, key: Buffer, cert: Buffer;
    try {
      ca = readFileSync(resolve(dir, "server-ca.pem"));
      key = readFileSync(resolve(dir, "gateway-client-key.pem"));
      cert = readFileSync(resolve(dir, "gateway-client.pem"));
    } catch {
      throw new ServiceUnavailableException("Pagos no disponible");
    }
    return new Promise((resolve, reject) => {
      const req = request(
        {
          hostname: process.env.PAYMENTS_HOST ?? "payments",
          port: Number(process.env.PAYMENTS_PORT ?? 18447),
          servername: "payments",
          ca,
          key,
          cert,
          minVersion: "TLSv1.2",
          rejectUnauthorized: true,
          method,
          path,
          agent: false,
          headers,
        },
        (res) => {
          const chunks: Buffer[] = [];
          let size = 0;
          res.on("data", (chunk: Buffer) => {
            size += chunk.length;
            if (size > 262144) {
              req.destroy(new Error("Respuesta excesiva"));
              return;
            }
            chunks.push(chunk);
          });
          res.on("error", () => {
            clearTimeout(timer);
            reject(new ServiceUnavailableException("Pagos no disponible"));
          });
          res.on("end", () => {
            clearTimeout(timer);
            try {
              const status = res.statusCode ?? 503;
              if (
                ![200, 201, 202, 400, 401, 404, 409, 413, 429, 503].includes(status)
              )
                throw new Error("Respuesta inválida");
              resolve({
                status,
                body: JSON.parse(Buffer.concat(chunks).toString("utf8")),
              });
            } catch {
              reject(
                new ServiceUnavailableException("Respuesta inválida de Pagos"),
              );
            }
          });
        },
      );
      const timer = setTimeout(() => {
        reject(new GatewayTimeoutException("Pagos no respondió"));
        req.destroy();
      }, 5000);
      req.on("error", () => {
        clearTimeout(timer);
        reject(new ServiceUnavailableException("Pagos no disponible"));
      });
      req.end(payload);
    });
  }
}


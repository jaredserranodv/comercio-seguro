import { request } from "node:https";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  BadRequestException,
  GatewayTimeoutException,
  ServiceUnavailableException,
} from "@nestjs/common";

export class StoreClient {
  async call(
    id?: string,
    query: Record<string, unknown> = {},
  ): Promise<{ status: number; body: unknown }> {
    if (
      id !== undefined &&
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
        id,
      )
    )
      throw new BadRequestException("Identificador inválido");
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries(query)) {
      if (
        !["limit", "offset"].includes(key) ||
        typeof value !== "string" ||
        !/^\d{1,5}$/.test(value)
      )
        throw new BadRequestException("Parámetros inválidos");
      params.set(key, value);
    }
    if (id && params.size)
      throw new BadRequestException("Parámetros inválidos");
    const path = id ? `/products/${id.toLowerCase()}` : `/products?${params}`;
    return this.send(path, "GET");
  }
  async order(
    action: "create" | "get" | "cancel" | "list",
    id: string | undefined,
    authorization: string,
    key?: string,
    body?: unknown,
    query: Record<string,unknown> = {},
  ): Promise<{ status: number; body: unknown }> {
    if (
      action !== "create" && action !== "list" &&
      (!id ||
        !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
          id,
        ))
    )
      throw new BadRequestException("Identificador inválido");
    const params = new URLSearchParams();
    for (const [key,value] of Object.entries(query)) {
      if (!['limit','offset'].includes(key) || typeof value !== 'string' || !/^\d{1,5}$/.test(value)) throw new BadRequestException('Paginación inválida');
      params.set(key,value);
    }
    const path = action === 'list' ? `/orders?${params}` :
      action === "create"
        ? "/orders"
        : `/orders/${id}${action === "cancel" ? "/cancel" : ""}`;
    return this.send(
      path,
      action === "get" || action === 'list' ? "GET" : "POST",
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
      process.env.STORE_KEYS_DIR ??
      resolve(__dirname, "../../../../infra/tls/store-generated");
    let ca: Buffer, key: Buffer, cert: Buffer;
    try {
      ca = readFileSync(resolve(dir, "server-ca.pem"));
      key = readFileSync(resolve(dir, "gateway-client-key.pem"));
      cert = readFileSync(resolve(dir, "gateway-client.pem"));
    } catch {
      throw new ServiceUnavailableException("Tienda no disponible");
    }
    return new Promise((resolve, reject) => {
      const req = request(
        {
          hostname: process.env.STORE_HOST ?? "store",
          port: Number(process.env.STORE_PORT ?? 18445),
          servername: "store",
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
            reject(new ServiceUnavailableException("Tienda no disponible"));
          });
          res.on("end", () => {
            clearTimeout(timer);
            try {
              const status = res.statusCode ?? 503;
              if (
                ![200, 201, 400, 401, 404, 409, 413, 429, 503].includes(status)
              )
                throw new Error("Respuesta inválida");
              resolve({
                status,
                body: JSON.parse(Buffer.concat(chunks).toString("utf8")),
              });
            } catch {
              reject(
                new ServiceUnavailableException("Respuesta inválida de Tienda"),
              );
            }
          });
        },
      );
      const timer = setTimeout(() => {
        reject(new GatewayTimeoutException("Tienda no respondió"));
        req.destroy();
      }, 5000);
      req.on("error", () => {
        clearTimeout(timer);
        reject(new ServiceUnavailableException("Tienda no disponible"));
      });
      req.end(payload);
    });
  }
}

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { request } from "node:https";
import { createStoreApp } from "../src/app";
import { Product } from "../src/catalog";
test("Tienda mTLS: rutas públicas, paginación y rechazo de cliente sin certificado", async () => {
  const file = (n: string) =>
    readFileSync(resolve("../../infra/tls/store-generated", n));
  const product: Product = {
    id: "11111111-1111-4111-8111-111111111111",
    name: "Teclado",
    description: "Ejemplo",
    priceCents: 50000,
    currency: "MXN",
    stock: 10,
  };
  const app = await createStoreApp(
    {
      list: async () => [product],
      find: async (id) => (id === product.id ? product : null),
    },
    {
      key: file("store-key.pem"),
      cert: file("store.pem"),
      ca: file("client-ca.pem"),
      requestCert: true,
      rejectUnauthorized: true,
    },
  );
  await app.listen(0, "127.0.0.1");
  const call = (path: string, client = true) =>
    new Promise<{ status: number; body: any }>((resolve, reject) => {
      const req = request(
        {
          hostname: "127.0.0.1",
          port: app.getHttpServer().address().port,
          servername: "store",
          ca: file("server-ca.pem"),
          ...(client
            ? {
                key: file("gateway-client-key.pem"),
                cert: file("gateway-client.pem"),
              }
            : {}),
          path,
          agent: false,
        },
        (res) => {
          let body = "";
          res.on("data", (c) => (body += c));
          res.on("end", () =>
            resolve({ status: res.statusCode!, body: JSON.parse(body) }),
          );
        },
      );
      req.on("error", reject);
      req.end();
    });
  try {
    const list = await call("/products");
    assert.equal(list.status, 200);
    assert.equal(list.body.items[0].priceCents, 50000);
    assert.deepEqual((await call(`/products/${product.id}`)).body, product);
    assert.equal(
      (await call("/products/22222222-2222-4222-8222-222222222222")).status,
      404,
    );
    assert.equal((await call("/products?limit=51")).status, 400);
    await assert.rejects(call("/products", false));
  } finally {
    await app.close();
  }
});

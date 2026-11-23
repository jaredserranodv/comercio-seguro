import { test } from "node:test";
import assert from "node:assert/strict";
import { generateKeyPairSync, randomUUID } from "node:crypto";
import { resolve } from "node:path";
import { StoreFinance } from "../src/finance";
const finance = require(resolve(__dirname, "../../../finance"));
// Models SQL rows; transaction isolation is covered by the separate MySQL suite.
function fixture() {
  const keys = generateKeyPairSync("rsa", { modulusLength: 3072 });
  const now = Date.now();
  const payload = {
    version: 1,
    issuer: "identity",
    audience: "bank",
    paymentId: randomUUID(),
    orderId: randomUUID(),
    ownerId: randomUUID(),
    merchant: "comercio",
    currency: "MXN",
    totalCents: 100,
    ticketIds: [randomUUID()],
    issuedAt: now,
    expiresAt: now + 120000,
    jti: randomUUID(),
  };
  const authorization = finance.signAuthorization(payload, keys.privateKey);
  const order: any = {
    id: payload.orderId,
    buyer_id: payload.ownerId,
    total_cents: 100,
    status: "RESERVED",
    expires_at: now + 240000,
    payment_id: null,
  };
  let operation: any;
  let stock = 0;
  const results: any[] = [];
  const db: any = {
    query: async (sql: string, p: any[]) => {
      if (sql.startsWith("SELECT CAST")) return [[{ now_ms: Date.now() }]];
      if (sql.startsWith("INSERT INTO finance_outbox")) {
        results.push(JSON.parse(p[1]));
        return [{}];
      }
      throw new Error(sql);
    },
    execute: async (sql: string, p: any[]) => {
      if (sql.startsWith("INSERT INTO order_payments")) {
        operation ??= {
          payment_id: p[0],
          order_id: p[1],
          intent_hash: p[2],
          state: "NEW",
        };
        return [{}];
      }
      if (sql.startsWith("SELECT * FROM order_payments")) return [[operation]];
      if (sql.startsWith("SELECT * FROM orders")) return [[order]];
      if (sql.startsWith("UPDATE order_payments")) {
        operation.state = sql.match(/state='([^']+)'/)![1];
        return [{}];
      }
      if (sql.startsWith("UPDATE orders")) {
        order.status = sql.match(/status='([^']+)'/)![1];
        if (sql.includes("payment_id=?")) order.payment_id = p[0];
        return [{}];
      }
      if (sql.startsWith("SELECT product_id"))
        return [[{ product_id: randomUUID(), quantity: 2 }]];
      if (sql.startsWith("UPDATE products")) {
        stock += p[0];
        return [{}];
      }
      throw new Error(sql);
    },
  };
  const codec = {
    seal: (to: string, type: string, body: any) => ({
      header: { id: randomUUID() },
      type,
      body,
    }),
  };
  const service = new StoreFinance(keys.publicKey, codec);
  return {
    order,
    payload,
    authorization,
    results,
    get stock() {
      return stock;
    },
    send: async (type: string, outcome?: string) =>
      service.handler(db, {
        header: { from: "payments", type, correlationId: randomUUID() },
        body: { authorization, ...(outcome ? { outcome } : {}) },
      }),
  };
}
test("admission holds stock past expiry and paid replay never releases it", async () => {
  const f = fixture();
  await f.send("OrderAdmit");
  assert.equal(f.order.status, "PAYMENT_PENDING");
  assert.equal(f.results.at(-1).body.accepted, true);
  f.order.expires_at = 0;
  await f.send("OrderAdmit");
  assert.equal(f.results.at(-1).body.accepted, true);
  await f.send("OrderFinalize", "PAID");
  await f.send("OrderFinalize", "PAID");
  assert.equal(f.order.status, "PAID");
  assert.equal(f.stock, 0);
  await f.send("OrderFinalize", "CANCELLED");
  assert.equal(f.results.at(-1).body.applied, false);
  assert.equal(f.stock, 0);
});
test("early cancel restores once and tombstone blocks late admission", async () => {
  const f = fixture();
  await f.send("OrderFinalize", "CANCELLED");
  await f.send("OrderFinalize", "CANCELLED");
  assert.equal(f.stock, 2);
  await f.send("OrderAdmit");
  assert.equal(f.results.at(-1).body.accepted, false);
  assert.equal(f.order.status, "CANCELLED");
});
test("wrong owner and expired reservation cannot be admitted", async () => {
  const f = fixture();
  f.order.buyer_id = randomUUID();
  await f.send("OrderAdmit");
  assert.equal(f.results.at(-1).body.accepted, false);
  assert.equal(f.stock, 0);
  const g = fixture();
  g.order.expires_at = 0;
  await g.send("OrderAdmit");
  assert.equal(g.results.at(-1).body.accepted, false);
});

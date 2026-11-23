import { test } from "node:test";
import assert from "node:assert/strict";
import { generateKeyPairSync, randomUUID } from "node:crypto";
import { orderInput } from "../src/orders-contract";
import { BuyerToken } from "../src/buyer-token";
test("pedido normaliza orden, conserva hash y rechaza precios/cantidades falsas", () => {
  const a = randomUUID(),
    b = randomUUID(),
    key = randomUUID(),
    items = [
      { productId: a, quantity: 1 },
      { productId: b, quantity: 2 },
    ];
  const one = orderInput({ items }, key),
    two = orderInput({ items: [...items].reverse() }, key.toUpperCase());
  assert.equal(one.key, key);
  assert.match(one.hash, /^[a-f0-9]{64}$/);
  assert.equal(one.hash, two.hash);
  assert.notEqual(
    one.hash,
    orderInput({ items: [{ productId: a, quantity: 3 }] }, key).hash,
  );
  for (const body of [
    null,
    {},
    { items: [] },
    { items: [{ productId: a, quantity: 0 }] },
    { items: [{ productId: a, quantity: 11 }] },
    { items: [{ productId: a, quantity: 1.5 }] },
    { items: [{ productId: a, quantity: 1, price: 1 }] },
    { items: [items[0], items[0]] },
    { items, buyer: "other" },
    {
      items: Array.from({ length: 21 }, () => ({
        productId: randomUUID(),
        quantity: 1,
      })),
    },
  ])
    assert.throws(() => orderInput(body, key), { status: 400 });
  assert.throws(() => orderInput({ items }, "bad"), { status: 400 });
});
test("Tienda obtiene comprador de JWT firmado, nunca del cuerpo o headers externos", async () => {
  const { SignJWT } = await import("jose");
  const keys = generateKeyPairSync("rsa", { modulusLength: 2048 }),
    buyer = randomUUID(),
    verifier = new BuyerToken(keys.publicKey);
  const sign = (issuer = "comercio-identity", exp = "15m", role = "buyer") =>
    new SignJWT({ sid: randomUUID(), role })
      .setSubject(buyer)
      .setJti(randomUUID())
      .setIssuedAt()
      .setIssuer(issuer)
      .setAudience("comercio-api")
      .setExpirationTime(exp)
      .setProtectedHeader({ alg: "RS256" })
      .sign(keys.privateKey);
  assert.equal(await verifier.buyer(`Bearer ${await sign()}`), buyer);
  for (const header of [
    undefined,
    "Bearer broken",
    `Bearer ${await sign("wrong")}`,
    `Bearer ${await sign("comercio-identity", "-1s")}`,
    `Bearer ${await sign("comercio-identity", "15m", "admin")}`,
  ])
    await assert.rejects(verifier.buyer(header), { status: 401 });
});

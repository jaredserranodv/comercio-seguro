const { test } = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const f = require("../");
const pair = crypto.generateKeyPairSync("rsa", { modulusLength: 3072 });
const now = Date.now();
const payload = {
  version: 1,
  issuer: "identity",
  audience: "bank",
  paymentId: crypto.randomUUID(),
  orderId: crypto.randomUUID(),
  ownerId: crypto.randomUUID(),
  merchant: "comercio",
  currency: "MXN",
  totalCents: 100,
  ticketIds: [crypto.randomUUID()],
  issuedAt: now,
  expiresAt: now + 120000,
  jti: crypto.randomUUID(),
};
test("canonical and immutable intent exclude authorization renewal metadata", () => {
  assert.equal(
    f.canonical({ z: 1, a: { b: 2, a: 1 } }),
    '{"a":{"a":1,"b":2},"z":1}',
  );
  assert.equal(
    f.intentHash(payload),
    f.intentHash({ ...payload, jti: crypto.randomUUID() }),
  );
});
test("authorization signature, expiration and exact fields enforced", () => {
  const a = f.signAuthorization(payload, pair.privateKey);
  assert.deepEqual(
    f.validateAuthorization(a, pair.publicKey, { now }),
    payload,
  );
  assert.throws(() =>
    f.validateAuthorization(a, pair.publicKey, { now: now + 120001 }),
  );
  assert.deepEqual(
    f.validateAuthorization(a, pair.publicKey, {
      now: now + 120001,
      allowExpired: true,
    }),
    payload,
  );
  for (const patch of [
    { totalCents: 0 },
    { totalCents: 1.5 },
    { ticketIds: [] },
    { ticketIds: [payload.ticketIds[0], payload.ticketIds[0]] },
    { merchant: "other" },
    { ownerId: "bad" },
    { extra: true },
  ])
    assert.throws(() =>
      f.validateAuthorization(
        f.signAuthorization({ ...payload, ...patch }, pair.privateKey),
        pair.publicKey,
        { now },
      ),
    );
  assert.throws(() =>
    f.validateAuthorization(
      { ...a, payload: { ...payload, totalCents: 200 } },
      pair.publicKey,
      { now },
    ),
  );
});
test("encrypted messages authenticate routing and reject unauthorized sender", () => {
  const h = {
    version: 1,
    id: crypto.randomUUID(),
    from: "payments",
    to: "bank",
    type: "Redeem",
    correlationId: crypto.randomUUID(),
    issuedAt: now,
    kid: "payments-sign-v1",
  };
  const e = f.seal(
    h,
    { authorization: "test" },
    pair.privateKey,
    pair.publicKey,
  );
  assert.deepEqual(f.open(e, pair.publicKey, pair.privateKey, "bank").body, {
    authorization: "test",
  });
  assert.throws(() =>
    f.open(
      { ...e, header: { ...h, to: "store" } },
      pair.publicKey,
      pair.privateKey,
      "bank",
    ),
  );
  assert.throws(() =>
    f.seal({ ...h, from: "identity" }, {}, pair.privateKey, pair.publicKey),
  );
  assert.throws(() =>
    f.open(
      { ...e, ciphertext: e.ciphertext.slice(3) },
      pair.publicKey,
      pair.privateKey,
      "bank",
    ),
  );
});

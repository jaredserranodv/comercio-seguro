const { test } = require("node:test");
const assert = require("node:assert/strict");
const f = require("../");
test("bus refuses plaintext AMQP and provides lifecycle", async () => {
  const bus = f.createBus({
    pool: {},
    service: "bank",
    codec: { service: "bank" },
    handler: async () => {},
    url: "amqp://localhost",
  });
  await assert.rejects(bus.start(), /amqps/);
  await bus.stop();
});
test("enqueue persists envelope and reply preserves correlation", async () => {
  const rows = [];
  const db = { query: async (sql, args) => rows.push({ sql, args }) };
  const codec = {
    seal: (to, type, body, correlationId) => ({
      header: { id: "id", to, type, correlationId },
      body,
    }),
  };
  await f.reply(
    db,
    codec,
    { header: { from: "identity", correlationId: "correlation" } },
    { ok: true },
  );
  const e = JSON.parse(rows[0].args[1]);
  assert.equal(e.header.correlationId, "correlation");
  assert.equal(e.header.type, "Reply");
  assert.equal(rows[0].args[2], "identity");
});
test("delivery commits handler and inbox before ack; duplicate skips handler", async () => {
  const { EventEmitter } = require("node:events");
  const amqp = require("amqplib");
  const original = amqp.connect;
  const events = [];
  let deliver;
  let duplicate = false;
  const ch = Object.assign(new EventEmitter(), {
    prefetch: async () => {},
    consume: async (q, callback) => {
      deliver = callback;
    },
    ack: () => events.push("ack"),
    reject: () => events.push("reject"),
    nack: () => events.push("nack"),
  });
  const pub = new EventEmitter();
  const conn = Object.assign(new EventEmitter(), {
    createChannel: async () => ch,
    createConfirmChannel: async () => pub,
    close: async () => conn.emit("close"),
  });
  amqp.connect = async () => conn;
  const db = {
    beginTransaction: async () => events.push("begin"),
    query: async () => {
      events.push("inbox");
      if (duplicate)
        throw Object.assign(new Error("duplicate"), { code: "ER_DUP_ENTRY" });
    },
    commit: async () => events.push("commit"),
    rollback: async () => events.push("rollback"),
    release: () => events.push("release"),
  };
  const bus = f.createBus({
    pool: { getConnection: async () => db, query: async () => [[]] },
    service: "bank",
    codec: {
      service: "bank",
      open: () => ({ header: { id: "id", type: "Redeem" }, body: {} }),
    },
    handler: async () => events.push("handler"),
    amqpUrl: "amqps://localhost",
  });
  try {
    await bus.start();
    await new Promise((r) => setImmediate(r));
    deliver({ content: Buffer.from("{}") });
    await new Promise((r) => setImmediate(r));
    assert.deepEqual(events, [
      "begin",
      "inbox",
      "handler",
      "commit",
      "ack",
      "release",
    ]);
    events.length = 0;
    duplicate = true;
    deliver({ content: Buffer.from("{}") });
    await new Promise((r) => setImmediate(r));
    assert.deepEqual(events, ["begin", "inbox", "commit", "ack", "release"]);
  } finally {
    await bus.stop();
    amqp.connect = original;
  }
});

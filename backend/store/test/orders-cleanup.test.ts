import { test } from "node:test";
import assert from "node:assert/strict";
import { MysqlOrders } from "../src/mysql-orders";
test("crear no depende de barrer reservas ajenas bloqueadas", async () => {
  const repo = new MysqlOrders({
    getConnection: async () => {
      throw new Error("database unavailable");
    },
  } as any);
  let sweeps = 0;
  repo.expireBatch = async () => {
    sweeps++;
    throw new Error("locked unrelated order");
  };
  await assert.rejects(() => repo.create("buyer", "key", "hash", []));
  assert.equal(sweeps, 0);
});

import { test } from "node:test";
import assert from "node:assert/strict";
import { Pool, PoolConnection } from "mysql2/promise";
import { boundedQuery } from "../src/bounded-query";
test("consulta bloqueada termina y destruye la conexión", async () => {
  let destroyed = 0;
  const connection = {
    destroy: () => {
      destroyed++;
    },
    release: () => {},
  } as unknown as PoolConnection;
  const pool = { getConnection: async () => connection } as unknown as Pool;
  const result = await Promise.race([
    boundedQuery(pool, () => new Promise(() => {}), 20).then(
      () => "success",
      () => "rejected",
    ),
    new Promise((r) => setTimeout(() => r("still waiting"), 100)),
  ]);
  assert.equal(result, "rejected");
  assert.equal(destroyed, 1);
});
test("adquisición tardía devuelve la conexión al pool sin ejecutar consulta", async () => {
  let released = 0,
    queried = false;
  const connection = {
    release: () => {
      released++;
    },
    destroy: () => {},
  } as unknown as PoolConnection;
  const pool = {
    getConnection: () =>
      new Promise((r) => setTimeout(() => r(connection), 60)),
  } as unknown as Pool;
  const result = await boundedQuery(
    pool,
    async () => {
      queried = true;
    },
    10,
  ).then(
    () => "success",
    () => "rejected",
  );
  await new Promise((r) => setTimeout(r, 80));
  assert.equal(result, "rejected");
  assert.equal(queried, false);
  assert.equal(released, 1);
});

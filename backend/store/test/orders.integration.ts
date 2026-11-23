import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { database } from "../src/database";
import { migrate } from "../src/migrate";
import { MysqlOrders } from "../src/mysql-orders";
import { orderInput } from "../src/orders-contract";
test("MySQL pedidos: última unidad, atomicidad, idempotencia, propiedad y liberación única", async () => {
  assert.equal(process.env.DB_NAME, "store_test");
  await migrate();
  const pool = database(),
    repo = new MysqlOrders(pool),
    buyer = randomUUID(),
    other = randomUUID();
  const product = async (stock: number) => {
    const id = randomUUID();
    await pool.execute(
      "INSERT INTO products(id,name,description,price_cents,stock) VALUES(?,?,?,?,?)",
      [id, "Prueba", "Pedido ficticio", 5000, stock],
    );
    return id;
  };
  const stock = async (id: string) => {
    const [r] = await pool.query<any[]>(
      "SELECT stock FROM products WHERE id=?",
      [id],
    );
    return r[0].stock;
  };
  const create = (
    owner: string,
    items: { productId: string; quantity: number }[],
    key = randomUUID(),
  ) => {
    const data = orderInput({ items }, key);
    return repo.create(owner, data.key, data.hash, data.items);
  };
  try {
    const last = await product(1);
    const race = await Promise.all([
      create(buyer, [{ productId: last, quantity: 1 }]),
      create(other, [{ productId: last, quantity: 1 }]),
    ]);
    assert.equal(race.filter((x) => x.kind === "success").length, 1);
    assert.equal(race.filter((x) => x.kind === "rejected").length, 1);
    assert.equal(await stock(last), 0);
    const available = await product(4),
      missing = await product(0),
      failedKey = randomUUID();
    assert.equal(
      (
        await create(
          buyer,
          [
            { productId: available, quantity: 2 },
            { productId: missing, quantity: 1 },
          ],
          failedKey,
        )
      ).kind,
      "rejected",
    );
    assert.equal(await stock(available), 4);
    await pool.execute("UPDATE products SET stock=10 WHERE id=?", [missing]);
    assert.equal(
      (
        await create(
          buyer,
          [
            { productId: missing, quantity: 1 },
            { productId: available, quantity: 2 },
          ],
          failedKey,
        )
      ).kind,
      "rejected",
    );
    assert.equal(await stock(available), 4);
    const key = randomUUID(),
      items = [{ productId: available, quantity: 2 }];
    const duplicate = await Promise.all([
      create(buyer, items, key),
      create(buyer, items, key),
    ]);
    assert.ok(duplicate.every((x) => x.kind === "success"));
    const first = duplicate[0];
    if (first.kind !== "success") throw new Error();
    assert.equal(
      duplicate[1].kind === "success" && duplicate[1].order.id,
      first.order.id,
    );
    assert.equal(await stock(available), 2);
    assert.equal(first.order.totalCents, 10000);
    assert.equal(
      Date.parse(first.order.expiresAt) - Date.parse(first.order.createdAt),
      240000,
    );
    assert.equal(
      (await create(buyer, [{ productId: available, quantity: 1 }], key)).kind,
      "conflict",
    );
    assert.equal(await repo.get(other, first.order.id), null);
    assert.equal(await repo.cancel(other, first.order.id), null);
    await pool.execute(
      "UPDATE orders SET expires_at=CAST(UNIX_TIMESTAMP(CURRENT_TIMESTAMP(3))*1000 AS UNSIGNED) WHERE id=?",
      [first.order.id],
    );
    await Promise.all([repo.cancel(buyer, first.order.id), repo.expireBatch()]);
    assert.equal((await repo.get(buyer, first.order.id))?.status, "EXPIRED");
    assert.equal(await stock(available), 4);
    await repo.cancel(buyer, first.order.id);
    await repo.expireBatch();
    assert.equal(await stock(available), 4);
    const repeat = await create(buyer, items, key);
    assert.equal(repeat.kind === "success" && repeat.order.status, "EXPIRED");
    assert.equal(await stock(available), 4);
    const cancelled = await create(buyer, items);
    if (cancelled.kind !== "success") throw new Error();
    await Promise.all([
      repo.cancel(buyer, cancelled.order.id),
      repo.cancel(buyer, cancelled.order.id),
    ]);
    assert.equal(await stock(available), 4);
    const recovery = await create(buyer, items);
    if (recovery.kind !== "success") throw new Error();
    await pool.execute("UPDATE orders SET expires_at=0 WHERE id=?", [
      recovery.order.id,
    ]);
    const freshPool = database();
    try {
      await new MysqlOrders(freshPool).expireBatch();
    } finally {
      await freshPool.end();
    }
    assert.equal(await stock(available), 4);
    assert.equal((await repo.get(buyer, recovery.order.id))?.status, "EXPIRED");
    const historyBuyer=randomUUID(),historyOther=randomUUID(),historyProduct=await product(4);
    const a=await create(historyBuyer,[{productId:historyProduct,quantity:1}]);
    const b=await create(historyBuyer,[{productId:historyProduct,quantity:1}]);
    const foreign=await create(historyOther,[{productId:historyProduct,quantity:1}]);
    if(a.kind!=='success'||b.kind!=='success'||foreign.kind!=='success')throw new Error('history fixture');
    await pool.execute('UPDATE orders SET created_at=1000 WHERE buyer_id=?',[historyBuyer]);
    await repo.cancel(historyBuyer,a.order.id);
    const freshHistory=new MysqlOrders(pool);
    const expected=[a.order.id,b.order.id].sort().reverse();
    const page=await freshHistory.list(historyBuyer,20,0);
    assert.deepEqual(page.map(o=>o.id),expected);
    assert.equal(page.find(o=>o.id===a.order.id)?.status,'CANCELLED');
    assert.equal('items' in page[0],false);
    assert.deepEqual((await freshHistory.list(historyBuyer,1,1)).map(o=>o.id),expected.slice(1));
    assert.deepEqual(await freshHistory.list(randomUUID(),20,0),[]);
  } finally {
    await pool.end();
  }
});

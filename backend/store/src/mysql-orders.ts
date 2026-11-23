import { Pool, PoolConnection, RowDataPacket } from "mysql2/promise";
import { randomUUID } from "node:crypto";
import { ConflictException, ServiceUnavailableException } from "@nestjs/common";
import { boundedQuery } from "./bounded-query";
import {
  OrdersRepository,
  OrderItemInput,
  Order,
  CreateResult,
} from "./orders-contract";
type OrderRow = RowDataPacket & {
  id: string;
  buyer_id: string;
  status: Order["status"];
  total_cents: number;
  created_at: number;
  expires_at: number;
};
type LineRow = RowDataPacket & {
  product_id: string;
  quantity: number;
  name: string;
  unit_price_cents: number;
};
class CleanupBusy extends Error {}
export class MysqlOrders implements OrdersRepository {
  constructor(private readonly pool: Pool) {}
  private async transaction<T>(
    work: (db: PoolConnection) => Promise<T>,
  ): Promise<T> {
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        return await boundedQuery(
          this.pool,
          async (db) => {
            await db.query("SET SESSION innodb_lock_wait_timeout=1");
            await db.beginTransaction();
            try {
              const result = await work(db);
              await db.commit();
              return result;
            } catch (e) {
              await db.rollback().catch(() => {});
              throw e;
            }
          },
          1800,
        );
      } catch (e) {
        if (e instanceof CleanupBusy || e instanceof ConflictException) throw e;
        if (
          attempt === 0 &&
          ["ER_LOCK_DEADLOCK", "ER_LOCK_WAIT_TIMEOUT"].includes(
            (e as { code?: string }).code ?? "",
          )
        )
          continue;
        throw new ServiceUnavailableException(
          "Pedidos no disponibles; reintenta con la misma clave",
        );
      }
    }
    throw new ServiceUnavailableException();
  }
  private async now(db: PoolConnection): Promise<number> {
    const [rows] = await db.query<RowDataPacket[]>(
      "SELECT CAST(UNIX_TIMESTAMP(CURRENT_TIMESTAMP(3))*1000 AS UNSIGNED) now_ms",
    );
    return Number(rows[0].now_ms);
  }
  private async load(
    db: PoolConnection,
    id: string,
    buyer?: string,
    skipLocked = false,
  ): Promise<OrderRow | null> {
    const [rows] = await db.execute<OrderRow[]>(
      `SELECT * FROM orders WHERE id=?${buyer ? " AND buyer_id=?" : ""} FOR UPDATE${skipLocked ? " SKIP LOCKED" : ""}`,
      buyer ? [id, buyer] : [id],
    );
    return rows[0] ?? null;
  }
  private async lines(db: PoolConnection, id: string): Promise<LineRow[]> {
    const [rows] = await db.execute<LineRow[]>(
      "SELECT * FROM order_items WHERE order_id=? ORDER BY product_id",
      [id],
    );
    return rows;
  }
  private async release(
    db: PoolConnection,
    row: OrderRow,
    cancel = false,
    skipLocked = false,
  ): Promise<void> {
    if (row.status !== "RESERVED") return;
    const now = await this.now(db);
    if (!cancel && Number(row.expires_at) > now) return;
    const lines = await this.lines(db, row.id);
    for (const line of lines) {
      const [locked] = await db.execute<RowDataPacket[]>(
        `SELECT id FROM products WHERE id=? FOR UPDATE${skipLocked ? " SKIP LOCKED" : ""}`,
        [line.product_id],
      );
      if (!locked.length) throw new CleanupBusy();
    }
    // Refresh after waiting for product locks: a late cancellation is expiration.
    row.status =
      Number(row.expires_at) <= (await this.now(db)) ? "EXPIRED" : "CANCELLED";
    for (const line of lines)
      await db.execute("UPDATE products SET stock=stock+? WHERE id=?", [
        line.quantity,
        line.product_id,
      ]);
    await db.execute("UPDATE orders SET status=? WHERE id=?", [
      row.status,
      row.id,
    ]);
  }
  private async view(db: PoolConnection, row: OrderRow): Promise<Order> {
    const lines = await this.lines(db, row.id);
    return {
      id: row.id,
      status: row.status,
      totalCents: Number(row.total_cents),
      currency: "MXN",
      createdAt: new Date(Number(row.created_at)).toISOString(),
      expiresAt: new Date(Number(row.expires_at)).toISOString(),
      items: lines.map((l) => ({
        productId: l.product_id,
        name: l.name,
        quantity: l.quantity,
        unitPriceCents: l.unit_price_cents,
        lineTotalCents: l.quantity * l.unit_price_cents,
      })),
    };
  }
  async create(
    buyer: string,
    key: string,
    hash: string,
    items: OrderItemInput[],
  ): Promise<CreateResult> {
    return this.transaction(async (db) => {
      await db.execute(
        "INSERT INTO order_requests(buyer_id,request_key,payload_hash,status) VALUES(?,?,?,'PENDING') ON DUPLICATE KEY UPDATE request_key=order_requests.request_key",
        [buyer, key, hash],
      );
      const [requests] = await db.execute<RowDataPacket[]>(
        "SELECT * FROM order_requests WHERE buyer_id=? AND request_key=? FOR UPDATE",
        [buyer, key],
      );
      const previous = requests[0];
      if (previous.payload_hash !== hash) return { kind: "conflict" };
      if (previous.status === "REJECTED")
        return { kind: "rejected", reason: previous.reason };
      if (previous.status === "SUCCESS") {
        const row = await this.load(db, previous.order_id, buyer);
        if (!row) throw new Error("Pedido inconsistente");
        await this.release(db, row);
        return {
          kind: "success",
          order: await this.view(db, row),
          replayed: true,
        };
      }
      const ordered = [...items].sort((a, b) =>
        a.productId.localeCompare(b.productId),
      );
      const products: RowDataPacket[] = [];
      let reason: string | undefined,
        total = 0;
      for (const item of ordered) {
        const [rows] = await db.execute<RowDataPacket[]>(
          "SELECT id,name,price_cents,stock,active FROM products WHERE id=? FOR UPDATE",
          [item.productId],
        );
        const p = rows[0];
        if (!p || !p.active) reason = "PRODUCT_UNAVAILABLE";
        else if (p.stock < item.quantity) reason = "INSUFFICIENT_STOCK";
        if (p) {
          products.push(p);
          total += Number(p.price_cents) * item.quantity;
        }
      }
      if (!Number.isSafeInteger(total) || total > 100000000)
        reason = "TOTAL_LIMIT";
      if (reason) {
        await db.execute(
          "UPDATE order_requests SET status='REJECTED',reason=? WHERE buyer_id=? AND request_key=?",
          [reason, buyer, key],
        );
        return { kind: "rejected", reason };
      }
      const now = await this.now(db),
        id = randomUUID();
      await db.execute(
        "INSERT INTO orders(id,buyer_id,status,total_cents,created_at,expires_at) VALUES(?,?,'RESERVED',?,?,?)",
        [id, buyer, total, now, now + 240000],
      );
      for (let i = 0; i < ordered.length; i++) {
        const item = ordered[i],
          p = products[i];
        await db.execute("UPDATE products SET stock=stock-? WHERE id=?", [
          item.quantity,
          item.productId,
        ]);
        await db.execute(
          "INSERT INTO order_items(order_id,product_id,name,quantity,unit_price_cents) VALUES(?,?,?,?,?)",
          [id, item.productId, p.name, item.quantity, p.price_cents],
        );
      }
      await db.execute(
        "UPDATE order_requests SET status='SUCCESS',order_id=? WHERE buyer_id=? AND request_key=?",
        [id, buyer, key],
      );
      const row = await this.load(db, id, buyer);
      if (!row) throw new Error();
      return {
        kind: "success",
        order: await this.view(db, row),
        replayed: false,
      };
    });
  }
  async get(buyer: string, id: string): Promise<Order | null> {
    return this.transaction(async (db) => {
      const row = await this.load(db, id, buyer);
      if (!row) return null;
      await this.release(db, row);
      return this.view(db, row);
    });
  }
  async list(buyer: string, limit: number, offset: number): Promise<Omit<Order,'items'>[]> {
    return this.transaction(async db => {
      const [rows] = await db.query<OrderRow[]>(
        'SELECT id,status,total_cents,created_at,expires_at FROM orders WHERE buyer_id=? ORDER BY created_at DESC,id DESC LIMIT ? OFFSET ?',
        [buyer,limit,offset],
      );
      return rows.map(row => ({id:row.id,status:row.status,totalCents:Number(row.total_cents),currency:'MXN',createdAt:new Date(Number(row.created_at)).toISOString(),expiresAt:new Date(Number(row.expires_at)).toISOString()}));
    });
  }
  async cancel(buyer: string, id: string): Promise<Order | null> {
    return this.transaction(async (db) => {
      const row = await this.load(db, id, buyer);
      if (!row) return null;
      if (["PAYMENT_PENDING", "PAID"].includes(row.status)) throw new ConflictException("Cancelar mediante Pagos");
      await this.release(db, row, true);
      return this.view(db, row);
    });
  }
  async expireBatch(limit = 25): Promise<number> {
    try {
      const [rows] = await boundedQuery(this.pool, (db) =>
        db.query<RowDataPacket[]>(
          "SELECT id FROM orders WHERE status='RESERVED' AND expires_at<=CAST(UNIX_TIMESTAMP(CURRENT_TIMESTAMP(3))*1000 AS UNSIGNED) ORDER BY expires_at,id LIMIT ?",
          [Math.min(25, Math.max(1, limit))],
        ),
      );
      for (const row of rows) {
        try {
          await this.transaction(async (db) => {
            const order = await this.load(db, row.id, undefined, true);
            if (order) await this.release(db, order, false, true);
          });
        } catch (e) {
          if (!(e instanceof CleanupBusy)) throw e;
        }
      }
      return rows.length;
    } catch {
      throw new ServiceUnavailableException(
        "No se pudieron regularizar reservas",
      );
    }
  }
}

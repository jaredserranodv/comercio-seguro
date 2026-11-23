import { Pool, RowDataPacket } from "mysql2/promise";
import { CatalogRepository, Product } from "./catalog";
import { boundedQuery } from "./bounded-query";
const columns =
  "id,name,description,price_cents AS priceCents,'MXN' AS currency,stock";
export class MysqlCatalog implements CatalogRepository {
  constructor(private readonly pool: Pool) {}
  async list(limit: number, offset: number): Promise<Product[]> {
    const [rows] = await boundedQuery(this.pool, (db) =>
      db.query<RowDataPacket[]>(
        `SELECT ${columns} FROM products WHERE active=TRUE ORDER BY id LIMIT ? OFFSET ?`,
        [limit, offset],
      ),
    );
    return rows as Product[];
  }
  async find(id: string): Promise<Product | null> {
    const [rows] = await boundedQuery(this.pool, (db) =>
      db.execute<RowDataPacket[]>(
        `SELECT ${columns} FROM products WHERE id=? AND active=TRUE`,
        [id],
      ),
    );
    return (rows[0] as Product) ?? null;
  }
}

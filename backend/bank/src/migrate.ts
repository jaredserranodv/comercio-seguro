import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { database } from "./database";
import { PoolConnection } from "mysql2/promise";
export async function migrate() {
  const pool = database();
  let db: PoolConnection | undefined;
  try {
    db = await pool.getConnection();
    const [lock] = await db.query<any[]>("SELECT GET_LOCK(?,10) acquired", [
      `${process.env.DB_NAME}:bank-migrations`,
    ]);
    if (lock[0].acquired !== 1)
      throw new Error("No se obtuvo bloqueo de migración");
    await db.query(
      "CREATE TABLE IF NOT EXISTS schema_migrations(version INT PRIMARY KEY, applied_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP) ENGINE=InnoDB",
    );
    for (const [version, filename] of [
      [1, "001_bank.sql"],
      [2, "002_redemption.sql"],
      [3, "003_demo_pings.sql"],
    ] as const) {
      const [done] = await db.query<any[]>(
        "SELECT version FROM schema_migrations WHERE version=?",
        [version],
      );
      if (!done.length) {
        const sql = readFileSync(
          resolve(__dirname, "../../migrations", filename),
          "utf8",
        );
        for (const statement of sql
          .split(";")
          .map((x) => x.trim())
          .filter(Boolean))
          await db.query(statement);
        await db.execute("INSERT INTO schema_migrations(version) VALUES(?)", [
          version,
        ]);
      }
    }
    if (process.env.FINANCE_ENABLED === '1') {
      await require(resolve(__dirname, '../../../finance')).financeSchema(db);
    }
  } finally {
    if (db) {
      await db
        .query("SELECT RELEASE_LOCK(?)", [
          `${process.env.DB_NAME}:bank-migrations`,
        ])
        .catch(() => {});
      db.release();
    }
    await pool.end();
  }
}
if (require.main === module)
  migrate()
    .then(() => console.log("Migración de Banco aplicada"))
    .catch(() => {
      console.error("Falló migración; revisar conexión y permisos");
      process.exitCode = 1;
    });


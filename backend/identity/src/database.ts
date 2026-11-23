import { createPool } from "mysql2/promise";
export function database() {
  for (const key of ["DB_HOST", "DB_USER", "DB_PASSWORD", "DB_NAME"])
    if (!process.env[key]) throw new Error(`Falta ${key}`);
  if (process.env.DB_USER === "root") throw new Error("No se permite root");
  return createPool({
    host: process.env.DB_HOST,
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    database: process.env.DB_NAME,
    port: Number(process.env.DB_PORT ?? 3306),
    connectionLimit: 8,
    queueLimit: 16,
    waitForConnections: true,
    connectTimeout: 3000,
    charset: "utf8mb4",
    timezone: "Z",
    multipleStatements: false,
  });
}

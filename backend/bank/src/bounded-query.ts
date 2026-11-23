import { Pool, PoolConnection } from "mysql2/promise";
export async function boundedQuery<T>(
  pool: Pool,
  work: (connection: PoolConnection) => Promise<T>,
  milliseconds = 3000,
): Promise<T> {
  let connection: PoolConnection | undefined,
    expired = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const operation = (async () => {
    const acquired = await pool.getConnection();
    if (expired) {
      acquired.release();
      throw new Error("Adquisición vencida");
    }
    connection = acquired;
    return work(acquired);
  })();
  const deadline = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      expired = true;
      connection?.destroy();
      reject(new Error("Consulta vencida"));
    }, milliseconds);
  });
  try {
    return await Promise.race([operation, deadline]);
  } finally {
    clearTimeout(timer);
    if (connection && !expired) connection.release();
  }
}

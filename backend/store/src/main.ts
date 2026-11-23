import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { database } from "./database";
import { MysqlCatalog } from "./mysql-catalog";
import { createStoreApp } from "./app";
import { createPublicKey } from "node:crypto";
import { MysqlOrders } from "./mysql-orders";
import { OrderService } from "./order-service";
import { BuyerToken } from "./buyer-token";
import { StoreFinance } from "./finance";
import { ExpiryWorker } from "./expiry-worker";
async function main() {
  const dir =
    process.env.STORE_KEYS_DIR ??
    resolve(__dirname, "../../../../infra/tls/store-generated");
  const file = (n: string) => readFileSync(resolve(dir, n)),
    pool = database();
  const orders = new MysqlOrders(pool),
    worker = new ExpiryWorker(() => orders.expireBatch());
  let bus:any;
  try {
    const [rows] = await pool.query<any[]>(
      "SELECT version FROM schema_migrations WHERE version=?",
      [process.env.FINANCE_ENABLED === "1" ? 3 : 2],
    );
    if (!rows.length) throw new Error("Migración pendiente");
    if(process.env.FINANCE_ENABLED==='1') {
      const finance=require(resolve(__dirname,'../../../finance'));
      const keys=process.env.FINANCE_KEYS_DIR!;
      const codec=finance.createCodec('store',keys);
      const handler=new StoreFinance(createPublicKey(readFileSync(resolve(keys,'identity/authorization-public.pem'))),codec);
      bus=finance.createBus({pool,service:'store',codec,handler:handler.handler.bind(handler)});
      await bus.start();
    }
    const publicKey = createPublicKey(
      readFileSync(
        process.env.JWT_PUBLIC_KEY_FILE ??
          resolve(dir, "../identity-generated/jwt-public.pem"),
      ),
    );
    const app = await createStoreApp(
      new MysqlCatalog(pool),
      {
        key: file("store-key.pem"),
        cert: file("store.pem"),
        ca: file("client-ca.pem"),
        requestCert: true,
        rejectUnauthorized: true,
        minVersion: "TLSv1.2",
      },
      new OrderService(orders, new BuyerToken(publicKey)),
    );
    app.enableShutdownHooks();
    const server = app.getHttpServer();
    server.requestTimeout = 10000;
    server.headersTimeout = 5000;
    server.on("close", () => {
      void worker.stop().then(() => bus?.stop()).then(() => pool.end());
    });
    await worker.start();
    await app.listen(Number(process.env.PORT ?? 18445), "0.0.0.0");
    console.log("Tienda lista (mTLS)");
  } catch (error) {
    await worker.stop();
    await bus?.stop();
    await pool.end();
    throw error;
  }
}
main().catch(() => {
  console.error(
    "Tienda no pudo iniciar: revisar migración, conexión y certificados.",
  );
  process.exitCode = 1;
});
